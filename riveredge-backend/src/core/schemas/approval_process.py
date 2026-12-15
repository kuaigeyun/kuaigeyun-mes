"""
审批流程 Schema 模块

定义审批流程相关的 Pydantic Schema，用于数据验证和序列化。
"""

from pydantic import BaseModel, Field, ConfigDict, field_validator
from typing import Optional, Dict, Any
from datetime import datetime
from uuid import UUID

from core.schemas.json_coercion import (
    normalize_json_object_field,
    normalize_optional_json_object_field,
)


class ApprovalProcessBase(BaseModel):
    """审批流程基础 Schema"""
    name: str = Field(..., max_length=100, description="流程名称")
    code: str = Field(..., max_length=50, description="流程代码")
    description: Optional[str] = Field(None, description="流程描述")
    nodes: Dict[str, Any] = Field(..., description="流程节点配置（ProFlow 设计）")
    config: Dict[str, Any] = Field(..., description="流程配置")
    is_active: bool = Field(True, description="是否启用")

    @field_validator("nodes", "config", mode="before")
    @classmethod
    def _coerce_nodes_config(cls, v: Any) -> Dict[str, Any]:
        return normalize_json_object_field(v)


class ApprovalProcessCreate(ApprovalProcessBase):
    """创建审批流程 Schema"""

    category_uuid: Optional[UUID] = Field(None, description="所属分类 UUID（可选）")


class ApprovalProcessUpdate(BaseModel):
    """更新审批流程 Schema"""
    name: Optional[str] = Field(None, max_length=100, description="流程名称")
    description: Optional[str] = Field(None, description="流程描述")
    nodes: Optional[Dict[str, Any]] = Field(None, description="流程节点配置")
    config: Optional[Dict[str, Any]] = Field(None, description="流程配置")
    is_active: Optional[bool] = Field(None, description="是否启用")
    category_uuid: Optional[UUID] = Field(None, description="所属分类 UUID（可选，传 null 清除分类）")

    @field_validator("nodes", "config", mode="before")
    @classmethod
    def _coerce_optional_json(cls, v: Any) -> Any:
        return normalize_optional_json_object_field(v)


class AuditSwitchToggleRequest(BaseModel):
    """配置中心审核开关"""
    is_active: bool = Field(..., description="是否启用审核")


class PendingApprovalDocument(BaseModel):
    """仍在审批中、因此拦住改流程的单据。"""

    instance_id: int = Field(..., description="审批实例 ID")
    title: str = Field("", description="审批标题")
    document_code: str = Field("", description="单据编号")
    document_status: str = Field("", description="单据状态")


class ApprovalProcessResponse(ApprovalProcessBase):
    """审批流程响应 Schema"""
    uuid: UUID = Field(..., description="审批流程UUID")
    tenant_id: int = Field(..., description="组织ID")
    version: int = Field(1, description="流程版本")
    published_version: int = Field(1, description="已发布版本")
    draft_nodes: Optional[Dict[str, Any]] = Field(None, description="草稿节点")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    category_uuid: Optional[UUID] = Field(None, description="所属分类 UUID")
    category_name: Optional[str] = Field(None, description="所属分类名称")
    pending_instance_count: int = Field(
        0,
        description="进行中审批实例数；大于 0 时不可修改或发布流程图",
    )
    pending_documents: list[PendingApprovalDocument] = Field(
        default_factory=list,
        description="仍拦住改流程的单据；已删除单据不在此列",
    )

    @field_validator("draft_nodes", mode="before")
    @classmethod
    def _coerce_draft_nodes(cls, v: Any) -> Any:
        return normalize_optional_json_object_field(v)
    
    model_config = ConfigDict(from_attributes=True)

