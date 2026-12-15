"""批次 4 生产（一）：领料 / 退料明细的行号与批号日期快照，退料单的经办部门、附件与退料行双计量。

领料 / 退料明细一直没有行号；行上记了批号却不记该批号的生产日期 / 有效期（确认退料入库时台账一律按退料当天当生产日期）；
退料单表头没有经办部门（领料单有领用部门，退料时带不过去），附件接口与页面都没有；
退料明细的双计量列早已有（迁移 914），但建单接口不收、页面不录，回链领料行时副数量也不带。

现在：
- 领料 / 退料明细记录行号（请求体没带按明细顺序）与所涉批号的生产日期 / 有效期快照（行上没给时按批号档案取）；
- 退料行回链领料行时，规格 / 批号 / 批次日期 / 仓库库位 / 副数量随领料行带到退料行；
- 退料单表头记录经办部门（id + 名称快照：没传取来源领料单的领用部门，其次制单人所在部门），附件落库；
- 确认退料入库按行库位过账（行上没选库位按仓库默认库位），台账生产日期 / 有效期取行上的批号日期快照；
  撤回退料按同一库位冲减。

存量回填：行号按单据内顺序；带批号的行按批号档案回填生产日期 / 有效期（只补空值）；
退料行副数量按「领料行副数量 × 退料数量 ÷ 领料行主数量」折算（只补空值）；
退料单部门取来源领料单的领用部门、其次制单人所在部门。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_production_picking_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT,
            ADD COLUMN IF NOT EXISTS "production_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_production_picking_items"."line_no" IS '行号（没带按明细顺序）';
        COMMENT ON COLUMN "apps_kuaizhizao_production_picking_items"."production_date" IS '生产日期（所涉批号在批号档案里的快照）';

        ALTER TABLE "apps_kuaizhizao_production_return_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT,
            ADD COLUMN IF NOT EXISTS "production_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_production_return_items"."line_no" IS '行号（没带按明细顺序）';
        COMMENT ON COLUMN "apps_kuaizhizao_production_return_items"."production_date" IS '生产日期（所涉批号在批号档案里的快照）';

        ALTER TABLE "apps_kuaizhizao_production_returns"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        COMMENT ON COLUMN "apps_kuaizhizao_production_returns"."department_id" IS '经办部门ID（没传时取来源领料单的领用部门，其次制单人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_production_returns"."department_name" IS '经办部门名称快照';
        COMMENT ON COLUMN "apps_kuaizhizao_production_returns"."attachments" IS '附件列表';

        UPDATE "apps_kuaizhizao_production_picking_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY tenant_id, picking_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_production_picking_items"
            WHERE deleted_at IS NULL
        ) src
        WHERE src.id = i.id
          AND i.line_no IS NULL;

        UPDATE "apps_kuaizhizao_production_return_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY tenant_id, return_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_production_return_items"
        ) src
        WHERE src.id = i.id
          AND i.line_no IS NULL;

        UPDATE "apps_kuaizhizao_production_picking_items" i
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

        UPDATE "apps_kuaizhizao_production_return_items" i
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

        UPDATE "apps_kuaizhizao_production_return_items" ri
        SET aux_quantity = CASE
                WHEN ri.return_quantity <= 0 THEN 0
                WHEN src.base_qty > 0 AND ri.return_quantity < src.base_qty
                    THEN src.aux_quantity * ri.return_quantity / src.base_qty
                ELSE src.aux_quantity
            END,
            aux_unit = src.aux_unit,
            unit_conversion_rate = src.unit_conversion_rate
        FROM (
            SELECT pi.id,
                   pi.aux_quantity,
                   pi.aux_unit,
                   pi.unit_conversion_rate,
                   COALESCE(NULLIF(pi.required_quantity, 0), NULLIF(pi.picked_quantity, 0)) AS base_qty
            FROM "apps_kuaizhizao_production_picking_items" pi
            WHERE pi.aux_quantity IS NOT NULL
        ) src
        WHERE src.id = ri.picking_item_id
          AND ri.aux_quantity IS NULL
          AND ri.picking_item_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_production_returns" r
        SET department_id = COALESCE(p.pick_department_id, cu.department_id),
            department_name = COALESCE(NULLIF(btrim(p.pick_department_name), ''), NULLIF(btrim(d.name), ''))
        FROM "apps_kuaizhizao_production_returns" r2
        LEFT JOIN "apps_kuaizhizao_production_pickings" p
               ON p.id = r2.picking_id AND p.tenant_id = r2.tenant_id
        LEFT JOIN "core_users" cu ON cu.id = r2.created_by
        LEFT JOIN "core_departments" d
               ON d.id = cu.department_id AND d.deleted_at IS NULL
        WHERE r2.id = r.id
          AND r.department_id IS NULL
          AND (p.pick_department_id IS NOT NULL OR d.id IS NOT NULL);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_production_returns"
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";

        ALTER TABLE "apps_kuaizhizao_production_return_items"
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_production_picking_items"
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "line_no";
    """
