"""批次 4 生产（收尾补）：工单与返工单的客户快照补空。

工单表头一直有「销售订单 + 客户」五个快照列，但建单时只有部分入口落客户：联调库 277 张带销售订单的工单里
220 张客户三列全空。列表接口为此每次回查销售订单、用销售订单的客户覆盖响应里的客户——页面上看着有客户，
按客户筛选（查的是工单自己的列）却查不到，详情和下游单据（返工单随原工单带客户）拿到的也是空。

现在：
- 工单：客户 id / 客户名、客户订单号、销售订单编号与名称，按建单同一口径从来源销售订单补空值
  （客户订单号缺省取销售订单号，与 _resolve_sales_order_snapshot_fields 一致）；已有值的不动；
  客户 id 与客户名都空的才整体补客户，半空的行（有名无 id 或有 id 无名）不在这里猜；
- 返工单：客户与项目名称从原工单补空值，与建单同一来源（返工单 1146 加的列只从原工单带过，
  原工单没有就空着；所以排在工单回填之后）；
- 销售链零星的名称快照丢失（客户 id 在、名称空）：送货通知 1 张、销售发货 2 张，客户 id 与销售订单一致时补名称；
- 列表接口不再回查销售订单覆盖客户，读工单自己的快照（见 services/work_order_service.py）。

只补空值，不改任何已有值；已删除的单据不动。
"""

from tortoise import BaseDBAsyncClient

_SO = "apps_kuaizhizao_sales_orders"
_W = "apps_kuaizhizao_work_orders"
_RW = "apps_kuaizhizao_rework_orders"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        UPDATE {_W} w
        SET customer_id = CASE
                WHEN w.customer_id IS NULL AND NULLIF(btrim(w.customer_name), '') IS NULL
                    THEN so.customer_id
                ELSE w.customer_id
            END,
            customer_name = CASE
                WHEN w.customer_id IS NULL AND NULLIF(btrim(w.customer_name), '') IS NULL
                    THEN LEFT(NULLIF(btrim(so.customer_name), ''), 200)
                ELSE w.customer_name
            END,
            customer_order_no = CASE
                WHEN NULLIF(btrim(w.customer_order_no), '') IS NOT NULL THEN w.customer_order_no
                WHEN w.customer_id IS NULL OR w.customer_id = so.customer_id
                    THEN LEFT(COALESCE(NULLIF(btrim(so.customer_order_no), ''), NULLIF(btrim(so.order_code), '')), 100)
                ELSE w.customer_order_no
            END,
            sales_order_code = COALESCE(NULLIF(btrim(w.sales_order_code), ''), LEFT(NULLIF(btrim(so.order_code), ''), 50)),
            sales_order_name = COALESCE(
                NULLIF(btrim(w.sales_order_name), ''),
                LEFT(
                    CASE WHEN NULLIF(btrim(so.customer_name), '') IS NOT NULL
                         THEN so.order_code || ' - ' || btrim(so.customer_name)
                         ELSE NULLIF(btrim(so.order_code), '') END,
                    200))
        FROM {_SO} so
        WHERE so.id = w.sales_order_id AND so.tenant_id = w.tenant_id AND so.deleted_at IS NULL
          AND w.deleted_at IS NULL
          AND (
                (w.customer_id IS NULL AND NULLIF(btrim(w.customer_name), '') IS NULL AND so.customer_id IS NOT NULL)
                OR (NULLIF(btrim(w.customer_order_no), '') IS NULL
                    AND (w.customer_id IS NULL OR w.customer_id = so.customer_id)
                    AND COALESCE(NULLIF(btrim(so.customer_order_no), ''), NULLIF(btrim(so.order_code), '')) IS NOT NULL)
                OR (NULLIF(btrim(w.sales_order_code), '') IS NULL AND NULLIF(btrim(so.order_code), '') IS NOT NULL)
                OR (NULLIF(btrim(w.sales_order_name), '') IS NULL AND NULLIF(btrim(so.order_code), '') IS NOT NULL)
          );

        UPDATE {_RW} r
        SET customer_id = CASE
                WHEN r.customer_id IS NULL AND NULLIF(btrim(r.customer_name), '') IS NULL THEN w.customer_id
                ELSE r.customer_id
            END,
            customer_name = CASE
                WHEN r.customer_id IS NULL AND NULLIF(btrim(r.customer_name), '') IS NULL
                    THEN LEFT(NULLIF(btrim(w.customer_name), ''), 200)
                ELSE r.customer_name
            END,
            customer_order_no = COALESCE(NULLIF(btrim(r.customer_order_no), ''), LEFT(NULLIF(btrim(w.customer_order_no), ''), 100)),
            sales_order_code = COALESCE(NULLIF(btrim(r.sales_order_code), ''), LEFT(NULLIF(btrim(w.sales_order_code), ''), 50)),
            project_name = COALESCE(NULLIF(btrim(r.project_name), ''), LEFT(NULLIF(btrim(w.project_name), ''), 200))
        FROM {_W} w
        WHERE w.id = r.original_work_order_id AND w.tenant_id = r.tenant_id
          AND r.deleted_at IS NULL
          AND (
                (r.customer_id IS NULL AND NULLIF(btrim(r.customer_name), '') IS NULL AND w.customer_id IS NOT NULL)
                OR (NULLIF(btrim(r.customer_order_no), '') IS NULL AND NULLIF(btrim(w.customer_order_no), '') IS NOT NULL)
                OR (NULLIF(btrim(r.sales_order_code), '') IS NULL AND NULLIF(btrim(w.sales_order_code), '') IS NOT NULL)
                OR (NULLIF(btrim(r.project_name), '') IS NULL AND NULLIF(btrim(w.project_name), '') IS NOT NULL)
          );

        UPDATE apps_kuaizhizao_delivery_notices t
        SET customer_id = COALESCE(t.customer_id, so.customer_id),
            customer_name = COALESCE(NULLIF(btrim(t.customer_name), ''), LEFT(NULLIF(btrim(so.customer_name), ''), 200))
        FROM {_SO} so
        WHERE so.id = t.sales_order_id AND so.tenant_id = t.tenant_id AND so.deleted_at IS NULL
          AND t.deleted_at IS NULL
          AND NULLIF(btrim(t.customer_name), '') IS NULL
          AND (t.customer_id IS NULL OR t.customer_id = so.customer_id);

        UPDATE apps_kuaizhizao_sales_deliveries t
        SET customer_id = COALESCE(t.customer_id, so.customer_id),
            customer_name = COALESCE(NULLIF(btrim(t.customer_name), ''), LEFT(NULLIF(btrim(so.customer_name), ''), 200))
        FROM {_SO} so
        WHERE so.id = t.sales_order_id AND so.tenant_id = t.tenant_id AND so.deleted_at IS NULL
          AND t.deleted_at IS NULL
          AND NULLIF(btrim(t.customer_name), '') IS NULL
          AND (t.customer_id IS NULL OR t.customer_id = so.customer_id);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 只补空值的存量回填不可逆（无法区分哪些是回填的），降级不做任何事
    return "SELECT 1;"
