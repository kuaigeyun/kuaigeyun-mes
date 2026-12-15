from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ADD COLUMN IF NOT EXISTS "series_code" VARCHAR(64),
            ADD COLUMN IF NOT EXISTS "series_name" VARCHAR(200);

        UPDATE "haoligo_haier_iot_upload_batch" AS b
        SET
            "series_code" = s."series_code",
            "series_name" = s."series_name"
        FROM "haoligo_haier_iot_product_series" AS s
        WHERE b."series_id" = s."id"
          AND b."tenant_id" = s."tenant_id"
          AND (b."series_code" IS NULL OR b."series_name" IS NULL);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            DROP COLUMN IF EXISTS "series_name",
            DROP COLUMN IF EXISTS "series_code";
    """