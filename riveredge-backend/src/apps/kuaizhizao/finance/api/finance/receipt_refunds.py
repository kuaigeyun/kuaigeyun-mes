"""
收款退款 API
"""

import uuid
from decimal import Decimal
from typing import Optional, Dict, Any, List
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status, Query, Path
from loguru import logger

from apps.common.audit_actor import apply_create_audit, apply_update_audit
from apps.kuaizhizao.finance.models.receipt import Receipt
from apps.kuaizhizao.finance.schemas.finance import (
    ReceiptVoucherCreate,
    ReceiptVoucherUpdate,
    ReceiptVoucherResponse,
    ReceiptVoucherListResponse,
)
from apps.kuaizhizao.finance.services.receipt_refund_service import ReceiptRefundService
from core.api.deps.access import require_permission_codes
from core.api.deps.deps import get_current_tenant
from core.services.authorization.permission_policy_service import PermissionPolicyService
from infra.api.deps.deps import get_current_user
from infra.models.user import User
from infra.exceptions.exceptions import BusinessLogicError

router = APIRouter(prefix="/receipt-refunds", tags=["App - Kuaizhizao Finance - Finance"])
refund_service = ReceiptRefundService()


def _http_exception_with_trace(
    status_code: int,
    message: str,
    route: str,
    tenant_id: Optional[int] = None,
) -> HTTPException:
    trace_id = uuid.uuid4().hex
    logger.warning(
        "kuaicaiwu_receipt_refunds_api_error trace_id={} tenant_id={} route={} status_code={} message={}",
        trace_id,
        tenant_id,
        route,
        status_code,
        message,
    )
    return HTTPException(
        status_code=status_code,
        detail={"message": message, "trace_id": trace_id},
    )


async def _get_or_404(tenant_id: int, receipt_id: int, route: str = "/receipt-refunds/{id}") -> Receipt:
    obj = await Receipt.get_or_none(
        tenant_id=tenant_id,
        id=receipt_id,
        deleted_at__isnull=True,
        settlement_type="refund",
    )
    if not obj:
        raise _http_exception_with_trace(404, f"收款退款单不存在: {receipt_id}", route, tenant_id)
    return obj


async def _serialize(tenant_id: int, user_id: int, obj: Receipt) -> ReceiptVoucherResponse:
    payload = ReceiptVoucherResponse.model_validate(obj).model_dump()
    masked = await PermissionPolicyService.apply_field_masks_to_dict(
        tenant_id=tenant_id,
        user_id=user_id,
        resource="kuaicaiwu:receipt-refund",
        payload=payload,
    )
    return ReceiptVoucherResponse.model_validate(masked)


async def _attach_audit(
    tenant_id: int,
    user_id: int,
    items: list[ReceiptVoucherResponse],
) -> list[ReceiptVoucherResponse]:
    if not items:
        return items
    from core.services.approval.audit_record_enricher import enrich_items

    payloads = [item.model_dump() for item in items]
    enriched = await enrich_items(tenant_id, "receipt_refund", payloads, viewer_id=user_id)
    return [ReceiptVoucherResponse.model_validate(row) for row in enriched]


async def _serialize_detail(tenant_id: int, user_id: int, obj: Receipt) -> ReceiptVoucherResponse:
    from apps.kuaizhizao.finance.services.finance_voucher_enrichment import enrich_voucher_detail

    base = await _serialize(tenant_id, user_id, obj)
    enriched = await enrich_voucher_detail(tenant_id, base.model_dump(), kind="receipt")
    detailed = ReceiptVoucherResponse.model_validate(enriched)
    audited = await _attach_audit(tenant_id, user_id, [detailed])
    return audited[0]


@router.post("", response_model=ReceiptVoucherResponse, status_code=status.HTTP_201_CREATED)
async def create_receipt_refund(
    data: ReceiptVoucherCreate,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:create")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService
    from infra.exceptions.exceptions import ValidationError as FinanceValidationError

    if data.source_type != "receipt":
        raise _http_exception_with_trace(400, "收款退款须指定源收款单", "/receipt-refunds", tenant_id)

    source_ids: list[int] = []
    if data.source_ids:
        source_ids = [int(x) for x in data.source_ids if x]
    elif data.source_id:
        source_ids = [int(data.source_id)]
    if not source_ids:
        raise _http_exception_with_trace(400, "收款退款须指定源收款单", "/receipt-refunds", tenant_id)

    try:
        await BankAccountService().validate_voucher_account(
            tenant_id,
            payment_method=data.payment_method,
            bank_account_id=data.bank_account_id,
        )
    except FinanceValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipt-refunds", tenant_id) from exc

    try:
        pull_preview = await refund_service.assert_pull_create_allowed(
            tenant_id=tenant_id,
            source_type="receipt",
            source_ids=source_ids,
            total_amount=Decimal(data.total_amount),
        )
    except BusinessLogicError as e:
        raise _http_exception_with_trace(422, str(e), "/receipt-refunds", tenant_id) from e

    from apps.kuaizhizao.finance.services.finance_voucher_codes import allocate_receipt_refund_code

    code = await allocate_receipt_refund_code(tenant_id)

    receipt_payload = {
        "tenant_id": tenant_id,
        "receipt_code": code,
        "customer_id": int(pull_preview.get("customer_id") or data.customer_id),
        "customer_name": str(pull_preview.get("customer_name") or data.customer_name or ""),
        "total_amount": data.total_amount,
        "settled_amount": 0,
        "unsettled_amount": data.total_amount,
        "receipt_date": data.receipt_date,
        "payment_method": data.payment_method,
        "bank_account": data.bank_account,
        "bank_account_id": data.bank_account_id,
        "counterparty_account_name": data.counterparty_account_name,
        "counterparty_bank_name": data.counterparty_bank_name,
        "counterparty_bank_account": data.counterparty_bank_account,
        "settlement_type": "refund",
        "status": "Draft",
        "review_status": "草稿",
        "notes": data.notes,
        "attachments": data.attachments,
    }
    apply_create_audit(receipt_payload, current_user)
    receipt = await Receipt.create(**receipt_payload)
    await refund_service.create_pull_relations(
        tenant_id=tenant_id,
        allocations=pull_preview.get("allocations") or [],
        refund_receipt_id=int(receipt.id),
        refund_receipt_code=str(receipt.receipt_code),
        created_by=current_user.id,
    )
    return await _serialize(tenant_id, current_user.id, receipt)


@router.get("", response_model=ReceiptVoucherListResponse)
async def list_receipt_refunds(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=200),
    status: Optional[str] = None,
    customer_id: Optional[int] = None,
    source_id: Optional[int] = Query(None, description="按源收款单过滤"),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    keyword: Optional[str] = Query(None),
    receipt_code: Optional[str] = Query(None),
    customer_name: Optional[str] = Query(None),
    sort_field: Optional[str] = Query(None),
    sort_order: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    from apps.kuaizhizao.finance.services.finance_list_core import apply_finance_voucher_list_filters
    from apps.kuaizhizao.models.document_relation import DocumentRelation

    query = Receipt.filter(
        tenant_id=tenant_id, deleted_at__isnull=True, settlement_type="refund"
    )
    if status:
        query = query.filter(status=status)
    if customer_id:
        query = query.filter(customer_id=customer_id)
    if source_id is not None:
        target_ids = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="receipt",
            source_id=int(source_id),
            target_type="receipt",
            relation_mode="pull",
        ).values_list("target_id", flat=True)
        ids = [int(x) for x in target_ids if x]
        if not ids:
            return ReceiptVoucherListResponse(items=[], total=0, skip=skip, limit=limit)
        query = query.filter(id__in=ids)

    doc_date_start = start_date.isoformat() if start_date else None
    doc_date_end = end_date.isoformat() if end_date else None

    query, order_expr = apply_finance_voucher_list_filters(
        query,
        doc_code_field="receipt_code",
        partner_name_field="customer_name",
        doc_date_field="receipt_date",
        keyword=keyword,
        doc_code=receipt_code,
        partner_name=customer_name,
        doc_date_start=doc_date_start,
        doc_date_end=doc_date_end,
        sort_field=sort_field,
        sort_order=sort_order,
        default_sort_col="receipt_date",
    )

    total = await query.count()
    items = await query.order_by(order_expr, "-id").offset(skip).limit(limit).all()
    serialized = [await _serialize(tenant_id, current_user.id, r) for r in items]
    from apps.kuaizhizao.finance.services.finance_voucher_enrichment import attach_refund_bank_flow_capabilities

    payloads = [item.model_dump() for item in serialized]
    await attach_refund_bank_flow_capabilities(tenant_id, payloads, kind="receipt")
    from core.services.approval.audit_record_enricher import enrich_items

    payloads = await enrich_items(tenant_id, "receipt_refund", payloads, viewer_id=current_user.id)
    return ReceiptVoucherListResponse(
        items=[ReceiptVoucherResponse.model_validate(p) for p in payloads],
        total=total,
        skip=skip,
        limit=limit,
    )


@router.get("/pull-candidates/receipts")
async def list_receipt_refund_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await refund_service.list_receipt_pull_candidates(
        tenant_id=tenant_id, skip=skip, limit=limit, keyword=keyword
    )


@router.get("/from-receipts/pull-preview")
async def preview_pull_receipt_refund_multi(
    receipt_ids: str = Query(..., description="源收款单ID，逗号分隔"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    ids: List[int] = []
    for part in str(receipt_ids or "").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            ids.append(int(part))
        except ValueError as exc:
            raise _http_exception_with_trace(
                422, f"无效的收款单ID: {part}", "/receipt-refunds/from-receipts/pull-preview", tenant_id
            ) from exc
    try:
        return await refund_service.preview_pull_from_receipts(tenant_id, ids)
    except (NotFoundError, ValidationError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/receipt-refunds/from-receipts/pull-preview", tenant_id
        ) from exc


@router.get("/from-receipt/{receipt_id}/pull-preview")
async def preview_pull_receipt_refund(
    receipt_id: int = Path(..., description="源收款单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await refund_service.preview_pull_from_receipt(tenant_id, receipt_id)


@router.get("/resolve-from-sales-return/{sales_return_id}")
async def resolve_receipt_refund_from_sales_return(
    sales_return_id: int = Path(..., description="销售退货单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:create")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from apps.kuaizhizao.finance.services.return_refund_bridge_service import ReturnRefundBridgeService
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        return await ReturnRefundBridgeService().resolve_receipts_for_sales_return(
            tenant_id, sales_return_id
        )
    except NotFoundError as exc:
        raise _http_exception_with_trace(
            404,
            str(exc),
            "/receipt-refunds/resolve-from-sales-return/{sales_return_id}",
            tenant_id,
        ) from exc
    except (ValidationError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422,
            str(exc),
            "/receipt-refunds/resolve-from-sales-return/{sales_return_id}",
            tenant_id,
        ) from exc


@router.get("/{id}", response_model=ReceiptVoucherResponse)
async def get_receipt_refund(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    return await _serialize_detail(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.put("/{id}", response_model=ReceiptVoucherResponse)
async def update_receipt_refund(
    id: int,
    data: ReceiptVoucherUpdate,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:update")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    receipt = await _get_or_404(tenant_id, id)
    if receipt.status == "Confirmed":
        raise _http_exception_with_trace(400, "已确认的收款退款不能修改", "/receipt-refunds/{id}", tenant_id)
    try:
        from apps.kuaizhizao.finance.services.receipt_refund_audit_service import (
            assert_receipt_refund_review_editable,
        )

        assert_receipt_refund_review_editable(receipt)
    except BusinessLogicError as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipt-refunds/{id}", tenant_id) from exc
    update_data = data.model_dump(exclude_unset=True)
    update_data.pop("settlement_type", None)
    apply_update_audit(update_data, current_user)
    await Receipt.filter(id=id).update(**update_data)
    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/confirm", response_model=ReceiptVoucherResponse)
async def confirm_receipt_refund(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:audit")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        await refund_service.confirm_refund(
            tenant_id, id, current_user.id, current_user=current_user
        )
    except (ValidationError, NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipt-refunds/{id}/confirm", tenant_id) from exc

    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/sync-bank", response_model=ReceiptVoucherResponse)
async def sync_receipt_refund_bank(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:audit")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """已确认收款退款补记银行流水（历史断账修复；幂等）。"""
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        await refund_service.sync_bank_flow(
            tenant_id, id, operator_id=current_user.id
        )
    except (ValidationError, NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            400, str(exc), "/receipt-refunds/{id}/sync-bank", tenant_id
        ) from exc

    return await _serialize_detail(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/unconfirm", response_model=ReceiptVoucherResponse)
async def unconfirm_receipt_refund(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:revoke")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """撤回已确认收款退款（冲销银行流水与核销，退款单回草稿）。"""
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        await refund_service.unconfirm_refund(
            tenant_id, id, current_user.id, current_user=current_user
        )
    except (ValidationError, NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            400, str(exc), "/receipt-refunds/{id}/unconfirm", tenant_id
        ) from exc

    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/cancel", response_model=ReceiptVoucherResponse)
async def cancel_receipt_refund(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt-refund:revoke")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    receipt = await _get_or_404(tenant_id, id)
    if receipt.status == "Confirmed":
        raise _http_exception_with_trace(
            400,
            "已确认的收款退款请先撤回确认，再作废",
            "/receipt-refunds/{id}/cancel",
            tenant_id,
        )
    try:
        from apps.kuaizhizao.finance.services.receipt_refund_audit_service import (
            assert_receipt_refund_review_editable,
        )

        assert_receipt_refund_review_editable(receipt)
    except BusinessLogicError as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipt-refunds/{id}/cancel", tenant_id) from exc
    await Receipt.filter(id=id).update(status="Cancelled")
    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))
