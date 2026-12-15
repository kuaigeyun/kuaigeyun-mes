"""批次 8 设备（二）：设备台账补归属部门与财务 / 联系 / 位置字段。

设备台账（apps_kuaizhizao_equipment）63 列里没有归属部门，也没有财务（原值 / 固定资产编号）、
设备联系人、安装位置——登记表必填项 department 与建议项 finance / contact / address 全缺。
全部可空列；存量不回填（无可靠真源：部门不能拿车间 / 工作中心顶替，财务与联系信息只能人工补录）。
"""

from tortoise import BaseDBAsyncClient

_T = "apps_kuaizhizao_equipment"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL;
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL;
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "original_value" DECIMAL(16,2) NULL;
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "financial_no" VARCHAR(100) NULL;
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "contact_person" VARCHAR(100) NULL;
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "install_location" VARCHAR(200) NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> list[str]:
    return [
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "install_location"',
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "contact_person"',
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "financial_no"',
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "original_value"',
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "department_name"',
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "department_id"',
    ]
