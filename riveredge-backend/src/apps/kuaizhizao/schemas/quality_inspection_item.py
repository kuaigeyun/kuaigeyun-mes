"""质检项 Schema"""

from typing import Any, Dict, List, Optional

from pydantic import Field, field_validator, model_validator

from core.schemas.base import BaseSchema
from apps.kuaizhizao.schemas.equipment_ops import AuditActorFields
from apps.kuaizhizao.services.inspection_step_spec import (
    format_acceptance_criteria,
    format_sampling_criteria,
    normalize_value_spec,
    normalize_value_type,
    validate_plan_step_dict,
)


class QualityInspectionItemBase(BaseSchema):
    item_code: Optional[str] = Field(None, max_length=50, description="质检项编码")
    item_name: str = Field(..., max_length=200, description="检验项目名称")
    inspection_method: Optional[str] = Field(None, max_length=200, description="检验方法")
    acceptance_criteria: Optional[str] = Field(None, description="合格标准")
    value_type: str = Field("boolean", max_length=20, description="值类型")
    value_spec: Optional[Dict[str, Any]] = Field(None, description="类型规格 JSON")
    sampling_type: str = Field("full", max_length=20, description="抽样方式（full/sampling）")
    remarks: Optional[str] = Field(None, description="备注")
    is_active: bool = Field(True, description="是否启用")

    @field_validator("value_type")
    @classmethod
    def validate_value_type(cls, v: str) -> str:
        return normalize_value_type(v)

    @model_validator(mode="after")
    def normalize_item_spec(self) -> "QualityInspectionItemBase":
        vt = normalize_value_type(self.value_type)
        spec = normalize_value_spec(vt, self.value_spec)
        object.__setattr__(self, "value_type", vt)
        object.__setattr__(self, "value_spec", spec)
        step_like = {
            "inspection_item": self.item_name,
            "value_type": vt,
            "value_spec": spec,
            "sampling_type": self.sampling_type,
        }
        auto = format_acceptance_criteria(vt, spec)
        if self.sampling_type == "sampling":
            sampling_text = format_sampling_criteria(spec)
            auto = " / ".join(x for x in [auto, sampling_text] if x)
        if auto:
            object.__setattr__(self, "acceptance_criteria", auto)
        validate_plan_step_dict({**step_like, "acceptance_criteria": self.acceptance_criteria})
        return self


class QualityInspectionItemCreate(QualityInspectionItemBase):
    pass


class QualityInspectionItemUpdate(BaseSchema):
    item_code: Optional[str] = Field(None, max_length=50)
    item_name: Optional[str] = Field(None, max_length=200)
    inspection_method: Optional[str] = Field(None, max_length=200)
    acceptance_criteria: Optional[str] = None
    value_type: Optional[str] = Field(None, max_length=20)
    value_spec: Optional[Dict[str, Any]] = None
    sampling_type: Optional[str] = Field(None, max_length=20)
    remarks: Optional[str] = None
    is_active: Optional[bool] = None


class QualityInspectionItemResponse(QualityInspectionItemBase, AuditActorFields):
    id: int

    class Config:
        from_attributes = True


class QualityInspectionItemListEnvelope(BaseSchema):
    items: List[QualityInspectionItemResponse]
    total: int
    skip: int
    limit: int


class QualityInspectionItemFromStepCreate(BaseSchema):
    """从方案步骤另存为质检项"""

    item_code: Optional[str] = Field(None, max_length=50)
    item_name: Optional[str] = Field(None, max_length=200, description="默认取步骤 inspection_item")
    inspection_method: Optional[str] = Field(None, max_length=200)
    acceptance_criteria: Optional[str] = None
    value_type: Optional[str] = Field(None, max_length=20)
    value_spec: Optional[Dict[str, Any]] = None
    sampling_type: Optional[str] = Field(None, max_length=20)
    remarks: Optional[str] = None
    is_active: bool = True