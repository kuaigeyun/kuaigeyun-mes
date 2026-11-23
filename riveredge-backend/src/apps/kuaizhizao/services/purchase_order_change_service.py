"""采购变更单服务"""

from datetime import datetime, date
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from tortoise.expressions import Q
from tortoise.transactions import in_transaction

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.constants import (
    DocumentStatus,
    ReviewStatus,
    is_draft_status,
    is_submitted_status,
    normalize_status,
)
from apps.kuaizhizao.constants.order_change import (
    OrderChangeApplyStatus,
    OrderChangeCategory,
    OrderChangeLineType,
)
from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem, PurchaseOrderChange
from apps.kuaizhizao.models.purchase_order_change_order import PurchaseOrderChangeOrder, PurchaseOrderChangeItem
from apps.kuaizhizao.schemas.order_change import (
    ApproveChangeRequest,
    ChangeImpactPreviewResponse,
    OrderChangeItemCreate,
    OrderChangeItemResponse,
    OrderChangeListLinePreview,
    PurchaseOrderChangeCreate,
    PurchaseOrderChangeListResponse,
    PurchaseOrderChangeUpdate,
    PurchaseOrderChangeWithItemsResponse,
)
from apps.kuaizhizao.services.document_lifecycle_service import get_purchase_order_change_lifecycle
from apps.kuaizhizao.services.document_action_policy.enricher import (
    enrich_purchase_order_change_capabilities_on_response,
)
from apps.kuaizhizao.services.document_action_policy.purchase_order_change import (
    assert_purchase_order_change_capability,
)
from apps.kuaizhizao.services.document_action_policy.purchase_order import (
    assert_purchase_order_capability,
    derive_purchase_order_capabilities,
)
from apps.kuaizhizao.services.order_change.helpers import (
    infer_change_category,
    is_source_order_locked_for_direct_edit,
    line_amount,
    optional_decimals_differ,
    read_purchase_line_entered_unit_price,
    resolve_purchase_line_change,
)
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError
from infra.services.business_config_service import BusinessConfigService
from core.utils.timezone_utils import resolve_business_datetime

PURCHASE_ORDER_CHANGE_SORTABLE_FIELDS = frozenset({
    "change_code",
    "source_order_code",
    "change_version",
    "change_category",
    "supplier_name",
    "delta_amount",
    "status",
    "review_status",
    "applied_at",
    "created_at",
    "updated_at",
})


class PurchaseOrderChangeService(AppBaseService[PurchaseOrderChangeOrder]):
    def __init__(self):
        super().__init__(PurchaseOrderChangeOrder)
        self.business_config_service = BusinessConfigService()

    async def _require_change_confirm(self, tenant_id: int) -> bool:
        cfg = await self.business_config_service.get_business_config(tenant_id)
        return bool(
            cfg.get("parameters", {})
            .get("procurement", {})
            .get("require_purchase_order_change_confirm", False)
        )

    async def _rollup_po_delivery_date(self, order: PurchaseOrder) -> None:
        remaining = await PurchaseOrderItem.filter(
            tenant_id=order.tenant_id, order_id=order.id, deleted_at__isnull=True
        ).all()
        dates = [i.required_date for i in remaining if i.required_date]
        if dates:
            order.delivery_date = max(dates)
        await order.save()

    async def _write_po_line_pricing_from_entered(
        self,
        *,
        tenant_id: int,
        order: PurchaseOrder,
        po_item: PurchaseOrderItem,
        qty: Decimal,
        entered_unit_price: Decimal,
    ) -> None:
        """变更生效/撤销：按采购订单表单口径写录入单价与未税单价，再算行未税金额。"""
        from apps.kuaizhizao.finance.services.finance_tax import quantize_money
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            coerce_purchase_order_display_unit_price,
            resolve_purchase_line_tax_rate_percent,
        )
        from apps.kuaizhizao.utils.document_line_amounts import calc_document_line_amounts
        from core.utils.price_precision import quantize_business_price

        price_places = await self.business_config_service.get_price_decimal_places(tenant_id)
        amount_places = await self.business_config_service.get_amount_decimal_places(tenant_id)
        price_type = str(getattr(order, "price_type", None) or "tax_exclusive")
        tax_pct = resolve_purchase_line_tax_rate_percent(
            line_tax_rate=getattr(po_item, "tax_rate", None),
            header_tax_rate=getattr(order, "tax_rate", None),
        )
        display = coerce_purchase_order_display_unit_price(entered_unit_price, price_places)
        if display is None:
            display = Decimal("0")
        excl, _tax, _incl = calc_document_line_amounts(
            qty, display, tax_pct, price_type, amount_places
        )
        if qty > 0:
            stored_unit = quantize_business_price(excl / qty, price_places)
        elif price_type == "tax_inclusive" and display > 0:
            divisor = Decimal("1") + (tax_pct / Decimal("100"))
            stored_unit = quantize_business_price(display / divisor, price_places)
        else:
            stored_unit = display
        po_item.display_unit_price = display
        po_item.unit_price = stored_unit
        po_item.total_price = quantize_money(excl)

    async def _sync_po_header_amounts_after_change(
        self, tenant_id: int, order: PurchaseOrder
    ) -> None:
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            sync_purchase_order_header_amounts,
        )

        await sync_purchase_order_header_amounts(
            tenant_id, int(order.id), order=order, persist=True
        )

    async def _sync_open_receipt_notice_dates(
        self, tenant_id: int, order_id: int, delivery_date: date
    ) -> None:
        from apps.kuaizhizao.models.receipt_notice import ReceiptNotice

        notices = await ReceiptNotice.filter(
            tenant_id=tenant_id,
            purchase_order_id=order_id,
            deleted_at__isnull=True,
            purchase_receipt_id__isnull=True,
        ).all()
        for notice in notices:
            notice.planned_receipt_date = delivery_date
            await notice.save()

    async def _generate_code(self, tenant_id: int) -> str:
        return await self.generate_code(tenant_id, "PURCHASE_ORDER_CHANGE_CODE", prefix="POC")

    @staticmethod
    def _norm_change_date(value: Any) -> Optional[str]:
        if value is None or value == "":
            return None
        return str(value)[:10]

    @classmethod
    def _item_has_change_content(cls, item: PurchaseOrderChangeItem) -> bool:
        if item.change_type in (OrderChangeLineType.LINE_ADD.value, OrderChangeLineType.LINE_CANCEL.value):
            return True
        if Decimal(str(item.delta_amount or 0)) != 0:
            return True
        if Decimal(str(item.after_quantity or 0)) != Decimal(str(item.before_quantity or 0)):
            return True
        if Decimal(str(item.after_unit_price or 0)) != Decimal(str(item.before_unit_price or 0)):
            return True
        if cls._norm_change_date(item.after_delivery_date) != cls._norm_change_date(item.before_delivery_date):
            return True
        if optional_decimals_differ(item.after_aux_quantity, item.before_aux_quantity):
            return True
        return False

    async def _has_change_content(self, tenant_id: int, doc: PurchaseOrderChangeOrder) -> bool:
        items = await PurchaseOrderChangeItem.filter(tenant_id=tenant_id, change_order_id=doc.id).all()
        if Decimal(str(doc.delta_amount or 0)) != 0:
            return True
        if doc.header_changes:
            return True
        return any(self._item_has_change_content(i) for i in items)

    async def _purge_noop_change_items(self, tenant_id: int, doc: PurchaseOrderChangeOrder) -> None:
        """提交前剔除无实质变更的明细（整单拉取草稿时会带入未改行）。"""
        items = await PurchaseOrderChangeItem.filter(
            tenant_id=tenant_id, change_order_id=doc.id
        ).order_by("line_no", "id").all()
        kept = [i for i in items if self._item_has_change_content(i)]
        if len(kept) == len(items):
            return
        kept_ids = {int(i.id) for i in kept if i.id is not None}
        drop_ids = [int(i.id) for i in items if i.id is not None and int(i.id) not in kept_ids]
        if drop_ids:
            await PurchaseOrderChangeItem.filter(tenant_id=tenant_id, id__in=drop_ids).delete()
        before_qty = Decimal("0")
        after_qty = Decimal("0")
        before_amt = Decimal("0")
        after_amt = Decimal("0")
        line_types: list[str] = []
        for idx, item in enumerate(kept, start=1):
            if int(item.line_no or 0) != idx:
                item.line_no = idx
                await item.save(update_fields=["line_no", "updated_at"])
            before_qty += Decimal(str(item.before_quantity or 0))
            after_qty += Decimal(str(item.after_quantity or 0))
            before_amt += Decimal(str(item.before_amount or 0))
            after_amt += Decimal(str(item.after_amount or 0))
            if item.change_type:
                line_types.append(str(item.change_type))
        doc.before_total_quantity = before_qty
        doc.after_total_quantity = after_qty
        doc.before_total_amount = before_amt
        doc.after_total_amount = after_amt
        doc.delta_amount = after_amt - before_amt
        if line_types:
            doc.change_category = infer_change_category(line_types)
        await doc.save()

    async def _next_version(self, tenant_id: int, source_order_id: int) -> int:
        count = await PurchaseOrderChangeOrder.filter(
            tenant_id=tenant_id,
            source_order_id=source_order_id,
            deleted_at__isnull=True,
            status=OrderChangeApplyStatus.APPLIED.value,
        ).count()
        pending = await PurchaseOrderChangeOrder.filter(
            tenant_id=tenant_id,
            source_order_id=source_order_id,
            deleted_at__isnull=True,
            applied_at__isnull=True,
            status__in=[
                DocumentStatus.DRAFT.value,
                DocumentStatus.SUBMITTED.value,
                DocumentStatus.PENDING_REVIEW.value,
                DocumentStatus.AUDITED.value,
            ],
        ).count()
        if pending:
            raise BusinessLogicError("该采购订单存在未完成的变更单，请先处理后再创建")
        return count + 1

    def _item_to_response(self, item: PurchaseOrderChangeItem) -> OrderChangeItemResponse:
        return OrderChangeItemResponse(
            id=item.id,
            change_order_id=item.change_order_id,
            line_no=item.line_no,
            source_item_id=item.source_item_id,
            change_type=item.change_type,
            material_id=item.material_id,
            material_code=item.material_code,
            material_name=item.material_name,
            material_spec=item.material_spec,
            material_unit=item.material_unit,
            before_quantity=item.before_quantity,
            after_quantity=item.after_quantity,
            before_aux_quantity=item.before_aux_quantity,
            after_aux_quantity=item.after_aux_quantity,
            before_unit_price=item.before_unit_price,
            after_unit_price=item.after_unit_price,
            before_delivery_date=item.before_delivery_date,
            after_delivery_date=item.after_delivery_date,
            before_amount=item.before_amount,
            after_amount=item.after_amount,
            delta_amount=item.delta_amount,
            notes=item.notes,
        )

    async def _to_detail(self, doc: PurchaseOrderChangeOrder) -> PurchaseOrderChangeWithItemsResponse:
        items = await PurchaseOrderChangeItem.filter(tenant_id=doc.tenant_id, change_order_id=doc.id).order_by("line_no")
        lifecycle = get_purchase_order_change_lifecycle(doc.status, doc.review_status, doc.applied_at)
        has_content = await self._has_change_content(doc.tenant_id, doc)
        resp = PurchaseOrderChangeWithItemsResponse(
            id=doc.id,
            change_code=doc.change_code,
            source_order_id=doc.source_order_id,
            source_order_code=doc.source_order_code,
            change_version=doc.change_version,
            supplier_id=doc.supplier_id,
            supplier_name=doc.supplier_name,
            change_category=doc.change_category,
            change_reason=doc.change_reason,
            status=doc.status,
            review_status=doc.review_status,
            before_total_quantity=doc.before_total_quantity,
            after_total_quantity=doc.after_total_quantity,
            before_total_amount=doc.before_total_amount,
            after_total_amount=doc.after_total_amount,
            delta_amount=doc.delta_amount,
            applied_at=doc.applied_at,
            created_at=doc.created_at,
            created_by=doc.created_by,
            created_by_name=doc.created_by_name,
            updated_by=doc.updated_by,
            updated_by_name=doc.updated_by_name,
            header_changes=doc.header_changes,
            attachments=doc.attachments,
            notes=doc.notes,
            reviewer_name=doc.reviewer_name,
            review_time=doc.review_time,
            review_remarks=doc.review_remarks,
            lifecycle=lifecycle,
            items=[self._item_to_response(i) for i in items],
        )
        return enrich_purchase_order_change_capabilities_on_response(
            doc, resp, has_change_content=has_content
        )

    async def _validate_source_order(self, tenant_id: int, order_id: int) -> PurchaseOrder:
        order = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=order_id)
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")
        if not is_source_order_locked_for_direct_edit(order.status, order.review_status):
            raise BusinessLogicError("仅已确认或执行中的采购订单可创建变更单")
        return order

    async def _has_pending_change(self, tenant_id: int, order_id: int) -> bool:
        pending = await PurchaseOrderChangeOrder.filter(
            tenant_id=tenant_id,
            source_order_id=order_id,
            deleted_at__isnull=True,
            applied_at__isnull=True,
            status__in=[
                DocumentStatus.DRAFT.value,
                DocumentStatus.SUBMITTED.value,
                DocumentStatus.PENDING_REVIEW.value,
                DocumentStatus.AUDITED.value,
            ],
        ).count()
        return pending > 0

    async def preview_from_order(self, tenant_id: int, order_id: int) -> Dict[str, Any]:
        """从采购订单拉取创建变更单预览（不实际创建）。"""
        order = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=order_id)
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        source_items = await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order.id).order_by("id").all()
        has_items = len(source_items) > 0
        has_pending_change = await self._has_pending_change(tenant_id, order_id)
        caps = derive_purchase_order_capabilities(
            order,
            has_items=has_items,
            has_pending_change=has_pending_change,
        )
        create_cap = caps.create_change_order

        preview_items: List[Dict[str, Any]] = []
        for item in source_items:
            if item.id is None:
                continue
            qty = float(item.ordered_quantity or 0)
            received = float(item.received_quantity or 0)
            preview_items.append(
                {
                    "item_id": int(item.id),
                    "material_id": item.material_id,
                    "material_code": item.material_code,
                    "material_name": item.material_name,
                    "material_spec": item.material_spec,
                    "unit": item.unit,
                    "quantity": qty,
                    "pushed_quantity": received,
                    "max_push_quantity": qty,
                    "required_date": str(item.required_date) if item.required_date else None,
                }
            )

        has_blocking = not create_cap.allowed or not preview_items
        blocking_reason = create_cap.reason if not create_cap.allowed else (
            "purchase_order.create_change.no_items" if not preview_items else None
        )
        return {
            "target_type": "purchase_order_change",
            "order_id": order.id,
            "order_code": order.order_code,
            "summary": (
                f"将从采购单 {order.order_code} 生成变更单草稿，共 {len(preview_items)} 条明细"
                if preview_items
                else f"采购单 {order.order_code} 无可创建变更单的明细"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "确认后将创建草稿变更单，可在编辑页修改变更内容后提交。",
        }

    async def _build_items_from_payload(
        self,
        tenant_id: int,
        order: PurchaseOrder,
        items: List[OrderChangeItemCreate],
    ):
        source_items = {
            int(i.id): i
            for i in await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order.id).all()
        }
        before_qty = Decimal("0")
        before_amt = Decimal("0")
        after_qty = Decimal("0")
        after_amt = Decimal("0")
        line_types: list[str] = []
        rows: list[dict] = []

        price_type = str(getattr(order, "price_type", None) or "tax_exclusive")
        for idx, payload in enumerate(items, start=1):
            if payload.change_type == OrderChangeLineType.LINE_ADD.value:
                if not payload.material_id:
                    raise BusinessLogicError("新增行必须选择物料")
                change_type, diff = resolve_purchase_line_change(
                    None, payload, price_type=price_type
                )
                b_amt = Decimal("0")
                a_amt = line_amount(diff["after_quantity"], diff["after_unit_price"])
                after_qty += diff["after_quantity"]
                after_amt += a_amt
                line_types.append(change_type)
                rows.append({
                    "line_no": payload.line_no or idx,
                    "source_item_id": None,
                    "change_type": change_type,
                    "material_id": payload.material_id,
                    "material_code": payload.material_code,
                    "material_name": payload.material_name,
                    "material_spec": payload.material_spec,
                    "material_unit": payload.material_unit,
                    "before_quantity": diff["before_quantity"],
                    "after_quantity": diff["after_quantity"],
                    "before_aux_quantity": getattr(payload, "before_aux_quantity", None)
                    or diff.get("before_aux_quantity"),
                    "after_aux_quantity": getattr(payload, "after_aux_quantity", None)
                    or diff.get("after_aux_quantity"),
                    "before_unit_price": diff["before_unit_price"],
                    "after_unit_price": diff["after_unit_price"],
                    "before_delivery_date": diff["before_delivery_date"],
                    "after_delivery_date": diff["after_delivery_date"],
                    "before_amount": b_amt,
                    "after_amount": a_amt,
                    "delta_amount": a_amt - b_amt,
                    "notes": payload.notes,
                })
                continue

            src = source_items.get(int(payload.source_item_id)) if payload.source_item_id else None
            if not src:
                raise BusinessLogicError(f"变更行缺少有效原订单行: {payload.source_item_id}")

            change_type, diff = resolve_purchase_line_change(
                src, payload, price_type=price_type
            )
            line_types.append(change_type)
            b_amt = line_amount(diff["before_quantity"], diff["before_unit_price"])
            a_amt = line_amount(diff["after_quantity"], diff["after_unit_price"])
            before_qty += diff["before_quantity"]
            after_qty += diff["after_quantity"]
            before_amt += b_amt
            after_amt += a_amt
            rows.append({
                "line_no": payload.line_no or idx,
                "source_item_id": src.id,
                "change_type": change_type,
                "material_id": src.material_id,
                "material_code": src.material_code,
                "material_name": src.material_name,
                "material_spec": src.material_spec,
                "material_unit": src.unit,
                "before_quantity": diff["before_quantity"],
                "after_quantity": diff["after_quantity"],
                "before_aux_quantity": diff.get("before_aux_quantity"),
                "after_aux_quantity": diff.get("after_aux_quantity"),
                "before_unit_price": diff["before_unit_price"],
                "after_unit_price": diff["after_unit_price"],
                "before_delivery_date": diff["before_delivery_date"],
                "after_delivery_date": diff["after_delivery_date"],
                "before_amount": b_amt,
                "after_amount": a_amt,
                "delta_amount": a_amt - b_amt,
                "notes": payload.notes,
            })
        if not rows:
            raise BusinessLogicError("变更单至少包含一条有效变更行")
        return rows, before_qty, after_qty, before_amt, after_amt, line_types

    async def create_from_order(
        self, tenant_id: int, order_id: int, created_by: int, change_reason: str = "订单变更"
    ) -> PurchaseOrderChangeWithItemsResponse:
        order = await self._validate_source_order(tenant_id, order_id)
        source_items = await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order.id).all()
        has_pending_change = await self._has_pending_change(tenant_id, order_id)
        assert_purchase_order_capability(
            order,
            "create_change_order",
            has_items=len(source_items) > 0,
            has_pending_change=has_pending_change,
        )
        version = await self._next_version(tenant_id, order_id)
        code = await self._generate_code(tenant_id)
        price_type = str(getattr(order, "price_type", None) or "tax_exclusive")
        before_qty = Decimal("0")
        before_amt = Decimal("0")
        rows: list[dict] = []
        for idx, src in enumerate(source_items, start=1):
            entered = read_purchase_line_entered_unit_price(src, price_type)
            b_amt = line_amount(src.ordered_quantity, entered)
            before_qty += Decimal(str(src.ordered_quantity or 0))
            before_amt += b_amt
            rows.append({
                "line_no": idx,
                "source_item_id": src.id,
                "change_type": OrderChangeLineType.QUANTITY.value,
                "material_id": src.material_id,
                "material_code": src.material_code,
                "material_name": src.material_name,
                "material_spec": src.material_spec,
                "material_unit": src.unit,
                "before_quantity": src.ordered_quantity,
                "after_quantity": src.ordered_quantity,
                "before_aux_quantity": getattr(src, "aux_quantity", None),
                "after_aux_quantity": getattr(src, "aux_quantity", None),
                "before_unit_price": entered,
                "after_unit_price": entered,
                "before_delivery_date": src.required_date,
                "after_delivery_date": src.required_date,
                "before_amount": b_amt,
                "after_amount": b_amt,
                "delta_amount": Decimal("0"),
                "notes": None,
            })
        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            doc = await PurchaseOrderChangeOrder.create(
                tenant_id=tenant_id,
                change_code=code,
                source_order_id=order.id,
                source_order_code=order.order_code,
                change_version=version,
                supplier_id=order.supplier_id,
                supplier_name=order.supplier_name,
                department_id=getattr(order, "department_id", None),
                department_name=getattr(order, "department_name", None),
                change_reason=change_reason,
                change_category="MIXED",
                status=DocumentStatus.DRAFT.value,
                review_status=ReviewStatus.PENDING.value,
                before_total_quantity=before_qty,
                after_total_quantity=before_qty,
                before_total_amount=before_amt,
                after_total_amount=before_amt,
                delta_amount=Decimal("0"),
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )
            for row in rows:
                await PurchaseOrderChangeItem.create(tenant_id=tenant_id, change_order_id=doc.id, **row)
        return await self._to_detail(doc)

    async def create_delivery_date_change_from_line(
        self,
        tenant_id: int,
        order_id: int,
        source_item_id: int,
        after_delivery_date: date,
        created_by: int,
        change_reason: str,
    ) -> PurchaseOrderChangeWithItemsResponse:
        """到货延期等场景：仅对指定明细行生成交期变更（不复制整单未变更行）。"""
        order = await self._validate_source_order(tenant_id, order_id)
        src = await PurchaseOrderItem.get_or_none(
            tenant_id=tenant_id,
            id=source_item_id,
            order_id=order.id,
            deleted_at__isnull=True,
        )
        if not src:
            raise NotFoundError(f"采购订单明细不存在: {source_item_id}")

        has_pending_change = await self._has_pending_change(tenant_id, order_id)
        assert_purchase_order_capability(
            order,
            "create_change_order",
            has_items=True,
            has_pending_change=has_pending_change,
        )

        price_type = str(getattr(order, "price_type", None) or "tax_exclusive")
        entered = read_purchase_line_entered_unit_price(src, price_type)
        b_amt = line_amount(src.ordered_quantity, entered)
        before_qty = Decimal(str(src.ordered_quantity or 0))
        row = {
            "line_no": 1,
            "source_item_id": src.id,
            "change_type": OrderChangeLineType.DELIVERY_DATE.value,
            "material_id": src.material_id,
            "material_code": src.material_code,
            "material_name": src.material_name,
            "material_spec": src.material_spec,
            "material_unit": src.unit,
            "before_quantity": src.ordered_quantity,
            "after_quantity": src.ordered_quantity,
            "before_aux_quantity": getattr(src, "aux_quantity", None),
            "after_aux_quantity": getattr(src, "aux_quantity", None),
            "before_unit_price": entered,
            "after_unit_price": entered,
            "before_delivery_date": src.required_date,
            "after_delivery_date": after_delivery_date,
            "before_amount": b_amt,
            "after_amount": b_amt,
            "delta_amount": Decimal("0"),
            "notes": None,
        }

        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            doc = await PurchaseOrderChangeOrder.create(
                tenant_id=tenant_id,
                change_code=await self._generate_code(tenant_id),
                source_order_id=order.id,
                source_order_code=order.order_code,
                change_version=await self._next_version(tenant_id, order.id),
                supplier_id=order.supplier_id,
                supplier_name=order.supplier_name,
                department_id=getattr(order, "department_id", None),
                department_name=getattr(order, "department_name", None),
                change_reason=change_reason,
                change_category=OrderChangeCategory.DELIVERY.value,
                status=DocumentStatus.DRAFT.value,
                review_status=ReviewStatus.PENDING.value,
                before_total_quantity=before_qty,
                after_total_quantity=before_qty,
                before_total_amount=b_amt,
                after_total_amount=b_amt,
                delta_amount=Decimal("0"),
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )
            await PurchaseOrderChangeItem.create(tenant_id=tenant_id, change_order_id=doc.id, **row)
        return await self._to_detail(doc)

    async def create_change_order(
        self, tenant_id: int, data: PurchaseOrderChangeCreate, created_by: int
    ) -> PurchaseOrderChangeWithItemsResponse:
        order = await self._validate_source_order(tenant_id, data.source_order_id)
        rows, b_qty, a_qty, b_amt, a_amt, line_types = await self._build_items_from_payload(tenant_id, order, data.items)
        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            doc = await PurchaseOrderChangeOrder.create(
                tenant_id=tenant_id,
                change_code=await self._generate_code(tenant_id),
                source_order_id=order.id,
                source_order_code=order.order_code,
                change_version=await self._next_version(tenant_id, order.id),
                supplier_id=order.supplier_id,
                supplier_name=order.supplier_name,
                department_id=getattr(order, "department_id", None),
                department_name=getattr(order, "department_name", None),
                change_reason=data.change_reason,
                change_category=data.change_category or infer_change_category(line_types),
                effective_date=data.effective_date,
                status=DocumentStatus.DRAFT.value,
                review_status=ReviewStatus.PENDING.value,
                before_total_quantity=b_qty,
                after_total_quantity=a_qty,
                before_total_amount=b_amt,
                after_total_amount=a_amt,
                delta_amount=a_amt - b_amt,
                header_changes=data.header_changes,
                attachments=data.attachments,
                notes=data.notes,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )
            for row in rows:
                await PurchaseOrderChangeItem.create(tenant_id=tenant_id, change_order_id=doc.id, **row)
        return await self._to_detail(doc)

    async def update_change_order(
        self,
        tenant_id: int,
        change_id: int,
        data: PurchaseOrderChangeUpdate,
        updated_by: int,
        approval_edit_context: Optional[Dict[str, Any]] = None,
        approval_edit_comment: Optional[str] = None,
    ) -> PurchaseOrderChangeWithItemsResponse:
        doc = await PurchaseOrderChangeOrder.get_or_none(tenant_id=tenant_id, id=change_id, deleted_at__isnull=True)
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        is_draft = is_draft_status(doc.status) and not is_submitted_status(doc.status)
        is_pending = normalize_status(doc.status) == DocumentStatus.PENDING_REVIEW.value
        is_rejected = normalize_status(doc.status) == DocumentStatus.REJECTED.value
        if not is_draft and not is_rejected:
            if not (is_pending and approval_edit_context):
                if is_pending and not approval_edit_context:
                    from core.services.approval.approval_edit_guard import ApprovalEditGuard

                    edit_ctx = await ApprovalEditGuard.get_pending_edit_context(
                        tenant_id, "purchase_order_change", change_id, updated_by
                    )
                    if not edit_ctx:
                        raise BusinessLogicError("单据审核中，仅已开启改单权限的当前审批人可修改")
                    approval_edit_context = edit_ctx
                else:
                    raise BusinessLogicError("仅草稿状态可编辑变更单")

        if approval_edit_context:
            from core.config.audit_editable_fields import is_field_editable

            node_editable = approval_edit_context.get("editable_fields")
            preview = data.model_dump(exclude_unset=True, exclude={"items"})
            for field in preview:
                if not is_field_editable("purchase_order_change", field, node_editable):
                    raise ValidationError(f"字段「{field}」不允许在审核中修改")
            if data.items is not None and not is_field_editable("purchase_order_change", "items", node_editable):
                raise ValidationError("字段「变更明细」不允许在审核中修改")

        order = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=doc.source_order_id)
        if not order:
            raise NotFoundError("原采购订单不存在")
        async with in_transaction():
            if data.items is not None:
                rows, b_qty, a_qty, b_amt, a_amt, line_types = await self._build_items_from_payload(
                    tenant_id, order, data.items
                )
                await PurchaseOrderChangeItem.filter(tenant_id=tenant_id, change_order_id=doc.id).delete()
                for row in rows:
                    await PurchaseOrderChangeItem.create(tenant_id=tenant_id, change_order_id=doc.id, **row)
                doc.before_total_quantity = b_qty
                doc.after_total_quantity = a_qty
                doc.before_total_amount = b_amt
                doc.after_total_amount = a_amt
                doc.delta_amount = a_amt - b_amt
                doc.change_category = data.change_category or infer_change_category(line_types)
            doc.change_reason = data.change_reason
            doc.effective_date = data.effective_date
            doc.header_changes = data.header_changes
            doc.attachments = data.attachments
            doc.notes = data.notes
            user_info = await self.get_user_info(updated_by)
            doc.updated_by = updated_by
            doc.updated_by_name = user_info["name"]
            await doc.save()
        return await self._to_detail(doc)

    async def _build_change_list_rows(
        self,
        tenant_id: int,
        docs: List[PurchaseOrderChangeOrder],
        lifecycle_stage: Optional[str] = None,
        include_items: bool = False,
        viewer_id: Optional[int] = None,
    ) -> List[PurchaseOrderChangeListResponse]:
        change_ids = [d.id for d in docs]
        all_items = await PurchaseOrderChangeItem.filter(
            tenant_id=tenant_id, change_order_id__in=change_ids
        ).order_by("change_order_id", "line_no", "id").all() if change_ids else []
        items_by_change: Dict[int, List[PurchaseOrderChangeItem]] = {}
        for it in all_items:
            items_by_change.setdefault(it.change_order_id, []).append(it)

        result: List[PurchaseOrderChangeListResponse] = []
        for doc in docs:
            lifecycle = get_purchase_order_change_lifecycle(doc.status, doc.review_status, doc.applied_at)
            if lifecycle_stage and lifecycle.get("current_stage_key") != lifecycle_stage:
                continue
            doc_items = items_by_change.get(doc.id, [])
            content_items = [i for i in doc_items if self._item_has_change_content(i)]
            has_content = (
                Decimal(str(doc.delta_amount or 0)) != 0
                or bool(doc.header_changes)
                or bool(content_items)
            )
            row = PurchaseOrderChangeListResponse(
                id=doc.id,
                change_code=doc.change_code,
                source_order_id=doc.source_order_id,
                source_order_code=doc.source_order_code,
                change_version=doc.change_version,
                change_category=doc.change_category,
                change_reason=doc.change_reason,
                status=doc.status,
                review_status=doc.review_status,
                before_total_amount=doc.before_total_amount,
                after_total_amount=doc.after_total_amount,
                delta_amount=doc.delta_amount,
                applied_at=doc.applied_at,
                created_at=doc.created_at,
                created_by=doc.created_by,
                created_by_name=doc.created_by_name,
                updated_by=doc.updated_by,
                updated_by_name=doc.updated_by_name,
                lifecycle=lifecycle,
                supplier_id=doc.supplier_id,
                supplier_name=doc.supplier_name,
                partner_name=doc.supplier_name,
                items=[
                    OrderChangeListLinePreview(
                        material_name=str(i.material_name or ""),
                        material_code=i.material_code,
                        line_no=i.line_no,
                        change_type=i.change_type,
                    )
                    for i in content_items
                ]
                if include_items
                else None,
            )
            result.append(
                enrich_purchase_order_change_capabilities_on_response(
                    doc, row, has_change_content=has_content
                )
            )
        from core.services.approval.audit_record_enricher import enrich_items

        return await enrich_items(
            tenant_id, "purchase_order_change", result, viewer_id=viewer_id
        )

    async def list_change_orders(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        source_order_id: Optional[int] = None,
        status: Optional[str] = None,
        lifecycle_stage: Optional[str] = None,
        supplier_id: Optional[int] = None,
        change_category: Optional[str] = None,
        keyword: Optional[str] = None,
        change_code: Optional[str] = None,
        source_order_code: Optional[str] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        order_by: Optional[str] = None,
        include_items: bool = False,
        viewer_id: Optional[int] = None,
    ) -> Tuple[List[PurchaseOrderChangeListResponse], int]:
        qs = PurchaseOrderChangeOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if source_order_id:
            qs = qs.filter(source_order_id=source_order_id)
        if status:
            qs = qs.filter(status=status)
        if supplier_id is not None and int(supplier_id) > 0:
            qs = qs.filter(supplier_id=int(supplier_id))
        if change_category and str(change_category).strip():
            qs = qs.filter(change_category=str(change_category).strip())
        if start_date:
            qs = qs.filter(created_at__gte=datetime.combine(start_date, datetime.min.time()))
        if end_date:
            qs = qs.filter(created_at__lte=datetime.combine(end_date, datetime.max.time()))
        if keyword and str(keyword).strip():
            kw = str(keyword).strip()
            from apps.kuaizhizao.utils.list_item_material_keyword import (
                header_ids_matching_item_material,
            )

            material_change_ids = await header_ids_matching_item_material(
                tenant_id,
                PurchaseOrderChangeItem,
                "change_order_id",
                kw,
            )
            qs = qs.filter(
                Q(change_code__icontains=kw)
                | Q(supplier_name__icontains=kw)
                | Q(source_order_code__icontains=kw)
                | Q(change_reason__icontains=kw)
                | Q(id__in=material_change_ids)
            )
        if change_code and str(change_code).strip():
            qs = qs.filter(change_code__icontains=change_code.strip())
        if source_order_code and str(source_order_code).strip():
            qs = qs.filter(source_order_code__icontains=source_order_code.strip())

        order_clause = order_by if order_by else "-created_at"
        field = order_clause.lstrip("-")
        if field not in PURCHASE_ORDER_CHANGE_SORTABLE_FIELDS:
            order_clause = "-created_at"
        lifecycle_filter = (lifecycle_stage or "").strip()

        if lifecycle_filter:
            docs = await qs.order_by(order_clause, "-id").all()
            rows = await self._build_change_list_rows(
                tenant_id,
                docs,
                lifecycle_stage=lifecycle_filter,
                include_items=include_items,
                viewer_id=viewer_id,
            )
            total = len(rows)
            return rows[skip : skip + limit], total

        total = await qs.count()
        docs = await qs.order_by(order_clause, "-id").offset(skip).limit(limit)
        rows = await self._build_change_list_rows(
            tenant_id, docs, include_items=include_items, viewer_id=viewer_id
        )
        return rows, total

    async def get_by_id(self, tenant_id: int, change_id: int) -> PurchaseOrderChangeWithItemsResponse:
        doc = await PurchaseOrderChangeOrder.get_or_none(tenant_id=tenant_id, id=change_id, deleted_at__isnull=True)
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        resp = await self._to_detail(doc)
        from core.services.approval.audit_record_enricher import enrich_record

        return await enrich_record(tenant_id, "purchase_order_change", resp)

    async def list_by_order(self, tenant_id: int, order_id: int) -> List[PurchaseOrderChangeListResponse]:
        rows, _total = await self.list_change_orders(tenant_id, skip=0, limit=100, source_order_id=order_id)
        return rows

    async def _reset_linked_delay_reports(self, tenant_id: int, change_id: int) -> None:
        from apps.kuaizhizao.models.purchase_arrival_delay_report import PurchaseArrivalDelayReport

        reports = await PurchaseArrivalDelayReport.filter(
            tenant_id=tenant_id,
            purchase_order_change_id=change_id,
            deleted_at__isnull=True,
        ).all()
        deleted_at = resolve_business_datetime()
        for report in reports:
            report.purchase_order_change_id = None
            report.purchase_order_change_code = None
            report.deleted_at = deleted_at
            await report.save()

    async def delete_change_order(self, tenant_id: int, change_id: int) -> None:
        doc = await PurchaseOrderChangeOrder.get_or_none(tenant_id=tenant_id, id=change_id, deleted_at__isnull=True)
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        assert_purchase_order_change_capability(doc, "delete")
        async with in_transaction():
            doc.deleted_at = resolve_business_datetime()
            await doc.save()
            await self._reset_linked_delay_reports(tenant_id, change_id)

    async def submit(self, tenant_id: int, change_id: int, operator_id: int) -> PurchaseOrderChangeWithItemsResponse:
        """内部一次进入审核。HTTP 与统一审核的提交只调用 commit。"""
        doc = await PurchaseOrderChangeOrder.get_or_none(tenant_id=tenant_id, id=change_id, deleted_at__isnull=True)
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        has_content = await self._has_change_content(tenant_id, doc)
        assert_purchase_order_change_capability(doc, "submit", has_change_content=has_content)
        await self._purge_noop_change_items(tenant_id, doc)
        return await self._enter_change_review(tenant_id, doc, operator_id)

    async def commit(self, tenant_id: int, change_id: int, operator_id: int) -> PurchaseOrderChangeWithItemsResponse:
        doc = await PurchaseOrderChangeOrder.get_or_none(tenant_id=tenant_id, id=change_id, deleted_at__isnull=True)
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        if is_submitted_status(doc.status):
            return await self._to_detail(doc)
        has_content = await self._has_change_content(tenant_id, doc)
        assert_purchase_order_change_capability(doc, "submit", has_change_content=has_content)
        await self._purge_noop_change_items(tenant_id, doc)
        has_content = await self._has_change_content(tenant_id, doc)
        assert_purchase_order_change_capability(doc, "submit", has_change_content=has_content)
        user_info = await self.get_user_info(operator_id)
        doc.status = DocumentStatus.SUBMITTED.value
        doc.review_status = ReviewStatus.DRAFT.value
        doc.updated_by = operator_id
        doc.updated_by_name = user_info["name"]
        await doc.save()
        return await self._to_detail(doc)

    async def submit_for_review(
        self, tenant_id: int, change_id: int, operator_id: int
    ) -> PurchaseOrderChangeWithItemsResponse:
        doc = await PurchaseOrderChangeOrder.get_or_none(tenant_id=tenant_id, id=change_id, deleted_at__isnull=True)
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        if not is_submitted_status(doc.status):
            raise BusinessLogicError("请先提交采购变更单，再提交审核")
        return await self._enter_change_review(tenant_id, doc, operator_id)

    async def _enter_change_review(
        self,
        tenant_id: int,
        doc: PurchaseOrderChangeOrder,
        operator_id: int,
    ) -> PurchaseOrderChangeWithItemsResponse:
        change_id = int(doc.id)
        audit_required = await self.business_config_service.check_audit_required(tenant_id, "purchase_order_change")
        user_info = await self.get_user_info(operator_id)
        pending_approver_ids: List[int] = []
        approval_instance = None
        if audit_required:
            doc.status = DocumentStatus.PENDING_REVIEW.value
            doc.review_status = ReviewStatus.PENDING.value
            try:
                from core.models.approval_task import ApprovalTask
                from core.services.approval.approval_instance_service import ApprovalInstanceService

                approval_instance = await ApprovalInstanceService.start_approval_for_node(
                    tenant_id=tenant_id,
                    user_id=operator_id,
                    node_key="purchase_order_change",
                    entity_type="purchase_order_change",
                    entity_id=change_id,
                    entity_uuid=str(doc.uuid),
                    title=f"采购变更单审批: {doc.change_code}",
                    content=(
                        f"原采购订单: {doc.source_order_code or '—'}, "
                        f"供应商: {doc.supplier_name or '—'}"
                    ),
                )
                if approval_instance:
                    task_approver_ids = await ApprovalTask.filter(
                        tenant_id=tenant_id,
                        approval_instance_id=approval_instance.id,
                        status="pending",
                    ).values_list("approver_id", flat=True)
                    pending_approver_ids = [
                        int(uid) for uid in task_approver_ids if uid is not None and int(uid) > 0
                    ]
                    if approval_instance.current_approver_id and int(approval_instance.current_approver_id) > 0:
                        pending_approver_ids.append(int(approval_instance.current_approver_id))
                    pending_approver_ids = list(dict.fromkeys(pending_approver_ids))
            except Exception as exc:
                from loguru import logger

                logger.warning(
                    "启动采购变更单审批流程失败 tenant={} change={}: {}",
                    tenant_id,
                    change_id,
                    exc,
                )
        else:
            doc.status = DocumentStatus.AUDITED.value
            doc.review_status = ReviewStatus.APPROVED.value
        doc.updated_by = operator_id
        doc.updated_by_name = user_info["name"]
        await doc.save()
        if audit_required:
            from apps.kuaizhizao.services.kuaizhizao_business_notification import (
                ACTION_SUBMITTED,
                DOC_PURCHASE_ORDER_CHANGE,
                dispatch_kuaizhizao_notification,
            )

            try:
                await dispatch_kuaizhizao_notification(
                    tenant_id,
                    trigger_document=DOC_PURCHASE_ORDER_CHANGE,
                    trigger_action=ACTION_SUBMITTED,
                    variables={
                        "change_code": doc.change_code or str(change_id),
                        "source_order_code": doc.source_order_code or "—",
                        "supplier_name": doc.supplier_name or "—",
                        "change_reason": doc.change_reason or "—",
                        "detail_path": (
                            "/apps/kuaizhizao/purchase-management/purchase-order-changes"
                            f"?highlight={change_id}"
                        ),
                        "purchase_order_change_id": str(change_id),
                    },
                    context={
                        "creator_user_id": doc.created_by,
                        "submitted_notify_user_ids": pending_approver_ids,
                    },
                )
            except Exception as exc:
                from loguru import logger

                logger.warning(
                    "采购变更单提交消息提醒失败 tenant={} change={}: {}",
                    tenant_id,
                    change_id,
                    exc,
                )
        if not audit_required:
            if await self._require_change_confirm(tenant_id):
                return await self._to_detail(doc)
            return await self.apply(tenant_id, change_id, operator_id)
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance and approval_instance_finished_on_submit(approval_instance):
            return await self.approve(
                tenant_id,
                change_id,
                ApproveChangeRequest(approved=True),
                operator_id,
            )
        return await self._to_detail(doc)

    async def approve(
        self, tenant_id: int, change_id: int, body: ApproveChangeRequest, operator_id: int
    ) -> PurchaseOrderChangeWithItemsResponse:
        doc = await PurchaseOrderChangeOrder.get_or_none(tenant_id=tenant_id, id=change_id, deleted_at__isnull=True)
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        assert_purchase_order_change_capability(doc, "approve")

        audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "purchase_order_change"
        )
        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="purchase_order_change",
                entity_id=change_id,
            )
            assert_manual_approval_action_allowed(
                gate,
                doc_label="采购变更单",
                verb="审核" if body.approved else "驳回",
            )

        doc.reviewer_id = operator_id
        doc.reviewer_name = await self.get_user_name(operator_id)
        doc.review_time = resolve_business_datetime()
        doc.review_remarks = body.review_remarks
        if body.approved:
            doc.status = DocumentStatus.AUDITED.value
            doc.review_status = ReviewStatus.APPROVED.value
        else:
            doc.status = DocumentStatus.REJECTED.value
            doc.review_status = ReviewStatus.REJECTED.value
        user_info = await self.get_user_info(operator_id)
        doc.updated_by = operator_id
        doc.updated_by_name = user_info["name"]
        await doc.save()
        if body.approved:
            from apps.kuaizhizao.services.kuaizhizao_business_notification import (
                ACTION_APPROVED,
                DOC_PURCHASE_ORDER_CHANGE,
                dispatch_kuaizhizao_notification,
            )

            try:
                await dispatch_kuaizhizao_notification(
                    tenant_id,
                    trigger_document=DOC_PURCHASE_ORDER_CHANGE,
                    trigger_action=ACTION_APPROVED,
                    variables={
                        "change_code": doc.change_code or str(change_id),
                        "source_order_code": doc.source_order_code or "—",
                        "supplier_name": doc.supplier_name or "—",
                        "detail_path": (
                            "/apps/kuaizhizao/purchase-management/purchase-order-changes"
                            f"?highlight={change_id}"
                        ),
                        "purchase_order_change_id": str(change_id),
                    },
                    context={"creator_user_id": doc.created_by},
                )
            except Exception as exc:
                from loguru import logger

                logger.warning(
                    "采购变更单审核消息提醒失败 tenant={} change={}: {}",
                    tenant_id,
                    change_id,
                    exc,
                )
        if body.approved:
            if await self._require_change_confirm(tenant_id):
                return await self._to_detail(doc)
            return await self.apply(tenant_id, change_id, operator_id)
        return await self._to_detail(doc)

    async def withdraw(self, tenant_id: int, change_id: int, operator_id: int) -> PurchaseOrderChangeWithItemsResponse:
        doc = await PurchaseOrderChangeOrder.get_or_none(tenant_id=tenant_id, id=change_id, deleted_at__isnull=True)
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        assert_purchase_order_change_capability(doc, "withdraw_submit")
        if is_submitted_status(doc.status):
            doc.status = DocumentStatus.DRAFT.value
            doc.review_status = ReviewStatus.DRAFT.value
        else:
            try:
                from core.services.approval.approval_instance_service import ApprovalInstanceService

                await ApprovalInstanceService.cancel_approval(
                    tenant_id=tenant_id,
                    entity_type="purchase_order_change",
                    entity_id=change_id,
                    operator_id=operator_id,
                )
            except Exception as exc:
                from loguru import logger

                logger.warning(
                    "取消采购变更单审批流程失败 tenant={} change={}: {}",
                    tenant_id,
                    change_id,
                    exc,
                )
                raise BusinessLogicError("撤回失败：无法取消审批流程，请重试") from exc
            doc.status = DocumentStatus.SUBMITTED.value
            doc.review_status = ReviewStatus.DRAFT.value
        user_info = await self.get_user_info(operator_id)
        doc.updated_by = operator_id
        doc.updated_by_name = user_info["name"]
        await doc.save()
        return await self._to_detail(doc)

    async def revoke_purchase_order_change_approval(
        self,
        tenant_id: int,
        change_id: int,
        operator_id: int,
    ) -> PurchaseOrderChangeWithItemsResponse:
        """撤销审核：一律回到草稿，须重新提交再审。已生效变更单不可撤销。"""
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )
        from core.services.approval.uni_audit_service import UniAuditService

        doc = await PurchaseOrderChangeOrder.get_or_none(
            tenant_id=tenant_id, id=change_id, deleted_at__isnull=True
        )
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        assert_purchase_order_change_capability(doc, "revoke_approval")

        audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "purchase_order_change"
        )

        async def _do_revoke(*, reopened: bool = False) -> PurchaseOrderChangeWithItemsResponse:
            landing = resolve_revoke_to_draft_landing_phase(
                manual_audit_enabled=audit_required,
                flow_reopened=reopened,
            )
            user_info = await self.get_user_info(operator_id)
            if landing == "pending":
                doc.status = DocumentStatus.PENDING_REVIEW.value
                doc.review_status = ReviewStatus.PENDING.value
            else:
                doc.status = DocumentStatus.DRAFT.value
                doc.review_status = ReviewStatus.DRAFT.value
            doc.reviewer_id = None
            doc.reviewer_name = None
            doc.review_time = None
            doc.review_remarks = None
            doc.updated_by = operator_id
            doc.updated_by_name = user_info["name"]
            await doc.save()
            return await self._to_detail(doc)

        return await UniAuditService.revoke_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="purchase_order_change",
            entity_id=change_id,
            operator_id=operator_id,
            flow_revoke=_do_revoke,
        )

    async def preview_impact(self, tenant_id: int, change_id: int) -> ChangeImpactPreviewResponse:
        doc = await self.get_by_id(tenant_id, change_id)
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        impact = await DocumentRelationNewService().get_change_impact_purchase_order(tenant_id, doc.source_order_id)
        return ChangeImpactPreviewResponse(
            blocking_errors=[],
            warnings=[],
            affected_receipt_notices=impact.get("affected_receipt_notices", []),
            affected_inbounds=impact.get("affected_inbounds", []),
            recommended_actions=impact.get("recommended_actions", []),
        )

    async def apply(self, tenant_id: int, change_id: int, operator_id: int) -> PurchaseOrderChangeWithItemsResponse:
        doc = await PurchaseOrderChangeOrder.get_or_none(tenant_id=tenant_id, id=change_id, deleted_at__isnull=True)
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        if doc.status == OrderChangeApplyStatus.APPLIED.value:
            return await self._to_detail(doc)
        assert_purchase_order_change_capability(doc, "apply")

        order = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=doc.source_order_id)
        if not order:
            raise NotFoundError("原采购订单不存在")
        items = await PurchaseOrderChangeItem.filter(tenant_id=tenant_id, change_order_id=doc.id).all()
        user_info = await self.get_user_info(operator_id)
        operator_name = user_info["name"]

        async with in_transaction():
            if doc.header_changes:
                for field, val in doc.header_changes.items():
                    old_val = getattr(order, field, None)
                    if str(old_val) != str(val):
                        await PurchaseOrderChange.create(
                            tenant_id=tenant_id,
                            order_id=order.id,
                            change_type="Modify",
                            field_name=field,
                            old_value=str(old_val),
                            new_value=str(val),
                            reason=doc.change_reason,
                            operator_id=operator_id,
                            operator_name=operator_name,
                        )
                        setattr(order, field, val)

            for ch in items:
                if not self._item_has_change_content(ch):
                    continue
                if ch.change_type == OrderChangeLineType.LINE_ADD.value:
                    qty = Decimal(str(ch.after_quantity or 0))
                    price = Decimal(str(ch.after_unit_price or 0))
                    required_date = ch.after_delivery_date or order.order_date
                    if not ch.material_id:
                        raise BusinessLogicError("新增行缺少物料")
                    if qty <= 0:
                        raise BusinessLogicError("新增行采购数量必须大于 0")
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Add",
                        field_name=f"line_add_{ch.material_code}",
                        old_value="0",
                        new_value=str(qty),
                        reason=doc.change_reason,
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                    from apps.kuaizhizao.finance.services.purchase_settlement import (
                        normalize_po_tax_rate_to_percent,
                    )

                    created_item = await PurchaseOrderItem.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        material_id=ch.material_id,
                        material_code=ch.material_code or "",
                        material_name=ch.material_name or "",
                        material_spec=ch.material_spec,
                        unit=ch.material_unit or "",
                        ordered_quantity=qty,
                        received_quantity=Decimal("0"),
                        outstanding_quantity=qty,
                        unit_price=Decimal("0"),
                        total_price=Decimal("0"),
                        tax_rate=normalize_po_tax_rate_to_percent(
                            getattr(order, "tax_rate", None)
                        ),
                        required_date=required_date,
                    )
                    await self._write_po_line_pricing_from_entered(
                        tenant_id=tenant_id,
                        order=order,
                        po_item=created_item,
                        qty=qty,
                        entered_unit_price=price,
                    )
                    await created_item.save()
                    # 回写 source_item_id，便于撤销生效精确定位新增行
                    ch.source_item_id = int(created_item.id)
                    await ch.save(update_fields=["source_item_id", "updated_at"])
                    continue

                if not ch.source_item_id:
                    continue
                po_item = await PurchaseOrderItem.get_or_none(tenant_id=tenant_id, id=ch.source_item_id, order_id=order.id)
                if not po_item:
                    continue
                if ch.change_type == OrderChangeLineType.LINE_CANCEL.value:
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Cancel",
                        field_name=f"line_{po_item.id}",
                        old_value=str(po_item.ordered_quantity),
                        new_value="0",
                        reason=doc.change_reason,
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                    await po_item.delete()
                    continue
                after_qty = (
                    Decimal(str(ch.after_quantity))
                    if ch.after_quantity is not None
                    else Decimal(str(po_item.ordered_quantity or 0))
                )
                # 数量改为 0 等价于取消行，避免留下 ordered_quantity=0 拖垮列表序列化
                if after_qty <= 0:
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Cancel",
                        field_name=f"line_{po_item.id}",
                        old_value=str(po_item.ordered_quantity),
                        new_value="0",
                        reason=doc.change_reason,
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                    await po_item.delete()
                    continue
                if ch.after_quantity != ch.before_quantity:
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Quantity",
                        field_name=f"line_{po_item.id}_quantity",
                        old_value=str(ch.before_quantity),
                        new_value=str(ch.after_quantity),
                        reason=doc.change_reason,
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                if ch.after_unit_price != ch.before_unit_price:
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Price",
                        field_name=f"line_{po_item.id}_price",
                        old_value=str(ch.before_unit_price),
                        new_value=str(ch.after_unit_price),
                        reason=doc.change_reason,
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                if optional_decimals_differ(ch.after_aux_quantity, po_item.aux_quantity):
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Quantity",
                        field_name=f"line_{po_item.id}_aux_quantity",
                        old_value=str(ch.before_aux_quantity if ch.before_aux_quantity is not None else ""),
                        new_value=str(ch.after_aux_quantity if ch.after_aux_quantity is not None else ""),
                        reason=doc.change_reason,
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                    po_item.aux_quantity = ch.after_aux_quantity
                po_item.ordered_quantity = after_qty
                entered_after = (
                    Decimal(str(ch.after_unit_price))
                    if ch.after_unit_price is not None
                    else read_purchase_line_entered_unit_price(
                        po_item, str(getattr(order, "price_type", None) or "tax_exclusive")
                    )
                )
                await self._write_po_line_pricing_from_entered(
                    tenant_id=tenant_id,
                    order=order,
                    po_item=po_item,
                    qty=after_qty,
                    entered_unit_price=entered_after,
                )
                po_item.required_date = ch.after_delivery_date or po_item.required_date
                received = Decimal(str(po_item.received_quantity or 0))
                po_item.outstanding_quantity = max(Decimal("0"), po_item.ordered_quantity - received)
                await po_item.save()

            order.updated_by = operator_id
            order.updated_by_name = operator_name
            await self._sync_po_header_amounts_after_change(tenant_id, order)
            await self._rollup_po_delivery_date(order)
            await self._sync_open_receipt_notice_dates(tenant_id, order.id, order.delivery_date)

            doc.status = OrderChangeApplyStatus.APPLIED.value
            doc.applied_at = resolve_business_datetime()
            doc.applied_by = operator_id
            doc.updated_by = operator_id
            doc.updated_by_name = operator_name
            await doc.save()

        try:
            from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
            from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
            await DocumentRelationNewService().create_relation(
                tenant_id=tenant_id,
                relation_data=DocumentRelationCreate(
                    source_type="purchase_order",
                    source_id=order.id,
                    source_code=order.order_code,
                    source_name=order.order_code,
                    target_type="purchase_order_change",
                    target_id=doc.id,
                    target_code=doc.change_code,
                    target_name=doc.change_code,
                    relation_type="source",
                    relation_mode="push",
                    relation_desc="采购订单变更",
                ),
                created_by=operator_id,
            )
        except Exception:
            pass

        from apps.kuaizhizao.services.purchase_arrival_delay_service import PurchaseArrivalDelayService
        await PurchaseArrivalDelayService().mark_applied_for_change(tenant_id, change_id)

        return await self._to_detail(doc)

    async def _resolve_po_item_for_unapply(
        self,
        *,
        tenant_id: int,
        order_id: int,
        ch: PurchaseOrderChangeItem,
        include_deleted: bool = False,
    ) -> Optional[PurchaseOrderItem]:
        q = PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order_id)
        if not include_deleted:
            q = q.filter(deleted_at__isnull=True)
        if ch.source_item_id:
            hit = await q.filter(id=int(ch.source_item_id)).first()
            if hit:
                return hit
        if ch.change_type != OrderChangeLineType.LINE_ADD.value or not ch.material_id:
            return None
        after_qty = Decimal(str(ch.after_quantity or 0))
        after_price = Decimal(str(ch.after_unit_price or 0))
        candidates = await q.filter(material_id=int(ch.material_id)).all()
        for row in candidates:
            if Decimal(str(row.ordered_quantity or 0)) != after_qty:
                continue
            display = getattr(row, "display_unit_price", None)
            row_entered = (
                Decimal(str(display))
                if display is not None and str(display).strip() != ""
                else Decimal(str(row.unit_price or 0))
            )
            if row_entered != after_price:
                continue
            return row
        return None

    async def unapply(
        self, tenant_id: int, change_id: int, operator_id: int
    ) -> PurchaseOrderChangeWithItemsResponse:
        """撤销生效：按变更快照回滚原采购订单，单据回到已审核待生效，可再反审核。"""
        doc = await PurchaseOrderChangeOrder.get_or_none(
            tenant_id=tenant_id, id=change_id, deleted_at__isnull=True
        )
        if not doc:
            raise NotFoundError(f"采购变更单不存在: {change_id}")
        assert_purchase_order_change_capability(doc, "withdraw_apply")

        order = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=doc.source_order_id)
        if not order:
            raise NotFoundError("原采购订单不存在")
        items = await PurchaseOrderChangeItem.filter(
            tenant_id=tenant_id, change_order_id=doc.id
        ).all()
        user_info = await self.get_user_info(operator_id)
        operator_name = user_info["name"]

        async with in_transaction():
            if doc.header_changes and isinstance(doc.header_changes, dict):
                for field, after_val in doc.header_changes.items():
                    log = (
                        await PurchaseOrderChange.filter(
                            tenant_id=tenant_id,
                            order_id=order.id,
                            field_name=str(field),
                            new_value=str(after_val),
                            reason=doc.change_reason,
                        )
                        .order_by("-id")
                        .first()
                    )
                    if log is None:
                        # apply 时字段未实际改动，无需回滚
                        continue
                    if log.old_value is None:
                        raise BusinessLogicError(
                            f"无法撤销表头字段「{field}」：缺少变更前快照，请新建反向变更单"
                        )
                    setattr(order, field, log.old_value)
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Modify",
                        field_name=str(field),
                        old_value=str(after_val),
                        new_value=str(log.old_value),
                        reason=f"撤销生效：{doc.change_code}",
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )

            for ch in items:
                if not self._item_has_change_content(ch):
                    continue

                if ch.change_type == OrderChangeLineType.LINE_ADD.value:
                    po_item = await self._resolve_po_item_for_unapply(
                        tenant_id=tenant_id, order_id=order.id, ch=ch
                    )
                    if not po_item:
                        raise BusinessLogicError(
                            f"撤销生效失败：找不到新增行物料 {ch.material_code or ch.material_id}"
                        )
                    received = Decimal(str(po_item.received_quantity or 0))
                    if received > 0:
                        raise BusinessLogicError(
                            f"撤销生效失败：新增行 {po_item.material_code} 已有到货，请先处理入库"
                        )
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Cancel",
                        field_name=f"line_add_unapply_{po_item.id}",
                        old_value=str(po_item.ordered_quantity),
                        new_value="0",
                        reason=f"撤销生效：{doc.change_code}",
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                    await po_item.delete()
                    continue

                was_cancel = ch.change_type == OrderChangeLineType.LINE_CANCEL.value or (
                    ch.after_quantity is not None and Decimal(str(ch.after_quantity)) <= 0
                )
                if was_cancel:
                    # apply 对取消行硬删；撤销生效按变更快照重建
                    before_qty = Decimal(str(ch.before_quantity or 0))
                    before_price = Decimal(str(ch.before_unit_price or 0))
                    required_date = ch.before_delivery_date or order.order_date
                    if not ch.material_id:
                        raise BusinessLogicError("撤销生效失败：取消行缺少物料快照，无法恢复")
                    from apps.kuaizhizao.finance.services.purchase_settlement import (
                        normalize_po_tax_rate_to_percent,
                    )

                    restored = await PurchaseOrderItem.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        material_id=ch.material_id,
                        material_code=ch.material_code or "",
                        material_name=ch.material_name or "",
                        material_spec=ch.material_spec,
                        unit=ch.material_unit or "",
                        ordered_quantity=before_qty,
                        aux_quantity=ch.before_aux_quantity,
                        received_quantity=Decimal("0"),
                        outstanding_quantity=before_qty,
                        unit_price=Decimal("0"),
                        total_price=Decimal("0"),
                        tax_rate=normalize_po_tax_rate_to_percent(
                            getattr(order, "tax_rate", None)
                        ),
                        required_date=required_date,
                    )
                    await self._write_po_line_pricing_from_entered(
                        tenant_id=tenant_id,
                        order=order,
                        po_item=restored,
                        qty=before_qty,
                        entered_unit_price=before_price,
                    )
                    await restored.save()
                    ch.source_item_id = int(restored.id)
                    await ch.save(update_fields=["source_item_id", "updated_at"])
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Add",
                        field_name=f"line_cancel_unapply_{restored.id}",
                        old_value="0",
                        new_value=str(before_qty),
                        reason=f"撤销生效：{doc.change_code}",
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                    continue

                po_item = await self._resolve_po_item_for_unapply(
                    tenant_id=tenant_id, order_id=order.id, ch=ch
                )
                if not po_item:
                    raise BusinessLogicError(
                        f"撤销生效失败：找不到原明细行 {ch.material_code or ch.source_item_id}"
                    )
                before_qty = (
                    Decimal(str(ch.before_quantity))
                    if ch.before_quantity is not None
                    else Decimal(str(po_item.ordered_quantity or 0))
                )
                received = Decimal(str(po_item.received_quantity or 0))
                if received > before_qty:
                    raise BusinessLogicError(
                        f"撤销生效失败：物料 {po_item.material_code} 已到货 {received}，"
                        f"超过变更前数量 {before_qty}"
                    )
                if ch.before_quantity is not None and ch.after_quantity != ch.before_quantity:
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Quantity",
                        field_name=f"line_{po_item.id}_quantity",
                        old_value=str(po_item.ordered_quantity),
                        new_value=str(before_qty),
                        reason=f"撤销生效：{doc.change_code}",
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                if ch.before_unit_price is not None and ch.after_unit_price != ch.before_unit_price:
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Price",
                        field_name=f"line_{po_item.id}_price",
                        old_value=str(
                            read_purchase_line_entered_unit_price(
                                po_item,
                                str(getattr(order, "price_type", None) or "tax_exclusive"),
                            )
                        ),
                        new_value=str(ch.before_unit_price),
                        reason=f"撤销生效：{doc.change_code}",
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                po_item.ordered_quantity = before_qty
                entered_before = (
                    Decimal(str(ch.before_unit_price))
                    if ch.before_unit_price is not None
                    else read_purchase_line_entered_unit_price(
                        po_item, str(getattr(order, "price_type", None) or "tax_exclusive")
                    )
                )
                await self._write_po_line_pricing_from_entered(
                    tenant_id=tenant_id,
                    order=order,
                    po_item=po_item,
                    qty=before_qty,
                    entered_unit_price=entered_before,
                )
                if ch.before_delivery_date is not None:
                    po_item.required_date = ch.before_delivery_date
                if optional_decimals_differ(po_item.aux_quantity, ch.before_aux_quantity):
                    await PurchaseOrderChange.create(
                        tenant_id=tenant_id,
                        order_id=order.id,
                        change_type="Quantity",
                        field_name=f"line_{po_item.id}_aux_quantity",
                        old_value=str(
                            ch.after_aux_quantity if ch.after_aux_quantity is not None else ""
                        ),
                        new_value=str(
                            ch.before_aux_quantity if ch.before_aux_quantity is not None else ""
                        ),
                        reason=f"撤销生效：{doc.change_code}",
                        operator_id=operator_id,
                        operator_name=operator_name,
                    )
                    po_item.aux_quantity = ch.before_aux_quantity
                po_item.outstanding_quantity = max(Decimal("0"), before_qty - received)
                await po_item.save()

            order.updated_by = operator_id
            order.updated_by_name = operator_name
            await self._sync_po_header_amounts_after_change(tenant_id, order)
            await self._rollup_po_delivery_date(order)
            await self._sync_open_receipt_notice_dates(tenant_id, order.id, order.delivery_date)

            doc.status = DocumentStatus.AUDITED.value
            doc.review_status = ReviewStatus.APPROVED.value
            doc.applied_at = None
            doc.applied_by = None
            doc.updated_by = operator_id
            doc.updated_by_name = operator_name
            await doc.save()

        from apps.kuaizhizao.services.purchase_arrival_delay_service import (
            PurchaseArrivalDelayService,
        )

        await PurchaseArrivalDelayService().clear_applied_for_change(tenant_id, change_id)
        return await self._to_detail(doc)
