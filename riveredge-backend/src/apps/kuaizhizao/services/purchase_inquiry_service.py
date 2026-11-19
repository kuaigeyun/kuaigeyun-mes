"""
采购询价单服务

Author: RiverEdge Team
Date: 2026-05-28
"""

import asyncio
from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Dict, List, NamedTuple, Optional, Sequence, Tuple

from tortoise.expressions import Q
from tortoise.functions import Count
from tortoise.transactions import in_transaction

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.constants import (
    DocumentStatus,
    ReviewStatus,
    is_draft_status,
    is_submitted_status,
    normalize_status,
)
from apps.kuaizhizao.constants.purchase_inquiry import (
    INQUIRY_ACTIVE_STATUSES,
    INQUIRY_STATUS_LABELS,
    PurchaseInquiryStatus,
    PurchaseInquiryVendorStatus,
    PurchaseSupplierQuoteChannel,
    PurchaseSupplierQuoteStatus,
)
from apps.kuaizhizao.models import (
    PurchaseInquiry,
    PurchaseInquiryItem,
    PurchaseInquiryVendor,
    PurchaseRequisition,
    PurchaseRequisitionItem,
    PurchaseSupplierQuote,
    PurchaseSupplierQuoteItem,
)
from apps.kuaizhizao.services.document_action_policy.purchase_requisition import (
    assert_purchase_requisition_capability,
)
from apps.kuaizhizao.schemas.purchase import PurchaseOrderCreate, PurchaseOrderItemCreate
from apps.kuaizhizao.schemas.purchase_inquiry import (
    AwardQuotesRequest,
    ComparisonCell,
    ComparisonMatrixResponse,
    ComparisonRow,
    ConvertInquiryToPORequest,
    CreateFromRequisitionRequest,
    PurchaseInquiryCreate,
    PurchaseInquiryItemResponse,
    PurchaseInquiryResponse,
    PurchaseInquiryUpdate,
    PurchaseInquiryVendorResponse,
    PurchaseSupplierQuoteItemResponse,
    PurchaseSupplierQuoteResponse,
    UpsertSupplierQuoteRequest,
)
from apps.kuaizhizao.services.purchase_service import PurchaseService
from apps.kuaizhizao.utils.document_source_types import is_purchase_inquiry_source_type
from apps.kuaizhizao.utils.material_source_helper import get_material_source_config
from apps.master_data.models import Supplier
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError
from infra.services.business_config_service import BusinessConfigService
from loguru import logger
from apps.kuaizhizao.services.document_action_policy.enricher import (
    enrich_purchase_inquiry_capabilities_on_response,
    enrich_purchase_inquiry_list_capabilities,
)
from core.utils.timezone_utils import resolve_business_datetime, to_site_date, today_site_str
from apps.kuaizhizao.services.document_action_policy.purchase_inquiry import (
    assert_purchase_inquiry_capability,
    derive_purchase_inquiry_capabilities,
)

PURCHASE_INQUIRY_SORTABLE_FIELDS = frozenset({
    "inquiry_code",
    "inquiry_name",
    "source_code",
    "inquiry_date",
    "quote_deadline",
    "status",
    "review_status",
    "buyer_name",
    "total_quantity",
    "created_at",
    "updated_at",
})

# 生命周期钉住 Tab → status 库值（与 get_purchase_inquiry_lifecycle 一致，避免全表加载）
_INQUIRY_LIFECYCLE_STATUS_VALUES: Dict[str, Tuple[str, ...]] = {
    "draft": ("DRAFT", "draft", "草稿", "CANCELLED", "cancelled", "已取消"),
    "草稿": ("DRAFT", "draft", "草稿", "CANCELLED", "cancelled", "已取消"),
    "quoting": ("QUOTING", "quoting", "询价中"),
    "询价中": ("QUOTING", "quoting", "询价中"),
    "pending_compare": ("PENDING_COMPARE", "pending_compare", "待比价"),
    "待比价": ("PENDING_COMPARE", "pending_compare", "待比价"),
    "awarded": ("AWARDED", "awarded", "已定标"),
    "已定标": ("AWARDED", "awarded", "已定标"),
    "converted": ("CONVERTED", "converted", "已转单"),
    "已转单": ("CONVERTED", "converted", "已转单"),
}


class PurchaseInquiryService(AppBaseService[PurchaseInquiry]):
    def __init__(self):
        super().__init__(PurchaseInquiry)
        self.purchase_service = PurchaseService()
        self.business_config_service = BusinessConfigService()

    async def _ensure_module_enabled(self, tenant_id: int) -> None:
        if not await self.business_config_service.check_node_enabled(tenant_id, "purchase_inquiry"):
            raise BusinessLogicError("采购询价模块未启用")

    async def _generate_inquiry_code(self, tenant_id: int) -> str:
        try:
            return await self.generate_code(tenant_id, "PURCHASE_INQUIRY_CODE", prefix="CGXJ")
        except Exception:
            import uuid
            return f"CGXJ{today_site_str()}{uuid.uuid4().hex[:6].upper()}"

    async def _sync_vendor_system_attachments(
        self,
        tenant_id: int,
        inquiry_id: int,
        user_id: int,
        *,
        require_vendors: bool = False,
    ) -> PurchaseInquiry:
        """
        按当前受邀供应商重写系统询价 PDF，并保留人工附件。
        无供应商时：仅清掉旧系统附件（require_vendors=True 则报错，供发布用）。
        """
        from apps.kuaizhizao.services.purchase_inquiry_vendor_pdf import (
            generate_purchase_inquiry_vendor_attachments,
            keep_manual_attachments,
        )

        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")

        vendor_count = await PurchaseInquiryVendor.filter(
            tenant_id=tenant_id, inquiry_id=inquiry_id
        ).count()
        manual = keep_manual_attachments(inquiry.attachments)

        if vendor_count == 0:
            if require_vendors:
                raise BusinessLogicError("请至少邀请一家供应商")
            if manual != (inquiry.attachments or []):
                await inquiry.update_from_dict(
                    {
                        "attachments": manual,
                        "updated_by": user_id,
                        "updated_by_name": (await self.get_user_info(user_id))["name"],
                    }
                ).save()
            return inquiry

        system_attachments = await generate_purchase_inquiry_vendor_attachments(
            tenant_id=tenant_id,
            inquiry=inquiry,
            user_id=user_id,
        )
        merged = manual + system_attachments
        await inquiry.update_from_dict(
            {
                "attachments": merged,
                "updated_by": user_id,
                "updated_by_name": (await self.get_user_info(user_id))["name"],
            }
        ).save()
        return inquiry

    def _status_label(self, status: str) -> str:
        return INQUIRY_STATUS_LABELS.get(status, status)

    @staticmethod
    def _statuses_for_lifecycle_stage(lifecycle_stage: str) -> Optional[Tuple[str, ...]]:
        from apps.kuaizhizao.services.document_lifecycle_service import (
            normalize_purchase_inquiry_lifecycle_stage,
        )

        raw = (lifecycle_stage or "").strip()
        if not raw:
            return None
        norm = normalize_purchase_inquiry_lifecycle_stage(raw)
        return _INQUIRY_LIFECYCLE_STATUS_VALUES.get(norm) or _INQUIRY_LIFECYCLE_STATUS_VALUES.get(raw)

    async def _batch_inquiry_items_count(
        self, tenant_id: int, inquiry_ids: Sequence[int]
    ) -> Dict[int, int]:
        if not inquiry_ids:
            return {}
        rows = (
            await PurchaseInquiryItem.filter(
                tenant_id=tenant_id,
                inquiry_id__in=list(inquiry_ids),
            )
            .group_by("inquiry_id")
            .annotate(cnt=Count("id"))
            .values("inquiry_id", "cnt")
        )
        return {int(row["inquiry_id"]): int(row["cnt"]) for row in rows}

    async def _batch_awarded_amounts(
        self, tenant_id: int, inquiry_ids: Sequence[int]
    ) -> Dict[int, Decimal]:
        """批量汇总已定标金额（quote_item.is_awarded），避免列表逐单查报价行。"""
        result = {int(i): Decimal("0.00") for i in inquiry_ids}
        if not inquiry_ids:
            return result
        quotes = await PurchaseSupplierQuote.filter(
            tenant_id=tenant_id,
            inquiry_id__in=list(inquiry_ids),
            deleted_at__isnull=True,
        ).values("id", "inquiry_id")
        if not quotes:
            return result
        quote_to_inquiry = {int(q["id"]): int(q["inquiry_id"]) for q in quotes}
        q_items = await PurchaseSupplierQuoteItem.filter(
            tenant_id=tenant_id,
            quote_id__in=list(quote_to_inquiry.keys()),
            is_awarded=True,
        ).values("quote_id", "quoted_quantity", "unit_price")
        from apps.kuaizhizao.utils.document_amount_write import line_total_qty_unit_price

        for row in q_items:
            iid = quote_to_inquiry.get(int(row["quote_id"]))
            if iid is None:
                continue
            result[iid] += line_total_qty_unit_price(
                row.get("quoted_quantity") or 0,
                row.get("unit_price") or 0,
            )
        from core.utils.amount_precision import quantize_business_amount

        return {k: quantize_business_amount(v, 2) for k, v in result.items()}

    async def _build_response(
        self,
        tenant_id: int,
        inquiry: PurchaseInquiry,
        *,
        audit_required: Optional[bool] = None,
    ) -> PurchaseInquiryResponse:
        items, vendors, quotes = await asyncio.gather(
            PurchaseInquiryItem.filter(tenant_id=tenant_id, inquiry_id=inquiry.id).all(),
            PurchaseInquiryVendor.filter(tenant_id=tenant_id, inquiry_id=inquiry.id).all(),
            PurchaseSupplierQuote.filter(
                tenant_id=tenant_id, inquiry_id=inquiry.id, deleted_at__isnull=True
            ).all(),
        )
        quote_ids = [int(q.id) for q in quotes]
        quote_items_by_quote: Dict[int, List[Any]] = {qid: [] for qid in quote_ids}
        if quote_ids:
            all_quote_items = await PurchaseSupplierQuoteItem.filter(
                tenant_id=tenant_id, quote_id__in=quote_ids
            ).all()
            for qi in all_quote_items:
                quote_items_by_quote.setdefault(int(qi.quote_id), []).append(qi)

        quote_resps: List[PurchaseSupplierQuoteResponse] = []
        from apps.kuaizhizao.utils.document_amount_write import line_total_qty_unit_price
        from core.utils.amount_precision import quantize_business_amount

        awarded_total_amount = Decimal(0)
        for q in quotes:
            q_items = quote_items_by_quote.get(int(q.id), [])
            for qi in q_items:
                if qi.is_awarded:
                    awarded_total_amount += line_total_qty_unit_price(
                        qi.quoted_quantity or 0,
                        qi.unit_price or 0,
                    )
            quote_resps.append(
                PurchaseSupplierQuoteResponse.model_validate({
                    **{k: getattr(q, k) for k in q._meta.fields_map if hasattr(q, k)},
                    "items": [PurchaseSupplierQuoteItemResponse.model_validate(i) for i in q_items],
                })
            )
        from apps.kuaizhizao.services.document_lifecycle_service import get_purchase_inquiry_lifecycle

        if audit_required is None:
            audit_required = await self.business_config_service.check_audit_required(
                tenant_id, "purchase_inquiry"
            )
        lifecycle = get_purchase_inquiry_lifecycle(inquiry, audit_required=audit_required)
        resp = PurchaseInquiryResponse.model_validate({
            **{k: getattr(inquiry, k) for k in inquiry._meta.fields_map if hasattr(inquiry, k)},
            "items_count": len(items),
            "total_amount": quantize_business_amount(awarded_total_amount, 2),
            "items": [PurchaseInquiryItemResponse.model_validate(i) for i in items],
            "vendors": [PurchaseInquiryVendorResponse.model_validate(v) for v in vendors],
            "quotes": quote_resps,
            "lifecycle": lifecycle,
        })
        return enrich_purchase_inquiry_capabilities_on_response(inquiry, resp)

    async def _build_list_responses(
        self,
        tenant_id: int,
        inquiries: List[PurchaseInquiry],
        *,
        audit_required: bool,
        include_items: bool,
    ) -> List[PurchaseInquiryResponse]:
        """列表专用：批量预取，不附带 vendors/quotes（详情接口走 _build_response）。"""
        from apps.kuaizhizao.services.document_lifecycle_service import get_purchase_inquiry_lifecycle

        if not inquiries:
            return []

        inquiry_ids = [int(i.id) for i in inquiries]
        items_count_map, awarded_map = await asyncio.gather(
            self._batch_inquiry_items_count(tenant_id, inquiry_ids),
            self._batch_awarded_amounts(tenant_id, inquiry_ids),
        )

        items_by_inquiry: Dict[int, List[PurchaseInquiryItemResponse]] = {}
        if include_items:
            all_items = (
                await PurchaseInquiryItem.filter(
                    tenant_id=tenant_id, inquiry_id__in=inquiry_ids
                )
                .order_by("inquiry_id", "id")
                .all()
            )
            for it in all_items:
                items_by_inquiry.setdefault(int(it.inquiry_id), []).append(
                    PurchaseInquiryItemResponse.model_validate(it)
                )

        out: List[PurchaseInquiryResponse] = []
        for inquiry in inquiries:
            iid = int(inquiry.id)
            payload = {
                k: getattr(inquiry, k)
                for k in inquiry._meta.fields_map
                if hasattr(inquiry, k)
            }
            payload["items_count"] = items_count_map.get(iid, 0)
            payload["total_amount"] = awarded_map.get(iid, Decimal("0.00"))
            payload["items"] = items_by_inquiry.get(iid, []) if include_items else []
            payload["vendors"] = []
            payload["quotes"] = []
            payload["lifecycle"] = get_purchase_inquiry_lifecycle(
                inquiry, audit_required=audit_required
            )
            out.append(PurchaseInquiryResponse.model_validate(payload))
        return out

    async def get_inquiry_by_id(self, tenant_id: int, inquiry_id: int) -> PurchaseInquiryResponse:
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        resp = await self._build_response(tenant_id, inquiry)
        from core.services.approval.audit_record_enricher import enrich_record

        return await enrich_record(tenant_id, "purchase_inquiry", resp)

    @staticmethod
    def _resolve_list_order_by(order_by: Optional[str]) -> tuple[str, str]:
        if order_by:
            field = order_by.lstrip("-")
            if field in PURCHASE_INQUIRY_SORTABLE_FIELDS:
                descending = order_by.startswith("-")
                primary = f"-{field}" if descending else field
                secondary = "-id" if descending else "id"
                return primary, secondary
        return "-created_at", "-id"

    @staticmethod
    def _sort_inquiries_in_memory(
        rows: List[PurchaseInquiry],
        primary: str,
        secondary: str,
    ) -> List[PurchaseInquiry]:
        def field_key(field_name: str, row: PurchaseInquiry):
            val = getattr(row, field_name.lstrip("-"), None)
            if val is None:
                return (1, "")
            return (0, val)

        def sort_key(row: PurchaseInquiry):
            p_field = primary.lstrip("-")
            s_field = secondary.lstrip("-")
            return (field_key(p_field, row), field_key(s_field, row))

        reverse = primary.startswith("-")
        return sorted(rows, key=sort_key, reverse=reverse)

    async def list_inquiries(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        lifecycle_stage: Optional[str] = None,
        keyword: Optional[str] = None,
        inquiry_code: Optional[str] = None,
        inquiry_name: Optional[str] = None,
        source_code: Optional[str] = None,
        quote_deadline_from: Optional[date] = None,
        quote_deadline_to: Optional[date] = None,
        created_start_date: Optional[date] = None,
        created_end_date: Optional[date] = None,
        source_id: Optional[int] = None,
        order_by: Optional[str] = None,
        include_items: bool = False,
        viewer_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        qs = PurchaseInquiry.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if source_id:
            qs = qs.filter(source_id=source_id, source_type="PurchaseRequisition")
        kw = (keyword or "").strip()
        if kw:
            from apps.kuaizhizao.utils.list_item_material_keyword import (
                header_ids_matching_item_material,
            )

            material_inquiry_ids = await header_ids_matching_item_material(
                tenant_id,
                PurchaseInquiryItem,
                "inquiry_id",
                kw,
            )
            qs = qs.filter(
                Q(inquiry_code__icontains=kw)
                | Q(inquiry_name__icontains=kw)
                | Q(source_code__icontains=kw)
                | Q(buyer_name__icontains=kw)
                | Q(id__in=material_inquiry_ids)
            )
        code = (inquiry_code or "").strip()
        if code:
            qs = qs.filter(inquiry_code__icontains=code)
        name = (inquiry_name or "").strip()
        if name:
            qs = qs.filter(inquiry_name__icontains=name)
        src = (source_code or "").strip()
        if src:
            qs = qs.filter(source_code__icontains=src)
        if quote_deadline_from is not None:
            qs = qs.filter(
                quote_deadline__isnull=False, quote_deadline__gte=quote_deadline_from
            )
        if quote_deadline_to is not None:
            qs = qs.filter(
                quote_deadline__isnull=False, quote_deadline__lte=quote_deadline_to
            )
        if created_start_date is not None:
            qs = qs.filter(
                created_at__gte=datetime.combine(created_start_date, time.min)
            )
        if created_end_date is not None:
            qs = qs.filter(
                created_at__lte=datetime.combine(created_end_date, time(23, 59, 59))
            )

        lifecycle_filter = (lifecycle_stage or "").strip()
        status_values = self._statuses_for_lifecycle_stage(lifecycle_filter)
        if status_values:
            qs = qs.filter(status__in=list(status_values))

        audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "purchase_inquiry"
        )
        primary_order, secondary_order = self._resolve_list_order_by(order_by)

        if lifecycle_filter and not status_values:
            # 未知阶段名：回退内存筛选（不应成为常态路径）
            from apps.kuaizhizao.services.document_lifecycle_service import (
                get_purchase_inquiry_lifecycle,
                normalize_purchase_inquiry_lifecycle_stage,
            )

            candidate_rows = await qs.order_by(primary_order, secondary_order).all()
            norm_target = normalize_purchase_inquiry_lifecycle_stage(lifecycle_filter)
            matched_rows: List[PurchaseInquiry] = []
            for inquiry in candidate_rows:
                lc = get_purchase_inquiry_lifecycle(inquiry, audit_required=audit_required)
                stage_name = lc.get("current_stage_name")
                stage_key = lc.get("current_stage_key")
                if stage_name == norm_target or stage_key == lifecycle_filter:
                    matched_rows.append(inquiry)
            sorted_rows = self._sort_inquiries_in_memory(
                matched_rows, primary_order, secondary_order
            )
            total = len(sorted_rows)
            page_rows = sorted_rows[skip : skip + limit]
        else:
            total = await qs.count()
            page_rows = await qs.offset(skip).limit(limit).order_by(
                primary_order, secondary_order
            )

        out = await self._build_list_responses(
            tenant_id,
            page_rows,
            audit_required=audit_required,
            include_items=include_items,
        )
        enriched = enrich_purchase_inquiry_list_capabilities(page_rows, out)
        from core.services.approval.audit_record_enricher import enrich_items

        enriched_items = await enrich_items(
            tenant_id, "purchase_inquiry", enriched, viewer_id=viewer_id
        )
        return {
            "data": [item.model_dump() for item in enriched_items],
            "total": total,
            "success": True,
        }

    async def create_inquiry(
        self, tenant_id: int, data: PurchaseInquiryCreate, created_by: int
    ) -> PurchaseInquiryResponse:
        await self._ensure_module_enabled(tenant_id)
        from apps.kuaizhizao.services.purchase_inquiry_vendor_pdf import keep_manual_attachments

        async with in_transaction():
            code = data.inquiry_code
            if not code:
                code = await self._generate_inquiry_code(tenant_id)
            creator_info = await self.get_user_info(created_by)
            buyer_id = data.buyer_id if data.buyer_id is not None else created_by
            if data.buyer_name:
                buyer_name = data.buyer_name
            elif buyer_id == created_by:
                buyer_name = creator_info["name"]
            else:
                buyer_name = (await self.get_user_info(buyer_id))["name"]
            buyer_phone = data.buyer_phone
            if buyer_phone is None and buyer_id:
                from infra.models.user import User as InfraUser

                buyer_user = await InfraUser.get_or_none(id=buyer_id)
                buyer_phone = getattr(buyer_user, "phone", None) if buyer_user else None
            total_qty = sum((i.quantity for i in data.items), Decimal(0))
            inquiry = await PurchaseInquiry.create(
                tenant_id=tenant_id,
                inquiry_code=code,
                inquiry_name=data.inquiry_name or f"采购询价-{code}",
                inquiry_date=data.inquiry_date or date.today(),
                quote_deadline=data.quote_deadline,
                status=PurchaseInquiryStatus.DRAFT.value,
                review_status=DocumentStatus.DRAFT.value,
                demand_party_id=data.demand_party_id,
                demand_party_name=data.demand_party_name,
                buyer_id=buyer_id,
                buyer_name=buyer_name,
                buyer_phone=buyer_phone,
                department_id=getattr(data, "department_id", None),
                department_name=getattr(data, "department_name", None),
                currency=data.currency or "CNY",
                exchange_rate=data.exchange_rate if data.exchange_rate is not None else Decimal("1"),
                invoice_type=data.invoice_type,
                tax_rate=data.tax_rate if data.tax_rate is not None else Decimal("0"),
                payment_method=data.payment_method,
                payment_terms=data.payment_terms,
                trade_mode=data.trade_mode,
                source_type=data.source_type,
                source_id=data.source_id,
                source_code=data.source_code,
                total_quantity=total_qty,
                notes=data.notes,
                # 人工附件先落库；系统 PDF 在事务外按供应商生成
                attachments=keep_manual_attachments(data.attachments),
                created_by=created_by,
                created_by_name=creator_info["name"],
                updated_by=created_by,
                updated_by_name=creator_info["name"],
            )
            for item in data.items:
                await PurchaseInquiryItem.create(
                    tenant_id=tenant_id,
                    inquiry_id=inquiry.id,
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    material_spec=item.material_spec,
                    unit=item.unit or "件",
                    quantity=item.quantity,
                    required_date=item.required_date,
                    source_requisition_item_id=item.source_requisition_item_id,
                    notes=item.notes,
                )
            for vendor in data.vendors:
                await PurchaseInquiryVendor.create(
                    tenant_id=tenant_id,
                    inquiry_id=inquiry.id,
                    supplier_id=vendor.supplier_id,
                    supplier_name=vendor.supplier_name,
                    contact_name=vendor.contact_name,
                    contact_phone=vendor.contact_phone,
                    contact_email=vendor.contact_email,
                    email_notify=bool(vendor.email_notify),
                    status=PurchaseInquiryVendorStatus.INVITED.value,
                    notes=vendor.notes,
                )
            created_inquiry_id = int(inquiry.id)

        await self._sync_vendor_system_attachments(
            tenant_id, created_inquiry_id, created_by, require_vendors=False
        )
        response = await self.get_inquiry_by_id(tenant_id, created_inquiry_id)
        await self._finalize_document_flow_after_create(
            tenant_id=tenant_id,
            inquiry_data=data,
            inquiry=response,
            created_by=created_by,
        )
        source_type = (getattr(data, "document_flow_source_type", None) or "").strip()
        if not source_type:
            from apps.kuaizhizao.services.manual_create_auto_lifecycle import (
                apply_manual_create_auto_submit,
            )

            applied = await apply_manual_create_auto_submit(
                tenant_id=tenant_id,
                node_key="purchase_inquiry",
                entity_id=created_inquiry_id,
                operator_id=created_by,
            )
            if applied:
                return await self.get_inquiry_by_id(tenant_id, created_inquiry_id)
        return response

    async def update_inquiry(
        self,
        tenant_id: int,
        inquiry_id: int,
        data: PurchaseInquiryUpdate,
        updated_by: int,
        approval_edit_context: Optional[Dict[str, Any]] = None,
        approval_edit_comment: Optional[str] = None,
    ) -> PurchaseInquiryResponse:
        await self._ensure_module_enabled(tenant_id)
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        is_draft = inquiry.status == PurchaseInquiryStatus.DRAFT.value
        if is_draft and is_submitted_status(str(inquiry.review_status or "")):
            assert_purchase_inquiry_capability(inquiry, "update")
        if not is_draft:
            # 非草稿仅允许维护人工附件；系统按供应商生成的 PDF 服务端强制保留
            from apps.kuaizhizao.services.purchase_inquiry_vendor_pdf import (
                is_vendor_system_attachment,
                keep_manual_attachments,
            )

            extra_fields = set(data.model_fields_set) - {"attachments"}
            if extra_fields or "attachments" not in data.model_fields_set:
                raise BusinessLogicError("只有草稿状态的询价单可编辑")
            user_info = await self.get_user_info(updated_by)
            existing_system = [
                dict(e) if isinstance(e, dict) else e
                for e in (inquiry.attachments or [])
                if is_vendor_system_attachment(e)
            ]
            merged = existing_system + keep_manual_attachments(data.attachments)
            await inquiry.update_from_dict(
                {
                    "attachments": merged,
                    "updated_by": updated_by,
                    "updated_by_name": user_info["name"],
                }
            ).save()
            return await self.get_inquiry_by_id(tenant_id, inquiry_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        pending_instance = await ApprovalInstanceService.get_instance_by_entity(
            tenant_id=tenant_id,
            entity_type="purchase_inquiry",
            entity_id=inquiry_id,
        )
        in_approval = bool(pending_instance and pending_instance.status == "pending")
        if in_approval and not approval_edit_context:
            from core.services.approval.approval_edit_guard import ApprovalEditGuard

            edit_ctx = await ApprovalEditGuard.get_pending_edit_context(
                tenant_id, "purchase_inquiry", inquiry_id, updated_by
            )
            if not edit_ctx:
                raise BusinessLogicError("单据审核中，仅已开启改单权限的当前审批人可修改")
            approval_edit_context = edit_ctx

        if approval_edit_context:
            from core.config.audit_editable_fields import is_field_editable

            node_editable = approval_edit_context.get("editable_fields")
            header_edit_fields = (
                "inquiry_name",
                "inquiry_date",
                "quote_deadline",
                "notes",
                "demand_party_id",
                "demand_party_name",
                "buyer_id",
                "buyer_name",
                "buyer_phone",
                "department_id",
                "department_name",
                "currency",
                "exchange_rate",
                "invoice_type",
                "tax_rate",
                "payment_method",
                "payment_terms",
                "trade_mode",
            )
            for field in header_edit_fields:
                val = getattr(data, field, None)
                if val is None:
                    continue
                if not is_field_editable("purchase_inquiry", field, node_editable):
                    raise ValidationError(f"字段「{field}」不允许在审核中修改")
            if data.items is not None and not is_field_editable("purchase_inquiry", "items", node_editable):
                raise ValidationError("字段「询价明细」不允许在审核中修改")
            if data.vendors is not None and not is_field_editable("purchase_inquiry", "vendors", node_editable):
                raise ValidationError("字段「供应商」不允许在审核中修改")

        from apps.kuaizhizao.services.purchase_inquiry_vendor_pdf import (
            is_vendor_system_attachment,
            keep_manual_attachments,
        )

        # 仅改人工附件：保留系统 PDF，不重跑生成（上传盖章件走此路径）
        fields_set = set(data.model_fields_set)
        if fields_set and fields_set <= {"attachments"}:
            user_info = await self.get_user_info(updated_by)
            existing_system = [
                dict(e) if isinstance(e, dict) else e
                for e in (inquiry.attachments or [])
                if is_vendor_system_attachment(e)
            ]
            merged = existing_system + keep_manual_attachments(data.attachments)
            await inquiry.update_from_dict(
                {
                    "attachments": merged,
                    "updated_by": updated_by,
                    "updated_by_name": user_info["name"],
                }
            ).save()
            return await self.get_inquiry_by_id(tenant_id, inquiry_id)

        async with in_transaction():
            user_info = await self.get_user_info(updated_by)
            update_fields = {
                "updated_by": updated_by,
                "updated_by_name": user_info["name"],
            }
            header_fields = (
                "inquiry_name",
                "inquiry_date",
                "quote_deadline",
                "notes",
                "demand_party_id",
                "demand_party_name",
                "buyer_id",
                "buyer_name",
                "buyer_phone",
                "department_id",
                "department_name",
                "currency",
                "exchange_rate",
                "invoice_type",
                "tax_rate",
                "payment_method",
                "payment_terms",
                "trade_mode",
                "attachments",
            )
            for field in header_fields:
                if field not in data.model_fields_set:
                    continue
                value = getattr(data, field)
                # 客户端可能丢系统标记；人工附件先落库，系统 PDF 事务外重生成
                if field == "attachments":
                    value = keep_manual_attachments(value)
                update_fields[field] = value
            if data.items is not None:
                await PurchaseInquiryItem.filter(tenant_id=tenant_id, inquiry_id=inquiry_id).delete()
                total_qty = Decimal(0)
                for item in data.items:
                    total_qty += item.quantity
                    await PurchaseInquiryItem.create(
                        tenant_id=tenant_id,
                        inquiry_id=inquiry_id,
                        material_id=item.material_id,
                        material_code=item.material_code,
                        material_name=item.material_name,
                        material_spec=item.material_spec,
                        unit=item.unit or "件",
                        quantity=item.quantity,
                        required_date=item.required_date,
                        source_requisition_item_id=item.source_requisition_item_id,
                        notes=item.notes,
                    )
                update_fields["total_quantity"] = total_qty
            if data.vendors is not None:
                await PurchaseInquiryVendor.filter(tenant_id=tenant_id, inquiry_id=inquiry_id).delete()
                for vendor in data.vendors:
                    await PurchaseInquiryVendor.create(
                        tenant_id=tenant_id,
                        inquiry_id=inquiry_id,
                        supplier_id=vendor.supplier_id,
                        supplier_name=vendor.supplier_name,
                        contact_name=vendor.contact_name,
                        contact_phone=vendor.contact_phone,
                        contact_email=vendor.contact_email,
                        email_notify=bool(vendor.email_notify),
                        status=PurchaseInquiryVendorStatus.INVITED.value,
                        notes=vendor.notes,
                    )
            # 未改 attachments 时先去掉旧系统条目，避免与重生成重复
            if "attachments" not in update_fields:
                update_fields["attachments"] = keep_manual_attachments(inquiry.attachments)
            await inquiry.update_from_dict(update_fields).save()

        await self._sync_vendor_system_attachments(
            tenant_id, inquiry_id, updated_by, require_vendors=False
        )
        return await self.get_inquiry_by_id(tenant_id, inquiry_id)

    async def delete_inquiry(self, tenant_id: int, inquiry_id: int, deleted_by: int) -> None:
        await self._ensure_module_enabled(tenant_id)
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        assert_purchase_inquiry_capability(inquiry, "delete")
        await inquiry.update_from_dict({"deleted_at": resolve_business_datetime(), "updated_by": deleted_by}).save()

    async def _recommend_supplier_ids(self, tenant_id: int, material_ids: List[int]) -> List[int]:
        ids: List[int] = []
        for mid in material_ids:
            cfg = await get_material_source_config(tenant_id, mid)
            inner = (cfg or {}).get("source_config") or {}
            sid = inner.get("default_supplier_id")
            if sid and sid not in ids:
                ids.append(int(sid))
        if not ids and material_ids:
            try:
                cmp_resp = await self.purchase_service.get_price_comparison(tenant_id, material_ids[:5])
                for row in cmp_resp.results or []:
                    for c in row.comparison or []:
                        if c.supplier_id and c.supplier_id not in ids:
                            ids.append(c.supplier_id)
            except Exception as e:
                logger.debug("询价推荐供应商失败: %s", e)
        return ids[:5]

    async def build_inquiry_create_from_requisition_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        *,
        inquiry_name: Optional[str] = None,
        quote_deadline: Optional[date] = None,
        notes: Optional[str] = None,
        supplier_ids: Optional[List[int]] = None,
    ) -> PurchaseInquiryCreate:
        """校验并组装询价单 create 载荷（不写库）。"""
        await self._ensure_module_enabled(tenant_id)
        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可询价采购申请明细")

        pr_items = await PurchaseRequisitionItem.filter(
            tenant_id=tenant_id,
            id__in=selected_ids,
            purchase_order_id__isnull=True,
        ).all()
        if not pr_items:
            raise BusinessLogicError("没有可询价的申请行")

        requisition_ids = sorted({int(i.requisition_id) for i in pr_items})
        requisitions = await PurchaseRequisition.filter(
            tenant_id=tenant_id,
            id__in=requisition_ids,
            deleted_at__isnull=True,
        ).all()
        req_by_id = {int(r.id): r for r in requisitions}
        if len(req_by_id) != len(requisition_ids):
            raise NotFoundError("采购申请不存在")
        for req in requisitions:
            assert_purchase_requisition_capability(req, "push_inquiry")

        await self._assert_requisition_items_not_in_active_inquiry(
            tenant_id, [i.id for i in pr_items if i.id is not None]
        )

        resolved_supplier_ids = list(supplier_ids or [])
        if not resolved_supplier_ids:
            resolved_supplier_ids = await self._recommend_supplier_ids(
                tenant_id, [i.material_id for i in pr_items]
            )
        suppliers = (
            await Supplier.filter(tenant_id=tenant_id, id__in=resolved_supplier_ids).all()
            if resolved_supplier_ids
            else []
        )
        vendor_payload = [{"supplier_id": s.id, "supplier_name": s.name} for s in suppliers]

        from apps.kuaizhizao.schemas.purchase_inquiry import PurchaseInquiryItemCreate, PurchaseInquiryVendorCreate

        primary = req_by_id[requisition_ids[0]]
        return PurchaseInquiryCreate(
            inquiry_name=inquiry_name or f"询价-{primary.requisition_code}",
            tax_rate=Decimal("0"),
            quote_deadline=quote_deadline,
            source_type="PurchaseRequisition",
            source_id=primary.id,
            source_code=primary.requisition_code,
            department_id=getattr(primary, "department_id", None),
            department_name=getattr(primary, "department_name", None),
            notes=notes,
            items=[
                PurchaseInquiryItemCreate(
                    material_id=i.material_id,
                    material_code=i.material_code,
                    material_name=i.material_name,
                    material_spec=i.material_spec,
                    unit=i.unit or "件",
                    quantity=i.quantity,
                    required_date=i.required_date,
                    source_requisition_item_id=i.id,
                    notes=i.notes,
                )
                for i in pr_items
            ],
            vendors=[PurchaseInquiryVendorCreate(**v) for v in vendor_payload],
        )

    async def draft_inquiry_from_requisition_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        *,
        inquiry_name: Optional[str] = None,
        quote_deadline: Optional[date] = None,
        notes: Optional[str] = None,
        supplier_ids: Optional[List[int]] = None,
    ) -> Dict[str, Any]:
        selected_ids = [int(v) for v in item_ids if v is not None]
        create_data = await self.build_inquiry_create_from_requisition_items(
            tenant_id,
            selected_ids,
            inquiry_name=inquiry_name,
            quote_deadline=quote_deadline,
            notes=notes,
            supplier_ids=supplier_ids,
        )
        return {
            "target_type": "purchase_inquiry",
            "source_type": "purchase_requisition",
            "create_payload": create_data.model_dump(by_alias=True, mode="json"),
            "document_flow": {
                "documentFlowSourceType": "purchase_requisition_items",
                "documentFlowRequisitionItemIds": selected_ids,
            },
        }

    async def _link_purchase_requisitions_to_inquiry(
        self,
        tenant_id: int,
        inquiry_id: int,
        inquiry_code: str,
        inquiry_name: Optional[str],
        requisition_ids: List[int],
        req_by_id: Dict[int, PurchaseRequisition],
        created_by: int,
    ) -> None:
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

        for rid in requisition_ids:
            req = req_by_id.get(rid)
            if not req:
                continue
            try:
                await DocumentRelationNewService().create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="purchase_requisition",
                        source_id=rid,
                        source_code=req.requisition_code,
                        source_name=req.requisition_name or req.requisition_code,
                        target_type="purchase_inquiry",
                        target_id=inquiry_id,
                        target_code=inquiry_code,
                        target_name=inquiry_name or inquiry_code,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="采购申请下推询价单",
                    ),
                    created_by=created_by,
                )
            except Exception as e:
                logger.warning("创建采购申请→询价单 单据关联失败: %s", e)

    async def _finalize_document_flow_after_create(
        self,
        tenant_id: int,
        inquiry_data: PurchaseInquiryCreate,
        inquiry: PurchaseInquiryResponse,
        created_by: int,
    ) -> None:
        source_type = (getattr(inquiry_data, "document_flow_source_type", None) or "").strip()
        if source_type != "purchase_requisition_items":
            return
        item_ids = getattr(inquiry_data, "document_flow_requisition_item_ids", None) or []
        if not item_ids:
            return
        pr_items = await PurchaseRequisitionItem.filter(
            tenant_id=tenant_id, id__in=[int(v) for v in item_ids]
        ).all()
        if not pr_items:
            return
        requisition_ids = sorted({int(i.requisition_id) for i in pr_items})
        requisitions = await PurchaseRequisition.filter(
            tenant_id=tenant_id,
            id__in=requisition_ids,
            deleted_at__isnull=True,
        ).all()
        req_by_id = {int(r.id): r for r in requisitions}
        await self._link_purchase_requisitions_to_inquiry(
            tenant_id=tenant_id,
            inquiry_id=int(inquiry.id),
            inquiry_code=inquiry.inquiry_code,
            inquiry_name=inquiry.inquiry_name,
            requisition_ids=requisition_ids,
            req_by_id=req_by_id,
            created_by=created_by,
        )

    async def create_from_requisition(
        self,
        tenant_id: int,
        requisition_id: int,
        data: CreateFromRequisitionRequest,
        created_by: int,
    ) -> PurchaseInquiryResponse:
        await self._ensure_module_enabled(tenant_id)
        req = await PurchaseRequisition.get_or_none(
            tenant_id=tenant_id, id=requisition_id, deleted_at__isnull=True
        )
        if not req:
            raise NotFoundError(f"采购申请不存在: {requisition_id}")

        create_data = await self.build_inquiry_create_from_requisition_items(
            tenant_id,
            data.item_ids,
            inquiry_name=data.inquiry_name or f"询价-{req.requisition_code}",
            quote_deadline=data.quote_deadline,
            notes=data.notes,
            supplier_ids=data.supplier_ids,
        )
        inquiry = await self.create_inquiry(tenant_id, create_data, created_by)
        req_by_id = {int(req.id): req}
        await self._link_purchase_requisitions_to_inquiry(
            tenant_id=tenant_id,
            inquiry_id=int(inquiry.id),
            inquiry_code=inquiry.inquiry_code,
            inquiry_name=inquiry.inquiry_name,
            requisition_ids=[int(requisition_id)],
            req_by_id=req_by_id,
            created_by=created_by,
        )
        return inquiry

    async def create_from_requisition_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
    ) -> PurchaseInquiryResponse:
        """按申请行 id 建一张询价单，可跨多张采购申请。"""
        create_data = await self.build_inquiry_create_from_requisition_items(tenant_id, item_ids)
        inquiry = await self.create_inquiry(tenant_id, create_data, created_by)
        pr_items = await PurchaseRequisitionItem.filter(
            tenant_id=tenant_id, id__in=[int(v) for v in item_ids if v is not None]
        ).all()
        requisition_ids = sorted({int(i.requisition_id) for i in pr_items})
        requisitions = await PurchaseRequisition.filter(
            tenant_id=tenant_id,
            id__in=requisition_ids,
            deleted_at__isnull=True,
        ).all()
        req_by_id = {int(r.id): r for r in requisitions}
        await self._link_purchase_requisitions_to_inquiry(
            tenant_id=tenant_id,
            inquiry_id=int(inquiry.id),
            inquiry_code=inquiry.inquiry_code,
            inquiry_name=inquiry.inquiry_name,
            requisition_ids=requisition_ids,
            req_by_id=req_by_id,
            created_by=created_by,
        )
        return inquiry

    @staticmethod
    async def _assert_requisition_items_not_in_active_inquiry(
        tenant_id: int, requisition_item_ids: List[int]
    ) -> None:
        if not requisition_item_ids:
            return
        active_items = await PurchaseInquiryItem.filter(
            tenant_id=tenant_id,
            source_requisition_item_id__in=requisition_item_ids,
            purchase_order_id__isnull=True,
        ).all()
        if not active_items:
            return
        inquiry_ids = {i.inquiry_id for i in active_items}
        active_inquiries = await PurchaseInquiry.filter(
            tenant_id=tenant_id,
            id__in=list(inquiry_ids),
            deleted_at__isnull=True,
            status__in=list(INQUIRY_ACTIVE_STATUSES),
        ).all()
        if active_inquiries:
            codes = ", ".join(i.inquiry_code for i in active_inquiries)
            raise BusinessLogicError(f"所选采购申请行已在进行中的询价单（{codes}），不可重复下推或直转采购订单")

    async def _send_vendor_notify_emails_on_quoting(
        self,
        tenant_id: int,
        inquiry: PurchaseInquiry,
    ) -> None:
        """
        进入询价中前：对勾选邮件通知的受邀供应商，经消息渠道邮件配置发信，并附带该供应商系统 PDF。
        任一家失败则抛错，调用方不得改状态。
        """
        from apps.kuaizhizao.services.purchase_inquiry_vendor_pdf import is_vendor_system_attachment
        from core.services.file.file_service import FileService
        from core.services.messaging.message_config_service import MessageConfigService

        vendors = await PurchaseInquiryVendor.filter(
            tenant_id=tenant_id, inquiry_id=inquiry.id
        ).order_by("id")
        notify_vendors = [v for v in vendors if bool(getattr(v, "email_notify", False))]
        if not notify_vendors:
            return

        missing_email = [
            (v.supplier_name or str(v.supplier_id) or "供应商")
            for v in notify_vendors
            if not str(getattr(v, "contact_email", None) or "").strip()
        ]
        if missing_email:
            raise BusinessLogicError(
                "以下供应商已勾选邮件通知但未填写邮箱：" + "、".join(missing_email)
            )

        mail_config = await MessageConfigService.resolve_active_config(tenant_id, "email")
        if not mail_config or not mail_config.config:
            raise BusinessLogicError(
                "未配置可用的邮件消息渠道，请先在系统配置「消息渠道」中新增并启用邮件配置"
            )

        attachments_raw = inquiry.attachments if isinstance(inquiry.attachments, list) else []
        system_by_supplier: Dict[int, Dict[str, Any]] = {}
        for entry in attachments_raw:
            if not is_vendor_system_attachment(entry) or not isinstance(entry, dict):
                continue
            sid = entry.get("supplier_id")
            try:
                sid_int = int(sid) if sid is not None else None
            except (TypeError, ValueError):
                sid_int = None
            if sid_int is None:
                continue
            system_by_supplier[sid_int] = entry

        inquiry_label = inquiry.inquiry_name or inquiry.inquiry_code
        for vendor in notify_vendors:
            to_email = str(vendor.contact_email or "").strip()
            supplier_label = vendor.supplier_name or str(vendor.supplier_id) or "供应商"
            att_entry = system_by_supplier.get(int(vendor.supplier_id)) if vendor.supplier_id else None
            if not att_entry or not str(att_entry.get("uid") or "").strip():
                raise BusinessLogicError(
                    f"供应商「{supplier_label}」缺少系统询价附件，无法发送邮件通知"
                )
            file_uuid = str(att_entry["uid"]).strip()
            file_name = str(att_entry.get("name") or f"{inquiry.inquiry_code}-{supplier_label}.pdf")
            try:
                pdf_bytes = await FileService.get_file_content(tenant_id, file_uuid)
            except Exception as exc:
                raise BusinessLogicError(
                    f"读取供应商「{supplier_label}」询价附件失败：{exc}"
                ) from exc

            subject = f"采购询价单 {inquiry.inquiry_code} - {inquiry_label}"
            body = (
                f"您好：\n\n"
                f"现邀请贵司参与采购询价。\n"
                f"询价单号：{inquiry.inquiry_code}\n"
                f"询价名称：{inquiry_label}\n"
                f"报价截止日期：{inquiry.quote_deadline or '（未填写）'}\n\n"
                f"询价单 PDF 见附件，请查收。\n"
            )
            success, _message, error = await MessageConfigService._send_email(
                mail_config.config or {},
                to_email,
                subject=subject,
                content=body,
                attachments=[
                    {
                        "filename": file_name,
                        "content": pdf_bytes,
                        "subtype": "pdf",
                    }
                ],
            )
            if not success:
                raise BusinessLogicError(
                    f"向供应商「{supplier_label}」({to_email}) 发送询价邮件失败："
                    f"{error or _message or '未知错误'}"
                )

    async def publish_inquiry(self, tenant_id: int, inquiry_id: int, user_id: int) -> PurchaseInquiryResponse:
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        if inquiry.status != PurchaseInquiryStatus.DRAFT.value:
            raise BusinessLogicError("只有草稿状态的询价单可发布")
        items = await PurchaseInquiryItem.filter(tenant_id=tenant_id, inquiry_id=inquiry_id).count()
        if items == 0:
            raise BusinessLogicError("询价单无明细，无法发布")
        audit_required = await self.business_config_service.check_audit_required(tenant_id, "purchase_inquiry")
        if audit_required and inquiry.review_status != ReviewStatus.APPROVED.value:
            raise BusinessLogicError("询价单需审核通过后方可发布")

        # 先同步系统附件；失败则不改状态（禁止半发布）
        inquiry = await self._sync_vendor_system_attachments(
            tenant_id, inquiry_id, user_id, require_vendors=True
        )
        # 进入询价中前发邮件；失败则保持草稿
        await self._send_vendor_notify_emails_on_quoting(tenant_id, inquiry)
        await inquiry.update_from_dict({
            "status": PurchaseInquiryStatus.QUOTING.value,
            "updated_by": user_id,
            "updated_by_name": (await self.get_user_info(user_id))["name"],
        }).save()
        return await self.get_inquiry_by_id(tenant_id, inquiry_id)

    async def close_quoting(self, tenant_id: int, inquiry_id: int, user_id: int) -> PurchaseInquiryResponse:
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        if inquiry.status != PurchaseInquiryStatus.QUOTING.value:
            raise BusinessLogicError("只有询价中状态的询价单可截止")
        await inquiry.update_from_dict({
            "status": PurchaseInquiryStatus.PENDING_COMPARE.value,
            "updated_by": user_id,
            "updated_by_name": (await self.get_user_info(user_id))["name"],
        }).save()
        return await self.get_inquiry_by_id(tenant_id, inquiry_id)

    async def upsert_supplier_quote(
        self,
        tenant_id: int,
        inquiry_id: int,
        data: UpsertSupplierQuoteRequest,
        user_id: int,
    ) -> PurchaseSupplierQuoteResponse:
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        if inquiry.status not in (
            PurchaseInquiryStatus.QUOTING.value,
            PurchaseInquiryStatus.PENDING_COMPARE.value,
        ):
            raise BusinessLogicError("当前状态不可录入报价")
        vendor = await PurchaseInquiryVendor.get_or_none(
            tenant_id=tenant_id, inquiry_id=inquiry_id, supplier_id=data.supplier_id
        )
        if not vendor:
            raise BusinessLogicError("该供应商不在受邀列表中")
        supplier = await Supplier.get_or_none(tenant_id=tenant_id, id=data.supplier_id)
        supplier_name = data.supplier_name or (supplier.name if supplier else vendor.supplier_name)

        async with in_transaction():
            quote = await PurchaseSupplierQuote.get_or_none(
                tenant_id=tenant_id,
                inquiry_id=inquiry_id,
                supplier_id=data.supplier_id,
                deleted_at__isnull=True,
            )
            if not quote:
                quote = await PurchaseSupplierQuote.create(
                    tenant_id=tenant_id,
                    inquiry_id=inquiry_id,
                    supplier_id=data.supplier_id,
                    supplier_name=supplier_name,
                    quote_date=data.quote_date or date.today(),
                    valid_until=data.valid_until,
                    status=PurchaseSupplierQuoteStatus.SUBMITTED.value,
                    submission_channel=PurchaseSupplierQuoteChannel.INTERNAL.value,
                    entered_by=user_id,
                    notes=data.notes,
                    created_by=user_id,
                    updated_by=user_id,
                )
            else:
                await quote.update_from_dict({
                    "supplier_name": supplier_name,
                    "quote_date": data.quote_date or quote.quote_date or date.today(),
                    "valid_until": data.valid_until,
                    "status": PurchaseSupplierQuoteStatus.SUBMITTED.value,
                    "notes": data.notes,
                    "updated_by": user_id,
                }).save()

            await PurchaseSupplierQuoteItem.filter(tenant_id=tenant_id, quote_id=quote.id).delete()
            from apps.kuaizhizao.utils.document_amount_write import line_total_qty_unit_price
            from core.utils.amount_precision import quantize_business_amount

            total_amount = Decimal(0)
            inquiry_item_ids = {i.id for i in await PurchaseInquiryItem.filter(tenant_id=tenant_id, inquiry_id=inquiry_id).all()}
            for row in data.items:
                if row.inquiry_item_id not in inquiry_item_ids:
                    raise BusinessLogicError(f"询价明细不存在: {row.inquiry_item_id}")
                line_amount = line_total_qty_unit_price(
                    row.quoted_quantity or 0,
                    row.unit_price or 0,
                )
                total_amount += line_amount
                await PurchaseSupplierQuoteItem.create(
                    tenant_id=tenant_id,
                    quote_id=quote.id,
                    inquiry_item_id=row.inquiry_item_id,
                    quoted_quantity=row.quoted_quantity or Decimal(0),
                    unit_price=row.unit_price or Decimal(0),
                    delivery_date=row.delivery_date,
                    lead_time_days=row.lead_time_days,
                    notes=row.notes,
                )
            await quote.update_from_dict(
                {"total_amount": quantize_business_amount(total_amount, 2)}
            ).save()
            await vendor.update_from_dict({
                "status": PurchaseInquiryVendorStatus.QUOTED.value,
                "quoted_at": resolve_business_datetime(),
            }).save()

        q_items = await PurchaseSupplierQuoteItem.filter(tenant_id=tenant_id, quote_id=quote.id).all()
        return PurchaseSupplierQuoteResponse.model_validate({
            **{k: getattr(quote, k) for k in quote._meta.fields_map if hasattr(quote, k)},
            "items": [PurchaseSupplierQuoteItemResponse.model_validate(i) for i in q_items],
        })

    async def get_comparison_matrix(self, tenant_id: int, inquiry_id: int) -> ComparisonMatrixResponse:
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        items, vendors, quotes = await asyncio.gather(
            PurchaseInquiryItem.filter(tenant_id=tenant_id, inquiry_id=inquiry_id).all(),
            PurchaseInquiryVendor.filter(tenant_id=tenant_id, inquiry_id=inquiry_id).all(),
            PurchaseSupplierQuote.filter(
                tenant_id=tenant_id, inquiry_id=inquiry_id, deleted_at__isnull=True
            ).all(),
        )
        quote_by_supplier = {q.supplier_id: q for q in quotes}
        quote_ids = [int(q.id) for q in quotes]
        quote_item_map: Dict[Tuple[int, int], Any] = {}
        if quote_ids:
            all_quote_items = await PurchaseSupplierQuoteItem.filter(
                tenant_id=tenant_id, quote_id__in=quote_ids
            ).all()
            for qi in all_quote_items:
                quote_item_map[(int(qi.quote_id), int(qi.inquiry_item_id))] = qi
        rows: List[ComparisonRow] = []
        for item in items:
            cells: List[ComparisonCell] = []
            prices: List[Decimal] = []
            for vendor in vendors:
                quote = quote_by_supplier.get(vendor.supplier_id)
                qi = (
                    quote_item_map.get((int(quote.id), int(item.id)))
                    if quote
                    else None
                )
                price = qi.unit_price if qi else None
                if price is not None and price > 0:
                    prices.append(price)
                cells.append(ComparisonCell(
                    quote_item_id=qi.id if qi else None,
                    quote_id=quote.id if quote else None,
                    supplier_id=vendor.supplier_id,
                    supplier_name=vendor.supplier_name,
                    unit_price=price,
                    quoted_quantity=qi.quoted_quantity if qi else None,
                    delivery_date=qi.delivery_date if qi else None,
                    lead_time_days=qi.lead_time_days if qi else None,
                    is_awarded=bool(qi and qi.is_awarded),
                ))
            min_price = min(prices) if prices else None
            for cell in cells:
                if min_price is not None and cell.unit_price == min_price:
                    cell.is_lowest_price = True
            rows.append(ComparisonRow(
                inquiry_item_id=item.id,
                material_id=item.material_id,
                material_code=item.material_code,
                material_name=item.material_name,
                quantity=item.quantity,
                required_date=item.required_date,
                cells=cells,
            ))
        return ComparisonMatrixResponse(
            inquiry_id=inquiry_id,
            suppliers=[PurchaseInquiryVendorResponse.model_validate(v) for v in vendors],
            rows=rows,
        )

    async def award_quotes(
        self, tenant_id: int, inquiry_id: int, data: AwardQuotesRequest, user_id: int
    ) -> PurchaseInquiryResponse:
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        if inquiry.status not in (
            PurchaseInquiryStatus.PENDING_COMPARE.value,
            PurchaseInquiryStatus.QUOTING.value,
            PurchaseInquiryStatus.AWARDED.value,
        ):
            raise BusinessLogicError("当前状态不可定标")
        if not data.awards:
            raise BusinessLogicError("请至少选择一行中标报价")

        is_supplement = inquiry.status == PurchaseInquiryStatus.AWARDED.value
        async with in_transaction():
            if not is_supplement:
                quote_ids = await PurchaseSupplierQuote.filter(
                    tenant_id=tenant_id, inquiry_id=inquiry_id, deleted_at__isnull=True
                ).values_list("id", flat=True)
                if quote_ids:
                    await PurchaseSupplierQuoteItem.filter(
                        tenant_id=tenant_id, quote_id__in=quote_ids
                    ).update(is_awarded=False)
            for award in data.awards:
                qi = await PurchaseSupplierQuoteItem.get_or_none(
                    tenant_id=tenant_id, id=award["quote_item_id"]
                )
                if not qi:
                    raise NotFoundError(f"报价行不存在: {award['quote_item_id']}")
                quote = await PurchaseSupplierQuote.get_or_none(tenant_id=tenant_id, id=qi.quote_id)
                if not quote or quote.inquiry_id != inquiry_id:
                    raise BusinessLogicError("报价行不属于当前询价单")
                inq_item = await PurchaseInquiryItem.get_or_none(
                    tenant_id=tenant_id, id=award["inquiry_item_id"], inquiry_id=inquiry_id
                )
                if not inq_item:
                    raise NotFoundError(f"询价明细不存在: {award['inquiry_item_id']}")
                if qi.inquiry_item_id != inq_item.id:
                    raise BusinessLogicError("报价行与询价明细不匹配")
                if inq_item.purchase_order_id:
                    raise BusinessLogicError("已转采购订单的询价行不可改定标")
                if is_supplement and inq_item.awarded_supplier_id:
                    if inq_item.awarded_quote_item_id == qi.id:
                        continue
                    raise BusinessLogicError("已定标行不可改选其他报价")
                if is_supplement and not inq_item.awarded_supplier_id:
                    await PurchaseSupplierQuoteItem.filter(
                        tenant_id=tenant_id,
                        inquiry_item_id=inq_item.id,
                    ).update(is_awarded=False)
                await qi.update_from_dict({"is_awarded": True}).save()
                await inq_item.update_from_dict({
                    "awarded_supplier_id": quote.supplier_id,
                    "awarded_quote_item_id": qi.id,
                }).save()
            await inquiry.update_from_dict({
                "status": PurchaseInquiryStatus.AWARDED.value,
                "updated_by": user_id,
                "updated_by_name": (await self.get_user_info(user_id))["name"],
            }).save()
        return await self.get_inquiry_by_id(tenant_id, inquiry_id)

    async def preview_push_to_purchase_order(
        self,
        tenant_id: int,
        inquiry_id: int,
    ) -> Dict[str, Any]:
        """下推采购订单预览：返回已定标且可转单的询价明细及数量门禁，不实际创建。"""
        from apps.kuaizhizao.models import PurchaseOrder, PurchaseOrderItem

        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        assert_purchase_inquiry_capability(inquiry, "push_purchase_order")

        items = await PurchaseInquiryItem.filter(
            tenant_id=tenant_id, inquiry_id=inquiry_id
        ).all()
        item_ids = [int(i.id) for i in items if i.id is not None]

        po_items_back = (
            await PurchaseOrderItem.filter(
                tenant_id=tenant_id,
                source_type="PurchaseInquiry",
                source_id__in=item_ids,
            ).all()
            if item_ids
            else []
        )
        po_item_by_source: Dict[int, PurchaseOrderItem] = {
            int(p.source_id): p for p in po_items_back if p.source_id is not None
        }

        preview_items: List[Dict[str, Any]] = []
        for item in items:
            if not item.awarded_supplier_id or not item.awarded_quote_item_id:
                continue

            linked_po_id = item.purchase_order_id
            linked_po_item_id = item.purchase_order_item_id
            po = (
                await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=linked_po_id)
                if linked_po_id
                else None
            )
            po_item = (
                await PurchaseOrderItem.get_or_none(
                    tenant_id=tenant_id, id=linked_po_item_id
                )
                if linked_po_item_id and po
                else None
            )
            back_po_item = po_item_by_source.get(int(item.id)) if item.id is not None else None
            if not po_item and back_po_item:
                po_item = back_po_item
                po = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=back_po_item.order_id)
                await item.update_from_dict({
                    "purchase_order_id": po.id if po else None,
                    "purchase_order_item_id": back_po_item.id,
                }).save()
                linked_po_id = po.id if po else None
            elif linked_po_id and (not po or not po_item):
                await item.update_from_dict({
                    "purchase_order_id": None,
                    "purchase_order_item_id": None,
                }).save()
                linked_po_id = None
                po_item = None

            quote_item = await PurchaseSupplierQuoteItem.get_or_none(
                tenant_id=tenant_id, id=item.awarded_quote_item_id
            )
            qty = float(
                quote_item.quoted_quantity
                if quote_item and quote_item.quoted_quantity
                else (item.quantity or 0)
            )
            if qty <= 0:
                continue

            pushed = 0.0
            if linked_po_id and po_item:
                pushed = float(po_item.ordered_quantity or qty)

            max_push = 0.0 if (linked_po_id and po_item) else qty
            if max_push <= 0 and pushed <= 0:
                continue

            preview_items.append(
                {
                    "item_id": int(item.id),
                    "material_id": item.material_id,
                    "material_code": item.material_code,
                    "material_name": item.material_name,
                    "material_spec": item.material_spec,
                    "unit": item.unit,
                    "quantity": qty,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                    "awarded_supplier_id": item.awarded_supplier_id,
                    "required_date": str(item.required_date) if item.required_date else None,
                }
            )

        pushable_count = sum(
            1 for row in preview_items if float(row.get("max_push_quantity") or 0) > 0
        )
        has_blocking = pushable_count == 0
        return {
            "target_type": "purchase_order",
            "inquiry_id": inquiry_id,
            "inquiry_code": inquiry.inquiry_code,
            "summary": (
                f"请选择本次要下推的已定标询价明细（{pushable_count}/{len(preview_items)} 行可下推）"
                if not has_blocking
                else "当前询价单无可下推明细"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": (
                "purchase_inquiry.push_purchase_order.no_lines" if has_blocking else None
            ),
            "tip": "系统将按定标供应商与报价数量自动生成采购订单，并按供应商拆单。",
        }

    async def _occupied_purchase_order_qty_by_inquiry_item_ids(
        self,
        tenant_id: int,
        item_ids: List[int],
    ) -> Tuple[Dict[int, Decimal], Dict[int, Decimal]]:
        """按询价行汇总下游采购订单占用（含草稿；删除的 PO 不计）。返回 (主, 副)。"""
        if not item_ids:
            return {}, {}
        from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem

        pois = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            source_id__in=item_ids,
            deleted_at__isnull=True,
        ).all()
        if not pois:
            return {}, {}
        order_ids = {int(pi.order_id) for pi in pois if pi.order_id}
        live_order_ids = set(
            await PurchaseOrder.filter(
                tenant_id=tenant_id,
                id__in=list(order_ids),
                deleted_at__isnull=True,
            ).values_list("id", flat=True)
        )
        occupied: Dict[int, Decimal] = {}
        occupied_aux: Dict[int, Decimal] = {}
        for pi in pois:
            if int(pi.order_id or 0) not in live_order_ids:
                continue
            if not is_purchase_inquiry_source_type(getattr(pi, "source_type", None)):
                continue
            sid = int(pi.source_id or 0)
            if sid <= 0:
                continue
            occupied[sid] = occupied.get(sid, Decimal("0")) + Decimal(
                str(pi.ordered_quantity or 0)
            )
            if getattr(pi, "aux_quantity", None) is not None:
                occupied_aux[sid] = occupied_aux.get(sid, Decimal("0")) + Decimal(
                    str(pi.aux_quantity or 0)
                )
        return occupied, occupied_aux

    async def list_purchase_order_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        inquiry_id: Optional[int] = None,
        pullable_only: bool = True,
    ) -> Dict[str, Any]:
        """已定标询价开口行：可转采购订单的剩余明细。"""
        inq_query = PurchaseInquiry.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if inquiry_id is not None:
            inq_query = inq_query.filter(id=int(inquiry_id))
        inquiries = await inq_query.only("id", "inquiry_code", "status", "inquiry_date")
        inq_by_id = {int(r.id): r for r in inquiries}
        if not inq_by_id:
            return {"data": [], "total": 0}

        items = await PurchaseInquiryItem.filter(
            tenant_id=tenant_id,
            inquiry_id__in=list(inq_by_id.keys()),
        ).all()
        item_ids = [int(i.id) for i in items if i.id is not None]
        occupied_po, occupied_po_aux = await self._occupied_purchase_order_qty_by_inquiry_item_ids(
            tenant_id, item_ids
        )

        kw = (keyword or "").strip().lower()
        lines: List[Dict[str, Any]] = []
        for item in items:
            inquiry = inq_by_id.get(int(item.inquiry_id))
            if not inquiry:
                continue
            can_push = derive_purchase_inquiry_capabilities(inquiry).push_purchase_order.allowed
            qty = float(item.quantity or 0)
            if qty <= 0:
                continue
            awarded = bool(item.awarded_supplier_id)
            item_id = int(item.id) if item.id is not None else 0
            from apps.kuaizhizao.utils.pull_open_line_quantity import (
                build_partial_push_qty_triplet,
                enrich_pull_line_from_source_item,
            )

            line_fully = bool(item.purchase_order_id or not awarded)
            if line_fully:
                qty_s, pushed, remaining = build_partial_push_qty_triplet(
                    qty, qty, line_fully_pushed=True
                )
                occ_aux = qty
            else:
                occ = float(occupied_po.get(item_id, Decimal("0")))
                qty_s, pushed, remaining = build_partial_push_qty_triplet(qty, occ)
                occ_aux = float(occupied_po_aux.get(item_id, Decimal("0")))
            selectable = can_push and remaining > 0
            if pullable_only and not selectable:
                continue
            material_code = str(item.material_code or "").strip()
            material_name = str(item.material_name or "").strip()
            material_spec = str(item.material_spec or "").strip()
            if kw:
                haystack = " ".join([material_code, material_name, material_spec]).lower()
                if kw not in haystack:
                    continue
            inquiry_date = getattr(inquiry, "inquiry_date", None)
            document_date = str(inquiry_date)[:10] if inquiry_date else None
            row: Dict[str, Any] = {
                "id": int(item.id),
                "inquiry_id": int(item.inquiry_id),
                "inquiry_code": inquiry.inquiry_code,
                "document_date": document_date,
                "inquiry_date": document_date,
                "material_id": item.material_id,
                "material_code": material_code,
                "material_name": material_name,
                "material_spec": material_spec or None,
                "unit": item.unit or "件",
                "required_date": str(item.required_date) if item.required_date else None,
                "awarded_supplier_id": item.awarded_supplier_id,
            }
            enrich_pull_line_from_source_item(
                row,
                item,
                suggested_primary=qty_s,
                pushed_primary=pushed,
                remaining_primary=remaining,
                occupied_aux_pushed=occ_aux,
                line_fully_pushed=line_fully,
            )
            lines.append(row)

        lines.sort(key=lambda r: str(r.get("document_date") or ""), reverse=True)
        from apps.kuaizhizao.utils.inventory_helper import paginate_pull_lines_with_stock

        return await paginate_pull_lines_with_stock(tenant_id, lines, skip, limit)

    class _InquiryPoPlan(NamedTuple):
        po_create: PurchaseOrderCreate
        supplier_id: int
        inquiry_item_ids: List[int]
        inquiry_ids: List[int]

    async def plan_purchase_orders_from_inquiry_items(
        self,
        tenant_id: int,
        item_ids: List[int],
    ) -> List["_InquiryPoPlan"]:
        """所选已定标询价行合并为一张采购订单；定标供应商不一致时表头为待定供应商。"""
        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可下推询价明细")

        items = await PurchaseInquiryItem.filter(
            tenant_id=tenant_id,
            id__in=selected_ids,
            purchase_order_id__isnull=True,
            awarded_supplier_id__not_isnull=True,
        ).all()
        if not items:
            raise BusinessLogicError("没有可转单的已定标询价行")

        item_by_id = {int(i.id): i for i in items if i.id is not None}
        ordered_items = [item_by_id[iid] for iid in selected_ids if iid in item_by_id]
        if not ordered_items:
            raise BusinessLogicError("没有可转单的已定标询价行")

        occupied_po, _occupied_po_aux = await self._occupied_purchase_order_qty_by_inquiry_item_ids(
            tenant_id, [int(i.id) for i in ordered_items if i.id is not None]
        )

        inquiry_ids = sorted({int(i.inquiry_id) for i in ordered_items})
        inquiries = await PurchaseInquiry.filter(
            tenant_id=tenant_id,
            id__in=inquiry_ids,
            deleted_at__isnull=True,
        ).all()
        from apps.kuaizhizao.constants.price_type import DEFAULT_PURCHASE_PRICE_TYPE
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            normalize_po_tax_rate_to_percent,
        )
        from apps.kuaizhizao.utils.purchase_order_line_amounts import (
            coalesce_purchase_tax_percent,
            load_price_amount_places,
            split_purchase_entered_line,
        )

        price_places, amount_places = await load_price_amount_places(tenant_id)
        inq_by_id = {int(r.id): r for r in inquiries}
        if len(inq_by_id) != len(inquiry_ids):
            raise NotFoundError("询价单不存在")
        for inquiry in inquiries:
            assert_purchase_inquiry_capability(inquiry, "push_purchase_order")

        awarded_supplier_ids = {
            int(i.awarded_supplier_id)
            for i in ordered_items
            if i.awarded_supplier_id is not None
        }
        supplier_rows = (
            await Supplier.filter(tenant_id=tenant_id, id__in=list(awarded_supplier_ids)).all()
            if awarded_supplier_ids
            else []
        )
        supplier_by_id = {s.id: s for s in supplier_rows}
        for sid in awarded_supplier_ids:
            if sid not in supplier_by_id:
                raise NotFoundError(f"供应商不存在: {sid}")

        if len(awarded_supplier_ids) == 1:
            supplier_id = next(iter(awarded_supplier_ids))
            supplier_name = supplier_by_id[supplier_id].name
        else:
            supplier_id = 0
            supplier_name = "待定供应商"

        today = to_site_date(resolve_business_datetime())
        max_required = max((i.required_date or today for i in ordered_items), default=today)
        source_inq_ids = sorted({int(i.inquiry_id) for i in ordered_items})
        primary = inq_by_id[source_inq_ids[0]]
        source_codes = " ".join(inq_by_id[iid].inquiry_code for iid in source_inq_ids)
        po_items: List[PurchaseOrderItemCreate] = []
        line_inquiry_item_ids: List[int] = []

        for item in ordered_items:
            line_qty = Decimal(str(item.quantity or 0))
            occupied = occupied_po.get(int(item.id or 0), Decimal("0"))
            remaining = line_qty - occupied
            if remaining <= 0:
                continue
            quote_item = await PurchaseSupplierQuoteItem.get_or_none(
                tenant_id=tenant_id, id=item.awarded_quote_item_id
            )
            unit_price = quote_item.unit_price if quote_item else Decimal(0)
            quoted = (
                Decimal(str(quote_item.quoted_quantity))
                if quote_item and quote_item.quoted_quantity
                else line_qty
            )
            qty = min(remaining, quoted) if quoted > 0 else remaining
            if qty <= 0:
                continue
            delivery = quote_item.delivery_date if quote_item else item.required_date
            inq = inq_by_id[int(item.inquiry_id)]
            raw_tax = getattr(inq, "tax_rate", None)
            tax_pct = (
                coalesce_purchase_tax_percent()
                if raw_tax is None
                else normalize_po_tax_rate_to_percent(raw_tax)
            )
            unit, excl, _tax, _incl = split_purchase_entered_line(
                qty,
                unit_price,
                tax_pct,
                DEFAULT_PURCHASE_PRICE_TYPE,
                price_places=price_places,
                amount_places=amount_places,
            )
            po_items.append(
                PurchaseOrderItemCreate(
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    material_spec=item.material_spec,
                    ordered_quantity=qty,
                    unit=item.unit or "件",
                    unit_price=unit,
                    display_unit_price=unit,
                    total_price=excl,
                    tax_rate=tax_pct,
                    received_quantity=Decimal(0),
                    outstanding_quantity=qty,
                    required_date=delivery or max_required,
                    source_type="PurchaseInquiry",
                    source_id=item.id,
                    notes=item.notes,
                )
            )
            if item.id is not None:
                line_inquiry_item_ids.append(int(item.id))

        if not po_items:
            raise BusinessLogicError("所选明细的剩余可转数量均为 0，无法生成采购订单")

        po_create = PurchaseOrderCreate(
            supplier_id=supplier_id,
            supplier_name=supplier_name,
            order_date=today,
            delivery_date=max_required,
            order_type="标准采购",
            status=DocumentStatus.DRAFT.value,
            price_type=DEFAULT_PURCHASE_PRICE_TYPE,
            source_type="PurchaseInquiry",
            source_id=primary.id,
            department_id=getattr(primary, "department_id", None),
            department_name=getattr(primary, "department_name", None),
            notes=f"由询价单{source_codes}转单生成",
            items=po_items,
        )
        return [
            self._InquiryPoPlan(
                po_create=po_create,
                supplier_id=supplier_id,
                inquiry_item_ids=line_inquiry_item_ids,
                inquiry_ids=source_inq_ids,
            )
        ]

    async def draft_purchase_orders_from_inquiry_convert(
        self,
        tenant_id: int,
        item_ids: List[int],
    ) -> Dict[str, Any]:
        plans = await self.plan_purchase_orders_from_inquiry_items(tenant_id, item_ids)
        drafts: List[Dict[str, Any]] = []
        for plan in plans:
            drafts.append(
                {
                    "create_payload": plan.po_create.model_dump(by_alias=True, mode="json"),
                    "document_flow": {
                        "documentFlowSourceType": "purchase_inquiry_items",
                        "documentFlowInquiryItemIds": plan.inquiry_item_ids,
                    },
                    "supplier_id": plan.supplier_id,
                    "inquiry_ids": plan.inquiry_ids,
                }
            )
        return {
            "target_type": "purchase_order",
            "source_type": "purchase_inquiry",
            "drafts": drafts,
        }

    async def _refresh_inquiry_statuses_after_po_links(
        self,
        tenant_id: int,
        inquiry_ids: List[int],
        inq_by_id: Dict[int, PurchaseInquiry],
        created_by: int,
    ) -> None:
        if not inquiry_ids:
            return
        user_info = await self.get_user_info(created_by)
        for iid in inquiry_ids:
            inquiry = inq_by_id.get(iid)
            if not inquiry:
                continue
            remaining = await PurchaseInquiryItem.filter(
                tenant_id=tenant_id, inquiry_id=iid, purchase_order_id__isnull=True
            ).count()
            new_status = (
                PurchaseInquiryStatus.CONVERTED.value
                if remaining == 0
                else PurchaseInquiryStatus.AWARDED.value
            )
            await inquiry.update_from_dict({
                "status": new_status,
                "updated_by": created_by,
                "updated_by_name": user_info["name"],
            }).save()

    async def finalize_inquiry_items_after_purchase_order_created(
        self,
        tenant_id: int,
        purchase_order_id: int,
        purchase_order_code: str,
        po_items: Sequence[Any],
        inquiry_item_ids: List[int],
        created_by: int,
    ) -> None:
        if not inquiry_item_ids:
            return
        inquiry_items = await PurchaseInquiryItem.filter(
            tenant_id=tenant_id, id__in=[int(v) for v in inquiry_item_ids]
        ).all()
        if not inquiry_items:
            return

        po_by_inquiry_item_id: Dict[int, Any] = {}
        for po_item in po_items:
            src_id = getattr(po_item, "source_id", None)
            if (
                src_id is not None
                and is_purchase_inquiry_source_type(getattr(po_item, "source_type", None))
            ):
                po_by_inquiry_item_id[int(src_id)] = po_item

        inquiry_ids = sorted({int(i.inquiry_id) for i in inquiry_items})
        inquiries = await PurchaseInquiry.filter(
            tenant_id=tenant_id,
            id__in=inquiry_ids,
            deleted_at__isnull=True,
        ).all()
        inq_by_id = {int(r.id): r for r in inquiries}

        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

        rel_svc = DocumentRelationNewService()
        relations_created: set[int] = set()

        for item in inquiry_items:
            if item.id is None:
                continue
            po_item = po_by_inquiry_item_id.get(int(item.id))
            po_item_id = getattr(po_item, "id", None) if po_item else None
            await item.update_from_dict({
                "purchase_order_id": purchase_order_id,
                "purchase_order_item_id": po_item_id,
            }).save()
            if item.source_requisition_item_id:
                pr_item = await PurchaseRequisitionItem.get_or_none(
                    tenant_id=tenant_id, id=item.source_requisition_item_id
                )
                if pr_item and not pr_item.purchase_order_id:
                    await pr_item.update_from_dict({
                        "purchase_order_id": purchase_order_id,
                        "purchase_order_item_id": po_item_id,
                        "supplier_id": item.awarded_supplier_id,
                    }).save()
            iid = int(item.inquiry_id)
            if iid in relations_created:
                continue
            inquiry = inq_by_id.get(iid)
            if not inquiry:
                continue
            try:
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="purchase_inquiry",
                        source_id=iid,
                        source_code=inquiry.inquiry_code,
                        source_name=inquiry.inquiry_name or inquiry.inquiry_code,
                        target_type="purchase_order",
                        target_id=purchase_order_id,
                        target_code=purchase_order_code,
                        target_name=purchase_order_code,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="询价单转采购订单",
                    ),
                    created_by=created_by,
                )
                relations_created.add(iid)
            except Exception as e:
                logger.warning("创建询价单→采购订单 单据关联失败: %s", e)

        await self._refresh_inquiry_statuses_after_po_links(
            tenant_id, inquiry_ids, inq_by_id, created_by
        )

    async def _execute_inquiry_po_plans(
        self,
        tenant_id: int,
        plans: List["_InquiryPoPlan"],
        created_by: int,
    ) -> List[Dict[str, Any]]:
        push_mode = await BusinessConfigService().get_push_default_mode(tenant_id)
        push_as_confirm = push_mode == "confirm"
        purchase_orders_out: List[Dict[str, Any]] = []

        for plan in plans:
            po = await self.purchase_service.create_purchase_order(
                tenant_id=tenant_id, order_data=plan.po_create, created_by=created_by
            )
            if push_as_confirm:
                try:
                    po = await self.purchase_service.submit_purchase_order(
                        tenant_id=tenant_id, order_id=po.id, submitted_by=created_by
                    )
                except Exception as e:
                    logger.warning(
                        "询价转单后自动提交采购订单失败: po_id={} err={}",
                        po.id,
                        e,
                    )
            from apps.kuaizhizao.models import PurchaseOrderItem

            po_items = await PurchaseOrderItem.filter(
                tenant_id=tenant_id, order_id=int(po.id)
            ).all()
            await self.finalize_inquiry_items_after_purchase_order_created(
                tenant_id=tenant_id,
                purchase_order_id=int(po.id),
                purchase_order_code=getattr(po, "order_code", str(po.id)),
                po_items=po_items,
                inquiry_item_ids=plan.inquiry_item_ids,
                created_by=created_by,
            )
            purchase_orders_out.append({
                "purchase_order_id": po.id,
                "purchase_order_code": getattr(po, "order_code", str(po.id)),
                "supplier_id": plan.supplier_id,
            })

        return purchase_orders_out

    async def convert_to_purchase_order(
        self,
        tenant_id: int,
        inquiry_id: int,
        data: ConvertInquiryToPORequest,
        created_by: int,
    ) -> Dict[str, Any]:
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        assert_purchase_inquiry_capability(inquiry, "push_purchase_order")

        qs = PurchaseInquiryItem.filter(
            tenant_id=tenant_id,
            inquiry_id=inquiry_id,
            purchase_order_id__isnull=True,
            awarded_supplier_id__not_isnull=True,
        )
        if data.item_ids:
            qs = qs.filter(id__in=data.item_ids)
        items = await qs.all()
        if not items:
            raise BusinessLogicError("没有可转单的已定标询价行")

        selected_ids = [int(i.id) for i in items if i.id is not None]
        plans = await self.plan_purchase_orders_from_inquiry_items(tenant_id, selected_ids)
        purchase_orders_out = await self._execute_inquiry_po_plans(
            tenant_id, plans, created_by
        )
        return {"purchase_orders": purchase_orders_out, "inquiry_id": inquiry_id}

    async def convert_selected_items_to_purchase_orders(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
    ) -> Dict[str, Any]:
        """按询价行 id 转采购订单，可跨多张询价单；同定标供应商合并一张订单。"""
        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可下推询价明细")

        plans = await self.plan_purchase_orders_from_inquiry_items(tenant_id, selected_ids)
        purchase_orders_out = await self._execute_inquiry_po_plans(
            tenant_id, plans, created_by
        )

        first = purchase_orders_out[0]
        msg = (
            f"转单成功，共生成 {len(purchase_orders_out)} 张采购订单"
            if len(purchase_orders_out) > 1
            else "转单成功"
        )
        return {
            "success": True,
            "message": msg,
            "purchase_order_id": first["purchase_order_id"],
            "purchase_order_code": first["purchase_order_code"],
            "purchase_orders": purchase_orders_out,
        }

    async def commit_inquiry(self, tenant_id: int, inquiry_id: int, user_id: int) -> PurchaseInquiryResponse:
        """草稿或已驳回 → 已提交。业务状态仍为草稿，不启动审批。"""
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        if is_submitted_status(str(inquiry.review_status or "")):
            return await self.get_inquiry_by_id(tenant_id, inquiry_id)
        assert_purchase_inquiry_capability(inquiry, "submit")
        user_info = await self.get_user_info(user_id)
        await inquiry.update_from_dict({
            "review_status": DocumentStatus.SUBMITTED.value,
            "reviewer_id": None,
            "reviewer_name": None,
            "review_time": None,
            "review_remarks": None,
            "updated_by": user_id,
            "updated_by_name": user_info["name"],
        }).save()
        return await self.get_inquiry_by_id(tenant_id, inquiry_id)

    async def submit_inquiry_for_review(
        self,
        tenant_id: int,
        inquiry_id: int,
        user_id: int,
        *,
        selected_approver_user_ids: Optional[List[int]] = None,
        selected_approver_by_node: Optional[Dict[str, List[int]]] = None,
    ) -> PurchaseInquiryResponse:
        """已提交 → 待审核，或未开审核时直接审核通过。业务状态保持草稿，发布仍走 publish。"""
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        if not is_submitted_status(str(inquiry.review_status or "")):
            raise BusinessLogicError("请先提交采购询价，再提交审核")
        return await self._enter_inquiry_review(
            tenant_id,
            inquiry,
            user_id,
            selected_approver_user_ids=selected_approver_user_ids,
            selected_approver_by_node=selected_approver_by_node,
        )

    async def submit_inquiry(self, tenant_id: int, inquiry_id: int, user_id: int) -> PurchaseInquiryResponse:
        """内部一次性提交审核。页面提交走 commit_inquiry。"""
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        assert_purchase_inquiry_capability(inquiry, "submit")
        return await self._enter_inquiry_review(tenant_id, inquiry, user_id)

    async def _enter_inquiry_review(
        self,
        tenant_id: int,
        inquiry: PurchaseInquiry,
        user_id: int,
        *,
        selected_approver_user_ids: Optional[List[int]] = None,
        selected_approver_by_node: Optional[Dict[str, List[int]]] = None,
    ) -> PurchaseInquiryResponse:
        inquiry_id = int(inquiry.id)
        audit_required = await self.business_config_service.check_audit_required(tenant_id, "purchase_inquiry")
        user_info = await self.get_user_info(user_id)
        if not audit_required:
            await inquiry.update_from_dict({
                "review_status": ReviewStatus.APPROVED.value,
                "updated_by": user_id,
                "updated_by_name": user_info["name"],
            }).save()
        else:
            from core.services.approval.audit_flow_guard import (
                approval_instance_finished_on_submit,
                start_document_approval_or_raise,
            )

            instance = await start_document_approval_or_raise(
                tenant_id=tenant_id,
                user_id=user_id,
                node_key="purchase_inquiry",
                entity_type="purchase_inquiry",
                entity_id=int(inquiry.id),
                entity_uuid=str(inquiry.uuid),
                title=f"采购询价审批: {inquiry.inquiry_code}",
                content=f"询价单: {inquiry.inquiry_code}",
                doc_label="采购询价",
                selected_approver_user_ids=selected_approver_user_ids,
                selected_approver_by_node=selected_approver_by_node,
            )
            await inquiry.update_from_dict({
                "review_status": DocumentStatus.PENDING_REVIEW.value,
                "updated_by": user_id,
                "updated_by_name": user_info["name"],
            }).save()
            if approval_instance_finished_on_submit(instance):
                return await self.approve_inquiry(
                    tenant_id,
                    inquiry_id,
                    approved=True,
                    user_id=user_id,
                    is_auto_approve=True,
                )
        return await self.get_inquiry_by_id(tenant_id, inquiry_id)

    async def withdraw_inquiry(
        self, tenant_id: int, inquiry_id: int, user_id: int
    ) -> PurchaseInquiryResponse:
        """已提交撤销为草稿审核态；待审核撤回为已提交。业务状态不变。"""
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        assert_purchase_inquiry_capability(inquiry, "withdraw_submit")
        user_info = await self.get_user_info(user_id)
        if is_submitted_status(str(inquiry.review_status or "")):
            await inquiry.update_from_dict({
                "review_status": DocumentStatus.DRAFT.value,
                "reviewer_id": None,
                "reviewer_name": None,
                "review_time": None,
                "review_remarks": None,
                "updated_by": user_id,
                "updated_by_name": user_info["name"],
            }).save()
            return await self.get_inquiry_by_id(tenant_id, inquiry_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        try:
            await ApprovalInstanceService.cancel_approval(
                tenant_id=tenant_id,
                entity_type="purchase_inquiry",
                entity_id=inquiry_id,
                operator_id=user_id,
            )
        except Exception as e:
            logger.exception("取消询价单审批流程失败 inquiry_id={}: {}", inquiry_id, e)
            raise BusinessLogicError("撤回失败：无法取消审批流程，请重试") from e

        await inquiry.update_from_dict({
            "review_status": DocumentStatus.SUBMITTED.value,
            "reviewer_id": None,
            "reviewer_name": None,
            "review_time": None,
            "review_remarks": None,
            "updated_by": user_id,
            "updated_by_name": user_info["name"],
        }).save()
        return await self.get_inquiry_by_id(tenant_id, inquiry_id)

    async def approve_inquiry(
        self,
        tenant_id: int,
        inquiry_id: int,
        approved: bool,
        user_id: int,
        remarks: Optional[str] = None,
        *,
        is_auto_approve: bool = False,
    ) -> PurchaseInquiryResponse:
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        assert_purchase_inquiry_capability(inquiry, "approve")
        audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "purchase_inquiry"
        )
        if not is_auto_approve:
            from core.services.approval.audit_flow_guard import assert_pending_approval_instance

            await assert_pending_approval_instance(
                tenant_id=tenant_id,
                entity_type="purchase_inquiry",
                entity_id=inquiry_id,
                audit_required=audit_required,
                doc_label="采购询价",
                verb="审核" if approved else "驳回",
            )

        from core.services.approval.uni_audit_service import UniAuditService

        async def _do_decide() -> PurchaseInquiryResponse:
            user_info = await self.get_user_info(user_id)
            reviewer_name = user_info["name"]
            row = await PurchaseInquiry.get_or_none(
                tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"询价单不存在: {inquiry_id}")
            await row.update_from_dict({
                "review_status": ReviewStatus.APPROVED.value if approved else ReviewStatus.REJECTED.value,
                "reviewer_id": user_id,
                "reviewer_name": reviewer_name,
                "review_time": resolve_business_datetime(),
                "review_remarks": remarks,
                "updated_by": user_id,
                "updated_by_name": user_info["name"],
            }).save()
            return await self.get_inquiry_by_id(tenant_id, inquiry_id)

        sync_after_flow = False
        if audit_required and not is_auto_approve:
            from core.services.approval.audit_flow_guard import (
                get_approval_gate_status,
                should_sync_doc_after_flow_completed,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="purchase_inquiry",
                entity_id=inquiry_id,
            )
            sync_after_flow = should_sync_doc_after_flow_completed(gate, approve=approved)

        if is_auto_approve or sync_after_flow:
            return await _do_decide()

        if approved:
            result = await UniAuditService.approve_with_flow_fallback(
                tenant_id=tenant_id,
                entity_type="purchase_inquiry",
                entity_id=inquiry_id,
                approver_id=user_id,
                flow_approve=_do_decide,
            )
        else:
            result = await UniAuditService.reject_with_flow_fallback(
                tenant_id=tenant_id,
                entity_type="purchase_inquiry",
                entity_id=inquiry_id,
                approver_id=user_id,
                reason=remarks,
                flow_reject=lambda _reason: _do_decide(),
            )
        return result if result is not None else await self.get_inquiry_by_id(tenant_id, inquiry_id)

    async def withdraw_approval(self, tenant_id: int, inquiry_id: int, user_id: int) -> PurchaseInquiryResponse:
        """撤销审核：一律清空审核态（与草稿撤回一致），须重新提交再审。"""
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )

        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")
        assert_purchase_inquiry_capability(inquiry, "revoke_approval")
        audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "purchase_inquiry"
        )
        _ = resolve_revoke_to_draft_landing_phase(manual_audit_enabled=audit_required)
        await inquiry.update_from_dict({
            "review_status": DocumentStatus.DRAFT.value,
            "reviewer_id": None,
            "reviewer_name": None,
            "review_time": None,
            "review_remarks": None,
            "updated_by": user_id,
            "updated_by_name": (await self.get_user_info(user_id))["name"],
        }).save()
        return await self.get_inquiry_by_id(tenant_id, inquiry_id)

    async def cancel_inquiry(
        self,
        tenant_id: int,
        inquiry_id: int,
        user_id: int,
        reason: Optional[str] = None,
    ) -> PurchaseInquiryResponse:
        """取消询价：未转采购订单的进行中询价可终止。"""
        await self._ensure_module_enabled(tenant_id)
        inquiry = await PurchaseInquiry.get_or_none(
            tenant_id=tenant_id, id=inquiry_id, deleted_at__isnull=True
        )
        if not inquiry:
            raise NotFoundError(f"询价单不存在: {inquiry_id}")

        st = str(inquiry.status or "").strip()
        if st in (
            PurchaseInquiryStatus.CANCELLED.value,
            "已取消",
            "cancelled",
        ):
            raise BusinessLogicError("询价单已取消")
        if st in (
            PurchaseInquiryStatus.CONVERTED.value,
            "已转单",
        ):
            raise BusinessLogicError("已转采购订单的询价单不可取消")

        linked = await PurchaseInquiryItem.filter(
            tenant_id=tenant_id,
            inquiry_id=inquiry_id,
            purchase_order_id__isnull=False,
        ).exists()
        if linked:
            raise BusinessLogicError("已关联采购订单的询价单不可取消")

        user_info = await self.get_user_info(user_id)
        notes = (inquiry.notes or "").strip()
        cancel_reason = (reason or "取消询价，不再转单").strip()
        prefix = f"[取消] {cancel_reason}"
        await inquiry.update_from_dict(
            {
                "status": PurchaseInquiryStatus.CANCELLED.value,
                "notes": f"{prefix}\n{notes}".strip() if notes else prefix,
                "updated_by": user_id,
                "updated_by_name": user_info["name"],
            }
        ).save()
        return await self.get_inquiry_by_id(tenant_id, inquiry_id)
