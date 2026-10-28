"""
采购退货单模型

提供采购退货单数据模型定义。

Author: Auto (AI Assistant)
Date: 2026-01-17
"""

from tortoise import fields
from core.models.base import BaseModel


class PurchaseReturn(BaseModel):
    """
    采购退货单

    用于记录采购退货的详细信息，关联到采购入库单
    """
    tenant_id = fields.IntField(description="租户ID")
    return_code = fields.CharField(max_length=50, db_index=True, description="退货单编码")  # 租户内未删除唯一，见迁移 462

    # 采购入库单信息（关联原入库单）
    purchase_receipt_id = fields.IntField(null=True, description="采购入库单ID")
    purchase_receipt_code = fields.CharField(max_length=50, null=True, description="采购入库单编码")
    
    # 采购订单信息（用于追溯）
    purchase_order_id = fields.IntField(null=True, description="采购订单ID")
    purchase_order_code = fields.CharField(max_length=50, null=True, description="采购订单编码")
    
    # 供应商信息
    supplier_id = fields.IntField(description="供应商ID")
    supplier_name = fields.CharField(max_length=200, description="供应商名称")
    payable_recognition = fields.CharField(
        max_length=32,
        default="on_receipt",
        description="立账策略（应付确认时点，单据真源）",
    )

    # 退货信息
    warehouse_id = fields.IntField(description="退货出库仓库ID")
    warehouse_name = fields.CharField(max_length=100, description="退货出库仓库名称")
    return_time = fields.DatetimeField(null=True, description="实际退货时间")

    # 退货人信息
    returner_id = fields.IntField(null=True, description="退货人ID")
    returner_name = fields.CharField(max_length=100, null=True, description="退货人姓名")

    department_id = fields.IntField(null=True, description="部门ID")
    department_name = fields.CharField(max_length=100, null=True, description="部门名称")

    # 审核信息
    reviewer_id = fields.IntField(null=True, description="审核人ID")
    reviewer_name = fields.CharField(max_length=100, null=True, description="审核人姓名")
    review_time = fields.DatetimeField(null=True, description="审核时间")
    review_status = fields.CharField(max_length=20, default="草稿", description="审核状态")
    review_remarks = fields.TextField(null=True, description="审核备注")

    # 退货原因
    return_reason = fields.CharField(max_length=200, null=True, description="退货原因")
    return_type = fields.CharField(max_length=20, default="质量问题", description="退货类型（质量问题/供应商取消/其他）")
    replenish = fields.BooleanField(
        default=False,
        description="是否补货（是则释放采购订单可再次下推入库的数量）",
    )

    status = fields.CharField(max_length=20, default="待退货", description="退货状态")
    total_quantity = fields.DecimalField(max_digits=12, decimal_places=4, default=0, description="总退货数量")
    total_amount = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="总金额")

    # 物流信息
    shipping_method = fields.CharField(max_length=50, null=True, description="退货方式")
    tracking_number = fields.CharField(max_length=100, null=True, description="物流单号")
    shipping_address = fields.TextField(null=True, description="退货地址")

    notes = fields.TextField(null=True, description="备注")
    attachments = fields.JSONField(null=True, description="附件列表")
    is_active = fields.BooleanField(default=True, description="是否有效")
    deleted_at = fields.DatetimeField(null=True, description="删除时间")

    class Meta:
        table = "apps_kuaizhizao_purchase_returns"
        table_description = "快格轻制造 - 采购退货单"
        indexes = [
            ("tenant_id",),
            ("return_code",),
            ("purchase_receipt_id",),  # 关联采购入库单索引
            ("purchase_order_id",),
            ("supplier_id",),
            ("warehouse_id",),
            ("status",),
        ]

    class PydanticMeta:
        exclude = ["deleted_at"]
