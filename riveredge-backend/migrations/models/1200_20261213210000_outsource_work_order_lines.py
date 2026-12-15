"""工单委外转明细级。

工单委外一直是整单级：一张委外工单只有一个产品 + 计划委外数量 + 单价，直接写在表头上。
现在委外产品真源落到明细行 OutsourceWorkOrderItem：

- 新建工单委外明细表，存量每张委外工单按表头回填一行（行号 1：产品 / 规格型号 / 单位 / 数量 / 单价 / 金额；
  规格型号取物料主数据；收货进度 received / qualified / unqualified 随表头一并落到行上）；
- 表头既有的产品 / 数量 / 单价 / 金额列降为首行兼容值：product_* 取首行，quantity 为明细合计，
  unit_price 取首行，total_amount / net_amount / tax_amount 为明细合计（存量一单一行，值不变）；
- 收货进度（received / qualified / unqualified）表头仍是合计，行上是该行自己的进度（存量一单一行，值相同）。

发料应发、扣料、结算、成本等按表头产品 / 合计读取的消费方对存量单行文档不受影响；
多行文档的按产品逻辑在后续批次接入行。
"""

from tortoise import BaseDBAsyncClient


_I = "apps_kuaizhizao_outsource_work_orders"
_T = "apps_kuaizhizao_outsource_work_order_items"
_RI = "apps_kuaizhizao_outsource_material_receipt_items"
_M = "apps_master_data_materials"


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
            "outsource_work_order_id" INT NOT NULL,
            "line_no" INT,
            "product_id" INT NOT NULL,
            "product_code" VARCHAR(50) NOT NULL,
            "product_name" VARCHAR(200) NOT NULL,
            "product_spec" VARCHAR(200),
            "product_model" VARCHAR(200),
            "product_unit" VARCHAR(20),
            "quantity" DECIMAL(14,4) NOT NULL,
            "unit_price" DECIMAL(14,4),
            "total_amount" DECIMAL(14,4),
            "received_quantity" DECIMAL(14,4),
            "qualified_quantity" DECIMAL(14,4),
            "unqualified_quantity" DECIMAL(14,4),
            "remarks" TEXT,
            "deleted_at" TIMESTAMPTZ
        );

        CREATE UNIQUE INDEX IF NOT EXISTS "uid_kuaizhizao_owo_items_uuid"
            ON "{_T}" ("uuid");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_owo_items_tenant"
            ON "{_T}" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_owo_items_work_order"
            ON "{_T}" ("outsource_work_order_id");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_owo_items_product"
            ON "{_T}" ("product_id");

        INSERT INTO "{_T}" (
            "uuid", "tenant_id", "created_at", "updated_at",
            "created_by", "created_by_name", "updated_by", "updated_by_name",
            "outsource_work_order_id", "line_no",
            "product_id", "product_code", "product_name", "product_spec", "product_model", "product_unit",
            "quantity", "unit_price", "total_amount",
            "received_quantity", "qualified_quantity", "unqualified_quantity",
            "deleted_at"
        )
        SELECT
            gen_random_uuid()::text, w."tenant_id", w."created_at", w."updated_at",
            w."created_by", w."created_by_name", w."updated_by", w."updated_by_name",
            w."id", 1,
            w."product_id", w."product_code", w."product_name",
            NULLIF(btrim(w."product_spec"), ''), NULLIF(btrim(w."product_model"), ''), NULLIF(btrim(w."product_unit"), ''),
            w."quantity", w."unit_price", w."total_amount",
            w."received_quantity", w."qualified_quantity", w."unqualified_quantity",
            w."deleted_at"
        FROM "{_I}" w
        WHERE NOT EXISTS (
            SELECT 1 FROM "{_T}" t WHERE t."outsource_work_order_id" = w."id"
        );

        ALTER TABLE "{_RI}"
            ADD COLUMN IF NOT EXISTS "outsource_work_order_item_id" INT;

        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_omri_work_order_item"
            ON "{_RI}" ("outsource_work_order_item_id")
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        DROP TABLE IF EXISTS "{_T}"
    """
