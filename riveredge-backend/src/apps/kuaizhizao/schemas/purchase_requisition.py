"""
采购申请数据验证Schema

Author: RiverEdge Team
Date: 2025-02-01
"""

from datetime import date, datetime
from typing import Dict, List, Optional
from decimal import Decimal

from pydantic import BaseModel, Field, ConfigDict, field_validator
from apps.kuaizhizao.services.document_action_policy.types import PurchaseRequisitionCapabilities
from core.schemas.base import BaseSchema


class PurchaseRequisitionItemBase(BaseModel):
    """采购申请行基础"""
    model_config = ConfigDict(from_attributes=True)

    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: str = Field(..., max_length=200, description="物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_model: Optional[str] = Field(None, max_length=200, description="物料型号")
    partner_material_code: Optional[str] = Field(None, max_length=100, description="供应商料号")
    partner_material_name: Optional[str] = Field(None, max_length=200, description="供应商品名")
    unit: str = Field("件", max_length=20, description="单位")
    quantity: Decimal = Field(..., gt=0, description="申请数量")
    suggested_unit_price: Decimal = Field(Decimal(0), ge=0, description="建议单价")
    required_date: Optional[date] = Field(None, description="要求到货日期")
    supplier_id: Optional[int] = Field(None, description="供应商ID")
    notes: Optional[str] = Field(None, description="备注")
    aux_quantity: Optional[Decimal] = Field(None, ge=0, description="副数量")
    aux_unit: Optional[str] = Field(None, max_length=20, description="副单位")
    unit_conversion_rate: Optional[Decimal] = Field(None, gt=0, description="行换算率")
    attachments: Optional[List[dict]] = Field(None, description="行附件列表")


class PurchaseRequisitionItemCreate(PurchaseRequisitionItemBase):
    """采购申请行创建"""
    demand_computation_item_id: Optional[int] = Field(None, description="需求计算明细ID")
    work_order_id: Optional[int] = Field(None, description="关联工单ID")
    work_order_code: Optional[str] = Field(None, max_length=50, description="关联工单编码")


class PurchaseRequisitionItemUpdate(BaseModel):
    """采购申请行更新"""
    quantity: Optional[Decimal] = Field(None, gt=0)
    suggested_unit_price: Optional[Decimal] = Field(None, ge=0)
    required_date: Optional[date] = None
    supplier_id: Optional[int] = None
    notes: Optional[str] = None


class PurchaseRequisitionItemResponse(PurchaseRequisitionItemBase):
    """采购申请行响应"""
    id: int
    requisition_id: int
    tenant_id: int
    demand_computation_item_id: Optional[int] = None
    work_order_id: Optional[int] = None
    work_order_code: Optional[str] = None
    purchase_order_id: Optional[int] = None
    purchase_order_item_id: Optional[int] = None
    supplier_id: Optional[int] = None
    supplier_name: Optional[str] = Field(None, description="建议供应商名称（展示）")
    converted_quantity_draft: Optional[Decimal] = Field(0, description="已下推数量（草稿）")
    converted_quantity_confirmed: Optional[Decimal] = Field(0, description="已下推数量（已确认）")
    created_at: datetime
    updated_at: datetime


class PurchaseRequisitionBase(BaseSchema):
    """采购申请头基础"""

    requisition_code: str = Field(..., max_length=50, description="申请编码")
    order_type: str = Field("标准采购", max_length=20, description="采购类型")
    requisition_name: Optional[str] = Field(None, max_length=200, description="申请名称")
    status: str = Field("草稿", max_length=20, description="状态")
    applicant_id: Optional[int] = None
    applicant_name: Optional[str] = None
    department_id: Optional[int] = Field(None, description="申请部门ID")
    department_name: Optional[str] = Field(None, max_length=100, description="申请部门名称")
    requisition_date: Optional[date] = None
    required_date: Optional[date] = None
    source_type: Optional[str] = None
    source_id: Optional[int] = None
    source_code: Optional[str] = None
    notes: Optional[str] = None
    attachments: Optional[list] = None


class PullComputationItemRequiredDate(BaseModel):
    """下推采购申请时按明细覆盖要求到货日期"""
    item_id: int = Field(..., description="需求计算明细 id")
    required_date: date = Field(..., description="要求到货日期")


class PullFromDemandComputationItemsRequest(BaseModel):
    """从需求计算开口行创建采购申请"""
    selected_item_ids: List[int] = Field(..., min_length=1, description="需求计算明细 id，可跨计算单")
    item_required_dates: Optional[List[PullComputationItemRequiredDate]] = Field(
        None,
        description="按明细覆盖要求到货日期；缺日期的行必须传入",
    )
    include_sales_order_attachments: bool = Field(
        False,
        description="下推时携带关联销售订单附件（需求计算下推采购申请）",
    )


class PullFromRequisitionItemsRequest(BaseModel):
    """从采购申请开口行创建下游单据"""
    selected_item_ids: List[int] = Field(..., min_length=1, description="采购申请明细 id，可跨申请单")


class PurchaseRequisitionCreate(BaseModel):
    """采购申请创建"""
    model_config = ConfigDict(populate_by_name=True)

    requisition_code: Optional[str] = None
    order_type: Optional[str] = Field(None, max_length=20, description="采购类型，默认标准采购")
    requisition_name: Optional[str] = None
    requisition_date: Optional[date] = Field(None, description="申请日期，未传则默认当天")
    required_date: date = Field(..., description="要求到货日期")
    applicant_id: Optional[int] = Field(None, description="申请人ID，未传则默认当前用户")
    applicant_name: Optional[str] = Field(None, max_length=100, description="申请人姓名")
    department_id: Optional[int] = Field(None, description="申请部门ID")
    department_name: Optional[str] = Field(None, max_length=100, description="申请部门名称")
    source_type: Optional[str] = None
    source_id: Optional[int] = None
    source_code: Optional[str] = None
    notes: Optional[str] = None
    attachments: Optional[list] = None
    items: List[PurchaseRequisitionItemCreate] = Field(..., description="申请明细")
    document_flow_source_type: Optional[str] = Field(
        None,
        alias="documentFlowSourceType",
        description="handoff 保存后回写来源（demand_computation_items）",
    )
    document_flow_demand_computation_item_ids: Optional[List[int]] = Field(
        None,
        alias="documentFlowDemandComputationItemIds",
    )
    document_flow_demand_computation_ids: Optional[List[int]] = Field(
        None,
        alias="documentFlowDemandComputationIds",
    )
    document_flow_replenishment_suggestion_ids: Optional[List[int]] = Field(
        None,
        alias="documentFlowReplenishmentSuggestionIds",
    )
    document_flow_sales_order_id: Optional[int] = Field(
        None,
        alias="documentFlowSalesOrderId",
    )
    skip_post_create_lifecycle: bool = Field(
        False,
        description="为 true 时不执行创建后自动提交（手工页保存草稿，或保存后再走提交审核）",
        alias="skipPostCreateLifecycle",
    )


class PurchaseRequisitionUpdate(BaseModel):
    """采购申请更新"""
    order_type: Optional[str] = Field(None, max_length=20, description="采购类型")
    requisition_name: Optional[str] = None
    requisition_date: Optional[date] = None
    required_date: Optional[date] = None
    applicant_id: Optional[int] = Field(None, description="申请人ID")
    applicant_name: Optional[str] = Field(None, max_length=100, description="申请人姓名")
    department_id: Optional[int] = Field(None, description="申请部门ID")
    department_name: Optional[str] = Field(None, max_length=100, description="申请部门名称")
    notes: Optional[str] = None
    attachments: Optional[list] = None
    items: Optional[List[PurchaseRequisitionItemCreate]] = None
    requisition_code: Optional[str] = Field(None, max_length=50, description="申请编码（仅草稿或无下游时可改）")


class PurchaseRequisitionResponse(PurchaseRequisitionBase):
    """采购申请响应"""
    id: int
    tenant_id: int
    reviewer_id: Optional[int] = None
    reviewer_name: Optional[str] = None
    review_time: Optional[datetime] = None
    review_status: str = "待审核"
    review_remarks: Optional[str] = None
    created_by: Optional[int] = None
    created_by_name: Optional[str] = None
    updated_by: Optional[int] = None
    updated_by_name: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    items: List[PurchaseRequisitionItemResponse] = Field(default_factory=list)
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[PurchaseRequisitionCapabilities] = Field(
        None,
        description="业务态动作 capabilities（不含 RBAC，与 service 门禁一致）",
    )


class PurchaseRequisitionListResponse(PurchaseRequisitionResponse):
    """采购申请列表响应"""
    items_count: Optional[int] = None
    total_quantity: Optional[Decimal] = None
    total_amount: Optional[Decimal] = None
    attachments_count: Optional[int] = Field(None, description="附件数量（头表+明细行）")
    header_attachments_count: Optional[int] = Field(None, description="头表附件数量（列表展示）")


class ConvertToPurchaseOrderRequest(BaseModel):
    """转采购单请求"""
    item_ids: List[int] = Field(..., description="要转单的采购申请行ID列表")
    supplier_id: Optional[int] = Field(None, description="统一供应商ID（行未指定且无 item_suppliers 映射时使用）")
    supplier_name: Optional[str] = Field(None, description="统一供应商名称（可选，缺省由服务端按 supplier_id 解析）")
    item_quantities: Optional[Dict[int, float]] = Field(None, description="按 item_id 覆盖数量，不传则用申请行原数量")
    item_unit_prices: Optional[Dict[int, float]] = Field(
        None,
        description="按 item_id 覆盖单价，不传则用申请行 suggested_unit_price",
    )
    item_suppliers: Optional[Dict[int, int]] = Field(
        None,
        description="申请行ID -> 供应商ID；优先于申请行上的 supplier_id 与顶层的 supplier_id；所选行合并一张单，供应商不一致时表头为待定供应商",
    )
    persist_default_supplier_to_material: bool = Field(
        False,
        description="转单成功后，将本次下推使用的供应商写回采购件物料来源配置中的默认供应商",
    )

    @field_validator("item_quantities", mode="before")
    @classmethod
    def _coerce_item_quantity_keys(cls, v):
        if v is None:
            return v
        if not isinstance(v, dict):
            return v
        return {int(k): float(val) for k, val in v.items()}

    @field_validator("item_unit_prices", mode="before")
    @classmethod
    def _coerce_item_unit_price_keys(cls, v):
        if v is None:
            return v
        if not isinstance(v, dict):
            return v
        return {int(k): float(val) for k, val in v.items()}

    @field_validator("item_suppliers", mode="before")
    @classmethod
    def _coerce_item_supplier_keys(cls, v):
        if v is None:
            return v
        if not isinstance(v, dict):
            return v
        return {int(k): int(val) for k, val in v.items()}


class ApproveRequisitionRequest(BaseModel):
    """审核采购申请请求"""
    approved: bool = Field(True, description="是否通过")
    review_remarks: Optional[str] = Field(None, description="审核备注/驳回原因")
