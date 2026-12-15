"""批次 9 基础数据（一）：客户主数据补备注列。

其余核对结论（登记进 document_field_spec，不加列）：
- 假期无「编码」概念（name + date + type 已唯一标识），登记不适用；
- 原料行情无「启停状态」概念（以价格日期区分，历史行情永久保留），登记不适用；
- 往来价格本以「客商 + 物料 + 生效日期」为键，无单号 / 名称概念，登记不适用。
"""

from tortoise import BaseDBAsyncClient

_C = "apps_master_data_customers"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
    ALTER TABLE "{_C}" ADD COLUMN IF NOT EXISTS "notes" TEXT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> list[str]:
    return [f'ALTER TABLE "{_C}" DROP COLUMN IF EXISTS "notes"']
