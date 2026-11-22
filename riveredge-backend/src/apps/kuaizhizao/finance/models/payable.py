"""
应付单模型

提供应付单数据模型定义。

Author: Luigi Lu
Date: 2025-12-30
"""

from tortoise import fields
from core.models.base import BaseModel


class Payable(BaseModel):
    """
    应付单

    用于记录企业采购货物或服务后产生的应付账款
    """
    tenant_id = fields.IntField(description="租户ID")
    payable_code = fields.CharField(max_length=50, db_index=True, description="应付单编码")  # 租户内未删除唯一，见迁移 463

    # 来源单据关联
    source_type = fields.CharField(max_length=20, description="来源单据类型")
    source_id = fields.IntField(description="来源单据ID")
    source_code = fields.CharField(max_length=50, description="来源单据编码")

    # 供应商信息
    supplier_id = fields.IntField(description="供应商ID")
    supplier_name = fields.CharField(max_length=200, description="供应商名称")

    # 应付金额
    total_amount = fields.DecimalField(max_digits=14, decimal_places=4, description="应付总金额")
    paid_amount = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="已付金额")
    remaining_amount = fields.DecimalField(max_digits=14, decimal_places=4, description="剩余金额")

    # 账期信息
    due_date = fields.DateField(description="到期日期")
    payment_terms = fields.CharField(max_length=100, null=True, description="付款条件")
    payment_method_code = fields.CharField(max_length=50, null=True, description="付款方式编码")
    payment_wire_percent = fields.DecimalField(
        max_digits=5, decimal_places=2, null=True, description="电汇比例（%）"
    )
    payment_acceptance_percent = fields.DecimalField(
        max_digits=5, decimal_places=2, null=True, description="承兑比例（%）"
    )

    # 状态
    status = fields.CharField(max_length=20, default="未付款", description="付款状态")

    refunded_amount = fields.DecimalField(
        max_digits=14, decimal_places=4, default=0, description="已确认退款冲回合计"
    )
    refund_execution_status = fields.CharField(
        max_length=20, default="未退款", description="退款执行状态 未退款/部分退款/全部退款"
    )

    # 业务信息
    business_date = fields.DateField(description="业务日期")
    invoice_received = fields.BooleanField(default=False, description="是否收到发票")
    invoice_number = fields.CharField(max_length=100, null=True, description="发票号")

    # 审核信息
    reviewer_id = fields.IntField(null=True, description="审核人ID")
    reviewer_name = fields.CharField(max_length=100, null=True, description="审核人姓名")
    review_time = fields.DatetimeField(null=True, description="审核时间")
    review_status = fields.CharField(max_length=20, default="草稿", description="审核状态")
    review_remarks = fields.TextField(null=True, description="审核备注")

    notes = fields.TextField(null=True, description="备注")
    attachments = fields.JSONField(null=True, description="附件列表")
    is_active = fields.BooleanField(default=True, description="是否有效")
    deleted_at = fields.DatetimeField(null=True, description="删除时间")

    class Meta:
        table = "apps_kuaicaiwu_payables"
        table_description = "轻管理会计 - 应付单"
        indexes = [
            ("tenant_id", "supplier_id"),
            ("tenant_id", "source_id"),
            ("status",),
            ("due_date",),
            ("business_date",),
        ]

    class PydanticMeta:
        exclude = ["deleted_at"]
