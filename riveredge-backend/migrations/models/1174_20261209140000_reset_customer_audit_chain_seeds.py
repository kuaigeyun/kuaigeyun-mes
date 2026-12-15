"""通用租户里的福尼特审批链与轻办公会签模板复位。

四条客户签审链（研发文件下发变更 / 样品钢网 SMT / 结构图纸 / 整机例试）曾经写在平台内核，
通用快研发启用审核开关时按它们给每个组织都生成了一份流程定义；轻办公菜单钩子也会把
funide_* 会签模板种进每个打开过菜单的组织。现在两者都已移回福尼特 OA 定制应用
（通用默认链是 simple），这里把「没绑定该定制应用的组织」里从未用过的那部分复位：

- 审批流程：未激活、从未产生审批实例、审核开关未启用、图仍是内核当时生成的客户链原图
  （没有绑定任何审批人）的，改回通用默认链（单级直属主管，节点名用流程自己的规范名）；
- 轻办公表单模板：系统种入（无创建人）、没有任何申请引用的 funide_* 模板，软删。

租户自己改过的流程、启用过审核的节点、绑定了福尼特 OA 的组织都不动。
这里的客户步骤名只用于认出当时内核生成的原图，运行时代码里已不再有它们。
"""

from tortoise import BaseDBAsyncClient

# 与内核 simple 模板构图一致（开始 → 直属主管 → 结束），节点名按流程规范名填
_SIMPLE_FLOW = (
    "$flow${\"nodes\": [{\"id\": \"start\", \"type\": \"start\", \"position\": {\"x\": 250, \"y\": 50}, "
    "\"data\": {\"label\": \"开始\", \"layoutDirection\": \"vertical\"}}, "
    "{\"id\": \"approval_1\", \"type\": \"approval\", \"position\": {\"x\": 250, \"y\": 200}, "
    "\"data\": {\"label\": \"审核\", \"approverType\": \"manager\", \"approvalType\": \"OR\", "
    "\"layoutDirection\": \"vertical\", \"emptyApproverPolicy\": \"block\", \"approverIds\": [], "
    "\"allowEditDuringApproval\": false, \"refreshContextOnEdit\": true, \"allowTransfer\": false, "
    "\"allowAddSign\": false, \"allowSubmitterWithdraw\": true, "
    "\"submitterWithdrawOnlyBeforeAnyApprove\": false, \"allowApproverRecall\": true, "
    "\"rejectAllowedTargets\": [\"previous\", \"submitter\"], \"rejectDefaultTarget\": \"previous\", "
    "\"allowRevokeAfterApproved\": true, \"revokeLanding\": \"reopen_final\"}}, "
    "{\"id\": \"end\", \"type\": \"end\", \"position\": {\"x\": 250, \"y\": 350}, "
    "\"data\": {\"label\": \"结束\", \"layoutDirection\": \"vertical\"}}], "
    "\"edges\": [{\"id\": \"e-start-approval_1-0\", \"source\": \"start\", \"target\": \"approval_1\", "
    "\"type\": \"default\", \"data\": {}}, "
    "{\"id\": \"e-approval_1-end-1\", \"source\": \"approval_1\", \"target\": \"end\", "
    "\"type\": \"default\", \"data\": {}}]}$flow$::jsonb"
)

# 当时内核按客户链生成的原图节点名（按顺序）
_RD_FILE_CHANGE_LABELS = '["开始","经理审核","项目经理审核","采购审核","生产审核","总监审核","结束"]'
_SAMPLE_SMT_LABELS = '["开始","经理审核","仓库确认","采购审核","COB审核","结束"]'
_STRUCTURE_DRAWING_LABELS = '["开始","组长审核","经理批准","结束"]'
_LAB_REQUEST_DUAL_MGR_LABELS = '["开始","结构经理批准","电子经理批准","结束"]'

_NOT_FUNIDE_BOUND = """
      NOT EXISTS (
          SELECT 1 FROM core_application_dedicated_bindings b
          WHERE b.tenant_id = p.tenant_id AND b.app_code = 'funide-oa' AND b.deleted_at IS NULL
      )"""

_PROCESS_SQL = f"""
WITH seed AS (
    SELECT p.id,
           (SELECT jsonb_agg(n->'data'->>'label' ORDER BY ord)
              FROM jsonb_array_elements(p.nodes->'nodes') WITH ORDINALITY AS t(n, ord)) AS labels
    FROM core_approval_processes p
    WHERE p.deleted_at IS NULL
      AND p.is_active IS FALSE
      AND p.created_by IS NULL
      AND p.updated_by IS NULL
      AND p.code IN ('drawing_change', 'sample_process', 'rd_structure_drawing',
                     'rd_deliverable', 'lab_request_project_product')
      AND jsonb_typeof(p.nodes->'nodes') = 'array'
      AND{_NOT_FUNIDE_BOUND}
      AND NOT EXISTS (SELECT 1 FROM core_approval_instances i WHERE i.process_id = p.id)
      AND NOT EXISTS (
          SELECT 1 FROM core_audit_document_bindings ab
          WHERE ab.tenant_id = p.tenant_id AND ab.node_key = p.code AND ab.deleted_at IS NULL
            AND (ab.is_enabled IS TRUE OR ab.process_id = p.id)
      )
      AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(p.nodes->'nodes') n
          WHERE n->>'type' = 'approval'
            AND jsonb_typeof(n->'data'->'approverIds') = 'array'
            AND jsonb_array_length(n->'data'->'approverIds') > 0
      )
)
UPDATE core_approval_processes p
SET nodes = jsonb_set({_SIMPLE_FLOW}, '{{nodes,1,data,label}}', to_jsonb(p.name)),
    updated_at = NOW()
FROM seed
WHERE seed.id = p.id
  AND (
        (p.code IN ('drawing_change', 'rd_deliverable')
         AND seed.labels = '{_RD_FILE_CHANGE_LABELS}'::jsonb)
     OR (p.code = 'sample_process' AND seed.labels = '{_SAMPLE_SMT_LABELS}'::jsonb)
     OR (p.code = 'rd_structure_drawing' AND seed.labels = '{_STRUCTURE_DRAWING_LABELS}'::jsonb)
     OR (p.code = 'lab_request_project_product'
         AND seed.labels = '{_LAB_REQUEST_DUAL_MGR_LABELS}'::jsonb)
  )
"""

_TEMPLATE_SQL = """
UPDATE apps_kuaioa_form_templates t
SET deleted_at = NOW(),
    updated_at = NOW()
WHERE t.deleted_at IS NULL
  AND t.template_code LIKE 'funide\\_%'
  AND t.created_by IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM core_application_dedicated_bindings b
      WHERE b.tenant_id = t.tenant_id AND b.app_code = 'funide-oa' AND b.deleted_at IS NULL
  )
  AND NOT EXISTS (
      SELECT 1 FROM apps_kuaioa_form_requests r
      WHERE r.tenant_id = t.tenant_id
        AND (r.template_id = t.id OR r.template_code = t.template_code)
  )
"""


async def upgrade(db: BaseDBAsyncClient) -> str:
    return _PROCESS_SQL + ";\n" + _TEMPLATE_SQL + ";"


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 复位的是从未用过的种子内容，客户链已不在通用模板里；降级不做任何事
    return "SELECT 1;"
