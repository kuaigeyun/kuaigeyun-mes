"""采购订单的下游关联推导（详情页「关联单据」「资金」标签、全链路、下推级联共用）。

收货通知 / 采购入库 / 来料检验 / 采购退货 / 采购变更 / 采购发票 / 应付单 / 付款申请 / 付款单
都要挂在订单下：应付单来自本单的入库单和发票，付款单来自预付加载、本单的应付单和付款申请。
"""

from datetime import date, datetime
from decimal import Decimal

import pytest

from apps.kuaizhizao.finance.constants import PAYABLE_SOURCE_PURCHASE_INVOICE, PAYABLE_SOURCE_PURCHASE_RECEIPT
from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.finance.models.payment_pull_line import PaymentPullLine
from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice
from apps.kuaizhizao.models.incoming_inspection import IncomingInspection
from apps.kuaizhizao.models.payment_application import PaymentApplication, PaymentApplicationLine
from apps.kuaizhizao.models.purchase_order import PurchaseOrder
from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
from apps.kuaizhizao.services import document_relation_service as relation_service
from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService

from query_budget import init_sqlite_models

TENANT = 1
D = Decimal
MODEL_MODULES = (
    "apps.kuaizhizao.models.document_relation",
    "apps.kuaizhizao.models.purchase_order",
    "apps.kuaizhizao.models.purchase_order_change_order",
    "apps.kuaizhizao.models.purchase_receipt",
    "apps.kuaizhizao.models.purchase_return",
    "apps.kuaizhizao.models.receipt_notice",
    "apps.kuaizhizao.models.incoming_inspection",
    "apps.kuaizhizao.models.payment_application",
    "apps.kuaizhizao.finance.models.purchase_invoice",
    "apps.kuaizhizao.finance.models.payable",
    "apps.kuaizhizao.finance.models.payment",
    "apps.kuaizhizao.finance.models.payment_pull_line",
)


@pytest.fixture(autouse=True)
def finance_ready(monkeypatch):
    """内存库只建了用到的财务表：让关系服务按「财务可用」走推导。"""
    monkeypatch.setattr(relation_service, "_finance_orm_ok", lambda: True)


async def _seed():
    order = await PurchaseOrder.create(
        tenant_id=TENANT, order_code="PO-R-1", supplier_id=1, supplier_name="供应商",
        order_date=date(2026, 12, 1), delivery_date=date(2026, 12, 31),
    )
    other = await PurchaseOrder.create(
        tenant_id=TENANT, order_code="PO-R-2", supplier_id=1, supplier_name="供应商",
        order_date=date(2026, 12, 1), delivery_date=date(2026, 12, 31),
    )
    receipt = await PurchaseReceipt.create(
        tenant_id=TENANT, receipt_code="RK-1", purchase_order_id=order.id, purchase_order_code="PO-R-1",
        supplier_id=1, supplier_name="供应商", status="已入库",
    )
    foreign_receipt = await PurchaseReceipt.create(
        tenant_id=TENANT, receipt_code="RK-2", purchase_order_id=other.id, purchase_order_code="PO-R-2",
        supplier_id=1, supplier_name="供应商", status="已入库",
    )
    order_inspection = await IncomingInspection.create(
        tenant_id=TENANT, inspection_code="JY-PO", source_type="purchase_order", purchase_order_id=order.id,
        purchase_order_code="PO-R-1", material_id=1, material_code="M-1", material_name="物料", material_unit="个",
        inspection_quantity=D(10),
    )
    await IncomingInspection.create(
        tenant_id=TENANT, inspection_code="JY-RK", source_type="purchase_receipt", purchase_receipt_id=receipt.id,
        material_id=1, material_code="M-1", material_name="物料", material_unit="个", inspection_quantity=D(10),
    )
    application = await PaymentApplication.create(
        tenant_id=TENANT, application_code="FK-1", supplier_id=1, supplier_name="供应商",
    )
    await PaymentApplicationLine.create(
        tenant_id=TENANT, application_id=application.id, source_type="purchase_order", source_id=order.id,
    )
    invoice = await PurchaseInvoice.create(
        tenant_id=TENANT, invoice_code="CGFP-1", supplier_id=1, supplier_name="供应商", invoice_number="No-1",
        invoice_date=date(2026, 12, 2), invoice_type="专票", tax_rate=D(13), invoice_amount=D(100),
        tax_amount=D(13), total_amount=D(113), purchase_order_id=order.id,
    )
    payables = {}
    for code, source_type, source_id in (
        ("YF-RK", PAYABLE_SOURCE_PURCHASE_RECEIPT, receipt.id),
        ("YF-FP", PAYABLE_SOURCE_PURCHASE_INVOICE, invoice.id),
        ("YF-OTHER", PAYABLE_SOURCE_PURCHASE_RECEIPT, foreign_receipt.id),
    ):
        payables[code] = await Payable.create(
            tenant_id=TENANT, payable_code=code, source_type=source_type, source_id=source_id,
            source_code="SRC", supplier_id=1, supplier_name="供应商", total_amount=D(100), remaining_amount=D(100),
            due_date=date(2026, 12, 31), business_date=date(2026, 12, 2),
        )

    async def payment(code: str, pull: tuple[str, int], *, deleted_at=None) -> Payment:
        row = await Payment.create(
            tenant_id=TENANT, payment_code=code, supplier_id=1, supplier_name="供应商", total_amount=D(10),
            unsettled_amount=D(10), payment_date=date(2026, 12, 3), payment_method="bank_transfer",
            deleted_at=deleted_at,
        )
        await PaymentPullLine.create(
            tenant_id=TENANT, payment_id=row.id, line_no=1, source_type=pull[0], source_id=pull[1], amount=D(10),
        )
        return row

    payments = {
        "prepayment": await payment("FK-YF", ("purchase_order", order.id)),
        "by-payable": await payment("FK-YFD", ("payable", payables["YF-RK"].id)),
        "by-application": await payment("FK-SQ", ("payment_application", application.id)),
        "foreign": await payment("FK-OTHER", ("payable", payables["YF-OTHER"].id)),
        "deleted": await payment("FK-DEL", ("payable", payables["YF-RK"].id), deleted_at=datetime(2026, 12, 4)),
    }
    return {
        "order": order, "receipt": receipt, "order_inspection": order_inspection,
        "application": application, "invoice": invoice, "payables": payables, "payments": payments,
    }


def _peers(rows):
    return {(row["document_type"], int(row["document_id"])) for row in rows}


@pytest.mark.asyncio
async def test_purchase_order_downstream_covers_execution_and_finance_documents(sqlite_models):
    await sqlite_models(*MODEL_MODULES)
    seeded = await _seed()

    rows = await relation_service.DocumentRelationService()._get_purchase_order_downstream(TENANT, seeded["order"].id)

    assert _peers(rows) == {
        ("purchase_receipt", seeded["receipt"].id),
        ("incoming_inspection", seeded["order_inspection"].id),
        ("payment_application", seeded["application"].id),
        ("purchase_invoice", seeded["invoice"].id),
        ("payable", seeded["payables"]["YF-RK"].id),
        ("payable", seeded["payables"]["YF-FP"].id),
        ("payment", seeded["payments"]["prepayment"].id),
        ("payment", seeded["payments"]["by-payable"].id),
        ("payment", seeded["payments"]["by-application"].id),
    }
    by_type = {(row["document_type"], int(row["document_id"])): row["document_code"] for row in rows}
    assert by_type[("payable", seeded["payables"]["YF-RK"].id)] == "YF-RK"
    assert by_type[("payment", seeded["payments"]["prepayment"].id)] == "FK-YF"


@pytest.mark.asyncio
async def test_derived_purchase_order_downstream_passes_relation_response_validation(sqlite_models):
    """推导结果要能并进统一的关联响应（编码长度等校验），否则整批推导会被丢弃。"""
    await sqlite_models(*MODEL_MODULES)
    seeded = await _seed()

    result = await DocumentRelationNewService().get_relations(
        tenant_id=TENANT, document_type="purchase_order", document_id=seeded["order"].id
    )

    assert not result.upstream
    assert {(row.target_type, int(row.target_id)) for row in result.downstream} == _peers(
        await relation_service.DocumentRelationService()._get_purchase_order_downstream(TENANT, seeded["order"].id)
    )
