"""福尼特客户审批链只在本应用登记：启用了本应用的组织拿到客户链，其他组织仍是通用默认。

平台内核不再认识这几条链（audit_process_templates / audit_registry 里没有），所以这里同时锁住
「通用默认是 simple」与「福尼特租户的链和迁出内核之前逐节点一致」。
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

CUSTOMER_CHAINS = {
    "drawing_change": ("rd_file_change", ("经理审核", "项目经理审核", "采购审核", "生产审核", "总监审核"), 24),
    "rd_deliverable": ("rd_file_change", ("经理审核", "项目经理审核", "采购审核", "生产审核", "总监审核"), 24),
    "sample_process": ("sample_smt", ("经理审核", "仓库确认", "采购审核", "COB审核"), 24),
    "rd_structure_drawing": ("structure_drawing", ("组长审核", "经理批准"), 8),
    "lab_request_project_product": ("lab_request_dual_mgr", ("结构经理批准", "电子经理批准"), 8),
}

HOST_DETAIL_PATH = (
    "apps.kuaizhizao.services.rework_signoff_orchestrator:host_rework_order_detail_path"
)


@pytest.fixture(scope="module")
def hooks():
    hooks = pytest.importorskip("apps.funide_oa.extension_hooks")
    # 进程内别的测试会清空登记表，这里按导入时的样子重新登记一遍
    hooks._register_kernel_takeovers()
    return hooks


def test_kernel_no_longer_knows_customer_chains():
    from core.config import audit_process_templates as templates
    from core.config.audit_registry import VALID_TEMPLATES

    for template_code, _steps, _hours in CUSTOMER_CHAINS.values():
        assert template_code not in VALID_TEMPLATES
    with patch.object(templates, "_APP_TEMPLATE_BUILDERS", {}):
        for template_code, _steps, _hours in CUSTOMER_CHAINS.values():
            with pytest.raises(ValueError, match="未知审核流程模板"):
                templates.build_flow_from_template(template_code, "任意节点名")


def test_customer_chains_keep_funide_signoff_steps(hooks):
    from core.config.audit_process_templates import build_flow_from_template

    assert set(hooks._AUDIT_TEMPLATE_BY_NODE) == set(CUSTOMER_CHAINS)
    for node_key, (template_code, steps, timeout_hours) in CUSTOMER_CHAINS.items():
        assert hooks._AUDIT_TEMPLATE_BY_NODE[node_key] == template_code
        flow = build_flow_from_template(template_code, "任意节点名")
        nodes = flow["nodes"]
        assert [n["type"] for n in nodes] == ["start"] + ["approval"] * len(steps) + ["end"]
        approvals = [n["data"] for n in nodes if n["type"] == "approval"]
        assert [a["label"] for a in approvals] == list(steps)
        # 岗位由租户在审批设计器绑定；没绑定就拦截，不静默跳过
        for a in approvals:
            assert a["approverType"] == "role"
            assert a["emptyApproverPolicy"] == "block"
            assert a["approverIds"] == []
            assert a["timeoutHours"] == timeout_hours


@pytest.mark.asyncio
async def test_funide_tenants_get_customer_chains_and_others_get_generic_default(hooks):
    from core.config.audit_process_templates import build_flow_from_template
    from core.config.audit_registry import VALID_TEMPLATES
    from core.services.approval.approval_app_override import resolve_audit_entry

    funide = {"kuaiplm", "funide-oa"}
    generic = {"kuaiplm"}
    with patch(
        "core.services.system.installed_feature_scope.get_installed_application_codes",
        new=AsyncMock(return_value=funide),
    ):
        for node_key, (template_code, steps, _hours) in CUSTOMER_CHAINS.items():
            entry = await resolve_audit_entry(51, node_key)
            assert entry.template == template_code
            approvals = [
                n["data"]["label"]
                for n in build_flow_from_template(entry.template, entry.name)["nodes"]
                if n["type"] == "approval"
            ]
            assert approvals == list(steps)

    with patch(
        "core.services.system.installed_feature_scope.get_installed_application_codes",
        new=AsyncMock(return_value=generic),
    ):
        for node_key in CUSTOMER_CHAINS:
            entry = await resolve_audit_entry(8, node_key)
            assert entry.template == "simple"
            assert entry.template in VALID_TEMPLATES
            flow = build_flow_from_template(entry.template, entry.name)
            assert [n["data"]["label"] for n in flow["nodes"] if n["type"] == "approval"] == [entry.name]


@pytest.mark.asyncio
async def test_rework_signoff_message_links_to_tenants_own_rework_page(hooks):
    from apps.kuaizhizao.constants.rework_signoff_chain import SIGNOFF_FLOW_KEY
    from apps.kuaizhizao.services import rework_signoff_orchestrator as orchestrator
    from core.services.approval.approval_app_override import resolve_app_service

    funide = {"kuaiplm", "funide-oa"}
    generic = {"kuaiplm"}
    scope = "core.services.system.installed_feature_scope.get_installed_application_codes"
    order = SimpleNamespace(id=12, code="FRX26001", extension_payload={SIGNOFF_FLOW_KEY: {"assignees": {"rd": 5}}})

    with patch(scope, new=AsyncMock(return_value=funide)), patch(
        "core.services.messaging.message_service.MessageService.send_message", new=AsyncMock()
    ) as send:
        builder = await resolve_app_service(51, "rework_order", "detail_path", HOST_DETAIL_PATH)
        assert builder(12) == "/apps/funide-oa/production-execution/rework-orders/12"
        await orchestrator.ReworkSignoffOrchestrator(SimpleNamespace())._notify(51, order, "rd", "研发", 3)
        assert send.await_args.args[1].variables["detail_path"] == "/apps/funide-oa/production-execution/rework-orders/12"

    with patch(scope, new=AsyncMock(return_value=generic)), patch(
        "core.services.messaging.message_service.MessageService.send_message", new=AsyncMock()
    ) as send:
        builder = await resolve_app_service(8, "rework_order", "detail_path", HOST_DETAIL_PATH)
        assert builder(12) == "/apps/kuaizhizao/production-execution/rework-orders/12"
        await orchestrator.ReworkSignoffOrchestrator(SimpleNamespace())._notify(8, order, "rd", "研发", 3)
        assert send.await_args.args[1].variables["detail_path"] == "/apps/kuaizhizao/production-execution/rework-orders/12"
