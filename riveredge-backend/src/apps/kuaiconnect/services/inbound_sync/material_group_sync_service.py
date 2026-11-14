"""物料分组从数据接口/数据集独立同步。"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from infra.exceptions.exceptions import ValidationError
from infra.models.user import User

from apps.common.audit_actor import apply_create_audit, apply_update_audit
from apps.master_data.models.material import MaterialGroup
from apps.master_data.models.master_data_sync_binding import MaterialGroupSyncBinding
from apps.master_data.schemas.master_data_sync import (
    MasterDataSyncBindingOut,
    MasterDataSyncBindingUpsert,
    MasterDataSyncFromSourceOut,
    MasterDataSyncFromSourceRequest,
)
from apps.kuaiconnect.services.inbound_sync.master_data_sync_common import (
    apply_sync_extras_after_write,
    attach_sync_fetch_meta,
    cell_str,
    fetch_sync_rows,
    load_custom_fields_by_code,
    map_sync_rows,
    mark_binding_failure,
    mark_binding_success,
    normalize_schedule_interval,
    normalize_sync_mode,
    resolve_incremental_since,
    resolve_sync_sources,
    serialize_binding_row,
    sources_from_upsert_body,
    upsert_sync_binding,
    resolve_schedule_window_for_sync_request,
    resolve_upsert_schedule_from_body,
)
from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import fetch_mapped_rows_from_sources

MATERIAL_GROUP_CUSTOM_FIELD_TABLE = "master_data_material_groups"
MATERIAL_GROUP_SYNC_STRING_FIELDS = frozenset({"alias", "description"})
MATERIAL_GROUP_SYNC_BOOL_FIELDS = frozenset({"is_active"})

# 编码段分隔符：06.01 / 06-01 / 06/01 → 父级 06
_MATERIAL_GROUP_CODE_SEPARATORS = (".", "-", "/")


def infer_material_group_parent_code(code: str) -> Optional[str]:
    """按末段分隔推断父编码：06.01.02 → 06.01；无分隔则无父级。"""
    raw = str(code or "").strip()
    if not raw:
        return None
    for sep in _MATERIAL_GROUP_CODE_SEPARATORS:
        if sep not in raw:
            continue
        parts = [part.strip() for part in raw.split(sep)]
        if len(parts) < 2 or any(not part for part in parts):
            continue
        return sep.join(parts[:-1])
    return None


def material_group_code_depth(code: str) -> int:
    """编码层级深度（段数），用于父先于子写入。"""
    raw = str(code or "").strip()
    if not raw:
        return 0
    for sep in _MATERIAL_GROUP_CODE_SEPARATORS:
        if sep in raw:
            return len([part for part in raw.split(sep) if part.strip()])
    return 1


def apply_infer_parent_by_code(
    pending: List[tuple[str, str, Optional[str], Dict[str, Any]]],
) -> List[tuple[str, str, Optional[str], Dict[str, Any]]]:
    """
    开启智能归类后：用编码推断 parent_code，补齐缺失祖先占位行，并按深度排序。
    占位祖先名称暂用编码，后续若源端带回同编码行会更新名称。
    """
    by_code: Dict[str, tuple[str, str, Optional[str], Dict[str, Any]]] = {}
    for code, name, _parent_code, row in pending:
        by_code[code] = (code, name, infer_material_group_parent_code(code), row)

    for code in list(by_code.keys()):
        cursor = infer_material_group_parent_code(code)
        while cursor:
            if cursor not in by_code:
                by_code[cursor] = (
                    cursor,
                    cursor,
                    infer_material_group_parent_code(cursor),
                    {},
                )
            cursor = infer_material_group_parent_code(cursor)

    ordered = sorted(
        by_code.values(),
        key=lambda item: (material_group_code_depth(item[0]), item[0]),
    )
    return ordered


class MaterialGroupSyncService:
    MATCH_KEY = "code"

    def serialize_binding(self, row: Optional[MaterialGroupSyncBinding]) -> MasterDataSyncBindingOut:
        data = serialize_binding_row(row, default_match_key=self.MATCH_KEY)
        return MasterDataSyncBindingOut(**data)

    async def upsert_binding(
        self,
        tenant_id: int,
        body: MasterDataSyncBindingUpsert,
    ) -> MasterDataSyncBindingOut:
        if body.sources is not None and len(body.sources) == 0:
            await MaterialGroupSyncBinding.filter(tenant_id=tenant_id).delete()
            return MasterDataSyncBindingOut(match_key_field=self.MATCH_KEY)

        sources = sources_from_upsert_body(body)
        match_key = (body.match_key_field or self.MATCH_KEY).strip() or self.MATCH_KEY
        sync_mode = normalize_sync_mode(body.sync_mode)
        interval, w_start, w_end = await resolve_upsert_schedule_from_body(
            MaterialGroupSyncBinding, tenant_id, body
        )
        row = await upsert_sync_binding(
            MaterialGroupSyncBinding,
            tenant_id,
            sources=sources,
            match_key_field=match_key,
            sync_mode=sync_mode,
            schedule_interval_minutes=interval,
            schedule_window_start=w_start,
            schedule_window_end=w_end,
        )
        return self.serialize_binding(row)

    async def get_binding(self, tenant_id: int) -> MasterDataSyncBindingOut:
        row = await MaterialGroupSyncBinding.filter(tenant_id=tenant_id).first()
        return self.serialize_binding(row)

    async def has_binding(self, tenant_id: int) -> bool:
        row = await MaterialGroupSyncBinding.filter(tenant_id=tenant_id).first()
        from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import sources_from_row

        return bool(sources_from_row(row))

    async def sync_from_source(
        self,
        tenant_id: int,
        current_user: Optional[User],
        request: Optional[MasterDataSyncFromSourceRequest] = None,
    ) -> MasterDataSyncFromSourceOut:
        req = request or MasterDataSyncFromSourceRequest()
        sources, match_key, binding = await resolve_sync_sources(
            MaterialGroupSyncBinding,
            tenant_id,
            req,
            default_match_key=self.MATCH_KEY,
        )

        binding = binding or await MaterialGroupSyncBinding.filter(tenant_id=tenant_id).first()
        sync_mode = normalize_sync_mode(
            req.sync_mode or (binding.sync_mode if binding else None)
        )
        interval = normalize_schedule_interval(
            req.schedule_interval_minutes
            if req.schedule_interval_minutes is not None
            else (binding.schedule_interval_minutes if binding else None)
        )

        w_start, w_end = resolve_schedule_window_for_sync_request(req, binding)

        if req.save_binding:
            await self.upsert_binding(
                tenant_id,
                MasterDataSyncBindingUpsert(
                    sources=req.sources,
                    match_key_field=match_key,
                    sync_mode=sync_mode,
                    schedule_interval_minutes=interval,
                    schedule_window_start=w_start,
                    schedule_window_end=w_end,
                ),
            )
            binding = await MaterialGroupSyncBinding.filter(tenant_id=tenant_id).first()

        since = resolve_incremental_since(
            binding,
            sync_mode=sync_mode,
            request_incremental=req.incremental,
        )
        try:
            last_source_api_path = ""
            for src in sources:
                if str(src.get("kind") or "").strip() != "api":
                    continue
                api_uuid = str(src.get("api_uuid") or "").strip()
                if not api_uuid:
                    continue
                from core.models.api import API

                api_obj = await API.filter(
                    tenant_id=tenant_id, uuid=api_uuid, deleted_at__isnull=True
                ).first()
                if api_obj:
                    last_source_api_path = str(getattr(api_obj, "path", "") or "").lower()
                    break

            rows, source_errors, fetched = await fetch_mapped_rows_from_sources(
                tenant_id,
                sources,
                since=since,
                active_only=req.active_only,
            )
            result = await self._upsert_groups(
                tenant_id,
                current_user,
                rows,
                match_key,
                infer_parent_by_code=bool(req.infer_parent_by_code),
            )
            if source_errors:
                result.errors = (source_errors + list(result.errors))[:20]
            attach_sync_fetch_meta(result, fetched=fetched, since=since)
            if not fetched:
                path_norm = last_source_api_path.replace("\\", "/")
                if "/bd_materialgroup/batchquery" in path_norm:
                    zero_msg = (
                        "物料分组源端未返回任何行。"
                        "当前同步源是云苍穹 bd_materialgroup/batchQuery；"
                        "data 勿写 createorg_number，也勿保留空的 id/number 等勾选未填项；"
                        "请检查「苍穹查询物料分类/分组」接口 request_body，"
                        "或在连接器重新「加载常用接口」升级预置后重试。"
                    )
                elif "querygroupinfo" in path_norm:
                    zero_msg = (
                        "物料分组源端未返回任何行。"
                        "当前同步源是金蝶星空 QueryGroupInfo（分组信息查询）。"
                        "parameters 须为单个 JSON："
                        "FormId=BD_MATERIAL，GroupFieldKey=FMaterialGroup。"
                        "若仍用 UN_MaterialGroupStockGroup，常出现 IsSuccess 但 NeedReturnData=null；"
                        "请在连接器重新「加载常用接口」升级预置。"
                        "响应取 Result.NeedReturnData，字段映射 FNUMBER→编码、FNAME→名称。"
                    )
                elif "executebillquery" in path_norm or path_norm.endswith(".kdsvc"):
                    zero_msg = (
                        "物料分组源端未返回任何行。"
                        "当前同步源仍是金蝶星空 ExecuteBillQuery，应改为 QueryGroupInfo。"
                        "请在连接器重新「加载常用接口」升级为 UN_MaterialGroupStockGroup 分组信息查询；"
                        "勿用 BD_MATERIALGROUP（多数账套报对象不存在）。"
                        "若应从云苍穹同步，请改选「苍穹查询物料分类/分组」并重新映射。"
                    )
                else:
                    zero_msg = (
                        "物料分组源端未返回任何行。"
                        "请检查同步绑定的接口、连接器与请求体筛选条件；"
                        "苍穹应使用 bd_materialgroup/batchQuery（POST，默认空 data 分页）。"
                    )
                raise ValidationError(zero_msg)
            if result.created == 0 and result.updated == 0 and (result.skipped or result.failed):
                raise ValidationError(
                    "物料分组拉取后未能写入任何有效分组："
                    + ("；".join(result.errors) or "请检查字段映射是否包含编码与名称")
                )
            if binding:
                if result.failed and not (result.created or result.updated):
                    await mark_binding_failure(binding, "; ".join(result.errors) or "物料分组同步失败")
                else:
                    await mark_binding_success(binding)
            return result
        except Exception as exc:
            if binding:
                await mark_binding_failure(binding, str(exc))
            raise

    async def _upsert_groups(
        self,
        tenant_id: int,
        current_user: Optional[User],
        rows: List[Dict[str, Any]],
        match_key: str,
        *,
        infer_parent_by_code: bool = False,
    ) -> MasterDataSyncFromSourceOut:
        created = 0
        updated = 0
        skipped = 0
        failed = 0
        errors: List[str] = []

        pending: List[tuple[str, str, Optional[str], Dict[str, Any]]] = []
        seen_codes: set[str] = set()
        for row in rows:
            # QueryGroupInfo NeedReturnData 常见 FNUMBER/FNAME；映射后多为 code/name
            code = cell_str(
                row.get(match_key)
                or row.get("code")
                or row.get("number")
                or row.get("FNUMBER")
                or row.get("FNumber")
                or row.get("fnumber")
            )
            name = cell_str(
                row.get("name")
                or row.get("FNAME")
                or row.get("FName")
                or row.get("fname")
            )
            parent_code = (
                cell_str(
                    row.get("parent_code")
                    or row.get("parent_parent_number")
                    or row.get("parent_number")
                    or row.get("parentid_number")
                    or row.get("parent.number")
                    or row.get("FPARENTID")
                    or row.get("FParentId")
                    or row.get("fparentid")
                )
                or None
            )
            if not code:
                skipped += 1
                continue
            if code in seen_codes:
                skipped += 1
                continue
            if not name:
                skipped += 1
                errors.append(f"物料分组 {code} 缺少名称，已跳过")
                continue
            seen_codes.add(code)
            pending.append((code, name, parent_code, row))

        if infer_parent_by_code and pending:
            pending = apply_infer_parent_by_code(pending)

        if not pending:
            return MasterDataSyncFromSourceOut(
                created=created,
                updated=updated,
                skipped=skipped,
                failed=failed,
                errors=errors[:20],
            )

        codes = [item[0] for item in pending]
        existing_rows = await MaterialGroup.filter(
            tenant_id=tenant_id,
            code__in=codes,
            deleted_at__isnull=True,
        ).all()
        existing_by_code = {item.code: item for item in existing_rows}

        parent_id_by_code: Dict[str, int] = {
            item.code: item.id for item in existing_by_code.values()
        }
        all_groups = await MaterialGroup.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        ).all()
        for group in all_groups:
            parent_id_by_code[group.code] = group.id

        custom_fields_by_code = await load_custom_fields_by_code(
            tenant_id, MATERIAL_GROUP_CUSTOM_FIELD_TABLE
        )

        for code, name, parent_code, mapped_row in pending:
            try:
                parent_id = parent_id_by_code.get(parent_code) if parent_code else None
                if parent_code and parent_id is None:
                    raise ValidationError(f"父分组编码 {parent_code} 不存在，请先同步父分组")

                existing = existing_by_code.get(code)
                if existing:
                    existing.name = name
                    if parent_code is not None:
                        existing.parent_id = parent_id
                    apply_update_audit(existing, current_user)
                    update_fields = [
                        "name",
                        "updated_at",
                        "updated_by",
                        "updated_by_name",
                    ]
                    if parent_code is not None:
                        update_fields.append("parent_id")
                    await existing.save(update_fields=update_fields)
                    await apply_sync_extras_after_write(
                        tenant_id=tenant_id,
                        record=existing,
                        mapped_row=mapped_row,
                        record_table=MATERIAL_GROUP_CUSTOM_FIELD_TABLE,
                        fields_by_code=custom_fields_by_code,
                        string_fields=MATERIAL_GROUP_SYNC_STRING_FIELDS,
                        bool_fields=MATERIAL_GROUP_SYNC_BOOL_FIELDS,
                    )
                    updated += 1
                else:
                    payload: Dict[str, Any] = {
                        "code": code,
                        "name": name,
                        "is_active": True,
                    }
                    if parent_id is not None:
                        payload["parent_id"] = parent_id
                    apply_create_audit(payload, current_user)
                    group = await MaterialGroup.create(tenant_id=tenant_id, **payload)
                    await apply_sync_extras_after_write(
                        tenant_id=tenant_id,
                        record=group,
                        mapped_row=mapped_row,
                        record_table=MATERIAL_GROUP_CUSTOM_FIELD_TABLE,
                        fields_by_code=custom_fields_by_code,
                        string_fields=MATERIAL_GROUP_SYNC_STRING_FIELDS,
                        bool_fields=MATERIAL_GROUP_SYNC_BOOL_FIELDS,
                    )
                    existing_by_code[code] = group
                    parent_id_by_code[code] = group.id
                    created += 1
            except Exception as exc:
                failed += 1
                errors.append(f"物料分组 {code}：{exc}")

        return MasterDataSyncFromSourceOut(
            created=created,
            updated=updated,
            skipped=skipped,
            failed=failed,
            errors=errors[:20],
        )
