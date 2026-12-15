"""工厂日历：休息开始与结束时刻。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_factory_calendar"
            ADD COLUMN IF NOT EXISTS "break_start" VARCHAR(8);
        ALTER TABLE "haoligo_haier_iot_factory_calendar"
            ADD COLUMN IF NOT EXISTS "break_end" VARCHAR(8);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_factory_calendar" DROP COLUMN IF EXISTS "break_start";
        ALTER TABLE "haoligo_haier_iot_factory_calendar" DROP COLUMN IF EXISTS "break_end";
    """