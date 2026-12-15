"""批次 4 生产（三）：报工记录、报废记录、返工单的对象快照、经办部门与日期。

报工记录一直不存工单产品：列表靠回查工单和物料主数据补产品名称 / 规格（每页两次查询），详情里根本看不到产品；
没有经办部门和附件；审计列创建人有八成是空的（记在 recorded_by 上）。
报废记录没有报废日期、产品规格型号 / 单位、经办部门和附件。
返工单没有单据日期、部门、单位；详情里的「车间」没有数据来源（模型没有车间列）。

现在：
- 报工记录记工单产品快照（id / 编码 / 名称取工单，规格型号 / 单位取物料主数据）、经办部门
  （生产人员所在部门，小组报工或生产人员没有部门时取记录人所在部门）、附件；创建人 = 记录人；
- 报废记录记报废日期（从报工创建时默认取报工时间当天）、产品规格型号 / 单位（取来源报工记录的快照）、
  经办部门（取来源报工记录）、附件；
- 返工单记返工日期（没填取建单当天）、原工单车间、经办部门（传了部门用部门主数据，没传取原工单生产部门，
  再没有取制单人所在部门）、产品规格型号 / 单位（取物料主数据）。

存量回填（只补空值）：报工产品取工单 + 物料主数据，部门按「生产人员 → 记录人」的所在部门；
报废日期取来源报工的报工时间当天（没有来源报工取创建时间），产品规格型号 / 单位取物料主数据，
部门取来源报工记录、其次制单人所在部门；返工日期取创建时间当天（站点时区），车间取原工单，
部门按「原工单生产部门 → 制单人」取。
"""

from tortoise import BaseDBAsyncClient

# 产品单位：物料基础单位写成单位目录里的名称（与工单接口 product_unit 口径一致）
_UNIT_NAME_SQL = """
        COALESCE(
            (SELECT u.name FROM "apps_master_data_units" u
              WHERE u.tenant_id = m.tenant_id AND u.deleted_at IS NULL AND u.is_active IS NOT FALSE
                AND u.name = m.base_unit
              ORDER BY u.external_sync_at DESC NULLS LAST, (u.code = u.name), u.id LIMIT 1),
            (SELECT COALESCE(NULLIF(u.name, ''), u.code) FROM "apps_master_data_units" u
              WHERE u.tenant_id = m.tenant_id AND u.deleted_at IS NULL
                AND u.code = m.base_unit
              LIMIT 1),
            NULLIF(btrim(m.base_unit), '')
        )"""


def _site_timezone_literal() -> str:
    """站点时区名（配置真源），用于把带时区的时间戳换算成业务日。"""
    from zoneinfo import ZoneInfo

    from core.utils.timezone_utils import site_timezone_name

    name = site_timezone_name()
    ZoneInfo(name)
    if "'" in name or "\\" in name:
        raise RuntimeError(f"站点时区名非法: {name!r}")
    return name


async def upgrade(db: BaseDBAsyncClient) -> str:
    tz = _site_timezone_literal()
    unit = _UNIT_NAME_SQL
    return f"""
        ALTER TABLE "apps_kuaizhizao_reporting_records"
            ADD COLUMN IF NOT EXISTS "product_id" INT,
            ADD COLUMN IF NOT EXISTS "product_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "product_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        ALTER TABLE "apps_kuaizhizao_scrap_records"
            ADD COLUMN IF NOT EXISTS "scrap_date" DATE,
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        ALTER TABLE "apps_kuaizhizao_rework_orders"
            ADD COLUMN IF NOT EXISTS "rework_date" DATE,
            ADD COLUMN IF NOT EXISTS "workshop_id" INT,
            ADD COLUMN IF NOT EXISTS "workshop_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_unit" VARCHAR(20);

        UPDATE "apps_kuaizhizao_reporting_records" r
        SET product_id = w.product_id,
            product_code = COALESCE(r.product_code, NULLIF(btrim(w.product_code), '')),
            product_name = COALESCE(r.product_name, NULLIF(btrim(w.product_name), ''))
        FROM "apps_kuaizhizao_work_orders" w
        WHERE w.id = r.work_order_id AND w.tenant_id = r.tenant_id
          AND r.deleted_at IS NULL AND r.product_id IS NULL;

        UPDATE "apps_kuaizhizao_reporting_records" r
        SET product_spec = COALESCE(r.product_spec, NULLIF(btrim(m.specification), '')),
            product_model = COALESCE(r.product_model, NULLIF(btrim(m.model), '')),
            product_unit = COALESCE(r.product_unit, {unit})
        FROM "apps_master_data_materials" m
        WHERE m.id = r.product_id AND m.tenant_id = r.tenant_id
          AND (r.product_spec IS NULL OR r.product_model IS NULL OR r.product_unit IS NULL);

        UPDATE "apps_kuaizhizao_reporting_records" r
        SET department_id = src.department_id,
            department_name = NULLIF(btrim(src.department_name), '')
        FROM (
            SELECT x.id AS rid, d.id AS department_id, d.name AS department_name
            FROM "apps_kuaizhizao_reporting_records" x
            JOIN LATERAL (
                SELECT dk.id, dk.name
                FROM (
                    SELECT 1 AS prio, u.department_id
                    FROM "core_users" u WHERE u.id = x.worker_id
                    UNION ALL
                    SELECT 2 AS prio, u.department_id
                    FROM "core_users" u WHERE u.id = x.recorded_by
                ) c
                JOIN "core_departments" dk
                  ON dk.id = c.department_id AND dk.deleted_at IS NULL
                ORDER BY c.prio
                LIMIT 1
            ) d ON TRUE
            WHERE x.deleted_at IS NULL AND x.department_id IS NULL
        ) src
        WHERE src.rid = r.id;

        UPDATE "apps_kuaizhizao_reporting_records"
        SET created_by = recorded_by,
            created_by_name = COALESCE(NULLIF(btrim(created_by_name), ''), NULLIF(btrim(recorded_by_name), ''))
        WHERE created_by IS NULL AND recorded_by IS NOT NULL;

        UPDATE "apps_kuaizhizao_scrap_records" s
        SET scrap_date = COALESCE(
                s.scrap_date,
                (COALESCE(rr.reported_at, s.created_at) AT TIME ZONE '{tz}')::date
            ),
            product_spec = COALESCE(s.product_spec, NULLIF(btrim(m.specification), '')),
            product_model = COALESCE(s.product_model, NULLIF(btrim(m.model), '')),
            product_unit = COALESCE(s.product_unit, {unit})
        FROM "apps_kuaizhizao_scrap_records" x
        LEFT JOIN "apps_kuaizhizao_reporting_records" rr
          ON rr.id = x.reporting_record_id AND rr.tenant_id = x.tenant_id
        LEFT JOIN "apps_master_data_materials" m
          ON m.id = x.product_id AND m.tenant_id = x.tenant_id
        WHERE x.id = s.id AND x.deleted_at IS NULL
          AND (
            s.scrap_date IS NULL OR s.product_spec IS NULL
            OR s.product_model IS NULL OR s.product_unit IS NULL
          );

        UPDATE "apps_kuaizhizao_scrap_records" s
        SET department_id = src.department_id,
            department_name = NULLIF(btrim(src.department_name), '')
        FROM (
            SELECT x.id AS sid, d.id AS department_id, d.name AS department_name
            FROM "apps_kuaizhizao_scrap_records" x
            LEFT JOIN "apps_kuaizhizao_reporting_records" rr
              ON rr.id = x.reporting_record_id AND rr.tenant_id = x.tenant_id
            JOIN LATERAL (
                SELECT dk.id, dk.name
                FROM (
                    SELECT 1 AS prio, rr.department_id
                    UNION ALL
                    SELECT 2 AS prio, u.department_id
                    FROM "core_users" u WHERE u.id = x.created_by
                ) c
                JOIN "core_departments" dk
                  ON dk.id = c.department_id AND dk.deleted_at IS NULL
                ORDER BY c.prio
                LIMIT 1
            ) d ON TRUE
            WHERE x.deleted_at IS NULL AND x.department_id IS NULL
        ) src
        WHERE src.sid = s.id;

        UPDATE "apps_kuaizhizao_rework_orders"
        SET rework_date = COALESCE(rework_date, (created_at AT TIME ZONE '{tz}')::date)
        WHERE rework_date IS NULL;

        UPDATE "apps_kuaizhizao_rework_orders" w
        SET workshop_id = COALESCE(w.workshop_id, wo.workshop_id),
            workshop_name = COALESCE(w.workshop_name, NULLIF(btrim(wo.workshop_name), ''))
        FROM "apps_kuaizhizao_work_orders" wo
        WHERE wo.id = w.original_work_order_id AND wo.tenant_id = w.tenant_id
          AND w.deleted_at IS NULL
          AND (w.workshop_id IS NULL OR w.workshop_name IS NULL);

        UPDATE "apps_kuaizhizao_rework_orders" w
        SET product_spec = COALESCE(w.product_spec, NULLIF(btrim(m.specification), '')),
            product_model = COALESCE(w.product_model, NULLIF(btrim(m.model), '')),
            product_unit = COALESCE(w.product_unit, {unit})
        FROM "apps_master_data_materials" m
        WHERE m.id = w.product_id AND m.tenant_id = w.tenant_id
          AND (w.product_spec IS NULL OR w.product_model IS NULL OR w.product_unit IS NULL);

        UPDATE "apps_kuaizhizao_rework_orders" w
        SET department_id = src.department_id,
            department_name = NULLIF(btrim(src.department_name), '')
        FROM (
            SELECT x.id AS wid, d.id AS department_id, d.name AS department_name
            FROM "apps_kuaizhizao_rework_orders" x
            LEFT JOIN "apps_kuaizhizao_work_orders" wo
              ON wo.id = x.original_work_order_id AND wo.tenant_id = x.tenant_id
            JOIN LATERAL (
                SELECT dk.id, dk.name
                FROM (
                    SELECT 1 AS prio, wo.manufacturing_department_id AS department_id
                    UNION ALL
                    SELECT 2 AS prio, u.department_id
                    FROM "core_users" u WHERE u.id = x.created_by
                ) c
                JOIN "core_departments" dk
                  ON dk.id = c.department_id AND dk.deleted_at IS NULL
                ORDER BY c.prio
                LIMIT 1
            ) d ON TRUE
            WHERE x.deleted_at IS NULL AND x.department_id IS NULL
        ) src
        WHERE src.wid = w.id;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_reporting_records"
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "product_unit",
            DROP COLUMN IF EXISTS "product_model",
            DROP COLUMN IF EXISTS "product_spec",
            DROP COLUMN IF EXISTS "product_name",
            DROP COLUMN IF EXISTS "product_code",
            DROP COLUMN IF EXISTS "product_id";

        ALTER TABLE "apps_kuaizhizao_scrap_records"
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "product_unit",
            DROP COLUMN IF EXISTS "product_model",
            DROP COLUMN IF EXISTS "product_spec",
            DROP COLUMN IF EXISTS "scrap_date";

        ALTER TABLE "apps_kuaizhizao_rework_orders"
            DROP COLUMN IF EXISTS "product_unit",
            DROP COLUMN IF EXISTS "product_model",
            DROP COLUMN IF EXISTS "product_spec",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "workshop_name",
            DROP COLUMN IF EXISTS "workshop_id",
            DROP COLUMN IF EXISTS "rework_date";
    """
