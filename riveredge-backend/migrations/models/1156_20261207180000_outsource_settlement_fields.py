"""批次 5 委外（六）：委外结算单补字段。

委外加工费结算单一直没有币种 / 汇率 / 价格类型、未税金额 / 税额、经办部门、供应商联系人、约定付款日、附件；
结算明细没有产品 id 与规格型号、行税率、收货日期；超耗扣款行不记扣的是哪种物料（单位还写死「件」），
同一委外工单只允许一条扣款行。现在补这些可空列，存量只补有真源的空值：

- 加工费 / 红字行的产品快照（id / 规格 / 型号）、税率、收货日期：取行回链的收货单（收货单缺的再取委外工单）；
- 扣款行的产品快照与税率：取委外工单（行上记的产品编码须与工单一致，不一致的留空待查）；
- 表头币种 / 汇率 / 价格类型 / 供应商联系人 / 电话：取首条加工费 / 红字行回链的收货单（缺的再取委外工单）；
  只有扣款行的结算单留空；
- 红字结算对应的蓝字结算（source_settlement_id 与单号快照）：旧红字单的 source_settlement_id 一直是空，
  按「同一收货单、最近一张已审核的蓝字结算」补（只有一条红字行的红字单才补）；
- 未税金额 / 税额不回填：存量收货单与委外工单的税率都是空（没有税率不拆）；
- 扣款物料不回填：旧扣款行只有工单与金额，SQL 里算不出 BOM 超耗的是哪种物料；
- 经办部门 / 约定付款日 / 附件不回填（没有真源）。
"""

from tortoise import BaseDBAsyncClient

_S = "apps_kuaizhizao_outsource_settlements"
_I = "apps_kuaizhizao_outsource_settlement_items"
_R = "apps_kuaizhizao_outsource_material_receipts"
_W = "apps_kuaizhizao_outsource_work_orders"


def _site_timezone_literal() -> str:
    """站点时区名（配置真源），用于把带时区的时间戳换算成业务日。"""
    from zoneinfo import ZoneInfo

    from core.utils.timezone_utils import site_timezone_name

    name = site_timezone_name()
    ZoneInfo(name)
    if "'" in name or "\\" in name:
        raise RuntimeError(f"站点时区名非法: {name!r}")
    return name


async def upgrade(db: BaseDBAsyncClient) -> str:
    tz = _site_timezone_literal()
    return f"""
        ALTER TABLE "{_I}"
            ADD COLUMN IF NOT EXISTS "product_id" INT,
            ADD COLUMN IF NOT EXISTS "product_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "product_model" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "tax_rate" DECIMAL(5,2),
            ADD COLUMN IF NOT EXISTS "material_id" INT,
            ADD COLUMN IF NOT EXISTS "material_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "material_name" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "material_spec" VARCHAR(200),
            ADD COLUMN IF NOT EXISTS "receipt_date" DATE;

        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_osi_work_order"
            ON "{_I}" ("tenant_id", "outsource_work_order_id");

        ALTER TABLE "{_S}"
            ADD COLUMN IF NOT EXISTS "currency" VARCHAR(10),
            ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(8,4),
            ADD COLUMN IF NOT EXISTS "price_type" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(18,6),
            ADD COLUMN IF NOT EXISTS "tax_amount" DECIMAL(18,6),
            ADD COLUMN IF NOT EXISTS "due_date" DATE,
            ADD COLUMN IF NOT EXISTS "department_id" INT,
            ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_contact" VARCHAR(100),
            ADD COLUMN IF NOT EXISTS "supplier_phone" VARCHAR(30),
            ADD COLUMN IF NOT EXISTS "source_settlement_code" VARCHAR(50),
            ADD COLUMN IF NOT EXISTS "attachments" JSONB;

        -- 红字结算对应的蓝字结算：旧红字单的 source_settlement_id 一直是空，按「同一收货单、最近一张已审核的蓝字结算」补 id 与单号
        -- （只有一条红字行的红字单才补，多条红字行对应多张蓝字时表头记不下）
        UPDATE "{_S}" s
        SET "source_settlement_id" = b."settlement_id",
            "source_settlement_code" = b."settlement_code"
        FROM (
            SELECT DISTINCT ON (i."outsource_material_receipt_id")
                   i."outsource_material_receipt_id", i."settlement_id", x."settlement_code", x."tenant_id"
            FROM "{_I}" i
            JOIN "{_S}" x ON x."id" = i."settlement_id" AND x."tenant_id" = i."tenant_id"
            WHERE i."line_type" = 'processing' AND i."deleted_at" IS NULL
              AND x."status" = '已审核' AND x."deleted_at" IS NULL
            ORDER BY i."outsource_material_receipt_id", i."id" DESC
        ) b
        WHERE s."settlement_kind" = 'credit' AND s."tenant_id" = b."tenant_id" AND s."source_settlement_id" IS NULL
          AND EXISTS (
              SELECT 1 FROM "{_I}" r
              WHERE r."settlement_id" = s."id" AND r."tenant_id" = s."tenant_id" AND r."deleted_at" IS NULL
                AND r."outsource_material_receipt_id" = b."outsource_material_receipt_id"
          )
          AND (SELECT COUNT(*) FROM "{_I}" r WHERE r."settlement_id" = s."id" AND r."deleted_at" IS NULL) = 1;

        UPDATE "{_I}" i
        SET "product_id" = COALESCE(r."product_id", w."product_id"),
            "product_spec" = COALESCE(r."product_spec", w."product_spec"),
            "product_model" = COALESCE(r."product_model", w."product_model"),
            "tax_rate" = r."tax_rate",
            "receipt_date" = (r."received_at" AT TIME ZONE '{tz}')::date
        FROM "{_R}" r
        LEFT JOIN "{_W}" w ON w."id" = r."outsource_work_order_id" AND w."tenant_id" = r."tenant_id"
        WHERE r."id" = i."outsource_material_receipt_id" AND r."tenant_id" = i."tenant_id"
          AND i."line_type" IN ('processing', 'return_credit');

        UPDATE "{_I}" i
        SET "product_id" = w."product_id",
            "product_spec" = w."product_spec",
            "product_model" = w."product_model",
            "tax_rate" = w."tax_rate"
        FROM "{_W}" w
        WHERE w."id" = i."outsource_work_order_id" AND w."tenant_id" = i."tenant_id"
          AND i."line_type" = 'material_deduction'
          AND i."product_code" IS NOT DISTINCT FROM w."product_code";

        UPDATE "{_S}" s
        SET "currency" = src."currency",
            "exchange_rate" = src."exchange_rate",
            "price_type" = src."price_type",
            "supplier_contact" = src."supplier_contact",
            "supplier_phone" = src."supplier_phone"
        FROM (
            SELECT DISTINCT ON (i."settlement_id") i."settlement_id", i."outsource_material_receipt_id"
            FROM "{_I}" i
            WHERE i."line_type" IN ('processing', 'return_credit')
              AND i."deleted_at" IS NULL
              AND i."outsource_material_receipt_id" IS NOT NULL
            ORDER BY i."settlement_id", i."line_no", i."id"
        ) f
        JOIN "{_R}" r ON r."id" = f."outsource_material_receipt_id"
        LEFT JOIN "{_W}" w ON w."id" = r."outsource_work_order_id" AND w."tenant_id" = r."tenant_id"
        CROSS JOIN LATERAL (
            SELECT
                COALESCE(NULLIF(btrim(r."currency"), ''), NULLIF(btrim(w."currency"), '')) AS "currency",
                COALESCE(r."exchange_rate", w."exchange_rate") AS "exchange_rate",
                COALESCE(NULLIF(btrim(r."price_type"), ''), NULLIF(btrim(w."price_type"), '')) AS "price_type",
                COALESCE(NULLIF(btrim(r."supplier_contact"), ''), NULLIF(btrim(w."supplier_contact"), '')) AS "supplier_contact",
                COALESCE(NULLIF(btrim(r."supplier_phone"), ''), NULLIF(btrim(w."supplier_phone"), '')) AS "supplier_phone"
        ) src
        WHERE s."id" = f."settlement_id" AND s."tenant_id" = r."tenant_id" AND s."currency" IS NULL
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        DROP INDEX IF EXISTS "idx_kuaizhizao_osi_work_order";

        ALTER TABLE "{_I}"
            DROP COLUMN IF EXISTS "product_id",
            DROP COLUMN IF EXISTS "product_spec",
            DROP COLUMN IF EXISTS "product_model",
            DROP COLUMN IF EXISTS "tax_rate",
            DROP COLUMN IF EXISTS "material_id",
            DROP COLUMN IF EXISTS "material_code",
            DROP COLUMN IF EXISTS "material_name",
            DROP COLUMN IF EXISTS "material_spec",
            DROP COLUMN IF EXISTS "receipt_date";

        ALTER TABLE "{_S}"
            DROP COLUMN IF EXISTS "currency",
            DROP COLUMN IF EXISTS "exchange_rate",
            DROP COLUMN IF EXISTS "price_type",
            DROP COLUMN IF EXISTS "net_amount",
            DROP COLUMN IF EXISTS "tax_amount",
            DROP COLUMN IF EXISTS "due_date",
            DROP COLUMN IF EXISTS "department_id",
            DROP COLUMN IF EXISTS "department_name",
            DROP COLUMN IF EXISTS "supplier_contact",
            DROP COLUMN IF EXISTS "supplier_phone",
            DROP COLUMN IF EXISTS "source_settlement_code",
            DROP COLUMN IF EXISTS "attachments"
    """
