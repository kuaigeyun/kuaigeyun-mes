"""财务管理宿主 ORM 模块（不含总账凭证/科目/成本/税/固定资产）。"""

FINANCE_MANAGEMENT_ORM_MODEL_MODULES: list[str] = [
    "apps.kuaizhizao.finance.models.bank_account",
    "apps.kuaizhizao.finance.models.bank_reconcile_item",
    "apps.kuaizhizao.finance.models.bank_transaction",
    "apps.kuaizhizao.finance.models.finance_note",
    "apps.kuaizhizao.finance.models.gl_exchange_rate",
    "apps.kuaizhizao.finance.models.invoice",
    "apps.kuaizhizao.finance.models.partner_statement",
    "apps.kuaizhizao.finance.models.payable",
    "apps.kuaizhizao.finance.models.payment",
    "apps.kuaizhizao.finance.models.price_settlement_batch",
    "apps.kuaizhizao.finance.models.price_settlement_line",
    "apps.kuaizhizao.finance.models.purchase_invoice",
    "apps.kuaizhizao.finance.models.purchase_receipt_line_finance_occupancy",
    "apps.kuaizhizao.finance.models.receipt",
    "apps.kuaizhizao.finance.models.receivable",
    "apps.kuaizhizao.finance.models.settlement",
]
