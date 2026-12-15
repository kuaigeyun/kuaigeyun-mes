"""好力 GO 工资基础架构宽表；结算行工龄奖/等级津贴；岗位补贴历史透视。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

_MIGRATE_ITEMS = ("岗位津贴", "高温补贴", "工龄奖", "等级津贴")


async def upgrade(db: BaseDBAsyncClient) -> str:
    items_sql = ", ".join(f"'{x}'" for x in _MIGRATE_ITEMS)
    return f"""
        CREATE TABLE IF NOT EXISTS "haoligo_salary_base_structures" (
            "id" SERIAL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL UNIQUE,
            "tenant_id" INT NOT NULL,
            "structure_code" VARCHAR(50) NOT NULL,
            "year_month" VARCHAR(7) NOT NULL,
            "employee_id" INT NOT NULL,
            "employee_code" VARCHAR(50),
            "employee_name" VARCHAR(100) NOT NULL,
            "workshop_name" VARCHAR(100),
            "post_allowance" NUMERIC(12,2) NOT NULL DEFAULT 0,
            "heat_subsidy" NUMERIC(12,2) NOT NULL DEFAULT 0,
            "seniority_bonus" NUMERIC(12,2) NOT NULL DEFAULT 0,
            "grade_allowance" NUMERIC(12,2) NOT NULL DEFAULT 0,
            "notes" TEXT,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "deleted_at" TIMESTAMPTZ
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "uidx_haoligo_sbs_tenant_month_emp"
            ON "haoligo_salary_base_structures" ("tenant_id", "year_month", "employee_id")
            WHERE "deleted_at" IS NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS "uidx_haoligo_sbs_code"
            ON "haoligo_salary_base_structures" ("tenant_id", "structure_code")
            WHERE "deleted_at" IS NULL;
        CREATE INDEX IF NOT EXISTS "idx_haoligo_sbs_tenant_month"
            ON "haoligo_salary_base_structures" ("tenant_id", "year_month");

        ALTER TABLE "apps_kuaioa_payroll_settlement_lines"
            ADD COLUMN IF NOT EXISTS "seniority_bonus" NUMERIC(12,2) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "grade_allowance" NUMERIC(12,2) NOT NULL DEFAULT 0;

        INSERT INTO "haoligo_salary_base_structures" (
            "uuid",
            "tenant_id",
            "structure_code",
            "year_month",
            "employee_id",
            "employee_code",
            "employee_name",
            "workshop_name",
            "post_allowance",
            "heat_subsidy",
            "seniority_bonus",
            "grade_allowance",
            "notes",
            "created_at",
            "updated_at"
        )
        SELECT
            gen_random_uuid()::text,
            ps."tenant_id",
            'SBS-MIG-' || ps."tenant_id" || '-' || ps."year_month" || '-' || ps."employee_id",
            ps."year_month",
            ps."employee_id",
            MAX(ps."employee_code"),
            MAX(ps."employee_name"),
            MAX(ps."workshop_name"),
            COALESCE(SUM(CASE WHEN ps."item_name" = '岗位津贴' THEN ps."amount" ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN ps."item_name" = '高温补贴' THEN ps."amount" ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN ps."item_name" = '工龄奖' THEN ps."amount" ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN ps."item_name" = '等级津贴' THEN ps."amount" ELSE 0 END), 0),
            NULL,
            NOW(),
            NOW()
        FROM "apps_kuaioa_post_subsidies" ps
        WHERE ps."deleted_at" IS NULL
          AND ps."item_name" IN ({items_sql})
        GROUP BY ps."tenant_id", ps."year_month", ps."employee_id";

        UPDATE "apps_kuaioa_post_subsidies"
        SET "deleted_at" = NOW()
        WHERE "deleted_at" IS NULL
          AND "item_name" IN ({items_sql});
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaioa_payroll_settlement_lines"
            DROP COLUMN IF EXISTS "grade_allowance",
            DROP COLUMN IF EXISTS "seniority_bonus";
        DROP TABLE IF EXISTS "haoligo_salary_base_structures" CASCADE;
    """
