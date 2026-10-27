"""
库位所属库区可空：对齐金蝶苍穹 bd_location 独立主数据（不强制挂仓库/库区）。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_storage_locations"
        ALTER COLUMN "storage_area_id" DROP NOT NULL;

        COMMENT ON COLUMN "apps_master_data_storage_locations"."storage_area_id"
            IS '所属库区ID（可选；不强制绑定仓库/库区）';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_master_data_storage_locations"
        SET "storage_area_id" = (
            SELECT sa."id" FROM "apps_master_data_storage_areas" sa
            WHERE sa."tenant_id" = "apps_master_data_storage_locations"."tenant_id"
              AND sa."deleted_at" IS NULL
            ORDER BY sa."id"
            LIMIT 1
        )
        WHERE "storage_area_id" IS NULL;

        ALTER TABLE "apps_master_data_storage_locations"
        ALTER COLUMN "storage_area_id" SET NOT NULL;

        COMMENT ON COLUMN "apps_master_data_storage_locations"."storage_area_id"
            IS '所属库区ID（外键）';
    """
