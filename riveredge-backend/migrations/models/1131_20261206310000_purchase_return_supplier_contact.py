"""批次 2 采购链建议项：采购退货单表头的供应商联系人 / 电话。

退货要发回供应商，表头此前只有退货方式 / 物流单号 / 退货地址，没有供应商联系人；
订单、入库单下推或按行取单生成退货单时联系人为空，发货前还得回查订单。

现在：表头记录供应商联系人与电话（没传时随来源采购订单带入并落库）。
存量回填：取来源采购订单（直接关联，或经入库单关联）。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_returns"
            ADD COLUMN IF NOT EXISTS "supplier_contact" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_phone" VARCHAR(50);

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_returns"."supplier_contact" IS '供应商联系人（随来源采购订单带入）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_returns"."supplier_phone" IS '供应商电话（随来源采购订单带入）';

        UPDATE "apps_kuaizhizao_purchase_returns" pr
        SET supplier_contact = src.supplier_contact,
            supplier_phone = src.supplier_phone
        FROM (
            SELECT r.id,
                   COALESCE(po_direct.supplier_contact, po_via_receipt.supplier_contact) AS supplier_contact,
                   COALESCE(po_direct.supplier_phone, po_via_receipt.supplier_phone) AS supplier_phone
            FROM "apps_kuaizhizao_purchase_returns" r
            LEFT JOIN "apps_kuaizhizao_purchase_orders" po_direct ON po_direct.id = r.purchase_order_id
            LEFT JOIN "apps_kuaizhizao_purchase_receipts" pr_receipt ON pr_receipt.id = r.purchase_receipt_id
            LEFT JOIN "apps_kuaizhizao_purchase_orders" po_via_receipt ON po_via_receipt.id = pr_receipt.purchase_order_id
        ) src
        WHERE src.id = pr.id
          AND (pr.supplier_contact IS NULL OR pr.supplier_phone IS NULL)
          AND (NULLIF(btrim(src.supplier_contact), '') IS NOT NULL
               OR NULLIF(btrim(src.supplier_phone), '') IS NOT NULL);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_returns"
            DROP COLUMN IF EXISTS "supplier_phone",
            DROP COLUMN IF EXISTS "supplier_contact";
    """
