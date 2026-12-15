"""物料基本信息字段位置（每租户一条）。

决定规格、型号、重量、条码等字段显示在新建/编辑表单外面，还是收进查看更多。
分组、主编号、名称、基础单位不进这张表，固定在外面。
"""

from tortoise import BaseDBAsyncClient


_T = "apps_master_data_material_form_field_layouts"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        CREATE TABLE IF NOT EXISTS "{_T}" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "layout" JSONB NOT NULL DEFAULT '{{}}',
            "deleted_at" TIMESTAMPTZ
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "uidx_material_form_field_layout_tenant"
            ON "{_T}" ("tenant_id")
            WHERE "deleted_at" IS NULL;
        CREATE INDEX IF NOT EXISTS "idx_material_form_field_layout_uuid"
            ON "{_T}" ("uuid");
        COMMENT ON TABLE "{_T}" IS '基础数据管理 - 物料表单字段位置';
        COMMENT ON COLUMN "{_T}"."layout" IS 'primary 外面 / more 查看更多，值为可安排字段键';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        DROP TABLE IF EXISTS "{_T}";
    """
