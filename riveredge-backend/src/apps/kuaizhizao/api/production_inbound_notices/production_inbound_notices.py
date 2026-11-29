"""生产入库通知单 API"""

import uuid
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, Path, Query, status as http_status
from fastapi import HTTPException as FastAPIHTTPException
from loguru import logger

from apps.kuaizhizao.api._kuaizhizao_route_access import require_kuaizhizao_module_access
from apps.kuaizhizao.schemas.production_inbound_notice import (
    ProductionInboundNoticeCreate,
    ProductionInboundNoticeListPaginatedResponse,
    ProductionInboundNoticeResponse,
    ProductionInboundNoticeUpdate,
    ProductionInboundNoticeWithItemsResponse,
)
from apps.kuaizhizao.services.production_inbound_notice_service import ProductionInboundNoticeService
from core.api.deps import get_current_tenant, get_current_user
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError
from infra.models.user import User

service = ProductionInboundNoticeService()
router = APIRouter(
    prefix="/production-inbound-notices",
    tags=["App - Kuaige Zhizao - Production Inbound Notice"],
    dependencies=[
        Depends(require_kuaizhizao_module_access("production-inbound-notice", resolve_print=False))
    ],
)


def _http_exception(status_code: int, message: str) -> FastAPIHTTPException:
    trace_id = uuid.uuid4().hex
    logger.warning(
        "kuaizhizao_production_inbound_notices_api_error trace_id={} status={} msg={}",
        trace_id,
        status_code,
        message,
    )
    return FastAPIHTTPException(
        status_code=status_code,
        detail={"message": message, "trace_id": trace_id},
    )


@router.post("", response_model=ProductionInboundNoticeResponse, summary="Create production inbound notice")
async def create_notice(
    body: ProductionInboundNoticeCreate,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.create_notice(tenant_id, body, current_user.id)
    except (BusinessLogicError, ValidationError) as e:
        raise _http_exception(http_status.HTTP_400_BAD_REQUEST, str(e))
    except Exception as e:
        logger.exception("创建生产入库通知失败: %s", e)
        raise _http_exception(http_status.HTTP_500_INTERNAL_SERVER_ERROR, "创建生产入库通知失败")


@router.post(
    "/from-work-order",
    response_model=ProductionInboundNoticeResponse,
    summary="Create from work order",
)
async def create_from_work_order(
    request: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        wo_id = int(request["work_order_id"])
    except (KeyError, TypeError, ValueError):
        raise _http_exception(http_status.HTTP_400_BAD_REQUEST, "work_order_id 无效")
    notice_quantity = request.get("notice_quantity")
    if notice_quantity is not None:
        notice_quantity = float(notice_quantity)
    try:
        return await service.create_from_work_order(
            tenant_id,
            wo_id,
            notice_quantity=notice_quantity,
            warehouse_id=request.get("warehouse_id"),
            warehouse_name=request.get("warehouse_name"),
            receipt_kind=request.get("receipt_kind"),
            created_by=current_user.id,
        )
    except NotFoundError as e:
        raise _http_exception(http_status.HTTP_404_NOT_FOUND, str(e))
    except (BusinessLogicError, ValidationError) as e:
        raise _http_exception(http_status.HTTP_400_BAD_REQUEST, str(e))


@router.get("", response_model=ProductionInboundNoticeListPaginatedResponse, summary="List notices")
async def list_notices(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=1000),
    keyword: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    work_order_id: Optional[int] = Query(None),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    return await service.list_notices(
        tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        status=status,
        work_order_id=work_order_id,
        viewer_id=current_user.id,
    )


@router.get("/{notice_id}/notify/preview", summary="Preview notify warehouse")
async def preview_notify(
    notice_id: int = Path(...),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.preview_notify_warehouse(tenant_id, notice_id)
    except NotFoundError as e:
        raise _http_exception(http_status.HTTP_404_NOT_FOUND, str(e))
    except BusinessLogicError as e:
        raise _http_exception(http_status.HTTP_400_BAD_REQUEST, str(e))


@router.post("/{notice_id}/notify", response_model=ProductionInboundNoticeResponse)
async def notify_warehouse(
    notice_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.notify_warehouse(tenant_id, notice_id, current_user.id)
    except NotFoundError as e:
        raise _http_exception(http_status.HTTP_404_NOT_FOUND, str(e))
    except (BusinessLogicError, ValidationError) as e:
        raise _http_exception(http_status.HTTP_400_BAD_REQUEST, str(e))


@router.get("/{notice_id}", response_model=ProductionInboundNoticeWithItemsResponse)
async def get_notice(
    notice_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.get_by_id(
            tenant_id, notice_id, with_items=True, viewer_id=current_user.id
        )
    except NotFoundError as e:
        raise _http_exception(http_status.HTTP_404_NOT_FOUND, str(e))


@router.put("/{notice_id}", response_model=ProductionInboundNoticeResponse)
async def update_notice(
    notice_id: int = Path(...),
    body: ProductionInboundNoticeUpdate = ...,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.update_notice(tenant_id, notice_id, body, current_user.id)
    except NotFoundError as e:
        raise _http_exception(http_status.HTTP_404_NOT_FOUND, str(e))
    except BusinessLogicError as e:
        raise _http_exception(http_status.HTTP_400_BAD_REQUEST, str(e))


@router.delete("/{notice_id}")
async def delete_notice(
    notice_id: int = Path(...),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        await service.delete_notice(tenant_id, notice_id)
        return {"success": True, "message": "删除成功"}
    except NotFoundError as e:
        raise _http_exception(http_status.HTTP_404_NOT_FOUND, str(e))
    except BusinessLogicError as e:
        raise _http_exception(http_status.HTTP_400_BAD_REQUEST, str(e))