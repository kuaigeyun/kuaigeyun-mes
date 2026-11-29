"""
应用连接管理 API 路由

仅处理 type 为预置应用连接器类型的 IntegrationConfig 记录。
"""

import json
from typing import Optional, Any
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status, Query, Request
from uuid import UUID

from core.schemas.integration_config import (
    IntegrationConfigCreate,
    IntegrationConfigUpdate,
    IntegrationConfigResponse,
    TestConfigRequest,
    TestConnectionResponse,
    NasWebdavTrialAutoRequest,
    NasWebdavTrialUploadResponse,
    SyncContactsResponse,
    LoadConnectorApiPresetsResponse,
)
from core.services.integration.integration_config_service import (
    IntegrationConfigService,
    build_integration_response,
)
from core.services.integration.wecom_contact_sync_service import WeComContactSyncService
from core.services.application.api_service import APIService
from core.config.integration_type_spec import APPLICATION_CONNECTOR_TYPES
from core.api.deps.deps import get_current_tenant
from core.api.deps.access import require_permission_codes
from infra.api.deps.deps import get_current_user as soil_get_current_user
from infra.models.user import User
from infra.exceptions.exceptions import NotFoundError, ValidationError

router = APIRouter(prefix="/application-connections", tags=["Core - Application Connections"])

APPLICATION_TYPES = APPLICATION_CONNECTOR_TYPES


def _to_response(ic) -> IntegrationConfigResponse:
    """IntegrationConfig -> IntegrationConfigResponse（config 脱敏）"""
    return IntegrationConfigResponse.model_validate(build_integration_response(ic))


@router.post("", response_model=IntegrationConfigResponse, status_code=status.HTTP_201_CREATED)
async def create_application_connection(
    data: IntegrationConfigCreate,
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """创建应用连接（仅允许预置应用连接器类型）"""
    if data.type not in APPLICATION_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"应用连接类型必须是 {list(APPLICATION_TYPES)} 之一",
        )
    try:
        ic = await IntegrationConfigService.create_integration(tenant_id=tenant_id, data=data)
        return _to_response(ic)
    except ValidationError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"创建应用连接失败: {str(e)}",
        )


@router.get("", response_model=dict)
async def list_application_connections(
    page: int = Query(1, ge=1, description="页码"),
    page_size: int = Query(20, ge=1, le=100, description="每页数量"),
    search: Optional[str] = Query(None, description="搜索关键词（名称、代码）"),
    type: Optional[str] = Query(None, description="类型筛选"),
    is_active: Optional[bool] = Query(None, description="是否启用筛选"),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """列表仅返回应用连接类型的 IntegrationConfig"""
    try:
        if type is not None and type not in APPLICATION_TYPES:
            return {"items": [], "total": 0, "page": page, "page_size": page_size}
        type_scope = [type] if type is not None else list(APPLICATION_TYPES)
        items, total = await IntegrationConfigService.list_integrations(
            tenant_id=tenant_id,
            page=page,
            page_size=page_size,
            types=type_scope,
            is_active=is_active,
            search=search,
        )
        return {
            "items": [_to_response(i) for i in items],
            "total": total,
            "page": page,
            "page_size": page_size,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"获取应用连接列表失败: {str(e)}",
        )


@router.get("/wecom/deployment-guide")
async def get_wecom_deployment_guide(
    request: Request,
    corp_id: Optional[str] = Query(None, description="可选，生成带 Agent 的登录入口 URL"),
    agent_id: Optional[int] = Query(None, ge=1, description="可选，与 corp_id 联用"),
    base_url: Optional[str] = Query(
        None,
        description="可选，编辑表单中的公网站点根地址（优先于已保存连接器/环境 BASE_URL）",
    ),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> dict[str, Any]:
    """企业微信连接器部署说明（OAuth 回调、工作台主页、可信域名）。"""
    from core.services.integration.wecom_connector_guidance import build_wecom_deployment_guide

    base = str(request.base_url).rstrip("/")
    parsed_agent: int | None = agent_id
    return await build_wecom_deployment_guide(
        tenant_id=tenant_id,
        request_base_url=base,
        corp_id=(corp_id or "").strip() or None,
        agent_id=parsed_agent,
        public_base_url=(base_url or "").strip() or None,
    )


@router.get("/{uuid}", response_model=IntegrationConfigResponse)
async def get_application_connection(
    uuid: UUID,
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """获取应用连接详情"""
    try:
        ic = await IntegrationConfigService.get_integration_by_uuid(tenant_id=tenant_id, uuid=str(uuid))
        if ic.type not in APPLICATION_TYPES:
            raise NotFoundError("应用连接不存在")
        return _to_response(ic)
    except NotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="应用连接不存在")
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"获取应用连接详情失败: {str(e)}",
        )


@router.put("/{uuid}", response_model=IntegrationConfigResponse)
async def update_application_connection(
    uuid: UUID,
    data: IntegrationConfigUpdate,
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """更新应用连接"""
    try:
        ic = await IntegrationConfigService.get_integration_by_uuid(tenant_id=tenant_id, uuid=str(uuid))
        if ic.type not in APPLICATION_TYPES:
            raise NotFoundError("应用连接不存在")
        updated = await IntegrationConfigService.update_integration(
            tenant_id=tenant_id, uuid=str(uuid), data=data
        )
        return _to_response(updated)
    except NotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="应用连接不存在")
    except ValidationError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"更新应用连接失败: {str(e)}",
        )


@router.delete("/{uuid}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_application_connection(
    uuid: UUID,
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """删除应用连接（软删除）"""
    try:
        ic = await IntegrationConfigService.get_integration_by_uuid(tenant_id=tenant_id, uuid=str(uuid))
        if ic.type not in APPLICATION_TYPES:
            raise NotFoundError("应用连接不存在")
        await IntegrationConfigService.delete_integration(tenant_id=tenant_id, uuid=str(uuid))
    except NotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="应用连接不存在")
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"删除应用连接失败: {str(e)}",
        )


@router.post("/{uuid}/test", response_model=TestConnectionResponse)
async def test_application_connection(
    uuid: UUID,
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """测试应用连接"""
    try:
        ic = await IntegrationConfigService.get_integration_by_uuid(tenant_id=tenant_id, uuid=str(uuid))
        if ic.type not in APPLICATION_TYPES:
            raise NotFoundError("应用连接不存在")
        result = await IntegrationConfigService.test_connection(tenant_id=tenant_id, uuid=str(uuid))
        return TestConnectionResponse(
            success=result.get("success", False),
            message=result.get("message", ""),
            data=result.get("data"),
            error=result.get("error"),
        )
    except NotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="应用连接不存在")
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"测试应用连接失败: {str(e)}",
        )


@router.post("/test-config", response_model=TestConnectionResponse)
async def test_application_connection_config(
    data: TestConfigRequest,
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """保存前测试连接配置（不落库）"""
    if data.type not in APPLICATION_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"应用连接类型必须是 {list(APPLICATION_TYPES)} 之一",
        )
    merged = await IntegrationConfigService.merge_connector_probe_config(
        tenant_id,
        data.config,
        connection_uuid=data.connection_uuid,
    )
    result = await IntegrationConfigService.test_config(type_=data.type, config=merged)
    return TestConnectionResponse(
        success=result.get("success", False),
        message=result.get("message", ""),
        data=result.get("data"),
        error=result.get("error"),
    )


@router.post("/nas-webdav/trial-upload-auto", response_model=NasWebdavTrialUploadResponse)
async def trial_upload_nas_webdav_auto(
    data: NasWebdavTrialAutoRequest,
    _auth: object = Depends(require_permission_codes("system:application-connection:update")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """一键试传：服务端生成测试文件写入 NAS，避免前端 multipart 或 0 字节文件导致失败。"""
    try:
        merged = await IntegrationConfigService.merge_connector_probe_config(
            tenant_id,
            data.config,
            connection_uuid=data.connection_uuid,
        )
        from core.services.file.storage.nas_webdav_storage import (
            build_nas_webdav_auto_trial_payload,
            trial_upload_nas_webdav_storage,
        )

        filename, body = build_nas_webdav_auto_trial_payload(tenant_id)
        result = await trial_upload_nas_webdav_storage(
            merged,
            tenant_id=tenant_id,
            filename=filename,
            body=body,
            content_type="text/plain; charset=utf-8",
        )
        return NasWebdavTrialUploadResponse(**result)
    except ValidationError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e


@router.post("/nas-webdav/trial-upload", response_model=NasWebdavTrialUploadResponse)
async def trial_upload_nas_webdav_application_connection(
    file: UploadFile = File(..., description="试传文件（最大 20MB）"),
    config: str = Form(..., description="NAS WebDAV 配置 JSON（与表单字段一致）"),
    connection_uuid: Optional[str] = Form(
        None,
        description="编辑已有连接时传入，用于在未改密时合并库内密码",
    ),
    _auth: object = Depends(require_permission_codes("system:application-connection:update")),
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """将自选小文件写入 NAS WebDAV（不落库），用于连接器配置页试传。"""
    try:
        raw_cfg = json.loads(config)
        if not isinstance(raw_cfg, dict):
            raise ValidationError("config 须为 JSON 对象")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="config 不是有效 JSON") from exc
    try:
        merged = await IntegrationConfigService.merge_connector_probe_config(
            tenant_id,
            raw_cfg,
            connection_uuid=connection_uuid,
        )
        body = await file.read()
        filename = file.filename or "trial-upload.bin"
        content_type = file.content_type
        if not body:
            raise ValidationError(
                "试传文件为空（所选文件大小为 0 字节，或上传未带上文件内容）。"
                "请使用「一键试传」或另选非空文件。"
            )
        from core.services.file.storage.nas_webdav_storage import trial_upload_nas_webdav_storage

        result = await trial_upload_nas_webdav_storage(
            merged,
            tenant_id=tenant_id,
            filename=filename,
            body=body,
            content_type=content_type,
        )
        return NasWebdavTrialUploadResponse(**result)
    except ValidationError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e


@router.post(
    "/{uuid}/load-api-presets",
    response_model=LoadConnectorApiPresetsResponse,
    dependencies=[Depends(require_permission_codes("system:api:create"))],
)
async def load_application_connection_api_presets(
    uuid: UUID,
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """为业务系统连接器加载常用接口预设（金蝶AI星空等）。"""
    try:
        ic = await IntegrationConfigService.get_integration_by_uuid(
            tenant_id=tenant_id, uuid=str(uuid)
        )
        if ic.type not in APPLICATION_TYPES:
            raise NotFoundError("应用连接不存在")
        result = await APIService().ensure_connector_api_presets(
            tenant_id=tenant_id,
            connection_uuid=uuid,
        )
        return LoadConnectorApiPresetsResponse(**result)
    except NotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="应用连接不存在")
    except ValidationError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"加载常用接口失败: {str(e)}",
        )


@router.post(
    "/{uuid}/sync-contacts",
    response_model=SyncContactsResponse,
    dependencies=[Depends(require_permission_codes("system:application-connection:execute"))],
)
async def sync_application_connection_contacts(
    uuid: UUID,
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """同步企业微信通讯录（部门树 + 成员）到本系统组织架构与用户。"""
    try:
        ic = await IntegrationConfigService.get_integration_by_uuid(
            tenant_id=tenant_id, uuid=str(uuid)
        )
        if ic.type != "wecom":
            raise ValidationError("仅企业微信连接器支持通讯录同步")
        result = await WeComContactSyncService.sync_contacts(
            tenant_id=tenant_id,
            integration_uuid=str(uuid),
            current_user_id=current_user.id,
        )
        dept = result.get("departments") or {}
        users = result.get("users") or {}
        message = (
            f"同步完成：部门新增 {dept.get('created', 0)}、更新 {dept.get('updated', 0)}；"
            f"成员新增 {users.get('created', 0)}、更新 {users.get('updated', 0)}、"
            f"绑定 {users.get('bound', 0)}、跳过 {users.get('skipped', 0)}"
        )
        return SyncContactsResponse(
            success=True,
            message=message,
            departments=dept,
            users=users,
            synced_at=result.get("synced_at"),
        )
    except NotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="应用连接不存在")
    except ValidationError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"同步通讯录失败: {str(e)}",
        )
