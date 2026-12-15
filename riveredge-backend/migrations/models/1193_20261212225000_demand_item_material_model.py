"""计划生产明细保存物料型号。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_demand_items"
            ADD COLUMN IF NOT EXISTS "material_model" VARCHAR(200);
        COMMENT ON COLUMN "apps_kuaizhizao_demand_items"."material_model" IS '物料型号';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_demand_items"
            DROP COLUMN IF EXISTS "material_model";
    """
