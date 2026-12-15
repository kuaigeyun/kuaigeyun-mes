"""快数采设备增加图片字段。

设备连接页给设备配一张图片（文件管理 UUID），大屏左侧控制器卡片与大屏物料显示该图。
"""

from tortoise import BaseDBAsyncClient


_T = "apps_kuaiiot_devices"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
    ALTER TABLE {_T} ADD COLUMN IF NOT EXISTS image VARCHAR(500) NULL;
    COMMENT ON COLUMN {_T}.image IS '设备图片（文件管理 UUID）';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
    ALTER TABLE {_T} DROP COLUMN IF EXISTS image;
    """
