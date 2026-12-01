"""
仓储管理模块数据验证schema

提供仓储管理相关的数据验证和序列化。

Author: Luigi Lu
Date: 2025-12-30
"""

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Optional, List, Literal
from pydantic import Field, field_validator, model_validator
from core.schemas.base import BaseSchema

from apps.kuaizhizao.services.document_action_policy.types import (
    SalesReturnCapabilities,
    PurchaseReturnCapabilities,
    InboundHubCapabilities,
    OutboundHubCapabilities,
)
from apps.kuaizhizao.schemas.document_line_dual_quantity import (
    DocumentLineDualQuantitySchemaMixin,
)
from apps.kuaizhizao.schemas.ledger_dual_quantity import LedgerDualQuantityReadMixin


class DocumentLineMaterialPreview(BaseSchema):
    """列表「明细」列物料名预览（仅名称，配合前端 MarkerTag）"""
    material_name: Optional[str] = Field(None, description="物料名称")


# === 生产领料单 ===

class ProductionPickingBase(BaseSchema):
    """生产领料单基础schema"""
    picking_code: Optional[str] = Field(None, max_length=50, description="领料单编码（不传则自动生成）")
    work_order_id: Optional[int] = Field(None, description="工单ID（空白建单可空；勿传0）")
    work_order_code: str = Field("", max_length=500, description="工单编码（手动创建时为空）")
    workshop_id: Optional[int] = Field(None, description="车间ID")
    workshop_name: Optional[str] = Field(None, max_length=100, description="车间名称")
    status: str = Field("待领料", max_length=20, description="领料状态")
    picker_id: Optional[int] = Field(None, description="领用人ID")
    picker_name: Optional[str] = Field(None, max_length=100, description="领用人姓名")
    picking_time: Optional[datetime] = Field(None, description="制单日期/领料业务日")
    pick_department_id: Optional[int] = Field(None, description="领用部门ID")
    pick_department_code: Optional[str] = Field(None, max_length=64, description="领用部门编码")
    pick_department_name: Optional[str] = Field(None, max_length=100, description="领用部门名称")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    notes: Optional[str] = Field(None, description="备注")


class ProductionPickingBlankItemCreate(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """生产领料空白建单明细行"""
    work_order_id: Optional[int] = Field(None, description="来源工单ID（按行）")
    work_order_code: Optional[str] = Field(None, max_length=50, description="来源工单编码（按行）")
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    required_quantity: float = Field(..., gt=0, description="应领数量")
    warehouse_id: int = Field(..., description="出库仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="出库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")


class ProductionPickingCreate(ProductionPickingBase):
    """生产领料单创建schema"""
    items: Optional[List[ProductionPickingBlankItemCreate]] = Field(
        None, description="领料明细（空白建单必填）"
    )


class OutboundConfirmationBatchAllocation(BaseSchema):
    """出库/领料一行物料按批号分摊数量（多批合计须对齐本行出库量）"""
    batch_number: str = Field(..., min_length=1, max_length=50, description="批次号")
    quantity: float = Field(..., gt=0, description="本批出库数量")


class ProductionPickingItemEditLine(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """生产领料单明细编辑行（确认领料前）"""
    id: int = Field(..., description="明细ID")
    required_quantity: Optional[float] = Field(None, gt=0, description="应领数量")
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="出库仓库名称")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号（单批时使用；多批请用 batch_allocations）")
    batch_allocations: Optional[List[OutboundConfirmationBatchAllocation]] = Field(
        None,
        description="多批号分摊；保存时按批拆明细",
    )
    notes: Optional[str] = Field(None, description="明细备注")


class ProductionPickingUpdate(BaseSchema):
    """生产领料单更新（确认领料前可改备注/领用人/领用部门/明细数量与仓库）"""
    notes: Optional[str] = Field(None, description="备注")
    picker_id: Optional[int] = Field(None, description="领用人ID")
    picker_name: Optional[str] = Field(None, max_length=100, description="领用人姓名")
    picking_time: Optional[datetime] = Field(None, description="制单日期/领料业务日")
    pick_department_id: Optional[int] = Field(None, description="领用部门ID")
    pick_department_code: Optional[str] = Field(None, max_length=64, description="领用部门编码")
    pick_department_name: Optional[str] = Field(None, max_length=100, description="领用部门名称")
    workshop_id: Optional[int] = Field(None, description="车间ID")
    workshop_name: Optional[str] = Field(None, max_length=100, description="车间名称")
    items: Optional[List[ProductionPickingItemEditLine]] = Field(None, description="明细编辑行")


class ProductionPickingResponse(ProductionPickingBase):
    """生产领料单响应schema"""
    id: int = Field(..., description="领料单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    # 表头无仓库字段；由明细汇总供出库 Hub 列表/详情展示
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID（明细汇总，多仓时为空）")
    warehouse_name: Optional[str] = Field(None, description="出库仓库名称（明细汇总）")
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[OutboundHubCapabilities] = Field(
        None, description="业务态 capabilities（出库 Hub，document_action_policy）",
    )
    external_withdraw_message: Optional[str] = Field(
        None, description="撤回领料时苍穹同步失败原因（本地已撤回时仍可能返回）",
    )
    kingdee_bill_no: Optional[str] = Field(None, description="外推金蝶单号（DocumentRelation）")

    class Config:
        from_attributes = True


class ProductionPickingListResponse(ProductionPickingResponse):
    """生产领料单列表响应schema（简化版）"""
    picking_score: Optional[float] = Field(None, description="备料场景综合分")
    picking_rank_band: Optional[str] = Field(None, description="备料等级带 A/B/C")
    picking_score_breakdown: Optional[dict] = Field(None, description="备料打分明细")
    total_quantity: Optional[float] = Field(None, ge=0, description="总数量（明细应领合计）")
    total_items: Optional[int] = Field(None, description="出库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )
    required_quantity_total: Optional[float] = Field(None, ge=0, description="应领数量合计（明细 required_quantity 之和）")
    picked_quantity_total: Optional[float] = Field(None, ge=0, description="已领数量合计（明细 picked_quantity 之和）")


class ProductionPickingWithItemsResponse(ProductionPickingResponse):
    """生产领料单详情响应（含明细）"""
    items: List["ProductionPickingItemResponse"] = Field(default_factory=list, description="领料明细列表")
    total_quantity: Optional[float] = Field(None, ge=0, description="总数量（明细应领合计）")
    total_items: Optional[int] = Field(None, description="出库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null",
    )
    required_quantity_total: Optional[float] = Field(
        None, ge=0, description="应领数量合计（明细 required_quantity 之和）"
    )
    picked_quantity_total: Optional[float] = Field(
        None, ge=0, description="已领数量合计（明细 picked_quantity 之和）"
    )


class ProductionPickingPullLineCreate(BaseSchema):
    """生产领料 — 工单加载录入行"""
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_unit: str = Field("个", max_length=20, description="物料单位")
    issue_quantity: float = Field(..., gt=0, description="本次领料数量")
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID（明细行）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="出库仓库名称（明细行）")
    location_id: Optional[int] = Field(None, description="库位ID（明细行）")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码（明细行）")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")


class ProductionPickingPullFromWorkOrderRequest(BaseSchema):
    """生产领料 — 从工单加载创建（单工单、带明细）"""
    work_order_id: int = Field(..., description="工单ID")
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID（表头默认，明细未指定时使用）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="出库仓库名称（表头默认）")
    picker_id: Optional[int] = Field(None, description="领料人用户ID")
    picker_name: Optional[str] = Field(None, max_length=100, description="领料人姓名")
    pick_department_id: Optional[int] = Field(None, description="领用部门ID")
    pick_department_code: Optional[str] = Field(None, max_length=64, description="领用部门编码")
    pick_department_name: Optional[str] = Field(None, max_length=100, description="领用部门名称")
    picking_time: Optional[datetime] = Field(None, description="制单日期/领料业务日")
    notes: Optional[str] = Field(None, description="备注")
    lines: List[ProductionPickingPullLineCreate] = Field(..., min_length=1, description="领料明细")


class ProductionPickingPullFromMaterialCallRequest(BaseSchema):
    """生产领料 — 从补料申请下推创建（带明细）"""

    material_call_id: int = Field(..., description="补料申请ID")
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID（表头默认，明细未指定时使用）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="出库仓库名称（表头默认）")
    picker_id: Optional[int] = Field(None, description="领料人用户ID")
    picker_name: Optional[str] = Field(None, max_length=100, description="领料人姓名")
    pick_department_id: Optional[int] = Field(None, description="领用部门ID")
    pick_department_code: Optional[str] = Field(None, max_length=64, description="领用部门编码")
    pick_department_name: Optional[str] = Field(None, max_length=100, description="领用部门名称")
    picking_time: Optional[datetime] = Field(None, description="制单日期/领料业务日")
    notes: Optional[str] = Field(None, description="备注")
    lines: List[ProductionPickingPullLineCreate] = Field(..., min_length=1, description="领料明细")


# === 生产领料单明细 ===

class ProductionPickingItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """生产领料单明细基础schema"""
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_model: Optional[str] = Field(None, max_length=200, description="物料型号")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    required_quantity: float = Field(..., gt=0, description="需求数量")
    picked_quantity: float = Field(0, ge=0, description="已领料数量")
    remaining_quantity: float = Field(..., ge=0, description="剩余数量")
    warehouse_id: Optional[int] = Field(None, description="仓库ID（确认出库前须指定）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    status: str = Field("待领料", max_length=20, description="领料状态")
    picking_time: Optional[datetime] = Field(None, description="实际领料时间")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    notes: Optional[str] = Field(None, description="备注")
    work_order_id: Optional[int] = Field(None, description="来源工单ID")
    work_order_code: Optional[str] = Field(None, max_length=50, description="来源工单编号")


class ProductionPickingItemCreate(ProductionPickingItemBase):
    """生产领料单明细创建schema"""
    pass


class ProductionPickingItemUpdate(ProductionPickingItemBase):
    """生产领料单明细更新schema"""
    pass


class ProductionPickingItemResponse(ProductionPickingItemBase):
    """生产领料单明细响应schema"""
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    picking_id: int = Field(..., description="领料单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


# === 生产退料单 ===

class ProductionReturnBase(BaseSchema):
    """生产退料单基础schema"""
    return_code: Optional[str] = Field(None, max_length=50, description="退料单编码（可选，不提供则自动生成）")
    work_order_id: int = Field(..., description="工单ID")
    work_order_code: str = Field(..., max_length=50, description="工单编码")
    picking_id: Optional[int] = Field(None, description="领料单ID")
    picking_code: Optional[str] = Field(None, max_length=50, description="领料单编码")
    workshop_id: Optional[int] = Field(None, description="车间ID")
    workshop_name: Optional[str] = Field(None, max_length=100, description="车间名称")
    warehouse_id: int = Field(..., description="退料目标仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="退料目标仓库名称")
    status: str = Field("待退料", max_length=20, description="退料状态")
    returner_id: Optional[int] = Field(None, description="退料人ID")
    returner_name: Optional[str] = Field(None, max_length=100, description="退料人姓名")
    return_time: Optional[datetime] = Field(None, description="退料时间")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    notes: Optional[str] = Field(None, description="备注")


class ProductionReturnCreate(ProductionReturnBase):
    """生产退料单创建schema"""
    items: Optional[List["ProductionReturnItemCreate"]] = Field(None, description="退料明细列表")


class ProductionReturnUpdate(ProductionReturnBase):
    """生产退料单更新schema"""
    return_code: Optional[str] = Field(None, max_length=50, description="退料单编码")


class ProductionReturnResponse(ProductionReturnBase):
    """生产退料单响应schema"""
    id: int = Field(..., description="退料单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    capabilities: Optional[InboundHubCapabilities] = Field(
        None, description="业务态 capabilities（入库 Hub，document_action_policy）",
    )
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycle/Stepper 展示）")
    total_items: Optional[int] = Field(None, description="入库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    total_quantity: Optional[float] = Field(None, ge=0, description="总退料数量")
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )

    class Config:
        from_attributes = True


class ProductionReturnListResponse(ProductionReturnResponse):
    """生产退料单列表响应schema（简化版）"""
    pass


# === 生产退料单明细 ===

class ProductionReturnItemBase(BaseSchema):
    """生产退料单明细基础schema"""
    picking_item_id: Optional[int] = Field(None, description="领料单明细ID")
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    return_quantity: float = Field(..., gt=0, description="退料数量")
    warehouse_id: int = Field(..., description="仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    status: str = Field("待退料", max_length=20, description="退料状态")
    return_time: Optional[datetime] = Field(None, description="实际退料时间")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    notes: Optional[str] = Field(None, description="备注")


class ProductionReturnItemCreate(ProductionReturnItemBase):
    """生产退料单明细创建schema"""
    pass


class ProductionReturnItemUpdate(ProductionReturnItemBase):
    """生产退料单明细更新schema"""
    pass


class ProductionReturnItemResponse(ProductionReturnItemBase):
    """生产退料单明细响应schema"""
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    return_id: int = Field(..., description="退料单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


class ProductionReturnWithItemsResponse(ProductionReturnResponse):
    """生产退料单详情响应（含明细）"""
    items: List[ProductionReturnItemResponse] = Field(default_factory=list, description="退料明细列表")


# === 入库创建预览（统一明细载入） ===

class InboundCreatePreviewLine(BaseSchema):
    """入库/退货创建 — 预览明细行"""
    sales_order_item_id: Optional[int] = Field(None, description="销售订单明细ID")
    sales_delivery_item_id: Optional[int] = Field(None, description="销售出库明细ID")
    purchase_order_item_id: Optional[int] = Field(None, description="采购订单明细ID")
    purchase_receipt_item_id: Optional[int] = Field(None, description="采购入库明细ID")
    picking_item_id: Optional[int] = Field(None, description="领料单明细ID")
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_model: Optional[str] = Field(None, max_length=200, description="物料型号")
    material_unit: str = Field(default="个", max_length=20, description="物料单位")
    source_doc_quantity: Optional[float] = Field(None, description="源单数量")
    source_received_quantity: Optional[float] = Field(None, description="已处理数量")
    source_pending_quantity: Optional[float] = Field(None, description="待处理数量")
    receipt_quantity: Optional[float] = Field(None, description="本次入库数量")
    return_quantity: Optional[float] = Field(None, description="本次退货/退料数量")
    unit_price: Optional[float] = Field(None, description="单价")
    batch_number: Optional[str] = Field(None, description="原出库/建议退货批号")
    outbound_batch_options: List[str] = Field(default_factory=list, description="可选出库批号")
    warehouse_id: Optional[int] = Field(None, description="建议仓库ID（如领料行原仓，退料默认可退回该仓）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="建议仓库名称")


class WorkOrderInboundPreviewResponse(BaseSchema):
    """生产入库 — 工单预览"""
    work_order_id: int = Field(..., description="工单ID")
    work_order_code: str = Field(..., description="工单编码")
    inbound_doc_kind: str = Field(..., description="finished_goods | semi_finished_goods")
    lines: List[InboundCreatePreviewLine] = Field(default_factory=list, description="预览明细")
    message: Optional[str] = Field(None, description="提示信息")


class FinishedGoodsBlankFromWorkOrdersRequest(BaseSchema):
    """空白成品入库 — 从多工单加载预览"""
    work_order_ids: List[int] = Field(..., min_length=1, description="工单 ID 列表")


class FinishedGoodsBlankFromWorkOrdersLine(BaseSchema):
    """空白成品入库 — 工单加载明细行"""
    work_order_id: int = Field(..., description="工单ID")
    work_order_code: str = Field(..., description="工单编码")
    work_order_quantity: float = Field(..., description="工单计划数量")
    received_quantity: float = Field(..., description="已缴库数量")
    receipt_quantity: float = Field(..., description="本次入库数量默认")
    material_id: int = Field(..., description="产品物料ID")
    material_code: str = Field(..., description="物料编码")
    material_name: str = Field(..., description="物料名称")
    material_spec: Optional[str] = Field(None, description="物料规格")
    material_model: Optional[str] = Field(None, description="物料型号")
    material_unit: str = Field(..., description="单位")


class FinishedGoodsBlankFromWorkOrdersResponse(BaseSchema):
    """空白成品入库 — 从工单加载预览响应"""
    items: List[FinishedGoodsBlankFromWorkOrdersLine] = Field(default_factory=list)
    message: Optional[str] = Field(None, description="提示信息")


class ProductionReturnPreviewPicking(BaseSchema):
    """生产退料 — 领料单预览"""
    picking_id: int = Field(..., description="领料单ID")
    picking_code: str = Field(..., description="领料单编码")
    status: str = Field(..., description="领料单状态")
    lines: List[InboundCreatePreviewLine] = Field(default_factory=list, description="可退料明细")


class ProductionReturnPreviewResponse(BaseSchema):
    """生产退料 — 工单预览"""
    work_order_id: int = Field(..., description="工单ID")
    work_order_code: str = Field(..., description="工单编码")
    pickings: List[ProductionReturnPreviewPicking] = Field(default_factory=list, description="可退料领料单")
    message: Optional[str] = Field(None, description="提示信息")


class SalesOrderReturnPreviewResponse(BaseSchema):
    """销售退货 — 订单预览"""
    sales_order_id: int = Field(..., description="销售订单ID")
    sales_order_code: str = Field(..., description="销售订单编码")
    lines: List[InboundCreatePreviewLine] = Field(default_factory=list, description="预览明细")
    message: Optional[str] = Field(None, description="提示信息")


class PurchaseReceiptReturnPreviewResponse(BaseSchema):
    """采购退货 — 入库单预览"""
    purchase_receipt_id: int = Field(..., description="采购入库单ID")
    purchase_receipt_code: str = Field(..., description="采购入库单编码")
    supplier_id: Optional[int] = Field(None, description="供应商ID")
    supplier_name: Optional[str] = Field(None, description="供应商名称")
    department_id: Optional[int] = Field(None, description="部门ID")
    department_name: Optional[str] = Field(None, max_length=100, description="部门名称")
    warehouse_id: Optional[int] = Field(None, description="入库仓库ID")
    warehouse_name: Optional[str] = Field(None, description="入库仓库名称")
    purchase_order_id: Optional[int] = Field(None, description="采购订单ID")
    purchase_order_code: Optional[str] = Field(None, description="采购订单编码")
    lines: List[InboundCreatePreviewLine] = Field(default_factory=list, description="预览明细")
    message: Optional[str] = Field(None, description="提示信息")


class SalesDeliveryReturnPreviewResponse(BaseSchema):
    """销售退货 — 出库单预览"""
    sales_delivery_id: int = Field(..., description="销售出库单ID")
    sales_delivery_code: str = Field(..., description="销售出库单编码")
    customer_id: Optional[int] = Field(None, description="客户ID")
    customer_name: Optional[str] = Field(None, description="客户名称")
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID")
    warehouse_name: Optional[str] = Field(None, description="出库仓库名称")
    sales_order_id: Optional[int] = Field(None, description="销售订单ID")
    sales_order_code: Optional[str] = Field(None, description="销售订单编码")
    lines: List[InboundCreatePreviewLine] = Field(default_factory=list, description="预览明细")
    message: Optional[str] = Field(None, description="提示信息")


class CustomerOutboundBatchOption(BaseSchema):
    """客户已出库可退批号选项"""
    batch_number: Optional[str] = Field(None, description="批号")
    sales_delivery_id: int = Field(..., description="销售出库单ID")
    sales_delivery_code: str = Field(..., description="销售出库单编码")
    sales_delivery_item_id: int = Field(..., description="销售出库明细ID")
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(default="", description="物料编码")
    material_name: str = Field(default="", description="物料名称")
    delivery_quantity: float = Field(..., description="出库数量")
    returned_quantity: float = Field(..., description="已退数量")
    returnable_quantity: float = Field(..., description="可退数量")


# === 成品入库单 ===

class FinishedGoodsReceiptBase(BaseSchema):
    """成品入库单基础schema"""
    receipt_code: Optional[str] = Field(None, max_length=50, description="入库单编码（可选，如果不提供则自动生成）")
    work_order_id: Optional[int] = Field(None, description="工单ID（空白建单可空；勿传0）")
    work_order_code: str = Field("", max_length=50, description="工单编码（手动创建时为空）")
    sales_order_id: Optional[int] = Field(None, description="销售订单ID")
    sales_order_code: Optional[str] = Field(None, max_length=50, description="销售订单编码")
    warehouse_id: int = Field(..., description="入库仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="入库仓库名称")
    receipt_time: Optional[datetime] = Field(None, description="实际入库时间")
    receiver_id: Optional[int] = Field(None, description="入库人ID")
    receiver_name: Optional[str] = Field(None, max_length=100, description="入库人姓名")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    status: str = Field("待入库", max_length=20, description="入库状态")
    total_quantity: float = Field(0, ge=0, description="总入库数量")
    notes: Optional[str] = Field(None, description="备注")


class FinishedGoodsReceiptCreate(FinishedGoodsReceiptBase):
    """成品入库单创建schema"""
    items: Optional[List["FinishedGoodsReceiptItemCreate"]] = Field(None, description="入库明细列表")


class FinishedGoodsReceiptUpdate(FinishedGoodsReceiptBase):
    """成品入库单更新schema（待入库可改表头与明细）"""
    receipt_code: Optional[str] = Field(None, max_length=50, description="入库单编码")
    warehouse_id: Optional[int] = Field(None, description="入库仓库ID")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="入库仓库名称")
    items: Optional[List["FinishedGoodsReceiptItemCreate"]] = Field(
        None, description="入库明细列表（传入时全量替换，仅待入库/草稿可改）"
    )


class FinishedGoodsReceiptResponse(FinishedGoodsReceiptBase):
    """成品入库单响应schema"""
    id: int = Field(..., description="入库单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    customer_id: Optional[int] = Field(None, description="客户ID（由关联销售订单解析）")
    customer_name: Optional[str] = Field(None, description="客户名称（由关联销售订单解析）")
    capabilities: Optional[InboundHubCapabilities] = Field(
        None, description="业务态 capabilities（入库 Hub，document_action_policy）",
    )
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycle/Stepper 展示）")
    total_items: Optional[int] = Field(None, description="入库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    inbound_doc_kind: Literal["finished_goods", "semi_finished_goods"] = Field(
        "finished_goods",
        description="生产入库单据形态（成品/半成品），与物理表一致时下推接口可能返回 semi 以兼容旧客户端",
    )
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )
    external_push_message: Optional[str] = Field(
        None, description="确认入库后外推失败原因（仅确认接口返回）",
    )
    external_withdraw_message: Optional[str] = Field(
        None, description="撤回入库时苍穹同步失败原因（本地已撤回时仍可能返回）",
    )
    kingdee_bill_no: Optional[str] = Field(None, description="外推金蝶单号（DocumentRelation）")

    class Config:
        from_attributes = True


class FinishedGoodsReceiptWithItemsResponse(FinishedGoodsReceiptResponse):
    """成品入库单详情响应（含明细）"""
    items: List["FinishedGoodsReceiptItemResponse"] = Field(default_factory=list, description="入库明细列表")


# === 成品入库单明细 ===

class FinishedGoodsReceiptItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """成品入库单明细基础schema"""
    work_order_id: Optional[int] = Field(None, description="来源工单ID（按行）")
    work_order_code: Optional[str] = Field(None, max_length=50, description="来源工单编码（按行）")
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_model: Optional[str] = Field(None, max_length=200, description="物料型号")
    partner_material_code: Optional[str] = Field(None, max_length=100, description="客户料号")
    partner_material_name: Optional[str] = Field(None, max_length=200, description="客户品名")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    receipt_quantity: float = Field(..., gt=0, description="入库数量")
    qualified_quantity: float = Field(..., ge=0, description="合格数量")
    unqualified_quantity: float = Field(..., ge=0, description="不合格数量")
    warehouse_id: Optional[int] = Field(None, description="行入库仓库ID（空白建单明细仓；缺省回落表头）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="行入库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    quality_status: str = Field("合格", max_length=20, description="质量状态")
    quality_inspection_id: Optional[int] = Field(None, description="质量检验单ID")
    status: str = Field("待入库", max_length=20, description="入库状态")
    receipt_time: Optional[datetime] = Field(None, description="实际入库时间")
    production_inbound_notice_item_id: Optional[int] = Field(
        None, description="生产入库通知明细ID"
    )
    notes: Optional[str] = Field(None, description="备注")


class FinishedGoodsReceiptItemCreate(FinishedGoodsReceiptItemBase):
    """成品入库单明细创建schema"""
    pass


class FinishedGoodsReceiptItemUpdate(FinishedGoodsReceiptItemBase):
    """成品入库单明细更新schema"""
    pass


class FinishedGoodsReceiptItemResponse(FinishedGoodsReceiptItemBase):
    """成品入库单明细响应schema"""
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    receipt_id: int = Field(..., description="入库单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


# === 半成品入库单（结构同成品入库单，单据类型独立） ===

class SemiFinishedGoodsReceiptBase(BaseSchema):
    """半成品入库单基础 schema"""
    receipt_code: Optional[str] = Field(None, max_length=50, description="入库单编码（可选，如果不提供则自动生成）")
    work_order_id: Optional[int] = Field(None, description="工单ID（空白建单可空；勿传0）")
    work_order_code: str = Field("", max_length=50, description="工单编码（手动创建时为空）")
    sales_order_id: Optional[int] = Field(None, description="销售订单ID")
    sales_order_code: Optional[str] = Field(None, max_length=50, description="销售订单编码")
    warehouse_id: int = Field(..., description="入库仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="入库仓库名称")
    receipt_time: Optional[datetime] = Field(None, description="实际入库时间")
    receiver_id: Optional[int] = Field(None, description="入库人ID")
    receiver_name: Optional[str] = Field(None, max_length=100, description="入库人姓名")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    status: str = Field("待入库", max_length=20, description="入库状态")
    total_quantity: float = Field(0, ge=0, description="总入库数量")
    notes: Optional[str] = Field(None, description="备注")


class SemiFinishedGoodsReceiptCreate(SemiFinishedGoodsReceiptBase):
    """半成品入库单创建 schema"""
    items: Optional[List["SemiFinishedGoodsReceiptItemCreate"]] = Field(None, description="入库明细列表")


class SemiFinishedGoodsReceiptUpdate(SemiFinishedGoodsReceiptBase):
    """半成品入库单更新 schema"""
    receipt_code: Optional[str] = Field(None, max_length=50, description="入库单编码")
    items: Optional[List["SemiFinishedGoodsReceiptItemCreate"]] = Field(
        None, description="入库明细列表（传入则全量替换，仅待入库/草稿可改）"
    )


class SemiFinishedGoodsReceiptResponse(SemiFinishedGoodsReceiptBase):
    """半成品入库单响应 schema"""
    id: int = Field(..., description="入库单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    customer_id: Optional[int] = Field(None, description="客户ID（由关联销售订单解析）")
    customer_name: Optional[str] = Field(None, description="客户名称（由关联销售订单解析）")
    capabilities: Optional[InboundHubCapabilities] = Field(
        None, description="业务态 capabilities（入库 Hub，document_action_policy）",
    )
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycle/Stepper 展示）")
    total_items: Optional[int] = Field(None, description="入库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    inbound_doc_kind: Literal["finished_goods", "semi_finished_goods"] = Field(
        "semi_finished_goods",
        description="固定为半成品入库单",
    )
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )

    class Config:
        from_attributes = True


class SemiFinishedGoodsReceiptWithItemsResponse(SemiFinishedGoodsReceiptResponse):
    """半成品入库单详情响应（含明细）"""
    items: List["SemiFinishedGoodsReceiptItemResponse"] = Field(default_factory=list, description="入库明细列表")


class SemiFinishedGoodsReceiptItemBase(BaseSchema):
    """半成品入库单明细基础 schema"""
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    receipt_quantity: float = Field(..., gt=0, description="入库数量")
    qualified_quantity: float = Field(..., ge=0, description="合格数量")
    unqualified_quantity: float = Field(..., ge=0, description="不合格数量")
    warehouse_id: Optional[int] = Field(None, description="行入库仓库ID（空白建单明细仓；缺省回落表头）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="行入库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    quality_status: str = Field("合格", max_length=20, description="质量状态")
    quality_inspection_id: Optional[int] = Field(None, description="质量检验单ID")
    status: str = Field("待入库", max_length=20, description="入库状态")
    receipt_time: Optional[datetime] = Field(None, description="实际入库时间")
    production_inbound_notice_item_id: Optional[int] = Field(
        None, description="生产入库通知明细ID"
    )
    notes: Optional[str] = Field(None, description="备注")


class SemiFinishedGoodsReceiptItemCreate(SemiFinishedGoodsReceiptItemBase):
    """半成品入库单明细创建 schema"""
    pass


class SemiFinishedGoodsReceiptItemUpdate(SemiFinishedGoodsReceiptItemBase):
    """半成品入库单明细更新 schema"""
    pass


class SemiFinishedGoodsReceiptItemResponse(SemiFinishedGoodsReceiptItemBase):
    """半成品入库单明细响应 schema"""
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    receipt_id: int = Field(..., description="入库单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


# === 销售出库单 ===

class SalesDeliveryBase(BaseSchema):
    """销售出库单基础schema"""
    delivery_code: Optional[str] = Field(None, max_length=50, description="出库单编码（可选，如果不提供则自动生成）")
    
    # 销售订单信息（MTO模式，MTS模式可为空）
    sales_order_id: Optional[int] = Field(None, description="销售订单ID（MTO模式）")
    sales_order_code: Optional[str] = Field(None, max_length=50, description="销售订单编码（MTO模式）")
    
    # 销售预测信息（MTS模式，MTO模式可为空）
    sales_forecast_id: Optional[int] = Field(None, description="销售预测ID（MTS模式）")
    sales_forecast_code: Optional[str] = Field(None, max_length=50, description="销售预测编码（MTS模式）")
    
    # 统一需求关联（销售出库与需求关联功能增强）
    demand_id: Optional[int] = Field(None, description="需求ID（关联统一需求表，MTS关联销售预测，MTO关联销售订单）")
    demand_code: Optional[str] = Field(None, max_length=50, description="需求编码")
    demand_type: Optional[str] = Field(None, max_length=20, description="需求类型（sales_forecast/sales_order）")
    
    customer_id: int = Field(..., description="客户ID")
    customer_name: str = Field(..., max_length=200, description="客户名称")
    customer_contact: Optional[str] = Field(None, max_length=100, description="客户联系人")
    customer_phone: Optional[str] = Field(None, max_length=50, description="客户电话")
    customer_order_no: Optional[str] = Field(None, max_length=100, description="客户订单号（来源销售订单）")
    revenue_recognition: Optional[str] = Field(
        None,
        max_length=32,
        description="立账策略（应收确认时点）",
    )
    warehouse_id: int = Field(..., description="出库仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="出库仓库名称")
    delivery_time: Optional[datetime] = Field(None, description="实际出库时间")
    deliverer_id: Optional[int] = Field(None, description="出库人ID")
    deliverer_name: Optional[str] = Field(None, max_length=100, description="出库人姓名")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    status: str = Field("待出库", max_length=20, description="出库状态")
    total_quantity: float = Field(0, ge=0, description="总出库数量")
    total_amount: Optional[float] = Field(None, ge=0, description="总金额（字段权限隐藏时为 null）")
    price_type: Optional[str] = Field(
        "tax_inclusive",
        max_length=20,
        description="价格类型：含税(tax_inclusive)/不含税(tax_exclusive)",
    )
    currency_code: Optional[str] = Field("CNY", max_length=20, description="币种代码")
    exchange_rate: Decimal = Field(default=Decimal("1"), gt=0, description="汇率（相对本位币）")
    payment_method_code: Optional[str] = Field(None, max_length=50, description="付款方式")
    payment_wire_percent: Optional[Decimal] = Field(None, ge=0, le=100, description="电汇比例（%）")
    payment_acceptance_percent: Optional[Decimal] = Field(None, ge=0, le=100, description="承兑比例（%）")
    shipping_method: Optional[str] = Field(None, max_length=50, description="发货方式")
    tracking_number: Optional[str] = Field(None, max_length=100, description="物流单号")
    shipping_address: Optional[str] = Field(None, description="收货地址")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")

    @field_validator("payment_method_code", mode="before")
    @classmethod
    def validate_payment_method_code(cls, v):
        from apps.master_data.config.partner_settlement_codes import coerce_partner_payment_method_code

        if v is None or (isinstance(v, str) and not str(v).strip()):
            return None
        coerced = coerce_partner_payment_method_code(v)
        if coerced is None:
            raise ValueError("无效的付款方式")
        return coerced

    @model_validator(mode="before")
    @classmethod
    def validate_payment_method_mix_fields(cls, data: Any) -> Any:
        from apps.master_data.config.payment_method_mix import apply_payment_method_mix_to_mapping

        return apply_payment_method_mix_to_mapping(data)


class SalesDeliveryCreate(SalesDeliveryBase):
    """销售出库单创建schema"""
    items: Optional[List["SalesDeliveryItemCreate"]] = Field(None, description="出库明细列表")


class SalesDeliveryItemEditLine(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """销售出库单明细编辑行（确认出库前）"""
    id: int = Field(..., description="明细ID")
    delivery_quantity: Optional[float] = Field(None, gt=0, description="出库数量")
    unit_price: Optional[float] = Field(None, ge=0, description="单价")
    tax_rate: Optional[float] = Field(None, ge=0, le=100, description="税率（%）")
    warehouse_id: Optional[int] = Field(None, description="行出库仓库ID（对齐金蝶分录）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="行出库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号（单批时使用；多批请用 batch_allocations）")
    batch_allocations: Optional[List[OutboundConfirmationBatchAllocation]] = Field(
        None,
        description="多批号分摊；保存时按批拆明细",
    )
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    notes: Optional[str] = Field(None, description="明细备注")


class SalesDeliveryUpdate(BaseSchema):
    """销售出库单更新（确认出库前可改表头/明细）"""
    delivery_code: Optional[str] = Field(None, max_length=50, description="出库单编码")
    customer_id: Optional[int] = Field(None, description="客户ID")
    customer_name: Optional[str] = Field(None, max_length=200, description="客户名称")
    customer_contact: Optional[str] = Field(None, max_length=100, description="客户联系人")
    customer_phone: Optional[str] = Field(None, max_length=50, description="客户电话")
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="出库仓库名称")
    delivery_time: Optional[datetime] = Field(None, description="实际出库时间")
    deliverer_id: Optional[int] = Field(None, description="出库人ID")
    deliverer_name: Optional[str] = Field(None, max_length=100, description="出库人姓名")
    shipping_method: Optional[str] = Field(None, max_length=50, description="发货方式")
    tracking_number: Optional[str] = Field(None, max_length=100, description="物流单号")
    shipping_address: Optional[str] = Field(None, description="收货地址")
    payment_method_code: Optional[str] = Field(None, max_length=50, description="付款方式")
    payment_wire_percent: Optional[Decimal] = Field(None, ge=0, le=100, description="电汇比例（%）")
    payment_acceptance_percent: Optional[Decimal] = Field(None, ge=0, le=100, description="承兑比例（%）")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")
    price_type: Optional[str] = Field(None, max_length=20, description="价格类型")
    items: Optional[List[SalesDeliveryItemEditLine]] = Field(None, description="明细编辑行")

    @field_validator("payment_method_code", mode="before")
    @classmethod
    def validate_payment_method_code(cls, v):
        from apps.master_data.config.partner_settlement_codes import coerce_partner_payment_method_code

        if v is None or (isinstance(v, str) and not str(v).strip()):
            return None
        coerced = coerce_partner_payment_method_code(v)
        if coerced is None:
            raise ValueError("无效的付款方式")
        return coerced

    @model_validator(mode="before")
    @classmethod
    def validate_payment_method_mix_fields(cls, data: Any) -> Any:
        from apps.master_data.config.payment_method_mix import apply_payment_method_mix_to_mapping

        return apply_payment_method_mix_to_mapping(data, skip_when_all_missing=True)


class SalesDeliveryResponse(SalesDeliveryBase):
    """销售出库单响应schema"""
    customer_name: Optional[str] = Field(
        None, max_length=200, description="客户名称（字段权限隐藏客商时为 null）",
    )
    id: int = Field(..., description="出库单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[OutboundHubCapabilities] = Field(
        None, description="业务态 capabilities（出库 Hub，document_action_policy）",
    )
    total_items: Optional[int] = Field(None, description="出库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )
    external_push_message: Optional[str] = Field(
        None, description="确认出库后外推失败原因（仅确认接口返回）",
    )
    external_withdraw_message: Optional[str] = Field(
        None, description="撤回出库时苍穹同步失败原因（本地已撤回时仍可能返回）",
    )
    kingdee_bill_no: Optional[str] = Field(None, description="外推金蝶单号（DocumentRelation）")

    class Config:
        from_attributes = True


class SalesDeliveryWithItemsResponse(SalesDeliveryResponse):
    """销售出库单详情响应（含明细）"""
    items: List["SalesDeliveryItemResponse"] = Field(default_factory=list, description="出库明细列表")


# === 销售出库单明细 ===

class SalesDeliveryItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """销售出库单明细基础schema"""
    sales_order_item_id: Optional[int] = Field(None, description="销售订单明细ID")
    shipment_notice_item_id: Optional[int] = Field(None, description="发货通知明细ID")
    customer_order_no: Optional[str] = Field(None, max_length=100, description="客户订单号（来源销售订单）")
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    delivery_quantity: float = Field(..., gt=0, description="出库数量")
    unit_price: float = Field(..., ge=0, description="单价")
    tax_rate: float = Field(..., ge=0, le=100, description="税率（%，必填）")
    total_amount: float = Field(..., ge=0, description="金额")
    is_gift: bool = Field(False, description="是否赠品")
    gift_ref_unit_price: Optional[float] = Field(None, ge=0, description="赠品参考单价")
    warehouse_id: Optional[int] = Field(None, description="行出库仓库ID（可与表头不同；对齐金蝶分录）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="行出库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    
    # 批次信息（批号和序列号选择功能增强）
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    
    # 序列号信息（批号和序列号选择功能增强）
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表（存储多个序列号）")
    
    # 需求关联（销售出库与需求关联功能增强）
    demand_id: Optional[int] = Field(None, description="需求ID（关联统一需求表）")
    demand_item_id: Optional[int] = Field(None, description="需求明细ID")
    
    status: str = Field("待出库", max_length=20, description="出库状态")
    delivery_time: Optional[datetime] = Field(None, description="实际出库时间")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="行附件列表")


class SalesDeliveryItemCreate(SalesDeliveryItemBase):
    """销售出库单明细创建schema"""
    pass


class SalesDeliveryItemUpdate(SalesDeliveryItemBase):
    """销售出库单明细更新schema"""
    pass


class SalesDeliveryItemResponse(SalesDeliveryItemBase):
    """销售出库单明细响应schema"""
    unit_price: Optional[float] = Field(None, ge=0, description="单价（字段权限隐藏时为 null）")
    total_amount: Optional[float] = Field(None, ge=0, description="金额（字段权限隐藏时为 null）")
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    delivery_id: int = Field(..., description="出库单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


class SalesDeliveryConfirmItemBatch(BaseSchema):
    """确认销售出库时单行批号提交"""

    item_id: int = Field(..., description="销售出库明细 ID（sales_delivery_items.id）")
    batch_no: str = Field(default="", max_length=50, description="出库批号（批号管理物料必填）")


class SalesDeliveryConfirmRequest(BaseSchema):
    """确认销售出库请求体（可选，用于提交各行批号/库位/序列号或出库确认通用字段）"""

    item_batches: Optional[List[SalesDeliveryConfirmItemBatch]] = Field(
        default=None,
        description="各行批号；传入时须覆盖本单所有「出库数量>0」的明细行 id",
    )
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID（若提供则覆盖表头未指定者）")
    warehouse_name: Optional[str] = Field(None, description="出库仓库名称")
    delivery_time: Optional[datetime] = Field(None, description="出库时间/制单日期")
    deliverer_id: Optional[int] = Field(None, description="出库人用户ID（确认时可二次选择）")
    deliverer_name: Optional[str] = Field(None, max_length=100, description="出库人姓名")
    notes: Optional[str] = Field(None, description="确认备注")
    items: Optional[List["OutboundConfirmationItem"]] = Field(
        None,
        description="明细更新（可选，用于补全库位/批号/序列号等）",
    )


# === 采购入库单 ===

class PurchaseReceiptBase(BaseSchema):
    """采购入库单基础schema"""
    receipt_code: Optional[str] = Field(None, max_length=50, description="入库单编码（可选，不提供则自动生成）")
    purchase_order_id: Optional[int] = Field(None, description="采购订单ID（空白建单可空；勿传0）")
    purchase_order_code: str = Field("", max_length=50, description="采购订单编码（手动创建时为空）")
    order_type: str = Field("标准采购", max_length=20, description="采购类型（标准采购/资产采购）")
    supplier_id: int = Field(0, description="供应商ID（无供应商时为0）")
    supplier_name: str = Field("", max_length=200, description="供应商名称（无供应商时为空）")
    payable_recognition: Optional[str] = Field(
        None,
        max_length=32,
        description="立账策略（应付确认时点）",
    )
    buyer_id: Optional[int] = Field(None, description="采购员用户ID")
    buyer_name: Optional[str] = Field(None, max_length=100, description="采购员姓名")
    buyer_operator_number: Optional[str] = Field(
        None,
        max_length=64,
        description="金蝶供应链业务员工号",
    )
    department_id: Optional[int] = Field(None, description="部门ID")
    department_name: Optional[str] = Field(None, max_length=100, description="部门名称")
    pay_mode: Optional[str] = Field(
        None,
        max_length=32,
        description="付款方式（客商码 cash/bank_transfer/…；外推映射金蝶 CREDIT/CASH）",
    )
    advance_payee_id: Optional[int] = Field(None, description="员工垫付领款人ID")
    advance_payee_name: Optional[str] = Field(None, max_length=100, description="员工垫付领款人姓名")
    org_number: Optional[str] = Field(None, max_length=64, description="库存组织编码")
    bizorg_number: Optional[str] = Field(None, max_length=64, description="采购组织编码")
    billtype_number: Optional[str] = Field(None, max_length=64, description="单据类型编码")
    biztype_number: Optional[str] = Field("110", max_length=64, description="业务类型编码（默认 110）")
    invscheme_number: Optional[str] = Field(
        "110", max_length=64, description="库存事务编码（默认 110）"
    )
    tax_rate: Optional[float] = Field(None, ge=0, description="税率（百分比）")
    currency: Optional[str] = Field("CNY", max_length=10, description="币别")
    warehouse_id: Optional[int] = Field(None, description="入库仓库ID（服务采购可空）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="入库仓库名称（服务采购可空）")
    receipt_time: Optional[datetime] = Field(None, description="实际入库时间")
    receiver_id: Optional[int] = Field(None, description="入库人/验收人ID")
    receiver_name: Optional[str] = Field(None, max_length=100, description="入库人/验收人姓名")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("草稿", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    status: str = Field("待入库", max_length=20, description="入库状态")
    total_quantity: float = Field(0, ge=0, description="总入库数量")
    total_amount: Optional[float] = Field(None, ge=0, description="未税合计（字段权限隐藏时为 null）")
    tax_amount: Optional[float] = Field(None, ge=0, description="税额（字段权限隐藏时为 null）")
    net_amount: Optional[float] = Field(None, ge=0, description="价税合计（字段权限隐藏时为 null）")
    delivery_note: Optional[str] = Field(None, max_length=100, description="送货单号")
    invoice_number: Optional[str] = Field(None, max_length=100, description="发票号")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")

    @field_validator("pay_mode", mode="before")
    @classmethod
    def validate_pay_mode(cls, v):
        from apps.master_data.config.partner_settlement_codes import normalize_purchase_receipt_pay_mode

        if v is None or (isinstance(v, str) and not str(v).strip()):
            return None
        normalized = normalize_purchase_receipt_pay_mode(v)
        if normalized is None:
            raise ValueError("无效的付款方式")
        return normalized

    @model_validator(mode="before")
    @classmethod
    def validate_pay_mode_advance_payee(cls, data: Any) -> Any:
        from apps.master_data.config.partner_payment_advance import (
            apply_partner_payment_advance_payee_to_mapping,
        )

        return apply_partner_payment_advance_payee_to_mapping(data, method_key="pay_mode")


# === 采购入库单明细 ===

class PurchaseReceiptItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """采购入库单明细基础schema"""
    purchase_order_item_id: Optional[int] = Field(None, description="采购订单明细ID（空白建单可空；勿传0）")
    receipt_notice_item_id: Optional[int] = Field(None, description="收货通知明细ID")
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_model: Optional[str] = Field(None, max_length=200, description="物料型号")
    partner_material_code: Optional[str] = Field(None, max_length=100, description="供应商料号")
    partner_material_name: Optional[str] = Field(None, max_length=200, description="供应商品名")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    receipt_quantity: float = Field(..., gt=0, description="入库数量")
    unit_price: float = Field(..., ge=0, description="单价")
    display_unit_price: Optional[float] = Field(
        None,
        ge=0,
        description="录入单价（表单展示口径，保存时写入；详情只读直接展示）",
    )
    total_amount: float = Field(..., ge=0, description="金额")
    tax_amount: Optional[float] = Field(None, ge=0, description="行税额（rollup 写回）")
    net_amount: Optional[float] = Field(None, ge=0, description="行价税合计（rollup 写回）")
    tax_rate: float = Field(..., ge=0, le=100, description="行税率（百分比，必填）")
    qualified_quantity: float = Field(..., ge=0, description="合格数量")
    unqualified_quantity: float = Field(..., ge=0, description="不合格数量")
    quality_status: str = Field("合格", max_length=20, description="质量状态")
    warehouse_id: Optional[int] = Field(None, description="行入库仓库ID（可与表头不同）")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="行入库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    manufacturing_date: Optional[datetime] = Field(None, description="生产日期")
    status: str = Field("待入库", max_length=20, description="入库状态")
    receipt_time: Optional[datetime] = Field(None, description="实际入库时间")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="行附件列表")


class PurchaseReceiptItemCreate(PurchaseReceiptItemBase):
    """采购入库单明细创建 schema（编码/名称/金额可由服务端按 material_id 补全）"""
    material_code: Optional[str] = Field(None, max_length=50, description="物料编码")
    material_name: Optional[str] = Field(None, max_length=200, description="物料名称")
    total_amount: Optional[float] = Field(None, ge=0, description="金额")


class PurchaseReceiptItemUpdate(PurchaseReceiptItemBase):
    """采购入库单明细更新schema"""
    pass


class PurchaseReceiptItemResponse(PurchaseReceiptItemBase):
    """采购入库单明细响应schema"""
    unit_price: Optional[float] = Field(None, ge=0, description="单价（字段权限隐藏时为 null）")
    total_amount: Optional[float] = Field(None, ge=0, description="金额（字段权限隐藏时为 null）")
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    receipt_id: int = Field(..., description="入库单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    settlement_excl: Optional[float] = Field(
        None, description="行未税（与财务 rollup / PO 比例分摊同源，详情展示真源）"
    )
    settlement_tax: Optional[float] = Field(None, description="行税额（rollup 同源）")
    settlement_gross: Optional[float] = Field(None, description="行价税合计（rollup 同源）")

    class Config:
        from_attributes = True


# === 采购入库单（主表，需要在明细之后定义） ===

class PurchaseReceiptCreate(PurchaseReceiptBase):
    """采购入库单创建schema"""
    items: Optional[List[PurchaseReceiptItemCreate]] = Field(default_factory=list, description="入库单明细列表")


class PurchaseReceiptUpdate(PurchaseReceiptBase):
    """采购入库单更新schema"""
    receipt_code: Optional[str] = Field(None, max_length=50, description="入库单编码")
    items: Optional[List[PurchaseReceiptItemUpdate]] = Field(
        None, description="入库单明细列表（传入则全量替换）"
    )


class PurchaseReceiptFinanceOutcome(BaseSchema):
    """采购入库确认后的应付立账结果。"""

    payable_recognition: str = Field(..., description="入库单立账策略")
    auto_payable_skipped: bool = Field(False, description="是否未在确认入库时自动生成应付")
    auto_payable_skip_reason: Optional[str] = Field(None, description="未自动立应付的原因")
    auto_payable_id: Optional[int] = Field(None, description="自动生成的应付单 ID")


class PurchaseReceiptResponse(PurchaseReceiptBase):
    """采购入库单响应schema"""
    supplier_name: Optional[str] = Field(
        None, max_length=200, description="供应商名称（字段权限隐藏客商时为 null）",
    )
    id: int = Field(..., description="入库单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[InboundHubCapabilities] = Field(
        None, description="业务态 capabilities（入库 Hub，document_action_policy）",
    )
    total_items: Optional[int] = Field(None, description="入库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )
    finance_outcome: Optional[PurchaseReceiptFinanceOutcome] = Field(
        None, description="确认入库时的应付立账结果（仅确认接口返回）",
    )
    external_push_message: Optional[str] = Field(
        None, description="确认入库后外推失败原因（仅确认接口返回）",
    )
    external_withdraw_message: Optional[str] = Field(
        None, description="撤回入库时苍穹同步失败原因（本地已撤回时仍可能返回）",
    )
    settlement_gross: Optional[float] = Field(
        None,
        description="价税合计（按明细与来源采购订单行 total_price 比例重算，列表/详情展示真源）",
    )
    kingdee_bill_no: Optional[str] = Field(None, description="外推金蝶单号（DocumentRelation）")

    class Config:
        from_attributes = True


class PurchaseReceiptWithItemsResponse(PurchaseReceiptResponse):
    """采购入库单详情响应（含明细）"""
    items: List[PurchaseReceiptItemResponse] = Field(default_factory=list, description="入库明细列表")


# === 销售退货单 ===

class SalesReturnBase(BaseSchema):
    """销售退货单基础schema"""
    return_code: Optional[str] = Field(None, max_length=50, description="退货单编码（可选，如果不提供则自动生成）")
    
    # 销售出库单信息（关联原出库单）
    sales_delivery_id: Optional[int] = Field(None, description="销售出库单ID")
    sales_delivery_code: Optional[str] = Field(None, max_length=50, description="销售出库单编码")
    
    # 销售订单信息（用于追溯）
    sales_order_id: Optional[int] = Field(None, description="销售订单ID")
    sales_order_code: Optional[str] = Field(None, max_length=50, description="销售订单编码")
    
    customer_id: int = Field(..., description="客户ID")
    customer_name: str = Field(..., max_length=200, description="客户名称")
    revenue_recognition: Optional[str] = Field(
        None,
        max_length=32,
        description="立账策略（应收确认时点）",
    )
    warehouse_id: int = Field(..., description="退货入库仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="退货入库仓库名称")
    return_time: Optional[datetime] = Field(None, description="实际退货时间")
    returner_id: Optional[int] = Field(None, description="退货人ID")
    returner_name: Optional[str] = Field(None, max_length=100, description="退货人姓名")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("草稿", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    
    # 退货原因
    return_reason: Optional[str] = Field(None, max_length=200, description="退货原因")
    return_type: str = Field("质量问题", max_length=20, description="退货类型（质量问题/客户取消/其他）")
    
    status: str = Field("待退货", max_length=20, description="退货状态")
    total_quantity: float = Field(0, ge=0, description="总退货数量")
    total_amount: Optional[float] = Field(None, ge=0, description="总金额（字段权限隐藏时为 null）")
    currency_code: Optional[str] = Field("CNY", max_length=20, description="币种代码")
    exchange_rate: Decimal = Field(default=Decimal("1"), gt=0, description="汇率（相对本位币）")
    shipping_method: Optional[str] = Field(None, max_length=50, description="退货方式")
    tracking_number: Optional[str] = Field(None, max_length=100, description="物流单号")
    shipping_address: Optional[str] = Field(None, description="退货地址")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")


class SalesReturnCreate(SalesReturnBase):
    """销售退货单创建schema"""
    items: Optional[List["SalesReturnItemCreate"]] = Field(None, description="退货明细列表")


class SalesReturnUpdate(SalesReturnBase):
    """销售退货单更新schema"""
    return_code: Optional[str] = Field(None, max_length=50, description="退货单编码")
    items: Optional[List["SalesReturnItemCreate"]] = Field(
        None, description="退货明细（传入则先删后插，全量替换）"
    )


class SalesReturnResponse(SalesReturnBase):
    """销售退货单响应schema"""
    customer_name: Optional[str] = Field(
        None, max_length=200, description="客户名称（字段权限隐藏客商时为 null）",
    )
    id: int = Field(..., description="退货单ID")
    tenant_id: int = Field(..., description="租户ID")
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[SalesReturnCapabilities] = Field(
        None,
        description="业务态动作 capabilities（不含 RBAC，与 service 门禁一致）",
    )
    total_items: Optional[int] = Field(None, description="退货品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    items: Optional[List["SalesReturnItemResponse"]] = Field(None, description="退货明细列表")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")

    class Config:
        from_attributes = True


class SalesReturnListPaginatedResponse(BaseSchema):
    """销售退货单分页列表"""
    data: List[SalesReturnResponse]
    total: int
    success: bool = True


# === 销售退货单明细 ===

class SalesReturnItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """销售退货单明细基础schema"""
    # 关联原销售出库单明细 / 销售订单行
    sales_delivery_item_id: Optional[int] = Field(None, description="销售出库单明细ID")
    sales_order_item_id: Optional[int] = Field(None, description="销售订单明细ID")
    
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_model: Optional[str] = Field(None, max_length=200, description="物料型号")
    partner_material_code: Optional[str] = Field(None, max_length=100, description="客户料号")
    partner_material_name: Optional[str] = Field(None, max_length=200, description="客户品名")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    return_quantity: float = Field(..., gt=0, description="退货数量")
    unit_price: float = Field(..., ge=0, description="单价")
    total_amount: float = Field(..., ge=0, description="金额")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    
    # 批次信息（批号和序列号选择功能增强）
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    
    # 序列号信息（批号和序列号选择功能增强）
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表（存储多个序列号）")
    
    status: str = Field("待退货", max_length=20, description="退货状态")
    return_time: Optional[datetime] = Field(None, description="实际退货时间")
    notes: Optional[str] = Field(None, description="备注")


class SalesReturnItemCreate(SalesReturnItemBase):
    """销售退货单明细创建schema"""
    pass


class SalesReturnItemUpdate(SalesReturnItemBase):
    """销售退货单明细更新schema"""
    pass


class SalesReturnItemResponse(SalesReturnItemBase):
    """销售退货单明细响应schema"""
    unit_price: Optional[float] = Field(None, ge=0, description="单价（字段权限隐藏时为 null）")
    total_amount: Optional[float] = Field(None, ge=0, description="金额（字段权限隐藏时为 null）")
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    return_id: int = Field(..., description="退货单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


# === 采购退货单 ===

class PurchaseReturnBase(BaseSchema):
    """采购退货单基础schema"""
    return_code: Optional[str] = Field(None, max_length=50, description="退货单编码（可选，如果不提供则自动生成）")
    
    # 采购入库单信息（关联原入库单）
    purchase_receipt_id: Optional[int] = Field(None, description="采购入库单ID")
    purchase_receipt_code: Optional[str] = Field(None, max_length=50, description="采购入库单编码")
    
    # 采购订单信息（用于追溯）
    purchase_order_id: Optional[int] = Field(None, description="采购订单ID")
    purchase_order_code: Optional[str] = Field(None, max_length=50, description="采购订单编码")
    
    supplier_id: int = Field(..., description="供应商ID")
    supplier_name: str = Field(..., max_length=200, description="供应商名称")
    payable_recognition: Optional[str] = Field(
        None,
        max_length=32,
        description="立账策略（应付确认时点）",
    )
    warehouse_id: int = Field(..., description="退货出库仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="退货出库仓库名称")
    return_time: Optional[datetime] = Field(None, description="实际退货时间")
    returner_id: Optional[int] = Field(None, description="退货人ID")
    returner_name: Optional[str] = Field(None, max_length=100, description="退货人姓名")
    department_id: Optional[int] = Field(None, description="部门ID")
    department_name: Optional[str] = Field(None, max_length=100, description="部门名称")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("草稿", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    
    # 退货原因
    return_reason: Optional[str] = Field(None, max_length=200, description="退货原因")
    return_type: str = Field("质量问题", max_length=20, description="退货类型（质量问题/供应商取消/其他）")
    replenish: bool = Field(
        False,
        description="是否补货（是则采购订单可再次下推采购入库）",
    )

    status: str = Field("待退货", max_length=20, description="退货状态")
    total_quantity: float = Field(0, ge=0, description="总退货数量")
    total_amount: Optional[float] = Field(None, ge=0, description="总金额（字段权限隐藏时为 null）")
    shipping_method: Optional[str] = Field(None, max_length=50, description="退货方式")
    tracking_number: Optional[str] = Field(None, max_length=100, description="物流单号")
    shipping_address: Optional[str] = Field(None, description="退货地址")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")


class PurchaseReturnCreate(PurchaseReturnBase):
    """采购退货单创建schema"""
    items: Optional[List["PurchaseReturnItemCreate"]] = Field(None, description="退货明细列表")


class PurchaseReturnUpdate(PurchaseReturnBase):
    """采购退货单更新schema"""
    return_code: Optional[str] = Field(None, max_length=50, description="退货单编码")
    items: Optional[List["PurchaseReturnItemCreate"]] = Field(None, description="退货明细列表")


class PurchaseReturnFinanceBlueOffset(BaseSchema):
    """采购退货冲减的蓝字应付行。"""

    payable_id: int = Field(..., description="蓝字应付ID")
    payable_code: str = Field(..., description="蓝字应付单号")
    offset_amount: float = Field(..., ge=0, description="本次冲减金额")


class PurchaseReturnFinanceOutcome(BaseSchema):
    """采购退货确认后的应付冲减与付款退款提示。"""

    return_amount: float = Field(0, ge=0, description="退货金额")
    blue_offset_total: float = Field(0, ge=0, description="已冲减蓝字应付合计")
    refund_remainder: float = Field(0, ge=0, description="超出未结、须走付款退款的金额")
    needs_payment_refund: bool = Field(False, description="是否建议发起付款退款")
    no_blue_payable: bool = Field(False, description="未关联到可冲减的蓝字应付")
    red_payable_id: Optional[int] = Field(None, description="红字冲减应付ID")
    red_payable_code: Optional[str] = Field(None, description="红字冲减应付单号")
    red_payable_amount: Optional[float] = Field(
        None, description="红字应付金额（负数为贷方冲减）"
    )
    auto_payable_skipped: bool = Field(
        False, description="确认退货时是否因立账策略未自动生成红字应付"
    )
    auto_payable_skip_reason: Optional[str] = Field(
        None, description="未自动立红字应付的原因说明"
    )
    settlement_codes: List[str] = Field(default_factory=list, description="抵减核销单号")
    blue_offsets: List[PurchaseReturnFinanceBlueOffset] = Field(
        default_factory=list,
        description="按蓝字应付拆分的冲减明细",
    )


class PurchaseReturnResponse(PurchaseReturnBase):
    """采购退货单响应schema"""
    supplier_name: Optional[str] = Field(
        None, max_length=200, description="供应商名称（字段权限隐藏客商时为 null）",
    )
    id: int = Field(..., description="退货单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    capabilities: Optional[PurchaseReturnCapabilities] = Field(
        None,
        description="业务态动作 capabilities（不含 RBAC，与 service 门禁一致）",
    )
    items: Optional[List["PurchaseReturnItemResponse"]] = Field(
        default_factory=list,
        description="退货明细（详情接口始终返回；列表仅 include_items 时填充）",
    )
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycle/Stepper 展示）")
    finance_outcome: Optional[PurchaseReturnFinanceOutcome] = Field(
        None,
        description="已退货单的应付冲减结果（仅详情/确认后返回）",
    )

    class Config:
        from_attributes = True


class PurchaseReturnListPaginatedResponse(BaseSchema):
    """采购退货单分页列表"""
    data: List[PurchaseReturnResponse]
    total: int
    success: bool = True


# === 采购退货单明细 ===

class PurchaseReturnItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """采购退货单明细基础schema"""
    # 关联原采购入库单明细 / 采购订单行
    purchase_receipt_item_id: Optional[int] = Field(None, description="采购入库单明细ID")
    purchase_order_item_id: Optional[int] = Field(None, description="采购订单明细ID")
    
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    return_quantity: float = Field(..., gt=0, description="退货数量")
    unit_price: float = Field(..., ge=0, description="单价")
    total_amount: float = Field(..., ge=0, description="金额")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    
    # 批次信息（批号和序列号选择功能增强）
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    
    # 序列号信息（批号和序列号选择功能增强）
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表（存储多个序列号）")
    
    status: str = Field("待退货", max_length=20, description="退货状态")
    return_time: Optional[datetime] = Field(None, description="实际退货时间")
    notes: Optional[str] = Field(None, description="备注")


class PurchaseReturnItemCreate(PurchaseReturnItemBase):
    """采购退货单明细创建schema"""
    pass


class PurchaseReturnItemUpdate(PurchaseReturnItemBase):
    """采购退货单明细更新schema"""
    pass


class PurchaseReturnItemResponse(PurchaseReturnItemBase):
    """采购退货单明细响应schema"""
    unit_price: Optional[float] = Field(None, ge=0, description="单价（字段权限隐藏时为 null）")
    total_amount: Optional[float] = Field(None, ge=0, description="金额（字段权限隐藏时为 null）")
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    return_id: int = Field(..., description="退货单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


# === 其他入库单 ===

def normalize_other_inbound_reason_type(value: str) -> str:
    """归一化其他入库原因：字典「调拨入库」等与历史值对齐为「调拨」。"""
    normalized = (value or "").strip()
    if not normalized:
        raise ValueError("原因类型不能为空")
    if normalized == "调拨入库":
        return "调拨"
    return normalized


class OtherInboundBase(BaseSchema):
    """其他入库单基础schema"""
    inbound_code: Optional[str] = Field(None, max_length=50, description="入库单编码（可选，不提供则自动生成）")
    reason_type: str = Field(
        ...,
        min_length=1,
        max_length=20,
        description="原因类型（数据字典 INBOUND_REASON_TYPE，可扩展）",
    )
    reason_desc: Optional[str] = Field(None, description="原因说明")
    warehouse_id: int = Field(..., description="入库仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="入库仓库名称")
    receipt_time: Optional[datetime] = Field(None, description="实际入库时间")
    receiver_id: Optional[int] = Field(None, description="入库人ID")
    receiver_name: Optional[str] = Field(None, max_length=100, description="入库人姓名")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    status: str = Field("待入库", max_length=20, description="入库状态")
    total_quantity: float = Field(0, ge=0, description="总入库数量")
    total_amount: Optional[float] = Field(None, ge=0, description="总金额（字段权限隐藏时为 null）")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")

    @field_validator("reason_type", mode="before")
    @classmethod
    def _normalize_reason_type(cls, value: object) -> object:
        if isinstance(value, str):
            return normalize_other_inbound_reason_type(value)
        return value

class OtherInboundCreate(OtherInboundBase):
    """其他入库单创建schema"""
    items: Optional[List["OtherInboundItemCreate"]] = Field(None, description="入库明细列表")


class OtherInboundUpdate(OtherInboundBase):
    """其他入库单更新schema"""
    inbound_code: Optional[str] = Field(None, max_length=50, description="入库单编码")
    items: Optional[List["OtherInboundItemCreate"]] = Field(
        None, description="入库明细列表（传入时全量替换，仅待入库可改）"
    )


class OtherInboundResponse(OtherInboundBase):
    """其他入库单响应schema"""
    id: int = Field(..., description="入库单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[InboundHubCapabilities] = Field(
        None, description="业务态 capabilities（入库 Hub，document_action_policy）",
    )
    total_items: Optional[int] = Field(None, description="入库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )
    external_withdraw_message: Optional[str] = Field(
        None, description="撤回入库时苍穹同步失败原因（本地已撤回时仍可能返回）",
    )
    kingdee_bill_no: Optional[str] = Field(None, description="外推金蝶单号（DocumentRelation）")

    class Config:
        from_attributes = True


class OtherInboundListResponse(OtherInboundResponse):
    """其他入库单列表响应schema（简化版）"""
    pass


# === 其他入库单明细 ===

class OtherInboundItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """其他入库单明细基础schema"""
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    inbound_quantity: float = Field(..., gt=0, description="入库数量")
    unit_price: float = Field(0, ge=0, description="单价")
    total_amount: float = Field(0, ge=0, description="金额")
    warehouse_id: Optional[int] = Field(None, description="行入库仓库ID")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="行入库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    status: str = Field("待入库", max_length=20, description="入库状态")
    receipt_time: Optional[datetime] = Field(None, description="实际入库时间")
    notes: Optional[str] = Field(None, description="备注")


class OtherInboundItemCreate(OtherInboundItemBase):
    """其他入库单明细创建 schema（编码/名称可由服务端按 material_id 补全；单价选填不自动带价）"""
    material_code: Optional[str] = Field(None, max_length=50, description="物料编码")
    material_name: Optional[str] = Field(None, max_length=200, description="物料名称")
    total_amount: Optional[float] = Field(None, ge=0, description="金额")
    unit_price: Optional[float] = Field(None, ge=0, description="单价（选填）")
    warehouse_id: int = Field(..., description="行入库仓库ID")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="行入库仓库名称")


class OtherInboundItemUpdate(OtherInboundItemBase):
    """其他入库单明细更新schema"""
    pass


class OtherInboundItemResponse(LedgerDualQuantityReadMixin, OtherInboundItemBase):
    """其他入库单明细响应schema（含与库存一致的 primary_*/secondary_*）"""
    unit_price: Optional[float] = Field(None, ge=0, description="单价（字段权限隐藏时为 null）")
    total_amount: Optional[float] = Field(None, ge=0, description="金额（字段权限隐藏时为 null）")
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    inbound_id: int = Field(..., description="入库单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


class OtherInboundWithItemsResponse(OtherInboundResponse):
    """其他入库单详情响应（含明细）"""
    items: List[OtherInboundItemResponse] = Field(default_factory=list, description="入库明细列表")


# === 其他出库单 ===

class OtherOutboundBase(BaseSchema):
    """其他出库单基础schema"""
    outbound_code: Optional[str] = Field(None, max_length=50, description="出库单编码（可选，不提供则自动生成）")
    outbound_type: Optional[str] = Field(
        "物料出库",
        max_length=20,
        description="出库类型（物料出库/资产出库）",
    )
    reason_type: str = Field(
        ...,
        min_length=1,
        max_length=20,
        description="原因类型（数据字典 OUTBOUND_REASON_TYPE，可扩展）",
    )
    reason_desc: Optional[str] = Field(None, description="原因说明")
    warehouse_id: int = Field(..., description="出库仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="出库仓库名称")
    delivery_time: Optional[datetime] = Field(None, description="实际出库时间")
    deliverer_id: Optional[int] = Field(None, description="出库人ID")
    deliverer_name: Optional[str] = Field(None, max_length=100, description="出库人姓名")
    pick_department_id: Optional[int] = Field(None, description="领用部门ID")
    pick_department_code: Optional[str] = Field(None, max_length=64, description="领用部门编码")
    pick_department_name: Optional[str] = Field(None, max_length=100, description="领用部门名称")
    picker_id: Optional[int] = Field(None, description="领用人用户ID")
    picker_name: Optional[str] = Field(None, max_length=100, description="领用人姓名")
    pick_date: Optional[date] = Field(None, description="领用日期")
    picker_operator_number: Optional[str] = Field(
        None,
        max_length=64,
        description="金蝶领用人工号",
    )
    customer_id: Optional[int] = Field(None, description="客户ID")
    customer_name: Optional[str] = Field(None, max_length=200, description="客户名称")
    customer_number: Optional[str] = Field(None, max_length=64, description="金蝶客户编码")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    status: str = Field("待出库", max_length=20, description="出库状态")
    total_quantity: float = Field(0, ge=0, description="总出库数量")
    total_amount: Optional[float] = Field(None, ge=0, description="总金额（字段权限隐藏时为 null）")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")

    @field_validator("outbound_type", mode="before")
    @classmethod
    def _normalize_outbound_type_field(cls, value: object) -> object:
        if value is None:
            return None
        if isinstance(value, str):
            text = value.strip()
            return text or None
        return value

    @field_validator("reason_type", mode="before")
    @classmethod
    def _normalize_outbound_reason_type(cls, value: object) -> object:
        if isinstance(value, str):
            normalized = value.strip()
            if not normalized:
                raise ValueError("原因类型不能为空")
            return normalized
        return value


class OtherOutboundCreate(OtherOutboundBase):
    """其他出库单创建schema"""
    items: Optional[List["OtherOutboundItemCreate"]] = Field(None, description="出库明细列表")


class OtherOutboundItemEditLine(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """其他出库单明细编辑行（确认出库前）"""
    id: int = Field(..., description="明细ID")
    outbound_quantity: Optional[float] = Field(None, gt=0, description="出库数量")
    unit_price: Optional[float] = Field(None, ge=0, description="单价（选填，不自动带价）")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号（单批时使用；多批请用 batch_allocations）")
    batch_allocations: Optional[List[OutboundConfirmationBatchAllocation]] = Field(
        None,
        description="多批号分摊；保存时按批拆明细",
    )
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    notes: Optional[str] = Field(None, description="明细备注")


class OtherOutboundUpdate(OtherOutboundBase):
    """其他出库单更新schema"""
    outbound_code: Optional[str] = Field(None, max_length=50, description="出库单编码")
    items: Optional[List[OtherOutboundItemEditLine]] = Field(None, description="明细编辑行")


class OtherOutboundResponse(OtherOutboundBase):
    """其他出库单响应schema"""
    id: int = Field(..., description="出库单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[OutboundHubCapabilities] = Field(
        None, description="业务态 capabilities（出库 Hub，document_action_policy）",
    )
    total_items: Optional[int] = Field(None, description="出库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )
    external_withdraw_message: Optional[str] = Field(
        None, description="撤回出库时苍穹同步失败原因（本地已撤回时仍可能返回）",
    )
    kingdee_bill_no: Optional[str] = Field(None, description="外推金蝶单号（DocumentRelation）")

    class Config:
        from_attributes = True


class OtherOutboundListResponse(OtherOutboundResponse):
    """其他出库单列表响应schema（简化版）"""
    pass


# === 其他出库单明细 ===

class OtherOutboundItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """其他出库单明细基础schema"""
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    outbound_quantity: float = Field(..., gt=0, description="出库数量")
    unit_price: float = Field(0, ge=0, description="单价")
    total_amount: float = Field(0, ge=0, description="金额")
    warehouse_id: Optional[int] = Field(None, description="行出库仓库ID")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="行出库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    status: str = Field("待出库", max_length=20, description="出库状态")
    delivery_time: Optional[datetime] = Field(None, description="实际出库时间")
    notes: Optional[str] = Field(None, description="备注")


class OtherOutboundItemCreate(OtherOutboundItemBase):
    """其他出库单明细创建 schema（编码/名称可由服务端按 material_id 补全；单价选填不自动带价）"""
    material_code: Optional[str] = Field(None, max_length=50, description="物料编码")
    material_name: Optional[str] = Field(None, max_length=200, description="物料名称")
    unit_price: Optional[float] = Field(None, ge=0, description="单价（选填）")
    total_amount: Optional[float] = Field(None, ge=0, description="金额")
    warehouse_id: int = Field(..., description="行出库仓库ID")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="行出库仓库名称")


class OtherOutboundItemUpdate(OtherOutboundItemBase):
    """其他出库单明细更新schema"""
    pass


class OtherOutboundItemResponse(LedgerDualQuantityReadMixin, OtherOutboundItemBase):
    """其他出库单明细响应schema（含与库存一致的 primary_*/secondary_*）"""
    unit_price: Optional[float] = Field(None, ge=0, description="单价（字段权限隐藏时为 null）")
    total_amount: Optional[float] = Field(None, ge=0, description="金额（字段权限隐藏时为 null）")
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    outbound_id: int = Field(..., description="出库单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


class OtherOutboundWithItemsResponse(OtherOutboundResponse):
    """其他出库单详情响应（含明细）"""
    items: List[OtherOutboundItemResponse] = Field(default_factory=list, description="出库明细列表")


# === 借料单 ===


class MaterialBorrowBase(BaseSchema):
    """借料单基础schema"""
    borrow_code: Optional[str] = Field(None, max_length=50, description="借料单编码（可选，不提供则自动生成）")
    warehouse_id: int = Field(..., description="借出仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="借出仓库名称")
    borrower_id: Optional[int] = Field(None, description="借料人ID")
    borrower_name: Optional[str] = Field(None, max_length=100, description="借料人姓名")
    department: Optional[str] = Field(None, max_length=100, description="部门")
    expected_return_date: Optional[datetime] = Field(None, description="预计归还日期")
    borrow_time: Optional[datetime] = Field(None, description="实际借出时间")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    status: str = Field("待借出", max_length=20, description="借料状态")
    total_quantity: float = Field(0, ge=0, description="总借出数量")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")


class MaterialBorrowCreate(MaterialBorrowBase):
    """借料单创建schema"""
    items: Optional[List["MaterialBorrowItemCreate"]] = Field(None, description="借料明细列表")


class MaterialBorrowItemEditLine(BaseSchema):
    """借料单明细编辑行（确认借出前）"""
    id: int = Field(..., description="明细ID")
    borrow_quantity: Optional[float] = Field(None, gt=0, description="借出数量")
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID")
    warehouse_name: Optional[str] = Field(None, max_length=100, description="出库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号（单批时使用；多批请用 batch_allocations）")
    batch_allocations: Optional[List[OutboundConfirmationBatchAllocation]] = Field(
        None,
        description="多批号分摊；保存时按批拆明细",
    )
    notes: Optional[str] = Field(None, description="明细备注")


class MaterialBorrowUpdate(MaterialBorrowBase):
    """借料单更新schema"""
    borrow_code: Optional[str] = Field(None, max_length=50, description="借料单编码")
    items: Optional[List[MaterialBorrowItemEditLine]] = Field(None, description="明细编辑行")


class MaterialBorrowResponse(MaterialBorrowBase):
    """借料单响应schema"""
    id: int = Field(..., description="借料单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[OutboundHubCapabilities] = Field(
        None, description="业务态 capabilities（出库 Hub，document_action_policy）",
    )
    total_items: Optional[int] = Field(None, description="出库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )

    class Config:
        from_attributes = True


class MaterialBorrowListResponse(MaterialBorrowResponse):
    """借料单列表响应schema"""
    pass


# === 借料单明细 ===


class MaterialBorrowItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """借料单明细基础schema"""
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    borrow_quantity: float = Field(..., gt=0, description="借出数量")
    returned_quantity: float = Field(0, ge=0, description="已归还数量")
    warehouse_id: int = Field(..., description="仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    status: str = Field("待借出", max_length=20, description="借料状态")
    borrow_time: Optional[datetime] = Field(None, description="实际借出时间")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    notes: Optional[str] = Field(None, description="备注")


class MaterialBorrowItemCreate(MaterialBorrowItemBase):
    """借料单明细创建schema"""
    pass


class MaterialBorrowItemUpdate(MaterialBorrowItemBase):
    """借料单明细更新schema"""
    pass


class MaterialBorrowItemResponse(MaterialBorrowItemBase):
    """借料单明细响应schema"""
    available_serial_numbers: Optional[List[str]] = Field(
        None,
        description="可归还序列号（借出序列号减去已占用待还/已还）",
    )
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    borrow_id: int = Field(..., description="借料单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


class MaterialBorrowWithItemsResponse(MaterialBorrowResponse):
    """借料单详情响应（含明细）"""
    items: List[MaterialBorrowItemResponse] = Field(default_factory=list, description="借料明细列表")


# === 还料单 ===


class MaterialReturnBase(BaseSchema):
    """还料单基础schema"""
    return_code: Optional[str] = Field(None, max_length=50, description="还料单编码（可选，不提供则自动生成）")
    borrow_id: int = Field(..., description="借料单ID")
    borrow_code: str = Field(..., max_length=50, description="借料单编码")
    warehouse_id: int = Field(..., description="归还仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="归还仓库名称")
    returner_id: Optional[int] = Field(None, description="归还人ID")
    returner_name: Optional[str] = Field(None, max_length=100, description="归还人姓名")
    return_time: Optional[datetime] = Field(None, description="实际归还时间")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    status: str = Field("待归还", max_length=20, description="还料状态")
    total_quantity: float = Field(0, ge=0, description="总归还数量")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")


class MaterialReturnCreate(MaterialReturnBase):
    """还料单创建schema"""
    items: Optional[List["MaterialReturnItemCreate"]] = Field(None, description="还料明细列表")


class MaterialReturnUpdate(MaterialReturnBase):
    """还料单更新schema"""
    return_code: Optional[str] = Field(None, max_length=50, description="还料单编码")
    items: Optional[List["MaterialReturnItemCreate"]] = Field(None, description="还料明细列表（待归还时可整单替换）")


class MaterialReturnResponse(MaterialReturnBase):
    """还料单响应schema"""
    id: int = Field(..., description="还料单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[InboundHubCapabilities] = Field(
        None, description="业务态 capabilities（入库 Hub，document_action_policy）",
    )
    total_items: Optional[int] = Field(None, description="入库品种数（明细行数）")
    quantity_unit: Optional[str] = Field(
        None,
        description="明细单位一致时的单位；不一致或无明细为 null（列表展示种类数）",
    )
    items: Optional[List[DocumentLineMaterialPreview]] = Field(
        None, description="明细物料名预览（列表「明细」列）",
    )

    class Config:
        from_attributes = True


class MaterialReturnListResponse(MaterialReturnResponse):
    """还料单列表响应schema"""
    pass


# === 还料单明细 ===


class MaterialReturnItemBase(DocumentLineDualQuantitySchemaMixin, BaseSchema):
    """还料单明细基础schema"""
    borrow_item_id: Optional[int] = Field(None, description="借料单明细ID")
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_unit: str = Field(..., max_length=20, description="物料单位")
    return_quantity: float = Field(..., gt=0, description="归还数量")
    warehouse_id: int = Field(..., description="仓库ID")
    warehouse_name: str = Field(..., max_length=100, description="仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, max_length=50, description="库位编码")
    status: str = Field("待归还", max_length=20, description="还料状态")
    return_time: Optional[datetime] = Field(None, description="实际归还时间")
    batch_number: Optional[str] = Field(None, max_length=50, description="批次号")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    notes: Optional[str] = Field(None, description="备注")


class MaterialReturnItemCreate(MaterialReturnItemBase):
    """还料单明细创建schema"""
    pass


class MaterialReturnItemUpdate(MaterialReturnItemBase):
    """还料单明细更新schema"""
    pass


class MaterialReturnItemResponse(MaterialReturnItemBase):
    """还料单明细响应schema"""
    id: int = Field(..., description="明细ID")
    tenant_id: int = Field(..., description="租户ID")
    return_id: int = Field(..., description="还料单ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")

    class Config:
        from_attributes = True


class MaterialReturnWithItemsResponse(MaterialReturnResponse):
    """还料单详情响应（含明细）"""
    items: List[MaterialReturnItemResponse] = Field(default_factory=list, description="还料明细列表")


# === 物料备料提醒 ===

class MaterialPrepReminderItem(BaseSchema):
    """物料备料提醒项"""
    work_order_id: int = Field(..., description="工单ID")
    work_order_code: str = Field(..., description="工单编码")
    product_name: str = Field(..., description="产品名称")
    quantity: float = Field(..., description="工单数量")
    planned_start_date: Optional[datetime] = Field(None, description="计划开始时间")
    priority: str = Field("normal", description="优先级")
    kitting_rate: float = Field(..., description="齐套率")
    kitting_status: str = Field(..., description="齐套状态")
    composite_score: Optional[float] = Field(None, description="备料场景综合分")
    score_breakdown: Optional[dict] = Field(None, description="打分明细")
    suggested_warehouse_id: Optional[int] = Field(None, description="建议主仓ID")
    suggested_warehouse_name: Optional[str] = Field(None, description="建议主仓名称")


class MaterialPrepReminderResponse(BaseSchema):
    """物料备料提醒响应"""
    items: List[MaterialPrepReminderItem] = Field(default_factory=list, description="提醒项列表")
    total_count: int = Field(0, description="总条数")


# === 入库确认通用 Schema ===

class InboundConfirmationItem(BaseSchema):
    """入库确认明细字段（支持在确认时补齐或修改批号/库位/仓库/实收数量）"""
    item_id: int = Field(..., description="明细ID")
    warehouse_id: Optional[int] = Field(None, description="入库仓库ID")
    warehouse_name: Optional[str] = Field(None, description="入库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, description="库位编码")
    batch_number: Optional[str] = Field(None, description="批次号")
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    expiry_date: Optional[datetime] = Field(None, description="到期日期")
    manufacturing_date: Optional[datetime] = Field(None, description="生产日期")
    primary_quantity: Optional[float] = Field(
        None, gt=0, description="确认时实收主数量（台账库存单位；可选）"
    )
    secondary_quantity: Optional[float] = Field(
        None, ge=0, description="确认时实收副数量（辅助单位；有固定辅助单位时必填）"
    )


class InboundConfirmationRequest(BaseSchema):
    """入库确认通用请求"""
    warehouse_id: Optional[int] = Field(None, description="总入库仓库ID（若提供则覆盖表头和明细未指定者）")
    warehouse_name: Optional[str] = Field(None, description="入库仓库名称")
    receipt_time: Optional[datetime] = Field(None, description="入库时间")
    notes: Optional[str] = Field(None, description="确认备注")
    receiver_id: Optional[int] = Field(None, description="入库人/退料人/收货人用户ID（确认时可二次选择）")
    receiver_name: Optional[str] = Field(None, description="入库人/退料人/收货人姓名")
    items: Optional[List[InboundConfirmationItem]] = Field(None, description="明细更新（可选，用于补全批号/序列号等）")


# === 出库确认通用 Schema ===

class OutboundConfirmationItem(BaseSchema):
    """出库确认明细字段（支持在确认时补齐或修改批号/库位/仓库/序列号）"""
    item_id: int = Field(..., description="明细ID")
    warehouse_id: Optional[int] = Field(None, description="出库仓库ID")
    warehouse_name: Optional[str] = Field(None, description="出库仓库名称")
    location_id: Optional[int] = Field(None, description="库位ID")
    location_code: Optional[str] = Field(None, description="库位编码")
    batch_number: Optional[str] = Field(None, description="批次号（单批时使用；多批请用 batch_allocations）")
    batch_allocations: Optional[List[OutboundConfirmationBatchAllocation]] = Field(
        None,
        description="多批号分摊；确认出库/领料时按批拆明细后扣库存",
    )
    serial_numbers: Optional[List[str]] = Field(None, description="序列号列表")
    primary_quantity: Optional[float] = Field(
        None, gt=0, description="确认实发主数量（台账库存单位）"
    )
    secondary_quantity: Optional[float] = Field(
        None, ge=0, description="确认实发副数量（辅助单位；有固定辅助单位时必填）"
    )


class OutboundConfirmationRequest(BaseSchema):
    """出库确认通用请求"""
    warehouse_id: Optional[int] = Field(None, description="总出库仓库ID（若提供则覆盖表头和明细未指定者）")
    warehouse_name: Optional[str] = Field(None, description="出库仓库名称")
    delivery_time: Optional[datetime] = Field(None, description="出库时间")
    notes: Optional[str] = Field(None, description="确认备注")
    picker_id: Optional[int] = Field(None, description="领料人用户ID（生产领料确认时可二次选择）")
    picker_name: Optional[str] = Field(None, max_length=100, description="领料人姓名")
    deliverer_id: Optional[int] = Field(None, description="出库人用户ID（其他出库等确认时可二次选择）")
    deliverer_name: Optional[str] = Field(None, max_length=100, description="出库人姓名")
    items: Optional[List[OutboundConfirmationItem]] = Field(
        None,
        description="明细更新（可选，用于补全批号/库位/序列号等）",
    )
