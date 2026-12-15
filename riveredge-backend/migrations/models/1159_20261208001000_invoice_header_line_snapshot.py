"""批次 6 财务（三）：销售发票 / 采购发票表头快照与明细行补列。

发票表头一直只有票面号码、金额、税率与开票日期：取单开票时来源单据（销售 / 采购订单、销售出库 / 采购入库、
应收 / 应付）上的币种 / 汇率、部门、业务员 / 采购员、关联订单到发票这一环全部丢失；采购发票表上没有销方
（供应商）税号、开户行及账号、地址电话三列；销售发票上「销售订单 id」「加载源单类型 / id」只进接口不落库。
明细行只有票面货物栏，来源行上的物料、仓库、库位、批号与业务日期没有列可存，也没有行号与行备注。

现在补这些可空列，建单时在全部建单入口一次落快照（finance/services/invoice_snapshot），存量按同一顺序回填：
来源单据表头 → 往来方主数据 → 本位币（币种按 CNY）。来源单据按「单据关联 + 表头回链」找：

- 销售发票：应收（receivable_id）→ 销售订单（sales_order_id）→ 销售出库（来源单据号）；
- 采购发票：应付（payable_id）→ 采购入库 / 委外收货（单据关联）→ 采购订单（purchase_order_id）。

- 一张发票有多张来源单据时，部门 / 人员 / 关联订单须全部一致才带，不一致留空由人填；
- 业务员 / 采购员来源单据上没有时取往来方主数据的归属；
- 票面往来方信息按往来方主数据的开票资料补空值；
- 汇率只认来源单据 / 往来方主数据上与最终币种一致的值，外币没有的留空（不在迁移里查汇率设置）；
- 明细行：行号按单据内顺序；物料 / 仓库 / 库位 / 批号按来源行回填（出库 / 入库行的业务日期带站点时区含义，
  不在迁移里换算）；销售订单下推的旧汇总发票明细（没有来源回链）只在行数与订单行数相同且逐行物料名称一致时
  按位置回填物料与订单日期，不补来源行回链（汇总发票不写 source_line_id）。
"""

from tortoise import BaseDBAsyncClient

_SI = "apps_kuaicaiwu_invoices"
_SII = "apps_kuaicaiwu_invoice_items"
_PI = "apps_kuaicaiwu_purchase_invoices"
_PII = "apps_kuaicaiwu_purchase_invoice_items"
_REL = "apps_kuaizhizao_document_relations"
_SO = "apps_kuaizhizao_sales_orders"
_SOI = "apps_kuaizhizao_sales_order_items"
_SD = "apps_kuaizhizao_sales_deliveries"
_SDI = "apps_kuaizhizao_sales_delivery_items"
_SOM = "apps_kuaizhizao_sales_order_milestones"
_PO = "apps_kuaizhizao_purchase_orders"
_POI = "apps_kuaizhizao_purchase_order_items"
_PR = "apps_kuaizhizao_purchase_receipts"
_PRI = "apps_kuaizhizao_purchase_receipt_items"
_OOR = "apps_kuaizhizao_outsource_order_receipts"
_OO = "apps_kuaizhizao_outsource_orders"
_AR = "apps_kuaicaiwu_receivables"
_AP = "apps_kuaicaiwu_payables"
_C = "apps_master_data_customers"
_S = "apps_master_data_suppliers"
_BA = "apps_kuaicaiwu_bank_accounts"


def _text2(a: str, b: str) -> str:
    """主数据上分开登记的两段（开户行 + 账号、地址 + 电话）拼成票面的一栏。"""
    return f"NULLIF(CONCAT_WS(' ', NULLIF(TRIM({a}), ''), NULLIF(TRIM({b}), '')), '')"


def _final_currency(partner_currency: str) -> str:
    return f"UPPER(COALESCE(NULLIF(TRIM({partner_currency}), ''), 'CNY'))"


_HEAD = ''',
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(18,6),
            ADD COLUMN IF NOT EXISTS "source_type" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "source_id" INT'''

_LINE = ''',
            ADD COLUMN IF NOT EXISTS "material_id" INT,
            ADD COLUMN IF NOT EXISTS "material_code" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "location_code" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "batch_number" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "line_date" DATE,
            ADD COLUMN IF NOT EXISTS "notes" TEXT'''


def _number_lines(table: str, doc_col: str) -> str:
    """行号按单据内 id 顺序。"""
    return f"""
        WITH numbered AS (
            SELECT it.id, ROW_NUMBER() OVER (PARTITION BY it.{doc_col} ORDER BY it.id) AS rn
            FROM {table} it WHERE it.deleted_at IS NULL
        )
        UPDATE {table} it SET line_no = n.rn FROM numbered n
        WHERE n.id = it.id AND it.line_no IS NULL
    """


def _fill_single_relation_source(target_type: str) -> str:
    """加载源单类型 / id：只有一张来源单据（单据关联）的才带，多张的逐张见单据关联。"""
    target = _SI if target_type == "sales_invoice" else _PI
    return f"""
        WITH single AS (
            SELECT rel.target_id, MIN(rel.source_type) AS source_type, MIN(rel.source_id) AS source_id
            FROM {_REL} rel
            WHERE rel.target_type = '{target_type}' AND rel.relation_type = 'source' AND rel.deleted_at IS NULL
            GROUP BY rel.target_id
            HAVING COUNT(DISTINCT (rel.source_type, rel.source_id)) = 1
        )
        UPDATE {target} r
        SET source_type = s.source_type, source_id = s.source_id
        FROM single s
        WHERE r.id = s.target_id AND r.deleted_at IS NULL AND r.source_type IS NULL
    """


def _sales_order_links() -> str:
    """销售发票的关联销售订单：单据关联 → 来源单据号是订单号 → 来源单据号 / 单据关联是出库单 → 经应收回链。"""
    return f"""
        UPDATE {_SI} r
        SET sales_order_id = rel.source_id, sales_order_code = NULLIF(so.order_code, '')
        FROM {_REL} rel
        LEFT JOIN {_SO} so ON so.id = rel.source_id AND so.tenant_id = rel.tenant_id
        WHERE rel.target_type = 'sales_invoice' AND rel.relation_type = 'source' AND rel.deleted_at IS NULL
          AND rel.target_id = r.id AND rel.source_type = 'sales_order'
          AND r.deleted_at IS NULL AND r.sales_order_id IS NULL;

        UPDATE {_SI} r
        SET sales_order_id = so.id, sales_order_code = NULLIF(so.order_code, '')
        FROM {_SO} so
        WHERE so.tenant_id = r.tenant_id AND so.order_code = r.source_document_code
          AND r.deleted_at IS NULL AND r.sales_order_id IS NULL;

        UPDATE {_SI} r
        SET sales_order_id = sd.sales_order_id, sales_order_code = NULLIF(sd.sales_order_code, '')
        FROM {_SD} sd
        WHERE sd.tenant_id = r.tenant_id AND sd.delivery_code = r.source_document_code
          AND sd.sales_order_id IS NOT NULL
          AND r.deleted_at IS NULL AND r.sales_order_id IS NULL;

        UPDATE {_SI} r
        SET sales_order_id = sd.sales_order_id, sales_order_code = NULLIF(sd.sales_order_code, '')
        FROM {_REL} rel
        JOIN {_SD} sd ON sd.id = rel.source_id AND sd.tenant_id = rel.tenant_id
        WHERE rel.target_type = 'sales_invoice' AND rel.relation_type = 'source' AND rel.deleted_at IS NULL
          AND rel.target_id = r.id AND rel.source_type = 'sales_delivery' AND sd.sales_order_id IS NOT NULL
          AND r.deleted_at IS NULL AND r.sales_order_id IS NULL;

        UPDATE {_SI} r
        SET sales_order_id = src.order_id, sales_order_code = NULLIF(src.order_code, '')
        FROM (
            SELECT ar.id AS receivable_id, so.id AS order_id, so.order_code
            FROM {_AR} ar
            JOIN {_SO} so ON so.id = ar.source_id AND so.tenant_id = ar.tenant_id
            WHERE ar.source_type IN ('sales_order')
            UNION ALL
            SELECT ar.id, so.id, so.order_code
            FROM {_AR} ar
            JOIN {_SD} sd ON sd.id = ar.source_id AND sd.tenant_id = ar.tenant_id
            JOIN {_SO} so ON so.id = sd.sales_order_id AND so.tenant_id = ar.tenant_id
            WHERE ar.source_type IN ('销售出库', 'sales_delivery') AND sd.sales_order_id IS NOT NULL
            UNION ALL
            SELECT ar.id, so.id, so.order_code
            FROM {_AR} ar
            JOIN {_SOM} m ON m.id = ar.source_id AND m.tenant_id = ar.tenant_id
            JOIN {_SO} so ON so.id = m.sales_order_id AND so.tenant_id = ar.tenant_id
            WHERE ar.source_type IN ('订单里程碑')
        ) src
        WHERE src.receivable_id = r.receivable_id AND r.deleted_at IS NULL AND r.sales_order_id IS NULL
    """


def _sales_header_snapshot() -> str:
    final_currency = _final_currency("resolved.partner_currency")
    return f"""
        WITH basis AS (
            SELECT r.id AS voucher_id, r.tenant_id, r.partner_id, 1 AS prio,
                   ar.currency_code, ar.exchange_rate, ar.department_id, ar.department_name,
                   ar.salesman_id, ar.salesman_name, NULL::varchar AS customer_order_no,
                   ar.bank_account_id, ar.bank_account_name
            FROM {_SI} r
            JOIN {_AR} ar ON ar.id = r.receivable_id AND ar.tenant_id = r.tenant_id
            WHERE r.deleted_at IS NULL AND r.category = 'OUT'
            UNION ALL
            SELECT r.id, r.tenant_id, r.partner_id, 2,
                   so.currency_code, so.exchange_rate, so.department_id, so.department_name,
                   so.salesman_id, so.salesman_name, NULLIF(so.customer_order_no, ''),
                   NULL::int, NULL::varchar
            FROM {_SI} r
            JOIN {_SO} so ON so.id = r.sales_order_id AND so.tenant_id = r.tenant_id
            WHERE r.deleted_at IS NULL AND r.category = 'OUT'
            UNION ALL
            SELECT r.id, r.tenant_id, r.partner_id, 3,
                   sd.currency_code, sd.exchange_rate, sd.department_id, sd.department_name,
                   sd.salesman_id, sd.salesman_name, NULLIF(sd.customer_order_no, ''),
                   NULL::int, NULL::varchar
            FROM {_SI} r
            JOIN {_SD} sd ON sd.delivery_code = r.source_document_code AND sd.tenant_id = r.tenant_id
            WHERE r.deleted_at IS NULL AND r.category = 'OUT'
        ), picked AS (
            SELECT DISTINCT ON (voucher_id) * FROM basis ORDER BY voucher_id, prio
        ), resolved AS (
            SELECT p.*,
                   c.default_currency_code AS partner_currency,
                   c.default_exchange_rate AS partner_rate,
                   ba.account_name AS bank_account_master_name
            FROM picked p
            LEFT JOIN {_C} c ON c.id = p.partner_id AND c.tenant_id = p.tenant_id
            LEFT JOIN {_BA} ba ON ba.id = p.bank_account_id AND ba.deleted_at IS NULL
        )
        UPDATE {_SI} r
        SET currency_code = {final_currency},
            exchange_rate = CASE
                WHEN {final_currency} = 'CNY' THEN COALESCE(resolved.exchange_rate, resolved.partner_rate, 1)
                ELSE COALESCE(resolved.exchange_rate, resolved.partner_rate) END,
            department_id = COALESCE(r.department_id, resolved.department_id),
            department_name = CASE WHEN r.department_id IS NOT NULL THEN r.department_name
                                   ELSE resolved.department_name END,
            salesman_id = COALESCE(r.salesman_id, resolved.salesman_id),
            salesman_name = CASE WHEN r.salesman_id IS NOT NULL THEN r.salesman_name ELSE resolved.salesman_name END,
            bank_account_id = COALESCE(r.bank_account_id, resolved.bank_account_id),
            bank_account_name = COALESCE(NULLIF(TRIM(r.bank_account_name), ''), NULLIF(TRIM(resolved.bank_account_name), ''), resolved.bank_account_master_name),
            customer_order_no = COALESCE(r.customer_order_no, resolved.customer_order_no)
        FROM resolved
        WHERE r.id = resolved.voucher_id AND r.deleted_at IS NULL AND r.currency_code IS NULL
    """


def _sales_header_partner_defaults() -> str:
    """没有可读来源单据的：业务员取客户归属（所有缺的都补），币种落到往来方默认币种，再落本位币。"""
    partner_currency = _final_currency("c.default_currency_code")
    return f"""
        UPDATE {_SI} r
        SET salesman_id = c.salesman_id, salesman_name = c.salesman_name
        FROM {_C} c
        WHERE c.id = r.partner_id AND c.tenant_id = r.tenant_id
          AND r.deleted_at IS NULL AND r.category = 'OUT'
          AND r.salesman_id IS NULL AND c.salesman_id IS NOT NULL;

        UPDATE {_SI} r
        SET customer_order_no = NULLIF(so.customer_order_no, '')
        FROM {_SO} so
        WHERE so.id = r.sales_order_id AND so.tenant_id = r.tenant_id
          AND r.deleted_at IS NULL AND r.customer_order_no IS NULL;

        UPDATE {_SI} r
        SET currency_code = {partner_currency},
            exchange_rate = CASE
                WHEN {partner_currency} = 'CNY' THEN COALESCE(c.default_exchange_rate, 1)
                ELSE c.default_exchange_rate END
        FROM {_C} c
        WHERE c.id = r.partner_id AND c.tenant_id = r.tenant_id
          AND r.deleted_at IS NULL AND r.category = 'OUT' AND r.currency_code IS NULL;

        UPDATE {_SI} r
        SET currency_code = 'CNY', exchange_rate = 1
        WHERE r.deleted_at IS NULL AND r.category = 'OUT' AND r.currency_code IS NULL
    """


def _line_snapshot_from_source(table: str, doc_col: str, *, sales: bool) -> str:
    """带来源行回链的明细：物料 / 仓库 / 库位 / 批号取来源行（出库 / 入库行、订单行）；订单行的业务日期 = 订单日期。"""
    if sales:
        stock_doc, stock_item, stock_fk = _SD, _SDI, "delivery_id"
        order_doc, order_item, order_fk = _SO, _SOI, "sales_order_id"
        stock_type, order_type = "'sales_delivery'", "'sales_order'"
    else:
        stock_doc, stock_item, stock_fk = _PR, _PRI, "receipt_id"
        order_doc, order_item, order_fk = _PO, _POI, "order_id"
        stock_type, order_type = "'purchase_receipt'", "'purchase_order'"
    return f"""
        UPDATE {table} it
        SET material_id = sli.material_id, material_code = NULLIF(sli.material_code, ''),
            warehouse_id = sli.warehouse_id, warehouse_name = NULLIF(sli.warehouse_name, ''),
            location_code = NULLIF(sli.location_code, ''), batch_number = NULLIF(sli.batch_number, '')
        FROM {stock_item} sli
        WHERE sli.id = it.source_line_id AND sli.tenant_id = it.tenant_id AND sli.{stock_fk} = it.source_doc_id
          AND it.deleted_at IS NULL AND it.source_doc_type = {stock_type} AND it.material_id IS NULL;

        UPDATE {table} it
        SET material_id = soi.material_id, material_code = NULLIF(soi.material_code, ''), line_date = so.order_date
        FROM {order_item} soi
        JOIN {order_doc} so ON so.id = soi.{order_fk} AND so.tenant_id = soi.tenant_id
        WHERE soi.id = it.source_line_id AND soi.tenant_id = it.tenant_id AND soi.{order_fk} = it.source_doc_id
          AND it.deleted_at IS NULL AND it.source_doc_type = {order_type} AND it.material_id IS NULL
    """


def _legacy_summary_items_material() -> str:
    """销售订单下推的旧汇总发票明细：行数与订单行数相同且逐行物料名称一致时按位置回填物料与订单日期。"""
    return f"""
        WITH inv_items AS (
            SELECT it.id AS item_id, it.invoice_id, r.sales_order_id, it.item_name,
                   ROW_NUMBER() OVER (PARTITION BY it.invoice_id ORDER BY it.id) AS rn,
                   COUNT(*) OVER (PARTITION BY it.invoice_id) AS cnt
            FROM {_SII} it
            JOIN {_SI} r ON r.id = it.invoice_id AND r.tenant_id = it.tenant_id
            WHERE it.deleted_at IS NULL AND r.deleted_at IS NULL
              AND r.sales_order_id IS NOT NULL AND it.source_doc_type IS NULL AND it.source_line_id IS NULL
              AND it.material_id IS NULL
        ), ord_items AS (
            SELECT s.id, s.sales_order_id, s.material_id, s.material_code, s.material_name,
                   ROW_NUMBER() OVER (PARTITION BY s.sales_order_id ORDER BY s.id) AS rn,
                   COUNT(*) OVER (PARTITION BY s.sales_order_id) AS cnt
            FROM {_SOI} s
        )
        UPDATE {_SII} it
        SET material_id = oi.material_id, material_code = NULLIF(oi.material_code, ''), line_date = so.order_date
        FROM inv_items ii
        JOIN {_SI} r ON r.id = ii.invoice_id
        JOIN ord_items oi ON oi.sales_order_id = ii.sales_order_id AND oi.rn = ii.rn AND oi.cnt = ii.cnt
        JOIN {_SO} so ON so.id = ii.sales_order_id AND so.tenant_id = r.tenant_id
        WHERE it.id = ii.item_id AND it.tenant_id = r.tenant_id AND ii.item_name = oi.material_name
    """


def _purchase_header_snapshot() -> str:
    final_currency = _final_currency("resolved.partner_currency")
    return f"""
        WITH basis AS (
            SELECT r.id AS voucher_id, r.tenant_id, r.supplier_id AS partner_id, 1 AS prio,
                   ap.currency_code, ap.exchange_rate, ap.department_id, ap.department_name,
                   ap.buyer_id, ap.buyer_name
            FROM {_PI} r
            JOIN {_AP} ap ON ap.id = r.payable_id AND ap.tenant_id = r.tenant_id
            WHERE r.deleted_at IS NULL
            UNION ALL
            SELECT r.id, r.tenant_id, r.supplier_id, 2,
                   pr.currency, pr.exchange_rate, pr.department_id, pr.department_name,
                   pr.buyer_id, pr.buyer_name
            FROM {_PI} r
            JOIN {_REL} rel ON rel.target_type = 'purchase_invoice' AND rel.relation_type = 'source'
                AND rel.deleted_at IS NULL AND rel.target_id = r.id AND rel.source_type = 'purchase_receipt'
            JOIN {_PR} pr ON pr.id = rel.source_id AND pr.tenant_id = r.tenant_id
            WHERE r.deleted_at IS NULL
            UNION ALL
            SELECT r.id, r.tenant_id, r.supplier_id, 3,
                   oo.currency, oo.exchange_rate, oo.department_id, oo.department_name,
                   NULL::int, NULL::varchar
            FROM {_PI} r
            JOIN {_REL} rel ON rel.target_type = 'purchase_invoice' AND rel.relation_type = 'source'
                AND rel.deleted_at IS NULL AND rel.target_id = r.id AND rel.source_type = 'outsource_order_receipt'
            JOIN {_OOR} oor ON oor.id = rel.source_id AND oor.tenant_id = r.tenant_id
            JOIN {_OO} oo ON oo.id = oor.outsource_order_id AND oo.tenant_id = r.tenant_id
            WHERE r.deleted_at IS NULL
            UNION ALL
            SELECT r.id, r.tenant_id, r.supplier_id, 4,
                   po.currency, po.exchange_rate, po.department_id, po.department_name,
                   po.buyer_id, po.buyer_name
            FROM {_PI} r
            JOIN {_PO} po ON po.id = r.purchase_order_id AND po.tenant_id = r.tenant_id
            WHERE r.deleted_at IS NULL
        ), picked AS (
            SELECT DISTINCT ON (voucher_id) * FROM basis ORDER BY voucher_id, prio
        ), resolved AS (
            SELECT p.*, s.default_currency_code AS partner_currency, s.default_exchange_rate AS partner_rate
            FROM picked p
            LEFT JOIN {_S} s ON s.id = p.partner_id AND s.tenant_id = p.tenant_id
        )
        UPDATE {_PI} r
        SET currency_code = {final_currency},
            exchange_rate = CASE
                WHEN {final_currency} = 'CNY' THEN COALESCE(resolved.exchange_rate, resolved.partner_rate, 1)
                ELSE COALESCE(resolved.exchange_rate, resolved.partner_rate) END,
            department_id = COALESCE(r.department_id, resolved.department_id),
            department_name = CASE WHEN r.department_id IS NOT NULL THEN r.department_name
                                   ELSE resolved.department_name END,
            buyer_id = COALESCE(r.buyer_id, resolved.buyer_id),
            buyer_name = CASE WHEN r.buyer_id IS NOT NULL THEN r.buyer_name ELSE resolved.buyer_name END
        FROM resolved
        WHERE r.id = resolved.voucher_id AND r.deleted_at IS NULL AND r.currency_code IS NULL
    """


def _purchase_header_partner_defaults() -> str:
    partner_currency = _final_currency("s.default_currency_code")
    return f"""
        UPDATE {_PI} r
        SET buyer_id = s.buyer_id, buyer_name = s.buyer_name
        FROM {_S} s
        WHERE s.id = r.supplier_id AND s.tenant_id = r.tenant_id
          AND r.deleted_at IS NULL AND r.buyer_id IS NULL AND s.buyer_id IS NOT NULL;

        UPDATE {_PI} r
        SET currency_code = {partner_currency},
            exchange_rate = CASE
                WHEN {partner_currency} = 'CNY' THEN COALESCE(s.default_exchange_rate, 1)
                ELSE s.default_exchange_rate END
        FROM {_S} s
        WHERE s.id = r.supplier_id AND s.tenant_id = r.tenant_id
          AND r.deleted_at IS NULL AND r.currency_code IS NULL;

        UPDATE {_PI} r
        SET currency_code = 'CNY', exchange_rate = 1
        WHERE r.deleted_at IS NULL AND r.currency_code IS NULL
    """


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE "{_SI}"
            ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20){_HEAD},
            ADD COLUMN IF NOT EXISTS "salesman_id" INT,
            ADD COLUMN IF NOT EXISTS "salesman_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "bank_account_id" INT,
            ADD COLUMN IF NOT EXISTS "bank_account_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "sales_order_id" INT,
            ADD COLUMN IF NOT EXISTS "sales_order_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "customer_order_no" VARCHAR(100);

        ALTER TABLE "{_PI}"
            ADD COLUMN IF NOT EXISTS "partner_tax_no" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "partner_bank_info" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "partner_address_phone" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20){_HEAD},
            ADD COLUMN IF NOT EXISTS "buyer_id" INT,
            ADD COLUMN IF NOT EXISTS "buyer_name" VARCHAR(100);

        ALTER TABLE "{_SII}"
            ADD COLUMN IF NOT EXISTS "line_no" INT{_LINE};

        ALTER TABLE "{_PII}"
            ADD COLUMN IF NOT EXISTS "line_no" INT{_LINE};

        -- ── 销售发票表头 ──
        UPDATE {_SI} r
        SET partner_tax_no = COALESCE(NULLIF(TRIM(r.partner_tax_no), ''), NULLIF(TRIM(c.tax_registration_no), '')),
            partner_bank_info = COALESCE(NULLIF(TRIM(r.partner_bank_info), ''), {_text2('c.invoice_bank_name', 'c.invoice_bank_account')}),
            partner_address_phone = COALESCE(NULLIF(TRIM(r.partner_address_phone), ''), {_text2('c.invoice_address', 'c.invoice_phone')})
        FROM {_C} c
        WHERE c.id = r.partner_id AND c.tenant_id = r.tenant_id AND c.deleted_at IS NULL
          AND r.deleted_at IS NULL AND r.category = 'OUT'
          AND (r.partner_tax_no IS NULL OR r.partner_bank_info IS NULL OR r.partner_address_phone IS NULL);

        {_fill_single_relation_source('sales_invoice')};

        {_sales_order_links()};

        {_sales_header_snapshot()};

        {_sales_header_partner_defaults()};

        -- ── 销售发票明细 ──
        {_number_lines(_SII, 'invoice_id')};

        {_line_snapshot_from_source(_SII, 'invoice_id', sales=True)};

        {_legacy_summary_items_material()};

        -- ── 采购发票表头 ──
        UPDATE {_PI} r
        SET partner_tax_no = COALESCE(NULLIF(TRIM(r.partner_tax_no), ''), NULLIF(TRIM(s.tax_registration_no), '')),
            partner_bank_info = COALESCE(NULLIF(TRIM(r.partner_bank_info), ''), {_text2('s.invoice_bank_name', 's.invoice_bank_account')}),
            partner_address_phone = COALESCE(NULLIF(TRIM(r.partner_address_phone), ''), {_text2('s.invoice_address', 's.invoice_phone')})
        FROM {_S} s
        WHERE s.id = r.supplier_id AND s.tenant_id = r.tenant_id AND s.deleted_at IS NULL
          AND r.deleted_at IS NULL
          AND (r.partner_tax_no IS NULL OR r.partner_bank_info IS NULL OR r.partner_address_phone IS NULL);

        {_fill_single_relation_source('purchase_invoice')};

        {_purchase_header_snapshot()};

        {_purchase_header_partner_defaults()};

        -- ── 采购发票明细 ──
        {_number_lines(_PII, 'purchase_invoice_id')};

        {_line_snapshot_from_source(_PII, 'purchase_invoice_id', sales=False)}
    """
