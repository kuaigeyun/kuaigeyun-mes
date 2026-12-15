"""批次 1 建议项：销售链单据表头「业务员 / 部门」快照落列（id + 姓名 / 名称快照）。

报价 / 合同 / 销售订单加部门；销售变更单 / 发货通知 / 销售出库 / 销售退货 / 送货单加业务员与部门。
存量回填（只填空值）：来源单据的部门取业务员所在部门、其次制单人所在部门；下游单据取来源销售订单上的业务员 / 部门。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_quotations"
        ADD COLUMN IF NOT EXISTS "department_id" INT,
        ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_sales_contracts"
        ADD COLUMN IF NOT EXISTS "department_id" INT,
        ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_sales_orders"
        ADD COLUMN IF NOT EXISTS "department_id" INT,
        ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_sales_order_change_orders"
        ADD COLUMN IF NOT EXISTS "salesman_id" INT,
        ADD COLUMN IF NOT EXISTS "salesman_name" VARCHAR(100),
        ADD COLUMN IF NOT EXISTS "department_id" INT,
        ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_shipment_notices"
        ADD COLUMN IF NOT EXISTS "salesman_id" INT,
        ADD COLUMN IF NOT EXISTS "salesman_name" VARCHAR(100),
        ADD COLUMN IF NOT EXISTS "department_id" INT,
        ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_sales_deliveries"
        ADD COLUMN IF NOT EXISTS "salesman_id" INT,
        ADD COLUMN IF NOT EXISTS "salesman_name" VARCHAR(100),
        ADD COLUMN IF NOT EXISTS "department_id" INT,
        ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_sales_returns"
        ADD COLUMN IF NOT EXISTS "salesman_id" INT,
        ADD COLUMN IF NOT EXISTS "salesman_name" VARCHAR(100),
        ADD COLUMN IF NOT EXISTS "department_id" INT,
        ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_delivery_notices"
        ADD COLUMN IF NOT EXISTS "salesman_id" INT,
        ADD COLUMN IF NOT EXISTS "salesman_name" VARCHAR(100),
        ADD COLUMN IF NOT EXISTS "department_id" INT,
        ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_sales_orders"."department_id" IS '部门ID（建单时取业务员所在部门，没有则取制单人所在部门）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_orders"."department_name" IS '部门名称快照';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_deliveries"."salesman_id" IS '业务员ID（来源销售订单）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_deliveries"."salesman_name" IS '业务员姓名快照';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_deliveries"."department_id" IS '部门ID（来源销售订单）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_deliveries"."department_name" IS '部门名称快照';

        -- 来源单据：报价 / 合同 / 订单的部门先取业务员所在部门
        UPDATE "apps_kuaizhizao_quotations" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.salesman_id AND d.deleted_at IS NULL AND t.department_id IS NULL;
        UPDATE "apps_kuaizhizao_sales_contracts" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.salesman_id AND d.deleted_at IS NULL AND t.department_id IS NULL;
        UPDATE "apps_kuaizhizao_sales_orders" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.salesman_id AND d.deleted_at IS NULL AND t.department_id IS NULL;

        -- 来源单据：没有业务员、或业务员用户没有部门时，取制单人所在部门
        UPDATE "apps_kuaizhizao_quotations" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.created_by AND d.deleted_at IS NULL AND t.department_id IS NULL;
        UPDATE "apps_kuaizhizao_sales_contracts" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.created_by AND d.deleted_at IS NULL AND t.department_id IS NULL;
        UPDATE "apps_kuaizhizao_sales_orders" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.created_by AND d.deleted_at IS NULL AND t.department_id IS NULL;

        -- 订单评审：发起部门为空的取发起人所在部门，其次业务员所在部门
        UPDATE "apps_kuaizhizao_sales_reviews" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.created_by AND d.deleted_at IS NULL AND t.department_id IS NULL;
        UPDATE "apps_kuaizhizao_sales_reviews" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.salesman_id AND d.deleted_at IS NULL AND t.department_id IS NULL;

        -- 下游单据：从来源销售订单带业务员 / 部门
        UPDATE "apps_kuaizhizao_sales_order_change_orders" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.source_order_id AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_shipment_notices" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.sales_order_id AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_deliveries" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.sales_order_id AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_returns" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.sales_order_id AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_delivery_notices" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.sales_order_id AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;

        -- 下游单据第二遍：表头没挂订单、但挂了出库单的，经出库单找到订单
        UPDATE "apps_kuaizhizao_sales_returns" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_deliveries" s
        JOIN "apps_kuaizhizao_sales_orders" o ON o.id = s.sales_order_id
        WHERE s.id = t.sales_delivery_id AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_delivery_notices" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_deliveries" s
        JOIN "apps_kuaizhizao_sales_orders" o ON o.id = s.sales_order_id
        WHERE s.id = t.sales_delivery_id AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_delivery_notices"
        DROP COLUMN IF EXISTS "department_name", DROP COLUMN IF EXISTS "department_id",
        DROP COLUMN IF EXISTS "salesman_name", DROP COLUMN IF EXISTS "salesman_id";
        ALTER TABLE "apps_kuaizhizao_sales_returns"
        DROP COLUMN IF EXISTS "department_name", DROP COLUMN IF EXISTS "department_id",
        DROP COLUMN IF EXISTS "salesman_name", DROP COLUMN IF EXISTS "salesman_id";
        ALTER TABLE "apps_kuaizhizao_sales_deliveries"
        DROP COLUMN IF EXISTS "department_name", DROP COLUMN IF EXISTS "department_id",
        DROP COLUMN IF EXISTS "salesman_name", DROP COLUMN IF EXISTS "salesman_id";
        ALTER TABLE "apps_kuaizhizao_shipment_notices"
        DROP COLUMN IF EXISTS "department_name", DROP COLUMN IF EXISTS "department_id",
        DROP COLUMN IF EXISTS "salesman_name", DROP COLUMN IF EXISTS "salesman_id";
        ALTER TABLE "apps_kuaizhizao_sales_order_change_orders"
        DROP COLUMN IF EXISTS "department_name", DROP COLUMN IF EXISTS "department_id",
        DROP COLUMN IF EXISTS "salesman_name", DROP COLUMN IF EXISTS "salesman_id";
        ALTER TABLE "apps_kuaizhizao_sales_orders"
        DROP COLUMN IF EXISTS "department_name", DROP COLUMN IF EXISTS "department_id";
        ALTER TABLE "apps_kuaizhizao_sales_contracts"
        DROP COLUMN IF EXISTS "department_name", DROP COLUMN IF EXISTS "department_id";
        ALTER TABLE "apps_kuaizhizao_quotations"
        DROP COLUMN IF EXISTS "department_name", DROP COLUMN IF EXISTS "department_id";
    """
