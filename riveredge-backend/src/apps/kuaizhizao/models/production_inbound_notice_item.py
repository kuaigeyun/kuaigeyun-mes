"""
生产入库通知单明细模型
"""

from tortoise import fields
from core.models.base import BaseModel
from apps.kuaizhizao.models.mixins.document_line_partner_material import (
    DocumentLinePartnerMaterialSnapshotMixin,
)


class ProductionInboundNoticeItem(DocumentLinePartnerMaterialSnapshotMixin, BaseModel):
    """生产入库通知单明细"""

    tenant_id = fields.IntField(description="租户ID")
    notice_id = fields.IntField(description="通知单ID")

    material_id = fields.IntField(description="物料ID")
    material_code = fields.CharField(max_length=50, description="物料编码")
    material_name = fields.CharField(max_length=200, description="物料名称")
    material_spec = fields.CharField(max_length=200, null=True, description="物料规格")
    material_unit = fields.CharField(max_length=20, description="物料单位")

    notice_quantity = fields.DecimalField(max_digits=12, decimal_places=4, description="通知数量")
    receipt_kind = fields.CharField(
        max_length=32,
        default="finished_goods",
        description="入库类型 finished_goods | semi_finished_goods",
    )

    warehouse_id = fields.IntField(null=True, description="行入库仓库ID")
    warehouse_name = fields.CharField(max_length=100, null=True, description="行入库仓库名称")
    location_id = fields.IntField(null=True, description="库位ID")
    location_code = fields.CharField(max_length=50, null=True, description="库位编码")

    work_order_reporting_id = fields.IntField(null=True, description="来源报工记录ID")

    notes = fields.TextField(null=True, description="备注")

    class Meta:
        table = "apps_kuaizhizao_production_inbound_notice_items"
        table_description = "快格轻制造 - 生产入库通知单明细"
        indexes = [
            ("tenant_id", "notice_id"),
            ("material_id",),
            ("warehouse_id",),
        ]