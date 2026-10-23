"""采购入库行应付/收票/付款占用"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE TABLE IF NOT EXISTS "apps_kuaicaiwu_purchase_receipt_line_finance_occupancies" (
            "id" SERIAL PRIMARY KEY,
            "uuid" UUID NOT NULL UNIQUE,
            "tenant_id" INT NOT NULL,
            "purchase_receipt_id" INT NOT NULL,
            "purchase_receipt_item_id" INT NOT NULL,
            "occupancy_kind" VARCHAR(16) NOT NULL,
            "quantity" DECIMAL(12,4) NOT NULL,
            "amount" DECIMAL(14,4) NOT NULL,
            "target_doc_type" VARCHAR(32) NOT NULL,
            "target_doc_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "deleted_at" TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS "idx_pr_line_fin_occ_tenant_item_kind"
            ON "apps_kuaicaiwu_purchase_receipt_line_finance_occupancies"
            ("tenant_id", "purchase_receipt_item_id", "occupancy_kind");
        CREATE INDEX IF NOT EXISTS "idx_pr_line_fin_occ_tenant_receipt"
            ON "apps_kuaicaiwu_purchase_receipt_line_finance_occupancies"
            ("tenant_id", "purchase_receipt_id");
        CREATE INDEX IF NOT EXISTS "idx_pr_line_fin_occ_target"
            ON "apps_kuaicaiwu_purchase_receipt_line_finance_occupancies"
            ("tenant_id", "target_doc_type", "target_doc_id");
        COMMENT ON TABLE "apps_kuaicaiwu_purchase_receipt_line_finance_occupancies"
            IS '轻管理会计 - 采购入库行财务占用';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP TABLE IF EXISTS "apps_kuaicaiwu_purchase_receipt_line_finance_occupancies";
    """
