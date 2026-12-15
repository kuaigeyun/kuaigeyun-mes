"""成品入库明细行工单存量回填。

成品入库明细一直有行工单列（work_order_id / work_order_code），但历史上的建单路径只把工单记在表头，行上全是空
（联调库 161 条活动明细里 151 条行工单为空而表头有工单）。现在建单 / 保存时行上没给工单跟随表头工单（迁移 1140），
编辑页与详情按行上的工单回显、下游按行追溯工单，存量行不补的话这些单据的明细行会一直显示不出工单。

只补空值：行工单为空且表头有工单的成品入库明细，行工单 id / 编码取表头；行上已有工单的不动。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaizhizao_finished_goods_receipt_items" i
        SET work_order_id = r.work_order_id,
            work_order_code = NULLIF(r.work_order_code, '')
        FROM "apps_kuaizhizao_finished_goods_receipts" r
        WHERE r.id = i.receipt_id
          AND r.tenant_id = i.tenant_id
          AND i.deleted_at IS NULL
          AND i.work_order_id IS NULL
          AND r.work_order_id IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 数据回填不可逆：无法区分「原本为空」与「本迁移回填」的行，降级不做任何事
    return "SELECT 1;"
