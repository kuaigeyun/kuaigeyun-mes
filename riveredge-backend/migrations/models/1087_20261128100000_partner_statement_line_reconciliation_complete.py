"""往来对账单明细行：是否结束本行对账（不再纳入后续对账）。"""

from tortoise import BaseDBAsyncClient


RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_partner_statement_lines"
            ADD COLUMN IF NOT EXISTS "reconciliation_complete" BOOL NOT NULL DEFAULT false;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_partner_statement_lines"
            DROP COLUMN IF EXISTS "reconciliation_complete";
    """