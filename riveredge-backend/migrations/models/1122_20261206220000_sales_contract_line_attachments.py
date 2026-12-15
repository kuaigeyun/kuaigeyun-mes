"""批次 1 建议项④-5：销售合同明细行附件。

订单补签合同、合同释放到订单这两条路此前都带不了行附件（合同行没有这列）。
合同行不回链来源订单行，存量无法可靠对应，不做回填。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_contract_items"
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        COMMENT ON COLUMN "apps_kuaizhizao_sales_contract_items"."attachments" IS '行附件（订单补签合同时从订单行带入，释放到订单时带回）';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_contract_items"
            DROP COLUMN IF EXISTS "attachments";
    """
