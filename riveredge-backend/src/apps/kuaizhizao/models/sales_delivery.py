"""
销售出库单模型

提供销售出库单数据模型定义。

Author: Luigi Lu
Date: 2025-12-30
"""

from tortoise import fields
from core.models.base import BaseModel


class SalesDelivery(BaseModel):
    """
    销售出库单

    用于记录销售出库的详细信息
    """
    tenant_id = fields.IntField(description="租户ID")
    delivery_code = fields.CharField(max_length=50, db_index=True, description="出库单编码")  # 租户内未删除唯一，见迁移 462

    # 销售订单信息（MTO模式，MTS模式可为空）
    sales_order_id = fields.IntField(null=True, description="销售订单ID（MTO模式）")
    sales_order_code = fields.CharField(max_length=50, null=True, description="销售订单编码（MTO模式）")
    
    # 销售预测信息（MTS模式，MTO模式可为空）
    sales_forecast_id = fields.IntField(null=True, description="销售预测ID（MTS模式）")
    sales_forecast_code = fields.CharField(max_length=50, null=True, description="销售预测编码（MTS模式）")
    
    # 统一需求关联（销售出库与需求关联功能增强）
    demand_id = fields.IntField(null=True, description="需求ID（关联统一需求表，MTS关联销售预测，MTO关联销售订单）")
    demand_code = fields.CharField(max_length=50, null=True, description="需求编码")
    demand_type = fields.CharField(max_length=20, null=True, description="需求类型（sales_forecast/sales_order）")
    
    customer_id = fields.IntField(description="客户ID")
    customer_name = fields.CharField(max_length=200, description="客户名称")
    customer_contact = fields.CharField(max_length=100, null=True, description="客户联系人")
    customer_phone = fields.CharField(max_length=50, null=True, description="客户电话")
    customer_order_no = fields.CharField(max_length=100, null=True, description="客户订单号（来源销售订单）")
    revenue_recognition = fields.CharField(
        max_length=32,
        default="on_shipment",
        description="立账策略（应收确认时点，单据真源）",
    )

    # 出库信息
    warehouse_id = fields.IntField(description="出库仓库ID")
    warehouse_name = fields.CharField(max_length=100, description="出库仓库名称")
    delivery_time = fields.DatetimeField(null=True, description="实际出库时间")

    # 出库人信息
    deliverer_id = fields.IntField(null=True, description="出库人ID")
    deliverer_name = fields.CharField(max_length=100, null=True, description="出库人姓名")

    # 审核信息
    reviewer_id = fields.IntField(null=True, description="审核人ID")
    reviewer_name = fields.CharField(max_length=100, null=True, description="审核人姓名")
    review_time = fields.DatetimeField(null=True, description="审核时间")
    review_status = fields.CharField(max_length=20, default="草稿", description="审核状态（草稿/SUBMITTED/待审核/已通过；业务态看 status）")
    review_remarks = fields.TextField(null=True, description="审核备注")

    # 出库业务态保留中文（待出库/已出库），非 DocumentStatus 草稿域
    status = fields.CharField(max_length=20, default="待出库", description="出库状态")
    total_quantity = fields.DecimalField(max_digits=12, decimal_places=4, default=0, description="总出库数量")
    total_amount = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="总金额")
    price_type = fields.CharField(
        max_length=20,
        default="tax_inclusive",
        description="价格类型：含税(tax_inclusive)/不含税(tax_exclusive)，与销售订单一致",
    )

    # 币种（继承销售订单）
    currency_code = fields.CharField(max_length=20, null=True, default="CNY", description="币种代码")
    exchange_rate = fields.DecimalField(
        max_digits=8, decimal_places=4, default=1, description="汇率（相对本位币）"
    )
    payment_method_code = fields.CharField(
        max_length=50, null=True, description="付款方式（现金/电汇/承兑等）"
    )
    payment_wire_percent = fields.DecimalField(
        max_digits=5, decimal_places=2, null=True, description="电汇比例（%，组合付款）"
    )
    payment_acceptance_percent = fields.DecimalField(
        max_digits=5, decimal_places=2, null=True, description="承兑比例（%，组合付款）"
    )

    # 物流信息
    shipping_method = fields.CharField(max_length=50, null=True, description="发货方式")
    tracking_number = fields.CharField(max_length=100, null=True, description="物流单号")
    shipping_address = fields.TextField(null=True, description="收货地址")

    notes = fields.TextField(null=True, description="备注")
    attachments = fields.JSONField(null=True, description="附件列表")
    is_active = fields.BooleanField(default=True, description="是否有效")
    deleted_at = fields.DatetimeField(null=True, description="删除时间")

    class Meta:
        table = "apps_kuaizhizao_sales_deliveries"
        table_description = "快格轻制造 - 销售出库单"
        indexes = [
            ("tenant_id",),
            ("delivery_code",),
            ("sales_order_id",),
            ("sales_forecast_id",),
            ("demand_id",),  # 需求关联索引（销售出库与需求关联功能增强）
            ("customer_id",),
            ("warehouse_id",),
            ("status",),
        ]

    class PydanticMeta:
        exclude = ["deleted_at"]
