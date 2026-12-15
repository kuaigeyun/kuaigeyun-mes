"""付款申请单表头：币种 / 汇率 / 付款账户 / 采购员。

付款申请此前没有币种、汇率和采购员，申请金额隐含按人民币计，外币订单请款时币种信息到这一环就丢了；
「付款账户」（本方出款账户）只在下推付款单的弹窗里现选，申请上不留痕，同一张申请分次付款时每次都要重选。

现在：表头记录币种、汇率、付款账户、采购员（id + 姓名快照），建单时没传就从来源单据带入并落库；
下推付款单时付款日、付款账户默认取申请上的期望付款日、付款账户。

存量回填：按申请行解析来源采购订单（申请行直接关联订单，或经应付单 → 订单 / 订单里程碑 / 采购入库单 → 订单），
币种 / 汇率 / 采购员取来源订单（币种其次取来源入库单）；付款账户只回填预付类申请，且全部来源订单的预付款账户一致。
解析不到来源或来源之间不一致的保持默认值不动。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_payment_applications"
            ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10) NOT NULL DEFAULT 'CNY',
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(12,6) NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "bank_account_id" INT,
            ADD COLUMN IF NOT EXISTS "buyer_id" INT,
            ADD COLUMN IF NOT EXISTS "buyer_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_payment_applications"."currency" IS '币种（没传时随来源采购订单带入）';
        COMMENT ON COLUMN "apps_kuaizhizao_payment_applications"."exchange_rate" IS '汇率（没传时随来源采购订单带入）';
        COMMENT ON COLUMN "apps_kuaizhizao_payment_applications"."bank_account_id" IS '付款账户（本方出款银行账户ID，预付类没传时取来源订单的预付款账户）';
        COMMENT ON COLUMN "apps_kuaizhizao_payment_applications"."buyer_id" IS '采购员ID（没传时随来源采购订单带入）';
        COMMENT ON COLUMN "apps_kuaizhizao_payment_applications"."buyer_name" IS '采购员姓名快照';

        UPDATE "apps_kuaizhizao_payment_applications" a
        SET currency = CASE
                WHEN src.po_ccy_kinds = 1 THEN src.po_currency
                WHEN src.po_ccy_kinds = 0 AND src.rc_ccy_kinds = 1 THEN src.rc_currency
                ELSE a.currency
            END,
            exchange_rate = CASE
                WHEN src.po_ccy_kinds = 1 THEN src.po_exchange_rate
                WHEN src.po_ccy_kinds = 0 AND src.rc_ccy_kinds = 1 THEN src.rc_exchange_rate
                ELSE a.exchange_rate
            END,
            buyer_id = COALESCE(src.po_buyer_id, src.rc_buyer_id),
            buyer_name = CASE
                WHEN src.po_buyer_id IS NOT NULL THEN src.po_buyer_name
                ELSE COALESCE(src.rc_buyer_name, a.buyer_name)
            END,
            bank_account_id = CASE
                WHEN a.application_kind = 'prepayment' AND src.prepay_account_kinds = 1 THEN src.prepay_account_id
                ELSE a.bank_account_id
            END
        FROM (
            WITH line_src AS (
                SELECT l.application_id,
                       po.id AS po_id,
                       po.currency AS po_currency,
                       po.exchange_rate AS po_exchange_rate,
                       po.buyer_id AS po_buyer_id,
                       po.buyer_name AS po_buyer_name,
                       po.prepayment_bank_account_id AS po_prepay_account_id,
                       pr.id AS rc_id,
                       pr.currency AS rc_currency,
                       pr.exchange_rate AS rc_exchange_rate,
                       pr.buyer_id AS rc_buyer_id,
                       pr.buyer_name AS rc_buyer_name
                FROM "apps_kuaizhizao_payment_application_lines" l
                JOIN "apps_kuaizhizao_payment_applications" a2
                  ON a2.id = l.application_id AND a2.deleted_at IS NULL
                LEFT JOIN "apps_kuaicaiwu_payables" p
                  ON p.id = l.payable_id AND p.deleted_at IS NULL
                LEFT JOIN "apps_kuaizhizao_purchase_order_milestones" m
                  ON m.id = CASE WHEN p.source_type = '订单里程碑' THEN p.source_id END
                LEFT JOIN "apps_kuaizhizao_purchase_receipts" pr
                  ON pr.id = CASE WHEN p.source_type = '采购入库' THEN p.source_id END
                LEFT JOIN "apps_kuaizhizao_purchase_orders" po
                  ON po.deleted_at IS NULL
                 AND po.id = COALESCE(
                       CASE WHEN lower(replace(l.source_type, '-', '_')) IN ('purchase_order', 'purchaseorder')
                            THEN l.source_id END,
                       CASE WHEN lower(replace(p.source_type, '-', '_')) IN ('purchase_order', 'purchaseorder')
                            THEN p.source_id END,
                       m.purchase_order_id,
                       pr.purchase_order_id
                   )
            ),
            agg AS (
                SELECT application_id,
                       COUNT(DISTINCT (po_currency, po_exchange_rate)) FILTER (WHERE po_id IS NOT NULL) AS po_ccy_kinds,
                       MIN(po_currency) AS po_currency,
                       MIN(po_exchange_rate) AS po_exchange_rate,
                       COUNT(DISTINCT (rc_currency, rc_exchange_rate))
                           FILTER (WHERE rc_id IS NOT NULL AND NULLIF(btrim(rc_currency), '') IS NOT NULL) AS rc_ccy_kinds,
                       MIN(rc_currency) AS rc_currency,
                       MIN(rc_exchange_rate) AS rc_exchange_rate,
                       (ARRAY_AGG(po_buyer_id ORDER BY po_id) FILTER (WHERE po_buyer_id IS NOT NULL))[1] AS po_buyer_id,
                       (ARRAY_AGG(po_buyer_name ORDER BY po_id) FILTER (WHERE po_buyer_id IS NOT NULL))[1] AS po_buyer_name,
                       (ARRAY_AGG(rc_buyer_id ORDER BY rc_id) FILTER (WHERE rc_buyer_id IS NOT NULL))[1] AS rc_buyer_id,
                       (ARRAY_AGG(rc_buyer_name ORDER BY rc_id) FILTER (WHERE rc_buyer_id IS NOT NULL))[1] AS rc_buyer_name,
                       COUNT(DISTINCT po_prepay_account_id) AS prepay_account_kinds,
                       MIN(po_prepay_account_id) AS prepay_account_id
                FROM line_src
                GROUP BY application_id
            )
            SELECT * FROM agg
        ) src
        WHERE src.application_id = a.id
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_payment_applications"
            DROP COLUMN IF EXISTS "buyer_name",
            DROP COLUMN IF EXISTS "buyer_id",
            DROP COLUMN IF EXISTS "bank_account_id",
            DROP COLUMN IF EXISTS "exchange_rate",
            DROP COLUMN IF EXISTS "currency";
    """
