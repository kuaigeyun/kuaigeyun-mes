"""委外退货转明细级（服务级，无库：查询全部打桩；create / bulk_create 的入参按真实模型字段校验）。

覆盖：退货行回链收货明细行、可退量 = 收货行合格数量且按整张收货单合并校验后分摊到行、
一次退货生成一张多行单据、表头首行兼容值 + 明细合计、供应商快照随委外工单带、经办部门与附件、
行上仓库 / 库位 / 批号默认沿用收货行（换仓不带原库位、显式不分库位、另选库位校验归属）、
库存按行出库（行级幂等键、经办人 = 退货人）、超可退拦截、旧的单行请求分摊成多行、
红字结算按收货单各生成一张、预览 / 取单列表一行一条收货明细行、取单转退货按工单归并、
结算可结算量读退货明细行。
"""

from contextlib import asynccontextmanager
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from tortoise.queryset import Q

import apps.kuaizhizao.models.outsource_work_order as model_module
import apps.kuaizhizao.services.outsource_product_return_lines as return_lines_module
import apps.kuaizhizao.services.outsource_product_return_service as return_module
import apps.kuaizhizao.services.outsource_receipt_lines as receipt_lines_module
import apps.kuaizhizao.services.outsource_settlement_credit_service as credit_module
import apps.kuaizhizao.services.outsource_settlement_service as settlement_module
import apps.kuaizhizao.services.warehouse_wo_outsource_pull_service as pull_module
from apps.kuaizhizao.models.outsource_settlement import OutsourceSettlement, OutsourceSettlementItem
from apps.kuaizhizao.models.outsource_work_order import (
    OutsourceMaterialReceipt,
    OutsourceMaterialReceiptItem,
    OutsourceProductReturn,
    OutsourceProductReturnItem,
    OutsourceWorkOrder,
)
from apps.kuaizhizao.schemas.outsource_work_order import (
    OutsourceProductReturnBatchCreate,
    OutsourceProductReturnCreate,
    OutsourceProductReturnLineCreate,
)
from apps.kuaizhizao.services.outsource_product_return_lines import allocate_returnable
from apps.kuaizhizao.services.outsource_product_return_service import (
    OutsourceProductReturnService,
    derive_return_totals,
    return_header_compat_fields,
    scale_aux_quantity,
)
from apps.kuaizhizao.services.outsource_receipt_lines import line_base_quantity
from apps.kuaizhizao.services.outsource_settlement_credit_service import OutsourceSettlementCreditService
from apps.kuaizhizao.services.outsource_settlement_service import OutsourceSettlementService
from apps.kuaizhizao.services.warehouse_wo_outsource_pull_service import WarehouseWoOutsourcePullService
from infra.exceptions.exceptions import NotFoundError, ValidationError

pytestmark = pytest.mark.asyncio

NOW = datetime(2026, 12, 7, 15, 0, 0)
_MISSING = object()
_WAREHOUSE_HELPERS = "apps.kuaizhizao.services.warehouse_service"
_POLICY = "apps.kuaizhizao.services.document_action_policy.outsource_work_order"
_DECREASE = "apps.kuaizhizao.services.inventory_service.InventoryService._decrease_stock_no_atomic"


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

    def __await__(self):
        return self.all().__await__()

    async def values_list(self, *args, **kwargs):
        rows = self._rows()
        if kwargs.get("flat"):
            return [_get(row, args[0]) for row in rows]
        return [tuple(_get(row, name) for name in args) for row in rows]

    async def values(self, *args, **kwargs):
        return [{name: _get(row, name) for name in args} for row in self._rows()]

    async def update(self, **kwargs):
        self.model.updates.append(dict(kwargs))
        rows = self._rows()
        for row in rows:
            for key, value in kwargs.items():
                setattr(row, key, value)
        return len(rows)


class _FakeModel:
    """替身模型：filter 按已存数据做等值 / in / isnull / icontains 过滤并排序；记录 create / bulk_create / update 入参。"""

    real = None
    queries: list = []
    created: list = []
    saved: list = []
    updates: list = []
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
    async def get(cls, **kwargs):
        rows = [
            row
            for row in cls.saved
            if all(_match_kw(row, key, expected) for key, expected in kwargs.items())
        ]
        if not rows:
            raise AssertionError(f"{cls.real.__name__}.get 没找到 {kwargs}")
        return rows[0]

    @classmethod
    async def create(cls, **kwargs):
        unknown = set(kwargs) - set(cls.real._meta.fields_db_projection)
        if unknown:
            raise AssertionError(f"{cls.real.__name__}.create 收到非模型字段: {sorted(unknown)}")
        cls.created.append(kwargs)
        values = {"id": cls.next_id, "uuid": f"uuid-{cls.next_id}", "created_at": NOW, "updated_at": NOW}
        cls.next_id += 1
        values.update(kwargs)
        cls.saved.append(SimpleNamespace(**values))  # 新建的单据对后续查询可见
        return SimpleNamespace(refresh_from_db=AsyncMock(), **values)

    @classmethod
    async def bulk_create(cls, rows):
        raise NotImplementedError

    @classmethod
    def reset(cls):
        cls.queries = []
        cls.created = []
        cls.saved = []
        cls.updates = []
        cls.next_id = 1


class _FakeOWO(_FakeModel):
    real = OutsourceWorkOrder


class _FakeReceipt(_FakeModel):
    real = OutsourceMaterialReceipt


class _FakeReceiptItem(_FakeModel):
    real = OutsourceMaterialReceiptItem


class _FakeReturn(_FakeModel):
    """退货单表头替身：自增 ID 从 201 起。"""

    real = OutsourceProductReturn

    @classmethod
    def reset(cls):
        super().reset()
        cls.next_id = 201


class _FakeReturnItem(_FakeModel):
    """退货行替身：bulk_create 的行必须已挂单据 ID，落进已存数据供建单后的重取。"""

    real = OutsourceProductReturnItem
    bulk: list = []

    @classmethod
    async def bulk_create(cls, rows):
        cls.bulk.append(list(rows))
        for row in rows:
            assert isinstance(row, OutsourceProductReturnItem), "退货行必须是真实模型实例"
            assert row.return_id, "退货行没有挂上退货单 ID"
            row.id = cls.next_id
            cls.next_id += 1
            cls.saved.append(row)

    @classmethod
    def reset(cls):
        super().reset()
        cls.bulk = []
        cls.next_id = 601


class _FakeSettlement(_FakeModel):
    real = OutsourceSettlement


class _FakeSettlementItem(_FakeModel):
    real = OutsourceSettlementItem


ALL_FAKES = (
    _FakeOWO, _FakeReceipt, _FakeReceiptItem, _FakeReturn, _FakeReturnItem,
    _FakeSettlement, _FakeSettlementItem,
)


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


def _owo(**overrides):
    values = dict(
        id=77, code="WW77", tenant_id=1, deleted_at=None, status="in_progress",
        product_id=652, product_code="P652", product_name="支架", product_spec="规格A", product_model="M-1",
        product_unit="件", quantity=Decimal("20"), received_quantity=Decimal("10.5"),
        qualified_quantity=Decimal("10.5"), unqualified_quantity=Decimal("0"),
        unit_price=Decimal("12.5"), supplier_id=8, supplier_code="S008", supplier_name="供应商八",
        supplier_contact="王经理", supplier_phone="13800000000",
    )
    values.update(overrides)
    return SimpleNamespace(save=AsyncMock(), **values)


def _receipt_row(receipt_id=1, **overrides):
    """存量收货单表头（仓库 / 库位 / 批号只是首行兼容值，数量列在库里只有 2 位小数）。"""
    values = dict(
        id=receipt_id, tenant_id=1, uuid="u", status="completed", deleted_at=None,
        outsource_work_order_id=77, outsource_work_order_code="WW77", code=f"OWR-{receipt_id:04d}",
        quantity=Decimal("10.50"), qualified_quantity=Decimal("10.50"), unqualified_quantity=Decimal("0"),
        unit="件", unit_price=Decimal("12.5"), settled_quantity=Decimal("0"),
        supplier_name="供应商八", warehouse_id=5, warehouse_name="一号仓", location_id=3, location_name="整仓",
        batch_number="B1", received_at=NOW,
        # 收货时从委外工单带入的供应商 / 价格快照（红字结算读它，不回查委外工单）
        supplier_id=8, supplier_code="S008", supplier_contact="王经理", supplier_phone="13800000000",
        currency="CNY", exchange_rate=Decimal("1"), price_type="tax_inclusive", tax_rate=None,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def _item_line(line_id, receipt_id, *, qty, qualified, unqualified=Decimal("0"), line_no=1, **extra):
    row = OutsourceMaterialReceiptItem(
        tenant_id=1,
        receipt_id=receipt_id,
        line_no=line_no,
        material_id=652,
        material_code="P652",
        material_name="支架",
        material_spec="规格A",
        material_model="M-1",
        material_unit="件",
        quantity=Decimal(str(qty)),
        qualified_quantity=Decimal(str(qualified)),
        unqualified_quantity=Decimal(str(unqualified)),
        unit_price=Decimal("12.5"),
        total_amount=Decimal(str(qualified)) * Decimal("12.5"),
        **extra,
    )
    row.id = line_id
    return row


def _return_row(return_id=301, *, receipt_id=1, qty=Decimal("1.5"), **overrides):
    """没有明细行的历史退货单（只有表头）。"""
    values = dict(
        id=return_id, tenant_id=1, uuid="u", status="completed", deleted_at=None,
        outsource_work_order_id=77, outsource_work_order_code="WW77",
        outsource_material_receipt_id=receipt_id, quantity=qty, unit="件",
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def _service():
    svc = OutsourceProductReturnService()
    svc.get_user_info = AsyncMock(return_value={"name": "张三"})
    return svc


def _line_create(receipt_line_id, qty, **extra):
    values = dict(receipt_line_id=receipt_line_id, quantity=Decimal(str(qty)))
    values.update(extra)
    return OutsourceProductReturnLineCreate(**values)


def _batch(lines, **overrides):
    values = dict(
        outsource_work_order_id=77,
        outsource_work_order_code="WW77",
        returned_at=NOW,
        return_reason="尺寸超差",
        remarks="首批退回",
        department_id=3,
        attachments=[{"name": "检验报告.pdf", "url": "/files/r.pdf"}],
        lines=lines,
    )
    values.update(overrides)
    return OutsourceProductReturnBatchCreate(**values)


def _posting_stub():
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


async def _paginate(tenant_id, lines, skip, limit):
    return {"data": lines[skip: skip + limit], "total": len(lines)}


class _Stack:
    """把一串 patch 对象压成一个可 with 的上下文。"""

    def __init__(self, *patches):
        self._patches = patches

    def __enter__(self):
        for item in self._patches:
            item.__enter__()
        return self

    def __exit__(self, *exc):
        for item in reversed(self._patches):
            item.__exit__(*exc)
        return False


def _tx_stub():
    return SimpleNamespace(get_connection=lambda name: SimpleNamespace(execute_query=AsyncMock()))


def _patch_line_modules():
    """行读取（退货明细 / 收货明细）两个模块里的模型引用换成替身。"""
    return (
        patch.multiple(
            return_lines_module,
            OutsourceProductReturn=_FakeReturn,
            OutsourceProductReturnItem=_FakeReturnItem,
            OutsourceMaterialReceipt=_FakeReceipt,
        ),
        patch.multiple(
            receipt_lines_module,
            OutsourceMaterialReceiptItem=_FakeReceiptItem,
        ),
    )


def _patch_return_service():
    """退货服务与行读取模块里的模型引用一起换成替身。"""
    return _Stack(
        patch.multiple(
            return_module,
            OutsourceMaterialReceipt=_FakeReceipt,
            OutsourceMaterialReceiptItem=_FakeReceiptItem,
            OutsourceProductReturn=_FakeReturn,
            OutsourceProductReturnItem=_FakeReturnItem,
            OutsourceWorkOrder=_FakeOWO,
            in_transaction=_tx,
            Tortoise=_tx_stub(),
            today_site_str=lambda: "20261207",
            resolve_business_datetime=lambda value=None: NOW,
        ),
        *_patch_line_modules(),
    )


def _posting_stack(*, decrease=None, warehouses=None):
    """建单用到的过账 / 库位 / 部门 / 结算 / 列表增强打桩；返回 (上下文, 库存扣减 Mock, 红字结算 Mock, 列表增强 Mock)。"""
    convert, posting_kwargs = _posting_stub()
    decrease = decrease if decrease is not None else AsyncMock()
    hub = Mock(side_effect=lambda rows, responses, kind, **kwargs: responses)
    credit = AsyncMock(return_value=[])
    stack = _Stack(
        patch(f"{_WAREHOUSE_HELPERS}._get_warehouse_policy_flags", AsyncMock(return_value=(False, False))),
        patch(
            f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids",
            AsyncMock(return_value=warehouses if warehouses is not None else {
                5: SimpleNamespace(name="一号仓"), 6: SimpleNamespace(name="二号仓"),
            }),
        ),
        patch(
            f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair",
            AsyncMock(return_value=(9, "A区-01")),
        ),
        patch(
            "apps.master_data.models.warehouse.StorageLocation.filter",
            lambda *a, **k: SimpleNamespace(values=AsyncMock(return_value=[{"id": 9, "name": "A 区 01"}])),
        ),
        patch(f"{_WAREHOUSE_HELPERS}._validate_batch_serial_policy", AsyncMock()),
        patch(_DECREASE, decrease),
        patch(f"{_WAREHOUSE_HELPERS}._convert_line_to_posting_quantities", convert),
        patch(f"{_WAREHOUSE_HELPERS}._inventory_posting_call_kwargs", posting_kwargs),
        patch(f"{_WAREHOUSE_HELPERS}._load_document_line_materials", AsyncMock(return_value={652: object()})),
        patch("apps.kuaizhizao.utils.production_line_fields.finalize_production_lines", _finalize_line_nos),
        patch(f"{_POLICY}.assert_outsource_work_order_capability", lambda *a, **k: None),
        patch(
            "apps.kuaizhizao.utils.document_staff_snapshot.snapshot_department_field",
            AsyncMock(return_value={"department_id": 3, "department_name": "质检部"}),
        ),
        patch("apps.kuaizhizao.services.document_action_policy.enricher.enrich_inbound_hub_list_capabilities", hub),
        patch(
            "apps.kuaizhizao.services.outsource_settlement_credit_service."
            "OutsourceSettlementCreditService.create_credit_drafts_for_return",
            credit,
        ),
    )
    return stack, decrease, credit, hub


def _seed(receipts, items, returns=(), owo=None):
    _FakeOWO.saved.append(owo or _owo())
    _FakeReceipt.saved.extend(receipts)
    _FakeReceiptItem.saved.extend(items)
    _FakeReturn.saved.extend(returns)


# ==================== 纯函数 ====================

def test_allocate_returnable_uses_qualified_quantity_and_allocates_in_line_order():
    lines = [
        _item_line(1, 1, qty=10, qualified=8, unqualified=2),
        _item_line(2, 1, qty="2.5", qualified="2.5", line_no=2),
    ]
    assert allocate_returnable(lines, {}, Decimal("0")) == {1: Decimal("8"), 2: Decimal("2.5")}
    # 本行已退 3：先扣本行
    assert allocate_returnable(lines, {1: Decimal("3")}, Decimal("3")) == {1: Decimal("5"), 2: Decimal("2.5")}
    # 整张收货单已退 9（含没有回链到行的历史退货）：合计受限后按行号顺序分摊
    assert allocate_returnable(lines, {1: Decimal("3")}, Decimal("9")) == {1: Decimal("1.5"), 2: Decimal("0")}
    assert allocate_returnable(lines, {}, Decimal("10.5")) == {1: Decimal("0"), 2: Decimal("0")}


def test_allocate_returnable_skips_fully_unqualified_lines():
    lines = [
        _item_line(1, 1, qty=4, qualified=0, unqualified=4),
        _item_line(2, 1, qty=6, qualified=6, line_no=2),
    ]
    assert allocate_returnable(lines, {}, Decimal("0")) == {1: Decimal("0"), 2: Decimal("6")}


def test_derive_return_totals_and_header_compat_fields():
    first = _item_line(1, 1, qty=10, qualified=8)
    second = _item_line(2, 1, qty="2.5", qualified="2.5", line_no=2)
    lines = [
        OutsourceProductReturnItem(quantity=Decimal("3"), total_amount=Decimal("37.5"), material_unit="件"),
        OutsourceProductReturnItem(quantity=Decimal("1.5"), total_amount=Decimal("18.75"), material_unit="件"),
    ]
    assert derive_return_totals(lines) == {
        "quantity": Decimal("4.5"), "total_amount": Decimal("56.25"),
        "total_quantity": 4.5, "total_items": 2, "quantity_unit": "件",
    }
    mixed = derive_return_totals(
        [
            OutsourceProductReturnItem(quantity=Decimal("3"), total_amount=Decimal("37.5"), material_unit="件"),
            OutsourceProductReturnItem(quantity=Decimal("1"), total_amount=Decimal("12.5"), material_unit="套"),
        ]
    )
    assert mixed["quantity_unit"] is None and mixed["total_items"] == 2
    # 行缺失时不拿表头顶替：合计为 0、行数 0
    assert derive_return_totals([]) == {
        "quantity": Decimal("0"), "total_amount": Decimal("0"),
        "total_quantity": 0.0, "total_items": 0, "quantity_unit": None,
    }
    row = OutsourceProductReturnItem(
        outsource_material_receipt_id=7, material_id=652, material_code="P652", material_name="支架",
        material_unit="件",
    )
    assert return_header_compat_fields(row) == {
        "outsource_material_receipt_id": 7, "product_id": 652, "product_code": "P652", "product_name": "支架",
        "product_spec": None, "product_model": None, "unit": "件",
    }
    assert line_base_quantity(first) == Decimal("8") and line_base_quantity(second) == Decimal("2.5")


def test_scale_aux_quantity_follows_receipt_line_ratio():
    line = _item_line(1, 1, qty=10, qualified=10, aux_quantity=Decimal("16"), aux_unit="箱")
    assert scale_aux_quantity(line, Decimal("2.5")) == Decimal("4.0000")
    assert scale_aux_quantity(line, Decimal("1")) == Decimal("1.6000")
    assert scale_aux_quantity(_item_line(1, 1, qty=10, qualified=10), Decimal("2")) is None


# ==================== 预览 ====================

async def test_preview_lists_one_line_per_returnable_receipt_item():
    _seed(
        [_receipt_row(1), _receipt_row(2, code="OWR-0002")],
        [
            _item_line(11, 1, qty=10, qualified=8, unqualified=2, warehouse_id=5, warehouse_name="一号仓",
                       location_id=3, location_name="整仓", batch_number="B1"),
            _item_line(12, 1, qty="2.5", qualified="2.5", line_no=2, warehouse_id=6, warehouse_name="二号仓",
                       batch_number="B2", production_date=date(2026, 11, 1), expiry_date=date(2027, 11, 1)),
            _item_line(21, 2, qty=3, qualified=0, unqualified=3),  # 全不合格：没有可退数量
        ],
        returns=[_return_row(301, receipt_id=1, qty=Decimal("1.5"))],
    )
    svc = _service()
    stack, decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack:
        preview = await svc.get_return_preview(1, 77)

    assert [(line.receipt_line_id, line.receipt_id, line.receipt_code) for line in preview.lines] == [
        (11, 1, "OWR-0001"), (12, 1, "OWR-0001"),
    ]
    first, second = preview.lines
    # 历史退货 1.5 没有回链到行：整张收货单合并后，前面的行先拿满可退量，后面的行被挤占
    assert (first.received_quantity, first.returned_quantity, first.returnable_quantity) == (
        Decimal("8"), Decimal("0"), Decimal("8"),
    )
    assert (second.received_quantity, second.returned_quantity, second.returnable_quantity) == (
        Decimal("2.5"), Decimal("1.5"), Decimal("1.0"),
    )
    # 仓库 / 库位 / 批号 / 批次日期读收货明细行，不读收货表头
    assert (first.warehouse_id, first.location_id, first.batch_number) == (5, 3, "B1")
    assert (second.warehouse_id, second.warehouse_name, second.location_id, second.batch_number) == (
        6, "二号仓", None, "B2",
    )
    assert (second.production_date, second.expiry_date) == (date(2026, 11, 1), date(2027, 11, 1))
    assert (second.product_code, second.product_name, second.unit) == ("P652", "支架", "件")
    assert preview.message is None
    decrease.assert_not_awaited()


async def test_preview_reports_when_nothing_is_returnable():
    _seed([_receipt_row(1)], [_item_line(11, 1, qty=3, qualified=0, unqualified=3)])
    svc = _service()
    stack, _decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack:
        preview = await svc.get_return_preview(1, 77)
    assert preview.lines == [] and preview.message == "该委外工单暂无可退货的收货明细"


# ==================== 建单 ====================

async def test_batch_return_creates_one_document_with_lines_and_posts_stock_per_line():
    _seed(
        [_receipt_row(1), _receipt_row(2, code="OWR-0002")],
        [
            _item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓",
                       location_id=3, location_name="整仓", batch_number="B1",
                       production_date=date(2026, 11, 1), expiry_date=date(2027, 11, 1),
                       aux_quantity=Decimal("16"), aux_unit="箱", unit_conversion_rate=Decimal("2")),
            _item_line(12, 1, qty="2.5", qualified="2.5", line_no=2, warehouse_id=6, warehouse_name="二号仓",
                       batch_number="B2"),
            _item_line(21, 2, qty=3, qualified=3, warehouse_id=5, warehouse_name="一号仓", batch_number="B3"),
        ],
    )
    svc = _service()
    stack, decrease, credit, _hub = _posting_stack()
    with _patch_return_service(), stack:
        result = await svc.create_product_returns_batch(
            1,
            _batch(
                [_line_create(11, 3), _line_create(12, "2.5", notes="外包装破损"), _line_create(21, 1)],
                returned_by=55, returned_by_name="李四",
            ),
            created_by=42,
        )

    assert result.created_count == 1
    created = result.returns[0]
    assert created.code == "OPR-20261207-0001"
    # 表头：首行兼容值 + 明细合计，供应商快照随委外工单，经办部门与附件落在表头
    assert (created.outsource_material_receipt_id, created.product_code, created.unit) == (1, "P652", "件")
    assert created.quantity == Decimal("6.5") and created.total_amount == Decimal("81.25")
    assert (created.total_items, created.total_quantity, created.quantity_unit) == (3, 6.5, "件")
    assert (created.supplier_id, created.supplier_code, created.supplier_name, created.supplier_contact) == (
        8, "S008", "供应商八", "王经理",
    )
    assert (created.department_id, created.department_name) == (3, "质检部")
    assert created.attachments == [{"name": "检验报告.pdf", "url": "/files/r.pdf"}]
    assert (created.return_reason, created.remarks, created.status) == ("尺寸超差", "首批退回", "completed")
    # 另选了退货人：单据退货人与库存流水经办人都是退货人
    assert (created.returned_by, created.returned_by_name) == (55, "李四")
    assert (created.created_by, created.created_by_name) == (42, "张三")
    header_kwargs = _FakeReturn.created[0]
    assert (header_kwargs["returned_by"], header_kwargs["created_by"]) == (55, 42)

    rows = created.items
    assert [(row.receipt_line_id, row.outsource_material_receipt_id, row.quantity) for row in rows] == [
        (11, 1, Decimal("3")), (12, 1, Decimal("2.5")), (21, 2, Decimal("1")),
    ]
    assert [row.outsource_material_receipt_code for row in rows] == ["OWR-0001", "OWR-0001", "OWR-0002"]
    first, second, third = rows
    # 行上仓库 / 库位 / 批号 / 批次日期 / 副数量默认沿用收货行
    assert (first.warehouse_id, first.warehouse_name, first.location_id, first.location_name, first.batch_number) == (
        5, "一号仓", 3, "整仓", "B1",
    )
    assert (first.production_date, first.expiry_date) == (date(2026, 11, 1), date(2027, 11, 1))
    assert (first.aux_quantity, first.aux_unit, first.unit_conversion_rate) == (Decimal("4.8"), "箱", Decimal("2"))
    assert (first.unit_price, first.total_amount) == (Decimal("12.5"), Decimal("37.5"))
    assert (second.location_id, second.batch_number, second.notes) == (None, "B2", "外包装破损")
    assert (second.aux_quantity, second.total_amount) == (None, Decimal("31.25"))
    assert (third.material_name, third.total_amount) == ("支架", Decimal("12.5"))
    assert [row.line_no for row in rows] == [1, 2, 3]

    # 库存按行出库：三行三次扣减，幂等键按行，经办人 = 退货人
    calls = decrease.call_args_list
    assert [(c.kwargs["material_id"], c.kwargs["warehouse_id"], c.kwargs["quantity"]) for c in calls] == [
        (652, 5, Decimal("3")), (652, 6, Decimal("2.5")), (652, 5, Decimal("1")),
    ]
    assert [c.kwargs["batch_no"] for c in calls] == ["B1", "B2", "B3"]
    assert [c.kwargs.get("location_id") for c in calls] == [3, None, None]
    assert [c.kwargs["location_scoped"] for c in calls] == [True, False, False]
    assert {c.kwargs["operator_id"] for c in calls} == {55}
    assert {c.kwargs["operator_name"] for c in calls} == {"李四"}
    assert {c.kwargs["source_type"] for c in calls} == {"outsource_product_return"}
    assert {c.kwargs["movement_type"] for c in calls} == {"other_outbound"}
    assert {c.kwargs["source_doc_id"] for c in calls} == {201}
    assert [c.kwargs["idempotency_key"] for c in calls] == [
        "outsource_product_return:201:dec:601",
        "outsource_product_return:201:dec:602",
        "outsource_product_return:201:dec:603",
    ]
    # 委外工单已收 / 合格数量同步扣减并保存
    owo = _FakeOWO.saved[0]
    assert (owo.received_quantity, owo.qualified_quantity) == (Decimal("4"), Decimal("4"))
    owo.save.assert_awaited_once()
    # 红字结算在退货事务之后按明细行生成
    credit.assert_awaited_once()
    credit_args = credit.await_args.args
    assert credit_args[0] == 1 and credit_args[3] == 42
    # 传给红字结算的是落库后的明细行（已挂行 ID 与收货单 ID）
    assert [(r.id, r.receipt_line_id, r.quantity) for r in credit_args[2]] == [
        (601, 11, Decimal("3")), (602, 12, Decimal("2.5")), (603, 21, Decimal("1")),
    ]


async def test_return_uses_same_operator_for_document_and_stock():
    """没另选退货人：单据退货人、库存流水经办人都是制单人（旧 test_outsource_return_operator 的意图）。"""
    _seed([_receipt_row(1)], [_item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓")])
    svc = _service()
    stack, decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack:
        result = await svc.create_product_returns_batch(
            1, _batch([_line_create(11, 2)], department_id=None), created_by=7
        )
    created = result.returns[0]
    assert (created.returned_by, created.returned_by_name, created.created_by) == (7, "张三", 7)
    assert (created.department_id, created.department_name) == (None, None)
    assert decrease.call_args.kwargs["operator_id"] == 7
    assert decrease.call_args.kwargs["operator_name"] == _FakeReturn.created[0]["created_by_name"] == "张三"
    assert decrease.call_args.kwargs["quantity"] == Decimal("2")
    owo = _FakeOWO.saved[0]
    assert owo.received_quantity == owo.qualified_quantity == Decimal("8.5")


async def test_batch_return_rejects_quantity_over_returnable_before_writing():
    _seed([_receipt_row(1)], [_item_line(11, 1, qty=10, qualified=8)])
    svc = _service()
    stack, decrease, credit, _hub = _posting_stack()
    with _patch_return_service(), stack, pytest.raises(ValidationError, match="不能超过可退数量 8"):
        await svc.create_product_returns_batch(1, _batch([_line_create(11, 9)]), created_by=42)

    assert _FakeReturn.created == [] and _FakeReturnItem.bulk == []
    decrease.assert_not_awaited()
    credit.assert_not_awaited()
    _FakeOWO.saved[0].save.assert_not_awaited()
    # 事务里先锁来源单据再校验
    assert any(query.locked for query in _FakeOWO.queries)


async def test_batch_return_accumulates_the_same_receipt_line_within_one_request():
    _seed([_receipt_row(1)], [_item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓")])
    svc = _service()
    stack, _decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack:
        result = await svc.create_product_returns_batch(
            1, _batch([_line_create(11, 5), _line_create(11, 3)]), created_by=42
        )
        assert [(row.receipt_line_id, row.quantity) for row in result.returns[0].items] == [
            (11, Decimal("5")), (11, Decimal("3")),
        ]
        assert result.returns[0].quantity == Decimal("8")
        # 退完 8 之后这张收货行不再可退
        preview = await svc.get_return_preview(1, 77)
        assert preview.lines == [] and preview.message == "该委外工单暂无可退货的收货明细"


async def test_batch_return_same_receipt_line_twice_is_checked_together():
    _seed([_receipt_row(1)], [_item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓")])
    svc = _service()
    stack, decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack, pytest.raises(ValidationError, match="不能超过可退数量 3"):
        await svc.create_product_returns_batch(
            1, _batch([_line_create(11, 5), _line_create(11, 4)]), created_by=42
        )
    decrease.assert_not_awaited()


async def test_batch_return_rejects_receipt_line_outside_the_work_order():
    _seed([_receipt_row(1)], [_item_line(11, 1, qty=10, qualified=8)])
    svc = _service()
    stack, decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack, pytest.raises(ValidationError, match="不在本次退货的范围内"):
        await svc.create_product_returns_batch(1, _batch([_line_create(999, 1)]), created_by=42)
    decrease.assert_not_awaited()


async def test_batch_return_changing_warehouse_drops_the_receipt_location():
    _seed(
        [_receipt_row(1)],
        [_item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓",
                    location_id=3, location_name="整仓", location_code="WH5-整仓", batch_number="B1")],
    )
    svc = _service()
    stack, decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack:
        result = await svc.create_product_returns_batch(
            1,
            _batch(
                [
                    _line_create(11, 2, warehouse_id=6),  # 换仓、没带库位：留空走仓级 FIFO，仓库名取新仓库
                    _line_create(11, 1, location_id=9),  # 同仓另选库位：校验归属
                    _line_create(11, 1, location_id=0),  # 显式「未分库位」
                ],
            ),
            created_by=42,
        )
    first, second, third = result.returns[0].items
    assert (first.warehouse_id, first.warehouse_name, first.location_id, first.batch_number) == (
        6, "二号仓", None, "B1",
    )
    assert (second.warehouse_id, second.location_id, second.location_name, second.location_code) == (
        5, 9, "A 区 01", "A区-01",
    )
    assert (third.location_id, third.location_code) == (None, None)
    assert [(c.kwargs["warehouse_id"], c.kwargs.get("location_id")) for c in decrease.call_args_list] == [
        (6, None), (5, 9), (5, None),
    ]
    assert [c.kwargs["location_scoped"] for c in decrease.call_args_list] == [False, True, False]


async def test_batch_return_rejects_line_without_any_warehouse():
    _seed([_receipt_row(1)], [_item_line(11, 1, qty=10, qualified=8)])
    svc = _service()
    stack, decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack, pytest.raises(ValidationError, match="须选择出库仓库"):
        await svc.create_product_returns_batch(1, _batch([_line_create(11, 1)]), created_by=42)
    decrease.assert_not_awaited()


async def test_batch_return_rejects_duplicate_code():
    _seed([_receipt_row(1)], [_item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓")])
    _FakeReturn.saved.append(_return_row(301, code="OPR-TEST"))
    svc = _service()
    stack, decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack, pytest.raises(ValidationError, match="已存在"):
        await svc.create_product_returns_batch(
            1, _batch([_line_create(11, 1)], code="OPR-TEST"), created_by=42
        )
    decrease.assert_not_awaited()


async def test_legacy_single_line_request_is_allocated_across_receipt_lines():
    _seed(
        [_receipt_row(1), _receipt_row(2, code="OWR-0002")],
        [
            _item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓"),
            _item_line(12, 1, qty="2.5", qualified="2.5", line_no=2, warehouse_id=6, warehouse_name="二号仓"),
            _item_line(21, 2, qty=3, qualified=3, warehouse_id=5, warehouse_name="一号仓"),
        ],
        returns=[_return_row(302, receipt_id=2, qty=Decimal("3"))],  # 第二张收货单的历史退货已退完
    )
    svc = _service()
    stack, _decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack:
        # 超过全部可退量（第一张收货单 10.5；第二张已被历史退货退完）
        with pytest.raises(ValidationError, match="不能超过可退数量 10.5"):
            await svc.create_product_return(
                1,
                OutsourceProductReturnCreate(
                    outsource_work_order_id=77, outsource_work_order_code="WW77", quantity=Decimal("12"), unit="件",
                ),
                created_by=42,
            )
        with pytest.raises(ValidationError, match="该收货单已无可退数量"):
            await svc.create_product_return(
                1,
                OutsourceProductReturnCreate(
                    outsource_work_order_id=77, outsource_work_order_code="WW77",
                    outsource_material_receipt_id=2, quantity=Decimal("1"), unit="件",
                ),
                created_by=42,
            )
        assert _FakeReturn.created == []

        created = await svc.create_product_return(
            1,
            OutsourceProductReturnCreate(
                outsource_work_order_id=77, outsource_work_order_code="WW77", quantity=Decimal("9"),
                unit="件", return_reason="来料不合格",
            ),
            created_by=42,
        )
    # 9 = 第一张收货单 8 + 2.5 里的 1
    assert [(row.receipt_line_id, row.quantity) for row in created.items] == [
        (11, Decimal("8")), (12, Decimal("1")),
    ]
    assert created.quantity == Decimal("9") and created.outsource_material_receipt_id == 1


# ==================== 列表 / 详情 ====================

async def _created_return(svc, **overrides):
    _seed(
        [_receipt_row(1)],
        [_item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓", batch_number="B1")],
    )
    stack, _decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack:
        return await svc.create_product_returns_batch(
            1, _batch([_line_create(11, 2, notes="划伤")], **overrides), created_by=42
        )


async def test_list_and_detail_return_lines_with_receipt_codes_and_no_source_lookup():
    svc = _service()
    await _created_return(svc)
    _FakeOWO.queries.clear()
    svc = _service()
    stack, _decrease, _credit, hub = _posting_stack()
    with _patch_return_service(), stack:
        rows = await svc.list_product_returns(1, keyword="P652")
        detail = await svc.get_product_return(1, 201)

    assert len(rows) == 1 and hub.call_args.kwargs["item_counts"] == {201: 1}
    row = rows[0]
    assert (row.total_items, row.total_quantity, row.items[0].outsource_material_receipt_code) == (
        1, 2.0, "OWR-0001",
    )
    assert (row.items[0].receipt_line_id, row.items[0].notes) == (11, "划伤")
    assert (detail.quantity, detail.items[0].warehouse_name) == (Decimal("2"), "一号仓")
    # 退的是委外收货入库的产品：阶段是「已退货」，不是车间的「已退料」
    assert (detail.lifecycle["current_stage_key"], detail.lifecycle["current_stage_name"]) == (
        "returned_goods", "已退货",
    )
    # 供应商与产品是建单时的快照：列表 / 详情不再回查委外工单
    assert (detail.supplier_name, detail.product_code) == ("供应商八", "P652")
    assert _FakeOWO.queries == []

    svc = _service()
    stack, _decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack:
        assert await svc.list_product_returns(1, keyword="不存在的物料") == []
        assert len(await svc.list_product_returns(1, keyword="WW77")) == 1
        assert len(await svc.list_product_returns(1, keyword="OPR-20261207")) == 1


async def test_detail_of_missing_return_is_not_found():
    svc = _service()
    stack, _decrease, _credit, _hub = _posting_stack()
    with _patch_return_service(), stack, pytest.raises(NotFoundError):
        await svc.get_product_return(1, 999)


# ==================== 红字结算 ====================

def _credit_stack(*, return_department=None, operator_department=None):
    operator = SimpleNamespace(id=42, full_name="张三", username="zhang")
    return _Stack(
        patch.multiple(
            credit_module,
            OutsourceSettlement=_FakeSettlement,
            OutsourceSettlementItem=_FakeSettlementItem,
            OutsourceMaterialReceipt=_FakeReceipt,
            OutsourceProductReturn=_FakeReturn,
            User=SimpleNamespace(get_or_none=AsyncMock(return_value=operator)),
            in_transaction=_tx,
            optional_department_snapshot=AsyncMock(
                return_value={"department_id": return_department, "department_name": "退货部门" if return_department else None}
            ),
            resolve_department_snapshot=AsyncMock(
                return_value={"department_id": operator_department, "department_name": "仓储部" if operator_department else None}
            ),
        ),
        patch.object(OutsourceSettlementService, "_gen_settlement_code", staticmethod(lambda: "WWJS-TEST")),
    )


def _credit_item(**overrides):
    values = dict(
        id=1, tenant_id=1, settlement_id=1, line_type="return_credit", outsource_material_receipt_id=1,
        outsource_product_return_id=None, settlement_quantity=Decimal("-1"), unit_price=Decimal("12.5"),
        deleted_at=None,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def _credit_line(receipt_id, qty, **overrides):
    """退货行：产品快照与委外单价是退货时从收货明细行带来的。"""
    values = dict(
        outsource_material_receipt_id=receipt_id, quantity=Decimal(str(qty)), unit_price=Decimal("12.5"),
        material_id=652, material_code="P652", material_name="支架", material_spec="规格A", material_model="M-1",
        material_unit="件",
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def _product_return(**overrides):
    values = dict(id=9, code="OPR-1", return_reason="尺寸超差", credit_settlement_id=None, returned_at=NOW, department_id=3)
    values.update(overrides)
    return SimpleNamespace(**values)


async def test_credit_drafts_are_created_per_receipt_and_skip_covered_ones():
    _FakeReceipt.saved.extend([
        _receipt_row(1, settled_quantity=Decimal("10")),
        _receipt_row(2, code="OWR-0002"),  # 这张收货单还没结算过：不生成红字
    ])
    lines = [_credit_line(1, 2), _credit_line(1, 1), _credit_line(2, 4)]
    with _credit_stack(return_department=3):
        created = await OutsourceSettlementCreditService.create_credit_drafts_for_return(
            1, _product_return(), lines, 42
        )

    assert len(created) == 1
    header = _FakeSettlement.created[0]
    item = _FakeSettlementItem.created[0]
    assert (header["settlement_kind"], header["auto_generated"], header["source_doc_type"], header["source_doc_id"]) == (
        "credit", True, "outsource_product_return", 9,
    )
    assert (header["status"], header["total_amount"], header["created_by"], header["created_by_name"]) == (
        "草稿", Decimal("-37.50"), 42, "张三",
    )
    # 供应商 / 币种 / 价格类型随收货单快照；没有已审核蓝字时单价取退货行的快照、不记蓝字回链
    assert (header["supplier_id"], header["supplier_code"], header["supplier_contact"], header["supplier_phone"]) == (
        8, "S008", "王经理", "13800000000",
    )
    assert (header["currency"], header["exchange_rate"], header["price_type"]) == ("CNY", Decimal("1"), "tax_inclusive")
    assert (header["source_settlement_id"], header["source_settlement_code"]) == (None, None)
    # 业务日期取退货日期；经办部门随退货单
    assert header["business_date"] == date(2026, 12, 7)
    assert (header["department_id"], header["department_name"]) == (3, "退货部门")
    assert (item["line_type"], item["outsource_material_receipt_id"], item["outsource_product_return_id"]) == (
        "return_credit", 1, 9,
    )
    assert (item["settlement_quantity"], item["unit_price"], item["amount"]) == (
        Decimal("-3"), Decimal("12.5"), Decimal("-37.50"),
    )
    # 产品 / 单位 / 收货日期读退货行与收货单自己的快照（不回查委外工单）
    assert (item["product_id"], item["product_code"], item["product_spec"], item["product_model"], item["unit"]) == (
        652, "P652", "规格A", "M-1", "件",
    )
    assert item["receipt_date"] == date(2026, 12, 7)
    assert (item["notes"], item["receipt_code"]) == ("尺寸超差", "OWR-0001")
    # 表头记第一张
    assert _FakeReturn.updates == [{"credit_settlement_id": created[0].id}]

    # 第一张收货单已有本退货单的红字行：再次调用不重复生成
    _FakeSettlementItem.saved.append(_credit_item(outsource_product_return_id=9, settlement_quantity=Decimal("-3")))
    _FakeSettlement.reset()
    _FakeReturn.reset()
    with _credit_stack():
        again = await OutsourceSettlementCreditService.create_credit_drafts_for_return(
            1, _product_return(), lines, 42
        )
    assert again == [] and _FakeSettlement.created == [] and _FakeReturn.updates == []


async def test_credit_draft_follows_the_last_audited_blue_settlement():
    """冲的是蓝字结算掉的量：单价 / 币种 / 汇率 / 价格类型 / 税率 / 约定付款日都随最近一张已审核蓝字，并记蓝字回链。"""
    _FakeReceipt.saved.append(_receipt_row(1, settled_quantity=Decimal("10")))
    _FakeSettlement.saved.extend([
        SimpleNamespace(id=5, tenant_id=1, status="草稿", deleted_at=None, currency="CNY", exchange_rate=Decimal("1"),
                        price_type="tax_inclusive", settlement_code="WWJS-OLD-DRAFT", due_date=None),
        SimpleNamespace(id=6, tenant_id=1, status="已审核", deleted_at=None, currency="USD", exchange_rate=Decimal("7.1000"),
                        price_type="tax_exclusive", settlement_code="WWJS-BLUE", due_date=date(2027, 1, 31)),
    ])
    _FakeSettlementItem.saved.extend([
        _credit_item(id=11, settlement_id=5, line_type="processing", settlement_quantity=Decimal("10"), unit_price=Decimal("99")),
        _credit_item(id=12, settlement_id=6, line_type="processing", settlement_quantity=Decimal("10"), unit_price=Decimal("20"), tax_rate=Decimal("13")),
    ])
    with _credit_stack(return_department=3):
        created = await OutsourceSettlementCreditService.create_credit_drafts_for_return(
            1, _product_return(), [_credit_line(1, 3, unit_price=Decimal("12.5"))], 42
        )
    assert len(created) == 1
    header = _FakeSettlement.created[0]
    item = _FakeSettlementItem.created[0]
    assert (item["unit_price"], item["settlement_quantity"], item["amount"], item["tax_rate"]) == (
        Decimal("20"), Decimal("-3"), Decimal("-60.00"), Decimal("13"),
    )
    assert (header["total_amount"], header["currency"], header["exchange_rate"], header["price_type"]) == (
        Decimal("-60.00"), "USD", Decimal("7.1000"), "tax_exclusive",
    )
    # 未税 -60.00、税额 -7.80（不含税口径正算）
    assert (header["net_amount"], header["tax_amount"]) == (Decimal("-60.00"), Decimal("-7.80"))
    assert (header["due_date"], header["source_settlement_id"], header["source_settlement_code"]) == (
        date(2027, 1, 31), 6, "WWJS-BLUE",
    )


async def test_credit_draft_without_tax_rate_leaves_net_and_tax_empty():
    _FakeReceipt.saved.append(_receipt_row(1, settled_quantity=Decimal("10"), tax_rate=None))
    with _credit_stack():
        await OutsourceSettlementCreditService.create_credit_drafts_for_return(
            1, _product_return(), [_credit_line(1, 3)], 42
        )
    header = _FakeSettlement.created[0]
    assert (header["total_amount"], header["net_amount"], header["tax_amount"]) == (Decimal("-37.50"), None, None)
    assert _FakeSettlementItem.created[0]["tax_rate"] is None


async def test_credit_draft_department_falls_back_to_the_operator_department():
    """退货单没记部门：红字结算的经办部门取退货人（制单人）所在部门。"""
    _FakeReceipt.saved.append(_receipt_row(1, settled_quantity=Decimal("10")))
    with _credit_stack(operator_department=7):
        await OutsourceSettlementCreditService.create_credit_drafts_for_return(
            1, _product_return(department_id=None), [_credit_line(1, 3)], 42
        )
    header = _FakeSettlement.created[0]
    assert (header["department_id"], header["department_name"]) == (7, "仓储部")


async def test_credit_drafts_two_receipts_with_their_own_settled_quantity():
    _FakeReceipt.saved.extend([
        _receipt_row(1, settled_quantity=Decimal("10")),
        _receipt_row(2, code="OWR-0002", settled_quantity=Decimal("1")),
    ])
    lines = [_credit_line(1, 2), _credit_line(2, 4)]
    with _credit_stack():
        created = await OutsourceSettlementCreditService.create_credit_drafts_for_return(1, _product_return(), lines, 42)
    assert len(created) == 2
    assert [(i["outsource_material_receipt_id"], i["settlement_quantity"]) for i in _FakeSettlementItem.created] == [
        (1, Decimal("-2")), (2, Decimal("-1")),
    ]
    assert _FakeReturn.updates == [{"credit_settlement_id": created[0].id}]


async def test_credit_draft_is_capped_by_what_is_still_settled_and_open_credits():
    _FakeReceipt.saved.extend([_receipt_row(1, settled_quantity=Decimal("2.5"))])
    # 这张收货单上另有一张未审核红字 1
    _FakeSettlement.saved.append(SimpleNamespace(id=1, tenant_id=1, status="草稿", deleted_at=None))
    _FakeSettlementItem.saved.append(_credit_item())
    with _credit_stack():
        created = await OutsourceSettlementCreditService.create_credit_drafts_for_return(
            1, _product_return(return_reason=None), [_credit_line(1, 4)], 42
        )
    # 退 4，已结算 2.5，已有未审核红字 1：本次最多再红 1.5
    assert len(created) == 1
    item = _FakeSettlementItem.created[0]
    assert (item["settlement_quantity"], item["amount"]) == (Decimal("-1.5"), Decimal("-18.75"))


async def test_credit_drafts_do_nothing_without_lines():
    _FakeReceipt.saved.extend([_receipt_row(1, settled_quantity=Decimal("10"))])
    with _credit_stack():
        assert await OutsourceSettlementCreditService.create_credit_drafts_for_return(
            1, _product_return(return_reason=None), [], 42
        ) == []
    assert _FakeSettlement.created == [] and _FakeReturn.updates == []


async def test_credit_draft_needs_receipt_supplier_snapshot():
    _FakeReceipt.saved.extend([_receipt_row(1, settled_quantity=Decimal("10"), supplier_id=None)])
    with _credit_stack():
        with pytest.raises(ValidationError, match="缺少供应商快照"):
            await OutsourceSettlementCreditService.create_credit_drafts_for_return(
                1, _product_return(), [_credit_line(1, 3)], 42
            )
    assert _FakeSettlement.created == []


# ==================== 取单 ====================

def _pull_stack(created_svc=None):
    patches = [
        patch.multiple(
            model_module,
            OutsourceMaterialReceipt=_FakeReceipt,
            OutsourceMaterialReceiptItem=_FakeReceiptItem,
            OutsourceWorkOrder=_FakeOWO,
        ),
        *_patch_line_modules(),
        patch.object(pull_module, "_page", _paginate),
        patch(
            f"{_POLICY}.derive_outsource_work_order_capabilities",
            lambda owo: SimpleNamespace(push_outsource_product_return=SimpleNamespace(allowed=True)),
        ),
    ]
    if created_svc is not None:
        patches.append(patch.object(return_module, "OutsourceProductReturnService", lambda: created_svc))
    return _Stack(*patches)


async def test_pull_list_has_one_line_per_receipt_item():
    _seed(
        [_receipt_row(1), _receipt_row(2, code="OWR-0002")],
        [
            _item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓",
                       location_id=3, location_code="WH5-整仓", batch_number="B1"),
            _item_line(12, 1, qty="2.5", qualified="2.5", line_no=2, warehouse_id=6, warehouse_name="二号仓",
                       batch_number="B2"),
            _item_line(21, 2, qty=3, qualified=3, warehouse_id=5, warehouse_name="一号仓", batch_number="B3"),
        ],
        returns=[_return_row(301, receipt_id=2, qty=Decimal("1"))],
    )
    svc = WarehouseWoOutsourcePullService()
    with _pull_stack():
        page = await svc._list_outsource_product_return_lines(
            1, skip=0, limit=20, keyword=None, outsource_work_order_id=None, pullable_only=True
        )

    rows = page["data"]
    # 一行 = 一条可退的收货明细行，id 即收货明细行 ID（退货行按它回链）
    assert [(row["id"], row["outsource_material_receipt_id"], row["outsource_material_receipt_code"]) for row in rows] == [
        (11, 1, "OWR-0001"), (12, 1, "OWR-0001"), (21, 2, "OWR-0002"),
    ]
    assert (rows[0]["warehouse_id"], rows[0]["location_id"], rows[0]["location_code"], rows[0]["batch_number"]) == (
        5, 3, "WH5-整仓", "B1",
    )
    assert (rows[0]["material_spec"], rows[0]["unit"], rows[0]["supplier_name"]) == ("规格A", "件", "供应商八")
    # 可退量 = 收货行合格数量；历史退货按整张收货单合并后分摊
    assert [
        (row["suggested_quantity"], row["pushed_quantity"], row["remaining_quantity"]) for row in rows
    ] == [(8.0, 0.0, 8.0), (2.5, 0.0, 2.5), (3.0, 1.0, 2.0)]


async def test_pull_to_return_creates_one_document_per_work_order():
    _seed(
        [_receipt_row(1), _receipt_row(2, code="OWR-0002")],
        [
            _item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓"),
            _item_line(12, 1, qty="2.5", qualified="2.5", line_no=2, warehouse_id=6, warehouse_name="二号仓"),
            _item_line(21, 2, qty=3, qualified=3, warehouse_id=5, warehouse_name="一号仓"),
        ],
        returns=[_return_row(301, receipt_id=2, qty=Decimal("1"))],
    )
    created_svc = SimpleNamespace(
        _load_context=AsyncMock(return_value=([], {}, {11: Decimal("8"), 12: Decimal("2.5"), 21: Decimal("2")})),
        create_product_returns_batch=AsyncMock(
            return_value=SimpleNamespace(returns=[SimpleNamespace(id=201, code="OPR-1")])
        ),
    )
    svc = WarehouseWoOutsourcePullService()
    with _pull_stack(created_svc):
        result = await svc._create_outsource_product_returns(1, [21, 11, 12], created_by=42)

    # 选中的收货明细行按委外工单归并：一张工单生成一张多行退货单，每行退该收货行的可退量
    created_svc._load_context.assert_awaited_once_with(1, 77)
    created_svc.create_product_returns_batch.assert_awaited_once()
    batch = created_svc.create_product_returns_batch.await_args.args[1]
    assert batch.outsource_work_order_id == 77 and batch.outsource_work_order_code == "WW77"
    assert [(line.receipt_line_id, line.quantity) for line in batch.lines] == [
        (11, Decimal("8")), (12, Decimal("2.5")), (21, Decimal("2")),
    ]
    assert result["returns"] == [{"return_id": 201, "return_code": "OPR-1"}]
    assert result["message"] == "委外退货单创建成功"


async def test_pull_to_return_rejects_line_without_remaining_quantity():
    _seed([_receipt_row(1)], [_item_line(11, 1, qty=10, qualified=8, warehouse_id=5, warehouse_name="一号仓")])
    created_svc = SimpleNamespace(
        _load_context=AsyncMock(return_value=([], {}, {11: Decimal("0")})),
        create_product_returns_batch=AsyncMock(),
    )
    svc = WarehouseWoOutsourcePullService()
    with _pull_stack(created_svc), pytest.raises(Exception, match="已无剩余可退货数量"):
        await svc._create_outsource_product_returns(1, [11], created_by=42)
    created_svc.create_product_returns_batch.assert_not_awaited()


# ==================== 结算可结算量 ====================

async def test_settleable_quantity_reads_receipt_lines_and_return_lines():
    _seed(
        [_receipt_row(1), _receipt_row(2, code="OWR-0002")],  # 表头数量只有 2 位小数：10.50
        [
            _item_line(11, 1, qty=10, qualified=8),
            _item_line(12, 1, qty="2.5025", qualified="2.5025", line_no=2),
        ],
        returns=[_return_row(301, receipt_id=1, qty=Decimal("1.5"))],
    )
    with _patch_return_service(), patch.multiple(
        settlement_module, OutsourceSettlement=_FakeSettlement, OutsourceSettlementItem=_FakeSettlementItem
    ):
        settleable = await OutsourceSettlementService._resolve_settleable_qty(1, _receipt_row(1))
        returned = await OutsourceSettlementService._returned_qty_by_receipt(1, [1, 2])

    # 合格数量合计 10.5025（读明细行，不是表头的 10.50）− 已退 1.5
    assert settleable == Decimal("9.0025")
    assert returned == {1: Decimal("1.5")}
