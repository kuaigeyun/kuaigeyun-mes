"""批次 5 委外（一）补：工序委外记优先级（来源工单的快照）。

工序委外挂在工单的一道工序上，优先级一直是工单的；委外列表要按优先级排次序时没有自己的列。
加列后建单时没显式传就随工单，存量按建单同一口径从来源工单回填（来源工单已删除或没有优先级的留空）。
"""

from tortoise import BaseDBAsyncClient

_O = "apps_kuaizhizao_outsource_orders"
_WO = "apps_kuaizhizao_work_orders"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE "{_O}"
            ADD COLUMN IF NOT EXISTS "priority" VARCHAR(10);

        UPDATE "{_O}" o
        SET priority = w.priority
        FROM "{_WO}" w
        WHERE w.id = o.work_order_id
          AND NULLIF(btrim(o.priority), '') IS NULL
          AND NULLIF(btrim(w.priority), '') IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 只加列；按来源工单回填的存量值随列一起丢弃
    return f"""
        ALTER TABLE "{_O}"
            DROP COLUMN IF EXISTS "priority";
    """
