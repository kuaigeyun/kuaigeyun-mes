"""批次 8-C：模具 / 工装 / 备件台账补归属部门与财务 / 联系字段（同设备台账 1166 模式）。

- 模具（molds）：加归属部门 id+名称、联系人（已有存放位置）。
- 工装（tools）：加归属部门 id+名称、工装原值、联系人（已有保管人与存放位置）。
- 备件（spare_parts）：加归属部门 id+名称、负责人（必填项 staff）。
全部可空；存量不回填（无可靠真源，人工补录）。
"""

from tortoise import BaseDBAsyncClient

_M = "apps_kuaizhizao_molds"
_T = "apps_kuaizhizao_tools"
_S = "apps_kuaizhizao_spare_parts"


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
    ALTER TABLE "{_M}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL;
    ALTER TABLE "{_M}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL;
    ALTER TABLE "{_M}" ADD COLUMN IF NOT EXISTS "contact_person" VARCHAR(100) NULL;
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL;
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL;
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "original_value" DECIMAL(16,2) NULL;
    ALTER TABLE "{_T}" ADD COLUMN IF NOT EXISTS "contact_person" VARCHAR(100) NULL;
    ALTER TABLE "{_S}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL;
    ALTER TABLE "{_S}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL;
    ALTER TABLE "{_S}" ADD COLUMN IF NOT EXISTS "keeper_name" VARCHAR(100) NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> list[str]:
    return [
        f'ALTER TABLE "{_S}" DROP COLUMN IF EXISTS "keeper_name"',
        f'ALTER TABLE "{_S}" DROP COLUMN IF EXISTS "department_name"',
        f'ALTER TABLE "{_S}" DROP COLUMN IF EXISTS "department_id"',
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "contact_person"',
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "original_value"',
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "department_name"',
        f'ALTER TABLE "{_T}" DROP COLUMN IF EXISTS "department_id"',
        f'ALTER TABLE "{_M}" DROP COLUMN IF EXISTS "contact_person"',
        f'ALTER TABLE "{_M}" DROP COLUMN IF EXISTS "department_name"',
        f'ALTER TABLE "{_M}" DROP COLUMN IF EXISTS "department_id"',
    ]
