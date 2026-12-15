"""补齐设备巡检单行缺失的 line_no 列。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_equipment_route_patrol_lines"
        ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_equipment_route_patrol_lines"
        DROP COLUMN IF EXISTS "line_no";
    """
