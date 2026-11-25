"""财务管理宿主 ORM 模块（总账凭证/科目/固定资产等仍在 Pro GL 段）。

快制造运行时唯一 extend 真源；业务代码 import 的模型须在此登记。
自检：``python scripts/scan_finance_management_orm_registry.py --fail-on high``。
完整清单（含总账段）见 ``orm_models_finance_management`` + ``orm_models_gl`` → ``orm_models.py``。
"""

FINANCE_MANAGEMENT_ORM_MODEL_MODULES: list[str] = [
    "apps.kuaizhizao.finance.models.accounting_event",
    "apps.kuaizhizao.finance.models.bank_account",
    "apps.kuaizhizao.finance.models.bank_reconcile_item",
    "apps.kuaizhizao.finance.models.bank_transaction",
    # 成品入库等库存成本结转会读工单成本核算；须进宿主清单，不能只靠 Pro GL 注册
    "apps.kuaizhizao.finance.models.cost_calculation",
    "apps.kuaizhizao.finance.models.finance_note",
    "apps.kuaizhizao.finance.models.fund_transfer",
    "apps.kuaizhizao.finance.models.gl_exchange_rate",
    # 采购发票创建写进项认证默认状态；须进宿主清单，不能只靠 Pro GL 注册
    "apps.kuaizhizao.finance.models.gl_tax_settings",
    "apps.kuaizhizao.finance.models.invoice",
    "apps.kuaizhizao.finance.models.partner_statement",
    "apps.kuaizhizao.finance.models.partner_statement_line",
    "apps.kuaizhizao.finance.models.purchase_invoice_item",
    "apps.kuaizhizao.finance.models.sales_delivery_line_finance_occupancy",
    "apps.kuaizhizao.finance.models.payable",
    "apps.kuaizhizao.finance.models.payment",
    "apps.kuaizhizao.finance.models.payment_advance_record",
    "apps.kuaizhizao.finance.models.payment_pull_line",
    "apps.kuaizhizao.finance.models.payment_offset_prepayment_line",
    "apps.kuaizhizao.finance.models.price_settlement_batch",
    "apps.kuaizhizao.finance.models.price_settlement_line",
    "apps.kuaizhizao.finance.models.purchase_invoice",
    "apps.kuaizhizao.finance.models.purchase_receipt_line_finance_occupancy",
    "apps.kuaizhizao.finance.models.receipt",
    "apps.kuaizhizao.finance.models.receipt_pull_line",
    "apps.kuaizhizao.finance.models.receivable",
    "apps.kuaizhizao.finance.models.settlement",
]
