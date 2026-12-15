"""工序质量控制：工序质检要求（首件 / 巡检）、过程检验单的「首件」类别、报工的首件豁免。

- 工序主数据 apps_master_data_operations 加 quality_control（首件开关 / 方案，巡检开关 / 方案 / 频次）；
- 开单时落到工单工序行：quality_control + fai_required + patrol_enabled（后者供门禁与巡检任务直接筛行）；
- 过程检验单加 inspection_kind（process 常规 / first_article 工序首件），存量一律是常规；
- 报工记录加首件豁免三列（原因 / 操作人），存量没有豁免。
"""

from tortoise import BaseDBAsyncClient


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
ALTER TABLE "apps_master_data_operations" ADD COLUMN IF NOT EXISTS "quality_control" JSONB NULL;
COMMENT ON COLUMN "apps_master_data_operations"."quality_control" IS '工序质检要求：首件 fai{enabled, plan_id}、巡检 patrol{enabled, plan_id, frequency}';

ALTER TABLE "apps_kuaizhizao_work_order_operations" ADD COLUMN IF NOT EXISTS "quality_control" JSONB NULL;
COMMENT ON COLUMN "apps_kuaizhizao_work_order_operations"."quality_control" IS '工序质检要求落章（首件 / 巡检）';
ALTER TABLE "apps_kuaizhizao_work_order_operations" ADD COLUMN IF NOT EXISTS "fai_required" BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN "apps_kuaizhizao_work_order_operations"."fai_required" IS '该工序批量报工前须完成首件检验';
ALTER TABLE "apps_kuaizhizao_work_order_operations" ADD COLUMN IF NOT EXISTS "patrol_enabled" BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN "apps_kuaizhizao_work_order_operations"."patrol_enabled" IS '该工序按频次巡检';

ALTER TABLE "apps_kuaizhizao_process_inspections" ADD COLUMN IF NOT EXISTS "inspection_kind" VARCHAR(20) NOT NULL DEFAULT 'process';
COMMENT ON COLUMN "apps_kuaizhizao_process_inspections"."inspection_kind" IS '检验类别（process 常规 / first_article 工序首件）';

ALTER TABLE "apps_kuaizhizao_reporting_records" ADD COLUMN IF NOT EXISTS "fai_exemption_reason" TEXT NULL;
COMMENT ON COLUMN "apps_kuaizhizao_reporting_records"."fai_exemption_reason" IS '首件豁免原因（为空表示未豁免）';
ALTER TABLE "apps_kuaizhizao_reporting_records" ADD COLUMN IF NOT EXISTS "fai_exempted_by" INT NULL;
COMMENT ON COLUMN "apps_kuaizhizao_reporting_records"."fai_exempted_by" IS '首件豁免操作人用户ID';
ALTER TABLE "apps_kuaizhizao_reporting_records" ADD COLUMN IF NOT EXISTS "fai_exempted_by_name" VARCHAR(100) NULL;
COMMENT ON COLUMN "apps_kuaizhizao_reporting_records"."fai_exempted_by_name" IS '首件豁免操作人姓名';
"""


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
ALTER TABLE "apps_kuaizhizao_reporting_records"
    DROP COLUMN IF EXISTS "fai_exemption_reason",
    DROP COLUMN IF EXISTS "fai_exempted_by",
    DROP COLUMN IF EXISTS "fai_exempted_by_name";
ALTER TABLE "apps_kuaizhizao_process_inspections" DROP COLUMN IF EXISTS "inspection_kind";
ALTER TABLE "apps_kuaizhizao_work_order_operations"
    DROP COLUMN IF EXISTS "quality_control",
    DROP COLUMN IF EXISTS "fai_required",
    DROP COLUMN IF EXISTS "patrol_enabled";
ALTER TABLE "apps_master_data_operations" DROP COLUMN IF EXISTS "quality_control";
"""
