"""仓库库位关系同步：苍穹 bd_warelocareference → 本地库位 warehouse_id。"""
from __future__ import annotations

import copy
from collections import defaultdict
from typing import Any, Dict, List, Optional, Set, Tuple

from infra.exceptions.exceptions import ValidationError
from infra.models.user import User

from apps.master_data.models.master_data_sync_binding import WarehouseLocationRefSyncBinding
from apps.master_data.models.warehouse import StorageLocation, Warehouse
from apps.master_data.schemas.master_data_sync import (
    MasterDataSyncBindingOut,
    MasterDataSyncBindingUpsert,
    MasterDataSyncFromSourceOut,
    MasterDataSyncFromSourceRequest,
)
from apps.master_data.schemas.warehouse_schemas import StorageLocationCreate, StorageLocationUpdate
from apps.master_data.services.warehouse_service import WarehouseService
from apps.kuaiconnect.services.inbound_sync.master_data_sync_common import (
    attach_sync_fetch_meta,
    cell_str,
    mark_binding_failure,
    mark_binding_success,
    mark_external_sync_record,
    normalize_schedule_interval,
    normalize_sync_mode,
    resolve_incremental_since,
    resolve_sync_sources,
    serialize_binding_row,
    sources_from_upsert_body,
    upsert_sync_binding,
)
from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import fetch_mapped_rows_from_sources


def _coerce_is_default_loc(raw: object) -> bool:
    if isinstance(raw, bool):
        return raw
    if raw is None:
        return False
    val = cell_str(raw).upper()
    return val in ("1", "TRUE", "Y", "YES", "T")


async def _inject_warehouse_batch_fill_sources(
    tenant_id: int,
    sources: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """未配置批量填入时，按本地仓库编码分批调用 data.warehouse_number。"""
    out = copy.deepcopy(sources)
    wh_rows = await Warehouse.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
    ).values_list("code", flat=True)
    codes = [str(code).strip() for code in wh_rows if str(code).strip()]
    if not codes:
        raise ValidationError("本地尚无仓库编码，请先同步仓库后再同步库位关系")
    for src in out:
        if str(src.get("kind") or "").strip() != "api":
            continue
        existing = src.get("batch_fill_values")
        if isinstance(existing, list) and [str(v).strip() for v in existing if str(v).strip()]:
            continue
        if str(src.get("batch_fill_path") or "").strip():
            continue
        src["batch_fill_path"] = "data.warehouse_number"
        src["batch_fill_values"] = codes
    return out


def _warehouse_codes_per_source_location(rows: List[Dict[str, Any]], match_key: str) -> Dict[str, Set[str]]:
    out: Dict[str, Set[str]] = defaultdict(set)
    for row in rows:
        loc_code = cell_str(
            row.get("location_code")
            if match_key == "location_code"
            else row.get(match_key) or row.get("location_code")
        )
        wh_code = cell_str(row.get("warehouse_code"))
        if not loc_code or not wh_code:
            continue
        out[loc_code.strip().upper()].add(wh_code.strip().upper())
    return out


def _resolve_local_storage_location_code(
    source_location_code: str,
    warehouse_code: str,
    *,
    multi_warehouse_source_locations: Set[str],
) -> str:
    """
    同一苍穹库位编码挂多仓（如「无货架」）时，本地编码按 仓库_库位 区分；
    一仓一码的库位仍用原编码。
    """
    loc = source_location_code.strip().upper()
    wh = warehouse_code.strip().upper()
    if loc not in multi_warehouse_source_locations:
        return loc
    composite = f"{wh}_{loc}"
    if len(composite) <= 50:
        return composite
    budget = 50 - len(wh) - 1
    if budget < 1:
        return wh[:50]
    return f"{wh}_{loc[:budget]}"


def _pick_warehouse_row(group_rows: List[Dict[str, Any]]) -> Tuple[Dict[str, Any], int]:
    """同一库位多行：优先 isdefaultloc，否则第一条；返回选中行与忽略条数。"""
    default_rows = [row for row in group_rows if _coerce_is_default_loc(row.get("is_default_loc"))]
    if default_rows:
        winner = default_rows[0]
        ignored = len(group_rows) - 1
        return winner, ignored
    return group_rows[0], len(group_rows) - 1


class WarehouseLocationRefSyncService:
    MATCH_KEY = "location_code"

    def serialize_binding(
        self, row: Optional[WarehouseLocationRefSyncBinding]
    ) -> MasterDataSyncBindingOut:
        data = serialize_binding_row(row, default_match_key=self.MATCH_KEY)
        return MasterDataSyncBindingOut(**data)

    async def upsert_binding(
        self,
        tenant_id: int,
        body: MasterDataSyncBindingUpsert,
    ) -> MasterDataSyncBindingOut:
        if body.sources is not None and len(body.sources) == 0:
            await WarehouseLocationRefSyncBinding.filter(tenant_id=tenant_id).delete()
            return MasterDataSyncBindingOut()
        sources = sources_from_upsert_body(body)
        match_key = (body.match_key_field or self.MATCH_KEY).strip() or self.MATCH_KEY
        sync_mode = normalize_sync_mode(body.sync_mode)
        interval = normalize_schedule_interval(body.schedule_interval_minutes)
        row = await upsert_sync_binding(
            WarehouseLocationRefSyncBinding,
            tenant_id,
            sources=sources,
            match_key_field=match_key,
            sync_mode=sync_mode,
            schedule_interval_minutes=interval,
        )
        return self.serialize_binding(row)

    async def get_binding(self, tenant_id: int) -> MasterDataSyncBindingOut:
        row = await WarehouseLocationRefSyncBinding.filter(tenant_id=tenant_id).first()
        return self.serialize_binding(row)

    async def sync_from_source(
        self,
        tenant_id: int,
        current_user: User,
        request: Optional[MasterDataSyncFromSourceRequest] = None,
    ) -> MasterDataSyncFromSourceOut:
        req = request or MasterDataSyncFromSourceRequest()
        sources, match_key, binding = await resolve_sync_sources(
            WarehouseLocationRefSyncBinding,
            tenant_id,
            req,
            default_match_key=self.MATCH_KEY,
        )
        binding = binding or await WarehouseLocationRefSyncBinding.filter(tenant_id=tenant_id).first()
        sync_mode = normalize_sync_mode(
            req.sync_mode or (binding.sync_mode if binding else None)
        )
        interval = normalize_schedule_interval(
            req.schedule_interval_minutes
            if req.schedule_interval_minutes is not None
            else (binding.schedule_interval_minutes if binding else None)
        )
        if req.save_binding:
            await self.upsert_binding(
                tenant_id,
                MasterDataSyncBindingUpsert(
                    sources=req.sources,
                    match_key_field=match_key,
                    sync_mode=sync_mode,
                    schedule_interval_minutes=interval,
                ),
            )
            binding = await WarehouseLocationRefSyncBinding.filter(tenant_id=tenant_id).first()
        since = resolve_incremental_since(
            binding,
            sync_mode=sync_mode,
            request_incremental=req.incremental,
        )
        try:
            sources = await _inject_warehouse_batch_fill_sources(tenant_id, sources)
            rows, source_errors, fetched = await fetch_mapped_rows_from_sources(
                tenant_id,
                sources,
                since=since,
                active_only=req.active_only,
            )
            result = await self._apply_location_warehouse_refs(
                tenant_id, current_user, rows, match_key
            )
            if source_errors:
                result.errors = (source_errors + list(result.errors))[:20]
            attach_sync_fetch_meta(result, fetched=fetched, since=since, truncated=False)
            if binding:
                if result.failed and not (result.created or result.updated):
                    await mark_binding_failure(
                        binding, "; ".join(result.errors) or "仓库库位关系同步失败"
                    )
                else:
                    await mark_binding_success(binding)
            return result
        except Exception as exc:
            if binding:
                await mark_binding_failure(binding, str(exc))
            raise

    async def _apply_location_warehouse_refs(
        self,
        tenant_id: int,
        current_user: User,
        rows: List[Dict[str, Any]],
        match_key: str,
    ) -> MasterDataSyncFromSourceOut:
        created = 0
        updated = 0
        skipped = 0
        failed = 0
        errors: List[str] = []

        loc_to_whs = _warehouse_codes_per_source_location(rows, match_key)
        multi_wh_locs = {loc for loc, whs in loc_to_whs.items() if len(whs) > 1}

        grouped: Dict[Tuple[str, str], List[Dict[str, Any]]] = defaultdict(list)
        for row in rows:
            loc_code = cell_str(
                row.get("location_code")
                if match_key == "location_code"
                else row.get(match_key) or row.get("location_code")
            )
            wh_code = cell_str(row.get("warehouse_code"))
            if not loc_code:
                skipped += 1
                errors.append("存在缺少库位编码的关系行，已跳过")
                continue
            if not wh_code:
                skipped += 1
                errors.append(f"库位 {loc_code} 缺少仓库编码，已跳过")
                continue
            loc_key = loc_code.strip().upper()
            wh_key = wh_code.strip().upper()
            grouped[(loc_key, wh_key)].append(row)

        for (source_loc_code, wh_key), group_rows in grouped.items():
            winner, ignored = _pick_warehouse_row(group_rows)
            if ignored > 0:
                skipped += ignored
                errors.append(
                    f"库位 {source_loc_code} / 仓库 {wh_key}：重复关系已忽略（共 {ignored} 条）"
                )
            wh_code = cell_str(winner.get("warehouse_code"))
            loc_name = cell_str(winner.get("location_name"))
            local_code = _resolve_local_storage_location_code(
                source_loc_code,
                wh_key,
                multi_warehouse_source_locations=multi_wh_locs,
            )
            if not loc_name:
                failed += 1
                errors.append(
                    f"库位 {source_loc_code}（本地 {local_code}）缺少名称（请映射 location_name），无法创建"
                )
                continue
            try:
                warehouse = await Warehouse.filter(
                    tenant_id=tenant_id,
                    code=wh_key,
                    deleted_at__isnull=True,
                ).first()
                if not warehouse:
                    failed += 1
                    errors.append(f"仓库 {wh_code} 不存在，请先同步仓库")
                    continue
                location = await StorageLocation.filter(
                    tenant_id=tenant_id,
                    code=local_code,
                    deleted_at__isnull=True,
                ).first()
                if not location:
                    create_data = StorageLocationCreate(
                        code=local_code,
                        source_location_code=source_loc_code,
                        name=loc_name,
                        warehouse_id=warehouse.id,
                        storage_area_id=None,
                        is_active=True,
                    )
                    created_loc = await WarehouseService.create_storage_location(
                        tenant_id, create_data, current_user=current_user
                    )
                    location = await StorageLocation.filter(
                        tenant_id=tenant_id,
                        uuid=created_loc.uuid,
                        deleted_at__isnull=True,
                    ).first()
                    if location:
                        await mark_external_sync_record(location)
                    created += 1
                    continue
                update_fields: Dict[str, Any] = {}
                if location.warehouse_id != warehouse.id:
                    update_fields["warehouse_id"] = warehouse.id
                if loc_name and loc_name != location.name:
                    update_fields["name"] = loc_name
                if source_loc_code and source_loc_code != (
                    str(location.source_location_code or "").strip().upper()
                ):
                    update_fields["source_location_code"] = source_loc_code
                if not update_fields:
                    skipped += 1
                    continue
                await WarehouseService.update_storage_location(
                    tenant_id,
                    location.uuid,
                    StorageLocationUpdate(**update_fields),
                    current_user=current_user,
                )
                await location.refresh_from_db()
                await mark_external_sync_record(location)
                updated += 1
            except ValidationError as exc:
                failed += 1
                errors.append(f"库位 {source_loc_code}（本地 {local_code}）：{exc}")
            except Exception as exc:
                failed += 1
                errors.append(f"库位 {source_loc_code}（本地 {local_code}）：{exc}")

        return MasterDataSyncFromSourceOut(
            created=created,
            updated=updated,
            skipped=skipped,
            failed=failed,
            errors=errors[:20],
        )
