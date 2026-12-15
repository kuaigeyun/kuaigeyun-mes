"""内置审核流程模板（manifest.audit.template 真源）。

单据启用审核时按模板生成 ApprovalProcess.nodes；禁止按 node_key 硬编码流程图。
租户在审批设计器绑定角色/人员后启用；空审批人默认 block，不得静默跳过。

内核只带通用模板（simple / sme，以及质量投诉、库存验证返工、体系受控文件几条通用岗位链）。
客户自己的签审链不进内核：应用随包登记构图（``register_audit_template``），再声明
「启用了本应用的组织」在哪些审核节点上改用它（``approval_app_override.register_audit_template_override``）。
"""

from __future__ import annotations

from typing import Any, Callable, Dict, List, Optional, Sequence

from core.config.audit_registry import VALID_TEMPLATES

# 与 audit_registry.VALID_TEMPLATES 保持一致（注册表校验用那边；本模块负责构图）
TEMPLATE_SIMPLE = "simple"
TEMPLATE_SME = "sme"
TEMPLATE_COMPLAINT_IQC = "complaint_iqc"
TEMPLATE_COMPLAINT_LINE = "complaint_line"
TEMPLATE_COMPLAINT_PQC = "complaint_pqc"
TEMPLATE_COMPLAINT_OQC = "complaint_oqc"
TEMPLATE_COMPLAINT_CUSTOMER = "complaint_customer"
TEMPLATE_INVENTORY_VERIFY = "inventory_verify"
TEMPLATE_QMS_SYSTEM_DOCUMENT = "qms_system_document"

# 体系受控文件：审核 → 批准，24h 待审提醒
QMS_SYSTEM_DOCUMENT_APPROVAL_STEPS: Sequence[str] = (
    "审核",
    "批准",
)

# 质量投诉：按业务类型串行，岗位在审批中心绑定，不写具体人名
COMPLAINT_IQC_STEPS: Sequence[str] = ("计划会签", "采购会签")
COMPLAINT_LINE_STEPS: Sequence[str] = ("责任部门确认",)
COMPLAINT_PQC_STEPS: Sequence[str] = ("生产确认", "责任经理", "PQC主管", "质量经理")
COMPLAINT_OQC_STEPS: Sequence[str] = ("PQC分发", "责任主管", "PQC主管", "质量负责人")
COMPLAINT_CUSTOMER_STEPS: Sequence[str] = ("责任人回复", "客服审核", "负责人批准")

# 库存验证返工：质量、制造、负责人、采购、计划
INVENTORY_VERIFY_STEPS: Sequence[str] = ("质量", "制造", "负责人", "采购", "计划")

# 应用自带的审批链模板：模板码 -> 构图函数（入参是节点名称）
AppAuditTemplateBuilder = Callable[[str], Dict[str, Any]]
_APP_TEMPLATE_BUILDERS: Dict[str, AppAuditTemplateBuilder] = {}


def register_audit_template(code: str, builder: AppAuditTemplateBuilder) -> None:
    """应用登记自己的内置审批链（步骤、岗位、时限随应用走，不进内核）。

    同一个模板码重复登记只保留最新（热重载安全）；内核模板不允许被覆盖。
    """
    key = str(code or "").strip().lower()
    if not key:
        raise ValueError("登记审批链模板时 code 不能为空")
    if key in VALID_TEMPLATES:
        raise ValueError(f"审批链模板 {key!r} 是内核模板，应用不能覆盖")
    if not callable(builder):
        raise ValueError(f"审批链模板 {key!r} 的构图函数不可调用")
    _APP_TEMPLATE_BUILDERS[key] = builder


def registered_audit_template(code: str) -> Optional[AppAuditTemplateBuilder]:
    """取应用登记的审批链构图；没有返回 None。"""
    return _APP_TEMPLATE_BUILDERS.get(str(code or "").strip().lower())


def build_serial_approval_flow(
    *,
    step_labels: Sequence[str],
    default_approver_type: str = "role",
    empty_approver_policy: str = "block",
    timeout_hours: int | None = 24,
    y_step: int = 140,
) -> Dict[str, Any]:
    """串行多级审批：开始 → N 个 approval → 结束。"""
    labels = [str(x).strip() for x in step_labels if str(x).strip()]
    if not labels:
        raise ValueError("串行审核模板至少需要一个审批节点标签")

    nodes: List[Dict[str, Any]] = [
        {
            "id": "start",
            "type": "start",
            "position": {"x": 250, "y": 40},
            "data": {"label": "开始", "layoutDirection": "vertical"},
        }
    ]
    edges: List[Dict[str, str]] = []
    prev = "start"
    for index, step_label in enumerate(labels, start=1):
        node_id = f"approval_{index}"
        data: Dict[str, Any] = {
            "label": step_label,
            "approverType": default_approver_type,
            "approvalType": "OR",
            "layoutDirection": "vertical",
            "emptyApproverPolicy": empty_approver_policy,
            "approverIds": [],
        }
        if timeout_hours is not None and int(timeout_hours) > 0:
            data["timeoutHours"] = int(timeout_hours)
        nodes.append(
            {
                "id": node_id,
                "type": "approval",
                "position": {"x": 250, "y": 40 + index * y_step},
                "data": data,
            }
        )
        edges.append({"source": prev, "target": node_id})
        prev = node_id
    nodes.append(
        {
            "id": "end",
            "type": "end",
            "position": {"x": 250, "y": 40 + (len(labels) + 1) * y_step},
            "data": {"label": "结束", "layoutDirection": "vertical"},
        }
    )
    edges.append({"source": prev, "target": "end"})
    return {"nodes": nodes, "edges": edges}


def build_simple_audit_flow(label: str) -> Dict[str, Any]:
    """单级审核：开始 → 直属主管 → 结束。"""
    title = (label or "审核").strip() or "审核"
    return {
        "nodes": [
            {
                "id": "start",
                "type": "start",
                "position": {"x": 250, "y": 50},
                "data": {"label": "开始", "layoutDirection": "vertical"},
            },
            {
                "id": "approval_1",
                "type": "approval",
                "position": {"x": 250, "y": 200},
                "data": {
                    "label": title,
                    "approverType": "manager",
                    "approvalType": "OR",
                    "layoutDirection": "vertical",
                    "emptyApproverPolicy": "block",
                },
            },
            {
                "id": "end",
                "type": "end",
                "position": {"x": 250, "y": 350},
                "data": {"label": "结束", "layoutDirection": "vertical"},
            },
        ],
        "edges": [
            {"source": "start", "target": "approval_1"},
            {"source": "approval_1", "target": "end"},
        ],
    }


def _build_role_serial(steps: Sequence[str]) -> Dict[str, Any]:
    """岗位串行。超时留给单据自己的期限字段，不在节点上再写小时数。"""
    return build_serial_approval_flow(
        step_labels=steps,
        default_approver_type="role",
        empty_approver_policy="block",
        timeout_hours=None,
    )


def build_flow_from_template(template: str, label: str) -> Dict[str, Any]:
    """按审核声明的 template 构图：内核模板，或应用登记的模板。"""
    code = str(template or "").strip().lower()
    role_chains = {
        TEMPLATE_COMPLAINT_IQC: COMPLAINT_IQC_STEPS,
        TEMPLATE_COMPLAINT_LINE: COMPLAINT_LINE_STEPS,
        TEMPLATE_COMPLAINT_PQC: COMPLAINT_PQC_STEPS,
        TEMPLATE_COMPLAINT_OQC: COMPLAINT_OQC_STEPS,
        TEMPLATE_COMPLAINT_CUSTOMER: COMPLAINT_CUSTOMER_STEPS,
        TEMPLATE_INVENTORY_VERIFY: INVENTORY_VERIFY_STEPS,
    }
    if code in role_chains:
        return _build_role_serial(role_chains[code])
    if code == TEMPLATE_QMS_SYSTEM_DOCUMENT:
        return build_serial_approval_flow(
            step_labels=QMS_SYSTEM_DOCUMENT_APPROVAL_STEPS,
            default_approver_type="role",
            empty_approver_policy="block",
            timeout_hours=24,
        )
    if code in {TEMPLATE_SIMPLE, TEMPLATE_SME}:
        return build_simple_audit_flow(label)
    app_builder = _APP_TEMPLATE_BUILDERS.get(code)
    if app_builder is not None:
        return app_builder(label)
    raise ValueError(f"未知审核流程模板: {template!r}")


def is_pristine_simple_default(nodes: Any, *, label: str) -> bool:
    """是否仍为「单级 manager」默认图（可安全按新模板升级）。"""
    if not isinstance(nodes, dict):
        return False
    node_list = nodes.get("nodes") or []
    if not isinstance(node_list, list):
        return False
    approvals = [n for n in node_list if isinstance(n, dict) and n.get("type") == "approval"]
    if len(approvals) != 1:
        return False
    data = approvals[0].get("data") if isinstance(approvals[0].get("data"), dict) else {}
    approver_type = str(data.get("approverType") or data.get("approver_type") or "").strip()
    node_label = str(data.get("label") or "").strip()
    expected = (label or "").strip()
    return approver_type == "manager" and (not expected or node_label == expected)
