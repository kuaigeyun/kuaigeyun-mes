"""补齐角色-权限 / 用户-角色关联表的索引。

RolePermission / UserRole 模型早已声明 role_id、permission_id、user_id 索引，
但建表迁移从未创建：数据库里两张表除主键外没有任何索引，按角色取权限只能全表扫描
（联调库 core_role_permissions 累计全表扫描 271 万次、读 2140 亿行，是全库最大的扫描热点）。

只建普通索引；模型声明的 (role_id, permission_id) / (user_id, role_id) 唯一约束
涉及存量重复数据核查，不放进本次性能修复。
"""

from tortoise import BaseDBAsyncClient


RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE INDEX IF NOT EXISTS "idx_core_role_permissions_role_id"
            ON "core_role_permissions" ("role_id");
        CREATE INDEX IF NOT EXISTS "idx_core_role_permissions_permission_id"
            ON "core_role_permissions" ("permission_id");
        CREATE INDEX IF NOT EXISTS "idx_core_user_roles_user_id"
            ON "core_user_roles" ("user_id");
        CREATE INDEX IF NOT EXISTS "idx_core_user_roles_role_id"
            ON "core_user_roles" ("role_id");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_core_user_roles_role_id";
        DROP INDEX IF EXISTS "idx_core_user_roles_user_id";
        DROP INDEX IF EXISTS "idx_core_role_permissions_permission_id";
        DROP INDEX IF EXISTS "idx_core_role_permissions_role_id";
    """
