"""工装与计量器具分岗可见范围（management_scope）及工装配套计量器具绑定字段。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_tools"
            ADD COLUMN IF NOT EXISTS "management_scope" VARCHAR(32) NOT NULL DEFAULT 'tool_only';
        COMMENT ON COLUMN "apps_kuaizhizao_tools"."management_scope"
            IS '归属/可见范围（tool_only=仅工装管理, measuring_only=仅计量器具管理, shared=工装与计量共用）';
        CREATE INDEX IF NOT EXISTS "idx_tools_tenant_scope"
            ON "apps_kuaizhizao_tools" ("tenant_id", "management_scope");

        ALTER TABLE "apps_kuaizhizao_equipment"
            ADD COLUMN IF NOT EXISTS "management_scope" VARCHAR(32),
            ADD COLUMN IF NOT EXISTS "bound_tool_id" INT,
            ADD COLUMN IF NOT EXISTS "bound_tool_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "bound_tool_name" VARCHAR(200);
        COMMENT ON COLUMN "apps_kuaizhizao_equipment"."management_scope"
            IS '计量器具归属/可见范围（measuring_only=仅计量管理, tool_only=仅工装配套, shared=工装与计量共用）';
        COMMENT ON COLUMN "apps_kuaizhizao_equipment"."bound_tool_id"
            IS '配套工装ID（计量器具专供某套工装配套使用时绑定）';
        CREATE INDEX IF NOT EXISTS "idx_equipment_tenant_scope"
            ON "apps_kuaizhizao_equipment" ("tenant_id", "management_scope");
        CREATE INDEX IF NOT EXISTS "idx_equipment_tenant_bound_tool"
            ON "apps_kuaizhizao_equipment" ("tenant_id", "bound_tool_id");

        -- 存量计量器具默认回填为仅计量管理（不暴露给纯工装角色）
        UPDATE "apps_kuaizhizao_equipment"
        SET "management_scope" = 'measuring_only'
        WHERE "equipment_nature" = '测量设备'
          AND "management_scope" IS NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_equipment_tenant_bound_tool";
        DROP INDEX IF EXISTS "idx_equipment_tenant_scope";
        ALTER TABLE "apps_kuaizhizao_equipment"
            DROP COLUMN IF EXISTS "bound_tool_name",
            DROP COLUMN IF EXISTS "bound_tool_code",
            DROP COLUMN IF EXISTS "bound_tool_id",
            DROP COLUMN IF EXISTS "management_scope";

        DROP INDEX IF EXISTS "idx_tools_tenant_scope";
        ALTER TABLE "apps_kuaizhizao_tools"
            DROP COLUMN IF EXISTS "management_scope";
    """
