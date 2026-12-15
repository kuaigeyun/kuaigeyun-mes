"""批次 6 财务（二）：收款单 / 付款单表头快照与加载明细行补列。

收付款单一直只有往来方、金额、收付日期与方式：应收 / 应付、销售 / 采购订单、付款申请上的币种 / 汇率、部门、
业务员 / 采购员、约定收付日到收付款这一环全部丢失，也没有经办人（只能看创建人）。
预收 / 预付从订单行取单时，页面表单里看得到品名规格数量，后端没有列存，保存后再打开就是空的。

现在补这些可空列，建单时在全部建单入口一次落快照（finance_voucher_snapshot），存量按同一顺序回填：
来源单据表头 → 往来方主数据 → 本位币（仅币种，按 CNY）。来源单据按三层找：
加载明细行 → 单据关联（旧取单路径 / 订单下推 / 审核后自动生成只写了关联）→ 核销记录（「登记收付款」只写核销）。

- 一张收付款单有多张来源单据时，币种 / 汇率 / 部门 / 人员 / 到期日须全部一致才带，不一致留空由人填
  （币种不一致的单据本来就不能合并成一张收付款单，写路径直接拒绝）；
- 经办人回填为制单人；
- 退款单取源收款单 / 源付款单的快照；
- 汇率只认来源单据 / 往来方主数据上与最终币种一致的值，外币没有的留空（不在迁移里查汇率设置）；
- 加载明细行补行类型 / 来源行 / 品名规格数量单位快照 / 行备注：行类型按来源类型回填
  （销售 / 采购订单的预收预付行是 prepayment，其余 goods），行级快照不回填（旧单来源上没有可回填的行级快照）。
"""

from tortoise import BaseDBAsyncClient

_RCPT = "apps_kuaicaiwu_receipts"
_PMNT = "apps_kuaicaiwu_payments"
_RL = "apps_kuaicaiwu_receipt_pull_lines"
_PL = "apps_kuaicaiwu_payment_pull_lines"
_DR = "apps_kuaizhizao_document_relations"
_STL = "apps_kuaicaiwu_settlements"
_AR = "apps_kuaicaiwu_receivables"
_AP = "apps_kuaicaiwu_payables"
_SO = "apps_kuaizhizao_sales_orders"
_PO = "apps_kuaizhizao_purchase_orders"
_PA = "apps_kuaizhizao_payment_applications"
_C = "apps_master_data_customers"
_S = "apps_master_data_suppliers"

_N = "NULL"


def _one_value(alias: str, column: str, *, upper: bool = False) -> str:
    """单值列：有值的来源全部一致才带（空值来源不参与比较）。"""
    expr = f"UPPER({alias}.{column})" if upper else f"{alias}.{column}"
    return f"CASE WHEN COUNT(DISTINCT {expr}) = 1 AND COUNT({alias}.{column}) > 0 THEN MIN({alias}.{column}) END"


def _paired(alias: str, stem: str) -> tuple[str, str]:
    """id + 名称成对的列：每张来源都有且全部一致才带，返回 (id 表达式, 名称表达式)。"""
    id_expr, name_expr = f"{alias}.{stem}_id", f"{alias}.{stem}_name"
    same = (
        f"COUNT(DISTINCT {id_expr}) = 1 AND COUNT(DISTINCT {name_expr}) = 1"
        f" AND COUNT({id_expr}) = COUNT(*)"
    )
    return f"CASE WHEN {same} THEN MIN({id_expr}) END", f"CASE WHEN {same} THEN MIN({name_expr}) END"


def _one_date(alias: str) -> str:
    """到期日：每张来源都有且一致才带。"""
    return f"CASE WHEN COUNT(DISTINCT {alias}.due_date) = 1 AND COUNT({alias}.due_date) = COUNT(*) THEN MIN({alias}.due_date) END"


# 来源行统一列（按位置对齐，每个分支必须同序）：
#   voucher_id, tenant_id, currency, exchange_rate, department_id, department_name, staff_id, staff_name, due_date
_RECEIPT_SRC = f"""
    SELECT l.receipt_id AS voucher_id, l.tenant_id, a.currency_code, a.exchange_rate,
           a.department_id, a.department_name, a.salesman_id, a.salesman_name, a.due_date
    FROM {_RL} l
    JOIN {_AR} a ON a.id = l.source_id AND a.tenant_id = l.tenant_id
    WHERE l.deleted_at IS NULL AND l.source_type = 'receivable'
    UNION ALL
    SELECT l.receipt_id, l.tenant_id, o.currency_code, o.exchange_rate,
           o.department_id, o.department_name, o.salesman_id, o.salesman_name, {_N}
    FROM {_RL} l
    JOIN {_SO} o ON o.id = l.source_id AND o.tenant_id = l.tenant_id
    WHERE l.deleted_at IS NULL AND l.source_type = 'sales_order'
    UNION ALL
    SELECT r.target_id, r.tenant_id, a.currency_code, a.exchange_rate,
           a.department_id, a.department_name, a.salesman_id, a.salesman_name, a.due_date
    FROM {_DR} r
    JOIN {_AR} a ON a.id = r.source_id AND a.tenant_id = r.tenant_id
    WHERE r.target_type = 'receipt' AND r.source_type = 'receivable'
      AND NOT EXISTS (SELECT 1 FROM {_RL} l WHERE l.receipt_id = r.target_id AND l.deleted_at IS NULL)
    UNION ALL
    SELECT r.target_id, r.tenant_id, o.currency_code, o.exchange_rate,
           o.department_id, o.department_name, o.salesman_id, o.salesman_name, {_N}
    FROM {_DR} r
    JOIN {_SO} o ON o.id = r.source_id AND o.tenant_id = r.tenant_id
    WHERE r.target_type = 'receipt' AND r.source_type = 'sales_order'
      AND NOT EXISTS (SELECT 1 FROM {_RL} l WHERE l.receipt_id = r.target_id AND l.deleted_at IS NULL)
    UNION ALL
    SELECT s.credit_doc_id, s.tenant_id, COALESCE(NULLIF(a.currency_code, ''), NULLIF(s.currency, '')), a.exchange_rate,
           a.department_id, a.department_name, a.salesman_id, a.salesman_name, a.due_date
    FROM {_STL} s
    JOIN {_AR} a ON a.id = s.debit_doc_id AND a.tenant_id = s.tenant_id
    WHERE s.credit_doc_type = 'Receipt' AND s.debit_doc_type = 'Receivable' AND s.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM {_RL} l WHERE l.receipt_id = s.credit_doc_id AND l.deleted_at IS NULL)
      AND NOT EXISTS (
          SELECT 1 FROM {_DR} r
          WHERE r.target_type = 'receipt' AND r.target_id = s.credit_doc_id
            AND r.source_type IN ('receivable', 'sales_order')
      )
"""

_PAYMENT_SRC = f"""
    SELECT l.payment_id AS voucher_id, l.tenant_id, a.currency_code, a.exchange_rate,
           a.department_id, a.department_name, a.buyer_id, a.buyer_name, a.due_date
    FROM {_PL} l
    JOIN {_AP} a ON a.id = l.source_id AND a.tenant_id = l.tenant_id
    WHERE l.deleted_at IS NULL AND l.source_type = 'payable'
    UNION ALL
    SELECT l.payment_id, l.tenant_id, o.currency, o.exchange_rate,
           o.department_id, o.department_name, o.buyer_id, o.buyer_name, {_N}
    FROM {_PL} l
    JOIN {_PO} o ON o.id = l.source_id AND o.tenant_id = l.tenant_id
    WHERE l.deleted_at IS NULL AND l.source_type = 'purchase_order'
    UNION ALL
    SELECT l.payment_id, l.tenant_id, p.currency, p.exchange_rate,
           p.department_id, p.department_name, p.buyer_id, p.buyer_name, p.expected_payment_date
    FROM {_PL} l
    JOIN {_PA} p ON p.id = l.source_id AND p.tenant_id = l.tenant_id
    WHERE l.deleted_at IS NULL AND l.source_type = 'payment_application'
    UNION ALL
    SELECT r.target_id, r.tenant_id, a.currency_code, a.exchange_rate,
           a.department_id, a.department_name, a.buyer_id, a.buyer_name, a.due_date
    FROM {_DR} r
    JOIN {_AP} a ON a.id = r.source_id AND a.tenant_id = r.tenant_id
    WHERE r.target_type = 'payment' AND r.source_type = 'payable'
      AND NOT EXISTS (SELECT 1 FROM {_PL} l WHERE l.payment_id = r.target_id AND l.deleted_at IS NULL)
    UNION ALL
    SELECT r.target_id, r.tenant_id, o.currency, o.exchange_rate,
           o.department_id, o.department_name, o.buyer_id, o.buyer_name, {_N}
    FROM {_DR} r
    JOIN {_PO} o ON o.id = r.source_id AND o.tenant_id = r.tenant_id
    WHERE r.target_type = 'payment' AND r.source_type = 'purchase_order'
      AND NOT EXISTS (SELECT 1 FROM {_PL} l WHERE l.payment_id = r.target_id AND l.deleted_at IS NULL)
    UNION ALL
    SELECT r.target_id, r.tenant_id, p.currency, p.exchange_rate,
           p.department_id, p.department_name, p.buyer_id, p.buyer_name, p.expected_payment_date
    FROM {_DR} r
    JOIN {_PA} p ON p.id = r.source_id AND p.tenant_id = r.tenant_id
    WHERE r.target_type = 'payment' AND r.source_type = 'payment_application'
      AND NOT EXISTS (SELECT 1 FROM {_PL} l WHERE l.payment_id = r.target_id AND l.deleted_at IS NULL)
    UNION ALL
    SELECT s.credit_doc_id, s.tenant_id, COALESCE(NULLIF(a.currency_code, ''), NULLIF(s.currency, '')), a.exchange_rate,
           a.department_id, a.department_name, a.buyer_id, a.buyer_name, a.due_date
    FROM {_STL} s
    JOIN {_AP} a ON a.id = s.debit_doc_id AND a.tenant_id = s.tenant_id
    WHERE s.credit_doc_type = 'Payment' AND s.debit_doc_type = 'Payable' AND s.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM {_PL} l WHERE l.payment_id = s.credit_doc_id AND l.deleted_at IS NULL)
      AND NOT EXISTS (
          SELECT 1 FROM {_DR} r
          WHERE r.target_type = 'payment' AND r.target_id = s.credit_doc_id
            AND r.source_type IN ('payable', 'purchase_order', 'payment_application')
      )
"""


def _backfill_from_source(
    *,
    target: str,
    src: str,
    partner_table: str,
    partner_key: str,
    staff: str,
) -> str:
    """有来源单据的行（非退款单）：来源单据 → 往来方主数据 → 本位币。staff 是人员列名主干（salesman / buyer）。"""
    dept_id, dept_name = _paired("s", "department")
    staff_id, staff_name = _paired("s", staff)
    final_currency = (
        "UPPER(COALESCE(NULLIF(TRIM(picked.currency), ''), NULLIF(TRIM(picked.partner_currency), ''), 'CNY'))"
    )
    return f"""
        WITH base AS ({src}
        ), src AS (
            SELECT b.voucher_id, b.tenant_id, v.{partner_key} AS partner_id,
                   b.currency_code, b.exchange_rate,
                   b.department_id, b.department_name, b.{staff}_id, b.{staff}_name, b.due_date
            FROM base b
            JOIN {target} v ON v.id = b.voucher_id
        ), plan AS (
            SELECT s.voucher_id, s.tenant_id, s.partner_id,
                   {_one_value('s', 'currency_code', upper=True)} AS currency,
                   {_one_value('s', 'exchange_rate')} AS exchange_rate,
                   {dept_id} AS department_id,
                   {dept_name} AS department_name,
                   {staff_id} AS staff_id,
                   {staff_name} AS staff_name,
                   {_one_date('s')} AS due_date
            FROM src s
            GROUP BY s.voucher_id, s.tenant_id, s.partner_id
        ), picked AS (
            SELECT plan.*,
                   p.default_currency_code AS partner_currency,
                   p.default_exchange_rate AS partner_rate,
                   p.{staff}_id AS partner_staff_id, p.{staff}_name AS partner_staff_name
            FROM plan
            LEFT JOIN {partner_table} p ON p.id = plan.partner_id AND p.tenant_id = plan.tenant_id
        )
        UPDATE {target} r
        SET currency_code = {final_currency},
            exchange_rate = CASE
                WHEN {final_currency} = 'CNY' THEN COALESCE(picked.exchange_rate, picked.partner_rate, 1)
                ELSE COALESCE(picked.exchange_rate, picked.partner_rate) END,
            department_id = picked.department_id,
            department_name = picked.department_name,
            {staff}_id = COALESCE(picked.staff_id, picked.partner_staff_id),
            {staff}_name = CASE
                WHEN picked.staff_id IS NOT NULL THEN picked.staff_name
                WHEN picked.partner_staff_id IS NOT NULL THEN picked.partner_staff_name END,
            due_date = picked.due_date
        FROM picked
        WHERE r.id = picked.voucher_id AND r.deleted_at IS NULL
          AND r.currency_code IS NULL AND r.settlement_type <> 'refund'
    """


def _backfill_partner_defaults(
    *,
    target: str,
    partner_table: str,
    partner_key: str,
    staff: str,
) -> str:
    """没有任何来源单据的行（手工新建、来源已物理删除）：只取往来方主数据，币种落到本位币。"""
    return f"""
        UPDATE {target} r
        SET currency_code = UPPER(COALESCE(NULLIF(TRIM(p.default_currency_code), ''), 'CNY')),
            exchange_rate = CASE
                WHEN UPPER(COALESCE(NULLIF(TRIM(p.default_currency_code), ''), 'CNY')) = 'CNY'
                THEN COALESCE(p.default_exchange_rate, 1)
                ELSE p.default_exchange_rate END,
            {staff}_id = p.{staff}_id,
            {staff}_name = CASE WHEN p.{staff}_id IS NOT NULL THEN p.{staff}_name END
        FROM {partner_table} p
        WHERE p.id = r.{partner_key} AND p.tenant_id = r.tenant_id
          AND r.deleted_at IS NULL AND r.currency_code IS NULL AND r.settlement_type <> 'refund'
    """


def _backfill_base_currency(*, target: str) -> str:
    """往来方主数据也对不上的行：只剩本位币。"""
    return f"""
        UPDATE {target} r
        SET currency_code = 'CNY', exchange_rate = 1
        WHERE r.deleted_at IS NULL AND r.currency_code IS NULL AND r.settlement_type <> 'refund'
    """


def _backfill_refund(*, target: str, kind: str, staff: str) -> str:
    """退款单：取源收款单 / 源付款单的快照（多张源单须一致；源单没有币种的只剩本位币）。"""
    dept_id, dept_name = _paired("s", "department")
    staff_id, staff_name = _paired("s", staff)
    return f"""
        WITH src AS (
            SELECT r.target_id AS voucher_id, r.tenant_id,
                   v.currency_code, v.exchange_rate,
                   v.department_id, v.department_name, v.{staff}_id, v.{staff}_name
            FROM {_DR} r
            JOIN {target} v ON v.id = r.source_id AND v.tenant_id = r.tenant_id
            WHERE r.target_type = '{kind}' AND r.source_type = '{kind}' AND r.relation_mode = 'pull'
        ), plan AS (
            SELECT s.voucher_id,
                   {_one_value('s', 'currency_code', upper=True)} AS currency,
                   {_one_value('s', 'exchange_rate')} AS exchange_rate,
                   {dept_id} AS department_id,
                   {dept_name} AS department_name,
                   {staff_id} AS staff_id,
                   {staff_name} AS staff_name
            FROM src s
            GROUP BY s.voucher_id
        )
        UPDATE {target} r
        SET currency_code = COALESCE(plan.currency, 'CNY'),
            exchange_rate = CASE
                WHEN COALESCE(plan.currency, 'CNY') = 'CNY' THEN COALESCE(plan.exchange_rate, 1)
                ELSE plan.exchange_rate END,
            department_id = plan.department_id,
            department_name = plan.department_name,
            {staff}_id = plan.staff_id,
            {staff}_name = plan.staff_name
        FROM plan
        WHERE r.id = plan.voucher_id AND r.deleted_at IS NULL
          AND r.currency_code IS NULL AND r.settlement_type = 'refund'
    """


def _backfill_operator(*, target: str) -> str:
    """经办人回填为制单人。"""
    return f"""
        UPDATE {target} r
        SET operator_id = r.created_by, operator_name = r.created_by_name
        WHERE r.deleted_at IS NULL AND r.operator_id IS NULL AND r.created_by IS NOT NULL
    """


_HEAD = ''',
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(18,6),
            ADD COLUMN IF NOT EXISTS "due_date" DATE,
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100)'''

_LINE = '''
            ADD COLUMN IF NOT EXISTS "line_kind" VARCHAR(20) DEFAULT 'goods',
            ADD COLUMN IF NOT EXISTS "source_line_id" INT,
            ADD COLUMN IF NOT EXISTS "material_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "material_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "quantity" DECIMAL(16,4),
            ADD COLUMN IF NOT EXISTS "material_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "notes" TEXT'''


async def upgrade(db: BaseDBAsyncClient) -> str:
    receipt_from_source = _backfill_from_source(
        target=_RCPT, src=_RECEIPT_SRC,
        partner_table=_C, partner_key="customer_id", staff="salesman",
    )
    payment_from_source = _backfill_from_source(
        target=_PMNT, src=_PAYMENT_SRC,
        partner_table=_S, partner_key="supplier_id", staff="buyer",
    )
    return f"""
        ALTER TABLE "{_RCPT}"
            ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20){_HEAD},
            ADD COLUMN IF NOT EXISTS "salesman_id" INT,
            ADD COLUMN IF NOT EXISTS "salesman_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "operator_id" INT,
            ADD COLUMN IF NOT EXISTS "operator_name" VARCHAR(100);

        ALTER TABLE "{_PMNT}"
            ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20){_HEAD},
            ADD COLUMN IF NOT EXISTS "buyer_id" INT,
            ADD COLUMN IF NOT EXISTS "buyer_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "operator_id" INT,
            ADD COLUMN IF NOT EXISTS "operator_name" VARCHAR(100);

        ALTER TABLE "{_RL}"{_LINE};

        ALTER TABLE "{_PL}"{_LINE};

        UPDATE {_RL} SET line_kind = 'prepayment'
        WHERE deleted_at IS NULL AND source_type = 'sales_order';

        UPDATE {_PL} SET line_kind = 'prepayment'
        WHERE deleted_at IS NULL AND source_type = 'purchase_order';

        {receipt_from_source};

        {_backfill_partner_defaults(
            target=_RCPT, partner_table=_C, partner_key="customer_id", staff="salesman",
        )};

        {_backfill_base_currency(target=_RCPT)};

        {_backfill_refund(target=_RCPT, kind="receipt", staff="salesman")};

        {_backfill_operator(target=_RCPT)};

        {payment_from_source};

        {_backfill_partner_defaults(
            target=_PMNT, partner_table=_S, partner_key="supplier_id", staff="buyer",
        )};

        {_backfill_base_currency(target=_PMNT)};

        {_backfill_refund(target=_PMNT, kind="payment", staff="buyer")};

        {_backfill_operator(target=_PMNT)};
    """
