"""批次 2 采购链必填项：采购订单变更单的变更申请日期与变更行税率。

变更单此前没有「变更申请日期」列（销售变更单有）；变更行没有税率列，新增行生效时一律套订单表头税率。
现在变更行记录变更前 / 变更后行税率，新增行同时记录副单位、行换算率、质量要求、是否检验与行附件，
生效时原样落到新增的订单行。

存量回填：变更申请日期取创建日期；变更行税率取原订单行的税率。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_order_change_orders"
            ADD COLUMN IF NOT EXISTS "change_date" DATE;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_change_orders"."change_date" IS '变更申请日期（不传取创建当天）';

        ALTER TABLE "apps_kuaizhizao_purchase_order_change_items"
            ADD COLUMN IF NOT EXISTS "before_tax_rate" DECIMAL(8,4),
            ADD COLUMN IF NOT EXISTS "after_tax_rate" DECIMAL(8,4),
            ADD COLUMN IF NOT EXISTS "after_aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "after_unit_conversion_rate" DECIMAL(18,8),
            ADD COLUMN IF NOT EXISTS "after_quality_requirements" TEXT,
            ADD COLUMN IF NOT EXISTS "after_inspection_required" BOOL,
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_change_items"."before_tax_rate" IS '变更前行税率（%）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_change_items"."after_tax_rate" IS '变更后行税率（%），生效时写回订单行';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_change_items"."after_aux_unit" IS '变更后副单位（新增行用）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_change_items"."after_unit_conversion_rate" IS '变更后行换算率（新增行用）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_change_items"."after_quality_requirements" IS '变更后质量要求（新增行用）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_change_items"."after_inspection_required" IS '变更后是否检验（新增行用）';
        COMMENT ON COLUMN "apps_kuaizhizao_purchase_order_change_items"."attachments" IS '行附件列表（新增行生效时落到订单行）';

        UPDATE "apps_kuaizhizao_purchase_order_change_orders"
        SET change_date = created_at::date
        WHERE change_date IS NULL;

        UPDATE "apps_kuaizhizao_purchase_order_change_items" poci
        SET before_tax_rate = poi.tax_rate,
            after_tax_rate = poi.tax_rate
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = poci.source_item_id
          AND poci.before_tax_rate IS NULL
          AND poci.change_type <> 'LINE_ADD';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_purchase_order_change_items"
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "after_inspection_required",
            DROP COLUMN IF EXISTS "after_quality_requirements",
            DROP COLUMN IF EXISTS "after_unit_conversion_rate",
            DROP COLUMN IF EXISTS "after_aux_unit",
            DROP COLUMN IF EXISTS "after_tax_rate",
            DROP COLUMN IF EXISTS "before_tax_rate";

        ALTER TABLE "apps_kuaizhizao_purchase_order_change_orders"
            DROP COLUMN IF EXISTS "change_date";
    """
