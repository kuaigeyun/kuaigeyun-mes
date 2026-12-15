"""批次 5 委外（五）：委外退货转明细级。

委外退货一直是「一单一产品」：退货数量 / 收货单只在表头上，出库仓库 / 库位 / 批号取收货单表头的兼容值。现在退货信息的真源落到
明细行 OutsourceProductReturnItem，每行回链所退的收货明细行（批次 5-4 起），可退量按整张收货单合并校验、库存按行出库：

- 新建退货明细表，存量每张退货单按表头回填一行（行号 1：产品快照、委外单价快照取所回链的收货行，数量取表头，
  行金额 = 数量 × 单价；仓库 / 库位 / 批号取收货单表头的兼容值——旧流程就是从这里出库的，收货单表头为空的取收货行）；
- 收货明细行回链：在表头所指的收货单下，优先取与收货单表头 仓库 / 库位 / 批号 一致的那一行，都一致或都对不上时取首行；
- 表头补产品快照（首行的产品）、供应商快照（随委外工单带）、经办部门、附件、退货金额合计；
- 表头既有的收货单 / 单位列降为首行的兼容值，quantity 仍是明细合计（存量一单一行，值不变）。

经办部门与附件存量留空（没有真源，不拿制单人部门顶替）。表头数量列在库里只有 2 位小数，保持不动。
"""

from tortoise import BaseDBAsyncClient

_R = "apps_kuaizhizao_outsource_product_returns"
_T = "apps_kuaizhizao_outsource_product_return_items"
_H = "apps_kuaizhizao_outsource_material_receipts"
_RL = "apps_kuaizhizao_outsource_material_receipt_items"
_W = "apps_kuaizhizao_outsource_work_orders"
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
            "outsource_material_receipt_id" INT NOT NULL,
            "receipt_line_id" INT NOT NULL,
            "material_id" INT NOT NULL,
            "material_code" VARCHAR(50) NOT NULL,
            "material_name" VARCHAR(200) NOT NULL,
            "material_spec" VARCHAR(200),
            "material_model" VARCHAR(200),
            "material_unit" VARCHAR(20) NOT NULL,
            "quantity" DECIMAL(14,4) NOT NULL,
            "unit_price" DECIMAL(14,4) NOT NULL DEFAULT 0,
            "total_amount" DECIMAL(14,4) NOT NULL DEFAULT 0,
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

        CREATE UNIQUE INDEX IF NOT EXISTS "uid_kuaizhizao_opr_items_uuid"
            ON "{_T}" ("uuid");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_opr_items_tenant"
            ON "{_T}" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_opr_items_return"
            ON "{_T}" ("return_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_opr_items_receipt"
            ON "{_T}" ("outsource_material_receipt_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_opr_items_receipt_line"
            ON "{_T}" ("receipt_line_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_opr_items_warehouse"
            ON "{_T}" ("warehouse_id");

        ALTER TABLE "{_R}"
            ADD COLUMN IF NOT EXISTS "product_id" INT,
            ADD COLUMN IF NOT EXISTS "product_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "product_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "total_amount" DECIMAL(14,4) NOT NULL DEFAULT 0,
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
            "outsource_material_receipt_id", "receipt_line_id",
            "material_id", "material_code", "material_name", "material_spec", "material_model", "material_unit",
            "quantity", "unit_price", "total_amount",
            "warehouse_id", "warehouse_name", "location_id", "location_name", "location_code",
            "batch_number", "production_date", "expiry_date", "deleted_at"
        )
        SELECT
            gen_random_uuid()::text, r."tenant_id", r."created_at", r."updated_at",
            r."created_by", r."created_by_name", r."updated_by", r."updated_by_name",
            r."id", 1,
            h."id", src."id",
            src."material_id", src."material_code", src."material_name", src."material_spec", src."material_model", src."material_unit",
            r."quantity", src."unit_price",
            ROUND(r."quantity" * src."unit_price", 2),
            COALESCE(h."warehouse_id", src."warehouse_id"),
            LEFT(NULLIF(btrim(COALESCE(h."warehouse_name", src."warehouse_name")), ''), 100),
            COALESCE(h."location_id", src."location_id"),
            LEFT(NULLIF(btrim(l."name"), ''), 100), LEFT(NULLIF(btrim(l."code"), ''), 50),
            NULLIF(btrim(COALESCE(h."batch_number", src."batch_number")), ''),
            src."production_date", src."expiry_date", r."deleted_at"
        FROM "{_R}" r
        JOIN "{_H}" h ON h."id" = r."outsource_material_receipt_id" AND h."tenant_id" = r."tenant_id"
        JOIN LATERAL (
            SELECT t."id", t."material_id", t."material_code", t."material_name", t."material_spec", t."material_model",
                   t."material_unit", t."unit_price", t."warehouse_id", t."warehouse_name", t."location_id", t."batch_number",
                   t."production_date", t."expiry_date"
            FROM "{_RL}" t
            WHERE t."tenant_id" = r."tenant_id" AND t."receipt_id" = h."id"
            ORDER BY
                (t."warehouse_id" IS DISTINCT FROM h."warehouse_id"),
                (t."location_id" IS DISTINCT FROM h."location_id"),
                (NULLIF(btrim(t."batch_number"), '') IS DISTINCT FROM NULLIF(btrim(h."batch_number"), '')),
                (t."deleted_at" IS NOT NULL),
                t."line_no" NULLS LAST, t."id"
            LIMIT 1
        ) src ON TRUE
        LEFT JOIN "{_L}" l ON l."id" = COALESCE(h."location_id", src."location_id") AND l."tenant_id" = r."tenant_id"
        WHERE NOT EXISTS (SELECT 1 FROM "{_T}" x WHERE x."return_id" = r."id");

        UPDATE "{_R}" r
        SET "product_id" = x."material_id",
            "product_code" = x."material_code",
            "product_name" = x."material_name",
            "product_spec" = x."material_spec",
            "product_model" = x."material_model",
            "total_amount" = s."amount"
        FROM "{_T}" x
        JOIN (
            SELECT "return_id", SUM("total_amount") AS "amount" FROM "{_T}" GROUP BY "return_id"
        ) s ON s."return_id" = x."return_id"
        WHERE x."return_id" = r."id" AND x."line_no" = 1 AND r."product_id" IS NULL;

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
            DROP COLUMN IF EXISTS "product_id",
            DROP COLUMN IF EXISTS "product_code",
            DROP COLUMN IF EXISTS "product_name",
            DROP COLUMN IF EXISTS "product_spec",
            DROP COLUMN IF EXISTS "product_model",
            DROP COLUMN IF EXISTS "total_amount",
            DROP COLUMN IF EXISTS "supplier_id",
            DROP COLUMN IF EXISTS "supplier_code",
            DROP COLUMN IF EXISTS "supplier_name",
            DROP COLUMN IF EXISTS "supplier_contact",
            DROP COLUMN IF EXISTS "supplier_phone",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "attachments"
    """
