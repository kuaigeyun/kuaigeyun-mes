"""批次 5 委外（三）：委外退料转明细级。

委外退料一直是「一单一物料」：退料填写页每个物料建一张单，批号 / 库位 / 仓库只在表头上。现在退料信息的真源落到
明细行 OutsourceMaterialReturnItem，每行回链所退的发料明细行（批次 5-2 起）：

- 新建退料明细表，存量每张退料单按表头回填一行（行号 1：物料 / 数量 / 单位 / 仓库 / 库位 / 批号；
  规格型号取物料主数据，库位编码 / 名称取库位主数据；退料成本快照取所回链发料行的发料成本快照）；
- 发料明细行回链：优先在表头所指的发料单里找同物料的行，表头没有发料单时在同一委外工单下已完成的发料单里找，
  都对不上留空；表头发料单为空而回链到的，把发料单补到表头；
- 表头补供应商快照（id / 编码 / 名称 / 联系人，随委外工单带）、经办部门、附件；
- 表头既有的物料 / 单位 / 仓库 / 库位 / 批号列降为首行的兼容值，quantity 是明细合计（存量一单一行，值不变）。

经办部门与附件存量留空（没有真源，不拿制单人部门顶替）。
"""

from tortoise import BaseDBAsyncClient

_R = "apps_kuaizhizao_outsource_material_returns"
_T = "apps_kuaizhizao_outsource_material_return_items"
_I = "apps_kuaizhizao_outsource_material_issues"
_IL = "apps_kuaizhizao_outsource_material_issue_items"
_W = "apps_kuaizhizao_outsource_work_orders"
_M = "apps_master_data_materials"
_L = "apps_master_data_storage_locations"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        CREATE TABLE IF NOT EXISTS "{_T}" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL,
            "updated_at" TIMESTAMPTZ NOT NULL,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "return_id" INT NOT NULL,
            "line_no" INT,
            "outsource_material_issue_id" INT,
            "issue_line_id" INT,
            "material_id" INT NOT NULL,
            "material_code" VARCHAR(50) NOT NULL,
            "material_name" VARCHAR(200) NOT NULL,
            "material_spec" VARCHAR(200),
            "material_model" VARCHAR(200),
            "material_unit" VARCHAR(20) NOT NULL,
            "quantity" DECIMAL(14,4) NOT NULL,
            "unit_cost" DECIMAL(14,4),
            "aux_quantity" DECIMAL(18,4),
            "aux_unit" VARCHAR(20),
            "unit_conversion_rate" DECIMAL(18,8),
            "warehouse_id" INT,
            "warehouse_name" VARCHAR(100),
            "location_id" INT,
            "location_name" VARCHAR(100),
            "location_code" VARCHAR(50),
            "batch_number" VARCHAR(100),
            "production_date" DATE,
            "expiry_date" DATE,
            "serial_numbers" JSONB,
            "notes" TEXT,
            "deleted_at" TIMESTAMPTZ
        );

        CREATE UNIQUE INDEX IF NOT EXISTS "uid_kuaizhizao_omr_items_uuid"
            ON "{_T}" ("uuid");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omr_items_tenant"
            ON "{_T}" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omr_items_return"
            ON "{_T}" ("return_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omr_items_material"
            ON "{_T}" ("material_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omr_items_warehouse"
            ON "{_T}" ("warehouse_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omr_items_issue_line"
            ON "{_T}" ("issue_line_id");

        ALTER TABLE "{_R}"
            ADD COLUMN IF NOT EXISTS "supplier_id" INT,
            ADD COLUMN IF NOT EXISTS "supplier_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "supplier_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "supplier_contact" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_phone" VARCHAR(30),
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        INSERT INTO "{_T}" (
            "uuid", "tenant_id", "created_at", "updated_at",
            "created_by", "created_by_name", "updated_by", "updated_by_name",
            "return_id", "line_no",
            "outsource_material_issue_id", "issue_line_id",
            "material_id", "material_code", "material_name", "material_spec", "material_model", "material_unit",
            "quantity", "unit_cost",
            "warehouse_id", "warehouse_name", "location_id", "location_name", "location_code",
            "batch_number", "production_date", "expiry_date", "deleted_at"
        )
        SELECT
            gen_random_uuid()::text, r."tenant_id", r."created_at", r."updated_at",
            r."created_by", r."created_by_name", r."updated_by", r."updated_by_name",
            r."id", 1,
            COALESCE(r."outsource_material_issue_id", src."issue_id"), src."id",
            r."material_id", r."material_code", r."material_name",
            LEFT(NULLIF(btrim(m."specification"), ''), 200), LEFT(NULLIF(btrim(m."model"), ''), 200), r."unit",
            r."quantity", src."unit_cost",
            r."warehouse_id", LEFT(NULLIF(btrim(r."warehouse_name"), ''), 100),
            r."location_id",
            LEFT(NULLIF(btrim(l."name"), ''), 100), LEFT(NULLIF(btrim(l."code"), ''), 50),
            NULLIF(btrim(r."batch_number"), ''), src."production_date", src."expiry_date", r."deleted_at"
        FROM "{_R}" r
        LEFT JOIN LATERAL (
            SELECT t."issue_id", t."id", t."unit_cost", t."production_date", t."expiry_date"
            FROM "{_IL}" t
            JOIN "{_I}" i ON i."id" = t."issue_id" AND i."tenant_id" = t."tenant_id"
                AND i."deleted_at" IS NULL AND i."status" = 'completed'
            WHERE t."tenant_id" = r."tenant_id" AND t."deleted_at" IS NULL AND t."material_id" = r."material_id"
              AND (
                (r."outsource_material_issue_id" IS NOT NULL AND t."issue_id" = r."outsource_material_issue_id")
                OR (r."outsource_material_issue_id" IS NULL AND i."outsource_work_order_id" = r."outsource_work_order_id")
              )
            ORDER BY (r."outsource_material_issue_id" IS NULL), t."line_no", t."id"
            LIMIT 1
        ) src ON TRUE
        LEFT JOIN "{_M}" m ON m."id" = r."material_id" AND m."tenant_id" = r."tenant_id"
        LEFT JOIN "{_L}" l ON l."id" = r."location_id" AND l."tenant_id" = r."tenant_id"
        WHERE NOT EXISTS (SELECT 1 FROM "{_T}" x WHERE x."return_id" = r."id");

        UPDATE "{_R}" r
        SET "outsource_material_issue_id" = x."outsource_material_issue_id"
        FROM "{_T}" x
        WHERE x."return_id" = r."id" AND r."outsource_material_issue_id" IS NULL
          AND x."outsource_material_issue_id" IS NOT NULL;

        UPDATE "{_R}" r
        SET "supplier_id" = w."supplier_id",
            "supplier_code" = LEFT(NULLIF(btrim(w."supplier_code"), ''), 50),
            "supplier_name" = LEFT(NULLIF(btrim(w."supplier_name"), ''), 200),
            "supplier_contact" = LEFT(NULLIF(btrim(w."supplier_contact"), ''), 100),
            "supplier_phone" = LEFT(NULLIF(btrim(w."supplier_phone"), ''), 30)
        FROM "{_W}" w
        WHERE w."id" = r."outsource_work_order_id" AND w."tenant_id" = r."tenant_id"
          AND r."supplier_id" IS NULL AND w."supplier_id" IS NOT NULL
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        DROP TABLE IF EXISTS "{_T}";

        ALTER TABLE "{_R}"
            DROP COLUMN IF EXISTS "supplier_id",
            DROP COLUMN IF EXISTS "supplier_code",
            DROP COLUMN IF EXISTS "supplier_name",
            DROP COLUMN IF EXISTS "supplier_contact",
            DROP COLUMN IF EXISTS "supplier_phone",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "attachments"
    """
