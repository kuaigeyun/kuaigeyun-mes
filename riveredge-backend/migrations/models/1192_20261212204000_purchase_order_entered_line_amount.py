"""采购订单行保存录入的行金额，价税合计不再被四舍五入单价乘数量改写。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_order_items"
            ADD COLUMN IF NOT EXISTS "entered_line_amount" DECIMAL(14,4);
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_items"."entered_line_amount"
            IS '录入行金额（含税价类为价税合计，不含税价类为未税；空则按数量乘录入单价）';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_order_items"
            DROP COLUMN IF EXISTS "entered_line_amount";
    """
