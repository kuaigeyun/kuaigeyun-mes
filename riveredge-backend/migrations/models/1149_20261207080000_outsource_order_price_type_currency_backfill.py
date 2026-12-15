"""批次 5 委外（一）补：委外工单 / 工序委外的价格类型、币种、汇率补默认值。

迁移 1148 加的这三列存量是空的。建单口径：价格类型默认含税（委外单价与总金额自始是应付口径，即价税合计）、
没传币种按单据本币 CNY、汇率 1。存量按同一口径补空值；已删除的单据一起补（都是同一口径的默认值）。
税率、未税金额 / 税额仍留空：存量单价没有税率信息，不猜。
"""

from tortoise import BaseDBAsyncClient

_W = "apps_kuaizhizao_outsource_work_orders"
_O = "apps_kuaizhizao_outsource_orders"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        UPDATE "{_W}"
        SET price_type = COALESCE(NULLIF(btrim(price_type), ''), 'tax_inclusive'),
            currency = COALESCE(NULLIF(btrim(currency), ''), 'CNY'),
            exchange_rate = COALESCE(exchange_rate, 1)
        WHERE NULLIF(btrim(price_type), '') IS NULL
           OR NULLIF(btrim(currency), '') IS NULL
           OR exchange_rate IS NULL;

        UPDATE "{_O}"
        SET price_type = COALESCE(NULLIF(btrim(price_type), ''), 'tax_inclusive'),
            currency = COALESCE(NULLIF(btrim(currency), ''), 'CNY'),
            exchange_rate = COALESCE(exchange_rate, 1)
        WHERE NULLIF(btrim(price_type), '') IS NULL
           OR NULLIF(btrim(currency), '') IS NULL
           OR exchange_rate IS NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 只补空值的存量回填不可逆（无法区分哪些是回填的），降级不做任何事
    return "SELECT 1;"
