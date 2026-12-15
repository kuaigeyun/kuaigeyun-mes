"""批次 4 生产（五）：装箱绑定记来源明细行带过来的快照与来源单号。

箱（装箱绑定）此前只记产品 id / 编码 / 名称和来源明细行 id：来源成品入库行 / 销售出库行上的仓库、库位、
批号、生产 / 到期日期，以及产品规格型号单位、来源单号都没有落到箱上，页面只能显示裸 id。

现在建箱（手工建箱、开箱扫码会话）时按来源明细行落快照，写路径规则见 services/packing_binding_service.py。

存量回填（只补空值）：仓库 / 库位 / 批号 / 日期 / 工单取来源明细行；规格 / 单位先取来源明细行、行上没有取
物料主数据，型号取物料主数据；来源单号取来源单据表头。早于「来源明细行」上线的旧箱没有来源行：规格型号单位
取物料主数据，仓库取来源单据表头仓库，库位 / 批号无从得知，留空。
"""

from tortoise import BaseDBAsyncClient

_B = "apps_kuaizhizao_packing_bindings"
_RI = "apps_kuaizhizao_finished_goods_receipt_items"
_DI = "apps_kuaizhizao_sales_delivery_items"
_R = "apps_kuaizhizao_finished_goods_receipts"
_D = "apps_kuaizhizao_sales_deliveries"
_M = "apps_master_data_materials"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE {_B}
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "finished_goods_receipt_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "sales_delivery_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "work_order_id" INT,
            ADD COLUMN IF NOT EXISTS "work_order_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "location_id" INT,
            ADD COLUMN IF NOT EXISTS "location_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "batch_number" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "production_date" DATE,
            ADD COLUMN IF NOT EXISTS "expiry_date" DATE;

        UPDATE {_B} b
        SET product_spec = COALESCE(b.product_spec, NULLIF(btrim(ri.material_spec), ''), left(NULLIF(btrim(m.specification), ''), 200)),
            product_model = COALESCE(b.product_model, left(NULLIF(btrim(m.model), ''), 200)),
            product_unit = COALESCE(b.product_unit, NULLIF(btrim(ri.material_unit), ''), NULLIF(btrim(m.base_unit), '')),
            finished_goods_receipt_code = COALESCE(b.finished_goods_receipt_code, NULLIF(btrim(r.receipt_code), '')),
            work_order_id = COALESCE(b.work_order_id, ri.work_order_id),
            work_order_code = COALESCE(b.work_order_code, NULLIF(btrim(ri.work_order_code), '')),
            warehouse_id = COALESCE(b.warehouse_id, ri.warehouse_id),
            warehouse_name = COALESCE(b.warehouse_name, NULLIF(btrim(ri.warehouse_name), '')),
            location_id = COALESCE(b.location_id, ri.location_id),
            location_code = COALESCE(b.location_code, NULLIF(btrim(ri.location_code), '')),
            batch_number = COALESCE(b.batch_number, NULLIF(btrim(ri.batch_number), '')),
            production_date = COALESCE(b.production_date, ri.production_date),
            expiry_date = COALESCE(b.expiry_date, ri.expiry_date)
        FROM {_RI} ri
        LEFT JOIN {_M} m ON m.id = ri.material_id AND m.tenant_id = ri.tenant_id
        LEFT JOIN {_R} r ON r.id = ri.receipt_id
        WHERE ri.id = b.source_line_id AND b.finished_goods_receipt_id IS NOT NULL;

        UPDATE {_B} b
        SET product_spec = COALESCE(b.product_spec, NULLIF(btrim(di.material_spec), ''), left(NULLIF(btrim(m.specification), ''), 200)),
            product_model = COALESCE(b.product_model, left(NULLIF(btrim(m.model), ''), 200)),
            product_unit = COALESCE(b.product_unit, NULLIF(btrim(di.material_unit), ''), NULLIF(btrim(m.base_unit), '')),
            sales_delivery_code = COALESCE(b.sales_delivery_code, NULLIF(btrim(d.delivery_code), '')),
            warehouse_id = COALESCE(b.warehouse_id, di.warehouse_id),
            warehouse_name = COALESCE(b.warehouse_name, NULLIF(btrim(di.warehouse_name), '')),
            location_id = COALESCE(b.location_id, di.location_id),
            location_code = COALESCE(b.location_code, NULLIF(btrim(di.location_code), '')),
            batch_number = COALESCE(b.batch_number, NULLIF(btrim(di.batch_number), '')),
            expiry_date = COALESCE(b.expiry_date, di.expiry_date)
        FROM {_DI} di
        LEFT JOIN {_M} m ON m.id = di.material_id AND m.tenant_id = di.tenant_id
        LEFT JOIN {_D} d ON d.id = di.delivery_id
        WHERE di.id = b.source_line_id AND b.sales_delivery_id IS NOT NULL;

        UPDATE {_B} b
        SET product_spec = COALESCE(b.product_spec, left(NULLIF(btrim(m.specification), ''), 200)),
            product_model = COALESCE(b.product_model, left(NULLIF(btrim(m.model), ''), 200)),
            product_unit = COALESCE(b.product_unit, NULLIF(btrim(m.base_unit), ''))
        FROM {_M} m
        WHERE m.id = b.product_id AND m.tenant_id = b.tenant_id
          AND (b.product_spec IS NULL OR b.product_model IS NULL OR b.product_unit IS NULL);

        UPDATE {_B} b
        SET finished_goods_receipt_code = COALESCE(b.finished_goods_receipt_code, NULLIF(btrim(r.receipt_code), '')),
            warehouse_id = COALESCE(b.warehouse_id, r.warehouse_id),
            warehouse_name = COALESCE(b.warehouse_name, NULLIF(btrim(r.warehouse_name), ''))
        FROM {_R} r
        WHERE r.id = b.finished_goods_receipt_id
          AND (b.finished_goods_receipt_code IS NULL OR b.warehouse_id IS NULL);

        UPDATE {_B} b
        SET sales_delivery_code = COALESCE(b.sales_delivery_code, NULLIF(btrim(d.delivery_code), '')),
            warehouse_id = COALESCE(b.warehouse_id, d.warehouse_id),
            warehouse_name = COALESCE(b.warehouse_name, NULLIF(btrim(d.warehouse_name), ''))
        FROM {_D} d
        WHERE d.id = b.sales_delivery_id
          AND (b.sales_delivery_code IS NULL OR b.warehouse_id IS NULL);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE {_B}
            DROP COLUMN IF EXISTS "expiry_date",
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "batch_number",
            DROP COLUMN IF EXISTS "location_code",
            DROP COLUMN IF EXISTS "location_id",
            DROP COLUMN IF EXISTS "warehouse_name",
            DROP COLUMN IF EXISTS "warehouse_id",
            DROP COLUMN IF EXISTS "work_order_code",
            DROP COLUMN IF EXISTS "work_order_id",
            DROP COLUMN IF EXISTS "sales_delivery_code",
            DROP COLUMN IF EXISTS "finished_goods_receipt_code",
            DROP COLUMN IF EXISTS "product_unit",
            DROP COLUMN IF EXISTS "product_model",
            DROP COLUMN IF EXISTS "product_spec";
    """
