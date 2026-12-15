"""检验单记「系统自动通过」：未开启人工审核时执行检验即自动通过，不再按「已审核」锁死。

六张检验单（来料 / 委外 / 过程 / 成品 / 出货 / 巡检）加 auto_approved：
- 执行检验时未开启人工审核 → 写 TRUE（quality_inspection_helpers._quality_inspection_conduct_finalize_fields）；
- 撤销审核 / 撤回检验 → 回 FALSE；
- 存量：审核列为已通过，且该组织当前没有为这个检验环节启用可用的人工审核 → 回填 TRUE。
  人工审核开着的组织一律不动（它们的单子仍要先撤销审核才能撤回检验）。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

_SOURCES = (
    ("apps_kuaizhizao_incoming_inspections", "incoming_inspection"),
    ("apps_kuaizhizao_outsource_inspections", "outsource_inspection"),
    ("apps_kuaizhizao_process_inspections", "process_inspection"),
    ("apps_kuaizhizao_finished_goods_inspections", "finished_goods_inspection"),
    ("apps_kuaizhizao_oqc_inspections", "oqc_inspection"),
    ("apps_kuaizhizao_quality_patrols", "quality_patrol"),
)


def _statement(table: str, node_key: str) -> str:
    # 「启用且可用的人工审核」与 AuditBindingService._binding_is_operational 同口径：启用、绑了流程、流程未删除
    return f"""
        ALTER TABLE "{table}" ADD COLUMN IF NOT EXISTS "auto_approved" BOOLEAN NOT NULL DEFAULT FALSE;
        COMMENT ON COLUMN "{table}"."auto_approved" IS '系统自动通过审核（未开启人工审核）';
        UPDATE "{table}" d
        SET auto_approved = TRUE
        WHERE d.deleted_at IS NULL
          AND d.review_status = 'APPROVED'
          AND NOT d.auto_approved
          AND NOT EXISTS (
              SELECT 1
              FROM core_audit_document_bindings b
              JOIN core_approval_processes p ON p.id = b.process_id AND p.deleted_at IS NULL
              WHERE b.tenant_id = d.tenant_id
                AND b.node_key = '{node_key}'
                AND b.is_enabled IS TRUE
                AND b.deleted_at IS NULL
          )"""


async def upgrade(db: BaseDBAsyncClient) -> str:
    return ";\n".join(_statement(table, node_key) for table, node_key in _SOURCES) + ";"


async def downgrade(db: BaseDBAsyncClient) -> str:
    return ";\n".join(
        f'ALTER TABLE "{table}" DROP COLUMN IF EXISTS "auto_approved";' for table, _node_key in _SOURCES
    )
