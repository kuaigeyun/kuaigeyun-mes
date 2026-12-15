"""批次 2 采购链必填项：采购申请明细行号。

行号由后端按明细顺序落行（保存时重排），此前申请行没有这列，下推询价单 / 采购订单时带不出行号。
存量按申请单内 id 顺序回填 1..n。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_requisition_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_requisition_items"."line_no" IS '行号（后端按明细顺序落行，拆出的未转行沿用原行行号）';

        UPDATE "apps_kuaizhizao_purchase_requisition_items" ri
        SET line_no = src.rn
        FROM (
            SELECT id, ROW_NUMBER() OVER (
                PARTITION BY tenant_id, requisition_id ORDER BY id
            ) AS rn
            FROM "apps_kuaizhizao_purchase_requisition_items"
        ) src
        WHERE src.id = ri.id;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_requisition_items"
            DROP COLUMN IF EXISTS "line_no";
    """
