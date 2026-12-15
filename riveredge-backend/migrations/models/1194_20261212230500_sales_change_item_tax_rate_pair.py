"""销售变更明细记下变更前、变更后税率。原税率列就是变更后税率。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_order_change_items"
            ADD COLUMN IF NOT EXISTS "before_tax_rate" DECIMAL(6,2);
        ALTER TABLE "apps_kuaizhizao_sales_order_change_items"
            ADD COLUMN IF NOT EXISTS "after_tax_rate" DECIMAL(6,2);
        UPDATE "apps_kuaizhizao_sales_order_change_items"
            SET "after_tax_rate" = "tax_rate"
            WHERE "after_tax_rate" IS NULL;
        COMMENT ON COLUMN "apps_kuaizhizao_sales_order_change_items"."before_tax_rate" IS '变更前行税率（%）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_order_change_items"."after_tax_rate" IS '变更后行税率（%），生效时写回订单行';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_order_change_items"
            DROP COLUMN IF EXISTS "after_tax_rate";
        ALTER TABLE "apps_kuaizhizao_sales_order_change_items"
            DROP COLUMN IF EXISTS "before_tax_rate";
    """
