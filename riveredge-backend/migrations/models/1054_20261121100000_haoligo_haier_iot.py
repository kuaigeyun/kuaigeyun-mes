"""好力 GO — 海尔 SQM 数据物联表。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE TABLE IF NOT EXISTS "haoligo_haier_iot_api_config" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ,
            "environment" VARCHAR(8) NOT NULL,
            "token_url" VARCHAR(512) NOT NULL,
            "business_url" VARCHAR(512) NOT NULL,
            "oauth_client_id" VARCHAR(256),
            "oauth_client_secret" VARCHAR(512),
            "supplier_vcode" VARCHAR(64) NOT NULL DEFAULT 'V14553',
            "supplier_secret" VARCHAR(512),
            "model_no" VARCHAR(64),
            "model_name" VARCHAR(200),
            "produce_fac_full_name" VARCHAR(200),
            "adress" VARCHAR(500),
            "upload_times" JSONB NOT NULL DEFAULT '[]',
            "retry_max_attempts" INT NOT NULL DEFAULT 3,
            "retry_after_minutes" INT NOT NULL DEFAULT 30,
            "active_for_upload" BOOLEAN NOT NULL DEFAULT FALSE,
            CONSTRAINT "uid_haoligo_haier_cfg_tenant_env" UNIQUE ("tenant_id", "environment")
        );
        CREATE INDEX IF NOT EXISTS "idx_haoligo_haier_cfg_tenant"
            ON "haoligo_haier_iot_api_config" ("tenant_id");

        CREATE TABLE IF NOT EXISTS "haoligo_haier_iot_factory_calendar" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ,
            "calendar_date" DATE NOT NULL,
            "is_workday" BOOLEAN NOT NULL DEFAULT TRUE,
            "shift_start" VARCHAR(8) NOT NULL DEFAULT '08:00',
            "shift_end" VARCHAR(8) NOT NULL DEFAULT '20:00',
            "remark" VARCHAR(200),
            CONSTRAINT "uid_haoligo_haier_cal_tenant_date" UNIQUE ("tenant_id", "calendar_date")
        );

        CREATE TABLE IF NOT EXISTS "haoligo_haier_iot_product_series" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ,
            "series_code" VARCHAR(64) NOT NULL,
            "series_name" VARCHAR(200) NOT NULL,
            "prod_no" VARCHAR(64) NOT NULL,
            "prod_name_template" VARCHAR(200),
            "line_code_default" VARCHAR(64),
            "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
            "remark" VARCHAR(500)
        );
        CREATE INDEX IF NOT EXISTS "idx_haoligo_haier_series_tenant_code"
            ON "haoligo_haier_iot_product_series" ("tenant_id", "series_code");

        CREATE TABLE IF NOT EXISTS "haoligo_haier_iot_series_test_item" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ,
            "series_id" INT NOT NULL,
            "sort_order" INT NOT NULL DEFAULT 0,
            "online_test_project_code" VARCHAR(64) NOT NULL,
            "online_test_project" VARCHAR(200) NOT NULL,
            "csv_column" VARCHAR(128),
            "value_kind" VARCHAR(16) NOT NULL DEFAULT 'device',
            "standard" VARCHAR(200),
            "skip_when_dash" BOOLEAN NOT NULL DEFAULT TRUE
        );
        CREATE INDEX IF NOT EXISTS "idx_haoligo_haier_sti_series"
            ON "haoligo_haier_iot_series_test_item" ("tenant_id", "series_id", "sort_order");

        CREATE TABLE IF NOT EXISTS "haoligo_haier_iot_upload_batch" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ,
            "series_id" INT,
            "batch_no" VARCHAR(64) NOT NULL,
            "prod_batch" VARCHAR(16),
            "status" VARCHAR(16) NOT NULL DEFAULT 'draft',
            "test_date" DATE,
            "planned_start_at" TIMESTAMPTZ,
            "planned_end_at" TIMESTAMPTZ,
            "interval_seconds" INT NOT NULL DEFAULT 60,
            "oid_file_name" VARCHAR(256),
            "csv_file_name" VARCHAR(256),
            "line_count" INT NOT NULL DEFAULT 0,
            "environment" VARCHAR(8) NOT NULL DEFAULT 'test',
            "last_error" TEXT,
            "confirmed_at" TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS "idx_haoligo_haier_batch_tenant_status"
            ON "haoligo_haier_iot_upload_batch" ("tenant_id", "status");

        CREATE TABLE IF NOT EXISTS "haoligo_haier_iot_upload_line" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ,
            "batch_id" INT NOT NULL,
            "line_no" INT NOT NULL,
            "unique_code" VARCHAR(256) NOT NULL,
            "qr_code" VARCHAR(256) NOT NULL,
            "serial_no" VARCHAR(32),
            "prod_batch" VARCHAR(16),
            "prod_no" VARCHAR(64),
            "prod_name" VARCHAR(200),
            "line_code" VARCHAR(64),
            "tag_path" TEXT,
            "test_time" TIMESTAMPTZ,
            "row_test_result" VARCHAR(16),
            "upload_status" VARCHAR(16) NOT NULL DEFAULT 'pending',
            "last_error" TEXT,
            "sent_at" TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS "idx_haoligo_haier_line_batch"
            ON "haoligo_haier_iot_upload_line" ("tenant_id", "batch_id", "line_no");

        CREATE TABLE IF NOT EXISTS "haoligo_haier_iot_upload_line_test" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ,
            "line_id" INT NOT NULL,
            "batch_id" INT NOT NULL,
            "online_test_project_code" VARCHAR(64) NOT NULL,
            "online_test_project" VARCHAR(200) NOT NULL,
            "standard" VARCHAR(200),
            "test_data" VARCHAR(128),
            "test_result" VARCHAR(16) NOT NULL,
            "test_time" TIMESTAMPTZ,
            "from_csv" BOOLEAN NOT NULL DEFAULT TRUE
        );

        CREATE TABLE IF NOT EXISTS "haoligo_haier_iot_upload_log" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ,
            "batch_id" INT,
            "environment" VARCHAR(8) NOT NULL,
            "http_status" INT,
            "response_code" INT,
            "request_line_count" INT NOT NULL DEFAULT 0,
            "response_body" TEXT,
            "success" BOOLEAN NOT NULL DEFAULT FALSE,
            "error_message" TEXT
        );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        DROP TABLE IF EXISTS "haoligo_haier_iot_upload_log";
        DROP TABLE IF EXISTS "haoligo_haier_iot_upload_line_test";
        DROP TABLE IF EXISTS "haoligo_haier_iot_upload_line";
        DROP TABLE IF EXISTS "haoligo_haier_iot_upload_batch";
        DROP TABLE IF EXISTS "haoligo_haier_iot_series_test_item";
        DROP TABLE IF EXISTS "haoligo_haier_iot_product_series";
        DROP TABLE IF EXISTS "haoligo_haier_iot_factory_calendar";
        DROP TABLE IF EXISTS "haoligo_haier_iot_api_config";
    """