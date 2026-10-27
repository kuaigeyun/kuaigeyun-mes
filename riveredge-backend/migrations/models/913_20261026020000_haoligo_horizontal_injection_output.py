"""好力 GO — 卧式注塑机产出单。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE TABLE IF NOT EXISTS "haoligo_horizontal_injection_output" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ,
            "sheet_no" VARCHAR(64),
            "production_date" DATE NOT NULL,
            "customer_name" VARCHAR(200),
            "material_name" VARCHAR(200),
            "material_code" VARCHAR(128),
            "work_order_no" VARCHAR(128),
            "sales_order_no" VARCHAR(128),
            "cavity_no" VARCHAR(64),
            "employee_code" VARCHAR(64),
            "shift" VARCHAR(32),
            "machine_no" VARCHAR(64),
            "mold_code" VARCHAR(64) NOT NULL,
            "print_sheet_count" INT,
            "input_qty" DECIMAL(18,4),
            "ok_qty" DECIMAL(18,4) NOT NULL,
            "yield_rate" DECIMAL(18,6),
            "first_pass_ok_qty" DECIMAL(18,4),
            "rework_ok_qty" DECIMAL(18,4),
            "rty_rate" DECIMAL(18,6),
            "defect_total" DECIMAL(18,4),
            "defect_rate" DECIMAL(18,6),
            "defect_shortage" DECIMAL(18,4),
            "defect_color" DECIMAL(18,4),
            "defect_bump" DECIMAL(18,4),
            "defect_scratch" DECIMAL(18,4),
            "defect_burn" DECIMAL(18,4),
            "defect_burr" DECIMAL(18,4),
            "defect_flash" DECIMAL(18,4),
            "defect_stain" DECIMAL(18,4),
            "defect_dimension" DECIMAL(18,4),
            "defect_gate" DECIMAL(18,4),
            "defect_deform" DECIMAL(18,4),
            "remark" TEXT,
            "reporter_user_id" INT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "idx_haoligo_hinj_out_tenant"
            ON "haoligo_horizontal_injection_output" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_haoligo_hinj_out_prod_date"
            ON "haoligo_horizontal_injection_output" ("production_date");
        CREATE INDEX IF NOT EXISTS "idx_haoligo_hinj_out_mold"
            ON "haoligo_horizontal_injection_output" ("mold_code");
        CREATE INDEX IF NOT EXISTS "idx_haoligo_hinj_out_machine"
            ON "haoligo_horizontal_injection_output" ("machine_no");
        CREATE INDEX IF NOT EXISTS "idx_haoligo_hinj_out_sheet"
            ON "haoligo_horizontal_injection_output" ("sheet_no");
        CREATE INDEX IF NOT EXISTS "idx_haoligo_hinj_out_wo"
            ON "haoligo_horizontal_injection_output" ("work_order_no");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP TABLE IF EXISTS "haoligo_horizontal_injection_output";
    """
