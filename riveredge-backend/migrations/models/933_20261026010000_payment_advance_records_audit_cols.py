"""垫付台账表补齐 BaseModel 审计列（created_by/updated_by 等）。

930 建表时漏列；ORM 继承 BaseModel 写入时 PostgreSQL 报 updated_by 不存在。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_payment_advance_records"
            ADD COLUMN IF NOT EXISTS "created_by" INT;
        ALTER TABLE "apps_kuaicaiwu_payment_advance_records"
            ADD COLUMN IF NOT EXISTS "created_by_name" VARCHAR(100);
        ALTER TABLE "apps_kuaicaiwu_payment_advance_records"
            ADD COLUMN IF NOT EXISTS "updated_by" INT;
        ALTER TABLE "apps_kuaicaiwu_payment_advance_records"
            ADD COLUMN IF NOT EXISTS "updated_by_name" VARCHAR(100);
        COMMENT ON COLUMN "apps_kuaicaiwu_payment_advance_records"."created_by" IS '创建人ID';
        COMMENT ON COLUMN "apps_kuaicaiwu_payment_advance_records"."created_by_name" IS '创建人姓名';
        COMMENT ON COLUMN "apps_kuaicaiwu_payment_advance_records"."updated_by" IS '更新人ID';
        COMMENT ON COLUMN "apps_kuaicaiwu_payment_advance_records"."updated_by_name" IS '更新人姓名';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_payment_advance_records"
            DROP COLUMN IF EXISTS "updated_by_name";
        ALTER TABLE "apps_kuaicaiwu_payment_advance_records"
            DROP COLUMN IF EXISTS "updated_by";
        ALTER TABLE "apps_kuaicaiwu_payment_advance_records"
            DROP COLUMN IF EXISTS "created_by_name";
        ALTER TABLE "apps_kuaicaiwu_payment_advance_records"
            DROP COLUMN IF EXISTS "created_by";
    """
