"""周末与法定日正班改回标准工时。此前这些日格正班被写成 0。"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaioa_attendance_days" AS d
        SET "regular_hours" = COALESCE(s."standard_hours", 8)
        FROM "apps_kuaioa_attendance_sheets" AS s
        WHERE d."sheet_id" = s."id"
          AND d."deleted_at" IS NULL
          AND s."deleted_at" IS NULL
          AND d."mark" = 'normal'
          AND COALESCE(d."regular_hours", 0) = 0
          AND (
            EXTRACT(DOW FROM d."work_date") IN (0, 6)
            OR EXISTS (
                SELECT 1
                FROM "haoligo_hr_holidays" AS h
                WHERE h."tenant_id" = d."tenant_id"
                  AND h."holiday_date" = d."work_date"
                  AND h."holiday_type" = '法定节假日'
                  AND h."is_active" = TRUE
                  AND h."deleted_at" IS NULL
            )
          );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return ""
