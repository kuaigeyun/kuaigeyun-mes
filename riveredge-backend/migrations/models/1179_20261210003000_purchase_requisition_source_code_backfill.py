"""采购申请头表来源编码回填。

销售订单直推等路径曾只写 source_type / source_id，表单未注册 source_code 字段导致提交丢编码。
列表再用「有没有来源编码」判断来源类型，空码单据被显示成主动申请。

只补空值，不改已有 source_code。
"""

from tortoise import BaseDBAsyncClient

_PR = "apps_kuaizhizao_purchase_requisitions"
_SO = "apps_kuaizhizao_sales_orders"
_WO = "apps_kuaizhizao_work_orders"
_DC = "apps_kuaizhizao_demand_computations"
_SF = "apps_kuaizhizao_sales_forecasts"
_DM = "apps_kuaizhizao_demands"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        UPDATE {_PR} pr
        SET source_code = LEFT(NULLIF(btrim(so.order_code), ''), 50)
        FROM {_SO} so
        WHERE so.id = pr.source_id AND so.tenant_id = pr.tenant_id AND so.deleted_at IS NULL
          AND pr.deleted_at IS NULL
          AND pr.source_id IS NOT NULL
          AND NULLIF(btrim(pr.source_code), '') IS NULL
          AND lower(replace(COALESCE(pr.source_type, ''), '_', '')) IN ('salesorder');

        UPDATE {_PR} pr
        SET source_code = LEFT(NULLIF(btrim(wo.code), ''), 50)
        FROM {_WO} wo
        WHERE wo.id = pr.source_id AND wo.tenant_id = pr.tenant_id AND wo.deleted_at IS NULL
          AND pr.deleted_at IS NULL
          AND pr.source_id IS NOT NULL
          AND NULLIF(btrim(pr.source_code), '') IS NULL
          AND lower(replace(COALESCE(pr.source_type, ''), '_', '')) IN ('workorder');

        UPDATE {_PR} pr
        SET source_code = LEFT(NULLIF(btrim(dc.computation_code), ''), 50)
        FROM {_DC} dc
        WHERE dc.id = pr.source_id AND dc.tenant_id = pr.tenant_id AND dc.deleted_at IS NULL
          AND pr.deleted_at IS NULL
          AND pr.source_id IS NOT NULL
          AND NULLIF(btrim(pr.source_code), '') IS NULL
          AND lower(replace(COALESCE(pr.source_type, ''), '_', '')) IN ('demandcomputation');

        UPDATE {_PR} pr
        SET source_code = LEFT(NULLIF(btrim(sf.forecast_code), ''), 50)
        FROM {_SF} sf
        WHERE sf.id = pr.source_id AND sf.tenant_id = pr.tenant_id AND sf.deleted_at IS NULL
          AND pr.deleted_at IS NULL
          AND pr.source_id IS NOT NULL
          AND NULLIF(btrim(pr.source_code), '') IS NULL
          AND lower(replace(COALESCE(pr.source_type, ''), '_', '')) IN ('salesforecast');

        UPDATE {_PR} pr
        SET source_code = LEFT(NULLIF(btrim(dm.demand_code), ''), 50)
        FROM {_DM} dm
        WHERE dm.id = pr.source_id AND dm.tenant_id = pr.tenant_id AND dm.deleted_at IS NULL
          AND pr.deleted_at IS NULL
          AND pr.source_id IS NOT NULL
          AND NULLIF(btrim(pr.source_code), '') IS NULL
          AND lower(replace(COALESCE(pr.source_type, ''), '_', '')) IN ('demand', 'demandplan');

        UPDATE {_PR} pr
        SET source_code = LEFT(('RS-' || pr.source_id::text), 50)
        WHERE pr.deleted_at IS NULL
          AND pr.source_id IS NOT NULL
          AND NULLIF(btrim(pr.source_code), '') IS NULL
          AND lower(replace(COALESCE(pr.source_type, ''), '_', '')) IN ('replenishmentsuggestion');
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        -- 来源编码回填不可逆
    """
