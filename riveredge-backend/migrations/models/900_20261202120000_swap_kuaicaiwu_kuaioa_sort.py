"""
应用中心专业 Tab：轻财务与轻办公 sort_order 对调。

与 pro_app_catalog.PRO_APP_SORT_ORDER 一致（快交付后：轻财务 310、轻办公 315）。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

_SWAPPED = {
    "kuaicaiwu": 310,
    "kuaioa": 315,
}


async def upgrade(db: BaseDBAsyncClient) -> str:
    statements = [
        f"UPDATE core_applications SET sort_order = {so}, is_custom_sort = FALSE, updated_at = NOW() "
        f"WHERE code = '{code}' AND deleted_at IS NULL AND COALESCE(sort_order, 0) <> {so};"
        for code, so in _SWAPPED.items()
    ]
    return "\n".join(statements)


async def downgrade(db: BaseDBAsyncClient) -> str:
    reverse = {
        "kuaicaiwu": 315,
        "kuaioa": 310,
    }
    statements = [
        f"UPDATE core_applications SET sort_order = {so}, is_custom_sort = FALSE, updated_at = NOW() "
        f"WHERE code = '{code}' AND deleted_at IS NULL;"
        for code, so in reverse.items()
    ]
    return "\n".join(statements)