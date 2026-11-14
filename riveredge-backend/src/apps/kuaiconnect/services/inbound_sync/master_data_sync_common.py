"""主数据同步：绑定解析与行映射。

入站写库统一契约（所有 sync_service 必须遵守）：
1. 用 ``collect_mapped_scalar_proposed`` 只收录「映射行中出现的可写字段」(+ always 如 name)
2. ``sync_record_needs_update``：映射字段相对本地有变更（或 force）才写库；全无变更才 skip
3. 未映射字段禁止写进 proposed，禁止因此清空本地值
"""

from __future__ import annotations

import logging
from datetime import datetime
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple, Type, TypeVar

from infra.exceptions.exceptions import ValidationError

from apps.master_data.schemas.master_data_sync import VALID_SYNC_DIRECTIONS, VALID_SYNC_MODES
from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import (
    normalize_sources_json,
    resolve_sources_from_request,
    sources_for_persist,
    sources_from_row,
    validate_sources_for_match_key,
)
from core.services.data.sync_from_source_fetch import fetch_rows_from_api, fetch_rows_from_dataset
from core.services.data.sync_trigger_kind import current_sync_trigger_kind
from core.utils.sync_schedule_window import (
    is_within_schedule_window,
    normalize_schedule_window,
    resolve_schedule_window_for_sync_request,
    resolve_schedule_window_for_upsert,
)
from core.utils.timezone_utils import resolve_business_datetime

logger = logging.getLogger(__name__)

TBinding = TypeVar("TBinding")

DEFAULT_SCHEDULE_INTERVAL_MINUTES = 15


def normalize_sync_mode(value: Optional[str]) -> str:
    mode = (value or "manual_full").strip() or "manual_full"
    if mode not in VALID_SYNC_MODES:
        raise ValidationError(
            "同步模式须为 manual_full、manual_force、manual_incremental、"
            "scheduled_full 或 scheduled_incremental"
        )
    return mode


def is_incremental_sync_mode(value: Optional[str]) -> bool:
    """手动更新 / 定时增量：均按 last_success_at 水位拉变更。"""
    return (value or "").strip() in ("manual_incremental", "scheduled_incremental")


def is_force_rewrite_sync_mode(value: Optional[str]) -> bool:
    """手动全量（强制）：全量拉取且已存在行不按「无变更」跳过，按源端覆盖写入。"""
    return (value or "").strip() == "manual_force"


def normalize_sync_direction(value: Optional[str]) -> str:
    direction = (value or "pull").strip() or "pull"
    if direction not in VALID_SYNC_DIRECTIONS:
        raise ValidationError("同步方向须为 pull、push 或 bidirectional")
    return direction


def normalize_schedule_interval(value: Optional[int]) -> int:
    if value is None:
        return DEFAULT_SCHEDULE_INTERVAL_MINUTES
    try:
        minutes = int(value)
    except (TypeError, ValueError) as exc:
        raise ValidationError("定时同步间隔须为正整数分钟") from exc
    if minutes < 5 or minutes > 24 * 60:
        raise ValidationError("定时同步间隔须在 5～1440 分钟之间")
    return minutes


async def resolve_upsert_schedule_from_body(
    binding_model: Type[TBinding],
    tenant_id: int,
    body: Any,
) -> Tuple[int, Optional[str], Optional[str]]:
    existing = await binding_model.filter(tenant_id=tenant_id).first()
    interval = normalize_schedule_interval(getattr(body, "schedule_interval_minutes", None))
    window = resolve_schedule_window_for_upsert(body, existing)
    return interval, window[0], window[1]


def serialize_binding_row(
    row: Optional[Any],
    *,
    default_match_key: str,
) -> Dict[str, Any]:
    if not row:
        return {
            "sources": [],
            "source_type": None,
            "api_uuid": None,
            "dataset_uuid": None,
            "field_mapping": {},
            "match_key_field": default_match_key,
            "sync_mode": "manual_full",
            "sync_direction": "pull",
            "schedule_interval_minutes": DEFAULT_SCHEDULE_INTERVAL_MINUTES,
            "schedule_window_start": None,
            "schedule_window_end": None,
            "last_success_at": None,
            "last_attempt_at": None,
            "last_error": None,
        }
    sources = sources_from_row(row)
    first = sources[0] if sources else {}
    mapping = first.get("field_mapping") if isinstance(first.get("field_mapping"), dict) else {}
    if not mapping and isinstance(row.field_mapping, dict):
        mapping = row.field_mapping
    kind = str(first.get("kind") or "").strip() or None
    return {
        "sources": sources,
        "source_type": kind or row.source_type,
        "api_uuid": first.get("api_uuid") if kind == "api" else None,
        "dataset_uuid": first.get("dataset_uuid") if kind == "dataset" else None,
        "field_mapping": {str(k): str(v) for k, v in mapping.items()},
        "match_key_field": row.match_key_field or default_match_key,
        "sync_mode": row.sync_mode or "manual_full",
        "sync_direction": getattr(row, "sync_direction", None) or "pull",
        "schedule_interval_minutes": int(
            getattr(row, "schedule_interval_minutes", None) or DEFAULT_SCHEDULE_INTERVAL_MINUTES
        ),
        "schedule_window_start": getattr(row, "schedule_window_start", None),
        "schedule_window_end": getattr(row, "schedule_window_end", None),
        "last_success_at": getattr(row, "last_success_at", None),
        "last_attempt_at": getattr(row, "last_attempt_at", None),
        "last_error": getattr(row, "last_error", None),
    }


async def upsert_sync_binding(
    binding_model: Type[TBinding],
    tenant_id: int,
    *,
    sources: List[Dict[str, Any]],
    match_key_field: str,
    sync_mode: str = "manual_full",
    sync_direction: str = "pull",
    schedule_interval_minutes: Optional[int] = None,
    schedule_window_start: Optional[str] = None,
    schedule_window_end: Optional[str] = None,
) -> TBinding:
    normalized = sources_for_persist(normalize_sources_json(sources))
    validate_sources_for_match_key(normalized, match_key_field)

    mode = normalize_sync_mode(sync_mode)
    direction = normalize_sync_direction(sync_direction)
    interval = normalize_schedule_interval(schedule_interval_minutes)
    window_start, window_end = normalize_schedule_window(
        schedule_window_start,
        schedule_window_end,
    )

    first = normalized[0]
    source_type = str(first.get("kind") or "")
    api_uuid = str(first.get("api_uuid") or "").strip() or None if source_type == "api" else None
    dataset_uuid = (
        str(first.get("dataset_uuid") or "").strip() or None if source_type == "dataset" else None
    )
    field_mapping = {
        str(k): str(v)
        for k, v in (first.get("field_mapping") or {}).items()
        if str(k).strip() and str(v).strip()
    }

    existing = await binding_model.filter(tenant_id=tenant_id).first()
    preserve = {
        "last_success_at": getattr(existing, "last_success_at", None) if existing else None,
        "last_attempt_at": getattr(existing, "last_attempt_at", None) if existing else None,
        "last_error": getattr(existing, "last_error", None) if existing else None,
    }
    push_preserve = {}
    if existing:
        for key in (
            "push_connection_code",
            "push_save_api_uuid",
            "push_sync_mode",
            "push_schedule_interval_minutes",
            "push_last_success_at",
            "push_last_attempt_at",
            "push_last_error",
            "push_targets",
            "trigger_actions",
        ):
            if hasattr(existing, key):
                push_preserve[key] = getattr(existing, key)
    await binding_model.filter(tenant_id=tenant_id).delete()
    return await binding_model.create(
        tenant_id=tenant_id,
        sources=normalized,
        source_type=source_type,
        api_uuid=api_uuid,
        dataset_uuid=dataset_uuid,
        field_mapping=field_mapping,
        match_key_field=match_key_field,
        sync_mode=mode,
        sync_direction=direction,
        schedule_interval_minutes=interval,
        schedule_window_start=window_start,
        schedule_window_end=window_end,
        **preserve,
        **push_preserve,
    )


def sources_from_upsert_body(body: Any) -> List[Dict[str, Any]]:
    raw = getattr(body, "sources", None)
    if not raw:
        raise ValidationError("请配置同步来源")
    items: List[Any] = []
    for item in raw:
        if hasattr(item, "model_dump"):
            items.append(item.model_dump(mode="json"))
        elif isinstance(item, dict):
            items.append(item)
    return normalize_sources_json(items)


async def resolve_sync_sources(
    binding_model: Type[TBinding],
    tenant_id: int,
    request: Optional[Any],
    *,
    default_match_key: str,
) -> tuple[List[Dict[str, Any]], str, Optional[Any]]:
    binding = await binding_model.filter(tenant_id=tenant_id).first()
    sources = resolve_sources_from_request(binding, request)
    match_key = (
        (getattr(request, "match_key_field", None) or (binding.match_key_field if binding else None) or default_match_key)
        .strip()
        or default_match_key
    )
    validate_sources_for_match_key(sources, match_key)
    return sources, match_key, binding


def resolve_incremental_since(
    binding: Optional[Any],
    *,
    sync_mode: str,
    request_incremental: Optional[bool] = None,
) -> Optional[datetime]:
    """手动更新 / 定时增量，或请求显式 incremental=True 时，用 last_success_at 作为水位。"""
    if request_incremental is True:
        return getattr(binding, "last_success_at", None) if binding else None
    if request_incremental is False:
        return None
    if is_incremental_sync_mode(sync_mode) and binding is not None:
        return getattr(binding, "last_success_at", None)
    return None


async def fetch_sync_rows(
    tenant_id: int,
    *,
    source_type: str,
    api_uuid: Optional[str],
    dataset_uuid: Optional[str],
    since: Optional[datetime] = None,
    active_only: bool = True,
    request_body: Optional[Dict[str, Any]] = None,
    request_params: Optional[Dict[str, Any]] = None,
    batch_fill_path: Optional[str] = None,
    batch_fill_values: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    from core.services.data.sync_nested_expand import expand_nested_detail_rows

    if source_type == "api":
        if not api_uuid:
            raise ValidationError("数据接口同步须指定接口")
        # API 路径已在 normalize_api_body_to_rows 内摊平；再跑一遍保持幂等
        rows = await fetch_rows_from_api(
            tenant_id,
            api_uuid,
            since=since,
            active_only=active_only,
            request_body_override=request_body if isinstance(request_body, dict) else None,
            request_params_override=request_params if isinstance(request_params, dict) else None,
            batch_fill_path=str(batch_fill_path).strip() if batch_fill_path else None,
            batch_fill_values=batch_fill_values,
        )
        return expand_nested_detail_rows(rows)
    if source_type == "dataset":
        if not dataset_uuid:
            raise ValidationError("数据集同步须指定数据集")
        rows = await fetch_rows_from_dataset(tenant_id, dataset_uuid, since=since)
        return expand_nested_detail_rows(rows)
    raise ValidationError("来源类型须为 api 或 dataset")

def lookup_mapped_source_value(raw: Dict[str, Any], src_key: str) -> tuple[bool, Any]:
    """按源列取值：先精确键（含苍穹 material.number），再按点号嵌套对象。"""
    key = str(src_key or "")
    if not key:
        return False, None
    if key in raw:
        return True, raw[key]
    if "." not in key:
        return False, None
    current: Any = raw
    for part in key.split("."):
        if not isinstance(current, dict) or part not in current:
            return False, None
        current = current[part]
    return True, current


def _mapped_value_blank(value: Any) -> bool:
    if value is None:
        return True
    text = str(value).strip()
    return text == "" or text in {"-", "--"}


def map_sync_rows(
    raw_rows: List[Dict[str, Any]],
    field_mapping: Dict[str, str],
    *,
    empty_fallbacks: Optional[Dict[str, List[str]]] = None,
) -> List[Dict[str, Any]]:
    mapped_rows: List[Dict[str, Any]] = []
    for raw in raw_rows:
        if not isinstance(raw, dict):
            continue
        mapped: Dict[str, Any] = {}
        for src_key, target_key in field_mapping.items():
            if not str(src_key).strip() or not str(target_key).strip():
                continue
            found, value = lookup_mapped_source_value(raw, src_key)
            if not found:
                continue
            mapped[str(target_key).strip()] = value
        for target_key, source_keys in (empty_fallbacks or {}).items():
            target = str(target_key).strip()
            if not target:
                continue
            current = mapped.get(target)
            needs_fallback = _mapped_value_blank(current)
            if not needs_fallback and target == "quantity":
                try:
                    needs_fallback = float(str(current).strip()) == 0.0
                except (TypeError, ValueError):
                    needs_fallback = True
            if not needs_fallback:
                continue
            for src_key in source_keys:
                found, value = lookup_mapped_source_value(raw, str(src_key))
                if found and not _mapped_value_blank(value):
                    mapped[target] = value
                    break
        if mapped:
            mapped_rows.append(mapped)
    return mapped_rows


SYNC_CUSTOM_FIELD_TARGET_PREFIX = "custom:"


def is_sync_custom_field_target(target_key: str) -> bool:
    return str(target_key or "").startswith(SYNC_CUSTOM_FIELD_TARGET_PREFIX)


def sync_custom_field_code_from_target(target_key: str) -> str:
    return str(target_key)[len(SYNC_CUSTOM_FIELD_TARGET_PREFIX) :]


def cell_str(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def sync_values_equal(left: Any, right: Any) -> bool:
    """同步写入比较：空串/None、Decimal、布尔按业务等价判断。"""
    if left is right:
        return True
    if left is None and right is None:
        return True
    # 两侧皆为 bool（或可安全解析的 0/1/true/false）才比布尔；None 与 False 不等价
    if isinstance(left, bool) and isinstance(right, bool):
        return left == right
    if isinstance(left, bool) or isinstance(right, bool):
        def _as_optional_bool(value: Any) -> Optional[bool]:
            if value is None:
                return None
            if isinstance(value, bool):
                return value
            text = str(value).strip().lower()
            if not text:
                return None
            if text in {"1", "true", "yes", "y", "是", "启用", "a", "on"}:
                return True
            if text in {"0", "false", "no", "n", "否", "禁用", "b", "off"}:
                return False
            return None

        left_b = _as_optional_bool(left)
        right_b = _as_optional_bool(right)
        if left_b is None or right_b is None:
            return False
        return left_b == right_b
    from decimal import Decimal, InvalidOperation

    if isinstance(left, Decimal) or isinstance(right, Decimal):
        try:
            if left is None or right is None:
                return (left is None or str(left).strip() == "") and (
                    right is None or str(right).strip() == ""
                )
            return Decimal(str(left)) == Decimal(str(right))
        except (InvalidOperation, ValueError, TypeError):
            return False
    left_text = "" if left is None else str(left).strip()
    right_text = "" if right is None else str(right).strip()
    return left_text == right_text


def list_changed_sync_fields(record: Any, proposed: Dict[str, Any]) -> List[str]:
    """返回 proposed 相对 record 有业务差异的字段名（仅 mapped/proposed 键）。"""
    changed: List[str] = []
    for field_name, new_value in (proposed or {}).items():
        current = getattr(record, field_name, None)
        if not sync_values_equal(current, new_value):
            changed.append(str(field_name))
    return changed


def record_fields_unchanged(record: Any, proposed: Dict[str, Any]) -> bool:
    """proposed 中每个字段与 record 当前值均等价时返回 True（用于跳过无变更更新）。"""
    return not list_changed_sync_fields(record, proposed)


def collect_mapped_scalar_proposed(
    mapped_row: Dict[str, Any],
    *,
    string_fields: frozenset[str] = frozenset(),
    bool_fields: frozenset[str] = frozenset(),
    decimal_fields: frozenset[str] = frozenset(),
    int_fields: frozenset[str] = frozenset(),
    always: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    入站同步变更比对真源：只收录 mapped_row 出现的可写标量 + always。

    未映射字段不进 proposed，避免误清空或「看起来没变」却漏更新。
    """
    proposed: Dict[str, Any] = dict(always or {})
    row = expand_legacy_partner_settlement_mapped_row(mapped_row)
    for field_name in string_fields:
        if field_name not in row:
            continue
        proposed[field_name] = cell_str(row.get(field_name)) or None
    for field_name in bool_fields:
        if field_name not in row:
            continue
        coerced = cell_optional_bool(row.get(field_name))
        if coerced is not None:
            proposed[field_name] = coerced
    for field_name in decimal_fields:
        if field_name not in row:
            continue
        coerced = cell_optional_decimal(row.get(field_name))
        if coerced is not None:
            proposed[field_name] = coerced
    for field_name in int_fields:
        if field_name not in row:
            continue
        coerced = cell_optional_int(row.get(field_name))
        if coerced is not None:
            proposed[field_name] = coerced
    return proposed


def sync_record_needs_update(
    record: Any,
    proposed: Dict[str, Any],
    *,
    force: bool = False,
) -> bool:
    """强制重写，或 proposed 相对 record 任一字段有变更时需要更新。"""
    if force:
        return True
    if not proposed:
        return False
    return not record_fields_unchanged(record, proposed)


def apply_proposed_fields_to_record(record: Any, proposed: Dict[str, Any]) -> List[str]:
    """把 proposed 写到 record；返回实际发生变更的字段名。"""
    touched: List[str] = []
    for field_name, value in (proposed or {}).items():
        if not hasattr(record, field_name):
            continue
        current = getattr(record, field_name, None)
        if sync_values_equal(current, value):
            continue
        setattr(record, field_name, value)
        touched.append(str(field_name))
    return touched


def cell_optional_bool(value: Any) -> Optional[bool]:
    """解析同步源布尔；空值表示未映射不改写。"""
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if not text:
        return None
    if text in {"1", "true", "yes", "y", "是", "启用", "a", "on"}:
        return True
    if text in {"0", "false", "no", "n", "否", "禁用", "b", "off"}:
        return False
    raise ValidationError(f"无法解析布尔值：{value}")


def cell_optional_decimal(value: Any):
    if value is None or str(value).strip() == "":
        return None
    from decimal import Decimal, InvalidOperation

    try:
        return Decimal(str(value).strip())
    except (InvalidOperation, ValueError) as exc:
        raise ValidationError(f"无法解析数值：{value}") from exc


def cell_optional_int(value: Any) -> Optional[int]:
    if value is None or str(value).strip() == "":
        return None
    try:
        return int(str(value).strip())
    except ValueError as exc:
        raise ValidationError(f"无法解析整数：{value}") from exc


async def load_custom_fields_by_code(tenant_id: int, record_table: str) -> Dict[str, Any]:
    from core.services.business.custom_field_service import CustomFieldService

    fields = await CustomFieldService.get_fields_by_table(
        tenant_id=tenant_id,
        table_name=record_table,
        is_active=True,
    )
    return {str(field.code): field for field in fields}


async def apply_mapped_custom_field_values(
    *,
    tenant_id: int,
    record_table: str,
    record_id: int,
    mapped_row: Dict[str, Any],
    fields_by_code: Dict[str, Any],
) -> None:
    """将映射行中 custom:{code} 写入自定义字段值。"""
    from core.services.business.custom_field_service import CustomFieldService

    for target_key, raw_value in mapped_row.items():
        if not is_sync_custom_field_target(target_key):
            continue
        code = sync_custom_field_code_from_target(target_key)
        field = fields_by_code.get(code)
        if field is None:
            continue
        await CustomFieldService.set_field_value(
            tenant_id=tenant_id,
            field_uuid=field.uuid,
            record_table=record_table,
            record_id=record_id,
            value=raw_value,
        )


def expand_legacy_partner_settlement_mapped_row(mapped_row: Dict[str, Any]) -> Dict[str, Any]:
    """
    旧映射键 settlement_method_code → default_payment_method_code / settlement_terms_code。
    已出现的新字段优先；不把旧键再写库（列已 DROP）。
    """
    from apps.master_data.config.partner_settlement_codes import split_legacy_settlement_method_code

    row = dict(mapped_row)
    if "settlement_method_code" not in row:
        return row
    legacy = cell_str(row.pop("settlement_method_code"))
    payment, terms = split_legacy_settlement_method_code(legacy or None)
    if payment and "default_payment_method_code" not in row:
        row["default_payment_method_code"] = payment
    if terms and "settlement_terms_code" not in row:
        row["settlement_terms_code"] = terms
    return row


def apply_mapped_scalar_fields(
    record: Any,
    mapped_row: Dict[str, Any],
    *,
    string_fields: frozenset[str] = frozenset(),
    bool_fields: frozenset[str] = frozenset(),
    decimal_fields: frozenset[str] = frozenset(),
    int_fields: frozenset[str] = frozenset(),
) -> List[str]:
    """
    将映射行中的额外标量写入模型实例，返回实际改动的字段名列表。
    仅处理 mapped_row 中出现的键；空字符串对可空字符列写 None。
    """
    mapped_row = expand_legacy_partner_settlement_mapped_row(mapped_row)
    touched: List[str] = []
    for field_name in string_fields:
        if field_name not in mapped_row:
            continue
        text = cell_str(mapped_row.get(field_name))
        setattr(record, field_name, text or None)
        touched.append(field_name)
    for field_name in bool_fields:
        if field_name not in mapped_row:
            continue
        coerced = cell_optional_bool(mapped_row.get(field_name))
        if coerced is None:
            continue
        setattr(record, field_name, coerced)
        touched.append(field_name)
    for field_name in decimal_fields:
        if field_name not in mapped_row:
            continue
        coerced = cell_optional_decimal(mapped_row.get(field_name))
        if coerced is None:
            continue
        setattr(record, field_name, coerced)
        touched.append(field_name)
    for field_name in int_fields:
        if field_name not in mapped_row:
            continue
        coerced = cell_optional_int(mapped_row.get(field_name))
        if coerced is None:
            continue
        setattr(record, field_name, coerced)
        touched.append(field_name)
    return touched


async def apply_sync_extras_after_write(
    *,
    tenant_id: int,
    record: Any,
    mapped_row: Dict[str, Any],
    record_table: str,
    fields_by_code: Dict[str, Any],
    string_fields: frozenset[str] = frozenset(),
    bool_fields: frozenset[str] = frozenset(),
    decimal_fields: frozenset[str] = frozenset(),
    int_fields: frozenset[str] = frozenset(),
) -> None:
    """写入额外系统字段并落自定义字段。"""
    mapped_row = expand_legacy_partner_settlement_mapped_row(mapped_row)
    touched = apply_mapped_scalar_fields(
        record,
        mapped_row,
        string_fields=string_fields,
        bool_fields=bool_fields,
        decimal_fields=decimal_fields,
        int_fields=int_fields,
    )
    if touched:
        await record.save(update_fields=[*touched, "updated_at"])
    if fields_by_code:
        await apply_mapped_custom_field_values(
            tenant_id=tenant_id,
            record_table=record_table,
            record_id=int(record.id),
            mapped_row=mapped_row,
            fields_by_code=fields_by_code,
        )


def is_kingdee_approved_active_master_row(row: Dict[str, Any]) -> bool:
    """
    金蝶客商行是否应写入本地。

    - FForbidStatus：A=未禁用，B=已禁用
    - FDocumentStatus：C=已审核（其余为暂存/创建/审核中等）
    源行无这两列时不拦截（非金蝶源或未选状态字段）。
    """
    forbid = cell_str(row.get("FForbidStatus")).upper()
    document = cell_str(row.get("FDocumentStatus")).upper()
    if forbid and forbid != "A":
        return False
    if document and document != "C":
        return False
    return True


def filter_kingdee_approved_active_master_rows(
    rows: List[Dict[str, Any]],
) -> tuple[List[Dict[str, Any]], int]:
    """过滤无效客商，返回 (保留行, 跳过数)。"""
    kept: List[Dict[str, Any]] = []
    skipped = 0
    for row in rows:
        if not isinstance(row, dict):
            skipped += 1
            continue
        if is_kingdee_approved_active_master_row(row):
            kept.append(row)
        else:
            skipped += 1
    return kept, skipped


async def mark_external_sync_record(record: Any) -> None:
    """写入 external_sync_at（外部同步真源标记）。"""
    sync_at = resolve_business_datetime()
    record.external_sync_at = sync_at
    await record.save(update_fields=["external_sync_at", "updated_at"])


async def mark_binding_attempt(binding: Any) -> None:
    binding.last_attempt_at = resolve_business_datetime()
    await binding.save(update_fields=["last_attempt_at", "updated_at"])


async def mark_binding_success(binding: Any) -> None:
    now = resolve_business_datetime()
    binding.last_attempt_at = now
    binding.last_success_at = now
    binding.last_error = None
    await binding.save(
        update_fields=["last_attempt_at", "last_success_at", "last_error", "updated_at"]
    )


async def mark_binding_failure(binding: Any, error: str) -> None:
    binding.last_attempt_at = resolve_business_datetime()
    binding.last_error = (error or "")[:2000]
    await binding.save(update_fields=["last_attempt_at", "last_error", "updated_at"])


async def mark_binding_partial_success(binding: Any, error: str) -> None:
    """部分成功：同时存在成功与失败行时调用；只更新尝试时间与错误，保留 last_success_at 游标。"""
    binding.last_attempt_at = resolve_business_datetime()
    binding.last_error = (error or "")[:2000]
    await binding.save(update_fields=["last_attempt_at", "last_error", "updated_at"])


def attach_sync_fetch_meta(
    result: Any, *, fetched: int, since: Optional[datetime], truncated: bool = False
) -> Any:
    """补齐本轮拉取条数、全量/增量标记与截断标记，供进度展示。"""
    result.fetched = int(fetched or 0)
    result.mode = "incremental" if since is not None else "full"
    if hasattr(result, "truncated"):
        result.truncated = bool(truncated)
    return result


async def run_inbound_sync_with_run_log(
    *,
    tenant_id: int,
    entity_type: str,
    binding: Any,
    run: Callable[[], Awaitable[Any]],
) -> Any:
    """执行一次入站同步并在结束时写入 core_sync_run_logs（成功/失败均记录）。"""
    started_at = resolve_business_datetime()
    try:
        result = await run()
        await record_sync_run_log(
            tenant_id=tenant_id,
            binding=binding,
            entity_type=entity_type,
            result=result,
            started_at=started_at,
            truncated=False,
        )
        return result
    except ValidationError:
        raise
    except Exception as exc:
        await record_sync_run_log(
            tenant_id=tenant_id,
            binding=binding,
            entity_type=entity_type,
            result=None,
            started_at=started_at,
            error=str(exc),
        )
        raise


async def record_sync_run_log(
    *,
    tenant_id: int,
    binding: Any,
    entity_type: str,
    result: Any,
    started_at: Any,
    error: Optional[str] = None,
    truncated: Optional[bool] = None,
    fetched: Optional[int] = None,
    mode: Optional[str] = None,
) -> None:
    """追加一条同步运行日志（只增不改）。"""
    from core.models.sync_run_log import SyncRunLog

    now = resolve_business_datetime()

    if result is not None:
        created = int(getattr(result, "created", 0) or 0)
        updated = int(getattr(result, "updated", 0) or 0)
        failed = int(getattr(result, "failed", 0) or 0)
        skipped = int(getattr(result, "skipped", 0) or 0)
        errors = getattr(result, "errors", None) or []
        error_summary = "; ".join(str(e) for e in errors[:5]) if errors else None
    else:
        created = updated = failed = skipped = 0
        error_summary = None

    if fetched is None:
        fetched = int(getattr(result, "fetched", 0) or 0) if result is not None else 0
    else:
        fetched = int(fetched or 0)
    if mode is None:
        mode = getattr(result, "mode", "full") or "full" if result is not None else "full"
    else:
        mode = mode or "full"
    mode = str(mode)[:20]
    if truncated is None:
        truncated = bool(getattr(result, "truncated", False)) if result is not None else False
    else:
        truncated = bool(truncated)

    if result is None:
        status = "failed"
    elif failed and not (created or updated):
        status = "failed"
    elif failed or truncated:
        status = "partial"
    else:
        status = "success"

    if error and not error_summary:
        error_summary = error[:2000]

    duration_ms = 0
    if started_at is not None:
        try:
            delta = now - started_at
            duration_ms = int(delta.total_seconds() * 1000)
        except Exception:
            pass

    try:
        await SyncRunLog.create(
            tenant_id=tenant_id,
            binding_id=getattr(binding, "id", None) if binding else None,
            entity_type=entity_type,
            mode=mode,
            status=status,
            created=created,
            updated=updated,
            skipped=skipped,
            failed=failed,
            fetched=fetched,
            truncated=truncated,
            duration_ms=duration_ms,
            error_summary=error_summary,
            started_at=started_at,
            finished_at=now,
            trigger_kind=current_sync_trigger_kind(),
        )
    except Exception as exc:
        logger.error(
            "记录同步运行日志失败 tenant_id=%s entity_type=%s：%s",
            tenant_id,
            entity_type,
            exc,
            exc_info=True,
        )
