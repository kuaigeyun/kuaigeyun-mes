"""
采购订单模型

提供采购订单数据模型定义，包括订单头和订单行信息。

Author: Luigi Lu
Date: 2025-12-30
"""

from tortoise import fields
from core.models.base import BaseModel
from apps.kuaizhizao.constants import DocumentStatus, ReviewStatus
from apps.kuaizhizao.constants.price_type import DEFAULT_PURCHASE_PRICE_TYPE
from apps.kuaizhizao.models.mixins.document_line_partner_material import (
    DocumentLinePartnerMaterialSnapshotMixin,
)
from apps.kuaizhizao.models.mixins.document_line_dual_quantity import (
    DocumentLineDualQuantityMixin,
)
from decimal import Decimal


def compute_po_item_received_outstanding(
    ordered: Decimal,
    confirmed_receipt_qty: Decimal,
    confirmed_return_qty: Decimal,
) -> tuple[Decimal, Decimal]:
    """按已确认入库减已确认退货，计算采购订单行已到货/未到货。"""
    net_received = max(Decimal("0"), confirmed_receipt_qty - confirmed_return_qty)
    received = min(net_received, ordered) if ordered > 0 else net_received
    outstanding = max(ordered - received, Decimal("0"))
    return received, outstanding


def effective_po_item_outstanding(item: "PurchaseOrderItem") -> Decimal:
    """未到货数量：ordered - received 为真源；stored 仅作上限，避免与 received 不一致时重复下推。"""
    ordered = Decimal(str(item.ordered_quantity or 0))
    received = Decimal(str(item.received_quantity or 0))
    stored = Decimal(str(item.outstanding_quantity or 0))
    computed = max(Decimal("0"), ordered - received)
    if stored <= 0:
        return computed
    return min(stored, computed)


class PurchaseOrder(BaseModel):
    """
    采购订单头

    记录采购订单的基本信息和状态
    """
    tenant_id = fields.IntField(description="租户ID")
    order_code = fields.CharField(max_length=50, db_index=True, description="订单编码")  # 租户内未删除唯一，见迁移 462

    # 供应商信息
    supplier_id = fields.IntField(description="供应商ID")
    supplier_name = fields.CharField(max_length=200, description="供应商名称")
    supplier_contact = fields.CharField(max_length=100, null=True, description="供应商联系人")
    supplier_phone = fields.CharField(max_length=20, null=True, description="供应商电话")

    # 归属采购员
    buyer_id = fields.IntField(null=True, description="归属采购员ID（关联 User.id）")
    buyer_name = fields.CharField(max_length=100, null=True, description="归属采购员姓名")

    # 业务部门（申请/下推带入）
    department_id = fields.IntField(null=True, description="部门ID")
    department_name = fields.CharField(max_length=100, null=True, description="部门名称")

    # 订单基本信息
    order_date = fields.DateField(description="订单日期")
    delivery_date = fields.DateField(description="要求到货日期")
    order_type = fields.CharField(max_length=20, default="标准采购", description="订单类型")

    # 金额信息
    total_quantity = fields.DecimalField(max_digits=12, decimal_places=4, default=0, description="总数量")
    total_amount = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="订单总金额")
    price_type = fields.CharField(
        max_length=20,
        default=DEFAULT_PURCHASE_PRICE_TYPE,
        description="价格类型：含税(tax_inclusive)/不含税(tax_exclusive)",
    )
    tax_rate = fields.DecimalField(max_digits=5, decimal_places=2, default=0, description="税率")
    tax_amount = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="税额")
    net_amount = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="净金额")

    # 费用信息
    fee_details = fields.JSONField(null=True, description="费用明细 (JSON)")
    total_fee_amount = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="总费用金额")

    # 币种和汇率
    currency = fields.CharField(max_length=10, default="CNY", description="币种")
    exchange_rate = fields.DecimalField(max_digits=8, decimal_places=4, default=1, description="汇率")
    payment_method_code = fields.CharField(
        max_length=50, null=True, description="付款方式（现金/转账/承兑等）"
    )
    advance_payee_id = fields.IntField(null=True, description="员工垫付领款人ID")
    advance_payee_name = fields.CharField(
        max_length=100, null=True, description="员工垫付领款人姓名"
    )
    payment_wire_percent = fields.DecimalField(
        max_digits=5, decimal_places=2, null=True, description="电汇比例（%，组合付款）"
    )
    payment_acceptance_percent = fields.DecimalField(
        max_digits=5, decimal_places=2, null=True, description="承兑比例（%，组合付款）"
    )
    settlement_terms_code = fields.CharField(
        max_length=50, null=True, description="结算方式（预付/账期/货到付款等）"
    )
    payment_terms_days = fields.IntField(null=True, description="付款周期（天），对齐供应商付款账期")
    payable_recognition = fields.CharField(
        max_length=32,
        default="on_receipt",
        description="立账策略（应付确认时点，单据真源）",
    )

    # 订单状态
    status = fields.CharField(max_length=20, default=DocumentStatus.DRAFT.value, description="订单状态")

    # 审核信息
    reviewer_id = fields.IntField(null=True, description="审核人ID")
    reviewer_name = fields.CharField(max_length=100, null=True, description="审核人姓名")
    review_time = fields.DatetimeField(null=True, description="审核时间")
    review_status = fields.CharField(max_length=20, default=ReviewStatus.PENDING.value, description="审核状态")
    review_remarks = fields.TextField(null=True, description="审核备注")

    # 来源信息（用于关联MRP/LRP运算结果）
    source_type = fields.CharField(max_length=50, null=True, description="来源类型 (MRP/LRP)")
    source_id = fields.IntField(null=True, description="来源ID")

    # 预付款计划金额（下推预付付款单 / 付款申请取数真源；审单不自动生成付款单）
    prepayment_amount = fields.DecimalField(
        max_digits=14, decimal_places=4, null=True, description="预付款金额"
    )
    prepayment_bank_account_id = fields.IntField(null=True, description="预付款银行账户ID")

    # 备注
    notes = fields.TextField(null=True, description="备注")

    # 附件
    attachments = fields.JSONField(null=True, description="附件列表")

    external_sync_at = fields.DatetimeField(null=True, description="最近从外部接口/数据集同步时间")

    deleted_at = fields.DatetimeField(null=True, description="删除时间")

    # 关联订单行
    items: fields.ReverseRelation["PurchaseOrderItem"]

    class Meta:
        table = "apps_kuaizhizao_purchase_orders"
        table_description = "快格轻制造 - 采购订单"

    class PydanticMeta:
        exclude = ["deleted_at"]


class PurchaseOrderItem(
    DocumentLinePartnerMaterialSnapshotMixin,
    DocumentLineDualQuantityMixin,
    BaseModel,
):
    """
    采购订单行

    记录采购订单中每个物料的详细信息
    """
    tenant_id = fields.IntField(description="租户ID")

    # 关联订单（ForeignKeyField 会自动创建 order_id 字段）
    order: fields.ForeignKeyRelation[PurchaseOrder] = fields.ForeignKeyField(
        "models.PurchaseOrder", related_name="items", description="关联订单"
    )

    # 物料信息
    material_id = fields.IntField(description="物料ID")
    material_code = fields.CharField(max_length=50, description="物料编码")
    material_name = fields.CharField(max_length=200, description="物料名称")
    material_spec = fields.CharField(max_length=200, null=True, description="物料规格")

    # 采购信息
    ordered_quantity = fields.DecimalField(max_digits=12, decimal_places=4, description="采购数量")
    unit = fields.CharField(max_length=20, description="单位")
    unit_price = fields.DecimalField(max_digits=10, decimal_places=4, description="单价")
    display_unit_price = fields.DecimalField(
        max_digits=12,
        decimal_places=4,
        null=True,
        description="录入单价（表单口径，含税录入时存用户输入值，只读展示不反算）",
    )
    total_price = fields.DecimalField(max_digits=14, decimal_places=4, description="总价")
    tax_rate = fields.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=0,
        description="税率（%，与销售订单行一致）",
    )
    price_settlement_status = fields.CharField(max_length=20, default="SETTLED", description="定价状态 PROVISIONAL|SETTLED")
    provisional_unit_price = fields.DecimalField(max_digits=10, decimal_places=4, null=True, description="暂估参考单价")
    price_settled_at = fields.DatetimeField(null=True, description="定价时间")
    price_settled_by = fields.IntField(null=True, description="定价人ID")

    # 到货信息
    received_quantity = fields.DecimalField(max_digits=12, decimal_places=4, default=0, description="已到货数量")
    outstanding_quantity = fields.DecimalField(max_digits=12, decimal_places=4, default=0, description="未到货数量")

    # 要求到货日期
    required_date = fields.DateField(description="要求到货日期")
    actual_delivery_date = fields.DateField(null=True, description="实际到货日期")

    # 质量要求
    quality_requirements = fields.TextField(null=True, description="质量要求")
    inspection_required = fields.BooleanField(default=True, description="是否需要检验")

    # 来源信息（用于关联MRP/LRP运算结果）
    source_type = fields.CharField(max_length=50, null=True, description="来源类型")
    source_id = fields.IntField(null=True, description="来源ID")
    demand_computation_item_id = fields.IntField(null=True, description="需求计算明细ID（溯源影响总成）")
    work_order_id = fields.IntField(null=True, description="关联工单ID（由采购申请行带入）")
    work_order_code = fields.CharField(max_length=50, null=True, description="关联工单编码快照")

    # 备注
    notes = fields.TextField(null=True, description="备注")

    # 费用分摊 (V2 增强)
    landing_cost = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="分摊杂费/落地成本")
    additional_fees_details = fields.JSONField(null=True, description="杂费分摊明细 (JSON)")

    deleted_at = fields.DatetimeField(null=True, description="删除时间")
    attachments = fields.JSONField(null=True, description="行附件列表")

    class Meta:
        table = "apps_kuaizhizao_purchase_order_items"
        table_description = "快格轻制造 - 采购订单明细"

    class PydanticMeta:
        exclude = ["deleted_at"]


class PurchaseOrderChange(BaseModel):
    """
    采购订单变更记录 (Audit Ready)
    """
    tenant_id = fields.IntField(description="租户ID")
    order = fields.ForeignKeyField("models.PurchaseOrder", related_name="changes", description="关联订单")
    
    change_type = fields.CharField(max_length=50, description="变更类型 (Modify/Cancel/Price/Quantity)")
    field_name = fields.CharField(max_length=100, null=True, description="变更字段")
    old_value = fields.TextField(null=True, description="旧值")
    new_value = fields.TextField(null=True, description="新值")
    
    reason = fields.TextField(null=True, description="变更原因")
    operator_id = fields.IntField(description="操作人ID")
    operator_name = fields.CharField(max_length=100, description="操作人姓名")

    class Meta:
        table = "apps_kuaizhizao_purchase_order_changes"
        table_description = "快格轻制造 - 采购订单变更日志"
