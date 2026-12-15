"""补齐小热点表的模型声明索引（规范 L8：索引漂移 = 0）。

选取口径：模型声明了、库里缺失，并且是顺序扫描热点、表又很小（≤10MB，建索引瞬间完成、不锁业务）。
联调库 pg_stat_user_tables 里的顺序扫描次数：

  infra_tenant_configs                84.8 万次（每个鉴权请求都读组织配置）
  apps_kuaizhizao_sales_deliveries     52.7 万次
  apps_kuaizhizao_work_orders          17.2 万次
  apps_master_data_shift_rosters       369 万次
  apps_kuaizhizao_mold_maintenances     2.7 万次

没有放进来、需要人工处理的：
- infra_tenant_configs (tenant_id, config_key) 唯一约束：联调库有 1 组重复，须先清理数据；
- core_roles (tenant_id, code) 唯一约束：联调库有 18 组重复，须先清理数据；
- apps_kuaizhizao_rework_orders (business_type)：已有带条件的部分索引 idx_kz_rework_business_type。
大表缺失的索引只列在 scripts/perf/db_health.py 的 drift 段里，由人工评估后单独建。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE INDEX IF NOT EXISTS "idx_infra_tenant_configs_tenant_id"
            ON "infra_tenant_configs" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_infra_tenant_configs_config_key"
            ON "infra_tenant_configs" ("config_key");
        CREATE INDEX IF NOT EXISTS "idx_infra_tenant_configs_tenant_id_config_key"
            ON "infra_tenant_configs" ("tenant_id", "config_key");
        CREATE INDEX IF NOT EXISTS "idx_sales_deliveries_delivery_code"
            ON "apps_kuaizhizao_sales_deliveries" ("delivery_code");
        CREATE INDEX IF NOT EXISTS "idx_sales_deliveries_sales_order_id"
            ON "apps_kuaizhizao_sales_deliveries" ("sales_order_id");
        CREATE INDEX IF NOT EXISTS "idx_sales_deliveries_customer_id"
            ON "apps_kuaizhizao_sales_deliveries" ("customer_id");
        CREATE INDEX IF NOT EXISTS "idx_sales_deliveries_warehouse_id"
            ON "apps_kuaizhizao_sales_deliveries" ("warehouse_id");
        CREATE INDEX IF NOT EXISTS "idx_sales_deliveries_status"
            ON "apps_kuaizhizao_sales_deliveries" ("status");
        CREATE INDEX IF NOT EXISTS "idx_master_data_shift_rosters_status"
            ON "apps_master_data_shift_rosters" ("status");
        CREATE INDEX IF NOT EXISTS "idx_master_data_shift_rosters_scope_type"
            ON "apps_master_data_shift_rosters" ("scope_type");
        CREATE INDEX IF NOT EXISTS "idx_mold_maintenances_status"
            ON "apps_kuaizhizao_mold_maintenances" ("status");
        CREATE INDEX IF NOT EXISTS "idx_work_orders_sales_order_item_id"
            ON "apps_kuaizhizao_work_orders" ("sales_order_item_id");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_work_orders_sales_order_item_id";
        DROP INDEX IF EXISTS "idx_mold_maintenances_status";
        DROP INDEX IF EXISTS "idx_master_data_shift_rosters_scope_type";
        DROP INDEX IF EXISTS "idx_master_data_shift_rosters_status";
        DROP INDEX IF EXISTS "idx_sales_deliveries_status";
        DROP INDEX IF EXISTS "idx_sales_deliveries_warehouse_id";
        DROP INDEX IF EXISTS "idx_sales_deliveries_customer_id";
        DROP INDEX IF EXISTS "idx_sales_deliveries_sales_order_id";
        DROP INDEX IF EXISTS "idx_sales_deliveries_delivery_code";
        DROP INDEX IF EXISTS "idx_infra_tenant_configs_tenant_id_config_key";
        DROP INDEX IF EXISTS "idx_infra_tenant_configs_config_key";
        DROP INDEX IF EXISTS "idx_infra_tenant_configs_tenant_id";
    """
