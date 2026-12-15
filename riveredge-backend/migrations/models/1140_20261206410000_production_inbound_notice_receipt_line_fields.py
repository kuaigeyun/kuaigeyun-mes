"""批次 4 生产（二）：生产入库通知、成品 / 半成品入库单的行号、行仓库、批次日期、经办部门与附件。

成品 / 半成品入库明细一直没有行仓库（页面每行都让选仓库并提交了 warehouse_id，模型没有这一列，确认入库时
全部按表头仓过账，多仓单据会入错仓）；来源回链 production_inbound_notice_item_id 接口收了但建单 / 编辑都不落
（半成品明细连列都没有）；半成品明细还缺行工单、序列号、型号 / 往来料号列（库里早有双计量与通知行回链列，
模型没挂）；编辑保存重建明细时丢行上的工单；确认入库把库位写成「库位{id}」占位；撤回按表头仓、不带库位冲减。
生产入库通知明细缺行号、批号、批次日期、双计量，表头缺车间（随工单带出），部门与附件页面不录。

现在：
- 成品 / 半成品入库明细记录行号、行仓库（没给时跟随表头仓库，落库后行仓库是唯一真源）、行工单（没给时跟随表头）、
  生产日期（没填取单据日期）；表头记录经办部门（id + 名称快照）与附件；
- 通知仓库时通知行上的行号、仓库库位、批号与批次日期、副数量、往来料号 / 型号、行备注、来源行回链原样带到入库明细，
  经办部门与来源销售订单带到入库单；
- 确认入库按行仓库 + 行库位过账（行上没选库位按仓库默认库位写回），撤回按同一口径冲减；
- 生产入库通知明细记录行号、批号、批次日期、双计量，表头记录车间；行仓库没给时跟随表头仓库。

存量回填（只补空值）：行号按单据内顺序；通知单车间取工单车间、部门取制单人所在部门；
通知明细与入库明细的行仓库取表头仓库（通知单表头没选仓库的取该单第一条有仓库的明细行）；
半成品明细的行工单取表头工单；入库单部门取入库人所在部门、其次制单人所在部门；
带批号的入库行按批号档案回填生产日期 / 有效期；
已生成的入库明细按「通知单表头回链的入库单 + 同物料唯一匹配」回填来源通知行。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_production_inbound_notices"
            ADD COLUMN IF NOT EXISTS "workshop_id" INT,
            ADD COLUMN IF NOT EXISTS "workshop_name" VARCHAR(200);

        COMMENT ON COLUMN "apps_kuaizhizao_production_inbound_notices"."workshop_id" IS '车间ID（随工单带出）';
        COMMENT ON COLUMN "apps_kuaizhizao_production_inbound_notices"."workshop_name" IS '车间名称快照';

        ALTER TABLE "apps_kuaizhizao_production_inbound_notice_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT,
            ADD COLUMN IF NOT EXISTS "batch_number" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "production_date" DATE,
            ADD COLUMN IF NOT EXISTS "expiry_date" DATE,
            ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
            ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8);

        COMMENT ON COLUMN "apps_kuaizhizao_production_inbound_notice_items"."line_no" IS '行号（没带按明细顺序）';
        COMMENT ON COLUMN "apps_kuaizhizao_production_inbound_notice_items"."batch_number" IS '批次号';

        ALTER TABLE "apps_kuaizhizao_finished_goods_receipts"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        COMMENT ON COLUMN "apps_kuaizhizao_finished_goods_receipts"."department_id" IS '经办部门ID（没传取入库人 / 制单人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_finished_goods_receipts"."department_name" IS '经办部门名称快照';
        COMMENT ON COLUMN "apps_kuaizhizao_finished_goods_receipts"."attachments" IS '附件列表';

        ALTER TABLE "apps_kuaizhizao_finished_goods_receipt_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "production_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_finished_goods_receipt_items"."line_no" IS '行号（没带按明细顺序）';
        COMMENT ON COLUMN "apps_kuaizhizao_finished_goods_receipt_items"."warehouse_id" IS '行入库仓库ID（过账真源，没传时跟随表头仓库）';
        COMMENT ON COLUMN "apps_kuaizhizao_finished_goods_receipt_items"."warehouse_name" IS '行入库仓库名称快照';
        COMMENT ON COLUMN "apps_kuaizhizao_finished_goods_receipt_items"."production_date" IS '生产日期（没填取单据日期）';

        ALTER TABLE "apps_kuaizhizao_semi_finished_goods_receipts"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        COMMENT ON COLUMN "apps_kuaizhizao_semi_finished_goods_receipts"."department_id" IS '经办部门ID（没传取入库人 / 制单人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_semi_finished_goods_receipts"."department_name" IS '经办部门名称快照';
        COMMENT ON COLUMN "apps_kuaizhizao_semi_finished_goods_receipts"."attachments" IS '附件列表';

        ALTER TABLE "apps_kuaizhizao_semi_finished_goods_receipt_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT,
            ADD COLUMN IF NOT EXISTS "work_order_id" INT,
            ADD COLUMN IF NOT EXISTS "work_order_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "production_date" DATE,
            ADD COLUMN IF NOT EXISTS "serial_numbers" JSONB,
            ADD COLUMN IF NOT EXISTS "production_inbound_notice_item_id" INT,
            ADD COLUMN IF NOT EXISTS "material_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "partner_material_code" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "partner_material_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
            ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8);

        COMMENT ON COLUMN "apps_kuaizhizao_semi_finished_goods_receipt_items"."line_no" IS '行号（没带按明细顺序）';
        COMMENT ON COLUMN "apps_kuaizhizao_semi_finished_goods_receipt_items"."work_order_id" IS '来源工单ID（按行，没传时跟随表头工单）';
        COMMENT ON COLUMN "apps_kuaizhizao_semi_finished_goods_receipt_items"."warehouse_id" IS '行入库仓库ID（过账真源，没传时跟随表头仓库）';
        COMMENT ON COLUMN "apps_kuaizhizao_semi_finished_goods_receipt_items"."warehouse_name" IS '行入库仓库名称快照';
        COMMENT ON COLUMN "apps_kuaizhizao_semi_finished_goods_receipt_items"."production_date" IS '生产日期（没填取单据日期）';
        COMMENT ON COLUMN "apps_kuaizhizao_semi_finished_goods_receipt_items"."production_inbound_notice_item_id" IS '生产入库通知明细ID（来源行回链）';

        UPDATE "apps_kuaizhizao_production_inbound_notices" n
        SET workshop_id = wo.workshop_id,
            workshop_name = wo.workshop_name
        FROM "apps_kuaizhizao_work_orders" wo
        WHERE wo.id = n.work_order_id
          AND wo.tenant_id = n.tenant_id
          AND n.workshop_id IS NULL
          AND wo.workshop_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_production_inbound_notices" n
        SET department_id = src.department_id,
            department_name = NULLIF(btrim(src.department_name), '')
        FROM (
            SELECT x.id, d.id AS department_id, d.name AS department_name
            FROM "apps_kuaizhizao_production_inbound_notices" x
            LEFT JOIN "core_users" cu ON cu.id = x.created_by
            LEFT JOIN "core_departments" d ON d.id = cu.department_id AND d.deleted_at IS NULL
            WHERE x.department_id IS NULL
        ) src
        WHERE src.id = n.id
          AND src.department_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_production_inbound_notice_items" i
        SET warehouse_id = n.warehouse_id,
            warehouse_name = n.warehouse_name
        FROM "apps_kuaizhizao_production_inbound_notices" n
        WHERE n.id = i.notice_id
          AND n.tenant_id = i.tenant_id
          AND i.warehouse_id IS NULL
          AND n.warehouse_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_production_inbound_notice_items" i
        SET warehouse_id = src.warehouse_id,
            warehouse_name = src.warehouse_name
        FROM (
            SELECT DISTINCT ON (tenant_id, notice_id)
                tenant_id, notice_id, warehouse_id, warehouse_name
            FROM "apps_kuaizhizao_production_inbound_notice_items"
            WHERE warehouse_id IS NOT NULL
            ORDER BY tenant_id, notice_id, id
        ) src
        WHERE src.tenant_id = i.tenant_id
          AND src.notice_id = i.notice_id
          AND i.warehouse_id IS NULL;

        UPDATE "apps_kuaizhizao_production_inbound_notice_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY tenant_id, notice_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_production_inbound_notice_items"
        ) src
        WHERE src.id = i.id
          AND i.line_no IS NULL;

        UPDATE "apps_kuaizhizao_finished_goods_receipt_items" i
        SET warehouse_id = r.warehouse_id,
            warehouse_name = r.warehouse_name
        FROM "apps_kuaizhizao_finished_goods_receipts" r
        WHERE r.id = i.receipt_id
          AND r.tenant_id = i.tenant_id
          AND i.warehouse_id IS NULL
          AND r.warehouse_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_semi_finished_goods_receipt_items" i
        SET warehouse_id = r.warehouse_id,
            warehouse_name = r.warehouse_name
        FROM "apps_kuaizhizao_semi_finished_goods_receipts" r
        WHERE r.id = i.receipt_id
          AND r.tenant_id = i.tenant_id
          AND i.warehouse_id IS NULL
          AND r.warehouse_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_semi_finished_goods_receipt_items" i
        SET work_order_id = r.work_order_id,
            work_order_code = NULLIF(r.work_order_code, '')
        FROM "apps_kuaizhizao_semi_finished_goods_receipts" r
        WHERE r.id = i.receipt_id
          AND r.tenant_id = i.tenant_id
          AND i.work_order_id IS NULL
          AND r.work_order_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_finished_goods_receipt_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY tenant_id, receipt_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_finished_goods_receipt_items"
            WHERE deleted_at IS NULL
        ) src
        WHERE src.id = i.id
          AND i.line_no IS NULL;

        UPDATE "apps_kuaizhizao_semi_finished_goods_receipt_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY tenant_id, receipt_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_semi_finished_goods_receipt_items"
        ) src
        WHERE src.id = i.id
          AND i.line_no IS NULL;

        UPDATE "apps_kuaizhizao_finished_goods_receipts" r
        SET department_id = src.department_id,
            department_name = NULLIF(btrim(src.department_name), '')
        FROM (
            SELECT x.id,
                   COALESCE(du.id, dc.id) AS department_id,
                   CASE WHEN du.id IS NOT NULL THEN du.name ELSE dc.name END AS department_name
            FROM "apps_kuaizhizao_finished_goods_receipts" x
            LEFT JOIN "core_users" ru ON ru.id = x.receiver_id
            LEFT JOIN "core_users" cu ON cu.id = x.created_by
            LEFT JOIN "core_departments" du ON du.id = ru.department_id AND du.deleted_at IS NULL
            LEFT JOIN "core_departments" dc ON dc.id = cu.department_id AND dc.deleted_at IS NULL
            WHERE x.department_id IS NULL
        ) src
        WHERE src.id = r.id
          AND src.department_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_semi_finished_goods_receipts" r
        SET department_id = src.department_id,
            department_name = NULLIF(btrim(src.department_name), '')
        FROM (
            SELECT x.id,
                   COALESCE(du.id, dc.id) AS department_id,
                   CASE WHEN du.id IS NOT NULL THEN du.name ELSE dc.name END AS department_name
            FROM "apps_kuaizhizao_semi_finished_goods_receipts" x
            LEFT JOIN "core_users" ru ON ru.id = x.receiver_id
            LEFT JOIN "core_users" cu ON cu.id = x.created_by
            LEFT JOIN "core_departments" du ON du.id = ru.department_id AND du.deleted_at IS NULL
            LEFT JOIN "core_departments" dc ON dc.id = cu.department_id AND dc.deleted_at IS NULL
            WHERE x.department_id IS NULL
        ) src
        WHERE src.id = r.id
          AND src.department_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_finished_goods_receipt_items" i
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

        UPDATE "apps_kuaizhizao_semi_finished_goods_receipt_items" i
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

        UPDATE "apps_kuaizhizao_finished_goods_receipt_items" i
        SET production_inbound_notice_item_id = ni.id
        FROM "apps_kuaizhizao_production_inbound_notices" n
        JOIN "apps_kuaizhizao_production_inbound_notice_items" ni
          ON ni.notice_id = n.id AND ni.tenant_id = n.tenant_id
        WHERE n.finished_goods_receipt_id = i.receipt_id
          AND n.tenant_id = i.tenant_id
          AND i.production_inbound_notice_item_id IS NULL
          AND ni.material_id = i.material_id
          AND (
              SELECT COUNT(*) FROM "apps_kuaizhizao_production_inbound_notice_items" ni2
              WHERE ni2.notice_id = n.id AND ni2.material_id = i.material_id
          ) = 1
          AND (
              SELECT COUNT(*) FROM "apps_kuaizhizao_finished_goods_receipt_items" i2
              WHERE i2.receipt_id = i.receipt_id
                AND i2.material_id = i.material_id
                AND i2.deleted_at IS NULL
          ) = 1;

        UPDATE "apps_kuaizhizao_semi_finished_goods_receipt_items" i
        SET production_inbound_notice_item_id = ni.id
        FROM "apps_kuaizhizao_production_inbound_notices" n
        JOIN "apps_kuaizhizao_production_inbound_notice_items" ni
          ON ni.notice_id = n.id AND ni.tenant_id = n.tenant_id
        WHERE n.semi_finished_goods_receipt_id = i.receipt_id
          AND n.tenant_id = i.tenant_id
          AND i.production_inbound_notice_item_id IS NULL
          AND ni.material_id = i.material_id
          AND (
              SELECT COUNT(*) FROM "apps_kuaizhizao_production_inbound_notice_items" ni2
              WHERE ni2.notice_id = n.id AND ni2.material_id = i.material_id
          ) = 1
          AND (
              SELECT COUNT(*) FROM "apps_kuaizhizao_semi_finished_goods_receipt_items" i2
              WHERE i2.receipt_id = i.receipt_id AND i2.material_id = i.material_id
          ) = 1;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_semi_finished_goods_receipt_items"
            DROP COLUMN IF EXISTS "partner_material_name",
            DROP COLUMN IF EXISTS "partner_material_code",
            DROP COLUMN IF EXISTS "material_model",
            DROP COLUMN IF EXISTS "serial_numbers",
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "warehouse_name",
            DROP COLUMN IF EXISTS "warehouse_id",
            DROP COLUMN IF EXISTS "work_order_code",
            DROP COLUMN IF EXISTS "work_order_id",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_semi_finished_goods_receipts"
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";

        ALTER TABLE "apps_kuaizhizao_finished_goods_receipt_items"
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "warehouse_name",
            DROP COLUMN IF EXISTS "warehouse_id",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_finished_goods_receipts"
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";

        ALTER TABLE "apps_kuaizhizao_production_inbound_notice_items"
            DROP COLUMN IF EXISTS "unit_conversion_rate",
            DROP COLUMN IF EXISTS "aux_unit",
            DROP COLUMN IF EXISTS "aux_quantity",
            DROP COLUMN IF EXISTS "expiry_date",
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "batch_number",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_production_inbound_notices"
            DROP COLUMN IF EXISTS "workshop_name",
            DROP COLUMN IF EXISTS "workshop_id";
    """
