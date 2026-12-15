"""供应商开票资料增加开票税率（百分比）。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_suppliers"
            ADD COLUMN IF NOT EXISTS "invoice_tax_rate" DECIMAL(5,2);
        COMMENT ON COLUMN "apps_master_data_suppliers"."invoice_tax_rate" IS '开票税率（百分比，如 13 表示 13%；空表示未设置）';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_suppliers"
            DROP COLUMN IF EXISTS "invoice_tax_rate";
    """
