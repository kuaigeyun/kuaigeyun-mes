"""
质量改进 API

包含：8D、不合格品台账、OQC、SPC。
"""

from datetime import datetime
from typing import Any, Dict, List, Optional
import uuid

from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query, Request
from fastapi.responses import HTMLResponse, JSONResponse
from loguru import logger

from apps.kuaizhizao.schemas.defect_record import DefectRecordListResponse, DefectRecordResponse
from apps.kuaizhizao.utils.document_field_mask import (
    KUAIZHIZAO_QUALITY_OQC_INSPECTION_RESOURCE,
    mask_kuaizhizao_model,
    mask_kuaizhizao_page,
)
from apps.kuaizhizao.schemas.quality import (
    QualityInspectionApplyPlanBody,
    QualityInspectionAttachmentsPatch,
)
from apps.kuaizhizao.schemas.quality_improvement import (
    NonconformingDispositionUpdate,
    OQCInspectionConduct,
    OQCInspectionCreate,
    OQCInspectionResponse,
    Quality8DCreate,
    Quality8DHistoryEntry,
    Quality8DListResponse,
    Quality8DResponse,
    Quality8DStageRevisionEntry,
    Quality8DStageUnlockRequest,
    Quality8DStageAssignmentBatchUpsert,
    Quality8DStageAssignmentResponse,
    Quality8DStageRejectRequest,
    Quality8DActionItemCreate,
    Quality8DActionItemUpdate,
    Quality8DActionItemResponse,
    Quality8DTransition,
    Quality8DUpdate,
    SPCChartResponse,
    SPCSampleCreate,
    SPCSampleListResponse,
    SPCSampleResponse,
)
from apps.kuaizhizao.services.spc_list_core import SPC_SAMPLE_SORTABLE_FIELDS
from apps.kuaizhizao.services.defect_record_service import DefectRecordService
from apps.kuaizhizao.services.oqc_inspection_service import OQCInspectionService
from apps.kuaizhizao.services.quality_improvement_service import Quality8DService, SPCService
from apps.kuaizhizao.services.eight_d_collaboration_service import EightDCollaborationService
from core.api.deps.access import require_permission_codes, get_auth_context, ensure_permission_codes, AuthContext
from core.api.deps import get_current_tenant, get_current_user
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError
from infra.models.user import User

router = APIRouter(tags=["App - Kuaige Zhizao - Quality Improvement"])


def _http_exception_with_trace(
    status_code: int,
    message: str,
    route: str,
    tenant_id: Optional[int] = None,
    trace_id: Optional[str] = None,
) -> HTTPException:
    tid = trace_id or uuid.uuid4().hex
    logger.warning(
        "quality_improvement_api_error trace_id={} tenant_id={} route={} status_code={} message={}",
        tid,
        tenant_id,
        route,
        status_code,
        message,
    )
    return HTTPException(
        status_code=status_code,
        detail={"message": message, "trace_id": tid},
    )


quality_8d_service = Quality8DService()
defect_record_service = DefectRecordService()
oqc_service = OQCInspectionService()
spc_service = SPCService()

_8D_READ = Depends(require_permission_codes("kuaizhizao:quality-management-eight-d-reports:read"))
_8D_CREATE = Depends(require_permission_codes("kuaizhizao:quality-management-eight-d-reports:create"))
_8D_UPDATE_OR_CLOSE = Depends(
    require_permission_codes(
        "kuaizhizao:quality-management-eight-d-reports:update",
        "kuaizhizao:quality-management-eight-d-reports:close",
    )
)
_8D_DELETE = Depends(require_permission_codes("kuaizhizao:quality-management-eight-d-reports:delete"))
_8D_PRINT = Depends(require_permission_codes("kuaizhizao:quality-management-eight-d-reports:print"))
_8D_ASSIGN = Depends(require_permission_codes("kuaizhizao:quality-management-eight-d-reports:assign"))
_8D_SUBMIT = Depends(require_permission_codes("kuaizhizao:quality-management-eight-d-reports:submit"))
_8D_APPROVE = Depends(require_permission_codes("kuaizhizao:quality-management-eight-d-reports:approve"))
_NC_READ = Depends(require_permission_codes("kuaizhizao:quality-management-nonconforming-ledger:read"))
_NC_UPDATE = Depends(require_permission_codes("kuaizhizao:quality-management-nonconforming-ledger:update"))
_NC_REVOKE = Depends(require_permission_codes("kuaizhizao:quality-management-nonconforming-ledger:revoke"))
_OQC_READ = Depends(require_permission_codes("kuaizhizao:quality-management-oqc-inspection:read"))
_OQC_CREATE = Depends(require_permission_codes("kuaizhizao:quality-management-oqc-inspection:create"))
_OQC_UPDATE = Depends(require_permission_codes("kuaizhizao:quality-management-oqc-inspection:update"))
_OQC_EXECUTE = Depends(require_permission_codes("kuaizhizao:quality-management-oqc-inspection:execute"))
_OQC_DELETE = Depends(require_permission_codes("kuaizhizao:quality-management-oqc-inspection:delete"))
_OQC_EXPORT = Depends(require_permission_codes("kuaizhizao:quality-management-oqc-inspection:export"))
_OQC_REVOKE = Depends(require_permission_codes("kuaizhizao:quality-management-oqc-inspection:revoke"))
_SPC_READ = Depends(require_permission_codes("kuaizhizao:quality-management-spc-monitor:read"))
_SPC_CREATE = Depends(require_permission_codes("kuaizhizao:quality-management-spc-monitor:create"))


@router.get("/quality-8d-reports", response_model=Quality8DListResponse, summary="List 8D reports")
async def list_quality_8d_reports(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    status: Optional[str] = Query(None),
    severity: Optional[str] = Query(None, description="严重程度"),
    owner_id: Optional[int] = Query(None),
    overdue_only: bool = Query(False),
    keyword: Optional[str] = Query(None, description="模糊搜索"),
    order_by: Optional[str] = Query(None, description="排序字段（前缀-表示降序）"),
    created_start_date: Optional[str] = Query(None, description="创建开始日期 YYYY-MM-DD"),
    created_end_date: Optional[str] = Query(None, description="创建结束日期 YYYY-MM-DD"),
    due_start_date: Optional[str] = Query(None, description="计划完成开始日期 YYYY-MM-DD"),
    due_end_date: Optional[str] = Query(None, description="计划完成结束日期 YYYY-MM-DD"),
    my_stage_pending: bool = Query(False, description="待我负责阶段"),
    my_action_pending: bool = Query(False, description="待我行动项"),
    _auth= _8D_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Quality8DListResponse:
    return await quality_8d_service.list_reports(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        status=status,
        severity=severity,
        owner_id=owner_id,
        overdue_only=overdue_only,
        my_stage_pending=my_stage_pending,
        my_action_pending=my_action_pending,
        viewer_user_id=current_user.id,
        keyword=keyword,
        order_by=order_by,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
        due_start_date=due_start_date,
        due_end_date=due_end_date,
    )


@router.post("/quality-8d-reports", response_model=Quality8DResponse, summary="Create 8D report")
async def create_quality_8d_report(
    payload: Quality8DCreate,
    _auth= _8D_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Quality8DResponse:
    return await quality_8d_service.create_report(tenant_id=tenant_id, user_id=current_user.id, payload=payload)


@router.get("/quality-8d-reports/{report_id}", response_model=Quality8DResponse, summary="Get 8D report")
async def get_quality_8d_report(
    report_id: int = Path(...),
    _auth= _8D_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Quality8DResponse:
    return await quality_8d_service.get_report(
        tenant_id=tenant_id,
        report_id=report_id,
        viewer_user_id=current_user.id,
    )


@router.put("/quality-8d-reports/{report_id}", response_model=Quality8DResponse, summary="Update 8D report")
async def update_quality_8d_report(
    payload: Quality8DUpdate,
    report_id: int = Path(...),
    _auth= _8D_UPDATE_OR_CLOSE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Quality8DResponse:
    return await quality_8d_service.update_report(
        tenant_id=tenant_id,
        report_id=report_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.post("/quality-8d-reports/{report_id}/transition", response_model=Quality8DResponse, summary="Transition 8D stage")
async def transition_quality_8d_report(
    request: Request,
    payload: Quality8DTransition,
    report_id: int = Path(...),
    auth: AuthContext = Depends(get_auth_context),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
) -> Quality8DResponse:
    required_permission = (
        "kuaizhizao:quality-management-eight-d-reports:close"
        if payload.to_status == "closed"
        else "kuaizhizao:quality-management-eight-d-reports:update"
    )
    await ensure_permission_codes(
        auth,
        tenant_id,
        request,
        [required_permission],
        require_all=True,
    )
    return await quality_8d_service.transition(
        tenant_id=tenant_id,
        report_id=report_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.get(
    "/quality-8d-reports/{report_id}/history",
    response_model=List[Quality8DHistoryEntry],
    summary="Get 8D history",
)
async def get_quality_8d_report_history(
    report_id: int = Path(...),
    _auth=_8D_READ,
    tenant_id: int = Depends(get_current_tenant),
) -> List[Quality8DHistoryEntry]:
    _ = _auth
    return await quality_8d_service.get_history(tenant_id=tenant_id, report_id=report_id)


@router.get(
    "/quality-8d-reports/{report_id}/stage-revisions",
    response_model=List[Quality8DStageRevisionEntry],
    summary="List 8D stage revision history",
)
async def get_quality_8d_stage_revisions(
    report_id: int = Path(..., description="8D 报告ID"),
    stage_key: Optional[str] = Query(None, description="阶段键，空则返回全部"),
    tenant_id: int = Depends(get_current_tenant),
    _auth: AuthContext = _8D_READ,
):
    return await quality_8d_service.get_stage_revisions(
        tenant_id=tenant_id,
        report_id=report_id,
        stage_key=stage_key,
    )


@router.post(
    "/quality-8d-reports/{report_id}/stage-unlock",
    response_model=Quality8DResponse,
    summary="Request edit unlock for completed 8D stage",
)
async def request_quality_8d_stage_unlock(
    report_id: int = Path(..., description="8D 报告ID"),
    payload: Quality8DStageUnlockRequest = Body(...),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
    _auth: AuthContext = _8D_UPDATE_OR_CLOSE,
):
    return await quality_8d_service.request_stage_unlock(
        tenant_id=tenant_id,
        report_id=report_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.get(
    "/quality-8d-reports/{report_id}/stage-assignments",
    response_model=List[Quality8DStageAssignmentResponse],
    summary="List 8D stage assignments",
)
async def list_quality_8d_stage_assignments(
    report_id: int = Path(...),
    _auth=_8D_READ,
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    return await EightDCollaborationService.list_assignments(tenant_id, report_id)


@router.put(
    "/quality-8d-reports/{report_id}/stage-assignments",
    response_model=List[Quality8DStageAssignmentResponse],
    summary="Upsert 8D stage assignments",
)
async def upsert_quality_8d_stage_assignments(
    report_id: int = Path(...),
    payload: Quality8DStageAssignmentBatchUpsert = Body(...),
    _auth=_8D_ASSIGN,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    return await EightDCollaborationService.upsert_assignments(
        tenant_id, report_id, current_user.id, payload
    )


@router.post(
    "/quality-8d-reports/{report_id}/stage-assignments/{stage_key}/submit",
    response_model=Quality8DStageAssignmentResponse,
    summary="Submit 8D stage for review",
)
async def submit_quality_8d_stage(
    report_id: int = Path(...),
    stage_key: str = Path(...),
    _auth=_8D_SUBMIT,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    return await EightDCollaborationService.submit_stage(
        tenant_id, report_id, stage_key, current_user.id
    )


@router.post(
    "/quality-8d-reports/{report_id}/stage-assignments/{stage_key}/approve",
    response_model=Quality8DStageAssignmentResponse,
    summary="Approve submitted 8D stage",
)
async def approve_quality_8d_stage(
    report_id: int = Path(...),
    stage_key: str = Path(...),
    _auth=_8D_APPROVE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    user_info = await quality_8d_service.get_user_info(current_user.id)
    return await EightDCollaborationService.approve_stage(
        tenant_id, report_id, stage_key, current_user.id, user_info["name"]
    )


@router.post(
    "/quality-8d-reports/{report_id}/stage-assignments/{stage_key}/reject",
    response_model=Quality8DStageAssignmentResponse,
    summary="Reject submitted 8D stage",
)
async def reject_quality_8d_stage(
    report_id: int = Path(...),
    stage_key: str = Path(...),
    payload: Quality8DStageRejectRequest = Body(...),
    _auth=_8D_APPROVE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    user_info = await quality_8d_service.get_user_info(current_user.id)
    return await EightDCollaborationService.reject_stage(
        tenant_id, report_id, stage_key, current_user.id, user_info["name"], payload.reason
    )


@router.get(
    "/quality-8d-reports/{report_id}/action-items",
    response_model=List[Quality8DActionItemResponse],
    summary="List 8D action items",
)
async def list_quality_8d_action_items(
    report_id: int = Path(...),
    discipline: Optional[str] = Query(None),
    _auth=_8D_READ,
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    return await EightDCollaborationService.list_action_items(tenant_id, report_id, discipline)


@router.post(
    "/quality-8d-reports/{report_id}/action-items",
    response_model=Quality8DActionItemResponse,
    summary="Create 8D action item",
)
async def create_quality_8d_action_item(
    report_id: int = Path(...),
    payload: Quality8DActionItemCreate = Body(...),
    _auth=_8D_UPDATE_OR_CLOSE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    return await EightDCollaborationService.create_action_item(
        tenant_id, report_id, current_user.id, payload
    )


@router.put(
    "/quality-8d-reports/{report_id}/action-items/{item_id}",
    response_model=Quality8DActionItemResponse,
    summary="Update 8D action item",
)
async def update_quality_8d_action_item(
    report_id: int = Path(...),
    item_id: int = Path(...),
    payload: Quality8DActionItemUpdate = Body(...),
    _auth=_8D_UPDATE_OR_CLOSE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    return await EightDCollaborationService.update_action_item(
        tenant_id, report_id, item_id, current_user.id, payload
    )


@router.delete(
    "/quality-8d-reports/{report_id}/action-items/{item_id}",
    summary="Delete 8D action item",
)
async def delete_quality_8d_action_item(
    report_id: int = Path(...),
    item_id: int = Path(...),
    _auth=_8D_ASSIGN,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    await EightDCollaborationService.delete_action_item(
        tenant_id, report_id, item_id, current_user.id
    )
    return {"success": True}


@router.post(
    "/quality-8d-reports/{report_id}/action-items/{item_id}/complete",
    response_model=Quality8DActionItemResponse,
    summary="Complete 8D action item",
)
async def complete_quality_8d_action_item(
    report_id: int = Path(...),
    item_id: int = Path(...),
    _auth=_8D_SUBMIT,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    return await EightDCollaborationService.complete_action_item(
        tenant_id, report_id, item_id, current_user.id
    )


@router.post(
    "/quality-8d-reports/{report_id}/action-items/{item_id}/verify",
    response_model=Quality8DActionItemResponse,
    summary="Verify 8D action item",
)
async def verify_quality_8d_action_item(
    report_id: int = Path(...),
    item_id: int = Path(...),
    _auth=_8D_APPROVE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    user_info = await quality_8d_service.get_user_info(current_user.id)
    return await EightDCollaborationService.verify_action_item(
        tenant_id, report_id, item_id, current_user.id, user_info["name"]
    )


@router.get("/quality-8d-reports/{report_id}/print", summary="Print 8D report")
async def print_quality_8d_report(
    report_id: int = Path(..., description="8D 报告ID"),
    template_code: Optional[str] = Query(None, description="打印模板代码"),
    template_uuid: Optional[str] = Query(None, description="打印模板UUID"),
    output_format: str = Query("html", description="输出格式"),
    response_format: str = Query("json", description="响应格式"),
    _auth=_8D_PRINT,
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.services.print_service import DocumentPrintService

    _ = _auth
    try:
        result = await DocumentPrintService().print_document(
            tenant_id=tenant_id,
            document_type="eight_d_report",
            document_id=report_id,
            template_code=template_code,
            template_uuid=template_uuid,
            output_format=output_format,
        )
    except NotFoundError as e:
        raise _http_exception_with_trace(
            404, str(e), "/quality-8d-reports/{report_id}/print", tenant_id
        )
    except (ValidationError, BusinessLogicError) as e:
        raise _http_exception_with_trace(
            400, str(e), "/quality-8d-reports/{report_id}/print", tenant_id
        )
    if response_format == "html":
        return HTMLResponse(content=result.get("content", ""), status_code=200)
    return JSONResponse(content=result, status_code=200)


@router.get(
    "/quality-8d-reports/{report_id}/print-variables",
    summary="8D report print variables",
)
async def get_quality_8d_report_print_variables(
    report_id: int = Path(..., description="8D 报告ID"),
    _auth=_8D_PRINT,
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.services.print_service import DocumentPrintService

    _ = _auth
    try:
        return await DocumentPrintService().get_print_variables(
            tenant_id=tenant_id,
            document_type="eight_d_report",
            document_id=report_id,
        )
    except NotFoundError as e:
        raise _http_exception_with_trace(
            404,
            str(e),
            "/quality-8d-reports/{report_id}/print-variables",
            tenant_id,
        )
    except (ValidationError, BusinessLogicError) as e:
        raise _http_exception_with_trace(
            400,
            str(e),
            "/quality-8d-reports/{report_id}/print-variables",
            tenant_id,
        )


@router.delete("/quality-8d-reports/{report_id}", summary="Delete 8D report")
async def delete_quality_8d_report(
    report_id: int = Path(...),
    _auth=_8D_DELETE,
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    _ = _auth
    await quality_8d_service.delete_report(tenant_id=tenant_id, report_id=report_id, user_id=current_user.id)
    return {"success": True}


@router.post("/exceptions/quality/{exception_id}/start-8d", response_model=Quality8DResponse, summary="Start 8D from quality exception")
async def start_8d_from_exception(
    exception_id: int = Path(..., description="质量异常ID"),
    title: str = Body(..., embed=True, description="8D 标题"),
    _auth= _8D_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Quality8DResponse:
    return await quality_8d_service.create_report(
        tenant_id=tenant_id,
        user_id=current_user.id,
        payload=Quality8DCreate(quality_exception_id=exception_id, title=title),
    )


@router.post("/nonconforming-ledger/{defect_id}/start-8d", response_model=Quality8DResponse, summary="Start 8D from defect record")
async def start_8d_from_defect(
    defect_id: int = Path(..., description="不合格品台账ID"),
    title: str = Body(..., embed=True, description="8D 标题"),
    _auth=_8D_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Quality8DResponse:
    from apps.kuaizhizao.models.defect_record import DefectRecord
    from infra.exceptions.exceptions import NotFoundError

    defect = await DefectRecord.get_or_none(
        id=defect_id, tenant_id=tenant_id, deleted_at__isnull=True
    )
    if not defect:
        raise NotFoundError(f"不合格品记录不存在: {defect_id}")
    return await quality_8d_service.create_report(
        tenant_id=tenant_id,
        user_id=current_user.id,
        payload=Quality8DCreate(
            defect_record_id=defect_id,
            title=title,
            d2_problem=defect.defect_reason,
        ),
    )


@router.get("/nonconforming-ledger", summary="List nonconforming ledger")
async def list_nonconforming_ledger(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    status: Optional[str] = Query(None),
    defect_type: Optional[str] = Query(None),
    disposition: Optional[str] = Query(None),
    incoming_inspection_id: Optional[int] = Query(None),
    process_inspection_id: Optional[int] = Query(None),
    finished_goods_inspection_id: Optional[int] = Query(None),
    defect_id: Optional[int] = Query(None, description="台账ID"),
    keyword: Optional[str] = Query(None, description="模糊搜索"),
    order_by: Optional[str] = Query(None, description="排序字段（前缀-表示降序）"),
    created_start_date: Optional[str] = Query(None, description="创建开始日期 YYYY-MM-DD"),
    created_end_date: Optional[str] = Query(None, description="创建结束日期 YYYY-MM-DD"),
    _auth= _NC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await defect_record_service.list_defect_records(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        status=status,
        defect_type=defect_type,
        disposition=disposition,
        incoming_inspection_id=incoming_inspection_id,
        process_inspection_id=process_inspection_id,
        finished_goods_inspection_id=finished_goods_inspection_id,
        defect_id=defect_id,
        keyword=keyword,
        order_by=order_by,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
    )


@router.get(
    "/nonconforming-ledger/{defect_id}",
    response_model=DefectRecordResponse,
    summary="Get nonconforming ledger",
)
async def get_nonconforming_ledger(
    defect_id: int = Path(..., description="不合格品台账ID"),
    _auth=_NC_READ,
    tenant_id: int = Depends(get_current_tenant),
) -> DefectRecordResponse:
    _ = _auth
    return await defect_record_service.get_defect_record(
        tenant_id=tenant_id,
        defect_id=defect_id,
    )


@router.put("/nonconforming-ledger/{defect_id}/disposition", response_model=DefectRecordResponse, summary="Update NC disposition")
async def update_nonconforming_disposition(
    payload: NonconformingDispositionUpdate,
    defect_id: int = Path(...),
    _auth= _NC_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> DefectRecordResponse:
    return await defect_record_service.update_disposition(
        tenant_id=tenant_id,
        defect_id=defect_id,
        updated_by=current_user.id,
        disposition=payload.disposition,
        status=payload.status,
        quarantine_location=payload.quarantine_location,
        quarantine_warehouse_id=payload.quarantine_warehouse_id,
        stock_warehouse_id=payload.stock_warehouse_id,
        downgrade_material_id=payload.downgrade_material_id,
        downgrade_warehouse_id=payload.downgrade_warehouse_id,
        location_id=payload.location_id,
        location_code=payload.location_code,
        remarks=payload.remarks,
        attachments=payload.attachments,
    )


@router.post(
    "/nonconforming-ledger/{defect_id}/revoke-disposition",
    response_model=DefectRecordResponse,
    summary="Revoke NC disposition",
)
async def revoke_nonconforming_disposition(
    defect_id: int = Path(..., description="不合格品台账ID"),
    _auth=_NC_REVOKE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> DefectRecordResponse:
    _ = _auth
    return await defect_record_service.revoke_disposition(
        tenant_id=tenant_id,
        defect_id=defect_id,
        updated_by=current_user.id,
    )


@router.get("/oqc-inspections", summary="List OQC inspections")
async def list_oqc_inspections(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    status: Optional[str] = Query(None),
    shipment_notice_id: Optional[int] = Query(None, description="发货通知单ID"),
    sales_delivery_id: Optional[int] = Query(None, description="销售出库单ID"),
    keyword: Optional[str] = Query(None, description="模糊搜索"),
    order_by: Optional[str] = Query(None, description="排序字段（前缀-表示降序）"),
    inspection_start_date: Optional[str] = Query(None, description="检验开始日期 YYYY-MM-DD"),
    inspection_end_date: Optional[str] = Query(None, description="检验结束日期 YYYY-MM-DD"),
    created_start_date: Optional[str] = Query(None, description="创建开始日期 YYYY-MM-DD"),
    created_end_date: Optional[str] = Query(None, description="创建结束日期 YYYY-MM-DD"),
    _auth= _OQC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    result = await oqc_service.list(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        status=status,
        shipment_notice_id=shipment_notice_id,
        sales_delivery_id=sales_delivery_id,
        keyword=keyword,
        order_by=order_by,
        inspection_start_date=inspection_start_date,
        inspection_end_date=inspection_end_date,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
        viewer_id=current_user.id,
    )
    if isinstance(result, dict) and isinstance(result.get("data"), list):
        return await mask_kuaizhizao_page(
            tenant_id=tenant_id,
            user_id=current_user.id,
            resource=KUAIZHIZAO_QUALITY_OQC_INSPECTION_RESOURCE,
            page=result,
            rows_key="data",
        )
    return result


@router.post("/oqc-inspections", response_model=OQCInspectionResponse, summary="Create OQC inspection")
async def create_oqc_inspection(
    payload: OQCInspectionCreate,
    _auth= _OQC_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OQCInspectionResponse:
    return await oqc_service.create(tenant_id=tenant_id, user_id=current_user.id, payload=payload)


@router.get(
    "/oqc-inspections/pull-candidates/shipment-notices",
    summary="List shipment notice pull candidates for OQC",
)
async def list_oqc_shipment_notice_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    notice_code: Optional[str] = Query(None, description="发货通知单号（模糊）"),
    _auth=_OQC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await oqc_service.list_shipment_notice_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        notice_code=notice_code,
    )


@router.get(
    "/oqc-inspections/pull-candidates/sales-deliveries",
    summary="List sales delivery pull candidates for OQC",
)
async def list_oqc_sales_delivery_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    delivery_code: Optional[str] = Query(None, description="销售出库单号（模糊）"),
    _auth=_OQC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await oqc_service.list_sales_delivery_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        delivery_code=delivery_code,
    )


@router.get(
    "/oqc-inspections/from-shipment-notice/{notice_id}/pull-preview",
    summary="Preview pull OQC from shipment notice",
)
async def preview_pull_oqc_from_shipment_notice(
    notice_id: int = Path(..., description="发货通知单ID"),
    _auth=_OQC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await oqc_service.preview_pull_from_shipment_notice(
        tenant_id=tenant_id,
        notice_id=notice_id,
    )


@router.get(
    "/oqc-inspections/from-sales-delivery/{delivery_id}/pull-preview",
    summary="Preview pull OQC from sales delivery",
)
async def preview_pull_oqc_from_sales_delivery(
    delivery_id: int = Path(..., description="销售出库单ID"),
    _auth=_OQC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await oqc_service.preview_pull_from_sales_delivery(
        tenant_id=tenant_id,
        delivery_id=delivery_id,
    )


@router.post(
    "/oqc-inspections/from-shipment-notice/{notice_id}",
    response_model=List[OQCInspectionResponse],
    summary="Create OQC inspections from shipment notice",
)
async def create_oqc_from_shipment_notice(
    notice_id: int = Path(...),
    line_ids: Optional[List[int]] = Body(None, embed=True),
    _auth=_OQC_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> List[OQCInspectionResponse]:
    return await oqc_service.create_from_shipment_notice(
        tenant_id=tenant_id,
        notice_id=notice_id,
        user_id=current_user.id,
        line_ids=line_ids,
    )


@router.post(
    "/oqc-inspections/from-sales-delivery/{delivery_id}",
    response_model=List[OQCInspectionResponse],
    summary="Create OQC inspections from sales delivery",
)
async def create_oqc_from_sales_delivery(
    delivery_id: int = Path(...),
    line_ids: Optional[List[int]] = Body(None, embed=True),
    _auth=_OQC_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> List[OQCInspectionResponse]:
    return await oqc_service.create_from_sales_delivery(
        tenant_id=tenant_id,
        delivery_id=delivery_id,
        user_id=current_user.id,
        line_ids=line_ids,
    )


@router.get("/oqc-inspections/export", summary="Export OQC inspections")
async def export_oqc_inspections(
    status: Optional[str] = Query(None),
    _auth=_OQC_EXPORT,
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    result = await oqc_service.list(tenant_id=tenant_id, skip=0, limit=10000, status=status)
    return result


@router.get(
    "/oqc-inspections/{inspection_id}",
    response_model=OQCInspectionResponse,
    summary="Get OQC inspection",
)
async def get_oqc_inspection(
    inspection_id: int = Path(..., description="出货检验单ID"),
    _auth=_OQC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OQCInspectionResponse:
    inspection = await oqc_service.get_by_id(tenant_id=tenant_id, inspection_id=inspection_id)
    return await mask_kuaizhizao_model(
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource=KUAIZHIZAO_QUALITY_OQC_INSPECTION_RESOURCE,
        model=inspection,
    )


@router.post("/oqc-inspections/{inspection_id}/conduct", response_model=OQCInspectionResponse, summary="Conduct OQC inspection")
async def conduct_oqc_inspection(
    payload: OQCInspectionConduct,
    inspection_id: int = Path(...),
    _auth=_OQC_EXECUTE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OQCInspectionResponse:
    return await oqc_service.conduct(tenant_id=tenant_id, inspection_id=inspection_id, user_id=current_user.id, payload=payload)


@router.post("/oqc-inspections/{inspection_id}/revoke-conduct", response_model=OQCInspectionResponse, summary="Revoke OQC inspection conduct")
async def revoke_conduct_oqc_inspection(
    inspection_id: int = Path(...),
    _auth=_OQC_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OQCInspectionResponse:
    return await oqc_service.revoke_conduct(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        user_id=current_user.id,
    )


@router.patch(
    "/oqc-inspections/{inspection_id}/attachments",
    response_model=OQCInspectionResponse,
    summary="Update OQC inspection attachments",
    dependencies=[Depends(require_permission_codes("kuaizhizao:quality-management-oqc-inspection:update"))],
)
async def patch_oqc_inspection_attachments(
    inspection_id: int = Path(...),
    body: QualityInspectionAttachmentsPatch = ...,
    _auth=_OQC_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OQCInspectionResponse:
    _ = _auth
    return await oqc_service.patch_attachments(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        attachments=body.attachments,
        user_id=current_user.id,
    )


@router.post(
    "/oqc-inspections/{inspection_id}/apply-plan",
    response_model=OQCInspectionResponse,
    summary="Apply inspection plan to pending OQC inspection",
    dependencies=[Depends(require_permission_codes("kuaizhizao:quality-management-oqc-inspection:update"))],
)
async def apply_oqc_inspection_plan(
    inspection_id: int = Path(...),
    body: QualityInspectionApplyPlanBody = ...,
    _auth=_OQC_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OQCInspectionResponse:
    _ = _auth
    return await oqc_service.apply_inspection_plan(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        inspection_plan_id=body.inspection_plan_id,
        user_id=current_user.id,
    )


@router.post("/oqc-inspections/{inspection_id}/approve", response_model=OQCInspectionResponse, summary="Approve OQC inspection")
async def approve_oqc_inspection(
    request: Request,
    inspection_id: int = Path(...),
    auth: AuthContext = Depends(get_auth_context),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
    approve: bool = Query(True, description="true=通过 false=驳回"),
) -> OQCInspectionResponse:
    if approve:
        await ensure_permission_codes(
            auth,
            tenant_id,
            request,
            [
                "kuaizhizao:quality-management-oqc-inspection:approve",
                "kuaizhizao:quality-management-oqc-inspection:audit",
            ],
            require_all=False,
        )
    else:
        await ensure_permission_codes(
            auth,
            tenant_id,
            request,
            [
                "kuaizhizao:quality-management-oqc-inspection:reject",
                "kuaizhizao:quality-management-oqc-inspection:audit",
            ],
            require_all=False,
        )
    return await oqc_service.approve(
        tenant_id=tenant_id, inspection_id=inspection_id, user_id=current_user.id, approve=approve
    )


@router.post("/oqc-inspections/{inspection_id}/unapprove", response_model=OQCInspectionResponse, summary="Revoke OQC approval")
async def revoke_oqc_inspection(
    inspection_id: int = Path(...),
    _auth=_OQC_REVOKE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OQCInspectionResponse:
    _ = _auth
    return await oqc_service.revoke_approval(
        tenant_id=tenant_id, inspection_id=inspection_id, user_id=current_user.id
    )


@router.delete("/oqc-inspections/{inspection_id}", summary="Delete OQC inspection")
async def delete_oqc_inspection(
    inspection_id: int = Path(...),
    _auth=_OQC_DELETE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    _ = _auth
    await oqc_service.delete_inspection(tenant_id=tenant_id, inspection_id=inspection_id, user_id=current_user.id)
    return {"success": True}


@router.post("/spc/samples", response_model=SPCSampleResponse, summary="Create SPC sample")
async def create_spc_sample(
    payload: SPCSampleCreate,
    _auth= _SPC_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> SPCSampleResponse:
    return await spc_service.create_sample(tenant_id=tenant_id, user_id=current_user.id, payload=payload)


@router.get("/spc/samples", response_model=SPCSampleListResponse, summary="List SPC samples")
async def list_spc_samples(
    characteristic_name: Optional[str] = Query(None, description="特性名称（模糊）"),
    keyword: Optional[str] = Query(None, description="模糊搜索（特性名称）"),
    sample_time_from: Optional[datetime] = Query(None),
    sample_time_to: Optional[datetime] = Query(None),
    order_by: Optional[str] = Query(None, description="排序字段（前缀-表示降序）"),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    _auth= _SPC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> SPCSampleListResponse:
    safe_order_by = None
    if order_by:
        field = order_by.lstrip("-")
        if field in SPC_SAMPLE_SORTABLE_FIELDS:
            safe_order_by = order_by
    return await spc_service.list_samples(
        tenant_id=tenant_id,
        characteristic_name=characteristic_name,
        keyword=keyword,
        sample_time_from=sample_time_from,
        sample_time_to=sample_time_to,
        order_by=safe_order_by,
        skip=skip,
        limit=limit,
    )


@router.get("/spc/charts/imr", response_model=SPCChartResponse, summary="Build I-MR chart")
async def get_imr_chart(
    characteristic_name: str = Query(...),
    limit: int = Query(50, ge=10, le=500),
    _auth= _SPC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> SPCChartResponse:
    return await spc_service.build_imr_chart(
        tenant_id=tenant_id,
        characteristic_name=characteristic_name,
        limit=limit,
    )
