"""批次 1 存量补齐：订单评审行交期取评审头交期（行交期是 1108 新增列，存量行为空）。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaizhizao_sales_review_items" ri
        SET delivery_date = r.delivery_date
        FROM "apps_kuaizhizao_sales_reviews" r
        WHERE ri.sales_review_id = r.id AND ri.delivery_date IS NULL AND r.delivery_date IS NOT NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 只回填了空值，没有可恢复的原值；列本身的删除见 1108 的 downgrade
    return "SELECT 1;"
