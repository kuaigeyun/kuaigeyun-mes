from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_series_test_item"
        ADD COLUMN IF NOT EXISTS "optimal_value" VARCHAR(200);

        UPDATE "haoligo_haier_iot_series_test_item"
        SET "optimal_value" = "standard"
        WHERE "deleted_at" IS NULL
          AND ("optimal_value" IS NULL OR TRIM("optimal_value") = '')
          AND "standard" ~ '^\\s*[0-9.]+\\s*-\\s*[0-9.]+\\s*$';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_series_test_item"
        DROP COLUMN IF EXISTS "optimal_value";
    """