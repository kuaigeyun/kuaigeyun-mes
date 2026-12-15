"""好力 GO 工资基础架构增加夜班补贴列，并从历史岗位补贴行回填。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_salary_base_structures"
            ADD COLUMN IF NOT EXISTS "night_subsidy" NUMERIC(12,2) NOT NULL DEFAULT 0;

        UPDATE "haoligo_salary_base_structures" AS s
        SET "night_subsidy" = COALESCE(src.night_amt, 0)
        FROM (
            SELECT
                ps."tenant_id",
                ps."year_month",
                ps."employee_id",
                SUM(ps."amount") AS night_amt
            FROM "apps_kuaioa_post_subsidies" AS ps
            WHERE ps."deleted_at" IS NULL
              AND ps."item_name" = '夜班补贴'
            GROUP BY ps."tenant_id", ps."year_month", ps."employee_id"
        ) AS src
        WHERE s."deleted_at" IS NULL
          AND s."tenant_id" = src."tenant_id"
          AND s."year_month" = src."year_month"
          AND s."employee_id" = src."employee_id";
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_salary_base_structures"
            DROP COLUMN IF EXISTS "night_subsidy";
    """
