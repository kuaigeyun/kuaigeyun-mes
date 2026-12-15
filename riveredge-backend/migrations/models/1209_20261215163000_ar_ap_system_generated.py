"""应收应付标记是否由业务单据自动生成。

手工新建、从源单加载为 false，列表可以删除。
入库、出库、发票、对账、退货等自动生成的为 true，列表删除拒绝，由上游单据清理。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_payables"
            ADD COLUMN IF NOT EXISTS "system_generated" BOOL NOT NULL DEFAULT FALSE;
        ALTER TABLE "apps_kuaicaiwu_receivables"
            ADD COLUMN IF NOT EXISTS "system_generated" BOOL NOT NULL DEFAULT FALSE;
        COMMENT ON COLUMN "apps_kuaicaiwu_payables"."system_generated"
            IS '业务单据自动生成。为真时列表不能删除，须由上游单据撤回或反审核清理';
        COMMENT ON COLUMN "apps_kuaicaiwu_receivables"."system_generated"
            IS '业务单据自动生成。为真时列表不能删除，须由上游单据撤回或反审核清理';

        UPDATE "apps_kuaicaiwu_payables" AS p
        SET "system_generated" = TRUE
        WHERE COALESCE(p."source_type", '') NOT IN (
            '手工', 'manual', 'MANUAL', 'Manual', '',
            '采购订单', 'purchase_order', 'PurchaseOrder',
            '采购入库', 'purchase_receipt', 'PurchaseReceipt'
        )
        OR (
            COALESCE(p."source_type", '') IN ('采购入库', 'purchase_receipt', 'PurchaseReceipt')
            AND (
                COALESCE(p."notes", '') LIKE '由采购入库单 %自动生成'
                OR EXISTS (
                    SELECT 1
                    FROM "apps_kuaizhizao_document_relations" AS r
                    WHERE r."tenant_id" = p."tenant_id"
                      AND r."target_type" = 'payable'
                      AND r."target_id" = p."id"
                      AND r."deleted_at" IS NULL
                      AND r."relation_desc" = '采购入库确认自动生成应付单'
                )
            )
        );

        UPDATE "apps_kuaicaiwu_receivables" AS rcv
        SET "system_generated" = TRUE
        WHERE COALESCE(rcv."source_type", '') NOT IN (
            '手工', 'manual', 'MANUAL', 'Manual', '',
            'sales_order', 'sales_delivery'
        );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaicaiwu_payables" DROP COLUMN IF EXISTS "system_generated";
        ALTER TABLE "apps_kuaicaiwu_receivables" DROP COLUMN IF EXISTS "system_generated";
    """
