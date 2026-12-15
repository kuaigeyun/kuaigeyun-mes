"""登录页左栏同色渐变开关。默认开启，与原先四角暗影一致。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_left_gradient_enabled" BOOLEAN NOT NULL DEFAULT TRUE;
        COMMENT ON COLUMN "infra_platform_settings"."login_left_gradient_enabled" IS '登录页左栏是否在背景色上加同色渐变暗影';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_left_gradient_enabled";
    """
