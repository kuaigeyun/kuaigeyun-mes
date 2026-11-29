"""
质检项主数据模型

供质检方案步骤引用，减少重复录入。
"""

from tortoise import fields

from core.models.base import BaseModel


class QualityInspectionItem(BaseModel):
    """质检项（检验项目模板）"""

    class Meta:
        table = "apps_kuaizhizao_quality_inspection_items"
        table_description = "快格轻制造 - 质检项"
        indexes = [
            ("tenant_id",),
            ("item_code",),
            ("is_active",),
            ("created_at",),
        ]

    id = fields.IntField(pk=True, description="主键ID")
    item_code = fields.CharField(max_length=50, description="质检项编码")
    item_name = fields.CharField(max_length=200, description="检验项目名称")
    inspection_method = fields.CharField(max_length=200, null=True, description="检验方法")
    acceptance_criteria = fields.TextField(null=True, description="合格标准")
    value_type = fields.CharField(
        max_length=20,
        default="boolean",
        description="值类型（boolean/single_select/multi_select/text/numeric）",
    )
    value_spec = fields.JSONField(null=True, description="类型规格 JSON")
    sampling_type = fields.CharField(max_length=20, default="full", description="抽样方式（full/sampling）")
    remarks = fields.TextField(null=True, description="备注")
    is_active = fields.BooleanField(default=True, description="是否启用")
    deleted_at = fields.DatetimeField(null=True, description="删除时间（软删除）")

    def __str__(self):
        return f"质检项 - {self.item_name} ({self.item_code})"