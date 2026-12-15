"""销售预测增加客户。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_forecasts"
        ADD COLUMN IF NOT EXISTS "customer_id" INT;
        ALTER TABLE "apps_kuaizhizao_sales_forecasts"
        ADD COLUMN IF NOT EXISTS "customer_name" VARCHAR(200);
        COMMENT ON COLUMN "apps_kuaizhizao_sales_forecasts"."customer_id" IS '客户ID';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_forecasts"."customer_name" IS '客户名称';
        CREATE INDEX IF NOT EXISTS "idx_sales_forecast_customer"
        ON "apps_kuaizhizao_sales_forecasts" ("tenant_id", "customer_id");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_sales_forecast_customer";
        ALTER TABLE "apps_kuaizhizao_sales_forecasts"
        DROP COLUMN IF EXISTS "customer_name";
        ALTER TABLE "apps_kuaizhizao_sales_forecasts"
        DROP COLUMN IF EXISTS "customer_id";
    """
