"""工资结算行增加日常/周末/法定加班工时快照（明细公式展示）。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaioa_payroll_settlement_lines"
            ADD COLUMN IF NOT EXISTS "daily_ot_hours" DECIMAL(10,2) NULL;
        ALTER TABLE "apps_kuaioa_payroll_settlement_lines"
            ADD COLUMN IF NOT EXISTS "weekend_ot_hours" DECIMAL(10,2) NULL;
        ALTER TABLE "apps_kuaioa_payroll_settlement_lines"
            ADD COLUMN IF NOT EXISTS "legal_ot_hours" DECIMAL(10,2) NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaioa_payroll_settlement_lines" DROP COLUMN IF EXISTS "daily_ot_hours";
        ALTER TABLE "apps_kuaioa_payroll_settlement_lines" DROP COLUMN IF EXISTS "weekend_ot_hours";
        ALTER TABLE "apps_kuaioa_payroll_settlement_lines" DROP COLUMN IF EXISTS "legal_ot_hours";
    """
