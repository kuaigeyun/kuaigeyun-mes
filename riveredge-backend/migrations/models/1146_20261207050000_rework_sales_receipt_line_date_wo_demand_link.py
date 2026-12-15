"""批次 4-8 收尾：需求计算工单的需求行回链 / 返工单销售与客户 / 收货通知行要求到货日。

加列（全部可空，不改既有列）：

- 返工单：sales_order_id / sales_order_code、customer_id / customer_name、customer_order_no、project_name。
  返工单此前没有销售与客户列，工单到返工单这一步客户与来源订单丢了。
- 收货通知明细：required_date。同一张采购订单各行交期不同时，通知行上此前不记行到货日，
  只有表头一个计划收货日期（联调库 74 行通知里有 7 行的订单行到货日与表头不同）。

存量回填（只补空值）：

- 工单 / 委外工单的需求行回链：按物料聚合生成的需求计算工单此前不带 demand_item_id，
  需求行与订单行的已转工单数量统计不到它们。只回填能严谨对应的：
  有需求计算到本单的关联、该计算单下同物料的生产类计算行唯一、
  该计算行只汇总自一个需求行且这个需求行仍在（多个需求行合并成一单的，单值列表达不了，留空）。
- 返工单销售与客户：取原工单。
- 收货通知行要求到货日：有订单行回链取订单行，没有取通知表头计划收货日期。
"""

from tortoise import BaseDBAsyncClient

_W = "apps_kuaizhizao_work_orders"
_OW = "apps_kuaizhizao_outsource_work_orders"
_RW = "apps_kuaizhizao_rework_orders"
_RI = "apps_kuaizhizao_receipt_notice_items"
_RN = "apps_kuaizhizao_receipt_notices"
_POI = "apps_kuaizhizao_purchase_order_items"
_DR = "apps_kuaizhizao_document_relations"
_CI = "apps_kuaizhizao_demand_computation_items"
_DI = "apps_kuaizhizao_demand_items"

# 生产类计算行：物料来源为自制 / 配置 / 委外
_PROD = "('Make', 'Configure', 'Outsource')"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE {_RW}
            ADD COLUMN IF NOT EXISTS "sales_order_id" INT,
            ADD COLUMN IF NOT EXISTS "sales_order_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "customer_id" INT,
            ADD COLUMN IF NOT EXISTS "customer_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "customer_order_no" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "project_name" VARCHAR(200);

        ALTER TABLE {_RI}
            ADD COLUMN IF NOT EXISTS "required_date" DATE;

        UPDATE {_W} w
        SET demand_item_id = src.demand_item_id
        FROM (
            SELECT DISTINCT ON (w2.id) w2.id, d.id AS demand_item_id
            FROM {_W} w2
            JOIN {_DR} r
              ON r.tenant_id = w2.tenant_id AND r.source_type = 'demand_computation'
             AND r.target_type = 'work_order' AND r.target_id = w2.id
            JOIN {_CI} ci
              ON ci.tenant_id = w2.tenant_id AND ci.computation_id = r.source_id
             AND ci.material_id = w2.product_id AND ci.material_source_type IN {_PROD}
            JOIN {_DI} d
              ON d.id = ((ci.demand_item_ids::jsonb)->>0)::BIGINT AND d.tenant_id = w2.tenant_id
            WHERE w2.demand_item_id IS NULL AND w2.deleted_at IS NULL
              AND ci.demand_item_ids IS NOT NULL
              AND jsonb_array_length(ci.demand_item_ids::jsonb) = 1
              AND (
                  SELECT COUNT(*)
                  FROM {_CI} c2
                  WHERE c2.tenant_id = w2.tenant_id AND c2.computation_id = r.source_id
                    AND c2.material_id = w2.product_id AND c2.material_source_type IN {_PROD}
              ) = 1
            ORDER BY w2.id, r.id
        ) src
        WHERE w.id = src.id;

        UPDATE {_OW} w
        SET demand_item_id = src.demand_item_id
        FROM (
            SELECT DISTINCT ON (w2.id) w2.id, d.id AS demand_item_id
            FROM {_OW} w2
            JOIN {_DR} r
              ON r.tenant_id = w2.tenant_id AND r.source_type = 'demand_computation'
             AND r.target_type = 'outsource_work_order' AND r.target_id = w2.id
            JOIN {_CI} ci
              ON ci.tenant_id = w2.tenant_id AND ci.computation_id = r.source_id
             AND ci.material_id = w2.product_id AND ci.material_source_type IN {_PROD}
            JOIN {_DI} d
              ON d.id = ((ci.demand_item_ids::jsonb)->>0)::BIGINT AND d.tenant_id = w2.tenant_id
            WHERE w2.demand_item_id IS NULL AND w2.deleted_at IS NULL
              AND ci.demand_item_ids IS NOT NULL
              AND jsonb_array_length(ci.demand_item_ids::jsonb) = 1
              AND (
                  SELECT COUNT(*)
                  FROM {_CI} c2
                  WHERE c2.tenant_id = w2.tenant_id AND c2.computation_id = r.source_id
                    AND c2.material_id = w2.product_id AND c2.material_source_type IN {_PROD}
              ) = 1
            ORDER BY w2.id, r.id
        ) src
        WHERE w.id = src.id;

        UPDATE {_RW} r
        SET sales_order_id = w.sales_order_id,
            sales_order_code = NULLIF(TRIM(w.sales_order_code), ''),
            customer_id = w.customer_id,
            customer_name = NULLIF(TRIM(w.customer_name), ''),
            customer_order_no = NULLIF(TRIM(w.customer_order_no), ''),
            project_name = NULLIF(TRIM(w.project_name), '')
        FROM {_W} w
        WHERE w.id = r.original_work_order_id
          AND r.deleted_at IS NULL
          AND r.sales_order_id IS NULL
          AND r.sales_order_code IS NULL
          AND r.customer_id IS NULL
          AND r.customer_name IS NULL;

        UPDATE {_RI} i
        SET required_date = src.required_date
        FROM (
            SELECT x.id, COALESCE(p.required_date, n.planned_receipt_date) AS required_date
            FROM {_RI} x
            JOIN {_RN} n ON n.id = x.notice_id
            LEFT JOIN {_POI} p ON p.id = x.purchase_order_item_id
            WHERE x.required_date IS NULL
        ) src
        WHERE i.id = src.id;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE {_RI}
            DROP COLUMN IF EXISTS "required_date";

        ALTER TABLE {_RW}
            DROP COLUMN IF EXISTS "sales_order_id",
            DROP COLUMN IF EXISTS "sales_order_code",
            DROP COLUMN IF EXISTS "customer_id",
            DROP COLUMN IF EXISTS "customer_name",
            DROP COLUMN IF EXISTS "customer_order_no",
            DROP COLUMN IF EXISTS "project_name";
    """
