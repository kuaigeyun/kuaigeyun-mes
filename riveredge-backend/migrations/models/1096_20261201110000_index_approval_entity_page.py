"""Index live approval instances by tenant and business document identity."""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE INDEX IF NOT EXISTS idx_approval_live_entity_page
        ON core_approval_instances
        (tenant_id, (data->>'entity_type'), (CAST((data->>'entity_id') AS TEXT)))
        WHERE deleted_at IS NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return "DROP INDEX IF EXISTS idx_approval_live_entity_page;"
