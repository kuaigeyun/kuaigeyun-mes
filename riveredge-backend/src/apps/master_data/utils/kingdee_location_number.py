"""金蝶分录 location_number 与本地库位编码解析。"""
from __future__ import annotations

from typing import Optional

from apps.master_data.models.warehouse import StorageLocation


def kingdee_location_number_from_storage_location(loc: StorageLocation) -> str:
    ext = str(getattr(loc, "source_location_code", None) or "").strip()
    if ext:
        return ext
    return str(loc.code or "").strip()


async def resolve_kingdee_location_number(
    tenant_id: int,
    *,
    location_id: Optional[int] = None,
    location_code: Optional[str] = None,
) -> str:
    if location_id is not None:
        try:
            lid = int(location_id)
        except (TypeError, ValueError):
            lid = 0
        if lid > 0:
            loc = await StorageLocation.filter(
                tenant_id=tenant_id,
                id=lid,
                deleted_at__isnull=True,
            ).first()
            if loc:
                return kingdee_location_number_from_storage_location(loc)
    return str(location_code or "").strip()
