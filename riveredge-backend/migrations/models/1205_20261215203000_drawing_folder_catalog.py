"""图纸仓库文件夹增加归属目录。

研发电子文档 / 研发结构文档共用工程图纸的文件夹树，用 catalog 区分各自的一级目录；
子级跟随根目录归属（创建时继承父级）。存量根目录默认 engineering（工程图纸域）。
"""

from tortoise import BaseDBAsyncClient


_T = "apps_master_data_drawing_folders"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
    ALTER TABLE {_T} ADD COLUMN IF NOT EXISTS catalog VARCHAR(20) NOT NULL DEFAULT 'engineering';
    COMMENT ON COLUMN {_T}.catalog IS '归属目录：engineering/product_spec/electronics/structure（子级跟随根目录）';
    CREATE INDEX IF NOT EXISTS idx_drawing_folders_catalog ON {_T} (tenant_id, catalog);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
    DROP INDEX IF EXISTS idx_drawing_folders_catalog;
    ALTER TABLE {_T} DROP COLUMN IF EXISTS catalog;
    """
