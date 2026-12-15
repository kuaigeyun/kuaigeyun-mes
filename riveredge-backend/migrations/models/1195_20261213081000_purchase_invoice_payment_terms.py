"""采购发票记下付款账期、付款到期日和起算基准。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_purchase_invoices"
            ADD COLUMN IF NOT EXISTS "payment_terms_days" INT;
        ALTER TABLE "apps_kuaicaiwu_purchase_invoices"
            ADD COLUMN IF NOT EXISTS "payment_due_date" DATE;
        ALTER TABLE "apps_kuaicaiwu_purchase_invoices"
            ADD COLUMN IF NOT EXISTS "payment_due_base" VARCHAR(32);
        COMMENT ON COLUMN "apps_kuaicaiwu_purchase_invoices"."payment_terms_days" IS '付款账期（天），建单快照';
        COMMENT ON COLUMN "apps_kuaicaiwu_purchase_invoices"."payment_due_date" IS '付款到期日';
        COMMENT ON COLUMN "apps_kuaicaiwu_purchase_invoices"."payment_due_base" IS '付款到期日起算：invoice_date 或 settlement_closing_date';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_purchase_invoices"
            DROP COLUMN IF EXISTS "payment_due_base";
        ALTER TABLE "apps_kuaicaiwu_purchase_invoices"
            DROP COLUMN IF EXISTS "payment_due_date";
        ALTER TABLE "apps_kuaicaiwu_purchase_invoices"
            DROP COLUMN IF EXISTS "payment_terms_days";
    """
