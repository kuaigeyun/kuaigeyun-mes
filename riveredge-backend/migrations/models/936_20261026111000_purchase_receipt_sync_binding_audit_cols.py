"""采购入库出站绑定表补齐 BaseModel 审计列。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        DO $$
        BEGIN
            IF to_regclass('public.apps_kuaizhizao_purchase_receipt_sync_binding') IS NOT NULL THEN
                ALTER TABLE "apps_kuaizhizao_purchase_receipt_sync_binding"
                    ADD COLUMN IF NOT EXISTS "created_by" INT,
                    ADD COLUMN IF NOT EXISTS "created_by_name" VARCHAR(100),
                    ADD COLUMN IF NOT EXISTS "updated_by" INT,
                    ADD COLUMN IF NOT EXISTS "updated_by_name" VARCHAR(100);
            END IF;
        END $$;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_receipt_sync_binding"
            DROP COLUMN IF EXISTS "created_by",
            DROP COLUMN IF EXISTS "created_by_name",
            DROP COLUMN IF EXISTS "updated_by",
            DROP COLUMN IF EXISTS "updated_by_name";
    """
