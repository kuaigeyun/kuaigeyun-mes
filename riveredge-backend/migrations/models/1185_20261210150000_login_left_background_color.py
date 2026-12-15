"""登录页左栏背景色。空值表示左栏仍用主题色。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_left_background_color" VARCHAR(20);
        COMMENT ON COLUMN "infra_platform_settings"."login_left_background_color" IS '登录页左栏背景色；空则左栏使用主题色';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_left_background_color";
    """
