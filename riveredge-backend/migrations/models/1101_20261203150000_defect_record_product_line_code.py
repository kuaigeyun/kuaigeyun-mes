"""不合格品记录补产品线码列。

处置方式=返工时，FR 单号规则为 FR+产品线码+YY+流水；不合格品处置自动创建返工单
需要携带产品线码，模型此前缺列导致「返工单项须填写生产线以生成 FR 单号」报错。
"""

from tortoise import BaseDBAsyncClient


RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_defect_records"
            ADD COLUMN IF NOT EXISTS "product_line_code" VARCHAR(50) NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_defect_records"
            DROP COLUMN IF EXISTS "product_line_code";
    """
