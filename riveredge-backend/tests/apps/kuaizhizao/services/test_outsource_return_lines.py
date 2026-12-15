"""委外退料转明细级（服务级，无库：查询全部打桩；create / bulk_create 的入参按真实模型字段校验）。

覆盖：可退量按「发料单 + 物料」合并校验后按行号分摊到发料明细行、预览一行一条发料明细行、
一次退料生成一张多行单据、表头首行与合计兼容值、供应商 / 部门快照与附件、按行入库（行级幂等键）、
行默认沿用发料行的批号 / 库位 / 成本、超可退拦截、旧的单行请求依次分摊、已退数量的读取口径、
列表关键词搜明细行。
"""

from contextlib import asynccontextmanager
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from pydantic import ValidationError as PydanticValidationError
from tortoise.queryset import Q

import apps.kuaizhizao.models.outsource_work_order as model_module
import apps.kuaizhizao.services.outsource_issue_lines as issue_lines_module
import apps.kuaizhizao.services.outsource_material_return_service as return_module
import apps.kuaizhizao.services.outsource_return_lines as lines_module
from apps.kuaizhizao.models.outsource_work_order import (
    OutsourceMaterialIssue,
    OutsourceMaterialIssueItem,
    OutsourceMaterialReturn,
    OutsourceMaterialReturnItem,
    OutsourceWorkOrder,
)
from apps.kuaizhizao.schemas.outsource_work_order import (
    OutsourceMaterialReturnBatchCreate,
    OutsourceMaterialReturnCreate,
    OutsourceMaterialReturnLineCreate,
)
from apps.kuaizhizao.services.outsource_material_return_service import (
    OutsourceMaterialReturnService,
    allocate_returnable,
    allocate_returnable_for_issues,
    derive_return_totals,
    return_header_compat_fields,
    scale_aux_quantity,
)
from apps.kuaizhizao.services.warehouse_service import _locate_line_location_by_code
from apps.kuaizhizao.services.warehouse_wo_outsource_pull_service import WarehouseWoOutsourcePullService
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError

pytestmark = pytest.mark.asyncio

NOW = datetime(2026, 12, 7, 10, 0, 0)
_MISSING = object()
_WAREHOUSE_HELPERS = "apps.kuaizhizao.services.warehouse_service"


def _get(row, name):
    if isinstance(row, dict):
        return row.get(name, _MISSING)
    return getattr(row, name, _MISSING)


def _match_kw(row, key, expected) -> bool:
    name, _, op = key.partition("__")
    value = _get(row, name)
    if value is _MISSING:
        return True  # 替身数据没带的字段不参与过滤
    if op == "in":
        return value in expected
    if op == "isnull":
        return (value is None) == bool(expected)
    if op == "icontains":
        return str(expected).lower() in str(value or "").lower()
    if op == "startswith":
        return str(value or "").startswith(str(expected))
    return value == expected


def _match_q(row, condition) -> bool:
    results = [_match_kw(row, key, expected) for key, expected in condition.filters.items()]
    results.extend(_match_q(row, child) for child in condition.children)
    return any(results) if condition.join_type == Q.OR else all(results)


def _flatten_q(condition):
    """展开 Q 对象，返回其中所有过滤条件字典。"""
    out = [dict(condition.filters)]
    for child in condition.children:
        out.extend(_flatten_q(child))
    return out


class _Query:
    def __init__(self, model, args=(), kwargs=None):
        self.model = model
        self.args = [a for a in args if isinstance(a, Q)]
        self.kwargs = dict(kwargs or {})
        self.orders = []
        self.locked = False

    def filter(self, *args, **kwargs):
        self.args.extend(a for a in args if isinstance(a, Q))
        self.kwargs.update(kwargs)
        return self

    def order_by(self, *args, **kwargs):
        self.orders.append(args)
        return self

    def limit(self, *args, **kwargs):
        return self

    def offset(self, *args, **kwargs):
        return self

    def select_for_update(self):
        self.locked = True
        return self

    def _rows(self):
        rows = [
            row
            for row in self.model.saved
            if all(_match_kw(row, key, expected) for key, expected in self.kwargs.items())
            and all(_match_q(row, condition) for condition in self.args)
        ]
        for names in reversed(self.orders):
            for name in reversed(names):
                desc = name.startswith("-")
                attr = name.lstrip("-")
                rows.sort(key=lambda row: (_get(row, attr) is _MISSING, _get(row, attr)), reverse=desc)
        return rows

    async def first(self):
        rows = self._rows()
        return rows[0] if rows else None

    async def all(self):
        return self._rows()

    async def values_list(self, *args, **kwargs):
        rows = self._rows()
        if kwargs.get("flat"):
            return [_get(row, args[0]) for row in rows]
        return [tuple(_get(row, name) for name in args) for row in rows]

    async def values(self, *args, **kwargs):
        return [{name: _get(row, name) for name in args} for row in self._rows()]


class _FakeModel:
    """替身模型：filter 按已存数据做等值 / in / isnull / icontains 过滤并排序；记录 create / bulk_create 入参。"""

    real = None
    queries: list = []
    created: list = []
    saved: list = []
    next_id = 1

    def __new__(cls, **kwargs):
        # 服务里构造未落库的行实例：给真实模型实例（行字段按真实模型校验）
        return cls.real(**kwargs)

    @classmethod
    def filter(cls, *args, **kwargs):
        query = _Query(cls, args, kwargs)
        cls.queries.append(query)
        return query

    @classmethod
    async def create(cls, **kwargs):
        unknown = set(kwargs) - set(cls.real._meta.fields_db_projection)
        if unknown:
            raise AssertionError(f"{cls.real.__name__}.create 收到非模型字段: {sorted(unknown)}")
        cls.created.append(kwargs)
        values = {"id": cls.next_id, "uuid": f"uuid-{cls.next_id}", "created_at": NOW, "updated_at": NOW}
        cls.next_id += 1
        values.update(kwargs)
        cls.saved.append(dict(values))  # 新建的单据对后续查询可见
        return SimpleNamespace(refresh_from_db=AsyncMock(), **values)

    @classmethod
    async def bulk_create(cls, rows):
        raise NotImplementedError

    @classmethod
    def reset(cls):
        cls.queries = []
        cls.created = []
        cls.saved = []
        cls.next_id = 1


class _FakeOWO(_FakeModel):
    real = OutsourceWorkOrder


class _FakeIssue(_FakeModel):
    real = OutsourceMaterialIssue


class _FakeItem(_FakeModel):
    real = OutsourceMaterialIssueItem


class _FakeReturn(_FakeModel):
    """退料单表头替身：自增 ID 从 101 起，不和手工放的已完成退料单（1、2…）撞号。"""

    real = OutsourceMaterialReturn

    @classmethod
    def reset(cls):
        super().reset()
        cls.next_id = 101


class _FakeReturnItem(_FakeModel):
    """退料明细行替身：bulk_create 的行必须已挂单据 ID，落进已存数据供建单后的重取。"""

    real = OutsourceMaterialReturnItem
    bulk: list = []

    @classmethod
    async def bulk_create(cls, rows):
        cls.bulk.append(list(rows))
        for row in rows:
            assert isinstance(row, OutsourceMaterialReturnItem), "退料明细行必须是真实模型实例"
            assert row.return_id, "退料明细行没有挂上退料单 ID"
            row.id = cls.next_id
            cls.next_id += 1
            cls.saved.append(row)

    @classmethod
    def reset(cls):
        super().reset()
        cls.bulk = []
        cls.next_id = 501


ALL_FAKES = (_FakeOWO, _FakeIssue, _FakeItem, _FakeReturn, _FakeReturnItem)


@pytest.fixture(autouse=True)
def _reset_fakes():
    for fake in ALL_FAKES:
        fake.reset()
    yield
    for fake in ALL_FAKES:
        fake.reset()


@asynccontextmanager
async def _tx():
    yield


def _line(
    line_id,
    line_no,
    material_id,
    code,
    name,
    unit,
    qty,
    *,
    issue_id=11,
    warehouse_id=5,
    warehouse_name="一号仓",
    location_id=None,
    location_code=None,
    location_name="",
    batch_number=None,
    unit_cost=None,
    serial_numbers=None,
    aux_quantity=None,
    aux_unit=None,
    production_date=None,
    expiry_date=None,
):
    row = OutsourceMaterialIssueItem(
        tenant_id=1,
        issue_id=issue_id,
        line_no=line_no,
        material_id=material_id,
        material_code=code,
        material_name=name,
        material_spec=f"规格{code}",
        material_model="M-1",
        material_unit=unit,
        quantity=Decimal(str(qty)),
        unit_cost=Decimal(str(unit_cost)) if unit_cost is not None else None,
        aux_quantity=Decimal(str(aux_quantity)) if aux_quantity is not None else None,
        aux_unit=aux_unit,
        warehouse_id=warehouse_id,
        warehouse_name=warehouse_name,
        location_id=location_id,
        location_code=location_code,
        location_name=location_name,
        batch_number=batch_number,
        serial_numbers=serial_numbers,
        production_date=production_date,
        expiry_date=expiry_date,
    )
    row.id = line_id
    return row


def _issue_row(issue_id, *, owo_id=77, status="completed", code="OWI-11", created_at=NOW, supplier_name="供应商八"):
    return SimpleNamespace(
        id=issue_id, tenant_id=1, code=code, status=status, deleted_at=None, supplier_name=supplier_name,
        outsource_work_order_id=owo_id, created_at=created_at,
    )


def _owo(**overrides):
    values = dict(
        id=77, code="WW77", tenant_id=1, deleted_at=None,
        supplier_id=8, supplier_code=" S008 ", supplier_name="供应商八",
        supplier_contact="王经理", supplier_phone="13800000000",
        issued_quantity=Decimal("20"), status="in_progress",
    )
    values.update(overrides)
    return SimpleNamespace(save=AsyncMock(), **values)


def _return_line(line_id, return_id, issue_id, issue_line_id, material_id, qty, *, line_no=1):
    row = OutsourceMaterialReturnItem(
        tenant_id=1,
        return_id=return_id,
        line_no=line_no,
        outsource_material_issue_id=issue_id,
        issue_line_id=issue_line_id,
        material_id=material_id,
        material_code=f"L{material_id}",
        material_name="物料",
        material_unit="个",
        quantity=Decimal(str(qty)),
    )
    row.id = line_id
    return row


def _patched_models():
    """退料服务、退料明细读取、发料明细读取三个模块里的模型引用一起换成替身。"""
    service_patch = patch.multiple(
        return_module,
        OutsourceMaterialIssue=_FakeIssue,
        OutsourceMaterialReturn=_FakeReturn,
        OutsourceMaterialReturnItem=_FakeReturnItem,
        OutsourceWorkOrder=_FakeOWO,
        in_transaction=_tx,
        Tortoise=SimpleNamespace(get_connection=lambda name: SimpleNamespace(execute_query=AsyncMock())),
        today_site_str=lambda: "20261207",
    )
    return_lines_patch = patch.multiple(
        lines_module,
        OutsourceMaterialIssue=_FakeIssue,
        OutsourceMaterialReturn=_FakeReturn,
        OutsourceMaterialReturnItem=_FakeReturnItem,
    )
    issue_lines_patch = patch.multiple(
        issue_lines_module,
        OutsourceMaterialIssue=_FakeIssue,
        OutsourceMaterialIssueItem=_FakeItem,
    )
    return service_patch, return_lines_patch, issue_lines_patch


def _service():
    svc = OutsourceMaterialReturnService()
    svc.get_user_info = AsyncMock(return_value={"name": "张三"})
    return svc


def _seed_returnable():
    """发料单 11：螺栓两行（10 + 5，带库位 / 批号）+ 钢管一行（20，已全退）；发料单 12：螺栓一行（2）。
    已完成退料单 1：退了发料单 11 螺栓第一行 4、钢管行 20。"""
    _FakeIssue.saved = [_issue_row(11), _issue_row(12, code="OWI-12", created_at=datetime(2026, 12, 7, 11, 0, 0))]
    _FakeItem.saved = [
        _line(1, 1, 101, "L101", "螺栓", "个", 10, location_id=9, location_code="A-01", location_name="A 区 01", batch_number="B1", unit_cost="2.5", aux_quantity="100", aux_unit="盒", production_date=date(2026, 11, 1)),
        _line(2, 2, 101, "L101", "螺栓", "个", 5, batch_number="B2"),
        _line(3, 3, 102, "L102", "钢管", "千克", 20),
        _line(4, 1, 101, "L101", "螺栓", "个", 2, issue_id=12),
    ]
    _FakeReturn.saved = [SimpleNamespace(id=1, tenant_id=1, code="OMR-20261205-0003", status="completed", deleted_at=None, outsource_work_order_id=77)]
    _FakeReturnItem.saved = [
        _return_line(31, 1, 11, 3, 102, 20),
        _return_line(32, 1, 11, 1, 101, 4),
    ]


def _batch(lines, **overrides):
    values = dict(
        outsource_work_order_id=77,
        outsource_work_order_code="WW77",
        returned_at=NOW,
        remarks="余料退回",
        attachments=[{"name": "退料清单.pdf", "url": "/files/r.pdf"}],
        lines=lines,
    )
    values.update(overrides)
    return OutsourceMaterialReturnBatchCreate(**values)


def _line_create(issue_line_id, qty, **extra):
    values = dict(issue_line_id=issue_line_id, quantity=Decimal(str(qty)))
    values.update(extra)
    return OutsourceMaterialReturnLineCreate(**values)


def _posting_stub():
    """过账数量换算打桩：返回与真实结构同字段的命名元组。"""
    def convert(*, quantity, material_unit, material, item):
        return SimpleNamespace(
            inventory_quantity=Decimal(str(quantity)),
            base_quantity=Decimal(str(quantity)),
            ledger_aux_quantity=None,
        )

    def kwargs(posting):
        return {"quantity": posting.inventory_quantity, "base_quantity": posting.base_quantity}

    return convert, kwargs


async def _finalize_line_nos(tenant_id, rows, *, requested_line_nos=None, start=1):
    for index, row in enumerate(rows):
        row.line_no = index + 1


_NO_CAPABILITY = patch(
    "apps.kuaizhizao.services.document_action_policy.outsource_work_order.assert_outsource_work_order_capability",
    lambda *a, **k: None,
)
_DEPARTMENT = patch(
    "apps.kuaizhizao.utils.document_staff_snapshot.snapshot_department_field",
    AsyncMock(return_value={"department_id": 3, "department_name": "仓储部"}),
)
_LIFECYCLE = patch(
    "apps.kuaizhizao.services.document_lifecycle_service.get_production_return_lifecycle",
    lambda record, milestones: {"status": record.status},
)
_FINALIZE = patch("apps.kuaizhizao.utils.production_line_fields.finalize_production_lines", _finalize_line_nos)
_HUB_CAPABILITIES = Mock(side_effect=lambda rows, responses, kind, item_counts=None: responses)


# ==================== 纯函数 ====================

def test_derive_return_totals_sums_lines_and_detects_mixed_units():
    lines = [
        _return_line(1, 1, 11, 1, 101, 4),
        _return_line(2, 1, 11, 2, 101, "1.5"),
        _return_line(3, 1, 11, 3, 102, 20),
    ]
    lines[2].material_unit = "千克"
    assert derive_return_totals(lines) == {
        "quantity": Decimal("25.5"),
        "total_quantity": 25.5,
        "total_items": 3,
        "quantity_unit": None,
    }
    assert derive_return_totals(lines[:2])["quantity_unit"] == "个"
    assert derive_return_totals([]) == {
        "quantity": Decimal("0"),
        "total_quantity": 0.0,
        "total_items": 0,
        "quantity_unit": None,
    }


def test_return_header_compat_fields_take_first_line():
    first = _return_line(1, 1, 11, 1, 101, 4)
    first.warehouse_id, first.warehouse_name = 5, "一号仓"
    first.location_id, first.batch_number = 9, "B1"
    assert return_header_compat_fields(first) == {
        "outsource_material_issue_id": 11,
        "material_id": 101,
        "material_code": "L101",
        "material_name": "物料",
        "unit": "个",
        "warehouse_id": 5,
        "warehouse_name": "一号仓",
        "location_id": 9,
        "batch_number": "B1",
    }
    # 没有回链发料单 / 库位的行：表头对应兼容值留空
    bare = _return_line(2, 1, None, None, 102, 1)
    fields = return_header_compat_fields(bare)
    assert fields["outsource_material_issue_id"] is None and fields["location_id"] is None


def test_scale_aux_quantity_follows_issue_line_ratio():
    source = _line(1, 1, 101, "L101", "螺栓", "个", 10, aux_quantity="100", aux_unit="盒")
    assert scale_aux_quantity(source, Decimal("2.5")) == Decimal("25.0000")
    # 保留 4 位小数
    assert scale_aux_quantity(source, Decimal("0.3333")) == Decimal("3.3330")
    # 发料行没有副数量 / 发料数量为 0：留空
    assert scale_aux_quantity(_line(2, 2, 101, "L101", "螺栓", "个", 5), Decimal("1")) is None
    assert scale_aux_quantity(_line(3, 3, 101, "L101", "螺栓", "个", 0, aux_quantity="3"), Decimal("1")) is None


def test_allocate_returnable_in_line_order_within_group_cap():
    lines = [_line(1, 1, 101, "L101", "螺栓", "个", 10), _line(2, 2, 101, "L101", "螺栓", "个", 5)]
    # 本行已退 4：该行可退 6，下一行 5
    assert allocate_returnable(lines, {1: Decimal("4")}, Decimal("4")) == {1: Decimal("6"), 2: Decimal("5")}
    # 历史退料没有回链到具体行：按「发料单 + 物料」已退 5 扣在第一行
    assert allocate_returnable(lines, {}, Decimal("5")) == {1: Decimal("10"), 2: Decimal("0")}
    # 本行已退超过本行已发（历史退料没回链到行）：该组剩余可退落到下一行；组内全部退完则都不可退
    assert allocate_returnable(lines, {1: Decimal("12")}, Decimal("12")) == {1: Decimal("0"), 2: Decimal("3")}
    assert allocate_returnable(lines, {1: Decimal("12")}, Decimal("15")) == {1: Decimal("0"), 2: Decimal("0")}


def test_allocate_returnable_for_issues_groups_by_issue_and_material():
    issues = [_issue_row(11), _issue_row(12, code="OWI-12")]
    lines_by_issue = {
        11: [
            _line(1, 1, 101, "L101", "螺栓", "个", 10),
            _line(2, 2, 101, "L101", "螺栓", "个", 5),
            _line(3, 3, 102, "L102", "钢管", "千克", 20),
        ],
        12: [_line(4, 1, 101, "L101", "螺栓", "个", 2)],
    }
    alloc = allocate_returnable_for_issues(
        issues,
        lines_by_issue,
        group_returned={11: {101: Decimal("4"), 102: Decimal("20")}},
        line_returned={1: Decimal("4")},
    )
    # 发料单之间各自算：发料单 12 的螺栓不受发料单 11 的已退影响
    assert alloc == {1: Decimal("6"), 2: Decimal("5"), 3: Decimal("0"), 4: Decimal("2")}


# ==================== 已退数量的读取口径 ====================

async def test_sum_returned_by_material_only_counts_completed_return_lines():
    _FakeReturn.saved = [
        SimpleNamespace(id=1, status="completed", deleted_at=None, outsource_work_order_id=77),
        SimpleNamespace(id=2, status="draft", deleted_at=None, outsource_work_order_id=77),
        SimpleNamespace(id=3, status="completed", deleted_at=None, outsource_work_order_id=78),
        SimpleNamespace(id=4, status="completed", deleted_at=NOW, outsource_work_order_id=77),
    ]
    _FakeReturnItem.saved = [
        _return_line(1, 1, 11, 1, 101, 4, line_no=1),
        _return_line(2, 2, 11, 1, 101, 9),  # 草稿退料单的行不算
        _return_line(3, 3, 11, 1, 101, 7),  # 别的委外工单
        _return_line(4, 1, 11, 3, 102, 2, line_no=2),
    ]
    with patch.multiple(
        lines_module, OutsourceMaterialReturn=_FakeReturn, OutsourceMaterialReturnItem=_FakeReturnItem
    ):
        assert await lines_module.sum_returned_by_material(1, outsource_work_order_id=77) == {
            101: Decimal("4"),
            102: Decimal("2"),
        }
        grouped = await lines_module.load_completed_return_lines(1, outsource_work_order_id=77)
    assert [row.id for row in grouped[1]] == [1, 4]
    assert _FakeReturn.queries[0].kwargs["status"] == "completed"
    assert _FakeReturnItem.queries[0].kwargs["return_id__in"] == [1]


async def test_returned_by_issue_and_by_issue_line_follow_line_links():
    _FakeReturn.saved = [
        SimpleNamespace(id=1, status="completed", deleted_at=None, outsource_work_order_id=77),
        SimpleNamespace(id=2, status="draft", deleted_at=None, outsource_work_order_id=77),
    ]
    _FakeReturnItem.saved = [
        _return_line(1, 1, 11, 1, 101, 4),
        _return_line(2, 1, 11, 2, 101, "1.5"),
        _return_line(3, 1, 12, 4, 101, 2),
        _return_line(4, 2, 11, 1, 101, 9),  # 草稿退料单
        _return_line(5, 1, None, None, 102, 3),  # 没有回链发料单的历史行
    ]
    with patch.multiple(
        lines_module, OutsourceMaterialReturn=_FakeReturn, OutsourceMaterialReturnItem=_FakeReturnItem
    ):
        by_issue = await lines_module.returned_by_issue(1, [11], outsource_work_order_id=77)
        by_line = await lines_module.returned_by_issue_line(1, [1, 2], outsource_work_order_id=77)
        assert await lines_module.returned_by_issue(1, [], outsource_work_order_id=77) == {}
        assert await lines_module.returned_by_issue_line(1, [], outsource_work_order_id=77) == {}
    # 发料单 11 的螺栓已退 = 4 + 1.5；发料单 12 / 无回链的不进发料单 11
    assert by_issue == {11: {101: Decimal("5.5")}}
    assert by_line == {1: Decimal("4"), 2: Decimal("1.5")}
    assert _FakeReturnItem.queries[0].kwargs["outsource_material_issue_id__in"] == [11]
    assert _FakeReturnItem.queries[1].kwargs["issue_line_id__in"] == [1, 2]


async def test_load_lines_by_return_ids_orders_by_line_no():
    _FakeIssue.saved = [_issue_row(11), _issue_row(12, code="OWI-12")]
    _FakeReturnItem.saved = [
        _return_line(1, 5, 11, 1, 101, 4, line_no=5),
        _return_line(2, 5, 12, 4, 101, 1, line_no=2),
        _return_line(3, 6, None, None, 101, 2, line_no=1),
        _return_line(4, 7, 11, 1, 102, 3),
    ]
    with patch.multiple(
        lines_module,
        OutsourceMaterialIssue=_FakeIssue,
        OutsourceMaterialReturnItem=_FakeReturnItem,
    ):
        grouped = await lines_module.load_lines_by_return_ids(1, [6, 5, 5])
        assert await lines_module.load_lines_by_return_ids(1, [], with_issue_codes=True) == {}
        # 只做数量统计时不查发料单编码
        assert _FakeIssue.queries == []
        shown = await lines_module.load_lines_by_return_ids(1, [5, 6], with_issue_codes=True)
        await lines_module.load_lines_by_return_ids(1, [5, 6])
    assert len(_FakeIssue.queries) == 1
    assert {rid: [row.id for row in rows] for rid, rows in grouped.items()} == {5: [2, 1], 6: [3]}
    assert _FakeReturnItem.queries[0].kwargs["return_id__in"] == [5, 6]
    # 展示用：按发料单 ID 一次带出所退发料单的编码；没有回链发料单的行留空
    assert [row.outsource_material_issue_code for row in shown[5]] == ["OWI-12", "OWI-11"]
    assert shown[6][0].outsource_material_issue_code is None
    assert _FakeIssue.queries[0].kwargs["id__in"] == [11, 12]
    assert _FakeReturnItem.queries[0].kwargs["return_id__in"] == [5, 6]


# ==================== 预览：一行一条发料明细行 ====================

async def test_return_preview_lists_one_line_per_issue_line():
    _seed_returnable()
    _FakeOWO.saved = [_owo()]
    svc = _service()
    service_patch, return_lines_patch, issue_lines_patch = _patched_models()
    capability = Mock()

    with service_patch, return_lines_patch, issue_lines_patch, patch(
        "apps.kuaizhizao.services.document_action_policy.outsource_work_order.assert_outsource_work_order_capability",
        capability,
    ):
        preview = await svc.get_return_preview(1, 77)
        with pytest.raises(NotFoundError, match="委外工单ID 99 不存在"):
            await svc.get_return_preview(1, 99)
        # 全部退完：没有可退行时给提示
        _FakeReturnItem.saved.extend(
            [_return_line(33, 1, 11, 1, 101, 6), _return_line(34, 1, 11, 2, 101, 5), _return_line(35, 1, 12, 4, 101, 2)]
        )
        empty = await svc.get_return_preview(1, 77)

    # 委外工单不存在时不做能力校验；能查到都按「委外工单可下推退料」的策略校验
    assert capability.call_count == 2
    assert capability.call_args_list[0].args[1] == "push_outsource_material_return"
    # 只列已完成发料单的发料行，按发料单先后 / 行号；已退完的钢管行不列
    assert [(line.issue_line_id, line.issue_id, line.issue_code, line.material_code) for line in preview.lines] == [
        (1, 11, "OWI-11", "L101"),
        (2, 11, "OWI-11", "L101"),
        (4, 12, "OWI-12", "L101"),
    ]
    first, second, third = preview.lines
    assert (first.issued_quantity, first.returned_quantity, first.returnable_quantity) == (
        Decimal("10"), Decimal("4"), Decimal("6"),
    )
    assert (second.returned_quantity, second.returnable_quantity) == (Decimal("0"), Decimal("5"))
    assert (third.issued_quantity, third.returnable_quantity) == (Decimal("2"), Decimal("2"))
    # 发料行上的批号 / 库位 / 仓库 / 副数量 / 成本属性带出来，供退料行默认沿用
    assert (first.batch_number, first.production_date) == ("B1", date(2026, 11, 1))
    assert (first.warehouse_id, first.warehouse_name, first.location_id, first.location_code, first.location_name) == (
        5, "一号仓", 9, "A-01", "A 区 01",
    )
    assert (first.aux_quantity, first.aux_unit, first.unit, first.material_spec) == (Decimal("100"), "盒", "个", "规格L101")
    assert (preview.outsource_work_order_id, preview.outsource_work_order_code, preview.message) == (77, "WW77", None)
    assert empty.lines == [] and empty.message == "该委外工单暂无可退料的发料明细"
    assert _FakeIssue.queries[0].kwargs["status"] == "completed"


# ==================== 建单：一张多行单据 ====================

async def test_batch_return_creates_one_document_with_lines_and_posts_per_line():
    _seed_returnable()
    owo = _owo()
    _FakeOWO.saved = [owo]
    svc = _service()
    convert, posting_kwargs = _posting_stub()
    service_patch, return_lines_patch, issue_lines_patch = _patched_models()

    with service_patch, return_lines_patch, issue_lines_patch, _NO_CAPABILITY, _DEPARTMENT, _LIFECYCLE, _FINALIZE, patch(
        f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids", AsyncMock(return_value={})
    ), patch(
        f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair", AsyncMock(return_value=(3, "一号仓-整仓"))
    ) as resolve_location, patch(
        "apps.master_data.models.warehouse.StorageLocation.filter", lambda *a, **k: SimpleNamespace(
            values=AsyncMock(return_value=[{"id": 3, "name": "整仓"}])
        )
    ), patch(
        "apps.kuaizhizao.services.inventory_service.InventoryService._increase_stock_no_atomic", AsyncMock()
    ) as increase, patch(
        f"{_WAREHOUSE_HELPERS}._convert_line_to_posting_quantities", convert
    ), patch(
        f"{_WAREHOUSE_HELPERS}._inventory_posting_call_kwargs", posting_kwargs
    ), patch(
        f"{_WAREHOUSE_HELPERS}._load_document_line_materials", AsyncMock(return_value={101: object()})
    ):
        result = await svc.create_material_returns_batch(
            1,
            _batch(
                [
                    # 同一发料行拆两行（两批）：2 + 4 不超过该行可退 6
                    _line_create(1, 2, batch_number="B1-A", notes=" 首批 ", serial_numbers=["SN1", " "]),
                    _line_create(1, 4),
                    _line_create(4, 1, aux_quantity="5", warehouse_id=6, warehouse_name="六号仓"),
                ],
                department_id=3,
            ),
            created_by=42,
        )

    # 一张单据：表头是首行兼容值 + 明细合计 + 供应商快照 + 经办部门 + 附件
    assert len(_FakeReturn.created) == 1
    header = _FakeReturn.created[0]
    return_id = result.returns[0].id
    assert header["code"] == "OMR-20261207-0001"
    assert header["quantity"] == Decimal("7")
    assert (header["material_id"], header["unit"], header["location_id"], header["batch_number"]) == (101, "个", 9, "B1-A")
    assert (header["warehouse_id"], header["warehouse_name"]) == (5, "一号仓")
    assert (header["outsource_material_issue_id"], header["outsource_work_order_id"], header["outsource_work_order_code"]) == (11, 77, "WW77")
    assert (header["supplier_id"], header["supplier_code"], header["supplier_name"], header["supplier_contact"]) == (8, "S008", "供应商八", "王经理")
    assert header["department_id"] == 3 and header["department_name"] == "仓储部"
    assert header["attachments"] == [{"name": "退料清单.pdf", "url": "/files/r.pdf"}]
    assert header["status"] == "completed"
    assert header["returned_by"] == 42 and header["returned_by_name"] == "张三"
    assert header["created_by"] == 42 and header["created_by_name"] == "张三"
    assert header["remarks"] == "余料退回"

    # 明细一次 bulk_create，行都挂上单据 ID
    assert len(_FakeReturnItem.bulk) == 1
    assert [row.return_id for row in _FakeReturnItem.bulk[0]] == [return_id] * 3
    first, second, third = result.returns[0].items
    assert [(item.id, item.line_no, item.issue_line_id, item.outsource_material_issue_id, item.quantity) for item in (first, second, third)] == [
        (501, 1, 1, 11, Decimal("2")),
        (502, 2, 1, 11, Decimal("4")),
        (503, 3, 4, 12, Decimal("1")),
    ]
    # 行默认沿用发料行：物料快照 / 单位 / 成本 / 批号 / 批次日期；副数量按比例折算
    assert (first.material_code, first.material_name, first.material_spec, first.material_unit) == ("L101", "螺栓", "规格L101", "个")
    assert first.outsource_material_issue_code == "OWI-11" and third.outsource_material_issue_code == "OWI-12"
    assert (first.unit_cost, first.batch_number, first.production_date) == (Decimal("2.5"), "B1-A", date(2026, 11, 1))
    assert (first.aux_quantity, first.aux_unit) == (Decimal("20.0000"), "盒")
    assert first.serial_numbers == ["SN1"] and first.notes == "首批"
    assert (second.batch_number, second.location_id, second.location_code, second.location_name) == ("B1", 9, "A-01", "A 区 01")
    assert second.aux_quantity == Decimal("40.0000")
    # 第三行换了仓库：不带原发料行的库位，落新仓库的库位；副数量按请求
    assert (third.warehouse_id, third.warehouse_name, third.batch_number) == (6, "六号仓", None)
    assert (third.aux_quantity, third.aux_unit) == (Decimal("5"), None)

    # 来源单据锁行、已发数量按合计扣减
    assert any(q.locked and q.kwargs.get("id") == 77 for q in _FakeOWO.queries)
    assert owo.issued_quantity == Decimal("13")
    owo.save.assert_awaited_once()

    # 库存按行入库：行仓库 / 批号 / 序列号 / 库位 / 批次日期 / 行级幂等键
    assert increase.await_count == 3
    calls = [call.kwargs for call in increase.await_args_list]
    assert [call["quantity"] for call in calls] == [Decimal("2"), Decimal("4"), Decimal("1")]
    assert [call["material_id"] for call in calls] == [101, 101, 101]
    assert calls[0]["batch_no"] == "B1-A" and calls[0]["serial_nos"] == ["SN1"]
    assert calls[0]["warehouse_id"] == 5 and calls[0]["to_warehouse_id"] == 5 and calls[0]["to_warehouse_name"] == "一号仓"
    assert calls[0]["location_id"] == 9 and calls[0]["location_code"] == "A-01"
    assert calls[0]["ledger_production_date"] == date(2026, 11, 1)
    assert calls[0]["source_type"] == "outsource_material_return" and calls[0]["source_doc_id"] == return_id
    assert calls[0]["source_doc_code"] == "OMR-20261207-0001" and calls[0]["movement_type"] == "other_inbound"
    assert calls[0]["operator_id"] == 42 and calls[0]["operator_name"] == "张三"
    assert [call["idempotency_key"] for call in calls] == [
        f"outsource_material_return:{return_id}:inc:501",
        f"outsource_material_return:{return_id}:inc:502",
        f"outsource_material_return:{return_id}:inc:503",
    ]
    assert calls[2]["warehouse_id"] == 6 and calls[2]["to_warehouse_name"] == "六号仓"
    assert calls[2]["location_id"] == 3 and calls[2]["location_code"] == "一号仓-整仓"

    # 响应：一张单据 + 三行明细 + 明细派生的合计
    assert result.created_count == 1
    assert result.returns[0].total_quantity == 7.0 and result.returns[0].total_items == 3
    assert result.returns[0].quantity_unit == "个" and result.returns[0].supplier_name == "供应商八"
    assert result.returns[0].lifecycle == {"status": "completed"}


async def test_batch_return_rejects_over_returnable_and_foreign_issue_line():
    _seed_returnable()
    _FakeOWO.saved = [_owo()]
    svc = _service()
    service_patch, return_lines_patch, issue_lines_patch = _patched_models()

    with service_patch, return_lines_patch, issue_lines_patch, _NO_CAPABILITY, patch(
        f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids", AsyncMock(return_value={})
    ), patch(f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair", AsyncMock(return_value=(3, "一号仓-整仓"))), _FINALIZE, patch(
        "apps.master_data.models.warehouse.StorageLocation.filter", lambda *a, **k: SimpleNamespace(
            values=AsyncMock(return_value=[])
        )
    ):
        with pytest.raises(ValidationError, match="发料单 OWI-11 物料 L101 退料数量 7 不能超过可退数量 6"):
            await svc.create_material_returns_batch(1, _batch([_line_create(1, 7)]), created_by=42)
        # 同一请求里同一发料行出现多行：可退量依次扣减
        with pytest.raises(ValidationError, match="退料数量 3 不能超过可退数量 2"):
            await svc.create_material_returns_batch(1, _batch([_line_create(1, 4), _line_create(1, 3)]), created_by=42)
        # 别的委外工单的发料行 / 不存在的发料行
        with pytest.raises(ValidationError, match="发料明细行 999 不在本次退料的范围内"):
            await svc.create_material_returns_batch(1, _batch([_line_create(999, 1)]), created_by=42)
    with pytest.raises(PydanticValidationError):
        OutsourceMaterialReturnLineCreate(issue_line_id=1, quantity=Decimal("0"))
    assert _FakeReturn.created == [] and _FakeReturnItem.bulk == []


async def test_batch_return_rejects_duplicate_explicit_code_and_missing_work_order():
    _seed_returnable()
    _FakeReturn.saved.append(SimpleNamespace(id=9, tenant_id=1, code="OMR-X", deleted_at=None, status="completed", outsource_work_order_id=77))
    _FakeOWO.saved = [_owo()]
    svc = _service()
    service_patch, return_lines_patch, issue_lines_patch = _patched_models()

    with service_patch, return_lines_patch, issue_lines_patch, _NO_CAPABILITY, patch(
        f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids", AsyncMock(return_value={})
    ), patch(f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair", AsyncMock(return_value=(3, "一号仓-整仓"))), _FINALIZE, patch(
        "apps.master_data.models.warehouse.StorageLocation.filter", lambda *a, **k: SimpleNamespace(
            values=AsyncMock(return_value=[])
        )
    ):
        with pytest.raises(ValidationError, match="委外退料单编码 OMR-X 已存在"):
            await svc.create_material_returns_batch(
                1, _batch([_line_create(1, 1)], code=" OMR-X "), created_by=42
            )
        # 委外工单必填由请求体校验；不存在 / 已删除的委外工单拦下
        with pytest.raises(PydanticValidationError):
            OutsourceMaterialReturnBatchCreate(outsource_work_order_id=None, lines=[_line_create(1, 1)])
        with pytest.raises(NotFoundError, match="委外工单ID 78 不存在"):
            await svc.create_material_returns_batch(
                1, _batch([_line_create(1, 1)], outsource_work_order_id=78), created_by=42
            )
        _FakeOWO.saved = [_owo(id=78, deleted_at=NOW)]
        with pytest.raises(NotFoundError, match="委外工单ID 78 不存在"):
            await svc.create_material_returns_batch(
                1, _batch([_line_create(1, 1)], outsource_work_order_id=78), created_by=42
            )
        # 自动编码接在当天已有最大序号之后
        _FakeReturn.saved = [
            SimpleNamespace(id=5, tenant_id=1, code="OMR-20261207-0007", deleted_at=None, status="completed", outsource_work_order_id=77),
            SimpleNamespace(id=6, tenant_id=1, code="OMR-20261206-0099", deleted_at=None, status="completed", outsource_work_order_id=77),
        ]
        assert await svc._next_return_code(1) == "OMR-20261207-0008"
    assert _FakeReturn.created == [] and _FakeReturnItem.bulk == []


async def test_legacy_single_line_request_spreads_across_issue_lines_in_order():
    _seed_returnable()
    owo = _owo()
    _FakeOWO.saved = [owo]
    svc = _service()
    convert, posting_kwargs = _posting_stub()
    service_patch, return_lines_patch, issue_lines_patch = _patched_models()

    def legacy(material_id, qty, *, issue_id=11, **extra):
        values = dict(
            outsource_work_order_id=77,
            outsource_work_order_code="WW77",
            outsource_material_issue_id=issue_id,
            material_id=material_id,
            material_code=f"L{material_id}",
            material_name="物料",
            quantity=Decimal(str(qty)),
            unit="个",
        )
        values.update(extra)
        return OutsourceMaterialReturnCreate(**values)

    with service_patch, return_lines_patch, issue_lines_patch, _NO_CAPABILITY, _LIFECYCLE, _FINALIZE, patch(
        f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids", AsyncMock(return_value={})
    ), patch(f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair", AsyncMock(return_value=(3, "一号仓-整仓"))), patch(
        "apps.master_data.models.warehouse.StorageLocation.filter", lambda *a, **k: SimpleNamespace(
            values=AsyncMock(return_value=[{"id": 3, "name": "整仓"}])
        )
    ), patch(
        "apps.kuaizhizao.services.inventory_service.InventoryService._increase_stock_no_atomic", AsyncMock()
    ) as increase, patch(
        f"{_WAREHOUSE_HELPERS}._convert_line_to_posting_quantities", convert
    ), patch(
        f"{_WAREHOUSE_HELPERS}._inventory_posting_call_kwargs", posting_kwargs
    ), patch(
        f"{_WAREHOUSE_HELPERS}._load_document_line_materials", AsyncMock(return_value={101: object()})
    ):
        # 指定发料单：按行号依次分摊到该发料单的螺栓行（第一行可退 6、第二行 5），10 = 6 + 4
        created = await svc.create_material_return(1, legacy(101, 10), created_by=42)
        # 指定发料单时退不完（该发料单只剩 1）拦下；不指定发料单则跨发料单继续分摊：1 + 2（发料单 12）
        with pytest.raises(ValidationError, match="退料数量不能超过可退数量 1"):
            await svc.create_material_return(1, legacy(101, 3), created_by=42)
        across = await svc.create_material_return(1, legacy(101, 3, issue_id=None), created_by=42)
        # 螺栓已全部退完 / 钢管一开始就没有可退量
        with pytest.raises(ValidationError, match="该物料在该委外工单下无可退数量"):
            await svc.create_material_return(1, legacy(101, 1), created_by=42)
        with pytest.raises(ValidationError, match="该物料在该委外工单下无可退数量"):
            await svc.create_material_return(1, legacy(102, 1), created_by=42)
        with pytest.raises(PydanticValidationError):
            legacy(101, 0)

    assert [(item.issue_line_id, item.quantity) for item in created.items] == [(1, Decimal("6")), (2, Decimal("4"))]
    assert created.code == "OMR-20261207-0001" and created.total_quantity == 10.0 and created.total_items == 2
    assert [(item.issue_line_id, item.outsource_material_issue_id, item.quantity) for item in across.items] == [
        (2, 11, Decimal("1")), (4, 12, Decimal("2")),
    ]
    assert across.code == "OMR-20261207-0002"
    assert increase.await_count == 4
    assert len(_FakeReturn.created) == 2
    # 两次退料都扣委外工单的已发数量：20 − 10 − 3
    assert owo.issued_quantity == Decimal("7")


# ==================== 行库位 / 批号默认值 ====================

class _LocationQuery:
    """库位主数据替身：StorageLocation.filter(**条件) → values / all。"""

    def __init__(self, rows, kwargs=None):
        self.rows = rows
        self.kwargs = dict(kwargs or {})

    def filter(self, *args, **kwargs):
        self.kwargs.update(kwargs)
        return self

    async def values(self, *args, **kwargs):
        return [{name: row[name] for name in args} for row in self.rows]

    async def all(self):
        return [
            SimpleNamespace(**row)
            for row in self.rows
            if all(_match_kw(row, key, expected) for key, expected in self.kwargs.items())
        ]


def _locations(rows):
    return lambda *args, **kwargs: _LocationQuery(rows, kwargs)


async def test_build_return_lines_follows_issue_line_batch_and_location_rules():
    source_rows = [
        _line(1, 1, 101, "L101", "螺栓", "个", 10, location_id=9, location_code="A-01", location_name="A 区 01", batch_number="B1", production_date=date(2026, 11, 1), expiry_date=date(2027, 11, 1)),
        _line(2, 2, 101, "L101", "螺栓", "个", 5, batch_number="B2"),
    ]
    location_calls = []

    async def resolve_location(tenant_id, **kwargs):
        location_calls.append((kwargs["warehouse_id"], kwargs["location_id"], kwargs["location_code"]))
        if kwargs["location_id"] == 12:
            return 12, "B-02"
        if kwargs["location_code"]:
            return None, kwargs["location_code"]  # 与真实助手一致：只给编码不定位
        return (3, "一号仓-整仓") if kwargs["warehouse_id"] == 5 else (21, "六号仓-整仓")

    require_location = AsyncMock(return_value=(31, "C-01"))
    locations = [
        {"id": 3, "name": "整仓", "code": "一号仓-整仓"},
        {"id": 12, "name": "B 区 02", "code": "B-02"},
        {"id": 21, "name": "六号仓整仓", "code": "六号仓-整仓"},
        {"id": 31, "name": "C 区 01", "code": "C-01"},
    ]
    svc = _service()
    with patch(
        f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids",
        AsyncMock(return_value={5: SimpleNamespace(id=5, name="一号仓"), 6: SimpleNamespace(id=6, name="六号仓")}),
    ), patch(f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair", resolve_location), patch(
        "apps.master_data.models.warehouse.StorageLocation.filter", _locations(locations)
    ), patch(f"{_WAREHOUSE_HELPERS}._require_line_location", require_location), _FINALIZE:
        rows = await svc._build_return_lines(
            1,
            [
                _line_create(1, 2),
                _line_create(2, 1),
                _line_create(1, 1, location_id=12),
                _line_create(2, 1, warehouse_id=6),
                _line_create(2, 1, location_code=" C-01 "),
                _line_create(2, 1, batch_number=" B9 ", production_date=date(2026, 12, 1)),
                _line_create(1, 1, location_id=12),
            ],
            issues=[_issue_row(11)],
            lines_by_issue={11: source_rows},
            alloc={1: Decimal("10"), 2: Decimal("5")},
        )

    # 没带库位：同仓退回原发料库位；发料行没有库位 → 落仓库默认库位；换仓不带原库位
    assert [(row.warehouse_id, row.warehouse_name, row.location_id, row.location_code, row.location_name) for row in rows] == [
        (5, "一号仓", 9, "A-01", "A 区 01"),
        (5, "一号仓", 3, "一号仓-整仓", "整仓"),
        (5, "一号仓", 12, "B-02", "B 区 02"),
        (6, "六号仓", 21, "六号仓-整仓", "六号仓整仓"),
        (5, "一号仓", 31, "C-01", "C 区 01"),
        (5, "一号仓", 3, "一号仓-整仓", "整仓"),
        (5, "一号仓", 12, "B-02", "B 区 02"),
    ]
    # 同仓同库位只解析一次；只给编码的先走共享助手再按编码定位
    assert location_calls == [(5, None, None), (5, 12, None), (6, None, None), (5, None, "C-01")]
    require_location.assert_awaited_once_with(1, 5, 31, material_label="L101", direction_label="入库")
    # 批号 / 批次日期默认沿用发料行，请求另填的优先
    assert [(row.batch_number, row.production_date, row.expiry_date) for row in rows] == [
        ("B1", date(2026, 11, 1), date(2027, 11, 1)),
        ("B2", None, None),
        ("B1", date(2026, 11, 1), date(2027, 11, 1)),
        ("B2", None, None),
        ("B2", None, None),
        ("B9", date(2026, 12, 1), None),
        ("B1", date(2026, 11, 1), date(2027, 11, 1)),
    ]
    assert [row.line_no for row in rows] == [1, 2, 3, 4, 5, 6, 7]
    assert [row.issue_line_id for row in rows] == [1, 2, 1, 2, 2, 2, 1]


async def test_locate_line_by_code_validates_warehouse_ownership():
    locations = [{"id": 31, "name": "C 区 01", "code": "C-01"}, {"id": 41, "name": "别处的 C-01", "code": "C-01"}, {"id": 3, "name": "整仓", "code": "一号仓-整仓"}]
    require_location = AsyncMock()
    with patch("apps.master_data.models.warehouse.StorageLocation.filter", _locations(locations)), patch(
        f"{_WAREHOUSE_HELPERS}._require_line_location", require_location
    ):
        # 同名编码的库位有多个：逐个校验归属，取属于该仓的那个
        require_location.side_effect = [ValidationError("物料 的入库库位不属于所选入库仓库"), (41, "C-01")]
        assert await _locate_line_location_by_code(
            1, warehouse_id=6, code="C-01", material_label="L101", direction_label="入库"
        ) == (41, "C-01")
        require_location.side_effect = ValidationError("物料 的入库库位不属于所选入库仓库")
        with pytest.raises(ValidationError, match="物料 L101 的入库库位 C-01 不存在或不属于所选仓库"):
            await _locate_line_location_by_code(1, warehouse_id=5, code="C-01", material_label="L101", direction_label="入库")
        with pytest.raises(ValidationError, match="物料 L101 须指定入库仓库"):
            await _locate_line_location_by_code(1, warehouse_id=None, code="C-01", material_label="L101", direction_label="入库")
    assert require_location.await_count == 4  # 同名编码两个库位各校验一次 × 两轮


# ==================== 取单（来源行 = 发料明细行） ====================

def _pull_stubs(allowed=True):
    """取单服务在函数内从模型模块取类：把模型模块里的引用换成替身，再打桩分页与能力判定。"""
    async def paginate(tenant_id, lines, skip, limit):
        return {"data": lines[skip: skip + limit], "total": len(lines)}

    return (
        patch.multiple(
            model_module,
            OutsourceWorkOrder=_FakeOWO,
            OutsourceMaterialIssue=_FakeIssue,
            OutsourceMaterialIssueItem=_FakeItem,
        ),
        patch(
            "apps.kuaizhizao.services.document_action_policy.outsource_work_order.derive_outsource_work_order_capabilities",
            lambda owo: SimpleNamespace(push_outsource_material_return=SimpleNamespace(allowed=allowed)),
        ),
        patch("apps.kuaizhizao.utils.inventory_helper.paginate_pull_lines_with_stock", paginate),
    )


async def test_pull_lines_list_one_row_per_issue_line_with_returnable_quantity():
    _seed_returnable()
    _FakeOWO.saved = [_owo()]
    pull_svc = WarehouseWoOutsourcePullService()
    service_patch, return_lines_patch, issue_lines_patch = _patched_models()
    model_patch, capability_patch, page_patch = _pull_stubs()

    with service_patch, return_lines_patch, issue_lines_patch, model_patch, capability_patch, page_patch:
        result = await pull_svc._list_outsource_material_return_lines(
            1, skip=0, limit=20, keyword=None, outsource_work_order_id=77, pullable_only=False
        )
        pullable = await pull_svc._list_outsource_material_return_lines(
            1, skip=0, limit=20, keyword="螺栓", outsource_work_order_id=None, pullable_only=True
        )

    # 一行 = 一条发料明细行（id 即发料明细行 ID，退料行按它回链），按委外工单 / 发料单 / 行排序；
    # 不限可退时已退完的行也列出（剩余 0，不可勾选）
    assert result["total"] == 4
    assert [(row["id"], row["outsource_material_issue_id"], row["outsource_material_issue_code"]) for row in result["data"]] == [
        (1, 11, "OWI-11"), (2, 11, "OWI-11"), (3, 11, "OWI-11"), (4, 12, "OWI-12"),
    ]
    first = result["data"][0]
    assert (first["pull_type"], first["outsource_work_order_id"], first["outsource_work_order_code"]) == (
        "outsource_material_return", 77, "WW77",
    )
    assert (first["material_id"], first["material_code"], first["unit"], first["batch_number"]) == (101, "L101", "个", "B1")
    assert (first["warehouse_id"], first["warehouse_name"], first["location_id"], first["location_code"]) == (5, "一号仓", 9, "A-01")
    # 已发 / 已退 / 可退，副数量按发料行副数量折算（100 盒 × 已退 4/10）
    assert (first["suggested_quantity"], first["pushed_quantity"], first["remaining_quantity"]) == (10.0, 4.0, 6.0)
    assert (first["suggested_aux_quantity"], first["pushed_aux_quantity"], first["remaining_aux_quantity"], first["aux_unit"]) == (
        100.0, 40.0, 60.0, "盒",
    )
    fully = result["data"][2]
    assert (fully["suggested_quantity"], fully["pushed_quantity"], fully["remaining_quantity"]) == (20.0, 20.0, 0.0)
    # 只列可退行时已退完的钢管行不出现；关键词按行物料匹配（螺栓 = 发料单 11 两行 + 发料单 12 一行）
    assert [row["id"] for row in pullable["data"]] == [1, 2, 4] and pullable["total"] == 3


async def test_pull_to_return_creates_one_document_per_work_order():
    _seed_returnable()
    # 第二张委外工单（78）下还有一张发料单 13 的发料行
    _FakeIssue.saved.append(_issue_row(13, owo_id=78, code="OWI-13"))
    _FakeItem.saved.append(_line(5, 1, 102, "L102", "钢管", "千克", 8, issue_id=13))
    _FakeOWO.saved = [_owo(), _owo(id=78, code="WW78")]
    pull_svc = WarehouseWoOutsourcePullService()
    service_patch, return_lines_patch, issue_lines_patch = _patched_models()
    model_patch, capability_patch, page_patch = _pull_stubs()
    create_batch = AsyncMock(
        side_effect=[
            SimpleNamespace(returns=[SimpleNamespace(id=901, code="OMR-901")]),
            SimpleNamespace(returns=[SimpleNamespace(id=902, code="OMR-902")]),
        ]
    )

    with service_patch, return_lines_patch, issue_lines_patch, model_patch, capability_patch, page_patch, patch(
        "apps.kuaizhizao.services.outsource_material_return_service.OutsourceMaterialReturnService.create_material_returns_batch",
        create_batch,
    ):
        created = await pull_svc._create_outsource_material_returns(1, [5, 4, 2, 1], created_by=42)
        with pytest.raises(BusinessLogicError, match="物料 L102 已无剩余可退数量"):
            await pull_svc._create_outsource_material_returns(1, [3], created_by=42)
        with pytest.raises(BusinessLogicError, match="请至少选择一条可退料发料明细"):
            await pull_svc._create_outsource_material_returns(1, [], created_by=42)
        with pytest.raises(BusinessLogicError, match="没有可退料的发料明细"):
            await pull_svc._create_outsource_material_returns(1, [999], created_by=42)

    # 选中的发料行按委外工单归并：每张工单一张多行退料单，每行退该发料行的全部可退量
    assert create_batch.await_count == 2
    first_call, second_call = [call.args for call in create_batch.await_args_list]
    assert first_call[0] == 1 and first_call[2] == 42
    first_batch, second_batch = first_call[1], second_call[1]
    assert (first_batch.outsource_work_order_id, first_batch.outsource_work_order_code) == (77, "WW77")
    assert [(line.issue_line_id, line.quantity, line.warehouse_id, line.location_id) for line in first_batch.lines] == [
        (1, Decimal("6"), None, None), (2, Decimal("5"), None, None), (4, Decimal("2"), None, None),
    ]
    assert (second_batch.outsource_work_order_id, second_batch.outsource_work_order_code) == (78, "WW78")
    assert [(line.issue_line_id, line.quantity) for line in second_batch.lines] == [(5, Decimal("8"))]
    assert created == {
        "success": True,
        "message": "转单成功，共生成 2 张委外退料单",
        "return_id": 901,
        "return_code": "OMR-901",
        "returns": [{"return_id": 901, "return_code": "OMR-901"}, {"return_id": 902, "return_code": "OMR-902"}],
    }


# ==================== 列表 / 详情 ====================

def _return_detail(return_id, **overrides):
    values = dict(
        id=return_id, tenant_id=1, uuid="u", code=f"OMR-{return_id}", status="completed", deleted_at=None,
        outsource_work_order_id=77, outsource_work_order_code="WW77", outsource_material_issue_id=11,
        material_id=101, material_code="L101", material_name="螺栓", quantity=Decimal("5"), unit="个",
        warehouse_id=5, warehouse_name="一号仓", location_id=9, batch_number="B1",
        supplier_id=8, supplier_code="S008", supplier_name="供应商八", supplier_contact=None, supplier_phone=None,
        department_id=None, department_name=None, attachments=None,
        returned_at=NOW, returned_by=42, returned_by_name="张三", remarks=None,
        created_by=1, created_by_name="系统", updated_by=None, updated_by_name=None, created_at=NOW, updated_at=NOW,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


async def test_list_keyword_matches_line_material_not_only_header():
    _FakeReturn.saved = [_return_detail(1), _return_detail(2, code="OMR-2", created_at=datetime(2026, 12, 6, 9, 0, 0))]
    _FakeReturnItem.saved = [
        _return_line(1, 1, 11, 1, 101, 4),
        _return_line(2, 1, 11, 3, 102, 1),
        _return_line(3, 2, 11, 4, 101, 5),
    ]
    _FakeReturnItem.saved[1].material_unit = "千克"
    _FakeIssue.saved = [_issue_row(11)]
    svc = _service()
    service_patch, return_lines_patch, issue_lines_patch = _patched_models()

    with service_patch, return_lines_patch, issue_lines_patch, _LIFECYCLE, patch(
        "apps.kuaizhizao.services.document_action_policy.enricher.enrich_inbound_hub_list_capabilities",
        _HUB_CAPABILITIES,
    ):
        result = await svc.list_material_returns(1, keyword=" L102 ")
        empty = await svc.list_material_returns(1, keyword="不存在的物料")
        detail = await svc.get_material_return(1, 1)
        with pytest.raises(NotFoundError, match="委外退料单ID 9 不存在"):
            await svc.get_material_return(1, 9)

    # 表头物料只是首行（螺栓）：第二行是钢管的退料单也要搜出来
    keyword_q = _FakeReturnItem.queries[0].args[0]
    assert [d for d in _flatten_q(keyword_q) if d] == [
        {"material_code__icontains": "L102"},
        {"material_name__icontains": "L102"},
    ]
    header_q = next(q.args[0] for q in _FakeReturn.queries if q.args)
    assert {"id__in": [1]} in _flatten_q(header_q)
    assert {"code__icontains": "L102"} in _flatten_q(header_q)

    assert len(result) == 1 and empty == []
    listed = result[0]
    assert listed.id == 1 and listed.supplier_name == "供应商八"
    assert [(item.id, item.material_id, item.quantity) for item in listed.items] == [(1, 101, Decimal("4")), (2, 102, Decimal("1"))]
    # 合计 / 行数 / 单位由明细派生，不拿表头顶替（表头只记了首行 5）
    assert listed.total_quantity == 5.0 and listed.total_items == 2 and listed.quantity_unit is None
    assert detail.items[1].material_id == 102
    # 明细行带出所退发料单的编码（列表 / 详情展示用）
    assert listed.items[0].outsource_material_issue_code == "OWI-11"
    assert detail.items[0].outsource_material_issue_code == "OWI-11"
    # 入库 Hub 列表的行数按明细行传
    assert [call.kwargs["item_counts"] for call in _HUB_CAPABILITIES.call_args_list] == [{1: 2}, {}]
    assert {call.args[2] for call in _HUB_CAPABILITIES.call_args_list} == {"outsource_material_return"}


# ==================== Schema ====================

def test_return_line_schema_requires_issue_line_and_positive_quantity():
    with pytest.raises(PydanticValidationError):
        OutsourceMaterialReturnLineCreate(quantity=Decimal("1"))
    with pytest.raises(PydanticValidationError):
        OutsourceMaterialReturnBatchCreate(outsource_work_order_id=77, lines=[])
    assert OutsourceMaterialReturnLineCreate(issue_line_id=1, quantity=Decimal("1")).location_id is None
