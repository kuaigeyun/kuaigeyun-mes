"""
生产入库通知单模型

生产通知仓库收货，不直接动库存。来源为工单。

Author: RiverEdge Team
Date: 2026-11-29
"""

from tortoise import fields
from core.models.base import BaseModel


class ProductionInboundNotice(BaseModel):
    """生产入库通知单"""

    tenant_id = fields.IntField(description="租户ID")
    notice_code = fields.CharField(max_length=50, db_index=True, description="通知单编码")

    work_order_id = fields.IntField(description="工单ID")
    work_order_code = fields.CharField(max_length=50, description="工单编码")

    product_id = fields.IntField(null=True, description="产品物料ID")
    product_code = fields.CharField(max_length=50, null=True, description="产品物料编码")
    product_name = fields.CharField(max_length=200, null=True, description="产品物料名称")

    department_id = fields.IntField(null=True, description="部门ID")
    department_name = fields.CharField(max_length=100, null=True, description="部门名称")

    warehouse_id = fields.IntField(null=True, description="入库仓库ID")
    warehouse_name = fields.CharField(max_length=100, null=True, description="入库仓库名称")

    planned_inbound_date = fields.DateField(null=True, description="计划入库日期")

    status = fields.CharField(max_length=20, default="待入库", description="通知状态")
    review_status = fields.CharField(max_length=20, default="草稿", description="审核状态")
    notified_at = fields.DatetimeField(null=True, description="通知仓库时间")

    finished_goods_receipt_id = fields.IntField(null=True, description="成品入库单ID")
    finished_goods_receipt_code = fields.CharField(max_length=50, null=True, description="成品入库单编码")
    semi_finished_goods_receipt_id = fields.IntField(null=True, description="半成品入库单ID")
    semi_finished_goods_receipt_code = fields.CharField(max_length=50, null=True, description="半成品入库单编码")
    related_receipt_ids = fields.JSONField(null=True, description="关联入库单列表")

    total_quantity = fields.DecimalField(max_digits=12, decimal_places=4, default=0, description="总数量")

    notes = fields.TextField(null=True, description="备注")
    attachments = fields.JSONField(null=True, description="附件列表")
    is_active = fields.BooleanField(default=True, description="是否有效")
    deleted_at = fields.DatetimeField(null=True, description="删除时间")

    class Meta:
        table = "apps_kuaizhizao_production_inbound_notices"
        table_description = "快格轻制造 - 生产入库通知单"
        indexes = [
            ("tenant_id",),
            ("notice_code",),
            ("work_order_id",),
            ("status",),
        ]

    class PydanticMeta:
        exclude = ["deleted_at"]