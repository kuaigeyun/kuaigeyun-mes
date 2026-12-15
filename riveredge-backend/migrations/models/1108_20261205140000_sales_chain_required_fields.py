"""销售链必填字段补全：明细行号、报价/合同汇率、评审行税率与交期、发货通知价格类型与行税率、销售退货价格类型与行税率/行仓库。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_quotation_items"
        ADD COLUMN IF NOT EXISTS "line_no" INT;
        ALTER TABLE "apps_kuaizhizao_sales_contract_items"
        ADD COLUMN IF NOT EXISTS "line_no" INT;
        ALTER TABLE "apps_kuaizhizao_sales_order_items"
        ADD COLUMN IF NOT EXISTS "line_no" INT;
        ALTER TABLE "apps_kuaizhizao_shipment_notice_items"
        ADD COLUMN IF NOT EXISTS "line_no" INT,
        ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(6,2) NOT NULL DEFAULT 0;
        ALTER TABLE "apps_kuaizhizao_sales_delivery_items"
        ADD COLUMN IF NOT EXISTS "line_no" INT;
        ALTER TABLE "apps_kuaizhizao_sales_return_items"
        ADD COLUMN IF NOT EXISTS "line_no" INT,
        ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
        ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(100);
        ALTER TABLE "apps_kuaizhizao_delivery_notice_items"
        ADD COLUMN IF NOT EXISTS "line_no" INT;

        UPDATE "apps_kuaizhizao_quotation_items" t SET line_no = s.rn
        FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY quotation_id ORDER BY id) AS rn
              FROM "apps_kuaizhizao_quotation_items") s WHERE t.id = s.id AND t.line_no IS NULL;
        UPDATE "apps_kuaizhizao_sales_contract_items" t SET line_no = s.rn
        FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY contract_id ORDER BY id) AS rn
              FROM "apps_kuaizhizao_sales_contract_items") s WHERE t.id = s.id AND t.line_no IS NULL;
        UPDATE "apps_kuaizhizao_sales_order_items" t SET line_no = s.rn
        FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY sales_order_id ORDER BY id) AS rn
              FROM "apps_kuaizhizao_sales_order_items") s WHERE t.id = s.id AND t.line_no IS NULL;
        UPDATE "apps_kuaizhizao_shipment_notice_items" t SET line_no = s.rn
        FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY notice_id ORDER BY id) AS rn
              FROM "apps_kuaizhizao_shipment_notice_items") s WHERE t.id = s.id AND t.line_no IS NULL;
        UPDATE "apps_kuaizhizao_sales_delivery_items" t SET line_no = s.rn
        FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY delivery_id ORDER BY id) AS rn
              FROM "apps_kuaizhizao_sales_delivery_items") s WHERE t.id = s.id AND t.line_no IS NULL;
        UPDATE "apps_kuaizhizao_sales_return_items" t SET line_no = s.rn
        FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY return_id ORDER BY id) AS rn
              FROM "apps_kuaizhizao_sales_return_items") s WHERE t.id = s.id AND t.line_no IS NULL;
        UPDATE "apps_kuaizhizao_delivery_notice_items" t SET line_no = s.rn
        FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY notice_id ORDER BY id) AS rn
              FROM "apps_kuaizhizao_delivery_notice_items") s WHERE t.id = s.id AND t.line_no IS NULL;

        ALTER TABLE "apps_kuaizhizao_quotations"
        ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(8,4) NOT NULL DEFAULT 1;
        ALTER TABLE "apps_kuaizhizao_sales_contracts"
        ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(8,4) NOT NULL DEFAULT 1;
        COMMENT ON COLUMN "apps_kuaizhizao_quotations"."exchange_rate" IS '汇率（相对本位币）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_contracts"."exchange_rate" IS '汇率（相对本位币）';

        ALTER TABLE "apps_kuaizhizao_sales_review_items"
        ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "delivery_date" DATE;
        COMMENT ON COLUMN "apps_kuaizhizao_sales_review_items"."tax_rate" IS '税率（%）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_review_items"."delivery_date" IS '行交期';

        ALTER TABLE "apps_kuaizhizao_shipment_notices"
        ADD COLUMN IF NOT EXISTS "price_type" VARCHAR(20);
        COMMENT ON COLUMN "apps_kuaizhizao_shipment_notices"."price_type" IS '价格类型：含税/不含税（继承销售订单）';
        COMMENT ON COLUMN "apps_kuaizhizao_shipment_notice_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_shipment_notice_items"."tax_rate" IS '税率（%），来源销售订单行';
        -- 存量：通知行的税率与通知头的价格类型回填自来源销售订单
        UPDATE "apps_kuaizhizao_shipment_notice_items" ni
        SET tax_rate = COALESCE(soi.tax_rate, 0)
        FROM "apps_kuaizhizao_sales_order_items" soi
        WHERE ni.sales_order_item_id = soi.id AND soi.tax_rate IS NOT NULL AND soi.tax_rate <> 0;
        UPDATE "apps_kuaizhizao_shipment_notices" n
        SET price_type = so.price_type
        FROM "apps_kuaizhizao_sales_orders" so
        WHERE n.sales_order_id = so.id AND n.price_type IS NULL AND so.price_type IS NOT NULL;

        ALTER TABLE "apps_kuaizhizao_sales_returns"
        ADD COLUMN IF NOT EXISTS "price_type" VARCHAR(20);
        COMMENT ON COLUMN "apps_kuaizhizao_sales_returns"."price_type" IS '价格类型：含税/不含税（继承销售订单/出库单）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_return_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_return_items"."tax_rate" IS '税率（%），来源销售出库行';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_return_items"."warehouse_id" IS '行退货仓库ID';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_return_items"."warehouse_name" IS '行退货仓库名称';
        -- 存量：退货行税率回填自来源销售出库行/订单行；行退货仓库取退货头的退货入库仓
        -- （存量行没有自己的仓，确认入库一直整单按表头仓过账，表头仓即事实上的行仓）
        UPDATE "apps_kuaizhizao_sales_return_items" ri
        SET tax_rate = soi.tax_rate
        FROM "apps_kuaizhizao_sales_order_items" soi
        WHERE ri.sales_order_item_id = soi.id AND soi.tax_rate IS NOT NULL AND soi.tax_rate <> 0;
        UPDATE "apps_kuaizhizao_sales_return_items" ri
        SET tax_rate = di.tax_rate
        FROM "apps_kuaizhizao_sales_delivery_items" di
        WHERE ri.sales_delivery_item_id = di.id AND di.tax_rate IS NOT NULL AND di.tax_rate <> 0;
        UPDATE "apps_kuaizhizao_sales_return_items" ri
        SET warehouse_id = r.warehouse_id,
            warehouse_name = r.warehouse_name
        FROM "apps_kuaizhizao_sales_returns" r
        WHERE ri.return_id = r.id;
        UPDATE "apps_kuaizhizao_sales_returns" sr
        SET price_type = src.price_type
        FROM (
            SELECT r.id, COALESCE(d.price_type, so.price_type) AS price_type
            FROM "apps_kuaizhizao_sales_returns" r
            LEFT JOIN "apps_kuaizhizao_sales_deliveries" d ON d.id = r.sales_delivery_id
            LEFT JOIN "apps_kuaizhizao_sales_orders" so ON so.id = r.sales_order_id
        ) src
        WHERE sr.id = src.id AND sr.price_type IS NULL AND src.price_type IS NOT NULL;

        ALTER TABLE "apps_kuaizhizao_delivery_notices"
        ADD COLUMN IF NOT EXISTS "notice_date" DATE;
        COMMENT ON COLUMN "apps_kuaizhizao_delivery_notices"."notice_date" IS '送货日期（单据日期）';
        COMMENT ON COLUMN "apps_kuaizhizao_delivery_notice_items"."line_no" IS '行号';
        -- 存量：送货日期取来源出库单的出库日期
        UPDATE "apps_kuaizhizao_delivery_notices" dn
        SET notice_date = d.delivery_time::date
        FROM "apps_kuaizhizao_sales_deliveries" d
        WHERE dn.sales_delivery_id = d.id AND dn.notice_date IS NULL AND d.delivery_time IS NOT NULL;

        ALTER TABLE "apps_kuaizhizao_sales_order_change_orders"
        ADD COLUMN IF NOT EXISTS "change_date" DATE;
        ALTER TABLE "apps_kuaizhizao_sales_order_change_items"
        ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(6,2) DEFAULT 0;
        COMMENT ON COLUMN "apps_kuaizhizao_sales_order_change_orders"."change_date" IS '变更申请日期';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_order_change_items"."tax_rate" IS '税率（%）';
        UPDATE "apps_kuaizhizao_sales_order_change_orders" SET change_date = created_at::date WHERE change_date IS NULL;
        UPDATE "apps_kuaizhizao_sales_order_change_items" ci
        SET tax_rate = soi.tax_rate
        FROM "apps_kuaizhizao_sales_order_items" soi
        WHERE ci.source_item_id = soi.id AND soi.tax_rate IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_quotation_items" DROP COLUMN IF EXISTS "line_no";
        ALTER TABLE "apps_kuaizhizao_sales_contract_items" DROP COLUMN IF EXISTS "line_no";
        ALTER TABLE "apps_kuaizhizao_sales_order_items" DROP COLUMN IF EXISTS "line_no";
        ALTER TABLE "apps_kuaizhizao_shipment_notice_items"
        DROP COLUMN IF EXISTS "line_no", DROP COLUMN IF EXISTS "tax_rate";
        ALTER TABLE "apps_kuaizhizao_sales_delivery_items" DROP COLUMN IF EXISTS "line_no";
        ALTER TABLE "apps_kuaizhizao_sales_return_items"
        DROP COLUMN IF EXISTS "line_no", DROP COLUMN IF EXISTS "tax_rate",
        DROP COLUMN IF EXISTS "warehouse_id", DROP COLUMN IF EXISTS "warehouse_name";
        ALTER TABLE "apps_kuaizhizao_delivery_notice_items" DROP COLUMN IF EXISTS "line_no";
        ALTER TABLE "apps_kuaizhizao_quotations" DROP COLUMN IF EXISTS "exchange_rate";
        ALTER TABLE "apps_kuaizhizao_sales_contracts" DROP COLUMN IF EXISTS "exchange_rate";
        ALTER TABLE "apps_kuaizhizao_sales_review_items"
        DROP COLUMN IF EXISTS "tax_rate", DROP COLUMN IF EXISTS "delivery_date";
        ALTER TABLE "apps_kuaizhizao_shipment_notices" DROP COLUMN IF EXISTS "price_type";
        ALTER TABLE "apps_kuaizhizao_sales_returns" DROP COLUMN IF EXISTS "price_type";
        ALTER TABLE "apps_kuaizhizao_delivery_notices" DROP COLUMN IF EXISTS "notice_date";
        ALTER TABLE "apps_kuaizhizao_sales_order_change_orders" DROP COLUMN IF EXISTS "change_date";
        ALTER TABLE "apps_kuaizhizao_sales_order_change_items" DROP COLUMN IF EXISTS "tax_rate";
    """
