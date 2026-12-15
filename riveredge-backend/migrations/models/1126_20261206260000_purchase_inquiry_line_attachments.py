"""批次 2 采购链：采购询价明细行附件。

请购行附件此前经询价单转采购订单时会丢（询价行没有附件列）。加列后请购下推带附件、
询价转采购订单继续带；存量按来源申请行（source_requisition_item_id）回填。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_inquiry_items"
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_inquiry_items"."attachments" IS '行附件列表（请购下推带入，转采购订单继续带）';

        UPDATE "apps_kuaizhizao_purchase_inquiry_items" pii
        SET attachments = pri.attachments
        FROM "apps_kuaizhizao_purchase_requisition_items" pri
        WHERE pri.id = pii.source_requisition_item_id
          AND pii.attachments IS NULL
          AND pri.attachments IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_inquiry_items"
            DROP COLUMN IF EXISTS "attachments";
    """
