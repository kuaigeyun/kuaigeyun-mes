"""好力 GO 海尔物联：批次上传尝试计数。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ADD COLUMN IF NOT EXISTS "upload_attempt_count" INT NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "last_upload_attempt_at" TIMESTAMPTZ;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            DROP COLUMN IF EXISTS "last_upload_attempt_at",
            DROP COLUMN IF EXISTS "upload_attempt_count";
    """