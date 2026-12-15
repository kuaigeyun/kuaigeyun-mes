"""工程图纸行烙印归属目录。

研发电子文档 / 研发结构文档 / 工程图纸完全隔离：图纸行写入时按所在文件夹（或当前页面）
烙印 catalog，所有读路径按 catalog 硬过滤，不再依赖类型集合推导。
存量回填：有文件夹的跟随文件夹归属；未挂文件夹的按类型归入电子/结构，其余工程。
"""

from tortoise import BaseDBAsyncClient


_T = "apps_master_data_engineering_drawings"

_ELECTRONIC_TYPES = "('part_spec','software_spec','schematic','layout','gerber','panelization','material_review','test_report')"
_STRUCTURE_TYPES = "('drawing_3d','drawing_cad','drawing_pdf','mold_dfm','mold_drawing','mold_acceptance','mold_repair','reliability_report')"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
    ALTER TABLE {_T} ADD COLUMN IF NOT EXISTS catalog VARCHAR(20) NOT NULL DEFAULT 'engineering';
    COMMENT ON COLUMN {_T}.catalog IS '归属目录：engineering/product_spec/electronics/structure（写入时按文件夹烙印）';
    CREATE INDEX IF NOT EXISTS idx_engineering_drawings_catalog ON {_T} (tenant_id, catalog);
    UPDATE {_T} d SET catalog = f.catalog FROM apps_master_data_drawing_folders f WHERE d.folder_id = f.id;
    UPDATE {_T} SET catalog = 'electronics' WHERE folder_id IS NULL AND drawing_type IN {_ELECTRONIC_TYPES};
    UPDATE {_T} SET catalog = 'structure' WHERE folder_id IS NULL AND drawing_type IN {_STRUCTURE_TYPES};
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
    DROP INDEX IF EXISTS idx_engineering_drawings_catalog;
    ALTER TABLE {_T} DROP COLUMN IF EXISTS catalog;
    """
