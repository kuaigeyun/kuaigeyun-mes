"""批次 4-7 计划族与异常记录族：行号 / 来源行回链 / 部门 / 附件 / 处理说明。

加列（全部可空，不改既有列）：

- 销售预测明细：line_no。此前明细没有行号，页面按预测日期排序显示，录入顺序无处可依。
- 需求明细：line_no、source_item_id（来源行回链：销售订单行 / 销售预测明细行 id）。
- 需求表头：department_id / department_name、attachments。销售订单下推需求时代码一直在传部门，
  但需求模型没有这两列（Tortoise 对未定义字段静默丢弃），部门在订单→需求这一步实际丢了。
- 滚动计划：published_by_name（发布人姓名快照，与 published_by 成对）。
- 缺料异常：material_spec、material_unit、handle_remarks。
- 交期延期异常：handle_remarks。
  处理异常时填的说明此前直接覆盖 remarks（现场提报 / 检测备注），处理过程的信息冲掉了提报信息。

存量回填（只补空值）：

- 销售预测明细行号：按（预测头，预测日期，id）——与回填前的显示顺序一致。
- 需求明细行号：按（需求头，id）。
- 需求明细来源行：只在「需求数与上游明细数一致」且同位置物料相同时按位置对应（数量不一致说明
  下推时有行被过滤，无法可靠对应，留空）。销售订单行按 id 升序、销售预测明细按 id 升序，
  与回填前建需求的取数顺序相同。
- 需求部门：销售订单下推的需求取来源订单的部门。
- 滚动计划发布人姓名：按用户主数据（full_name，空则 username）。
- 缺料异常规格：取物料主数据。单位不回填——三个数量当时用的是 BOM 需求单位，无从得知；
  仍开放的异常会在下次检测更新时补上单位。
"""

from tortoise import BaseDBAsyncClient

_SFI = "apps_kuaizhizao_sales_forecast_items"
_DI = "apps_kuaizhizao_demand_items"
_D = "apps_kuaizhizao_demands"
_SOI = "apps_kuaizhizao_sales_order_items"
_SO = "apps_kuaizhizao_sales_orders"
_RSP = "apps_kuaizhizao_rolling_schedule_plans"
_U = "core_users"
_MSE = "apps_kuaizhizao_material_shortage_exceptions"
_DDE = "apps_kuaizhizao_delivery_delay_exceptions"
_M = "apps_master_data_materials"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE {_SFI}
            ADD COLUMN IF NOT EXISTS "line_no" INT;

        ALTER TABLE {_DI}
            ADD COLUMN IF NOT EXISTS "line_no" INT,
            ADD COLUMN IF NOT EXISTS "source_item_id" INT;

        ALTER TABLE {_D}
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        ALTER TABLE {_RSP}
            ADD COLUMN IF NOT EXISTS "published_by_name" VARCHAR(100);

        ALTER TABLE {_MSE}
            ADD COLUMN IF NOT EXISTS "material_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "material_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "handle_remarks" TEXT;

        ALTER TABLE {_DDE}
            ADD COLUMN IF NOT EXISTS "handle_remarks" TEXT;

        -- 销售预测明细行号：与回填前的显示顺序（预测日期升序）一致
        UPDATE {_SFI} t
        SET line_no = s.rn
        FROM (
            SELECT id,
                   ROW_NUMBER() OVER (PARTITION BY forecast_id ORDER BY forecast_date, id) AS rn
            FROM {_SFI}
        ) s
        WHERE s.id = t.id AND t.line_no IS NULL;

        -- 需求明细行号
        UPDATE {_DI} t
        SET line_no = s.rn
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY demand_id ORDER BY id) AS rn
            FROM {_DI}
        ) s
        WHERE s.id = t.id AND t.line_no IS NULL;

        -- 需求明细来源行：销售订单下推的需求（行数一致 + 同位置物料相同才对应）
        UPDATE {_DI} di
        SET source_item_id = so.id
        FROM {_D} d
        JOIN (
            SELECT id, demand_id, material_id,
                   ROW_NUMBER() OVER (PARTITION BY demand_id ORDER BY id) AS rn,
                   COUNT(*) OVER (PARTITION BY demand_id) AS cnt
            FROM {_DI}
        ) x ON x.demand_id = d.id
        JOIN (
            SELECT id, sales_order_id, material_id,
                   ROW_NUMBER() OVER (PARTITION BY sales_order_id ORDER BY id) AS rn,
                   COUNT(*) OVER (PARTITION BY sales_order_id) AS cnt
            FROM {_SOI}
            WHERE deleted_at IS NULL
        ) so ON so.sales_order_id = d.source_id AND so.rn = x.rn
        WHERE di.id = x.id
          AND d.source_type = 'sales_order'
          AND di.source_item_id IS NULL
          AND x.cnt = so.cnt
          AND x.material_id = so.material_id;

        -- 需求明细来源行：销售预测下推的需求（行数一致 + 同位置物料相同才对应）
        UPDATE {_DI} di
        SET source_item_id = fi.id
        FROM {_D} d
        JOIN (
            SELECT id, demand_id, material_id,
                   ROW_NUMBER() OVER (PARTITION BY demand_id ORDER BY id) AS rn,
                   COUNT(*) OVER (PARTITION BY demand_id) AS cnt
            FROM {_DI}
        ) x ON x.demand_id = d.id
        JOIN (
            SELECT id, forecast_id, material_id,
                   ROW_NUMBER() OVER (PARTITION BY forecast_id ORDER BY id) AS rn,
                   COUNT(*) OVER (PARTITION BY forecast_id) AS cnt
            FROM {_SFI}
        ) fi ON fi.forecast_id = d.source_id AND fi.rn = x.rn
        WHERE di.id = x.id
          AND d.source_type = 'sales_forecast'
          AND di.source_item_id IS NULL
          AND x.cnt = fi.cnt
          AND x.material_id = fi.material_id;

        -- 需求部门：销售订单下推的需求取来源订单的部门
        UPDATE {_D} t
        SET department_id = o.department_id, department_name = o.department_name
        FROM {_SO} o
        WHERE o.id = t.source_id
          AND t.source_type = 'sales_order'
          AND t.department_id IS NULL
          AND o.department_id IS NOT NULL;

        -- 滚动计划发布人姓名快照
        UPDATE {_RSP} t
        SET published_by_name = COALESCE(NULLIF(u.full_name, ''), u.username)
        FROM {_U} u
        WHERE u.id = t.published_by
          AND u.tenant_id = t.tenant_id
          AND t.published_by IS NOT NULL
          AND t.published_by_name IS NULL;

        -- 缺料异常规格：取物料主数据（单位不回填，见模块说明）
        UPDATE {_MSE} t
        SET material_spec = LEFT(NULLIF(TRIM(m.specification), ''), 200)
        FROM {_M} m
        WHERE m.id = t.material_id
          AND m.tenant_id = t.tenant_id
          AND t.material_spec IS NULL
          AND NULLIF(TRIM(m.specification), '') IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE {_DDE}
            DROP COLUMN IF EXISTS "handle_remarks";

        ALTER TABLE {_MSE}
            DROP COLUMN IF EXISTS "handle_remarks",
            DROP COLUMN IF EXISTS "material_unit",
            DROP COLUMN IF EXISTS "material_spec";

        ALTER TABLE {_RSP}
            DROP COLUMN IF EXISTS "published_by_name";

        ALTER TABLE {_D}
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "department_id";

        ALTER TABLE {_DI}
            DROP COLUMN IF EXISTS "source_item_id",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE {_SFI}
            DROP COLUMN IF EXISTS "line_no";
    """
