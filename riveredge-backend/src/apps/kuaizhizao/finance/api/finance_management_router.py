"""快制造财务管理 API（宿主真源，不含总账/成本/税/固定资产）。"""

from fastapi import APIRouter

from .bank_accounts import router as bank_accounts_router
from .document_reconciliation import router as document_reconciliation_router
from .exchange_rates import router as exchange_rates_router
from .finance.price_settlement import router as price_settlement_router
from .finance.partner_statements import router as partner_statements_router
from .finance.payables import router as payables_router
from .finance.payment_refunds import router as payment_refunds_router
from .finance.fund_transfers import router as fund_transfers_router
from .finance.payments import router as payments_router
from .finance.purchase_invoices import router as purchase_invoices_router
from .finance.receipt_refunds import router as receipt_refunds_router
from .finance.receipts import router as receipts_router
from .finance.receivables import router as receivables_router
from .finance.sales_invoices import router as sales_invoices_router
from .finance_notes import notes_payable_router, notes_receivable_router
from .finance_settlement import router as settlement_router
from .management_report import router as management_report_router
from .prepayments import router as prepayments_router

router = APIRouter(tags=["App - Kuaizhizao - Finance Management"])

router.include_router(receivables_router)
router.include_router(payables_router)
router.include_router(purchase_invoices_router)
router.include_router(payments_router)
router.include_router(receipts_router)
router.include_router(receipt_refunds_router)
router.include_router(payment_refunds_router)
router.include_router(fund_transfers_router)
router.include_router(sales_invoices_router)
router.include_router(settlement_router)
router.include_router(partner_statements_router)
router.include_router(price_settlement_router)
router.include_router(document_reconciliation_router)
router.include_router(bank_accounts_router)
router.include_router(prepayments_router)
router.include_router(notes_receivable_router)
router.include_router(notes_payable_router)
router.include_router(exchange_rates_router)
router.include_router(management_report_router)
