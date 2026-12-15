"""批次 2 采购链必填项：采购订单明细行号。

采购订单行此前没有行号列（扫描器曾把变更表的外键 order 误当成行号）。
行号由后端按明细顺序落行；由请购 / 询价下推时沿用来源行号。
存量按订单内 id 顺序回填 1..n。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_order_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_items"."line_no" IS '行号（手工建单按明细顺序落行，请购 / 询价下推沿用来源行号）';

        UPDATE "apps_kuaizhizao_purchase_order_items" poi
        SET line_no = src.rn
        FROM (
            SELECT id, ROW_NUMBER() OVER (
                PARTITION BY tenant_id, order_id ORDER BY id
            ) AS rn
            FROM "apps_kuaizhizao_purchase_order_items"
        ) src
        WHERE src.id = poi.id;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_order_items"
            DROP COLUMN IF EXISTS "line_no";
    """
