"""
订单评审：发起部门快照（评审发起人沿用 salesman_id/name）。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_reviews"
            ADD COLUMN IF NOT EXISTS "department_id" INT;
        ALTER TABLE "apps_kuaizhizao_sales_reviews"
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200);
        COMMENT ON COLUMN "apps_kuaizhizao_sales_reviews"."department_id" IS '发起部门ID';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_reviews"."department_name" IS '发起部门名称快照';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_reviews"
            DROP COLUMN IF EXISTS "department_name";
        ALTER TABLE "apps_kuaizhizao_sales_reviews"
            DROP COLUMN IF EXISTS "department_id";
    """