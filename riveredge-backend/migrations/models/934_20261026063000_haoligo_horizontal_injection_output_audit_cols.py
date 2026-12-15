"""
卧式注塑机产出单补齐 BaseModel 审计字段

迁移 913 建表时漏 created_by / created_by_name / updated_by / updated_by_name，
列表 SELECT 会报 column "updated_by_name" does not exist。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

_TABLE = "haoligo_horizontal_injection_output"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE "{_TABLE}"
            ADD COLUMN IF NOT EXISTS "created_by" INT,
            ADD COLUMN IF NOT EXISTS "created_by_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "updated_by" INT,
            ADD COLUMN IF NOT EXISTS "updated_by_name" VARCHAR(100);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE "{_TABLE}"
            DROP COLUMN IF EXISTS "updated_by_name",
            DROP COLUMN IF EXISTS "updated_by",
            DROP COLUMN IF EXISTS "created_by_name",
            DROP COLUMN IF EXISTS "created_by";
    """
