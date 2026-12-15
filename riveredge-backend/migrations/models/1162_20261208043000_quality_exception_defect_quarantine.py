"""批次 7 质量（必办）：质量异常处理说明单独落列；不良品处置落隔离仓 id。

- 质量异常（quality_exceptions）：处理时的「处理说明」此前直接覆盖提报 / 检测时的备注（remarks），
  与计划族 4-7 同缺陷。补 handle_remarks 列，处理说明单独落列、备注为空时才镜像一份（兼容移动端只读备注）。
- 不合格品（defect_records）：隔离处置此前把「租户首个隔离仓」的名称写进文本列 quarantine_location
  顶替，既没有仓 id 也不精确（多个隔离仓时取 id 最小的一个）。补 quarantine_warehouse_id / name，
  处置按「显式指定 → 租户唯一隔离仓」落库，多个隔离仓必须显式指定（不再首个顶替）。
  存量：quarantine_location 有值而仓 id 为空的行按名称匹配隔离仓回填，匹配不上保留原文。
"""

from tortoise import BaseDBAsyncClient

_QE = "apps_kuaizhizao_quality_exceptions"
_DR = "apps_kuaizhizao_defect_records"
_WH = "apps_master_data_warehouses"


async def upgrade(db: BaseDBAsyncClient) -> str:
    statements = [
        f'ALTER TABLE "{_QE}" ADD COLUMN IF NOT EXISTS "handle_remarks" TEXT NULL',
        f'ALTER TABLE "{_DR}" ADD COLUMN IF NOT EXISTS "quarantine_warehouse_id" INT NULL',
        f'ALTER TABLE "{_DR}" ADD COLUMN IF NOT EXISTS "quarantine_warehouse_name" VARCHAR(200) NULL',
        # 存量：已写了隔离仓名称文本的行，按名称匹配隔离仓补 id / 名称（只补空值）
        f"""UPDATE {_DR} r SET quarantine_warehouse_id = w.id, quarantine_warehouse_name = w.name
            FROM {_WH} w
            WHERE r.tenant_id = w.tenant_id
              AND w.warehouse_type = 'quarantine' AND w.is_active IS TRUE AND w.deleted_at IS NULL
              AND r.quarantine_warehouse_id IS NULL
              AND NULLIF(TRIM(r.quarantine_location), '') IS NOT NULL
              AND TRIM(r.quarantine_location) = TRIM(w.name)""",
    ]
    return ";\n".join(statements) + ";"


async def downgrade(db: BaseDBAsyncClient) -> list[str]:
    return [
        f'ALTER TABLE "{_DR}" DROP COLUMN IF EXISTS "quarantine_warehouse_name"',
        f'ALTER TABLE "{_DR}" DROP COLUMN IF EXISTS "quarantine_warehouse_id"',
        f'ALTER TABLE "{_QE}" DROP COLUMN IF EXISTS "handle_remarks"',
    ]
