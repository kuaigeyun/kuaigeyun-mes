"""批次 3 仓储必填项（三）：借料 / 还料的行号、经办人、部门关联与还料行双计量。

借料单表头的部门只有一列手填文本，没有经办人；借料明细没有行号，也不记所借批号的生产日期；
还料单表头没有部门和经办人；还料明细模型没挂双计量（表里有列但建单时没写）、没有行号和生产日期。
还料行靠「按物料取第一条借料行」反查来源行，同一物料多行借料时归还是错行；归还仓取借料单表头仓，
多仓借料时还到了别的仓。

现在：
- 借料 / 还料表头记录部门（id + 名称快照；借料的 department 文本列保留作名称快照）与经办人
  （id + 姓名快照，没传时取制单人；还料的部门没传时取来源借料单）；
- 借料 / 还料明细记录行号（请求体没带按明细顺序）、所借批号的生产日期快照；
- 还料行挂双计量三字段，没填时随借料行（副数量按归还比例折算）；
- 还料行只按请求体的 borrow_item_id 回链来源行，没传时物料在借料单里唯一才认；确认归还按行仓库入库。

存量回填：行号按单据内顺序；借料部门按文本在租户内唯一匹配，没文本取借料人、其次制单人所在部门
（匹配不上 / 同名多个：id 留空、原文保留）；经办人取制单人；还料部门随来源借料单，经办人取制单人；
还料行的生产日期 / 有效期 / 双计量随关联的借料行回填（只补空值）；带批号的借料行按批号档案补生产日期。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_material_borrows"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "operator_id" INT,
            ADD COLUMN IF NOT EXISTS "operator_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_material_borrows"."department_id" IS '部门ID（department 文本是名称快照）';
        COMMENT ON COLUMN "apps_kuaizhizao_material_borrows"."operator_id" IS '经办人ID（没传时取制单人）';
        COMMENT ON COLUMN "apps_kuaizhizao_material_borrows"."operator_name" IS '经办人姓名快照';

        ALTER TABLE "apps_kuaizhizao_material_borrow_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "production_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_material_borrow_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_material_borrow_items"."production_date" IS '生产日期（所借批号快照）';

        ALTER TABLE "apps_kuaizhizao_material_returns"
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "operator_id" INT,
            ADD COLUMN IF NOT EXISTS "operator_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_material_returns"."department_id" IS '部门ID（没传时取来源借料单的部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_material_returns"."department_name" IS '部门名称快照';
        COMMENT ON COLUMN "apps_kuaizhizao_material_returns"."operator_id" IS '经办人ID（没传时取制单人）';
        COMMENT ON COLUMN "apps_kuaizhizao_material_returns"."operator_name" IS '经办人姓名快照';

        ALTER TABLE "apps_kuaizhizao_material_return_items"
            ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
            ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8),
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "production_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_material_return_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_material_return_items"."production_date" IS '生产日期（随借料行带回）';

        UPDATE "apps_kuaizhizao_material_borrow_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY borrow_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_material_borrow_items"
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_material_return_items" i
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY return_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_material_return_items"
        ) src
        WHERE src.id = i.id;

        UPDATE "apps_kuaizhizao_material_borrows" b
        SET department_id = src.department_id
        FROM (
            SELECT x.id,
                   CASE
                       WHEN NULLIF(btrim(x.department), '') IS NULL THEN COALESCE(bd.id, cd.id)
                       ELSE m.department_id
                   END AS department_id
            FROM "apps_kuaizhizao_material_borrows" x
            LEFT JOIN (
                SELECT b2.id, MIN(d.id) AS department_id
                FROM "apps_kuaizhizao_material_borrows" b2
                JOIN "core_departments" d
                  ON d.tenant_id = b2.tenant_id AND d.deleted_at IS NULL
                 AND d.name = btrim(b2.department)
                GROUP BY b2.id
                HAVING COUNT(*) = 1
            ) m ON m.id = x.id
            LEFT JOIN "core_users" bu ON bu.id = x.borrower_id
            LEFT JOIN "core_departments" bd ON bd.id = bu.department_id AND bd.deleted_at IS NULL
            LEFT JOIN "core_users" cu ON cu.id = x.created_by
            LEFT JOIN "core_departments" cd ON cd.id = cu.department_id AND cd.deleted_at IS NULL
        ) src
        WHERE src.id = b.id
          AND src.department_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_material_returns" r
        SET department_id = b.department_id,
            department_name = COALESCE(NULLIF(btrim(b.department), ''), d.name)
        FROM "apps_kuaizhizao_material_borrows" b
        LEFT JOIN "core_departments" d ON d.id = b.department_id
        WHERE b.id = r.borrow_id
          AND r.department_id IS NULL
          AND (b.department_id IS NOT NULL OR NULLIF(btrim(b.department), '') IS NOT NULL);

        UPDATE "apps_kuaizhizao_material_borrows"
        SET operator_id = created_by,
            operator_name = created_by_name
        WHERE operator_id IS NULL
          AND created_by IS NOT NULL;

        UPDATE "apps_kuaizhizao_material_returns"
        SET operator_id = created_by,
            operator_name = created_by_name
        WHERE operator_id IS NULL
          AND created_by IS NOT NULL;

        UPDATE "apps_kuaizhizao_material_borrow_items" i
        SET production_date = src.production_date
        FROM (
            SELECT DISTINCT ON (tenant_id, material_id, batch_no)
                tenant_id, material_id, batch_no, production_date
            FROM "apps_master_data_material_batches"
            WHERE deleted_at IS NULL
                AND NULLIF(btrim(batch_no), '') IS NOT NULL
            ORDER BY tenant_id, material_id, batch_no, (production_date IS NULL), id
        ) src
        WHERE src.tenant_id = i.tenant_id
          AND src.material_id = i.material_id
          AND src.batch_no = i.batch_number
          AND i.production_date IS NULL
          AND src.production_date IS NOT NULL;

        UPDATE "apps_kuaizhizao_material_return_items" i
        SET production_date = COALESCE(i.production_date, bi.production_date),
            expiry_date = COALESCE(i.expiry_date, bi.expiry_date),
            aux_unit = COALESCE(i.aux_unit, bi.aux_unit),
            unit_conversion_rate = COALESCE(i.unit_conversion_rate, bi.unit_conversion_rate),
            aux_quantity = COALESCE(
                i.aux_quantity,
                CASE
                    WHEN bi.aux_quantity IS NOT NULL AND bi.borrow_quantity > 0
                    THEN round(bi.aux_quantity * i.return_quantity / bi.borrow_quantity, 4)
                END
            )
        FROM "apps_kuaizhizao_material_borrow_items" bi
        WHERE bi.id = i.borrow_item_id;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_material_return_items"
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_material_returns"
            DROP COLUMN IF EXISTS "operator_name",
            DROP COLUMN IF EXISTS "operator_id",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";

        ALTER TABLE "apps_kuaizhizao_material_borrow_items"
            DROP COLUMN IF EXISTS "production_date",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_material_borrows"
            DROP COLUMN IF EXISTS "operator_name",
            DROP COLUMN IF EXISTS "operator_id",
            DROP COLUMN IF EXISTS "department_id";
    """
