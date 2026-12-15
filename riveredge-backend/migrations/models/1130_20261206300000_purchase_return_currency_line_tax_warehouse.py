"""批次 2 采购链必填项：采购退货单的币种、汇率、行级税率与行仓库。

采购退货单表头没有币种、汇率、税额、价税合计和采购员列；退货行没有行号、税率、含税录入价、仓库、
生产日期、是否检验、质量要求和行附件列。订单 / 入库单下推或按行取单生成退货单时这些信息全部丢失，
确认退货过账只能一律按表头仓库扣减。

现在：
- 表头记录币种与汇率（与来源采购入库单 / 采购订单同口径）、采购员、税额与价税合计（由明细按行税率派生）；
- 行记录行号（请求体没带按明细顺序）、税率、含税录入价、生产日期、是否检验、质量要求（没传时从来源入库行、
  其次采购订单行带入）、行仓库（没传时取库位所属仓，其次表头仓库）与行附件；
- 确认退货 / 撤回确认的库存扣减与回补只认行仓库。

存量回填：币种、汇率、采购员取来源采购订单（直接关联，或经入库单关联），其次入库单表头；
行号按退货单内顺序；税率、含税录入价、生产日期、是否检验、质量要求取来源入库行，其次采购订单行；
行仓库取库位所属仓，其次表头仓库（确认退货过账本就按表头仓库扣减，回填结果与既有过账口径一致）；
表头税额 / 价税合计按回填后的行税率计算（仍有行税率为空的单据不回填，留空表示税额未知）。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_returns"
            ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10) NOT NULL DEFAULT 'CNY',
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(12,6) NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "buyer_id" INT,
            ADD COLUMN IF NOT EXISTS "buyer_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "tax_amount" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(14,4);

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_returns"."currency" IS '币种（与来源采购入库单 / 采购订单一致）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_returns"."exchange_rate" IS '汇率（与来源采购入库单 / 采购订单一致）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_returns"."buyer_id" IS '采购员ID（随来源单据带入）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_returns"."buyer_name" IS '采购员姓名快照';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_returns"."tax_amount" IS '税额（明细行金额按行税率派生；行税率不全时为空）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_returns"."net_amount" IS '价税合计（未税合计 + 税额；行税率不全时为空）';

        ALTER TABLE "apps_kuaizhizao_purchase_return_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(6,2),
            ADD COLUMN IF NOT EXISTS "display_unit_price" DECIMAL(12,4),
            ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "manufacturing_date" DATE,
            ADD COLUMN IF NOT EXISTS "inspection_required" BOOL,
            ADD COLUMN IF NOT EXISTS "quality_requirements" TEXT,
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_return_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_return_items"."tax_rate" IS '行税率（%），承接入库行 / 采购订单行';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_return_items"."display_unit_price" IS '含税录入单价（承接入库行 / 采购订单行；为空表示行单价即未税录入价）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_return_items"."warehouse_id" IS '行退货出库仓库ID（确认退货只认行仓库）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_return_items"."warehouse_name" IS '行退货出库仓库名称';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_return_items"."manufacturing_date" IS '生产日期（承接入库行）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_return_items"."inspection_required" IS '是否检验（承接入库行 / 采购订单行）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_return_items"."quality_requirements" IS '质量要求（承接入库行 / 采购订单行）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_return_items"."attachments" IS '行附件列表';

        UPDATE "apps_kuaizhizao_purchase_return_items" ri
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY return_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_purchase_return_items"
        ) src
        WHERE src.id = ri.id;

        UPDATE "apps_kuaizhizao_purchase_return_items" ri
        SET warehouse_id = src.warehouse_id,
            warehouse_name = src.warehouse_name
        FROM (
            SELECT x.id,
                   COALESCE(loc.warehouse_id, pr.warehouse_id) AS warehouse_id,
                   COALESCE(loc_wh.name, pr.warehouse_name) AS warehouse_name
            FROM "apps_kuaizhizao_purchase_return_items" x
            JOIN "apps_kuaizhizao_purchase_returns" pr ON pr.id = x.return_id
            LEFT JOIN "apps_master_data_storage_locations" loc ON loc.id = x.location_id
            LEFT JOIN "apps_master_data_warehouses" loc_wh ON loc_wh.id = loc.warehouse_id
        ) src
        WHERE src.id = ri.id
          AND ri.warehouse_id IS NULL
          AND src.warehouse_id IS NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_return_items" ri
        SET tax_rate = pri.tax_rate,
            display_unit_price = COALESCE(pri.display_unit_price, ri.display_unit_price),
            manufacturing_date = pri.manufacturing_date,
            inspection_required = COALESCE(pri.inspection_required, ri.inspection_required),
            quality_requirements = COALESCE(pri.quality_requirements, ri.quality_requirements)
        FROM "apps_kuaizhizao_purchase_receipt_items" pri
        WHERE pri.id = ri.purchase_receipt_item_id
          AND (ri.tax_rate IS NULL
               OR ri.display_unit_price IS NULL
               OR ri.manufacturing_date IS NULL
               OR ri.inspection_required IS NULL
               OR ri.quality_requirements IS NULL);

        UPDATE "apps_kuaizhizao_purchase_return_items" ri
        SET tax_rate = poi.tax_rate
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = ri.purchase_order_item_id
          AND ri.tax_rate IS NULL
          AND poi.tax_rate IS NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_return_items" ri
        SET display_unit_price = poi.display_unit_price
        FROM "apps_kuaizhizao_purchase_order_items" poi
        JOIN "apps_kuaizhizao_purchase_orders" po ON po.id = poi.order_id
        WHERE poi.id = ri.purchase_order_item_id
          AND ri.display_unit_price IS NULL
          AND po.price_type = 'tax_inclusive'
          AND poi.display_unit_price IS NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_return_items" ri
        SET inspection_required = poi.inspection_required
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = ri.purchase_order_item_id
          AND ri.inspection_required IS NULL
          AND poi.inspection_required IS NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_return_items" ri
        SET quality_requirements = poi.quality_requirements
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = ri.purchase_order_item_id
          AND ri.quality_requirements IS NULL
          AND NULLIF(btrim(poi.quality_requirements), '') IS NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_returns" pr
        SET currency = src.currency,
            exchange_rate = src.exchange_rate
        FROM (
            SELECT r.id,
                   COALESCE(po_direct.currency, po_via_receipt.currency, pr_receipt.currency) AS currency,
                   COALESCE(po_direct.exchange_rate, po_via_receipt.exchange_rate, pr_receipt.exchange_rate) AS exchange_rate
            FROM "apps_kuaizhizao_purchase_returns" r
            LEFT JOIN "apps_kuaizhizao_purchase_orders" po_direct ON po_direct.id = r.purchase_order_id
            LEFT JOIN "apps_kuaizhizao_purchase_receipts" pr_receipt ON pr_receipt.id = r.purchase_receipt_id
            LEFT JOIN "apps_kuaizhizao_purchase_orders" po_via_receipt ON po_via_receipt.id = pr_receipt.purchase_order_id
        ) src
        WHERE src.id = pr.id
          AND src.currency IS NOT NULL AND btrim(src.currency) <> ''
          AND src.exchange_rate IS NOT NULL
          AND (pr.currency <> src.currency
               OR pr.exchange_rate IS DISTINCT FROM round(src.exchange_rate, 6));

        UPDATE "apps_kuaizhizao_purchase_returns" pr
        SET buyer_id = src.buyer_id,
            buyer_name = src.buyer_name
        FROM (
            SELECT r.id,
                   COALESCE(po_direct.buyer_id, pr_receipt.buyer_id, po_via_receipt.buyer_id) AS buyer_id,
                   COALESCE(po_direct.buyer_name, pr_receipt.buyer_name, po_via_receipt.buyer_name) AS buyer_name
            FROM "apps_kuaizhizao_purchase_returns" r
            LEFT JOIN "apps_kuaizhizao_purchase_orders" po_direct ON po_direct.id = r.purchase_order_id
            LEFT JOIN "apps_kuaizhizao_purchase_receipts" pr_receipt ON pr_receipt.id = r.purchase_receipt_id
            LEFT JOIN "apps_kuaizhizao_purchase_orders" po_via_receipt ON po_via_receipt.id = pr_receipt.purchase_order_id
        ) src
        WHERE src.id = pr.id
          AND src.buyer_id IS NOT NULL
          AND pr.buyer_id IS NULL;

        UPDATE "apps_kuaizhizao_purchase_returns" pr
        SET tax_amount = agg.tax_amount,
            net_amount = pr.total_amount + agg.tax_amount
        FROM (
            SELECT ri.return_id,
                   SUM(round(round(COALESCE(ri.total_amount, 0), 2) * COALESCE(ri.tax_rate, 0) / 100, 2)) AS tax_amount
            FROM "apps_kuaizhizao_purchase_return_items" ri
            GROUP BY ri.return_id
        ) agg
        WHERE agg.return_id = pr.id
          AND pr.tax_amount IS NULL
          AND NOT EXISTS (
              SELECT 1 FROM "apps_kuaizhizao_purchase_return_items" x
              WHERE x.return_id = pr.id AND x.tax_rate IS NULL
          );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_return_items"
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "quality_requirements",
            DROP COLUMN IF EXISTS "inspection_required",
            DROP COLUMN IF EXISTS "manufacturing_date",
            DROP COLUMN IF EXISTS "warehouse_name",
            DROP COLUMN IF EXISTS "warehouse_id",
            DROP COLUMN IF EXISTS "display_unit_price",
            DROP COLUMN IF EXISTS "tax_rate",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_purchase_returns"
            DROP COLUMN IF EXISTS "net_amount",
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "buyer_name",
            DROP COLUMN IF EXISTS "buyer_id",
            DROP COLUMN IF EXISTS "exchange_rate",
            DROP COLUMN IF EXISTS "currency";
    """
