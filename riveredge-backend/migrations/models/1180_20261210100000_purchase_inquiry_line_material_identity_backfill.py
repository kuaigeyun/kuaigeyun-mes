"""采购询价明细补齐空的物料编码和名称。

选料后表单未登记编码、名称字段，保存时这两列落成空串，详情看不到物料。
规格仍以行上已有快照为准。只补空值，不改已填写的编码和名称。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE apps_kuaizhizao_purchase_inquiry_items AS item
        SET
            material_code = CASE
                WHEN NULLIF(btrim(item.material_code), '') IS NULL
                    THEN COALESCE(
                        LEFT(
                            COALESCE(NULLIF(btrim(mat.main_code), ''), NULLIF(btrim(mat.code), '')),
                            50
                        ),
                        item.material_code
                    )
                ELSE item.material_code
            END,
            material_name = CASE
                WHEN NULLIF(btrim(item.material_name), '') IS NULL
                    THEN COALESCE(LEFT(NULLIF(btrim(mat.name), ''), 200), item.material_name)
                ELSE item.material_name
            END
        FROM apps_master_data_materials AS mat
        WHERE mat.id = item.material_id
          AND mat.tenant_id = item.tenant_id
          AND mat.deleted_at IS NULL
          AND item.deleted_at IS NULL
          AND (
                NULLIF(btrim(item.material_code), '') IS NULL
                OR NULLIF(btrim(item.material_name), '') IS NULL
          );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        -- 物料编码名称回填不可逆
    """
