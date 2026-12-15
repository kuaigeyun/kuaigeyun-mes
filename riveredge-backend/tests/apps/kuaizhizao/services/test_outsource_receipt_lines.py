"""委外收货转明细级（服务级，无库：查询全部打桩；create / bulk_create 的入参按真实模型字段校验）。

覆盖：收货明细行 = 产品的入库拆分行、一次收货生成一张多行单据、表头首行兼容值 + 明细合计、
产品 / 供应商 / 价格与账款快照随委外工单带、合格数量按行入库（行级幂等键，不合格的不入）、
计费与可结算基数只认合格数量、行校验与超待收拦截、行库位的三种来法、旧的单行请求转一行、
列表 / 详情装配明细行、委外检验取单与对账单明细读收货单自己的快照。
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
import apps.kuaizhizao.services.outsource_inspection_service as inspection_module
import apps.kuaizhizao.services.outsource_material_receipt_service as receipt_module
import apps.kuaizhizao.services.outsource_receipt_lines as receipt_lines_module
import apps.kuaizhizao.services.warehouse_wo_outsource_pull_service as pull_module
from apps.kuaizhizao.models.outsource_work_order import (
    OutsourceMaterialReceipt,
    OutsourceMaterialReceiptItem,
    OutsourceWorkOrder,
)
from apps.kuaizhizao.schemas.outsource_work_order import (
    OutsourceMaterialReceiptBatchCreate,
    OutsourceMaterialReceiptBatchResponse,
    OutsourceMaterialReceiptCreate,
    OutsourceMaterialReceiptLineCreate,
    OutsourceMaterialReceiptResponse,
)
from apps.kuaizhizao.services.outsource_inspection_service import OutsourceInspectionService
from apps.kuaizhizao.services.outsource_material_receipt_service import (
    OutsourceMaterialReceiptService,
    derive_receipt_totals,
    receipt_header_compat_fields,
)
from apps.kuaizhizao.services.outsource_receipt_lines import receipt_base_quantities_by_ids
from apps.kuaizhizao.services.warehouse_wo_outsource_pull_service import WarehouseWoOutsourcePullService
from apps.kuaizhizao.utils.outsource_settlement_helpers import receipt_base_quantities
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError

pytestmark = pytest.mark.asyncio

NOW = datetime(2026, 12, 7, 15, 0, 0)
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
    """展开 Q 对象，返回 (过滤条件字典, 连接方式) 列表。"""
    out = [(dict(condition.filters), condition.join_type)]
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

    async def count(self):
        return len(self._rows())

    def __await__(self):
        return self.all().__await__()

    async def values_list(self, *args, **kwargs):
        rows = self._rows()
        if kwargs.get("flat"):
            return [_get(row, args[0]) for row in rows]
        return [tuple(_get(row, name) for name in args) for row in rows]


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
    async def get_or_none(cls, **kwargs):
        cls.queries.append(_Query(cls, (), kwargs))
        rows = [
            row
            for row in cls.saved
            if all(_match_kw(row, key, expected) for key, expected in kwargs.items())
        ]
        return rows[0] if rows else None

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
        cls.next_id = 1


class _FakeOWO(_FakeModel):
    real = OutsourceWorkOrder


class _FakeReceipt(_FakeModel):
    """收货单表头替身：自增 ID 从 101 起，不和手工放的存量收货单（1、2…）撞号。"""

    real = OutsourceMaterialReceipt

    @classmethod
    def reset(cls):
        super().reset()
        cls.next_id = 101


class _FakeReceiptItem(_FakeModel):
    """收货明细行替身：bulk_create 的行必须已挂单据 ID，落进已存数据供建单后的重取。"""

    real = OutsourceMaterialReceiptItem
    bulk: list = []

    @classmethod
    async def bulk_create(cls, rows):
        cls.bulk.append(list(rows))
        for row in rows:
            assert isinstance(row, OutsourceMaterialReceiptItem), "收货明细行必须是真实模型实例"
            assert row.receipt_id, "收货明细行没有挂上收货单 ID"
            row.id = cls.next_id
            cls.next_id += 1
            cls.saved.append(row)

    @classmethod
    def reset(cls):
        super().reset()
        cls.bulk = []
        cls.next_id = 501


ALL_FAKES = (_FakeOWO, _FakeReceipt, _FakeReceiptItem)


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
        product_unit="件", quantity=Decimal("20"), received_quantity=Decimal("5"),
        qualified_quantity=Decimal("5"), unqualified_quantity=Decimal("0"),
        unit_price=Decimal("12.5"), supplier_id=8, supplier_code="S008", supplier_name="供应商八",
        supplier_contact="王经理", supplier_phone="13800000000",
        currency="CNY", exchange_rate=Decimal("1"), price_type=None, tax_rate=None,
        sales_order_id=901, sales_order_code="SO901",
    )
    values.update(overrides)
    return SimpleNamespace(save=AsyncMock(), **values)


def _item_line(line_id, receipt_id, *, qty, qualified, unqualified=Decimal("0"), line_no=1, unit="件", amount=None, **extra):
    row = OutsourceMaterialReceiptItem(
        tenant_id=1,
        receipt_id=receipt_id,
        line_no=line_no,
        material_id=652,
        material_code="P652",
        material_name="支架",
        material_spec="规格A",
        material_model="M-1",
        material_unit=unit,
        quantity=Decimal(str(qty)),
        qualified_quantity=Decimal(str(qualified)),
        unqualified_quantity=Decimal(str(unqualified)),
        unit_price=Decimal("12.5"),
        total_amount=Decimal(str(amount)) if amount is not None else Decimal(str(qualified)) * Decimal("12.5"),
        **extra,
    )
    row.id = line_id
    return row


def _receipt_row(**overrides):
    """存量收货单表头（带产品 / 供应商快照）。"""
    values = dict(
        id=1, tenant_id=1, uuid="u", status="completed", deleted_at=None,
        outsource_work_order_id=77, outsource_work_order_code="WW77", payable_recognition="on_receipt",
        product_id=652, product_code="P652", product_name="支架", product_spec="规格A", product_model="M-1",
        supplier_id=8, supplier_code="S008", supplier_name="供应商八", supplier_contact="王经理", supplier_phone="13800000000",
        currency="CNY", exchange_rate=Decimal("1"), price_type="tax_inclusive", tax_rate=None, net_amount=None, tax_amount=None,
        sales_order_id=901, sales_order_code="SO901", department_id=None, department_name=None, attachments=None,
        quantity=Decimal("12"), qualified_quantity=Decimal("8"), unqualified_quantity=Decimal("4"),
        process_waste_qty=None, material_waste_qty=None, nonconformance_reason=None, unit="件", unit_price=Decimal("12.5"),
        total_amount=Decimal("100"), warehouse_id=5, warehouse_name="一号仓", location_id=None, location_name=None,
        batch_number="B1", received_at=NOW, received_by=42, received_by_name="张三", remarks=None,
        created_by=42, created_by_name="张三", created_at=NOW, updated_at=NOW,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def _patched_models():
    """收货服务与收货明细读取两个模块里的模型引用一起换成替身。"""
    service_patch = patch.multiple(
        receipt_module,
        OutsourceMaterialReceipt=_FakeReceipt,
        OutsourceMaterialReceiptItem=_FakeReceiptItem,
        OutsourceWorkOrder=_FakeOWO,
        in_transaction=_tx,
        Tortoise=SimpleNamespace(get_connection=lambda name: SimpleNamespace(execute_query=AsyncMock())),
        today_site_str=lambda: "20261207",
        resolve_business_datetime=lambda value=None: NOW,
    )
    lines_patch = patch.multiple(
        receipt_lines_module,
        OutsourceMaterialReceiptItem=_FakeReceiptItem,
    )
    return service_patch, lines_patch


def _service():
    svc = OutsourceMaterialReceiptService()
    svc.get_user_info = AsyncMock(return_value={"name": "张三"})
    return svc


def _line_create(qty, qualified=None, unqualified=Decimal("0"), **extra):
    values = dict(
        quantity=Decimal(str(qty)),
        qualified_quantity=Decimal(str(qualified if qualified is not None else qty)),
        unqualified_quantity=Decimal(str(unqualified)),
    )
    values.update(extra)
    return OutsourceMaterialReceiptLineCreate(**values)


def _batch(lines, **overrides):
    values = dict(
        outsource_work_order_id=77,
        outsource_work_order_code="WW77",
        received_at=NOW,
        remarks="首批交回",
        attachments=[{"name": "送货单.pdf", "url": "/files/d.pdf"}],
        lines=lines,
    )
    values.update(overrides)
    return OutsourceMaterialReceiptBatchCreate(**values)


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


async def _paginate(tenant_id, lines, skip, limit):
    return {"data": lines[skip: skip + limit], "total": len(lines)}


_NO_CAPABILITY = patch(
    "apps.kuaizhizao.services.document_action_policy.outsource_work_order.assert_outsource_work_order_capability",
    lambda *a, **k: None,
)
_DEPARTMENT = patch(
    "apps.kuaizhizao.utils.document_staff_snapshot.snapshot_department_field",
    AsyncMock(return_value={"department_id": 3, "department_name": "仓储部"}),
)
_LIFECYCLE = patch(
    "apps.kuaizhizao.services.document_lifecycle_service.get_other_inbound_lifecycle",
    lambda record, milestones: {"status": record.status},
)
_FINALIZE = patch("apps.kuaizhizao.utils.production_line_fields.finalize_production_lines", _finalize_line_nos)
def _hub():
    """入库 Hub 列表能力增强的替身：原样返回响应，只用来断言传入的行数 / 单位。"""
    return Mock(side_effect=lambda rows, responses, kind, **kwargs: responses)


_HUB_TARGET = "apps.kuaizhizao.services.document_action_policy.enricher.enrich_inbound_hub_list_capabilities"
_PAYABLE_RECOGNITION = patch(
    "apps.kuaizhizao.services.document_recognition.resolve_payable_for_downstream",
    AsyncMock(return_value="on_receipt"),
)
_QUALITY_AUTOMATION = patch(
    "apps.kuaizhizao.services.quality_automation_service.QualityAutomationService",
    lambda: SimpleNamespace(maybe_auto_create_osqc_from_outsource_receipt=AsyncMock()),
)


def _posting_stack(svc, increase=None, resolve_location=None, locate=None, warehouses=None):
    """建单用到的过账 / 库位 / 异步任务打桩（按需传入要断言的 Mock）。"""
    convert, posting_kwargs = _posting_stub()
    return (
        patch.object(svc, "_schedule_cost_for_outsource_receipt", Mock()),
        patch.object(svc, "_schedule_auto_payable_for_outsource_receipt", Mock()),
        patch(
            f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids",
            AsyncMock(return_value=warehouses or {}),
        ),
        patch(
            f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair",
            resolve_location if resolve_location is not None else AsyncMock(return_value=(3, "一号仓-整仓")),
        ),
        patch(f"{_WAREHOUSE_HELPERS}._locate_line_location_by_code", locate if locate is not None else AsyncMock()),
        patch(
            "apps.master_data.models.warehouse.StorageLocation.filter",
            lambda *a, **k: SimpleNamespace(values=AsyncMock(return_value=[{"id": 3, "name": "整仓"}, {"id": 9, "name": "A 区 01"}])),
        ),
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._increase_stock_no_atomic",
            increase if increase is not None else AsyncMock(),
        ),
        patch(f"{_WAREHOUSE_HELPERS}._convert_line_to_posting_quantities", convert),
        patch(f"{_WAREHOUSE_HELPERS}._inventory_posting_call_kwargs", posting_kwargs),
        patch(f"{_WAREHOUSE_HELPERS}._load_document_line_materials", AsyncMock(return_value={652: object()})),
    )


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


# ==================== 纯函数 ====================

def test_derive_receipt_totals_sums_lines_and_keeps_unrecorded_waste_empty():
    lines = [
        _item_line(1, 1, qty=10, qualified=8, unqualified=2),
        _item_line(2, 1, qty="2.5", qualified="2.5", line_no=2),
    ]
    totals = derive_receipt_totals(lines)
    assert totals["quantity"] == Decimal("12.5")
    assert (totals["qualified_quantity"], totals["unqualified_quantity"]) == (Decimal("10.5"), Decimal("2"))
    # 所有行都没录工废 / 料废：合计留空，不拿 0 顶替「没录」
    assert totals["process_waste_qty"] is None and totals["material_waste_qty"] is None
    assert (totals["total_amount"], totals["total_quantity"], totals["total_items"], totals["quantity_unit"]) == (
        Decimal("131.25"), 12.5, 2, "件",
    )
    lines[0].process_waste_qty, lines[1].process_waste_qty = Decimal("1.5"), None
    assert derive_receipt_totals(lines)["process_waste_qty"] == Decimal("1.5")
    lines[1].material_unit = "套"
    assert derive_receipt_totals(lines)["quantity_unit"] is None


def test_receipt_header_compat_fields_take_first_line():
    first = _item_line(1, 1, qty=10, qualified=8)
    first.warehouse_id, first.warehouse_name = 5, "一号仓"
    first.location_id, first.location_name, first.location_code = 9, "A 区 01", "A-01"
    first.batch_number = "B1"
    first.material_spec, first.material_model = "规格A", "M-1"
    assert receipt_header_compat_fields(first) == {
        "product_id": 652,
        "product_code": "P652",
        "product_name": "支架",
        "product_spec": "规格A",
        "product_model": "M-1",
        "unit": "件",
        "warehouse_id": 5,
        "warehouse_name": "一号仓",
        "location_id": 9,
        "location_name": "A 区 01",
        "batch_number": "B1",
    }
    bare = _item_line(2, 1, qty=1, qualified=1)
    bare.material_spec = None
    fields = receipt_header_compat_fields(bare)
    assert fields["warehouse_id"] is None and fields["location_id"] is None and fields["product_spec"] is None


def test_receipt_base_quantities_only_counts_qualified_once_breakdown_recorded():
    # 录了合格 / 不合格：只认合格数量（全不合格的收货没有入库，不计费、不可结算 / 退货）
    assert receipt_base_quantities(Decimal("12"), Decimal("10"), Decimal("2")) == Decimal("10")
    assert receipt_base_quantities(Decimal("5"), Decimal("0"), Decimal("5")) == Decimal("0")
    # 历史单据只记了收货数量：按收货数量
    assert receipt_base_quantities(Decimal("5"), Decimal("0"), Decimal("0")) == Decimal("5")
    assert receipt_base_quantities(Decimal("5"), None, None) == Decimal("5")


async def test_receipt_base_quantities_by_ids_sums_line_bases_not_rounded_header():
    # 表头数量列在库里只有 2 位小数：数量口径读明细行合计，不读表头
    _seed_receipts()
    _FakeReceiptItem.saved[0].quantity = Decimal("16.6666")
    _FakeReceiptItem.saved[0].qualified_quantity = Decimal("16.6666")
    _FakeReceiptItem.saved[0].unqualified_quantity = Decimal("0")
    _FakeReceiptItem.saved[1].quantity = Decimal("2")
    _FakeReceiptItem.saved[1].qualified_quantity = Decimal("0")
    _FakeReceiptItem.saved[1].unqualified_quantity = Decimal("2")
    with patch.multiple(receipt_lines_module, OutsourceMaterialReceiptItem=_FakeReceiptItem):
        bases = await receipt_base_quantities_by_ids(1, [1, 2])
    assert bases == {1: Decimal("16.6666"), 2: Decimal("1")}
    assert _FakeReceipt.queries == []
    with patch.multiple(receipt_lines_module, OutsourceMaterialReceiptItem=_FakeReceiptItem):
        assert await receipt_base_quantities_by_ids(1, []) == {}


def test_receipt_schemas_require_lines_and_encode_audit_fields_by_alias():
    with pytest.raises(PydanticValidationError):
        OutsourceMaterialReceiptBatchCreate(outsource_work_order_id=77)
    line = OutsourceMaterialReceiptLineCreate(quantity=Decimal("1"))
    assert line.qualified_quantity == Decimal("0") and line.unqualified_quantity == Decimal("0")
    response = OutsourceMaterialReceiptResponse.model_validate(_receipt_row())
    dumped = response.model_dump(by_alias=True)
    assert dumped["tenantId"] == 1 and dumped["createdAt"] == NOW
    assert dumped["items"] is None and dumped["product_id"] == 652 and dumped["supplier_id"] == 8
    assert (dumped["net_amount"], dumped["tax_amount"], dumped["sales_order_code"]) == (None, None, "SO901")
    batch = OutsourceMaterialReceiptBatchResponse.model_validate(
        SimpleNamespace(created_count=1, receipts=[response])
    )
    assert batch.model_dump(by_alias=True)["createdCount"] == 1
    assert isinstance(batch.receipts[0], OutsourceMaterialReceiptResponse)


# ==================== 预览 ====================

async def test_receipt_preview_carries_product_snapshot_and_pending():
    _FakeOWO.saved = [_owo(), _owo(id=78, code="WW78", quantity=Decimal("5"), received_quantity=Decimal("5"))]
    svc = _service()
    with _patched_models()[0], _NO_CAPABILITY:
        preview = await svc.get_receipt_preview(1, 77)
        empty = await svc.get_receipt_preview(1, 78)
    assert len(preview.lines) == 1
    line = preview.lines[0]
    assert (line.product_id, line.product_code, line.product_name, line.product_spec, line.product_model, line.unit) == (
        652, "P652", "支架", "规格A", "M-1", "件",
    )
    assert (line.ordered_quantity, line.received_quantity, line.pending_quantity) == (Decimal("20"), Decimal("5"), Decimal("15"))
    assert (preview.outsource_work_order_id, preview.outsource_work_order_code, preview.message) == (77, "WW77", None)
    assert empty.lines == [] and empty.message == "委外数量已全部收货，无可入库明细"


# ==================== 建单：一张多行单据 ====================

async def test_batch_receipt_creates_one_document_with_lines_and_posts_qualified_per_line():
    owo = _owo()
    _FakeOWO.saved = [owo]
    svc = _service()
    increase = AsyncMock()
    service_patch, lines_patch = _patched_models()

    with _Stack(
        service_patch, lines_patch, _NO_CAPABILITY, _DEPARTMENT, _LIFECYCLE, _FINALIZE,
        _PAYABLE_RECOGNITION, _QUALITY_AUTOMATION, *_posting_stack(svc, increase=increase),
    ):
        result = await svc.create_material_receipt_batch(
            1,
            _batch(
                [
                    # 同一产品拆两行入库（两个批号）：8 合格 + 2 不格；第二行全部不合格（不入库）
                    _line_create(10, qualified=8, unqualified=2, warehouse_id=5, warehouse_name="一号仓", batch_number="B1",
                                 process_waste_qty="1.5", material_waste_qty="0.5", notes=" 首批 ", serial_numbers=["SN1", " "]),
                    _line_create(2, qualified=0, unqualified=2, warehouse_id=6, warehouse_name="六号仓", batch_number="B2",
                                 process_waste_qty="2", production_date=date(2026, 12, 1)),
                ],
                department_id=3,
                nonconformance_reason=" 尺寸超差 ",
            ),
            created_by=42,
            created_by_name=" 张三 ",
        )
        # 成本暂估与应付单在事务提交后异步触发（替身在 with 里取，退出后恢复成原方法）
        schedule_cost = svc._schedule_cost_for_outsource_receipt
        schedule_payable = svc._schedule_auto_payable_for_outsource_receipt

    # 一张单据：表头是首行兼容值 + 明细合计 + 产品 / 供应商 / 价格快照 + 经办部门 + 附件
    assert len(_FakeReceipt.created) == 1
    header = _FakeReceipt.created[0]
    receipt_id = result.receipts[0].id
    assert header["code"] == "OWR-20261207-0001"
    assert (header["quantity"], header["qualified_quantity"], header["unqualified_quantity"]) == (Decimal("12"), Decimal("8"), Decimal("4"))
    assert (header["process_waste_qty"], header["material_waste_qty"]) == (Decimal("3.5"), Decimal("0.5"))
    assert header["total_amount"] == Decimal("100.00")  # 只有合格的 8 件计费
    assert (header["product_id"], header["product_code"], header["product_name"], header["product_spec"], header["product_model"], header["unit"]) == (
        652, "P652", "支架", "规格A", "M-1", "件",
    )
    assert (header["warehouse_id"], header["warehouse_name"], header["batch_number"]) == (5, "一号仓", "B1")
    assert (header["supplier_id"], header["supplier_code"], header["supplier_name"], header["supplier_contact"]) == (8, "S008", "供应商八", "王经理")
    # 没填税率：不拆未税 / 税额；币种 / 汇率 / 价格类型 / 来源销售订单随委外工单带
    assert (header["net_amount"], header["tax_amount"], header["tax_rate"]) == (None, None, None)
    assert (header["currency"], header["exchange_rate"], header["price_type"]) == ("CNY", Decimal("1"), "tax_inclusive")
    assert (header["sales_order_id"], header["sales_order_code"]) == (901, "SO901")
    assert header["department_id"] == 3 and header["department_name"] == "仓储部"
    assert header["attachments"] == [{"name": "送货单.pdf", "url": "/files/d.pdf"}]
    assert header["nonconformance_reason"] == "尺寸超差" and header["remarks"] == "首批交回"
    assert (header["status"], header["payable_recognition"]) == ("completed", "on_receipt")
    assert header["received_by"] == 42 and header["received_by_name"] == "张三"
    assert header["created_by"] == 42 and header["created_by_name"] == "张三"

    # 明细一次 bulk_create，行都挂上单据 ID；行上的产品快照取委外工单
    assert len(_FakeReceiptItem.bulk) == 1
    assert [row.receipt_id for row in _FakeReceiptItem.bulk[0]] == [receipt_id] * 2
    first, second = result.receipts[0].items
    assert [(item.id, item.line_no, item.quantity, item.qualified_quantity, item.unqualified_quantity) for item in (first, second)] == [
        (501, 1, Decimal("10"), Decimal("8"), Decimal("2")),
        (502, 2, Decimal("2"), Decimal("0"), Decimal("2")),
    ]
    assert (first.material_code, first.material_name, first.material_spec, first.material_model, first.material_unit) == ("P652", "支架", "规格A", "M-1", "件")
    assert (first.total_amount, second.total_amount) == (Decimal("100.00"), Decimal("0.00"))
    assert first.batch_number == "B1" and first.serial_numbers == ["SN1"] and first.notes == "首批"
    assert (first.process_waste_qty, first.material_waste_qty) == (Decimal("1.5"), Decimal("0.5"))
    assert (second.warehouse_id, second.warehouse_name, second.batch_number, second.production_date) == (6, "六号仓", "B2", date(2026, 12, 1))
    assert (second.location_id, second.location_code, second.location_name) == (3, "一号仓-整仓", "整仓")

    # 来源单据锁行；只有合格品计入已收数量
    assert any(q.locked and q.kwargs.get("id") == 77 for q in _FakeOWO.queries)
    assert owo.received_quantity == Decimal("13") and owo.qualified_quantity == Decimal("13")
    assert owo.unqualified_quantity == Decimal("4")
    owo.save.assert_awaited_once()

    # 库存按行入库：只入合格数量，行仓库 / 批号 / 序列号 / 库位 / 行级幂等键；全不合格的行不入库
    assert increase.await_count == 1
    call = increase.await_args.kwargs
    assert call["quantity"] == Decimal("8") and call["material_id"] == 652
    assert call["batch_no"] == "B1" and call["serial_nos"] == ["SN1"]
    assert call["warehouse_id"] == 5 and call["to_warehouse_id"] == 5 and call["to_warehouse_name"] == "一号仓"
    assert call["location_id"] == 3 and call["location_code"] == "一号仓-整仓"
    # 新批次没录生产日期：台账生产日期按收货日期
    assert call["ledger_production_date"] == date(2026, 12, 7) and call["ledger_expiry_date"] is None
    assert call["source_type"] == "outsource_material_receipt" and call["source_doc_id"] == receipt_id
    assert call["source_doc_code"] == "OWR-20261207-0001" and call["movement_type"] == "outsource_receipt"
    assert call["operator_id"] == 42 and call["operator_name"] == "张三"
    assert call["idempotency_key"] == f"outsource_material_receipt:{receipt_id}:inc:501"

    # 成本暂估与应付单在事务提交后异步触发
    schedule_cost.assert_called_once_with(tenant_id=1, receipt_id=receipt_id)
    schedule_payable.assert_called_once_with(tenant_id=1, receipt_id=receipt_id, outsource_work_order_id=77, created_by=42)

    # 响应：一张单据 + 两行明细 + 明细派生的合计
    assert result.created_count == 1
    assert result.receipts[0].total_quantity == 12.0 and result.receipts[0].total_items == 2
    assert result.receipts[0].quantity_unit == "件" and result.receipts[0].supplier_name == "供应商八"
    assert result.receipts[0].product_code == "P652" and result.receipts[0].lifecycle == {"status": "completed"}


async def test_batch_receipt_with_tax_rate_splits_net_and_tax_from_work_order():
    _FakeOWO.saved = [_owo(tax_rate=Decimal("13"))]
    svc = _service()
    service_patch, lines_patch = _patched_models()

    with _Stack(
        service_patch, lines_patch, _NO_CAPABILITY, _LIFECYCLE, _FINALIZE,
        _PAYABLE_RECOGNITION, _QUALITY_AUTOMATION, *_posting_stack(svc),
    ):
        # 含税（委外工单没填价格类型，按采购口径默认含税）：价税合计 25，未税 = 25 / 1.13
        result = await svc.create_material_receipt_batch(
            1, _batch([_line_create(2, warehouse_id=5, warehouse_name="一号仓")]), created_by=42
        )
        # 不含税：未税 25，税额 = 25 × 13%
        _FakeOWO.saved = [_owo(tax_rate=Decimal("13"), price_type="tax_exclusive")]
        await svc.create_material_receipt_batch(
            1, _batch([_line_create(2, warehouse_id=5, warehouse_name="一号仓")], code="OWR-X"), created_by=42
        )
    incl, excl = _FakeReceipt.created
    assert (incl["total_amount"], incl["net_amount"], incl["tax_amount"]) == (Decimal("25.00"), Decimal("22.12"), Decimal("2.88"))
    assert (incl["price_type"], incl["tax_rate"]) == ("tax_inclusive", Decimal("13"))
    assert (excl["net_amount"], excl["tax_amount"], excl["price_type"]) == (Decimal("25.00"), Decimal("3.25"), "tax_exclusive")
    assert result.receipts[0].net_amount == Decimal("22.12") and result.receipts[0].tax_rate == Decimal("13")


async def test_batch_receipt_rejects_invalid_lines_and_over_pending():
    owo = _owo()  # 待收 15
    _FakeOWO.saved = [owo]
    _FakeReceipt.saved = [_receipt_row(id=1, code="OWR-DUP")]
    svc = _service()
    service_patch, lines_patch = _patched_models()
    valid = dict(quantity=Decimal("1"), qualified_quantity=Decimal("1"), warehouse_id=5, warehouse_name="一号仓")

    with _Stack(
        service_patch, lines_patch, _NO_CAPABILITY, _FINALIZE,
        patch(f"{_WAREHOUSE_HELPERS}._load_active_warehouses_by_ids", AsyncMock(return_value={})),
        patch(f"{_WAREHOUSE_HELPERS}._resolve_line_location_pair", AsyncMock(return_value=(3, "一号仓-整仓"))),
        patch(
            "apps.master_data.models.warehouse.StorageLocation.filter",
            lambda *a, **k: SimpleNamespace(values=AsyncMock(return_value=[{"id": 3, "name": "整仓"}])),
        ),
    ):
        # 明细行的收货数量必须大于 0（入参约束）；合格 + 不合格必须等于收货数量
        with pytest.raises(PydanticValidationError, match="greater than 0"):
            OutsourceMaterialReceiptLineCreate(**{**valid, "quantity": Decimal("0"), "qualified_quantity": Decimal("0")})
        with pytest.raises(ValidationError, match="第 2 行收货数量必须等于合格数量加不合格数量"):
            await svc.create_material_receipt_batch(
                1,
                _batch([OutsourceMaterialReceiptLineCreate(**valid), OutsourceMaterialReceiptLineCreate(
                    line_no=2, quantity=Decimal("5"), qualified_quantity=Decimal("3"), warehouse_id=5, warehouse_name="一号仓")]),
                created_by=42,
            )
        with pytest.raises(ValidationError, match="第 1 行工废数量与料废数量合计不能超过不合格数量"):
            await svc.create_material_receipt_batch(
                1,
                _batch([OutsourceMaterialReceiptLineCreate(
                    quantity=Decimal("5"), qualified_quantity=Decimal("4"), unqualified_quantity=Decimal("1"),
                    process_waste_qty=Decimal("2"), warehouse_id=5, warehouse_name="一号仓")]),
                created_by=42,
            )
        with pytest.raises(ValidationError, match="第 1 行须选择入库仓库"):
            await svc.create_material_receipt_batch(
                1, _batch([OutsourceMaterialReceiptLineCreate(quantity=Decimal("1"), qualified_quantity=Decimal("1"))]), created_by=42
            )
        # 各行合格数量合计不能超过待收数量
        with pytest.raises(ValidationError, match="合格数量 16 不能超过待收数量 15"):
            await svc.create_material_receipt_batch(
                1,
                _batch([OutsourceMaterialReceiptLineCreate(**{**valid, "quantity": Decimal("10"), "qualified_quantity": Decimal("10")}),
                        OutsourceMaterialReceiptLineCreate(**{**valid, "quantity": Decimal("6"), "qualified_quantity": Decimal("6")})]),
                created_by=42,
            )
        with pytest.raises(ValidationError, match="委外收货单编码 OWR-DUP 已存在"):
            await svc.create_material_receipt_batch(1, _batch([OutsourceMaterialReceiptLineCreate(**valid)], code="OWR-DUP"), created_by=42)
    assert _FakeReceipt.created == [] and owo.save.await_count == 0


async def test_batch_receipt_line_location_resolution():
    _FakeOWO.saved = [_owo()]
    svc = _service()
    service_patch, lines_patch = _patched_models()
    resolve_location = AsyncMock(side_effect=[(9, "A-01"), (None, None), (3, "整仓-默认")])
    locate = AsyncMock(return_value=(9, "A-01"))
    warehouses = {5: SimpleNamespace(id=5, name="五号仓主数据"), 6: SimpleNamespace(id=6, name="六号仓")}

    with _Stack(
        service_patch, lines_patch, _NO_CAPABILITY, _LIFECYCLE, _FINALIZE,
        _PAYABLE_RECOGNITION, _QUALITY_AUTOMATION,
        *_posting_stack(svc, resolve_location=resolve_location, locate=locate, warehouses=warehouses),
    ):
        result = await svc.create_material_receipt_batch(
            1,
            _batch(
                [
                    # 带了库位 ID：校验归属
                    _line_create(1, warehouse_id=5, location_id=9),
                    # 只给库位编码：共享助手不按编码找，再按编码定位
                    _line_create(1, warehouse_id=5, location_code=" A-01 "),
                    # 都没带：落仓库默认库位；没给名称时仓库名称取仓库主数据
                    _line_create(1, warehouse_id=6),
                ]
            ),
            created_by=42,
        )
    first, second, third = result.receipts[0].items
    assert (first.location_id, first.location_code) == (9, "A-01")
    assert (second.location_id, second.location_code) == (9, "A-01")
    assert (third.location_id, third.location_code) == (3, "整仓-默认")
    assert third.warehouse_name == "六号仓"
    assert [(call.kwargs["warehouse_id"], call.kwargs["location_id"], call.kwargs["location_code"]) for call in resolve_location.await_args_list] == [
        (5, 9, None), (5, None, "A-01"), (6, None, None),
    ]
    locate.assert_awaited_once_with(1, warehouse_id=5, code="A-01", material_label="P652", direction_label="入库")


# ==================== 旧的单行请求 ====================

async def test_legacy_single_line_receipt_becomes_one_line():
    _FakeOWO.saved = [_owo()]
    svc = _service()
    increase = AsyncMock()
    resolve_location = AsyncMock(return_value=(3, "一号仓-整仓"))
    recognition = AsyncMock(return_value="on_receipt")
    service_patch, lines_patch = _patched_models()

    with _Stack(
        service_patch, lines_patch, _NO_CAPABILITY, _LIFECYCLE, _FINALIZE,
        patch("apps.kuaizhizao.services.document_recognition.resolve_payable_for_downstream", recognition),
        _QUALITY_AUTOMATION, *_posting_stack(svc, increase=increase, resolve_location=resolve_location),
    ):
        # 旧请求体的收货数量没有 gt 约束：数量不大于 0 仍是业务校验错（400），不是入参格式错
        with pytest.raises(ValidationError, match="收货数量必须大于 0"):
            await svc.create_material_receipt(
                1,
                OutsourceMaterialReceiptCreate(
                    outsource_work_order_id=77, outsource_work_order_code="WW77", quantity=Decimal("0"),
                    qualified_quantity=Decimal("0"), unit="件", warehouse_id=5,
                ),
                created_by=42,
            )
        result = await svc.create_material_receipt(
            1,
            OutsourceMaterialReceiptCreate(
                outsource_work_order_id=77, outsource_work_order_code="WW77",
                quantity=Decimal("10"), qualified_quantity=Decimal("9"), unqualified_quantity=Decimal("1"),
                process_waste_qty=Decimal("1"), unit="个", warehouse_id=5, warehouse_name="一号仓",
                location_name="A-01",  # 旧前端把库位编码放在 location_name 里提交
                batch_number="B1", nonconformance_reason="划伤", remarks="旧请求",
            ),
            created_by=42,
        )
        # 立账策略只在请求体显式带了才随请求，否则按来源委外工单解析
        assert recognition.await_args.args[1:] == (8,)
        assert recognition.await_args.kwargs["upstream"].id == 77 and recognition.await_args.kwargs["provided"] is None
        await svc.create_material_receipt(
            1,
            OutsourceMaterialReceiptCreate(
                outsource_work_order_id=77, outsource_work_order_code="WW77", quantity=Decimal("1"),
                qualified_quantity=Decimal("1"), unit="个", warehouse_id=5, warehouse_name="一号仓",
                payable_recognition="on_partner_statement",
            ),
            created_by=42,
        )
        assert recognition.await_args.kwargs["provided"] == "on_partner_statement"

    assert isinstance(result, OutsourceMaterialReceiptResponse) and result.total_items == 1
    line = result.items[0]
    assert (line.quantity, line.qualified_quantity, line.unqualified_quantity, line.process_waste_qty) == (
        Decimal("10"), Decimal("9"), Decimal("1"), Decimal("1"),
    )
    # 请求体的单位不作数：行单位取委外工单的产品单位快照
    assert line.material_unit == "件" and line.total_amount == Decimal("112.50")
    # 旧请求的 location_name 当库位编码用
    assert resolve_location.await_args_list[0].kwargs["location_code"] == "A-01"
    assert increase.await_args_list[0].kwargs["quantity"] == Decimal("9")
    assert result.quantity == Decimal("10") and result.nonconformance_reason == "划伤" and result.remarks == "旧请求"
    assert result.payable_recognition == "on_receipt"


# ==================== 列表 / 详情 ====================

def _seed_receipts():
    _FakeReceipt.saved = [
        _receipt_row(id=1, uuid="u1", code="OWR-20261205-0001"),
        _receipt_row(
            id=2, uuid="u2", code="OWR-20261205-0002", outsource_work_order_id=78, outsource_work_order_code="WW78",
            product_id=999, product_code="P999", product_name="别的产品", supplier_id=9, supplier_name="供应商九",
            quantity=Decimal("1"), qualified_quantity=Decimal("1"), unqualified_quantity=Decimal("0"), unit="套",
            unit_price=Decimal("1"), total_amount=Decimal("1"), batch_number=None, created_at=datetime(2026, 12, 6),
        ),
    ]
    _FakeReceiptItem.saved = [
        _item_line(31, 1, qty=10, qualified=8, unqualified=2, line_no=1, warehouse_id=5, warehouse_name="一号仓", batch_number="B1"),
        _item_line(32, 1, qty=2, qualified=0, unqualified=2, line_no=2, amount=0),
        _item_line(33, 2, qty=1, qualified=1, line_no=1, unit="套", amount=1),
    ]


async def test_receipt_list_and_detail_attach_lines_and_search_header_snapshot():
    _seed_receipts()
    svc = _service()
    service_patch, lines_patch = _patched_models()

    hub = _hub()
    with _Stack(service_patch, lines_patch, _LIFECYCLE, patch(_HUB_TARGET, hub)):
        rows = await svc.list_material_receipts(1, keyword="支架")
        line_queries_after_list = len(_FakeReceiptItem.queries)
        detail = await svc.get_material_receipt(1, 1)

    # 关键词直接搜收货单表头的产品 / 供应商 / 单号快照：不回查委外工单，也不扫明细行
    assert _FakeOWO.queries == [] and line_queries_after_list == 1
    root = _FakeReceipt.queries[0].args[0]
    keyword_q = next(child for child in root.children if child.join_type == Q.OR)
    assert {key for filters, _join in _flatten_q(keyword_q) for key in filters} == {
        "code__icontains", "outsource_work_order_code__icontains", "product_code__icontains",
        "product_name__icontains", "supplier_name__icontains",
    }
    assert [value for filters, _join in _flatten_q(keyword_q) for value in filters.values()] == ["支架"] * 5
    assert [row.code for row in rows] == ["OWR-20261205-0001"]
    assert hub.call_args.kwargs["item_counts"] == {1: 2} and hub.call_args.kwargs["quantity_units"] == {1: "件"}
    assert rows[0].total_items == 2 and rows[0].total_quantity == 12.0 and rows[0].supplier_name == "供应商八"
    assert rows[0].product_code == "P652" and rows[0].sales_order_code == "SO901"

    assert detail.total_items == 2 and [item.id for item in detail.items] == [31, 32]
    assert detail.quantity == Decimal("12") and detail.total_amount == Decimal("100")
    assert detail.lifecycle == {"status": "completed"}

    _FakeReceipt.queries = []
    with _Stack(service_patch, lines_patch, _LIFECYCLE, patch(_HUB_TARGET, _hub())):
        assert [row.code for row in await svc.list_material_receipts(1, keyword="供应商九")] == ["OWR-20261205-0002"]


async def test_receipt_detail_missing_raises_and_lock_busy_maps_to_business_error():
    svc = _service()
    service_patch, lines_patch = _patched_models()

    with _Stack(service_patch, lines_patch, _NO_CAPABILITY):
        with pytest.raises(NotFoundError, match="委外收货单ID 9 不存在"):
            await svc.get_material_receipt(1, 9)

    locked = AsyncMock(side_effect=RuntimeError("could not obtain lock on relation apps_kuaizhizao_outsource_work_orders"))
    with _Stack(service_patch, lines_patch, patch.object(svc, "_acquire_outsource_work_order_row_lock", locked)):
        with pytest.raises(BusinessLogicError, match="委外工单正被其他未提交的数据库事务占用"):
            await svc.create_material_receipt_batch(1, _batch([_line_create(1, warehouse_id=5)]), created_by=42)


# ==================== 取单（来源行 = 委外工单） ====================

async def test_pull_lines_carry_product_snapshot_and_pull_to_receipt_creates_batch():
    _FakeOWO.saved = [
        _owo(),  # 待收 15
        _owo(id=78, code="WW78", product_unit=None),  # 待收 15，产品单位快照为空 → 件
        _owo(id=79, code="WW79", received_quantity=Decimal("20")),  # 已收完
    ]
    created_svc = SimpleNamespace(
        create_material_receipt_batch=AsyncMock(
            return_value=SimpleNamespace(receipts=[SimpleNamespace(id=101, code="OWR-1")])
        )
    )

    with _Stack(
        patch.multiple(model_module, OutsourceWorkOrder=_FakeOWO),
        patch(
            "apps.kuaizhizao.services.document_action_policy.outsource_work_order.derive_outsource_work_order_capabilities",
            lambda owo: SimpleNamespace(push_outsource_receipt=SimpleNamespace(allowed=True)),
        ),
        patch("apps.kuaizhizao.utils.inventory_helper.paginate_pull_lines_with_stock", _paginate),
        patch.object(pull_module, "_resolve_material_warehouse", AsyncMock(return_value=(5, "默认仓"))),
        patch.object(receipt_module, "OutsourceMaterialReceiptService", lambda: created_svc),
    ):
        svc = WarehouseWoOutsourcePullService()
        listed = await svc._list_outsource_receipt_lines(
            1, skip=0, limit=20, keyword=None, outsource_work_order_id=None, pullable_only=True
        )
        result = await svc._create_outsource_receipts(1, [77], created_by=42)

    # 取单行：产品规格 / 单位取委外工单快照（不再写死 None / 件），带供应商 ID；已收完的不列
    assert [row["id"] for row in listed["data"]] == [77, 78]
    assert (listed["data"][0]["material_spec"], listed["data"][0]["unit"], listed["data"][0]["supplier_id"]) == ("规格A", "件", 8)
    assert listed["data"][1]["unit"] == "件"
    assert float(listed["data"][0]["remaining_quantity"]) == 15

    # 取单转收货：一张委外工单生成一张只有一行的收货单（整笔待收量入物料默认仓，全部按合格）
    created_svc.create_material_receipt_batch.assert_awaited_once()
    batch = created_svc.create_material_receipt_batch.await_args.args[1]
    assert batch.outsource_work_order_id == 77 and len(batch.lines) == 1
    assert (batch.lines[0].quantity, batch.lines[0].qualified_quantity) == (Decimal("15"), Decimal("15"))
    assert (batch.lines[0].warehouse_id, batch.lines[0].warehouse_name) == (5, "默认仓")
    assert result["receipts"] == [{"receipt_id": 101, "receipt_code": "OWR-1", "outsource_work_order_id": 77}]
    assert result["message"] == "委外收货单创建成功"


# ==================== 消费方读收货单自己的快照 ====================

async def test_inspection_pull_candidates_read_receipt_snapshot():
    _seed_receipts()
    svc = OutsourceInspectionService()
    policy = AsyncMock(return_value=("plan", None, None))

    with _Stack(
        patch.multiple(inspection_module, OutsourceMaterialReceipt=_FakeReceipt, OutsourceWorkOrder=_FakeOWO),
        patch.object(svc, "_ensure_module_enabled", AsyncMock()),
        patch.object(svc, "_existing_by_receipt", AsyncMock(return_value={})),
        patch.object(inspection_module, "resolve_inspection_policy", policy),
    ):
        result = await svc.list_receipt_pull_candidates(1, keyword="支架")

    # 关键词直接搜收货单表头，不再查委外工单
    assert _FakeOWO.queries == []
    assert [row["code"] for row in result["items"]] == ["OWR-20261205-0001"]
    row = result["items"][0]
    assert (row["material_id"], row["material_code"], row["material_name"]) == (652, "P652", "支架")
    assert (row["supplier_id"], row["supplier_name"], row["quantity"], row["unit"], row["batch_number"]) == (8, "供应商八", 12.0, "件", "B1")
    assert row["can_pull"] is True and row["pushable_lines"] == 1
    policy.assert_awaited_once_with(1, "osqc", material_id=652)


async def test_statement_receipt_detail_reads_receipt_snapshot_and_lines():
    from apps.kuaizhizao.finance.services import partner_statement_service as statement_module

    _seed_receipts()

    with _Stack(
        patch.object(model_module, "OutsourceMaterialReceipt", _FakeReceipt),
        patch.multiple(receipt_lines_module, OutsourceMaterialReceiptItem=_FakeReceiptItem),
    ):
        detail = await statement_module.PartnerStatementService._build_outsource_receipt_line_detail(None, 1, 1)

    assert _FakeOWO.queries == []
    assert (detail["doc_type"], detail["doc_id"], detail["doc_code"], detail["partner_name"]) == (
        "outsource_material_receipt", 1, "OWR-20261205-0001", "供应商八",
    )
    assert [
        (item["material_code"], item["material_name"], item["material_spec"], item["quantity"], item["qualified_quantity"],
         item["unqualified_quantity"], item["amount"], item["warehouse_name"], item["batch_number"])
        for item in detail["items"]
    ] == [
        ("P652", "支架", "规格A", 10.0, 8.0, 2.0, 100.0, "一号仓", "B1"),
        ("P652", "支架", "规格A", 2.0, 0.0, 2.0, 0.0, None, None),
    ]
    # 单据级的质检结论：有不合格 → 不合格；金额用收货单自己的快照，不回查委外工单单价
    assert detail["items"][0]["inspection_passed"] is False and detail["items"][0]["quality_status"] == "不合格"
    assert detail["items"][0]["unit_price"] == 12.5 and detail["items"][0]["inspection_date"]
