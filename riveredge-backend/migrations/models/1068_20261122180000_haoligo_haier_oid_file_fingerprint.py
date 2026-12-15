from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ADD COLUMN IF NOT EXISTS "oid_file_fingerprint" VARCHAR(64);

        CREATE INDEX IF NOT EXISTS "idx_haoligo_haier_iot_batch_oid_fp"
            ON "haoligo_haier_iot_upload_batch" ("tenant_id", "oid_file_fingerprint")
            WHERE "deleted_at" IS NULL AND "oid_file_fingerprint" IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_haoligo_haier_iot_batch_oid_fp";
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            DROP COLUMN IF EXISTS "oid_file_fingerprint";
    """