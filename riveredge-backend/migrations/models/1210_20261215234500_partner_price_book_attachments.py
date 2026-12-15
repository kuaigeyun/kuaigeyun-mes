"""客户/供应商价格本物料附件。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_partner_price_books"
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;
        COMMENT ON COLUMN "apps_master_data_partner_price_books"."attachments"
            IS '物料附件 JSON：文件 UUID、文件名';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_partner_price_books" DROP COLUMN IF EXISTS "attachments";
    """
