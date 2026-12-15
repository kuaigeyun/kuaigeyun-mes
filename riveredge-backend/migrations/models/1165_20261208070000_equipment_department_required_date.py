"""批次 8 设备（一）：六张设备单据补经办部门与要求完成日期。

点检 / 巡检 / 保养计划 / 保养执行 / 故障 / 维修一直没有经办部门与要求完成日期。
部门按「执行人 → 制单人」在建单时落库（与生产、委外、检验单同一口径）；
要求完成日期建单可选。费用已有专列（maintenance_cost / repair_cost），审核流设备单据未启用
（reviewer 类列登记不适用），实际完成时间即各单据的执行 / 报修 / 完修时间列。
存量回填只补空值：部门取创建人所在部门。
"""

from tortoise import BaseDBAsyncClient

_TABLES = [
    "apps_kuaizhizao_equipment_spot_checks",
    "apps_kuaizhizao_equipment_route_patrols",
    "apps_kuaizhizao_maintenance_plans",
    "apps_kuaizhizao_maintenance_executions",
    "apps_kuaizhizao_equipment_faults",
    "apps_kuaizhizao_equipment_repairs",
]


async def upgrade(db: BaseDBAsyncClient) -> str:
    statements: list[str] = []
    for t in _TABLES:
        statements.extend([
            f'ALTER TABLE "{t}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL',
            f'ALTER TABLE "{t}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL',
            f'ALTER TABLE "{t}" ADD COLUMN IF NOT EXISTS "required_date" DATE NULL',
        ])
    for t in _TABLES:
        statements.append(
            f"""UPDATE {t} r SET department_id = u.department_id, department_name = d.name
            FROM core_users u LEFT JOIN core_departments d ON d.id = u.department_id
            WHERE r.created_by = u.id AND r.department_id IS NULL AND u.department_id IS NOT NULL"""
        )
    return ";\n".join(statements) + ";"


async def downgrade(db: BaseDBAsyncClient) -> list[str]:
    out: list[str] = []
    for t in reversed(_TABLES):
        out.extend([
            f'ALTER TABLE "{t}" DROP COLUMN IF EXISTS "required_date"',
            f'ALTER TABLE "{t}" DROP COLUMN IF EXISTS "department_name"',
            f'ALTER TABLE "{t}" DROP COLUMN IF EXISTS "department_id"',
        ])
    return out
