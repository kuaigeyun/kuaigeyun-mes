from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_log"
            ADD COLUMN IF NOT EXISTS "response_summary" VARCHAR(240);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_log"
            DROP COLUMN IF EXISTS "response_summary";
    """