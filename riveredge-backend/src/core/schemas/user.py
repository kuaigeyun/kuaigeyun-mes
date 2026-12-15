"""
用户 Schema 模块（扩展）

定义用户相关的 Pydantic Schema，用于账户管理 API 请求和响应验证。
扩展自 infra.schemas.user，添加部门、职位、角色关联字段。
"""

from datetime import datetime
from typing import Optional, List, Union

from pydantic import BaseModel, Field, EmailStr, ConfigDict, field_validator

# 导入基础用户 Schema
from infra.schemas.user import UserBase, UserCreate as SoilUserCreate, UserUpdate as SoilUserUpdate, UserResponse as SoilUserResponse


class UserCreateRequest(BaseModel):
    """
    用户创建请求 Schema（前端请求体）

    用于前端创建用户的请求数据，不包含 tenant_id（由后端自动获取）。
    """
    username: str = Field(..., min_length=2, max_length=50, description="用户名（2-50 字符）")
    email: Optional[str] = Field(None, description="用户邮箱（可选）")
    password: str = Field(..., min_length=1, max_length=128, description="登录密码")
    full_name: Optional[str] = Field(None, max_length=100, description="用户全名（可选）")
    phone: str = Field(..., pattern=r'^1[3-9]\d{9}$', description="手机号（必填）")
    department_uuid: Optional[str] = Field(None, description="所属部门UUID（可选）")
    position_uuid: Optional[str] = Field(None, description="所属岗位UUID（可选）")
    employee_number: Optional[str] = Field(None, max_length=50, description="金蝶人员工号（可选）")
    gender: Optional[str] = Field(None, max_length=10, description="性别")
    supervisor_uuid: Optional[str] = Field(None, description="直接上级用户UUID（可选）")
    person_category: Optional[str] = Field(None, max_length=32, description="人员类型")
    employment_status: Optional[str] = Field(None, max_length=32, description="人员使用状态")
    secondary_department_uuids: Optional[List[str]] = Field(
        None, description="兼职部门UUID列表（不含主部门）"
    )
    avatar: Optional[str] = Field(None, max_length=36, description="证件照，用户头像文件UUID")

    @field_validator('email')
    @classmethod
    def validate_email(cls, v):
        """验证邮箱字段，允许空值"""
        if v is None or v == "":
            return None
        # 如果提供了值，则验证邮箱格式
        if '@' not in v:
            raise ValueError('邮箱格式不正确，必须包含@符号')
        return v
    role_uuids: Optional[List[str]] = Field(None, description="角色UUID列表（可选）")
    is_active: bool = Field(default=True, description="是否激活")
    is_tenant_admin: bool = Field(default=False, description="是否为组织管理员")

    @field_validator("username")
    @classmethod
    def validate_username_not_reserved(cls, v: str) -> str:
        from infra.domain.security.reserved_username import assert_tenant_user_username_allowed

        return assert_tenant_user_username_allowed(v)


class UserCreate(SoilUserCreate):
    """
    用户创建 Schema（扩展）

    扩展自 infra.schemas.user.UserCreate，添加部门、职位、角色关联字段。
    用于内部服务调用，包含完整的字段验证。
    """
    department_uuid: Optional[str] = Field(None, description="所属部门UUID（可选）")
    position_uuid: Optional[str] = Field(None, description="所属岗位UUID（可选）")
    role_uuids: Optional[List[str]] = Field(None, description="角色UUID列表（可选）")
    employee_number: Optional[str] = Field(None, max_length=50, description="金蝶人员工号（可选）")
    gender: Optional[str] = Field(None, max_length=10, description="性别")
    supervisor_uuid: Optional[str] = Field(None, description="直接上级用户UUID")
    person_category: Optional[str] = Field(None, max_length=32, description="人员类型")
    employment_status: Optional[str] = Field(None, max_length=32, description="人员使用状态")
    secondary_department_uuids: Optional[List[str]] = Field(
        None, description="兼职部门UUID列表（不含主部门）"
    )
    avatar: Optional[str] = Field(None, max_length=36, description="证件照，用户头像文件UUID")

    @field_validator("avatar", mode="before")
    @classmethod
    def blank_avatar_to_none(cls, v):
        if v is None:
            return None
        if isinstance(v, str) and not v.strip():
            return None
        return str(v).strip() if isinstance(v, str) else v


class UserUpdate(SoilUserUpdate):
    """
    用户更新 Schema（扩展）
    
    扩展自 infra.schemas.user.UserUpdate，添加部门、职位、角色关联字段。
    
    Attributes:
        department_uuid: 所属部门UUID（可选，可以修改）
        position_uuid: 所属职位UUID（可选，可以修改）
        role_uuids: 角色UUID列表（可选，可以修改）
    """
    department_uuid: Optional[str] = Field(None, description="所属部门UUID（可选，可以修改）")
    position_uuid: Optional[str] = Field(None, description="所属岗位UUID（可选，可以修改）")
    role_uuids: Optional[List[str]] = Field(None, description="角色UUID列表（可选，可以修改）")
    employee_number: Optional[str] = Field(None, max_length=50, description="金蝶人员工号")
    gender: Optional[str] = Field(None, max_length=10, description="性别")
    supervisor_uuid: Optional[str] = Field(None, description="直接上级用户UUID")
    person_category: Optional[str] = Field(None, max_length=32, description="人员类型")
    employment_status: Optional[str] = Field(None, max_length=32, description="人员使用状态")
    secondary_department_uuids: Optional[List[str]] = Field(
        None, description="兼职部门UUID列表（不含主部门）"
    )
    avatar: Optional[str] = Field(None, max_length=36, description="证件照，用户头像文件UUID")

    @field_validator("avatar", mode="before")
    @classmethod
    def blank_avatar_to_none(cls, v):
        if v is None:
            return None
        if isinstance(v, str) and not v.strip():
            return None
        return str(v).strip() if isinstance(v, str) else v


class UserUpdateRequest(UserUpdate):
    """用户更新请求 Schema（前端 PUT 请求体）。"""

    @field_validator("username")
    @classmethod
    def validate_username_not_reserved(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        from infra.domain.security.reserved_username import assert_tenant_user_username_in_update_request

        return assert_tenant_user_username_in_update_request(v)


class UserResponse(SoilUserResponse):
    """
    用户响应 Schema（扩展）
    
    扩展自 infra.schemas.user.UserResponse，添加部门、职位、角色关联信息。
    
    Attributes:
        department_id: 所属部门ID（内部使用）
        department: 部门信息（如果关联）
        position_id: 所属职位ID（内部使用）
        position: 职位信息（如果关联）
        roles: 角色列表（如果关联）
    """
    department_id: Optional[int] = Field(None, description="所属部门ID（内部使用）")
    department_uuid: Optional[str] = Field(None, description="所属部门UUID（前端表单回填）")
    department: Optional[dict] = Field(None, description="部门信息（如果关联）")
    position_id: Optional[int] = Field(None, description="所属职位ID（内部使用）")
    position_uuid: Optional[str] = Field(None, description="所属职位UUID（前端表单回填）")
    position: Optional[dict] = Field(None, description="职位信息（如果关联）")
    roles: Optional[List[dict]] = Field(None, description="角色列表（如果关联）")
    avatar: Optional[str] = Field(None, description="头像文件UUID")
    employee_number: Optional[str] = Field(None, description="金蝶人员工号")
    gender: Optional[str] = Field(None, description="性别")
    supervisor_uuid: Optional[str] = Field(None, description="直接上级用户UUID")
    supervisor: Optional[dict] = Field(None, description="直接上级摘要")
    person_category: Optional[str] = Field(None, description="人员类型")
    employment_status: Optional[str] = Field(None, description="人员使用状态")
    secondary_departments: Optional[List[dict]] = Field(None, description="兼职部门列表")

    model_config = ConfigDict(from_attributes=True)


class UserOauthBindings(BaseModel):
    """用户第三方扫码登录是否已绑定（列表角标用，不含联系方式手填字段）。"""

    wecom: bool = Field(False, description="是否已绑定企业微信")
    dingtalk: bool = Field(False, description="是否已绑定钉钉")
    feishu: bool = Field(False, description="是否已绑定飞书")


class UserListItem(BaseModel):
    """
    用户列表项 Schema

    用于用户列表响应。

    **注意**: 遵循自增ID+UUID混合方案，只对外暴露UUID。
    """
    id: int = Field(..., description="用户 ID（自增主键，内部关联使用）")
    uuid: str = Field(..., description="用户UUID（对外暴露，业务标识）")
    username: str = Field(..., description="用户名")
    avatar: Optional[str] = Field(None, description="头像文件UUID")
    email: Optional[str] = Field(None, description="用户邮箱")
    full_name: Optional[str] = Field(None, description="用户全名")
    phone: Optional[str] = Field(None, description="手机号")
    employee_number: Optional[str] = Field(None, description="金蝶人员工号")
    gender: Optional[str] = Field(None, description="性别")
    person_category: Optional[str] = Field(None, description="人员类型")
    employment_status: Optional[str] = Field(None, description="人员使用状态")
    is_active: bool = Field(..., description="是否激活")
    is_tenant_admin: bool = Field(..., description="是否为组织管理员")
    department_uuid: Optional[str] = Field(None, description="所属部门UUID（用于显示）")
    department: Optional[dict] = Field(None, description="部门信息（如果关联）")
    position_uuid: Optional[str] = Field(None, description="所属职位UUID（用于显示）")
    position: Optional[dict] = Field(None, description="职位信息（如果关联）")
    roles: Optional[List[dict]] = Field(None, description="角色列表（如果关联）")
    oauth_bindings: Optional[UserOauthBindings] = Field(
        None, description="企微/钉钉/飞书扫码登录绑定标志"
    )
    last_login: Optional[datetime] = Field(None, description="最后登录时间")
    created_at: datetime = Field(..., description="创建时间")
    updated_at: datetime = Field(..., description="更新时间")
    created_by_name: Optional[str] = Field(None, description="创建人姓名")
    updated_by_name: Optional[str] = Field(None, description="更新人姓名")

    model_config = ConfigDict(from_attributes=True)


class UserListResponse(BaseModel):
    """
    用户列表响应 Schema
    
    用于返回用户列表，包含分页信息。
    """
    items: List[UserListItem] = Field(..., description="用户列表")
    total: int = Field(..., description="总记录数")
    page: int = Field(..., description="当前页码")
    page_size: int = Field(..., description="每页数量")


class UserImport(BaseModel):
    """
    用户导入 Schema
    
    用于批量导入用户的请求数据。
    """
    users: List[dict] = Field(..., description="用户数据列表")


class UserExport(BaseModel):
    """
    用户导出 Schema
    
    用于导出用户的筛选条件。
    """
    keyword: Optional[str] = Field(None, description="关键词搜索")
    department_uuid: Optional[str] = Field(None, description="部门UUID筛选")
    position_uuid: Optional[str] = Field(None, description="职位UUID筛选")
    is_active: Optional[bool] = Field(None, description="是否激活筛选")
    is_tenant_admin: Optional[bool] = Field(None, description="是否组织管理员筛选")

