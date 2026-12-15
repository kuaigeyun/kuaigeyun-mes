"""批次 2 采购链必填项：采购入库单的汇率、行号与行级质量要求。

采购入库单表头没有汇率列；入库行没有行号、是否检验、质量要求列，
订单 / 收货通知下推或通知仓库生成入库草稿时这些信息全部丢失。

现在：
- 表头记录汇率（未传时与来源采购订单一致）；
- 行记录行号（请求体没带按明细顺序）、是否检验与质量要求（没传时从来源收货通知行、其次采购订单行带入）。

存量回填：汇率取来源采购订单；行号按入库单内顺序；是否检验、质量要求取来源收货通知行、其次采购订单行；
行仓库为空的取表头入库仓库（确认入库过账本就按「行仓库 → 库位所属仓 → 表头仓库」解析，
存量没有「行仓库为空但带库位」的行，回填结果与过账口径一致）。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(12,6) NOT NULL DEFAULT 1;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipts"."exchange_rate" IS '汇率（与来源采购订单一致）';

        ALTER TABLE "apps_kuaizhizao_purchase_receipt_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "inspection_required" BOOL,
            ADD COLUMN IF NOT EXISTS "quality_requirements" TEXT;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipt_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipt_items"."inspection_required" IS '是否检验（承接收货通知行 / 采购订单行）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_receipt_items"."quality_requirements" IS '质量要求（承接收货通知行 / 采购订单行）';

        UPDATE "apps_kuaizhizao_purchase_receipts" pr
        SET exchange_rate = po.exchange_rate
        FROM "apps_kuaizhizao_purchase_orders" po
        WHERE po.id = pr.purchase_order_id
          AND po.exchange_rate IS NOT NULL
          AND pr.exchange_rate IS DISTINCT FROM round(po.exchange_rate, 6);

        UPDATE "apps_kuaizhizao_purchase_receipt_items" pri
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY receipt_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_purchase_receipt_items"
        ) src
        WHERE src.id = pri.id;

        UPDATE "apps_kuaizhizao_purchase_receipt_items" pri
        SET inspection_required = rni.inspection_required
        FROM "apps_kuaizhizao_receipt_notice_items" rni
        WHERE rni.id = pri.receipt_notice_item_id
          AND pri.inspection_required IS NULL
          AND rni.inspection_required IS NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_receipt_items" pri
        SET inspection_required = poi.inspection_required
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = pri.purchase_order_item_id
          AND pri.inspection_required IS NULL
          AND poi.inspection_required IS NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_receipt_items" pri
        SET quality_requirements = rni.quality_requirements
        FROM "apps_kuaizhizao_receipt_notice_items" rni
        WHERE rni.id = pri.receipt_notice_item_id
          AND pri.quality_requirements IS NULL
          AND NULLIF(btrim(rni.quality_requirements), '') IS NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_receipt_items" pri
        SET quality_requirements = poi.quality_requirements
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = pri.purchase_order_item_id
          AND pri.quality_requirements IS NULL
          AND NULLIF(btrim(poi.quality_requirements), '') IS NOT NULL;

        UPDATE "apps_kuaizhizao_purchase_receipt_items" pri
        SET warehouse_id = pr.warehouse_id,
            warehouse_name = pr.warehouse_name
        FROM "apps_kuaizhizao_purchase_receipts" pr
        WHERE pr.id = pri.receipt_id
          AND pri.warehouse_id IS NULL
          AND pr.warehouse_id IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_receipt_items"
            DROP COLUMN IF EXISTS "quality_requirements",
            DROP COLUMN IF EXISTS "inspection_required",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_purchase_receipts"
            DROP COLUMN IF EXISTS "exchange_rate";
    """
