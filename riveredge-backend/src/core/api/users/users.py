"""
用户管理 API 路由

提供用户的 CRUD 操作、导入导出和批量操作功能。
"""

import os
from typing import Optional, List, Any
from fastapi import APIRouter, Depends, HTTPException, status, Query, UploadFile, File, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from core.schemas.user import (
    UserCreate,
    UserCreateRequest,
    UserUpdate,
    UserResponse,
    UserListResponse,
)
from core.schemas.user_display import (
    UserDisplayListResponse,
    UserDisplayResolveRequest,
    UserDisplayResolveResponse,
    UserFullNameCollisionResponse,
)
from core.services.user.user_display_service import UserDisplayService
from core.services.user.user_service import UserService
from core.api.deps.deps import get_current_user, get_current_tenant
from core.api.deps.access import require_permission_codes
from core.api.deps.reference_display_access import require_reference_display_access
from core.api.deps.service_helpers import get_user_service_with_fallback
from core.services.interfaces.service_interface import UserServiceInterface
from infra.schemas.auth import WebAuthnRegisterFinalizeRequest
from infra.api.deps.deps import get_current_user as soil_get_current_user
from infra.api.deps.services import get_biometric_service
from infra.models.user import User
from infra.exceptions.exceptions import NotFoundError, ValidationError, AuthorizationError


def model_to_response(model_obj, response_class, **extra_fields):
    """
    将模型对象转换为响应对象，自动排除id字段

    Args:
        model_obj: Tortoise模型实例
        response_class: 响应Schema类
        **extra_fields: 额外的字段

    Returns:
        响应对象实例
    """
    obj_dict = model_obj.__dict__.copy()
    # 移除内部ID字段，只保留UUID
    if 'id' in obj_dict:
        del obj_dict['id']
    # 移除将由 extra_fields 传入的键，避免把 Tortoise 关联对象传入 Pydantic
    for key in extra_fields:
        obj_dict.pop(key, None)

    # 创建响应对象
    response = response_class(**obj_dict)

    # 设置额外字段
    for key, value in extra_fields.items():
        setattr(response, key, value)

    return response


async def _user_to_response(user) -> UserResponse:
    """
    将 User 模型转为 UserResponse，预加载并序列化 department、position、roles。
    避免直接把 Tortoise 关联对象传给 Pydantic 导致的 ValidationError。
    同时写入 department_uuid、position_uuid 供前端编辑表单回填。
    """
    await user.fetch_related("roles", "department", "position")
    department_data = None
    department_uuid = None
    if user.department:
        department_data = {
            "uuid": user.department.uuid,
            "name": user.department.name,
            "code": user.department.code,
        }
        department_uuid = user.department.uuid
    position_data = None
    position_uuid = None
    if user.position:
        position_data = {
            "uuid": user.position.uuid,
            "name": user.position.name,
            "code": user.position.code,
        }
        position_uuid = user.position.uuid
    roles_list = await user.roles.all()
    roles_data = [
        {
            "uuid": r.uuid,
            "name": r.name,
            "code": r.code,
            "role_type": (getattr(r, "role_type", None) or "").strip().lower() or None,
        }
        for r in roles_list
    ]
    supervisor_data = None
    supervisor_uuid = None
    if user.supervisor_id:
        sup = await User.get_or_none(id=int(user.supervisor_id), tenant_id=user.tenant_id)
        if sup:
            supervisor_uuid = sup.uuid
            supervisor_data = {
                "uuid": sup.uuid,
                "username": sup.username,
                "full_name": sup.full_name,
                "employee_number": sup.employee_number,
            }
    from core.services.user.user_department_assignment_service import (
        UserDepartmentAssignmentService,
    )

    secondary_rows = await UserDepartmentAssignmentService.list_secondary_departments(
        int(user.tenant_id), int(user.id)
    )
    secondary_departments = [
        {"uuid": d.uuid, "name": d.name, "code": d.code} for d in secondary_rows
    ]
    return model_to_response(
        user,
        UserResponse,
        department=department_data,
        department_uuid=department_uuid,
        position=position_data,
        position_uuid=position_uuid,
        roles=roles_data,
        supervisor_uuid=supervisor_uuid,
        supervisor=supervisor_data,
        secondary_departments=secondary_departments,
    )

router = APIRouter(prefix="/users", tags=["Core - Users"])


class UserImportRequest(BaseModel):
    """
    用户导入请求 Schema
    
    接收前端 uni_import 组件传递的二维数组数据。
    """
    data: List[List[Any]] = Field(..., description="二维数组数据（第一行为表头，第二行为示例数据，从第三行开始为实际数据）")
    auto_create_references: bool = Field(
        False,
        description="为 true 时自动按编码规则创建不存在的部门/职位/角色；为 false 时缺失则该行失败",
    )


class UserImportPreviewResponse(BaseModel):
    """用户导入预览：缺失的部门/职位/角色"""
    missing_departments: List[str] = Field(default_factory=list)
    missing_positions: List[str] = Field(default_factory=list)
    missing_roles: List[str] = Field(default_factory=list)
    has_missing: bool = False


class UserResetPasswordRequest(BaseModel):
    """
    重置用户密码请求 Schema
    """
    password: Optional[str] = Field(None, description="新密码，如果不提供则使用默认密码")


class UserResetPasswordResponse(BaseModel):
    user: UserResponse
    temporary_password: Optional[str] = Field(
        None,
        description="未指定新密码时自动生成的口令明文（简易为策略合规默认密码；加强为临时密码）",
    )
    must_change_password: bool = Field(
        False,
        description="是否要求用户下次登录修改密码（加强模式自动生成时为 true）",
    )


class UserBatchDeleteRequest(BaseModel):
    """批量删除用户请求"""
    user_uuids: List[str] = Field(..., min_length=1, description="用户 UUID 列表")


class UserBatchDeleteErrorItem(BaseModel):
    uuid: str
    message: str


class UserBatchDeleteResponse(BaseModel):
    success_count: int
    failure_count: int
    errors: List[UserBatchDeleteErrorItem] = Field(default_factory=list)


@router.post("/batch-delete", response_model=UserBatchDeleteResponse)
async def batch_delete_users(
    request: UserBatchDeleteRequest,
    _auth: object = Depends(require_permission_codes("system:user:delete")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    批量删除用户（软删除）

    平台管理员、当前登录用户等不可删除的条目计入 failure_count 与 errors。
    """
    result = await UserService.batch_delete_users(
        tenant_id=tenant_id,
        user_uuids=request.user_uuids,
        current_user_id=current_user.id,
    )
    return UserBatchDeleteResponse(
        success_count=result["success_count"],
        failure_count=result["failure_count"],
        errors=[UserBatchDeleteErrorItem(**item) for item in result["errors"]],
    )


class UserBatchUpdateRequest(BaseModel):
    """批量更新用户请求（部门 / 职位 / 角色 / 启用状态，至少一项）"""

    user_uuids: List[str] = Field(..., min_length=1, description="用户 UUID 列表")
    department_uuid: Optional[str] = Field(None, description="部门 UUID；传空字符串可清空")
    position_uuid: Optional[str] = Field(None, description="职位 UUID；传空字符串可清空")
    role_uuids: Optional[List[str]] = Field(None, description="角色 UUID 列表；传空列表可清空")
    is_active: Optional[bool] = Field(None, description="是否启用")


class UserBatchStatusRequest(BaseModel):
    """批量启用 / 停用用户"""

    user_uuids: List[str] = Field(..., min_length=1, description="用户 UUID 列表")
    is_active: bool = Field(..., description="是否启用")


class UserBatchUpdateErrorItem(BaseModel):
    uuid: str
    message: str


class UserBatchUpdateResponse(BaseModel):
    success_count: int
    failure_count: int
    errors: List[UserBatchUpdateErrorItem] = Field(default_factory=list)


@router.post("/batch-update", response_model=UserBatchUpdateResponse)
async def batch_update_users(
    request: UserBatchUpdateRequest,
    _auth: object = Depends(require_permission_codes("system:user:update")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    批量设置部门、职位、角色或启用状态。

    请求体中出现的字段才会写入；单条失败计入 errors，其余继续。
    """
    patch_kwargs: dict = {}
    if "department_uuid" in request.model_fields_set:
        patch_kwargs["department_uuid"] = request.department_uuid or None
    if "position_uuid" in request.model_fields_set:
        patch_kwargs["position_uuid"] = request.position_uuid or None
    if "role_uuids" in request.model_fields_set:
        patch_kwargs["role_uuids"] = list(request.role_uuids or [])
    if "is_active" in request.model_fields_set:
        patch_kwargs["is_active"] = request.is_active

    if not patch_kwargs:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="批量更新至少需要提供部门、职位、角色或启用状态之一",
        )

    try:
        result = await UserService.batch_update_users(
            tenant_id=tenant_id,
            user_uuids=request.user_uuids,
            data=UserUpdate(**patch_kwargs),
            current_user_id=current_user.id,
            current_user=current_user,
        )
    except ValidationError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(e),
        ) from e

    return UserBatchUpdateResponse(
        success_count=result["success_count"],
        failure_count=result["failure_count"],
        errors=[UserBatchUpdateErrorItem(**item) for item in result["errors"]],
    )


@router.post("/batch/status", response_model=UserBatchUpdateResponse)
async def batch_update_users_status(
    request: UserBatchStatusRequest,
    _auth: object = Depends(require_permission_codes("system:user:update")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """批量启用或停用用户。"""
    result = await UserService.batch_update_users(
        tenant_id=tenant_id,
        user_uuids=request.user_uuids,
        data=UserUpdate(is_active=request.is_active),
        current_user_id=current_user.id,
        current_user=current_user,
    )
    return UserBatchUpdateResponse(
        success_count=result["success_count"],
        failure_count=result["failure_count"],
        errors=[UserBatchUpdateErrorItem(**item) for item in result["errors"]],
    )


_require_user_picker_access = require_reference_display_access(
    "system:user",
    "缺少用户读或引用展示权限",
)


@router.get("/display-search", response_model=UserDisplayListResponse)
async def search_users_for_display(
    page: int = Query(1, ge=1, description="页码"),
    page_size: int = Query(50, ge=1, le=200, description="每页数量"),
    keyword: Optional[str] = Query(None, description="姓名或账号关键词"),
    department_uuid: Optional[str] = Query(None, description="部门 UUID 筛选"),
    position_uuid: Optional[str] = Query(None, description="岗位 UUID 筛选"),
    role_uuid: Optional[str] = Query(None, description="角色 UUID 筛选"),
    role_code: Optional[str] = Query(None, description="角色编码筛选（如 PRODUCTION_STAFF）"),
    is_active: Optional[bool] = Query(True, description="是否仅启用用户"),
    _auth: object = Depends(_require_user_picker_access),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    人员展示搜索（表单选人）。

    仅需 system:user:display 或 system:user:read，不返回人员管理所需的完整字段。
    """
    result = await UserDisplayService.search(
        tenant_id=tenant_id,
        page=page,
        page_size=page_size,
        keyword=keyword,
        department_uuid=department_uuid,
        position_uuid=position_uuid,
        role_uuid=role_uuid,
        role_code=role_code,
        is_active=is_active,
    )
    return UserDisplayListResponse(**result)


@router.post("/display-resolve", response_model=UserDisplayResolveResponse)
async def resolve_users_for_display(
    body: UserDisplayResolveRequest,
    _auth: object = Depends(_require_user_picker_access),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    按 ID/UUID 批量解析人员展示名（单据回显、编辑表单初始值）。
    """
    items = await UserDisplayService.resolve(
        tenant_id=tenant_id,
        user_ids=body.user_ids,
        user_uuids=body.user_uuids,
    )
    return UserDisplayResolveResponse(items=items)


@router.get("/full-name-collision-check", response_model=UserFullNameCollisionResponse)
async def check_user_full_name_collision(
    full_name: str = Query(..., min_length=1, max_length=100, description="待检查的姓名"),
    exclude_user_uuid: Optional[str] = Query(None, description="编辑时排除的用户 UUID"),
    _auth: object = Depends(require_permission_codes("system:user:read")),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    检查组织内是否存在同名用户（仅提示，不阻止保存）。

    用于人员表单引导管理员使用可区分的姓名，避免客户池等业务场景误判归属。
    """
    exclude_user_id: Optional[int] = None
    if exclude_user_uuid and str(exclude_user_uuid).strip():
        existing = await User.filter(
            uuid=str(exclude_user_uuid).strip(),
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        ).first()
        if existing:
            exclude_user_id = existing.id

    collisions = await UserDisplayService.find_full_name_collisions(
        tenant_id=tenant_id,
        full_name=full_name,
        exclude_user_id=exclude_user_id,
    )
    return UserFullNameCollisionResponse(
        collision=bool(collisions),
        users=[
            {
                "id": item.id,
                "uuid": item.uuid,
                "username": item.username,
                "full_name": item.full_name,
            }
            for item in collisions
        ],
    )


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    data: UserCreateRequest,
    _auth: object = Depends(require_permission_codes("system:user:create")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
    user_service: Any = Depends(get_user_service_with_fallback),
):
    """
    创建用户
    
    创建新用户并保存到数据库。如果用户名已存在，则抛出异常。
    
    ⚠️ 第三阶段改进：使用依赖注入获取服务，支持向后兼容
    
    Args:
        data: 用户创建数据
        current_user: 当前用户（依赖注入）
        tenant_id: 当前组织ID（依赖注入）
        user_service: 用户服务（依赖注入，如果未注册则回退到直接导入）
        
    Returns:
        UserResponse: 创建的用户对象
        
    Raises:
        HTTPException: 当用户名已存在时抛出
    """
    try:
        # 将请求数据转换为内部UserCreate对象，添加tenant_id
        user_create_data = UserCreate(
            username=data.username,
            email=data.email,
            password=data.password,
            full_name=data.full_name,
            phone=data.phone,
            tenant_id=tenant_id,  # 从依赖注入获取
            department_uuid=data.department_uuid,
            position_uuid=data.position_uuid,
            role_uuids=data.role_uuids,
            employee_number=data.employee_number,
            gender=data.gender,
            supervisor_uuid=data.supervisor_uuid,
            person_category=data.person_category,
            employment_status=data.employment_status,
            secondary_department_uuids=data.secondary_department_uuids,
            avatar=data.avatar,
            is_active=data.is_active if data.is_active is not None else True,
            is_tenant_admin=data.is_tenant_admin if data.is_tenant_admin is not None else False,
        )

        # ⚠️ 第三阶段改进：使用依赖注入的服务
        # user_service 可能是接口实现（实例）或类（回退情况）
        # 两种情况下调用方式相同（接口实现内部调用静态方法）
        user = await user_service.create_user(
            tenant_id=tenant_id,
            data=user_create_data,
            current_user_id=current_user.id,
            current_user=current_user,
        )
        
        # 重新加载关联数据
        await user.fetch_related('roles', 'department', 'position')

        # 准备关联数据
        department_data = None
        if user.department:
            department_data = {
                "uuid": user.department.uuid,
                "name": user.department.name,
                "code": user.department.code
            }

        position_data = None
        if user.position:
            position_data = {
                "uuid": user.position.uuid,
                "name": user.position.name,
                "code": user.position.code
            }

        roles_list = await user.roles.all()
        roles_data = [{
            "uuid": role.uuid,
            "name": role.name,
            "code": role.code
        } for role in roles_list]

        # 转换为响应格式
        return await _user_to_response(user)
    except ValidationError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(e)
        )
    except AuthorizationError as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(e)
        )


@router.get("", response_model=UserListResponse)
async def get_user_list(
    page: int = Query(1, ge=1, description="页码"),
    page_size: int = Query(20, ge=1, le=1000, description="每页数量"),
    keyword: Optional[str] = Query(None, description="关键词搜索"),
    username: Optional[str] = Query(None, description="用户名筛选"),
    email: Optional[str] = Query(None, description="邮箱筛选"),
    full_name: Optional[str] = Query(None, description="姓名筛选"),
    phone: Optional[str] = Query(None, description="手机号筛选"),
    department_uuid: Optional[str] = Query(None, description="部门UUID筛选"),
    position_uuid: Optional[str] = Query(None, description="职位UUID筛选"),
    is_active: Optional[bool] = Query(None, description="是否启用筛选"),
    is_tenant_admin: Optional[bool] = Query(None, description="是否组织管理员筛选"),
    _auth: object = Depends(require_permission_codes("system:user:read")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
    user_service: Any = Depends(get_user_service_with_fallback),  # ⚠️ 第三阶段改进：依赖注入
):
    """
    获取用户列表
    
    支持分页、关键词搜索和筛选。
    
    Args:
        page: 页码
        page_size: 每页数量
        keyword: 关键词搜索（搜索用户名、邮箱、姓名）
        department_uuid: 部门UUID筛选
        position_uuid: 职位UUID筛选
        is_active: 是否启用筛选
        is_tenant_admin: 是否组织管理员筛选
        current_user: 当前用户（依赖注入）
        tenant_id: 当前组织ID（依赖注入）
        
    Returns:
        UserListResponse: 用户列表响应
    """
    # ⚠️ 关键修复：处理平台超级管理员的虚拟User对象
    current_user_id = None
    try:
        if hasattr(current_user, '_is_infra_superadmin') and getattr(current_user, '_is_infra_superadmin', False):
            # 平台超级管理员使用infra_superadmin_id
            current_user_id = getattr(current_user, '_infra_superadmin_id', None)
            if current_user_id is None:
                current_user_id = getattr(current_user, 'id', None)
        else:
            # 普通用户直接使用id
            current_user_id = getattr(current_user, 'id', None)
        
        # 如果仍然无法获取id，记录错误
        if current_user_id is None:
            from loguru import logger
            logger.error(f"❌ 无法获取 current_user_id，current_user 类型: {type(current_user)}, 属性: {dir(current_user)}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="无法获取当前用户ID"
            )
    except HTTPException:
        raise
    except Exception as e:
        from loguru import logger
        logger.error(f"❌ 获取 current_user_id 时出错: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"获取当前用户ID失败: {str(e)}"
        )
    
    # ⚠️ 第三阶段改进：使用依赖注入的服务
    result = await user_service.get_user_list(
        tenant_id=tenant_id,
        page=page,
        page_size=page_size,
        keyword=keyword,
        username=username,
        email=email,
        full_name=full_name,
        phone=phone,
        department_uuid=department_uuid,
        position_uuid=position_uuid,
        is_active=is_active,
        is_tenant_admin=is_tenant_admin,
        current_user_id=current_user_id,
    )
    
    # 转换为响应格式
    from core.schemas.user import UserListItem
    items = [UserListItem.model_validate(item) for item in result["items"]]
    
    return UserListResponse(
        items=items,
        total=result["total"],
        page=result["page"],
        page_size=result["page_size"],
    )


@router.get("/export", response_class=FileResponse)
async def export_users(
    keyword: Optional[str] = Query(None, description="关键词搜索"),
    department_uuid: Optional[str] = Query(None, description="部门UUID筛选"),
    position_uuid: Optional[str] = Query(None, description="职位UUID筛选"),
    is_active: Optional[bool] = Query(None, description="是否激活筛选"),
    is_tenant_admin: Optional[bool] = Query(None, description="是否组织管理员筛选"),
    _auth: object = Depends(require_permission_codes("system:user:export")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    导出用户到 Excel

    根据筛选条件导出用户列表到 Excel 文件。

    Args:
        keyword: 关键词搜索
        department_uuid: 部门UUID筛选
        position_uuid: 职位UUID筛选
        is_active: 是否激活筛选
        is_tenant_admin: 是否组织管理员筛选
        current_user: 当前用户（依赖注入）
        tenant_id: 当前组织ID（依赖注入）

    Returns:
        FileResponse: Excel 文件下载响应

    Raises:
        HTTPException: 当导出失败时抛出
    """
    try:
        # 导出用户
        file_path = await UserService.export_users_to_excel(
            tenant_id=tenant_id,
            keyword=keyword,
            department_uuid=department_uuid,
            position_uuid=position_uuid,
            is_active=is_active,
            is_tenant_admin=is_tenant_admin,
            current_user_id=current_user.id
        )

        # 生成文件名
        filename = os.path.basename(file_path)

        # 返回文件下载响应
        return FileResponse(
            path=file_path,
            filename=filename,
            media_type="text/csv",
            headers={
                "Content-Disposition": f"attachment; filename={filename}"
            }
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"导出失败: {str(e)}"
        )


@router.get("/{user_uuid}", response_model=UserResponse)
async def get_user_detail(
    user_uuid: str,
    _auth: object = Depends(require_permission_codes("system:user:read")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    获取用户详情
    
    根据用户UUID获取用户详细信息。
    
    Args:
        user_uuid: 用户UUID
        current_user: 当前用户（依赖注入）
        tenant_id: 当前组织ID（依赖注入）
        
    Returns:
        UserResponse: 用户详情响应数据
        
    Raises:
        HTTPException: 当用户不存在时抛出
    """
    try:
        user = await UserService.get_user_detail(
            tenant_id=tenant_id,
            user_uuid=user_uuid,
            current_user_id=current_user.id
        )
        return await _user_to_response(user)
    except NotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )


@router.put("/{user_uuid}", response_model=UserResponse)
async def update_user(
    user_uuid: str,
    data: UserUpdate,
    _auth: object = Depends(require_permission_codes("system:user:update")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    更新用户
    
    根据用户UUID更新用户信息。
    
    Args:
        user_uuid: 用户UUID
        data: 用户更新数据
        current_user: 当前用户（依赖注入）
        tenant_id: 当前组织ID（依赖注入）
        
    Returns:
        UserResponse: 更新后的用户对象
        
    Raises:
        HTTPException: 当用户不存在或数据无效时抛出
    """
    try:
        user = await UserService.update_user(
            tenant_id=tenant_id,
            user_uuid=user_uuid,
            data=data,
            current_user_id=current_user.id,
            current_user=current_user,
        )
        return await _user_to_response(user)
    except AuthorizationError as e:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(e))
    except NotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )
    except ValidationError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(e)
        )


@router.delete("/{user_uuid}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_uuid: str,
    _auth: object = Depends(require_permission_codes("system:user:delete")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    删除用户（软删除）
    
    根据用户UUID删除用户。平台管理员和当前登录用户不可删除。
    
    Args:
        user_uuid: 用户UUID
        current_user: 当前用户（依赖注入）
        tenant_id: 当前组织ID（依赖注入）
        
    Raises:
        HTTPException: 当用户不存在或不可删除时抛出
    """
    try:
        await UserService.delete_user(
            tenant_id=tenant_id,
            user_uuid=user_uuid,
            current_user_id=current_user.id
        )
    except NotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )
    except ValidationError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(e)
        )


@router.post("/{user_uuid}/reset-password", response_model=UserResetPasswordResponse)
async def reset_user_password(
    user_uuid: str,
    data: Optional[UserResetPasswordRequest] = None,
    _auth: object = Depends(require_permission_codes("system:user:update")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    重置用户密码
    
    将指定用户的密码重置为新密码或默认密码。
    
    Args:
        user_uuid: 用户UUID
        data: 重置密码请求数据
        current_user: 当前用户（依赖注入）
        tenant_id: 当前组织ID（依赖注入）
        
    Returns:
        UserResponse: 更新后的用户对象
        
    Raises:
        HTTPException: 当用户不存在时抛出
    """
    try:
        new_password = data.password if data else None
        user, temporary_password = await UserService.reset_password(
            tenant_id=tenant_id,
            user_uuid=user_uuid,
            new_password=new_password,
            current_user_id=current_user.id
        )
        return UserResetPasswordResponse(
            user=await _user_to_response(user),
            temporary_password=temporary_password,
            must_change_password=bool(getattr(user, "must_change_password", False)),
        )
    except NotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"重置密码失败: {str(e)}"
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"重置密码失败: {str(e)}"
        )


@router.post("/import/preview", response_model=UserImportPreviewResponse)
async def preview_user_import(
    request: UserImportRequest,
    _auth: object = Depends(require_permission_codes("system:user:import")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """预览导入数据：返回系统中不存在的部门、职位、角色（去重）。"""
    del current_user
    try:
        result = await UserService.preview_import_references(tenant_id=tenant_id, data=request.data)
        return UserImportPreviewResponse(**result)
    except ValidationError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(e),
        )


@router.post("/import", status_code=status.HTTP_200_OK)
async def import_users(
    request: UserImportRequest,
    _auth: object = Depends(require_permission_codes("system:user:import")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    批量导入用户
    
    接收前端 uni_import 组件传递的二维数组数据，批量创建用户。
    数据格式：第一行为表头，第二行为示例数据（跳过），从第三行开始为实际数据。
    
    **前端实现**：使用 `uni_import` 组件（基于 Univer Sheet）进行数据编辑，确认后通过 `onConfirm` 回调传递二维数组数据。
    
    Args:
        request: 导入请求数据（包含二维数组）
        current_user: 当前用户（依赖注入）
        tenant_id: 当前组织ID（依赖注入）
        
    Returns:
        dict: 导入结果（成功数、失败数、错误列表）
        
    Raises:
        HTTPException: 当数据格式错误或导入失败时抛出
    """
    try:
        # 调用 Service 层进行批量导入
        result = await UserService.import_users_from_data(
            tenant_id=tenant_id,
            data=request.data,
            current_user_id=current_user.id,
            auto_create_references=request.auto_create_references,
        )
        
        return result
                
    except ValidationError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"导入失败: {str(e)}"
        )


@router.get("/{user_uuid}/biometric/register-options")
async def get_user_biometric_registration_options(
    user_uuid: str,
    _auth: object = Depends(require_permission_codes("system:user:update")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
    biometric_service: Any = Depends(get_biometric_service)
):
    """
    获取指定用户的生物识别注册选项（由管理员发起）
    """
    target_user = await UserService.get_user_detail(tenant_id, user_uuid, current_user.id)
    return await biometric_service.get_registration_options(target_user)


@router.post("/{user_uuid}/biometric/register-finalize")
async def finalize_user_biometric_registration(
    user_uuid: str,
    data: WebAuthnRegisterFinalizeRequest,
    _auth: object = Depends(require_permission_codes("system:user:update")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
    biometric_service: Any = Depends(get_biometric_service)
):
    """
    完成指定用户的生物识别注册（由管理员发起）
    """
    target_user = await UserService.get_user_detail(tenant_id, user_uuid, current_user.id)
    return await biometric_service.verify_registration(
        user=target_user,
        registration_response=data.response,
        challenge=data.challenge,
        device_name=data.device_name
    )


from core.api.users.data_scope_bindings import router as data_scope_bindings_router

router.include_router(data_scope_bindings_router)
