"""未手工保存的正常日格，正班为 0 的补成考勤单标准工时。请假、休息保持 0。"""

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
          AND d."filled" = FALSE
          AND COALESCE(d."regular_hours", 0) = 0;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return ""
