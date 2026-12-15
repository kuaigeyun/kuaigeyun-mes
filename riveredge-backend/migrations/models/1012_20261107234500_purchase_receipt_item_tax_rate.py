"""
采购入库明细行税率：与采购订单行一致，支持多税率；历史行从头表回填。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_receipt_items"
            ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(5,2);

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipt_items"."tax_rate"
            IS '行税率（百分比，与采购订单明细一致）';

        UPDATE "apps_kuaizhizao_purchase_receipt_items" AS i
        SET "tax_rate" = h."tax_rate"
        FROM "apps_kuaizhizao_purchase_receipts" AS h
        WHERE i."receipt_id" = h."id"
          AND i."tax_rate" IS NULL
          AND h."tax_rate" IS NOT NULL
          AND h."tax_rate" > 0;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_receipt_items" DROP COLUMN IF EXISTS "tax_rate";
    """
