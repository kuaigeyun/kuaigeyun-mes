"""审批写回、提醒派发与审核节点模板的应用级覆盖入口。

平台内核有几处直接调用通用应用的服务：

- 审批结束后的业务写回（``approval_instance_service._handle_approval_completion``）；
- 审批中心的统一执行与审核中改单（``uni_audit_dispatch``）；
- 到期提醒派发（``reminder_dispatch_service``，按 rule_code 前缀找处理器）。

定制应用若自带这些服务的副本，页面路径走副本、这几处仍走通用原版，行为会分叉。
应用在自己的 ``extension_hooks`` 里登记即可接管；基础应用不反向 import 应用模块。

两种接管方式，可按需只用其一：

- ``services``：写回编排在内核只留一份，应用只声明「我的服务类在哪」
  （逻辑名 -> ``模块路径:类名或函数名``），内核按租户解析。
- ``on_complete`` / ``on_action`` / ``on_edit`` / ``on_reminder``：应用自带整段处理函数。

审核节点的审批链模板同理：manifest.audit 里只写内核通用模板，客户自己的签审链由应用登记
（``register_audit_template`` + ``register_audit_template_override``），内核按租户取审核声明
（``resolve_audit_entry``）。

登记必须带适用条件（通常是「该租户启用了本应用」），条件不满足时回落到通用处理。
同一个 owner 对同一个键重复登记只保留最新一条（热重载安全）。
"""

from __future__ import annotations

import importlib
import inspect
from dataclasses import dataclass, field, replace
from typing import Any, Awaitable, Callable, Dict, List, Mapping, Optional, Union

from loguru import logger

from core.config.audit_process_templates import registered_audit_template
from core.config.audit_registry import VALID_TEMPLATES, AuditEntry, entry_by_node_key

# (tenant_id, approval_instance, approver_id, entity_id, entity_uuid) -> None
CompletionHandler = Callable[..., Awaitable[None]]
# (action, *, tenant_id, entity_id, user_id, reason, payload=None) -> Any
ActionHandler = Callable[..., Awaitable[Any]]
# (*, tenant_id, entity_id, user_id, payload, comment=None) -> Any
EditHandler = Callable[..., Awaitable[Any]]
# (tenant_id, reminder_event) -> "stopped" 或 None，与通用提醒处理器同口径
ReminderHandler = Callable[[int, Any], Awaitable[Optional[str]]]
# 入参 tenant_id，同步或异步均可
AppliesTo = Callable[[int], Union[bool, Awaitable[bool]]]


@dataclass(frozen=True)
class ApprovalAppOverride:
    entity_type: str
    owner: str
    applies_to: AppliesTo
    on_complete: Optional[CompletionHandler] = None
    on_action: Optional[ActionHandler] = None
    on_edit: Optional[EditHandler] = None
    # 提醒派发覆盖；登记提醒时 entity_type 放 rule_code 前缀
    on_reminder: Optional[ReminderHandler] = None
    # 逻辑名 -> "模块路径:类名或函数名"
    services: Mapping[str, str] = field(default_factory=dict)


_REGISTRY: Dict[str, List[ApprovalAppOverride]] = {}
_DEDICATED_HOOKS_LOADED = False


@dataclass(frozen=True)
class AuditTemplateOverride:
    """某个审核节点在本应用适用的组织里改用哪条审批链模板。"""

    node_key: str
    template: str
    owner: str
    applies_to: AppliesTo


_TEMPLATE_OVERRIDES: Dict[str, List[AuditTemplateOverride]] = {}


def _normalize(entity_type: Any) -> str:
    return str(entity_type or "").strip()


def register_approval_app_override(
    entity_type: str,
    *,
    owner: str,
    applies_to: AppliesTo,
    on_complete: Optional[CompletionHandler] = None,
    on_action: Optional[ActionHandler] = None,
    on_edit: Optional[EditHandler] = None,
    on_reminder: Optional[ReminderHandler] = None,
    services: Optional[Mapping[str, str]] = None,
) -> None:
    """登记一个 entity_type 的应用级接管；没登记的部分回落通用。"""
    key = _normalize(entity_type)
    owner_key = str(owner or "").strip()
    if not key:
        raise ValueError("登记审批写回覆盖时 entity_type 不能为空")
    if not owner_key:
        raise ValueError("登记审批写回覆盖时 owner 不能为空")
    service_map = {str(k): str(v) for k, v in dict(services or {}).items()}
    if (
        on_complete is None
        and on_action is None
        and on_edit is None
        and on_reminder is None
        and not service_map
    ):
        raise ValueError(f"登记审批写回覆盖至少要提供一个接管点: {owner_key}/{key}")
    rows = _REGISTRY.setdefault(key, [])
    rows[:] = [row for row in rows if row.owner != owner_key]
    rows.append(
        ApprovalAppOverride(
            entity_type=key,
            owner=owner_key,
            applies_to=applies_to,
            on_complete=on_complete,
            on_action=on_action,
            on_edit=on_edit,
            on_reminder=on_reminder,
            services=service_map,
        )
    )


def clear_approval_app_overrides(owner: Optional[str] = None) -> int:
    """应用停用或测试收尾时清理登记（含审核节点模板覆盖）；不传 owner 清空全部。返回清掉的条数。"""
    if owner is None:
        removed = sum(len(rows) for rows in _REGISTRY.values())
        _REGISTRY.clear()
        removed += sum(len(rows) for rows in _TEMPLATE_OVERRIDES.values())
        _TEMPLATE_OVERRIDES.clear()
        return removed
    owner_key = str(owner or "").strip()
    removed = 0
    for key in list(_REGISTRY):
        rows = _REGISTRY[key]
        kept = [row for row in rows if row.owner != owner_key]
        removed += len(rows) - len(kept)
        if kept:
            _REGISTRY[key] = kept
        else:
            _REGISTRY.pop(key, None)
    for key in list(_TEMPLATE_OVERRIDES):
        rows = _TEMPLATE_OVERRIDES[key]
        kept = [row for row in rows if row.owner != owner_key]
        removed += len(rows) - len(kept)
        if kept:
            _TEMPLATE_OVERRIDES[key] = kept
        else:
            _TEMPLATE_OVERRIDES.pop(key, None)
    return removed


def register_audit_template_override(
    node_key: str,
    *,
    template: str,
    owner: str,
    applies_to: AppliesTo,
) -> None:
    """声明：在本应用适用的组织里，某个审核节点（manifest.audit 已声明）改用指定的审批链模板。

    template 必须是内核通用模板，或应用已用 ``register_audit_template`` 登记的模板。
    """
    key = _normalize(node_key)
    owner_key = str(owner or "").strip()
    template_key = _normalize(template).lower()
    if not key:
        raise ValueError("登记审核节点模板覆盖时 node_key 不能为空")
    if not owner_key:
        raise ValueError("登记审核节点模板覆盖时 owner 不能为空")
    if entry_by_node_key(key) is None:
        raise ValueError(f"审核节点 {key} 未在 manifest.audit 中声明，无法覆盖它的审批链模板")
    if template_key not in VALID_TEMPLATES and registered_audit_template(template_key) is None:
        raise ValueError(
            f"审批链模板 {template_key!r} 既不是内核模板，也没有应用登记（owner={owner_key} node_key={key}）"
        )
    rows = _TEMPLATE_OVERRIDES.setdefault(key, [])
    rows[:] = [row for row in rows if row.owner != owner_key]
    rows.append(
        AuditTemplateOverride(
            node_key=key,
            template=template_key,
            owner=owner_key,
            applies_to=applies_to,
        )
    )


def ensure_dedicated_hooks_loaded() -> None:
    """导入磁盘上定制应用的 extension_hooks（它们在导入时登记接管）。

    Web 进程随路由挂载就会导入这些模块；定时任务进程不挂路由，
    提醒派发与审批超时升级须先走到这里才会看到登记。
    """
    global _DEDICATED_HOOKS_LOADED
    if _DEDICATED_HOOKS_LOADED:
        return
    _DEDICATED_HOOKS_LOADED = True
    try:
        from core.config.extension_hooks_loader import load_dedicated_runtime_hooks

        load_dedicated_runtime_hooks()
    except Exception as exc:
        # 钩子加载失败不能连带打掉审批写回与提醒派发：按未登记处理并回落通用
        logger.warning("加载定制应用运行时钩子失败，回落通用处理: {}", exc)


async def _applies(tenant_id: int, applies_to: AppliesTo, *, owner: str, key: str) -> bool:
    try:
        matched = applies_to(int(tenant_id))
        if inspect.isawaitable(matched):
            matched = await matched
    except Exception as exc:
        # 适用条件判断失败不能连带打掉审批写回：按不适用处理并回落通用
        logger.warning(
            "审批写回覆盖的适用条件判断失败，回落通用处理 owner={} key={} tenant={} error={}",
            owner,
            key,
            tenant_id,
            exc,
        )
        return False
    return bool(matched)


async def _resolve(
    tenant_id: int, entity_type: Any, hook_attr: str
) -> Optional[Callable[..., Awaitable[Any]]]:
    ensure_dedicated_hooks_loaded()
    rows = _REGISTRY.get(_normalize(entity_type)) or []
    # 后登记的优先，同一 owner 只留最新一条，所以倒序找第一条适用的
    for row in reversed(rows):
        hook = getattr(row, hook_attr)
        if hook is None:
            continue
        if await _applies(tenant_id, row.applies_to, owner=row.owner, key=row.entity_type):
            return hook
    return None


async def resolve_audit_entry(tenant_id: int, node_key: Any) -> Optional[AuditEntry]:
    """按租户取审核声明：有适用的应用覆盖时改用它登记的审批链模板，否则用 manifest 声明的。"""
    ensure_dedicated_hooks_loaded()
    entry = entry_by_node_key(node_key)
    if entry is None:
        return None
    for row in reversed(_TEMPLATE_OVERRIDES.get(entry.node_key) or []):
        if await _applies(tenant_id, row.applies_to, owner=row.owner, key=row.node_key):
            return replace(entry, template=row.template)
    return entry


async def resolve_audit_entries(tenant_id: int, entries: List[AuditEntry]) -> List[AuditEntry]:
    """批量版 ``resolve_audit_entry``，保持传入顺序。"""
    resolved: List[AuditEntry] = []
    for entry in entries:
        hit = await resolve_audit_entry(tenant_id, entry.node_key)
        resolved.append(hit if hit is not None else entry)
    return resolved


async def resolve_completion_override(
    tenant_id: int, entity_type: Any
) -> Optional[CompletionHandler]:
    """审批结束写回的接管函数；没有则返回 None，由调用方走通用处理。"""
    return await _resolve(tenant_id, entity_type, "on_complete")


async def resolve_action_override(
    tenant_id: int, entity_type: Any
) -> Optional[ActionHandler]:
    """审批中心统一执行（提交 / 通过 / 驳回 / 撤回）的接管函数。"""
    return await _resolve(tenant_id, entity_type, "on_action")


async def resolve_edit_override(
    tenant_id: int, entity_type: Any
) -> Optional[EditHandler]:
    """审核中改单的接管函数。"""
    return await _resolve(tenant_id, entity_type, "on_edit")


def _load_object(path: str) -> Any:
    """按 "模块路径:类名或函数名" 取对象；嵌套属性用点号串起来。"""
    module_path, _, qualname = str(path or "").partition(":")
    if not module_path or not qualname:
        raise ValueError(f"服务定位须写成 模块路径:类名或函数名，收到 {path!r}")
    obj: Any = importlib.import_module(module_path)
    for part in qualname.split("."):
        obj = getattr(obj, part)
    return obj


async def resolve_app_service(
    tenant_id: int, entity_type: Any, name: str, default: str
) -> Any:
    """按租户取某个 entity_type 的服务对象；没有应用登记就用通用默认位置。

    default 与登记值同形：``模块路径:类名或函数名``。
    """
    ensure_dedicated_hooks_loaded()
    target = str(default or "").strip()
    rows = _REGISTRY.get(_normalize(entity_type)) or []
    key = str(name or "").strip()
    for row in reversed(rows):
        service_path = (row.services or {}).get(key)
        if not service_path:
            continue
        if await _applies(tenant_id, row.applies_to, owner=row.owner, key=row.entity_type):
            target = service_path
            break
    return _load_object(target)


async def resolve_reminder_override(
    tenant_id: int, rule_code: Any
) -> Optional[ReminderHandler]:
    """到期提醒派发的接管函数；按 rule_code 前缀匹配，前缀更长的优先。"""
    code = _normalize(rule_code)
    if not code:
        return None
    ensure_dedicated_hooks_loaded()
    matched_row: Optional[ApprovalAppOverride] = None
    for rows in _REGISTRY.values():
        for row in rows:
            if row.on_reminder is None or not code.startswith(row.entity_type):
                continue
            if len(row.entity_type) <= len(matched_row.entity_type if matched_row else ""):
                continue
            if await _applies(tenant_id, row.applies_to, owner=row.owner, key=row.entity_type):
                matched_row = row
    return matched_row.on_reminder if matched_row else None
