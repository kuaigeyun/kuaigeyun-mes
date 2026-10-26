"""总账/成本/税/固定资产 ORM（轻财务 Pro 应用启用时注册；宿主财务管理运行时清单见 orm_models_finance_management）。"""

FINANCE_GL_ORM_MODEL_MODULES: list[str] = [
    "apps.kuaizhizao.finance.models.account_balance",
    "apps.kuaizhizao.finance.models.accounting_period",
    "apps.kuaizhizao.finance.models.chart_of_account",
    # cost_calculation 已进 FINANCE_MANAGEMENT（成品入库成本结转）；勿在此重复登记
    "apps.kuaizhizao.finance.models.cost_rule",
    "apps.kuaizhizao.finance.models.fixed_asset",
    "apps.kuaizhizao.finance.models.gl_accrual_item",
    "apps.kuaizhizao.finance.models.gl_book_settings",
    "apps.kuaizhizao.finance.models.gl_cash_flow_item",
    "apps.kuaizhizao.finance.models.gl_cheque",
    "apps.kuaizhizao.finance.models.gl_project",
    # gl_tax_settings 已进 FINANCE_MANAGEMENT（采购发票创建进项状态）；勿在此重复登记
    "apps.kuaizhizao.finance.models.gl_transfer_template",
    "apps.kuaizhizao.finance.models.standard_cost",
    "apps.kuaizhizao.finance.models.tax_period_record",
    "apps.kuaizhizao.finance.models.voucher",
    "apps.kuaizhizao.finance.models.voucher_line",
    "apps.kuaizhizao.finance.models.voucher_summary",
]
