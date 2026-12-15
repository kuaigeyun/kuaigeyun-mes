"""计划生产明细记下销售预测行。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_demand_items"
        ADD COLUMN IF NOT EXISTS "source_item_id" INT;
        COMMENT ON COLUMN "apps_kuaizhizao_demand_items"."source_item_id"
        IS '来源销售预测明细ID';
        CREATE INDEX IF NOT EXISTS "idx_demand_item_source_item"
        ON "apps_kuaizhizao_demand_items" ("tenant_id", "source_item_id");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_demand_item_source_item";
        ALTER TABLE "apps_kuaizhizao_demand_items"
        DROP COLUMN IF EXISTS "source_item_id";
    """
