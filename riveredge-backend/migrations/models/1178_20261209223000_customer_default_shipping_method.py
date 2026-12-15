"""客户资料增加默认物流方式（数据字典 SHIPPING_METHOD）。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_customers"
        ADD COLUMN IF NOT EXISTS "default_shipping_method_code" VARCHAR(50);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_customers"
        DROP COLUMN IF EXISTS "default_shipping_method_code";
    """
