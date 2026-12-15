"""批次 1 建议项④-5：评审行赠品 / 变体属性，报价 / 合同 / 订单的项目名称，订单优先级。

- 订单评审明细加 is_gift / gift_ref_unit_price / variant_attributes：报价 → 评审 → 订单这条路此前没有这三列，
  赠品行到评审变收费行、配置件属性丢失（订单 → 通知那条路已在迁移 1117 补过）。
  存量按「同一报价单 + 同一物料」唯一匹配从报价行回填；匹配不上的保持非赠品、不补属性。
- 报价单、销售合同、销售订单表头加 project_name：评审的 project_name 此前只能从报价备注里凑。
  存量订单按关联评审单回填项目名称与优先级。
- 销售订单表头加 priority（low / normal / high / urgent，与工单同一套取值）：评审的紧急程度
  （low / normal / high，早期另有 urgent）按档带到订单。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_review_items"
            ADD COLUMN IF NOT EXISTS "is_gift" BOOL NOT NULL DEFAULT FALSE,
            ADD COLUMN IF NOT EXISTS "gift_ref_unit_price" DECIMAL(14,4),
            ADD COLUMN IF NOT EXISTS "variant_attributes" JSONB;
        ALTER TABLE "apps_kuaizhizao_quotations"
            ADD COLUMN IF NOT EXISTS "project_name" VARCHAR(200);
        ALTER TABLE "apps_kuaizhizao_sales_contracts"
            ADD COLUMN IF NOT EXISTS "project_name" VARCHAR(200);
        ALTER TABLE "apps_kuaizhizao_sales_orders"
            ADD COLUMN IF NOT EXISTS "project_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "priority" VARCHAR(20) NOT NULL DEFAULT 'normal';

        COMMENT ON COLUMN "apps_kuaizhizao_sales_review_items"."is_gift" IS '是否赠品（赠品行单价与金额为 0，来源报价行）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_review_items"."gift_ref_unit_price" IS '赠品参考单价';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_review_items"."variant_attributes" IS '变体属性（配置件，来源报价行）';
        COMMENT ON COLUMN "apps_kuaizhizao_quotations"."project_name" IS '项目名称（随报价带到评审与订单）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_contracts"."project_name" IS '项目名称（释放到订单 / 订单补签合同两向都带）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_orders"."project_name" IS '项目名称（随报价 / 评审 / 合同带到订单）';
        COMMENT ON COLUMN "apps_kuaizhizao_sales_orders"."priority" IS '优先级 low / normal / high / urgent（评审的紧急程度带到订单）';

        -- 评审行回填：评审单挂了报价单，且「同一报价单内同一物料」在报价行与评审行都只有一条时，按报价行带过来
        UPDATE "apps_kuaizhizao_sales_review_items" ri
        SET is_gift = qi.is_gift,
            gift_ref_unit_price = qi.gift_ref_unit_price,
            variant_attributes = qi.variant_attributes
        FROM "apps_kuaizhizao_sales_reviews" r,
             "apps_kuaizhizao_quotation_items" qi
        WHERE r.id = ri.sales_review_id
          AND r.quotation_id = qi.quotation_id
          AND qi.material_id IS NOT NULL
          AND qi.material_id = ri.material_id
          AND ri.is_gift = FALSE
          AND (qi.is_gift = TRUE OR qi.variant_attributes IS NOT NULL)
          AND (SELECT COUNT(*) FROM "apps_kuaizhizao_quotation_items" q2
                WHERE q2.quotation_id = qi.quotation_id AND q2.material_id = qi.material_id) = 1
          AND (SELECT COUNT(*) FROM "apps_kuaizhizao_sales_review_items" ri2
                WHERE ri2.sales_review_id = ri.sales_review_id AND ri2.material_id = ri.material_id) = 1;

        -- 存量订单：项目名称按关联评审单回填（评审的项目名称原先取自报价备注，仍是当时能拿到的最好来源）
        UPDATE "apps_kuaizhizao_sales_orders" o
        SET project_name = r.project_name
        FROM "apps_kuaizhizao_sales_reviews" r
        WHERE r.sales_order_id = o.id AND r.tenant_id = o.tenant_id
          AND o.project_name IS NULL
          AND NULLIF(TRIM(r.project_name), '') IS NOT NULL;

        -- 存量订单：评审的紧急程度带到订单优先级。
        -- 评审紧急程度存 low / normal / high（早期另有 urgent），订单优先级四档一一对应；normal 本就是订单默认值。
        UPDATE "apps_kuaizhizao_sales_orders" o
        SET priority = CASE r.urgency
            WHEN 'low' THEN 'low'
            WHEN 'high' THEN 'high'
            WHEN 'urgent' THEN 'urgent'
        END
        FROM "apps_kuaizhizao_sales_reviews" r
        WHERE r.sales_order_id = o.id AND r.tenant_id = o.tenant_id
          AND r.urgency IN ('low', 'high', 'urgent')
          AND o.priority = 'normal';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_sales_orders"
            DROP COLUMN IF EXISTS "priority",
            DROP COLUMN IF EXISTS "project_name";
        ALTER TABLE "apps_kuaizhizao_sales_contracts"
            DROP COLUMN IF EXISTS "project_name";
        ALTER TABLE "apps_kuaizhizao_quotations"
            DROP COLUMN IF EXISTS "project_name";
        ALTER TABLE "apps_kuaizhizao_sales_review_items"
            DROP COLUMN IF EXISTS "variant_attributes",
            DROP COLUMN IF EXISTS "gift_ref_unit_price",
            DROP COLUMN IF EXISTS "is_gift";
    """
