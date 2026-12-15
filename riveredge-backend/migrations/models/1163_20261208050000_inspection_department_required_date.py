"""批次 7-1：检验单族补经办部门与要求完成日期。

七张检验单（来料 / 委外 / 过程 / 成品 / 出货 / 首件 / 巡检）一直没有经办部门与要求完成日期：
部门按「检验人 → 制单人」所在部门在建单时落库（与生产、委外单据同一口径），要求日期建单可选。
实际完成时间即检验时间（inspection_time 已有），不另设列。
存量回填只补空值：部门取创建人所在部门。
"""

from tortoise import BaseDBAsyncClient

_TABLES = [
    "apps_kuaizhizao_incoming_inspections",
    "apps_kuaizhizao_outsource_inspections",
    "apps_kuaizhizao_process_inspections",
    "apps_kuaizhizao_finished_goods_inspections",
    "apps_kuaizhizao_oqc_inspections",
    "apps_kuaizhizao_fai_orders",
    "apps_kuaizhizao_quality_patrols",
]


async def upgrade(db: BaseDBAsyncClient) -> str:
    statements: list[str] = []
    for t in _TABLES:
        statements.extend([
            f'ALTER TABLE "{t}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL',
            f'ALTER TABLE "{t}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL',
            f'ALTER TABLE "{t}" ADD COLUMN IF NOT EXISTS "required_date" DATE NULL',
        ])
    # 部门回填：创建人所在部门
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
