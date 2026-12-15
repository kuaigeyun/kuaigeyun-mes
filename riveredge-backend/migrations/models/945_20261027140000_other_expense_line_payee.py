"""
其他费用支出明细：员工垫付领款人字段。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_other_expense_lines"
            ADD COLUMN IF NOT EXISTS "payee_id" INT,
            ADD COLUMN IF NOT EXISTS "payee_name" VARCHAR(100);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_other_expense_lines"
            DROP COLUMN IF EXISTS "payee_name",
            DROP COLUMN IF EXISTS "payee_id";
    """
