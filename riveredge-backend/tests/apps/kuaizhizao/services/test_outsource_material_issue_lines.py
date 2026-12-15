"""委外发料转明细级（服务级，无库：查询全部打桩；create / bulk_create 的入参按真实模型字段校验）。

覆盖：一次发料生成一张多行单据、表头首行与合计兼容值、按行过账（库位作用域 / 行级幂等键）、
同物料多行合并后校验待发上限、行快照（规格型号 / 成本 / 库位缓存）、旧的单行请求、工序委外路径、
按物料统计读明细行、关键词搜明细行、净发数量扣掉已完成的退料明细。
退料明细本身的用例在 test_outsource_return_lines.py。
"""

from contextlib import asynccontextmanager, contextmanager
from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from pydantic import ValidationError as PydanticValidationError
from tortoise.queryset import Q

import apps.kuaizhizao.services.outsource_issue_lines as lines_module
import apps.kuaizhizao.services.outsource_material_issue_service as issue_module
import apps.kuaizhizao.services.outsource_return_lines as return_lines_module
from apps.kuaizhizao.models.outsource_order import OutsourceOrder
from apps.kuaizhizao.models.outsource_work_order import (
    OutsourceMaterialIssue,
    OutsourceMaterialIssueItem,
    OutsourceMaterialReturn,
    OutsourceMaterialReturnItem,
    OutsourceWorkOrder,
)
from apps.kuaizhizao.schemas.outsource_work_order import (
    OutsourceMaterialIssueBatchCreate,
    OutsourceMaterialIssueCreate,
    OutsourceMaterialIssueLineCreate,
)
from apps.kuaizhizao.services.outsource_material_issue_service import (
    OutsourceMaterialIssueService,
    derive_issue_totals,
    issue_header_compat_fields,
    normalize_issue_serial_numbers,
    resolve_issue_line_material_snapshots,
    supplier_snapshot_fields,
)
from infra.exceptions.exceptions import NotFoundError, ValidationError

pytestmark = pytest.mark.asyncio

NOW = datetime(2026, 12, 7, 10, 0, 0)
_MISSING = object()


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
    if op == "not":
        return value is not expected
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
    bulk: list = []
    saved: list = []
    next_id = 1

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
        return SimpleNamespace(refresh_from_db=AsyncMock(), **values)

    @classmethod
    async def bulk_create(cls, rows):
        cls.bulk.append(list(rows))

    @classmethod
    def reset(cls):
        cls.queries = []
        cls.created = []
        cls.bulk = []
        cls.saved = []
        cls.next_id = 1


class _FakeOWO(_FakeModel):
    real = OutsourceWorkOrder


class _FakeOO(_FakeModel):
    real = OutsourceOrder


class _FakeIssue(_FakeModel):
    real = OutsourceMaterialIssue


class _FakeItem(_FakeModel):
    real = OutsourceMaterialIssueItem


class _FakeReturn(_FakeModel):
    real = OutsourceMaterialReturn


class _FakeReturnItem(_FakeModel):
    real = OutsourceMaterialReturnItem


ALL_FAKES = (_FakeOWO, _FakeOO, _FakeIssue, _FakeItem, _FakeReturn, _FakeReturnItem)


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
    batch_number=None,
    unit_cost=None,
    serial_numbers=None,
):
    row = OutsourceMaterialIssueItem(
        tenant_id=1,
        issue_id=issue_id,
        line_no=line_no,
        material_id=material_id,
        material_code=code,
        material_name=name,
        material_spec=f"规格{code}",
        material_model=None,
        material_unit=unit,
        quantity=Decimal(str(qty)),
        unit_cost=Decimal(str(unit_cost)) if unit_cost is not None else None,
        warehouse_id=warehouse_id,
        warehouse_name=warehouse_name,
        location_id=location_id,
        location_code=location_code,
        location_name="",
        batch_number=batch_number,
        serial_numbers=serial_numbers,
    )
    row.id = line_id
    return row


def _issue_row(issue_id, *, tenant_id=1, owo_id=77, oo_id=None, status="completed", code="OWI-1"):
    return SimpleNamespace(
        id=issue_id, tenant_id=tenant_id, code=code, status=status, deleted_at=None,
        outsource_work_order_id=owo_id, outsource_order_id=oo_id,
    )


def _owo(**overrides):
    values = dict(
        id=77, code="WW77", tenant_id=1, deleted_at=None,
        supplier_id=8, supplier_code=" S008 ", supplier_name="供应商八",
        supplier_contact="王经理", supplier_phone="13800000000",
        issued_quantity=Decimal("3"), status="released", actual_start_date=None,
    )
    values.update(overrides)
    return SimpleNamespace(save=AsyncMock(), **values)


def _batch(lines, **overrides):
    values = dict(
        outsource_work_order_id=77,
        outsource_work_order_code="WW77",
        issued_at=NOW,
        remarks="首次发料",
        attachments=[{"name": "发料清单.pdf", "url": "/files/a.pdf"}],
        lines=lines,
    )
    values.update(overrides)
    return OutsourceMaterialIssueBatchCreate(**values)


def _line_create(material_id, code, name, unit, qty, **extra):
    values = dict(
        material_id=material_id,
        material_code=code,
        material_name=name,
        quantity=Decimal(str(qty)),
        material_unit=unit,
        warehouse_id=5,
        warehouse_name="一号仓",
    )
    values.update(extra)
    return OutsourceMaterialIssueLineCreate(**values)


@contextmanager
def _patched_models():
    """发料服务、发料明细读取、已退数量读取三个模块里的模型引用一起换成替身。"""
    with patch.multiple(
        issue_module,
        OutsourceWorkOrder=_FakeOWO,
        OutsourceOrder=_FakeOO,
        OutsourceMaterialIssue=_FakeIssue,
        OutsourceMaterialIssueItem=_FakeItem,
        in_transaction=_tx,
        Tortoise=SimpleNamespace(get_connection=lambda name: SimpleNamespace(execute_query=AsyncMock())),
    ), patch.multiple(
        lines_module,
        OutsourceMaterialIssue=_FakeIssue,
        OutsourceMaterialIssueItem=_FakeItem,
    ), patch.multiple(
        return_lines_module,
        OutsourceMaterialIssue=_FakeIssue,
        OutsourceMaterialReturn=_FakeReturn,
        OutsourceMaterialReturnItem=_FakeReturnItem,
    ):
        yield


def _service_with_stubs(line_rows, materials):
    svc = OutsourceMaterialIssueService()
    svc.get_user_info = AsyncMock(return_value={"name": "张三"})
    svc._bom_required_qty_by_material = AsyncMock(return_value={101: Decimal("100"), 102: Decimal("40")})
    svc._bom_required_qty_for_outsource_order = AsyncMock(return_value={101: Decimal("100")})
    svc._build_issue_lines = AsyncMock(return_value=(line_rows, materials))
    return svc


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


_NO_CAPABILITY = patch(
    "apps.kuaizhizao.services.document_action_policy.outsource_work_order.assert_outsource_work_order_capability",
    lambda *a, **k: None,
)
_DEPARTMENT = patch(
    "apps.kuaizhizao.utils.document_staff_snapshot.snapshot_department_field",
    AsyncMock(return_value={"department_id": 3, "department_name": "生产三部"}),
)


# ==================== 纯函数 ====================

def test_derive_issue_totals_sums_lines_and_detects_mixed_units():
    lines = [
        _line(1, 1, 101, "L101", "螺栓", "个", 10),
        _line(2, 2, 101, "L101", "螺栓", "个", 5, batch_number="B2"),
        _line(3, 3, 102, "L102", "钢管", "千克", "20.5"),
    ]
    assert derive_issue_totals(lines) == {
        "quantity": Decimal("35.5"),
        "total_quantity": 35.5,
        "total_items": 3,
        "quantity_unit": None,
    }
    assert derive_issue_totals(lines[:2])["quantity_unit"] == "个"
    assert derive_issue_totals([]) == {
        "quantity": Decimal("0"),
        "total_quantity": 0.0,
        "total_items": 0,
        "quantity_unit": None,
    }


def test_issue_header_compat_fields_take_first_line():
    first = _line(1, 1, 101, "L101", "螺栓", "个", 10, location_id=9, location_code="A-01", batch_number="B1", unit_cost="2.5")
    fields = issue_header_compat_fields(first)
    assert fields["material_id"] == 101 and fields["unit"] == "个"
    assert fields["issue_unit_cost"] == Decimal("2.5")
    # 库位没有名称快照时用编码顶上
    assert fields["location_id"] == 9 and fields["location_name"] == "A-01"
    assert fields["batch_number"] == "B1"


def test_normalize_issue_serial_numbers():
    assert normalize_issue_serial_numbers(None) is None
    assert normalize_issue_serial_numbers(["  SN1 ", "", "SN2"]) == ["SN1", "SN2"]
    assert normalize_issue_serial_numbers("SN1, SN2") == ["SN1", "SN2"]
    assert normalize_issue_serial_numbers(["   "]) is None


def test_supplier_snapshot_fields_trim_and_blank_to_none():
    fields = supplier_snapshot_fields(
        SimpleNamespace(supplier_id=8, supplier_code=" S008 ", supplier_name="供应商八", supplier_contact=None, supplier_phone="  ")
    )
    assert fields == {
        "supplier_id": 8,
        "supplier_code": "S008",
        "supplier_name": "供应商八",
        "supplier_contact": None,
        "supplier_phone": None,
    }


def test_line_material_snapshots_cost_from_material_defaults():
    with_cost = SimpleNamespace(specification=" 规格A ", model="M-1", defaults={"standard_cost": "2.50"}, source_config=None)
    no_cost = SimpleNamespace(specification=None, model=None, defaults=None, source_config={"purchase_price": "0"})
    snapshots = resolve_issue_line_material_snapshots({1: with_cost, 2: no_cost})
    assert snapshots[1] == {"material_spec": "规格A", "material_model": "M-1", "unit_cost": Decimal("2.50")}
    assert snapshots[2] == {"material_spec": None, "material_model": None, "unit_cost": None}


# ==================== 待发上限：同物料多行合并 ====================

async def test_pending_limit_compares_material_total_and_skips_non_bom_material():
    svc = OutsourceMaterialIssueService()
    kwargs = dict(
        required_map={101: Decimal("12")},
        net_issued={101: Decimal("5")},
        labels={101: "螺栓"},
    )
    # 待发 7：两行合计 7 放行；BOM 外物料不按配方卡
    await svc._assert_within_bom_pending(**kwargs, requested_by_material={101: Decimal("7"), 999: Decimal("1000")})
    # 两行合计 8 超过待发 7：拦截
    with pytest.raises(ValidationError, match="物料 螺栓 发料数量 8 不能超过待发数量 7"):
        await svc._assert_within_bom_pending(**kwargs, requested_by_material={101: Decimal("8")})


# ==================== 建单：一张多行单据 ====================

async def test_batch_issue_creates_one_document_with_lines_and_posts_per_line():
    lines = [
        _line(101, 1, 101, "L101", "螺栓", "个", 10, location_id=9, location_code="A-01", batch_number="B1", serial_numbers=["SN1", "SN2"]),
        _line(102, 2, 101, "L101", "螺栓", "个", 5, batch_number="B2"),
        _line(103, 3, 102, "L102", "钢管", "千克", 20, location_id=3, location_code="WH-整仓"),
    ]
    _FakeItem.saved = list(lines)
    owo = _owo()
    _FakeOWO.saved = [owo]
    svc = _service_with_stubs(lines, {101: object(), 102: object()})
    convert, posting_kwargs = _posting_stub()
    decrease = AsyncMock()

    with _patched_models(), _NO_CAPABILITY, _DEPARTMENT, patch(
        "apps.kuaizhizao.services.inventory_service.InventoryService._decrease_stock_no_atomic", decrease
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._convert_line_to_posting_quantities", convert
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._inventory_posting_call_kwargs", posting_kwargs
    ):
        result = await svc.create_material_issues_batch(
            1,
            _batch(
                [
                    _line_create(101, "L101", "螺栓", "个", 10),
                    _line_create(101, "L101", "螺栓", "个", 5, batch_number="B2"),
                    _line_create(102, "L102", "钢管", "千克", 20),
                ],
                department_id=3,
            ),
            created_by=42,
        )

    # 一张单据：表头是首行兼容值 + 明细合计 + 供应商快照 + 附件
    assert len(_FakeIssue.created) == 1
    header = _FakeIssue.created[0]
    issue_id = result.issues[0].id
    assert header["code"].startswith("OWI-")
    assert header["quantity"] == Decimal("35")
    assert (header["material_id"], header["unit"], header["location_id"], header["batch_number"]) == (101, "个", 9, "B1")
    assert (header["warehouse_id"], header["warehouse_name"]) == (5, "一号仓")
    assert (header["supplier_id"], header["supplier_code"], header["supplier_name"]) == (8, "S008", "供应商八")
    assert header["supplier_contact"] == "王经理"
    assert header["department_id"] == 3
    assert header["attachments"] == [{"name": "发料清单.pdf", "url": "/files/a.pdf"}]
    assert header["status"] == "completed" and header["issued_by"] == 42 and header["issued_by_name"] == "张三"
    assert header["outsource_work_order_id"] == 77

    # 明细一次 bulk_create，行都挂上单据 ID
    assert len(_FakeItem.bulk) == 1
    assert [row.issue_id for row in _FakeItem.bulk[0]] == [issue_id] * 3

    # 来源单据锁行、已发数量累加、进入在制
    assert any(q.locked and q.kwargs.get("id") == 77 for q in _FakeOWO.queries)
    assert owo.issued_quantity == Decimal("38")
    assert owo.status == "in_progress"
    owo.save.assert_awaited_once()

    # 待发上限只校验一次，且按物料合并（101 = 10 + 5）
    svc._bom_required_qty_by_material.assert_awaited_once()

    # 库存按行过账：行仓库 / 批号 / 序列号 / 库位作用域 / 行级幂等键
    assert decrease.await_count == 3
    first, second, third = [call.kwargs for call in decrease.await_args_list]
    assert first["material_id"] == 101 and first["quantity"] == Decimal("10") and first["batch_no"] == "B1"
    assert first["serial_nos"] == ["SN1", "SN2"]
    assert first["location_id"] == 9 and first["location_code"] == "A-01" and first["location_scoped"] is True
    assert first["idempotency_key"] == f"outsource_material_issue:{issue_id}:dec:101"
    assert first["source_type"] == "outsource_material_issue" and first["source_doc_id"] == issue_id
    assert first["work_order_id"] == 77 and first["work_order_code"] == "WW77"
    assert first["warehouse_id"] == 5 and first["from_warehouse_name"] == "一号仓"
    assert second["batch_no"] == "B2" and second["serial_nos"] is None and second["location_scoped"] is False
    assert third["location_scoped"] is False  # 整仓库位不按单库位硬拦

    # 响应：一张单据 + 三行明细 + 派生合计
    assert result.created_count == 1
    issue = result.issues[0]
    assert issue.total_quantity == 35.0 and issue.total_items == 3 and issue.quantity_unit is None
    assert [(item.id, item.line_no, item.material_code, item.quantity, item.material_unit) for item in issue.items] == [
        (101, 1, "L101", Decimal("10"), "个"),
        (102, 2, "L101", Decimal("5"), "个"),
        (103, 3, "L102", Decimal("20"), "千克"),
    ]
    assert issue.supplier_name == "供应商八" and issue.department_id == 3
    assert issue.items[0].serial_numbers == ["SN1", "SN2"]


async def test_batch_issue_for_outsource_order_posts_against_production_work_order():
    from apps.kuaizhizao.models.work_order import WorkOrder

    lines = [_line(201, 1, 101, "L101", "螺栓", "个", 10)]
    _FakeItem.saved = list(lines)
    oo = SimpleNamespace(
        id=55, code="GW55", tenant_id=1, deleted_at=None, work_order_id=900,
        supplier_id=8, supplier_code="S008", supplier_name="供应商八", supplier_contact=None, supplier_phone=None,
    )
    _FakeOO.saved = [oo]
    production_wo = SimpleNamespace(id=900, code="GD900")
    work_order_query = SimpleNamespace(first=AsyncMock(return_value=production_wo))
    svc = _service_with_stubs(lines, {101: object()})
    convert, posting_kwargs = _posting_stub()
    decrease = AsyncMock()

    with _patched_models(), patch(
        "apps.kuaizhizao.services.document_action_policy.outsource_order.assert_outsource_order_push_issue",
        lambda *a, **k: None,
    ), patch.object(WorkOrder, "filter", lambda *a, **k: work_order_query), patch(
        "apps.kuaizhizao.services.inventory_service.InventoryService._decrease_stock_no_atomic", decrease
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._convert_line_to_posting_quantities", convert
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._inventory_posting_call_kwargs", posting_kwargs
    ):
        result = await svc.create_material_issues_batch(
            1,
            _batch(
                [_line_create(101, "L101", "螺栓", "个", 10)],
                outsource_work_order_id=None,
                outsource_work_order_code=None,
                outsource_order_id=55,
                outsource_order_code="GW55",
            ),
            created_by=42,
        )

    header = _FakeIssue.created[0]
    assert header["outsource_order_id"] == 55 and header["outsource_order_code"] == "GW55"
    assert header.get("outsource_work_order_id") is None
    assert any(q.locked for q in _FakeOO.queries)
    # 工序委外发料：台账行记生产工单
    assert decrease.await_args.kwargs["work_order_id"] == 900
    assert decrease.await_args.kwargs["work_order_code"] == "GD900"
    assert svc._build_issue_lines.await_args.kwargs["require_line_warehouse"] is False
    svc._bom_required_qty_for_outsource_order.assert_awaited_once()
    assert result.created_count == 1 and len(result.issues[0].items) == 1


async def test_batch_issue_validates_source_and_quantity():
    svc = _service_with_stubs([], {})
    good = [_line_create(101, "L101", "螺栓", "个", 1)]
    with _patched_models():
        with pytest.raises(ValidationError, match="只能二选一"):
            await svc.create_material_issues_batch(1, _batch(good, outsource_order_id=55), created_by=1)
        with pytest.raises(ValidationError, match="委外工单ID不能为空"):
            await svc.create_material_issues_batch(1, _batch(good, outsource_work_order_id=None), created_by=1)
    with pytest.raises(PydanticValidationError):
        OutsourceMaterialIssueLineCreate(
            material_id=101, material_code="L101", material_name="螺栓", quantity=Decimal("0"), material_unit="个"
        )
        # 旧请求体把单位放在 unit 键上，照收
        assert OutsourceMaterialIssueLineCreate(
            material_id=101, material_code="L101", material_name="螺栓", quantity=Decimal("1"), unit="个"
        ).material_unit == "个"
    assert _FakeIssue.created == [] and _FakeItem.bulk == []


async def test_batch_issue_rejects_duplicate_explicit_code():
    lines = [_line(301, 1, 101, "L101", "螺栓", "个", 1)]
    _FakeItem.saved = list(lines)
    _FakeOWO.saved = [_owo()]
    _FakeIssue.saved = [_issue_row(99, owo_id=None, code="OWI-X")]
    svc = _service_with_stubs(lines, {101: object()})

    with _patched_models(), _NO_CAPABILITY:
        with pytest.raises(ValidationError, match="委外发料单编码 OWI-X 已存在"):
            await svc.create_material_issues_batch(
                1, _batch([_line_create(101, "L101", "螺栓", "个", 1)], code="OWI-X"), created_by=1
            )
    assert _FakeIssue.created == []


async def test_legacy_single_line_request_creates_one_line_document():
    lines = [_line(401, 1, 101, "L101", "螺栓", "个", 4, batch_number="B1", serial_numbers=["SN1"])]
    _FakeItem.saved = list(lines)
    _FakeOWO.saved = [_owo()]
    svc = _service_with_stubs(lines, {101: object()})
    convert, posting_kwargs = _posting_stub()
    decrease = AsyncMock()

    with _patched_models(), _NO_CAPABILITY, patch(
        "apps.kuaizhizao.services.inventory_service.InventoryService._decrease_stock_no_atomic", decrease
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._convert_line_to_posting_quantities", convert
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._inventory_posting_call_kwargs", posting_kwargs
    ):
        issue = await svc.create_material_issue(
            1,
            OutsourceMaterialIssueCreate(
                outsource_work_order_id=77,
                outsource_work_order_code="WW77",
                material_id=101,
                material_code="L101",
                material_name="螺栓",
                quantity=Decimal("4"),
                unit="个",
                warehouse_id=5,
                warehouse_name="一号仓",
                batch_number="B1",
                serial_numbers=["SN1"],
            ),
            created_by=42,
        )
    assert decrease.await_count == 1
    assert decrease.await_args.kwargs["serial_nos"] == ["SN1"]
    assert issue.total_items == 1 and issue.total_quantity == 4.0 and issue.quantity_unit == "个"
    sent_line = svc._build_issue_lines.await_args.args[1][0]
    assert (sent_line.material_id, sent_line.batch_number, sent_line.serial_numbers) == (101, "B1", ["SN1"])
    assert svc._build_issue_lines.await_args.kwargs["require_line_warehouse"] is True


# ==================== 行快照 ====================

def _materials():
    return {
        101: SimpleNamespace(id=101, specification=" 规格A ", model="M-A", defaults={"standard_cost": "2.5"}, source_config=None),
        102: SimpleNamespace(id=102, specification=None, model=None, defaults=None, source_config=None),
    }


_WAREHOUSE_HELPERS = "apps.kuaizhizao.services.warehouse_service"


async def test_build_issue_lines_resolves_snapshots_and_caches_location_lookup():
    location_calls = []

    async def resolve_location(tenant_id, **kwargs):
        location_calls.append((kwargs["warehouse_id"], kwargs["location_id"], kwargs["location_code"]))
        if kwargs["location_id"] == 9:
            return 9, "A-01"
        return 3, "WH-整仓"

    finalize = AsyncMock()
    location_query = SimpleNamespace(values=AsyncMock(return_value=[{"id": 9, "name": "A 区 01"}, {"id": 3, "name": "整仓"}]))

    with patch(f"{_WAREHOUSE_HELPERS}._load_document_line_materials", AsyncMock(return_value=_materials())), patch(
        f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids",
        AsyncMock(return_value={5: SimpleNamespace(id=5, name="一号仓")}),
    ), patch(f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair", resolve_location), patch.object(
        issue_module, "require_finance_orm", lambda: None
    ), patch(
        "apps.kuaizhizao.utils.production_line_fields.finalize_production_lines", finalize
    ), patch(
        "apps.master_data.models.warehouse.StorageLocation.filter", lambda *a, **k: location_query
    ):
        rows, materials = await OutsourceMaterialIssueService()._build_issue_lines(
            1,
            [
                # 旧行把库位编码放在 location_name 里，也认
                _line_create(101, "L101", "螺栓", "个", 10, location_id=9, location_name="A-01", batch_number=" B1 ", serial_numbers=["SN1", " "], notes=" 首批 "),
                _line_create(101, "L101", "螺栓", "个", 5, location_id=9, location_code="A-01"),
                _line_create(102, "L102", "钢管", "千克", 20),
                # 「未分库位」哨兵：显式无库位
                _line_create(102, "L102", "钢管", "千克", 3, location_id=0),
            ],
            default_warehouse_id=None,
            default_warehouse_name=None,
            require_line_warehouse=True,
        )

    assert set(materials) == {101, 102}
    # 规格 / 型号 / 成本取物料主数据；单位与数量取请求
    assert (rows[0].material_spec, rows[0].material_model, rows[0].unit_cost) == ("规格A", "M-A", Decimal("2.5"))
    assert (rows[2].material_spec, rows[2].unit_cost) == (None, None)
    assert (rows[1].material_unit, rows[1].quantity) == ("个", Decimal("5"))
    # 库位：旧请求的 location_name 当编码用；同仓同库位只解析一次；名称取库位主数据
    assert (rows[0].location_id, rows[0].location_code, rows[0].location_name) == (9, "A-01", "A 区 01")
    assert location_calls == [(5, 9, "A-01")]
    # 没带库位的行不去取仓库默认库位（取单转单 / 一键发料不带库位，存量库存多数没有库位维度，
    # 按默认库位扣会报库存不足）：行上留空，过账走仓级 FIFO；「未分库位」哨兵 0 同样留空
    assert (rows[2].location_id, rows[2].location_code, rows[2].location_name) == (None, None, None)
    assert (rows[3].location_id, rows[3].location_code, rows[3].location_name) == (None, None, None)
    # 序列号 / 批号 / 行备注去空白
    assert rows[0].serial_numbers == ["SN1"] and rows[0].batch_number == "B1" and rows[0].notes == "首批"
    assert rows[1].serial_numbers is None and rows[1].notes is None
    # 行号与批次日期交给统一的建单收尾
    finalize.assert_awaited_once()
    assert finalize.await_args.kwargs["requested_line_nos"] == [None, None, None, None]


async def test_issue_line_location_stays_empty_when_not_given():
    """没带库位的发料行不去取仓库默认库位（真实库演练抓到过：默认到首个库位后按库位扣，报库存不足）。"""
    resolve = AsyncMock(return_value=(9, "A-01"))

    with patch(f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair", resolve):
        assert await issue_module._resolve_issue_line_location(
            1, warehouse_id=5, location_id=None, location_code=None, material_label="螺栓"
        ) == (None, None)
        assert await issue_module._resolve_issue_line_location(
            1, warehouse_id=5, location_id=0, location_code="", material_label="螺栓"
        ) == (None, None)
        assert await issue_module._resolve_issue_line_location(
            1, warehouse_id=5, location_id=9, location_code="A-01", material_label="螺栓"
        ) == (9, "A-01")

    resolve.assert_awaited_once()
    assert resolve.await_args.kwargs["direction_label"] == "出库"


async def test_build_issue_lines_requires_warehouse_and_existing_material():
    svc = OutsourceMaterialIssueService()
    with patch(f"{_WAREHOUSE_HELPERS}._load_document_line_materials", AsyncMock(return_value=_materials())):
        with pytest.raises(ValidationError, match="物料 L101 须指定出库仓库"):
            await svc._build_issue_lines(
                1,
                [_line_create(101, "L101", "螺栓", "个", 1, warehouse_id=None, warehouse_name=None)],
                default_warehouse_id=None,
                default_warehouse_name=None,
                require_line_warehouse=True,
            )
    with patch(f"{_WAREHOUSE_HELPERS}._load_document_line_materials", AsyncMock(return_value={})):
        with pytest.raises(NotFoundError, match="物料不存在: 101"):
            await svc._build_issue_lines(
                1,
                [_line_create(101, "L101", "螺栓", "个", 1)],
                default_warehouse_id=None,
                default_warehouse_name=None,
                require_line_warehouse=True,
            )


async def test_build_issue_lines_falls_back_to_material_warehouse_for_operation_outsource():
    resolved = AsyncMock(return_value=(12, "十二号仓"))
    active_warehouses = AsyncMock(return_value={5: SimpleNamespace(id=5, name="一号仓"), 12: SimpleNamespace(id=12, name="十二号仓")})

    with patch(f"{_WAREHOUSE_HELPERS}._load_document_line_materials", AsyncMock(return_value=_materials())), patch(
        f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids", active_warehouses
    ), patch(
        "apps.kuaizhizao.services.warehouse_wo_outsource_pull_service._resolve_material_warehouse", resolved
    ), patch(
        f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair", AsyncMock(return_value=(None, None))
    ), patch.object(issue_module, "require_finance_orm", lambda: None), patch(
        "apps.kuaizhizao.utils.production_line_fields.finalize_production_lines", AsyncMock()
    ):
        rows, _ = await OutsourceMaterialIssueService()._build_issue_lines(
            1,
            [
                _line_create(101, "L101", "螺栓", "个", 3, warehouse_id=None, warehouse_name=None),
                _line_create(102, "L102", "钢管", "千克", 1),
            ],
            default_warehouse_id=None,
            default_warehouse_name=None,
            require_line_warehouse=False,
        )
    resolved.assert_awaited_once_with(1, 101, "L101")
    assert (rows[0].warehouse_id, rows[0].warehouse_name) == (12, "十二号仓")
    assert (rows[1].warehouse_id, rows[1].warehouse_name) == (5, "一号仓")


# ==================== 按物料统计读明细行 ====================

async def test_sum_issued_by_material_reads_lines_not_header():
    _FakeIssue.saved = [_issue_row(11)]
    _FakeItem.saved = [
        _line(1, 2, 102, "L102", "钢管", "千克", 4),
        _line(2, 1, 101, "L101", "螺栓", "个", 10),
        _line(3, 3, 101, "L101", "螺栓", "个", 5),
        _line(4, 1, 101, "L101", "螺栓", "个", 100, issue_id=12),
    ]
    with _patched_models():
        assert await lines_module.sum_issued_by_material(1, outsource_work_order_id=77) == {
            101: Decimal("15"),
            102: Decimal("4"),
        }
        grouped = await lines_module.load_issue_lines(1, outsource_work_order_id=77, completed_only=True)
        assert await lines_module.sum_issued_by_material(1, outsource_work_order_id=78) == {}
    assert [row.id for row in grouped[11]] == [2, 1, 3]  # 只含该发料单的行，按行号升序
    assert _FakeItem.queries[0].kwargs["issue_id__in"] == [11]
    assert _FakeItem.queries[0].kwargs["deleted_at__isnull"] is True
    assert any(q.kwargs.get("status") == "completed" for q in _FakeIssue.queries)


async def test_sum_issued_per_outsource_order_batches_two_queries():
    _FakeIssue.saved = [_issue_row(11, owo_id=None, oo_id=55), _issue_row(12, code="OWI-2")]
    _FakeItem.saved = [
        _line(1, 1, 101, "L101", "螺栓", "个", 10),
        _line(2, 1, 101, "L101", "螺栓", "个", 2, issue_id=12),
    ]
    with _patched_models():
        result = await lines_module.sum_issued_by_material_per_outsource_order(1, [55, 56])
    assert result == {55: {101: Decimal("10")}}
    assert len(_FakeIssue.queries) == 1 and len(_FakeItem.queries) == 1


async def test_net_issued_subtracts_completed_returns():
    _FakeIssue.saved = [_issue_row(11)]
    _FakeItem.saved = [_line(1, 1, 101, "L101", "螺栓", "个", 10), _line(2, 2, 102, "L102", "钢管", "千克", 4)]
    with _patched_models(), patch(
        "apps.kuaizhizao.services.outsource_return_lines.sum_returned_by_material",
        AsyncMock(return_value={101: Decimal("13"), 999: Decimal("7")}),
    ) as returned:
        net = await OutsourceMaterialIssueService()._net_issued_qty_by_material(1, 77)
    # 已退读退料明细（只算已完成退料单），不低于 0
    returned.assert_awaited_once_with(1, outsource_work_order_id=77)
    assert net == {101: Decimal("0"), 102: Decimal("4"), 999: Decimal("0")}


# ==================== 列表关键词搜明细行 ====================

def _issue_detail(issue_id, **overrides):
    values = dict(
        id=issue_id, tenant_id=1, uuid="u", code=f"OWI-{issue_id}", status="completed", deleted_at=None,
        material_id=101, material_code="L101", material_name="螺栓", quantity=Decimal("25"), unit="个",
        warehouse_id=5, warehouse_name="一号仓", location_id=None, location_name=None, batch_number=None,
        issue_unit_cost=None, issued_at=NOW, issued_by=42, issued_by_name="张三", remarks=None,
        outsource_work_order_id=77, outsource_work_order_code="WW77", outsource_order_id=None, outsource_order_code=None,
        supplier_id=8, supplier_code="S008", supplier_name="供应商八", supplier_contact=None, supplier_phone=None,
        department_id=None, department_name=None, attachments=None,
        created_by=1, created_by_name="系统", updated_by=None, updated_by_name=None, created_at=NOW, updated_at=NOW,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


async def test_list_keyword_matches_line_material_not_only_header():
    _FakeIssue.saved = [_issue_detail(11)]
    _FakeItem.saved = [
        _line(1, 1, 101, "L101", "螺栓", "个", 10),
        _line(2, 2, 102, "L102", "钢管", "千克", 15),
    ]
    with _patched_models(), patch.object(
        OutsourceMaterialIssueService, "_normalize_legacy_draft_issues", AsyncMock()
    ):
        result = await OutsourceMaterialIssueService().list_material_issues(1, keyword=" 钢管 ")
        empty = await OutsourceMaterialIssueService().list_material_issues(1, keyword="不存在的物料")
        detail = await OutsourceMaterialIssueService().get_material_issue(1, 11)

    # 表头物料只是首行（螺栓）：命中第二行「钢管」的发料单也要搜出来
    keyword_q = _FakeItem.queries[0].args[0]
    assert [d for d in _flatten_q(keyword_q) if d] == [
        {"material_code__icontains": "钢管"},
        {"material_name__icontains": "钢管"},
    ]
    header_q = next(q.args[0] for q in _FakeIssue.queries if q.args)
    assert {"id__in": [11]} in _flatten_q(header_q)
    assert {"code__icontains": "钢管"} in _flatten_q(header_q)

    assert len(result) == 1 and empty == []
    listed = result[0]
    assert listed.id == 11 and listed.supplier_name == "供应商八"
    assert [item.material_code for item in listed.items] == ["L101", "L102"]
    assert listed.total_quantity == 25.0 and listed.total_items == 2 and listed.quantity_unit is None
    assert detail.items[1].material_code == "L102"
