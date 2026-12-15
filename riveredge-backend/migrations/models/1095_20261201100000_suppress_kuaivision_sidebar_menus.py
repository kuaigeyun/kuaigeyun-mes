"""快视觉已并入快物联：停用 core_menus 中快视觉整棵侧栏残留。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE core_menus AS m
           SET is_active = FALSE,
               updated_at = NOW()
          FROM core_applications AS a
         WHERE m.tenant_id = a.tenant_id
           AND m.application_uuid = a.uuid
           AND a.code = 'kuaivision'
           AND a.deleted_at IS NULL
           AND m.deleted_at IS NULL
           AND m.is_active = TRUE;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        SELECT 1;
    """