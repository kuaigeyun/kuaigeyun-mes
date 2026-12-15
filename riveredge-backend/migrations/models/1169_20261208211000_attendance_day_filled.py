"""月度考勤日格：用户点击保存本日后标记 filled。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaioa_attendance_days"
        ADD COLUMN IF NOT EXISTS "filled" BOOLEAN NOT NULL DEFAULT FALSE;
        COMMENT ON COLUMN "apps_kuaioa_attendance_days"."filled" IS '用户已保存本日工时';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaioa_attendance_days" DROP COLUMN IF EXISTS "filled";
    """
