"""可打印单据的打印按钮点击次数（销售订单仍用订单自己的 print_count）。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE TABLE IF NOT EXISTS "apps_kuaizhizao_document_print_counts" (
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL,
            "updated_at" TIMESTAMPTZ NOT NULL,
            "id" SERIAL NOT NULL PRIMARY KEY,
            "document_type" VARCHAR(80) NOT NULL,
            "document_id" INT NOT NULL,
            "print_count" INT NOT NULL DEFAULT 0,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "uidx_kuaizhizao_document_print_counts"
            ON "apps_kuaizhizao_document_print_counts" ("tenant_id", "document_type", "document_id");
        COMMENT ON TABLE "apps_kuaizhizao_document_print_counts" IS '单据打印按钮点击次数';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP TABLE IF EXISTS "apps_kuaizhizao_document_print_counts";
    """
