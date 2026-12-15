"""付款申请发票情况：有发票/无发票/发票后补 → 已到/未到。

下拉只保留已到、未到。存量：有发票→已到，无发票与发票后补→未到。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaizhizao_payment_applications"
        SET invoice_status = '已到'
        WHERE invoice_status = '有发票';

        UPDATE "apps_kuaizhizao_payment_applications"
        SET invoice_status = '未到'
        WHERE invoice_status IN ('无发票', '发票后补');
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaizhizao_payment_applications"
        SET invoice_status = '有发票'
        WHERE invoice_status = '已到';

        UPDATE "apps_kuaizhizao_payment_applications"
        SET invoice_status = '无发票'
        WHERE invoice_status = '未到';
    """
