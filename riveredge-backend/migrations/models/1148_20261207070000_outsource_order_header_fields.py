"""批次 5 委外（一）：委外工单 / 工序委外的表头补列与存量回填。

委外工单、工序委外一直没有单据日期、产品规格型号 / 单位、币种 / 汇率 / 价格类型 / 税率 / 未税金额 / 税额、
经办部门、供应商联系人；委外工单还缺需求日期与销售订单 / 客户（需求计算生成时来源需求所属的销售订单没带过来），
工序委外缺工单产品与工单的销售订单 / 客户 / 需求日期（列表为此每次回查工单）。

现在两张表加这些可空列。存量只补空值，口径与建单一致：
- 单据日期：创建时间当天（站点时区）；
- 委外工单产品规格型号 / 单位：物料主数据（单位写成单位目录里的名称）；
- 供应商联系人 / 电话：这里取的是供应商表的 legacy 单联系人头字段（contact_person / phone），
  与采购单据「只认 contacts 明细」的真源不一致，迁移 1151 已改按 contacts 明细首行更正；
- 委外工单需求日期：需求计算生成的单据（带需求行）取计划结束时间（与生成时的 required_date = planned_end_date 一致）；
- 委外工单销售订单 / 客户 / 客户订单号 / 项目名称：需求行所属需求头是销售订单来源时取销售订单
  （手工建单的不动）；
- 工序委外：产品、生产部门、销售订单 / 客户 / 客户订单号 / 项目名称、需求日期从来源工单的快照原样带，
  产品规格型号优先工单快照、单位取物料主数据。
税率、币种、价格类型、未税金额 / 税额不回填（存量单价口径未知，不猜）；
已删除的单据只补单据日期，其余不动。
"""

from tortoise import BaseDBAsyncClient

_W = "apps_kuaizhizao_outsource_work_orders"
_O = "apps_kuaizhizao_outsource_orders"
_M = "apps_master_data_materials"
_S = "apps_master_data_suppliers"
_WO = "apps_kuaizhizao_work_orders"
_DI = "apps_kuaizhizao_demand_items"
_D = "apps_kuaizhizao_demands"
_SO = "apps_kuaizhizao_sales_orders"

# 产品单位：物料基础单位写成单位目录里的名称（与建单时 material_snapshot_unit_name 一致）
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
        ALTER TABLE "{_W}"
            ADD COLUMN IF NOT EXISTS "order_date" DATE,
            ADD COLUMN IF NOT EXISTS "required_date" TIMESTAMPTZ,
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10),
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(8,4),
            ADD COLUMN IF NOT EXISTS "price_type" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(5,2),
            ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "tax_amount" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_contact" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_phone" VARCHAR(30),
            ADD COLUMN IF NOT EXISTS "sales_order_id" INT,
            ADD COLUMN IF NOT EXISTS "sales_order_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "customer_id" INT,
            ADD COLUMN IF NOT EXISTS "customer_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "customer_order_no" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "project_name" VARCHAR(200);

        ALTER TABLE "{_O}"
            ADD COLUMN IF NOT EXISTS "order_date" DATE,
            ADD COLUMN IF NOT EXISTS "required_date" TIMESTAMPTZ,
            ADD COLUMN IF NOT EXISTS "product_id" INT,
            ADD COLUMN IF NOT EXISTS "product_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "product_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10),
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(8,4),
            ADD COLUMN IF NOT EXISTS "price_type" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(5,2),
            ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "tax_amount" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_contact" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_phone" VARCHAR(30),
            ADD COLUMN IF NOT EXISTS "sales_order_id" INT,
            ADD COLUMN IF NOT EXISTS "sales_order_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "customer_id" INT,
            ADD COLUMN IF NOT EXISTS "customer_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "customer_order_no" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "project_name" VARCHAR(200);

        UPDATE "{_W}"
        SET order_date = COALESCE(order_date, (created_at AT TIME ZONE '{tz}')::date)
        WHERE order_date IS NULL;

        UPDATE "{_W}" w
        SET product_spec = COALESCE(w.product_spec, NULLIF(btrim(m.specification), '')),
            product_model = COALESCE(w.product_model, NULLIF(btrim(m.model), '')),
            product_unit = COALESCE(w.product_unit, {unit})
        FROM "{_M}" m
        WHERE m.id = w.product_id AND m.tenant_id = w.tenant_id
          AND w.deleted_at IS NULL
          AND (w.product_spec IS NULL OR w.product_model IS NULL OR w.product_unit IS NULL);

        UPDATE "{_W}" w
        SET supplier_contact = COALESCE(NULLIF(btrim(w.supplier_contact), ''), LEFT(NULLIF(btrim(s.contact_person), ''), 100)),
            supplier_phone = COALESCE(NULLIF(btrim(w.supplier_phone), ''), LEFT(NULLIF(btrim(s.phone), ''), 30))
        FROM "{_S}" s
        WHERE s.id = w.supplier_id AND s.tenant_id = w.tenant_id
          AND w.deleted_at IS NULL
          AND (w.supplier_contact IS NULL OR w.supplier_phone IS NULL);

        UPDATE "{_W}" w
        SET required_date = w.planned_end_date
        WHERE w.deleted_at IS NULL AND w.required_date IS NULL
          AND w.demand_item_id IS NOT NULL AND w.planned_end_date IS NOT NULL;

        UPDATE "{_W}" w
        SET sales_order_id = COALESCE(w.sales_order_id, so.id),
            sales_order_code = COALESCE(NULLIF(btrim(w.sales_order_code), ''), LEFT(NULLIF(btrim(so.order_code), ''), 50)),
            customer_id = CASE
                WHEN w.customer_id IS NULL AND NULLIF(btrim(w.customer_name), '') IS NULL THEN so.customer_id
                ELSE w.customer_id
            END,
            customer_name = CASE
                WHEN w.customer_id IS NULL AND NULLIF(btrim(w.customer_name), '') IS NULL
                    THEN LEFT(NULLIF(btrim(so.customer_name), ''), 200)
                ELSE w.customer_name
            END,
            customer_order_no = COALESCE(
                NULLIF(btrim(w.customer_order_no), ''),
                LEFT(COALESCE(NULLIF(btrim(so.customer_order_no), ''), NULLIF(btrim(so.order_code), '')), 100)),
            project_name = COALESCE(NULLIF(btrim(w.project_name), ''), LEFT(NULLIF(btrim(so.project_name), ''), 200))
        FROM "{_DI}" di
        JOIN "{_D}" d ON d.id = di.demand_id AND d.tenant_id = di.tenant_id
        JOIN "{_SO}" so ON so.id = d.source_id AND so.tenant_id = di.tenant_id
        WHERE di.id = w.demand_item_id AND di.tenant_id = w.tenant_id
          AND d.demand_type = 'sales_order' AND d.source_type = 'sales_order'
          AND so.deleted_at IS NULL AND w.deleted_at IS NULL;

        UPDATE "{_O}"
        SET order_date = COALESCE(order_date, (created_at AT TIME ZONE '{tz}')::date)
        WHERE order_date IS NULL;

        UPDATE "{_O}" o
        SET product_id = w.product_id,
            product_code = LEFT(NULLIF(btrim(w.product_code), ''), 50),
            product_name = LEFT(NULLIF(btrim(w.product_name), ''), 200),
            product_spec = COALESCE(NULLIF(btrim(w.product_spec), ''), NULLIF(btrim(m.specification), '')),
            product_model = COALESCE(NULLIF(btrim(w.product_model), ''), NULLIF(btrim(m.model), '')),
            product_unit = {unit},
            department_id = w.manufacturing_department_id,
            department_name = LEFT(NULLIF(btrim(w.manufacturing_department_name), ''), 100),
            sales_order_id = w.sales_order_id,
            sales_order_code = LEFT(NULLIF(btrim(w.sales_order_code), ''), 50),
            customer_id = w.customer_id,
            customer_name = LEFT(NULLIF(btrim(w.customer_name), ''), 200),
            customer_order_no = LEFT(NULLIF(btrim(w.customer_order_no), ''), 100),
            project_name = LEFT(NULLIF(btrim(w.project_name), ''), 200),
            required_date = w.required_date
        FROM "{_WO}" w
        LEFT JOIN "{_M}" m ON m.id = w.product_id AND m.tenant_id = w.tenant_id
        WHERE w.id = o.work_order_id AND w.tenant_id = o.tenant_id
          AND w.deleted_at IS NULL AND o.deleted_at IS NULL
          AND o.product_id IS NULL;

        UPDATE "{_O}" o
        SET supplier_contact = COALESCE(NULLIF(btrim(o.supplier_contact), ''), LEFT(NULLIF(btrim(s.contact_person), ''), 100)),
            supplier_phone = COALESCE(NULLIF(btrim(o.supplier_phone), ''), LEFT(NULLIF(btrim(s.phone), ''), 30))
        FROM "{_S}" s
        WHERE s.id = o.supplier_id AND s.tenant_id = o.tenant_id
          AND o.deleted_at IS NULL
          AND (o.supplier_contact IS NULL OR o.supplier_phone IS NULL);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE "{_W}"
            DROP COLUMN IF EXISTS "order_date",
            DROP COLUMN IF EXISTS "required_date",
            DROP COLUMN IF EXISTS "product_spec",
            DROP COLUMN IF EXISTS "product_model",
            DROP COLUMN IF EXISTS "product_unit",
            DROP COLUMN IF EXISTS "currency",
            DROP COLUMN IF EXISTS "exchange_rate",
            DROP COLUMN IF EXISTS "price_type",
            DROP COLUMN IF EXISTS "tax_rate",
            DROP COLUMN IF EXISTS "net_amount",
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "supplier_contact",
            DROP COLUMN IF EXISTS "supplier_phone",
            DROP COLUMN IF EXISTS "sales_order_id",
            DROP COLUMN IF EXISTS "sales_order_code",
            DROP COLUMN IF EXISTS "customer_id",
            DROP COLUMN IF EXISTS "customer_name",
            DROP COLUMN IF EXISTS "customer_order_no",
            DROP COLUMN IF EXISTS "project_name";

        ALTER TABLE "{_O}"
            DROP COLUMN IF EXISTS "order_date",
            DROP COLUMN IF EXISTS "required_date",
            DROP COLUMN IF EXISTS "product_id",
            DROP COLUMN IF EXISTS "product_code",
            DROP COLUMN IF EXISTS "product_name",
            DROP COLUMN IF EXISTS "product_spec",
            DROP COLUMN IF EXISTS "product_model",
            DROP COLUMN IF EXISTS "product_unit",
            DROP COLUMN IF EXISTS "currency",
            DROP COLUMN IF EXISTS "exchange_rate",
            DROP COLUMN IF EXISTS "price_type",
            DROP COLUMN IF EXISTS "tax_rate",
            DROP COLUMN IF EXISTS "net_amount",
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "supplier_contact",
            DROP COLUMN IF EXISTS "supplier_phone",
            DROP COLUMN IF EXISTS "sales_order_id",
            DROP COLUMN IF EXISTS "sales_order_code",
            DROP COLUMN IF EXISTS "customer_id",
            DROP COLUMN IF EXISTS "customer_name",
            DROP COLUMN IF EXISTS "customer_order_no",
            DROP COLUMN IF EXISTS "project_name";
    """
