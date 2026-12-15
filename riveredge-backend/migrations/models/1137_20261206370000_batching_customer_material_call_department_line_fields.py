"""批次 3 仓储必填项（五）：配料单 / 客户来料登记 / 叫料单的部门、行号、行仓库库位与批次日期。

配料单（线边备料单）表头没有部门，明细没有行号；行上的仓库 / 库位建单时记了，确认备料时却一律用单头仓、
不带库位，过账直接拿行数量当库存数量，且在事务里逐次调用独立事务版的加减库存。
客户来料登记表头只有登记人没有部门 / 经办人；明细没有行号，仓库只在表头（汇总遗留），确认入库一律入表头仓；
建单接口收了附件但不落库。
叫料单没有单据日期 / 部门 / 附件，明细没有行备注。

现在：
- 三张单据表头记录部门（id + 名称快照，没传时取制单人 / 发起人所在部门）；来料登记表头另记经办人（没传取登记人）；
- 配料单 / 来料登记明细记录行号（请求体没带按提交顺序）；
- 来料登记明细记录仓库 / 库位（没给取表头仓库），确认入库、撤回按行仓库与库位过账；两张单据的明细记录副数量三字段、
  所涉批号的生产日期 / 有效期快照；配料单明细记录规格，确认备料按行仓库库位、按行单位换算后在同一事务里过账；
- 单位统一落单位目录名称。

存量回填：行号按单据内顺序（不含已删除的行）；部门取制单人 / 登记人 / 发起人所在部门；来料登记经办人取登记人、
明细仓库取表头仓库；配料单明细规格取物料主数据；带批号的行按批号档案补生产日期 / 有效期；单位统一成目录名称；
叫料单单据日期取创建时间。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_batching_orders"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_batching_orders"."department_id" IS '部门ID（没传时取制单人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_batching_orders"."department_name" IS '部门名称快照';

        ALTER TABLE "apps_kuaizhizao_batching_order_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "material_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
            ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8),
            ADD COLUMN IF NOT EXISTS "production_date" DATE,
            ADD COLUMN IF NOT EXISTS "expiry_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_batching_order_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_batching_order_items"."material_spec" IS '物料规格';
        COMMENT ON COLUMN "apps_kuaizhizao_batching_order_items"."production_date" IS '生产日期（所备批次的快照）';
        COMMENT ON COLUMN "apps_kuaizhizao_batching_order_items"."expiry_date" IS '有效期（所备批次的快照）';

        ALTER TABLE "apps_kuaizhizao_customer_material_registrations"
            ADD COLUMN IF NOT EXISTS "operator_id" INT,
            ADD COLUMN IF NOT EXISTS "operator_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registrations"."operator_id" IS '经办人ID（没传时取登记人）';
        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registrations"."operator_name" IS '经办人姓名快照';
        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registrations"."department_id" IS '部门ID（没传时取登记人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registrations"."department_name" IS '部门名称快照';

        ALTER TABLE "apps_kuaizhizao_customer_material_registration_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "location_id" INT,
            ADD COLUMN IF NOT EXISTS "location_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "production_date" DATE,
            ADD COLUMN IF NOT EXISTS "expiry_date" DATE,
            ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
            ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8);

        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registration_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registration_items"."warehouse_id" IS '入库仓库ID（没给取表头仓库）';
        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registration_items"."warehouse_name" IS '入库仓库名称';
        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registration_items"."location_id" IS '库位ID';
        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registration_items"."location_code" IS '库位编码';
        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registration_items"."production_date" IS '生产日期（来料批次的快照）';
        COMMENT ON COLUMN "apps_kuaizhizao_customer_material_registration_items"."expiry_date" IS '有效期（来料批次的快照）';

        ALTER TABLE "apps_kuaizhizao_material_call_requests"
            ADD COLUMN IF NOT EXISTS "call_date" TIMESTAMP,
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        COMMENT ON COLUMN "apps_kuaizhizao_material_call_requests"."call_date" IS '叫料单据日期（没传取发起时间）';
        COMMENT ON COLUMN "apps_kuaizhizao_material_call_requests"."department_id" IS '发起部门ID（没传时取发起人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_material_call_requests"."department_name" IS '部门名称快照';
        COMMENT ON COLUMN "apps_kuaizhizao_material_call_requests"."attachments" IS '附件列表';

        ALTER TABLE "apps_kuaizhizao_material_call_request_items"
            ADD COLUMN IF NOT EXISTS "remarks" TEXT;

        COMMENT ON COLUMN "apps_kuaizhizao_material_call_request_items"."remarks" IS '行备注';

        UPDATE "apps_kuaizhizao_batching_order_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY batching_order_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_batching_order_items"
            WHERE deleted_at IS NULL
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_customer_material_registration_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY registration_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_customer_material_registration_items"
            WHERE deleted_at IS NULL
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_batching_orders" t
        SET department_id = src.department_id,
            department_name = src.department_name
        FROM (
            SELECT x.id, d.id AS department_id, d.name AS department_name
            FROM (
                SELECT t2.id, cu.department_id
                FROM "apps_kuaizhizao_batching_orders" t2
                JOIN "core_users" cu ON cu.id = t2.created_by
            ) x
            JOIN "core_departments" d ON d.id = x.department_id AND d.deleted_at IS NULL
        ) src
        WHERE src.id = t.id AND t.department_id IS NULL;

        UPDATE "apps_kuaizhizao_customer_material_registrations" t
        SET department_id = src.department_id,
            department_name = src.department_name
        FROM (
            SELECT x.id, d.id AS department_id, d.name AS department_name
            FROM (
                SELECT t2.id, cu.department_id
                FROM "apps_kuaizhizao_customer_material_registrations" t2
                JOIN "core_users" cu ON cu.id = t2.registered_by
            ) x
            JOIN "core_departments" d ON d.id = x.department_id AND d.deleted_at IS NULL
        ) src
        WHERE src.id = t.id AND t.department_id IS NULL;

        UPDATE "apps_kuaizhizao_material_call_requests" t
        SET department_id = src.department_id,
            department_name = src.department_name
        FROM (
            SELECT x.id, d.id AS department_id, d.name AS department_name
            FROM (
                SELECT t2.id, cu.department_id
                FROM "apps_kuaizhizao_material_call_requests" t2
                JOIN "core_users" cu ON cu.id = t2.caller_id
            ) x
            JOIN "core_departments" d ON d.id = x.department_id AND d.deleted_at IS NULL
        ) src
        WHERE src.id = t.id AND t.department_id IS NULL;

        UPDATE "apps_kuaizhizao_customer_material_registrations"
        SET operator_id = registered_by,
            operator_name = registered_by_name
        WHERE operator_id IS NULL AND registered_by IS NOT NULL;

        UPDATE "apps_kuaizhizao_customer_material_registration_items" i
        SET warehouse_id = h.warehouse_id,
            warehouse_name = h.warehouse_name
        FROM "apps_kuaizhizao_customer_material_registrations" h
        WHERE h.id = i.registration_id
          AND i.warehouse_id IS NULL
          AND h.warehouse_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_material_call_requests"
        SET call_date = created_at
        WHERE call_date IS NULL;

        UPDATE "apps_kuaizhizao_batching_order_items" i
        SET material_spec = NULLIF(btrim(m.specification), '')
        FROM "apps_master_data_materials" m
        WHERE m.id = i.material_id AND m.deleted_at IS NULL
          AND i.material_spec IS NULL AND NULLIF(btrim(m.specification), '') IS NOT NULL;

        UPDATE "apps_kuaizhizao_batching_order_items" i
        SET unit = COALESCE(
            (SELECT u.name FROM "apps_master_data_units" u
              WHERE u.tenant_id = i.tenant_id AND u.deleted_at IS NULL AND u.is_active IS NOT FALSE
                AND u.name = i.unit
              ORDER BY u.external_sync_at DESC NULLS LAST, (u.code = u.name), u.id LIMIT 1),
            (SELECT COALESCE(NULLIF(u.name, ''), u.code) FROM "apps_master_data_units" u
              WHERE u.tenant_id = i.tenant_id AND u.deleted_at IS NULL AND u.code = i.unit
              LIMIT 1),
            i.unit
        )
        WHERE NULLIF(btrim(i.unit), '') IS NOT NULL;

        UPDATE "apps_kuaizhizao_customer_material_registration_items" i
        SET material_unit = COALESCE(
            (SELECT u.name FROM "apps_master_data_units" u
              WHERE u.tenant_id = i.tenant_id AND u.deleted_at IS NULL AND u.is_active IS NOT FALSE
                AND u.name = i.material_unit
              ORDER BY u.external_sync_at DESC NULLS LAST, (u.code = u.name), u.id LIMIT 1),
            (SELECT COALESCE(NULLIF(u.name, ''), u.code) FROM "apps_master_data_units" u
              WHERE u.tenant_id = i.tenant_id AND u.deleted_at IS NULL AND u.code = i.material_unit
              LIMIT 1),
            i.material_unit
        )
        WHERE NULLIF(btrim(i.material_unit), '') IS NOT NULL;

        UPDATE "apps_kuaizhizao_material_call_request_items" i
        SET material_unit = COALESCE(
            NULLIF(btrim(i.material_unit), ''),
            (SELECT u.name FROM "apps_master_data_units" u
              WHERE u.tenant_id = i.tenant_id AND u.deleted_at IS NULL AND u.is_active IS NOT FALSE
                AND u.name = m.base_unit
              ORDER BY u.external_sync_at DESC NULLS LAST, (u.code = u.name), u.id LIMIT 1),
            (SELECT COALESCE(NULLIF(u.name, ''), u.code) FROM "apps_master_data_units" u
              WHERE u.tenant_id = i.tenant_id AND u.deleted_at IS NULL AND u.code = m.base_unit
              LIMIT 1),
            m.base_unit
        )
        FROM "apps_master_data_materials" m
        WHERE m.id = i.material_id AND m.deleted_at IS NULL
          AND NULLIF(btrim(i.material_unit), '') IS NULL;

        UPDATE "apps_kuaizhizao_batching_order_items" i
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

        UPDATE "apps_kuaizhizao_customer_material_registration_items" i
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
          AND src.batch_no = i.batch_number
          AND (i.production_date IS NULL OR i.expiry_date IS NULL)
          AND (src.production_date IS NOT NULL OR src.expiry_date IS NOT NULL);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_material_call_request_items"
            DROP COLUMN IF EXISTS "remarks";

        ALTER TABLE "apps_kuaizhizao_material_call_requests"
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "call_date";

        ALTER TABLE "apps_kuaizhizao_customer_material_registration_items"
            DROP COLUMN IF EXISTS "unit_conversion_rate",
            DROP COLUMN IF EXISTS "aux_unit",
            DROP COLUMN IF EXISTS "aux_quantity",
            DROP COLUMN IF EXISTS "expiry_date",
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "location_code",
            DROP COLUMN IF EXISTS "location_id",
            DROP COLUMN IF EXISTS "warehouse_name",
            DROP COLUMN IF EXISTS "warehouse_id",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_customer_material_registrations"
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "operator_name",
            DROP COLUMN IF EXISTS "operator_id";

        ALTER TABLE "apps_kuaizhizao_batching_order_items"
            DROP COLUMN IF EXISTS "expiry_date",
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "unit_conversion_rate",
            DROP COLUMN IF EXISTS "aux_unit",
            DROP COLUMN IF EXISTS "aux_quantity",
            DROP COLUMN IF EXISTS "material_spec",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_batching_orders"
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";
    """
