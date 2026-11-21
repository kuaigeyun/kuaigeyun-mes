from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

OID_URL_PREFIX = "http://s.i-oid.org/q?m="


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        UPDATE "haoligo_haier_iot_upload_line"
        SET
            "unique_code" = '{OID_URL_PREFIX}' || "unique_code",
            "qr_code" = '{OID_URL_PREFIX}' || "qr_code"
        WHERE "deleted_at" IS NULL
          AND "unique_code" LIKE 'MA.%'
          AND "unique_code" NOT LIKE 'http%';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "haoligo_haier_iot_upload_line"
        SET
            "unique_code" = regexp_replace("unique_code", '^https?://s\\.i-oid\\.org/q\\?m=', ''),
            "qr_code" = regexp_replace("qr_code", '^https?://s\\.i-oid\\.org/q\\?m=', '')
        WHERE "deleted_at" IS NULL
          AND "unique_code" LIKE 'http%';
    """