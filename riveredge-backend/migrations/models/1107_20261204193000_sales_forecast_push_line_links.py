"""销售预测下推：工单、采购申请行、采购订单行记下预测明细。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_work_orders"
        ADD COLUMN IF NOT EXISTS "sales_forecast_id" INT,
        ADD COLUMN IF NOT EXISTS "sales_forecast_item_id" INT,
        ADD COLUMN IF NOT EXISTS "sales_forecast_code" VARCHAR(50);
        COMMENT ON COLUMN "apps_kuaizhizao_work_orders"."sales_forecast_id" IS '来源销售预测ID';
        COMMENT ON COLUMN "apps_kuaizhizao_work_orders"."sales_forecast_item_id" IS '来源销售预测明细ID';
        COMMENT ON COLUMN "apps_kuaizhizao_work_orders"."sales_forecast_code" IS '来源销售预测编码';
        CREATE INDEX IF NOT EXISTS "idx_wo_sales_forecast_item"
        ON "apps_kuaizhizao_work_orders" ("tenant_id", "sales_forecast_item_id");

        ALTER TABLE "apps_kuaizhizao_purchase_requisition_items"
        ADD COLUMN IF NOT EXISTS "sales_forecast_item_id" INT;
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_requisition_items"."sales_forecast_item_id"
        IS '来源销售预测明细ID';
        CREATE INDEX IF NOT EXISTS "idx_pr_item_sales_forecast_item"
        ON "apps_kuaizhizao_purchase_requisition_items" ("tenant_id", "sales_forecast_item_id");

        ALTER TABLE "apps_kuaizhizao_purchase_order_items"
        ADD COLUMN IF NOT EXISTS "sales_forecast_item_id" INT;
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_items"."sales_forecast_item_id"
        IS '来源销售预测明细ID';
        CREATE INDEX IF NOT EXISTS "idx_po_item_sales_forecast_item"
        ON "apps_kuaizhizao_purchase_order_items" ("tenant_id", "sales_forecast_item_id");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP INDEX IF EXISTS "idx_wo_sales_forecast_item";
        ALTER TABLE "apps_kuaizhizao_work_orders"
        DROP COLUMN IF EXISTS "sales_forecast_id",
        DROP COLUMN IF EXISTS "sales_forecast_item_id",
        DROP COLUMN IF EXISTS "sales_forecast_code";

        DROP INDEX IF EXISTS "idx_pr_item_sales_forecast_item";
        ALTER TABLE "apps_kuaizhizao_purchase_requisition_items"
        DROP COLUMN IF EXISTS "sales_forecast_item_id";

        DROP INDEX IF EXISTS "idx_po_item_sales_forecast_item";
        ALTER TABLE "apps_kuaizhizao_purchase_order_items"
        DROP COLUMN IF EXISTS "sales_forecast_item_id";
    """
