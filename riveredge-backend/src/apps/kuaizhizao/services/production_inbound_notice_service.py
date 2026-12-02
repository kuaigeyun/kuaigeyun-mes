"""
入库通知单服务
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from tortoise.expressions import Q
from tortoise.transactions import in_transaction

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.models.production_inbound_notice import ProductionInboundNotice
from apps.kuaizhizao.models.production_inbound_notice_item import ProductionInboundNoticeItem
from apps.kuaizhizao.models.work_order import WorkOrder
from apps.kuaizhizao.schemas.production_inbound_notice import (
    ProductionInboundNoticeCreate,
    ProductionInboundNoticeItemCreate,
    ProductionInboundNoticeListPaginatedResponse,
    ProductionInboundNoticeResponse,
    ProductionInboundNoticeUpdate,
    ProductionInboundNoticeWithItemsResponse,
)
from core.utils.timezone_utils import resolve_business_datetime, today_site_str
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError
from infra.services.business_config_service import BusinessConfigService

from apps.kuaizhizao.services.document_action_policy.production_inbound_notice import (
    assert_production_inbound_notice_capability,
    enrich_production_inbound_notice_capabilities_on_response,
)
from apps.kuaizhizao.services.receipt_notice_service import (
    _first_storage_location_for_warehouse,
)

_FINISHED_RECEIPT_OPEN = frozenset({"草稿", "draft", "DRAFT", "待入库"})
_FINISHED_RECEIPT_RECEIVED = frozenset({"已入库", "已完成", "completed", "COMPLETED"})


async def sum_open_production_inbound_notice_qty_for_work_order(
    tenant_id: int,
    work_order_id: int,
) -> Decimal:
    notice_ids = await ProductionInboundNotice.filter(
        tenant_id=tenant_id,
        work_order_id=int(work_order_id),
        deleted_at__isnull=True,
        status__in=["待入库", "已通知"],
    ).values_list("id", flat=True)
    if not notice_ids:
        return Decimal("0")
    items = await ProductionInboundNoticeItem.filter(
        tenant_id=tenant_id,
        notice_id__in=list(notice_ids),
    ).all()
    return sum((Decimal(str(i.notice_quantity or 0)) for i in items), Decimal("0"))


async def sync_production_inbound_notice_status_from_receipt(
    tenant_id: int,
    *,
    finished_goods_receipt_id: Optional[int] = None,
    semi_finished_goods_receipt_id: Optional[int] = None,
    updated_by: Optional[int] = None,
) -> int:
    """入库确认/撤回后同步入库通知单 status。"""
    from apps.kuaizhizao.models.finished_goods_receipt import FinishedGoodsReceipt
    from apps.kuaizhizao.models.semi_finished_goods_receipt import SemiFinishedGoodsReceipt

    receipt = None
    if finished_goods_receipt_id:
        receipt = await FinishedGoodsReceipt.get_or_none(
            tenant_id=tenant_id, id=int(finished_goods_receipt_id), deleted_at__isnull=True
        )
    elif semi_finished_goods_receipt_id:
        receipt = await SemiFinishedGoodsReceipt.get_or_none(
            tenant_id=tenant_id, id=int(semi_finished_goods_receipt_id), deleted_at__isnull=True
        )
    if not receipt:
        return 0

    pr_status = str(receipt.status or "").strip()
    if pr_status in _FINISHED_RECEIPT_RECEIVED:
        new_status = "已入库"
        from_statuses = ("已通知",)
    elif pr_status in _FINISHED_RECEIPT_OPEN:
        new_status = "已通知"
        from_statuses = ("已入库",)
    else:
        return 0

    update_fields: Dict[str, Any] = {"status": new_status}
    if updated_by is not None:
        update_fields["updated_by"] = updated_by

    q = ProductionInboundNotice.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
        status__in=list(from_statuses),
    )
    if finished_goods_receipt_id:
        q = q.filter(finished_goods_receipt_id=int(finished_goods_receipt_id))
    else:
        q = q.filter(semi_finished_goods_receipt_id=int(semi_finished_goods_receipt_id))
    return await q.update(**update_fields)


class ProductionInboundNoticeService(AppBaseService[ProductionInboundNotice]):
    def __init__(self) -> None:
        super().__init__(ProductionInboundNotice)
        self.business_config_service = BusinessConfigService()

    async def _enrich_response(
        self,
        tenant_id: int,
        notice: ProductionInboundNotice,
        response: ProductionInboundNoticeResponse,
    ) -> ProductionInboundNoticeResponse:
        item_count = await ProductionInboundNoticeItem.filter(
            tenant_id=tenant_id, notice_id=notice.id
        ).count()
        has_wh = bool(notice.warehouse_id) or await ProductionInboundNoticeItem.filter(
            tenant_id=tenant_id, notice_id=notice.id, warehouse_id__not_isnull=True
        ).exists()
        return enrich_production_inbound_notice_capabilities_on_response(
            notice,
            response,
            has_items=item_count > 0,
            has_warehouse=has_wh,
            receipt_withdrawable=True,
        )

    async def create_notice(
        self,
        tenant_id: int,
        data: ProductionInboundNoticeCreate,
        created_by: int,
    ) -> ProductionInboundNoticeResponse:
        wo = await WorkOrder.get_or_none(
            tenant_id=tenant_id, id=data.work_order_id, deleted_at__isnull=True
        )
        if not wo:
            raise BusinessLogicError("工单不存在，无法创建入库通知")

        async with in_transaction():
            code = data.notice_code
            if not code:
                code = await self.generate_code(
                    tenant_id, "PRODUCTION_INBOUND_NOTICE_CODE", prefix=f"PIN{today_site_str()}"
                )
            user_info = await self.get_user_info(created_by)
            dump = data.model_dump(
                exclude_unset=True,
                exclude={"items", "notice_code", "review_status"},
            )
            notice = await ProductionInboundNotice.create(
                tenant_id=tenant_id,
                notice_code=code,
                review_status="草稿",
                product_id=wo.product_id,
                product_code=wo.product_code,
                product_name=wo.product_name,
                **dump,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )
            items = data.items or []
            total_qty = Decimal("0")
            for row in items:
                qty = Decimal(str(row.notice_quantity))
                spec = row.material_spec
                if spec is not None and str(spec).strip() == "":
                    spec = None
                await ProductionInboundNoticeItem.create(
                    tenant_id=tenant_id,
                    notice_id=notice.id,
                    material_id=int(row.material_id),
                    material_code=str(row.material_code or ""),
                    material_name=str(row.material_name or ""),
                    material_spec=spec,
                    material_unit=str(row.material_unit or "件"),
                    notice_quantity=qty,
                    receipt_kind=str(row.receipt_kind or "finished_goods"),
                    warehouse_id=row.warehouse_id,
                    warehouse_name=row.warehouse_name,
                    location_id=row.location_id,
                    location_code=row.location_code,
                    work_order_reporting_id=row.work_order_reporting_id,
                    notes=row.notes,
                )
                total_qty += qty
            await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice.id).update(
                total_quantity=total_qty
            )
            notice = await ProductionInboundNotice.get(tenant_id=tenant_id, id=notice.id)
            notice_id = int(notice.id)

        from apps.kuaizhizao.services.manual_create_auto_lifecycle import apply_manual_create_auto_submit

        await apply_manual_create_auto_submit(
            tenant_id=tenant_id,
            node_key="production_inbound_notice",
            entity_id=notice_id,
            operator_id=created_by,
        )
        if await self.business_config_service.auto_notify_warehouse_on_production_inbound_notice(
            tenant_id
        ):
            await self.notify_warehouse(tenant_id, notice_id, created_by)

        refreshed = await ProductionInboundNotice.get(tenant_id=tenant_id, id=notice_id)
        resp = ProductionInboundNoticeResponse.model_validate(refreshed)
        return await self._enrich_response(tenant_id, refreshed, resp)

    async def get_by_id(
        self,
        tenant_id: int,
        notice_id: int,
        *,
        with_items: bool = False,
        viewer_id: Optional[int] = None,
    ) -> ProductionInboundNoticeResponse | ProductionInboundNoticeWithItemsResponse:
        notice = await ProductionInboundNotice.get_or_none(
            tenant_id=tenant_id, id=notice_id, deleted_at__isnull=True
        )
        if not notice:
            raise NotFoundError(f"入库通知单不存在: {notice_id}")
        if with_items:
            from apps.kuaizhizao.schemas.production_inbound_notice import (
                ProductionInboundNoticeItemResponse,
            )

            items = await ProductionInboundNoticeItem.filter(
                tenant_id=tenant_id, notice_id=notice_id
            ).all()
            resp = ProductionInboundNoticeWithItemsResponse.model_validate(notice)
            resp.items = [ProductionInboundNoticeItemResponse.model_validate(i) for i in items]
            enriched = await self._enrich_response(tenant_id, notice, resp)
            if viewer_id is not None:
                from core.services.approval.audit_record_enricher import enrich_record

                return await enrich_record(
                    tenant_id,
                    "production_inbound_notice",
                    enriched,
                    viewer_id=viewer_id,
                )
            return enriched
        resp = ProductionInboundNoticeResponse.model_validate(notice)
        enriched = await self._enrich_response(tenant_id, notice, resp)
        if viewer_id is not None:
            from core.services.approval.audit_record_enricher import enrich_record

            return await enrich_record(
                tenant_id,
                "production_inbound_notice",
                enriched,
                viewer_id=viewer_id,
            )
        return enriched

    async def list_notices(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        status: Optional[str] = None,
        work_order_id: Optional[int] = None,
        viewer_id: Optional[int] = None,
    ) -> ProductionInboundNoticeListPaginatedResponse:
        q = ProductionInboundNotice.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if status:
            q = q.filter(status=status)
        if work_order_id:
            q = q.filter(work_order_id=int(work_order_id))
        kw = str(keyword or "").strip()
        if kw:
            q = q.filter(
                Q(notice_code__icontains=kw)
                | Q(work_order_code__icontains=kw)
                | Q(product_name__icontains=kw)
            )
        total = await q.count()
        rows = await q.offset(skip).limit(limit).order_by("-id")
        data: List[ProductionInboundNoticeResponse] = []
        for row in rows:
            resp = ProductionInboundNoticeResponse.model_validate(row)
            data.append(await self._enrich_response(tenant_id, row, resp))
        from core.services.approval.audit_record_enricher import enrich_items

        enriched = await enrich_items(
            tenant_id,
            "production_inbound_notice",
            data,
            viewer_id=viewer_id,
        )
        return ProductionInboundNoticeListPaginatedResponse(data=enriched, total=total)

    async def _get_notice_or_raise(self, tenant_id: int, notice_id: int) -> ProductionInboundNotice:
        notice = await ProductionInboundNotice.get_or_none(
            tenant_id=tenant_id, id=notice_id, deleted_at__isnull=True
        )
        if not notice:
            raise NotFoundError(f"入库通知单不存在: {notice_id}")
        return notice

    async def create_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
        *,
        notice_quantity: Optional[float],
        warehouse_id: Optional[int],
        warehouse_name: Optional[str],
        receipt_kind: Optional[str],
        work_order_reporting_id: Optional[int] = None,
        created_by: int,
    ) -> ProductionInboundNoticeResponse:
        from apps.kuaizhizao.services.document_action_policy.work_order import (
            assert_work_order_capability,
        )
        from apps.kuaizhizao.services.work_order_inbound_bom_role import (
            is_semi_finished_product_by_bom_role,
        )
        from apps.kuaizhizao.services.warehouse_service import FinishedGoodsReceiptService

        wo = await WorkOrder.get_or_none(
            tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
        )
        if not wo:
            raise NotFoundError(f"工单不存在: {work_order_id}")
        assert_work_order_capability(wo, "push_production_inbound_notice")

        semi = await is_semi_finished_product_by_bom_role(tenant_id, wo.product_id)
        kind = receipt_kind or ("semi_finished_goods" if semi else "finished_goods")

        wh_svc = FinishedGoodsReceiptService()
        qty = notice_quantity
        if qty is None:
            qty = float(
                await wh_svc._resolve_work_order_suggested_receipt_quantity(
                    tenant_id=tenant_id, work_order_id=work_order_id
                )
            )
        open_occ = await sum_open_production_inbound_notice_qty_for_work_order(
            tenant_id, work_order_id
        )
        max_qty = Decimal(str(qty or 0)) - open_occ
        if max_qty <= 0:
            raise ValidationError("工单可通知数量已被占用")

        wh_id, wh_name = warehouse_id, warehouse_name
        if wh_id and not wh_name:
            from apps.master_data.models.warehouse import Warehouse

            wh = await Warehouse.get_or_none(tenant_id=tenant_id, id=int(wh_id))
            wh_name = wh.name if wh else None
        if not wh_id:
            resolved = await wh_svc.resolve_default_inbound_warehouse_for_work_order(
                tenant_id=tenant_id, work_order=wo
            )
            if not resolved:
                raise ValidationError("未指定入库仓库且无法解析默认仓库")
            wh_id, wh_name = resolved

        from apps.kuaizhizao.utils.material_unit_utils import resolve_work_order_product_unit

        material_unit = await resolve_work_order_product_unit(tenant_id, wo)

        item = ProductionInboundNoticeItemCreate(
            material_id=int(wo.product_id),
            material_code=str(wo.product_code or ""),
            material_name=str(wo.product_name or ""),
            material_unit=material_unit,
            notice_quantity=float(max_qty),
            receipt_kind=kind,
            warehouse_id=int(wh_id) if wh_id else None,
            warehouse_name=wh_name,
            work_order_reporting_id=work_order_reporting_id,
        )
        body = ProductionInboundNoticeCreate(
            work_order_id=int(wo.id),
            work_order_code=str(wo.code or ""),
            warehouse_id=int(wh_id) if wh_id else None,
            warehouse_name=wh_name,
            items=[item],
        )
        return await self.create_notice(tenant_id, body, created_by)

    async def create_from_last_operation_report(
        self,
        tenant_id: int,
        *,
        reporting_record_id: int,
        created_by: int,
    ) -> Optional[ProductionInboundNoticeResponse]:
        from apps.kuaizhizao.models.reporting_record import ReportingRecord

        record = await ReportingRecord.get_or_none(
            id=reporting_record_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not record or record.status != "approved":
            return None
        exists = await ProductionInboundNoticeItem.filter(
            tenant_id=tenant_id,
            work_order_reporting_id=int(reporting_record_id),
        ).exists()
        if exists:
            return None
        qualified = float(record.qualified_quantity or 0)
        if qualified <= 0:
            return None
        return await self.create_from_work_order(
            tenant_id,
            int(record.work_order_id),
            notice_quantity=qualified,
            warehouse_id=int(record.inbound_warehouse_id)
            if record.inbound_warehouse_id
            else None,
            warehouse_name=record.inbound_warehouse_name,
            receipt_kind=None,
            work_order_reporting_id=int(reporting_record_id),
            created_by=created_by,
        )

    async def update_notice(
        self,
        tenant_id: int,
        notice_id: int,
        data: ProductionInboundNoticeUpdate,
        updated_by: int,
    ) -> ProductionInboundNoticeResponse:
        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        assert_production_inbound_notice_capability(notice, "update")
        async with in_transaction():
            dump = data.model_dump(
                exclude_unset=True,
                exclude={"items", "notice_code", "status", "review_status"},
            )
            user_info = await self.get_user_info(updated_by)
            dump["updated_by"] = updated_by
            dump["updated_by_name"] = user_info["name"]
            await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(**dump)
            if data.items is not None:
                await ProductionInboundNoticeItem.filter(
                    tenant_id=tenant_id, notice_id=notice_id
                ).delete()
                total_qty = Decimal("0")
                for row in data.items:
                    qty = Decimal(str(row.notice_quantity))
                    await ProductionInboundNoticeItem.create(
                        tenant_id=tenant_id,
                        notice_id=notice_id,
                        material_id=int(row.material_id),
                        material_code=str(row.material_code or ""),
                        material_name=str(row.material_name or ""),
                        material_spec=row.material_spec,
                        material_unit=str(row.material_unit or "件"),
                        notice_quantity=qty,
                        receipt_kind=str(row.receipt_kind or "finished_goods"),
                        warehouse_id=row.warehouse_id,
                        warehouse_name=row.warehouse_name,
                        location_id=row.location_id,
                        location_code=row.location_code,
                        work_order_reporting_id=row.work_order_reporting_id,
                        notes=row.notes,
                    )
                    total_qty += qty
                await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
                    total_quantity=total_qty
                )
        refreshed = await ProductionInboundNotice.get(tenant_id=tenant_id, id=notice_id)
        resp = ProductionInboundNoticeResponse.model_validate(refreshed)
        return await self._enrich_response(tenant_id, refreshed, resp)

    async def delete_notice(self, tenant_id: int, notice_id: int) -> bool:
        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        assert_production_inbound_notice_capability(notice, "delete")
        await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
            deleted_at=resolve_business_datetime()
        )
        return True

    async def submit_notice(
        self, tenant_id: int, notice_id: int, submitted_by: int
    ) -> ProductionInboundNoticeResponse:
        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        item_count = await ProductionInboundNoticeItem.filter(
            tenant_id=tenant_id, notice_id=notice_id
        ).count()
        assert_production_inbound_notice_capability(notice, "submit", has_items=item_count > 0)
        return await self._enter_notice_review(tenant_id, notice_id, submitted_by, notice)

    async def commit_notice(
        self, tenant_id: int, notice_id: int, submitted_by: int
    ) -> ProductionInboundNoticeResponse:
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status

        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        if is_submitted_status(notice.review_status):
            return await self.get_by_id(tenant_id, notice_id)
        item_count = await ProductionInboundNoticeItem.filter(
            tenant_id=tenant_id, notice_id=notice_id
        ).count()
        assert_production_inbound_notice_capability(notice, "submit", has_items=item_count > 0)
        await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
            review_status=DocumentStatus.SUBMITTED,
            updated_by=submitted_by,
        )
        return await self.get_by_id(tenant_id, notice_id)

    async def submit_notice_for_review(
        self, tenant_id: int, notice_id: int, submitted_by: int
    ) -> ProductionInboundNoticeResponse:
        from apps.kuaizhizao.constants import is_submitted_status

        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        if not is_submitted_status(notice.review_status):
            raise BusinessLogicError("请先提交入库通知单，再提交审核")
        return await self._enter_notice_review(tenant_id, notice_id, submitted_by, notice)

    async def _enter_notice_review(
        self,
        tenant_id: int,
        notice_id: int,
        submitted_by: int,
        notice: ProductionInboundNotice,
    ) -> ProductionInboundNoticeResponse:
        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "production_inbound_notice"
        )
        review = str(notice.review_status or "").strip()
        if review == "待审核":
            from core.services.approval.approval_instance_service import ApprovalInstanceService

            status = await ApprovalInstanceService.get_approval_status(
                tenant_id=tenant_id,
                entity_type="production_inbound_notice",
                entity_id=notice_id,
            )
            if status.get("has_flow"):
                return await self.get_by_id(tenant_id, notice_id)

        if not audit_required:
            await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
                review_status="审核通过",
                updated_by=submitted_by,
            )
            if await self.business_config_service.auto_notify_warehouse_on_production_inbound_notice(
                tenant_id
            ):
                await self.notify_warehouse(tenant_id, notice_id, submitted_by)
            return await self.get_by_id(tenant_id, notice_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        instance = await ApprovalInstanceService.start_approval_for_node(
            tenant_id=tenant_id,
            user_id=submitted_by,
            node_key="production_inbound_notice",
            entity_type="production_inbound_notice",
            entity_id=notice.id,
            entity_uuid=str(notice.uuid),
            title=f"入库通知审批: {notice.notice_code}",
            content=f"工单: {notice.work_order_code}, 产品: {notice.product_name}",
        )
        if not instance:
            raise BusinessLogicError(
                "入库通知审核已开启但未找到可用的审批流程，请在配置中心检查 production_inbound_notice 审批流程是否已激活"
            )
        await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
            review_status="待审核",
            updated_by=submitted_by,
        )
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance_finished_on_submit(instance):
            return await self.approve_notice(tenant_id, notice_id, submitted_by)
        return await self.get_by_id(tenant_id, notice_id)

    async def approve_notice(
        self, tenant_id: int, notice_id: int, approver_id: int
    ) -> ProductionInboundNoticeResponse:
        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        assert_production_inbound_notice_capability(notice, "approve")
        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "production_inbound_notice"
        )
        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="production_inbound_notice",
                entity_id=notice_id,
            )
            assert_manual_approval_action_allowed(gate, doc_label="入库通知单", verb="审核")
        await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
            review_status="审核通过",
            updated_by=approver_id,
        )
        if await self.business_config_service.auto_notify_warehouse_on_production_inbound_notice(
            tenant_id
        ):
            await self.notify_warehouse(tenant_id, notice_id, approver_id)
        return await self.get_by_id(tenant_id, notice_id)

    async def reject_notice(
        self,
        tenant_id: int,
        notice_id: int,
        approver_id: int,
        *,
        rejection_reason: Optional[str] = None,
    ) -> ProductionInboundNoticeResponse:
        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        assert_production_inbound_notice_capability(notice, "reject")
        await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
            review_status="审核驳回",
            updated_by=approver_id,
        )
        return await self.get_by_id(tenant_id, notice_id)

    async def withdraw_notice_submit(
        self, tenant_id: int, notice_id: int, operator_id: int
    ) -> ProductionInboundNoticeResponse:
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status

        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        assert_production_inbound_notice_capability(notice, "withdraw_submit")
        if is_submitted_status(notice.review_status):
            await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
                review_status="草稿",
                updated_by=operator_id,
            )
            return await self.get_by_id(tenant_id, notice_id)
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        cancelled = await ApprovalInstanceService.cancel_approval(
            tenant_id=tenant_id,
            entity_type="production_inbound_notice",
            entity_id=notice_id,
            operator_id=operator_id,
        )
        if not cancelled:
            raise BusinessLogicError("撤回失败：无法取消审批流程，请重试")
        await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
            review_status=DocumentStatus.SUBMITTED,
            updated_by=operator_id,
        )
        return await self.get_by_id(tenant_id, notice_id)

    async def revoke_notice_approval(
        self, tenant_id: int, notice_id: int, operator_id: int
    ) -> ProductionInboundNoticeResponse:
        from core.services.approval.audit_transition import resolve_revoke_to_draft_landing_phase
        from core.services.approval.uni_audit_service import UniAuditService

        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        assert_production_inbound_notice_capability(notice, "revoke_approval")
        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "production_inbound_notice"
        )

        async def _do_revoke(*, reopened: bool = False) -> ProductionInboundNoticeResponse:
            landing = resolve_revoke_to_draft_landing_phase(
                manual_audit_enabled=audit_required,
                flow_reopened=reopened,
            )
            await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
                review_status="待审核" if landing == "pending" else "草稿",
                updated_by=operator_id,
            )
            return await self.get_by_id(tenant_id, notice_id)

        return await UniAuditService.revoke_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="production_inbound_notice",
            entity_id=notice_id,
            operator_id=operator_id,
            flow_revoke=_do_revoke,
        )

    async def preview_notify_warehouse(self, tenant_id: int, notice_id: int) -> Dict[str, Any]:
        notice = await self._get_notice_or_raise(tenant_id, notice_id)
        items = await ProductionInboundNoticeItem.filter(
            tenant_id=tenant_id, notice_id=notice_id
        ).order_by("id").all()
        has_line_wh = any(i.warehouse_id for i in items)
        assert_production_inbound_notice_capability(
            notice,
            "notify",
            has_items=bool(items),
            has_warehouse=bool(notice.warehouse_id) or has_line_wh,
        )
        preview_items = [
            {
                "item_id": int(i.id),
                "material_code": i.material_code,
                "material_name": i.material_name,
                "notice_quantity": float(i.notice_quantity or 0),
                "receipt_kind": i.receipt_kind,
            }
            for i in items
        ]
        return {
            "target_type": "finished_goods_receipt",
            "summary": f"将按明细生成草稿成品/半成品入库单，共 {len(preview_items)} 行",
            "notice_code": notice.notice_code,
            "items": preview_items,
        }

    async def notify_warehouse(
        self, tenant_id: int, notice_id: int, notified_by: int
    ) -> ProductionInboundNoticeResponse:
        from apps.kuaizhizao.schemas.warehouse import (
            FinishedGoodsReceiptCreate,
            FinishedGoodsReceiptItemCreate,
            SemiFinishedGoodsReceiptCreate,
            SemiFinishedGoodsReceiptItemCreate,
        )
        from apps.kuaizhizao.services.warehouse_service import FinishedGoodsReceiptService
        from apps.kuaizhizao.services.semi_finished_goods_receipt_service import (
            SemiFinishedGoodsReceiptService,
        )
        from apps.master_data.models.warehouse import Warehouse

        notice = await ProductionInboundNotice.get_or_none(
            tenant_id=tenant_id, id=notice_id, deleted_at__isnull=True
        )
        if not notice:
            raise NotFoundError(f"入库通知单不存在: {notice_id}")
        items = await ProductionInboundNoticeItem.filter(
            tenant_id=tenant_id, notice_id=notice_id
        ).all()
        has_line_wh = any(i.warehouse_id for i in items)
        assert_production_inbound_notice_capability(
            notice,
            "notify",
            has_items=bool(items),
            has_warehouse=bool(notice.warehouse_id) or has_line_wh,
        )
        if not items:
            raise BusinessLogicError("入库通知单无明细，无法通知仓库")

        default_wh_id = notice.warehouse_id
        default_wh_name = notice.warehouse_name
        if not default_wh_id:
            for ni in items:
                if ni.warehouse_id:
                    default_wh_id = int(ni.warehouse_id)
                    default_wh_name = ni.warehouse_name
                    break
        if not default_wh_id:
            default_wh = await Warehouse.filter(tenant_id=tenant_id, is_active=True).first()
            if not default_wh:
                raise BusinessLogicError("未指定仓库且无可用仓库")
            default_wh_id = default_wh.id
            default_wh_name = default_wh.name

        fg_lines: List[FinishedGoodsReceiptItemCreate] = []
        sf_lines: List[SemiFinishedGoodsReceiptItemCreate] = []
        loc_cache: Dict[int, Tuple[Optional[int], Optional[str]]] = {}

        async def _loc(wh_id: int) -> Tuple[Optional[int], Optional[str]]:
            if wh_id not in loc_cache:
                loc_cache[wh_id] = await _first_storage_location_for_warehouse(tenant_id, wh_id)
            return loc_cache[wh_id]

        for ni in items:
            qty = Decimal(str(ni.notice_quantity or 0))
            if qty <= 0:
                continue
            line_wh = int(ni.warehouse_id or default_wh_id)
            line_wh_name = ni.warehouse_name or default_wh_name
            loc_id, loc_code = await _loc(line_wh)
            kind = str(ni.receipt_kind or "finished_goods")
            if kind == "semi_finished_goods":
                payload = dict(
                    material_id=int(ni.material_id),
                    material_code=str(ni.material_code or ""),
                    material_name=str(ni.material_name or ""),
                    material_spec=ni.material_spec,
                    material_unit=str(ni.material_unit or "件"),
                    receipt_quantity=float(qty),
                    qualified_quantity=float(qty),
                    unqualified_quantity=0.0,
                    status="草稿",
                    location_id=loc_id,
                    location_code=loc_code,
                    production_inbound_notice_item_id=int(ni.id),
                )
                sf_lines.append(SemiFinishedGoodsReceiptItemCreate(**payload))
            else:
                payload = dict(
                    material_id=int(ni.material_id),
                    material_code=str(ni.material_code or ""),
                    material_name=str(ni.material_name or ""),
                    material_spec=ni.material_spec,
                    material_unit=str(ni.material_unit or "件"),
                    receipt_quantity=float(qty),
                    qualified_quantity=float(qty),
                    unqualified_quantity=0.0,
                    status="草稿",
                    warehouse_id=line_wh,
                    warehouse_name=str(line_wh_name or ""),
                    location_id=loc_id,
                    location_code=loc_code,
                    work_order_id=int(notice.work_order_id),
                    work_order_code=str(notice.work_order_code or ""),
                    production_inbound_notice_item_id=int(ni.id),
                )
                fg_lines.append(FinishedGoodsReceiptItemCreate(**payload))

        trail = f"由入库通知 {notice.notice_code} 通知仓库生成（草稿）"
        notes = trail if not (notice.notes or "").strip() else f"{notice.notes.strip()}；{trail}"

        fg_receipt_id = notice.finished_goods_receipt_id
        fg_receipt_code = notice.finished_goods_receipt_code
        sf_receipt_id = notice.semi_finished_goods_receipt_id
        sf_receipt_code = notice.semi_finished_goods_receipt_code

        if fg_lines:
            fg = await FinishedGoodsReceiptService().create_finished_goods_receipt(
                tenant_id=tenant_id,
                receipt_data=FinishedGoodsReceiptCreate(
                    work_order_id=int(notice.work_order_id),
                    work_order_code=str(notice.work_order_code or ""),
                    warehouse_id=int(default_wh_id),
                    warehouse_name=str(default_wh_name or ""),
                    status="待入库",
                    review_status="草稿",
                    notes=notes,
                    items=fg_lines,
                ),
                created_by=notified_by,
                items=fg_lines,
            )
            fg_receipt_id = fg.id
            fg_receipt_code = fg.receipt_code
        if sf_lines:
            sf = await SemiFinishedGoodsReceiptService().create_receipt(
                tenant_id=tenant_id,
                receipt_data=SemiFinishedGoodsReceiptCreate(
                    work_order_id=int(notice.work_order_id),
                    work_order_code=str(notice.work_order_code or ""),
                    warehouse_id=int(default_wh_id),
                    warehouse_name=str(default_wh_name or ""),
                    status="待入库",
                    review_status="草稿",
                    notes=notes,
                    items=sf_lines,
                ),
                created_by=notified_by,
            )
            sf_receipt_id = sf.id
            sf_receipt_code = sf.receipt_code

        if not fg_lines and not sf_lines:
            raise BusinessLogicError("没有有效的通知数量")

        await ProductionInboundNotice.filter(tenant_id=tenant_id, id=notice_id).update(
            status="已通知",
            notified_at=resolve_business_datetime(),
            finished_goods_receipt_id=fg_receipt_id,
            finished_goods_receipt_code=fg_receipt_code,
            semi_finished_goods_receipt_id=sf_receipt_id,
            semi_finished_goods_receipt_code=sf_receipt_code,
            updated_by=notified_by,
        )
        refreshed = await ProductionInboundNotice.get(tenant_id=tenant_id, id=notice_id)
        resp = ProductionInboundNoticeResponse.model_validate(refreshed)
        return await self._enrich_response(tenant_id, refreshed, resp)

    async def list_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        notice_id: Optional[int] = None,
        pullable_only: bool = True,
        receipt_kind: Optional[str] = None,
    ) -> Dict[str, Any]:
        """开口入库通知行（已审核、待通知仓库）。"""
        from apps.kuaizhizao.services.document_action_policy.production_inbound_notice import (
            derive_production_inbound_notice_capabilities,
        )

        q = ProductionInboundNotice.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            status="待入库",
            review_status__in=["审核通过", "已通过", "已审核", "approved", "APPROVED"],
        )
        if notice_id is not None:
            q = q.filter(id=int(notice_id))
        notices = await q.all()
        notice_by_id = {int(n.id): n for n in notices}
        if not notice_by_id:
            return {"data": [], "total": 0}
        items = await ProductionInboundNoticeItem.filter(
            tenant_id=tenant_id, notice_id__in=list(notice_by_id.keys())
        ).all()
        kw = (keyword or "").strip().lower()
        lines: List[Dict[str, Any]] = []
        for item in items:
            if receipt_kind and str(item.receipt_kind or "") != receipt_kind:
                continue
            notice = notice_by_id.get(int(item.notice_id))
            if not notice:
                continue
            qty = float(item.notice_quantity or 0)
            if qty <= 0:
                continue
            caps = derive_production_inbound_notice_capabilities(
                notice, has_items=True, has_warehouse=True
            )
            if pullable_only and not caps.notify.allowed:
                continue
            if kw:
                hay = " ".join(
                    [
                        str(notice.notice_code or ""),
                        str(notice.work_order_code or ""),
                        str(item.material_code or ""),
                        str(item.material_name or ""),
                    ]
                ).lower()
                if kw not in hay:
                    continue
            lines.append(
                {
                    "id": int(item.id),
                    "notice_id": int(notice.id),
                    "notice_code": notice.notice_code,
                    "work_order_id": notice.work_order_id,
                    "work_order_code": notice.work_order_code,
                    "material_id": item.material_id,
                    "material_code": item.material_code,
                    "material_name": item.material_name,
                    "material_spec": item.material_spec,
                    "unit": item.material_unit or "件",
                    "notice_quantity": qty,
                    "max_push_quantity": qty,
                    "receipt_kind": item.receipt_kind,
                    "warehouse_id": item.warehouse_id or notice.warehouse_id,
                    "warehouse_name": item.warehouse_name or notice.warehouse_name,
                }
            )
        total = len(lines)
        page = lines[skip : skip + limit]
        return {"data": page, "total": total}

    async def notify_warehouse_for_notice_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        notified_by: int,
    ) -> Dict[str, Any]:
        if not item_ids:
            raise ValidationError("请至少选择一条入库通知明细")
        notice_ids = await ProductionInboundNoticeItem.filter(
            tenant_id=tenant_id,
            id__in=[int(i) for i in item_ids],
        ).values_list("notice_id", flat=True)
        unique = sorted({int(n) for n in notice_ids})
        receipts: List[Dict[str, Any]] = []
        for nid in unique:
            resp = await self.notify_warehouse(tenant_id, nid, notified_by)
            receipts.append(
                {
                    "notice_id": resp.id,
                    "notice_code": resp.notice_code,
                    "finished_goods_receipt_code": resp.finished_goods_receipt_code,
                    "semi_finished_goods_receipt_code": resp.semi_finished_goods_receipt_code,
                }
            )
        return {"success": True, "notices": receipts}