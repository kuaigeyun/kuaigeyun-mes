"""采购订单头增加付款方式、结算方式、付款周期（天），对齐销售订单与供应商主数据。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_orders"
        ADD COLUMN IF NOT EXISTS "payment_method_code" VARCHAR(50);
        ALTER TABLE "apps_kuaizhizao_purchase_orders"
        ADD COLUMN IF NOT EXISTS "settlement_terms_code" VARCHAR(50);
        ALTER TABLE "apps_kuaizhizao_purchase_orders"
        ADD COLUMN IF NOT EXISTS "payment_terms_days" INT;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_orders"
        DROP COLUMN IF EXISTS "payment_method_code";
        ALTER TABLE "apps_kuaizhizao_purchase_orders"
        DROP COLUMN IF EXISTS "settlement_terms_code";
        ALTER TABLE "apps_kuaizhizao_purchase_orders"
        DROP COLUMN IF EXISTS "payment_terms_days";
    """
