"""批次 1 建议项：送货单明细落赠品标记（建单时从来源出库行带入；存量按来源出库行回填）。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_delivery_notice_items"
        ADD COLUMN IF NOT EXISTS "is_gift" BOOL NOT NULL DEFAULT FALSE;
        COMMENT ON COLUMN "apps_kuaizhizao_delivery_notice_items"."is_gift" IS '是否赠品（建单时从来源销售出库行带入；赠品行金额为 0）';

        -- 存量：按来源出库行的赠品标记回填
        UPDATE "apps_kuaizhizao_delivery_notice_items" ni
        SET is_gift = TRUE
        FROM "apps_kuaizhizao_sales_delivery_items" di
        WHERE ni.delivery_item_id = di.id
          AND di.is_gift = TRUE
          AND ni.is_gift = FALSE;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_delivery_notice_items"
        DROP COLUMN IF EXISTS "is_gift";
    """
