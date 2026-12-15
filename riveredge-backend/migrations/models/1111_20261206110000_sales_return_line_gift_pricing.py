"""批次 1 建议项：销售退货行价格建单落行 —— 赠品标记落列，未确认退货单的零价行按来源行一次性回填单价。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_return_items"
        ADD COLUMN IF NOT EXISTS "is_gift" BOOL NOT NULL DEFAULT FALSE;
        COMMENT ON COLUMN "apps_kuaizhizao_sales_return_items"."is_gift" IS '是否赠品（建单时从来源销售出库行 / 订单行带入；赠品行金额为 0）';

        -- 存量：赠品标记按来源行回填，出库行优先，其次订单行
        UPDATE "apps_kuaizhizao_sales_return_items" ri
        SET is_gift = TRUE
        FROM "apps_kuaizhizao_sales_delivery_items" di
        WHERE ri.sales_delivery_item_id = di.id
          AND di.deleted_at IS NULL
          AND di.is_gift = TRUE
          AND ri.is_gift = FALSE;

        UPDATE "apps_kuaizhizao_sales_return_items" ri
        SET is_gift = TRUE
        FROM "apps_kuaizhizao_sales_order_items" soi
        WHERE ri.sales_order_item_id = soi.id
          AND soi.is_gift = TRUE
          AND ri.is_gift = FALSE
          AND NOT EXISTS (
              SELECT 1 FROM "apps_kuaizhizao_sales_delivery_items" di
              WHERE di.id = ri.sales_delivery_item_id AND di.deleted_at IS NULL
          );

        -- 存量：未确认的退货单上单价为 0 且回链了来源行的行，按原确认时回填的同一口径
        -- 从来源出库行、其次订单行一次性补上单价（赠品行只带参考价，金额仍为 0）。
        -- 已确认（已退货）的单据不动：确认时单价已落行，红字应收已按当时金额生成。
        CREATE TEMP TABLE _sales_return_price_backfill ON COMMIT DROP AS
        SELECT ri.id AS line_id,
               COALESCE(NULLIF(di.unit_price, 0), NULLIF(soi.unit_price, 0)) AS unit_price
        FROM "apps_kuaizhizao_sales_return_items" ri
        JOIN "apps_kuaizhizao_sales_returns" r
          ON r.id = ri.return_id AND r.deleted_at IS NULL
        LEFT JOIN "apps_kuaizhizao_sales_delivery_items" di
               ON di.id = ri.sales_delivery_item_id AND di.deleted_at IS NULL
        LEFT JOIN "apps_kuaizhizao_sales_order_items" soi
               ON soi.id = ri.sales_order_item_id
        WHERE ri.deleted_at IS NULL
          AND r.status <> '已退货'
          AND ri.unit_price = 0
          AND COALESCE(NULLIF(di.unit_price, 0), NULLIF(soi.unit_price, 0)) IS NOT NULL;

        UPDATE "apps_kuaizhizao_sales_return_items" ri
        SET unit_price = b.unit_price,
            total_amount = CASE
                WHEN ri.is_gift THEN 0
                WHEN ri.total_amount <> 0 THEN ri.total_amount
                ELSE ROUND(ri.return_quantity * b.unit_price, 2)
            END
        FROM _sales_return_price_backfill b
        WHERE ri.id = b.line_id;

        -- 被回填行的退货单：表头金额由明细派生，同步重算
        UPDATE "apps_kuaizhizao_sales_returns" r
        SET total_amount = s.total_amount
        FROM (
            SELECT ri.return_id, SUM(ri.total_amount) AS total_amount
            FROM "apps_kuaizhizao_sales_return_items" ri
            WHERE ri.deleted_at IS NULL
              AND ri.return_id IN (
                  SELECT i2.return_id
                  FROM "apps_kuaizhizao_sales_return_items" i2
                  JOIN _sales_return_price_backfill b ON b.line_id = i2.id
              )
            GROUP BY ri.return_id
        ) s
        WHERE s.return_id = r.id
          AND r.total_amount <> s.total_amount;

        DROP TABLE _sales_return_price_backfill;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_return_items"
        DROP COLUMN IF EXISTS "is_gift";
    """
