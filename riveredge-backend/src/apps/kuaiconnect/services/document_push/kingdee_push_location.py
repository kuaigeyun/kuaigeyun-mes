"""金蝶推送：分录 location_number 解析（优先苍穹 source_location_code）。"""
from __future__ import annotations

from typing import Any, Dict, Mapping, Optional, Sequence

from apps.master_data.models.warehouse import StorageLocation
from apps.master_data.utils.kingdee_location_number import (
    kingdee_location_number_from_storage_location,
    resolve_kingdee_location_number,
)


async def build_kingdee_location_number_by_item_id(
    tenant_id: int,
    items: Sequence[Any],
    config: Optional[Mapping[str, Any]] = None,
) -> Dict[int, str]:
    """按明细 id 批量解析金蝶 location_number（一次查库）。"""
    cfg = config or {}
    default_loc = str(cfg.get("location_number") or cfg.get("location_code") or "").strip()

    location_ids: list[int] = []
    for item in items:
        lid = getattr(item, "location_id", None)
        if lid is None:
            continue
        try:
            parsed = int(lid)
        except (TypeError, ValueError):
            continue
        if parsed > 0:
            location_ids.append(parsed)

    loc_by_id: Dict[int, StorageLocation] = {}
    if location_ids:
        rows = await StorageLocation.filter(
            tenant_id=tenant_id,
            id__in=list(set(location_ids)),
            deleted_at__isnull=True,
        ).all()
        loc_by_id = {int(row.id): row for row in rows}

    result: Dict[int, str] = {}
    for item in items:
        try:
            item_id = int(getattr(item, "id", 0) or 0)
        except (TypeError, ValueError):
            continue
        if item_id <= 0:
            continue

        loc_num = ""
        lid = getattr(item, "location_id", None)
        if lid is not None:
            try:
                parsed_lid = int(lid)
            except (TypeError, ValueError):
                parsed_lid = 0
            if parsed_lid > 0 and parsed_lid in loc_by_id:
                loc_num = kingdee_location_number_from_storage_location(loc_by_id[parsed_lid])

        if not loc_num:
            loc_num = str(getattr(item, "location_code", None) or default_loc or "").strip()
        if loc_num:
            result[item_id] = loc_num
    return result


def kingdee_location_number_for_item(
    item: Any,
    config: Mapping[str, Any],
    location_number_by_item_id: Optional[Dict[int, str]] = None,
) -> str:
    try:
        item_id = int(getattr(item, "id", 0) or 0)
    except (TypeError, ValueError):
        item_id = 0
    if location_number_by_item_id and item_id > 0:
        resolved = str(location_number_by_item_id.get(item_id) or "").strip()
        if resolved:
            return resolved
    return str(
        getattr(item, "location_code", None)
        or config.get("location_number")
        or config.get("location_code")
        or ""
    ).strip()


async def resolve_kingdee_location_number_for_push_item(
    tenant_id: int,
    item: Any,
    config: Optional[Mapping[str, Any]] = None,
) -> str:
    cfg = config or {}
    lid = getattr(item, "location_id", None)
    fallback = (
        getattr(item, "location_code", None)
        or cfg.get("location_number")
        or cfg.get("location_code")
    )
    return await resolve_kingdee_location_number(
        tenant_id,
        location_id=int(lid) if lid is not None else None,
        location_code=str(fallback) if fallback is not None else None,
    )
