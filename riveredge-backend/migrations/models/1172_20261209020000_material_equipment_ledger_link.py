"""物料分组关联设备台账类型 + 工装/计量器具关联物料主数据与采购入库来源。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_material_groups"
            ADD COLUMN IF NOT EXISTS "equipment_ledger_type" VARCHAR(32);
        COMMENT ON COLUMN "apps_master_data_material_groups"."equipment_ledger_type"
            IS '关联设备台账类型（tool=工装, measuring_instrument=计量器具, NULL=普通物料）';

        ALTER TABLE "apps_kuaizhizao_tools"
            ADD COLUMN IF NOT EXISTS "material_id" INT,
            ADD COLUMN IF NOT EXISTS "material_code" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "material_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "source_receipt_id" INT,
            ADD COLUMN IF NOT EXISTS "source_receipt_line_id" INT,
            ADD COLUMN IF NOT EXISTS "source_receipt_code" VARCHAR(64);
        CREATE INDEX IF NOT EXISTS "idx_tools_tenant_material"
            ON "apps_kuaizhizao_tools" ("tenant_id", "material_id");
        CREATE INDEX IF NOT EXISTS "idx_tools_tenant_src_rcpt_line"
            ON "apps_kuaizhizao_tools" ("tenant_id", "source_receipt_line_id");

        ALTER TABLE "apps_kuaizhizao_equipment"
            ADD COLUMN IF NOT EXISTS "material_id" INT,
            ADD COLUMN IF NOT EXISTS "material_code" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "material_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "source_receipt_id" INT,
            ADD COLUMN IF NOT EXISTS "source_receipt_line_id" INT,
            ADD COLUMN IF NOT EXISTS "source_receipt_code" VARCHAR(64);
        CREATE INDEX IF NOT EXISTS "idx_equipment_tenant_material"
            ON "apps_kuaizhizao_equipment" ("tenant_id", "material_id");
        CREATE INDEX IF NOT EXISTS "idx_equipment_tenant_src_rcpt_line"
            ON "apps_kuaizhizao_equipment" ("tenant_id", "source_receipt_line_id");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_equipment_tenant_src_rcpt_line";
        DROP INDEX IF EXISTS "idx_equipment_tenant_material";
        ALTER TABLE "apps_kuaizhizao_equipment"
            DROP COLUMN IF EXISTS "source_receipt_code",
            DROP COLUMN IF EXISTS "source_receipt_line_id",
            DROP COLUMN IF EXISTS "source_receipt_id",
            DROP COLUMN IF EXISTS "material_name",
            DROP COLUMN IF EXISTS "material_code",
            DROP COLUMN IF EXISTS "material_id";

        DROP INDEX IF EXISTS "idx_tools_tenant_src_rcpt_line";
        DROP INDEX IF EXISTS "idx_tools_tenant_material";
        ALTER TABLE "apps_kuaizhizao_tools"
            DROP COLUMN IF EXISTS "source_receipt_code",
            DROP COLUMN IF EXISTS "source_receipt_line_id",
            DROP COLUMN IF EXISTS "source_receipt_id",
            DROP COLUMN IF EXISTS "material_name",
            DROP COLUMN IF EXISTS "material_code",
            DROP COLUMN IF EXISTS "material_id";

        ALTER TABLE "apps_master_data_material_groups"
            DROP COLUMN IF EXISTS "equipment_ledger_type";
    """
