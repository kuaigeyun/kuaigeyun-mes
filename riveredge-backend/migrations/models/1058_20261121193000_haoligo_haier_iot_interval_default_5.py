"""上传批次检测间隔默认 5 秒（替代历史 60 秒默认）。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "haoligo_haier_iot_upload_batch"
            SET "interval_seconds" = 5
            WHERE "interval_seconds" = 60;
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ALTER COLUMN "interval_seconds" SET DEFAULT 5;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
            ALTER COLUMN "interval_seconds" SET DEFAULT 60;
    """