"""登录页左栏文字深浅：auto / light / dark。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_text_tone" VARCHAR(16) NOT NULL DEFAULT 'auto';
        COMMENT ON COLUMN "infra_platform_settings"."login_text_tone" IS '登录页左栏文字：auto 按背景判断，light 浅色，dark 深色';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_text_tone";
    """
