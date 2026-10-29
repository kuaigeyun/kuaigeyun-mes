"""
库位可直挂仓库：warehouse_id 可空；已挂库区的行回填所属仓库。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_storage_locations"
        ADD COLUMN IF NOT EXISTS "warehouse_id" INT NULL
        REFERENCES "apps_master_data_warehouses" ("id") ON DELETE SET NULL;

        CREATE INDEX IF NOT EXISTS "idx_apps_master_data_storage_locations_warehouse_id"
        ON "apps_master_data_storage_locations" ("warehouse_id");

        COMMENT ON COLUMN "apps_master_data_storage_locations"."warehouse_id"
            IS '所属仓库ID（可选；挂库区时与库区仓库一致，未挂库区时可直挂仓库）';

        UPDATE "apps_master_data_storage_locations" AS sl
        SET "warehouse_id" = sa."warehouse_id"
        FROM "apps_master_data_storage_areas" AS sa
        WHERE sl."storage_area_id" = sa."id"
          AND sl."warehouse_id" IS NULL
          AND sa."warehouse_id" IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_apps_master_data_storage_locations_warehouse_id";
        ALTER TABLE "apps_master_data_storage_locations"
        DROP COLUMN IF EXISTS "warehouse_id";
    """
