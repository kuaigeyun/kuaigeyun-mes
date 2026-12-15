"""
行业应用编码规范化：spoke-wheel → ind-spoke-wheel。

同步应用注册、权限码、菜单 path；新旧并存时合并安装态。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

_NEW_CODE = "ind-spoke-wheel"
_OLD_CODE = "spoke-wheel"
_ENTRY = "../apps/ind-spoke-wheel/index.tsx"
_ROUTE = "/apps/ind-spoke-wheel"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        UPDATE core_applications AS newer
        SET
            is_installed = (newer.is_installed OR older.is_installed),
            is_active = CASE
                WHEN newer.is_installed THEN newer.is_active
                WHEN older.is_installed THEN older.is_active
                ELSE newer.is_active
            END,
            entry_point = COALESCE(NULLIF(newer.entry_point, ''), '{_ENTRY}'),
            route_path = COALESCE(NULLIF(newer.route_path, ''), '{_ROUTE}'),
            updated_at = NOW()
        FROM core_applications AS older
        WHERE newer.code = '{_NEW_CODE}'
          AND older.code = '{_OLD_CODE}'
          AND newer.tenant_id = older.tenant_id
          AND newer.deleted_at IS NULL
          AND older.deleted_at IS NULL;

        UPDATE core_applications AS old_row
        SET deleted_at = NOW(), updated_at = NOW()
        WHERE old_row.code = '{_OLD_CODE}'
          AND old_row.deleted_at IS NULL
          AND EXISTS (
            SELECT 1 FROM core_applications AS newer
            WHERE newer.tenant_id = old_row.tenant_id
              AND newer.code = '{_NEW_CODE}'
              AND newer.deleted_at IS NULL
          );

        UPDATE core_applications
        SET
            code = '{_NEW_CODE}',
            entry_point = '{_ENTRY}',
            route_path = '{_ROUTE}',
            updated_at = NOW()
        WHERE code = '{_OLD_CODE}'
          AND deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM core_applications AS newer
            WHERE newer.tenant_id = core_applications.tenant_id
              AND newer.code = '{_NEW_CODE}'
              AND newer.deleted_at IS NULL
          );

        UPDATE core_permissions
        SET
            code = REPLACE(code, '{_OLD_CODE}:', '{_NEW_CODE}:'),
            resource = REPLACE(resource, '{_OLD_CODE}:', '{_NEW_CODE}:'),
            description = REPLACE(COALESCE(description, ''), '{_OLD_CODE}:', '{_NEW_CODE}:'),
            source_app = CASE WHEN source_app = '{_OLD_CODE}' THEN '{_NEW_CODE}' ELSE source_app END,
            updated_at = NOW()
        WHERE deleted_at IS NULL
          AND code LIKE '{_OLD_CODE}:%';

        UPDATE core_menus
        SET
            path = REPLACE(path, '/apps/{_OLD_CODE}', '/apps/{_NEW_CODE}'),
            permission_code = REPLACE(permission_code, '{_OLD_CODE}:', '{_NEW_CODE}:'),
            updated_at = NOW()
        WHERE deleted_at IS NULL
          AND (
            path LIKE '/apps/{_OLD_CODE}%'
            OR permission_code LIKE '{_OLD_CODE}:%'
          );

        UPDATE core_role_permissions AS rp
        SET permission_id = newer.id, updated_at = NOW()
        FROM core_permissions AS old
        JOIN core_permissions AS newer
          ON newer.tenant_id = old.tenant_id
         AND newer.code = REPLACE(old.code, '{_OLD_CODE}:', '{_NEW_CODE}:')
         AND newer.deleted_at IS NULL
        WHERE rp.permission_id = old.id
          AND old.deleted_at IS NULL
          AND old.code LIKE '{_OLD_CODE}:%';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return ""