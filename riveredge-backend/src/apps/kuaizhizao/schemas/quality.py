"""
质量管理模块数据验证schema

提供质量管理相关的数据验证和序列化。

Author: Luigi Lu
Date: 2025-12-30
"""

from datetime import datetime, date
from typing import Optional, List, Dict, Any
from pydantic import Field
from core.schemas.base import BaseSchema
from apps.kuaizhizao.services.document_action_policy.types import QualityInspectionCapabilities


# === 来料检验单 ===

class IncomingInspectionBase(BaseSchema):
    """来料检验单基础schema"""
    inspection_code: str = Field(..., max_length=50, description="检验单编码")
    source_type: Optional[str] = Field(
        "purchase_receipt",
        max_length=30,
        description="来源类型（purchase_receipt/customer_material_inbound/purchase_order）",
    )
    # 与模型一致：采购入库 / 代工来料 / 采购订单，允许为空
    purchase_receipt_id: Optional[int] = Field(None, description="采购入库单ID")
    purchase_receipt_code: Optional[str] = Field(None, max_length=50, description="采购入库单编码")
    purchase_order_id: Optional[int] = Field(None, description="采购订单ID")
    purchase_order_code: Optional[str] = Field(None, max_length=50, description="采购订单编码")
    customer_material_registration_id: Optional[int] = Field(None, description="代工来料单ID")
    customer_material_registration_code: Optional[str] = Field(
        None, max_length=50, description="代工来料单编码"
    )
    supplier_id: Optional[int] = Field(None, description="供应商ID")
    supplier_name: Optional[str] = Field(None, max_length=200, description="供应商名称")
    customer_id: Optional[int] = Field(None, description="客户ID")
    customer_name: Optional[str] = Field(None, max_length=200, description="客户名称")
    material_id: Optional[int] = Field(None, description="物料ID（如果使用items则不需要）")
    material_code: Optional[str] = Field(None, max_length=50, description="物料编码（如果使用items则不需要）")
    material_name: Optional[str] = Field(None, max_length=200, description="物料名称（如果使用items则不需要）")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_model: Optional[str] = Field(None, max_length=200, description="物料型号")
    material_unit: Optional[str] = Field(None, max_length=20, description="物料单位")
    inspection_quantity: Optional[float] = Field(None, gt=0, description="检验数量（如果使用items则不需要）")
    qualified_quantity: Optional[float] = Field(None, ge=0, description="合格数量（如果使用items则不需要）")
    unqualified_quantity: Optional[float] = Field(None, ge=0, description="不合格数量（如果使用items则不需要）")
    inspection_result: str = Field("待检验", max_length=20, description="检验结果")
    quality_status: str = Field("合格", max_length=20, description="质量状态")
    inspector_id: Optional[int] = Field(None, description="检验人ID")
    inspector_name: Optional[str] = Field(None, max_length=100, description="检验人姓名")
    inspection_time: Optional[datetime] = Field(None, description="检验时间")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    inspection_standard: Optional[str] = Field(None, description="检验标准")
    inspection_method: Optional[str] = Field(None, max_length=100, description="检验方法")
    test_equipment: Optional[str] = Field(None, max_length=200, description="测试设备")
    appearance_check: Optional[str] = Field(None, max_length=20, description="外观检查")
    dimension_check: Optional[str] = Field(None, max_length=20, description="尺寸检查")
    performance_check: Optional[str] = Field(None, max_length=20, description="性能检查")
    other_checks: Optional[dict] = Field(None, description="其他检查项目（JSON格式）")
    nonconformance_reason: Optional[str] = Field(None, description="不合格原因")
    disposition: Optional[str] = Field(None, max_length=50, description="处理方式")
    corrective_action: Optional[str] = Field(None, description="纠正措施")
    status: str = Field("待检验", max_length=20, description="单据状态")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")


class IncomingInspectionItemCreate(BaseSchema):
    """来料检验单明细创建schema"""
    material_id: int = Field(..., description="物料ID")
    material_code: str = Field(..., max_length=50, description="物料编码")
    material_name: Optional[str] = Field(None, max_length=200, description="物料名称")
    inspection_quantity: float = Field(..., gt=0, description="检验数量")
    qualified_quantity: float = Field(0, ge=0, description="合格数量")
    unqualified_quantity: float = Field(0, ge=0, description="不合格数量")


class IncomingInspectionCreate(IncomingInspectionBase):
    """来料检验单创建schema"""
    inspection_code: Optional[str] = Field(None, max_length=50, description="检验单编码（可选，如果不提供则自动生成）")
    items: Optional[List[IncomingInspectionItemCreate]] = Field(None, description="检验明细列表（如果提供items，则忽略基础schema中的物料字段）")


class IncomingInspectionUpdate(IncomingInspectionBase):
    """来料检验单更新schema"""
    inspection_code: Optional[str] = Field(None, max_length=50, description="检验单编码")


class IncomingInspectionResponse(IncomingInspectionBase):
    """来料检验单响应schema"""
    id: int = Field(..., description="检验单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    pushed_purchase_return_quantity: float = Field(
        0, ge=0, description="已下推采购退货数量（列表/详情）"
    )
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[QualityInspectionCapabilities] = Field(
        None, description="业务态 capabilities（不含 RBAC）"
    )

    class Config:
        from_attributes = True


class IncomingInspectionListResponse(IncomingInspectionResponse):
    """来料检验单列表响应schema（简化版）"""
    pass


class EnsureIqcForPurchaseReceiptLineSummary(BaseSchema):
    """采购入库确认前：明细行来料检验摘要"""
    receipt_item_id: int = Field(..., description="入库明细 ID")
    material_id: int = Field(..., description="物料 ID")
    material_code: str = Field(..., description="物料编码")
    material_name: str = Field(..., description="物料名称")
    receipt_quantity: float = Field(..., description="入库数量")
    iqc_required: bool = Field(False, description="是否需要来料检验")
    iqc_mode: Optional[str] = Field(None, description="检验策略：none/simple/plan")
    plan_label: Optional[str] = Field(None, description="检验方案展示名")
    inspection_id: Optional[int] = Field(None, description="关联来料检验单 ID")
    inspection_code: Optional[str] = Field(None, description="来料检验单号")
    inspection_status: Optional[str] = Field(None, description="检验单状态")
    quality_status: Optional[str] = Field(None, description="质量状态")
    review_status: Optional[str] = Field(None, description="审核状态")
    passed: bool = Field(False, description="是否检验合格（含审核要求）")
    can_inbound: bool = Field(True, description="是否允许确认入库")


class EnsureIqcForPurchaseReceiptResponse(BaseSchema):
    """采购入库确认前：补齐来料检验单并评估是否允许进入确认预览"""
    can_confirm_inbound: bool = Field(..., description="是否允许打开确认入库预览")
    requires_iqc: bool = Field(False, description="是否存在需要来料检验的明细物料")
    gate_enabled: bool = Field(False, description="是否启用「收货前必须来料检验」门禁")
    iqc_stage_enabled: bool = Field(True, description="组织是否开启来料检验环节")
    iqc_module_enabled: bool = Field(True, description="组织是否开启来料检验模块")
    created_count: int = Field(0, description="本次自动创建的来料检验单数量")
    created_inspections: List[IncomingInspectionResponse] = Field(
        default_factory=list, description="本次自动创建的来料检验单"
    )
    pending_inspections: List[IncomingInspectionResponse] = Field(
        default_factory=list, description="尚未检验合格/审核通过的来料检验单"
    )
    line_summaries: List[EnsureIqcForPurchaseReceiptLineSummary] = Field(
        default_factory=list, description="按入库明细行的来料检验摘要"
    )
    message: Optional[str] = Field(None, description="门禁拦截时的提示文案")


class EnsureIqcForCustomerMaterialRegistrationResponse(BaseSchema):
    """代工来料确认前：补齐来料检验单并评估是否允许确认入库"""
    can_confirm_inbound: bool = Field(..., description="是否允许确认入库")
    requires_iqc: bool = Field(False, description="是否存在需要来料检验的明细物料")
    gate_enabled: bool = Field(False, description="是否启用「代工来料入库前必须来料检验」门禁")
    iqc_stage_enabled: bool = Field(True, description="组织是否开启来料检验环节")
    iqc_module_enabled: bool = Field(True, description="组织是否开启来料检验模块")
    registration_code: Optional[str] = Field(None, description="代工来料单编码")
    created_count: int = Field(0, description="本次自动创建的来料检验单数量")
    created_inspections: List[IncomingInspectionResponse] = Field(
        default_factory=list, description="本次自动创建的来料检验单"
    )
    pending_inspections: List[IncomingInspectionResponse] = Field(
        default_factory=list, description="尚未检验合格/审核通过的来料检验单"
    )
    line_summaries: List[EnsureIqcForPurchaseReceiptLineSummary] = Field(
        default_factory=list, description="按明细行的来料检验摘要"
    )
    message: Optional[str] = Field(None, description="门禁拦截时的提示文案")


# === 过程检验单 ===

class ProcessInspectionBase(BaseSchema):
    """过程检验单基础schema"""
    inspection_code: str = Field(..., max_length=50, description="检验单编码")
    work_order_id: int = Field(..., description="工单ID")
    work_order_code: str = Field(..., max_length=50, description="工单编码")
    operation_id: int = Field(..., description="工序ID")
    operation_code: str = Field(..., max_length=50, description="工序编码")
    operation_name: str = Field(..., max_length=200, description="工序名称")
    workshop_id: Optional[int] = Field(None, description="车间ID")
    workshop_name: Optional[str] = Field(None, max_length=100, description="车间名称")
    workstation_id: Optional[int] = Field(None, description="工位ID")
    workstation_name: Optional[str] = Field(None, max_length=100, description="工位名称")
    material_id: int = Field(..., description="生产物料ID")
    material_code: str = Field(..., max_length=50, description="生产物料编码")
    material_name: str = Field(..., max_length=200, description="生产物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="物料规格")
    material_model: Optional[str] = Field(None, max_length=200, description="物料型号")
    material_unit: Optional[str] = Field(None, max_length=20, description="物料单位（基础单位）")
    batch_number: Optional[str] = Field(None, max_length=50, description="生产批次号")
    inspection_quantity: float = Field(..., gt=0, description="检验数量")
    qualified_quantity: float = Field(0, ge=0, description="合格数量")
    unqualified_quantity: float = Field(0, ge=0, description="不合格数量")
    inspection_result: str = Field("待检验", max_length=20, description="检验结果")
    quality_status: str = Field("合格", max_length=20, description="质量状态")
    inspector_id: Optional[int] = Field(None, description="检验人ID")
    inspector_name: Optional[str] = Field(None, max_length=100, description="检验人姓名")
    inspection_time: Optional[datetime] = Field(None, description="检验时间")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    inspection_standard: Optional[str] = Field(None, description="检验标准")
    inspection_method: Optional[str] = Field(None, max_length=100, description="检验方法")
    test_equipment: Optional[str] = Field(None, max_length=200, description="测试设备")
    process_parameters: Optional[dict] = Field(None, description="过程参数检查（JSON格式）")
    quality_characteristics: Optional[dict] = Field(None, description="质量特性检查（JSON格式）")
    measurement_data: Optional[dict] = Field(None, description="测量数据（JSON格式）")
    nonconformance_reason: Optional[str] = Field(None, description="不合格原因")
    disposition: Optional[str] = Field(None, max_length=50, description="处理方式")
    corrective_action: Optional[str] = Field(None, description="纠正措施")
    preventive_action: Optional[str] = Field(None, description="预防措施")
    status: str = Field("待检验", max_length=20, description="单据状态")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")


class ProcessInspectionCreate(ProcessInspectionBase):
    """过程检验单创建schema"""
    pass


class ProcessInspectionUpdate(ProcessInspectionBase):
    """过程检验单更新schema"""
    inspection_code: Optional[str] = Field(None, max_length=50, description="检验单编码")


class ProcessInspectionResponse(ProcessInspectionBase):
    """过程检验单响应schema"""
    id: int = Field(..., description="检验单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[QualityInspectionCapabilities] = Field(
        None, description="业务态 capabilities（不含 RBAC）"
    )

    class Config:
        from_attributes = True


class ProcessInspectionListResponse(ProcessInspectionResponse):
    """过程检验单列表响应schema（简化版）"""
    pass


# === 成品检验单 ===

class FinishedGoodsInspectionBase(BaseSchema):
    """成品检验单基础schema"""
    inspection_code: str = Field(..., max_length=50, description="检验单编码")
    source_type: str = Field(..., max_length=20, description="来源单据类型")
    source_id: int = Field(..., description="来源单据ID")
    source_code: str = Field(..., max_length=50, description="来源单据编码")
    work_order_id: int = Field(..., description="工单ID")
    work_order_code: str = Field(..., max_length=50, description="工单编码")
    sales_order_id: Optional[int] = Field(None, description="销售订单ID")
    sales_order_code: Optional[str] = Field(None, max_length=50, description="销售订单编码")
    customer_id: Optional[int] = Field(None, description="客户ID")
    customer_name: Optional[str] = Field(None, max_length=200, description="客户名称")
    material_id: int = Field(..., description="成品物料ID")
    material_code: str = Field(..., max_length=50, description="成品物料编码")
    material_name: str = Field(..., max_length=200, description="成品物料名称")
    material_spec: Optional[str] = Field(None, max_length=200, description="成品规格")
    material_model: Optional[str] = Field(None, max_length=200, description="成品型号")
    material_unit: Optional[str] = Field(None, max_length=20, description="物料单位（基础单位）")
    batch_number: Optional[str] = Field(None, max_length=50, description="生产批次号")
    inspection_quantity: float = Field(..., gt=0, description="检验数量")
    qualified_quantity: float = Field(0, ge=0, description="合格数量")
    unqualified_quantity: float = Field(0, ge=0, description="不合格数量")
    inspection_result: str = Field("待检验", max_length=20, description="检验结果")
    quality_status: str = Field("合格", max_length=20, description="质量状态")
    inspector_id: Optional[int] = Field(None, description="检验人ID")
    inspector_name: Optional[str] = Field(None, max_length=100, description="检验人姓名")
    inspection_time: Optional[datetime] = Field(None, description="检验时间")
    reviewer_id: Optional[int] = Field(None, description="审核人ID")
    reviewer_name: Optional[str] = Field(None, max_length=100, description="审核人姓名")
    review_time: Optional[datetime] = Field(None, description="审核时间")
    review_status: str = Field("待审核", max_length=20, description="审核状态")
    review_remarks: Optional[str] = Field(None, description="审核备注")
    inspection_standard: Optional[str] = Field(None, description="检验标准")
    inspection_method: Optional[str] = Field(None, max_length=100, description="检验方法")
    test_equipment: Optional[str] = Field(None, max_length=200, description="测试设备")
    appearance_check: Optional[str] = Field(None, max_length=20, description="外观检查")
    dimension_check: Optional[str] = Field(None, max_length=20, description="尺寸检查")
    performance_check: Optional[str] = Field(None, max_length=20, description="性能检查")
    function_test: Optional[str] = Field(None, max_length=20, description="功能测试")
    packaging_check: Optional[str] = Field(None, max_length=20, description="包装检查")
    documentation_check: Optional[str] = Field(None, max_length=20, description="文件检查")
    other_checks: Optional[dict] = Field(None, description="其他检查项目（JSON格式）")
    measurement_data: Optional[dict] = Field(None, description="测量数据（JSON格式）")
    nonconformance_reason: Optional[str] = Field(None, description="不合格原因")
    disposition: Optional[str] = Field(None, max_length=50, description="处理方式")
    corrective_action: Optional[str] = Field(None, description="纠正措施")
    preventive_action: Optional[str] = Field(None, description="预防措施")
    release_certificate: Optional[str] = Field(None, max_length=100, description="放行证书号")
    certificate_issued: bool = Field(False, description="是否已出具证书")
    status: str = Field("待检验", max_length=20, description="单据状态")
    notes: Optional[str] = Field(None, description="备注")
    attachments: Optional[List[dict]] = Field(None, description="附件列表")


class FinishedGoodsInspectionCreate(FinishedGoodsInspectionBase):
    """成品检验单创建schema"""
    pass


class FinishedGoodsInspectionUpdate(FinishedGoodsInspectionBase):
    """成品检验单更新schema"""
    inspection_code: Optional[str] = Field(None, max_length=50, description="检验单编码")


class FinishedGoodsInspectionResponse(FinishedGoodsInspectionBase):
    """成品检验单响应schema"""
    id: int = Field(..., description="检验单ID")
    tenant_id: int = Field(..., description="租户ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")
    pushed_rework_quantity: float = Field(
        0, ge=0, description="已下推返工数量（列表/详情）"
    )
    pushed_inbound_quantity: float = Field(
        0, ge=0, description="已下推入库数量（列表/详情）"
    )
    lifecycle: Optional[dict] = Field(None, description="生命周期（后端计算，供 UniLifecycleStepper 展示）")
    capabilities: Optional[QualityInspectionCapabilities] = Field(
        None, description="业务态 capabilities（不含 RBAC）"
    )

    class Config:
        from_attributes = True


class FinishedGoodsInspectionListResponse(FinishedGoodsInspectionResponse):
    """成品检验单列表响应schema（简化版）"""
    pass


class EnsureFqcForFinishedGoodsReceiptLineSummary(BaseSchema):
    """成品入库确认前：明细行成品检验摘要"""
    receipt_item_id: int = Field(..., description="入库明细 ID")
    material_id: int = Field(..., description="物料 ID")
    material_code: str = Field(..., description="物料编码")
    material_name: str = Field(..., description="物料名称")
    receipt_quantity: float = Field(..., description="入库数量")
    fqc_required: bool = Field(False, description="是否需要成品检验")
    fqc_mode: Optional[str] = Field(None, description="检验策略：none/simple/plan")
    plan_label: Optional[str] = Field(None, description="检验方案展示名")
    inspection_id: Optional[int] = Field(None, description="关联成品检验单 ID")
    inspection_code: Optional[str] = Field(None, description="成品检验单号")
    inspection_status: Optional[str] = Field(None, description="检验单状态")
    quality_status: Optional[str] = Field(None, description="质量状态")
    review_status: Optional[str] = Field(None, description="审核状态")
    passed: bool = Field(False, description="是否检验合格（含审核要求）")
    can_inbound: bool = Field(True, description="是否允许确认入库")


class EnsureFqcForFinishedGoodsReceiptResponse(BaseSchema):
    """成品入库确认前：补齐成品检验单并评估是否允许进入确认预览"""
    can_confirm_inbound: bool = Field(..., description="是否允许打开确认入库预览")
    requires_fqc: bool = Field(False, description="是否存在需要成品检验的明细物料")
    gate_enabled: bool = Field(False, description="是否启用「成品检验合格才入库」门禁")
    fqc_stage_enabled: bool = Field(True, description="组织是否开启成品检验环节")
    fqc_module_enabled: bool = Field(True, description="组织是否开启成品检验模块")
    work_order_id: Optional[int] = Field(None, description="关联工单 ID")
    work_order_code: Optional[str] = Field(None, description="关联工单编码")
    created_count: int = Field(0, description="本次自动创建的成品检验单数量")
    created_inspections: List[FinishedGoodsInspectionResponse] = Field(
        default_factory=list, description="本次自动创建的成品检验单"
    )
    pending_inspections: List[FinishedGoodsInspectionResponse] = Field(
        default_factory=list, description="尚未检验合格/审核通过的成品检验单"
    )
    line_summaries: List[EnsureFqcForFinishedGoodsReceiptLineSummary] = Field(
        default_factory=list, description="按入库明细行的成品检验摘要"
    )
    message: Optional[str] = Field(None, description="门禁拦截时的提示文案")


# === 质检标准 ===

class QualityStandardBase(BaseSchema):
    """质检标准基础schema"""
    standard_code: str = Field(..., max_length=50, description="标准编码")
    standard_name: str = Field(..., max_length=200, description="标准名称")
    standard_type: str = Field(..., max_length=50, description="标准类型（incoming/process/finished）")
    material_id: Optional[int] = Field(None, description="关联物料ID（为空则适用于所有物料）")
    material_code: Optional[str] = Field(None, max_length=50, description="关联物料编码")
    material_name: Optional[str] = Field(None, max_length=200, description="关联物料名称")
    inspection_items: Optional[Dict[str, Any]] = Field(None, description="检验项目列表（JSON格式）")
    inspection_methods: Optional[Dict[str, Any]] = Field(None, description="检验方法列表（JSON格式）")
    acceptance_criteria: Optional[Dict[str, Any]] = Field(None, description="合格标准（JSON格式）")
    version: str = Field("1.0", max_length=20, description="版本号")
    effective_date: Optional[date] = Field(None, description="生效日期")
    expiry_date: Optional[date] = Field(None, description="失效日期")
    is_active: bool = Field(True, description="是否启用")
    remarks: Optional[str] = Field(None, description="备注")


class QualityStandardCreate(QualityStandardBase):
    """质检标准创建schema"""
    standard_code: Optional[str] = Field(None, max_length=50, description="标准编码（可选，如果不提供则自动生成）")


class QualityStandardUpdate(QualityStandardBase):
    """质检标准更新schema"""
    standard_code: Optional[str] = Field(None, max_length=50, description="标准编码")
    standard_name: Optional[str] = Field(None, max_length=200, description="标准名称")
    standard_type: Optional[str] = Field(None, max_length=50, description="标准类型")


class QualityStandardResponse(QualityStandardBase):
    """质检标准响应schema"""
    id: int = Field(..., description="标准ID")
    uuid: Optional[str] = Field(None, description="业务ID")
    tenant_id: Optional[int] = Field(None, description="组织ID")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by: Optional[int] = Field(None, description="创建人ID")
    updated_by: Optional[int] = Field(None, description="更新人ID")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")

    class Config:
        from_attributes = True


class QualityStandardListResponse(QualityStandardResponse):
    """质检标准列表响应schema（简化版）"""
    pass


class QualityInspectionAttachmentsPatch(BaseSchema):
    """检验单附件补充（与 conduct 解耦）"""

    attachments: List[dict] = Field(..., description="附件列表")


class QualityInspectionApplyPlanBody(BaseSchema):
    """待检验单据切换检验方案"""

    inspection_plan_id: int = Field(..., gt=0, description="检验方案ID")
