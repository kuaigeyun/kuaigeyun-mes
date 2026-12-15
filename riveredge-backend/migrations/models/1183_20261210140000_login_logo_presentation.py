"""登录页 Logo 圆形背景与显示比例。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_logo_show_background" BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_logo_aspect" VARCHAR(16) NOT NULL DEFAULT 'square';
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_logo_height" INT NOT NULL DEFAULT 48;
        ALTER TABLE "infra_platform_settings"
        ADD COLUMN IF NOT EXISTS "login_content_width" INT NOT NULL DEFAULT 400;
        COMMENT ON COLUMN "infra_platform_settings"."login_logo_show_background" IS '登录页 Logo 是否显示圆形背景';
        COMMENT ON COLUMN "infra_platform_settings"."login_logo_aspect" IS '登录页 Logo 显示比例：original 原始比例，square 为 1:1';
        COMMENT ON COLUMN "infra_platform_settings"."login_logo_height" IS '登录页 Logo 高度（像素），宽度按比例锁定';
        COMMENT ON COLUMN "infra_platform_settings"."login_content_width" IS '登录页内容容器宽度（像素），范围 240 到 720';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_content_width";
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_logo_height";
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_logo_aspect";
        ALTER TABLE "infra_platform_settings" DROP COLUMN IF EXISTS "login_logo_show_background";
    """
