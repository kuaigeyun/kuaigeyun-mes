"""登录页左栏：动画装饰与装饰线条独立开关。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_decoration_lottie_enabled" BOOL NOT NULL DEFAULT TRUE;
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_background_lines_enabled" BOOL NOT NULL DEFAULT TRUE;
        COMMENT ON COLUMN "infra_platform_settings"."login_decoration_lottie_enabled" IS '是否启用登录页默认动画装饰（未上传装饰图时）';
        COMMENT ON COLUMN "infra_platform_settings"."login_background_lines_enabled" IS '是否启用登录页背景装饰线条动画';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_background_lines_enabled";
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_decoration_lottie_enabled";
    """