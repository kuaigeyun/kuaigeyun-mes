"""报价单销售员为空的存量行回填为创建人。

列表「我的」与数据范围均按销售员（salesman_id）口径过滤；客户无归属业务员时
旧代码自动带出落空、销售员落空，创建人在自己的「我的」列表永远看不到自己做的
报价单（生产案例：王君代建杭可报价单）。创建逻辑已改为带出失败回填创建人，
本迁移把存量销售员为空的行（含修订版本）一次性补齐。
"""

from tortoise import BaseDBAsyncClient


RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaizhizao_quotations"
            SET "salesman_id" = "created_by",
                "salesman_name" = COALESCE(NULLIF("created_by_name", ''), '未知')
            WHERE "deleted_at" IS NULL
              AND "salesman_id" IS NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 数据回填不可逆：无法区分「原本为空」与「本迁移回填」的行，降级不做任何事
    return "SELECT 1;"
