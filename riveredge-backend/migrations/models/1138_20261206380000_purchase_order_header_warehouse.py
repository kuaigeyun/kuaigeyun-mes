"""采购订单表头默认入库仓库。

采购下推收货通知 / 采购入库时，明细的入库仓库此前按「弹窗每行所选 → 物料默认仓 → 租户首个启用仓」解析；
联调库里绝大多数物料没配默认仓，实际生效的几乎就是「id 最小的那个仓」，多仓租户会被静默入错仓。

现在：
- 采购订单表头记录默认入库仓库（id + 名称快照），下推时作为明细仓库的真源（弹窗可逐行改），
  下推生成的收货通知表头沿用；采购订单页面可录入、列表与详情展示；
- 仓库解析去掉「租户首个启用仓」：都定不了时报错让用户选，租户只有一个启用普通仓时才直接取它。

存量回填：按下游单据实际用的仓库回填——收货通知表头仓库（未删除）唯一时取它，否则看采购入库单表头仓库；
两者都不唯一的订单留空，下推时由用户逐行选择。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_orders"
            ADD COLUMN IF NOT EXISTS "warehouse_id" INT,
            ADD COLUMN IF NOT EXISTS "warehouse_name" VARCHAR(100);

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_orders"."warehouse_id" IS '默认入库仓库ID（下推收货通知 / 入库的明细默认仓）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_orders"."warehouse_name" IS '默认入库仓库名称';

        UPDATE "apps_kuaizhizao_purchase_orders" po
        SET warehouse_id = src.wid,
            warehouse_name = src.wname
        FROM (
            SELECT n.purchase_order_id,
                   MIN(n.warehouse_id) AS wid,
                   MIN(COALESCE(NULLIF(btrim(n.warehouse_name), ''), w.name)) AS wname
            FROM "apps_kuaizhizao_receipt_notices" n
            LEFT JOIN "apps_master_data_warehouses" w
                   ON w.id = n.warehouse_id AND w.tenant_id = n.tenant_id
            WHERE n.deleted_at IS NULL
              AND n.purchase_order_id IS NOT NULL
              AND n.warehouse_id IS NOT NULL
            GROUP BY n.purchase_order_id
            HAVING COUNT(DISTINCT n.warehouse_id) = 1
        ) src
        WHERE src.purchase_order_id = po.id
          AND po.deleted_at IS NULL
          AND po.warehouse_id IS NULL;

        UPDATE "apps_kuaizhizao_purchase_orders" po
        SET warehouse_id = src.wid,
            warehouse_name = src.wname
        FROM (
            SELECT r.purchase_order_id,
                   MIN(r.warehouse_id) AS wid,
                   MIN(COALESCE(NULLIF(btrim(r.warehouse_name), ''), w.name)) AS wname
            FROM "apps_kuaizhizao_purchase_receipts" r
            LEFT JOIN "apps_master_data_warehouses" w
                   ON w.id = r.warehouse_id AND w.tenant_id = r.tenant_id
            WHERE r.deleted_at IS NULL
              AND r.purchase_order_id IS NOT NULL
              AND r.warehouse_id IS NOT NULL
            GROUP BY r.purchase_order_id
            HAVING COUNT(DISTINCT r.warehouse_id) = 1
        ) src
        WHERE src.purchase_order_id = po.id
          AND po.deleted_at IS NULL
          AND po.warehouse_id IS NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_orders"
            DROP COLUMN IF EXISTS "warehouse_name",
            DROP COLUMN IF EXISTS "warehouse_id";
    """
