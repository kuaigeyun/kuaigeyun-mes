"""
按租户已安装且可见的应用代码，过滤系统管理类列表（编码规则页面、自定义字段、打印模板等）。

与 ApplicationService.get_installed_applications 对齐：已卸载、停用、占位应用不会出现在 installed 集合中。
通用应用的归属写在本模块；定制应用在自己的 extension_hooks 导入时经 ``register_app_feature_ownership``
登记自己拥有的打印单据类型 / 系统字典 / 消息模板 code 前缀，内核不写定制应用名。
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from functools import reduce
from operator import or_
from typing import Dict, FrozenSet, Iterable, List, Optional, Set, Tuple

from tortoise.expressions import Q

from core.config.audit_registry import node_keys_for_app, entry_by_node_key
from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded
from core.services.application.application_service import ApplicationService

# 与后端 src/apps/*/manifest.json 的 code 对齐（用于表名前缀与路由 /apps/{code}/）
# 含核心 PRO 应用，禁用后可按 apps_{code}_ 隐藏自定义字段定义
KNOWN_MANIFEST_APP_CODES: FrozenSet[str] = frozenset(
    {
        "master-data",
        "kuaizhizao",
        "kuaicaiwu",
        "kuaiai",
        "kuaireport",
        "kuaiiot",
        "kuaioa",
        "kuaiplm",
        "kuaipd",
        "kuaiconnect",
        "kuaivision",
    }
)

# 打印模板 config.document_type：与业务单据跟踪注册表一致（见 document_tracking_service.DOCUMENT_TYPE_LABEL_ZH）
_PRINT_DOC_KUAICAIWU: FrozenSet[str] = frozenset(
    {"receivable", "payable", "sales_invoice", "receipt", "payment", "purchase_invoice"}
)
_PRINT_DOC_MASTER_DATA: FrozenSet[str] = frozenset(
    {"performance_skill", "performance_holiday", "performance_summary"}
)
_PRINT_DOC_GLOBAL: FrozenSet[str] = frozenset({"label", "receipt"})
_PRINT_DOC_KUAIZHIZAO: FrozenSet[str] = frozenset(
    {
        "demand",
        "sales_order",
        "work_order",
        "purchase_order",
        "demand_computation",
        "sales_forecast",
        "purchase_requisition",
        "quotation",
        "rework_order",
        "purchase_receipt",
        "purchase_return",
        "sales_delivery",
        "incoming_inspection",
        "process_inspection",
        "finished_goods_inspection",
        "production_return",
        "production_picking",
        "finished_goods_receipt",
        "semi_finished_goods_receipt",
        "other_outbound",
        "other_inbound",
        "material_return",
        "shipment_notice",
        "delivery_notice",
        "sales_contract",
        "material_borrow",
        "product_quality_certificate",
        "reporting_record",
        "reporting_timeline",
        "outsource_order",
        "outsource_work_order",
        "packing_binding",
        "receipt_notice",
        "production_inbound_notice",
        "sales_return",
        "equipment",
        "equipment_fault",
        "maintenance_plan",
        "maintenance_reminder",
        "mold",
        "tool",
    }
)

# 系统数据字典 code → 至少需安装其一才在管理列表中展示
_SYSTEM_DICTIONARY_REQUIRES_APPS: Dict[str, FrozenSet[str]] = {
    "MATERIAL_TYPE": frozenset({"master-data"}),
    "MATERIAL_UNIT": frozenset({"master-data"}),
    "INDUSTRY_SECTOR": frozenset({"master-data"}),
    "PARTNER_SOURCE_CHANNEL": frozenset({"master-data"}),
    "CUSTOMER_LEVEL": frozenset({"master-data"}),
    "CUSTOMER_CATEGORY": frozenset({"master-data"}),
    "CONTACT_TITLE": frozenset({"master-data"}),
    "DRAWING_TYPE": frozenset({"master-data"}),
    "SALES_FOLLOW_UP_TYPE": frozenset({"master-data"}),
    "SALES_OPPORTUNITY_STAGE": frozenset({"master-data"}),
    "SHIPPING_METHOD": frozenset({"kuaizhizao"}),
    "PAYMENT_TERMS": frozenset({"kuaizhizao"}),
    "TRADE_MODE": frozenset({"kuaizhizao"}),
    "ORDER_TYPE": frozenset({"kuaizhizao"}),
    "PURCHASE_RECEIPT_BILL_TYPE": frozenset({"kuaizhizao"}),
    "RETURN_REASON": frozenset({"kuaizhizao"}),
    "RETURN_TYPE": frozenset({"kuaizhizao"}),
    "FEE_TYPE": frozenset({"kuaizhizao"}),
    "MATERIAL_CALL_TYPE": frozenset({"kuaizhizao"}),
    "MATERIAL_CALL_REASON": frozenset({"kuaizhizao"}),
    "INBOUND_REASON_TYPE": frozenset({"kuaizhizao"}),
    "OUTBOUND_REASON_TYPE": frozenset({"kuaizhizao"}),
    "LAB_REQUEST_BUSINESS_TYPE": frozenset({"kuaiplm"}),
    "RD_DELIVERABLE_TYPE": frozenset({"kuaiplm"}),
    "PROJECT_PROPOSAL_PRODUCT_LINE": frozenset({"kuaiplm"}),
    "PROJECT_PROPOSAL_CUSTOMER_MATERIAL": frozenset({"kuaiplm"}),
    "PROJECT_PROPOSAL_DEV_REQ_TYPE": frozenset({"kuaiplm"}),
    "WORK_ORDER_PRIORITY": frozenset({"kuaizhizao"}),
    "DISPOSAL_METHOD": frozenset({"kuaizhizao"}),
    "INSTALL_EXECUTION_STAGE": frozenset({"kuaizhizao"}),
    # 设备 / 模具 / 工装台账的类型与状态：快制造设备管理页面的下拉与导入取值
    "EQUIPMENT_TYPE": frozenset({"kuaizhizao"}),
    "EQUIPMENT_NATURE": frozenset({"kuaizhizao"}),
    "EQUIPMENT_STATUS": frozenset({"kuaizhizao"}),
    "MOLD_TYPE": frozenset({"kuaizhizao"}),
    "MOLD_STATUS": frozenset({"kuaizhizao"}),
    "TOOL_TYPE": frozenset({"kuaizhizao"}),
    "TOOL_STATUS": frozenset({"kuaizhizao"}),
    "MISC_INCOME_CATEGORY": frozenset({"kuaizhizao"}),
    "MISC_EXPENSE_CATEGORY": frozenset({"kuaizhizao"}),
}

_SYSTEM_DICTIONARY_ALWAYS_VISIBLE: FrozenSet[str] = frozenset({"CURRENCY", "TIMEZONE"})

# 「快制造」域审批流程 code 集合：唯一来源为 kuaizhizao manifest.audit（node_key == ApprovalProcess.code）。
# 个人任务保留为全局，不在此集合内。
KUAIZHIZAO_APPROVAL_PROCESS_CODES: FrozenSet[str] = frozenset(
    node_keys_for_app("kuaizhizao")
)

_MESSAGE_TEMPLATE_REQUIRES_APPS: Dict[str, FrozenSet[str]] = {
    # 审批通知：有审批能力的租户即可（快制造为主）
    "approval_pending": frozenset({"kuaizhizao"}),
    "approval_urge": frozenset({"kuaizhizao"}),
    "approval_approved": frozenset({"kuaizhizao"}),
    "approval_rejected": frozenset({"kuaizhizao"}),
    "KZ_SALES_DELIVERY_DELAYED": frozenset({"kuaizhizao"}),
    "KZ_PO_DELIVERY_DELAYED": frozenset({"kuaizhizao"}),
    "KZ_QUALITY_EXCEPTION_CREATED": frozenset({"kuaizhizao"}),
    "KZ_QUALITY_COMPLAINT_DUE_OVERDUE": frozenset({"kuaizhizao"}),
    "KZ_INVENTORY_VERIFY_OPEN_OVERDUE": frozenset({"kuaizhizao"}),
    "KZ_INVENTORY_VERIFY_MONTH_END": frozenset({"kuaizhizao"}),
    "KZ_INVENTORY_VERIFY_PQC_CHECKED": frozenset({"kuaizhizao"}),
    "KZ_INVENTORY_VERIFY_OQC_NOTIFIED": frozenset({"kuaizhizao"}),
    "KZ_EQUIPMENT_FAULT_REPORTED": frozenset({"kuaizhizao"}),
    "KZ_EQUIPMENT_CALIBRATION_DUE_SOON": frozenset({"kuaizhizao"}),
    "KZ_EQUIPMENT_CALIBRATION_DUE_OVERDUE": frozenset({"kuaizhizao"}),
    "KZ_EQUIPMENT_CALIBRATION_DUE_SOON_EMAIL": frozenset({"kuaizhizao"}),
    "KZ_EQUIPMENT_CALIBRATION_DUE_OVERDUE_EMAIL": frozenset({"kuaizhizao"}),
    "KZ_EQUIPMENT_CALIBRATION_DUE_SOON_SMS": frozenset({"kuaizhizao"}),
    "KZ_EQUIPMENT_CALIBRATION_DUE_OVERDUE_SMS": frozenset({"kuaizhizao"}),
    "KZ_MOLD_SIGNBACK_DUE_SOON": frozenset({"kuaizhizao"}),
    "KZ_MOLD_SIGNBACK_DUE_OVERDUE": frozenset({"kuaizhizao"}),
    "KZ_SPOT_CHECK_SUBMITTED": frozenset({"kuaizhizao"}),
    "KZ_SPOT_CHECK_DUE_OVERDUE": frozenset({"kuaizhizao"}),
    "KZ_LINE_REBIND_FORCE_SPOT_OVERDUE": frozenset({"kuaizhizao"}),
    "KZ_EQUIPMENT_FAULT_ARRIVAL_OVERDUE": frozenset({"kuaizhizao"}),
    "KZ_SUPPLIER_ENV_DUE_SOON": frozenset({"kuaizhizao"}),
    "KZ_SUPPLIER_ENV_DUE_OVERDUE": frozenset({"kuaizhizao"}),
    "KZ_WO_REMIND_BATCHING": frozenset({"kuaizhizao"}),
    "PLM_TRIAL_APPROVAL_OVERDUE": frozenset({"kuaiplm"}),
    "PLM_TRIAL_STEP_OVERDUE": frozenset({"kuaiplm"}),
    "PLM_PENDING_APPROVAL_OVERDUE": frozenset({"kuaiplm"}),
    "KUAIOA_FORM_REQUEST_OVERDUE": frozenset({"kuaioa"}),
    "PLM_LAB_REPORT_SUBMITTED": frozenset({"kuaiplm"}),
    "PLM_LAB_REPORT_APPROVED": frozenset({"kuaiplm"}),
    "PLM_LAB_REPORT_REJECTED": frozenset({"kuaiplm"}),
    "PLM_ANNUAL_LAB_MONTH_DUE": frozenset({"kuaiplm"}),
}

# 邮件类全局预设已下线（邮件渠道未建设）；无「始终加载」的核心模板
_MESSAGE_TEMPLATE_ALWAYS_VISIBLE: FrozenSet[str] = frozenset()

_MESSAGE_TEMPLATE_CODE_PREFIX_TO_APP: Dict[str, str] = {
    "KUAIZHIZAO_": "kuaizhizao",
    "KUAICAIWU_": "kuaicaiwu",
    "PLM_": "kuaiplm",
    "MASTER_DATA_": "master-data",
}


# ---------------------------------------------------------------------------
# 应用登记：定制应用在 extension_hooks 导入时声明自己拥有的系统特性
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class AppFeatureOwnership:
    """某个应用拥有的系统特性：至少安装其所属应用之一，才可见、才种入租户。"""

    print_document_types: FrozenSet[str]
    system_dictionaries: FrozenSet[str]
    message_template_code_prefixes: FrozenSet[str]


_APP_FEATURE_OWNERSHIP: Dict[str, AppFeatureOwnership] = {}


def register_app_feature_ownership(
    app_code: str,
    *,
    print_document_types: Iterable[str] = (),
    system_dictionaries: Iterable[str] = (),
    message_template_code_prefixes: Iterable[str] = (),
) -> None:
    """登记某个应用拥有的打印单据类型 / 系统字典 / 消息模板 code 前缀。

    同一应用重复登记时整体替换；与内核或其它应用已拥有的条目重复即抛错（归属必须唯一）。
    """
    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("系统特性归属登记必须提供 app_code")
    doc_types = frozenset(str(x).strip() for x in print_document_types if x and str(x).strip())
    dict_codes = frozenset(str(x).strip() for x in system_dictionaries if x and str(x).strip())
    prefixes = frozenset(
        str(x).strip().upper() for x in message_template_code_prefixes if x and str(x).strip()
    )
    if doc_types & _PRINT_DOC_GLOBAL:
        raise ValueError(f"应用 {owner} 不能拥有全局打印单据类型: {sorted(doc_types & _PRINT_DOC_GLOBAL)}")
    kernel_docs = {dt for _, docs in _PRINT_DOC_APP_SETS for dt in docs}
    kernel_dicts = set(_SYSTEM_DICTIONARY_REQUIRES_APPS) | set(_SYSTEM_DICTIONARY_ALWAYS_VISIBLE)
    kernel_prefixes = set(_MESSAGE_TEMPLATE_CODE_PREFIX_TO_APP)
    for other_app, other in _APP_FEATURE_OWNERSHIP.items():
        if other_app == owner:
            continue
        kernel_docs |= other.print_document_types
        kernel_dicts |= other.system_dictionaries
        kernel_prefixes |= other.message_template_code_prefixes
    clashes = {
        key: sorted(values)
        for key, values in (
            ("print_document_types", doc_types & kernel_docs),
            ("system_dictionaries", dict_codes & kernel_dicts),
            ("message_template_code_prefixes", prefixes & kernel_prefixes),
        )
        if values
    }
    if clashes:
        raise ValueError(f"应用 {owner} 登记的系统特性与已有归属重复: {clashes}")
    _APP_FEATURE_OWNERSHIP[owner] = AppFeatureOwnership(doc_types, dict_codes, prefixes)


_INSTALLED_APP_CODES_CACHE: Dict[int, Tuple[FrozenSet[str], float]] = {}
_INSTALLED_APP_CODES_TTL_SECONDS = 30.0


def invalidate_installed_application_codes_cache(tenant_id: Optional[int] = None) -> None:
    if tenant_id is None:
        _INSTALLED_APP_CODES_CACHE.clear()
        return
    _INSTALLED_APP_CODES_CACHE.pop(int(tenant_id), None)


async def get_installed_application_codes(tenant_id: int) -> Set[str]:
    now = time.monotonic()
    cached = _INSTALLED_APP_CODES_CACHE.get(int(tenant_id))
    if cached and now - cached[1] < _INSTALLED_APP_CODES_TTL_SECONDS:
        return set(cached[0])
    apps = await ApplicationService.get_installed_applications(tenant_id)
    codes = frozenset(str(a["code"]) for a in apps if a.get("code"))
    _INSTALLED_APP_CODES_CACHE[int(tenant_id)] = (codes, now)
    return set(codes)


def app_code_from_page_path(page_path: Optional[str]) -> Optional[str]:
    if not page_path or not isinstance(page_path, str):
        return None
    p = page_path.strip()
    if not p.startswith("/apps/"):
        return None
    rest = p[len("/apps/"):].strip("/")
    if not rest:
        return None
    return rest.split("/", 1)[0]


def is_page_path_in_installed_apps(page_path: Optional[str], installed: Set[str]) -> bool:
    seg = app_code_from_page_path(page_path)
    if seg is None:
        return True
    return seg in installed


def resolve_custom_field_page_app_code(page: Dict[str, object]) -> Optional[str]:
    """页面归属应用：显式 app_code 优先（菜单接管宿主路径），否则从 page_path 推断。"""
    explicit = page.get("app_code")
    if isinstance(explicit, str) and explicit.strip():
        return explicit.strip()
    path = page.get("page_path")
    return app_code_from_page_path(path if isinstance(path, str) else None)


def is_custom_field_page_in_installed_apps(
    page: Dict[str, object], installed: Set[str]
) -> bool:
    seg = resolve_custom_field_page_app_code(page)
    if seg is None:
        return True
    return seg in installed


def table_storage_prefixes_for_manifest_app(app_code: str) -> tuple[str, ...]:
    if app_code == "master-data":
        return ("master_data_",)
    unders = app_code.replace("-", "_")
    return (f"apps_{unders}_",)


def custom_field_table_visibility_q(installed: Set[str]) -> Q:
    """排除属于未安装应用的表前缀（与 manifest code / ORM 表名约定一致）。"""
    ensure_dedicated_runtime_hooks_loaded()
    known_codes = KNOWN_MANIFEST_APP_CODES | set(_APP_FEATURE_OWNERSHIP)
    clauses: List[Q] = []
    for app_code in known_codes:
        if app_code in installed:
            continue
        for prefix in table_storage_prefixes_for_manifest_app(app_code):
            clauses.append(~Q(table_name__startswith=prefix))
    if not clauses:
        return Q()
    return reduce(lambda a, b: a & b, clauses)


def _all_owned_system_dictionaries() -> Set[str]:
    """有归属声明的系统字典 code 全集（内核 + 已登记应用）。"""
    return set(_SYSTEM_DICTIONARY_REQUIRES_APPS) | {
        code for ownership in _APP_FEATURE_OWNERSHIP.values() for code in ownership.system_dictionaries
    }


def _system_dictionary_required_apps(code: str) -> FrozenSet[str]:
    """系统字典的归属应用：内核声明的 ∪ 已登记应用声明拥有该字典的。"""
    owners = set(_SYSTEM_DICTIONARY_REQUIRES_APPS.get(code, ()))
    owners.update(
        app_code
        for app_code, ownership in _APP_FEATURE_OWNERSHIP.items()
        if code in ownership.system_dictionaries
    )
    return frozenset(owners)


def data_dictionary_list_visibility_q(installed: Set[str]) -> Q:
    """系统字典按归属应用过滤；非系统字典与未声明归属的系统字典始终列出。"""
    ensure_dedicated_runtime_hooks_loaded()
    parts: List[Q] = [Q(is_system=False)]
    parts.append(Q(is_system=True, code__in=_SYSTEM_DICTIONARY_ALWAYS_VISIBLE))
    for code in _all_owned_system_dictionaries():
        if installed & _system_dictionary_required_apps(code):
            parts.append(Q(is_system=True, code=code))
    return reduce(or_, parts)


def system_dictionary_codes_for_installed_apps(installed: Set[str]) -> Set[str]:
    """基于已启用应用，计算应可见/可初始化的系统字典 code 集合。"""
    ensure_dedicated_runtime_hooks_loaded()
    visible: Set[str] = set(_SYSTEM_DICTIONARY_ALWAYS_VISIBLE)
    for code in _all_owned_system_dictionaries():
        if installed & _system_dictionary_required_apps(code):
            visible.add(code)
    return visible


def system_dictionary_codes_for_app_code(app_code: str) -> Set[str]:
    """单个应用启用/安装后，应同步的系统字典 code（含全局字典）。"""
    ensure_dedicated_runtime_hooks_loaded()
    codes: Set[str] = set(_SYSTEM_DICTIONARY_ALWAYS_VISIBLE)
    ac = (app_code or "").strip()
    if ac:
        codes.update(
            code
            for code in _all_owned_system_dictionaries()
            if ac in _system_dictionary_required_apps(code)
        )
    return codes


def code_rule_disallowed_rule_codes(installed: Set[str]) -> Set[str]:
    from core.config.code_rule_pages import iter_all_code_rule_pages

    out: Set[str] = set()
    for page in iter_all_code_rule_pages():
        if is_page_path_in_installed_apps(page.get("page_path"), installed):
            continue
        rc = page.get("rule_code")
        if rc:
            out.add(str(rc))
        pc = page.get("page_code") or ""
        out.add(str(pc).upper().replace("-", "_"))
    return out


# 单据类型的归属应用，按判定顺序排列；同一类型落在多个集合时以先命中者为准
_PRINT_DOC_APP_SETS: Tuple[Tuple[str, FrozenSet[str]], ...] = (
    ("kuaicaiwu", _PRINT_DOC_KUAICAIWU),
    ("master-data", _PRINT_DOC_MASTER_DATA),
    ("kuaizhizao", _PRINT_DOC_KUAIZHIZAO),
)


def _print_document_type_owner(document_type: str) -> Optional[str]:
    for app_code, doc_types in _PRINT_DOC_APP_SETS:
        if document_type in doc_types:
            return app_code
    for app_code, ownership in _APP_FEATURE_OWNERSHIP.items():
        if document_type in ownership.print_document_types:
            return app_code
    return None


def _owned_print_document_types() -> List[Tuple[str, FrozenSet[str]]]:
    return list(_PRINT_DOC_APP_SETS) + [
        (app_code, ownership.print_document_types)
        for app_code, ownership in _APP_FEATURE_OWNERSHIP.items()
    ]


def print_template_visible_for_installed_apps(
    config: Optional[dict], installed: Set[str]
) -> bool:
    ensure_dedicated_runtime_hooks_loaded()
    if not config or not isinstance(config, dict):
        return True
    raw = config.get("document_type")
    if raw is None or raw == "":
        return True
    if not isinstance(raw, str):
        return True
    dt = raw.strip()
    if dt in _PRINT_DOC_GLOBAL:
        return True
    owner = _print_document_type_owner(dt)
    return owner is None or owner in installed


def print_template_list_visibility_q(installed: Set[str]) -> Q:
    """打印模板列表按归属应用过滤，与 print_template_visible_for_installed_apps 同一判定顺序。

    全局单据类型、未声明归属的类型、无 config 或无 document_type 的模板始终可见。
    """
    ensure_dedicated_runtime_hooks_loaded()
    hidden_document_types = [
        document_type
        for app_code, doc_types in _owned_print_document_types()
        if app_code not in installed
        for document_type in doc_types
        if document_type not in _PRINT_DOC_GLOBAL
        and _print_document_type_owner(document_type) == app_code
    ]
    if not hidden_document_types:
        return Q()
    hidden = reduce(
        or_, (Q(config__contains={"document_type": dt}) for dt in hidden_document_types)
    )
    return Q(config__isnull=True) | ~hidden


def approval_process_code_visible_for_installed_apps(code: str, installed: Set[str]) -> bool:
    """审批流程 code 按已启用应用可见性判断（未知 code 默认可见）。"""
    normalized = (code or "").strip()
    if not normalized:
        return True
    if normalized == "personal_task":
        return True
    entry = entry_by_node_key(normalized)
    if entry is not None:
        return entry.app in installed
    return True


def approval_process_codes_for_installed_apps(installed: Set[str]) -> Set[str]:
    """按已启用应用计算可初始化的审批流程 code 集合。"""
    visible: Set[str] = {"personal_task"}
    for app_code in installed:
        visible.update(node_keys_for_app(app_code))
    return visible


def _message_template_code_prefix_to_app() -> Dict[str, str]:
    """消息模板 code 前缀 → 归属应用：内核声明的 ∪ 已登记应用声明的。"""
    merged = dict(_MESSAGE_TEMPLATE_CODE_PREFIX_TO_APP)
    for app_code, ownership in _APP_FEATURE_OWNERSHIP.items():
        for prefix in ownership.message_template_code_prefixes:
            merged[prefix] = app_code
    return merged


def message_template_code_visible_for_installed_apps(code: str, installed: Set[str]) -> bool:
    """消息模板 code 按已启用应用可见性判断（未知 code 默认可见）。"""
    ensure_dedicated_runtime_hooks_loaded()
    normalized = (code or "").strip()
    if not normalized:
        return True
    if normalized in _MESSAGE_TEMPLATE_ALWAYS_VISIBLE:
        return True
    req = _MESSAGE_TEMPLATE_REQUIRES_APPS.get(normalized)
    if not req:
        # 历史模板没有显式映射时，按 code 前缀推断归属应用。
        upper_code = normalized.upper()
        for prefix, app_code in _message_template_code_prefix_to_app().items():
            if upper_code.startswith(prefix):
                return app_code in installed
        return True
    return bool(installed & req)


def message_template_list_visibility_q(installed: Set[str], code_field: str = "code") -> Q:
    """消息模板列表按归属应用过滤，与 message_template_code_visible_for_installed_apps 同一判定顺序。

    空 code 始终可见；显式映射的 code 按所需应用判断；其余 code 按 code 前缀推断归属应用。
    传入的 ``code_field`` 应指向去掉首尾空白的 code（例如 ``Trim("code")`` 的注解），与逐条判定一致。
    """
    ensure_dedicated_runtime_hooks_loaded()
    hidden_codes = [code for code, required in _MESSAGE_TEMPLATE_REQUIRES_APPS.items() if not installed & required]
    mapped_codes = list(_MESSAGE_TEMPLATE_REQUIRES_APPS)
    prefix_to_app = _message_template_code_prefix_to_app()
    hidden_prefixes = [
        prefix for prefix, app_code in prefix_to_app.items() if app_code not in installed
    ]
    hidden: Optional[Q] = None
    if hidden_codes:
        hidden = Q(**{f"{code_field}__in": hidden_codes})
    if hidden_prefixes:
        by_prefix = ~Q(**{f"{code_field}__in": mapped_codes}) & reduce(
            or_, (Q(**{f"{code_field}__istartswith": prefix}) for prefix in hidden_prefixes)
        )
        hidden = by_prefix if hidden is None else hidden | by_prefix
    if hidden is None:
        return Q()
    return Q(**{f"{code_field}__isnull": True}) | ~hidden


def message_template_codes_for_installed_apps(installed: Set[str]) -> Set[str]:
    """按已启用应用计算可初始化的消息模板 code 集合。"""
    visible: Set[str] = set(_MESSAGE_TEMPLATE_ALWAYS_VISIBLE)
    for code, req in _MESSAGE_TEMPLATE_REQUIRES_APPS.items():
        if installed & req:
            visible.add(code)
    return visible
