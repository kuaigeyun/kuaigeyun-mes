"""OID 自动建系列误用 00208 前缀的 prod_no 回填为 002080 + 系列编码。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "haoligo_haier_iot_product_series"
        SET "prod_no" = '002080' || "series_code"
        WHERE "deleted_at" IS NULL
          AND "series_code" IS NOT NULL
          AND TRIM("series_code") <> ''
          AND "prod_no" = '00208' || "series_code";

        UPDATE "haoligo_haier_iot_upload_line"
        SET "prod_no" = '002080' || SUBSTRING("prod_no" FROM 6)
        WHERE "deleted_at" IS NULL
          AND "prod_no" LIKE '00208%'
          AND "prod_no" NOT LIKE '002080%';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "haoligo_haier_iot_product_series"
        SET "prod_no" = '00208' || "series_code"
        WHERE "deleted_at" IS NULL
          AND "series_code" IS NOT NULL
          AND TRIM("series_code") <> ''
          AND "prod_no" = '002080' || "series_code";

        UPDATE "haoligo_haier_iot_upload_line"
        SET "prod_no" = '00208' || SUBSTRING("prod_no" FROM 7)
        WHERE "deleted_at" IS NULL
          AND "prod_no" LIKE '002080%';
    """