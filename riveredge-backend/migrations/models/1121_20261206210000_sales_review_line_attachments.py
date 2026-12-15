"""批次 1 建议项④-5：订单评审明细行附件。

报价行的附件此前到不了评审行（评审行没有这列），走报价 → 评审 → 订单这条路时行附件丢失；
订单 → 发货通知那条路本来就带。存量按「同一报价单 + 同一物料」唯一匹配从报价行回填
（与迁移 1120 回填赠品 / 变体属性同一规则）；匹配不上的不补。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_review_items"
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        COMMENT ON COLUMN "apps_kuaizhizao_sales_review_items"."attachments" IS '行附件（来源报价行，随评审行带到订单行）';

        UPDATE "apps_kuaizhizao_sales_review_items" ri
        SET attachments = qi.attachments
        FROM "apps_kuaizhizao_sales_reviews" r,
             "apps_kuaizhizao_quotation_items" qi
        WHERE r.id = ri.sales_review_id
          AND r.quotation_id = qi.quotation_id
          AND qi.material_id IS NOT NULL
          AND qi.material_id = ri.material_id
          AND ri.attachments IS NULL
          AND qi.attachments IS NOT NULL
          AND (SELECT COUNT(*) FROM "apps_kuaizhizao_quotation_items" q2
                WHERE q2.quotation_id = qi.quotation_id AND q2.material_id = qi.material_id) = 1
          AND (SELECT COUNT(*) FROM "apps_kuaizhizao_sales_review_items" ri2
                WHERE ri2.sales_review_id = ri.sales_review_id AND ri2.material_id = ri.material_id) = 1;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_review_items"
            DROP COLUMN IF EXISTS "attachments";
    """
