"""批次 1 建议项：销售链明细行的属性（变体）与赠品标记沿链路落行。

- 发货通知、销售出库、销售退货、送货单的明细加 variant_attributes：随来源行带到下游，
  此前只有订单行与合同行有列，配置件订单行一到通知 / 出库 / 退货 / 送货单就丢了属性。
- 销售合同明细加 is_gift / gift_ref_unit_price：订单补签合同、合同释放到订单两向都不丢赠品标记。
- 存量回填（只填空值）：下游行的属性按行上的来源回链从来源行带入——通知行、出库行、退货行认
  sales_order_item_id，出库行另认 shipment_notice_item_id，退货行另认 sales_delivery_item_id，
  送货单行认 delivery_item_id。合同明细没有订单行回链，存量不回填。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_shipment_notice_items"
            ADD COLUMN IF NOT EXISTS "variant_attributes" JSONB;
        ALTER TABLE "apps_kuaizhizao_sales_delivery_items"
            ADD COLUMN IF NOT EXISTS "variant_attributes" JSONB;
        ALTER TABLE "apps_kuaizhizao_sales_return_items"
            ADD COLUMN IF NOT EXISTS "variant_attributes" JSONB;
        ALTER TABLE "apps_kuaizhizao_delivery_notice_items"
            ADD COLUMN IF NOT EXISTS "variant_attributes" JSONB;
        ALTER TABLE "apps_kuaizhizao_sales_contract_items"
            ADD COLUMN IF NOT EXISTS "is_gift" BOOL NOT NULL DEFAULT FALSE,
            ADD COLUMN IF NOT EXISTS "gift_ref_unit_price" DECIMAL(14,4);

        COMMENT ON COLUMN "apps_kuaizhizao_shipment_notice_items"."variant_attributes" IS '属性（配置件专用，来源销售订单行）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_delivery_items"."variant_attributes" IS '属性（配置件专用，来源通知行 / 订单行）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_return_items"."variant_attributes" IS '属性（配置件专用，来源出库行 / 订单行）';
        COMMENT ON COLUMN "apps_kuaizhizao_delivery_notice_items"."variant_attributes" IS '属性（配置件专用，来源出库行）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_contract_items"."is_gift" IS '是否赠品（赠品行单价与行金额为 0）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_contract_items"."gift_ref_unit_price" IS '赠品参考单价';

        -- 通知行：从来源订单行带入
        UPDATE "apps_kuaizhizao_shipment_notice_items" n
        SET variant_attributes = oi.variant_attributes
        FROM "apps_kuaizhizao_sales_order_items" oi
        WHERE oi.id = n.sales_order_item_id
          AND n.variant_attributes IS NULL AND oi.variant_attributes IS NOT NULL;

        -- 出库行：先认来源订单行，再认来源通知行
        UPDATE "apps_kuaizhizao_sales_delivery_items" d
        SET variant_attributes = oi.variant_attributes
        FROM "apps_kuaizhizao_sales_order_items" oi
        WHERE oi.id = d.sales_order_item_id
          AND d.variant_attributes IS NULL AND oi.variant_attributes IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_delivery_items" d
        SET variant_attributes = ni.variant_attributes
        FROM "apps_kuaizhizao_shipment_notice_items" ni
        WHERE ni.id = d.shipment_notice_item_id
          AND d.variant_attributes IS NULL AND ni.variant_attributes IS NOT NULL;

        -- 退货行：先认来源出库行，再认来源订单行
        UPDATE "apps_kuaizhizao_sales_return_items" r
        SET variant_attributes = di.variant_attributes
        FROM "apps_kuaizhizao_sales_delivery_items" di
        WHERE di.id = r.sales_delivery_item_id
          AND r.variant_attributes IS NULL AND di.variant_attributes IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_return_items" r
        SET variant_attributes = oi.variant_attributes
        FROM "apps_kuaizhizao_sales_order_items" oi
        WHERE oi.id = r.sales_order_item_id
          AND r.variant_attributes IS NULL AND oi.variant_attributes IS NOT NULL;

        -- 送货单行：从来源出库行带入
        UPDATE "apps_kuaizhizao_delivery_notice_items" dn
        SET variant_attributes = di.variant_attributes
        FROM "apps_kuaizhizao_sales_delivery_items" di
        WHERE di.id = dn.delivery_item_id
          AND dn.variant_attributes IS NULL AND di.variant_attributes IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_delivery_notice_items"
            DROP COLUMN IF EXISTS "variant_attributes";
        ALTER TABLE "apps_kuaizhizao_sales_return_items"
            DROP COLUMN IF EXISTS "variant_attributes";
        ALTER TABLE "apps_kuaizhizao_sales_delivery_items"
            DROP COLUMN IF EXISTS "variant_attributes";
        ALTER TABLE "apps_kuaizhizao_shipment_notice_items"
            DROP COLUMN IF EXISTS "variant_attributes";
        ALTER TABLE "apps_kuaizhizao_sales_contract_items"
            DROP COLUMN IF EXISTS "gift_ref_unit_price",
            DROP COLUMN IF EXISTS "is_gift";
    """
