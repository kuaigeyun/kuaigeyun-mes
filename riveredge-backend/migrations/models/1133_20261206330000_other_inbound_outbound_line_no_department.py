"""批次 3 仓储必填项（一）：其他入库 / 其他出库的行号、行生产日期与其他入库的经办部门。

其他入库 / 其他出库明细没有行号与生产日期列；其他入库表头没有部门列（其他出库已有领用部门）。

现在：
- 两张单据的明细记录行号（请求体没带按明细顺序）与生产日期；
- 其他入库表头记录部门（id + 名称快照）：没传时取制单人所在部门，确认入库时仍为空的取入库人所在部门；
- 确认入库按行生产日期记台账生产日期（没录仍按入库日）。

存量回填：行号按单据内顺序；部门取入库人、其次制单人所在部门；
其他出库明细行仓库为空的取表头出库仓库（确认 / 撤回出库改为只认行仓库，不再回退表头）。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_other_inbounds"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_other_inbounds"."department_id" IS '部门ID（没传时取制单人、确认时取入库人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_other_inbounds"."department_name" IS '部门名称快照';

        ALTER TABLE "apps_kuaizhizao_other_inbound_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "production_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_other_inbound_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_other_inbound_items"."production_date" IS '生产日期';

        ALTER TABLE "apps_kuaizhizao_other_outbound_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "production_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_other_outbound_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_other_outbound_items"."production_date" IS '生产日期';

        UPDATE "apps_kuaizhizao_other_inbound_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY inbound_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_other_inbound_items"
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_other_outbound_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY outbound_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_other_outbound_items"
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_other_inbounds" h
        SET department_id = src.department_id,
            department_name = src.department_name
        FROM (
            SELECT x.id, d.id AS department_id, d.name AS department_name
            FROM (
                SELECT h2.id, COALESCE(ru.department_id, cu.department_id) AS department_id
                FROM "apps_kuaizhizao_other_inbounds" h2
                LEFT JOIN "core_users" ru ON ru.id = h2.receiver_id
                LEFT JOIN "core_users" cu ON cu.id = h2.created_by
            ) x
            JOIN "core_departments" d ON d.id = x.department_id AND d.deleted_at IS NULL
        ) src
        WHERE src.id = h.id;

        UPDATE "apps_kuaizhizao_other_outbound_items" i
        SET warehouse_id = h.warehouse_id,
            warehouse_name = h.warehouse_name
        FROM "apps_kuaizhizao_other_outbounds" h
        WHERE h.id = i.outbound_id
          AND i.warehouse_id IS NULL
          AND h.warehouse_id IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_other_outbound_items"
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_other_inbound_items"
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_other_inbounds"
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";
    """
