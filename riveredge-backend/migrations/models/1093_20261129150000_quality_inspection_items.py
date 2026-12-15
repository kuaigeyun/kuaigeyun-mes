"""
质检项主数据表；质检方案步骤增加 quality_inspection_item_id
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE TABLE IF NOT EXISTS "apps_kuaizhizao_quality_inspection_items" (
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT,
            "created_at" TIMESTAMPTZ NOT NULL,
            "updated_at" TIMESTAMPTZ NOT NULL,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "id" SERIAL NOT NULL PRIMARY KEY,
            "item_code" VARCHAR(50) NOT NULL,
            "item_name" VARCHAR(200) NOT NULL,
            "inspection_method" VARCHAR(200),
            "acceptance_criteria" TEXT,
            "value_type" VARCHAR(20) NOT NULL DEFAULT 'boolean',
            "value_spec" JSONB,
            "sampling_type" VARCHAR(20) NOT NULL DEFAULT 'full',
            "remarks" TEXT,
            "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
            "deleted_at" TIMESTAMPTZ
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "uid_apps_kuaizhizao_quality_inspection_items_tenant_code"
            ON "apps_kuaizhizao_quality_inspection_items" ("tenant_id", "item_code")
            WHERE "deleted_at" IS NULL;
        CREATE INDEX IF NOT EXISTS "idx_apps_kuaizhizao_quality_inspection_items_tenant_id"
            ON "apps_kuaizhizao_quality_inspection_items" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_apps_kuaizhizao_quality_inspection_items_item_code"
            ON "apps_kuaizhizao_quality_inspection_items" ("item_code");
        CREATE INDEX IF NOT EXISTS "idx_apps_kuaizhizao_quality_inspection_items_is_active"
            ON "apps_kuaizhizao_quality_inspection_items" ("is_active");
        COMMENT ON TABLE "apps_kuaizhizao_quality_inspection_items" IS '快格轻制造 - 质检项';

        ALTER TABLE "apps_kuaizhizao_inspection_plan_steps"
            ADD COLUMN IF NOT EXISTS "quality_inspection_item_id" INT;
        COMMENT ON COLUMN "apps_kuaizhizao_inspection_plan_steps"."quality_inspection_item_id"
            IS '引用的质检项主数据ID（可选）';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_inspection_plan_steps"
            DROP COLUMN IF EXISTS "quality_inspection_item_id";
        DROP TABLE IF EXISTS "apps_kuaizhizao_quality_inspection_items";
    """