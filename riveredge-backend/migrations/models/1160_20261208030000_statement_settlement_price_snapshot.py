"""批次 6 财务（四）：对账单 / 核销 / 月结定价单补快照与税率口径。

- 往来核销（settlements）：核销一直只有币种与金额，汇率快照塞在备注 JSON 里、部门与归属人员完全丢失。
  补 exchange_rate / 部门 id+名称 / 归属人员 id+姓名（应收侧=业务员、应付侧=采购员），建核销时随借方单据
  （应收 / 应付）一次落库，读侧不回查；借方单据没登记的取核销人部门。汇兑损益对比（两张汇率的差）是派生
  分析数据，仍留在备注 JSON。
- 往来对账单（partner_statements / _lines）：对账单是聚合单据，补经办部门（制单人部门）、归属人员
  （客户=业务员 / 供应商=采购员，随往来方主数据）、关联合同（全部销售来源订单同属一份合同时带，存量不回填）；
  对账行补税率与未税 / 税额拆分——随来源行 / 来源单据落库，来源没有税率口径的（历史收款、期初余额）留空。
- 月结定价单行（price_settlement_lines）：定价前后单价一直没记录税率口径，生效时才回读订单行税率；
  补 tax_rate 与 price_basis（销售侧随订单价格类型，采购侧固定未税录入价），存量按来源订单行回填。
"""

from tortoise import BaseDBAsyncClient

_SET = "apps_kuaicaiwu_settlements"
_ST = "apps_kuaicaiwu_partner_statements"
_STL = "apps_kuaicaiwu_partner_statement_lines"
_PSL = "apps_kuaicaiwu_price_settlement_lines"

_AR = "apps_kuaicaiwu_receivables"
_AP = "apps_kuaicaiwu_payables"
_CU = "apps_master_data_customers"
_SU = "apps_master_data_suppliers"

_SI = "apps_kuaicaiwu_invoices"
_SII = "apps_kuaicaiwu_invoice_items"
_PI = "apps_kuaicaiwu_purchase_invoices"
_PII = "apps_kuaicaiwu_purchase_invoice_items"
_SD = "apps_kuaizhizao_sales_deliveries"
_SDI = "apps_kuaizhizao_sales_delivery_items"
_PR = "apps_kuaizhizao_purchase_receipts"
_PRI = "apps_kuaizhizao_purchase_receipt_items"
_SO = "apps_kuaizhizao_sales_orders"
_SOI = "apps_kuaizhizao_sales_order_items"
_POI = "apps_kuaizhizao_purchase_order_items"


async def upgrade(db: BaseDBAsyncClient) -> str:
    # ── 加列 ─────────────────────────────────────────────────────────
    statements = [
        f'ALTER TABLE "{_SET}" ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(18,6) NULL',
        f'ALTER TABLE "{_SET}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL',
        f'ALTER TABLE "{_SET}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL',
        f'ALTER TABLE "{_SET}" ADD COLUMN IF NOT EXISTS "staff_id" INT NULL',
        f'ALTER TABLE "{_SET}" ADD COLUMN IF NOT EXISTS "staff_name" VARCHAR(100) NULL',
        f'ALTER TABLE "{_ST}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL',
        f'ALTER TABLE "{_ST}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL',
        f'ALTER TABLE "{_ST}" ADD COLUMN IF NOT EXISTS "staff_id" INT NULL',
        f'ALTER TABLE "{_ST}" ADD COLUMN IF NOT EXISTS "staff_name" VARCHAR(100) NULL',
        f'ALTER TABLE "{_ST}" ADD COLUMN IF NOT EXISTS "contract_id" INT NULL',
        f'ALTER TABLE "{_ST}" ADD COLUMN IF NOT EXISTS "contract_code" VARCHAR(50) NULL',
        f'ALTER TABLE "{_STL}" ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(6,4) NULL',
        f'ALTER TABLE "{_STL}" ADD COLUMN IF NOT EXISTS "untaxed_amount" DECIMAL(16,4) NULL',
        f'ALTER TABLE "{_STL}" ADD COLUMN IF NOT EXISTS "tax_amount" DECIMAL(16,4) NULL',
        f'ALTER TABLE "{_PSL}" ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(6,4) NULL',
        f'ALTER TABLE "{_PSL}" ADD COLUMN IF NOT EXISTS "price_basis" VARCHAR(16) NULL',
    ]
    statements.extend(await _backfill(db))
    return ";\n".join(statements) + ";"


async def _backfill(db: BaseDBAsyncClient) -> list[str]:
    return [
        # ── 核销：随借方单据（应收 / 应付）回填汇率 / 部门 / 归属人员 ──
        f"""UPDATE {_SET} r SET exchange_rate = ar.exchange_rate
            FROM {_AR} ar
            WHERE r.debit_doc_type = 'Receivable' AND r.debit_doc_id = ar.id AND r.tenant_id = ar.tenant_id
              AND r.exchange_rate IS NULL AND ar.exchange_rate IS NOT NULL AND ar.deleted_at IS NULL""",
        f"""UPDATE {_SET} r SET exchange_rate = ap.exchange_rate
            FROM {_AP} ap
            WHERE r.debit_doc_type = 'Payable' AND r.debit_doc_id = ap.id AND r.tenant_id = ap.tenant_id
              AND r.exchange_rate IS NULL AND ap.exchange_rate IS NOT NULL AND ap.deleted_at IS NULL""",
        f"""UPDATE {_SET} r SET department_id = ar.department_id, department_name = ar.department_name
            FROM {_AR} ar
            WHERE r.debit_doc_type = 'Receivable' AND r.debit_doc_id = ar.id AND r.tenant_id = ar.tenant_id
              AND r.department_id IS NULL AND ar.department_id IS NOT NULL AND ar.deleted_at IS NULL""",
        f"""UPDATE {_SET} r SET department_id = ap.department_id, department_name = ap.department_name
            FROM {_AP} ap
            WHERE r.debit_doc_type = 'Payable' AND r.debit_doc_id = ap.id AND r.tenant_id = ap.tenant_id
              AND r.department_id IS NULL AND ap.department_id IS NOT NULL AND ap.deleted_at IS NULL""",
        f"""UPDATE {_SET} r SET staff_id = ar.salesman_id, staff_name = ar.salesman_name
            FROM {_AR} ar
            WHERE r.debit_doc_type = 'Receivable' AND r.debit_doc_id = ar.id AND r.tenant_id = ar.tenant_id
              AND r.staff_id IS NULL AND ar.salesman_id IS NOT NULL AND ar.deleted_at IS NULL""",
        f"""UPDATE {_SET} r SET staff_id = ap.buyer_id, staff_name = ap.buyer_name
            FROM {_AP} ap
            WHERE r.debit_doc_type = 'Payable' AND r.debit_doc_id = ap.id AND r.tenant_id = ap.tenant_id
              AND r.staff_id IS NULL AND ap.buyer_id IS NOT NULL AND ap.deleted_at IS NULL""",
        # 借方单据没登记部门的核销：取核销人部门
        f"""UPDATE {_SET} r SET department_id = u.department_id, department_name = d.name
            FROM core_users u LEFT JOIN core_departments d ON d.id = u.department_id
            WHERE r.operator_id = u.id AND r.department_id IS NULL AND u.department_id IS NOT NULL""",
        # ── 对账单表头：经办部门 = 制单人部门；归属人员随往来方主数据 ──
        f"""UPDATE {_ST} s SET department_id = u.department_id, department_name = d.name
            FROM core_users u LEFT JOIN core_departments d ON d.id = u.department_id
            WHERE s.created_by = u.id AND s.department_id IS NULL AND u.department_id IS NOT NULL""",
        f"""UPDATE {_ST} s SET staff_id = c.salesman_id, staff_name = c.salesman_name
            FROM {_CU} c
            WHERE s.partner_type = 'Customer' AND s.partner_id = c.id AND s.tenant_id = c.tenant_id
              AND s.staff_id IS NULL AND c.salesman_id IS NOT NULL""",
        f"""UPDATE {_ST} s SET staff_id = sp.buyer_id, staff_name = sp.buyer_name
            FROM {_SU} sp
            WHERE s.partner_type = 'Supplier' AND s.partner_id = sp.id AND s.tenant_id = sp.tenant_id
              AND s.staff_id IS NULL AND sp.buyer_id IS NOT NULL""",
        # 关联合同只在「全部销售来源订单同属一份合同」时才有唯一解，存量不回填（建单写路径生效）。
        # ── 对账行：税率与未税 / 税额拆分，按来源行 / 来源单据回填 ──
        # 财务类对账行（应收 / 应付 / 发票，source_line_id=0）：随来源单据表头的拆分（1157 加列 / 发票自带）
        f"""UPDATE {_STL} l SET untaxed_amount = ar.net_amount, tax_amount = ar.tax_amount
            FROM {_AR} ar
            WHERE l.source_doc_type IN ('receivable', '应收单') AND l.source_doc_id = ar.id
              AND l.tenant_id = ar.tenant_id AND l.untaxed_amount IS NULL
              AND ar.deleted_at IS NULL AND ar.net_amount IS NOT NULL""",
        f"""UPDATE {_STL} l SET untaxed_amount = ap.net_amount, tax_amount = ap.tax_amount
            FROM {_AP} ap
            WHERE l.source_doc_type IN ('payable', '应付单') AND l.source_doc_id = ap.id
              AND l.tenant_id = ap.tenant_id AND l.untaxed_amount IS NULL
              AND ap.deleted_at IS NULL AND ap.net_amount IS NOT NULL""",
        f"""UPDATE {_STL} l SET untaxed_amount = si.amount_excluding_tax, tax_amount = si.tax_amount
            FROM {_SI} si
            WHERE l.source_doc_type IN ('sales_invoice', '销售发票') AND l.source_doc_id = si.id
              AND l.tenant_id = si.tenant_id AND l.untaxed_amount IS NULL
              AND si.deleted_at IS NULL AND si.amount_excluding_tax IS NOT NULL""",
        f"""UPDATE {_STL} l SET untaxed_amount = pi.invoice_amount, tax_amount = pi.tax_amount
            FROM {_PI} pi
            WHERE l.source_doc_type IN ('purchase_invoice', '采购发票') AND l.source_doc_id = pi.id
              AND l.tenant_id = pi.tenant_id AND l.untaxed_amount IS NULL
              AND pi.deleted_at IS NULL AND pi.invoice_amount IS NOT NULL""",
        # 销售发票行：行金额即未税、行上自带税额与税率
        f"""UPDATE {_STL} l SET tax_rate = ii.tax_rate, untaxed_amount = ii.amount, tax_amount = ii.tax_amount
            FROM {_SII} ii
            WHERE l.source_doc_type = 'sales_invoice' AND l.source_doc_id = ii.invoice_id
              AND l.tenant_id = ii.tenant_id AND l.source_line_id = ii.id
              AND l.untaxed_amount IS NULL AND ii.deleted_at IS NULL""",
        # 采购发票行
        f"""UPDATE {_STL} l SET tax_rate = ii.tax_rate, untaxed_amount = ii.amount, tax_amount = ii.tax_amount
            FROM {_PII} ii
            WHERE l.source_doc_type = 'purchase_invoice' AND l.source_doc_id = ii.purchase_invoice_id
              AND l.tenant_id = ii.tenant_id AND l.source_line_id = ii.id
              AND l.untaxed_amount IS NULL AND ii.deleted_at IS NULL""",
        # 采购入库行：total_amount = 未税、tax_amount、行税率（历史行的类型可能是中文「采购入库」）
        f"""UPDATE {_STL} l SET tax_rate = ri.tax_rate, untaxed_amount = ri.total_amount, tax_amount = ri.tax_amount
            FROM {_PRI} ri
            WHERE l.source_doc_type IN ('purchase_receipt', '采购入库') AND l.source_doc_id = ri.receipt_id
              AND l.tenant_id = ri.tenant_id AND l.source_line_id = ri.id
              AND l.untaxed_amount IS NULL AND ri.deleted_at IS NULL""",
        # 销售出库行：行金额按订单价格类型存，未税 / 税额按税率折算（与写路径 calc_sales_line_amounts 同式）
        f"""UPDATE {_STL} l SET tax_rate = di.tax_rate,
                untaxed_amount = CASE WHEN so.price_type = 'tax_inclusive'
                    THEN ROUND(l.doc_amount / (1 + di.tax_rate / 100), 2)
                    ELSE l.doc_amount END,
                tax_amount = CASE WHEN so.price_type = 'tax_inclusive'
                    THEN ROUND(l.doc_amount - l.doc_amount / (1 + di.tax_rate / 100), 2)
                    ELSE ROUND(l.doc_amount * di.tax_rate / 100, 2) END
            FROM {_SDI} di
            JOIN {_SD} sd ON sd.id = di.delivery_id AND sd.tenant_id = di.tenant_id
            JOIN {_SO} so ON so.id = sd.sales_order_id AND so.tenant_id = sd.tenant_id
            WHERE l.source_doc_type IN ('sales_delivery', '销售出库') AND l.source_doc_id = di.delivery_id
              AND l.tenant_id = di.tenant_id AND l.source_line_id = di.id
              AND l.untaxed_amount IS NULL AND l.doc_amount <> 0
              AND di.deleted_at IS NULL AND COALESCE(di.tax_rate, 0) <> 0""",
        # ── 月结定价单行：税率与价格口径随来源订单行 ──
        f"""UPDATE {_PSL} l SET tax_rate = soi.tax_rate, price_basis = so.price_type
            FROM {_SOI} soi JOIN {_SO} so ON so.id = soi.sales_order_id AND so.tenant_id = soi.tenant_id
            WHERE l.source_line_id = soi.id AND l.tenant_id = soi.tenant_id
              AND l.tax_rate IS NULL AND soi.deleted_at IS NULL""",
        f"""UPDATE {_PSL} l SET tax_rate = poi.tax_rate, price_basis = 'tax_exclusive'
            FROM {_POI} poi
            WHERE l.source_line_id = poi.id AND l.tenant_id = poi.tenant_id
              AND l.tax_rate IS NULL AND poi.deleted_at IS NULL""",
    ]


async def downgrade(db: BaseDBAsyncClient) -> list[str]:
    return [
        f'ALTER TABLE "{_PSL}" DROP COLUMN IF EXISTS "price_basis"',
        f'ALTER TABLE "{_PSL}" DROP COLUMN IF EXISTS "tax_rate"',
        f'ALTER TABLE "{_STL}" DROP COLUMN IF EXISTS "tax_amount"',
        f'ALTER TABLE "{_STL}" DROP COLUMN IF EXISTS "untaxed_amount"',
        f'ALTER TABLE "{_STL}" DROP COLUMN IF EXISTS "tax_rate"',
        f'ALTER TABLE "{_ST}" DROP COLUMN IF EXISTS "contract_code"',
        f'ALTER TABLE "{_ST}" DROP COLUMN IF EXISTS "contract_id"',
        f'ALTER TABLE "{_ST}" DROP COLUMN IF EXISTS "staff_name"',
        f'ALTER TABLE "{_ST}" DROP COLUMN IF EXISTS "staff_id"',
        f'ALTER TABLE "{_ST}" DROP COLUMN IF EXISTS "department_name"',
        f'ALTER TABLE "{_ST}" DROP COLUMN IF EXISTS "department_id"',
        f'ALTER TABLE "{_SET}" DROP COLUMN IF EXISTS "staff_name"',
        f'ALTER TABLE "{_SET}" DROP COLUMN IF EXISTS "staff_id"',
        f'ALTER TABLE "{_SET}" DROP COLUMN IF EXISTS "department_name"',
        f'ALTER TABLE "{_SET}" DROP COLUMN IF EXISTS "department_id"',
        f'ALTER TABLE "{_SET}" DROP COLUMN IF EXISTS "exchange_rate"',
    ]
