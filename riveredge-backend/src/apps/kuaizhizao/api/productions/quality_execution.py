"""
质量检验执行 API 路由模块

提供来料检验、过程检验、成品检验的API接口。
"""

import os
import uuid
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, Query, status as http_status, Path, HTTPException as FastAPIHTTPException, Body, Request
from fastapi.responses import JSONResponse, FileResponse, HTMLResponse
from loguru import logger

from apps.kuaizhizao.api._kuaizhizao_route_access import require_kuaizhizao_quality_execution_access
from core.api.deps import get_current_user, get_current_tenant
from core.api.deps.access import require_permission_codes
from core.services.authorization.data_scope_service import DataScopeService
from infra.models.user import User
from infra.exceptions.exceptions import ValidationError, BusinessLogicError, NotFoundError

from apps.kuaizhizao.services.defect_record_service import DefectRecordService
from apps.kuaizhizao.services.quality_service import (
    IncomingInspectionService,
    ProcessInspectionService,
    FinishedGoodsInspectionService,
)
from apps.kuaizhizao.schemas.defect_record import (
    DefectRecordCreateFromInspection,
    DefectRecordCreateFromInspectionBatch,
    DefectRecordResponse,
)
from apps.kuaizhizao.utils.document_field_mask import (
    KUAIZHIZAO_QUALITY_FINISHED_GOODS_INSPECTION_RESOURCE,
    KUAIZHIZAO_QUALITY_INCOMING_INSPECTION_RESOURCE,
    KUAIZHIZAO_QUALITY_OUTSOURCE_INSPECTION_RESOURCE,
    KUAIZHIZAO_QUALITY_PROCESS_INSPECTION_RESOURCE,
    mask_kuaizhizao_model,
    mask_kuaizhizao_page,
)
from apps.kuaizhizao.schemas.quality import (
    IncomingInspectionCreate,
    IncomingInspectionResponse,
    EnsureIqcForPurchaseReceiptResponse,
    EnsureIqcForCustomerMaterialRegistrationResponse,
    EnsureFqcForFinishedGoodsReceiptResponse,
    ProcessInspectionCreate,
    ProcessInspectionResponse,
    ProcessInspectionListResponse,
    FinishedGoodsInspectionCreate,
    FinishedGoodsInspectionResponse,
    FinishedGoodsInspectionListResponse,
    QualityInspectionAttachmentsPatch,
    QualityInspectionApplyPlanBody,
)
from apps.kuaizhizao.schemas.inspection_policy import (
    QualityEffectiveConfigResponse,
    QualityInspectionStageTogglesResponse,
    QualityInspectionStageTogglesUpdate,
)
from apps.kuaizhizao.services.inspection_policy_service import (
    get_quality_effective_config,
    get_quality_inspection_stage_toggles,
    set_quality_inspection_stage_toggles,
)

defect_record_service = DefectRecordService()

router = APIRouter(
    tags=["App - Kuaige Zhizao - Quality Execution"],
    dependencies=[Depends(require_kuaizhizao_quality_execution_access())],
)


def _http_exception_with_trace(
    status_code: int,
    message: str,
    route: str = "/quality-execution",
    tenant_id: Optional[int] = None,
) -> FastAPIHTTPException:
    trace_id = uuid.uuid4().hex
    logger.warning(
        "kuaizhizao_quality_execution_api_error trace_id={} tenant_id={} route={} status_code={} message={}",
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


def HTTPException(*, status_code: int, detail: Any, **kwargs) -> FastAPIHTTPException:
    message = detail.get("message") if isinstance(detail, dict) else str(detail)
    return _http_exception_with_trace(status_code, message)


async def _scoped_work_order_ids(*, tenant_id: int, current_user: User) -> List[int]:
    from apps.kuaizhizao.models.work_order import WorkOrder

    scoped_query = await DataScopeService.apply(
        WorkOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True),
        tenant_id=tenant_id,
        user=current_user,
        resource="kuaizhizao:work-order",
    )
    ids = await scoped_query.values_list("id", flat=True)
    return [int(x) for x in ids]


async def _scoped_purchase_receipt_ids(*, tenant_id: int, current_user: User) -> List[int]:
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

    # 与 manifest purchase-receipt.data_scope_key / permission_prefix 一致：kuaizhizao:inbound
    scoped_receipt_query = await DataScopeService.apply(
        PurchaseReceipt.filter(tenant_id=tenant_id, deleted_at__isnull=True),
        tenant_id=tenant_id,
        user=current_user,
        resource="kuaizhizao:inbound",
    )
    receipt_ids = await scoped_receipt_query.values_list("id", flat=True)
    return [int(x) for x in receipt_ids]


async def _assert_work_order_visible_by_id(
    *,
    tenant_id: int,
    current_user: User,
    work_order_id: Optional[int],
) -> None:
    from apps.kuaizhizao.models.work_order import WorkOrder

    if not work_order_id:
        return
    work_order = await WorkOrder.get_or_none(
        tenant_id=tenant_id,
        id=work_order_id,
        deleted_at__isnull=True,
    )
    if not work_order:
        return
    await DataScopeService.assert_row_visible(
        work_order,
        tenant_id=tenant_id,
        user=current_user,
        resource="kuaizhizao:work-order",
    )


async def _assert_purchase_order_visible_by_id(
    *,
    tenant_id: int,
    current_user: User,
    purchase_order_id: Optional[int],
) -> None:
    from apps.kuaizhizao.models.purchase_order import PurchaseOrder

    if not purchase_order_id:
        return
    order = await PurchaseOrder.get_or_none(
        tenant_id=tenant_id,
        id=purchase_order_id,
        deleted_at__isnull=True,
    )
    if not order:
        return
    await DataScopeService.assert_row_visible(
        order,
        tenant_id=tenant_id,
        user=current_user,
        resource="kuaizhizao:purchase-order",
    )


async def _assert_purchase_receipt_visible_by_id(
    *,
    tenant_id: int,
    current_user: User,
    purchase_receipt_id: Optional[int],
) -> None:
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

    if not purchase_receipt_id:
        return
    receipt = await PurchaseReceipt.get_or_none(
        tenant_id=tenant_id,
        id=purchase_receipt_id,
        deleted_at__isnull=True,
    )
    if not receipt:
        return
    # 引用单据（采购订单）仅用于追溯，不应阻塞采购入库单本身的查看/确认。
    # 数据范围键须与 manifest purchase-receipt.data_scope_key（inbound）一致；
    # 误用 purchase-receipt 会导致仅有 inbound 权的仓储员在 ensure/确认时报权限不足。
    await DataScopeService.assert_row_visible(
        receipt,
        tenant_id=tenant_id,
        user=current_user,
        resource="kuaizhizao:inbound",
    )


async def _assert_finished_goods_receipt_visible_by_id(
    *,
    tenant_id: int,
    current_user: User,
    finished_goods_receipt_id: Optional[int],
) -> None:
    from apps.kuaizhizao.models.finished_goods_receipt import FinishedGoodsReceipt

    if not finished_goods_receipt_id:
        return
    receipt = await FinishedGoodsReceipt.get_or_none(
        tenant_id=tenant_id,
        id=finished_goods_receipt_id,
        deleted_at__isnull=True,
    )
    if not receipt:
        return
    await DataScopeService.assert_row_visible(
        receipt,
        tenant_id=tenant_id,
        user=current_user,
        resource="kuaizhizao:inbound",
    )


async def _assert_semi_finished_goods_receipt_visible_by_id(
    *,
    tenant_id: int,
    current_user: User,
    semi_finished_goods_receipt_id: Optional[int],
) -> None:
    from apps.kuaizhizao.models.semi_finished_goods_receipt import SemiFinishedGoodsReceipt

    if not semi_finished_goods_receipt_id:
        return
    receipt = await SemiFinishedGoodsReceipt.get_or_none(
        tenant_id=tenant_id,
        id=semi_finished_goods_receipt_id,
        deleted_at__isnull=True,
    )
    if not receipt:
        return
    await DataScopeService.assert_row_visible(
        receipt,
        tenant_id=tenant_id,
        user=current_user,
        resource="kuaizhizao:inbound",
    )


async def _assert_customer_material_registration_visible_by_id(
    *,
    tenant_id: int,
    current_user: User,
    registration_id: Optional[int],
) -> None:
    from apps.kuaizhizao.models.customer_material_registration import CustomerMaterialRegistration

    if not registration_id:
        return
    registration = await CustomerMaterialRegistration.get_or_none(
        tenant_id=tenant_id,
        id=registration_id,
        deleted_at__isnull=True,
    )
    if not registration:
        return
    await DataScopeService.assert_row_visible(
        registration,
        tenant_id=tenant_id,
        user=current_user,
        resource="kuaizhizao:inbound",
    )


async def _assert_incoming_inspection_visible(
    *,
    tenant_id: int,
    current_user: User,
    inspection_id: int,
) -> None:
    from apps.kuaizhizao.models.incoming_inspection import IncomingInspection

    inspection = await IncomingInspection.get_or_none(
        tenant_id=tenant_id,
        id=inspection_id,
        deleted_at__isnull=True,
    )
    if not inspection:
        return
    await _assert_purchase_receipt_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        purchase_receipt_id=getattr(inspection, "purchase_receipt_id", None),
    )


async def _assert_process_inspection_visible(
    *,
    tenant_id: int,
    current_user: User,
    inspection_id: int,
) -> None:
    from apps.kuaizhizao.models.process_inspection import ProcessInspection

    inspection = await ProcessInspection.get_or_none(
        tenant_id=tenant_id,
        id=inspection_id,
        deleted_at__isnull=True,
    )
    if not inspection:
        return
    await _assert_work_order_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        work_order_id=getattr(inspection, "work_order_id", None),
    )


async def _assert_finished_goods_inspection_visible(
    *,
    tenant_id: int,
    current_user: User,
    inspection_id: int,
) -> None:
    from apps.kuaizhizao.models.finished_goods_inspection import FinishedGoodsInspection

    inspection = await FinishedGoodsInspection.get_or_none(
        tenant_id=tenant_id,
        id=inspection_id,
        deleted_at__isnull=True,
    )
    if not inspection:
        return
    await _assert_work_order_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        work_order_id=getattr(inspection, "work_order_id", None),
    )


# ============ 来料检验管理 API ============

@router.post("/incoming-inspections", response_model=IncomingInspectionResponse, summary="Create incoming inspection")
async def create_incoming_inspection(
    inspection: IncomingInspectionCreate,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> IncomingInspectionResponse:
    """
    创建来料检验单

    - **inspection**: 检验单创建数据
    - **current_user**: 当前用户
    - **tenant_id**: 当前组织ID

    返回创建的来料检验单信息。
    """
    service = IncomingInspectionService()
    return await service.create_incoming_inspection(
        tenant_id=tenant_id,
        inspection_data=inspection,
        created_by=current_user.id
    )


@router.get("/incoming-inspections/statistics", summary="Incoming inspection statistics (KPI cards)")
async def get_incoming_inspection_statistics(
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """返回来料检验各维度数量，用于列表页指标卡片。"""
    from apps.kuaizhizao.models.incoming_inspection import IncomingInspection

    base = IncomingInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    try:
        pending_count = await base.filter(status__in=["待检验", "pending"]).count()
    except Exception as e:
        logger.warning(f"incoming-inspection-statistics pending_count: {e}")
        pending_count = 0
    try:
        qualified_count = await base.filter(
            status__in=["已检验", "待审核", "已审核", "inspected", "pending_review", "audited"],
            quality_status__in=["合格", "qualified"]
        ).count()
    except Exception as e:
        logger.warning(f"incoming-inspection-statistics qualified_count: {e}")
        qualified_count = 0
    try:
        unqualified_count = await base.filter(
            status__in=["已检验", "待审核", "已审核", "inspected", "pending_review", "audited"],
            quality_status__in=["不合格", "unqualified"]
        ).count()
    except Exception as e:
        logger.warning(f"incoming-inspection-statistics unqualified_count: {e}")
        unqualified_count = 0
    try:
        total_count = await base.count()
    except Exception as e:
        logger.warning(f"incoming-inspection-statistics total_count: {e}")
        total_count = 0

    return {
        "pending_count": pending_count,
        "qualified_count": qualified_count,
        "unqualified_count": unqualified_count,
        "total_count": total_count,
    }


@router.get("/incoming-inspections", summary="List incoming inspections")
async def list_incoming_inspections(
    skip: int = Query(0, ge=0, description="跳过数量"),
    limit: int = Query(100, ge=1, le=1000, description="限制数量"),
    status: Optional[str] = Query(None, description="检验状态"),
    quality_status: Optional[str] = Query(None, description="质量状态"),
    supplier_id: Optional[int] = Query(None, description="供应商ID"),
    material_id: Optional[int] = Query(None, description="物料ID"),
    purchase_receipt_id: Optional[int] = Query(None, description="采购入库单ID"),
    customer_material_registration_id: Optional[int] = Query(None, description="代工来料单ID"),
    keyword: Optional[str] = Query(None, description="模糊搜索"),
    order_by: Optional[str] = Query(None, description="排序字段（前缀-表示降序）"),
    inspection_start_date: Optional[str] = Query(None, description="检验开始日期 YYYY-MM-DD"),
    inspection_end_date: Optional[str] = Query(None, description="检验结束日期 YYYY-MM-DD"),
    created_start_date: Optional[str] = Query(None, description="创建开始日期 YYYY-MM-DD"),
    created_end_date: Optional[str] = Query(None, description="创建结束日期 YYYY-MM-DD"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """
    获取来料检验单列表

    支持多种筛选条件的高级搜索。
    """
    service = IncomingInspectionService()
    result = await service.list_incoming_inspections(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        current_user=current_user,
        status=status,
        quality_status=quality_status,
        supplier_id=supplier_id,
        material_id=material_id,
        purchase_receipt_id=purchase_receipt_id,
        customer_material_registration_id=customer_material_registration_id,
        keyword=keyword,
        order_by=order_by,
        inspection_start_date=inspection_start_date,
        inspection_end_date=inspection_end_date,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
    )
    if isinstance(result, dict) and isinstance(result.get("data"), list):
        return await mask_kuaizhizao_page(
            tenant_id=tenant_id,
            user_id=current_user.id,
            resource=KUAIZHIZAO_QUALITY_INCOMING_INSPECTION_RESOURCE,
            page=result,
            rows_key="data",
        )
    return result


@router.get("/incoming-inspections/export", response_class=FileResponse, summary="Export incoming inspections")
async def export_incoming_inspections(
    status: Optional[str] = Query(None, description="检验状态"),
    quality_status: Optional[str] = Query(None, description="质量状态"),
    supplier_id: Optional[int] = Query(None, description="供应商ID"),
    material_id: Optional[int] = Query(None, description="物料ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    导出来料检验单到Excel文件

    支持多种筛选条件。
    """
    try:
        scoped_purchase_receipt_ids = await _scoped_purchase_receipt_ids(
            tenant_id=tenant_id,
            current_user=current_user,
        )
        file_path = await IncomingInspectionService().export_to_excel(
            tenant_id=tenant_id,
            status=status,
            quality_status=quality_status,
            supplier_id=supplier_id,
            material_id=material_id,
            scoped_purchase_receipt_ids=scoped_purchase_receipt_ids,
        )
        return FileResponse(
            path=file_path,
            filename=os.path.basename(file_path),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
    except Exception as e:
        logger.error(f"导出来料检验单失败: {str(e)}")
        raise HTTPException(
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"导出失败: {str(e)}"
        )


@router.get("/incoming-inspections/{inspection_id}", response_model=IncomingInspectionResponse, summary="Get incoming inspection")
async def get_incoming_inspection(
    inspection_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> IncomingInspectionResponse:
    """
    根据ID获取来料检验单详情

    - **inspection_id**: 检验单ID
    """
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = IncomingInspectionService()
    inspection = await service.get_incoming_inspection_by_id(
        tenant_id=tenant_id,
        inspection_id=inspection_id
    )
    return await mask_kuaizhizao_model(
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource=KUAIZHIZAO_QUALITY_INCOMING_INSPECTION_RESOURCE,
        model=inspection,
    )


@router.delete(
    "/incoming-inspections/{inspection_id}",
    summary="Delete incoming inspection",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-incoming-inspection:delete"))
    ],
)
async def delete_incoming_inspection(
    inspection_id: int = Path(..., description="来料检验单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """软删除来料检验单（仅待检验）。"""
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    await IncomingInspectionService().delete_incoming_inspection(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        deleted_by=current_user.id,
    )
    return {"success": True}


@router.post("/incoming-inspections/{inspection_id}/conduct", response_model=IncomingInspectionResponse, summary="Run incoming inspection")
async def conduct_incoming_inspection(
    inspection_id: int,
    inspection_data: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> IncomingInspectionResponse:
    """
    执行来料检验

    - **inspection_id**: 检验单ID
    - **inspection_data**: 检验数据
    """
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = IncomingInspectionService()
    return await service.conduct_inspection(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        inspection_data=inspection_data,
        inspected_by=current_user.id
    )


@router.post(
    "/incoming-inspections/{inspection_id}/revoke-conduct",
    response_model=IncomingInspectionResponse,
    summary="Revoke incoming inspection conduct",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-incoming-inspection:update"))
    ],
)
async def revoke_conduct_incoming_inspection(
    inspection_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> IncomingInspectionResponse:
    """撤回来料检验：已检验/已驳回 → 待检验。"""
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = IncomingInspectionService()
    return await service.revoke_conduct(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        user_id=current_user.id,
    )


@router.patch(
    "/incoming-inspections/{inspection_id}/attachments",
    response_model=IncomingInspectionResponse,
    summary="Update incoming inspection attachments",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-incoming-inspection:update"))
    ],
)
async def patch_incoming_inspection_attachments(
    inspection_id: int,
    body: QualityInspectionAttachmentsPatch,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> IncomingInspectionResponse:
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = IncomingInspectionService()
    return await service.patch_incoming_inspection_attachments(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        attachments=body.attachments,
        user_id=current_user.id,
    )


@router.post(
    "/incoming-inspections/{inspection_id}/apply-plan",
    response_model=IncomingInspectionResponse,
    summary="Apply inspection plan to pending incoming inspection",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-incoming-inspection:update"))
    ],
)
async def apply_incoming_inspection_plan(
    inspection_id: int,
    body: QualityInspectionApplyPlanBody,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> IncomingInspectionResponse:
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = IncomingInspectionService()
    return await service.apply_incoming_inspection_plan(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        inspection_plan_id=body.inspection_plan_id,
        user_id=current_user.id,
    )


@router.post("/incoming-inspections/{inspection_id}/approve", response_model=IncomingInspectionResponse, summary="Approve incoming inspection")
async def approve_incoming_inspection(
    inspection_id: int,
    rejection_reason: Optional[str] = Query(None, description="驳回原因"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> IncomingInspectionResponse:
    """
    审核来料检验单

    - **inspection_id**: 检验单ID
    - **rejection_reason**: 驳回原因（可选，不填则通过）
    """
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = IncomingInspectionService()
    return await service.approve_inspection(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        approved_by=current_user.id,
        rejection_reason=rejection_reason
    )


@router.get(
    "/incoming-inspections/{inspection_id}/push-to-purchase-return/preview",
    summary="Preview push incoming inspection to purchase return",
)
async def preview_push_incoming_inspection_to_purchase_return(
    inspection_id: int = Path(..., description="来料检验单ID"),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """来料检验不合格下推采购退货单预览。"""
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await IncomingInspectionService().preview_push_to_purchase_return(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
    )


@router.post(
    "/incoming-inspections/{inspection_id}/push-to-purchase-return",
    response_model=Dict[str, Any],
    summary="Push incoming inspection to purchase return",
)
async def push_incoming_inspection_to_purchase_return(
    inspection_id: int = Path(..., description="来料检验单ID"),
    body: Optional[Dict[str, Any]] = Body(default=None),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """来料检验不合格下推采购退货单。"""
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    quantity = None
    if body and body.get("quantity") is not None:
        quantity = float(body["quantity"])
    return await IncomingInspectionService().push_to_purchase_return(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        created_by=current_user.id,
        quantity=quantity,
    )


@router.get(
    "/incoming-inspections/{inspection_id}/push-to-purchase-receipt/preview",
    summary="Preview push incoming inspection to purchase receipt",
)
async def preview_push_incoming_inspection_to_purchase_receipt(
    inspection_id: int = Path(..., description="来料检验单ID"),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """采购订单来源的来料检验合格下推采购入库单预览。"""
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await IncomingInspectionService().preview_push_to_purchase_receipt(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
    )


@router.post(
    "/incoming-inspections/{inspection_id}/push-to-purchase-receipt",
    response_model=Dict[str, Any],
    summary="Push incoming inspection to purchase receipt",
)
async def push_incoming_inspection_to_purchase_receipt(
    inspection_id: int = Path(..., description="来料检验单ID"),
    body: Optional[Dict[str, Any]] = Body(default=None),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """采购订单来源的来料检验合格下推采购入库单。"""
    await _assert_incoming_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    quantity = None
    warehouse_id = None
    if body:
        if body.get("quantity") is not None:
            quantity = float(body["quantity"])
        if body.get("warehouse_id") is not None:
            warehouse_id = int(body["warehouse_id"])
    return await IncomingInspectionService().push_to_purchase_receipt(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        created_by=current_user.id,
        quantity=quantity,
        warehouse_id=warehouse_id,
    )


@router.get(
    "/incoming-inspections/pull-candidates/purchase-orders",
    summary="List purchase order pull candidates for incoming inspection",
)
async def list_incoming_inspection_purchase_order_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    order_code: Optional[str] = Query(None, description="采购订单号（模糊）"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await IncomingInspectionService().list_purchase_order_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        order_code=order_code,
    )


@router.get(
    "/incoming-inspections/pull-candidates/purchase-receipts",
    summary="List purchase receipt pull candidates for incoming inspection",
)
async def list_incoming_inspection_purchase_receipt_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    receipt_code: Optional[str] = Query(None, description="采购入库单号（模糊）"),
    status: Optional[str] = Query(
        None,
        description="采购入库单状态过滤（如 已入库，用于已入库补检）",
    ),
    include_unset_iqc: bool = Query(
        False,
        description="是否纳入未配置来料检验（IQC=none）的物料明细（已入库补检）",
    ),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await IncomingInspectionService().list_purchase_receipt_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        receipt_code=receipt_code,
        status=status,
        include_unset_iqc=include_unset_iqc,
    )


@router.get(
    "/incoming-inspections/pull-candidates/customer-material-registrations",
    summary="List customer material pull candidates for incoming inspection",
)
async def list_incoming_inspection_customer_material_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    registration_code: Optional[str] = Query(None, description="代工来料单号（模糊）"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await IncomingInspectionService().list_customer_material_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        registration_code=registration_code,
    )


@router.get(
    "/incoming-inspections/from-purchase-receipt/{purchase_receipt_id}/pull-preview",
    summary="Preview pull incoming inspection from purchase receipt",
)
async def preview_pull_incoming_inspection_from_purchase_receipt(
    purchase_receipt_id: int = Path(..., description="采购入库单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    await _assert_purchase_receipt_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        purchase_receipt_id=purchase_receipt_id,
    )
    return await IncomingInspectionService().preview_pull_from_purchase_receipt(
        tenant_id=tenant_id,
        purchase_receipt_id=purchase_receipt_id,
    )


@router.get(
    "/incoming-inspections/from-customer-material/{registration_id}/pull-preview",
    summary="Preview pull incoming inspection from customer material registration",
)
async def preview_pull_incoming_inspection_from_customer_material(
    registration_id: int = Path(..., description="代工来料单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    await _assert_customer_material_registration_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        registration_id=registration_id,
    )
    return await IncomingInspectionService().preview_pull_from_customer_material_registration(
        tenant_id=tenant_id,
        registration_id=registration_id,
    )


@router.post("/incoming-inspections/from-purchase-receipt/{purchase_receipt_id}", response_model=List[IncomingInspectionResponse], summary="Create incoming inspection from purchase receipt")
async def create_inspection_from_purchase_receipt(
    purchase_receipt_id: int = Path(..., description="采购入库单ID"),
    body: Optional[Dict[str, Any]] = Body(default=None),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> List[IncomingInspectionResponse]:
    """
    从采购入库单创建来料检验单

    为采购入库单的每个明细项创建一个来料检验单

    - **purchase_receipt_id**: 采购入库单ID
    - **selected_item_ids**: 可选，仅创建所选入库明细对应的来料检验单
    - **include_unset_iqc**: 已入库补检时为 true，允许未配置 IQC 的物料建单
    - **inspection_plan_id**: 临时检验方案（未配置 IQC 的物料必填）
    """
    await _assert_purchase_receipt_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        purchase_receipt_id=purchase_receipt_id,
    )
    selected_item_ids = None
    include_unset_iqc = False
    inspection_plan_id = None
    if body:
        if body.get("selected_item_ids") is not None:
            selected_item_ids = [int(i) for i in (body.get("selected_item_ids") or []) if i is not None]
        include_unset_iqc = bool(body.get("include_unset_iqc"))
        raw_plan = body.get("inspection_plan_id")
        if raw_plan is not None and raw_plan != "":
            inspection_plan_id = int(raw_plan)
    return await IncomingInspectionService().create_inspection_from_purchase_receipt(
        tenant_id=tenant_id,
        purchase_receipt_id=purchase_receipt_id,
        created_by=current_user.id,
        selected_item_ids=selected_item_ids,
        include_unset_iqc=include_unset_iqc,
        inspection_plan_id=inspection_plan_id,
    )


@router.get(
    "/incoming-inspections/from-purchase-order/{purchase_order_id}/preview",
    summary="Preview push incoming inspection from purchase order",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-incoming-inspection:create"))
    ],
)
async def preview_inspection_from_purchase_order(
    purchase_order_id: int = Path(..., description="采购订单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """采购订单下推来料检验预览（剩余可检数量、可选明细）。"""
    await _assert_purchase_order_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        purchase_order_id=purchase_order_id,
    )
    return await IncomingInspectionService().preview_push_from_purchase_order(
        tenant_id=tenant_id,
        purchase_order_id=purchase_order_id,
    )


@router.post(
    "/incoming-inspections/from-purchase-order/{purchase_order_id}",
    response_model=List[IncomingInspectionResponse],
    summary="Create incoming inspection from purchase order",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-incoming-inspection:create"))
    ],
)
async def create_inspection_from_purchase_order(
    purchase_order_id: int = Path(..., description="采购订单ID"),
    body: Optional[Dict[str, Any]] = Body(default=None),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> List[IncomingInspectionResponse]:
    """从采购订单下推来料检验单（支持按来货数量分批与备注）。"""
    await _assert_purchase_order_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        purchase_order_id=purchase_order_id,
    )
    selected_item_ids = None
    inspection_quantities: Optional[Dict[int, float]] = None
    notes = None
    if body:
        if body.get("selected_item_ids") is not None:
            selected_item_ids = [int(i) for i in (body.get("selected_item_ids") or []) if i is not None]
        raw_qty = body.get("inspection_quantities")
        if isinstance(raw_qty, dict):
            inspection_quantities = {
                int(k): float(v)
                for k, v in raw_qty.items()
                if k is not None and v is not None
            }
        if body.get("notes") is not None:
            notes = str(body.get("notes") or "")
    return await IncomingInspectionService().create_inspection_from_purchase_order(
        tenant_id=tenant_id,
        purchase_order_id=purchase_order_id,
        created_by=current_user.id,
        selected_item_ids=selected_item_ids,
        inspection_quantities=inspection_quantities,
        notes=notes,
    )


@router.post(
    "/incoming-inspections/ensure-for-purchase-receipt/{purchase_receipt_id}",
    response_model=EnsureIqcForPurchaseReceiptResponse,
    summary="Ensure IQC before purchase receipt confirm",
)
async def ensure_iqc_for_purchase_receipt(
    purchase_receipt_id: int = Path(..., description="采购入库单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> EnsureIqcForPurchaseReceiptResponse:
    """
    确认入库前：按物料 IQC 策略自动补齐缺失来料检验单，并返回是否允许进入确认预览。
    """
    await _assert_purchase_receipt_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        purchase_receipt_id=purchase_receipt_id,
    )
    return await IncomingInspectionService().ensure_iqc_for_purchase_receipt(
        tenant_id=tenant_id,
        purchase_receipt_id=purchase_receipt_id,
        created_by=current_user.id,
    )


@router.post(
    "/finished-goods-inspections/ensure-for-finished-goods-receipt/{finished_goods_receipt_id}",
    response_model=EnsureFqcForFinishedGoodsReceiptResponse,
    summary="Ensure FQC before finished goods receipt confirm",
)
async def ensure_fqc_for_finished_goods_receipt(
    finished_goods_receipt_id: int = Path(..., description="成品入库单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> EnsureFqcForFinishedGoodsReceiptResponse:
    """
    确认入库前：按物料 FQC 策略自动补齐缺失成品检验单，并返回是否允许进入确认预览。
    """
    await _assert_finished_goods_receipt_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        finished_goods_receipt_id=finished_goods_receipt_id,
    )
    return await FinishedGoodsInspectionService().ensure_fqc_for_finished_goods_receipt(
        tenant_id=tenant_id,
        finished_goods_receipt_id=finished_goods_receipt_id,
        created_by=current_user.id,
    )


@router.post(
    "/finished-goods-inspections/ensure-for-semi-finished-goods-receipt/{semi_finished_goods_receipt_id}",
    response_model=EnsureFqcForFinishedGoodsReceiptResponse,
    summary="Ensure FQC before semi-finished goods receipt confirm",
)
async def ensure_fqc_for_semi_finished_goods_receipt(
    semi_finished_goods_receipt_id: int = Path(..., description="半成品入库单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> EnsureFqcForFinishedGoodsReceiptResponse:
    """确认半成品入库前：按物料 FQC 策略自动补齐缺失成品检验单，并返回是否允许进入确认预览。"""
    await _assert_semi_finished_goods_receipt_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        semi_finished_goods_receipt_id=semi_finished_goods_receipt_id,
    )
    return await FinishedGoodsInspectionService().ensure_fqc_for_semi_finished_goods_receipt(
        tenant_id=tenant_id,
        semi_finished_goods_receipt_id=semi_finished_goods_receipt_id,
        created_by=current_user.id,
    )


@router.post(
    "/incoming-inspections/ensure-for-customer-material-registration/{registration_id}",
    response_model=EnsureIqcForCustomerMaterialRegistrationResponse,
    summary="Ensure IQC before customer material inbound confirm",
)
async def ensure_iqc_for_customer_material_registration(
    registration_id: int = Path(..., description="代工来料单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> EnsureIqcForCustomerMaterialRegistrationResponse:
    """确认代工来料入库前：按物料 IQC 策略自动补齐缺失来料检验单，并返回是否允许确认入库。"""
    await _assert_customer_material_registration_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        registration_id=registration_id,
    )
    return await IncomingInspectionService().ensure_iqc_for_customer_material_registration(
        tenant_id=tenant_id,
        registration_id=registration_id,
        created_by=current_user.id,
    )


@router.post(
    "/incoming-inspections/from-customer-material/{registration_id}",
    response_model=List[IncomingInspectionResponse],
    summary="Create incoming inspection from customer material inbound",
)
async def create_inspection_from_customer_material(
    registration_id: int = Path(..., description="代工来料单ID"),
    body: Optional[Dict[str, Any]] = Body(default=None),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> List[IncomingInspectionResponse]:
    """从代工来料单创建来料检验单"""
    selected_item_ids = None
    if body and body.get("selected_item_ids") is not None:
        selected_item_ids = [int(i) for i in (body.get("selected_item_ids") or []) if i is not None]
    return await IncomingInspectionService().create_inspection_from_customer_material_registration(
        tenant_id=tenant_id,
        registration_id=registration_id,
        created_by=current_user.id,
        selected_item_ids=selected_item_ids,
    )


@router.post("/incoming-inspections/import", summary="Batch import incoming inspections")
async def import_incoming_inspections(
    request: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    批量导入来料检验单

    - **data**: 二维数组数据（从uni_import组件传递）
    """
    data = request.get("data", [])
    result = await IncomingInspectionService().import_from_data(
        tenant_id=tenant_id,
        data=data,
        created_by=current_user.id
    )
    return JSONResponse(content=result)


@router.post("/incoming-inspections/{inspection_id}/create-defect", response_model=DefectRecordResponse, summary="Create defect from incoming inspection")
async def create_defect_from_incoming_inspection(
    inspection_id: int = Path(..., description="来料检验单ID"),
    defect_data: DefectRecordCreateFromInspection = Body(..., description="不合格品记录创建数据"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> DefectRecordResponse:
    """
    从来料检验单创建不合格品记录

    从不合格的来料检验单创建不合格品记录，支持退货、让步接收等处理方式。

    - **inspection_id**: 来料检验单ID
    - **defect_data**: 不合格品记录创建数据（不合格品数量、类型、原因、处理方式等）
    """
    try:
        await _assert_incoming_inspection_visible(
            tenant_id=tenant_id,
            current_user=current_user,
            inspection_id=inspection_id,
        )
        return await defect_record_service.create_defect_from_incoming_inspection(
            tenant_id=tenant_id,
            inspection_id=inspection_id,
            defect_data=defect_data,
            created_by=current_user.id
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post(
    "/incoming-inspections/{inspection_id}/create-defect-batch",
    response_model=List[DefectRecordResponse],
    summary="Batch create defects from incoming inspection",
)
async def create_defects_batch_from_incoming_inspection(
    inspection_id: int = Path(..., description="来料检验单ID"),
    batch: DefectRecordCreateFromInspectionBatch = Body(..., description="不合格品明细行"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> List[DefectRecordResponse]:
    try:
        await _assert_incoming_inspection_visible(
            tenant_id=tenant_id,
            current_user=current_user,
            inspection_id=inspection_id,
        )
        return await defect_record_service.create_defects_batch_from_incoming_inspection(
            tenant_id=tenant_id,
            inspection_id=inspection_id,
            batch=batch,
            created_by=current_user.id,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


# ============ 过程检验管理 API ============

@router.post("/process-inspections", response_model=ProcessInspectionResponse, summary="Create in-process inspection")
async def create_process_inspection(
    inspection: ProcessInspectionCreate,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> ProcessInspectionResponse:
    """
    创建过程检验单

    - **inspection**: 检验单创建数据
    - **current_user**: 当前用户
    - **tenant_id**: 当前组织ID

    返回创建的过程检验单信息。
    """
    return await ProcessInspectionService().create_process_inspection(
        tenant_id=tenant_id,
        inspection_data=inspection,
        created_by=current_user.id
    )


@router.get("/process-inspections/statistics", summary="In-process inspection statistics (KPI cards)")
async def get_process_inspection_statistics(
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """返回过程检验各维度数量，用于列表页指标卡片。"""
    from apps.kuaizhizao.models.process_inspection import ProcessInspection

    base = ProcessInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    try:
        pending_count = await base.filter(status__in=["待检验", "pending"]).count()
    except Exception as e:
        logger.warning(f"process-inspection-statistics pending_count: {e}")
        pending_count = 0
    try:
        qualified_count = await base.filter(
            status__in=["已检验", "待审核", "已审核", "inspected", "pending_review", "audited"],
            quality_status__in=["合格", "qualified"]
        ).count()
    except Exception as e:
        logger.warning(f"process-inspection-statistics qualified_count: {e}")
        qualified_count = 0
    try:
        unqualified_count = await base.filter(
            status__in=["已检验", "待审核", "已审核", "inspected", "pending_review", "audited"],
            quality_status__in=["不合格", "unqualified"]
        ).count()
    except Exception as e:
        logger.warning(f"process-inspection-statistics unqualified_count: {e}")
        unqualified_count = 0
    try:
        total_count = await base.count()
    except Exception as e:
        logger.warning(f"process-inspection-statistics total_count: {e}")
        total_count = 0

    return {
        "pending_count": pending_count,
        "qualified_count": qualified_count,
        "unqualified_count": unqualified_count,
        "total_count": total_count,
    }


@router.get("/process-inspections", summary="List in-process inspections")
async def list_process_inspections(
    skip: int = Query(0, ge=0, description="跳过数量"),
    limit: int = Query(100, ge=1, le=1000, description="限制数量"),
    status: Optional[str] = Query(None, description="检验状态"),
    quality_status: Optional[str] = Query(None, description="质量状态"),
    work_order_id: Optional[int] = Query(None, description="工单ID"),
    operation_id: Optional[int] = Query(None, description="工序ID"),
    keyword: Optional[str] = Query(None, description="模糊搜索"),
    order_by: Optional[str] = Query(None, description="排序字段（前缀-表示降序）"),
    inspection_start_date: Optional[str] = Query(None, description="检验开始日期 YYYY-MM-DD"),
    inspection_end_date: Optional[str] = Query(None, description="检验结束日期 YYYY-MM-DD"),
    created_start_date: Optional[str] = Query(None, description="创建开始日期 YYYY-MM-DD"),
    created_end_date: Optional[str] = Query(None, description="创建结束日期 YYYY-MM-DD"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """
    获取过程检验单列表

    支持多种筛选条件的高级搜索。
    """
    result = await ProcessInspectionService().list_process_inspections(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        current_user=current_user,
        status=status,
        quality_status=quality_status,
        work_order_id=work_order_id,
        operation_id=operation_id,
        keyword=keyword,
        order_by=order_by,
        inspection_start_date=inspection_start_date,
        inspection_end_date=inspection_end_date,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
    )
    if isinstance(result, dict) and isinstance(result.get("data"), list):
        return await mask_kuaizhizao_page(
            tenant_id=tenant_id,
            user_id=current_user.id,
            resource=KUAIZHIZAO_QUALITY_PROCESS_INSPECTION_RESOURCE,
            page=result,
            rows_key="data",
        )
    return result


@router.get("/process-inspections/export", response_class=FileResponse, summary="Export in-process inspections")
async def export_process_inspections(
    status: Optional[str] = Query(None, description="检验状态"),
    quality_status: Optional[str] = Query(None, description="质量状态"),
    work_order_id: Optional[int] = Query(None, description="工单ID"),
    operation_id: Optional[int] = Query(None, description="工序ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """导出过程检验单到Excel文件"""
    try:
        scoped_work_order_ids = await _scoped_work_order_ids(
            tenant_id=tenant_id,
            current_user=current_user,
        )
        file_path = await ProcessInspectionService().export_to_excel(
            tenant_id=tenant_id,
            status=status,
            quality_status=quality_status,
            work_order_id=work_order_id,
            operation_id=operation_id,
            scoped_work_order_ids=scoped_work_order_ids,
        )
        return FileResponse(
            path=file_path,
            filename=os.path.basename(file_path),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
    except Exception as e:
        logger.error(f"导出过程检验单失败: {str(e)}")
        raise HTTPException(
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"导出失败: {str(e)}"
        )


@router.get("/process-inspections/{inspection_id}", response_model=ProcessInspectionResponse, summary="Get in-process inspection")
async def get_process_inspection(
    inspection_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> ProcessInspectionResponse:
    """
    根据ID获取过程检验单详情

    - **inspection_id**: 检验单ID
    """
    await _assert_process_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    inspection = await ProcessInspectionService().get_process_inspection_by_id(
        tenant_id=tenant_id,
        inspection_id=inspection_id
    )
    return await mask_kuaizhizao_model(
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource=KUAIZHIZAO_QUALITY_PROCESS_INSPECTION_RESOURCE,
        model=inspection,
    )


@router.post("/process-inspections/{inspection_id}/approve", response_model=ProcessInspectionResponse, summary="Approve in-process inspection")
async def approve_process_inspection(
    inspection_id: int,
    rejection_reason: Optional[str] = Query(None, description="驳回原因"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> ProcessInspectionResponse:
    """
    审核工序检验单

    - **inspection_id**: 检验单ID
    - **rejection_reason**: 驳回原因（可选，不填则通过）
    """
    await _assert_process_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await ProcessInspectionService().approve_inspection(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        approved_by=current_user.id,
        rejection_reason=rejection_reason
    )


@router.delete(
    "/process-inspections/{inspection_id}",
    summary="Delete in-process inspection",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-process-inspection:delete"))
    ],
)
async def delete_process_inspection(
    inspection_id: int = Path(..., description="过程检验单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """软删除过程检验单（仅待检验）。"""
    await ProcessInspectionService().delete_process_inspection(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        deleted_by=current_user.id,
    )
    return {"success": True}


@router.post("/process-inspections/{inspection_id}/conduct", response_model=ProcessInspectionResponse, summary="Run in-process inspection")
async def conduct_process_inspection(
    inspection_id: int,
    inspection_data: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> ProcessInspectionResponse:
    """
    执行过程检验

    - **inspection_id**: 检验单ID
    - **inspection_data**: 检验数据
    """
    await _assert_process_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await ProcessInspectionService().conduct_inspection(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        inspection_data=inspection_data,
        inspected_by=current_user.id
    )


@router.post(
    "/process-inspections/{inspection_id}/revoke-conduct",
    response_model=ProcessInspectionResponse,
    summary="Revoke in-process inspection conduct",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-process-inspection:update"))
    ],
)
async def revoke_conduct_process_inspection(
    inspection_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> ProcessInspectionResponse:
    """撤回过程检验：已检验/已驳回 → 待检验。"""
    await _assert_process_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await ProcessInspectionService().revoke_conduct(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        user_id=current_user.id,
    )


@router.patch(
    "/process-inspections/{inspection_id}/attachments",
    response_model=ProcessInspectionResponse,
    summary="Update process inspection attachments",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-process-inspection:update"))
    ],
)
async def patch_process_inspection_attachments(
    inspection_id: int,
    body: QualityInspectionAttachmentsPatch,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> ProcessInspectionResponse:
    await _assert_process_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await ProcessInspectionService().patch_process_inspection_attachments(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        attachments=body.attachments,
        user_id=current_user.id,
    )


@router.post(
    "/process-inspections/{inspection_id}/apply-plan",
    response_model=ProcessInspectionResponse,
    summary="Apply inspection plan to pending process inspection",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-process-inspection:update"))
    ],
)
async def apply_process_inspection_plan(
    inspection_id: int,
    body: QualityInspectionApplyPlanBody,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> ProcessInspectionResponse:
    await _assert_process_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await ProcessInspectionService().apply_process_inspection_plan(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        inspection_plan_id=body.inspection_plan_id,
        user_id=current_user.id,
    )


@router.post("/process-inspections/from-work-order", response_model=ProcessInspectionResponse, summary="Create in-process inspection from work order")
async def create_process_inspection_from_work_order(
    work_order_id: int = Query(..., description="工单ID"),
    operation_id: int = Query(..., description="工序ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> ProcessInspectionResponse:
    """
    从工单和工序创建过程检验单

    - **work_order_id**: 工单ID
    - **operation_id**: 工序ID
    """
    await _assert_work_order_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        work_order_id=work_order_id,
    )
    return await ProcessInspectionService().create_inspection_from_work_order(
        tenant_id=tenant_id,
        work_order_id=work_order_id,
        operation_id=operation_id,
        created_by=current_user.id,
        # 列表下推：已检验/已审核不得静默复用旧单冒充新建
        reuse_completed=False,
    )


@router.get(
    "/process-inspections/pull-candidates/work-orders",
    summary="List work order pull candidates for process inspection",
)
async def list_process_inspection_work_order_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    code: Optional[str] = Query(None, description="工单号（模糊）"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await ProcessInspectionService().list_work_order_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        code=code,
    )


@router.get(
    "/process-inspections/from-work-order/{work_order_id}/pull-preview",
    summary="Preview pull process inspection from work order",
)
async def preview_pull_process_inspection_from_work_order(
    work_order_id: int = Path(..., description="工单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    await _assert_work_order_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        work_order_id=work_order_id,
    )
    return await ProcessInspectionService().preview_pull_from_work_order(
        tenant_id=tenant_id,
        work_order_id=work_order_id,
    )


@router.post("/process-inspections/import", summary="Batch import in-process inspections")
async def import_process_inspections(
    request: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """批量导入过程检验单"""
    data = request.get("data", [])
    result = await ProcessInspectionService().import_from_data(
        tenant_id=tenant_id,
        data=data,
        created_by=current_user.id
    )
    return JSONResponse(content=result)


@router.post("/process-inspections/{inspection_id}/create-defect", response_model=DefectRecordResponse, summary="Create defect from in-process inspection")
async def create_defect_from_process_inspection(
    inspection_id: int = Path(..., description="过程检验单ID"),
    defect_data: DefectRecordCreateFromInspection = Body(..., description="不合格品记录创建数据"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> DefectRecordResponse:
    """
    从过程检验单创建不合格品记录

    从不合格的过程检验单创建不合格品记录，支持返工、报废、让步接收等处理方式。

    - **inspection_id**: 过程检验单ID
    - **defect_data**: 不合格品记录创建数据（不合格品数量、类型、原因、处理方式等）
    """
    try:
        await _assert_process_inspection_visible(
            tenant_id=tenant_id,
            current_user=current_user,
            inspection_id=inspection_id,
        )
        return await defect_record_service.create_defect_from_process_inspection(
            tenant_id=tenant_id,
            inspection_id=inspection_id,
            defect_data=defect_data,
            created_by=current_user.id
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post(
    "/process-inspections/{inspection_id}/create-defect-batch",
    response_model=List[DefectRecordResponse],
    summary="Batch create defects from in-process inspection",
)
async def create_defects_batch_from_process_inspection(
    inspection_id: int = Path(..., description="过程检验单ID"),
    batch: DefectRecordCreateFromInspectionBatch = Body(..., description="不合格品明细行"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> List[DefectRecordResponse]:
    try:
        await _assert_process_inspection_visible(
            tenant_id=tenant_id,
            current_user=current_user,
            inspection_id=inspection_id,
        )
        return await defect_record_service.create_defects_batch_from_process_inspection(
            tenant_id=tenant_id,
            inspection_id=inspection_id,
            batch=batch,
            created_by=current_user.id,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


# ============ 成品检验管理 API ============

@router.post("/finished-goods-inspections", response_model=FinishedGoodsInspectionResponse, summary="Create finished goods inspection")
async def create_finished_goods_inspection(
    inspection: FinishedGoodsInspectionCreate,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> FinishedGoodsInspectionResponse:
    """
    创建成品检验单

    - **inspection**: 检验单创建数据
    - **current_user**: 当前用户
    - **tenant_id**: 当前组织ID

    返回创建的成品检验单信息。
    """
    service = FinishedGoodsInspectionService()
    return await service.create_finished_goods_inspection(
        tenant_id=tenant_id,
        inspection_data=inspection,
        created_by=current_user.id
    )


@router.get("/finished-goods-inspections/statistics", summary="FG inspection statistics (KPI cards)")
async def get_finished_goods_inspection_statistics(
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """返回成品检验各维度数量，用于列表页指标卡片。"""
    from apps.kuaizhizao.models.finished_goods_inspection import FinishedGoodsInspection

    base = FinishedGoodsInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    try:
        pending_count = await base.filter(status__in=["待检验", "pending"]).count()
    except Exception as e:
        logger.warning(f"finished-goods-inspection-statistics pending_count: {e}")
        pending_count = 0
    try:
        qualified_count = await base.filter(
            status__in=["已检验", "待审核", "已审核", "inspected", "pending_review", "audited"],
            quality_status__in=["合格", "qualified"]
        ).count()
    except Exception as e:
        logger.warning(f"finished-goods-inspection-statistics qualified_count: {e}")
        qualified_count = 0
    try:
        unqualified_count = await base.filter(
            status__in=["已检验", "待审核", "已审核", "inspected", "pending_review", "audited"],
            quality_status__in=["不合格", "unqualified"]
        ).count()
    except Exception as e:
        logger.warning(f"finished-goods-inspection-statistics unqualified_count: {e}")
        unqualified_count = 0
    try:
        total_count = await base.count()
    except Exception as e:
        logger.warning(f"finished-goods-inspection-statistics total_count: {e}")
        total_count = 0

    return {
        "pending_count": pending_count,
        "qualified_count": qualified_count,
        "unqualified_count": unqualified_count,
        "total_count": total_count,
    }


@router.get("/finished-goods-inspections", summary="List finished goods inspections")
async def list_finished_goods_inspections(
    skip: int = Query(0, ge=0, description="跳过数量"),
    limit: int = Query(100, ge=1, le=1000, description="限制数量"),
    status: Optional[str] = Query(None, description="检验状态"),
    quality_status: Optional[str] = Query(None, description="质量状态"),
    work_order_id: Optional[int] = Query(None, description="工单ID"),
    source_type: Optional[str] = Query(None, description="来源单据类型"),
    keyword: Optional[str] = Query(None, description="模糊搜索"),
    order_by: Optional[str] = Query(None, description="排序字段（前缀-表示降序）"),
    inspection_start_date: Optional[str] = Query(None, description="检验开始日期 YYYY-MM-DD"),
    inspection_end_date: Optional[str] = Query(None, description="检验结束日期 YYYY-MM-DD"),
    created_start_date: Optional[str] = Query(None, description="创建开始日期 YYYY-MM-DD"),
    created_end_date: Optional[str] = Query(None, description="创建结束日期 YYYY-MM-DD"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """
    获取成品检验单列表

    支持多种筛选条件的高级搜索。
    """
    service = FinishedGoodsInspectionService()
    result = await service.list_finished_goods_inspections(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        current_user=current_user,
        status=status,
        quality_status=quality_status,
        work_order_id=work_order_id,
        source_type=source_type,
        keyword=keyword,
        order_by=order_by,
        inspection_start_date=inspection_start_date,
        inspection_end_date=inspection_end_date,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
    )
    if isinstance(result, dict) and isinstance(result.get("data"), list):
        return await mask_kuaizhizao_page(
            tenant_id=tenant_id,
            user_id=current_user.id,
            resource=KUAIZHIZAO_QUALITY_FINISHED_GOODS_INSPECTION_RESOURCE,
            page=result,
            rows_key="data",
        )
    return result


@router.get("/finished-goods-inspections/export", response_class=FileResponse, summary="Export finished goods inspections")
async def export_finished_goods_inspections(
    status: Optional[str] = Query(None, description="检验状态"),
    quality_status: Optional[str] = Query(None, description="质量状态"),
    work_order_id: Optional[int] = Query(None, description="工单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """导出成品检验单到Excel文件"""
    try:
        scoped_work_order_ids = await _scoped_work_order_ids(
            tenant_id=tenant_id,
            current_user=current_user,
        )
        file_path = await FinishedGoodsInspectionService().export_to_excel(
            tenant_id=tenant_id,
            status=status,
            quality_status=quality_status,
            work_order_id=work_order_id,
            scoped_work_order_ids=scoped_work_order_ids,
        )
        return FileResponse(
            path=file_path,
            filename=os.path.basename(file_path),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
    except Exception as e:
        logger.error(f"导出成品检验单失败: {str(e)}")
        raise HTTPException(
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"导出失败: {str(e)}"
        )


@router.get("/finished-goods-inspections/{inspection_id}", response_model=FinishedGoodsInspectionResponse, summary="Get finished goods inspection")
async def get_finished_goods_inspection(
    inspection_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> FinishedGoodsInspectionResponse:
    """
    根据ID获取成品检验单详情

    - **inspection_id**: 检验单ID
    """
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = FinishedGoodsInspectionService()
    inspection = await service.get_finished_goods_inspection_by_id(
        tenant_id=tenant_id,
        inspection_id=inspection_id
    )
    return await mask_kuaizhizao_model(
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource=KUAIZHIZAO_QUALITY_FINISHED_GOODS_INSPECTION_RESOURCE,
        model=inspection,
    )


@router.post("/finished-goods-inspections/{inspection_id}/approve", response_model=FinishedGoodsInspectionResponse, summary="Approve finished goods inspection")
async def approve_finished_goods_inspection(
    inspection_id: int,
    rejection_reason: Optional[str] = Query(None, description="驳回原因"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> FinishedGoodsInspectionResponse:
    """
    审核成品检验单

    - **inspection_id**: 检验单ID
    - **rejection_reason**: 驳回原因（可选，不填则通过）
    """
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await FinishedGoodsInspectionService().approve_inspection(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        approved_by=current_user.id,
        rejection_reason=rejection_reason
    )


@router.delete(
    "/finished-goods-inspections/{inspection_id}",
    summary="Delete finished goods inspection",
    dependencies=[
        Depends(
            require_permission_codes("kuaizhizao:quality-management-finished-goods-inspection:delete")
        )
    ],
)
async def delete_finished_goods_inspection(
    inspection_id: int = Path(..., description="成品检验单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """软删除成品检验单（仅待检验）。"""
    await FinishedGoodsInspectionService().delete_finished_goods_inspection(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        deleted_by=current_user.id,
    )
    return {"success": True}


@router.post("/finished-goods-inspections/{inspection_id}/conduct", response_model=FinishedGoodsInspectionResponse, summary="Run finished goods inspection")
async def conduct_finished_goods_inspection(
    inspection_id: int,
    inspection_data: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> FinishedGoodsInspectionResponse:
    """
    执行成品检验

    - **inspection_id**: 检验单ID
    - **inspection_data**: 检验数据
    """
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = FinishedGoodsInspectionService()
    return await service.conduct_inspection(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        inspection_data=inspection_data,
        inspected_by=current_user.id
    )


@router.post(
    "/finished-goods-inspections/{inspection_id}/revoke-conduct",
    response_model=FinishedGoodsInspectionResponse,
    summary="Revoke finished goods inspection conduct",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-finished-goods-inspection:update"))
    ],
)
async def revoke_conduct_finished_goods_inspection(
    inspection_id: int,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> FinishedGoodsInspectionResponse:
    """撤回成品检验：已检验/已驳回 → 待检验。"""
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = FinishedGoodsInspectionService()
    return await service.revoke_conduct(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        user_id=current_user.id,
    )


@router.patch(
    "/finished-goods-inspections/{inspection_id}/attachments",
    response_model=FinishedGoodsInspectionResponse,
    summary="Update finished goods inspection attachments",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-finished-goods-inspection:update"))
    ],
)
async def patch_finished_goods_inspection_attachments(
    inspection_id: int,
    body: QualityInspectionAttachmentsPatch,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> FinishedGoodsInspectionResponse:
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = FinishedGoodsInspectionService()
    return await service.patch_finished_goods_inspection_attachments(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        attachments=body.attachments,
        user_id=current_user.id,
    )


@router.post(
    "/finished-goods-inspections/{inspection_id}/apply-plan",
    response_model=FinishedGoodsInspectionResponse,
    summary="Apply inspection plan to pending finished goods inspection",
    dependencies=[
        Depends(require_permission_codes("kuaizhizao:quality-management-finished-goods-inspection:update"))
    ],
)
async def apply_finished_goods_inspection_plan(
    inspection_id: int,
    body: QualityInspectionApplyPlanBody,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> FinishedGoodsInspectionResponse:
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    service = FinishedGoodsInspectionService()
    return await service.apply_finished_goods_inspection_plan(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        inspection_plan_id=body.inspection_plan_id,
        user_id=current_user.id,
    )


@router.post("/finished-goods-inspections/{inspection_id}/certificate", response_model=FinishedGoodsInspectionResponse, summary="Issue release certificate")
async def issue_certificate(
    inspection_id: int,
    certificate_number: str = Query(..., description="证书编号"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> FinishedGoodsInspectionResponse:
    """
    出具放行证书

    - **inspection_id**: 检验单ID
    - **certificate_number**: 证书编号
    """
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await FinishedGoodsInspectionService().issue_certificate(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        certificate_number=certificate_number,
        issued_by=current_user.id
    )


@router.get(
    "/finished-goods-inspections/{inspection_id}/print-certificate",
    summary="Print product quality certificate",
    dependencies=[Depends(require_permission_codes("kuaizhizao:quality-management-finished-goods-inspection:print"))],
)
async def print_product_quality_certificate(
    inspection_id: int = Path(..., description="成品检验单ID"),
    template_code: Optional[str] = Query(None),
    template_uuid: Optional[str] = Query(None),
    output_format: str = Query("html"),
    response_format: str = Query("json"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.services.print_service import DocumentPrintService
    from infra.exceptions.exceptions import BusinessLogicError

    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    try:
        result = await DocumentPrintService().print_document(
            tenant_id=tenant_id,
            document_type="product_quality_certificate",
            document_id=inspection_id,
            template_code=template_code,
            template_uuid=template_uuid,
            output_format=output_format,
        )
    except NotFoundError as e:
        raise FastAPIHTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except BusinessLogicError as e:
        raise FastAPIHTTPException(status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)) from e

    if response_format == "html":
        return HTMLResponse(content=result.get("content", ""), status_code=200)
    return JSONResponse(content=result, status_code=200)


@router.get(
    "/finished-goods-inspections/{inspection_id}/print-certificate-variables",
    summary="Product quality certificate print variables",
    dependencies=[Depends(require_permission_codes("kuaizhizao:quality-management-finished-goods-inspection:print"))],
)
async def get_product_quality_certificate_variables(
    inspection_id: int = Path(..., description="成品检验单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.services.print_service import DocumentPrintService

    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    try:
        variables = await DocumentPrintService().get_document_variables_for_print(
            tenant_id,
            "product_quality_certificate",
            inspection_id,
        )
        return {"success": True, "variables": variables}
    except NotFoundError as e:
        raise FastAPIHTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except BusinessLogicError as e:
        raise FastAPIHTTPException(status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)) from e


@router.get(
    "/finished-goods-inspections/pull-candidates/work-orders",
    summary="List work order pull candidates for finished goods inspection",
)
async def list_finished_goods_inspection_work_order_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    code: Optional[str] = Query(None, description="工单号（模糊）"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await FinishedGoodsInspectionService().list_work_order_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        code=code,
    )


@router.get(
    "/finished-goods-inspections/from-work-order/{work_order_id}/pull-preview",
    summary="Preview pull finished goods inspection from work order",
)
async def preview_pull_finished_goods_inspection_from_work_order(
    work_order_id: int = Path(..., description="工单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    await _assert_work_order_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        work_order_id=work_order_id,
    )
    return await FinishedGoodsInspectionService().preview_pull_from_work_order(
        tenant_id=tenant_id,
        work_order_id=work_order_id,
    )


@router.post("/finished-goods-inspections/from-work-order", response_model=FinishedGoodsInspectionResponse, summary="Create finished goods inspection from work order")
async def create_finished_goods_inspection_from_work_order(
    work_order_id: int = Query(..., description="工单ID"),
    inspection_quantity: Optional[float] = Body(None, embed=True, description="本次加载检验数量，缺省为工单剩余可加载数量"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> FinishedGoodsInspectionResponse:
    """
    从工单创建成品检验单

    - **work_order_id**: 工单ID
    """
    await _assert_work_order_visible_by_id(
        tenant_id=tenant_id,
        current_user=current_user,
        work_order_id=work_order_id,
    )
    return await FinishedGoodsInspectionService().create_inspection_from_work_order(
        tenant_id=tenant_id,
        work_order_id=work_order_id,
        created_by=current_user.id,
        inspection_quantity=inspection_quantity,
    )


@router.get(
    "/finished-goods-inspections/{inspection_id}/push-to-rework/preview",
    summary="Preview push finished goods inspection to rework order",
)
async def preview_push_finished_goods_inspection_to_rework(
    inspection_id: int = Path(..., description="成品检验单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """成品检验不合格下推返工单预览。"""
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await FinishedGoodsInspectionService().preview_push_to_rework(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
    )


@router.post(
    "/finished-goods-inspections/{inspection_id}/push-to-rework",
    response_model=Dict[str, Any],
    summary="Push finished goods inspection to rework order",
)
async def push_finished_goods_inspection_to_rework(
    inspection_id: int = Path(..., description="成品检验单ID"),
    quantity: Optional[float] = Body(None, embed=True, description="本次下推返工数量，缺省为可下推全额"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """成品检验不合格下推返工单。"""
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await FinishedGoodsInspectionService().push_to_rework(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        created_by=current_user.id,
        quantity=quantity,
    )


@router.get(
    "/finished-goods-inspections/{inspection_id}/push-to-inbound/preview",
    summary="Preview push finished goods inspection to inbound receipt",
)
async def preview_push_finished_goods_inspection_to_inbound(
    inspection_id: int = Path(..., description="成品检验单ID"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """成品检验合格下推入库单预览。"""
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await FinishedGoodsInspectionService().preview_push_to_inbound(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
    )


@router.post(
    "/finished-goods-inspections/{inspection_id}/push-to-inbound",
    response_model=Dict[str, Any],
    summary="Push finished goods inspection to inbound receipt",
)
async def push_finished_goods_inspection_to_inbound(
    inspection_id: int = Path(..., description="成品检验单ID"),
    quantity: Optional[float] = Body(None, embed=True, description="本次下推入库数量，缺省为可下推全额"),
    warehouse_id: Optional[int] = Body(None, embed=True, description="入库仓库ID，缺省解析工单/物料默认仓库"),
    location_id: Optional[int] = Body(None, embed=True, description="入库库位ID；仓下已有库位时必填"),
    location_code: Optional[str] = Body(None, embed=True, description="入库库位编码"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """成品检验合格下推入库单。"""
    await _assert_finished_goods_inspection_visible(
        tenant_id=tenant_id,
        current_user=current_user,
        inspection_id=inspection_id,
    )
    return await FinishedGoodsInspectionService().push_to_inbound(
        tenant_id=tenant_id,
        inspection_id=inspection_id,
        created_by=current_user.id,
        quantity=quantity,
        warehouse_id=warehouse_id,
        location_id=location_id,
        location_code=location_code,
    )


@router.post("/finished-goods-inspections/import", summary="Batch import finished goods inspections")
async def import_finished_goods_inspections(
    request: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """批量导入成品检验单"""
    data = request.get("data", [])
    result = await FinishedGoodsInspectionService().import_from_data(
        tenant_id=tenant_id,
        data=data,
        created_by=current_user.id
    )
    return JSONResponse(content=result)


@router.post("/finished-goods-inspections/{inspection_id}/create-defect", response_model=DefectRecordResponse, summary="Create defect from FG inspection")
async def create_defect_from_finished_goods_inspection(
    inspection_id: int = Path(..., description="成品检验单ID"),
    defect_data: DefectRecordCreateFromInspection = Body(..., description="不合格品记录创建数据"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> DefectRecordResponse:
    """
    从成品检验单创建不合格品记录

    从不合格的成品检验单创建不合格品记录，支持返工、报废、让步接收等处理方式。

    - **inspection_id**: 成品检验单ID
    - **defect_data**: 不合格品记录创建数据（不合格品数量、类型、原因、处理方式等）
    """
    try:
        await _assert_finished_goods_inspection_visible(
            tenant_id=tenant_id,
            current_user=current_user,
            inspection_id=inspection_id,
        )
        return await defect_record_service.create_defect_from_finished_goods_inspection(
            tenant_id=tenant_id,
            inspection_id=inspection_id,
            defect_data=defect_data,
            created_by=current_user.id
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post(
    "/finished-goods-inspections/{inspection_id}/create-defect-batch",
    response_model=List[DefectRecordResponse],
    summary="Batch create defects from FG inspection",
)
async def create_defects_batch_from_finished_goods_inspection(
    inspection_id: int = Path(..., description="成品检验单ID"),
    batch: DefectRecordCreateFromInspectionBatch = Body(..., description="不合格品明细行"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> List[DefectRecordResponse]:
    try:
        await _assert_finished_goods_inspection_visible(
            tenant_id=tenant_id,
            current_user=current_user,
            inspection_id=inspection_id,
        )
        return await defect_record_service.create_defects_batch_from_finished_goods_inspection(
            tenant_id=tenant_id,
            inspection_id=inspection_id,
            batch=batch,
            created_by=current_user.id,
        )
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except BusinessLogicError as e:
        raise HTTPException(status_code=400, detail=str(e))


# ============ 组织级质检环节总开关（IQC / IPQC / FQC / OQC）============


@router.get(
    "/quality-inspection-stage-toggles",
    response_model=QualityInspectionStageTogglesResponse,
    summary="Org QC stage master switch",
)
async def api_get_quality_inspection_stage_toggles(
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> QualityInspectionStageTogglesResponse:
    """返回当前租户是否启用各质检环节；未配置时默认全部启用。"""
    data = await get_quality_inspection_stage_toggles(tenant_id)
    return QualityInspectionStageTogglesResponse.model_validate(data)


@router.put(
    "/quality-inspection-stage-toggles",
    response_model=QualityInspectionStageTogglesResponse,
    summary="Update org QC stage master switch",
)
async def api_put_quality_inspection_stage_toggles(
    body: QualityInspectionStageTogglesUpdate,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> QualityInspectionStageTogglesResponse:
    """部分更新：仅对请求体中出现的字段覆盖，其余保持原值。"""
    current = await get_quality_inspection_stage_toggles(tenant_id)
    for key in ("iqc_enabled", "osqc_enabled", "ipqc_enabled", "fqc_enabled", "oqc_enabled"):
        v = getattr(body, key, None)
        if v is not None:
            current[key] = bool(v)
    saved = await set_quality_inspection_stage_toggles(
        tenant_id,
        current,
        description="API 更新质检环节开关",
    )
    return QualityInspectionStageTogglesResponse.model_validate(saved)


@router.get(
    "/quality-effective-config",
    response_model=QualityEffectiveConfigResponse,
    summary="Aggregated quality effective config",
)
async def api_get_quality_effective_config(
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> QualityEffectiveConfigResponse:
    """返回环节开关、模块能力、自动建单与门禁的聚合配置。"""
    data = await get_quality_effective_config(tenant_id)
    return QualityEffectiveConfigResponse.model_validate(data)


# —— 委外检验（OSQC）——

from apps.kuaizhizao.schemas.outsource_inspection import (
    OutsourceInspectionConduct,
    OutsourceInspectionCreate,
    OutsourceInspectionResponse,
    OutsourceInspectionUpdate,
)
from apps.kuaizhizao.services.outsource_inspection_service import OutsourceInspectionService

_outsource_inspection_service = OutsourceInspectionService()
_OSQC_READ = Depends(require_permission_codes("kuaizhizao:quality-management-outsource-inspection:read"))
_OSQC_CREATE = Depends(require_permission_codes("kuaizhizao:quality-management-outsource-inspection:create"))
_OSQC_UPDATE = Depends(require_permission_codes("kuaizhizao:quality-management-outsource-inspection:update"))
_OSQC_DELETE = Depends(require_permission_codes("kuaizhizao:quality-management-outsource-inspection:delete"))
_OSQC_EXECUTE = Depends(require_permission_codes("kuaizhizao:quality-management-outsource-inspection:execute"))
_OSQC_APPROVE = Depends(require_permission_codes("kuaizhizao:quality-management-outsource-inspection:approve"))


@router.get("/outsource-inspections", summary="List outsource inspections")
async def list_outsource_inspections(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    status: Optional[str] = Query(None),
    keyword: Optional[str] = Query(None),
    order_by: Optional[str] = Query(None),
    inspection_start_date: Optional[str] = Query(None),
    inspection_end_date: Optional[str] = Query(None),
    created_start_date: Optional[str] = Query(None),
    created_end_date: Optional[str] = Query(None),
    _auth=_OSQC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    result = await _outsource_inspection_service.list(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        status=status,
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
            resource=KUAIZHIZAO_QUALITY_OUTSOURCE_INSPECTION_RESOURCE,
            page=result,
            rows_key="data",
        )
    return result


@router.post(
    "/outsource-inspections",
    response_model=OutsourceInspectionResponse,
    summary="Create outsource inspection",
)
async def create_outsource_inspection(
    payload: OutsourceInspectionCreate,
    _auth=_OSQC_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OutsourceInspectionResponse:
    return await _outsource_inspection_service.create(
        tenant_id=tenant_id, user_id=current_user.id, payload=payload
    )


@router.get(
    "/outsource-inspections/pull-candidates/outsource-receipts",
    summary="List outsource receipt pull candidates",
)
async def list_outsource_receipt_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    receipt_code: Optional[str] = Query(None),
    _auth=_OSQC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await _outsource_inspection_service.list_receipt_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        receipt_code=receipt_code,
    )


@router.post(
    "/outsource-inspections/from-outsource-receipt/{receipt_id}",
    response_model=List[OutsourceInspectionResponse],
    summary="Create outsource inspection from receipt",
)
async def create_outsource_inspection_from_receipt(
    receipt_id: int = Path(..., description="委外收货单ID"),
    _auth=_OSQC_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> List[OutsourceInspectionResponse]:
    return await _outsource_inspection_service.create_from_receipt(
        tenant_id=tenant_id, receipt_id=receipt_id, user_id=current_user.id
    )


@router.get(
    "/outsource-inspections/{inspection_id}",
    response_model=OutsourceInspectionResponse,
    summary="Get outsource inspection",
)
async def get_outsource_inspection(
    inspection_id: int,
    _auth=_OSQC_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OutsourceInspectionResponse:
    inspection = await _outsource_inspection_service.get_by_id(tenant_id, inspection_id)
    return await mask_kuaizhizao_model(
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource=KUAIZHIZAO_QUALITY_OUTSOURCE_INSPECTION_RESOURCE,
        model=inspection,
    )


@router.put(
    "/outsource-inspections/{inspection_id}",
    response_model=OutsourceInspectionResponse,
    summary="Update outsource inspection",
)
async def update_outsource_inspection(
    inspection_id: int,
    payload: OutsourceInspectionUpdate,
    _auth=_OSQC_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OutsourceInspectionResponse:
    return await _outsource_inspection_service.update(
        tenant_id, inspection_id, current_user.id, payload
    )


@router.delete(
    "/outsource-inspections/{inspection_id}",
    summary="Delete outsource inspection",
)
async def delete_outsource_inspection(
    inspection_id: int,
    _auth=_OSQC_DELETE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    await _outsource_inspection_service.delete(tenant_id, inspection_id, current_user.id)
    return {"success": True}


@router.post(
    "/outsource-inspections/{inspection_id}/conduct",
    response_model=OutsourceInspectionResponse,
    summary="Conduct outsource inspection",
)
async def conduct_outsource_inspection(
    inspection_id: int,
    payload: OutsourceInspectionConduct,
    _auth=_OSQC_EXECUTE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OutsourceInspectionResponse:
    return await _outsource_inspection_service.conduct(
        tenant_id, inspection_id, current_user.id, payload
    )


@router.post(
    "/outsource-inspections/{inspection_id}/approve",
    response_model=OutsourceInspectionResponse,
    summary="Approve outsource inspection",
)
async def approve_outsource_inspection(
    inspection_id: int,
    approve: bool = Body(True, embed=True),
    remarks: Optional[str] = Body(None, embed=True),
    _auth=_OSQC_APPROVE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OutsourceInspectionResponse:
    return await _outsource_inspection_service.approve(
        tenant_id, inspection_id, current_user.id, approve=approve, remarks=remarks
    )


@router.post(
    "/outsource-inspections/{inspection_id}/apply-plan",
    response_model=OutsourceInspectionResponse,
    summary="Apply inspection plan to outsource inspection",
)
async def apply_plan_outsource_inspection(
    inspection_id: int,
    body: QualityInspectionApplyPlanBody,
    _auth=_OSQC_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OutsourceInspectionResponse:
    return await _outsource_inspection_service.apply_plan(
        tenant_id, inspection_id, current_user.id, int(body.inspection_plan_id)
    )


@router.post(
    "/outsource-inspections/{inspection_id}/revoke-conduct",
    response_model=OutsourceInspectionResponse,
    summary="Revoke outsource inspection conduct",
)
async def revoke_conduct_outsource_inspection(
    inspection_id: int,
    _auth=_OSQC_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> OutsourceInspectionResponse:
    return await _outsource_inspection_service.revoke_conduct(
        tenant_id, inspection_id, current_user.id
    )


from apps.kuaizhizao.schemas.quality_patrol import (
    QualityPatrolConduct,
    QualityPatrolCreate,
    QualityPatrolResponse,
    QualityPatrolUpdate,
)
from apps.kuaizhizao.services.quality_patrol_service import QualityPatrolService

_quality_patrol_service = QualityPatrolService()
_PATROL_READ = Depends(require_permission_codes("kuaizhizao:quality-management-quality-patrol:read"))
_PATROL_CREATE = Depends(require_permission_codes("kuaizhizao:quality-management-quality-patrol:create"))
_PATROL_UPDATE = Depends(require_permission_codes("kuaizhizao:quality-management-quality-patrol:update"))
_PATROL_DELETE = Depends(require_permission_codes("kuaizhizao:quality-management-quality-patrol:delete"))
_PATROL_EXECUTE = Depends(require_permission_codes("kuaizhizao:quality-management-quality-patrol:execute"))
_PATROL_APPROVE = Depends(require_permission_codes("kuaizhizao:quality-management-quality-patrol:approve"))


@router.get("/quality-patrols", summary="List quality patrols")
async def list_quality_patrols(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    status: Optional[str] = Query(None),
    keyword: Optional[str] = Query(None),
    order_by: Optional[str] = Query(None),
    inspection_start_date: Optional[str] = Query(None),
    inspection_end_date: Optional[str] = Query(None),
    created_start_date: Optional[str] = Query(None),
    created_end_date: Optional[str] = Query(None),
    _auth=_PATROL_READ,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    return await _quality_patrol_service.list(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        status=status,
        keyword=keyword,
        order_by=order_by,
        inspection_start_date=inspection_start_date,
        inspection_end_date=inspection_end_date,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
        viewer_id=current_user.id,
    )


@router.post(
    "/quality-patrols",
    response_model=QualityPatrolResponse,
    summary="Create quality patrol",
)
async def create_quality_patrol(
    payload: QualityPatrolCreate,
    _auth=_PATROL_CREATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> QualityPatrolResponse:
    return await _quality_patrol_service.create(tenant_id, current_user.id, payload)


@router.get(
    "/quality-patrols/{inspection_id}",
    response_model=QualityPatrolResponse,
    summary="Get quality patrol",
)
async def get_quality_patrol(
    inspection_id: int,
    _auth=_PATROL_READ,
    tenant_id: int = Depends(get_current_tenant),
) -> QualityPatrolResponse:
    return await _quality_patrol_service.get_by_id(tenant_id, inspection_id)


@router.put(
    "/quality-patrols/{inspection_id}",
    response_model=QualityPatrolResponse,
    summary="Update quality patrol",
)
async def update_quality_patrol(
    inspection_id: int,
    payload: QualityPatrolUpdate,
    _auth=_PATROL_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> QualityPatrolResponse:
    return await _quality_patrol_service.update(
        tenant_id, inspection_id, current_user.id, payload
    )


@router.delete(
    "/quality-patrols/{inspection_id}",
    summary="Delete quality patrol",
)
async def delete_quality_patrol(
    inspection_id: int,
    _auth=_PATROL_DELETE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    await _quality_patrol_service.delete(tenant_id, inspection_id, current_user.id)
    return {"success": True}


@router.post(
    "/quality-patrols/{inspection_id}/conduct",
    response_model=QualityPatrolResponse,
    summary="Conduct quality patrol",
)
async def conduct_quality_patrol(
    inspection_id: int,
    payload: QualityPatrolConduct,
    _auth=_PATROL_EXECUTE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> QualityPatrolResponse:
    return await _quality_patrol_service.conduct(
        tenant_id, inspection_id, current_user.id, payload
    )


@router.post(
    "/quality-patrols/{inspection_id}/approve",
    response_model=QualityPatrolResponse,
    summary="Approve quality patrol",
)
async def approve_quality_patrol(
    inspection_id: int,
    approve: bool = Body(True, embed=True),
    remarks: Optional[str] = Body(None, embed=True),
    _auth=_PATROL_APPROVE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> QualityPatrolResponse:
    return await _quality_patrol_service.approve(
        tenant_id, inspection_id, current_user.id, approve=approve, remarks=remarks
    )


@router.post(
    "/quality-patrols/{inspection_id}/apply-plan",
    response_model=QualityPatrolResponse,
    summary="Apply inspection plan to quality patrol",
)
async def apply_plan_quality_patrol(
    inspection_id: int,
    body: QualityInspectionApplyPlanBody,
    _auth=_PATROL_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> QualityPatrolResponse:
    return await _quality_patrol_service.apply_plan(
        tenant_id, inspection_id, current_user.id, int(body.inspection_plan_id)
    )


@router.post(
    "/quality-patrols/{inspection_id}/revoke-conduct",
    response_model=QualityPatrolResponse,
    summary="Revoke conduct quality patrol",
)
async def revoke_conduct_quality_patrol(
    inspection_id: int,
    _auth=_PATROL_UPDATE,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
) -> QualityPatrolResponse:
    return await _quality_patrol_service.revoke_conduct(
        tenant_id, inspection_id, current_user.id
    )
