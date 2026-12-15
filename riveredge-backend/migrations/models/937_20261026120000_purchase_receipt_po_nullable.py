"""
采购入库空白建单：purchase_order_id / purchase_order_item_id 可空。

外键 fk_*_purchase_order_id 不接受 0；无来源订单时应落 NULL，而非占位 0。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaizhizao_purchase_receipts"
        SET "purchase_order_id" = NULL
        WHERE "purchase_order_id" IS NOT NULL
          AND "purchase_order_id" NOT IN (SELECT "id" FROM "apps_kuaizhizao_purchase_orders");

        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
        ALTER COLUMN "purchase_order_id" DROP NOT NULL;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipts"."purchase_order_id"
            IS '采购订单ID（空白建单可空）';

        UPDATE "apps_kuaizhizao_purchase_receipt_items"
        SET "purchase_order_item_id" = NULL
        WHERE "purchase_order_item_id" IS NOT NULL
          AND "purchase_order_item_id" NOT IN (SELECT "id" FROM "apps_kuaizhizao_purchase_order_items");

        ALTER TABLE "apps_kuaizhizao_purchase_receipt_items"
        ALTER COLUMN "purchase_order_item_id" DROP NOT NULL;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipt_items"."purchase_order_item_id"
            IS '采购订单明细ID（空白建单可空）';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaizhizao_purchase_receipts"
        SET "purchase_order_id" = 0
        WHERE "purchase_order_id" IS NULL;

        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
        ALTER COLUMN "purchase_order_id" SET NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_receipt_items"
        SET "purchase_order_item_id" = 0
        WHERE "purchase_order_item_id" IS NULL;

        ALTER TABLE "apps_kuaizhizao_purchase_receipt_items"
        ALTER COLUMN "purchase_order_item_id" SET NOT NULL;
    """
