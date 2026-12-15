"""上传批次：本批班次与休息日覆写。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ADD COLUMN IF NOT EXISTS "schedule_shift_start" VARCHAR(8);
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ADD COLUMN IF NOT EXISTS "schedule_shift_end" VARCHAR(8);
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ADD COLUMN IF NOT EXISTS "schedule_break_start" VARCHAR(8);
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ADD COLUMN IF NOT EXISTS "schedule_break_end" VARCHAR(8);
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ADD COLUMN IF NOT EXISTS "schedule_non_work_dates" JSONB NOT NULL DEFAULT '[]';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch" DROP COLUMN IF EXISTS "schedule_shift_start";
        ALTER TABLE "haoligo_haier_iot_upload_batch" DROP COLUMN IF EXISTS "schedule_shift_end";
        ALTER TABLE "haoligo_haier_iot_upload_batch" DROP COLUMN IF EXISTS "schedule_break_start";
        ALTER TABLE "haoligo_haier_iot_upload_batch" DROP COLUMN IF EXISTS "schedule_break_end";
        ALTER TABLE "haoligo_haier_iot_upload_batch" DROP COLUMN IF EXISTS "schedule_non_work_dates";
    """