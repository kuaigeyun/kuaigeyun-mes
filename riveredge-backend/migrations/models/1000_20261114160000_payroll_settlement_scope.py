"""工资结算头表增加 settlement_scope（好力 GO 四入口分单）。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaioa_payroll_settlements"
            ADD COLUMN IF NOT EXISTS "settlement_scope" VARCHAR(32) NULL;
        CREATE INDEX IF NOT EXISTS "idx_kuaioa_payroll_settlements_scope"
            ON "apps_kuaioa_payroll_settlements" (
                "tenant_id", "year_month", "workshop_name", "settlement_scope"
            );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_kuaioa_payroll_settlements_scope";
        ALTER TABLE "apps_kuaioa_payroll_settlements"
            DROP COLUMN IF EXISTS "settlement_scope";
    """
