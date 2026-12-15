"""BOM 用量小数位从 4 提到 6。

1.04 克折成公斤是 0.00104。numeric(18,4) 会收成 0.0010。
与数量小数位上限 6 对齐。已存成 0.001 的旧值无法还原被舍掉的位数。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE apps_master_data_bom
            ALTER COLUMN quantity TYPE numeric(18, 6),
            ALTER COLUMN base_quantity TYPE numeric(18, 6),
            ALTER COLUMN aux_quantity TYPE numeric(18, 6);
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE apps_master_data_bom
            ALTER COLUMN quantity TYPE numeric(18, 4),
            ALTER COLUMN base_quantity TYPE numeric(18, 4),
            ALTER COLUMN aux_quantity TYPE numeric(18, 4);
    """
