"""批次 1 建议项④-4：销售链表头加未税金额 / 税额（由明细行拆分汇总）。

- 报价单、销售合同、订单评审、销售订单、发货通知、销售出库、销售退货七张表头加 untaxed_amount / tax_amount。
- 两列是明细行金额的分解（折扣前）：按行上已存金额与行税率、价格类型逐行取整后求和。
  含税单的行金额是价税合计，不含税单存未税金额；报价行金额恒为价税合计；评审行的金额列是 amount。
- 存量按明细回填；没有明细的单据（金额总框合同等）保持 0。
- 销售变更单、送货单不设这两列（变更单只记前后差额；送货单是签收凭证，金额随出库单）。
"""

from tortoise import BaseDBAsyncClient


def _backfill(
    header: str,
    line: str,
    fk: str,
    amount: str,
    *,
    by_price_type: bool,
    line_has_deleted_at: bool,
) -> str:
    """生成一张单据的回填 SQL：与 services 写路径同一个拆分口径（逐行 ROUND 到分再求和）。"""
    amt = f'i."{amount}"'
    rate = 'COALESCE(i."tax_rate", 0)'
    rate_pct = f'({rate} / 100)'
    excl_of_incl = f'ROUND(ROUND({amt}, 2) / (1 + {rate_pct}), 2)'
    if by_price_type:
        incl = "h2.\"price_type\" = 'tax_inclusive'"
        untaxed = f"CASE WHEN {incl} THEN {excl_of_incl} ELSE ROUND({amt}, 2) END"
        tax = (
            f"CASE WHEN {incl} THEN ROUND({amt}, 2) - {excl_of_incl} "
            f"ELSE ROUND(ROUND({amt}, 2) * {rate_pct}, 2) END"
        )
        join_header = f'JOIN "{header}" h2 ON h2."id" = i."{fk}"'
    else:
        untaxed = excl_of_incl
        tax = f"ROUND({amt}, 2) - {excl_of_incl}"
        join_header = ""
    where = [f'i."{amount}" IS NOT NULL']
    if line_has_deleted_at:
        where.append('i."deleted_at" IS NULL')
    return f"""
        UPDATE "{header}" h
        SET "untaxed_amount" = s.untaxed, "tax_amount" = s.tax
        FROM (
            SELECT i."{fk}" AS doc_id,
                   SUM({untaxed}) AS untaxed,
                   SUM({tax}) AS tax
            FROM "{line}" i
            {join_header}
            WHERE {' AND '.join(where)}
            GROUP BY i."{fk}"
        ) s
        WHERE h."id" = s.doc_id;
    """


async def upgrade(db: BaseDBAsyncClient) -> str:
    backfill = "\n".join([
        _backfill(
            "apps_kuaizhizao_quotations", "apps_kuaizhizao_quotation_items", "quotation_id",
            "total_amount", by_price_type=False, line_has_deleted_at=True,
        ),
        _backfill(
            "apps_kuaizhizao_sales_contracts", "apps_kuaizhizao_sales_contract_items", "contract_id",
            "total_amount", by_price_type=True, line_has_deleted_at=True,
        ),
        _backfill(
            "apps_kuaizhizao_sales_reviews", "apps_kuaizhizao_sales_review_items", "sales_review_id",
            "amount", by_price_type=True, line_has_deleted_at=False,
        ),
        _backfill(
            "apps_kuaizhizao_sales_orders", "apps_kuaizhizao_sales_order_items", "sales_order_id",
            "total_amount", by_price_type=True, line_has_deleted_at=True,
        ),
        _backfill(
            "apps_kuaizhizao_shipment_notices", "apps_kuaizhizao_shipment_notice_items", "notice_id",
            "total_amount", by_price_type=True, line_has_deleted_at=True,
        ),
        _backfill(
            "apps_kuaizhizao_sales_deliveries", "apps_kuaizhizao_sales_delivery_items", "delivery_id",
            "total_amount", by_price_type=True, line_has_deleted_at=True,
        ),
        _backfill(
            "apps_kuaizhizao_sales_returns", "apps_kuaizhizao_sales_return_items", "return_id",
            "total_amount", by_price_type=True, line_has_deleted_at=True,
        ),
    ])
    return f"""
        ALTER TABLE "apps_kuaizhizao_quotations"
            ADD COLUMN IF NOT EXISTS "untaxed_amount" NUMERIC(14,4) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "tax_amount" NUMERIC(14,4) NOT NULL DEFAULT 0;
        ALTER TABLE "apps_kuaizhizao_sales_contracts"
            ADD COLUMN IF NOT EXISTS "untaxed_amount" NUMERIC(16,4) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "tax_amount" NUMERIC(16,4) NOT NULL DEFAULT 0;
        ALTER TABLE "apps_kuaizhizao_sales_reviews"
            ADD COLUMN IF NOT EXISTS "untaxed_amount" NUMERIC(16,4) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "tax_amount" NUMERIC(16,4) NOT NULL DEFAULT 0;
        ALTER TABLE "apps_kuaizhizao_sales_orders"
            ADD COLUMN IF NOT EXISTS "untaxed_amount" NUMERIC(18,4) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "tax_amount" NUMERIC(18,4) NOT NULL DEFAULT 0;
        ALTER TABLE "apps_kuaizhizao_shipment_notices"
            ADD COLUMN IF NOT EXISTS "untaxed_amount" NUMERIC(14,4) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "tax_amount" NUMERIC(14,4) NOT NULL DEFAULT 0;
        ALTER TABLE "apps_kuaizhizao_sales_deliveries"
            ADD COLUMN IF NOT EXISTS "untaxed_amount" NUMERIC(14,4) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "tax_amount" NUMERIC(14,4) NOT NULL DEFAULT 0;
        ALTER TABLE "apps_kuaizhizao_sales_returns"
            ADD COLUMN IF NOT EXISTS "untaxed_amount" NUMERIC(14,4) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "tax_amount" NUMERIC(14,4) NOT NULL DEFAULT 0;

        COMMENT ON COLUMN "apps_kuaizhizao_quotations"."untaxed_amount" IS '未税金额（明细行拆分汇总，折扣前）';
        COMMENT ON COLUMN "apps_kuaizhizao_quotations"."tax_amount" IS '税额（明细行拆分汇总，折扣前）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_contracts"."untaxed_amount" IS '未税金额（明细行拆分汇总，折扣前；金额总框为 0）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_contracts"."tax_amount" IS '税额（明细行拆分汇总，折扣前；金额总框为 0）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_reviews"."untaxed_amount" IS '未税金额（明细行拆分汇总）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_reviews"."tax_amount" IS '税额（明细行拆分汇总）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_orders"."untaxed_amount" IS '未税金额（明细行拆分汇总，折扣前）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_orders"."tax_amount" IS '税额（明细行拆分汇总，折扣前）';
        COMMENT ON COLUMN "apps_kuaizhizao_shipment_notices"."untaxed_amount" IS '未税金额（通知行拆分汇总）';
        COMMENT ON COLUMN "apps_kuaizhizao_shipment_notices"."tax_amount" IS '税额（通知行拆分汇总）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_deliveries"."untaxed_amount" IS '未税金额（出库行拆分汇总）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_deliveries"."tax_amount" IS '税额（出库行拆分汇总）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_returns"."untaxed_amount" IS '未税金额（退货行拆分汇总）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_returns"."tax_amount" IS '税额（退货行拆分汇总）';

        -- 存量回填：按明细行金额与行税率拆分后求和
        {backfill}
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_returns"
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "untaxed_amount";
        ALTER TABLE "apps_kuaizhizao_sales_deliveries"
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "untaxed_amount";
        ALTER TABLE "apps_kuaizhizao_shipment_notices"
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "untaxed_amount";
        ALTER TABLE "apps_kuaizhizao_sales_orders"
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "untaxed_amount";
        ALTER TABLE "apps_kuaizhizao_sales_reviews"
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "untaxed_amount";
        ALTER TABLE "apps_kuaizhizao_sales_contracts"
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "untaxed_amount";
        ALTER TABLE "apps_kuaizhizao_quotations"
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "untaxed_amount";
    """
