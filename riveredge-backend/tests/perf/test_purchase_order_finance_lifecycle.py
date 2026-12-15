"""采购订单财务生命周期：整批计算的 SQL 条数不随订单数增长，结果与改造前的逐单算法一致。

``_reference_snapshot`` 是 2026-12 改造前 compute_purchase_order_finance_lifecycle 的原样拷贝，
作为对照答案冻结在这里；批量实现必须与它在各种单据组合上完全一致。
"""

from datetime import date
from decimal import Decimal

import pytest
import pytest_asyncio
from tortoise import Tortoise

from apps.common.optional_pro import finance_orm_ready
from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice
from apps.kuaizhizao.finance.orm_models_finance_management import FINANCE_MANAGEMENT_ORM_MODEL_MODULES
from apps.kuaizhizao.finance.services import purchase_order_finance_lifecycle as lifecycle
from apps.kuaizhizao.finance.services.purchase_invoice_amounts import purchase_invoice_occupancy_amount
from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

from query_budget import assert_constant_query_count, count_queries_for, init_sqlite_models

TENANT = 1
D = Decimal


# ---------------------------------------------------------------- 改造前的逐单算法（对照答案）
async def _reference_snapshot(tenant_id, order_id, order_gross, *, prepayment_unsettled=None):
    scale = lifecycle._money_scale()
    if not finance_orm_ready():
        return lifecycle.PurchaseOrderFinanceLifecycleSnapshot(
            has_purchase_invoice=False, invoice_amount_progress=0.0, payment_progress=0.0,
            obligation_total=D("0"),
        )
    invoice_ids = await lifecycle._invoice_ids_for_purchase_order(tenant_id, order_id)
    invoiced_total = D("0")
    if invoice_ids:
        inv_rows = await PurchaseInvoice.filter(
            tenant_id=tenant_id, id__in=list(invoice_ids), deleted_at__isnull=True,
        ).exclude(status__in=list(lifecycle._EXCLUDED_INVOICE_STATUSES))
        invoiced_total = sum((purchase_invoice_occupancy_amount(inv) for inv in inv_rows), D("0"))

    order_gross = order_gross.quantize(scale)
    if order_gross <= 0:
        unsettled = prepayment_unsettled
        if unsettled is None:
            unsettled = await lifecycle._sum_prepayment_unsettled_for_order(tenant_id, order_id)
        effective_paid = unsettled.quantize(scale)
        return lifecycle.PurchaseOrderFinanceLifecycleSnapshot(
            has_purchase_invoice=False, invoice_amount_progress=0.0, payment_progress=0.0,
            effective_paid_total=effective_paid, obligation_total=order_gross,
            payment_settlement=lifecycle.resolve_purchase_order_payment_settlement(effective_paid, order_gross),
        )
    invoiced_total = invoiced_total.quantize(scale)
    invoice_amount_progress = float(min(D("100"), (invoiced_total / order_gross) * D("100")))
    has_purchase_invoice = invoiced_total > 0 or bool(invoice_ids)

    receipt_ids = await lifecycle._receipt_ids_for_purchase_order(tenant_id, order_id)
    payable_total = D("0")
    paid_total = D("0")
    if receipt_ids:
        payables = await Payable.filter(
            tenant_id=tenant_id, source_id__in=list(receipt_ids), deleted_at__isnull=True,
        ).values_list("source_type", "total_amount", "paid_amount")
        for source_type, total_amount, paid_amount in payables:
            if str(source_type or "").strip() not in lifecycle._RECEIPT_PAYABLE_SOURCE_TYPES:
                continue
            payable_total += D(str(total_amount or 0))
            paid_total += D(str(paid_amount or 0))

    if payable_total <= 0 and invoice_ids:
        inv_payables = await Payable.filter(
            tenant_id=tenant_id,
            source_type__in=("PurchaseInvoice", "purchase_invoice"),
            source_id__in=list(invoice_ids),
            deleted_at__isnull=True,
        ).values_list("total_amount", "paid_amount")
        for total_amount, paid_amount in inv_payables:
            payable_total += D(str(total_amount or 0))
            paid_total += D(str(paid_amount or 0))

    payable_total = payable_total.quantize(scale)
    paid_total = paid_total.quantize(scale)
    if prepayment_unsettled is None:
        prepayment_unsettled = await lifecycle._sum_prepayment_unsettled_for_order(tenant_id, order_id)
    prepayment_unsettled = prepayment_unsettled.quantize(scale)
    effective_paid = (paid_total + prepayment_unsettled).quantize(scale)
    if order_gross > 0:
        payment_progress = float(min(D("100"), (effective_paid / order_gross) * D("100")))
    elif effective_paid > 0:
        payment_progress = 100.0
    else:
        payment_progress = 0.0

    return lifecycle.PurchaseOrderFinanceLifecycleSnapshot(
        has_purchase_invoice=has_purchase_invoice,
        invoice_amount_progress=round(invoice_amount_progress, 1),
        payment_progress=round(payment_progress, 1),
        effective_paid_total=effective_paid,
        obligation_total=order_gross,
        payment_settlement=lifecycle.resolve_purchase_order_payment_settlement(effective_paid, order_gross),
    )


# ---------------------------------------------------------------- 造数
async def _invoice(code: str, total: str, *, order_id=None, discount: str = "0", status: str = "Confirmed") -> PurchaseInvoice:
    return await PurchaseInvoice.create(
        tenant_id=TENANT, invoice_code=code, supplier_id=1, supplier_name="供应商",
        invoice_number=f"N-{code}", invoice_date=date(2026, 12, 1), invoice_type="专票",
        tax_rate=D("13"), invoice_amount=D(total), tax_amount=D("0"), total_amount=D(total),
        discount_amount=D(discount), purchase_order_id=order_id, status=status,
    )


async def _receipt(code: str, order_id=None) -> PurchaseReceipt:
    return await PurchaseReceipt.create(
        tenant_id=TENANT, receipt_code=code, purchase_order_code="PO", supplier_id=1,
        supplier_name="供应商", purchase_order_id=order_id,
    )


async def _payable(code: str, source_type: str, source_id: int, total: str, paid: str) -> Payable:
    return await Payable.create(
        tenant_id=TENANT, payable_code=code, source_type=source_type, source_id=source_id,
        source_code=code, supplier_id=1, supplier_name="供应商", total_amount=D(total),
        remaining_amount=D(total) - D(paid), paid_amount=D(paid),
        due_date=date(2026, 12, 31), business_date=date(2026, 12, 1),
    )


async def _relation(source_id: int, target_type: str, target_id: int) -> None:
    await DocumentRelation.create(
        tenant_id=TENANT, source_type="purchase_order", source_id=source_id,
        target_type=target_type, target_id=target_id, relation_type="normal",
    )


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models(
        *FINANCE_MANAGEMENT_ORM_MODEL_MODULES,
        "apps.kuaizhizao.models.document_relation",
        "apps.kuaizhizao.models.purchase_receipt",
    )
    assert finance_orm_ready(), "测试里财务管理 ORM 必须就绪，否则被测函数会走空实现"
    yield
    await Tortoise.close_connections()


async def _scenario() -> dict[int, D]:
    """覆盖：直连发票、关联发票、作废发票、入库应付、发票应付回退、预付、零金额、无任何单据、悬空关联。"""
    await _invoice("INV-A", "300", order_id=1)
    inv_b = await _invoice("INV-B", "200", discount="-10")
    inv_c = await _invoice("INV-C", "999", status="已作废")
    await _relation(1, "purchase_invoice", inv_b.id)
    await _relation(1, "purchase_invoice", inv_c.id)
    receipt_1 = await _receipt("RC-1", order_id=1)
    await _payable("PY-1", "采购入库", receipt_1.id, "600", "600")
    payment = await Payment.create(
        tenant_id=TENANT, payment_code="PK-1", supplier_id=1, supplier_name="供应商",
        total_amount=D("80"), unsettled_amount=D("50"), payment_date=date(2026, 12, 1),
        payment_method="bank", settlement_type="prepayment", status="Confirmed",
    )
    await _relation(1, "payment", payment.id)

    inv_2 = await _invoice("INV-2", "500", order_id=2)
    await _payable("PY-2", "PurchaseInvoice", inv_2.id, "500", "100")

    payment_3 = await Payment.create(
        tenant_id=TENANT, payment_code="PK-3", supplier_id=1, supplier_name="供应商",
        total_amount=D("30"), unsettled_amount=D("30"), payment_date=date(2026, 12, 1),
        payment_method="bank", settlement_type="prepayment", status="Confirmed",
    )
    await _relation(3, "payment", payment_3.id)
    await _relation(5, "purchase_invoice", 999999)  # 悬空关联：目标发票不存在
    return {1: D("1000"), 2: D("500"), 3: D("0"), 4: D("800"), 5: D("300")}


@pytest.mark.asyncio
async def test_batch_matches_reference_for_every_order_shape(db):
    gross_by_order = await _scenario()
    prepay = await lifecycle.batch_sum_prepayment_unsettled_by_order_ids(TENANT, list(gross_by_order))
    batch = await lifecycle.batch_compute_purchase_order_finance_lifecycle(
        TENANT, [(oid, gross, prepay[oid]) for oid, gross in gross_by_order.items()]
    )
    for order_id, gross in gross_by_order.items():
        expected = await _reference_snapshot(TENANT, order_id, gross, prepayment_unsettled=prepay[order_id])
        assert batch[order_id] == expected, order_id
        single = await lifecycle.compute_purchase_order_finance_lifecycle(TENANT, order_id, gross)
        assert single == expected, ("单订单入口", order_id)

    paid_1 = batch[1]
    assert paid_1.has_purchase_invoice and paid_1.invoice_amount_progress == 49.0
    # 入库应付已付 600 + 预付待核销 50 = 650 < 订单 1000
    assert paid_1.payment_settlement == "partial" and paid_1.effective_paid_total == D("650.00")
    assert batch[2].payment_settlement == "partial" and batch[2].effective_paid_total == D("100.00")
    assert batch[3].payment_settlement == "paid" and batch[3].effective_paid_total == D("30.00")
    assert batch[4].payment_settlement == "unpaid" and batch[4].has_purchase_invoice is False
    assert batch[5].has_purchase_invoice is False and batch[5].payment_settlement == "unpaid"


@pytest.mark.asyncio
async def test_batch_query_count_is_independent_of_order_count(db):
    async def seed(size: int) -> None:
        base = size * 10
        for index in range(size):
            order_id = 100 + base + index
            invoice = await _invoice(f"INV-{order_id}", "100", order_id=order_id)
            await _relation(order_id, "purchase_invoice", invoice.id)
            receipt = await _receipt(f"RC-{order_id}", order_id=order_id)
            await _payable(f"PY-{order_id}", "采购入库", receipt.id, "100", "40")

    async def run_batch() -> None:
        rows = await PurchaseInvoice.filter(tenant_id=TENANT).values_list("purchase_order_id", flat=True)
        order_ids = sorted({int(x) for x in rows if x})
        prepay = await lifecycle.batch_sum_prepayment_unsettled_by_order_ids(TENANT, order_ids)
        await lifecycle.batch_compute_purchase_order_finance_lifecycle(
            TENANT, [(oid, D("1000"), prepay[oid]) for oid in order_ids]
        )

    counts = await assert_constant_query_count(seed=seed, run=run_batch, sizes=(1, 15), label="财务生命周期整批")
    # 预付 2 条 + 发票直连/发票关联/有效发票行/入库直连/入库关联/入库应付 6 条（本场景无发票应付回退）
    assert max(counts.values()) == 8


@pytest.mark.asyncio
async def test_settlement_map_for_list_rows(db):
    class _Order:
        def __init__(self, order_id: int, net: str, review_status: str = "审核通过"):
            self.id = order_id
            self.net_amount = D(net)
            self.review_status = review_status

    gross_by_order = await _scenario()
    orders = [_Order(1, "1000"), _Order(2, "500"), _Order(3, "0"), _Order(4, "800")]
    settlement_map = await lifecycle.batch_purchase_order_payment_settlement(TENANT, orders)
    assert settlement_map == {1: "partial", 2: "partial", 3: "paid", 4: "unpaid"}
    # 未审核通过的订单不参与计算
    assert await lifecycle.batch_purchase_order_payment_settlement(TENANT, [_Order(1, "1000", "待审核")]) == {}
