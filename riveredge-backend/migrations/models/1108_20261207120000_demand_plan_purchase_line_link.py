"""计划生产下推采购申请：申请行记下计划明细。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_requisition_items"
        ADD COLUMN IF NOT EXISTS "demand_item_id" INT;
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_requisition_items"."demand_item_id"
        IS '来源计划生产明细ID';
        CREATE INDEX IF NOT EXISTS "idx_pr_item_demand_item"
        ON "apps_kuaizhizao_purchase_requisition_items" ("tenant_id", "demand_item_id");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_pr_item_demand_item";
        ALTER TABLE "apps_kuaizhizao_purchase_requisition_items"
        DROP COLUMN IF EXISTS "demand_item_id";
    """
