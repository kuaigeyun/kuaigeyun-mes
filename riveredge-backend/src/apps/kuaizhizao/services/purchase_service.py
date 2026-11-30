"""
采购订单服务

提供采购订单相关的业务逻辑处理。

Author: Luigi Lu
Date: 2025-12-30
"""
from apps.common.optional_pro import require_pro_orm

import json
from datetime import datetime, date, time
from typing import List, Optional, Dict, Any, Sequence
from decimal import Decimal

from tortoise.transactions import in_transaction
from tortoise.expressions import Q
from tortoise.functions import Sum, Count

from apps.common.base_service import AppBaseService
from infra.exceptions.exceptions import NotFoundError, ValidationError, BusinessLogicError
from infra.models.user import User as CurrentUser
from loguru import logger

from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem, PurchaseOrderChange, effective_po_item_outstanding
from apps.kuaizhizao.utils.document_line_material_snapshot import enrich_line_dicts_with_partner_snapshots
from apps.master_data.models.supplier import Supplier
from apps.master_data.models.material import Material
from apps.kuaizhizao.schemas.purchase import (
    PurchaseOrderCreate, PurchaseOrderUpdate, PurchaseOrderResponse,
    PurchaseOrderListResponse, PurchaseOrderItemResponse,
    PurchaseOrderApprove, PurchaseOrderConfirm, PurchaseOrderListParams,
    MaterialPriceHistoryResponse, MaterialPriceHistoryItem,
    PurchaseTrackingResponse, PurchaseTrackingNode,
    PriceComparisonResponse, MaterialPriceComparison, PriceComparisonItem,
    PurchaseReceiptPullCandidate,
)


from apps.kuaizhizao.utils.document_source_types import is_purchase_requisition_source_type as _is_purchase_requisition_source_type


def _assert_purchase_order_department(
    department_id: Any, department_name: Any
) -> tuple[int, str]:
    did = int(department_id or 0)
    name = str(department_name or "").strip()
    if did <= 0 or not name:
        raise ValidationError("请选择部门")
    return did, name
from apps.kuaizhizao.constants import DocumentStatus, ReviewStatus, LEGACY_AUDITED_VALUES, is_draft_status, is_pending_review_status
from infra.services.business_config_service import BusinessConfigService
from apps.kuaizhizao.services.document_action_policy.enricher import (
    enrich_purchase_order_detail_capabilities,
    enrich_purchase_order_list_capabilities,
)
from core.utils.timezone_utils import resolve_business_datetime, to_site_date, today_site_str
from core.utils.quantity_precision import quantize_business_quantity
from apps.kuaizhizao.utils.document_amount_write import line_total_qty_unit_price
from apps.kuaizhizao.services.document_action_policy.purchase_order import (
    assert_purchase_order_capability,
    derive_purchase_order_capabilities,
)

PURCHASE_ORDER_SORTABLE_FIELDS = frozenset({
    "order_code",
    "supplier_name",
    "buyer_name",
    "order_date",
    "delivery_date",
    "total_quantity",
    "total_amount",
    "status",
    "review_status",
    "created_at",
    "updated_at",
})


def resolve_purchase_order_list_total_quantity(
    order: Any,
    ordered_total: Decimal,
    items: Optional[Sequence[Any]] = None,
) -> Decimal:
    """列表总数量：明细 ordered_quantity 汇总（与收货进度同源）；头表未同步时回退明细。"""
    total = Decimal(str(ordered_total or 0))
    if total > 0:
        return total
    header_qty = getattr(order, "total_quantity", None)
    if header_qty is not None:
        header_dec = Decimal(str(header_qty))
        if header_dec > 0:
            return header_dec
    if items:
        line_sum = sum(
            (Decimal(str(getattr(it, "ordered_quantity", 0) or 0)) for it in items),
            Decimal("0"),
        )
        if line_sum > 0:
            return line_sum
    return total


class PurchaseService(AppBaseService[PurchaseOrder]):
    """采购订单服务类"""

    def __init__(self):
        super().__init__(PurchaseOrder)
        self.business_config_service = BusinessConfigService()

    @staticmethod
    def _format_user_display_name(user: Any) -> str:
        return str(getattr(user, "full_name", None) or getattr(user, "username", None) or user.id)

    @staticmethod
    async def _purchase_order_has_purchase_receipt(tenant_id: int, order_id: int) -> bool:
        from apps.kuaizhizao.finance.services.purchase_order_finance_lifecycle import (
            purchase_order_has_linked_purchase_receipt,
        )

        return await purchase_order_has_linked_purchase_receipt(tenant_id, int(order_id))

    async def _resolve_buyer_fields(self, data: Dict[str, Any]) -> None:
        """buyer_id 有值但 buyer_name 为空时，从用户主数据解析姓名；清空采购员时同步清空姓名。"""
        if "buyer_id" not in data:
            return
        buyer_id = data.get("buyer_id")
        if buyer_id is None or int(buyer_id or 0) <= 0:
            data["buyer_name"] = None
            return
        if str(data.get("buyer_name") or "").strip():
            return
        data["buyer_name"] = await self.get_user_name(int(buyer_id))

    async def _batch_buyer_display_names(
        self, tenant_id: int, buyer_ids: List[int]
    ) -> Dict[int, str]:
        uid_set = list({int(i) for i in buyer_ids if i and int(i) > 0})
        if not uid_set:
            return {}
        from infra.models.user import User as UserModel

        users = await UserModel.filter(
            tenant_id=tenant_id,
            id__in=uid_set,
            deleted_at__isnull=True,
        ).all()
        return {int(u.id): self._format_user_display_name(u) for u in users}

    @staticmethod
    def _extract_material_purchase_benchmark_price(material: Material) -> Optional[Decimal]:
        """
        从物料默认值中提取采购基准价，用于采购价格偏差风控。
        优先级：defaults.purchase.standard_price -> defaults.purchase.purchase_price -> source_config.purchase_price。
        """
        def _to_decimal(v: Any) -> Optional[Decimal]:
            if v is None or v == "":
                return None
            try:
                d = Decimal(str(v))
            except Exception:
                return None
            if d <= 0:
                return None
            return d

        defaults = getattr(material, "defaults", None)
        if isinstance(defaults, dict):
            purchase_defaults = defaults.get("purchase") if isinstance(defaults.get("purchase"), dict) else {}
            for key in ("standard_price", "purchase_price"):
                d = _to_decimal(purchase_defaults.get(key))
                if d is not None:
                    return d

        source_cfg = getattr(material, "source_config", None)
        if isinstance(source_cfg, dict):
            d = _to_decimal(source_cfg.get("purchase_price"))
            if d is not None:
                return d
        return None

    @staticmethod
    def _validate_purchase_price_fluctuation_for_material(
        *,
        material: Material,
        unit_price: Decimal,
        fluctuation_limit_percent: float,
    ) -> None:
        """
        P3-P-004: 采购价格风控（最小闭环）。
        当阈值>0 且物料存在采购基准价时，若偏差超阈值则阻断下单/改单。
        """
        if fluctuation_limit_percent <= 0:
            return

        current_price = Decimal(str(unit_price or 0))
        if current_price <= 0:
            return

        benchmark_price = PurchaseService._extract_material_purchase_benchmark_price(material)
        deviation_pct = (abs(current_price - benchmark_price) / benchmark_price) * Decimal("100")
        if deviation_pct > Decimal(str(fluctuation_limit_percent)):
            material_label = getattr(material, "main_code", None) or getattr(material, "code", None) or str(material.id)
            raise BusinessLogicError(
                f"物料 {material_label} 采购单价偏差 {deviation_pct:.2f}% 超过阈值 "
                f"{Decimal(str(fluctuation_limit_percent)):.2f}%（基准价={benchmark_price}，当前={current_price}）"
            )

    def _apply_purchase_item_price_settlement(
        self,
        item_dict: Dict[str, Any],
        *,
        unit_price: Decimal,
        partner_settlement_method: Optional[str] = None,
        explicit_status: Optional[str] = None,
        explicit_provisional_price: Optional[Decimal] = None,
    ) -> None:
        """明细落库前推导定价状态，避免 schema 默认 None 覆盖模型非空字段。"""
        from apps.kuaizhizao.utils.price_settlement_helpers import (
            derive_price_settlement_status,
            derive_provisional_unit_price,
        )

        settlement_status = derive_price_settlement_status(
            unit_price=unit_price,
            partner_settlement_method=partner_settlement_method,
            explicit_status=explicit_status,
        )
        provisional_price = derive_provisional_unit_price(
            unit_price=unit_price,
            reference_price=explicit_provisional_price,
            settlement_status=settlement_status,
        )
        item_dict["price_settlement_status"] = settlement_status
        item_dict["provisional_unit_price"] = provisional_price

    @staticmethod
    def _po_line_excl_total_from_form_item(
        *,
        qty: Decimal,
        item_data: Any,
        order_price_type: str,
        header_tax_rate: Any,
        price_decimal_places: int,
        amount_decimal_places: int,
    ) -> Decimal:
        """表单落库行未税合计。只按录入单价、数量、税率、价类计算一次。"""
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            coerce_purchase_order_display_unit_price,
            normalize_po_tax_rate_to_percent,
        )
        from apps.kuaizhizao.utils.document_line_amounts import calc_document_line_amounts

        price_type = str(order_price_type or "tax_exclusive")
        line_tax_pct = normalize_po_tax_rate_to_percent(getattr(item_data, "tax_rate", None))
        if line_tax_pct <= 0:
            line_tax_pct = normalize_po_tax_rate_to_percent(header_tax_rate)

        display = coerce_purchase_order_display_unit_price(
            getattr(item_data, "display_unit_price", None),
            price_decimal_places,
        )
        if display is None:
            display = coerce_purchase_order_display_unit_price(
                item_data.unit_price, price_decimal_places
            )
        if display is None:
            display = Decimal("0")

        excl, _tax, _incl = calc_document_line_amounts(
            qty, display, line_tax_pct, price_type, amount_decimal_places
        )
        return excl

    async def _ensure_prepayment_payment_after_confirm(
        self,
        *,
        tenant_id: int,
        order: PurchaseOrder,
        operator_id: int,
    ) -> None:
        """订单进入已确认后：付款计划里程碑应付等副作用（预付付款单须人工下推或付款申请，审单不自动生成）。"""
        from apps.common.optional_pro import finance_orm_ready

        if not finance_orm_ready():
            return
        from apps.kuaizhizao.services.contract_milestone_billing_service import (
            ContractMilestoneBillingService,
        )

        await ContractMilestoneBillingService().auto_generate_payables_for_purchase_order(
            tenant_id, int(order.id), operator_id
        )

    async def create_purchase_order(
        self,
        tenant_id: int,
        order_data: PurchaseOrderCreate,
        created_by: int
    ) -> PurchaseOrderResponse:
        """
        创建采购订单

        Args:
            tenant_id: 租户ID
            order_data: 订单数据
            created_by: 创建人ID

        Returns:
            PurchaseOrderResponse: 创建的订单信息
        """
        async with in_transaction():
            # 生成订单编码
            if not order_data.order_code:
                today = today_site_str()
                order_data.order_code = await self.generate_code(tenant_id, "PURCHASE_ORDER_CODE", prefix=f"PO{today}")
            else:
                code = str(order_data.order_code).strip()
                if await PurchaseOrder.filter(
                    tenant_id=tenant_id,
                    order_code=code,
                    deleted_at__isnull=True,
                ).exists():
                    raise BusinessLogicError(f"采购订单编码已存在: {code}")

            # 验证供应商（允许草稿订单临时无供应商：supplier_id<=0）
            supplier = None
            if int(order_data.supplier_id or 0) > 0:
                supplier = await Supplier.get_or_none(tenant_id=tenant_id, id=order_data.supplier_id)
                if not supplier:
                    raise NotFoundError(f"供应商不存在: {order_data.supplier_id}")
                # 非草稿落供应商即门禁；草稿可先选商，提交时再强制准入
                if (order_data.status or DocumentStatus.DRAFT.value) != DocumentStatus.DRAFT.value:
                    from apps.master_data.services.supplier_governance import (
                        assert_supplier_purchasable_for_tenant,
                    )

                    await assert_supplier_purchasable_for_tenant(tenant_id, supplier)
            else:
                if (order_data.status or DocumentStatus.DRAFT.value) != DocumentStatus.DRAFT.value:
                    raise ValidationError("非草稿订单必须指定有效供应商")
                if not order_data.supplier_name:
                    order_data.supplier_name = "待定供应商"

            dept_id, dept_name = _assert_purchase_order_department(
                order_data.department_id, order_data.department_name
            )
            order_data.department_id = dept_id
            order_data.department_name = dept_name

            # 流程设置强执行：必须先有采购申请才可下采购单
            config_service = BusinessConfigService()
            biz_config = await config_service.get_business_config(tenant_id)
            purchase_price_fluctuation_limit = await config_service.get_purchase_price_fluctuation_limit_percent(tenant_id)
            quantity_decimal_places = await config_service.get_quantity_decimal_places(tenant_id)
            price_decimal_places = await config_service.get_price_decimal_places(tenant_id)
            amount_decimal_places = await config_service.get_amount_decimal_places(tenant_id)
            require_purchase_requisition = (
                biz_config.get("parameters", {})
                .get("procurement", {})
                .get("require_purchase_requisition", False)
            )
            if require_purchase_requisition:
                source_type = (order_data.source_type or "").strip()
                source_id = order_data.source_id
                flow_source = (getattr(order_data, "document_flow_source_type", None) or "").strip()
                if _is_purchase_requisition_source_type(source_type) and source_id:
                    pass
                elif source_type in ("demand_computation", "DemandComputation") and source_id:
                    pass
                elif flow_source == "demand_computation_items":
                    pass
                elif source_type in ("ReplenishmentSuggestion", "replenishment_suggestion") and source_id:
                    pass
                elif flow_source == "replenishment_suggestion_items":
                    pass
                elif source_type in ("sales_order", "SalesOrder", "salesorder") and source_id:
                    pass
                elif flow_source == "sales_order_buy_push":
                    pass
                else:
                    # 兼容按明细挂接采购申请的场景
                    all_items_have_source = all(
                        bool(item.source_id)
                        and _is_purchase_requisition_source_type(item.source_type)
                        for item in order_data.items
                    )
                    if not all_items_have_source:
                        raise BusinessLogicError("当前组织要求先采购申请后下单，请先关联采购申请单")

            # 创建订单头（排除仅响应字段，避免写入 ORM / 被里程碑同步误伤）
            from apps.kuaizhizao.finance.services.purchase_settlement import (
                PURCHASE_ORDER_COMPUTED_HEADER_FIELDS,
                sync_purchase_order_header_amounts,
            )

            order_dict = order_data.model_dump(
                exclude={
                    "items",
                    "payment_milestones",
                    "audit",
                    "prepayment_unsettled_balance",
                    "estimated_payable_after_prepayment",
                    "document_flow_source_type",
                    "document_flow_requisition_item_ids",
                    "document_flow_item_quantities",
                    "document_flow_item_unit_prices",
                    "document_flow_item_suppliers",
                    "document_flow_persist_default_supplier",
                    "document_flow_inquiry_item_ids",
                    "document_flow_demand_computation_item_ids",
                    "document_flow_demand_computation_ids",
                    "document_flow_replenishment_suggestion_ids",
                    "document_flow_sales_order_id",
                    "document_flow_sales_order_ids",
                    "skip_post_create_lifecycle",
                    *PURCHASE_ORDER_COMPUTED_HEADER_FIELDS,
                }
            )
            if is_draft_status(str(order_dict.get("status") or DocumentStatus.DRAFT.value)):
                order_dict["review_status"] = ReviewStatus.DRAFT.value
            user_info = await self.get_user_info(created_by)
            order_dict.update({
                'tenant_id': tenant_id,
                'created_by': created_by,
                'created_by_name': user_info["name"],
                'updated_by': created_by,
                'updated_by_name': user_info["name"],
            })

            # 自动带出归属采购员：供应商归属 > 当前登录创建人
            if not order_dict.get("buyer_id") and order_dict.get("supplier_id"):
                if supplier and supplier.buyer_id:
                    order_dict["buyer_id"] = supplier.buyer_id
                    order_dict["buyer_name"] = supplier.buyer_name
            if not order_dict.get("buyer_id") and created_by:
                order_dict["buyer_id"] = created_by
                order_dict["buyer_name"] = user_info["name"]

            await self._resolve_buyer_fields(order_dict)

            from apps.kuaizhizao.services.document_recognition import ensure_payable_recognition_on_create

            order_dict["payable_recognition"] = await ensure_payable_recognition_on_create(
                tenant_id,
                order_dict.get("supplier_id"),
                order_dict.get("payable_recognition"),
            )

            from apps.kuaizhizao.constants.purchase_order_type import (
                load_and_assert_purchase_order_type_materials,
                normalize_purchase_order_type,
            )

            order_dict["order_type"] = normalize_purchase_order_type(order_dict.get("order_type"))
            from apps.kuaizhizao.constants.price_type import (
                DEFAULT_PURCHASE_PRICE_TYPE,
                normalize_price_type,
            )

            order_dict["price_type"] = normalize_price_type(
                order_dict.get("price_type"),
                fallback=DEFAULT_PURCHASE_PRICE_TYPE,
            )

            flow_src = (getattr(order_data, "document_flow_source_type", None) or "").strip()
            flow_so_id = getattr(order_data, "document_flow_sales_order_id", None)
            if flow_src == "sales_order_buy_push" and flow_so_id:
                head_src = str(order_dict.get("source_type") or "").strip().lower().replace("-", "_")
                if head_src not in {"sales_order", "salesorder"}:
                    order_dict["source_type"] = "sales_order"
                if not order_dict.get("source_id"):
                    order_dict["source_id"] = int(flow_so_id)

            order = await PurchaseOrder.create(**order_dict)

            # 创建订单明细
            total_quantity = Decimal(0)
            total_amount = Decimal(0)
            from apps.master_data.config.partner_settlement_codes import (
                partner_settlement_terms_for_pricing,
            )

            partner_settlement_method = (
                partner_settlement_terms_for_pricing(supplier) if supplier else None
            )
            from apps.kuaizhizao.finance.services.purchase_settlement import (
                coerce_purchase_order_display_unit_price,
                normalize_po_tax_rate_to_percent,
            )

            for item_data in order_data.items:
                # 验证物料
                material = await Material.get_or_none(tenant_id=tenant_id, id=item_data.material_id)
                if not material:
                    raise NotFoundError(f"物料不存在: {item_data.material_id}")
                self._validate_purchase_price_fluctuation_for_material(
                    material=material,
                    unit_price=item_data.unit_price,
                    fluctuation_limit_percent=purchase_price_fluctuation_limit,
                )

                # 计算总价
                ordered_qty = quantize_business_quantity(
                    item_data.ordered_quantity, quantity_decimal_places
                )
                total_price = self._po_line_excl_total_from_form_item(
                    qty=ordered_qty,
                    item_data=item_data,
                    order_price_type=order_dict["price_type"],
                    header_tax_rate=order_data.tax_rate,
                    price_decimal_places=price_decimal_places,
                    amount_decimal_places=amount_decimal_places,
                )
                outstanding_quantity = ordered_qty
                line_tax_pct = normalize_po_tax_rate_to_percent(
                    getattr(item_data, "tax_rate", None)
                )
                if line_tax_pct <= 0:
                    line_tax_pct = normalize_po_tax_rate_to_percent(order_data.tax_rate)

                item_dict = item_data.model_dump()
                item_dict["ordered_quantity"] = ordered_qty
                item_dict["outstanding_quantity"] = outstanding_quantity
                item_dict["tax_rate"] = line_tax_pct
                item_dict["display_unit_price"] = coerce_purchase_order_display_unit_price(
                    getattr(item_data, "display_unit_price", None),
                    price_decimal_places,
                )
                if not str(item_dict.get("material_name") or "").strip():
                    item_dict["material_name"] = str(material.name or "")[:200]
                if not str(item_dict.get("material_code") or "").strip():
                    item_dict["material_code"] = str(
                        material.main_code or getattr(material, "code", None) or ""
                    )[:50]
                self._apply_purchase_item_price_settlement(
                    item_dict,
                    unit_price=item_data.unit_price,
                    partner_settlement_method=partner_settlement_method,
                    explicit_status=getattr(item_data, "price_settlement_status", None),
                    explicit_provisional_price=getattr(item_data, "provisional_unit_price", None),
                )

                item_dict.update({
                    'tenant_id': tenant_id,
                    'order_id': order.id,
                    'total_price': total_price,
                    'outstanding_quantity': outstanding_quantity,
                    'created_by': created_by,
                    'updated_by': created_by
                })

                enriched_rows = await enrich_line_dicts_with_partner_snapshots(
                    tenant_id,
                    partner_type="supplier",
                    partner_id=int(order_dict.get("supplier_id") or 0) or None,
                    lines=[item_dict],
                )
                item_dict = enriched_rows[0]

                await PurchaseOrderItem.create(**item_dict)

                total_quantity += ordered_qty
                total_amount += total_price

            await load_and_assert_purchase_order_type_materials(
                tenant_id,
                order_dict["order_type"],
                [item.material_id for item in order_data.items],
                document_label="采购订单",
            )

            await sync_purchase_order_header_amounts(
                tenant_id, int(order.id), order=order, persist=True
            )
            await order.update_from_dict({
                "updated_by": created_by,
                "updated_by_name": user_info["name"],
            }).save()

            from apps.kuaizhizao.services.purchase_order_terms_service import PurchaseOrderTermsService

            await PurchaseOrderTermsService().replace_order_milestones(
                tenant_id, int(order.id), order_data.payment_milestones
            )
            created_order_id = int(order.id)

        source_type = (getattr(order_data, "document_flow_source_type", None) or "").strip()
        from apps.kuaizhizao.services.manual_create_auto_lifecycle import (
            apply_manual_create_auto_submit,
            is_manual_create_auto_submit_enabled,
        )

        skip_post_create_lifecycle = bool(
            getattr(order_data, "skip_post_create_lifecycle", False)
        )
        if not skip_post_create_lifecycle:
            # 手动建单自动提交优先于「创建后自动审核」；有审批流时只提交不过审
            if not source_type and await is_manual_create_auto_submit_enabled(
                tenant_id, "purchase_order"
            ):
                await apply_manual_create_auto_submit(
                    tenant_id=tenant_id,
                    node_key="purchase_order",
                    entity_id=created_order_id,
                    operator_id=created_by,
                )
            else:
                await self.try_auto_approve_purchase_order(
                    tenant_id=tenant_id,
                    order_id=created_order_id,
                    operator_id=created_by,
                )
        created = await self.get_purchase_order_by_id(tenant_id, created_order_id)
        await self._finalize_document_flow_after_create(
            tenant_id=tenant_id,
            order_data=order_data,
            purchase_order=created,
            created_by=created_by,
        )
        return await self.get_purchase_order_by_id(tenant_id, created_order_id)

    async def _finalize_document_flow_after_create(
        self,
        tenant_id: int,
        order_data: PurchaseOrderCreate,
        purchase_order: PurchaseOrderResponse,
        created_by: int,
    ) -> None:
        source_type = (getattr(order_data, "document_flow_source_type", None) or "").strip()
        po_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id, order_id=int(purchase_order.id)
        ).all()
        if source_type == "purchase_requisition_items":
            item_ids = getattr(order_data, "document_flow_requisition_item_ids", None) or []
            if not item_ids:
                return
            from apps.kuaizhizao.services.purchase_requisition_service import PurchaseRequisitionService

            convert_data = PurchaseRequisitionService()._convert_data_from_document_flow(order_data)
            await PurchaseRequisitionService().finalize_requisition_items_after_purchase_order_created(
                tenant_id=tenant_id,
                purchase_order_id=int(purchase_order.id),
                purchase_order_code=purchase_order.order_code,
                po_items=po_items,
                created_by=created_by,
                requisition_item_ids=[int(v) for v in item_ids],
                convert_data=convert_data,
            )
            return
        if source_type == "purchase_inquiry_items":
            item_ids = getattr(order_data, "document_flow_inquiry_item_ids", None) or []
            if not item_ids:
                return
            from apps.kuaizhizao.services.purchase_inquiry_service import PurchaseInquiryService

            await PurchaseInquiryService().finalize_inquiry_items_after_purchase_order_created(
                tenant_id=tenant_id,
                purchase_order_id=int(purchase_order.id),
                purchase_order_code=purchase_order.order_code,
                po_items=po_items,
                inquiry_item_ids=[int(v) for v in item_ids],
                created_by=created_by,
            )
            return
        if source_type == "demand_computation_items":
            computation_ids = getattr(order_data, "document_flow_demand_computation_ids", None) or []
            if not computation_ids:
                return
            from apps.kuaizhizao.services.document_push_pull_service import DocumentPushPullService

            await DocumentPushPullService().finalize_demand_computation_after_purchase_order_created(
                tenant_id=tenant_id,
                computation_ids=[int(v) for v in computation_ids],
                purchase_order_id=int(purchase_order.id),
                purchase_order_code=purchase_order.order_code,
                created_by=created_by,
            )
            return
        if source_type == "replenishment_suggestion_items":
            suggestion_ids = (
                getattr(order_data, "document_flow_replenishment_suggestion_ids", None) or []
            )
            if not suggestion_ids:
                return
            from apps.kuaizhizao.services.replenishment_suggestion_service import (
                ReplenishmentSuggestionService,
            )

            await ReplenishmentSuggestionService().finalize_replenishment_after_purchase_order_created(
                tenant_id=tenant_id,
                suggestion_ids=[int(v) for v in suggestion_ids],
                purchase_order_id=int(purchase_order.id),
                purchase_order_code=purchase_order.order_code,
                created_by=created_by,
            )
            return
        if source_type == "sales_order_buy_push":
            from apps.kuaizhizao.services.sales_order_purchase_push import (
                finalize_sales_order_after_purchase_order_created,
            )

            sales_order_ids: list[int] = []
            seen: set[int] = set()

            def _add_so(raw: object) -> None:
                try:
                    oid = int(raw)  # type: ignore[arg-type]
                except (TypeError, ValueError):
                    return
                if oid <= 0 or oid in seen:
                    return
                seen.add(oid)
                sales_order_ids.append(oid)

            _add_so(getattr(order_data, "document_flow_sales_order_id", None))
            for raw in getattr(order_data, "document_flow_sales_order_ids", None) or []:
                _add_so(raw)
            for item in getattr(order_data, "items", None) or []:
                st = str(getattr(item, "source_type", None) or "").strip().lower().replace("-", "_")
                if st in {"sales_order", "salesorder"}:
                    _add_so(getattr(item, "source_id", None))

            for sales_order_id in sales_order_ids:
                await finalize_sales_order_after_purchase_order_created(
                    tenant_id=tenant_id,
                    sales_order_id=int(sales_order_id),
                    purchase_order_id=int(purchase_order.id),
                    purchase_order_code=purchase_order.order_code,
                    created_by=created_by,
                )

    async def get_purchase_order_by_id(self, tenant_id: int, order_id: int) -> PurchaseOrderResponse:
        """
        根据ID获取采购订单详情

        Args:
            tenant_id: 租户ID
            order_id: 订单ID

        Returns:
            PurchaseOrderResponse: 订单详情
        """
        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        # 详情只读：头金额/已到货由入库退货等写路径 sync；禁止读侧再 sync（对齐列表契约）
        import asyncio
        from apps.kuaizhizao.services.document_lifecycle_service import get_purchase_order_lifecycle
        from apps.kuaizhizao.services.purchase_order_terms_service import PurchaseOrderTermsService
        from apps.kuaizhizao.models.receipt_notice import ReceiptNotice
        from apps.kuaizhizao.models.incoming_inspection import IncomingInspection
        from core.services.approval.audit_record_enricher import enrich_record
        from apps.common.optional_pro import finance_orm_ready
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            purchase_order_settlement_gross,
        )

        items = await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order_id).all()

        order_data = order.__dict__.copy()
        order_data.pop("items", None)

        response = PurchaseOrderResponse.model_construct(**order_data)

        async def _buyer_name():
            if response.buyer_id and not str(response.buyer_name or "").strip():
                return await self.get_user_name(int(response.buyer_id))
            return response.buyer_name

        async def _finance_lifecycle():
            from apps.kuaizhizao.finance.services.purchase_order_finance_lifecycle import (
                compute_purchase_order_finance_lifecycle,
            )

            if not finance_orm_ready():
                return None
            gross = purchase_order_settlement_gross(order)
            return await compute_purchase_order_finance_lifecycle(tenant_id, order_id, gross)

        (
            material_fallback,
            buyer_name,
            _tol,
            payment_milestones,
            has_receipt_notice,
            has_incoming_inspection,
            has_purchase_receipt,
            finance_lifecycle,
        ) = await asyncio.gather(
            self._load_material_fallback_for_po_items(tenant_id, items),
            _buyer_name(),
            self._apply_po_item_receipt_tolerance_fields(tenant_id, items),
            PurchaseOrderTermsService.load_payment_milestones(tenant_id, order_id),
            ReceiptNotice.filter(
                tenant_id=tenant_id, purchase_order_id=order_id, deleted_at__isnull=True
            ).exists(),
            IncomingInspection.filter(
                tenant_id=tenant_id, purchase_order_id=order_id, deleted_at__isnull=True
            ).exists(),
            self._purchase_order_has_purchase_receipt(tenant_id, order_id),
            _finance_lifecycle(),
        )
        has_purchase_invoice = bool(finance_lifecycle and finance_lifecycle.has_purchase_invoice)
        if buyer_name:
            response.buyer_name = buyer_name

        response.items = []
        for item in items:
            item_resp = PurchaseOrderItemResponse.model_validate(item)
            material_code, material_name = self._resolve_po_item_material_display(
                item, material_fallback
            )
            if material_code:
                item_resp.material_code = material_code
            if material_name:
                item_resp.material_name = material_name
            if getattr(item, "_max_receivable_quantity", None) is not None:
                item_resp.max_receivable_quantity = item._max_receivable_quantity
            if getattr(item, "_over_receipt_tolerance_pct", None) is not None:
                item_resp.over_receipt_tolerance_pct = item._over_receipt_tolerance_pct
            response.items.append(item_resp)

        response.lifecycle = get_purchase_order_lifecycle(
            order,
            has_receipt_notice=bool(has_receipt_notice),
            has_incoming_inspection=bool(has_incoming_inspection),
            has_purchase_receipt=bool(has_purchase_receipt),
            has_purchase_invoice=has_purchase_invoice,
            invoice_amount_progress=(
                finance_lifecycle.invoice_amount_progress if finance_lifecycle else None
            ),
            payment_progress=finance_lifecycle.payment_progress if finance_lifecycle else None,
        )
        if finance_lifecycle:
            from apps.kuaizhizao.finance.services.purchase_order_finance_lifecycle import (
                purchase_order_shows_payment_settlement,
            )

            if (
                hasattr(response, "model_fields")
                and "payment_settlement" in response.model_fields
                and hasattr(response, "model_copy")
            ):
                response = response.model_copy(
                    update={
                        "payment_settlement": (
                            finance_lifecycle.payment_settlement
                            if purchase_order_shows_payment_settlement(order)
                            else None
                        )
                    }
                )
        response.payment_milestones = payment_milestones

        async def _enrich_caps():
            return await enrich_purchase_order_detail_capabilities(
                tenant_id, order, response, has_items=len(items) > 0
            )

        async def _prepay_snapshot():
            if not finance_orm_ready():
                return None
            from apps.kuaizhizao.finance.services.payable_prepayment_apply_service import (
                PayablePrepaymentApplyService,
            )

            return await PayablePrepaymentApplyService().enrich_purchase_order_prepayment_snapshot(
                tenant_id,
                purchase_order_id=order_id,
                order_total_amount=purchase_order_settlement_gross(order),
            )

        response, prepay_pair = await asyncio.gather(_enrich_caps(), _prepay_snapshot())
        if prepay_pair:
            unsettled, estimated_net = prepay_pair
            if unsettled > 0:
                response.prepayment_unsettled_balance = unsettled
                response.estimated_payable_after_prepayment = estimated_net
        return await enrich_record(tenant_id, "purchase_order", response)

    async def _list_purchase_orders_options_view(
        self,
        tenant_id: int,
        orders: List[PurchaseOrder],
        *,
        total: int,
        params: PurchaseOrderListParams,
    ) -> Dict[str, Any]:
        """选单/关联轻量列表：跳过收货进度、账款、全量 capabilities 批量聚合。"""
        if not orders:
            return {"data": [], "total": total, "success": True}

        order_ids = [int(o.id) for o in orders if o.id is not None]
        items_count_by_id: Dict[int, int] = {oid: 0 for oid in order_ids}
        if order_ids:
            item_rows = await PurchaseOrderItem.filter(
                tenant_id=tenant_id,
                order_id__in=order_ids,
                deleted_at__isnull=True,
            ).values("order_id")
            for row in item_rows:
                oid = int(row["order_id"])
                items_count_by_id[oid] = items_count_by_id.get(oid, 0) + 1

        pull_target_norm = (params.pull_target or "").strip().lower()
        pending_map: Dict[int, bool] = {}
        if pull_target_norm == "purchase_order_change" and order_ids:
            from apps.kuaizhizao.services.document_action_policy.enricher import (
                _purchase_order_pending_change_by_ids,
            )

            pending_map = await _purchase_order_pending_change_by_ids(tenant_id, order_ids)

        option_items_by_order: Dict[int, List[PurchaseOrderItem]] = {}
        if params.include_items and order_ids:
            all_items = await PurchaseOrderItem.filter(
                tenant_id=tenant_id,
                order_id__in=order_ids,
                deleted_at__isnull=True,
            ).order_by("order_id", "id").all()
            for it in all_items:
                option_items_by_order.setdefault(int(it.order_id), []).append(it)

        from apps.kuaizhizao.services.document_action_policy.enricher import (
            _attach_capabilities_to_response,
        )

        totals_by_order = (
            await self._batch_order_receipt_totals(tenant_id, order_ids)
            if order_ids
            else {}
        )

        result: List[PurchaseOrderListResponse] = []
        for order in orders:
            oid = int(order.id)
            totals = totals_by_order.get(oid, {})
            ordered_total = Decimal(str(totals.get("ordered_total") or 0))
            line_items = (
                option_items_by_order.get(oid, []) if params.include_items else None
            )
            list_total_qty = resolve_purchase_order_list_total_quantity(
                order, ordered_total, line_items
            )
            order_data = order.__dict__.copy()
            order_data.pop("items", None)
            order_data["total_quantity"] = list_total_qty
            resp = PurchaseOrderListResponse.model_construct(**order_data)
            resp.total_quantity = list_total_qty
            resp.items = []
            if params.include_items:
                resp.items = [
                    PurchaseOrderItemResponse.model_validate(it)
                    for it in option_items_by_order.get(oid, [])
                ]
            ic = items_count_by_id.get(oid, 0)
            resp.items_count = ic
            if pull_target_norm == "purchase_order_change":
                caps = derive_purchase_order_capabilities(
                    order,
                    has_items=ic > 0,
                    has_pending_change=pending_map.get(oid, False),
                )
                resp = _attach_capabilities_to_response(
                    resp, caps, print_gate_record=order
                )
            result.append(resp)

        if pull_target_norm == "payment_application":
            from apps.kuaizhizao.services.document_action_policy.enricher import (
                enrich_purchase_order_options_payment_application,
            )

            result = await enrich_purchase_order_options_payment_application(
                tenant_id,
                orders,
                result,
                items_count_by_id=items_count_by_id,
            )

        return {"data": result, "total": total, "success": True}

    async def list_purchase_orders(
        self,
        tenant_id: int,
        params: PurchaseOrderListParams,
        current_user: Optional[CurrentUser] = None
    ) -> Dict[str, Any]:
        """
        获取采购订单列表

        Args:
            tenant_id: 租户ID
            params: 查询参数

        Returns:
            List[PurchaseOrderListResponse]: 订单列表
        """
        query = PurchaseOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)

        if current_user:
            from core.services.authorization.data_scope_service import DataScopeService

            query = await DataScopeService.apply(
                query,
                tenant_id=tenant_id,
                user=current_user,
                resource="kuaizhizao:purchase-order",
            )

        # 应用筛选条件
        if params.supplier_id:
            query = query.filter(supplier_id=params.supplier_id)
        if params.buyer_id is not None and int(params.buyer_id) > 0:
            query = query.filter(buyer_id=int(params.buyer_id))
        if params.status:
            query = query.filter(status=params.status)
        if params.review_status:
            query = query.filter(review_status=params.review_status)
        if params.pending_my_review:
            from core.services.approval.pending_my_approval import (
                entity_ids_pending_my_approval,
            )

            viewer_id = getattr(current_user, "id", None) if current_user else None
            mine_ids = await entity_ids_pending_my_approval(
                tenant_id, "purchase_order", viewer_id
            )
            if not mine_ids:
                return {"data": [], "total": 0, "success": True}
            query = query.filter(id__in=mine_ids)
        if params.order_date_from:
            query = query.filter(order_date__gte=params.order_date_from)
        if params.order_date_to:
            query = query.filter(order_date__lte=params.order_date_to)
        if params.delivery_date_from:
            query = query.filter(delivery_date__gte=params.delivery_date_from)
        if params.delivery_date_to:
            query = query.filter(delivery_date__lte=params.delivery_date_to)
        if params.created_start_date:
            query = query.filter(
                created_at__gte=datetime.combine(params.created_start_date, time.min)
            )
        if params.created_end_date:
            query = query.filter(
                created_at__lte=datetime.combine(params.created_end_date, time(23, 59, 59))
            )
        if params.order_code:
            code = str(params.order_code).strip()
            if code:
                query = query.filter(order_code__icontains=code)
        if params.keyword:
            keyword = params.keyword.strip()
            if keyword:
                from apps.kuaizhizao.utils.list_item_material_keyword import (
                    apply_query_header_or_line_material_keyword,
                )

                query = await apply_query_header_or_line_material_keyword(
                    query,
                    tenant_id=tenant_id,
                    kw=keyword,
                    keyword_fields=(
                        "order_code",
                        "supplier_name",
                        "buyer_name",
                        "notes",
                    ),
                    item_model=PurchaseOrderItem,
                    item_header_fk_field="order_id",
                )

        if getattr(params, "column_filters", None):
            from apps.kuaizhizao.utils.column_filters import (
                apply_column_filters_to_queryset,
                parse_column_filters_param,
            )

            query = apply_column_filters_to_queryset(
                query,
                parse_column_filters_param(params.column_filters),
                allowed_fields={
                    "status",
                    "review_status",
                    "order_code",
                    "supplier_name",
                    "buyer_name",
                    "notes",
                    "order_date",
                    "delivery_date",
                    "total_amount",
                },
            )

        pull_target_norm = (params.pull_target or "").strip().lower()

        # 加载建采购变更：与 is_source_order_locked_for_direct_edit / create_change_order 粗过滤对齐
        if params.pullable_only and pull_target_norm == "purchase_order_change":
            change_eligible_statuses = (
                "AUDITED",
                "CONFIRMED",
                "IN_PROGRESS",
                "COMPLETED",
                "CLOSED",
                "RELEASED",
                "已审核",
                "审核通过",
                "已确认",
                "执行中",
                "进行中",
                "已完成",
                "已关闭",
                "已下达",
            )
            approved_review = ("APPROVED", "已通过", "审核通过", "通过", "已审核")
            excluded_for_review_gate = (
                "DRAFT",
                "PENDING_REVIEW",
                "REJECTED",
                "草稿",
                "待审核",
                "已驳回",
            )
            query = query.filter(
                Q(status__in=change_eligible_statuses)
                | (
                    Q(review_status__in=approved_review)
                    & ~Q(status__in=excluded_for_review_gate)
                )
            )

        if params.pullable_only and pull_target_norm == "payment_application":
            from apps.kuaizhizao.constants import DocumentStatus, LEGACY_AUDITED_VALUES

            audited_statuses = (
                DocumentStatus.AUDITED.value,
                DocumentStatus.CONFIRMED.value,
                *tuple(LEGACY_AUDITED_VALUES),
            )
            approved_review = ("APPROVED", "已通过", "审核通过", "通过", "已审核")
            excluded_for_review_gate = (
                "DRAFT",
                "PENDING_REVIEW",
                "REJECTED",
                "草稿",
                "待审核",
                "已驳回",
            )
            query = query.filter(
                Q(status__in=audited_statuses)
                | (
                    Q(review_status__in=approved_review)
                    & ~Q(status__in=excluded_for_review_gate)
                )
            )
            query = query.filter(department_id__gt=0, supplier_id__gt=0).exclude(
                Q(department_name="") | Q(department_name__isnull=True)
            )

        # 分页
        skip = params.skip or 0
        limit = params.limit or 20

        total = await query.count()
        order_clause = params.order_by or "-created_at"
        field = order_clause.lstrip("-")
        if field not in PURCHASE_ORDER_SORTABLE_FIELDS:
            order_clause = "-created_at"
        orders = await query.offset(skip).limit(limit).order_by(order_clause, "-id")

        view_norm = (getattr(params, "view", None) or "").strip().lower()
        if view_norm == "options":
            return await self._list_purchase_orders_options_view(
                tenant_id,
                orders,
                total=total,
                params=params,
            )

        # 不能直接 model_validate(order)：order.items 是 ReverseRelation，会导致 Pydantic 校验失败
        # 列表禁止读侧 sync 回写已到货数：确认入库/退货/撤回等写路径已 sync；读侧批量 update 易拖垮列表致网关 504
        import asyncio

        order_ids = [order.id for order in orders]
        missing_buyer_ids = [
            int(o.buyer_id)
            for o in orders
            if o.buyer_id and not str(o.buyer_name or "").strip()
        ]

        async def _load_list_items() -> tuple[
            Dict[int, List[PurchaseOrderItem]], Dict[int, Dict[str, str]]
        ]:
            by_order: Dict[int, List[PurchaseOrderItem]] = {}
            fallback: Dict[int, Dict[str, str]] = {}
            if not (params.include_items and order_ids):
                return by_order, fallback
            all_items = (
                await PurchaseOrderItem.filter(
                    tenant_id=tenant_id,
                    order_id__in=order_ids,
                    deleted_at__isnull=True,
                )
                .order_by("order_id", "id")
                .all()
            )
            for it in all_items:
                by_order.setdefault(int(it.order_id), []).append(it)
            fallback = await self._load_material_fallback_for_po_items(tenant_id, all_items)
            return by_order, fallback

        from apps.kuaizhizao.services.purchase_arrival_warning_service import (
            PurchaseArrivalWarningService,
        )

        from apps.kuaizhizao.services.warehouse_service import (
            batch_confirmed_purchase_receipt_totals_by_order_ids,
        )

        (
            totals_by_order,
            downstream_totals_by_order,
            confirmed_received_by_order,
            (items_by_order, material_fallback),
            buyer_name_by_id,
            overdue_by_po,
        ) = await asyncio.gather(
            self._batch_order_receipt_totals(tenant_id, order_ids),
            self._batch_order_downstream_totals(tenant_id, order_ids),
            batch_confirmed_purchase_receipt_totals_by_order_ids(tenant_id, order_ids),
            _load_list_items(),
            self._batch_buyer_display_names(tenant_id, missing_buyer_ids),
            PurchaseArrivalWarningService().batch_po_has_arrival_overdue(tenant_id, order_ids),
        )

        result = []
        for order in orders:
            totals = totals_by_order.get(order.id, {})
            downstream_totals = downstream_totals_by_order.get(order.id, {})
            items_count = int(totals.get("items_count", 0) or 0)
            ordered_total = Decimal(str(totals.get("ordered_total") or 0))
            received_total = Decimal(str(totals.get("received_total") or 0))
            confirmed_received = confirmed_received_by_order.get(
                int(order.id), Decimal("0")
            )
            if confirmed_received > received_total:
                received_total = confirmed_received
                outstanding_total = (
                    max(ordered_total - received_total, Decimal("0"))
                    if ordered_total > 0
                    else Decimal(str(totals.get("outstanding_total") or 0))
                )
            else:
                outstanding_total = Decimal(str(totals.get("outstanding_total") or 0))
            pushed_notice_total = Decimal(str(downstream_totals.get("notice_total") or 0))
            pushed_receipt_total = Decimal(str(downstream_totals.get("receipt_total") or 0))
            downstream_pushed_total = max(pushed_notice_total, pushed_receipt_total)
            downstream_push_progress = (
                round(float((downstream_pushed_total / ordered_total) * Decimal(100)), 1)
                if ordered_total > 0
                else 0.0
            )
            if downstream_push_progress < 0:
                downstream_push_progress = 0.0
            if downstream_push_progress > 100:
                downstream_push_progress = 100.0
            receipt_progress = (
                round(float((received_total / ordered_total) * Decimal(100)), 1)
                if ordered_total > 0
                else 0.0
            )
            line_items = (
                items_by_order.get(int(order.id), []) if params.include_items else None
            )
            list_total_qty = resolve_purchase_order_list_total_quantity(
                order, ordered_total, line_items
            )
            order_data = order.__dict__.copy()
            order_data.pop('items', None)
            # 列表总数量与收货进度同源；显式写入响应字段，避免 model_construct 后仍为 null
            order_data["total_quantity"] = list_total_qty
            if order.buyer_id and not str(order_data.get("buyer_name") or "").strip():
                resolved_buyer_name = buyer_name_by_id.get(int(order.buyer_id))
                if resolved_buyer_name:
                    order_data["buyer_name"] = resolved_buyer_name
            order_data['items_count'] = items_count
            order_data['downstream_push_progress'] = downstream_push_progress
            order_data['downstream_receipt_notice_codes'] = list(
                downstream_totals.get("notice_codes") or []
            )
            order_data['downstream_purchase_receipt_codes'] = list(
                downstream_totals.get("receipt_codes") or []
            )
            order_data['received_total'] = received_total
            order_data['outstanding_total'] = outstanding_total
            order_data['receipt_progress'] = receipt_progress
            order_data['has_arrival_overdue'] = bool(overdue_by_po.get(int(order.id)))
            resp = PurchaseOrderListResponse.model_construct(**order_data)
            resp.total_quantity = list_total_qty
            resp.items = []
            if params.include_items:
                for item in items_by_order.get(int(order.id), []):
                    item_resp = PurchaseOrderItemResponse.model_validate(item)
                    material_code, material_name = self._resolve_po_item_material_display(
                        item, material_fallback
                    )
                    item_resp.material_code = material_code
                    item_resp.material_name = material_name
                    resp.items.append(item_resp)
            resp.items_count = items_count
            resp.downstream_push_progress = downstream_push_progress
            resp.downstream_receipt_notice_codes = list(
                downstream_totals.get("notice_codes") or []
            )
            resp.downstream_purchase_receipt_codes = list(
                downstream_totals.get("receipt_codes") or []
            )
            resp.received_total = received_total
            resp.outstanding_total = outstanding_total
            resp.receipt_progress = receipt_progress
            from apps.kuaizhizao.services.document_lifecycle_service import get_purchase_order_lifecycle
            resp.lifecycle = get_purchase_order_lifecycle(order)
            result.append(resp)

        has_items_by_id = {
            oid: int(totals_by_order.get(oid, {}).get("items_count", 0) or 0) > 0 for oid in order_ids
        }
        enriched = await enrich_purchase_order_list_capabilities(
            tenant_id, orders, result, has_items_by_id=has_items_by_id
        )

        from apps.common.optional_pro import finance_orm_ready

        settlement_map: Dict[int, Optional[str]] = {}
        if finance_orm_ready() and orders:
            from apps.kuaizhizao.finance.services.purchase_order_finance_lifecycle import (
                batch_purchase_order_payment_settlement,
            )

            try:
                settlement_map = await batch_purchase_order_payment_settlement(
                    tenant_id, orders
                )
            except Exception as exc:
                logger.exception(
                    "采购订单列表 payment_settlement 计算失败 tenant_id=%s: %s",
                    tenant_id,
                    exc,
                )

        if settlement_map and enriched:
            sample = enriched[0]
            if (
                hasattr(sample, "model_fields")
                and "payment_settlement" in sample.model_fields
                and hasattr(sample, "model_copy")
            ):
                enriched = [
                    item.model_copy(
                        update={
                            "payment_settlement": settlement_map.get(int(item.id)),
                        }
                    )
                    for item in enriched
                ]

        # 返回前端期望的格式 { data, total, success }
        from core.services.approval.audit_record_enricher import (
            enrich_data_payload,
            resolve_viewer_id,
        )

        return await enrich_data_payload(
            tenant_id,
            "purchase_order",
            {
                "data": [item.model_dump() for item in enriched],
                "total": total,
                "success": True,
            },
            viewer_id=resolve_viewer_id(current_user),
        )

    async def _batch_order_items_count(
        self, tenant_id: int, order_ids: List[int]
    ) -> Dict[int, int]:
        """批量统计采购订单明细行数（列表用，避免 N+1 count）。"""
        if not order_ids:
            return {}
        rows = (
            await PurchaseOrderItem.filter(
                tenant_id=tenant_id,
                order_id__in=order_ids,
            )
            .group_by("order_id")
            .annotate(cnt=Count("id"))
            .values("order_id", "cnt")
        )
        return {int(row["order_id"]): int(row["cnt"]) for row in rows}

    async def _batch_order_receipt_totals(
        self, tenant_id: int, order_ids: List[int]
    ) -> Dict[int, Dict[str, Decimal]]:
        """批量汇总采购订单明细的采购/已入库/未入库数量。"""
        if not order_ids:
            return {}
        rows = (
            await PurchaseOrderItem.filter(
                tenant_id=tenant_id,
                order_id__in=order_ids,
                deleted_at__isnull=True,
            )
            .group_by("order_id")
            .annotate(
                ordered_total=Sum("ordered_quantity"),
                received_total=Sum("received_quantity"),
                outstanding_total=Sum("outstanding_quantity"),
                items_count=Count("id"),
            )
            .values(
                "order_id",
                "ordered_total",
                "received_total",
                "outstanding_total",
                "items_count",
            )
        )
        result: Dict[int, Dict[str, Any]] = {}
        for row in rows:
            oid = int(row["order_id"])
            result[oid] = {
                "ordered_total": Decimal(str(row.get("ordered_total") or 0)),
                "received_total": Decimal(str(row.get("received_total") or 0)),
                "outstanding_total": Decimal(str(row.get("outstanding_total") or 0)),
                "items_count": int(row.get("items_count") or 0),
            }
        return result

    async def _batch_order_downstream_totals(
        self, tenant_id: int, order_ids: List[int]
    ) -> Dict[int, Dict[str, Any]]:
        """批量汇总采购订单下游单据数量（收货通知单、采购入库单）。"""
        if not order_ids:
            return {}
        from apps.kuaizhizao.models.receipt_notice import ReceiptNotice
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
        from apps.kuaizhizao.services.warehouse_service import _PURCHASE_RECEIPT_VOID_STATUSES

        notice_agg_rows = (
            await ReceiptNotice.filter(
                tenant_id=tenant_id,
                purchase_order_id__in=order_ids,
                deleted_at__isnull=True,
            )
            .group_by("purchase_order_id")
            .annotate(
                notice_total=Sum("total_quantity"),
                notice_count=Count("id"),
            )
            .values("purchase_order_id", "notice_total", "notice_count")
        )
        notice_code_rows = await ReceiptNotice.filter(
            tenant_id=tenant_id,
            purchase_order_id__in=order_ids,
            deleted_at__isnull=True,
        ).values_list("purchase_order_id", "notice_code")
        result: Dict[int, Dict[str, Any]] = {
            int(order_id): {
                "notice_total": Decimal("0"),
                "notice_count": 0,
                "notice_codes": [],
                "receipt_total": Decimal("0"),
                "receipt_count": 0,
                "receipt_codes": [],
            }
            for order_id in order_ids
        }
        for row in notice_agg_rows:
            oid = int(row["purchase_order_id"])
            bucket = result.setdefault(oid, {
                "notice_total": Decimal("0"),
                "notice_count": 0,
                "notice_codes": [],
                "receipt_total": Decimal("0"),
                "receipt_count": 0,
                "receipt_codes": [],
            })
            bucket["notice_total"] = Decimal(str(row.get("notice_total") or 0))
            bucket["notice_count"] = int(row.get("notice_count") or 0)
        for oid_raw, notice_code in notice_code_rows:
            oid = int(oid_raw or 0)
            code = str(notice_code or "").strip()
            if oid <= 0 or not code:
                continue
            bucket = result.setdefault(oid, {
                "notice_total": Decimal("0"),
                "notice_count": 0,
                "notice_codes": [],
                "receipt_total": Decimal("0"),
                "receipt_count": 0,
                "receipt_codes": [],
            })
            codes = bucket.setdefault("notice_codes", [])
            if code not in codes:
                codes.append(code)

        receipt_rows = await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            purchase_order_id__in=order_ids,
            deleted_at__isnull=True,
        ).values("id", "purchase_order_id", "status", "receipt_code")
        receipt_order_map: Dict[int, int] = {}
        for row in receipt_rows:
            rid = int(row.get("id") or 0)
            if rid <= 0:
                continue
            status = str(row.get("status") or "").strip()
            if status in _PURCHASE_RECEIPT_VOID_STATUSES:
                continue
            oid = int(row.get("purchase_order_id") or 0)
            if oid <= 0:
                continue
            receipt_order_map[rid] = oid
            bucket = result.setdefault(oid, {
                "notice_total": Decimal("0"),
                "notice_count": 0,
                "notice_codes": [],
                "receipt_total": Decimal("0"),
                "receipt_count": 0,
                "receipt_codes": [],
            })
            bucket["receipt_count"] = int(bucket.get("receipt_count", 0) or 0) + 1
            code = str(row.get("receipt_code") or "").strip()
            if code:
                codes = bucket.setdefault("receipt_codes", [])
                if code not in codes:
                    codes.append(code)

        if receipt_order_map:
            receipt_item_rows = await PurchaseReceiptItem.filter(
                tenant_id=tenant_id,
                receipt_id__in=list(receipt_order_map.keys()),
            ).values("receipt_id", "receipt_quantity")
            for row in receipt_item_rows:
                rid = int(row.get("receipt_id") or 0)
                oid = receipt_order_map.get(rid)
                if not oid:
                    continue
                qty = Decimal(str(row.get("receipt_quantity") or 0))
                if qty <= 0:
                    continue
                bucket = result.setdefault(oid, {
                    "notice_total": Decimal("0"),
                    "notice_count": 0,
                    "notice_codes": [],
                    "receipt_total": Decimal("0"),
                    "receipt_count": 0,
                    "receipt_codes": [],
                })
                bucket["receipt_total"] = Decimal(str(bucket.get("receipt_total") or 0)) + qty
        return result

    async def list_purchase_receipt_pull_candidates(
        self,
        tenant_id: int,
        *,
        keyword: Optional[str] = None,
        skip: int = 0,
        limit: int = 100,
        current_user: Optional[CurrentUser] = None,
    ) -> Dict[str, Any]:
        """
        采购入库选单弹窗候选项：单次查询订单 + 批量汇总明细数量，避免前端 N+1 拉详情。
        """
        query = PurchaseOrder.filter(
            tenant_id=tenant_id,
        )

        if current_user:
            from core.services.authorization.data_scope_service import DataScopeService

            query = await DataScopeService.apply(
                query,
                tenant_id=tenant_id,
                user=current_user,
                resource="kuaizhizao:purchase-order",
            )

        if keyword:
            kw = keyword.strip()
            if kw:
                query = query.filter(
                    Q(order_code__icontains=kw) | Q(supplier_name__icontains=kw)
                )

        total = await query.count()
        orders = await query.offset(skip).limit(limit).order_by("-created_at")
        order_ids = [order.id for order in orders]
        if order_ids:
            from apps.kuaizhizao.services.warehouse_service import (
                sync_purchase_order_receipt_quantities_batch,
            )

            await sync_purchase_order_receipt_quantities_batch(tenant_id, order_ids)
        totals_by_order = await self._batch_order_receipt_totals(tenant_id, order_ids)

        from apps.kuaizhizao.services.document_lifecycle_service import get_purchase_order_lifecycle

        candidates: List[PurchaseReceiptPullCandidate] = []
        for order in orders:
            agg = totals_by_order.get(order.id, {})
            outstanding = agg.get("outstanding_total", Decimal(0))
            candidates.append(
                PurchaseReceiptPullCandidate(
                    id=order.id,
                    order_code=order.order_code,
                    supplier_name=order.supplier_name,
                    status=order.status,
                    order_date=order.order_date,
                    delivery_date=order.delivery_date,
                    items_count=agg.get("items_count", 0),
                    ordered_total=agg.get("ordered_total", Decimal(0)),
                    received_total=agg.get("received_total", Decimal(0)),
                    outstanding_total=outstanding,
                    pullable=outstanding > 0,
                    lifecycle=get_purchase_order_lifecycle(order),
                )
            )

        has_items_by_id = {
            int(order.id): int(totals_by_order.get(order.id, {}).get("items_count", 0) or 0) > 0
            for order in orders
            if order.id is not None
        }
        enriched = await enrich_purchase_order_list_capabilities(
            tenant_id, list(orders), candidates, has_items_by_id=has_items_by_id
        )
        normalized: List[PurchaseReceiptPullCandidate] = []
        for item in enriched:
            push_allowed = bool(
                getattr(getattr(item, "capabilities", None), "push_receipt", None)
                and item.capabilities.push_receipt.allowed
            )
            normalized.append(
                item.model_copy(update={"pullable": push_allowed})
                if hasattr(item, "model_copy")
                else item
            )

        return {
            "data": [item.model_dump() for item in normalized],
            "total": total,
            "success": True,
        }

    async def update_purchase_order(
        self,
        tenant_id: int,
        order_id: int,
        order_data: PurchaseOrderUpdate,
        updated_by: int,
        approval_edit_context: Optional[Dict[str, Any]] = None,
        approval_edit_comment: Optional[str] = None,
    ) -> PurchaseOrderResponse:
        """
        更新采购订单

        Args:
            tenant_id: 租户ID
            order_id: 订单ID
            order_data: 更新数据
            updated_by: 更新人ID

        Returns:
            PurchaseOrderResponse: 更新后的订单信息
        """
        async with in_transaction():
            order = await PurchaseOrder.get_or_none(
                tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
            )
            if not order:
                raise NotFoundError(f"采购订单不存在: {order_id}")

            from apps.kuaizhizao.constants import DocumentStatus, normalize_status

            if (
                normalize_status(order.status) == DocumentStatus.PENDING_REVIEW.value
                and not approval_edit_context
            ):
                from core.services.approval.approval_edit_guard import ApprovalEditGuard

                edit_ctx = await ApprovalEditGuard.get_pending_edit_context(
                    tenant_id, "purchase_order", order_id, updated_by
                )
                if not edit_ctx:
                    raise BusinessLogicError("单据审核中，仅已开启改单权限的当前审批人可修改")

            if approval_edit_context:
                from core.config.audit_editable_fields import is_field_editable

                node_editable = approval_edit_context.get("editable_fields")
                upd_preview = order_data.model_dump(exclude_unset=True, exclude={"items", "change_reason"})
                for field in upd_preview:
                    if field in ("updated_by",):
                        continue
                    if not is_field_editable("purchase_order", field, node_editable):
                        raise ValidationError(f"字段「{field}」不允许在审核中修改")
                if order_data.items is not None and not is_field_editable(
                    "purchase_order", "items", node_editable
                ):
                    raise ValidationError("字段「订单明细」不允许在审核中修改")

            from apps.kuaizhizao.services.order_change.helpers import is_source_order_locked_for_direct_edit
            if is_source_order_locked_for_direct_edit(order.status, order.review_status):
                raise BusinessLogicError(
                    f"采购订单已生效或执行中，禁止直接修改，请通过采购变更单变更。当前状态: {order.status}"
                )

            requires_audit = order.status not in [DocumentStatus.DRAFT.value]
            operator_name = ""
            try:
                from apps.common.base_service import AppBaseService
                operator_name = await AppBaseService().get_user_name(updated_by) or str(updated_by)
            except Exception:
                operator_name = str(updated_by)

            if requires_audit:
                update_items = order_data.model_dump(exclude_unset=True, exclude={'items', 'change_reason'})
                for field, new_val in update_items.items():
                    old_val = getattr(order, field, None)
                    if str(old_val) != str(new_val):
                        await PurchaseOrderChange.create(
                            tenant_id=tenant_id,
                            order_id=order_id,
                            change_type="Modify",
                            field_name=field,
                            old_value=str(old_val),
                            new_value=str(new_val),
                            reason=order_data.change_reason,
                            operator_id=updated_by,
                            operator_name=operator_name
                        )

            # 更新订单头（排除仅响应字段）
            from apps.kuaizhizao.finance.services.purchase_settlement import (
                PURCHASE_ORDER_COMPUTED_HEADER_FIELDS,
                sync_purchase_order_header_amounts,
            )

            update_dict = order_data.model_dump(
                exclude_unset=True,
                exclude={
                    "items",
                    "change_reason",
                    "payment_milestones",
                    "audit",
                    "prepayment_unsettled_balance",
                    "estimated_payable_after_prepayment",
                    *PURCHASE_ORDER_COMPUTED_HEADER_FIELDS,
                },
            )
            from core.services.document_code_service import pop_and_apply_code_change_from_update_dict

            await pop_and_apply_code_change_from_update_dict(
                tenant_id,
                "kuaizhizao-purchase-order",
                order,
                update_dict,
                "order_code",
            )
            user_info = await self.get_user_info(updated_by)
            update_dict['updated_by'] = updated_by
            update_dict['updated_by_name'] = user_info["name"]

            await self._resolve_buyer_fields(update_dict)

            dept_id, dept_name = _assert_purchase_order_department(
                update_dict.get("department_id", order.department_id),
                update_dict.get("department_name", order.department_name),
            )
            update_dict["department_id"] = dept_id
            update_dict["department_name"] = dept_name

            if "supplier_id" in update_dict and int(update_dict.get("supplier_id") or 0) != int(
                order.supplier_id or 0
            ):
                if "payable_recognition" not in order_data.model_fields_set:
                    from apps.kuaizhizao.services.document_recognition import (
                        ensure_payable_recognition_on_create,
                    )

                    update_dict["payable_recognition"] = await ensure_payable_recognition_on_create(
                        tenant_id,
                        update_dict.get("supplier_id"),
                        None,
                    )

            next_supplier_id = update_dict.get("supplier_id", order.supplier_id)
            next_status = update_dict.get("status", order.status)
            if int(next_supplier_id or 0) > 0 and next_status != DocumentStatus.DRAFT.value:
                supplier = await Supplier.get_or_none(tenant_id=tenant_id, id=int(next_supplier_id))
                if not supplier:
                    raise NotFoundError(f"供应商不存在: {next_supplier_id}")
                from apps.master_data.services.supplier_governance import (
                    assert_supplier_purchasable_for_tenant,
                )

                await assert_supplier_purchasable_for_tenant(tenant_id, supplier)

            from apps.kuaizhizao.constants.purchase_order_type import normalize_purchase_order_type
            from apps.kuaizhizao.constants.price_type import (
                DEFAULT_PURCHASE_PRICE_TYPE,
                normalize_price_type,
            )

            if "order_type" in update_dict:
                update_dict["order_type"] = normalize_purchase_order_type(update_dict.get("order_type"))
            if "price_type" in update_dict:
                update_dict["price_type"] = normalize_price_type(
                    update_dict.get("price_type"),
                    fallback=DEFAULT_PURCHASE_PRICE_TYPE,
                )

            await order.update_from_dict(update_dict).save()

            # 如果有明细更新，重新计算金额
            if order_data.items:
                purchase_price_fluctuation_limit = await BusinessConfigService().get_purchase_price_fluctuation_limit_percent(
                    tenant_id
                )
                quantity_decimal_places = await BusinessConfigService().get_quantity_decimal_places(tenant_id)
                price_decimal_places = await BusinessConfigService().get_price_decimal_places(tenant_id)
                amount_decimal_places = await BusinessConfigService().get_amount_decimal_places(tenant_id)
                partner_settlement_method = None
                supplier_id_for_items = int(update_dict.get("supplier_id", order.supplier_id) or 0)
                if supplier_id_for_items > 0:
                    supplier_for_items = await Supplier.get_or_none(
                        tenant_id=tenant_id,
                        id=supplier_id_for_items,
                    )
                    if supplier_for_items:
                        from apps.master_data.config.partner_settlement_codes import (
                            partner_settlement_terms_for_pricing,
                        )

                        partner_settlement_method = partner_settlement_terms_for_pricing(
                            supplier_for_items
                        )

                # 删建明细前快照行来源，避免编辑保存冲掉申请行回写/自愈真源
                from collections import defaultdict

                existing_items = await PurchaseOrderItem.filter(
                    tenant_id=tenant_id, order_id=order_id
                ).all()
                existing_by_id = {int(it.id): it for it in existing_items}
                existing_by_material: Dict[int, List[PurchaseOrderItem]] = defaultdict(list)
                for it in existing_items:
                    existing_by_material[int(it.material_id or 0)].append(it)

                await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order_id).delete()

                total_quantity = Decimal(0)
                total_amount = Decimal(0)
                remount_req_item_ids: List[int] = []
                from apps.kuaizhizao.finance.services.purchase_settlement import (
                    coerce_purchase_order_display_unit_price,
                    normalize_po_tax_rate_to_percent,
                )

                header_tax_fallback = order_data.tax_rate if order_data.tax_rate is not None else order.tax_rate
                for item_data in order_data.items:
                    material = await Material.get_or_none(tenant_id=tenant_id, id=item_data.material_id)
                    if not material:
                        raise NotFoundError(f"物料不存在: {item_data.material_id}")
                    self._validate_purchase_price_fluctuation_for_material(
                        material=material,
                        unit_price=item_data.unit_price,
                        fluctuation_limit_percent=purchase_price_fluctuation_limit,
                    )

                    ordered_qty = quantize_business_quantity(
                        item_data.ordered_quantity, quantity_decimal_places
                    )

                    order_price_type = str(
                        update_dict.get("price_type", order.price_type) or "tax_exclusive"
                    )
                    total_price = self._po_line_excl_total_from_form_item(
                        qty=ordered_qty,
                        item_data=item_data,
                        order_price_type=order_price_type,
                        header_tax_rate=header_tax_fallback,
                        price_decimal_places=price_decimal_places,
                        amount_decimal_places=amount_decimal_places,
                    )
                    outstanding_quantity = ordered_qty
                    line_tax_pct = normalize_po_tax_rate_to_percent(
                        getattr(item_data, "tax_rate", None)
                    )
                    if line_tax_pct <= 0:
                        line_tax_pct = normalize_po_tax_rate_to_percent(header_tax_fallback)

                    item_dict = item_data.model_dump()
                    item_dict.pop("id", None)
                    item_dict["ordered_quantity"] = ordered_qty
                    item_dict["outstanding_quantity"] = outstanding_quantity
                    item_dict["tax_rate"] = line_tax_pct
                    item_dict["display_unit_price"] = coerce_purchase_order_display_unit_price(
                        getattr(item_data, "display_unit_price", None),
                        price_decimal_places,
                    )
                    if not str(item_dict.get("material_name") or "").strip():
                        item_dict["material_name"] = str(material.name or "")[:200]
                    if not str(item_dict.get("material_code") or "").strip():
                        item_dict["material_code"] = str(
                            material.main_code or getattr(material, "code", None) or ""
                        )[:50]

                    prev: Optional[PurchaseOrderItem] = None
                    prev_id = getattr(item_data, "id", None)
                    if prev_id is not None and int(prev_id) in existing_by_id:
                        prev = existing_by_id.pop(int(prev_id))
                        mid_key = int(prev.material_id or 0)
                        bucket = existing_by_material.get(mid_key) or []
                        if prev in bucket:
                            bucket.remove(prev)
                    else:
                        mid_key = int(item_dict.get("material_id") or 0)
                        bucket = existing_by_material.get(mid_key) or []
                        if bucket:
                            prev = bucket.pop(0)
                            existing_by_id.pop(int(prev.id), None)

                    if prev is not None:
                        for lineage_key in (
                            "source_type",
                            "source_id",
                            "demand_computation_item_id",
                            "work_order_id",
                            "work_order_code",
                        ):
                            if item_dict.get(lineage_key) in (None, ""):
                                item_dict[lineage_key] = getattr(prev, lineage_key, None)
                        # 前端编辑常把已收数量写成 0；有旧行时保留执行量
                        if Decimal(str(item_dict.get("received_quantity") or 0)) == 0 and prev.received_quantity:
                            item_dict["received_quantity"] = prev.received_quantity
                            item_dict["outstanding_quantity"] = quantize_business_quantity(
                                max(
                                    Decimal(0),
                                    Decimal(str(ordered_qty)) - Decimal(str(prev.received_quantity or 0)),
                                ),
                                quantity_decimal_places,
                            )

                    self._apply_purchase_item_price_settlement(
                        item_dict,
                        unit_price=item_data.unit_price,
                        partner_settlement_method=partner_settlement_method,
                        explicit_status=getattr(item_data, "price_settlement_status", None),
                        explicit_provisional_price=getattr(item_data, "provisional_unit_price", None),
                    )
                    item_dict.update({
                        'tenant_id': tenant_id,
                        'order_id': order.id,
                        'total_price': total_price,
                        'outstanding_quantity': item_dict.get("outstanding_quantity", outstanding_quantity),
                        'updated_by': updated_by
                    })

                    enriched_rows = await enrich_line_dicts_with_partner_snapshots(
                        tenant_id,
                        partner_type="supplier",
                        partner_id=int(next_supplier_id or order.supplier_id or 0) or None,
                        lines=[item_dict],
                    )
                    item_dict = enriched_rows[0]

                    if requires_audit:
                        # 对于明细的变更，目前简化记录为"明细整批更新"，后续可根据需求实现行级更细精度的对比
                        await PurchaseOrderChange.create(
                            tenant_id=tenant_id,
                            order_id=order_id,
                            change_type="Modify",
                            field_name="items",
                            old_value="[Batch Items Update]",
                            new_value=f"Original Material IDs updated by {operator_name}",
                            reason=order_data.change_reason,
                            operator_id=updated_by,
                            operator_name=operator_name
                        )
                    created_item = await PurchaseOrderItem.create(**item_dict)

                    src_type = item_dict.get("source_type")
                    src_id = int(item_dict.get("source_id") or 0)
                    if _is_purchase_requisition_source_type(src_type) and src_id > 0:
                        from apps.kuaizhizao.models.purchase_requisition import PurchaseRequisitionItem

                        await PurchaseRequisitionItem.filter(
                            tenant_id=tenant_id, id=src_id
                        ).update(
                            purchase_order_id=order_id,
                            purchase_order_item_id=int(created_item.id),
                        )
                        remount_req_item_ids.append(src_id)

                    total_quantity += ordered_qty
                    total_amount += total_price

                await sync_purchase_order_header_amounts(
                    tenant_id, order_id, order=order, persist=True
                )
                await order.update_from_dict({"updated_by": updated_by}).save()

                if remount_req_item_ids:
                    from apps.kuaizhizao.models.purchase_requisition import PurchaseRequisition
                    from apps.kuaizhizao.services.purchase_requisition_service import (
                        PurchaseRequisitionService,
                    )

                    pr_svc = PurchaseRequisitionService()
                    # 订购量改小后按占用拆出未转申请行，避免「全部转单」挡住再次取单
                    for src_id in sorted({int(i) for i in remount_req_item_ids if i}):
                        await pr_svc.sync_requisition_item_to_po_occupation(
                            tenant_id, src_id
                        )
                    req_ids = await PurchaseRequisitionItem.filter(
                        tenant_id=tenant_id, id__in=remount_req_item_ids
                    ).values_list("requisition_id", flat=True)
                    unique_req_ids = sorted({int(rid) for rid in req_ids if rid})
                    if unique_req_ids:
                        for rid in unique_req_ids:
                            req = await PurchaseRequisition.get_or_none(
                                tenant_id=tenant_id, id=rid, deleted_at__isnull=True
                            )
                            if req:
                                await pr_svc._recalc_conversion_status(tenant_id, req)

            if order_data.payment_milestones is not None:
                from apps.kuaizhizao.services.purchase_order_terms_service import PurchaseOrderTermsService

                await PurchaseOrderTermsService().replace_order_milestones(
                    tenant_id, order_id, order_data.payment_milestones
                )

            from apps.kuaizhizao.constants.purchase_order_type import (
                load_and_assert_purchase_order_type_materials,
                normalize_purchase_order_type,
            )

            refreshed_order = await PurchaseOrder.get(tenant_id=tenant_id, id=order_id)
            effective_order_type = normalize_purchase_order_type(refreshed_order.order_type)
            if order_data.items:
                material_ids = [int(item.material_id) for item in order_data.items]
            else:
                material_ids = list(
                    await PurchaseOrderItem.filter(
                        tenant_id=tenant_id,
                        order_id=order_id,
                        deleted_at__isnull=True,
                    ).values_list("material_id", flat=True)
                )
            await load_and_assert_purchase_order_type_materials(
                tenant_id,
                effective_order_type,
                material_ids,
                document_label="采购订单",
            )

            await sync_purchase_order_header_amounts(tenant_id, order_id)

            return await self.get_purchase_order_by_id(tenant_id, order_id)

    async def _load_purchase_order_ready_to_commit(
        self,
        tenant_id: int,
        order_id: int,
    ):
        """提交前校验：供应商、采购类型与明细。不改状态。"""
        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        assert_purchase_order_capability(order, "submit", has_items=True)

        if int(order.supplier_id or 0) <= 0:
            raise ValidationError("提交前须指定有效供应商")
        supplier = await Supplier.get_or_none(tenant_id=tenant_id, id=int(order.supplier_id))
        if not supplier:
            raise NotFoundError(f"供应商不存在: {order.supplier_id}")
        from apps.master_data.services.supplier_governance import (
            assert_supplier_purchasable_for_tenant,
        )

        await assert_supplier_purchasable_for_tenant(tenant_id, supplier)

        did = int(getattr(order, "department_id", None) or 0)
        dname = str(getattr(order, "department_name", None) or "").strip()
        if did <= 0 or not dname:
            raise ValidationError("提交前须选择部门")

        from apps.kuaizhizao.constants.purchase_order_type import (
            load_and_assert_purchase_order_type_materials,
            normalize_purchase_order_type,
        )

        po_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id=order_id,
            deleted_at__isnull=True,
        ).all()
        await load_and_assert_purchase_order_type_materials(
            tenant_id,
            normalize_purchase_order_type(order.order_type),
            [int(it.material_id) for it in po_items],
            document_label="采购订单",
        )
        return order

    async def commit_purchase_order(
        self,
        tenant_id: int,
        order_id: int,
        submitted_by: int,
    ) -> PurchaseOrderResponse:
        """草稿或已驳回 → 已提交。不启动审批。"""
        from apps.kuaizhizao.constants import is_submitted_status

        order = await self._load_purchase_order_ready_to_commit(tenant_id, order_id)
        if is_submitted_status(str(order.status or "")):
            return await self.get_purchase_order_by_id(tenant_id, order_id)
        await order.update_from_dict({
            "status": DocumentStatus.SUBMITTED.value,
            "review_status": ReviewStatus.DRAFT.value,
            "updated_by": submitted_by,
        }).save()
        return await self.get_purchase_order_by_id(tenant_id, order_id)

    async def submit_purchase_order_for_review(
        self,
        tenant_id: int,
        order_id: int,
        submitted_by: int,
    ) -> PurchaseOrderResponse:
        """已提交 → 待审核或免审确认。"""
        from apps.kuaizhizao.constants import is_submitted_status

        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")
        if not is_submitted_status(str(order.status or "")):
            raise ValidationError("请先提交采购订单，再提交审核")
        return await self._enter_purchase_order_review(
            tenant_id, order, order_id, submitted_by
        )

    async def submit_purchase_order(
        self,
        tenant_id: int,
        order_id: int,
        submitted_by: int
    ) -> PurchaseOrderResponse:
        """
        内部一次性提交审核（草稿直接进入待审核或免审确认）。

        页面上的「提交」走 commit_purchase_order，「提交审核」走 submit_purchase_order_for_review。
        """
        order = await self._load_purchase_order_ready_to_commit(tenant_id, order_id)
        return await self._enter_purchase_order_review(
            tenant_id, order, order_id, submitted_by
        )

    async def _enter_purchase_order_review(
        self,
        tenant_id: int,
        order: PurchaseOrder,
        order_id: int,
        submitted_by: int,
    ) -> PurchaseOrderResponse:
        """启动审批，或未开审核时直接确认。调用方已完成提交校验。"""
        # 检查业务配置：若无需审核，则提交审核后直接设为已确认
        from infra.services.business_config_service import BusinessConfigService
        config_service = BusinessConfigService()
        audit_required = await config_service.check_audit_required(tenant_id, "purchase_order")

        if not audit_required:
            # 无需审核，直接确认（预付付款单不自动生成，见下推/付款申请）
            await order.update_from_dict({
                'status': DocumentStatus.CONFIRMED.value,
                'review_status': ReviewStatus.APPROVED.value,
                'updated_by': submitted_by
            }).save()
            await order.refresh_from_db()
            await self._ensure_prepayment_payment_after_confirm(
                tenant_id=tenant_id,
                order=order,
                operator_id=submitted_by,
            )
            return await self.get_purchase_order_by_id(tenant_id, order_id)

        from core.services.approval.audit_flow_guard import (
            approval_instance_finished_on_submit,
            start_document_approval_or_raise,
        )

        # 先启流程再落 PENDING：start 失败保持 DRAFT，禁止空壳待审
        instance = await start_document_approval_or_raise(
            tenant_id=tenant_id,
            user_id=submitted_by,
            node_key="purchase_order",
            entity_type="purchase_order",
            entity_id=order_id,
            entity_uuid=str(order.uuid),
            title=f"采购订单审批: {order.order_code}",
            content=f"供应商: {order.supplier_name}, 金额: {order.total_amount}",
            doc_label="采购订单",
        )

        await order.update_from_dict({
            'status': DocumentStatus.PENDING_REVIEW.value,
            'review_status': ReviewStatus.PENDING.value,
            'updated_by': submitted_by
        }).save()

        if approval_instance_finished_on_submit(instance):
            from apps.kuaizhizao.schemas.purchase_order import PurchaseOrderApprove
            return await self.approve_purchase_order(
                tenant_id,
                order_id,
                PurchaseOrderApprove(approved=True),
                submitted_by,
            )

        return await self.get_purchase_order_by_id(tenant_id, order_id)

    async def withdraw_purchase_order(
        self,
        tenant_id: int,
        order_id: int,
        withdrawn_by: int,
    ) -> PurchaseOrderResponse:
        """已提交撤销提交回草稿；待审核撤回审核回已提交。"""
        from apps.kuaizhizao.constants import is_submitted_status
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")
        assert_purchase_order_capability(order, "withdraw_submit")

        if is_submitted_status(str(order.status or "")):
            await order.update_from_dict({
                "status": DocumentStatus.DRAFT.value,
                "review_status": ReviewStatus.DRAFT.value,
                "updated_by": withdrawn_by,
            }).save()
            return await self.get_purchase_order_by_id(tenant_id, order_id)

        try:
            await ApprovalInstanceService.cancel_approval(
                tenant_id=tenant_id,
                entity_type="purchase_order",
                entity_id=order_id,
                operator_id=withdrawn_by,
            )
        except Exception as e:
            logger.warning("取消采购订单审批流程失败或无需取消: {}", e)

        await order.update_from_dict({
            "status": DocumentStatus.SUBMITTED.value,
            "review_status": ReviewStatus.DRAFT.value,
            "reviewer_id": None,
            "review_time": None,
            "review_remarks": None,
            "updated_by": withdrawn_by,
        }).save()

        return await self.get_purchase_order_by_id(tenant_id, order_id)

    async def approve_purchase_order(
        self,
        tenant_id: int,
        order_id: int,
        approve_data: PurchaseOrderApprove,
        approved_by: int,
        *,
        is_auto_approve: bool = False,
    ) -> PurchaseOrderResponse:
        """
        审核采购订单（采购审批流程增强）
        
        如果启动了审批流程，则通过审批流程系统审核；否则使用原有逻辑。

        Args:
            tenant_id: 租户ID
            order_id: 订单ID
            approve_data: 审核数据
            approved_by: 审核人ID
            is_auto_approve: 业务自动化自动过审时跳过人工审批门禁

        Returns:
            PurchaseOrderResponse: 审核后的订单信息
        """
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        assert_purchase_order_capability(order, "approve")

        from infra.services.business_config_service import BusinessConfigService

        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "purchase_order"
        )
        from core.services.approval.audit_flow_guard import (
            assert_manual_approval_action_allowed,
            get_approval_gate_status,
            should_sync_doc_after_flow_completed,
        )

        approval_gate = await get_approval_gate_status(
            tenant_id=tenant_id,
            entity_type="purchase_order",
            entity_id=order_id,
        )
        approval_status = approval_gate["approval_status"]
        if audit_required:
            assert_manual_approval_action_allowed(
                approval_gate,
                doc_label="采购订单",
                verb="审核" if approve_data.approved else "驳回",
                is_auto_approve=is_auto_approve,
            )

        approver_name = await self.get_user_name(approved_by)

        sync_after_flow = should_sync_doc_after_flow_completed(
            approval_gate,
            approve=approve_data.approved,
        )
        # 业务自动化自动过审：直接写单据态，不走人工审批实例
        if is_auto_approve or sync_after_flow:
            update_dict = {
                'reviewer_id': approved_by,
                'reviewer_name': approver_name,
                'review_time': resolve_business_datetime(),
                'review_remarks': approve_data.review_remarks,
                'updated_by': approved_by,
            }
            if approve_data.approved:
                update_dict['review_status'] = ReviewStatus.APPROVED.value
                update_dict['status'] = DocumentStatus.CONFIRMED.value
            else:
                update_dict['review_status'] = ReviewStatus.REJECTED.value
                update_dict['status'] = DocumentStatus.REJECTED.value
            await order.update_from_dict(update_dict).save()
            if update_dict.get("status") == DocumentStatus.CONFIRMED.value:
                await order.refresh_from_db()
                await self._ensure_prepayment_payment_after_confirm(
                    tenant_id=tenant_id,
                    order=order,
                    operator_id=approved_by,
                )
                await self.try_auto_push_receipt_notice(
                    tenant_id=tenant_id,
                    order_id=order_id,
                    operator_id=approved_by,
                )
            return await self.get_purchase_order_by_id(tenant_id, order_id)

        if approval_status.get("has_flow"):
            result = await ApprovalInstanceService.execute_approval(
                tenant_id=tenant_id,
                entity_type="purchase_order",
                entity_id=order_id,
                approver_id=approved_by,
                approved=approve_data.approved,
                comment=approve_data.review_remarks,
            )
            if result.get("flow_rejected"):
                update_dict = {
                    'reviewer_id': approved_by,
                    'reviewer_name': approver_name,
                    'review_time': resolve_business_datetime(),
                    'review_status': ReviewStatus.REJECTED.value,
                    'review_remarks': approve_data.review_remarks,
                    'status': DocumentStatus.REJECTED.value,
                    'updated_by': approved_by
                }
            elif result.get("flow_completed"):
                update_dict = {
                    'reviewer_id': approved_by,
                    'reviewer_name': approver_name,
                    'review_time': resolve_business_datetime(),
                    'review_status': ReviewStatus.APPROVED.value,
                    'review_remarks': approve_data.review_remarks,
                    'status': DocumentStatus.CONFIRMED.value,
                    'updated_by': approved_by
                }
            else:
                # 中间节点通过：不写 reviewer_*（审核人真源=终审最后通过人）
                update_dict = {
                    'review_status': "审核中" if approve_data.approved else ReviewStatus.REJECTED.value,
                    'review_remarks': approve_data.review_remarks,
                    'updated_by': approved_by,
                }
                if not approve_data.approved:
                    update_dict['reviewer_id'] = approved_by
                    update_dict['reviewer_name'] = approver_name
                    update_dict['review_time'] = resolve_business_datetime()
                    update_dict['status'] = DocumentStatus.REJECTED.value
        else:
            # 没有启动审批流程，使用原有逻辑
            from apps.kuaizhizao.constants import REVIEW_STATUS_ALIASES
            current_review = str(order.review_status or "").strip()
            if REVIEW_STATUS_ALIASES.get(current_review, current_review) != ReviewStatus.PENDING.value:
                raise BusinessLogicError("订单已被审核")

            update_dict = {
                'reviewer_id': approved_by,
                'reviewer_name': approver_name,
                'review_time': resolve_business_datetime(),
                'review_status': ReviewStatus.APPROVED.value if approve_data.approved else ReviewStatus.REJECTED.value,
                'review_remarks': approve_data.review_remarks,
                'updated_by': approved_by
            }

            if approve_data.approved:
                update_dict['status'] = DocumentStatus.CONFIRMED.value

        await order.update_from_dict(update_dict).save()

        if update_dict.get("status") == DocumentStatus.CONFIRMED.value:
            await order.refresh_from_db()
            await self._ensure_prepayment_payment_after_confirm(
                tenant_id=tenant_id,
                order=order,
                operator_id=approved_by,
            )
            from apps.kuaizhizao.services.kuaizhizao_business_notification import (
                ACTION_APPROVED,
                DOC_PURCHASE_ORDER,
                dispatch_kuaizhizao_notification,
            )

            try:
                await dispatch_kuaizhizao_notification(
                    tenant_id,
                    trigger_document=DOC_PURCHASE_ORDER,
                    trigger_action=ACTION_APPROVED,
                    variables={
                        "order_code": order.order_code or str(order_id),
                        "supplier_name": order.supplier_name or "—",
                        "delivery_date": str(order.delivery_date or ""),
                        "detail_path": f"/apps/kuaizhizao/purchase-management/purchase-orders?highlight={order_id}",
                        "purchase_order_id": str(order_id),
                    },
                    context={"creator_user_id": order.created_by},
                )
            except Exception as exc:
                logger.warning(
                    "采购订单审核消息提醒失败 tenant={} order={}: {}",
                    tenant_id,
                    order_id,
                    exc,
                )
            await self.try_auto_push_receipt_notice(
                tenant_id=tenant_id,
                order_id=order_id,
                operator_id=approved_by,
            )

        return await self.get_purchase_order_by_id(tenant_id, order_id)

    async def _append_purchase_order_automation_note(
        self,
        tenant_id: int,
        order_id: int,
        note: str,
    ) -> None:
        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            return
        text = f"[业务自动化] {note}".strip()
        prev = (order.notes or "").strip()
        merged = f"{prev}\n{text}".strip() if prev else text
        order.notes = merged[:2000]
        await order.save(update_fields=["notes", "updated_at"])

    async def try_auto_approve_purchase_order(
        self,
        *,
        tenant_id: int,
        order_id: int,
        operator_id: int,
    ) -> None:
        """按配置自动提交/审核采购订单；失败写备注，不抛给调用方。"""
        try:
            cfg = BusinessConfigService()
            if not await cfg.auto_approve_purchase_order_on_create(tenant_id):
                # 仅开「审核后下推收货通知」时：单据已确认才尝试下推
                await self.try_auto_push_receipt_notice(
                    tenant_id=tenant_id,
                    order_id=order_id,
                    operator_id=operator_id,
                )
                return

            order = await PurchaseOrder.get_or_none(
                tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
            )
            if not order:
                return

            status = str(order.status or "").strip()
            if status in LEGACY_AUDITED_VALUES or status == DocumentStatus.CONFIRMED.value:
                await self.try_auto_push_receipt_notice(
                    tenant_id=tenant_id,
                    order_id=order_id,
                    operator_id=operator_id,
                )
                return

            if is_draft_status(status):
                if int(order.supplier_id or 0) <= 0:
                    await self._append_purchase_order_automation_note(
                        tenant_id,
                        order_id,
                        "自动审核跳过：草稿未指定供应商",
                    )
                    return
                audit_required = await cfg.check_audit_required(
                    tenant_id, "purchase_order"
                )
                if not audit_required:
                    # 无审核：走提交直接确认（含预付等副作用）
                    await self.submit_purchase_order(
                        tenant_id=tenant_id,
                        order_id=order_id,
                        submitted_by=operator_id,
                    )
                    await self.try_auto_push_receipt_notice(
                        tenant_id=tenant_id,
                        order_id=order_id,
                        operator_id=operator_id,
                    )
                    return
                # 有审核：不启审批流（避免自动过审留下孤儿实例），置待审后 is_auto_approve
                await order.update_from_dict(
                    {
                        "status": DocumentStatus.PENDING_REVIEW.value,
                        "review_status": ReviewStatus.PENDING.value,
                        "updated_by": operator_id,
                    }
                ).save()

            order = await PurchaseOrder.get_or_none(
                tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
            )
            if not order:
                return
            status = str(order.status or "").strip()
            if is_pending_review_status(status) or str(
                order.review_status or ""
            ).strip() == ReviewStatus.PENDING.value:
                # confirm 下推可能已启审批流；自动过审前取消，避免孤儿实例
                try:
                    from core.services.approval.approval_instance_service import (
                        ApprovalInstanceService,
                    )

                    await ApprovalInstanceService.cancel_approval(
                        tenant_id=tenant_id,
                        entity_type="purchase_order",
                        entity_id=order_id,
                        operator_id=operator_id,
                    )
                except Exception as cancel_exc:
                    logger.debug(
                        "采购订单自动审核取消审批流可忽略 order={}: {}",
                        order_id,
                        cancel_exc,
                    )
                await self.approve_purchase_order(
                    tenant_id=tenant_id,
                    order_id=order_id,
                    approve_data=PurchaseOrderApprove(
                        approved=True,
                        review_remarks="业务自动化自动审核",
                    ),
                    approved_by=operator_id,
                    is_auto_approve=True,
                )
        except Exception as exc:
            logger.warning(
                "采购订单自动审核失败 tenant={} order={}: {}",
                tenant_id,
                order_id,
                exc,
            )
            try:
                await self._append_purchase_order_automation_note(
                    tenant_id,
                    order_id,
                    f"自动审核失败：{exc}",
                )
            except Exception:
                pass

    async def try_auto_push_receipt_notice(
        self,
        *,
        tenant_id: int,
        order_id: int,
        operator_id: int,
    ) -> None:
        """按配置自动下推收货通知；失败写备注，不抛给调用方。"""
        try:
            if not await BusinessConfigService().auto_push_receipt_notice_on_approve(
                tenant_id
            ):
                return
            order = await PurchaseOrder.get_or_none(
                tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
            )
            if not order:
                return
            status = str(order.status or "").strip()
            if not (
                status in LEGACY_AUDITED_VALUES
                or status == DocumentStatus.CONFIRMED.value
                or status == DocumentStatus.IN_PROGRESS.value
            ):
                return
            await self.push_to_receipt_notice(
                tenant_id=tenant_id,
                order_id=order_id,
                created_by=operator_id,
            )
        except Exception as exc:
            logger.warning(
                "采购订单自动下推收货通知失败 tenant={} order={}: {}",
                tenant_id,
                order_id,
                exc,
            )
            try:
                await self._append_purchase_order_automation_note(
                    tenant_id,
                    order_id,
                    f"自动下推收货通知失败：{exc}",
                )
            except Exception:
                pass

    async def try_auto_notify_warehouse_and_confirm_receipt(
        self,
        *,
        tenant_id: int,
        notice_id: int,
        operator_id: int,
        order_id: Optional[int] = None,
    ) -> None:
        """收货通知创建后：按配置自动通知仓库（生成采购入库草稿），可选再确认入库。"""
        from apps.kuaizhizao.services.receipt_notice_service import ReceiptNoticeService
        from infra.domain.tenant_context import get_current_tenant_id, set_current_tenant_id

        cfg = BusinessConfigService()
        auto_notify = await cfg.auto_notify_warehouse_on_receipt_notice(tenant_id)
        auto_confirm = await cfg.auto_confirm_purchase_receipt(tenant_id)
        if not auto_notify and not auto_confirm:
            return

        # 通知仓库/过账会经 get_user_info → UserService.require_tenant_context；
        # 自动化链路偶发无组织上下文时会静默失败且写不出备注。
        prev_tenant = get_current_tenant_id()
        set_current_tenant_id(int(tenant_id))
        notice_svc = ReceiptNoticeService()
        receipt_id: Optional[int] = None
        try:
            if auto_notify:
                await notice_svc.submit_receipt_notice(
                    tenant_id=tenant_id,
                    notice_id=notice_id,
                    submitted_by=operator_id,
                )
                notice = await notice_svc.notify_warehouse(
                    tenant_id=tenant_id,
                    notice_id=notice_id,
                    notified_by=operator_id,
                )
                receipt_id = int(getattr(notice, "purchase_receipt_id", 0) or 0)
            else:
                from apps.kuaizhizao.models.receipt_notice import ReceiptNotice

                row = await ReceiptNotice.get_or_none(
                    tenant_id=tenant_id, id=notice_id, deleted_at__isnull=True
                )
                receipt_id = int(getattr(row, "purchase_receipt_id", 0) or 0) if row else 0

            if auto_confirm and receipt_id and receipt_id > 0:
                from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
                from apps.kuaizhizao.services.warehouse_service import PurchaseReceiptService

                pending = await PurchaseReceipt.get_or_none(
                    tenant_id=tenant_id,
                    id=receipt_id,
                    deleted_at__isnull=True,
                )
                if pending and str(pending.status or "").strip() == "待入库":
                    receipt_svc = PurchaseReceiptService()
                    await receipt_svc.submit_purchase_receipt(
                        tenant_id=tenant_id,
                        receipt_id=receipt_id,
                        submitted_by=operator_id,
                    )
                    await receipt_svc.confirm_receipt(
                        tenant_id=tenant_id,
                        receipt_id=receipt_id,
                        confirmed_by=operator_id,
                        confirmation_data=None,
                    )
        except Exception as exc:
            logger.warning(
                "收货通知自动通知仓库/入库失败 tenant={} notice={}: {}",
                tenant_id,
                notice_id,
                exc,
            )
            note = f"自动通知仓库或入库失败：{exc}"
            if order_id:
                try:
                    await self._append_purchase_order_automation_note(
                        tenant_id, int(order_id), note
                    )
                except Exception:
                    pass
            try:
                from apps.kuaizhizao.models.receipt_notice import ReceiptNotice

                row = await ReceiptNotice.get_or_none(
                    tenant_id=tenant_id, id=notice_id, deleted_at__isnull=True
                )
                if row:
                    prev = (row.notes or "").strip()
                    text = f"[业务自动化] {note}".strip()
                    row.notes = (f"{prev}\n{text}".strip() if prev else text)[:2000]
                    await row.save(update_fields=["notes", "updated_at"])
            except Exception:
                pass
        finally:
            set_current_tenant_id(prev_tenant)

    async def revoke_purchase_order_approval(
        self,
        tenant_id: int,
        order_id: int,
        operator_id: int,
    ) -> PurchaseOrderResponse:
        """撤销审核：一律回到草稿，须重新提交再审。"""
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            purchase_order_has_revoke_blocking_downstream,
        )
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )
        from core.services.approval.uni_audit_service import UniAuditService
        from infra.services.business_config_service import BusinessConfigService

        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        revoke_block_downstream = await purchase_order_has_revoke_blocking_downstream(
            tenant_id, order_id
        )
        assert_purchase_order_capability(
            order,
            "revoke_approval",
            has_downstream=revoke_block_downstream,
            has_revoke_blocking_downstream=revoke_block_downstream,
        )

        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "purchase_order"
        )

        async def _do_revoke(*, reopened: bool = False) -> PurchaseOrderResponse:
            landing = resolve_revoke_to_draft_landing_phase(
                manual_audit_enabled=audit_required,
                flow_reopened=reopened,
            )
            row = await PurchaseOrder.get_or_none(
                tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"采购订单不存在: {order_id}")
            if landing == "pending":
                row.status = DocumentStatus.PENDING_REVIEW.value
                row.review_status = ReviewStatus.PENDING.value
            else:
                row.status = DocumentStatus.DRAFT.value
                row.review_status = ReviewStatus.DRAFT.value
            row.reviewer_id = None
            row.reviewer_name = None
            row.review_time = None
            row.review_remarks = None
            row.updated_by = operator_id
            await row.save()
            return await self.get_purchase_order_by_id(tenant_id, order_id)

        return await UniAuditService.revoke_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="purchase_order",
            entity_id=order_id,
            operator_id=operator_id,
            flow_revoke=_do_revoke,
        )

    async def confirm_purchase_order(
        self,
        tenant_id: int,
        order_id: int,
        confirm_data: PurchaseOrderConfirm,
        confirmed_by: int
    ) -> PurchaseOrderResponse:
        """
        确认采购订单（供应商确认）

        Args:
            tenant_id: 租户ID
            order_id: 订单ID
            confirm_data: 确认数据
            confirmed_by: 确认人ID

        Returns:
            PurchaseOrderResponse: 确认后的订单信息
        """
        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        if order.status not in LEGACY_AUDITED_VALUES:
            raise BusinessLogicError("只有已审核的订单才能确认")

        await order.update_from_dict({
            'status': DocumentStatus.CONFIRMED.value,
            'notes': order.notes + f"\n确认备注：{confirm_data.confirm_remarks or ''}",
            'updated_by': confirmed_by
        }).save()

        await order.refresh_from_db()
        await self._ensure_prepayment_payment_after_confirm(
            tenant_id=tenant_id,
            order=order,
            operator_id=confirmed_by,
        )

        return await self.get_purchase_order_by_id(tenant_id, order_id)

    async def close_purchase_order(
        self,
        tenant_id: int,
        order_id: int,
        closed_by: int,
        reason: Optional[str] = None,
    ) -> PurchaseOrderResponse:
        """关闭采购订单：终止剩余未到货数量（已入库数据保留）。"""
        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")
        st = str(order.status or "")
        if st in (
            DocumentStatus.CLOSED.value,
            DocumentStatus.CANCELLED.value,
            DocumentStatus.COMPLETED.value,
            "已关闭",
            "已取消",
            "已完成",
            "关闭",
        ):
            raise BusinessLogicError(f"采购订单当前状态不可关闭: {st}")
        if st in (DocumentStatus.DRAFT.value, "草稿"):
            raise BusinessLogicError("草稿采购订单请使用删除，不能关闭")

        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

        open_receipts = await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            purchase_order_id=order_id,
            deleted_at__isnull=True,
        ).exclude(
            status__in=["已入库", "cancelled", "已取消", "作废", "closed", "已关闭"]
        ).count()
        if open_receipts > 0:
            raise BusinessLogicError(
                f"采购订单仍有 {open_receipts} 张未完结入库单，"
                "请先确认/作废相关入库单后再关闭订单"
            )

        await PurchaseOrder.filter(tenant_id=tenant_id, id=order_id).update(
            status=DocumentStatus.CLOSED.value,
            updated_by=closed_by,
            notes=(order.notes or "") + f"\n关闭原因：{reason or '手动关闭，剩余数量不再执行'}",
        )
        return await self.get_purchase_order_by_id(tenant_id, order_id)

    async def delete_purchase_order(
        self, tenant_id: int, order_id: int, operator_id: Optional[int] = None
    ) -> bool:
        """
        删除采购订单

        删除前会同步回滚关联的采购申请：清除申请明细的 purchase_order_id，
        并重新计算采购申请状态（全部转单→部分转单→已通过），同时在采购申请上留下操作记录。

        Args:
            tenant_id: 租户ID
            order_id: 订单ID
            operator_id: 操作人ID（用于记录操作历史）

        Returns:
            bool: 是否删除成功
        """
        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        from apps.kuaizhizao.services.document_action_policy.enricher import purchase_order_has_downstream

        has_downstream = await purchase_order_has_downstream(tenant_id, order_id)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            resolve_review_submitted_for_document,
        )

        review_submitted = await resolve_review_submitted_for_document(
            tenant_id, "purchase_order", order
        )
        assert_purchase_order_capability(
            order,
            "delete",
            has_downstream=has_downstream,
            review_submitted=review_submitted,
        )

        po_code = getattr(order, "order_code", str(order_id))

        # 同步回滚采购申请：清除关联申请明细的转单引用，重算申请状态，并记录操作历史
        await self._sync_requisition_on_po_delete(
            tenant_id=tenant_id, order_id=order_id, po_code=po_code, operator_id=operator_id
        )

        # 删除采购申请→采购订单 的 DocumentRelation（避免操作历史显示已删除的下游）
        from apps.kuaizhizao.models.document_relation import DocumentRelation
        await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="purchase_requisition",
            target_type="purchase_order",
            target_id=order_id,
        ).delete()

        # 明细硬删；订单头软删（与销售订单一致，兼容 tenant+code 部分唯一索引）
        await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order_id).delete()
        await PurchaseOrder.filter(tenant_id=tenant_id, id=order_id).update(
            deleted_at=resolve_business_datetime()
        )

        return True

    async def _sync_requisition_on_po_delete(
        self,
        tenant_id: int,
        order_id: int,
        po_code: str = "",
        operator_id: Optional[int] = None,
    ) -> None:
        """采购订单删除时，清除关联采购申请明细的转单引用、重算申请状态，并记录操作历史"""
        from apps.kuaizhizao.models import PurchaseRequisition, PurchaseRequisitionItem
        from apps.kuaizhizao.models.state_transition import StateTransitionLog
        from apps.kuaizhizao.constants import DocumentStatus
        from apps.common.base_service import AppBaseService
        from datetime import datetime

        items = await PurchaseRequisitionItem.filter(
            tenant_id=tenant_id, purchase_order_id=order_id
        ).all()
        if not items:
            return

        operator_name = ""
        if operator_id:
            try:
                operator_name = await AppBaseService().get_user_name(operator_id) or str(operator_id)
            except Exception:
                operator_name = str(operator_id)

        requisition_ids = list({i.requisition_id for i in items})
        for item in items:
            await item.update_from_dict({
                "purchase_order_id": None,
                "purchase_order_item_id": None,
                "supplier_id": None,
            }).save()

        reason = f"下游采购单已删除（{po_code}）" if po_code else "下游采购单已删除"
        comment = json.dumps({"deleted_po_id": order_id, "deleted_po_code": po_code}, ensure_ascii=False)

        for rid in requisition_ids:
            req = await PurchaseRequisition.get_or_none(
                tenant_id=tenant_id, id=rid, deleted_at__isnull=True
            )
            if not req:
                continue

            from apps.kuaizhizao.services.purchase_requisition_service import PurchaseRequisitionService
            await PurchaseRequisitionService().merge_split_requisition_items(tenant_id, rid)

            old_status = req.status
            all_items = await PurchaseRequisitionItem.filter(
                tenant_id=tenant_id, requisition_id=rid
            ).all()
            if not all_items:
                continue
            has_any = any(i.purchase_order_id for i in all_items)
            all_converted = all(i.purchase_order_id for i in all_items)
            if all_converted:
                req.status = DocumentStatus.FULL_CONVERTED.value
            elif has_any:
                req.status = DocumentStatus.PARTIAL_CONVERTED.value
            else:
                req.status = "已通过"
            await req.save()

            if operator_id:
                await StateTransitionLog.create(
                    tenant_id=tenant_id,
                    entity_type="purchase_requisition",
                    entity_id=rid,
                    from_state=old_status,
                    to_state=req.status,
                    transition_reason=reason,
                    transition_comment=comment,
                    operator_id=operator_id,
                    operator_name=operator_name,
                    transition_time=resolve_business_datetime(),
                    related_entity_type="purchase_order",
                    related_entity_id=order_id,
                )

    async def _apply_po_item_receipt_tolerance_fields(
        self,
        tenant_id: int,
        items: List[PurchaseOrderItem],
    ) -> None:
        """为采购订单明细附加容差后剩余可收（物料覆盖组织默认）。"""
        if not items:
            return
        from apps.kuaizhizao.utils.over_qty_tolerance import (
            OverQtyToleranceResolver,
            max_remaining_after_tolerance,
        )

        resolver = OverQtyToleranceResolver(tenant_id)
        material_ids = [int(it.material_id) for it in items if int(getattr(it, "material_id", 0) or 0) > 0]
        await resolver.preload_materials(material_ids)
        for item in items:
            mid = int(getattr(item, "material_id", 0) or 0)
            ordered = Decimal(str(getattr(item, "ordered_quantity", 0) or 0))
            received = Decimal(str(getattr(item, "received_quantity", 0) or 0))
            pct = await resolver.resolve_over_receipt_pct(mid)
            item._over_receipt_tolerance_pct = pct
            item._max_receivable_quantity = max_remaining_after_tolerance(
                ordered, received, pct
            )

    async def _load_material_fallback_for_po_items(
        self,
        tenant_id: int,
        items: List[PurchaseOrderItem],
    ) -> Dict[int, Dict[str, str]]:
        """从物料主数据加载编码/名称（下推预览等展示以主数据为准）。"""
        from apps.master_data.models.material import Material

        need_ids = {
            int(it.material_id)
            for it in items
            if getattr(it, "material_id", None) and int(it.material_id) > 0
        }
        if not need_ids:
            return {}
        materials = await Material.filter(
            tenant_id=tenant_id,
            id__in=list(need_ids),
            deleted_at__isnull=True,
        ).all()
        fallback: Dict[int, Dict[str, str]] = {}
        for m in materials:
            fallback[int(m.id)] = {
                "code": str(m.main_code or getattr(m, "code", None) or "")[:50],
                "name": str(m.name or "")[:200],
            }
        return fallback

    @staticmethod
    def _resolve_po_item_material_display(
        item: PurchaseOrderItem,
        material_fallback: Dict[int, Dict[str, str]],
    ) -> tuple[str, str]:
        mid = int(item.material_id) if getattr(item, "material_id", None) else 0
        mf = material_fallback.get(mid) if mid > 0 else None
        if mf:
            code = (mf.get("code") or "").strip()[:50]
            name = (mf.get("name") or "").strip()[:200]
            if code or name:
                return code, name
        code = str(getattr(item, "material_code", None) or "").strip()[:50]
        name = str(getattr(item, "material_name", None) or "").strip()[:200]
        return code, name

    async def _resolve_po_push_line_warehouse(
        self,
        tenant_id: int,
        item: PurchaseOrderItem,
        *,
        line_warehouses: Optional[Dict[int, int]] = None,
        material_fallback: Optional[Dict[int, Dict[str, str]]] = None,
    ) -> tuple[int, str]:
        from apps.kuaizhizao.services.warehouse_service import _resolve_warehouse_name_by_id
        from apps.kuaizhizao.utils.warehouse_resolver import resolve_inbound_warehouse_for_purchase_push

        item_id = int(item.id)
        explicit_wh: Optional[int] = None
        if line_warehouses and item_id in line_warehouses:
            explicit_wh = int(line_warehouses[item_id])
        line_wh_id, line_wh_name = await resolve_inbound_warehouse_for_purchase_push(
            tenant_id,
            material_id=int(item.material_id) if item.material_id else None,
            explicit_warehouse_id=explicit_wh,
        )
        if not line_wh_name:
            line_wh_name = await _resolve_warehouse_name_by_id(tenant_id, line_wh_id) or ""
        return line_wh_id, line_wh_name

    async def _build_outstanding_push_preview_items(
        self,
        tenant_id: int,
        order_id: int,
        *,
        subtract_draft_occupied: bool = False,
        subtract_noticed: bool = False,
    ) -> tuple[List[Dict[str, Any]], List[PurchaseOrderItem]]:
        """构建未入库明细的标准下推预览行（quantity/pushed_quantity/max_push_quantity）。"""
        from apps.kuaizhizao.services.warehouse_service import (
            noticed_qty_by_po_item_ids,
            occupied_purchase_receipt_qty_by_po_item_ids,
            sync_purchase_order_receipt_quantities,
        )

        await sync_purchase_order_receipt_quantities(tenant_id, order_id)
        order_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id=order_id,
        ).all()
        occupied_by_item: dict[int, float] = {}
        if subtract_draft_occupied:
            occupied_raw = await occupied_purchase_receipt_qty_by_po_item_ids(
                tenant_id, [order_id]
            )
            occupied_by_item = {k: float(v) for k, v in occupied_raw.items()}
        noticed_by_item: dict[int, float] = {}
        if subtract_noticed:
            noticed_raw = await noticed_qty_by_po_item_ids(tenant_id, [order_id])
            noticed_by_item = {k: float(v) for k, v in noticed_raw.items()}
        material_fallback = await self._load_material_fallback_for_po_items(tenant_id, order_items)
        from apps.kuaizhizao.utils.over_qty_tolerance import (
            OverQtyToleranceResolver,
            max_remaining_after_tolerance,
        )

        tolerance_resolver = OverQtyToleranceResolver(tenant_id)
        material_ids = [int(it.material_id) for it in order_items if int(getattr(it, "material_id", 0) or 0) > 0]
        await tolerance_resolver.preload_materials(material_ids)
        preview_items: List[Dict[str, Any]] = []
        for item in order_items:
            ordered = float(item.ordered_quantity or 0)
            received = float(item.received_quantity or 0)
            outstanding = float(effective_po_item_outstanding(item))
            receipt_pct = await tolerance_resolver.resolve_over_receipt_pct(int(item.material_id))
            toleranced_cap = float(
                max_remaining_after_tolerance(
                    Decimal(str(ordered)),
                    Decimal(str(received)),
                    receipt_pct,
                )
            )
            if outstanding <= 0 and toleranced_cap <= 0:
                continue
            occupied = occupied_by_item.get(int(item.id), 0.0)
            noticed = noticed_by_item.get(int(item.id), 0.0)
            if subtract_noticed:
                max_push = min(toleranced_cap, max(0.0, ordered - noticed))
                pushed_quantity = noticed
            else:
                max_push = toleranced_cap - occupied
                pushed_quantity = received + occupied
            if max_push <= 0:
                continue
            material_code, material_name = self._resolve_po_item_material_display(
                item, material_fallback
            )
            preview_items.append(
                {
                    "item_id": int(item.id),
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": item.material_spec,
                    "unit": item.unit,
                    "quantity": ordered,
                    "pushed_quantity": pushed_quantity,
                    "max_push_quantity": max_push,
                    "over_receipt_tolerance_pct": float(receipt_pct),
                }
            )
        return preview_items, order_items

    async def _enrich_po_push_preview_items_with_warehouse(
        self,
        tenant_id: int,
        preview_items: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """为采购下推预览行补全入库仓库（物料默认 → 租户默认仓）。"""
        from apps.kuaizhizao.utils.warehouse_resolver import resolve_inbound_warehouse_for_purchase_push

        enriched: List[Dict[str, Any]] = []
        for row in preview_items:
            item = dict(row)
            line_wh_id: Optional[int] = None
            line_wh_name: Optional[str] = None
            material_id = item.get("material_id")
            if material_id:
                try:
                    line_wh_id, line_wh_name = await resolve_inbound_warehouse_for_purchase_push(
                        tenant_id,
                        material_id=int(material_id),
                    )
                except ValidationError:
                    line_wh_id = None
                    line_wh_name = None
            item["warehouse_id"] = line_wh_id
            item["warehouse_name"] = line_wh_name
            enriched.append(item)
        return enriched

    async def preview_push_to_receipt_notice(
        self,
        tenant_id: int,
        order_id: int,
    ) -> Dict[str, Any]:
        order_model = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=order_id)
        if not order_model:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        preview_items, order_items = await self._build_outstanding_push_preview_items(
            tenant_id, order_id, subtract_noticed=True
        )
        preview_items = await self._enrich_po_push_preview_items_with_warehouse(tenant_id, preview_items)
        has_raw_outstanding = any(float(effective_po_item_outstanding(i)) > 0 for i in order_items)
        has_pushable = bool(preview_items)
        assert_purchase_order_capability(
            order_model,
            "push_receipt_notice",
            has_items=bool(order_items),
            has_outstanding=has_raw_outstanding,
            has_pushable_notice_outstanding=has_pushable,
        )

        pushable_count = len(preview_items)
        has_blocking = pushable_count == 0
        blocking_reason = (
            "purchase_order.push_receipt_notice.qty_occupied"
            if has_raw_outstanding and not has_pushable
            else "purchase_order.push_receipt.no_outstanding"
            if has_blocking
            else None
        )
        return {
            "target_type": "receipt_notice",
            "order_id": order_id,
            "order_code": order_model.order_code,
            "summary": (
                f"请选择本次要下推的收货通知明细（{pushable_count} 行可下推）"
                if not has_blocking
                else "当前采购单无可下推收货通知明细"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "请为每行选择入库仓库；系统将按所选明细与数量生成收货通知单。",
            "line_warehouse_required": True,
        }

    async def preview_push_to_receipt(
        self,
        tenant_id: int,
        order_id: int,
    ) -> Dict[str, Any]:
        order_model = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=order_id)
        if not order_model:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        preview_items, order_items = await self._build_outstanding_push_preview_items(
            tenant_id, order_id, subtract_draft_occupied=True
        )
        preview_items = await self._enrich_po_push_preview_items_with_warehouse(tenant_id, preview_items)
        has_raw_outstanding = any(float(effective_po_item_outstanding(i)) > 0 for i in order_items)
        has_pushable = bool(preview_items)
        assert_purchase_order_capability(
            order_model,
            "push_receipt",
            has_items=bool(order_items),
            has_outstanding=has_raw_outstanding,
            has_pushable_receipt_outstanding=has_pushable,
        )

        pushable_count = len(preview_items)
        has_blocking = pushable_count == 0
        blocking_reason = (
            "purchase_order.push_receipt.qty_occupied"
            if has_raw_outstanding and not has_pushable
            else "purchase_order.push_receipt.no_outstanding"
            if has_blocking
            else None
        )
        return {
            "target_type": "purchase_receipt",
            "order_id": order_id,
            "order_code": order_model.order_code,
            "summary": (
                f"请选择本次要下推的采购入库明细（{pushable_count} 行可下推）"
                if not has_blocking
                else "当前采购单无可下推采购入库明细"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "请为每行选择入库仓库与本次下推数量，确认后将生成采购入库草稿。",
            "line_warehouse_required": True,
        }

    async def preview_push_to_invoice(
        self,
        tenant_id: int,
        order_id: int,
    ) -> Dict[str, Any]:
        from decimal import Decimal

        from apps.kuaizhizao.finance.services import finance_tax
        from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import (
            PurchaseInvoicePullService,
        )

        money_to_json_float = finance_tax.money_to_json_float
        quantize_money = finance_tax.quantize_money

        order_model = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=order_id)
        if not order_model:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        order_items = await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order_id).all()
        pull_svc = PurchaseInvoicePullService()
        oid = int(order_model.id)
        code = str(order_model.order_code or oid)
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            purchase_order_settlement_gross,
        )

        order_total = quantize_money(purchase_order_settlement_gross(order_model))
        pushed_map = await pull_svc._sum_pushed_totals_by_source(
            tenant_id, "purchase_order", [oid], {oid: code}
        )
        invoiced_total = quantize_money(pushed_map.get(oid, Decimal("0")))
        remaining_total = quantize_money(max(Decimal("0"), order_total - invoiced_total))
        fully_invoiced = remaining_total <= 0
        assert_purchase_order_capability(
            order_model,
            "push_invoice",
            has_items=bool(order_items),
            has_invoice=fully_invoiced,
        )

        prepayment_amount = quantize_money(Decimal(str(order_model.prepayment_amount or 0)))
        prepayment_pushable = quantize_money(
            min(prepayment_amount, remaining_total) if prepayment_amount > 0 else Decimal("0")
        )

        preview_items: List[Dict[str, Any]] = []
        material_fallback = await self._load_material_fallback_for_po_items(tenant_id, order_items)
        for item in order_items:
            ordered = float(item.ordered_quantity or 0)
            if ordered <= 0:
                continue
            material_code, material_name = self._resolve_po_item_material_display(
                item, material_fallback
            )
            preview_items.append(
                {
                    "item_id": int(item.id),
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": item.material_spec,
                    "unit": item.unit,
                    "quantity": ordered,
                    "pushed_quantity": 0.0,
                    "max_push_quantity": ordered,
                    "unit_price": float(item.unit_price or 0),
                }
            )

        has_blocking = fully_invoiced
        blocking_reason = (
            "purchase_order.push_invoice.already_fully_invoiced" if has_blocking else None
        )
        return {
            "target_type": "purchase_invoice",
            "order_id": order_id,
            "order_code": order_model.order_code,
            "summary": (
                f"将按采购订单 {order_model.order_code} 生成采购发票草稿（可开票余额 {money_to_json_float(remaining_total)}）"
                if not has_blocking
                else "该采购单可开票金额已全部开票"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "可选按可开票余额或按预付款开票；发票代码可在此填写，也可稍后在财务管理中补全。",
            "order_total": money_to_json_float(order_total),
            "invoiced_total": money_to_json_float(invoiced_total),
            "remaining_total": money_to_json_float(remaining_total),
            "prepayment_amount": money_to_json_float(prepayment_amount),
            "prepayment_pushable": money_to_json_float(prepayment_pushable),
            "invoice_modes": [
                {
                    "key": "remaining",
                    "amount": money_to_json_float(remaining_total),
                    "allowed": remaining_total > 0,
                },
                {
                    "key": "prepayment",
                    "amount": money_to_json_float(prepayment_pushable),
                    "allowed": prepayment_pushable > 0,
                    "blocking_reason": (
                        None
                        if prepayment_pushable > 0
                        else (
                            "purchase_order.push_invoice.no_prepayment"
                            if prepayment_amount <= 0
                            else "purchase_order.push_invoice.prepayment_exceeds_remaining"
                        )
                    ),
                },
            ],
        }

    async def preview_push_to_prepayment(
        self,
        tenant_id: int,
        order_id: int,
    ) -> Dict[str, Any]:
        """下推预付付款单预览。"""
        from apps.kuaizhizao.finance.services import finance_tax
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            purchase_order_settlement_gross,
        )
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            _order_prepayment_linked_by_ids,
        )

        money_to_json_float = finance_tax.money_to_json_float

        order_model = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=order_id)
        if not order_model:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        from infra.services.business_config_service import BusinessConfigService

        from apps.kuaizhizao.services.payment_application_pull_service import (
            PaymentApplicationPullService,
        )

        prepay_map = await _order_prepayment_linked_by_ids(
            tenant_id, [order_id], source_type="purchase_order", target_type="payment"
        )
        prepay_app_map = await PaymentApplicationPullService().has_prepayment_application_by_order_ids(
            tenant_id, [order_id]
        )
        require_app = await BusinessConfigService().get_finance_require_payment_application(
            tenant_id
        )
        assert_purchase_order_capability(
            order_model,
            "push_prepayment",
            has_prepayment_payment=prepay_map.get(order_id, False),
            has_prepayment_application=prepay_app_map.get(order_id, False),
            require_payment_application=require_app,
        )

        bank_id = order_model.prepayment_bank_account_id
        has_blocking = prepay_map.get(order_id, False)
        blocking_reason = None
        if prepay_map.get(order_id, False):
            blocking_reason = "purchase_order.push_prepayment.already_exists"

        return {
            "target_type": "payment",
            "order_id": order_id,
            "order_code": order_model.order_code,
            "summary": (
                f"将按采购订单 {order_model.order_code} 生成预付付款单"
                if not has_blocking
                else "当前采购订单不可下推预付付款单"
            ),
            "items": [],
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "确认后将生成已确认的预付付款单，请填写本次预付金额。",
            "order_total": money_to_json_float(purchase_order_settlement_gross(order_model)),
            "prepayment_amount": None,
            "prepayment_bank_account_id": int(bank_id) if bank_id else None,
            "supplier_id": int(order_model.supplier_id) if order_model.supplier_id else None,
            "supplier_name": order_model.supplier_name,
        }

    async def push_to_prepayment(
        self,
        tenant_id: int,
        order_id: int,
        created_by: int,
        *,
        amount: Optional[Decimal] = None,
        bank_account_id: Optional[int] = None,
        notes: Optional[str] = None,
    ) -> Dict[str, Any]:
        """从采购订单下推预付付款单。"""
        from apps.kuaizhizao.finance.models.payment import Payment
        from apps.kuaizhizao.finance.services import finance_tax
        from apps.kuaizhizao.finance.services.finance_integration_hooks import (
            ensure_prepayment_payment_for_purchase_order,
        )

        quantize_money = finance_tax.quantize_money
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            _order_prepayment_linked_by_ids,
        )

        from infra.services.business_config_service import BusinessConfigService

        order = await self.get_purchase_order_by_id(tenant_id, order_id)
        from apps.kuaizhizao.services.payment_application_pull_service import (
            PaymentApplicationPullService,
            prepayment_application_base_amount,
        )

        prepay_map = await _order_prepayment_linked_by_ids(
            tenant_id, [order_id], source_type="purchase_order", target_type="payment"
        )
        prepay_app_map = await PaymentApplicationPullService().has_prepayment_application_by_order_ids(
            tenant_id, [order_id]
        )
        require_app = await BusinessConfigService().get_finance_require_payment_application(
            tenant_id
        )
        assert_purchase_order_capability(
            order,
            "push_prepayment",
            has_prepayment_payment=prepay_map.get(order_id, False),
            has_prepayment_application=prepay_app_map.get(order_id, False),
            require_payment_application=require_app,
        )

        amount_override = None
        if amount is not None:
            amount_override = quantize_money(Decimal(str(amount)))
            if amount_override <= 0:
                raise BusinessLogicError("预付金额须大于 0")
        else:
            fallback = quantize_money(prepayment_application_base_amount(order))
            if fallback > 0:
                amount_override = fallback

        note_text = (notes or "").strip() or (
            f"从采购订单 {order.order_code} 下推预付付款单"
        )
        payment_id = await ensure_prepayment_payment_for_purchase_order(
            tenant_id=tenant_id,
            order_id=int(order.id),
            order_code=str(order.order_code or ""),
            supplier_id=int(order.supplier_id),
            supplier_name=str(order.supplier_name or ""),
            prepayment_amount=order.prepayment_amount,
            prepayment_bank_account_id=order.prepayment_bank_account_id,
            operator_id=created_by,
            amount_override=amount_override,
            bank_account_id_override=bank_account_id,
            notes_override=note_text,
            raise_if_exists=True,
        )
        if not payment_id:
            raise BusinessLogicError("未能生成预付付款单，请确认预付款金额大于 0")

        payment = await Payment.get(id=payment_id)
        return {
            "order_id": order_id,
            "order_code": order.order_code,
            "payment_id": payment.id,
            "payment_code": payment.payment_code,
            "total_amount": float(payment.total_amount or 0),
        }

    async def preview_push_to_purchase_return(
        self,
        tenant_id: int,
        order_id: int,
    ) -> Dict[str, Any]:
        order_model = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=order_id)
        if not order_model:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        order_items = await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order_id).all()
        has_received = any(float(item.received_quantity or 0) > 0 for item in order_items)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            _purchase_order_returnable_by_ids,
        )

        returnable_map = await _purchase_order_returnable_by_ids(tenant_id, [order_id])
        assert_purchase_order_capability(
            order_model,
            "push_purchase_return",
            has_items=bool(order_items),
            has_received=has_received,
            has_returnable=returnable_map.get(order_id, False),
        )

        from apps.kuaizhizao.services.warehouse_service import returned_qty_by_purchase_order_item_ids

        returned_by_item = await returned_qty_by_purchase_order_item_ids(
            tenant_id,
            [int(item.id) for item in order_items],
        )

        preview_items: List[Dict[str, Any]] = []
        material_fallback = await self._load_material_fallback_for_po_items(tenant_id, order_items)
        for item in order_items:
            received = float(item.received_quantity or 0)
            if received <= 0:
                continue
            returned = returned_by_item.get(int(item.id), 0.0)
            max_return = max(0.0, received - returned)
            if max_return <= 0:
                continue
            material_code, material_name = self._resolve_po_item_material_display(
                item, material_fallback
            )
            preview_items.append(
                {
                    "item_id": int(item.id),
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": item.material_spec,
                    "unit": item.unit,
                    "quantity": received,
                    "pushed_quantity": returned,
                    "max_push_quantity": max_return,
                }
            )

        pushable_count = len(preview_items)
        has_blocking = pushable_count == 0
        blocking_reason = (
            "purchase_order.push_purchase_return.no_lines" if has_blocking else None
        )
        return {
            "target_type": "purchase_return",
            "order_id": order_id,
            "order_code": order_model.order_code,
            "summary": (
                f"请选择本次要下推的采购退货明细（{pushable_count} 行可退）"
                if not has_blocking
                else "当前采购单无可退货明细"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "确认后将选择退货仓库并生成采购退货单。",
        }

    async def push_to_receipt_preview(
        self,
        tenant_id: int,
        order_id: int,
        receipt_quantities: Optional[Dict[int, float]] = None
    ) -> Dict[str, Any]:
        """
        下推采购入库预览：返回将生成的明细及预生成批号（供下推弹窗展示）
        
        Args:
            tenant_id: 租户ID
            order_id: 采购单ID
            receipt_quantities: 入库数量字典 {item_id: quantity}
            
        Returns:
            Dict: items 列表，每项含 item_id, material_code, material_name, receipt_quantity, batch_number
        """
        from apps.master_data.models.material import Material
        from apps.master_data.models.supplier import Supplier
        from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item
        from decimal import Decimal

        order = await self.get_purchase_order_by_id(tenant_id, order_id)
        order_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id=order_id
        ).all()
        from apps.kuaizhizao.services.warehouse_service import (
            occupied_purchase_receipt_qty_by_po_item_ids,
            sync_purchase_order_receipt_quantities,
        )

        await sync_purchase_order_receipt_quantities(tenant_id, order_id)
        order_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id=order_id
        ).all()
        occupied_by_item = await occupied_purchase_receipt_qty_by_po_item_ids(
            tenant_id, [order_id]
        )
        has_raw_outstanding = any(float(effective_po_item_outstanding(item)) > 0 for item in order_items)
        has_pushable = any(
            float(effective_po_item_outstanding(item))
            - float(occupied_by_item.get(int(item.id), 0))
            > 0
            for item in order_items
        )
        assert_purchase_order_capability(
            order,
            "push_receipt",
            has_items=bool(order_items),
            has_outstanding=has_raw_outstanding,
            has_pushable_receipt_outstanding=has_pushable,
        )

        if not order_items:
            raise BusinessLogicError("采购单没有明细，无法生成入库单")

        supplier_code = None
        if order.supplier_id:
            supplier = await Supplier.get_or_none(tenant_id=tenant_id, id=order.supplier_id, deleted_at__isnull=True)
            if supplier:
                supplier_code = supplier.code

        class _ItemData:
            def __init__(self, batch_number=None):
                self.batch_number = batch_number

        items = []
        material_fallback = await self._load_material_fallback_for_po_items(tenant_id, order_items)
        qty_keys = set(receipt_quantities.keys()) if receipt_quantities else None
        for item in order_items:
            if qty_keys is not None and item.id not in qty_keys:
                continue
            item_outstanding = effective_po_item_outstanding(item)
            if receipt_quantities and item.id in receipt_quantities:
                receipt_quantity = Decimal(str(receipt_quantities[item.id]))
            else:
                receipt_quantity = item_outstanding
            if receipt_quantity <= 0:
                continue
            occupied = Decimal(str(occupied_by_item.get(int(item.id), 0)))
            max_pushable = item_outstanding - occupied
            if max_pushable <= 0:
                continue
            if receipt_quantity > max_pushable:
                continue

            material = await Material.get_or_none(
                tenant_id=tenant_id,
                id=item.material_id,
                deleted_at__isnull=True,
            )
            material_code, material_name = self._resolve_po_item_material_display(
                item, material_fallback
            )
            batch_number = None
            if material:
                batch_number = await ensure_batch_no_for_item(
                    tenant_id=tenant_id,
                    material=material,
                    item_data=_ItemData(),
                    supplier_code=supplier_code,
                )

            items.append({
                "item_id": item.id,
                "material_id": item.material_id,
                "material_code": material_code,
                "material_name": material_name,
                "receipt_quantity": float(receipt_quantity),
                "batch_number": batch_number,
            })

        return {"items": items}

    async def _resolve_po_item_receipt_snapshot(
        self,
        tenant_id: int,
        item: PurchaseOrderItem,
    ) -> dict[str, str]:
        """补全下推入库所需的物料编码/名称/单位，避免空值触发 schema 校验异常。"""
        from apps.master_data.models.material import Material

        material_fallback = await self._load_material_fallback_for_po_items(tenant_id, [item])
        code, name = self._resolve_po_item_material_display(item, material_fallback)
        unit = str(item.unit or "").strip()
        material = await Material.get_or_none(
            tenant_id=tenant_id,
            id=item.material_id,
            deleted_at__isnull=True,
        )
        from apps.master_data.services.sync_association_service import (
            canonicalize_business_unit_name,
            material_snapshot_unit_name,
        )

        if material and not unit:
            unit = await material_snapshot_unit_name(tenant_id, material, default="件")
        elif unit:
            unit = await canonicalize_business_unit_name(tenant_id, unit, default="件")
        else:
            unit = "件"
        if not code or not name:
            raise ValidationError(f"物料 {item.material_id} 缺少编码或名称，无法生成入库单")
        return {
            "material_code": code,
            "material_name": name,
            "material_unit": unit,
        }

    async def push_to_receipt(
        self,
        tenant_id: int,
        order_id: int,
        created_by: int,
        receipt_quantities: Optional[Dict[int, float]] = None,
        batch_numbers: Optional[Dict[int, str]] = None,
        warehouse_id: Optional[int] = None,
        line_warehouses: Optional[Dict[int, int]] = None,
        line_location_ids: Optional[Dict[int, int]] = None,
        line_location_codes: Optional[Dict[int, str]] = None,
    ) -> Dict[str, Any]:
        """
        下推到采购入库
        
        从采购单下推，自动生成采购入库单
        
        Args:
            tenant_id: 租户ID
            order_id: 采购单ID
            created_by: 创建人ID
            receipt_quantities: 入库数量字典 {item_id: quantity}，如果不提供则使用订单数量
            batch_numbers: 预生成批号字典 {item_id: batch_number}（可选，来自预览时使用以避免重复生成）
            warehouse_id: 入库单表头仓库 ID（可选；未传则取行级或第一个可用仓库）
            line_warehouses: 行级仓库 {purchase_order_item_id: warehouse_id}
            line_location_ids: 行级库位 {purchase_order_item_id: location_id}
            line_location_codes: 行级库位编码 {purchase_order_item_id: location_code}
            
        Returns:
            Dict: 包含创建的采购入库单信息
            
        Raises:
            NotFoundError: 采购单不存在
            BusinessLogicError: 采购单未审核或已全部入库
        """
        from apps.kuaizhizao.services.warehouse_service import (
            PurchaseReceiptService,
            occupied_purchase_receipt_qty_by_po_item_ids,
            sync_purchase_order_receipt_quantities,
            _resolve_warehouse_name_by_id,
        )
        from apps.kuaizhizao.schemas.warehouse import PurchaseReceiptCreate, PurchaseReceiptItemCreate
        from apps.kuaizhizao.utils.material_dual_quantity_utils import (
            document_line_dual_quantity_for_push,
        )
        from decimal import Decimal
        
        # 验证采购单存在且已审核
        order = await self.get_purchase_order_by_id(tenant_id, order_id)
        order_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id=order_id
        ).all()

        await sync_purchase_order_receipt_quantities(tenant_id, order_id)
        order_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id=order_id
        ).all()
        occupied_by_item = await occupied_purchase_receipt_qty_by_po_item_ids(
            tenant_id, [order_id]
        )
        has_raw_outstanding = any(float(effective_po_item_outstanding(item)) > 0 for item in order_items)
        has_pushable = any(
            float(effective_po_item_outstanding(item))
            - float(occupied_by_item.get(int(item.id), 0))
            > 0
            for item in order_items
        )
        assert_purchase_order_capability(
            order,
            "push_receipt",
            has_items=bool(order_items),
            has_outstanding=has_raw_outstanding,
            has_pushable_receipt_outstanding=has_pushable,
        )

        if not order_items:
            raise BusinessLogicError("采购单没有明细，无法生成入库单")

        if not has_pushable:
            raise BusinessLogicError("该采购单存在未完成的采购入库单，请处理后再下推")
        
        # 创建采购入库单
        receipt_service = PurchaseReceiptService()
        
        # 构建入库单明细
        receipt_items = []
        qty_keys = set(receipt_quantities.keys()) if receipt_quantities else None
        for item in order_items:
            if qty_keys is not None and item.id not in qty_keys:
                continue
            item_outstanding = effective_po_item_outstanding(item)
            # 确定入库数量
            if receipt_quantities and item.id in receipt_quantities:
                receipt_quantity = Decimal(str(receipt_quantities[item.id]))
            else:
                receipt_quantity = item_outstanding
            
            # 跳过数量为0的明细
            if receipt_quantity <= 0:
                continue
            
            occupied = Decimal(str(occupied_by_item.get(int(item.id), 0)))
            max_pushable = item_outstanding - occupied
            if max_pushable <= 0:
                continue

            # 验证入库数量不超过可下推余量
            if receipt_quantity > max_pushable:
                raise ValidationError(
                    f"物料 {item.material_code} 的入库数量 {receipt_quantity} 超过可下推数量 {max_pushable}"
                )

            batch_number = batch_numbers.get(item.id) if batch_numbers else None
            snapshot = await self._resolve_po_item_receipt_snapshot(tenant_id, item)
            # 部分下推按主数量比例带出副数量，否则入库行丢副数量，开口取单「副已转」会少算已入库批次
            dual_for_push = document_line_dual_quantity_for_push(
                item,
                source_primary_qty=getattr(item, "ordered_quantity", None),
                push_primary_qty=receipt_quantity,
            )

            line_wh: Optional[int] = None
            if line_warehouses and item.id in line_warehouses:
                line_wh = int(line_warehouses[item.id])
            elif warehouse_id is not None:
                line_wh = int(warehouse_id)

            line_loc_id: Optional[int] = None
            line_loc_code: Optional[str] = None
            if line_location_ids and item.id in line_location_ids:
                line_loc_id = int(line_location_ids[item.id])
            if line_location_codes and item.id in line_location_codes:
                raw_code = line_location_codes[item.id]
                if raw_code and str(raw_code).strip():
                    line_loc_code = str(raw_code).strip()

            line_wh_name: Optional[str] = None
            if line_wh is not None:
                line_wh_name = await _resolve_warehouse_name_by_id(tenant_id, line_wh)

            line_display_unit = getattr(item, "display_unit_price", None)
            receipt_items.append(PurchaseReceiptItemCreate(
                purchase_order_item_id=item.id,
                material_id=item.material_id,
                material_code=snapshot["material_code"],
                material_name=snapshot["material_name"],
                material_unit=snapshot["material_unit"],
                receipt_quantity=receipt_quantity,
                unit_price=item.unit_price,
                display_unit_price=(
                    float(line_display_unit) if line_display_unit is not None else None
                ),
                tax_rate=float(getattr(item, "tax_rate", 0) or 0),
                total_amount=line_total_qty_unit_price(receipt_quantity, item.unit_price),
                qualified_quantity=receipt_quantity,  # 默认全部合格，后续可通过检验调整
                unqualified_quantity=Decimal('0'),  # 默认无不合格数量
                batch_number=batch_number,
                warehouse_id=line_wh,
                warehouse_name=line_wh_name,
                location_id=line_loc_id,
                location_code=line_loc_code,
                **dual_for_push,
            ))
        
        if not receipt_items:
            raise BusinessLogicError("没有可入库的明细")

        from apps.master_data.models.warehouse import Warehouse

        header_wh_id = warehouse_id
        if header_wh_id is None and line_warehouses:
            for ri in receipt_items:
                if getattr(ri, "warehouse_id", None):
                    header_wh_id = int(ri.warehouse_id)
                    break

        wh_query = Warehouse.filter(tenant_id=tenant_id, deleted_at__isnull=True, is_active=True)
        if header_wh_id is not None:
            wh = await wh_query.filter(id=int(header_wh_id)).first()
            if not wh:
                raise BusinessLogicError(f"仓库不存在或已停用: {header_wh_id}")
        else:
            wh = await wh_query.order_by("id").first()
            if not wh:
                raise BusinessLogicError("未配置可用仓库，无法生成采购入库单。请先在主数据维护仓库。")
        wh_name = str(getattr(wh, "name", None) or getattr(wh, "code", None) or "").strip()
        if not wh_name:
            raise BusinessLogicError(f"仓库名称未配置: {wh.id}")

        from apps.kuaizhizao.finance.services.purchase_settlement import normalize_po_tax_rate_to_percent

        po_tax_percent = float(normalize_po_tax_rate_to_percent(getattr(order, "tax_rate", None)))
        from apps.kuaizhizao.constants.purchase_order_type import normalize_purchase_order_type

        receipt_data = PurchaseReceiptCreate(
            purchase_order_id=int(order.id),
            purchase_order_code=str(order.order_code or ""),
            order_type=normalize_purchase_order_type(getattr(order, "order_type", None)),
            supplier_id=int(order.supplier_id),
            supplier_name=str(order.supplier_name or ""),
            department_id=getattr(order, "department_id", None),
            department_name=getattr(order, "department_name", None),
            tax_rate=float(po_tax_percent),
            currency=str(getattr(order, "currency", None) or "CNY").strip() or "CNY",
            warehouse_id=int(wh.id),
            warehouse_name=wh_name,
            status="草稿",
            review_status="待审核",
            notes=f"由采购订单 {order.order_code} 下推生成（草稿）",
            items=receipt_items,
        )

        created = await receipt_service.create_purchase_receipt(
            tenant_id=tenant_id,
            receipt_data=receipt_data,
            created_by=created_by,
        )
        return {"id": created.id, "receipt_code": created.receipt_code}

    # === 采购员赋能增强方法 ===

    async def get_material_price_history(self, tenant_id: int, material_id: int) -> MaterialPriceHistoryResponse:
        """获取物料历史成交价（不限供应商，兼容旧接口）。"""
        from apps.kuaizhizao.services.partner_material_price_trend_service import (
            PartnerMaterialPriceTrendService,
        )

        trend = await PartnerMaterialPriceTrendService().get_purchase_price_history_all_suppliers(
            tenant_id=tenant_id,
            material_id=material_id,
        )
        history_items = [
            MaterialPriceHistoryItem(
                order_id=row.order_id,
                order_code=row.order_code,
                order_date=row.order_date,
                supplier_id=row.partner_id,
                supplier_name=row.partner_name or "",
                unit_price=row.unit_price,
            )
            for row in trend.history_items
        ]
        return MaterialPriceHistoryResponse(
            material_id=material_id,
            history_items=history_items,
            average_price=trend.average_price,
            min_price=trend.min_price,
            max_price=trend.max_price,
        )

    async def get_purchase_order_changes(self, tenant_id: int, order_id: int):
        """获取采购订单的详细变更审计记录"""
        from apps.kuaizhizao.models.purchase_order import PurchaseOrderChange
        return await PurchaseOrderChange.filter(tenant_id=tenant_id, order_id=order_id).order_by("-created_at")

    async def get_purchase_order_tracking(self, tenant_id: int, order_id: int) -> PurchaseTrackingResponse:
        """获取采购订单全链路追踪"""
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.incoming_inspection import IncomingInspection
        from apps.kuaizhizao.constants import DocumentStatus

        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"订单不存在: {order_id}")

        nodes = []
        # 1. 订单下达
        nodes.append(PurchaseTrackingNode(
            node_name="订单下达",
            status="已完成",
            time=order.created_at,
            detail=f"单号: {order.order_code}",
            is_completed=True
        ))

        # 2. 订单审核
        is_audited = order.status in ["AUDITED", "已审核", "CONFIRMED", "已确认", "audited", "已通过"]
        nodes.append(PurchaseTrackingNode(
            node_name="订单审核",
            status=order.review_status or "待审核",
            time=order.review_time,
            operator=order.reviewer_name,
            is_completed=is_audited,
            is_warning=order.review_status == "已驳回"
        ))

        # 3. 供应商确认
        is_confirmed = order.status in ["CONFIRMED", "已确认"]
        nodes.append(PurchaseTrackingNode(
            node_name="供应商确认",
            status="已确认" if is_confirmed else "待确认",
            is_completed=is_confirmed
        ))

        # 4. 质检进度 (查询关联的来料检验单)
        inspections = await IncomingInspection.filter(
            tenant_id=tenant_id,
            purchase_receipt_id__in=await PurchaseReceipt.filter(purchase_order_id=order_id).values_list("id", flat=True)
        ).all()
        
        inspection_status = "待检验"
        inspection_completed = False
        inspection_warning = False
        if inspections:
            inspection_completed = all(i.status == "已完成" for i in inspections)
            any_fail = any(i.quality_status == "不合格" for i in inspections)
            inspection_status = "质检完成" if inspection_completed else "质检中"
            if any_fail:
                inspection_status += " (含有不合格)"
                inspection_warning = True
        
        nodes.append(PurchaseTrackingNode(
            node_name="来料质检",
            status=inspection_status,
            is_completed=inspection_completed,
            is_warning=inspection_warning,
            detail=f"共 {len(inspections)} 笔检单" if inspections else "暂无质检记录"
        ))

        # 5. 入库进度
        receipts = await PurchaseReceipt.filter(tenant_id=tenant_id, purchase_order_id=order_id).all()
        total_received = sum(r.total_quantity for r in receipts)
        is_receipt_completed = total_received >= order.total_quantity and order.total_quantity > 0
        
        nodes.append(PurchaseTrackingNode(
            node_name="仓库入库",
            status=f"已入库 {total_received}/{order.total_quantity}",
            is_completed=is_receipt_completed,
            detail=f"共 {len(receipts)} 笔入库单" if receipts else "待入库"
        ))

        # 计算进度
        completed_count = sum(1 for n in nodes if n.is_completed)
        progress = int((completed_count / len(nodes)) * 100)

        return PurchaseTrackingResponse(
            order_id=order_id,
            order_code=order.order_code,
            overall_progress=progress,
            nodes=nodes
        )

    async def get_price_comparison(self, tenant_id: int, material_ids: List[int]) -> PriceComparisonResponse:
        """
        获取物料的多供应商价格对比（比价助手）

        从历史成交记录中提取不同供应商的最近成交价。
        """
        from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.master_data.models.material import Material
        from apps.kuaizhizao.constants import LEGACY_AUDITED_VALUES
        
        results = []
        for mid in material_ids:
            material = await Material.get_or_none(tenant_id=tenant_id, id=mid)
            if not material:
                continue
            
            # 查询该物料最近的成交记录
            items = await PurchaseOrderItem.filter(
                tenant_id=tenant_id,
                material_id=mid,
                order__status__in=LEGACY_AUDITED_VALUES
            ).select_related("order").order_by("-order__order_date").limit(50).all()
            
            # 按供应商去重，保留各供应商最近的一笔
            supplier_latest = {} # supplier_id -> item
            for item in items:
                sid = item.order.supplier_id
                if sid not in supplier_latest:
                    supplier_latest[sid] = item
                if len(supplier_latest) >= 5: # 最多对比5家
                    break
            
            comparisons = []
            for sid, item in supplier_latest.items():
                delivery_lead_days = 0
                try:
                    rec = (
                        await PurchaseReceipt.filter(
                            tenant_id=tenant_id, purchase_order_id=item.order.id
                        )
                        .order_by("receipt_time")
                        .first()
                    )
                    if rec and rec.receipt_time and item.order.order_date:
                        delivery_lead_days = max(
                            0,
                            (rec.receipt_time.date() - item.order.order_date).days,
                        )
                except Exception:
                    pass

                comparisons.append(
                    PriceComparisonItem(
                        supplier_id=sid,
                        supplier_name=item.order.supplier_name,
                        last_price=item.unit_price,
                        last_order_date=item.order.order_date,
                        delivery_lead_time=max(0, delivery_lead_days),
                    )
                )

            # 按价格升序排列（便宜优先）
            comparisons.sort(key=lambda x: x.last_price)

            results.append(
                MaterialPriceComparison(
                    material_id=mid,
                    material_name=material.name,
                    material_code=material.main_code or material.code or None,
                    comparison=comparisons,
                )
            )

        return PriceComparisonResponse(results=results)

    async def push_to_receipt_notice(
        self,
        tenant_id: int,
        order_id: int,
        created_by: int,
        notice_quantities: Optional[Dict[int, float]] = None,
        selected_item_ids: Optional[List[int]] = None,
        line_warehouses: Optional[Dict[int, int]] = None,
    ) -> Dict[str, Any]:
        """
        下推到收货通知

        从采购单下推，自动生成收货通知单（通知仓库收货，不直接动库存）。

        Args:
            tenant_id: 租户ID
            order_id: 采购单ID
            created_by: 创建人ID
            notice_quantities: 通知数量字典 {item_id: quantity}
            selected_item_ids: 所选采购订单明细 ID（分批下推）
            line_warehouses: 行级仓库 {purchase_order_item_id: warehouse_id}

        Returns:
            Dict: 包含创建的收货通知单信息
        """
        from apps.kuaizhizao.services.receipt_notice_service import ReceiptNoticeService
        from apps.kuaizhizao.schemas.receipt_notice import ReceiptNoticeCreate, ReceiptNoticeItemCreate
        from apps.kuaizhizao.services.warehouse_service import (
            noticed_qty_by_po_item_ids,
            sync_purchase_order_receipt_quantities,
        )
        from decimal import Decimal

        order_model = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=order_id)
        if not order_model:
            raise NotFoundError(f"采购订单不存在: {order_id}")

        await sync_purchase_order_receipt_quantities(tenant_id, order_id)
        order_items = await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order_id).all()
        noticed_by_item_raw = await noticed_qty_by_po_item_ids(tenant_id, [order_id])
        noticed_by_item = {int(k): float(v) for k, v in noticed_by_item_raw.items()}

        def _max_notice_qty(po_item: PurchaseOrderItem) -> float:
            outstanding_qty = float(effective_po_item_outstanding(po_item))
            ordered_qty = float(po_item.ordered_quantity or 0)
            noticed_qty = noticed_by_item.get(int(po_item.id), 0.0)
            return min(outstanding_qty, max(0.0, ordered_qty - noticed_qty))

        has_outstanding = any(float(effective_po_item_outstanding(item)) > 0 for item in order_items)
        has_pushable_notice = any(_max_notice_qty(item) > 0 for item in order_items)
        assert_purchase_order_capability(
            order_model,
            "push_receipt_notice",
            has_items=bool(order_items),
            has_outstanding=has_outstanding,
            has_pushable_notice_outstanding=has_pushable_notice,
        )

        order = await self.get_purchase_order_by_id(tenant_id, order_id)
        if not order_items:
            raise BusinessLogicError("采购单没有明细，无法生成收货通知单")

        if selected_item_ids is not None:
            selected = {int(v) for v in selected_item_ids if v is not None}
            order_items = [it for it in order_items if int(getattr(it, "id", 0)) in selected]
            if not order_items:
                raise BusinessLogicError("所选明细为空，无法下推收货通知单")

        material_fallback = await self._load_material_fallback_for_po_items(tenant_id, order_items)

        def _resolve_notice_qty(po_item: PurchaseOrderItem) -> float:
            base = _max_notice_qty(po_item)
            if not notice_quantities or not isinstance(notice_quantities, dict):
                return base
            raw = notice_quantities.get(po_item.id)
            if raw is None:
                raw = notice_quantities.get(str(po_item.id))
            if raw is None:
                if selected_item_ids is not None:
                    return 0.0
                return base
            try:
                return float(raw)
            except (TypeError, ValueError):
                return base

        header_wh_id: Optional[int] = None
        header_wh_name: Optional[str] = None
        items = []
        for item in order_items:
            qty = _resolve_notice_qty(item)
            if qty <= 0:
                continue
            max_notice_qty = _max_notice_qty(item)
            if qty > max_notice_qty:
                raise ValidationError(
                    f"物料 {item.material_code} 的通知数量 {qty} 超过可通知数量 {max_notice_qty}"
                )
            if not item.material_id:
                raise ValidationError("采购订单存在缺失物料ID的明细，无法下推收货通知")
            try:
                unit_price = float(item.unit_price or 0)
            except (TypeError, ValueError):
                raise ValidationError(f"物料 {item.material_code or item.material_name or item.id} 的单价无效，无法下推收货通知")

            item_id = int(item.id)
            line_wh_id, line_wh_name = await self._resolve_po_push_line_warehouse(
                tenant_id,
                item,
                line_warehouses=line_warehouses,
                material_fallback=material_fallback,
            )
            if header_wh_id is None:
                header_wh_id = line_wh_id
                header_wh_name = line_wh_name

            material_code, material_name = self._resolve_po_item_material_display(item, material_fallback)
            items.append(ReceiptNoticeItemCreate(
                material_id=item.material_id,
                material_code=material_code,
                material_name=material_name,
                material_spec=item.material_spec or "",
                material_unit=str(item.unit or "件"),
                notice_quantity=qty,
                unit_price=unit_price,
                total_amount=line_total_qty_unit_price(qty, unit_price),
                purchase_order_item_id=item.id,
                warehouse_id=line_wh_id,
                warehouse_name=line_wh_name,
            ))

        if not items:
            raise BusinessLogicError("没有可通知的明细")

        notice_data = ReceiptNoticeCreate(
            purchase_order_id=order_id,
            purchase_order_code=order.order_code,
            supplier_id=order.supplier_id,
            supplier_name=order.supplier_name,
            supplier_contact=order.supplier_contact,
            supplier_phone=order.supplier_phone,
            department_id=getattr(order, "department_id", None),
            department_name=getattr(order, "department_name", None),
            warehouse_id=header_wh_id,
            warehouse_name=header_wh_name,
            planned_receipt_date=order.delivery_date,
            status="待收货",
            notes=f"从采购订单 {order.order_code} 下推",
            items=items,
        )
        notice_service = ReceiptNoticeService()
        notice = await notice_service.create_receipt_notice(tenant_id=tenant_id, notice_data=notice_data, created_by=created_by)
        return {
            "order_id": order_id,
            "order_code": order.order_code,
            "notice_id": notice.id,
            "notice_code": notice.notice_code,
            "message": "收货通知单创建成功",
        }

    async def list_receipt_notice_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        order_id: Optional[int] = None,
        pullable_only: bool = True,
    ) -> Dict[str, Any]:
        """开口采购订单行：可转收货通知的剩余明细。"""
        from apps.kuaizhizao.services.warehouse_service import (
            noticed_qty_by_po_item_ids,
            sync_purchase_order_receipt_quantities_batch,
        )

        po_query = PurchaseOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if order_id is not None:
            po_query = po_query.filter(id=int(order_id))
        orders = await po_query.only(
            "id", "order_code", "status", "supplier_id", "supplier_name", "order_date"
        )
        order_by_id = {int(o.id): o for o in orders}
        if not order_by_id:
            return {"data": [], "total": 0}

        await sync_purchase_order_receipt_quantities_batch(tenant_id, order_by_id.keys())
        items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id, order_id__in=list(order_by_id.keys())
        ).all()
        noticed_raw = await noticed_qty_by_po_item_ids(tenant_id, list(order_by_id.keys()))
        noticed_by_item = {int(k): float(v) for k, v in noticed_raw.items()}
        kw = (keyword or "").strip().lower()
        lines: List[Dict[str, Any]] = []
        for item in items:
            order = order_by_id.get(int(item.order_id))
            if not order:
                continue
            qty = float(item.ordered_quantity or 0)
            if qty <= 0:
                continue
            outstanding = float(effective_po_item_outstanding(item))
            noticed = noticed_by_item.get(int(item.id), 0.0)
            remaining = min(outstanding, max(0.0, qty - noticed)) if outstanding > 0 else 0.0
            pushed = noticed
            can_push = derive_purchase_order_capabilities(
                order,
                has_items=True,
                has_outstanding=outstanding > 0,
                has_pushable_notice_outstanding=remaining > 0,
            ).push_receipt_notice.allowed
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
            order_date = getattr(order, "order_date", None)
            document_date = str(order_date)[:10] if order_date else None
            lines.append(
                {
                    "id": int(item.id),
                    "order_id": int(item.order_id),
                    "order_code": order.order_code,
                    "document_date": document_date,
                    "order_date": document_date,
                    "supplier_id": order.supplier_id,
                    "supplier_name": order.supplier_name,
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": material_spec or None,
                    "unit": item.unit or "件",
                    "suggested_quantity": qty,
                    "pushed_quantity": pushed,
                    "remaining_quantity": remaining,
                    "required_date": str(item.required_date) if item.required_date else None,
                }
            )
        lines.sort(key=lambda r: str(r.get("document_date") or ""), reverse=True)
        from apps.kuaizhizao.utils.inventory_helper import paginate_pull_lines_with_stock

        return await paginate_pull_lines_with_stock(tenant_id, lines, skip, limit)

    async def create_receipt_notices_from_po_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
    ) -> Dict[str, Any]:
        """按采购订单行 id 建收货通知，可跨多张订单；同供应商合并一张。"""
        from apps.kuaizhizao.services.receipt_notice_service import ReceiptNoticeService
        from apps.kuaizhizao.schemas.receipt_notice import ReceiptNoticeCreate, ReceiptNoticeItemCreate
        from apps.kuaizhizao.services.warehouse_service import (
            noticed_qty_by_po_item_ids,
            sync_purchase_order_receipt_quantities_batch,
        )

        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可通知采购订单明细")
        items = await PurchaseOrderItem.filter(tenant_id=tenant_id, id__in=selected_ids).all()
        if not items:
            raise BusinessLogicError("没有可通知的采购订单行")
        order_ids = sorted({int(i.order_id) for i in items})
        orders = await PurchaseOrder.filter(
            tenant_id=tenant_id, id__in=order_ids, deleted_at__isnull=True
        ).all()
        order_by_id = {int(o.id): o for o in orders}
        if len(order_by_id) != len(order_ids):
            raise NotFoundError("采购订单不存在")
        await sync_purchase_order_receipt_quantities_batch(tenant_id, order_ids)
        noticed_raw = await noticed_qty_by_po_item_ids(tenant_id, order_ids)
        noticed_by_item = {int(k): float(v) for k, v in noticed_raw.items()}

        def _max_notice_qty(po_item: PurchaseOrderItem) -> float:
            outstanding_qty = float(effective_po_item_outstanding(po_item))
            ordered_qty = float(po_item.ordered_quantity or 0)
            noticed_qty = noticed_by_item.get(int(po_item.id), 0.0)
            return min(outstanding_qty, max(0.0, ordered_qty - noticed_qty))

        for order in orders:
            order_items = [i for i in items if int(i.order_id) == int(order.id)]
            has_outstanding = any(float(effective_po_item_outstanding(i)) > 0 for i in order_items)
            has_pushable = any(_max_notice_qty(i) > 0 for i in order_items)
            assert_purchase_order_capability(
                order,
                "push_receipt_notice",
                has_items=True,
                has_outstanding=has_outstanding,
                has_pushable_notice_outstanding=has_pushable,
            )

        groups: Dict[int, List[PurchaseOrderItem]] = {}
        for item in items:
            groups.setdefault(int(order_by_id[int(item.order_id)].supplier_id or 0), []).append(item)

        material_fallback = await self._load_material_fallback_for_po_items(tenant_id, items)
        notice_service = ReceiptNoticeService()
        notices_out: List[Dict[str, Any]] = []
        for _sid, group_items in groups.items():
            source_order_ids = sorted({int(i.order_id) for i in group_items})
            primary = order_by_id[source_order_ids[0]]
            source_codes = " ".join(order_by_id[oid].order_code for oid in source_order_ids)
            header_wh_id: Optional[int] = None
            header_wh_name: Optional[str] = None
            notice_items = []
            for item in group_items:
                qty = _max_notice_qty(item)
                if qty <= 0:
                    continue
                if not item.material_id:
                    raise ValidationError("采购订单存在缺失物料ID的明细，无法下推收货通知")
                try:
                    unit_price = float(item.unit_price or 0)
                except (TypeError, ValueError):
                    raise ValidationError(
                        f"物料 {item.material_code or item.material_name or item.id} 的单价无效，无法下推收货通知"
                    )
                line_wh_id, line_wh_name = await self._resolve_po_push_line_warehouse(
                    tenant_id,
                    item,
                    material_fallback=material_fallback,
                )
                if header_wh_id is None:
                    header_wh_id = line_wh_id
                    header_wh_name = line_wh_name
                material_code, material_name = self._resolve_po_item_material_display(item, material_fallback)
                notice_items.append(
                    ReceiptNoticeItemCreate(
                        material_id=item.material_id,
                        material_code=material_code,
                        material_name=material_name,
                        material_spec=item.material_spec or "",
                        material_unit=str(item.unit or "件"),
                        notice_quantity=qty,
                        unit_price=unit_price,
                        total_amount=line_total_qty_unit_price(qty, unit_price),
                        purchase_order_item_id=item.id,
                        warehouse_id=line_wh_id,
                        warehouse_name=line_wh_name,
                    )
                )
            if not notice_items:
                continue
            notice_data = ReceiptNoticeCreate(
                purchase_order_id=primary.id,
                purchase_order_code=primary.order_code,
                supplier_id=primary.supplier_id,
                supplier_name=primary.supplier_name,
                supplier_contact=primary.supplier_contact,
                supplier_phone=primary.supplier_phone,
                department_id=getattr(primary, "department_id", None),
                department_name=getattr(primary, "department_name", None),
                warehouse_id=header_wh_id,
                warehouse_name=header_wh_name,
                planned_receipt_date=primary.delivery_date,
                status="待收货",
                notes=f"从采购订单 {source_codes} 下推",
                items=notice_items,
            )
            notice = await notice_service.create_receipt_notice(
                tenant_id=tenant_id, notice_data=notice_data, created_by=created_by
            )
            notices_out.append({
                "notice_id": notice.id,
                "notice_code": notice.notice_code,
                "order_id": primary.id,
                "order_code": primary.order_code,
            })
        if not notices_out:
            raise BusinessLogicError("所选明细无法生成收货通知单")
        first = notices_out[0]
        msg = (
            f"转单成功，共生成 {len(notices_out)} 张收货通知单"
            if len(notices_out) > 1
            else "收货通知单创建成功"
        )
        return {
            "success": True,
            "message": msg,
            "notice_id": first["notice_id"],
            "notice_code": first["notice_code"],
            "notices": notices_out,
        }

    async def push_to_invoice(
        self,
        tenant_id: int,
        order_id: int,
        created_by: int,
        *,
        invoice_mode: str = "remaining",
        total_amount: Optional[Decimal] = None,
        invoice_number: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        下推到采购发票

        invoice_mode:
          - remaining: 按可开票余额（订单价税合计 − 已开票）
          - prepayment: 按预付款金额（不超过可开票余额）
        total_amount: 可选，显式指定价税合计（不得超过所选模式上限）
        invoice_number: 可选，票面发票代码/号码；空则写入「待补全」
        """
        from decimal import Decimal

        from apps.kuaizhizao.finance.schemas import finance as finance_schemas
        from apps.kuaizhizao.finance.services import finance_tax
        from apps.kuaizhizao.finance.services.finance_service import PurchaseInvoiceService
        from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import (
            PurchaseInvoicePullService,
        )

        PurchaseInvoiceCreate = finance_schemas.PurchaseInvoiceCreate
        money_exceeds_max = finance_tax.money_exceeds_max
        quantize_money = finance_tax.quantize_money
        resolve_invoice_amounts_for_create = finance_tax.resolve_invoice_amounts_for_create

        order = await self.get_purchase_order_by_id(tenant_id, order_id)
        order_items = await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=order_id).all()

        from apps.kuaizhizao.finance.services.purchase_settlement import (
            purchase_order_settlement_gross,
        )

        pull_svc = PurchaseInvoicePullService()
        oid = int(order.id)
        code = str(order.order_code or oid)
        order_total = quantize_money(purchase_order_settlement_gross(order))
        pushed_map = await pull_svc._sum_pushed_totals_by_source(
            tenant_id, "purchase_order", [oid], {oid: code}
        )
        invoiced_total = quantize_money(pushed_map.get(oid, Decimal("0")))
        remaining_total = quantize_money(max(Decimal("0"), order_total - invoiced_total))
        fully_invoiced = remaining_total <= 0
        assert_purchase_order_capability(
            order,
            "push_invoice",
            has_items=bool(order_items),
            has_invoice=fully_invoiced,
        )

        mode = str(invoice_mode or "remaining").strip().lower()
        prepayment_amount = quantize_money(Decimal(str(order.prepayment_amount or 0)))
        if mode == "prepayment":
            if prepayment_amount <= 0:
                raise BusinessLogicError("采购单未填写预付款金额，无法按预付款开票")
            mode_cap = quantize_money(min(prepayment_amount, remaining_total))
            if mode_cap <= 0:
                raise BusinessLogicError("预付款金额已超过可开票余额")
            default_total = mode_cap
            notes = f"从采购订单 {order.order_code} 按预付款下推"
        elif mode == "remaining":
            mode_cap = remaining_total
            default_total = remaining_total
            notes = f"从采购订单 {order.order_code} 下推"
        else:
            raise BusinessLogicError(f"不支持的开票模式: {invoice_mode}")

        if total_amount is not None:
            chosen = quantize_money(Decimal(str(total_amount)))
            if chosen <= 0:
                raise BusinessLogicError("开票金额须大于 0")
            if money_exceeds_max(chosen, mode_cap):
                raise BusinessLogicError(
                    f"开票价税合计 {chosen} 超过本模式可开票上限 {mode_cap}"
                )
        else:
            chosen = default_total

        tax_rate = Decimal(str(order.tax_rate or 0))
        invoice_amount, tax_amount, total_with_tax = resolve_invoice_amounts_for_create(
            chosen, tax_rate, chosen
        )

        today = today_site_str()
        invoice_code = await self.generate_code(tenant_id, "PURCHASE_INVOICE_CODE", prefix=f"PI{today}")
        face_number = (invoice_number or "").strip() or "待补全"
        if len(face_number) > 100:
            raise BusinessLogicError("发票代码长度不能超过 100 个字符")

        # 编码只经 create_purchase_invoice(invoice_code=…) 传入；与进项加载一致跳过入库金额门禁
        invoice_data = PurchaseInvoiceCreate(
            purchase_order_id=order_id,
            purchase_order_code=order.order_code,
            supplier_id=order.supplier_id,
            supplier_name=order.supplier_name,
            invoice_number=face_number,
            invoice_date=to_site_date(resolve_business_datetime()),
            invoice_type="增值税专用发票",
            tax_rate=tax_rate,
            invoice_amount=invoice_amount,
            tax_amount=tax_amount,
            total_amount=total_with_tax,
            status="未审核",
            review_status="待审核",
            notes=notes,
        )
        invoice_service = PurchaseInvoiceService()
        invoice = await invoice_service.create_purchase_invoice(
            tenant_id=tenant_id,
            invoice_data=invoice_data,
            created_by=created_by,
            invoice_code=invoice_code,
            skip_legacy_amount_gate=True,
        )
        return {
            "order_id": order_id,
            "order_code": order.order_code,
            "invoice_id": invoice.id,
            "invoice_code": invoice.invoice_code,
            "invoice_mode": mode,
            "total_amount": float(total_with_tax),
            "message": "采购发票创建成功",
        }
