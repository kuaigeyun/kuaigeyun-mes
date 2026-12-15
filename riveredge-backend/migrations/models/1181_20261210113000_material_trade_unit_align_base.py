"""已填成非主单位的默认采购单位、默认销售单位改回主单位。

只改 defaults 里已经填写且与主单位不同的采购单位、销售单位。
未填写的不补。采购价格数字不改。
"""

from tortoise import BaseDBAsyncClient


def _align_key(key: str) -> str:
    return f"""
        UPDATE apps_master_data_materials
        SET defaults = jsonb_set(
            defaults::jsonb,
            '{{{key}}}',
            to_jsonb(btrim(base_unit)),
            false
        )
        WHERE deleted_at IS NULL
          AND NULLIF(btrim(base_unit), '') IS NOT NULL
          AND jsonb_typeof(defaults::jsonb) = 'object'
          AND NULLIF(btrim(defaults::jsonb ->> '{key}'), '') IS NOT NULL
          AND btrim(defaults::jsonb ->> '{key}') <> btrim(base_unit);
    """


async def upgrade(db: BaseDBAsyncClient) -> str:
    return "\n".join(
        _align_key(key)
        for key in (
            "defaultPurchaseUnit",
            "defaultSaleUnit",
            "default_purchase_unit",
            "default_sale_unit",
        )
    )


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        -- 采购单位、销售单位改回主单位不可逆
    """
