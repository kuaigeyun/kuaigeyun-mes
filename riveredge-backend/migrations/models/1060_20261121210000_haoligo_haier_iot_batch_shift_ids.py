"""好力 GO 海尔物联：批次多班次勾选。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
        ADD COLUMN IF NOT EXISTS "schedule_shift_ids" JSONB NOT NULL DEFAULT '[]';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
        DROP COLUMN IF EXISTS "schedule_shift_ids";
    """