"""批次 6 财务（一）：应收 / 应付表头补账款快照。

应收 / 应付一直只有价税合计：来源单据（销售出库 / 采购入库 / 委外收货 / 发票 / 里程碑…）上的币种 / 汇率、
未税金额 / 税额、部门、业务员 / 采购员、联系人，立账时全部丢失；付款条件靠列表读侧回查来源订单或供应商、不落库。

现在补这些可空列，建单时在 create_receivable / create_payable 一次落快照（finance_partner_snapshot），
存量按同一顺序回填：来源单据表头（含它回链的上游订单 / 合同 / 委外工单）→ 往来方主数据 → 本位币（仅币种，按 CNY）。

- 未税 / 税额随来源单据表头：本单就是整张来源单据时原值带过，只占一部分（里程碑 / 部分立账）时按金额占来源价税合计的比例拆。
  采购入库 / 采购退货的价税合计按定义 = 未税 + 税额（旧数据的价税合计列可能一直没算出来）；
  其余单据要求来源表头自洽（未税 + 税额 = 价税合计），带折扣 / 费用或从未拆过税的旧表头不拆；
  调价 / 收票优惠 / 价差 / 结算差额没有对应的税率拆分，留空；
- 往来方主数据的结算方式只认码表里的规范码 / 历史别名，认不出的是脏值不带；
- 约定收付款银行账户不回填（没有真源）；应付没有采购合同单据，不设合同列；
- 付款条件文本（payment_terms）为空而结算方式 / 账期有值的，按两者拼出，与写路径同一格式。
"""

from tortoise import BaseDBAsyncClient

_R = "apps_kuaicaiwu_receivables"
_P = "apps_kuaicaiwu_payables"
_C = "apps_master_data_customers"
_S = "apps_master_data_suppliers"

_SO = "apps_kuaizhizao_sales_orders"
_SD = "apps_kuaizhizao_sales_deliveries"
_SR = "apps_kuaizhizao_sales_returns"
_SC = "apps_kuaizhizao_sales_contracts"
_SCM = "apps_kuaizhizao_sales_contract_milestones"
_SOM = "apps_kuaizhizao_sales_order_milestones"
_SI = "apps_kuaicaiwu_invoices"
_OI = "apps_kuaicaiwu_other_incomes"
_PSL = "apps_kuaicaiwu_price_settlement_lines"

_PO = "apps_kuaizhizao_purchase_orders"
_PR = "apps_kuaizhizao_purchase_receipts"
_PRET = "apps_kuaizhizao_purchase_returns"
_POM = "apps_kuaizhizao_purchase_order_milestones"
_PI = "apps_kuaicaiwu_purchase_invoices"
_OWO = "apps_kuaizhizao_outsource_work_orders"
_OMR = "apps_kuaizhizao_outsource_material_receipts"
_OO = "apps_kuaizhizao_outsource_orders"
_OOR = "apps_kuaizhizao_outsource_order_receipts"
_OS = "apps_kuaizhizao_outsource_settlements"
_OPR = "apps_kuaizhizao_outsource_product_returns"
_OE = "apps_kuaicaiwu_other_expenses"

# src 的列（按位置对齐，每个分支必须同序）：
#   id, tenant_id, partner_id, amount,
#   currency, exchange_rate, net_amount, tax_amount, gross_amount, split_ok,
#   department_id, department_name, staff_id, staff_name, party_contact, party_phone,
#   contract_id, contract_code, invoice_type, settlement_terms_code, payment_terms_days
_N = "NULL"
_NO_SPLIT = "FALSE"


def _consistent(alias: str, untaxed: str, tax: str, gross: str) -> str:
    """来源表头自洽（未税 + 税额 = 价税合计）才拆未税 / 税额。"""
    return f"ABS({alias}.{untaxed} + {alias}.{tax} - {alias}.{gross}) <= 0.01"


def _terms_normalizer(expr: str, *, strict: bool = False) -> str:
    """结算方式码归并（与 partner_settlement_codes.coerce_partner_settlement_terms_code 同一张别名表）。

    strict=False（单据上的值）：认不出的原样保留；strict=True（往来方主数据）：认不出的是脏值，置空。
    """
    aliases = (
        ("月结", "net_terms"), ("双月结", "net_terms"), ("季结", "net_terms"), ("季度结", "net_terms"),
        ("预付款", "prepaid"), ("预付", "prepaid"), ("款到发货", "pay_before_ship"), ("先款后货", "pay_before_ship"),
        ("现款现货", "spot"), ("货到付款", "cod"), ("账期结算", "net_terms"), ("账期", "net_terms"),
        ("分期付款", "installment"), ("分期", "installment"), ("进度款", "progress"), ("按进度", "progress"),
        ("票到付款", "pay_on_invoice"), ("见票付款", "pay_on_invoice"), ("票到付", "pay_on_invoice"),
    )
    canonical = (
        ("prepaid", "prepaid"), ("pay_before_ship", "pay_before_ship"), ("spot", "spot"), ("cod", "cod"),
        ("net_terms", "net_terms"), ("installment", "installment"), ("progress", "progress"), ("pay_on_invoice", "pay_on_invoice"),
    )
    head = " ".join(f"WHEN '{raw}' THEN '{code}'" for raw, code in aliases)
    tail = " ".join(f"WHEN '{raw}' THEN '{code}'" for raw, code in canonical)
    unknown = "NULL" if strict else f"NULLIF(TRIM({expr}), '')"
    return (
        "CASE TRIM(COALESCE(" + expr + ", '')) " + head + " " + tail +
        " ELSE CASE LOWER(TRIM(" + expr + "))"
        " WHEN 'monthly' THEN 'net_terms' WHEN 'bimonthly' THEN 'net_terms' WHEN 'quarterly' THEN 'net_terms'"
        " ELSE " + unknown + " END END"
    )


def _terms_label(expr: str) -> str:
    pairs = (
        ("prepaid", "预付款"), ("pay_before_ship", "款到发货"), ("spot", "现款现货"), ("cod", "货到付款"),
        ("net_terms", "账期结算"), ("installment", "分期付款"), ("progress", "进度款"), ("pay_on_invoice", "票到付款"),
    )
    return "CASE " + expr + " " + " ".join(f"WHEN '{code}' THEN '{label}'" for code, label in pairs) + " ELSE '' END"


_RECEIVABLE_SRC = f"""
    -- 销售出库（含历史写法 sales_delivery）：出库单表头 + 它回链的销售订单上的合同与结算约定
    SELECT r.id, r.tenant_id, r.customer_id AS partner_id, r.total_amount AS amount,
           d.currency_code AS currency, d.exchange_rate,
           CASE WHEN {_consistent('d', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN d.untaxed_amount END AS net_amount,
           CASE WHEN {_consistent('d', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN d.tax_amount END AS tax_amount,
           d.total_amount AS gross_amount,
           {_consistent('d', 'untaxed_amount', 'tax_amount', 'total_amount')} AS split_ok,
           d.department_id, d.department_name, d.salesman_id AS staff_id, d.salesman_name AS staff_name,
           d.customer_contact AS party_contact, d.customer_phone AS party_phone,
           o.contract_id, o.contract_code, {_N} AS invoice_type, o.settlement_terms_code, o.payment_terms_days
    FROM {_R} r
    JOIN {_SD} d ON d.id = r.source_id AND d.tenant_id = r.tenant_id
    LEFT JOIN {_SO} o ON o.id = d.sales_order_id AND o.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
      AND r.source_type IN ('销售出库', 'sales_delivery', 'SalesDelivery')
    UNION ALL
    -- 历史写法 sales_order：直接挂销售订单
    SELECT r.id, r.tenant_id, r.customer_id, r.total_amount,
           o.currency_code, o.exchange_rate,
           CASE WHEN {_consistent('o', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN o.untaxed_amount END,
           CASE WHEN {_consistent('o', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN o.tax_amount END,
           o.total_amount,
           {_consistent('o', 'untaxed_amount', 'tax_amount', 'total_amount')},
           o.department_id, o.department_name, o.salesman_id, o.salesman_name, o.customer_contact, o.customer_phone,
           o.contract_id, o.contract_code, {_N}, o.settlement_terms_code, o.payment_terms_days
    FROM {_R} r
    JOIN {_SO} o ON o.id = r.source_id AND o.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
      AND r.source_type IN ('sales_order', 'SalesOrder')
    UNION ALL
    -- 销售退货冲减：退货单表头 + 它回链的销售订单上的合同与结算约定
    SELECT r.id, r.tenant_id, r.customer_id, r.total_amount,
           d.currency_code, d.exchange_rate,
           CASE WHEN {_consistent('d', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN d.untaxed_amount END,
           CASE WHEN {_consistent('d', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN d.tax_amount END,
           d.total_amount,
           {_consistent('d', 'untaxed_amount', 'tax_amount', 'total_amount')},
           d.department_id, d.department_name, d.salesman_id, d.salesman_name, d.customer_contact, d.customer_phone,
           o.contract_id, o.contract_code, {_N}, o.settlement_terms_code, o.payment_terms_days
    FROM {_R} r
    JOIN {_SR} d ON d.id = r.source_id AND d.tenant_id = r.tenant_id
    LEFT JOIN {_SO} o ON o.id = d.sales_order_id AND o.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = '销售退货'
    UNION ALL
    -- 销项发票自动立账：发票没有币种，带未税 / 税额 / 部门 / 发票类型
    SELECT r.id, r.tenant_id, r.customer_id, r.total_amount,
           {_N}, {_N},
           CASE WHEN {_consistent('i', 'amount_excluding_tax', 'tax_amount', 'total_amount')} THEN i.amount_excluding_tax END,
           CASE WHEN {_consistent('i', 'amount_excluding_tax', 'tax_amount', 'total_amount')} THEN i.tax_amount END,
           i.total_amount,
           {_consistent('i', 'amount_excluding_tax', 'tax_amount', 'total_amount')},
           i.department_id, i.department_name, {_N}, {_N}, {_N}, {_N},
           {_N}, {_N}, i.invoice_type, {_N}, {_N}
    FROM {_R} r
    JOIN {_SI} i ON i.id = r.source_id AND i.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = 'SalesInvoice'
    UNION ALL
    -- 合同里程碑开票：合同表头，未税 / 税额按本单金额占合同价税合计的比例拆
    SELECT r.id, r.tenant_id, r.customer_id, r.total_amount,
           c.currency_code, c.exchange_rate,
           CASE WHEN {_consistent('c', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN c.untaxed_amount END,
           CASE WHEN {_consistent('c', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN c.tax_amount END,
           c.total_amount,
           {_consistent('c', 'untaxed_amount', 'tax_amount', 'total_amount')},
           c.department_id, c.department_name, c.salesman_id, c.salesman_name, c.customer_contact, c.customer_phone,
           c.id, c.contract_code, {_N}, {_N}, {_N}
    FROM {_R} r
    JOIN {_SCM} m ON m.id = r.source_id AND m.tenant_id = r.tenant_id
    JOIN {_SC} c ON c.id = m.contract_id AND c.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = '合同里程碑'
    UNION ALL
    -- 订单里程碑开票：订单表头，未税 / 税额按本单金额占订单价税合计的比例拆
    SELECT r.id, r.tenant_id, r.customer_id, r.total_amount,
           o.currency_code, o.exchange_rate,
           CASE WHEN {_consistent('o', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN o.untaxed_amount END,
           CASE WHEN {_consistent('o', 'untaxed_amount', 'tax_amount', 'total_amount')} THEN o.tax_amount END,
           o.total_amount,
           {_consistent('o', 'untaxed_amount', 'tax_amount', 'total_amount')},
           o.department_id, o.department_name, o.salesman_id, o.salesman_name, o.customer_contact, o.customer_phone,
           o.contract_id, o.contract_code, {_N}, o.settlement_terms_code, o.payment_terms_days
    FROM {_R} r
    JOIN {_SOM} m ON m.id = r.source_id AND m.tenant_id = r.tenant_id
    JOIN {_SO} o ON o.id = m.sales_order_id AND o.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = '订单里程碑'
    UNION ALL
    -- 销售调价：随调价行的来源销售订单，差额不拆未税 / 税额
    SELECT r.id, r.tenant_id, r.customer_id, r.total_amount,
           o.currency_code, o.exchange_rate, {_N}, {_N}, {_N}, {_NO_SPLIT},
           o.department_id, o.department_name, o.salesman_id, o.salesman_name, o.customer_contact, o.customer_phone,
           o.contract_id, o.contract_code, {_N}, o.settlement_terms_code, o.payment_terms_days
    FROM {_R} r
    JOIN {_PSL} l ON l.id = r.source_id AND l.tenant_id = r.tenant_id
    JOIN {_SO} o ON o.id = l.source_order_id AND o.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = '销售调价'
    UNION ALL
    -- 其他费用收入立账：只带部门
    SELECT r.id, r.tenant_id, r.customer_id, r.total_amount,
           {_N}, {_N}, {_N}, {_N}, {_N}, {_NO_SPLIT},
           x.department_id, x.department_name, {_N}, {_N}, {_N}, {_N},
           {_N}, {_N}, {_N}, {_N}, {_N}
    FROM {_R} r
    JOIN {_OI} x ON x.id = r.source_id AND x.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
      AND r.source_type IN ('其他费用收入', 'other_income', 'OtherIncome')
"""

_PAYABLE_SRC = f"""
    -- 采购入库：表头 total_amount 是未税合计、tax_amount 税额（与采购订单相反），价税合计 = 未税 + 税额；
    -- 联系人 / 结算约定取回链的采购订单
    SELECT r.id, r.tenant_id, r.supplier_id AS partner_id, r.total_amount AS amount,
           d.currency, d.exchange_rate, d.total_amount AS net_amount, d.tax_amount,
           d.total_amount + d.tax_amount AS gross_amount, TRUE AS split_ok,
           d.department_id, d.department_name, d.buyer_id AS staff_id, d.buyer_name AS staff_name,
           o.supplier_contact AS party_contact, o.supplier_phone AS party_phone,
           {_N} AS contract_id, {_N} AS contract_code, {_N} AS invoice_type, o.settlement_terms_code, o.payment_terms_days
    FROM {_P} r
    JOIN {_PR} d ON d.id = r.source_id AND d.tenant_id = r.tenant_id
    LEFT JOIN {_PO} o ON o.id = d.purchase_order_id AND o.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
      AND r.source_type IN ('采购入库', 'purchase_receipt', 'PurchaseReceipt')
    UNION ALL
    -- 采购退货冲减：退货单表头同采购入库口径，联系人 / 结算约定缺的取回链的采购订单
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           d.currency, d.exchange_rate, d.total_amount, d.tax_amount, d.total_amount + d.tax_amount, TRUE,
           d.department_id, d.department_name, d.buyer_id, d.buyer_name,
           COALESCE(d.supplier_contact, o.supplier_contact), COALESCE(d.supplier_phone, o.supplier_phone),
           {_N}, {_N}, {_N}, o.settlement_terms_code, o.payment_terms_days
    FROM {_P} r
    JOIN {_PRET} d ON d.id = r.source_id AND d.tenant_id = r.tenant_id
    LEFT JOIN {_PO} o ON o.id = d.purchase_order_id AND o.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = '采购退货'
    UNION ALL
    -- 采购发票自动立账：带未税 / 税额 / 部门 / 发票类型
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           {_N}, {_N},
           CASE WHEN {_consistent('i', 'invoice_amount', 'tax_amount', 'total_amount')} THEN i.invoice_amount END,
           CASE WHEN {_consistent('i', 'invoice_amount', 'tax_amount', 'total_amount')} THEN i.tax_amount END,
           i.total_amount,
           {_consistent('i', 'invoice_amount', 'tax_amount', 'total_amount')},
           i.department_id, i.department_name, {_N}, {_N}, {_N}, {_N},
           {_N}, {_N}, i.invoice_type, {_N}, {_N}
    FROM {_P} r
    JOIN {_PI} i ON i.id = r.source_id AND i.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
      AND r.source_type IN ('PurchaseInvoice', 'purchase_invoice', 'PurchaseInvoice')
    UNION ALL
    -- 收票优惠调整 / 价差调整：差额没有税率拆分，只带部门 / 发票类型
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           {_N}, {_N}, {_N}, {_N}, {_N}, {_NO_SPLIT},
           i.department_id, i.department_name, {_N}, {_N}, {_N}, {_N},
           {_N}, {_N}, i.invoice_type, {_N}, {_N}
    FROM {_P} r
    JOIN {_PI} i ON i.id = r.source_id AND i.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
      AND r.source_type IN ('采购收票优惠调整', '采购收票价差调整')
    UNION ALL
    -- 委外收货暂估：收货单表头（net_amount 未税、total_amount 价税合计）
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           d.currency, d.exchange_rate, d.net_amount, d.tax_amount, d.total_amount,
           {_consistent('d', 'net_amount', 'tax_amount', 'total_amount')},
           d.department_id, d.department_name, {_N}, {_N}, d.supplier_contact, d.supplier_phone,
           {_N}, {_N}, {_N}, {_N}, {_N}
    FROM {_P} r
    JOIN {_OMR} d ON d.id = r.source_id AND d.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
      AND r.source_type IN ('委外收货', 'outsource_material_receipt')
    UNION ALL
    -- 工序委外收货：收货批次回链的工序委外订单表头
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           d.currency, d.exchange_rate, d.net_amount, d.tax_amount, d.total_amount,
           {_consistent('d', 'net_amount', 'tax_amount', 'total_amount')},
           d.department_id, d.department_name, {_N}, {_N}, d.supplier_contact, d.supplier_phone,
           {_N}, {_N}, {_N}, {_N}, {_N}
    FROM {_P} r
    JOIN {_OOR} b ON b.id = r.source_id AND b.tenant_id = r.tenant_id
    JOIN {_OO} d ON d.id = b.outsource_order_id AND d.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = '工序委外收货'
    UNION ALL
    -- 委外结算差额（蓝字 / 红字）：结算单表头，差额没有税率拆分
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           d.currency, d.exchange_rate, {_N}, {_N}, {_N}, {_NO_SPLIT},
           d.department_id, d.department_name, {_N}, {_N}, d.supplier_contact, d.supplier_phone,
           {_N}, {_N}, {_N}, {_N}, {_N}
    FROM {_P} r
    JOIN {_OS} d ON d.id = r.source_id AND d.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
      AND r.source_type IN ('委外结算', '委外结算红字')
    UNION ALL
    -- 委外退货冲减：币种 / 未税税额拆分取退货单回链的委外工单，部门 / 联系人取退货单
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           w.currency, w.exchange_rate, w.net_amount, w.tax_amount, w.total_amount,
           {_consistent('w', 'net_amount', 'tax_amount', 'total_amount')},
           x.department_id, x.department_name, {_N}, {_N}, x.supplier_contact, x.supplier_phone,
           {_N}, {_N}, {_N}, {_N}, {_N}
    FROM {_P} r
    JOIN {_OPR} x ON x.id = r.source_id AND x.tenant_id = r.tenant_id
    JOIN {_OWO} w ON w.id = x.outsource_work_order_id AND w.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = '委外退货'
    UNION ALL
    -- 采购调价：随调价行的来源采购订单，差额不拆未税 / 税额
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           o.currency, o.exchange_rate, {_N}, {_N}, {_N}, {_NO_SPLIT},
           o.department_id, o.department_name, o.buyer_id, o.buyer_name, o.supplier_contact, o.supplier_phone,
           {_N}, {_N}, {_N}, o.settlement_terms_code, o.payment_terms_days
    FROM {_P} r
    JOIN {_PSL} l ON l.id = r.source_id AND l.tenant_id = r.tenant_id
    JOIN {_PO} o ON o.id = l.source_order_id AND o.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = '采购调价'
    UNION ALL
    -- 订单里程碑付款：订单表头（net_amount 未税、total_amount 价税合计），未税 / 税额按本单金额占订单价税合计的比例拆
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           o.currency, o.exchange_rate, o.net_amount, o.tax_amount, o.total_amount,
           {_consistent('o', 'net_amount', 'tax_amount', 'total_amount')},
           o.department_id, o.department_name, o.buyer_id, o.buyer_name, o.supplier_contact, o.supplier_phone,
           {_N}, {_N}, {_N}, o.settlement_terms_code, o.payment_terms_days
    FROM {_P} r
    JOIN {_POM} m ON m.id = r.source_id AND m.tenant_id = r.tenant_id
    JOIN {_PO} o ON o.id = m.purchase_order_id AND o.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.source_type = '订单里程碑'
    UNION ALL
    -- 其他费用支出立账：只带部门
    SELECT r.id, r.tenant_id, r.supplier_id, r.total_amount,
           {_N}, {_N}, {_N}, {_N}, {_N}, {_NO_SPLIT},
           x.department_id, x.department_name, {_N}, {_N}, {_N}, {_N},
           {_N}, {_N}, {_N}, {_N}, {_N}
    FROM {_P} r
    JOIN {_OE} x ON x.id = r.source_id AND x.tenant_id = r.tenant_id
    WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
      AND r.source_type IN ('其他费用支出', 'other_expense', 'OtherExpense')
"""


def _backfill_from_source(
    *,
    target: str,
    src: str,
    partner_table: str,
    staff_id: str,
    staff_name: str,
    contact: str,
    phone: str,
    with_contract: bool,
) -> str:
    """有来源单据的行：来源单据 → 往来方主数据 → 本位币，未税 / 税额按金额占比拆。"""
    contract_set = "contract_id = plan.contract_id, contract_code = plan.contract_code," if with_contract else ""
    return f"""
        WITH src AS ({src}
        ), plan AS (
            SELECT s.*,
                   COALESCE(NULLIF(TRIM(s.currency), ''), NULLIF(TRIM(p.default_currency_code), ''), 'CNY') AS final_currency,
                   p.default_exchange_rate AS partner_rate,
                   p.{staff_id} AS partner_staff_id, p.{staff_name} AS partner_staff_name,
                   p.finance_contact_name AS partner_contact, p.finance_contact_phone AS partner_phone,
                   p.invoice_type_code AS partner_invoice_type, p.settlement_terms_code AS partner_terms_code,
                   p.payment_terms_days AS partner_days
            FROM src s
            LEFT JOIN {partner_table} p ON p.id = s.partner_id AND p.tenant_id = s.tenant_id
        )
        UPDATE {target} r
        SET currency_code = plan.final_currency,
            exchange_rate = CASE
                WHEN plan.final_currency = 'CNY' THEN COALESCE(plan.exchange_rate, plan.partner_rate, 1)
                ELSE COALESCE(plan.exchange_rate, plan.partner_rate) END,
            net_amount = CASE
                WHEN NOT COALESCE(plan.split_ok, FALSE) THEN NULL
                WHEN plan.gross_amount = plan.amount THEN plan.net_amount
                WHEN plan.gross_amount = 0 THEN NULL
                ELSE ROUND(plan.net_amount * plan.amount / plan.gross_amount, 4) END,
            tax_amount = CASE
                WHEN NOT COALESCE(plan.split_ok, FALSE) THEN NULL
                WHEN plan.gross_amount = plan.amount THEN plan.tax_amount
                WHEN plan.gross_amount = 0 THEN NULL
                ELSE plan.amount - ROUND(plan.net_amount * plan.amount / plan.gross_amount, 4) END,
            department_id = plan.department_id,
            department_name = plan.department_name,
            {staff_id} = COALESCE(plan.staff_id, plan.partner_staff_id),
            {staff_name} = CASE
                WHEN plan.staff_id IS NOT NULL THEN plan.staff_name
                WHEN plan.partner_staff_id IS NOT NULL THEN plan.partner_staff_name END,
            {contact} = COALESCE(NULLIF(TRIM(plan.party_contact), ''), NULLIF(TRIM(plan.partner_contact), '')),
            {phone} = COALESCE(NULLIF(TRIM(plan.party_phone), ''), NULLIF(TRIM(plan.partner_phone), '')),
            {contract_set}
            invoice_type = COALESCE(NULLIF(TRIM(plan.invoice_type), ''), NULLIF(TRIM(plan.partner_invoice_type), '')),
            settlement_terms_code = COALESCE(
                {_terms_normalizer('plan.settlement_terms_code')},
                {_terms_normalizer('plan.partner_terms_code', strict=True)}
            ),
            payment_terms_days = COALESCE(plan.payment_terms_days, plan.partner_days)
        FROM plan
        WHERE r.id = plan.id
    """


def _backfill_partner_defaults(
    *,
    target: str,
    partner_table: str,
    partner_key: str,
    staff_id: str,
    staff_name: str,
    contact: str,
    phone: str,
) -> str:
    """没有单一来源单据的行（手工 / 往来对账单 / 运费单 / 来源单据已不存在）：只取往来方主数据，币种落到本位币。"""
    return f"""
        UPDATE {target} r
        SET currency_code = COALESCE(NULLIF(TRIM(p.default_currency_code), ''), 'CNY'),
            exchange_rate = CASE
                WHEN COALESCE(NULLIF(TRIM(p.default_currency_code), ''), 'CNY') = 'CNY' THEN COALESCE(p.default_exchange_rate, 1)
                ELSE p.default_exchange_rate END,
            {staff_id} = p.{staff_id},
            {staff_name} = CASE WHEN p.{staff_id} IS NOT NULL THEN p.{staff_name} END,
            {contact} = NULLIF(TRIM(p.finance_contact_name), ''),
            {phone} = NULLIF(TRIM(p.finance_contact_phone), ''),
            invoice_type = NULLIF(TRIM(p.invoice_type_code), ''),
            settlement_terms_code = {_terms_normalizer('p.settlement_terms_code', strict=True)},
            payment_terms_days = p.payment_terms_days
        FROM {partner_table} p
        WHERE p.id = r.{partner_key} AND p.tenant_id = r.tenant_id
          AND r.deleted_at IS NULL AND r.currency_code IS NULL
    """


def _backfill_base_currency(target: str) -> str:
    """往来方主数据也对不上的行（待定供应商 supplier_id = 0、往来方已物理删除）：只剩本位币。"""
    return f"""
        UPDATE {target} r
        SET currency_code = 'CNY', exchange_rate = 1
        WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
    """


def _backfill_payment_terms_text(target: str) -> str:
    """付款条件文本为空而结算方式 / 账期有值的，按两者拼出（与 finance_payment_terms.format_payment_terms_text 同一格式）。"""
    return f"""
        UPDATE {target} r
        SET payment_terms = NULLIF(
            TRIM({_terms_label('r.settlement_terms_code')} || ' ' ||
                 CASE WHEN r.payment_terms_days IS NOT NULL AND r.payment_terms_days >= 0
                      THEN r.payment_terms_days::text || '天' ELSE '' END),
            ' ')
        WHERE r.deleted_at IS NULL AND NULLIF(TRIM(COALESCE(r.payment_terms, '')), '') IS NULL
          AND (r.settlement_terms_code IS NOT NULL OR r.payment_terms_days IS NOT NULL)
    """


_COMMON = ''',
            ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(18,6),
            ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "tax_amount" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "bank_account_id" INT,
            ADD COLUMN IF NOT EXISTS "bank_account_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "invoice_type" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "settlement_terms_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "payment_terms_days" INT;'''


async def upgrade(db: BaseDBAsyncClient) -> str:
    receivable_from_source = _backfill_from_source(
        target=_R, src=_RECEIVABLE_SRC, partner_table=_C,
        staff_id="salesman_id", staff_name="salesman_name",
        contact="customer_contact", phone="customer_phone", with_contract=True,
    )
    payable_from_source = _backfill_from_source(
        target=_P, src=_PAYABLE_SRC, partner_table=_S,
        staff_id="buyer_id", staff_name="buyer_name",
        contact="supplier_contact", phone="supplier_phone", with_contract=False,
    )
    return f"""
        ALTER TABLE "{_R}"
            ADD COLUMN IF NOT EXISTS "customer_contact" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "customer_phone" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "salesman_id" INT,
            ADD COLUMN IF NOT EXISTS "salesman_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "contract_id" INT,
            ADD COLUMN IF NOT EXISTS "contract_code" VARCHAR(50){_COMMON}

        ALTER TABLE "{_P}"
            ADD COLUMN IF NOT EXISTS "supplier_contact" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_phone" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "buyer_id" INT,
            ADD COLUMN IF NOT EXISTS "buyer_name" VARCHAR(100){_COMMON}

        {receivable_from_source};

        {_backfill_partner_defaults(
            target=_R, partner_table=_C, partner_key="customer_id",
            staff_id="salesman_id", staff_name="salesman_name",
            contact="customer_contact", phone="customer_phone",
        )};

        {_backfill_base_currency(_R)};

        {payable_from_source};

        {_backfill_partner_defaults(
            target=_P, partner_table=_S, partner_key="supplier_id",
            staff_id="buyer_id", staff_name="buyer_name",
            contact="supplier_contact", phone="supplier_phone",
        )};

        {_backfill_base_currency(_P)};

        {_backfill_payment_terms_text(_R)};

        {_backfill_payment_terms_text(_P)};
    """
