"""
采购申请API接口

Author: RiverEdge Team
Date: 2025-02-01
"""

import uuid
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, Query, Path, HTTPException as FastAPIHTTPException, status
from loguru import logger

from core.api.deps import get_current_user, get_current_tenant
from core.api.deps.access import require_permission_codes, require_read_or_display
from apps.kuaizhizao.api._kuaizhizao_route_access import require_kuaizhizao_module_access
from infra.models.user import User
from infra.exceptions.exceptions import NotFoundError, BusinessLogicError

from apps.kuaizhizao.schemas.purchase_requisition import (
    PurchaseRequisitionCreate, PurchaseRequisitionUpdate, PurchaseRequisitionResponse,
    PurchaseRequisitionListResponse, ConvertToPurchaseOrderRequest,
    ApproveRequisitionRequest, PullFromDemandComputationItemsRequest,
)
from apps.kuaizhizao.schemas.purchase_inquiry import (
    CreateFromRequisitionRequest,
    PurchaseInquiryResponse,
)
from apps.kuaizhizao.services.purchase_requisition_service import (
    PurchaseRequisitionService,
    PURCHASE_REQUISITION_SORTABLE_FIELDS,
)
from apps.kuaizhizao.services.purchase_inquiry_service import PurchaseInquiryService
from apps.kuaizhizao.utils.document_field_mask import (
    KUAIZHIZAO_PURCHASE_REQUISITION_RESOURCE,
    mask_kuaizhizao_model,
    mask_kuaizhizao_page,
)

router = APIRouter(
    tags=["App - Kuaige Zhizao - Purchase Requisition Management"],
    dependencies=[Depends(require_kuaizhizao_module_access("purchase-requisition"))],
)


def _http_exception_with_trace(
    status_code: int,
    message: str,
    route: str = "/purchase-requisitions",
    tenant_id: Optional[int] = None,
) -> FastAPIHTTPException:
    trace_id = uuid.uuid4().hex
    logger.warning(
        "kuaizhizao_purchase_requisitions_api_error trace_id={} tenant_id={} route={} status_code={} message={}",
        trace_id,
        tenant_id,
        route,
        status_code,
        message,
    )
    return FastAPIHTTPException(
        status_code=status_code,
        detail={"message": message, "trace_id": trace_id},
    )


def HTTPException(*, status_code: int, detail: str, **kwargs) -> FastAPIHTTPException:
    return _http_exception_with_trace(status_code, str(detail))


@router.post(
    "/purchase-requisitions/draft-from-demand-computation-items",
    summary="Draft purchase requisition create payload from demand computation lines",
    dependencies=[Depends(require_permission_codes("kuaizhizao:purchase-requisition:create"))],
)
async def draft_purchase_requisition_from_demand_computation_items(
    data: PullFromDemandComputationItemsRequest,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.services.document_push_pull_service import DocumentPushPullService

    item_required_dates = {
        int(row.item_id): row.required_date
        for row in (data.item_required_dates or [])
    } or None
    try:
        return await DocumentPushPullService().draft_purchase_requisition_from_demand_computation_items(
            tenant_id=tenant_id,
            selected_item_ids=data.selected_item_ids,
            item_required_dates=item_required_dates,
            include_sales_order_attachments=bool(data.include_sales_order_attachments),
        )
    except NotFoundError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception:
        logger.exception("从需求计算行生成采购申请草稿失败")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="从需求计算行生成采购申请草稿失败",
        )


@router.post(
    "/purchase-requisitions/pull-from-demand-computation-items",
    summary="Create purchase requisition from demand computation lines",
    dependencies=[Depends(require_permission_codes("kuaizhizao:purchase-requisition:create"))],
)
async def pull_from_demand_computation_items(
    data: PullFromDemandComputationItemsRequest,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """从多张需求计算的开口采购件行创建一张采购申请。"""
    try:
        from apps.kuaizhizao.services.document_push_pull_service import DocumentPushPullService
        return await DocumentPushPullService().create_purchase_requisition_from_computation_items(
            tenant_id=tenant_id,
            selected_item_ids=data.selected_item_ids,
            created_by=current_user.id,
            item_required_dates={
                int(row.item_id): row.required_date
                for row in (data.item_required_dates or [])
            }
            or None,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        logger.exception("从需求计算开口行创建采购申请失败")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="从需求计算开口行创建采购申请失败",
        )


@router.post("/purchase-requisitions", response_model=PurchaseRequisitionResponse, summary="Create purchase requisition")
async def create_requisition(
    data: PurchaseRequisitionCreate,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """创建采购申请"""
    return await PurchaseRequisitionService().create_requisition(
        tenant_id=tenant_id,
        data=data,
        created_by=current_user.id,
    )


@router.get("/purchase-requisitions", summary="List purchase requisitions")
async def list_requisitions(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=1000),
    status: Optional[str] = Query(
        None,
        description="已废弃：列表请用 lifecycle_stage。status 为库表字段，勿与生命周期钉住 Tab 混用。",
    ),
    lifecycle_stage: Optional[str] = Query(
        None, description="生命周期阶段（与列表展示一致，如 草稿、已通过）"
    ),
    source_type: Optional[str] = Query(None),
    keyword: Optional[str] = Query(None, description="模糊：编号/名称/来源编码/申请人/物料"),
    include_items: bool = Query(False, description="是否附带申请明细（明细表格视图）"),
    requisition_code: Optional[str] = Query(None),
    requisition_name: Optional[str] = Query(None),
    required_date_from: Optional[date] = Query(None),
    required_date_to: Optional[date] = Query(None),
    created_start_date: Optional[date] = Query(None, description="创建日期起"),
    created_end_date: Optional[date] = Query(None, description="创建日期止"),
    order_by: Optional[str] = Query(None, description="排序字段，如 updated_at、-created_at"),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    """获取采购申请列表"""
    safe_order_by = None
    if order_by:
        field = order_by.lstrip("-")
        if field in PURCHASE_REQUISITION_SORTABLE_FIELDS:
            safe_order_by = order_by
    result = await PurchaseRequisitionService().list_requisitions(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        status=status,
        lifecycle_stage=lifecycle_stage,
        source_type=source_type,
        keyword=keyword,
        requisition_code=requisition_code,
        requisition_name=requisition_name,
        required_date_from=required_date_from,
        required_date_to=required_date_to,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
        order_by=safe_order_by,
        include_items=include_items,
        viewer_id=current_user.id,
        current_user=current_user,
    )
    if isinstance(result, dict) and isinstance(result.get("data"), list):
        return await mask_kuaizhizao_page(
            tenant_id=tenant_id,
            user_id=current_user.id,
            resource=KUAIZHIZAO_PURCHASE_REQUISITION_RESOURCE,
            page=result,
            rows_key="data",
            row_items_key="items",
        )
    return result


@router.get(
    "/purchase-requisitions/purchase-order-pull-lines",
    summary="Open requisition lines for purchase order pull",
    dependencies=[Depends(require_read_or_display("kuaizhizao:purchase-requisition"))],
)
async def list_purchase_order_pull_lines(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None, description="物料编码/名称/规格"),
    requisition_id: Optional[int] = Query(None, description="来源采购申请"),
    order_type: Optional[str] = Query(None, description="采购类型"),
    pullable_only: bool = Query(
        True,
        description="仅可下推且剩余可转量大于 0（未审核/草稿不返回）",
    ),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """开口采购申请行，供采购订单跨单取明细。"""
    try:
        return await PurchaseRequisitionService().list_purchase_order_pull_lines(
            tenant_id=tenant_id,
            skip=skip,
            limit=limit,
            keyword=keyword,
            requisition_id=requisition_id,
            order_type=order_type,
            pullable_only=pullable_only,
            current_user=current_user,
        )
    except BusinessLogicError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception:
        logger.exception("列出采购订单开口申请行失败")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="列出采购订单开口申请行失败",
        )


@router.get(
    "/purchase-requisitions/purchase-inquiry-pull-lines",
    summary="Open requisition lines for purchase inquiry pull",
    dependencies=[Depends(require_read_or_display("kuaizhizao:purchase-requisition"))],
)
async def list_purchase_inquiry_pull_lines(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None, description="物料编码/名称/规格"),
    requisition_id: Optional[int] = Query(None, description="来源采购申请"),
    pullable_only: bool = Query(
        True,
        description="仅可下推且剩余可转量大于 0（未审核/草稿不返回）",
    ),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """开口采购申请行，供询价单跨单取明细。"""
    try:
        return await PurchaseRequisitionService().list_purchase_inquiry_pull_lines(
            tenant_id=tenant_id,
            skip=skip,
            limit=limit,
            keyword=keyword,
            requisition_id=requisition_id,
            pullable_only=pullable_only,
            current_user=current_user,
        )
    except BusinessLogicError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception:
        logger.exception("列出询价开口申请行失败")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="列出询价开口申请行失败",
        )


@router.get(
    "/purchase-requisitions/sales-order-pull-lines",
    summary="Open sales order buy lines for purchase requisition pull",
    dependencies=[Depends(require_read_or_display("kuaizhizao:purchase-requisition"))],
)
@router.get(
    "/purchase-requisitions/pull/sales-order-lines",
    include_in_schema=False,
    dependencies=[Depends(require_read_or_display("kuaizhizao:purchase-requisition"))],
)
async def list_purchase_requisition_sales_order_pull_lines(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None, description="物料编码/名称/规格"),
    sales_order_id: Optional[int] = Query(None, description="来源销售订单"),
    pullable_only: bool = Query(True, description="仅外购剩余量大于 0"),
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.services.sales_order_purchase_push import (
        list_purchase_requisition_sales_order_pull_lines as list_lines,
    )

    try:
        return await list_lines(
            tenant_id,
            skip=skip,
            limit=limit,
            keyword=keyword,
            sales_order_id=sales_order_id,
            pullable_only=pullable_only,
        )
    except BusinessLogicError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception:
        logger.exception("列出采购申请取单销售开口行失败")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="列出采购申请取单销售开口行失败",
        )


@router.get(
    "/purchase-requisitions/sales-order-pull-orders",
    summary="Sales orders for purchase requisition pull from sales order",
    dependencies=[Depends(require_read_or_display("kuaizhizao:purchase-requisition"))],
)
@router.get(
    "/purchase-requisitions/pull/sales-order-orders",
    include_in_schema=False,
    dependencies=[Depends(require_read_or_display("kuaizhizao:purchase-requisition"))],
)
async def list_purchase_requisition_sales_order_pull_orders(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None, description="订单号/客户"),
    pullable_only: bool = Query(True, description="仅仍有外购可下推余量的销售订单"),
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.services.sales_order_purchase_push import (
        list_sales_orders_for_purchase_requisition_pull,
    )

    try:
        return await list_sales_orders_for_purchase_requisition_pull(
            tenant_id,
            skip=skip,
            limit=limit,
            keyword=keyword,
            pullable_only=pullable_only,
        )
    except BusinessLogicError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception:
        logger.exception("列出采购申请取单销售订单失败")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="列出采购申请取单销售订单失败",
        )


@router.get(
    "/purchase-requisitions/material-warehouse-stock",
    summary="On-hand stock by warehouse for purchase requisition lines",
    dependencies=[Depends(require_permission_codes("kuaizhizao:purchase-requisition:read"))],
)
async def get_material_warehouse_stock_for_requisition(
    material_ids: List[int] = Query(..., description="物料 ID 列表"),
    tenant_id: int = Depends(get_current_tenant),
):
    """选料时展示各仓在库结存（自购在库；仅需采购申请查看权限）。"""
    from apps.kuaizhizao.services.purchase_requisition_stock_service import (
        PurchaseRequisitionStockService,
    )

    return await PurchaseRequisitionStockService.material_on_hand_by_warehouse(
        tenant_id=tenant_id,
        material_ids=material_ids,
    )


@router.get("/purchase-requisitions/{requisition_id}", response_model=PurchaseRequisitionResponse, summary="Get purchase requisition")
async def get_requisition(
    requisition_id: int = Path(...),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    """获取采购申请详情"""
    req = await PurchaseRequisitionService().get_requisition_by_id(
        tenant_id=tenant_id,
        requisition_id=requisition_id,
        viewer_id=current_user.id,
        current_user=current_user,
    )
    return await mask_kuaizhizao_model(
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource=KUAIZHIZAO_PURCHASE_REQUISITION_RESOURCE,
        model=req,
        items_key="items",
    )


@router.get("/purchase-requisitions/{requisition_id}/demand-source-chain", summary="Purchase requisition demand source chain")
async def get_requisition_demand_chain(
    requisition_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    获取采购申请的需求来源追溯链路
    
    追溯路径：PurchaseRequisition → DemandComputation → Demand → SalesOrder/SalesForecast
    """
    try:
        from apps.kuaizhizao.services.demand_source_chain_service import DemandSourceChainService
        from loguru import logger
        service = DemandSourceChainService()
        return await service.get_purchase_requisition_demand_chain(tenant_id, requisition_id)
    except NotFoundError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        logger.exception("获取采购申请需求来源链路失败")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"获取需求来源链路失败: {str(e)}",
        )


@router.put("/purchase-requisitions/{requisition_id}", response_model=PurchaseRequisitionResponse, summary="Update purchase requisition")
async def update_requisition(
    data: PurchaseRequisitionUpdate,
    requisition_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """更新采购申请（仅草稿）"""
    return await PurchaseRequisitionService().update_requisition(
        tenant_id=tenant_id,
        requisition_id=requisition_id,
        data=data,
        updated_by=current_user.id,
    )


@router.post("/purchase-requisitions/{requisition_id}/approve", response_model=PurchaseRequisitionResponse, summary="Approve purchase requisition")
async def approve_requisition(
    data: ApproveRequisitionRequest,
    requisition_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """审核采购申请（通过或驳回）"""
    return await PurchaseRequisitionService().approve_requisition(
        tenant_id=tenant_id,
        requisition_id=requisition_id,
        approved=data.approved,
        review_remarks=data.review_remarks,
        approved_by=current_user.id,
    )


@router.post("/purchase-requisitions/{requisition_id}/withdraw-approval", response_model=PurchaseRequisitionResponse, summary="Withdraw approval")
async def withdraw_approval(
    requisition_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """撤回审核：将已通过的采购申请撤回为待审核，可重新审核"""
    return await PurchaseRequisitionService().withdraw_approval(
        tenant_id=tenant_id,
        requisition_id=requisition_id,
        operator_id=current_user.id,
    )


@router.post("/purchase-requisitions/{requisition_id}/submit", response_model=PurchaseRequisitionResponse, summary="Submit purchase requisition")
async def submit_requisition(
    requisition_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """草稿或已驳回变为已提交，不启动审批"""
    return await PurchaseRequisitionService().commit_requisition(
        tenant_id=tenant_id,
        requisition_id=requisition_id,
        submitted_by=current_user.id,
    )


@router.get("/purchase-requisitions/{requisition_id}/push-to-purchase-order/preview", summary="Preview push to purchase order")
async def preview_push_to_purchase_order(
    requisition_id: int = Path(...),
    tenant_id: int = Depends(get_current_tenant),
):
    """下推采购订单预览"""
    try:
        return await PurchaseRequisitionService().preview_push_to_purchase_order(
            tenant_id=tenant_id,
            requisition_id=requisition_id,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/purchase-requisitions/{requisition_id}/push-to-purchase-inquiry/preview", summary="Preview push to purchase inquiry")
async def preview_push_to_purchase_inquiry(
    requisition_id: int = Path(...),
    tenant_id: int = Depends(get_current_tenant),
):
    """下推询价单预览"""
    try:
        return await PurchaseRequisitionService().preview_push_to_inquiry(
            tenant_id=tenant_id,
            requisition_id=requisition_id,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/purchase-requisitions/{requisition_id}/convert-to-purchase-order", summary="Push to purchase order")
async def convert_to_purchase_order(
    data: ConvertToPurchaseOrderRequest,
    requisition_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """将采购申请行转为采购订单"""
    try:
        return await PurchaseRequisitionService().convert_to_purchase_order(
            tenant_id=tenant_id,
            requisition_id=requisition_id,
            data=data,
            created_by=current_user.id,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post(
    "/purchase-requisitions/{requisition_id}/push-to-purchase-inquiry",
    response_model=PurchaseInquiryResponse,
    summary="Push to purchase inquiry",
)
async def push_to_purchase_inquiry(
    data: CreateFromRequisitionRequest,
    requisition_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """将采购申请下推为采购询价单（统一 push-to 语义入口）。"""
    return await PurchaseInquiryService().create_from_requisition(
        tenant_id=tenant_id,
        requisition_id=requisition_id,
        data=data,
        created_by=current_user.id,
    )


@router.post("/purchase-requisitions/{requisition_id}/fix-status", response_model=PurchaseRequisitionResponse, summary="Fix purchase requisition status")
async def fix_requisition_status(
    requisition_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    修正采购申请状态：若状态为「全部转单」但存在未转单明细，则改为「部分转单」
    用于修复因历史 bug 导致的错误状态
    """
    return await PurchaseRequisitionService().fix_requisition_status(
        tenant_id=tenant_id,
        requisition_id=requisition_id,
    )


@router.get("/purchase-requisitions/{requisition_id}/print", summary="Print purchase requisition")
async def print_purchase_requisition(
    requisition_id: int = Path(..., description="采购申请ID"),
    template_code: Optional[str] = Query(None, description="打印模板代码"),
    template_uuid: Optional[str] = Query(None, description="打印模板UUID"),
    output_format: str = Query("html", description="输出格式"),
    response_format: str = Query("json", description="响应格式"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """打印采购申请"""
    import base64

    from apps.kuaizhizao.services.print_service import DocumentPrintService
    from fastapi.responses import HTMLResponse, JSONResponse, Response
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        result = await DocumentPrintService().print_document(
            tenant_id=tenant_id,
            document_type="purchase_requisition",
            document_id=requisition_id,
            template_code=template_code,
            template_uuid=template_uuid,
            output_format=output_format,
        )
    except NotFoundError as e:
        raise FastAPIHTTPException(status_code=404, detail=str(e)) from e
    except ValidationError as e:
        raise FastAPIHTTPException(status_code=400, detail=str(e)) from e

    if (
        (output_format or "html").lower() == "pdf"
        and (response_format or "json").lower() in {"pdf", "binary", "raw"}
        and result.get("mime_type") == "application/pdf"
    ):
        raw = base64.b64decode(result.get("content") or "")
        return Response(
            content=raw,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'inline; filename="purchase-requisition-{requisition_id}.pdf"'
            },
        )
    if response_format == "html":
        return HTMLResponse(content=result.get("content", ""), status_code=200)
    return JSONResponse(content=result, status_code=200)


@router.delete("/purchase-requisitions/{requisition_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete purchase requisition")
async def delete_requisition(
    requisition_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """删除采购申请（软删除，仅草稿可删）"""
    await PurchaseRequisitionService().delete_requisition(
        tenant_id=tenant_id,
        requisition_id=requisition_id,
    )


