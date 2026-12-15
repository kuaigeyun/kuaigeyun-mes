"""批次 5 委外（二）：委外发料转明细级。

委外发料一直是「一单一物料」：发料页是一张多行表单（每种物料一行，各选各的仓库 / 库位 / 批号），提交后却被拆成
N 张单行单据；退料取单、发退料核对报表因此把「一行物料」当成一张单据。现在发料信息的真源落到明细行
OutsourceMaterialIssueItem：

- 新建发料明细表，存量每张发料单按表头回填一行（行号 1：物料 / 数量 / 单位 / 仓库 / 库位 / 批号 / 发料成本快照；
  规格型号取物料主数据，库位编码 / 名称取库位主数据，对不上的沿用表头 location_name 里存的编码）；
- 表头补供应商快照（id / 编码 / 名称 / 联系人，随来源委外工单 / 工序委外带，来源已软删除的也照带）、经办部门、附件；
- 表头既有的物料 / 单位 / 仓库 / 库位 / 批号列降为首行的兼容值，quantity 是明细合计（存量一单一行，值不变）。

经办部门与附件存量留空（没有真源，不拿制单人部门顶替）；发料成本快照存量不补（发料当时的成本无从得知）。
"""

from tortoise import BaseDBAsyncClient

_I = "apps_kuaizhizao_outsource_material_issues"
_T = "apps_kuaizhizao_outsource_material_issue_items"
_W = "apps_kuaizhizao_outsource_work_orders"
_O = "apps_kuaizhizao_outsource_orders"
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
            "issue_id" INT NOT NULL,
            "line_no" INT,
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

        CREATE UNIQUE INDEX IF NOT EXISTS "uid_kuaizhizao_omi_items_uuid"
            ON "{_T}" ("uuid");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omi_items_tenant"
            ON "{_T}" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omi_items_issue"
            ON "{_T}" ("issue_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omi_items_material"
            ON "{_T}" ("material_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omi_items_warehouse"
            ON "{_T}" ("warehouse_id");

        ALTER TABLE "{_I}"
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
            "issue_id", "line_no",
            "material_id", "material_code", "material_name", "material_spec", "material_model", "material_unit",
            "quantity", "unit_cost",
            "warehouse_id", "warehouse_name", "location_id", "location_name", "location_code",
            "batch_number", "deleted_at"
        )
        SELECT
            gen_random_uuid()::text, i."tenant_id", i."created_at", i."updated_at",
            i."created_by", i."created_by_name", i."updated_by", i."updated_by_name",
            i."id", 1,
            i."material_id", i."material_code", i."material_name",
            NULLIF(btrim(m."specification"), ''), NULLIF(btrim(m."model"), ''), i."unit",
            i."quantity", i."issue_unit_cost",
            i."warehouse_id", LEFT(NULLIF(btrim(i."warehouse_name"), ''), 100),
            i."location_id",
            LEFT(COALESCE(NULLIF(btrim(l."name"), ''), NULLIF(btrim(i."location_name"), '')), 100),
            LEFT(COALESCE(NULLIF(btrim(l."code"), ''), NULLIF(btrim(i."location_name"), '')), 50),
            NULLIF(btrim(i."batch_number"), ''),
            i."deleted_at"
        FROM "{_I}" i
        LEFT JOIN "{_M}" m ON m."id" = i."material_id" AND m."tenant_id" = i."tenant_id"
        LEFT JOIN "{_L}" l ON l."id" = i."location_id" AND l."tenant_id" = i."tenant_id"
        WHERE NOT EXISTS (SELECT 1 FROM "{_T}" t WHERE t."issue_id" = i."id");

        UPDATE "{_I}" i
        SET "supplier_id" = w."supplier_id",
            "supplier_code" = LEFT(NULLIF(btrim(w."supplier_code"), ''), 50),
            "supplier_name" = LEFT(NULLIF(btrim(w."supplier_name"), ''), 200),
            "supplier_contact" = LEFT(NULLIF(btrim(w."supplier_contact"), ''), 100),
            "supplier_phone" = LEFT(NULLIF(btrim(w."supplier_phone"), ''), 30)
        FROM "{_W}" w
        WHERE w."id" = i."outsource_work_order_id" AND w."tenant_id" = i."tenant_id"
          AND i."supplier_id" IS NULL AND w."supplier_id" IS NOT NULL;

        UPDATE "{_I}" i
        SET "supplier_id" = o."supplier_id",
            "supplier_code" = LEFT(NULLIF(btrim(o."supplier_code"), ''), 50),
            "supplier_name" = LEFT(NULLIF(btrim(o."supplier_name"), ''), 200),
            "supplier_contact" = LEFT(NULLIF(btrim(o."supplier_contact"), ''), 100),
            "supplier_phone" = LEFT(NULLIF(btrim(o."supplier_phone"), ''), 30)
        FROM "{_O}" o
        WHERE o."id" = i."outsource_order_id" AND o."tenant_id" = i."tenant_id"
          AND i."supplier_id" IS NULL AND o."supplier_id" IS NOT NULL
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        DROP TABLE IF EXISTS "{_T}";

        ALTER TABLE "{_I}"
            DROP COLUMN IF EXISTS "supplier_id",
            DROP COLUMN IF EXISTS "supplier_code",
            DROP COLUMN IF EXISTS "supplier_name",
            DROP COLUMN IF EXISTS "supplier_contact",
            DROP COLUMN IF EXISTS "supplier_phone",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "attachments"
    """
