"""批次 5 委外（四）：委外收货转明细级。

委外收货一直是「一单一产品」：数量 / 仓库 / 库位 / 批号只在表头上，入库按整单异步过账（不带库位，填写页选的库位不生效）。
现在收货信息的真源落到明细行 OutsourceMaterialReceiptItem，行 = 产品的入库拆分行（仓库 / 库位 / 批号各一行），
合格数量按行入库、与收货单创建同事务：

- 新建收货明细表，存量每张收货单按表头回填一行（行号 1：产品快照取委外工单，收货 / 合格 / 不合格 / 工废 / 料废数量、
  单价、金额取表头，仓库 / 批号取表头，库位按表头库位 ID 取，没有 ID 时按表头库位名称 / 编码在库位主数据里定位）；
- 表头补产品快照、供应商快照、来源销售订单（都随委外工单带），价格与账款（币种 / 汇率 / 价格类型 / 税率随委外工单带，
  按表头收货金额与委外工单的税率拆未税金额 / 税额，没填税率不拆）；
- 表头既有的单位 / 仓库 / 库位 / 批号列降为首行的兼容值，各项数量与金额是明细合计（存量一单一行，值不变）。

经办部门与附件存量留空（没有真源，不拿制单人部门顶替）。
"""

from tortoise import BaseDBAsyncClient

_R = "apps_kuaizhizao_outsource_material_receipts"
_T = "apps_kuaizhizao_outsource_material_receipt_items"
_W = "apps_kuaizhizao_outsource_work_orders"
_L = "apps_master_data_storage_locations"

# 表头收货金额 → 未税金额（与 resolve_outsource_price_fields 同口径：金额先取整到分，含税按 1 + 税率折算，半进）
_NET_SQL = """
    CASE
        WHEN w."tax_rate" IS NULL THEN NULL
        WHEN COALESCE(NULLIF(btrim(w."price_type"), ''), 'tax_inclusive') <> 'tax_exclusive'
            THEN ROUND(ROUND(COALESCE(r."total_amount", 0), 2) / (1 + w."tax_rate" / 100), 2)
        ELSE ROUND(COALESCE(r."total_amount", 0), 2)
    END
"""
# 表头收货金额 → 税额（未税与税额都取整到分，税额 = 价税合计 − 未税；不含税时在未税上正算）
_TAX_SQL = """
    CASE
        WHEN w."tax_rate" IS NULL THEN NULL
        WHEN COALESCE(NULLIF(btrim(w."price_type"), ''), 'tax_inclusive') <> 'tax_exclusive'
            THEN ROUND(COALESCE(r."total_amount", 0), 2)
                 - ROUND(ROUND(COALESCE(r."total_amount", 0), 2) / (1 + w."tax_rate" / 100), 2)
        ELSE ROUND(ROUND(COALESCE(r."total_amount", 0), 2) * w."tax_rate" / 100, 2)
    END
"""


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
            "receipt_id" INT NOT NULL,
            "line_no" INT,
            "material_id" INT NOT NULL,
            "material_code" VARCHAR(50) NOT NULL,
            "material_name" VARCHAR(200) NOT NULL,
            "material_spec" VARCHAR(200),
            "material_model" VARCHAR(200),
            "material_unit" VARCHAR(20) NOT NULL,
            "quantity" DECIMAL(14,4) NOT NULL,
            "qualified_quantity" DECIMAL(14,4) NOT NULL DEFAULT 0,
            "unqualified_quantity" DECIMAL(14,4) NOT NULL DEFAULT 0,
            "process_waste_qty" DECIMAL(14,4),
            "material_waste_qty" DECIMAL(14,4),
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

        CREATE UNIQUE INDEX IF NOT EXISTS "uid_kuaizhizao_owr_items_uuid"
            ON "{_T}" ("uuid");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_owr_items_tenant"
            ON "{_T}" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_owr_items_receipt"
            ON "{_T}" ("receipt_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_owr_items_material"
            ON "{_T}" ("material_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_owr_items_warehouse"
            ON "{_T}" ("warehouse_id");

        ALTER TABLE "{_R}"
            ADD COLUMN IF NOT EXISTS "product_id" INT,
            ADD COLUMN IF NOT EXISTS "product_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "product_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "supplier_id" INT,
            ADD COLUMN IF NOT EXISTS "supplier_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "supplier_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "supplier_contact" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_phone" VARCHAR(30),
            ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10),
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(8,4),
            ADD COLUMN IF NOT EXISTS "price_type" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(5,2),
            ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "tax_amount" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "sales_order_id" INT,
            ADD COLUMN IF NOT EXISTS "sales_order_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        INSERT INTO "{_T}" (
            "uuid", "tenant_id", "created_at", "updated_at",
            "created_by", "created_by_name", "updated_by", "updated_by_name",
            "receipt_id", "line_no",
            "material_id", "material_code", "material_name", "material_spec", "material_model", "material_unit",
            "quantity", "qualified_quantity", "unqualified_quantity", "process_waste_qty", "material_waste_qty",
            "unit_price", "total_amount",
            "warehouse_id", "warehouse_name", "location_id", "location_name", "location_code",
            "batch_number", "deleted_at"
        )
        SELECT
            gen_random_uuid()::text, r."tenant_id", r."created_at", r."updated_at",
            r."created_by", r."created_by_name", r."updated_by", r."updated_by_name",
            r."id", 1,
            COALESCE(w."product_id", 0), COALESCE(w."product_code", ''), COALESCE(w."product_name", ''),
            LEFT(NULLIF(btrim(w."product_spec"), ''), 200), LEFT(NULLIF(btrim(w."product_model"), ''), 200), r."unit",
            r."quantity", COALESCE(r."qualified_quantity", 0), COALESCE(r."unqualified_quantity", 0),
            r."process_waste_qty", r."material_waste_qty",
            COALESCE(r."unit_price", 0), COALESCE(r."total_amount", 0),
            r."warehouse_id", LEFT(NULLIF(btrim(r."warehouse_name"), ''), 100),
            l."id", LEFT(NULLIF(btrim(l."name"), ''), 100), LEFT(NULLIF(btrim(l."code"), ''), 50),
            NULLIF(btrim(r."batch_number"), ''), r."deleted_at"
        FROM "{_R}" r
        LEFT JOIN "{_W}" w ON w."id" = r."outsource_work_order_id" AND w."tenant_id" = r."tenant_id"
        LEFT JOIN LATERAL (
            SELECT t."id", t."name", t."code"
            FROM "{_L}" t
            WHERE t."tenant_id" = r."tenant_id" AND t."deleted_at" IS NULL
              AND (
                t."id" = r."location_id"
                OR (r."location_id" IS NULL AND COALESCE(r."location_name", '') <> ''
                    AND (t."code" = r."location_name" OR t."name" = r."location_name"))
              )
            ORDER BY (t."id" = r."location_id") DESC, (t."code" = r."location_name") DESC, t."id"
            LIMIT 1
        ) l ON TRUE
        WHERE NOT EXISTS (SELECT 1 FROM "{_T}" x WHERE x."receipt_id" = r."id");

        UPDATE "{_R}" r
        SET "product_id" = w."product_id",
            "product_code" = LEFT(NULLIF(btrim(w."product_code"), ''), 50),
            "product_name" = LEFT(NULLIF(btrim(w."product_name"), ''), 200),
            "product_spec" = LEFT(NULLIF(btrim(w."product_spec"), ''), 200),
            "product_model" = LEFT(NULLIF(btrim(w."product_model"), ''), 200),
            "supplier_id" = w."supplier_id",
            "supplier_code" = LEFT(NULLIF(btrim(w."supplier_code"), ''), 50),
            "supplier_name" = LEFT(NULLIF(btrim(w."supplier_name"), ''), 200),
            "supplier_contact" = LEFT(NULLIF(btrim(w."supplier_contact"), ''), 100),
            "supplier_phone" = LEFT(NULLIF(btrim(w."supplier_phone"), ''), 30),
            "currency" = LEFT(NULLIF(btrim(w."currency"), ''), 10),
            "exchange_rate" = w."exchange_rate",
            "price_type" = COALESCE(NULLIF(btrim(w."price_type"), ''), 'tax_inclusive'),
            "tax_rate" = w."tax_rate",
            "net_amount" = {_NET_SQL},
            "tax_amount" = {_TAX_SQL},
            "sales_order_id" = w."sales_order_id",
            "sales_order_code" = LEFT(NULLIF(btrim(w."sales_order_code"), ''), 50)
        FROM "{_W}" w
        WHERE w."id" = r."outsource_work_order_id" AND w."tenant_id" = r."tenant_id"
          AND r."product_id" IS NULL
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
            DROP COLUMN IF EXISTS "supplier_id",
            DROP COLUMN IF EXISTS "supplier_code",
            DROP COLUMN IF EXISTS "supplier_name",
            DROP COLUMN IF EXISTS "supplier_contact",
            DROP COLUMN IF EXISTS "supplier_phone",
            DROP COLUMN IF EXISTS "currency",
            DROP COLUMN IF EXISTS "exchange_rate",
            DROP COLUMN IF EXISTS "price_type",
            DROP COLUMN IF EXISTS "tax_rate",
            DROP COLUMN IF EXISTS "net_amount",
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "sales_order_id",
            DROP COLUMN IF EXISTS "sales_order_code",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "attachments"
    """
