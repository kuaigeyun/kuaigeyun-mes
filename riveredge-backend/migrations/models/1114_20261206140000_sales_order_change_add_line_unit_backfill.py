"""销售变更单新增行的单位 / 编码回填：页面选物料时没把单位和编码带到变更行，存量新增行单位为空；
按物料主数据的基础单位 / 主编码回填（只填空值）。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaizhizao_sales_order_change_items" ci
        SET "material_unit" = m."base_unit"
        FROM "apps_master_data_materials" m
        WHERE ci."change_type" = 'LINE_ADD'
          AND COALESCE(ci."material_unit", '') = ''
          AND m."id" = ci."material_id"
          AND m."deleted_at" IS NULL
          AND COALESCE(m."base_unit", '') <> '';

        UPDATE "apps_kuaizhizao_sales_order_change_items" ci
        SET "material_code" = COALESCE(NULLIF(m."main_code", ''), m."code")
        FROM "apps_master_data_materials" m
        WHERE ci."change_type" = 'LINE_ADD'
          AND COALESCE(ci."material_code", '') = ''
          AND m."id" = ci."material_id"
          AND m."deleted_at" IS NULL
          AND COALESCE(NULLIF(m."main_code", ''), m."code", '') <> '';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 纯回填空值，没有可恢复的原值
    return ""
