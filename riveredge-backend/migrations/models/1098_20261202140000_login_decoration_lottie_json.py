"""登录页自定义动画装饰 Lottie JSON（URL 或文件 UUID）。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_decoration_lottie_json" VARCHAR(500);
        COMMENT ON COLUMN "infra_platform_settings"."login_decoration_lottie_json" IS '登录页动画装饰 Lottie JSON（URL 或文件 UUID）';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_decoration_lottie_json";
    """