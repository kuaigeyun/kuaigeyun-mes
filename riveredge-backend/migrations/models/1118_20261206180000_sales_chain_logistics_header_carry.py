"""批次 1 建议项：销售链物流组与客户订单号沿链路落表头。

- 发货通知单加 customer_order_no / shipping_method：随来源销售订单带入并落库，通知仓库时知道按什么方式发。
- 送货单加 customer_order_no：随来源出库单（其次销售订单）带入并落库，客户按它对单。
- 销售退货单加 customer_contact / customer_phone / customer_order_no：随来源出库单（其次销售订单）带入并落库。
- 销售出库单加 carrier（承运商）：出库时确定，下推送货单时带过去；存量不回填。
- 存量回填（只填空值）：按表头上的来源单据 id 从来源单据表头带入。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_shipment_notices"
            ADD COLUMN IF NOT EXISTS "customer_order_no" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "shipping_method" VARCHAR(50);
        ALTER TABLE "apps_kuaizhizao_delivery_notices"
            ADD COLUMN IF NOT EXISTS "customer_order_no" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_sales_returns"
            ADD COLUMN IF NOT EXISTS "customer_contact" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "customer_phone" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "customer_order_no" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_sales_deliveries"
            ADD COLUMN IF NOT EXISTS "carrier" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_shipment_notices"."customer_order_no" IS '客户订单号（来源销售订单）';
        COMMENT ON COLUMN "apps_kuaizhizao_shipment_notices"."shipping_method" IS '发货方式（来源销售订单）';
        COMMENT ON COLUMN "apps_kuaizhizao_delivery_notices"."customer_order_no" IS '客户订单号（来源销售订单）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_returns"."customer_contact" IS '客户联系人（来源订单 / 出库单）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_returns"."customer_phone" IS '客户电话（来源订单 / 出库单）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_returns"."customer_order_no" IS '客户订单号（来源销售订单）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_deliveries"."carrier" IS '承运商';

        -- 发货通知单：客户订单号 / 发货方式从来源销售订单带入
        UPDATE "apps_kuaizhizao_shipment_notices" n
        SET customer_order_no = so.customer_order_no
        FROM "apps_kuaizhizao_sales_orders" so
        WHERE so.id = n.sales_order_id AND so.tenant_id = n.tenant_id
          AND n.customer_order_no IS NULL
          AND NULLIF(TRIM(so.customer_order_no), '') IS NOT NULL;
        UPDATE "apps_kuaizhizao_shipment_notices" n
        SET shipping_method = so.shipping_method
        FROM "apps_kuaizhizao_sales_orders" so
        WHERE so.id = n.sales_order_id AND so.tenant_id = n.tenant_id
          AND n.shipping_method IS NULL
          AND NULLIF(TRIM(so.shipping_method), '') IS NOT NULL;

        -- 送货单：客户订单号先认来源出库单表头，再认来源销售订单
        UPDATE "apps_kuaizhizao_delivery_notices" dn
        SET customer_order_no = d.customer_order_no
        FROM "apps_kuaizhizao_sales_deliveries" d
        WHERE d.id = dn.sales_delivery_id AND d.tenant_id = dn.tenant_id
          AND dn.customer_order_no IS NULL
          AND NULLIF(TRIM(d.customer_order_no), '') IS NOT NULL;
        UPDATE "apps_kuaizhizao_delivery_notices" dn
        SET customer_order_no = so.customer_order_no
        FROM "apps_kuaizhizao_sales_orders" so
        WHERE so.id = dn.sales_order_id AND so.tenant_id = dn.tenant_id
          AND dn.customer_order_no IS NULL
          AND NULLIF(TRIM(so.customer_order_no), '') IS NOT NULL;

        -- 销售退货单：联系人 / 电话 / 客户订单号先认来源出库单，再认来源销售订单
        UPDATE "apps_kuaizhizao_sales_returns" r
        SET customer_contact = d.customer_contact
        FROM "apps_kuaizhizao_sales_deliveries" d
        WHERE d.id = r.sales_delivery_id AND d.tenant_id = r.tenant_id
          AND r.customer_contact IS NULL
          AND NULLIF(TRIM(d.customer_contact), '') IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_returns" r
        SET customer_phone = d.customer_phone
        FROM "apps_kuaizhizao_sales_deliveries" d
        WHERE d.id = r.sales_delivery_id AND d.tenant_id = r.tenant_id
          AND r.customer_phone IS NULL
          AND NULLIF(TRIM(d.customer_phone), '') IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_returns" r
        SET customer_order_no = d.customer_order_no
        FROM "apps_kuaizhizao_sales_deliveries" d
        WHERE d.id = r.sales_delivery_id AND d.tenant_id = r.tenant_id
          AND r.customer_order_no IS NULL
          AND NULLIF(TRIM(d.customer_order_no), '') IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_returns" r
        SET customer_contact = so.customer_contact
        FROM "apps_kuaizhizao_sales_orders" so
        WHERE so.id = r.sales_order_id AND so.tenant_id = r.tenant_id
          AND r.customer_contact IS NULL
          AND NULLIF(TRIM(so.customer_contact), '') IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_returns" r
        SET customer_phone = so.customer_phone
        FROM "apps_kuaizhizao_sales_orders" so
        WHERE so.id = r.sales_order_id AND so.tenant_id = r.tenant_id
          AND r.customer_phone IS NULL
          AND NULLIF(TRIM(so.customer_phone), '') IS NOT NULL;
        UPDATE "apps_kuaizhizao_sales_returns" r
        SET customer_order_no = so.customer_order_no
        FROM "apps_kuaizhizao_sales_orders" so
        WHERE so.id = r.sales_order_id AND so.tenant_id = r.tenant_id
          AND r.customer_order_no IS NULL
          AND NULLIF(TRIM(so.customer_order_no), '') IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_deliveries"
            DROP COLUMN IF EXISTS "carrier";
        ALTER TABLE "apps_kuaizhizao_sales_returns"
            DROP COLUMN IF EXISTS "customer_order_no",
            DROP COLUMN IF EXISTS "customer_phone",
            DROP COLUMN IF EXISTS "customer_contact";
        ALTER TABLE "apps_kuaizhizao_delivery_notices"
            DROP COLUMN IF EXISTS "customer_order_no";
        ALTER TABLE "apps_kuaizhizao_shipment_notices"
            DROP COLUMN IF EXISTS "shipping_method",
            DROP COLUMN IF EXISTS "customer_order_no";
    """
