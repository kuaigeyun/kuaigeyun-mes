"""
借料单明细模型

提供借料单明细数据模型定义。

Author: RiverEdge Team
Date: 2026-02-19
"""

from tortoise import fields
from core.models.base import BaseModel
from apps.kuaizhizao.models.mixins.document_line_dual_quantity import (
    DocumentLineDualQuantityMixin,
)


class MaterialBorrowItem(DocumentLineDualQuantityMixin, BaseModel):
    """
    借料单明细

    用于记录借料单中每个物料的详细信息
    """
    tenant_id = fields.IntField(description="租户ID")
    borrow_id = fields.IntField(description="借料单ID")

    # 物料信息
    material_id = fields.IntField(description="物料ID")
    material_code = fields.CharField(max_length=50, description="物料编码")
    material_name = fields.CharField(max_length=200, description="物料名称")
    material_spec = fields.CharField(max_length=200, null=True, description="物料规格")
    material_unit = fields.CharField(max_length=20, description="物料单位")

    # 借出数量与归还数量
    borrow_quantity = fields.DecimalField(max_digits=12, decimal_places=4, description="借出数量")
    returned_quantity = fields.DecimalField(max_digits=12, decimal_places=4, default=0, description="已归还数量")

    # 仓库信息
    warehouse_id = fields.IntField(description="仓库ID")
    warehouse_name = fields.CharField(max_length=100, description="仓库名称")
    location_id = fields.IntField(null=True, description="库位ID")
    location_code = fields.CharField(max_length=50, null=True, description="库位编码")

    status = fields.CharField(max_length=20, default="待借出", description="借料状态")
    borrow_time = fields.DatetimeField(null=True, description="实际借出时间")

    batch_number = fields.CharField(max_length=50, null=True, description="批次号")
    expiry_date = fields.DateField(null=True, description="到期日期")
    serial_numbers = fields.JSONField(null=True, description="序列号列表（JSON数组）")
    notes = fields.TextField(null=True, description="备注")

    class Meta:
        table = "apps_kuaizhizao_material_borrow_items"
        table_description = "快格轻制造 - 借料单明细"
        indexes = [
            ("tenant_id", "borrow_id"),
            ("material_id",),
            ("warehouse_id",),
        ]
