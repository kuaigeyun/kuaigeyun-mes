from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_orders"
        ADD COLUMN IF NOT EXISTS "revenue_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_shipment';
        ALTER TABLE "apps_kuaizhizao_sales_deliveries"
        ADD COLUMN IF NOT EXISTS "revenue_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_shipment';
        ALTER TABLE "apps_kuaizhizao_sales_returns"
        ADD COLUMN IF NOT EXISTS "revenue_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_shipment';
        ALTER TABLE "apps_kuaizhizao_purchase_orders"
        ADD COLUMN IF NOT EXISTS "payable_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_receipt';
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
        ADD COLUMN IF NOT EXISTS "payable_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_receipt';
        ALTER TABLE "apps_kuaizhizao_purchase_returns"
        ADD COLUMN IF NOT EXISTS "payable_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_receipt';
        ALTER TABLE "apps_kuaicaiwu_other_incomes"
        ADD COLUMN IF NOT EXISTS "revenue_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_shipment';
        ALTER TABLE "apps_kuaicaiwu_other_expenses"
        ADD COLUMN IF NOT EXISTS "payable_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_receipt';
        ALTER TABLE "apps_kuaizhizao_outsource_work_orders"
        ADD COLUMN IF NOT EXISTS "payable_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_receipt';
        ALTER TABLE "apps_kuaizhizao_outsource_material_receipts"
        ADD COLUMN IF NOT EXISTS "payable_recognition" VARCHAR(32) NOT NULL DEFAULT 'on_receipt';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_outsource_material_receipts" DROP COLUMN IF EXISTS "payable_recognition";
        ALTER TABLE "apps_kuaizhizao_outsource_work_orders" DROP COLUMN IF EXISTS "payable_recognition";
        ALTER TABLE "apps_kuaicaiwu_other_expenses" DROP COLUMN IF EXISTS "payable_recognition";
        ALTER TABLE "apps_kuaicaiwu_other_incomes" DROP COLUMN IF EXISTS "revenue_recognition";
        ALTER TABLE "apps_kuaizhizao_purchase_returns" DROP COLUMN IF EXISTS "payable_recognition";
        ALTER TABLE "apps_kuaizhizao_purchase_receipts" DROP COLUMN IF EXISTS "payable_recognition";
        ALTER TABLE "apps_kuaizhizao_purchase_orders" DROP COLUMN IF EXISTS "payable_recognition";
        ALTER TABLE "apps_kuaizhizao_sales_returns" DROP COLUMN IF EXISTS "revenue_recognition";
        ALTER TABLE "apps_kuaizhizao_sales_deliveries" DROP COLUMN IF EXISTS "revenue_recognition";
        ALTER TABLE "apps_kuaizhizao_sales_orders" DROP COLUMN IF EXISTS "revenue_recognition";
    """
