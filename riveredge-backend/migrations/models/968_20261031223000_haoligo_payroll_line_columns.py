"""好力 GO：工资基础架构节假日列；结算行绩效奖金、节假日补贴。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_salary_base_structures"
            ADD COLUMN IF NOT EXISTS "holiday_allowance" NUMERIC(12,2) NOT NULL DEFAULT 0;

        ALTER TABLE "apps_kuaioa_payroll_settlement_lines"
            ADD COLUMN IF NOT EXISTS "performance_bonus" NUMERIC(12,2) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "holiday_allowance" NUMERIC(12,2) NOT NULL DEFAULT 0;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaioa_payroll_settlement_lines"
            DROP COLUMN IF EXISTS "holiday_allowance",
            DROP COLUMN IF EXISTS "performance_bonus";
        ALTER TABLE "haoligo_salary_base_structures"
            DROP COLUMN IF EXISTS "holiday_allowance";
    """
