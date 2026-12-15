"""批次 3 仓储必填项（二）：库存调拨的行号、行批号日期快照与经办部门。

调拨明细没有行号，也不记所调批号的生产日期 / 有效期（执行调拨时调入仓台账因此没有有效期）；
调拨单表头没有部门列；附件接口收了但建单 / 修改都没落库；明细的双计量建单时没写。

现在：
- 明细记录行号（请求体没带按明细顺序）与所调批号的生产日期 / 有效期快照（行上没给时按批号档案取）；
- 表头记录部门（id + 名称快照，没传时取制单人所在部门），附件落库；
- 执行调拨按行上的调出 / 调入库位扣减与加账（库内移位此前只按仓库过账，库位没动），
  双计量与批号有效期随行带到调入仓台账。

存量回填：行号按调拨单内顺序；部门取制单人所在部门；
带批号的行按批号档案回填生产日期 / 有效期（只补空值）。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_inventory_transfers"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_inventory_transfers"."department_id" IS '部门ID（没传时取制单人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_inventory_transfers"."department_name" IS '部门名称快照';

        ALTER TABLE "apps_kuaizhizao_inventory_transfer_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "production_date" DATE,
            ADD COLUMN IF NOT EXISTS "expiry_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_inventory_transfer_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_inventory_transfer_items"."production_date" IS '生产日期（所调批号快照）';
        COMMENT ON COLUMN "apps_kuaizhizao_inventory_transfer_items"."expiry_date" IS '有效期（所调批号快照）';

        UPDATE "apps_kuaizhizao_inventory_transfer_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY transfer_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_inventory_transfer_items"
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_inventory_transfers" t
        SET department_id = src.department_id,
            department_name = src.department_name
        FROM (
            SELECT x.id, d.id AS department_id, d.name AS department_name
            FROM (
                SELECT t2.id, cu.department_id
                FROM "apps_kuaizhizao_inventory_transfers" t2
                JOIN "core_users" cu ON cu.id = t2.created_by
            ) x
            JOIN "core_departments" d ON d.id = x.department_id AND d.deleted_at IS NULL
        ) src
        WHERE src.id = t.id;

        UPDATE "apps_kuaizhizao_inventory_transfer_items" i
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
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_inventory_transfer_items"
            DROP COLUMN IF EXISTS "expiry_date",
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_inventory_transfers"
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";
    """
