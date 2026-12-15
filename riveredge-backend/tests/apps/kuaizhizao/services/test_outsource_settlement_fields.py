"""委外结算单补字段（服务级，无库：查询全部打桩；create 的入参按真实模型字段校验）。

覆盖：表头币种 / 汇率 / 价格类型随收货单（多张收货单须一致、显式传入须与收货单一致）、
未税金额 / 税额按行税率与价格类型逐行拆分（扣款行取负、红字行取负、缺税率留空）、
加工费行的产品 / 单位 / 税率 / 收货日期读收货单快照、扣款行记超耗物料（同一工单每种物料一条、已扣过不能重复扣）、
行号按请求体或顺序编号、表头经办部门 / 供应商联系人 / 附件 / 约定付款日落库、
保存时价格类型变化已有的行重新拆分、自动生成的红字单只能改有限字段、可结算收货单带出收货单快照。
"""

from contextlib import asynccontextmanager
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

import apps.kuaizhizao.services.outsource_material_deduction_service as deduction_module
import apps.kuaizhizao.services.outsource_material_receipt_service as receipt_service_module
import apps.kuaizhizao.services.outsource_settlement_service as settlement_module
from apps.kuaizhizao.models.outsource_settlement import OutsourceSettlement, OutsourceSettlementItem
from apps.kuaizhizao.models.outsource_work_order import OutsourceMaterialReceipt, OutsourceWorkOrder
from apps.kuaizhizao.schemas.outsource_settlement import (
    OutsourceSettlementCreate,
    OutsourceSettlementItemCreate,
    OutsourceSettlementUpdate,
)
from apps.kuaizhizao.services.outsource_material_deduction_service import (
    OutsourceMaterialDeductionPreviewLine,
    OutsourceMaterialDeductionService,
    TakenDeductions,
    drop_taken_preview_lines,
)
from apps.kuaizhizao.services.outsource_settlement_service import OutsourceSettlementService
from apps.master_data.models.supplier import Supplier
from infra.exceptions.exceptions import BusinessLogicError, ValidationError
from outsource_fakes import FakeModel

pytestmark = pytest.mark.asyncio

NOW = datetime(2026, 12, 7, 15, 0, 0)
USER = SimpleNamespace(id=42, full_name="张三", username="zhang")


class _FakeSettlement(FakeModel):
    real = OutsourceSettlement


class _FakeSettlementItem(FakeModel):
    real = OutsourceSettlementItem


class _FakeReceipt(FakeModel):
    real = OutsourceMaterialReceipt


class _FakeOWO(FakeModel):
    real = OutsourceWorkOrder


class _FakeSupplier(FakeModel):
    real = Supplier


ALL_FAKES = (_FakeSettlement, _FakeSettlementItem, _FakeReceipt, _FakeOWO, _FakeSupplier)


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


class _Stack:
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


def _stack(*, department=(None, None), base_quantities=None, returned=None, payables=None):
    """结算服务与扣款服务里的模型引用换成替身；部门快照 / 可结算基数 / 已退量 / 应付链接打桩。"""
    base_quantities = base_quantities or {}
    returned = returned or {}
    return _Stack(
        patch.multiple(
            settlement_module,
            OutsourceSettlement=_FakeSettlement,
            OutsourceSettlementItem=_FakeSettlementItem,
            OutsourceMaterialReceipt=_FakeReceipt,
            OutsourceWorkOrder=_FakeOWO,
            Supplier=_FakeSupplier,
            in_transaction=_tx,
            receipt_base_quantities_by_ids=AsyncMock(return_value=base_quantities),
            returned_totals_by_receipt=AsyncMock(return_value=returned),
            snapshot_department_field=AsyncMock(
                return_value={"department_id": department[0], "department_name": department[1]}
            ),
            resolve_department_snapshot=AsyncMock(
                return_value={"department_id": department[0], "department_name": department[1]}
            ),
        ),
        patch.multiple(
            deduction_module,
            OutsourceSettlement=_FakeSettlement,
            OutsourceSettlementItem=_FakeSettlementItem,
        ),
        patch.object(
            OutsourceSettlementService, "_collect_payables", AsyncMock(return_value=payables or [])
        ),
    )


def _supplier(**overrides):
    values = dict(
        id=8, tenant_id=1, deleted_at=None, code="S008", name="供应商八",
        contacts=[{"contact_person": "王经理", "phone": "13800000000"}],
        default_currency_code="CNY", default_exchange_rate=Decimal("1"),
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def _owo(**overrides):
    values = dict(
        id=77, code="WW77", tenant_id=1, deleted_at=None, supplier_id=8, supplier_code="S008", supplier_name="供应商八",
        product_id=652, product_code="P652", product_name="支架", product_spec="规格A", product_model="M-1",
        tax_rate=Decimal("13"),
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def _receipt(receipt_id=1, **overrides):
    """已完成收货单：产品 / 价格 / 税率 / 币种是收货时从委外工单带入的快照。"""
    values = dict(
        id=receipt_id, tenant_id=1, status="completed", deleted_at=None, code=f"OWR-{receipt_id:04d}",
        outsource_work_order_id=77, product_id=652, product_code="P652", product_name="支架",
        product_spec="规格A", product_model="M-1", unit="件", unit_price=Decimal("12.5"),
        tax_rate=Decimal("13"), currency="CNY", exchange_rate=Decimal("1"), price_type="tax_inclusive",
        settled_quantity=Decimal("0"), received_at=NOW,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def _preview(material_id=900, *, wo_id=77, overrun="2", price="3", **overrides):
    values = dict(
        outsource_work_order_id=wo_id, outsource_work_order_code="WW77",
        material_id=material_id, material_code="M900", material_name="螺丝", material_spec="M6",
        material_unit="个", standard_qty=Decimal("10"), actual_qty=Decimal("12"),
        overrun_qty=Decimal(overrun), unit_price=Decimal(price),
        deduction_amount=Decimal(overrun) * Decimal(price),
    )
    values.update(overrides)
    return OutsourceMaterialDeductionPreviewLine(**values)


def _processing(receipt_id=1, qty="5", price="12.5", **extra):
    values = dict(line_type="processing", outsource_material_receipt_id=receipt_id,
                  settlement_quantity=Decimal(qty), unit_price=Decimal(price))
    values.update(extra)
    return OutsourceSettlementItemCreate(**values)


def _deduction(material_id=900, *, wo_id=77, qty="2", price="3", **extra):
    values = dict(line_type="material_deduction", outsource_work_order_id=wo_id, material_id=material_id,
                  settlement_quantity=Decimal(qty), unit_price=Decimal(price),
                  deduction_basis_qty=Decimal("10"), deduction_basis_amount=Decimal(qty) * Decimal(price))
    values.update(extra)
    return OutsourceSettlementItemCreate(**values)


# ==================== 未税 / 税额拆分 ====================

def test_split_amounts_follows_price_type_and_line_tax_rates():
    rows = [
        {"line_type": "processing", "amount": Decimal("113.00"), "tax_rate": Decimal("13")},
        {"line_type": "material_deduction", "amount": Decimal("11.30"), "tax_rate": Decimal("13")},
        {"line_type": "return_credit", "amount": Decimal("-22.60"), "tax_rate": Decimal("13")},
    ]
    # 含税口径拆：113 → 100 + 13，扣款行取负 11.30 → -10 - 1.30，红字行取负 22.60 → -20 - 2.60
    assert OutsourceSettlementService._split_amounts(rows, "tax_inclusive") == (
        Decimal("70.00"), Decimal("9.10"),
    )
    only = [{"line_type": "processing", "amount": Decimal("100"), "tax_rate": Decimal("13")}]
    assert OutsourceSettlementService._split_amounts(only, "tax_exclusive") == (Decimal("100.00"), Decimal("13.00"))
    assert OutsourceSettlementService._split_amounts(only, "tax_inclusive") == (Decimal("88.50"), Decimal("11.50"))
    # 任一行没有税率：两项留空（不按 0% 拆）
    assert OutsourceSettlementService._split_amounts(
        only + [{"line_type": "processing", "amount": Decimal("10"), "tax_rate": None}], "tax_inclusive"
    ) == (None, None)
    assert OutsourceSettlementService._calc_total(rows) == Decimal("79.10")


def test_calc_total_accepts_model_rows():
    row = OutsourceSettlementItem(line_type="processing", settlement_quantity=Decimal("2"), unit_price=Decimal("12.5"), amount=Decimal("25.00"))
    assert OutsourceSettlementService._calc_total([row]) == Decimal("25.00")


# ==================== 表头币种 / 汇率 / 价格类型 ====================

def test_header_price_fields_inherit_from_receipts():
    supplier = _supplier()
    fields = OutsourceSettlementService._resolve_header_price_fields(
        supplier, receipts=[_receipt(1), _receipt(2)]
    )
    assert fields == {"currency": "CNY", "exchange_rate": Decimal("1"), "price_type": "tax_inclusive"}


def test_header_price_fields_reject_inconsistent_receipts():
    supplier = _supplier()
    with pytest.raises(ValidationError, match="币种不一致"):
        OutsourceSettlementService._resolve_header_price_fields(
            supplier, receipts=[_receipt(1), _receipt(2, currency="USD", exchange_rate=Decimal("7.1"))]
        )
    with pytest.raises(ValidationError, match="价格类型不一致"):
        OutsourceSettlementService._resolve_header_price_fields(
            supplier, receipts=[_receipt(1), _receipt(2, price_type="tax_exclusive")]
        )
    with pytest.raises(ValidationError, match="汇率不一致"):
        OutsourceSettlementService._resolve_header_price_fields(
            supplier, receipts=[_receipt(1), _receipt(2, exchange_rate=Decimal("1.2"))]
        )


def test_header_price_fields_explicit_values_must_match_receipts():
    supplier = _supplier()
    with pytest.raises(ValidationError, match="与收货单币种不一致"):
        OutsourceSettlementService._resolve_header_price_fields(
            supplier, currency="USD", explicit={"currency"}, receipts=[_receipt(1)]
        )
    # 显式传的与收货单一致：按显式的落
    assert OutsourceSettlementService._resolve_header_price_fields(
        supplier, currency="cny", exchange_rate=Decimal("1"), price_type="tax_inclusive",
        explicit={"currency", "exchange_rate", "price_type"}, receipts=[_receipt(1)],
    ) == {"currency": "CNY", "exchange_rate": Decimal("1"), "price_type": "tax_inclusive"}


def test_header_price_fields_without_receipts_use_document_defaults():
    # 没有加工费行：单据本币 CNY / 汇率 1，价格类型含税；显式传了用显式的
    assert OutsourceSettlementService._resolve_header_price_fields(_supplier()) == {
        "currency": "CNY", "exchange_rate": Decimal("1"), "price_type": "tax_inclusive",
    }
    assert OutsourceSettlementService._resolve_header_price_fields(
        _supplier(), price_type="tax_exclusive", explicit={"price_type"}
    )["price_type"] == "tax_exclusive"
    # 供应商默认币种带默认汇率
    assert OutsourceSettlementService._resolve_header_price_fields(
        _supplier(default_currency_code="USD", default_exchange_rate=Decimal("7.1000")),
        currency="USD", explicit={"currency"},
    ) == {"currency": "USD", "exchange_rate": Decimal("7.1000"), "price_type": "tax_inclusive"}


# ==================== 扣款预览排除已扣 ====================

def test_deduction_preview_drops_lines_already_taken():
    lines = [_preview(900), _preview(901), _preview(902, overrun="4", price="5")]
    taken = TakenDeductions()
    taken.by_material[(77, 900)] = "WWJS-1"
    # 旧扣款行没有物料 id：按 工单 + 超耗数量 + 扣款金额 对应到预览行
    taken.legacy_rows.append((77, Decimal("4"), Decimal("20.00"), "WWJS-OLD"))
    taken.legacy_rows.append((77, Decimal("99"), Decimal("1.00"), "WWJS-UNMATCHED"))
    kept = drop_taken_preview_lines(lines, taken)
    assert [line.material_id for line in kept] == [901]
    # 对不上的旧扣款行不剔除任何预览行
    assert drop_taken_preview_lines([_preview(901)], taken)[0].material_id == 901


async def test_load_taken_deductions_reads_other_settlements_only():
    _FakeSettlement.saved.extend([
        _FakeSettlement.row(id=5, tenant_id=1, settlement_code="WWJS-5", deleted_at=None),
        _FakeSettlement.row(id=6, tenant_id=1, settlement_code="WWJS-6", deleted_at=None),
        _FakeSettlement.row(id=7, tenant_id=1, settlement_code="WWJS-7", deleted_at=NOW),  # 已删除的结算单不算
        _FakeSettlement.row(id=9, tenant_id=1, settlement_code="WWJS-9", deleted_at=None),
    ])
    _FakeSettlementItem.saved.extend([
        _FakeSettlementItem.row(id=51, tenant_id=1, settlement_id=5, outsource_work_order_id=77, material_id=900,
                                line_type="material_deduction", settlement_quantity=Decimal("2"), amount=Decimal("6"), deleted_at=None),
        _FakeSettlementItem.row(id=61, tenant_id=1, settlement_id=6, outsource_work_order_id=78, material_id=None,
                                line_type="material_deduction", settlement_quantity=Decimal("3"), amount=Decimal("9"), deleted_at=None),
        _FakeSettlementItem.row(id=71, tenant_id=1, settlement_id=7, outsource_work_order_id=77, material_id=901,
                                line_type="material_deduction", settlement_quantity=Decimal("1"), amount=Decimal("1"), deleted_at=None),
        _FakeSettlementItem.row(id=91, tenant_id=1, settlement_id=9, outsource_work_order_id=77, material_id=902,
                                line_type="material_deduction", settlement_quantity=Decimal("1"), amount=Decimal("1"), deleted_at=None),
        _FakeSettlementItem.row(id=52, tenant_id=1, settlement_id=5, outsource_work_order_id=77, material_id=903,
                                line_type="processing", settlement_quantity=Decimal("1"), amount=Decimal("1"), deleted_at=None),
    ])
    with _stack():
        taken = await OutsourceMaterialDeductionService.load_taken_deductions(1, [77, 78], exclude_settlement_id=9)
        holder = await OutsourceMaterialDeductionService.find_deduction_holder(1, 77, 900)
        none = await OutsourceMaterialDeductionService.find_deduction_holder(1, 77, 902, exclude_settlement_id=9)
    assert taken.by_material == {(77, 900): "WWJS-5"}
    assert taken.legacy_rows == [(78, Decimal("3"), Decimal("9"), "WWJS-6")]
    assert (holder, none) == ("WWJS-5", None)


# ==================== 明细校验与快照 ====================

async def test_processing_line_reads_receipt_snapshot_and_inherits_tax_rate():
    _FakeOWO.saved.append(_owo())
    _FakeReceipt.saved.append(_receipt(1))
    # 同一张收货单不能出现两条加工费行：分开算
    with _stack(base_quantities={1: Decimal("10")}):
        [inherited] = await OutsourceSettlementService._normalize_items(1, 8, [_processing(1, "5")])
        [explicit] = await OutsourceSettlementService._normalize_items(1, 8, [_processing(1, "5", tax_rate=Decimal("9"))])
    assert (inherited["tax_rate"], explicit["tax_rate"]) == (Decimal("13"), Decimal("9"))
    assert (inherited["product_id"], inherited["product_code"], inherited["product_spec"], inherited["product_model"]) == (
        652, "P652", "规格A", "M-1",
    )
    assert (inherited["unit"], inherited["receipt_code"], inherited["receipt_date"]) == ("件", "OWR-0001", date(2026, 12, 7))
    assert (inherited["amount"], inherited["line_no"], inherited["outsource_work_order_code"]) == (
        Decimal("62.50"), 1, "WW77",
    )


async def test_receipt_without_tax_rate_leaves_line_tax_rate_empty():
    _FakeOWO.saved.append(_owo())
    _FakeReceipt.saved.append(_receipt(1, tax_rate=None))
    with _stack(base_quantities={1: Decimal("10")}):
        [row] = await OutsourceSettlementService._normalize_items(1, 8, [_processing(1, "5")])
    assert row["tax_rate"] is None


async def test_line_numbers_follow_the_request_or_run_in_order():
    _FakeOWO.saved.append(_owo())
    _FakeReceipt.saved.extend([_receipt(1), _receipt(2)])
    with _stack(base_quantities={1: Decimal("10"), 2: Decimal("10")}):
        rows = await OutsourceSettlementService._normalize_items(
            1, 8, [_processing(1, "5", line_no=3), _processing(2, "5")]
        )
        with pytest.raises(BusinessLogicError, match="行号重复"):
            await OutsourceSettlementService._normalize_items(
                1, 8, [_processing(1, "5", line_no=2), _processing(2, "5", line_no=2)]
            )
    assert [row["line_no"] for row in rows] == [3, 2]


async def test_deduction_line_snapshots_the_material_and_inherits_tax_rate():
    _FakeOWO.saved.append(_owo())
    preview = AsyncMock(return_value=[_preview(900), _preview(901, overrun="1", price="4")])
    with _stack(), patch.object(OutsourceMaterialDeductionService, "preview_deductions", preview):
        rows = await OutsourceSettlementService._normalize_items(1, 8, [_deduction(900), _deduction(901, qty="1", price="4")])
    # 预览排除参数：编辑时排除当前结算单
    assert preview.await_args.kwargs["exclude_settlement_id"] is None
    first, second = rows
    assert (first["material_id"], first["material_code"], first["material_name"], first["material_spec"], first["unit"]) == (
        900, "M900", "螺丝", "M6", "个",
    )
    assert (first["product_id"], first["product_code"], first["product_spec"]) == (652, "P652", "规格A")
    assert (first["tax_rate"], first["deduction_basis_qty"], first["amount"]) == (Decimal("13"), Decimal("10"), Decimal("6.00"))
    assert first["outsource_material_receipt_id"] is None and first["receipt_date"] is None
    assert (second["line_no"], second["amount"]) == (2, Decimal("4.00"))


async def test_deduction_line_rejects_taken_material_and_stale_snapshot():
    _FakeOWO.saved.append(_owo())
    # 预览里已经没有这种物料（被别的结算单扣过）：提示已扣在哪张结算单里
    with _stack(), patch.object(
        OutsourceMaterialDeductionService, "preview_deductions", AsyncMock(return_value=[])
    ), patch.object(
        OutsourceMaterialDeductionService, "find_deduction_holder", AsyncMock(return_value="WWJS-OTHER")
    ):
        with pytest.raises(ValidationError, match="已在结算单 WWJS-OTHER 中"):
            await OutsourceSettlementService._normalize_items(1, 8, [_deduction(900)])
    # 预览有这种物料但超耗量 / 金额不是当前计算值：提示重新计算
    with _stack(), patch.object(
        OutsourceMaterialDeductionService, "preview_deductions", AsyncMock(return_value=[_preview(900, overrun="3")])
    ), patch.object(
        OutsourceMaterialDeductionService, "find_deduction_holder", AsyncMock(return_value=None)
    ):
        with pytest.raises(ValidationError, match="请重新计算"):
            await OutsourceSettlementService._normalize_items(1, 8, [_deduction(900, qty="2")])


async def test_same_work_order_allows_one_deduction_line_per_material():
    _FakeOWO.saved.append(_owo())
    with _stack(), patch.object(
        OutsourceMaterialDeductionService, "preview_deductions", AsyncMock(return_value=[_preview(900), _preview(901)])
    ):
        rows = await OutsourceSettlementService._normalize_items(1, 8, [_deduction(900), _deduction(901)])
        with pytest.raises(BusinessLogicError, match="同一工单同一物料的扣款行重复"):
            await OutsourceSettlementService._normalize_items(1, 8, [_deduction(900), _deduction(900, qty="1")])


def test_deduction_item_requires_material():
    with pytest.raises(ValueError, match="须指定扣款物料"):
        OutsourceSettlementItemCreate(
            line_type="material_deduction", outsource_work_order_id=77, settlement_quantity=Decimal("2"),
            unit_price=Decimal("3"), deduction_basis_qty=Decimal("10"), deduction_basis_amount=Decimal("6"),
        )


# ==================== 建单 / 保存 ====================

async def test_create_writes_header_and_line_snapshots():
    _FakeSupplier.saved.append(_supplier())
    _FakeOWO.saved.append(_owo())
    _FakeReceipt.saved.append(_receipt(1))
    data = OutsourceSettlementCreate(
        supplier_id=8, business_date=date(2026, 12, 7), due_date=date(2027, 1, 31), department_id=3,
        attachments=[{"name": "对账单.pdf", "url": "/files/a.pdf"}], notes="十二月对账",
        items=[_processing(1, "5", line_no=1), _deduction(900, line_no=2)],
    )
    with _stack(base_quantities={1: Decimal("10")}, department=(3, "采购部")), patch.object(
        OutsourceMaterialDeductionService, "preview_deductions", AsyncMock(return_value=[_preview(900)])
    ):
        response = await OutsourceSettlementService.create(1, data, USER)

    header = _FakeSettlement.created[0]
    # 币种 / 汇率 / 价格类型随收货单；未税 / 税额按行拆（加工费 62.50 含税 → 55.31 + 7.19，扣款 6.00 → -5.31 - 0.69）
    assert (header["currency"], header["exchange_rate"], header["price_type"]) == ("CNY", Decimal("1"), "tax_inclusive")
    assert (header["total_amount"], header["net_amount"], header["tax_amount"]) == (
        Decimal("56.50"), Decimal("50.00"), Decimal("6.50"),
    )
    assert (header["due_date"], header["business_date"], header["notes"]) == (date(2027, 1, 31), date(2026, 12, 7), "十二月对账")
    assert (header["department_id"], header["department_name"]) == (3, "采购部")
    assert (header["supplier_contact"], header["supplier_phone"]) == ("王经理", "13800000000")
    assert header["attachments"] == [{"name": "对账单.pdf", "url": "/files/a.pdf"}]
    assert (header["created_by"], header["created_by_name"], header["status"]) == (42, "张三", "草稿")
    lines = _FakeSettlementItem.created
    assert [(line["line_no"], line["line_type"], line.get("material_id"), line["tax_rate"]) for line in lines] == [
        (1, "processing", None, Decimal("13")), (2, "material_deduction", 900, Decimal("13")),
    ]
    assert all(line["settlement_id"] == response.id for line in lines)
    assert response.net_amount == Decimal("50.00") and response.items[1].material_name == "螺丝"


async def test_create_defaults_department_to_the_creator_department():
    _FakeSupplier.saved.append(_supplier())
    _FakeOWO.saved.append(_owo())
    _FakeReceipt.saved.append(_receipt(1))
    with _stack(base_quantities={1: Decimal("10")}, department=(7, "仓储部")):
        await OutsourceSettlementService.create(
            1, OutsourceSettlementCreate(supplier_id=8, items=[_processing(1, "5")]), USER
        )
    header = _FakeSettlement.created[0]
    assert (header["department_id"], header["department_name"]) == (7, "仓储部")
    assert (header["net_amount"], header["tax_amount"]) == (Decimal("55.31"), Decimal("7.19"))


async def test_update_resplits_existing_lines_when_price_type_changes():
    _FakeSupplier.saved.append(_supplier())
    _FakeReceipt.saved.append(_receipt(1))
    _FakeSettlement.saved.append(_FakeSettlement.row(
        id=5, tenant_id=1, settlement_code="WWJS-5", supplier_code="S008", supplier_name="供应商八",
        supplier_id=8, status="草稿", settlement_kind="normal", auto_generated=False, total_amount=Decimal("113.00"),
        currency="CNY", exchange_rate=Decimal("1"), price_type="tax_inclusive", deleted_at=None,
    ))
    _FakeSettlementItem.saved.append(_FakeSettlementItem.row(
        id=51, tenant_id=1, settlement_id=5, line_no=1, line_type="processing", tax_rate=Decimal("13"),
        amount=Decimal("113.00"), outsource_material_receipt_id=1, deleted_at=None,
    ))
    with _stack():
        response = await OutsourceSettlementService.update(
            1, 5, OutsourceSettlementUpdate(price_type="tax_exclusive"), USER
        )
    last = _FakeSettlement.updates[-1]
    # 已有的行按不含税口径重新拆：未税 113、税额 14.69；币种没传沿用表头的值
    assert (last["price_type"], last["net_amount"], last["tax_amount"], last["total_amount"]) == (
        "tax_exclusive", Decimal("113.00"), Decimal("14.69"), Decimal("113.00"),
    )
    assert (last["currency"], last["exchange_rate"]) == ("CNY", Decimal("1"))
    assert (response.net_amount, response.tax_amount) == (Decimal("113.00"), Decimal("14.69"))
    assert _FakeSettlementItem.created == []  # 没传明细：行不动


async def test_update_replaces_items_and_header_fields():
    _FakeSupplier.saved.append(_supplier())
    _FakeOWO.saved.append(_owo())
    _FakeReceipt.saved.extend([_receipt(1), _receipt(2)])
    _FakeSettlement.saved.append(_FakeSettlement.row(
        id=5, tenant_id=1, settlement_code="WWJS-5", supplier_code="S008", supplier_name="供应商八",
        supplier_id=8, status="草稿", settlement_kind="normal", auto_generated=False, total_amount=Decimal("12.50"),
        currency="CNY", exchange_rate=Decimal("1"), price_type="tax_inclusive", deleted_at=None, notes="旧备注",
    ))
    _FakeSettlementItem.saved.append(_FakeSettlementItem.row(
        id=51, tenant_id=1, settlement_id=5, line_no=1, line_type="processing", outsource_material_receipt_id=1,
        deleted_at=None,
    ))
    data = OutsourceSettlementUpdate(
        items=[_processing(2, "4")], due_date=date(2027, 2, 28), department_id=None, notes="新备注",
    )
    with _stack(base_quantities={1: Decimal("10"), 2: Decimal("10")}, department=(None, None)):
        await OutsourceSettlementService.update(1, 5, data, USER)
    assert _FakeSettlementItem.deleted == [1]
    assert [(line["outsource_material_receipt_id"], line["settlement_id"]) for line in _FakeSettlementItem.created] == [(2, 5)]
    last = _FakeSettlement.updates[-1]
    assert (last["total_amount"], last["due_date"], last["department_id"], last["notes"]) == (
        Decimal("50.00"), date(2027, 2, 28), None, "新备注",
    )


async def test_update_of_auto_credit_only_allows_limited_fields():
    _FakeSettlement.saved.append(_FakeSettlement.row(
        id=5, tenant_id=1, settlement_code="WWJS-5", supplier_code="S008", supplier_name="供应商八",
        supplier_id=8, status="草稿", settlement_kind="credit", auto_generated=True, total_amount=Decimal("-1.00"),
        currency="CNY", deleted_at=None,
    ))
    with _stack(department=(3, "财务部")):
        await OutsourceSettlementService.update(
            1, 5, OutsourceSettlementUpdate(notes="红字说明", due_date=date(2027, 1, 31), department_id=3), USER
        )
        with pytest.raises(ValidationError, match="不可修改明细"):
            await OutsourceSettlementService.update(1, 5, OutsourceSettlementUpdate(items=[_processing(1)]), USER)
    assert _FakeSettlement.updates == [{
        "notes": "红字说明", "due_date": date(2027, 1, 31), "department_id": 3, "department_name": "财务部",
        "updated_by": 42, "updated_by_name": "张三",
    }]


async def test_settleable_receipts_expose_the_receipt_snapshots():
    _FakeOWO.saved.append(_owo())
    _FakeReceipt.saved.append(_receipt(1))
    with _stack(base_quantities={1: Decimal("10")}), patch.object(
        receipt_service_module.OutsourceMaterialReceiptService, "_normalize_legacy_draft_receipts", AsyncMock()
    ):
        rows = await OutsourceSettlementService.list_settleable_receipts(1, supplier_id=8)
    assert len(rows) == 1
    row = rows[0]
    assert (row.id, row.settleable_quantity, row.unit_price) == (1, Decimal("10"), Decimal("12.5"))
    assert (row.product_id, row.product_code, row.product_spec, row.unit) == (652, "P652", "规格A", "件")
    assert (row.tax_rate, row.currency, row.exchange_rate, row.price_type) == (
        Decimal("13"), "CNY", Decimal("1"), "tax_inclusive",
    )
