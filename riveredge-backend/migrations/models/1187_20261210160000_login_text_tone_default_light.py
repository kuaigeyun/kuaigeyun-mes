"""登录页文字颜色默认改为浅色。

原先列默认是 auto，已有行也是这个缺省值。改为 light，并改列默认。
显式保存的 dark 不动。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings"
        ALTER COLUMN "login_text_tone" SET DEFAULT 'light';
        UPDATE "infra_platform_settings"
        SET "login_text_tone" = 'light'
        WHERE "login_text_tone" = 'auto';
        UPDATE "core_site_settings"
        SET "settings" = jsonb_set("settings"::jsonb, '{login_text_tone}', '"light"', false)
        WHERE "deleted_at" IS NULL
          AND jsonb_typeof("settings"::jsonb) = 'object'
          AND "settings"::jsonb ->> 'login_text_tone' = 'auto';
        COMMENT ON COLUMN "infra_platform_settings"."login_text_tone" IS '登录页左栏文字：light 浅色，dark 深色，auto 按背景判断';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "infra_platform_settings"
        ALTER COLUMN "login_text_tone" SET DEFAULT 'auto';
        COMMENT ON COLUMN "infra_platform_settings"."login_text_tone" IS '登录页左栏文字：auto 按背景判断，light 浅色，dark 深色';
    """
