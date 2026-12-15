"""批次 1 建议项：销售链业务员 id 存量回填（只填空值，迁移 1115 的补充）。

- 销售合同、销售订单里仍有「有业务员姓名、没有业务员 id」的行：按租户内用户姓名
  （full_name / username）唯一匹配回填 id；匹配不上或匹配到多个的保留原文、id 留空。
- 销售订单业务员为空的存量行回填为创建人（与建单逻辑、迁移 1099 对报价单的处理一致）：
  列表「我的」与数据范围按业务员过滤，业务员为空的单据对制单人不可见。
- 上面两步之后，部门仍为空的取业务员所在部门；下游单据（发货通知 / 销售出库 / 销售退货 /
  送货单 / 销售变更单）业务员仍为空而来源订单已有业务员的，从来源订单带业务员 / 部门快照。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        -- 有姓名、没有 id：按租户内用户姓名唯一匹配
        UPDATE "apps_kuaizhizao_sales_contracts" t
        SET salesman_id = m.uid
        FROM (
            SELECT c.id, MIN(u.id) AS uid
            FROM "apps_kuaizhizao_sales_contracts" c
            JOIN "core_users" u
              ON u.tenant_id = c.tenant_id AND u.deleted_at IS NULL
             AND (u.full_name = c.salesman_name OR u.username = c.salesman_name)
            WHERE c.deleted_at IS NULL AND c.salesman_id IS NULL
              AND COALESCE(c.salesman_name, '') <> ''
            GROUP BY c.id
            HAVING count(DISTINCT u.id) = 1
        ) m
        WHERE t.id = m.id;
        UPDATE "apps_kuaizhizao_sales_orders" t
        SET salesman_id = m.uid
        FROM (
            SELECT o.id, MIN(u.id) AS uid
            FROM "apps_kuaizhizao_sales_orders" o
            JOIN "core_users" u
              ON u.tenant_id = o.tenant_id AND u.deleted_at IS NULL
             AND (u.full_name = o.salesman_name OR u.username = o.salesman_name)
            WHERE o.deleted_at IS NULL AND o.salesman_id IS NULL
              AND COALESCE(o.salesman_name, '') <> ''
            GROUP BY o.id
            HAVING count(DISTINCT u.id) = 1
        ) m
        WHERE t.id = m.id;

        -- 销售订单业务员为空：回填创建人（姓名快照取制单人姓名）
        UPDATE "apps_kuaizhizao_sales_orders"
            SET "salesman_id" = "created_by",
                "salesman_name" = COALESCE(NULLIF("created_by_name", ''), '未知')
            WHERE "deleted_at" IS NULL
              AND "salesman_id" IS NULL
              AND "created_by" IS NOT NULL
              AND COALESCE("salesman_name", '') = '';

        -- 部门仍为空的：取业务员所在部门
        UPDATE "apps_kuaizhizao_sales_contracts" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.salesman_id AND d.deleted_at IS NULL AND t.department_id IS NULL;
        UPDATE "apps_kuaizhizao_sales_orders" t
        SET department_id = d.id, department_name = d.name
        FROM "core_users" u JOIN "core_departments" d ON d.id = u.department_id
        WHERE u.id = t.salesman_id AND d.deleted_at IS NULL AND t.department_id IS NULL;

        -- 下游单据：从来源销售订单带业务员 / 部门
        UPDATE "apps_kuaizhizao_sales_order_change_orders" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.source_order_id AND t.deleted_at IS NULL
          AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_shipment_notices" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.sales_order_id AND t.deleted_at IS NULL
          AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_deliveries" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.sales_order_id AND t.deleted_at IS NULL
          AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_returns" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.sales_order_id AND t.deleted_at IS NULL
          AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_delivery_notices" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_orders" o
        WHERE o.id = t.sales_order_id AND t.deleted_at IS NULL
          AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_returns" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_deliveries" s
        JOIN "apps_kuaizhizao_sales_orders" o ON o.id = s.sales_order_id
        WHERE s.id = t.sales_delivery_id AND t.deleted_at IS NULL
          AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
        UPDATE "apps_kuaizhizao_delivery_notices" t
        SET salesman_id = o.salesman_id, salesman_name = o.salesman_name,
            department_id = o.department_id, department_name = o.department_name
        FROM "apps_kuaizhizao_sales_deliveries" s
        JOIN "apps_kuaizhizao_sales_orders" o ON o.id = s.sales_order_id
        WHERE s.id = t.sales_delivery_id AND t.deleted_at IS NULL
          AND t.salesman_id IS NULL AND o.salesman_id IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 数据回填不可逆：无法区分「原本为空」与「本迁移回填」的行，降级不做任何事
    return "SELECT 1;"
