"""
销售合同 API
"""

from typing import List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query, status as http_status
from loguru import logger

from core.api.deps import get_current_tenant, get_current_user
from core.api.deps.access import require_permission_codes, require_read_or_display
from apps.kuaizhizao.api._kuaizhizao_route_access import require_kuaizhizao_module_access
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError
from infra.models.user import User

from apps.kuaizhizao.schemas.sales_contract import (
    SalesContractChangeCreate,
    SalesContractChangeResponse,
    SalesContractConvertToOrderRequest,
    SalesContractPushToWorkOrderRequest,
    SalesContractCreate,
    SalesContractListResponse,
    SalesContractResponse,
    SalesContractReviewAction,
    SalesContractUpdate,
    SalesContractAlertItem,
    SalesContractExecutionSummary,
)
from datetime import date

from apps.kuaizhizao.services.sales_contract_service import (
    SalesContractService,
    SALES_CONTRACT_SORTABLE_FIELDS,
)
from apps.kuaizhizao.services.contract_milestone_billing_service import ContractMilestoneBillingService
from apps.kuaizhizao.utils.document_field_mask import (
    KUAIZHIZAO_SALES_CONTRACT_RESOURCE,
    mask_kuaizhizao_model,
    mask_kuaizhizao_page,
)

service = SalesContractService()
billing_service = ContractMilestoneBillingService()
router = APIRouter(
    prefix="/sales-contracts",
    tags=["App - Kuaige Zhizao - Sales Contracts"],
    dependencies=[Depends(require_kuaizhizao_module_access("sales-contract"))],
)


@router.post("", response_model=SalesContractResponse, summary="Create sales contract")
async def create_contract(
    data: SalesContractCreate,
    auto_submit: bool = Query(False),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.create_contract(tenant_id, data, current_user.id, auto_submit=auto_submit)
    except ValidationError as e:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        logger.exception("创建销售合同失败: {}", e)
        raise HTTPException(status_code=500, detail=f"创建销售合同失败: {e}")


@router.get("", response_model=SalesContractListResponse, summary="List sales contracts")
async def list_contracts(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    status: Optional[str] = Query(None),
    contract_type: Optional[str] = Query(None),
    keyword: Optional[str] = Query(None, description="关键词（合同编号、客户、来源报价、销售员、物料）"),
    include_items: bool = Query(False, description="是否附带合同明细（明细表格视图）"),
    customer_id: Optional[int] = Query(None, description="客户 ID"),
    contract_code: Optional[str] = Query(None, description="合同编号（模糊）"),
    start_date: Optional[date] = Query(None, description="签订日期起"),
    end_date: Optional[date] = Query(None, description="签订日期止"),
    order_by: Optional[str] = Query(None, description="排序字段，如 contract_date、-updated_at（前缀-表示降序）"),
    pullable_only: Optional[bool] = Query(
        None,
        description="仅可加载建销售订单：生效中、已审核且在有效期内",
    ),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    safe_order_by = None
    if order_by:
        field = order_by.lstrip("-")
        if field in SALES_CONTRACT_SORTABLE_FIELDS:
            safe_order_by = order_by
    result = await service.list_contracts(
        tenant_id,
        skip=skip,
        limit=limit,
        status=status,
        contract_type=contract_type,
        keyword=keyword,
        customer_id=customer_id,
        contract_code=contract_code,
        start_date=start_date,
        end_date=end_date,
        order_by=safe_order_by,
        pullable_only=pullable_only,
        include_items=include_items,
        current_user=current_user,
    )
    payload = result.model_dump()
    masked = await mask_kuaizhizao_page(
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource=KUAIZHIZAO_SALES_CONTRACT_RESOURCE,
        page=payload,
        rows_key="items",
        row_items_key="items",
    )
    return SalesContractListResponse(**masked)


@router.get("/alerts", response_model=List[SalesContractAlertItem], summary="Contract alerts")
async def list_alerts(
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    return await service.list_alerts(tenant_id, current_user=current_user)


@router.get("/execution-summary", response_model=List[SalesContractExecutionSummary], summary="Framework execution summary")
async def execution_summary(
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    return await service.get_execution_summaries(tenant_id, current_user=current_user)


@router.get(
    "/sales-order-pull-lines",
    summary="Open contract lines for sales order pull",
    dependencies=[Depends(require_read_or_display("kuaizhizao:sales-contract"))],
)
async def list_sales_contract_sales_order_pull_lines(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None, description="物料编码/名称/规格"),
    contract_id: Optional[int] = Query(None, description="来源销售合同"),
    pullable_only: bool = Query(True, description="仅剩余可释放量大于 0"),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.list_sales_contract_sales_order_pull_lines(
            tenant_id=tenant_id,
            skip=skip,
            limit=limit,
            keyword=keyword,
            contract_id=contract_id,
            pullable_only=pullable_only,
        )
    except BusinessLogicError as e:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception:
        logger.exception("列出销售订单取单合同开口行失败")
        raise HTTPException(
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="列出销售订单取单合同开口行失败",
        )


@router.get("/{contract_id}", response_model=SalesContractResponse, summary="Get sales contract")
async def get_contract(
    contract_id: int = Path(...),
    include_items: bool = Query(True),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    try:
        contract = await service.get_contract_by_id(
            tenant_id, contract_id, include_items=include_items, current_user=current_user
        )
        return await mask_kuaizhizao_model(
            tenant_id=tenant_id,
            user_id=current_user.id,
            resource=KUAIZHIZAO_SALES_CONTRACT_RESOURCE,
            model=contract,
            items_key="items",
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.put("/{contract_id}", response_model=SalesContractResponse, summary="Update sales contract")
async def update_contract(
    contract_id: int,
    data: SalesContractUpdate,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.update_contract(
            tenant_id, contract_id, data, current_user.id, current_user=current_user
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except (BusinessLogicError, ValidationError) as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/{contract_id}", summary="Delete sales contract")
async def delete_contract(
    contract_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        await service.delete_contract(
            tenant_id, contract_id, current_user.id, current_user=current_user
        )
        return {"success": True}
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{contract_id}/submit", response_model=SalesContractResponse, summary="草稿或已驳回变为已提交，不启动审批")
async def submit_contract(
    contract_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.commit_contract(
            tenant_id, contract_id, current_user.id, current_user=current_user
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{contract_id}/approve", response_model=SalesContractResponse, summary="Approve contract")
async def approve_contract(
    contract_id: int,
    body: SalesContractReviewAction = Body(default_factory=SalesContractReviewAction),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        name = getattr(current_user, "full_name", None) or getattr(current_user, "username", str(current_user.id))
        return await service.approve_contract(
            tenant_id, contract_id, current_user.id, name, body.review_remarks
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{contract_id}/reject", response_model=SalesContractResponse, summary="Reject contract")
async def reject_contract(
    contract_id: int,
    body: SalesContractReviewAction = Body(default_factory=SalesContractReviewAction),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        name = getattr(current_user, "full_name", None) or getattr(current_user, "username", str(current_user.id))
        return await service.reject_contract(
            tenant_id, contract_id, current_user.id, name, body.review_remarks
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{contract_id}/withdraw", response_model=SalesContractResponse, summary="Withdraw submitted contract")
async def withdraw_contract(
    contract_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """待审核合同撤回到草稿。"""
    try:
        return await service.withdraw_contract(
            tenant_id, contract_id, current_user.id, current_user=current_user
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{contract_id}/revoke-review", response_model=SalesContractResponse, summary="Revoke contract approval")
async def revoke_contract_review(
    contract_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """已生效且未释放的合同撤回审核，回到待审核。"""
    try:
        return await service.revoke_contract_approval(tenant_id, contract_id, current_user.id)
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{contract_id}/print", summary="Print sales contract")
async def print_contract(
    contract_id: int = Path(...),
    template_code: Optional[str] = Query(None, description="打印模板代码"),
    template_uuid: Optional[str] = Query(None, description="打印模板UUID"),
    output_format: str = Query("html", description="输出格式"),
    response_format: str = Query("json", description="响应格式"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    import base64
    from apps.kuaizhizao.services.print_service import DocumentPrintService
    from fastapi.responses import HTMLResponse, JSONResponse, Response

    try:
        result = await DocumentPrintService().print_document(
            tenant_id=tenant_id,
            document_type="sales_contract",
            document_id=contract_id,
            template_code=template_code,
            template_uuid=template_uuid,
            output_format=output_format,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(e))

    if (
        (output_format or "html").lower() == "pdf"
        and (response_format or "json").lower() in {"pdf", "binary", "raw"}
        and result.get("mime_type") == "application/pdf"
    ):
        raw = base64.b64decode(result.get("content") or "")
        return Response(
            content=raw,
            media_type="application/pdf",
            headers={"Content-Disposition": f'inline; filename="sales-contract-{contract_id}.pdf"'},
        )
    if response_format == "html":
        return HTMLResponse(content=result.get("content", ""), status_code=200)
    return JSONResponse(content=result, status_code=200)


@router.get("/{contract_id}/print-variables", summary="Sales contract print variables")
async def get_contract_print_variables(
    contract_id: int = Path(...),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.services.print_service import DocumentPrintService

    try:
        variables = await DocumentPrintService().get_document_variables_for_print(
            tenant_id, "sales_contract", contract_id
        )
        return {"success": True, "variables": variables}
    except NotFoundError as e:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(e))


@router.post("/from-quotation/{quotation_id}", response_model=SalesContractResponse, summary="Convert quotation to contract")
async def convert_from_quotation(
    quotation_id: int,
    contract_type: str = Query("single"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.convert_from_quotation(
            tenant_id, quotation_id, current_user.id, contract_type=contract_type
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post(
    "/from-sales-order/{sales_order_id}",
    response_model=SalesContractResponse,
    summary="Backfill sales contract from sales order",
    dependencies=[Depends(require_permission_codes("kuaizhizao:sales-contract:create"))],
)
async def convert_from_sales_order(
    sales_order_id: int = Path(..., description="销售订单 ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.convert_from_sales_order(
            tenant_id, sales_order_id, current_user.id
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{contract_id}/convert-to-order", summary="Release sales order from contract")
async def convert_to_order(
    contract_id: int,
    body: SalesContractConvertToOrderRequest = Body(default_factory=SalesContractConvertToOrderRequest),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        sales_order, contract = await service.convert_to_sales_order(
            tenant_id,
            contract_id,
            current_user.id,
            selected_item_ids=body.selected_item_ids,
            release_lines=body.release_lines,
            current_user=current_user,
        )
        from apps.kuaizhizao.services.sales_order_service import SalesOrderService

        so_resp = await SalesOrderService().get_sales_order_by_id(
            tenant_id=tenant_id,
            sales_order_id=int(sales_order.id),
            include_items=False,
            current_user=current_user,
        )
        return {"sales_order": so_resp, "contract": contract}
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=409, detail=str(e))


@router.post(
    "/{contract_id}/push-to-sales-order/draft",
    summary="Draft sales order create payload from sales contract",
)
async def draft_sales_order_from_sales_contract(
    contract_id: int = Path(..., description="销售合同 ID"),
    body: SalesContractConvertToOrderRequest = Body(default_factory=SalesContractConvertToOrderRequest),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.draft_sales_order_create_from_sales_contract(
            tenant_id=tenant_id,
            contract_id=contract_id,
            selected_item_ids=body.selected_item_ids,
            release_lines=body.release_lines,
            current_user=current_user,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get(
    "/{contract_id}/push-to-sales-order/preview",
    summary="Push sales contract to sales order preview",
)
async def preview_push_to_sales_order(
    contract_id: int,
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    try:
        return await service.preview_push_sales_contract_to_sales_order(
            tenant_id, contract_id, current_user=current_user
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get(
    "/{contract_id}/push-to-work-order/preview",
    summary="Direct push sales contract to work order preview",
)
async def preview_push_to_work_order(
    contract_id: int,
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    try:
        return await service.preview_push_sales_contract_to_work_order(
            tenant_id, contract_id, current_user=current_user
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post(
    "/{contract_id}/push-to-work-order",
    summary="Direct push sales contract to work order",
)
async def push_to_work_order(
    contract_id: int,
    body: SalesContractPushToWorkOrderRequest = Body(
        default_factory=SalesContractPushToWorkOrderRequest
    ),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.push_sales_contract_to_work_order(
            tenant_id=tenant_id,
            contract_id=contract_id,
            created_by=current_user.id,
            selected_item_ids=body.selected_item_ids,
            release_lines=body.release_lines,
            work_order_granularity=body.work_order_granularity,
            push_mode=body.push_mode,
            current_user=current_user,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=409, detail=str(e))


@router.post("/{contract_id}/changes", response_model=SalesContractChangeResponse, summary="Create contract change")
async def create_change(
    contract_id: int,
    data: SalesContractChangeCreate,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.create_contract_change(
            tenant_id, contract_id, data, current_user.id, current_user=current_user
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/changes/{change_id}/approve", response_model=SalesContractChangeResponse, summary="Approve contract change")
async def approve_change(
    change_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.approve_contract_change(tenant_id, change_id, current_user.id)
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{contract_id}/close", response_model=SalesContractResponse, summary="Close contract")
async def close_contract(
    contract_id: int,
    reason: Optional[str] = Body(None, embed=True),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.close_contract(
            tenant_id, contract_id, current_user.id, reason, current_user=current_user
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{contract_id}/payment-summary", summary="Contract payment summary")
async def payment_summary(
    contract_id: int,
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    try:
        return await service.get_payment_summary(
            tenant_id, contract_id, current_user=current_user
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/{contract_id}/changes", response_model=List[SalesContractChangeResponse], summary="List contract changes")
async def list_changes(
    contract_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    return await service.list_contract_changes(
        tenant_id, contract_id=contract_id, skip=skip, limit=limit, current_user=current_user
    )


@router.post("/{contract_id}/milestones/{milestone_id}/generate-receivable", summary="Generate receivable from milestone")
async def generate_milestone_receivable(
    contract_id: int,
    milestone_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await billing_service.generate_receivable_for_milestone(
            tenant_id, contract_id, milestone_id, current_user.id
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=409, detail=str(e))


@router.post("/changes/{change_id}/submit", response_model=SalesContractChangeResponse, summary="Submit contract change")
async def submit_change(
    change_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.submit_contract_change(tenant_id, change_id, current_user.id)
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/changes/{change_id}/reject", response_model=SalesContractChangeResponse, summary="Reject contract change")
async def reject_change(
    change_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        return await service.reject_contract_change(tenant_id, change_id, current_user.id)
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))
