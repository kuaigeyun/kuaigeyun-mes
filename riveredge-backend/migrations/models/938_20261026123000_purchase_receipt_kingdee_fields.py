"""
采购入库单补齐金蝶外推常用单据字段：采购员、业务员工号、付款方式、税率、币别。
验收人沿用既有 receiver_*；组织/单据类型等仍走业务配置。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
            ADD COLUMN IF NOT EXISTS "buyer_id" INT;
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
            ADD COLUMN IF NOT EXISTS "buyer_name" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
            ADD COLUMN IF NOT EXISTS "buyer_operator_number" VARCHAR(64);
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
            ADD COLUMN IF NOT EXISTS "pay_mode" VARCHAR(32) DEFAULT 'CREDIT';
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
            ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(5,2);
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
            ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10) DEFAULT 'CNY';

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipts"."buyer_id"
            IS '采购员用户ID';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipts"."buyer_name"
            IS '采购员姓名';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipts"."buyer_operator_number"
            IS '金蝶供应链业务员工号（推送 bizoperator_operatornumber）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipts"."pay_mode"
            IS '金蝶付款方式（如 CREDIT）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipts"."tax_rate"
            IS '税率（百分比）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipts"."currency"
            IS '币别';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_receipts" DROP COLUMN IF EXISTS "buyer_id";
        ALTER TABLE "apps_kuaizhizao_purchase_receipts" DROP COLUMN IF EXISTS "buyer_name";
        ALTER TABLE "apps_kuaizhizao_purchase_receipts" DROP COLUMN IF EXISTS "buyer_operator_number";
        ALTER TABLE "apps_kuaizhizao_purchase_receipts" DROP COLUMN IF EXISTS "pay_mode";
        ALTER TABLE "apps_kuaizhizao_purchase_receipts" DROP COLUMN IF EXISTS "tax_rate";
        ALTER TABLE "apps_kuaizhizao_purchase_receipts" DROP COLUMN IF EXISTS "currency";
    """
