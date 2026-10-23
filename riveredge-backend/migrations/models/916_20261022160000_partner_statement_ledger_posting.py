from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_partner_statements"
        ADD COLUMN IF NOT EXISTS "ledger_posting_mode" VARCHAR(20) NOT NULL DEFAULT 'immediate';
        ALTER TABLE "apps_kuaicaiwu_partner_statements"
        ADD COLUMN IF NOT EXISTS "ledger_posted_at" TIMESTAMPTZ;
        ALTER TABLE "apps_kuaicaiwu_partner_statements"
        ADD COLUMN IF NOT EXISTS "ledger_posted_by" INT;
        COMMENT ON COLUMN "apps_kuaicaiwu_partner_statements"."ledger_posting_mode"
            IS '立账方式 immediate/by_invoice';
        COMMENT ON COLUMN "apps_kuaicaiwu_partner_statements"."ledger_posted_at"
            IS '审核立账完成时间';
        COMMENT ON COLUMN "apps_kuaicaiwu_partner_statements"."ledger_posted_by"
            IS '审核立账操作人';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_partner_statements" DROP COLUMN IF EXISTS "ledger_posted_by";
        ALTER TABLE "apps_kuaicaiwu_partner_statements" DROP COLUMN IF EXISTS "ledger_posted_at";
        ALTER TABLE "apps_kuaicaiwu_partner_statements" DROP COLUMN IF EXISTS "ledger_posting_mode";
    """
