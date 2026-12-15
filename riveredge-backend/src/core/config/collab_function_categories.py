"""
协同配置（审批流程 / 消息模板 / 打印模板）功能域分类真源。

分类 code 与 manifest.audit.config_category、配置中心审核侧栏一致。
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Dict, FrozenSet, Mapping, Optional, Sequence, Tuple

from core.config.audit_registry import VALID_CONFIG_CATEGORIES, entry_by_node_key
from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded

# 与 riveredge-frontend configTree AUDIT_CATEGORIES + BASE_MODULES 对齐
FUNCTION_CATEGORY_PRESETS: Sequence[tuple[str, str, int, str]] = (
    ("common", "通用配置", 0, "跨模块审批与平台通知"),
    ("office", "办公管理", 10, "请假、用章、培训等办公协同"),
    ("plm", "研发管理", 20, "工程变更、实验与文控"),
    ("sales", "销售管理", 30, "销售订单、发货与退货"),
    ("planning", "计划管理", 40, "需求、MRP 与排产"),
    ("procurement", "采购管理", 50, "请购、采购订单与到货"),
    ("production", "生产执行", 60, "工单、报工与委外"),
    ("quality", "质量管理", 70, "检验、异常与客户投诉"),
    ("equipment", "设备管理", 80, "设备、模具、点检与 IoT"),
    ("warehouse", "仓储管理", 90, "出入库、盘点与库存"),
    ("finance", "财务管理", 100, "应收应付与收付款"),
)


@dataclass(frozen=True)
class FunctionCategoryDef:
    code: str
    name: str
    sort_order: int
    description: str


def all_function_category_defs() -> list[FunctionCategoryDef]:
    out: list[FunctionCategoryDef] = []
    for code, name, sort_order, description in FUNCTION_CATEGORY_PRESETS:
        if code not in VALID_CONFIG_CATEGORIES:
            continue
        out.append(
            FunctionCategoryDef(
                code=code,
                name=name,
                sort_order=sort_order,
                description=description,
            )
        )
    return out


def normalize_function_category_code(raw: Optional[str]) -> str:
    code = str(raw or "").strip() or "common"
    if code not in VALID_CONFIG_CATEGORIES:
        return "common"
    return code


def resolve_function_category_for_approval_process(code: Optional[str]) -> str:
    normalized = str(code or "").strip()
    if not normalized or normalized == "personal_task":
        return "common"
    entry = entry_by_node_key(normalized)
    if entry is not None:
        return normalize_function_category_code(entry.config_category)
    return "common"


_MESSAGE_CODE_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"^approval_", re.I), "common"),
    (re.compile(r"^PLM_", re.I), "plm"),
    (re.compile(r"^(KUAIOA_|OA_)", re.I), "office"),
    (re.compile(r"^KZ_SALES_|^KZ_SO_|^KZ_SHIP_", re.I), "sales"),
    (re.compile(r"^KZ_PO_|^KZ_POC_|^KZ_SUPPLIER_", re.I), "procurement"),
    (re.compile(r"^KZ_WO_", re.I), "production"),
    (re.compile(r"^KZ_QUALITY_|^KZ_QE_", re.I), "quality"),
    (re.compile(r"^KZ_EQUIPMENT_|^KZ_EQ_|^KZ_MOLD_|^KZ_SPOT_|^KZ_LINE_", re.I), "equipment"),
    (re.compile(r"^KZ_INVENTORY_|^KZ_INV_", re.I), "warehouse"),
    (re.compile(r"^(IOT_|VISION_)", re.I), "equipment"),
    (re.compile(r"^KUAICAIWU_", re.I), "finance"),
    (re.compile(r"^MASTER_DATA_", re.I), "common"),
)


@dataclass(frozen=True)
class AppCollabCategories:
    """某个应用自有的协同配置分类规则：各自的 (code 前缀 / 打印单据类型, 功能域分类 code) 集合。"""

    message_template_code_prefixes: FrozenSet[Tuple[str, str]]
    print_document_types: FrozenSet[Tuple[str, str]]
    print_template_code_prefixes: FrozenSet[Tuple[str, str]]


# app_code → 该应用自有的分类规则（定制应用在 extension_hooks 导入时登记）
_APP_COLLAB_CATEGORIES: Dict[str, AppCollabCategories] = {}


def _normalize_category_rules(app_code: str, rules: Mapping[str, str], *, upper_key: bool) -> FrozenSet[Tuple[str, str]]:
    normalized: set[Tuple[str, str]] = set()
    for raw_key, raw_category in rules.items():
        key = str(raw_key or "").strip()
        category = str(raw_category or "").strip()
        if not key or category not in VALID_CONFIG_CATEGORIES:
            raise ValueError(
                f"应用 {app_code} 的协同配置分类规则不合法: {raw_key!r} -> {raw_category!r}"
            )
        normalized.add((key.upper() if upper_key else key, category))
    return frozenset(normalized)


def register_app_collab_categories(
    app_code: str,
    *,
    message_template_code_prefixes: Mapping[str, str] = {},
    print_document_types: Mapping[str, str] = {},
    print_template_code_prefixes: Mapping[str, str] = {},
) -> None:
    """登记某个应用自有的协同配置分类规则；同一应用重复登记时整体替换。"""
    global _PRINT_DOC_CATEGORY_CACHE
    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("协同配置分类登记必须提供 app_code")
    _APP_COLLAB_CATEGORIES[owner] = AppCollabCategories(
        message_template_code_prefixes=_normalize_category_rules(
            owner, message_template_code_prefixes, upper_key=True
        ),
        print_document_types=_normalize_category_rules(owner, print_document_types, upper_key=False),
        print_template_code_prefixes=_normalize_category_rules(
            owner, print_template_code_prefixes, upper_key=True
        ),
    )
    _PRINT_DOC_CATEGORY_CACHE = None


def _app_category_for(rule_kind: str, key: str, *, upper_key: bool) -> Optional[str]:
    needle = key.strip().upper() if upper_key else key.strip()
    for categories in _APP_COLLAB_CATEGORIES.values():
        for rule_key, category in getattr(categories, rule_kind):
            if needle.startswith(rule_key):
                return category
    return None


def resolve_function_category_for_message_template(code: Optional[str]) -> str:
    normalized = str(code or "").strip()
    if not normalized:
        return "common"
    for pattern, category in _MESSAGE_CODE_RULES:
        if pattern.search(normalized):
            return category
    ensure_dedicated_runtime_hooks_loaded()
    return _app_category_for("message_template_code_prefixes", normalized, upper_key=True) or "common"


_KUAIZHIZAO_PRINT_DOC_CATEGORY: Dict[str, str] = {
    "demand": "planning",
    "demand_computation": "planning",
    "sales_forecast": "planning",
    "sales_order": "sales",
    "quotation": "sales",
    "sales_contract": "sales",
    "sales_delivery": "sales",
    "shipment_notice": "sales",
    "delivery_notice": "sales",
    "sales_return": "sales",
    "purchase_order": "procurement",
    "purchase_requisition": "procurement",
    "purchase_receipt": "procurement",
    "purchase_return": "procurement",
    "receipt_notice": "procurement",
    "work_order": "production",
    "rework_order": "production",
    "outsource_order": "production",
    "outsource_work_order": "production",
    "reporting_record": "production",
    "reporting_timeline": "production",
    "production_picking": "warehouse",
    "production_return": "warehouse",
    "finished_goods_receipt": "warehouse",
    "semi_finished_goods_receipt": "warehouse",
    "other_outbound": "warehouse",
    "other_inbound": "warehouse",
    "material_return": "warehouse",
    "material_borrow": "warehouse",
    "packing_binding": "warehouse",
    "incoming_inspection": "quality",
    "process_inspection": "quality",
    "finished_goods_inspection": "quality",
    "product_quality_certificate": "quality",
    "equipment": "equipment",
    "equipment_fault": "equipment",
    "maintenance_plan": "equipment",
    "maintenance_reminder": "equipment",
    "mold": "equipment",
    "tool": "equipment",
}


def _build_print_document_type_category_map() -> Dict[str, str]:
    ensure_dedicated_runtime_hooks_loaded()
    from core.services.system.installed_feature_scope import (
        _PRINT_DOC_GLOBAL,
        _PRINT_DOC_KUAICAIWU,
        _PRINT_DOC_KUAIZHIZAO,
        _PRINT_DOC_MASTER_DATA,
    )

    mapping: Dict[str, str] = {}
    for dt in _PRINT_DOC_GLOBAL:
        mapping[dt] = "common"
    for dt in _PRINT_DOC_MASTER_DATA:
        mapping[dt] = "common"
    for dt in _PRINT_DOC_KUAICAIWU:
        mapping[dt] = "finance"
    for dt in _PRINT_DOC_KUAIZHIZAO:
        mapping[dt] = _KUAIZHIZAO_PRINT_DOC_CATEGORY.get(dt, "common")
    for categories in _APP_COLLAB_CATEGORIES.values():
        for document_type, category in categories.print_document_types:
            mapping[document_type] = category
    return mapping


_PRINT_DOC_CATEGORY_CACHE: Optional[Dict[str, str]] = None


def print_document_type_function_category_map() -> Dict[str, str]:
    global _PRINT_DOC_CATEGORY_CACHE
    if _PRINT_DOC_CATEGORY_CACHE is None:
        _PRINT_DOC_CATEGORY_CACHE = _build_print_document_type_category_map()
    return _PRINT_DOC_CATEGORY_CACHE


def resolve_function_category_for_print_template(
    *,
    document_type: Optional[str],
    code: Optional[str] = None,
) -> str:
    ensure_dedicated_runtime_hooks_loaded()
    dt = str(document_type or "").strip()
    if dt:
        return normalize_function_category_code(
            print_document_type_function_category_map().get(dt, "common")
        )
    code_upper = str(code or "").strip().upper()
    if code_upper.startswith("KUAICAIWU_"):
        return "finance"
    app_category = _app_category_for("print_template_code_prefixes", code_upper, upper_key=True)
    if app_category:
        return app_category
    return "common"
