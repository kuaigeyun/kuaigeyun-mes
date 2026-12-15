"""设备路线巡检审核字段/数值上下限快照与备件入库单表。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_equipment_route_patrols"
            ADD COLUMN IF NOT EXISTS "reviewed_by" INT,
            ADD COLUMN IF NOT EXISTS "reviewed_by_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "reviewed_at" TIMESTAMPTZ,
            ADD COLUMN IF NOT EXISTS "reject_reason" TEXT;
        ALTER TABLE "apps_kuaizhizao_equipment_route_patrol_lines"
            ADD COLUMN IF NOT EXISTS "numeric_min" DECIMAL(20,6),
            ADD COLUMN IF NOT EXISTS "numeric_max" DECIMAL(20,6);

        CREATE TABLE IF NOT EXISTS "apps_kuaizhizao_spare_part_receipts" (
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "id" SERIAL NOT NULL PRIMARY KEY,
            "receipt_no" VARCHAR(64) NOT NULL,
            "receipt_type" VARCHAR(32) NOT NULL DEFAULT '采购入库',
            "supplier_name" VARCHAR(200),
            "receipt_date" DATE,
            "operator_id" INT,
            "operator_name" VARCHAR(100),
            "status" VARCHAR(32) NOT NULL DEFAULT '草稿',
            "approver_id" INT,
            "approver_name" VARCHAR(100),
            "approved_at" TIMESTAMPTZ,
            "reject_reason" TEXT,
            "remark" TEXT,
            "deleted_at" TIMESTAMPTZ,
            CONSTRAINT "uid_apps_kuaizh_tenant__spare_rcpt_no" UNIQUE ("tenant_id", "receipt_no")
        );
        CREATE INDEX IF NOT EXISTS "idx_spare_part_receipts_tenant_id" ON "apps_kuaizhizao_spare_part_receipts" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_spare_part_receipts_status" ON "apps_kuaizhizao_spare_part_receipts" ("status");
        COMMENT ON TABLE "apps_kuaizhizao_spare_part_receipts" IS '快格轻制造 - 备件入库单';

        CREATE TABLE IF NOT EXISTS "apps_kuaizhizao_spare_part_receipt_lines" (
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "id" SERIAL NOT NULL PRIMARY KEY,
            "receipt_id" INT NOT NULL,
            "line_no" INT NOT NULL DEFAULT 1,
            "spare_part_id" INT NOT NULL,
            "spare_part_uuid" VARCHAR(36),
            "part_no" VARCHAR(100),
            "part_name" VARCHAR(200),
            "quantity" INT NOT NULL DEFAULT 1,
            "unit_price" DECIMAL(12,4),
            "warehouse_location" VARCHAR(100) DEFAULT '默认库位',
            "unit" VARCHAR(20),
            "remark" TEXT,
            "deleted_at" TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS "idx_spare_part_receipt_lines_tenant_id" ON "apps_kuaizhizao_spare_part_receipt_lines" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_spare_part_receipt_lines_receipt_id" ON "apps_kuaizhizao_spare_part_receipt_lines" ("receipt_id");
        COMMENT ON TABLE "apps_kuaizhizao_spare_part_receipt_lines" IS '快格轻制造 - 备件入库单行';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP TABLE IF EXISTS "apps_kuaizhizao_spare_part_receipt_lines";
        DROP TABLE IF EXISTS "apps_kuaizhizao_spare_part_receipts";
        ALTER TABLE "apps_kuaizhizao_equipment_route_patrol_lines"
            DROP COLUMN IF EXISTS "numeric_max",
            DROP COLUMN IF EXISTS "numeric_min";
        ALTER TABLE "apps_kuaizhizao_equipment_route_patrols"
            DROP COLUMN IF EXISTS "reject_reason",
            DROP COLUMN IF EXISTS "reviewed_at",
            DROP COLUMN IF EXISTS "reviewed_by_name",
            DROP COLUMN IF EXISTS "reviewed_by";
    """
