"""不合格品记录增加制单日期，存量按创建时间换到站点日历日。"""

from tortoise import BaseDBAsyncClient

from core.utils.timezone_utils import site_timezone_name


def _site_tz_sql() -> str:
    name = site_timezone_name().replace("'", "")
    if not name:
        raise RuntimeError("infra_settings.TIMEZONE 未配置")
    return name


async def upgrade(db: BaseDBAsyncClient) -> str:
    tz = _site_tz_sql()
    return f"""
        ALTER TABLE "apps_kuaizhizao_defect_records"
            ADD COLUMN IF NOT EXISTS "document_date" DATE NULL;
        UPDATE "apps_kuaizhizao_defect_records"
        SET "document_date" = ("created_at" AT TIME ZONE '{tz}')::date
        WHERE "document_date" IS NULL AND "created_at" IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_defect_records"
            DROP COLUMN IF EXISTS "document_date";
    """
