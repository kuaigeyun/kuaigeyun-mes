"""批次 7-2：检验单转明细——建检验项结果行表（七张检验单共用）。

此前逐步骤检验结果以 JSON 压在检验单表头 other_checks / quality_characteristics 字段里
（conduct_step_results），不可查询、不可汇总、不可跨单追溯。建关系行表承载：
一行 = 质检方案的一个检验步骤在某张检验单上的执行记录。

行数据来源：
- 方案应用（apply_inspection_plan / 模板套用）时按方案步骤生成行（pending）；
- 执行检验（conduct）逐行写入 recorded_value / result；
- 存量已执行检验单的历史结果留在表头 JSON 中不搬移（只读追溯以 JSON 为准）。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
    CREATE TABLE IF NOT EXISTS "apps_kuaizhizao_quality_inspection_result_lines" (
        "id" SERIAL NOT NULL PRIMARY KEY,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "uuid" VARCHAR(36) NULL,
        "tenant_id" INT NOT NULL,
        "source_doc_type" VARCHAR(50) NOT NULL,
        "source_doc_id" INT NOT NULL,
        "line_no" INT NOT NULL DEFAULT 1,
        "step_key" VARCHAR(36) NULL,
        "inspection_item" VARCHAR(200) NOT NULL,
        "inspection_method" VARCHAR(200) NULL,
        "acceptance_criteria" TEXT NULL,
        "value_type" VARCHAR(20) NOT NULL DEFAULT 'boolean',
        "value_spec" JSONB NULL,
        "sampling_type" VARCHAR(20) NOT NULL DEFAULT 'full',
        "recorded_value" JSONB NULL,
        "result" VARCHAR(16) NOT NULL DEFAULT 'pending',
        "remarks" TEXT NULL,
        "attachments" JSONB NULL,
        "deleted_at" TIMESTAMPTZ NULL,
        "created_by" INT NULL,
        "created_by_name" VARCHAR(100) NULL,
        "updated_by" INT NULL,
        "updated_by_name" VARCHAR(100) NULL
    );
    CREATE INDEX IF NOT EXISTS "idx_qirl_tenant_doc" ON "apps_kuaizhizao_quality_inspection_result_lines"
        ("tenant_id", "source_doc_type", "source_doc_id");
    CREATE INDEX IF NOT EXISTS "idx_qirl_doc_step" ON "apps_kuaizhizao_quality_inspection_result_lines"
        ("source_doc_type", "source_doc_id", "step_key");
    CREATE INDEX IF NOT EXISTS "idx_qirl_tenant_result" ON "apps_kuaizhizao_quality_inspection_result_lines"
        ("tenant_id", "source_doc_type", "result");
    """


async def downgrade(db: BaseDBAsyncClient) -> list[str]:
    return ['DROP TABLE IF EXISTS "apps_kuaizhizao_quality_inspection_result_lines"']
