"""库位苍穹仓位号（回写 location_number 用，与本地唯一 code 可分离）。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_storage_locations"
        ADD COLUMN IF NOT EXISTS "source_location_code" VARCHAR(50) NULL;

        COMMENT ON COLUMN "apps_master_data_storage_locations"."source_location_code"
            IS '苍穹仓位号 location_number；本地 code 为多仓拆分编码时回写仍用此字段';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_storage_locations"
        DROP COLUMN IF EXISTS "source_location_code";
    """
