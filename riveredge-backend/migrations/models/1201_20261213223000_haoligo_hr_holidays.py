"""好力 GO 人事节假日独立表，并从主数据假期表一次性迁入未删除记录。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE TABLE IF NOT EXISTS "haoligo_hr_holidays" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL,
            "updated_at" TIMESTAMPTZ NOT NULL,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "deleted_at" TIMESTAMPTZ,
            "name" VARCHAR(200) NOT NULL,
            "holiday_date" DATE NOT NULL,
            "holiday_type" VARCHAR(50),
            "description" TEXT,
            "is_active" BOOL NOT NULL DEFAULT TRUE
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "uidx_haoligo_hr_holidays_uuid"
            ON "haoligo_hr_holidays" ("uuid");
        CREATE INDEX IF NOT EXISTS "idx_haoligo_hr_holidays_tenant_date"
            ON "haoligo_hr_holidays" ("tenant_id", "holiday_date");
        CREATE INDEX IF NOT EXISTS "idx_haoligo_hr_holidays_tenant_type"
            ON "haoligo_hr_holidays" ("tenant_id", "holiday_type");
        CREATE UNIQUE INDEX IF NOT EXISTS "uidx_haoligo_hr_holidays_tenant_date_alive"
            ON "haoligo_hr_holidays" ("tenant_id", "holiday_date")
            WHERE "deleted_at" IS NULL;

        INSERT INTO "haoligo_hr_holidays" (
            "uuid", "tenant_id", "created_at", "updated_at",
            "created_by", "created_by_name", "updated_by", "updated_by_name",
            "deleted_at", "name", "holiday_date", "holiday_type", "description", "is_active"
        )
        SELECT
            src."uuid", src."tenant_id", src."created_at", src."updated_at",
            src."created_by", src."created_by_name", src."updated_by", src."updated_by_name",
            NULL, src."name", src."holiday_date", src."holiday_type", src."description", src."is_active"
        FROM (
            SELECT DISTINCT ON ("tenant_id", "holiday_date") *
            FROM "apps_master_data_holidays"
            WHERE "deleted_at" IS NULL
            ORDER BY "tenant_id", "holiday_date", "id"
        ) src
        WHERE NOT EXISTS (
            SELECT 1 FROM "haoligo_hr_holidays" h
            WHERE h."tenant_id" = src."tenant_id"
              AND h."holiday_date" = src."holiday_date"
              AND h."deleted_at" IS NULL
        );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP TABLE IF EXISTS "haoligo_hr_holidays";
    """
