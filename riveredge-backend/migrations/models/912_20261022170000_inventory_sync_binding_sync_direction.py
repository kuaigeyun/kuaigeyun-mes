"""即时库存同步绑定补 sync_direction（旧库 CREATE IF NOT EXISTS 未带上该列）。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        DO $$
        BEGIN
            IF to_regclass('public.apps_kuaizhizao_inventory_sync_binding') IS NOT NULL THEN
                ALTER TABLE "apps_kuaizhizao_inventory_sync_binding"
                    ADD COLUMN IF NOT EXISTS "sync_direction" VARCHAR(20) NOT NULL DEFAULT 'pull';
                COMMENT ON COLUMN "apps_kuaizhizao_inventory_sync_binding"."sync_direction"
                    IS 'pull | push | bidirectional';
            END IF;
        END $$;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_inventory_sync_binding"
            DROP COLUMN IF EXISTS "sync_direction";
    """
