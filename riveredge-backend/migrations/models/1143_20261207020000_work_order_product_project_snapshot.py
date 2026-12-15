"""批次 4 生产（四）：工单记产品规格型号与项目名称快照。

工单表头一直没有产品规格型号：列表与详情每次读物料主数据补规格（每页一次查询）；
也没有项目名称，销售订单 / 合同的项目名称到工单这一环断掉。

现在：
- 建单时规格型号取物料主数据落快照（与编码 / 名称同一口径），列表与详情读工单自己，不再回查物料主数据；
- 项目名称：请求体传了用请求体，否则随来源销售订单（合同直推随合同）带入；
- 生产部门、优先级的写路径规则见 services/work_order_service.py（生产部门没有可靠的自动来源，存量不回填）。

存量回填（只补空值）：规格型号取物料主数据；项目名称取来源销售订单。
"""

from tortoise import BaseDBAsyncClient

_W = "apps_kuaizhizao_work_orders"
_M = "apps_master_data_materials"
_SO = "apps_kuaizhizao_sales_orders"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE {_W}
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "project_name" VARCHAR(200);

        UPDATE {_W} w
        SET product_spec = COALESCE(w.product_spec, NULLIF(btrim(m.specification), '')),
            product_model = COALESCE(w.product_model, NULLIF(btrim(m.model), ''))
        FROM {_M} m
        WHERE m.id = w.product_id AND m.tenant_id = w.tenant_id
          AND w.deleted_at IS NULL
          AND (w.product_spec IS NULL OR w.product_model IS NULL);

        UPDATE {_W} w
        SET project_name = NULLIF(btrim(so.project_name), '')
        FROM {_SO} so
        WHERE so.id = w.sales_order_id AND so.tenant_id = w.tenant_id
          AND w.deleted_at IS NULL
          AND w.project_name IS NULL
          AND NULLIF(btrim(so.project_name), '') IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE {_W}
            DROP COLUMN IF EXISTS "project_name",
            DROP COLUMN IF EXISTS "product_model",
            DROP COLUMN IF EXISTS "product_spec";
    """
