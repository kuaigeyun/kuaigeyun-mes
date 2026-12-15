"""单据员工评论表。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE TABLE IF NOT EXISTS "apps_kuaizhizao_document_staff_comments" (
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT,
            "created_at" TIMESTAMPTZ NOT NULL,
            "updated_at" TIMESTAMPTZ NOT NULL,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "id" SERIAL NOT NULL PRIMARY KEY,
            "document_type" VARCHAR(64) NOT NULL,
            "document_id" INT NOT NULL,
            "body" TEXT NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "uid_kuaizhizao_doc_staff_comments_uuid"
            ON "apps_kuaizhizao_document_staff_comments" ("uuid");
        CREATE INDEX IF NOT EXISTS "idx_kuaizhizao_doc_staff_comments_doc"
            ON "apps_kuaizhizao_document_staff_comments" ("tenant_id", "document_type", "document_id");
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP TABLE IF EXISTS "apps_kuaizhizao_document_staff_comments";
    """
