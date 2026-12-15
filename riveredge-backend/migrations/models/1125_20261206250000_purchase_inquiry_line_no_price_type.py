"""批次 2 采购链必填项：采购询价明细行号与询价单价格类型。

询价行此前没有行号列；请购下推 / 手工建单现在都落行号，转采购订单时带给订单行。
询价单此前没有价格类型，供应商报价一律按含税解读；现在显式存列，存量按原口径回填 tax_inclusive。
存量询价行按询价单内 id 顺序回填行号 1..n。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_inquiries"
            ADD COLUMN IF NOT EXISTS "price_type" VARCHAR(20) NOT NULL DEFAULT 'tax_inclusive';

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_inquiries"."price_type" IS '价格类型（含税/未税）：供应商报价单价的口径，转单时带给采购订单';

        ALTER TABLE "apps_kuaizhizao_purchase_inquiry_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_inquiry_items"."line_no" IS '行号（手工建单按明细顺序落行，请购下推沿用申请行行号）';

        UPDATE "apps_kuaizhizao_purchase_inquiry_items" pii
        SET line_no = src.rn
        FROM (
            SELECT id, ROW_NUMBER() OVER (
                PARTITION BY tenant_id, inquiry_id ORDER BY id
            ) AS rn
            FROM "apps_kuaizhizao_purchase_inquiry_items"
        ) src
        WHERE src.id = pii.id;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_inquiry_items"
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_purchase_inquiries"
            DROP COLUMN IF EXISTS "price_type";
    """
