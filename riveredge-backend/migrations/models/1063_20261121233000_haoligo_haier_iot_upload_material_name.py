from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

DEFAULT_MATERIAL_NAME = "排水泵"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE "haoligo_haier_iot_upload_batch"
        ADD COLUMN IF NOT EXISTS "upload_material_name" VARCHAR(200);

        UPDATE "haoligo_haier_iot_upload_batch"
        SET "upload_material_name" = '{DEFAULT_MATERIAL_NAME}'
        WHERE "deleted_at" IS NULL
          AND ("upload_material_name" IS NULL OR TRIM("upload_material_name") = '');

        UPDATE "haoligo_haier_iot_upload_line" AS line
        SET "prod_name" = batch."upload_material_name"
        FROM "haoligo_haier_iot_upload_batch" AS batch
        WHERE line."batch_id" = batch."id"
          AND line."deleted_at" IS NULL
          AND batch."deleted_at" IS NULL
          AND batch."upload_material_name" IS NOT NULL
          AND TRIM(batch."upload_material_name") <> '';
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "haoligo_haier_iot_upload_batch"
        DROP COLUMN IF EXISTS "upload_material_name";
    """