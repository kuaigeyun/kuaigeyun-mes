"""
批号有效期回填（可重复执行）：物料已启用保质期、批号有生产日期且 expiry 为空时，
按 production_date + shelf_life_days 写入。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_master_data_material_batches" AS b
        SET "expiry_date" = b."production_date" + m."shelf_life_days"
        FROM "apps_master_data_materials" AS m
        WHERE b."material_id" = m."id"
          AND b."tenant_id" = m."tenant_id"
          AND b."deleted_at" IS NULL
          AND m."deleted_at" IS NULL
          AND b."expiry_date" IS NULL
          AND b."production_date" IS NOT NULL
          AND m."shelf_life_managed" = TRUE
          AND m."shelf_life_days" IS NOT NULL
          AND m."shelf_life_days" >= 1;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return "-- noop: material batch expiry backfill is irreversible"
