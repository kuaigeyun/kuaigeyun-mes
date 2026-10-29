"""采购入库单头表价税合计字段"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
        ADD COLUMN IF NOT EXISTS "tax_amount" DECIMAL(14,4) NOT NULL DEFAULT 0;
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
        ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(14,4) NOT NULL DEFAULT 0;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
        DROP COLUMN IF EXISTS "net_amount";
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
        DROP COLUMN IF EXISTS "tax_amount";
    """
