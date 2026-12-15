"""批次 2 采购链必填项：收货通知单的通知日期、币种、汇率与行级承接字段。

收货通知单此前只有计划收货日期，没有单据日期（通知日期），也没有币种和汇率；
通知行没有行号、税率、含税录入价、双计量、往来料号、型号、是否检验、质量要求和行附件。
订单下推时这些信息全部丢失，通知仓库生成采购入库草稿时只能回查订单行取税率与单价。

现在：
- 表头记录通知日期（不传取创建当天）、币种与汇率（与来源采购订单同口径）；
- 行单价 unit_price 固定为未税口径，含税录入价随行 display_unit_price 承接订单行，
  转采购入库时原样带给入库行（与订单直接下推入库同一口径）；
- 行税率、是否检验、质量要求、行附件、双计量、往来料号、型号承接订单行并落在通知行上。

存量回填：通知日期取创建日期；币种、汇率取来源采购订单；行号按通知单内顺序；
行税率、含税录入价、是否检验、质量要求、行附件、双计量、往来料号、型号取来源订单行；
行仓库为空的取表头入库仓库（表头仓库是单据默认仓，行可覆盖）。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_receipt_notices"
            ADD COLUMN IF NOT EXISTS "notice_date" DATE,
            ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10) NOT NULL DEFAULT 'CNY',
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(12,6) NOT NULL DEFAULT 1;

        COMMENT ON COLUMN "apps_kuaizhizao_receipt_notices"."notice_date" IS '通知日期（单据日期，不传取创建当天）';
        COMMENT ON COLUMN "apps_kuaizhizao_receipt_notices"."currency" IS '币种（与来源采购订单一致）';
        COMMENT ON COLUMN "apps_kuaizhizao_receipt_notices"."exchange_rate" IS '汇率（与来源采购订单一致）';

        ALTER TABLE "apps_kuaizhizao_receipt_notice_items"
            ADD COLUMN IF NOT EXISTS "line_no" INT NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(8,4),
            ADD COLUMN IF NOT EXISTS "display_unit_price" DECIMAL(12,4),
            ADD COLUMN IF NOT EXISTS "inspection_required" BOOL,
            ADD COLUMN IF NOT EXISTS "quality_requirements" TEXT,
            ADD COLUMN IF NOT EXISTS "attachments" JSONB,
            ADD COLUMN IF NOT EXISTS "material_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "partner_material_code" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "partner_material_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "aux_quantity" DECIMAL(18,4),
            ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "unit_conversion_rate" DECIMAL(18,8);

        COMMENT ON COLUMN "apps_kuaizhizao_receipt_notice_items"."line_no" IS '行号';
        COMMENT ON COLUMN "apps_kuaizhizao_receipt_notice_items"."tax_rate" IS '行税率（%），承接采购订单行，转采购入库时带给入库行';
        COMMENT ON COLUMN "apps_kuaizhizao_receipt_notice_items"."display_unit_price" IS '含税录入单价（承接采购订单行；为空表示行单价即未税录入价）';
        COMMENT ON COLUMN "apps_kuaizhizao_receipt_notice_items"."inspection_required" IS '是否检验（承接采购订单行）';
        COMMENT ON COLUMN "apps_kuaizhizao_receipt_notice_items"."quality_requirements" IS '质量要求（承接采购订单行）';

        UPDATE "apps_kuaizhizao_receipt_notices"
        SET notice_date = created_at::date
        WHERE notice_date IS NULL;

        UPDATE "apps_kuaizhizao_receipt_notices" rn
        SET currency = po.currency,
            exchange_rate = po.exchange_rate
        FROM "apps_kuaizhizao_purchase_orders" po
        WHERE po.id = rn.purchase_order_id
          AND po.currency IS NOT NULL AND btrim(po.currency) <> ''
          AND po.exchange_rate IS NOT NULL
          AND (rn.currency <> po.currency
               OR rn.exchange_rate IS DISTINCT FROM round(po.exchange_rate, 6));

        UPDATE "apps_kuaizhizao_receipt_notice_items" rni
        SET line_no = src.row_no
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY notice_id ORDER BY id) AS row_no
            FROM "apps_kuaizhizao_receipt_notice_items"
        ) src
        WHERE src.id = rni.id;

        UPDATE "apps_kuaizhizao_receipt_notice_items" rni
        SET tax_rate = poi.tax_rate
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = rni.purchase_order_item_id
          AND rni.tax_rate IS NULL
          AND poi.tax_rate IS NOT NULL;

        UPDATE "apps_kuaizhizao_receipt_notice_items" rni
        SET display_unit_price = poi.display_unit_price
        FROM "apps_kuaizhizao_purchase_order_items" poi
        JOIN "apps_kuaizhizao_purchase_orders" po ON po.id = poi.order_id
        WHERE poi.id = rni.purchase_order_item_id
          AND rni.display_unit_price IS NULL
          AND po.price_type = 'tax_inclusive'
          AND poi.display_unit_price IS NOT NULL;

        UPDATE "apps_kuaizhizao_receipt_notice_items" rni
        SET inspection_required = poi.inspection_required
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = rni.purchase_order_item_id
          AND rni.inspection_required IS NULL
          AND poi.inspection_required IS NOT NULL;

        UPDATE "apps_kuaizhizao_receipt_notice_items" rni
        SET quality_requirements = poi.quality_requirements
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = rni.purchase_order_item_id
          AND rni.quality_requirements IS NULL
          AND NULLIF(btrim(poi.quality_requirements), '') IS NOT NULL;

        UPDATE "apps_kuaizhizao_receipt_notice_items" rni
        SET attachments = poi.attachments
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = rni.purchase_order_item_id
          AND rni.attachments IS NULL
          AND poi.attachments IS NOT NULL;

        UPDATE "apps_kuaizhizao_receipt_notice_items" rni
        SET aux_quantity = poi.aux_quantity,
            aux_unit = NULLIF(btrim(poi.aux_unit), ''),
            unit_conversion_rate = poi.unit_conversion_rate
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = rni.purchase_order_item_id
          AND (rni.aux_quantity IS NULL
               OR rni.aux_unit IS NULL
               OR rni.unit_conversion_rate IS NULL)
          AND (poi.aux_quantity IS NOT NULL
               OR NULLIF(btrim(poi.aux_unit), '') IS NOT NULL
               OR poi.unit_conversion_rate IS NOT NULL);

        UPDATE "apps_kuaizhizao_receipt_notice_items" rni
        SET material_model = NULLIF(btrim(poi.material_model), ''),
            partner_material_code = NULLIF(btrim(poi.partner_material_code), ''),
            partner_material_name = NULLIF(btrim(poi.partner_material_name), '')
        FROM "apps_kuaizhizao_purchase_order_items" poi
        WHERE poi.id = rni.purchase_order_item_id
          AND (rni.material_model IS NULL
               OR rni.partner_material_code IS NULL
               OR rni.partner_material_name IS NULL)
          AND (NULLIF(btrim(poi.material_model), '') IS NOT NULL
               OR NULLIF(btrim(poi.partner_material_code), '') IS NOT NULL
               OR NULLIF(btrim(poi.partner_material_name), '') IS NOT NULL);

        UPDATE "apps_kuaizhizao_receipt_notice_items" rni
        SET warehouse_id = rn.warehouse_id,
            warehouse_name = rn.warehouse_name
        FROM "apps_kuaizhizao_receipt_notices" rn
        WHERE rn.id = rni.notice_id
          AND rni.warehouse_id IS NULL
          AND rn.warehouse_id IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_receipt_notice_items"
            DROP COLUMN IF EXISTS "unit_conversion_rate",
            DROP COLUMN IF EXISTS "aux_unit",
            DROP COLUMN IF EXISTS "aux_quantity",
            DROP COLUMN IF EXISTS "partner_material_name",
            DROP COLUMN IF EXISTS "partner_material_code",
            DROP COLUMN IF EXISTS "material_model",
            DROP COLUMN IF EXISTS "attachments",
            DROP COLUMN IF EXISTS "quality_requirements",
            DROP COLUMN IF EXISTS "inspection_required",
            DROP COLUMN IF EXISTS "display_unit_price",
            DROP COLUMN IF EXISTS "tax_rate",
            DROP COLUMN IF EXISTS "line_no";

        ALTER TABLE "apps_kuaizhizao_receipt_notices"
            DROP COLUMN IF EXISTS "exchange_rate",
            DROP COLUMN IF EXISTS "currency",
            DROP COLUMN IF EXISTS "notice_date";
    """
