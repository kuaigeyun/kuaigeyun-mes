"""审批写回的应用级覆盖：适用才接管，没登记或没给钩子的路径回落通用。"""

from __future__ import annotations

import json
import sys
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from core.services.approval.approval_app_override import (
    clear_approval_app_overrides,
    register_approval_app_override,
    register_audit_template_override,
    resolve_action_override,
    resolve_app_service,
    resolve_audit_entries,
    resolve_audit_entry,
    resolve_completion_override,
    resolve_edit_override,
    resolve_reminder_override,
)

GENERIC_TRIAL_FLOW = "apps.kuaiplm.services.trial_flow_service:TrialFlowService"


@pytest.fixture(autouse=True)
def _clean_registry():
    yield
    clear_approval_app_overrides()


def _fake_service_module(monkeypatch, module_name: str, class_name: str):
    """在 sys.modules 里放一个带服务类的假模块，返回 (类, 调用记录)。"""

    calls = []

    class FakeService:
        async def get(self, tenant_id, entity_id):
            calls.append(("get", tenant_id, entity_id))
            return {"source": module_name}

        async def submit(self, tenant_id, entity_id, user):
            calls.append(("submit", tenant_id, entity_id, getattr(user, "id", user)))
            return {"source": module_name}

        async def approve(self, tenant_id, entity_id, user):
            calls.append(("approve", tenant_id, entity_id, getattr(user, "id", user)))
            return {"source": module_name}

    module = ModuleType(module_name)
    setattr(module, class_name, FakeService)
    monkeypatch.setitem(sys.modules, module_name, module)
    return FakeService, calls


@pytest.mark.asyncio
async def test_override_only_applies_when_predicate_matches():
    checked = []

    async def applies_to(tenant_id: int) -> bool:
        checked.append(tenant_id)
        return tenant_id == 7

    async def on_complete(*args) -> None:
        _ = args

    register_approval_app_override(
        "trial_flow", owner="demo", applies_to=applies_to, on_complete=on_complete
    )

    assert await resolve_completion_override(7, "trial_flow") is on_complete
    assert await resolve_completion_override(8, "trial_flow") is None
    assert checked == [7, 8]


@pytest.mark.asyncio
async def test_ungiven_hook_falls_back_and_failing_predicate_is_skipped():
    def boom(_tenant_id: int) -> bool:
        raise RuntimeError("tenant lookup down")

    def always(_tenant_id: int) -> bool:
        return True

    async def ok_action(*args, **kwargs) -> None:
        _ = (args, kwargs)

    async def broken_action(*args, **kwargs) -> None:
        _ = (args, kwargs)

    register_approval_app_override(
        "lab_request", owner="ok", applies_to=always, on_action=ok_action
    )
    register_approval_app_override(
        "lab_request", owner="broken", applies_to=boom, on_action=broken_action
    )

    # 只给了 on_action：完成写回与改单仍回落通用
    assert await resolve_completion_override(1, "lab_request") is None
    assert await resolve_edit_override(1, "lab_request") is None
    # 最新登记的适用条件抛错时跳过它，继续找前一条
    assert await resolve_action_override(1, "lab_request") is ok_action


@pytest.mark.asyncio
async def test_same_owner_reregister_keeps_latest():
    async def old(*args) -> None:
        _ = args

    async def new(*args) -> None:
        _ = args

    for hook in (old, new):
        register_approval_app_override(
            "mold_sample", owner="demo", applies_to=lambda _t: True, on_complete=hook
        )

    assert await resolve_completion_override(1, "mold_sample") is new
    assert clear_approval_app_overrides("demo") == 1
    assert await resolve_completion_override(1, "mold_sample") is None


def test_register_rejects_incomplete_input():
    with pytest.raises(ValueError):
        register_approval_app_override("", owner="demo", applies_to=lambda _t: True, on_complete=None)
    with pytest.raises(ValueError):
        register_approval_app_override("trial_flow", owner="", applies_to=lambda _t: True, on_complete=None)
    with pytest.raises(ValueError):
        register_approval_app_override("trial_flow", owner="demo", applies_to=lambda _t: True)


@pytest.mark.asyncio
async def test_completion_writeback_goes_to_registered_override():
    from core.services.approval.approval_instance_service import ApprovalInstanceService

    instance = MagicMock()
    instance.id = 31
    instance.status = "approved"
    instance.data = {
        "entity_type": "sales_order",
        "entity_id": 99,
        "entity_uuid": "u-99",
    }
    instance.submitter_id = 1
    instance.save = AsyncMock()

    hist_q = MagicMock()
    hist_q.order_by.return_value.first = AsyncMock(return_value=None)

    received = []

    async def on_complete(tenant_id, approval_instance, approver_id, entity_id, entity_uuid):
        received.append((tenant_id, approval_instance.id, approver_id, entity_id, entity_uuid))

    register_approval_app_override(
        "sales_order", owner="demo", applies_to=lambda _t: True, on_complete=on_complete
    )

    with (
        patch(
            "core.services.approval.approval_instance_service.ApprovalHistory.filter",
            return_value=hist_q,
        ),
        patch(
            "apps.kuaizhizao.services.sales_order_service.SalesOrderService"
        ) as generic_service,
    ):
        await ApprovalInstanceService._handle_approval_completion(5, instance)

    assert received == [(5, 31, 1, 99, "u-99")]
    generic_service.assert_not_called()


@pytest.mark.asyncio
async def test_app_service_locator_prefers_registered_copy_for_matching_tenants(monkeypatch):
    dedicated, _ = _fake_service_module(monkeypatch, "fake_dedicated_plm", "TrialFlowService")
    generic, _ = _fake_service_module(monkeypatch, "fake_generic_plm", "TrialFlowService")

    register_approval_app_override(
        "trial_flow",
        owner="funide",
        applies_to=lambda tenant_id: tenant_id == 7,
        services={"service": "fake_dedicated_plm:TrialFlowService"},
    )

    assert await resolve_app_service(7, "trial_flow", "service", "fake_generic_plm:TrialFlowService") is dedicated
    # 别的租户、没登记的逻辑名、没登记的实体：都回落通用默认位置
    assert await resolve_app_service(8, "trial_flow", "service", "fake_generic_plm:TrialFlowService") is generic
    assert await resolve_app_service(7, "trial_flow", "other_name", "fake_generic_plm:TrialFlowService") is generic
    assert await resolve_app_service(7, "lab_request", "service", "fake_generic_plm:TrialFlowService") is generic
    _ = GENERIC_TRIAL_FLOW


@pytest.mark.asyncio
async def test_kernel_dispatch_and_document_view_use_registered_service_copy(monkeypatch):
    from core.services.approval import approval_document_view, uni_audit_handlers

    monkeypatch.setattr("apps.common.optional_pro.require_pro_orm", lambda _app: None)
    monkeypatch.setattr(
        uni_audit_handlers, "_resolve_user_or_raise", AsyncMock(return_value=SimpleNamespace(id=3))
    )
    _, calls = _fake_service_module(monkeypatch, "fake_dedicated_plm", "TrialFlowService")
    register_approval_app_override(
        "trial_flow",
        owner="funide",
        applies_to=lambda _tenant_id: True,
        services={"service": "fake_dedicated_plm:TrialFlowService"},
    )

    approved = await uni_audit_handlers._dispatch_trial_flow(
        "approve", tenant_id=7, entity_id=5, user_id=3, reason=None
    )
    loaded = await approval_document_view._load_trial_flow(7, 5)

    assert approved == {"source": "fake_dedicated_plm"}
    assert loaded == {"source": "fake_dedicated_plm"}
    assert calls == [("approve", 7, 5, 3), ("get", 7, 5)]

@pytest.mark.asyncio
async def test_hook_loading_failure_does_not_break_fallback(monkeypatch):
    from core.services.approval import approval_app_override as override

    def explode():
        raise RuntimeError("hooks down")

    monkeypatch.setattr(override, "_DEDICATED_HOOKS_LOADED", False)
    monkeypatch.setattr(
        "core.config.extension_hooks_loader.load_dedicated_runtime_hooks", explode
    )
    generic, _ = _fake_service_module(monkeypatch, "fake_generic_plm", "TrialFlowService")

    resolved = await override.resolve_app_service(
        1, "trial_flow", "service", "fake_generic_plm:TrialFlowService"
    )

    # 加载失败按未登记处理：回落通用默认位置，且不在每次调用时重试
    assert resolved is generic
    assert override._DEDICATED_HOOKS_LOADED is True


@pytest.mark.asyncio
async def test_reminder_override_prefers_longest_prefix():
    async def broad(_tenant_id, _event):
        return "broad"

    async def narrow(_tenant_id, _event):
        return "narrow"

    register_approval_app_override(
        "kuaiplm.", owner="broad", applies_to=lambda _t: True, on_reminder=broad
    )
    register_approval_app_override(
        "kuaiplm.trial_flow", owner="narrow", applies_to=lambda _t: True, on_reminder=narrow
    )

    assert await resolve_reminder_override(1, "kuaiplm.trial_flow.step_overdue") is narrow
    assert await resolve_reminder_override(1, "kuaiplm.annual_lab_plan.month_due") is broad
    assert await resolve_reminder_override(1, "kuaizhizao.equipment") is None


@pytest.mark.asyncio
async def test_reminder_dispatch_uses_override_handler(monkeypatch):
    from core.services.business import reminder_dispatch_service as dispatch

    event = SimpleNamespace(id=11, rule_code="kuaiplm.trial_flow.step_overdue")

    class _Rows:
        def order_by(self, *_args, **_kwargs):
            return self

        def limit(self, *_args, **_kwargs):
            return self

        def __await__(self):
            async def _coro():
                return [event]

            return _coro().__await__()

    event_service = MagicMock()
    event_service.claim_for_send = AsyncMock(return_value=event)
    event_service.mark_sent = AsyncMock()
    event_service.mark_failed = AsyncMock()

    dedicated_calls = []
    generic_calls = []

    async def dedicated_handler(tenant_id, claimed):
        dedicated_calls.append((tenant_id, claimed.id))

    async def generic_handler(tenant_id, claimed):
        generic_calls.append((tenant_id, claimed.id))

    monkeypatch.setattr(dispatch, "_HANDLERS_LOADED", True)
    monkeypatch.setattr(dispatch, "ReminderEvent", SimpleNamespace(filter=lambda *_a, **_k: _Rows()))
    monkeypatch.setattr(dispatch, "ReminderEventService", event_service)
    monkeypatch.setattr(dispatch, "_resolve_handler", lambda _code: generic_handler)
    register_approval_app_override(
        "kuaiplm.trial_flow", owner="funide", applies_to=lambda _t: True, on_reminder=dedicated_handler
    )

    result = await dispatch.ReminderDispatchService.process_due_for_tenant(7)

    assert dedicated_calls == [(7, 11)]
    assert generic_calls == []
    assert result["sent"] == 1
    event_service.mark_sent.assert_awaited_once_with(7, 11)


def test_scope_resolver_registry_reports_whether_a_name_is_taken():
    from core.services.business import business_notification_service as notification

    with patch.dict(notification._SCOPE_RESOLVERS, {"demo_scope_taken": lambda _t, _c: []}):
        assert notification.has_notification_scope_resolver("demo_scope_taken")
        assert not notification.has_notification_scope_resolver("demo_scope_free")
        assert not notification.has_notification_scope_resolver("  ")


@pytest.mark.asyncio
async def test_dedicated_app_hooks_point_kernel_services_at_its_own_copies():
    """定制应用自带的研发副本必须完整接管内核写回；通用仓没组装定制包时跳过。"""
    hooks = pytest.importorskip("apps.funide_oa.extension_hooks")
    from core.services.approval import approval_app_override as override

    hooks._register_kernel_takeovers()

    with patch(
        "core.services.system.installed_feature_scope.get_installed_application_codes",
        new=AsyncMock(return_value={"funide-oa"}),
    ):
        for entity_type, target in hooks._PLM_SERVICE_BY_ENTITY.items():
            module_name, class_name = target.split(":")
            resolved = await override.resolve_app_service(
                7, entity_type, "service", "apps.kuaiplm.services.missing:NotThere"
            )
            assert resolved.__module__ == f"apps.funide_oa.plm.services.{module_name}", entity_type
            assert resolved.__name__ == class_name, entity_type
        form_service = await override.resolve_app_service(
            7, "kuaioa_form_request", "service", "apps.kuaioa.services.form_service:FormRequestService"
        )
        assert form_service.__module__ == "apps.funide_oa.forms.services.form_service"
        apply_decision = await override.resolve_app_service(
            7, "kuaioa_form_request", "apply_decision", "os.path:join"
        )
        assert apply_decision.__module__ == "apps.funide_oa.forms.services.form_service"
        for rule_prefix, _module_path, _func_name in hooks._REMINDER_HANDLER_BY_RULE_PREFIX:
            assert await override.resolve_reminder_override(7, f"{rule_prefix}.x:1") is not None
        assert await override.resolve_reminder_override(7, "kuaizhizao.equipment") is None


def test_dedicated_hook_loader_only_loads_dedicated_apps_once(tmp_path, monkeypatch):
    import apps
    import pkgutil

    from core.config import extension_hooks_loader as loader

    # (包名, manifest 里的定制标记)；sample_dedicated 不提供钩子模块
    specs = (
        ("funide_oa", {"is_dedicated": True}),
        ("kuaiplm", {"is_pro": True}),
        ("sample_dedicated", {"is_dedicated": True}),
        ("category_dedicated", {"market_category": "dedicated"}),
    )
    for name, manifest in specs:
        pkg_dir = tmp_path / name
        pkg_dir.mkdir()
        (pkg_dir / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    imported = []

    def fake_import(name):
        if name.startswith("apps.sample_dedicated"):
            raise ModuleNotFoundError(name)
        imported.append(name)
        return object()

    monkeypatch.setattr(apps, "__path__", [str(tmp_path)])
    monkeypatch.setattr(
        pkgutil,
        "iter_modules",
        lambda _path: iter(SimpleNamespace(name=name, ispkg=True) for name, _ in specs),
    )
    monkeypatch.setattr(loader, "_LOADED_DEDICATED_HOOKS", set())
    monkeypatch.setattr(loader, "importlib", SimpleNamespace(import_module=fake_import))

    assert loader.load_dedicated_runtime_hooks() == ("funide_oa", "category_dedicated")
    # 重复调用无副作用
    assert loader.load_dedicated_runtime_hooks() == ()
    assert imported == ["apps.funide_oa.extension_hooks", "apps.category_dedicated.extension_hooks"]


# ---- 审核节点的审批链模板 ---------------------------------------------------------


def _demo_chain(label: str):
    from core.config.audit_process_templates import build_serial_approval_flow

    return build_serial_approval_flow(
        step_labels=(f"{label}-一审", "二审"), default_approver_type="role", timeout_hours=8
    )


def _approval_labels(flow: dict) -> list:
    return [
        n["data"]["label"] for n in flow["nodes"] if isinstance(n, dict) and n.get("type") == "approval"
    ]


def test_app_registers_own_audit_chain_and_kernel_templates_stay_protected():
    from core.config import audit_process_templates as templates

    with patch.dict(templates._APP_TEMPLATE_BUILDERS, {}, clear=True):
        templates.register_audit_template("Demo_Chain", _demo_chain)
        assert templates.registered_audit_template("demo_chain") is _demo_chain

        flow = templates.build_flow_from_template("demo_chain", "样机审核")
        assert _approval_labels(flow) == ["样机审核-一审", "二审"]

        with pytest.raises(ValueError, match="内核模板"):
            templates.register_audit_template("simple", _demo_chain)
        with pytest.raises(ValueError, match="code 不能为空"):
            templates.register_audit_template("  ", _demo_chain)
        with pytest.raises(ValueError, match="不可调用"):
            templates.register_audit_template("demo_chain", None)
        with pytest.raises(ValueError, match="未知审核流程模板"):
            templates.build_flow_from_template("never_registered", "样机审核")


def test_audit_template_override_needs_declared_node_and_known_template():
    from core.config import audit_process_templates as templates

    with patch.dict(templates._APP_TEMPLATE_BUILDERS, {}, clear=True):
        with pytest.raises(ValueError, match="未在 manifest.audit 中声明"):
            register_audit_template_override(
                "not_a_node", template="simple", owner="demo", applies_to=lambda _t: True
            )
        with pytest.raises(ValueError, match="既不是内核模板"):
            register_audit_template_override(
                "trial_flow", template="ghost_chain", owner="demo", applies_to=lambda _t: True
            )
        with pytest.raises(ValueError, match="node_key 不能为空"):
            register_audit_template_override("", template="simple", owner="demo", applies_to=lambda _t: True)
        with pytest.raises(ValueError, match="owner 不能为空"):
            register_audit_template_override("trial_flow", template="simple", owner="", applies_to=lambda _t: True)


@pytest.mark.asyncio
async def test_audit_entry_uses_app_chain_only_for_matching_tenants():
    from dataclasses import replace

    from core.config import audit_process_templates as templates
    from core.config.audit_registry import all_entries, entry_by_node_key

    manifest_entry = entry_by_node_key("trial_flow")
    assert manifest_entry is not None and manifest_entry.template == "simple"

    def tenant_is_7(tenant_id: int) -> bool:
        return tenant_id == 7

    def broken(_tenant_id: int) -> bool:
        raise RuntimeError("tenant lookup down")

    with patch.dict(templates._APP_TEMPLATE_BUILDERS, {}, clear=True):
        templates.register_audit_template("demo_chain", _demo_chain)
        register_audit_template_override(
            "trial_flow", template="demo_chain", owner="broken", applies_to=broken
        )
        register_audit_template_override(
            "trial_flow", template="demo_chain", owner="demo", applies_to=tenant_is_7
        )

        overridden = replace(manifest_entry, template="demo_chain")
        assert await resolve_audit_entry(7, "trial_flow") == overridden
        # 不适用的租户、未声明的节点：都是 manifest 声明的结果
        assert await resolve_audit_entry(8, "trial_flow") == manifest_entry
        assert await resolve_audit_entry(7, "not_a_node") is None

        # 批量解析保持顺序，只换适用租户的那一个节点
        rows = await resolve_audit_entries(7, all_entries())
        assert [r.node_key for r in rows] == [e.node_key for e in all_entries()]
        assert [r for r in rows if r.template != entry_by_node_key(r.node_key).template] == [overridden]

        # 清理某个 owner 的登记时，模板覆盖一起清掉
        assert clear_approval_app_overrides("demo") == 1
        assert await resolve_audit_entry(7, "trial_flow") == manifest_entry


@pytest.mark.asyncio
async def test_audit_process_creation_follows_tenant_template(monkeypatch):
    from core.config import audit_process_templates as templates
    from core.services.approval import approval_process_service as svc

    def tenant_is_7(tenant_id: int) -> bool:
        return tenant_id == 7

    monkeypatch.setattr(
        svc.ApprovalProcessService, "get_approval_process_by_code", AsyncMock(return_value=None)
    )
    soft_lookup = SimpleNamespace(
        order_by=lambda *_a, **_k: SimpleNamespace(first=AsyncMock(return_value=None))
    )
    monkeypatch.setattr(svc, "ApprovalProcess", SimpleNamespace(filter=lambda **_kw: soft_lookup))
    create_approval_process = AsyncMock(return_value="created")
    monkeypatch.setattr(svc.ApprovalProcessService, "create_approval_process", create_approval_process)

    with patch.dict(templates._APP_TEMPLATE_BUILDERS, {}, clear=True):
        templates.register_audit_template("demo_chain", _demo_chain)
        register_audit_template_override(
            "trial_flow", template="demo_chain", owner="demo", applies_to=tenant_is_7
        )

        assert await svc.ApprovalProcessService.create_audit_process_for_node(7, "trial_flow") == "created"
        assert await svc.ApprovalProcessService.create_audit_process_for_node(8, "trial_flow") == "created"

    created = [call.args[1] for call in create_approval_process.await_args_list]
    assert [_approval_labels(c.nodes) for c in created] == [
        ["试流审核-一审", "二审"],
        ["试流审核"],
    ]
    assert all(c.code == "trial_flow" and c.is_active is False for c in created)


@pytest.mark.asyncio
async def test_pristine_default_process_upgrades_to_tenant_template(monkeypatch):
    from core.config import audit_process_templates as templates
    from core.services.approval import approval_process_service as svc

    def tenant_is_7(tenant_id: int) -> bool:
        return tenant_id == 7

    process = SimpleNamespace(
        id=51, nodes=templates.build_simple_audit_flow("试流审核"), save=AsyncMock()
    )
    monkeypatch.setattr(
        svc.ApprovalProcessService, "get_approval_process_by_code", AsyncMock(return_value=process)
    )
    monkeypatch.setattr(
        svc,
        "ApprovalInstance",
        SimpleNamespace(filter=lambda **_kw: SimpleNamespace(exists=AsyncMock(return_value=False))),
    )

    with patch.dict(templates._APP_TEMPLATE_BUILDERS, {}, clear=True):
        templates.register_audit_template("demo_chain", _demo_chain)
        register_audit_template_override(
            "trial_flow", template="demo_chain", owner="demo", applies_to=tenant_is_7
        )

        # 适用租户：仍是旧「单级 manager」默认图、没有进行中实例 → 按租户模板重写
        assert await svc.ApprovalProcessService.upgrade_pristine_process_to_template(7, "trial_flow") is True
        process.save.assert_awaited_once_with(update_fields=["nodes", "updated_at"])
        assert _approval_labels(process.nodes) == ["试流审核-一审", "二审"]

        # 其他租户：模板是 simple，没有可升级的链
        process.save.reset_mock()
        assert await svc.ApprovalProcessService.upgrade_pristine_process_to_template(8, "trial_flow") is False
        process.save.assert_not_awaited()
