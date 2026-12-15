"""BOM 子件行副数量快照（aux_quantity / aux_unit / unit_conversion_rate）。

只加列 + 补快照，不改任何行的 quantity：
1. unit 为空的行补成子件主单位；
2. 按主单位录入、且子件有默认固定副单位的行，按物料当前换算率推导出三个快照列
   （默认副单位 = 生产场景单位，其次第一个固定换算的副单位）。
unit 不是子件主单位的历史行这里不碰。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_master_data_bom"
            ADD COLUMN IF NOT EXISTS "aux_quantity" NUMERIC(18,4),
            ADD COLUMN IF NOT EXISTS "aux_unit" VARCHAR(20),
            ADD COLUMN IF NOT EXISTS "unit_conversion_rate" NUMERIC(18,8);
        COMMENT ON COLUMN "apps_master_data_bom"."aux_quantity"
            IS '副数量（保存时按副单位录入的用量；quantity 永远是子件主单位用量）';
        COMMENT ON COLUMN "apps_master_data_bom"."aux_unit" IS '副单位（快照）';
        COMMENT ON COLUMN "apps_master_data_bom"."unit_conversion_rate"
            IS '行换算率（1 副单位 = rate 主单位，快照）';

        UPDATE "apps_master_data_bom" b
        SET "unit" = m."base_unit"
        FROM "apps_master_data_materials" m
        WHERE m."id" = b."component_id"
          AND m."deleted_at" IS NULL
          AND b."deleted_at" IS NULL
          AND (b."unit" IS NULL OR btrim(b."unit") = '')
          AND m."base_unit" IS NOT NULL AND btrim(m."base_unit") <> '';

        WITH candidates AS (
            SELECT b."id", u."ord", btrim(u.row->>'unit') AS aux_unit, v.num / v.den AS rate
            FROM "apps_master_data_bom" b
            JOIN "apps_master_data_materials" m ON m."id" = b."component_id"
            CROSS JOIN LATERAL jsonb_array_elements(
                CASE WHEN jsonb_typeof(m."units"->'units') = 'array'
                     THEN m."units"->'units' ELSE '[]'::jsonb END
            ) WITH ORDINALITY AS u(row, ord)
            CROSS JOIN LATERAL (
                SELECT
                    CASE WHEN btrim(COALESCE(u.row->>'numerator', '')) = '' THEN 1
                         WHEN btrim(u.row->>'numerator') ~ '^-?[0-9]+(\\.[0-9]+)?$'
                             THEN NULLIF(btrim(u.row->>'numerator')::numeric, 0)
                         ELSE NULL END AS num,
                    CASE WHEN btrim(COALESCE(u.row->>'denominator', '')) = '' THEN 1
                         WHEN btrim(u.row->>'denominator') ~ '^-?[0-9]+(\\.[0-9]+)?$'
                             THEN NULLIF(btrim(u.row->>'denominator')::numeric, 0)
                         ELSE NULL END AS den,
                    lower(btrim(COALESCE(u.row->>'conversionType', 'fixed'))) AS conversion_type
            ) v
            WHERE b."deleted_at" IS NULL
              AND m."deleted_at" IS NULL
              AND b."aux_unit" IS NULL
              AND btrim(m."base_unit") <> ''
              AND lower(btrim(b."unit")) = lower(btrim(m."base_unit"))
              AND jsonb_typeof(m."units") = 'object'
              AND jsonb_typeof(u.row) = 'object'
              AND btrim(COALESCE(u.row->>'unit', '')) <> ''
              AND lower(btrim(u.row->>'unit')) <> lower(btrim(m."base_unit"))
              AND COALESCE(v.conversion_type, 'fixed')
                  NOT IN ('floating', 'float', 'none', 'no_fixed', 'nofixed')
              AND v.num IS NOT NULL AND v.num > 0
              AND v.den IS NOT NULL AND v.den > 0
        ),
        picked AS (
            SELECT DISTINCT ON (c."id") c."id", c.aux_unit, c.rate
            FROM candidates c
            JOIN "apps_master_data_bom" b ON b."id" = c."id"
            JOIN "apps_master_data_materials" m ON m."id" = b."component_id"
            ORDER BY c."id",
                     (lower(c.aux_unit) = lower(btrim(COALESCE(m."units"->'scenarios'->>'production', '')))) DESC,
                     c."ord"
        )
        UPDATE "apps_master_data_bom" b
        SET "aux_unit" = p.aux_unit,
            "unit_conversion_rate" = p.rate,
            "aux_quantity" = round(b."quantity" / p.rate, 4)
        FROM picked p
        WHERE b."id" = p."id"
          AND round(b."quantity" / p.rate, 4) > 0;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 回填的主单位文本不回退
    return """
        ALTER TABLE "apps_master_data_bom"
            DROP COLUMN IF EXISTS "unit_conversion_rate",
            DROP COLUMN IF EXISTS "aux_unit",
            DROP COLUMN IF EXISTS "aux_quantity";
    """
