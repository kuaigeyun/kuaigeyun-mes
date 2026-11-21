"""好力 GO 海尔物联：补齐 BaseModel 审计列 created_by / updated_by。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

_TABLES = (
    "haoligo_haier_iot_api_config",
    "haoligo_haier_iot_factory_calendar",
    "haoligo_haier_iot_product_series",
    "haoligo_haier_iot_series_test_item",
    "haoligo_haier_iot_upload_batch",
    "haoligo_haier_iot_upload_line",
    "haoligo_haier_iot_upload_line_test",
    "haoligo_haier_iot_upload_log",
)


def _alter_add_audit(table: str) -> str:
    return f"""
        ALTER TABLE "{table}"
            ADD COLUMN IF NOT EXISTS "created_by" INT,
            ADD COLUMN IF NOT EXISTS "created_by_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "updated_by" INT,
            ADD COLUMN IF NOT EXISTS "updated_by_name" VARCHAR(100);
    """


def _alter_drop_audit(table: str) -> str:
    return f"""
        ALTER TABLE "{table}"
            DROP COLUMN IF EXISTS "updated_by_name",
            DROP COLUMN IF EXISTS "updated_by",
            DROP COLUMN IF EXISTS "created_by_name",
            DROP COLUMN IF EXISTS "created_by";
    """


async def upgrade(db: BaseDBAsyncClient) -> str:
    return "".join(_alter_add_audit(t) for t in _TABLES)


async def downgrade(db: BaseDBAsyncClient) -> str:
    return "".join(_alter_drop_audit(t) for t in _TABLES)