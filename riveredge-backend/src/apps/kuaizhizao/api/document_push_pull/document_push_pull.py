"""
单据下推和加载API模块

提供单据下推和加载功能的API接口。

Author: Luigi Lu
Date: 2025-01-14
"""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from apps.kuaizhizao.api._kuaizhizao_document_gate import (
    all_reverse_permission_codes,
    resolve_internal_pull_permissions,
    resolve_internal_push_permissions,
    resolve_reverse_permission,
)
from apps.kuaizhizao.services.document_push_pull_service import DocumentPushPullService
from apps.kuaizhizao.services.document_state_engine import DocumentStateEngine
from core.api.deps import get_current_tenant, get_current_user
from core.api.deps.access import AuthContext, ensure_permission_codes, get_auth_context
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError
from infra.models.user import User

router = APIRouter(prefix="/document-push-pull", tags=["App - Kuaige Zhizao - Document Push & Pull"])


class PushDocumentRequest(BaseModel):
    """下推单据请求"""
    source_type: str = Field(..., description="源单据类型（如：demand、demand_computation）")
    source_id: int = Field(..., description="源单据ID")
    target_type: str = Field(..., description="目标单据类型（如：demand_computation、work_order、purchase_order）")
    push_params: Optional[Dict[str, Any]] = Field(None, description="下推参数（可选）")


class PullDocumentRequest(BaseModel):
    """加载单据请求"""
    target_type: str = Field(..., description="目标单据类型（下游单据，如：work_order、purchase_order）")
    target_id: int = Field(..., description="目标单据ID")
    source_type: str = Field(..., description="源单据类型（上游单据，如：demand_computation）")
    source_id: int = Field(..., description="源单据ID")


class ReverseDocumentRequest(BaseModel):
    """单据撤回请求"""
    document_type: str = Field(..., description="单据类型（demand、sales_order、work_order 等）")
    document_id: int = Field(..., description="单据ID")
    reverse_type: str = Field(
        ...,
        description="撤回类型: withdraw_submit=提交撤回, withdraw_push=下推撤回, revoke_state=状态撤回"
    )
    reason: Optional[str] = Field(None, description="撤回原因")


@router.post("/push", summary="Push document")
async def push_document(
    request: PushDocumentRequest,
    http_request: Request,
    auth: AuthContext = Depends(get_auth_context),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """
    单据下推功能

    从上游单据下推到下游单据，自动创建下游单据并建立关联关系。

    支持的下推场景：
    - demand -> demand_computation: 从需求下推到需求计算
    - demand_computation -> work_order: 从需求计算下推到工单
    - demand_computation -> purchase_order: 从需求计算下推到采购单
    - purchase_receipt -> incoming_inspection: 从采购入库单下推来料检验
    """
    codes = resolve_internal_push_permissions(request.source_type, request.target_type)
    await ensure_permission_codes(
        auth,
        tenant_id,
        http_request,
        list(codes),
        require_all=True,
        check_abac=False,
    )
    try:
        service = DocumentPushPullService()
        result = await service.push_document(
            tenant_id=tenant_id,
            source_type=request.source_type,
            source_id=request.source_id,
            target_type=request.target_type,
            push_params=request.push_params,
            created_by=current_user.id,
        )
        return result
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"下推失败: {str(e)}")


@router.post("/pull", summary="Pull document")
async def pull_document(
    request: PullDocumentRequest,
    http_request: Request,
    auth: AuthContext = Depends(get_auth_context),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """
    单据加载功能

    从下游单据加载到上游单据，建立关联关系。

    支持的加载场景：
    - work_order -> demand_computation: 从工单加载到需求计算
    - purchase_order -> demand_computation: 从采购单加载到需求计算
    """
    codes = resolve_internal_pull_permissions(request.source_type, request.target_type)
    await ensure_permission_codes(
        auth,
        tenant_id,
        http_request,
        list(codes),
        require_all=True,
        check_abac=False,
    )
    try:
        service = DocumentPushPullService()
        result = await service.pull_document(
            tenant_id=tenant_id,
            target_type=request.target_type,
            target_id=request.target_id,
            source_type=request.source_type,
            source_id=request.source_id,
            created_by=current_user.id,
        )
        return result
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"加载失败: {str(e)}")


@router.post("/reverse", summary="Reverse document push/pull")
async def reverse_document(
    request: ReverseDocumentRequest,
    http_request: Request,
    auth: AuthContext = Depends(get_auth_context),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """
    统一单据撤回入口

    - withdraw_submit: 提交撤回（待审核→草稿），支持 demand、sales_order
    - withdraw_push: 下推撤回（撤销需求计算），支持 demand、sales_order
    - revoke_state: 状态撤回（如工单 已下达→草稿），支持 work_order
    """
    revoke_code = resolve_reverse_permission(request.document_type)
    await ensure_permission_codes(
        auth,
        tenant_id,
        http_request,
        [revoke_code],
        require_all=True,
        check_abac=False,
    )
    try:
        engine = DocumentStateEngine()
        result = await engine.reverse_document(
            tenant_id=tenant_id,
            document_type=request.document_type,
            document_id=request.document_id,
            reverse_type=request.reverse_type,
            operator_id=current_user.id,
            reason=request.reason,
        )
        return result
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"撤回失败: {str(e)}")


@router.get("/reverse/supported", summary="List supported reverse types")
async def get_supported_reverses(
    http_request: Request,
    auth: AuthContext = Depends(get_auth_context),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, list]:
    """返回各单据类型支持的撤回类型；需具备任一对应 :revoke。"""
    _ = current_user
    await ensure_permission_codes(
        auth,
        tenant_id,
        http_request,
        list(all_reverse_permission_codes()),
        require_all=False,
        check_abac=False,
    )
    engine = DocumentStateEngine()
    return engine.get_supported_reverses()
