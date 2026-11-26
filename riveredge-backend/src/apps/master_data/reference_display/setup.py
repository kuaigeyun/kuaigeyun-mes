"""主数据引用展示 Provider 注册。"""

from __future__ import annotations

from typing import Any

from tortoise.expressions import F, Q

from apps.master_data.models.customer import Customer
from apps.master_data.models.drawing import EngineeringDrawing
from apps.master_data.models.factory import Plant, ProductionLine, WorkCenter, Workshop, Workstation
from apps.master_data.models.material import BOM, Material, MaterialGroup
from apps.master_data.models.material_code_alias import MaterialCodeAlias
from apps.master_data.models.process import DefectType, Operation, ProcessRoute, SOP
from apps.master_data.models.supplier import Supplier
from apps.master_data.models.warehouse import StorageArea, StorageLocation, Warehouse
from apps.master_data.services.supply_chain_service import RESOURCE_SUPPLIER, RESOURCE_CUSTOMER, SupplyChainService
from core.models.department import Department
from core.models.position import Position
from core.services.authorization.data_scope_resource_registry import resolve_host_reference_data_scope
from core.services.authorization.data_scope_service import DataScopeService
from core.services.reference.reference_display_provider_registry import register_reference_display_provider
from core.services.reference.tenant_model_display_provider import make_tenant_model_display_provider
from core.services.user.user_display_service import UserDisplayService
from core.utils.search_utils import apply_keyword_icontains, page_queryset_by_keyword
from infra.models.user import User

_registered = False


def _row(*, id: int, uuid: str | None, code: str | None, name: str | None, **extra: Any) -> dict[str, Any]:
    label_parts = [p for p in [(code or "").strip(), (name or "").strip()] if p]
    label = " - ".join(label_parts) if label_parts else str(id)
    return {"id": id, "uuid": uuid, "code": code, "name": name, "label": label, **extra}


def _partner_uuid(entity: Any) -> str | None:
    raw = getattr(entity, "uuid", None)
    return str(raw) if raw is not None else None


def _partner_primary_contact_fields(entity: Any) -> dict[str, Any]:
    """首条联系人：优先 contacts 明细，否则 legacy 快照字段（与详情 API 一致）。"""
    from apps.master_data.services.supply_chain_service import _partner_contacts_for_response

    rows = _partner_contacts_for_response(entity)
    if not rows:
        return {
            "contact_person": None,
            "phone": None,
            "email": None,
            "contact_title": None,
        }
    first = rows[0]
    return {
        "contact_person": first.get("contact_person"),
        "phone": first.get("phone"),
        "email": first.get("email"),
        "contact_title": first.get("contact_title"),
    }


def _customer_display_row(entity: Any) -> dict[str, Any]:
    """客户下拉回填：contacts / addresses 明细真源 + 业务员/结算/币种。

    联系人、收货地址分别只读 contacts、addresses；禁止用地址行联系人覆盖主档联系人，
    禁止再用 legacy 头字段拼第二套明细。
    """
    from apps.master_data.services.supply_chain_service import (
        _first_partner_address_row,
        _partner_addresses_for_response,
        _partner_contacts_for_response,
    )

    contact = _partner_primary_contact_fields(entity)
    address_rows = _partner_addresses_for_response(entity)
    contact_rows = _partner_contacts_for_response(entity)
    delivery = _first_partner_address_row(address_rows, "delivery")
    shipping_address = None
    if delivery and delivery.get("address"):
        shipping_address = delivery.get("address")
    elif address_rows:
        default_row = next((r for r in address_rows if r.get("is_default")), None)
        registered = _first_partner_address_row(address_rows, "registered")
        picked = default_row or registered or address_rows[0]
        shipping_address = picked.get("address")
    return _row(
        id=int(entity.id),
        uuid=_partner_uuid(entity),
        code=getattr(entity, "code", None),
        name=getattr(entity, "name", None),
        contact_person=contact.get("contact_person"),
        phone=contact.get("phone"),
        address=getattr(entity, "address", None),
        delivery_address=shipping_address,
        salesman_id=getattr(entity, "salesman_id", None),
        salesman_name=getattr(entity, "salesman_name", None),
        payment_terms_days=getattr(entity, "payment_terms_days", None),
        default_payment_method_code=getattr(entity, "default_payment_method_code", None),
        default_payment_wire_percent=getattr(entity, "default_payment_wire_percent", None),
        default_payment_acceptance_percent=getattr(entity, "default_payment_acceptance_percent", None),
        settlement_terms_code=getattr(entity, "settlement_terms_code", None),
        default_currency_code=getattr(entity, "default_currency_code", None),
        default_exchange_rate=getattr(entity, "default_exchange_rate", None),
        revenue_recognition_override=getattr(entity, "revenue_recognition_override", None),
        contacts=contact_rows or None,
        addresses=address_rows or None,
    )


def _supplier_display_row(entity: Any) -> dict[str, Any]:
    """供应商下拉回填：contacts / addresses 明细真源 + 采购员/结算/立账/币种。

    联系人只读 contacts；禁止用头字段冒充第二套明细。
    """
    from apps.master_data.services.supply_chain_service import (
        _partner_addresses_for_response,
        _partner_contacts_stored_only,
    )

    contact = _partner_primary_contact_fields(entity)
    contact_rows = _partner_contacts_stored_only(entity)
    address_rows = _partner_addresses_for_response(entity)
    return _row(
        id=int(entity.id),
        uuid=_partner_uuid(entity),
        code=getattr(entity, "code", None),
        name=getattr(entity, "name", None),
        contact_person=contact.get("contact_person"),
        phone=contact.get("phone"),
        buyer_id=getattr(entity, "buyer_id", None),
        buyer_name=getattr(entity, "buyer_name", None),
        payment_terms_days=getattr(entity, "payment_terms_days", None),
        default_payment_method_code=getattr(entity, "default_payment_method_code", None),
        default_payment_wire_percent=getattr(entity, "default_payment_wire_percent", None),
        default_payment_acceptance_percent=getattr(entity, "default_payment_acceptance_percent", None),
        settlement_terms_code=getattr(entity, "settlement_terms_code", None),
        default_currency_code=getattr(entity, "default_currency_code", None),
        default_exchange_rate=getattr(entity, "default_exchange_rate", None),
        payable_recognition_override=getattr(entity, "payable_recognition_override", None),
        contacts=contact_rows or None,
        addresses=address_rows or None,
    )


def _flatten_material_source_config(raw: Any) -> dict[str, Any]:
    """展平 material.source_config 中多余的嵌套 source_config 键（与业务页读取一致）。"""
    if not raw or not isinstance(raw, dict):
        return {}
    if any(
        key in raw
        for key in (
            "default_supplier_id",
            "outsource_supplier_id",
            "purchase_lead_time",
            "production_lead_time",
            "outsource_lead_time",
            "source_types",
            "manufacturing_mode",
        )
    ):
        return raw
    nested = raw.get("source_config")
    if isinstance(nested, dict):
        return nested
    return raw


class _CustomerDisplayProvider:
    resource_key = "master-data:supply-chain:customer"

    @staticmethod
    def _scope_resource(extra: dict[str, Any] | None) -> str:
        host = str((extra or {}).get("host_resource") or "").strip()
        return (
            resolve_host_reference_data_scope(
                "master-data:supply-chain:customer",
                host,
            )
            or RESOURCE_CUSTOMER
        )

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        skip = (page - 1) * page_size
        items, total = await SupplyChainService.list_customers(
            tenant_id=tenant_id,
            skip=skip,
            limit=page_size,
            keyword=keyword,
            is_active=is_active,
            current_user=user,
            data_scope_resource=self._scope_resource(extra),
        )
        return {
            "items": [_customer_display_row(c) for c in items],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        query = await DataScopeService.apply(
            Customer.filter(cond),
            tenant_id=tenant_id,
            user=user,
            resource=RESOURCE_CUSTOMER,
        )
        rows = await query.all()
        return [_customer_display_row(r) for r in rows]


class _SupplierDisplayProvider:
    resource_key = "master-data:supply-chain:supplier"

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        skip = (page - 1) * page_size
        items, total = await SupplyChainService.list_suppliers(
            tenant_id=tenant_id,
            skip=skip,
            limit=page_size,
            keyword=keyword,
            is_active=is_active,
            current_user=user,
        )
        return {
            "items": [_supplier_display_row(s) for s in items],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        query = await DataScopeService.apply(
            Supplier.filter(cond),
            tenant_id=tenant_id,
            user=user,
            resource=RESOURCE_SUPPLIER,
        )
        rows = await query.all()
        return [_supplier_display_row(r) for r in rows]


async def _material_ids_matching_partner_alias_keyword(
    tenant_id: int,
    keyword: str | None,
    extra: dict[str, Any] | None,
    *,
    search_mode: str = "fuzzy",
) -> list[int]:
    """客户/供应商编号映射：按伙伴料号、品名反查物料 id。"""
    text = (keyword or "").strip()
    if not text:
        return []
    extra = extra or {}
    customer_id = extra.get("customer_id") or extra.get("customerId")
    supplier_id = extra.get("supplier_id") or extra.get("supplierId")
    alias_q = MaterialCodeAlias.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    if customer_id is not None:
        try:
            cid = int(customer_id)
        except (TypeError, ValueError):
            cid = 0
        if cid > 0:
            alias_q = alias_q.filter(
                code_type="CUSTOMER",
                external_entity_type="customer",
                external_entity_id=cid,
            )
        else:
            return []
    elif supplier_id is not None:
        try:
            sid = int(supplier_id)
        except (TypeError, ValueError):
            sid = 0
        if sid > 0:
            alias_q = alias_q.filter(
                code_type="SUPPLIER",
                external_entity_type="supplier",
                external_entity_id=sid,
            )
        else:
            return []
    else:
        alias_q = alias_q.filter(code_type__in=["CUSTOMER", "SUPPLIER"])
    if search_mode == "prefix":
        alias_q = alias_q.filter(code__istartswith=text)
    else:
        alias_q = apply_keyword_icontains(alias_q, text, ("code", "name"))
    raw_ids = await alias_q.values_list("material_id", flat=True)
    return sorted({int(i) for i in raw_ids if i is not None and int(i) > 0})


class _MaterialDisplayProvider:
    resource_key = "master-data:material"

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        query = Material.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        # 与物料列表 mastersOnly 一致：仅主物料/非属性 SKU 行
        query = query.filter(Q(variant_managed=False) | Q(code=F("main_code")))
        if is_active is not None:
            query = query.filter(is_active=is_active)
        if extra:
            group_id = extra.get("group_id") or extra.get("groupId")
            if group_id is not None:
                from apps.master_data.services.material_service import MaterialService

                all_group_ids = await MaterialService._get_all_child_group_ids(
                    tenant_id, int(group_id)
                )
                query = query.filter(group_id__in=all_group_ids)
            source_type = extra.get("source_type") or extra.get("sourceType")
            if source_type:
                query = query.filter(source_type=str(source_type))
        from apps.master_data.services.material_code_search_mode import page_materials_by_keyword
        from infra.services.business_config_service import BusinessConfigService

        search_mode = await BusinessConfigService().get_material_code_search_mode(tenant_id)
        rows, total = await page_materials_by_keyword(
            query,
            tenant_id=tenant_id,
            keyword=keyword,
            mode=search_mode,  # type: ignore[arg-type]
            page=page,
            page_size=page_size,
            order_by=("main_code", "code"),
        )
        alias_material_ids = await _material_ids_matching_partner_alias_keyword(
            tenant_id, keyword, extra, search_mode=search_mode
        )
        if alias_material_ids:
            seen = {int(r.id) for r in rows}
            need = [mid for mid in alias_material_ids if mid not in seen]
            if need:
                remaining = max(int(page_size) - len(rows), 0)
                if remaining > 0:
                    alias_rows = list(
                        await query.filter(id__in=need)
                        .order_by("main_code", "code")
                        .limit(remaining)
                    )
                    rows = alias_rows + rows
                total = max(total, len(alias_material_ids))
        return {
            "items": [
                {
                    **_row(id=r.id, uuid=r.uuid, code=r.main_code or r.code, name=r.name),
                    "specification": r.specification,
                    "model": r.model,
                    "base_unit": r.base_unit,
                    "units": r.units,
                    "source_type": r.source_type,
                    "main_code": r.main_code,
                    "group_id": r.group_id,
                    "images": r.images,
                    "variant_managed": r.variant_managed,
                    "variant_attributes": r.variant_attributes,
                    "is_giftable": bool(getattr(r, "is_giftable", False)),
                    "batch_managed": bool(getattr(r, "batch_managed", False)),
                    "serial_managed": bool(getattr(r, "serial_managed", False)),
                }
                for r in rows
            ],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        rows = await Material.filter(cond).all()
        return [
            {
                **_row(id=r.id, uuid=r.uuid, code=r.main_code or r.code, name=r.name),
                "specification": r.specification,
                "model": r.model,
                "base_unit": r.base_unit,
                "units": r.units,
                "source_type": r.source_type,
                "source_config": _flatten_material_source_config(r.source_config),
                "main_code": r.main_code,
                "group_id": r.group_id,
                "images": r.images,
                "variant_managed": r.variant_managed,
                "variant_attributes": r.variant_attributes,
                "is_giftable": bool(getattr(r, "is_giftable", False)),
                "batch_managed": bool(getattr(r, "batch_managed", False)),
                "serial_managed": bool(getattr(r, "serial_managed", False)),
            }
            for r in rows
        ]


class _WarehouseDisplayProvider:
    resource_key = "master-data:warehouse:warehouse"

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        query = Warehouse.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if is_active is not None:
            query = query.filter(is_active=is_active)
        rows, total = await page_queryset_by_keyword(
            query,
            keyword=keyword,
            fields=("code", "name"),
            page=page,
            page_size=page_size,
            order_by=("code",),
        )
        return {
            "items": [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        rows = await Warehouse.filter(cond).all()
        return [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows]


class _WorkshopDisplayProvider:
    resource_key = "master-data:factory:workshop"

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        query = Workshop.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if is_active is not None:
            query = query.filter(is_active=is_active)
        rows, total = await page_queryset_by_keyword(
            query,
            keyword=keyword,
            fields=("code", "name"),
            page=page,
            page_size=page_size,
            order_by=("code",),
        )
        return {
            "items": [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        rows = await Workshop.filter(cond).all()
        return [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows]


class _ProductionLineDisplayProvider:
    """产线回显：附带 workshop_name，供考勤等按车间过滤产线下拉。"""

    resource_key = "master-data:factory:production-line"

    @staticmethod
    def _item(row: ProductionLine) -> dict[str, Any]:
        ws = getattr(row, "workshop", None)
        workshop_name = (getattr(ws, "name", None) or "").strip() or None
        return _row(
            id=row.id,
            uuid=row.uuid,
            code=row.code,
            name=row.name,
            workshop_name=workshop_name,
            workshop_id=getattr(row, "workshop_id", None),
        )

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        del user, extra
        query = ProductionLine.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if is_active is not None:
            query = query.filter(is_active=is_active)
        rows, total = await page_queryset_by_keyword(
            query,
            keyword=keyword,
            fields=("code", "name"),
            page=page,
            page_size=page_size,
            order_by=("code",),
            prefetch=("workshop",),
        )
        return {
            "items": [self._item(r) for r in rows],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        del user
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        rows = await ProductionLine.filter(cond).prefetch_related("workshop")
        return [self._item(r) for r in rows]


class _PlantDisplayProvider:
    resource_key = "master-data:factory:plant"

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        query = Plant.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if is_active is not None:
            query = query.filter(is_active=is_active)
        rows, total = await page_queryset_by_keyword(
            query,
            keyword=keyword,
            fields=("code", "name"),
            page=page,
            page_size=page_size,
            order_by=("code",),
        )
        return {
            "items": [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        rows = await Plant.filter(cond).all()
        return [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows]


class _WorkCenterDisplayProvider:
    resource_key = "master-data:factory:work-center"

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        query = WorkCenter.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if is_active is not None:
            query = query.filter(is_active=is_active)
        rows, total = await page_queryset_by_keyword(
            query,
            keyword=keyword,
            fields=("code", "name"),
            page=page,
            page_size=page_size,
            order_by=("code",),
        )
        return {
            "items": [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        rows = await WorkCenter.filter(cond).all()
        return [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows]


class _DepartmentDisplayProvider:
    resource_key = "system:department"

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        query = Department.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if is_active is not None:
            query = query.filter(is_active=is_active)
        rows, total = await page_queryset_by_keyword(
            query,
            keyword=keyword,
            fields=("code", "name"),
            page=page,
            page_size=page_size,
            order_by=("code",),
        )
        items = [await self._map_row(r) for r in rows]
        return {
            "items": items,
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        rows = await Department.filter(cond).all()
        return [await self._map_row(r) for r in rows]

    async def _parent_uuid_for(self, tenant_id: int, parent_id: int | None) -> str | None:
        if not parent_id:
            return None
        parent = await Department.filter(tenant_id=tenant_id, id=parent_id, deleted_at__isnull=True).first()
        if not parent:
            return None
        return (parent.uuid or "").strip() or None

    async def _map_row(self, row: Department) -> dict[str, Any]:
        parent_uuid = await self._parent_uuid_for(int(row.tenant_id), getattr(row, "parent_id", None))
        base = _row(
            id=int(row.id),
            uuid=row.uuid,
            code=row.code,
            name=row.name,
        )
        if parent_uuid:
            base["parent_uuid"] = parent_uuid
        return base


class _PositionDisplayProvider:
    resource_key = "system:position"

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        query = Position.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if is_active is not None:
            query = query.filter(is_active=is_active)
        rows, total = await page_queryset_by_keyword(
            query,
            keyword=keyword,
            fields=("code", "name"),
            page=page,
            page_size=page_size,
            order_by=("code",),
        )
        return {
            "items": [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        ids = sorted({int(i) for i in (record_ids or []) if i is not None})
        uuids = sorted({str(u).strip() for u in (record_uuids or []) if str(u).strip()})
        if not ids and not uuids:
            return []
        cond = Q(tenant_id=tenant_id, deleted_at__isnull=True)
        if ids and uuids:
            cond &= Q(id__in=ids) | Q(uuid__in=uuids)
        elif ids:
            cond &= Q(id__in=ids)
        else:
            cond &= Q(uuid__in=uuids)
        rows = await Position.filter(cond).all()
        return [_row(id=r.id, uuid=r.uuid, code=r.code, name=r.name) for r in rows]


class _UserDisplayProviderAdapter:
    resource_key = "system:user"

    async def search(
        self,
        *,
        tenant_id: int,
        user: User,
        page: int,
        page_size: int,
        keyword: str | None,
        is_active: bool | None,
        extra: dict[str, Any] | None,
    ) -> dict[str, Any]:
        result = await UserDisplayService.search(
            tenant_id=tenant_id,
            page=page,
            page_size=page_size,
            keyword=keyword,
            is_active=is_active,
        )
        items = [
            {
                "id": i.id,
                "uuid": i.uuid,
                "code": i.username,
                "name": i.full_name,
                "label": i.label,
            }
            for i in result["items"]
        ]
        return {
            "items": items,
            "total": result["total"],
            "page": result["page"],
            "page_size": result["page_size"],
        }

    async def resolve(
        self,
        *,
        tenant_id: int,
        user: User,
        record_ids: list[int] | None,
        record_uuids: list[str] | None,
    ) -> list[dict[str, Any]]:
        items = await UserDisplayService.resolve(
            tenant_id=tenant_id,
            user_ids=record_ids,
            user_uuids=record_uuids,
        )
        return [
            {
                "id": i.id,
                "uuid": i.uuid,
                "code": i.username,
                "name": i.full_name,
                "label": i.label,
            }
            for i in items
        ]


_PROVIDERS = [
    _CustomerDisplayProvider(),
    _SupplierDisplayProvider(),
    _MaterialDisplayProvider(),
    _WarehouseDisplayProvider(),
    _WorkshopDisplayProvider(),
    _ProductionLineDisplayProvider(),
    _PlantDisplayProvider(),
    _WorkCenterDisplayProvider(),
    _DepartmentDisplayProvider(),
    _PositionDisplayProvider(),
    _UserDisplayProviderAdapter(),
    make_tenant_model_display_provider(
        resource_key="master-data:factory:workstation",
        model=Workstation,
    ),
    make_tenant_model_display_provider(
        resource_key="master-data:warehouse:storage-area",
        model=StorageArea,
    ),
    make_tenant_model_display_provider(
        resource_key="master-data:warehouse:storage-location",
        model=StorageLocation,
    ),
    make_tenant_model_display_provider(
        resource_key="master-data:material:group",
        model=MaterialGroup,
    ),
    make_tenant_model_display_provider(
        resource_key="master-data:material:bom",
        model=BOM,
        code_field="bom_code",
        name_field="description",
        order_by="bom_code",
    ),
    make_tenant_model_display_provider(
        resource_key="master-data:process:defect-type",
        model=DefectType,
    ),
    make_tenant_model_display_provider(
        resource_key="master-data:process:operation",
        model=Operation,
    ),
    make_tenant_model_display_provider(
        resource_key="master-data:process:route",
        model=ProcessRoute,
    ),
    make_tenant_model_display_provider(
        resource_key="master-data:process:sop",
        model=SOP,
    ),
    make_tenant_model_display_provider(
        resource_key="master-data:process:drawing",
        model=EngineeringDrawing,
    ),
]


def register_master_data_reference_display_providers() -> None:
    global _registered
    if _registered:
        return
    for provider in _PROVIDERS:
        register_reference_display_provider(provider)
    _registered = True
