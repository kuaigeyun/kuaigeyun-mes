"""批次 3 仓储必填项（四）：盘点 / 组装 / 拆卸的行号、组件行单位与仓库库位、经办部门。

盘点单、组装单、拆卸单的表头都没有部门；明细都没有行号。组装 / 拆卸的组件行不记单位、规格、仓库和库位：
执行时直接拿行数量当库存单位数量、一律落单头仓、不带库位过账。盘点快照行丢了台账行的库位（同一批次按库位
分多行记账时，盘点差异调整落到任意一行），也不带批次的生产日期 / 有效期、规格。三张单据的附件接口收了但
建单 / 修改都没落库。

现在：
- 三张单据表头记录部门（id + 名称快照，没传时取制单人所在部门），附件落库；
- 明细记录行号（请求体没带按单据内顺序）；
- 盘点快照行带上库位编码（台账行定位键）、批次日期、单位、规格，完成盘点按库位调整对应台账行；
  没记库位的旧明细遇到批次按库位分行记账时不再盲调，提示先补录库位；
- 组装 / 拆卸组件行记录单位 / 规格（没给取物料主数据）、仓库（没给取单头仓）与库位、副数量、批号日期快照，
  执行时按行单位换算库存单位数量、按行仓库与库位过账。

存量回填：行号按单据内顺序（不含已删除的行）；部门取制单人所在部门；盘点行单位取物料库存单位、组装 / 拆卸
组件行单位取物料基本单位（统一成单位目录名称），规格取物料主数据；带批号的盘点行按批号档案补生产日期 / 有效期；
组装 / 拆卸组件行仓库取单头仓。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_stocktakings"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_stocktakings"."department_id" IS '部门ID（没传时取制单人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_stocktakings"."department_name" IS '部门名称快照';

        ALTER TABLE "apps_kuaizhizao_stocktaking_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "material_spec" VARCHAR(500),
            ADD COLUMN IF NOT EXISTS "production_date" DATE,
            ADD COLUMN IF NOT EXISTS "expiry_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_stocktaking_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_stocktaking_items"."material_spec" IS '物料规格';
        COMMENT ON COLUMN "apps_kuaizhizao_stocktaking_items"."production_date" IS '生产日期（所盘点批次的快照）';
        COMMENT ON COLUMN "apps_kuaizhizao_stocktaking_items"."expiry_date" IS '有效期（所盘点批次的快照）';

        ALTER TABLE "apps_kuaizhizao_assembly_orders"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_assembly_orders"."department_id" IS '部门ID（没传时取制单人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_assembly_orders"."department_name" IS '部门名称快照';

        ALTER TABLE "apps_kuaizhizao_disassembly_orders"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_disassembly_orders"."department_id" IS '部门ID（没传时取制单人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_disassembly_orders"."department_name" IS '部门名称快照';

        ALTER TABLE "apps_kuaizhizao_assembly_order_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "material_spec" VARCHAR(500),
            ADD COLUMN IF NOT EXISTS "material_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
            ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8),
            ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "location_id" INT,
            ADD COLUMN IF NOT EXISTS "location_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "production_date" DATE,
            ADD COLUMN IF NOT EXISTS "expiry_date" DATE;

        ALTER TABLE "apps_kuaizhizao_disassembly_order_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "material_spec" VARCHAR(500),
            ADD COLUMN IF NOT EXISTS "material_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
            ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8),
            ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "location_id" INT,
            ADD COLUMN IF NOT EXISTS "location_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "production_date" DATE,
            ADD COLUMN IF NOT EXISTS "expiry_date" DATE;

        UPDATE "apps_kuaizhizao_stocktaking_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY stocktaking_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_stocktaking_items"
            WHERE deleted_at IS NULL
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_assembly_order_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY assembly_order_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_assembly_order_items"
            WHERE deleted_at IS NULL
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_disassembly_order_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY disassembly_order_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_disassembly_order_items"
            WHERE deleted_at IS NULL
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_stocktakings" t
        SET department_id = src.department_id,
            department_name = src.department_name
        FROM (
            SELECT x.id, d.id AS department_id, d.name AS department_name
            FROM (
                SELECT t2.id, cu.department_id
                FROM "apps_kuaizhizao_stocktakings" t2
                JOIN "core_users" cu ON cu.id = t2.created_by
            ) x
            JOIN "core_departments" d ON d.id = x.department_id AND d.deleted_at IS NULL
        ) src
        WHERE src.id = t.id;

        UPDATE "apps_kuaizhizao_assembly_orders" t
        SET department_id = src.department_id,
            department_name = src.department_name
        FROM (
            SELECT x.id, d.id AS department_id, d.name AS department_name
            FROM (
                SELECT t2.id, cu.department_id
                FROM "apps_kuaizhizao_assembly_orders" t2
                JOIN "core_users" cu ON cu.id = t2.created_by
            ) x
            JOIN "core_departments" d ON d.id = x.department_id AND d.deleted_at IS NULL
        ) src
        WHERE src.id = t.id;

        UPDATE "apps_kuaizhizao_disassembly_orders" t
        SET department_id = src.department_id,
            department_name = src.department_name
        FROM (
            SELECT x.id, d.id AS department_id, d.name AS department_name
            FROM (
                SELECT t2.id, cu.department_id
                FROM "apps_kuaizhizao_disassembly_orders" t2
                JOIN "core_users" cu ON cu.id = t2.created_by
            ) x
            JOIN "core_departments" d ON d.id = x.department_id AND d.deleted_at IS NULL
        ) src
        WHERE src.id = t.id;

        UPDATE "apps_kuaizhizao_stocktaking_items" i
        SET material_spec = COALESCE(i.material_spec, NULLIF(btrim(m.specification), '')),
            material_unit = COALESCE(
                NULLIF(btrim(i.material_unit), ''),
                COALESCE(
                    (SELECT u.name FROM "apps_master_data_units" u
                      WHERE u.tenant_id = m.tenant_id AND u.deleted_at IS NULL AND u.is_active IS NOT FALSE
                        AND u.name = COALESCE(NULLIF(btrim(m.inventory_unit), ''), m.base_unit)
                      ORDER BY u.external_sync_at DESC NULLS LAST, (u.code = u.name), u.id LIMIT 1),
                    (SELECT COALESCE(NULLIF(u.name, ''), u.code) FROM "apps_master_data_units" u
                      WHERE u.tenant_id = m.tenant_id AND u.deleted_at IS NULL
                        AND u.code = COALESCE(NULLIF(btrim(m.inventory_unit), ''), m.base_unit)
                      LIMIT 1),
                    COALESCE(NULLIF(btrim(m.inventory_unit), ''), m.base_unit)
                )
            )
        FROM "apps_master_data_materials" m
        WHERE m.id = i.material_id AND m.deleted_at IS NULL
          AND (i.material_spec IS NULL OR NULLIF(btrim(i.material_unit), '') IS NULL);

        UPDATE "apps_kuaizhizao_stocktaking_items" i
        SET production_date = COALESCE(i.production_date, src.production_date),
            expiry_date = COALESCE(i.expiry_date, src.expiry_date)
        FROM (
            SELECT DISTINCT ON (tenant_id, material_id, batch_no)
                tenant_id, material_id, batch_no, production_date, expiry_date
            FROM "apps_master_data_material_batches"
            WHERE deleted_at IS NULL
                AND NULLIF(btrim(batch_no), '') IS NOT NULL
            ORDER BY tenant_id, material_id, batch_no,
                (production_date IS NULL), (expiry_date IS NULL), id
        ) src
        WHERE src.tenant_id = i.tenant_id
          AND src.material_id = i.material_id
          AND src.batch_no = i.batch_no
          AND (i.production_date IS NULL OR i.expiry_date IS NULL)
          AND (src.production_date IS NOT NULL OR src.expiry_date IS NOT NULL);

        UPDATE "apps_kuaizhizao_assembly_order_items" i
        SET warehouse_id = h.warehouse_id,
            warehouse_name = h.warehouse_name
        FROM "apps_kuaizhizao_assembly_orders" h
        WHERE h.id = i.assembly_order_id
          AND i.warehouse_id IS NULL;

        UPDATE "apps_kuaizhizao_assembly_order_items" i
        SET material_spec = COALESCE(i.material_spec, NULLIF(btrim(m.specification), '')),
            material_unit = COALESCE(
                NULLIF(btrim(i.material_unit), ''),
                COALESCE(
                    (SELECT u.name FROM "apps_master_data_units" u
                      WHERE u.tenant_id = m.tenant_id AND u.deleted_at IS NULL AND u.is_active IS NOT FALSE
                        AND u.name = m.base_unit
                      ORDER BY u.external_sync_at DESC NULLS LAST, (u.code = u.name), u.id LIMIT 1),
                    (SELECT COALESCE(NULLIF(u.name, ''), u.code) FROM "apps_master_data_units" u
                      WHERE u.tenant_id = m.tenant_id AND u.deleted_at IS NULL AND u.code = m.base_unit
                      LIMIT 1),
                    m.base_unit
                )
            )
        FROM "apps_master_data_materials" m
        WHERE m.id = i.material_id AND m.deleted_at IS NULL
          AND (i.material_spec IS NULL OR NULLIF(btrim(i.material_unit), '') IS NULL);

        UPDATE "apps_kuaizhizao_disassembly_order_items" i
        SET warehouse_id = h.warehouse_id,
            warehouse_name = h.warehouse_name
        FROM "apps_kuaizhizao_disassembly_orders" h
        WHERE h.id = i.disassembly_order_id
          AND i.warehouse_id IS NULL;

        UPDATE "apps_kuaizhizao_disassembly_order_items" i
        SET material_spec = COALESCE(i.material_spec, NULLIF(btrim(m.specification), '')),
            material_unit = COALESCE(
                NULLIF(btrim(i.material_unit), ''),
                COALESCE(
                    (SELECT u.name FROM "apps_master_data_units" u
                      WHERE u.tenant_id = m.tenant_id AND u.deleted_at IS NULL AND u.is_active IS NOT FALSE
                        AND u.name = m.base_unit
                      ORDER BY u.external_sync_at DESC NULLS LAST, (u.code = u.name), u.id LIMIT 1),
                    (SELECT COALESCE(NULLIF(u.name, ''), u.code) FROM "apps_master_data_units" u
                      WHERE u.tenant_id = m.tenant_id AND u.deleted_at IS NULL AND u.code = m.base_unit
                      LIMIT 1),
                    m.base_unit
                )
            )
        FROM "apps_master_data_materials" m
        WHERE m.id = i.material_id AND m.deleted_at IS NULL
          AND (i.material_spec IS NULL OR NULLIF(btrim(i.material_unit), '') IS NULL);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_disassembly_order_items"
            DROP COLUMN IF EXISTS "expiry_date",
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "location_code",
            DROP COLUMN IF EXISTS "location_id",
            DROP COLUMN IF EXISTS "warehouse_name",
            DROP COLUMN IF EXISTS "warehouse_id",
            DROP COLUMN IF EXISTS "unit_conversion_rate",
            DROP COLUMN IF EXISTS "aux_unit",
            DROP COLUMN IF EXISTS "aux_quantity",
            DROP COLUMN IF EXISTS "material_unit",
            DROP COLUMN IF EXISTS "material_spec",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_assembly_order_items"
            DROP COLUMN IF EXISTS "expiry_date",
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "location_code",
            DROP COLUMN IF EXISTS "location_id",
            DROP COLUMN IF EXISTS "warehouse_name",
            DROP COLUMN IF EXISTS "warehouse_id",
            DROP COLUMN IF EXISTS "unit_conversion_rate",
            DROP COLUMN IF EXISTS "aux_unit",
            DROP COLUMN IF EXISTS "aux_quantity",
            DROP COLUMN IF EXISTS "material_unit",
            DROP COLUMN IF EXISTS "material_spec",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_disassembly_orders"
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";

        ALTER TABLE "apps_kuaizhizao_assembly_orders"
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";

        ALTER TABLE "apps_kuaizhizao_stocktaking_items"
            DROP COLUMN IF EXISTS "expiry_date",
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "material_spec",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_stocktakings"
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";
    """
