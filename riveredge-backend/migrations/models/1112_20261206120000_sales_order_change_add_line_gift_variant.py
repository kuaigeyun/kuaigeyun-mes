"""批次 1 建议项：销售变更单新增行的赠品标记与变体属性落列（生效时落到新订单行）。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_order_change_items"
        ADD COLUMN IF NOT EXISTS "after_is_gift" BOOL,
        ADD COLUMN IF NOT EXISTS "after_variant_attributes" JSONB;
        COMMENT ON COLUMN "apps_kuaizhizao_sales_order_change_items"."after_is_gift" IS '新增行是否赠品（赠品行金额为 0；改行为空，沿用原订单行）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_order_change_items"."after_variant_attributes" IS '新增行属性（配置件专用；改行为空，沿用原订单行）';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_order_change_items"
        DROP COLUMN IF EXISTS "after_variant_attributes",
        DROP COLUMN IF EXISTS "after_is_gift";
    """
