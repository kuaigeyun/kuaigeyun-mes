"""生产入库通知单表及入库行关联字段"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE TABLE IF NOT EXISTS "apps_kuaizhizao_production_inbound_notices" (
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL,
            "updated_at" TIMESTAMPTZ NOT NULL,
            "id" SERIAL NOT NULL PRIMARY KEY,
            "notice_code" VARCHAR(50) NOT NULL,
            "work_order_id" INT NOT NULL,
            "work_order_code" VARCHAR(50) NOT NULL,
            "product_id" INT,
            "product_code" VARCHAR(50),
            "product_name" VARCHAR(200),
            "department_id" INT,
            "department_name" VARCHAR(100),
            "warehouse_id" INT,
            "warehouse_name" VARCHAR(100),
            "planned_inbound_date" DATE,
            "status" VARCHAR(20) NOT NULL DEFAULT '待入库',
            "review_status" VARCHAR(20) NOT NULL DEFAULT '草稿',
            "notified_at" TIMESTAMPTZ,
            "finished_goods_receipt_id" INT,
            "finished_goods_receipt_code" VARCHAR(50),
            "semi_finished_goods_receipt_id" INT,
            "semi_finished_goods_receipt_code" VARCHAR(50),
            "related_receipt_ids" JSONB,
            "total_quantity" DECIMAL(12,4) NOT NULL DEFAULT 0,
            "notes" TEXT,
            "attachments" JSONB,
            "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
            "created_by" INT,
            "updated_by" INT,
            "deleted_at" TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS "idx_prod_inbound_notices_tenant" ON "apps_kuaizhizao_production_inbound_notices" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_prod_inbound_notices_code" ON "apps_kuaizhizao_production_inbound_notices" ("notice_code");
        CREATE INDEX IF NOT EXISTS "idx_prod_inbound_notices_wo" ON "apps_kuaizhizao_production_inbound_notices" ("work_order_id");
        CREATE UNIQUE INDEX IF NOT EXISTS "uidx_prod_inbound_notices_code_tenant"
            ON "apps_kuaizhizao_production_inbound_notices" ("tenant_id", "notice_code")
            WHERE "deleted_at" IS NULL;

        CREATE TABLE IF NOT EXISTS "apps_kuaizhizao_production_inbound_notice_items" (
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL,
            "updated_at" TIMESTAMPTZ NOT NULL,
            "id" SERIAL NOT NULL PRIMARY KEY,
            "notice_id" INT NOT NULL,
            "material_id" INT NOT NULL,
            "material_code" VARCHAR(50) NOT NULL,
            "material_name" VARCHAR(200) NOT NULL,
            "material_spec" VARCHAR(200),
            "material_unit" VARCHAR(20) NOT NULL,
            "notice_quantity" DECIMAL(12,4) NOT NULL,
            "receipt_kind" VARCHAR(32) NOT NULL DEFAULT 'finished_goods',
            "warehouse_id" INT,
            "warehouse_name" VARCHAR(100),
            "location_id" INT,
            "location_code" VARCHAR(50),
            "work_order_reporting_id" INT,
            "notes" TEXT,
            "partner_id" INT,
            "partner_code" VARCHAR(50),
            "partner_name" VARCHAR(200)
        );
        CREATE INDEX IF NOT EXISTS "idx_prod_inbound_notice_items_tenant_notice"
            ON "apps_kuaizhizao_production_inbound_notice_items" ("tenant_id", "notice_id");

        ALTER TABLE "apps_kuaizhizao_finished_goods_receipt_items"
            ADD COLUMN IF NOT EXISTS "production_inbound_notice_item_id" INT;
        CREATE INDEX IF NOT EXISTS "idx_fgr_item_prod_inbound_notice_item"
            ON "apps_kuaizhizao_finished_goods_receipt_items" ("production_inbound_notice_item_id");

        ALTER TABLE "apps_kuaizhizao_semi_finished_goods_receipt_items"
            ADD COLUMN IF NOT EXISTS "production_inbound_notice_item_id" INT;
        CREATE INDEX IF NOT EXISTS "idx_sfgr_item_prod_inbound_notice_item"
            ON "apps_kuaizhizao_semi_finished_goods_receipt_items" ("production_inbound_notice_item_id");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_semi_finished_goods_receipt_items"
            DROP COLUMN IF EXISTS "production_inbound_notice_item_id";
        ALTER TABLE "apps_kuaizhizao_finished_goods_receipt_items"
            DROP COLUMN IF EXISTS "production_inbound_notice_item_id";
        DROP TABLE IF EXISTS "apps_kuaizhizao_production_inbound_notice_items";
        DROP TABLE IF EXISTS "apps_kuaizhizao_production_inbound_notices";
    """