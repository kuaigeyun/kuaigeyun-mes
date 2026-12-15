"""批次 1 建议项：评审单价格口径（币种/价类/汇率）、评审行与送货单行双计量、销售变更行副数量。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_reviews"
        ADD COLUMN IF NOT EXISTS "price_type" VARCHAR(20) NOT NULL DEFAULT 'tax_inclusive',
        ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20) DEFAULT 'CNY',
        ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(8,4) NOT NULL DEFAULT 1;
        COMMENT ON COLUMN "apps_kuaizhizao_sales_reviews"."price_type" IS '价格类型：含税单价(tax_inclusive)/不含税单价(tax_exclusive)';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_reviews"."currency_code" IS '币种';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_reviews"."exchange_rate" IS '汇率（1 外币 = N 本位币）';
        -- 存量：由报价转入的评审，价格口径回填自来源报价（此前评审没有这三列，下推订单时写死 CNY/含税/1）
        UPDATE "apps_kuaizhizao_sales_reviews" r
        SET price_type = q.price_type,
            currency_code = q.currency_code,
            exchange_rate = q.exchange_rate
        FROM "apps_kuaizhizao_quotations" q
        WHERE r.quotation_id = q.id AND r.deleted_at IS NULL;

        -- 评审行 / 送货单行的副数量三列：迁移 914/915 已在库里建过，模型后来摘掉了 mixin，这里模型重新挂回
        ALTER TABLE "apps_kuaizhizao_sales_review_items"
        ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
        ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
        ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8);
        ALTER TABLE "apps_kuaizhizao_delivery_notice_items"
        ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
        ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
        ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8);

        ALTER TABLE "apps_kuaizhizao_sales_order_change_items"
        ADD COLUMN IF NOT EXISTS "before_aux_quantity" DECIMAL(18,4),
        ADD COLUMN IF NOT EXISTS "after_aux_quantity" DECIMAL(18,4),
        ADD COLUMN IF NOT EXISTS "after_aux_unit" VARCHAR(20);
        COMMENT ON COLUMN "apps_kuaizhizao_sales_order_change_items"."before_aux_quantity" IS '变更前副数量';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_order_change_items"."after_aux_quantity" IS '变更后副数量';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_order_change_items"."after_aux_unit" IS '变更后副单位（新增行用）';
        -- 存量：未生效的变更单，变更前/后副数量取原订单行当前副数量（订单行还没被改过，当前值即变更前值）
        UPDATE "apps_kuaizhizao_sales_order_change_items" ci
        SET before_aux_quantity = soi.aux_quantity,
            after_aux_quantity = soi.aux_quantity
        FROM "apps_kuaizhizao_sales_order_items" soi
        WHERE ci.source_item_id = soi.id
          AND soi.aux_quantity IS NOT NULL
          AND ci.change_order_id IN (
              SELECT id FROM "apps_kuaizhizao_sales_order_change_orders"
              WHERE status <> 'APPLIED' AND deleted_at IS NULL
          );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_order_change_items"
        DROP COLUMN IF EXISTS "after_aux_unit",
        DROP COLUMN IF EXISTS "after_aux_quantity",
        DROP COLUMN IF EXISTS "before_aux_quantity";
        -- 评审行 / 送货单行的副数量列是迁移 914/915 建的，这里不删
        ALTER TABLE "apps_kuaizhizao_sales_reviews"
        DROP COLUMN IF EXISTS "exchange_rate",
        DROP COLUMN IF EXISTS "currency_code",
        DROP COLUMN IF EXISTS "price_type";
    """
