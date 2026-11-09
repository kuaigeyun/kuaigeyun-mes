"""
付款退款 API
"""

import uuid
from decimal import Decimal
from typing import Optional, Dict, Any, List
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status, Query, Path
from loguru import logger

from apps.common.audit_actor import apply_create_audit, apply_update_audit
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.finance.schemas.finance import (
    PaymentVoucherCreate,
    PaymentVoucherUpdate,
    PaymentVoucherResponse,
    PaymentVoucherListResponse,
)
from apps.kuaizhizao.finance.services.payment_refund_service import PaymentRefundService
from core.api.deps.access import require_permission_codes
from core.api.deps.deps import get_current_tenant
from core.services.authorization.permission_policy_service import PermissionPolicyService
from infra.api.deps.deps import get_current_user
from infra.models.user import User
from infra.exceptions.exceptions import BusinessLogicError

router = APIRouter(prefix="/payment-refunds", tags=["App - Kuaizhizao Finance - Finance"])
refund_service = PaymentRefundService()


def _http_exception_with_trace(
    status_code: int,
    message: str,
    route: str,
    tenant_id: Optional[int] = None,
) -> HTTPException:
    trace_id = uuid.uuid4().hex
    logger.warning(
        "kuaicaiwu_payment_refunds_api_error trace_id={} tenant_id={} route={} status_code={} message={}",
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


async def _get_or_404(tenant_id: int, payment_id: int, route: str = "/payment-refunds/{id}") -> Payment:
    obj = await Payment.get_or_none(
        tenant_id=tenant_id,
        id=payment_id,
        deleted_at__isnull=True,
        settlement_type="refund",
    )
    if not obj:
        raise _http_exception_with_trace(404, f"付款退款单不存在: {payment_id}", route, tenant_id)
    return obj


async def _serialize(tenant_id: int, user_id: int, obj: Payment) -> PaymentVoucherResponse:
    payload = PaymentVoucherResponse.model_validate(obj).model_dump()
    masked = await PermissionPolicyService.apply_field_masks_to_dict(
        tenant_id=tenant_id,
        user_id=user_id,
        resource="kuaicaiwu:payment-refund",
        payload=payload,
    )
    return PaymentVoucherResponse.model_validate(masked)


async def _attach_audit(
    tenant_id: int,
    user_id: int,
    items: list[PaymentVoucherResponse],
) -> list[PaymentVoucherResponse]:
    if not items:
        return items
    from core.services.approval.audit_record_enricher import enrich_items

    payloads = [item.model_dump() for item in items]
    enriched = await enrich_items(tenant_id, "payment_refund", payloads, viewer_id=user_id)
    return [PaymentVoucherResponse.model_validate(row) for row in enriched]


async def _serialize_detail(tenant_id: int, user_id: int, obj: Payment) -> PaymentVoucherResponse:
    from apps.kuaizhizao.finance.services.finance_voucher_enrichment import enrich_voucher_detail

    base = await _serialize(tenant_id, user_id, obj)
    enriched = await enrich_voucher_detail(tenant_id, base.model_dump(), kind="payment")
    detailed = PaymentVoucherResponse.model_validate(enriched)
    audited = await _attach_audit(tenant_id, user_id, [detailed])
    return audited[0]


@router.post("", response_model=PaymentVoucherResponse, status_code=status.HTTP_201_CREATED)
async def create_payment_refund(
    data: PaymentVoucherCreate,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:create")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService
    from infra.exceptions.exceptions import ValidationError as FinanceValidationError

    if data.source_type != "payment":
        raise _http_exception_with_trace(400, "付款退款须指定源付款单", "/payment-refunds", tenant_id)

    source_ids: list[int] = []
    if data.source_ids:
        source_ids = [int(x) for x in data.source_ids if x]
    elif data.source_id:
        source_ids = [int(data.source_id)]
    if not source_ids:
        raise _http_exception_with_trace(400, "付款退款须指定源付款单", "/payment-refunds", tenant_id)

    try:
        await BankAccountService().validate_voucher_account(
            tenant_id,
            payment_method=data.payment_method,
            bank_account_id=data.bank_account_id,
        )
    except FinanceValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), "/payment-refunds", tenant_id) from exc

    try:
        pull_preview = await refund_service.assert_pull_create_allowed(
            tenant_id=tenant_id,
            source_type="payment",
            source_ids=source_ids,
            total_amount=Decimal(data.total_amount),
        )
    except BusinessLogicError as e:
        raise _http_exception_with_trace(422, str(e), "/payment-refunds", tenant_id) from e

    from apps.kuaizhizao.finance.services.finance_voucher_codes import allocate_payment_refund_code

    code = await allocate_payment_refund_code(tenant_id)

    payment_payload = {
        "tenant_id": tenant_id,
        "payment_code": code,
        "supplier_id": int(pull_preview.get("supplier_id") or data.supplier_id),
        "supplier_name": str(pull_preview.get("supplier_name") or data.supplier_name or ""),
        "total_amount": data.total_amount,
        "settled_amount": 0,
        "unsettled_amount": data.total_amount,
        "payment_date": data.payment_date,
        "payment_method": data.payment_method,
        "bank_account": data.bank_account,
        "bank_account_id": data.bank_account_id,
        "settlement_type": "refund",
        "status": "Draft",
        "review_status": "草稿",
        "notes": data.notes,
        "attachments": data.attachments,
    }
    apply_create_audit(payment_payload, current_user)
    payment = await Payment.create(**payment_payload)
    await refund_service.create_pull_relations(
        tenant_id=tenant_id,
        allocations=pull_preview.get("allocations") or [],
        refund_payment_id=int(payment.id),
        refund_payment_code=str(payment.payment_code),
        created_by=current_user.id,
    )
    return await _serialize(tenant_id, current_user.id, payment)


@router.get("", response_model=PaymentVoucherListResponse)
async def list_payment_refunds(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=200),
    status: Optional[str] = None,
    supplier_id: Optional[int] = None,
    source_id: Optional[int] = Query(None, description="按源付款单过滤"),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    keyword: Optional[str] = Query(None),
    payment_code: Optional[str] = Query(None),
    supplier_name: Optional[str] = Query(None),
    sort_field: Optional[str] = Query(None),
    sort_order: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    from apps.kuaizhizao.finance.services.finance_list_core import apply_finance_voucher_list_filters
    from apps.kuaizhizao.models.document_relation import DocumentRelation

    query = Payment.filter(
        tenant_id=tenant_id, deleted_at__isnull=True, settlement_type="refund"
    )
    if status:
        query = query.filter(status=status)
    if supplier_id:
        query = query.filter(supplier_id=supplier_id)
    if source_id is not None:
        target_ids = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="payment",
            source_id=int(source_id),
            target_type="payment",
            relation_mode="pull",
        ).values_list("target_id", flat=True)
        ids = [int(x) for x in target_ids if x]
        if not ids:
            return PaymentVoucherListResponse(items=[], total=0, skip=skip, limit=limit)
        query = query.filter(id__in=ids)

    doc_date_start = start_date.isoformat() if start_date else None
    doc_date_end = end_date.isoformat() if end_date else None

    query, order_expr = apply_finance_voucher_list_filters(
        query,
        doc_code_field="payment_code",
        partner_name_field="supplier_name",
        doc_date_field="payment_date",
        keyword=keyword,
        doc_code=payment_code,
        partner_name=supplier_name,
        doc_date_start=doc_date_start,
        doc_date_end=doc_date_end,
        sort_field=sort_field,
        sort_order=sort_order,
        default_sort_col="payment_date",
    )

    total = await query.count()
    items = await query.order_by(order_expr, "-id").offset(skip).limit(limit).all()
    serialized = [await _serialize(tenant_id, current_user.id, p) for p in items]
    from apps.kuaizhizao.finance.services.finance_voucher_enrichment import attach_refund_bank_flow_capabilities

    payloads = [item.model_dump() for item in serialized]
    await attach_refund_bank_flow_capabilities(tenant_id, payloads, kind="payment")
    listed = [PaymentVoucherResponse.model_validate(p) for p in payloads]
    audited = await _attach_audit(tenant_id, current_user.id, listed)
    return PaymentVoucherListResponse(
        items=audited,
        total=total,
        skip=skip,
        limit=limit,
    )


@router.get("/pull-candidates/payments")
async def list_payment_refund_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await refund_service.list_payment_pull_candidates(
        tenant_id=tenant_id, skip=skip, limit=limit, keyword=keyword
    )


@router.get("/from-payments/pull-preview")
async def preview_pull_payment_refund_multi(
    payment_ids: str = Query(..., description="源付款单ID，逗号分隔"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    ids: List[int] = []
    for part in str(payment_ids or "").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            ids.append(int(part))
        except ValueError as exc:
            raise _http_exception_with_trace(
                422, f"无效的付款单ID: {part}", "/payment-refunds/from-payments/pull-preview", tenant_id
            ) from exc
    try:
        return await refund_service.preview_pull_from_payments(tenant_id, ids)
    except (NotFoundError, ValidationError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/payment-refunds/from-payments/pull-preview", tenant_id
        ) from exc


@router.get("/from-payment/{payment_id}/pull-preview")
async def preview_pull_payment_refund(
    payment_id: int = Path(..., description="源付款单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await refund_service.preview_pull_from_payment(tenant_id, payment_id)


@router.get("/resolve-from-purchase-return/{purchase_return_id}")
async def resolve_payment_refund_from_purchase_return(
    purchase_return_id: int = Path(..., description="采购退货单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:create")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from apps.kuaizhizao.finance.services.return_refund_bridge_service import ReturnRefundBridgeService
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        return await ReturnRefundBridgeService().resolve_payments_for_purchase_return(
            tenant_id, purchase_return_id
        )
    except NotFoundError as exc:
        raise _http_exception_with_trace(
            404,
            str(exc),
            "/payment-refunds/resolve-from-purchase-return/{purchase_return_id}",
            tenant_id,
        ) from exc
    except (ValidationError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422,
            str(exc),
            "/payment-refunds/resolve-from-purchase-return/{purchase_return_id}",
            tenant_id,
        ) from exc


@router.get("/{id}", response_model=PaymentVoucherResponse)
async def get_payment_refund(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    return await _serialize_detail(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.put("/{id}", response_model=PaymentVoucherResponse)
async def update_payment_refund(
    id: int,
    data: PaymentVoucherUpdate,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:update")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    payment = await _get_or_404(tenant_id, id)
    if payment.status == "Confirmed":
        raise _http_exception_with_trace(400, "已确认的付款退款不能修改", "/payment-refunds/{id}", tenant_id)
    try:
        from apps.kuaizhizao.finance.services.payment_refund_audit_service import (
            assert_payment_refund_review_editable,
        )

        assert_payment_refund_review_editable(payment)
    except BusinessLogicError as exc:
        raise _http_exception_with_trace(400, str(exc), "/payment-refunds/{id}", tenant_id) from exc
    update_data = data.model_dump(exclude_unset=True)
    update_data.pop("settlement_type", None)
    apply_update_audit(update_data, current_user)
    await Payment.filter(id=id).update(**update_data)
    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/confirm", response_model=PaymentVoucherResponse)
async def confirm_payment_refund(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:audit")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        await refund_service.confirm_refund(
            tenant_id, id, current_user.id, current_user=current_user
        )
    except (ValidationError, NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(400, str(exc), "/payment-refunds/{id}/confirm", tenant_id) from exc

    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/sync-bank", response_model=PaymentVoucherResponse)
async def sync_payment_refund_bank(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:audit")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """已确认付款退款补记银行流水（历史断账修复；幂等）。"""
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        await refund_service.sync_bank_flow(
            tenant_id, id, operator_id=current_user.id
        )
    except (ValidationError, NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            400, str(exc), "/payment-refunds/{id}/sync-bank", tenant_id
        ) from exc

    return await _serialize_detail(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/unconfirm", response_model=PaymentVoucherResponse)
async def unconfirm_payment_refund(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:revoke")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """撤回已确认付款退款（冲销银行流水与核销，退款单回草稿）。"""
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        await refund_service.unconfirm_refund(
            tenant_id, id, current_user.id, current_user=current_user
        )
    except (ValidationError, NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            400, str(exc), "/payment-refunds/{id}/unconfirm", tenant_id
        ) from exc

    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/cancel", response_model=PaymentVoucherResponse)
async def cancel_payment_refund(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment-refund:revoke")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    payment = await _get_or_404(tenant_id, id)
    if payment.status == "Confirmed":
        raise _http_exception_with_trace(
            400,
            "已确认的付款退款请先撤回确认，再作废",
            "/payment-refunds/{id}/cancel",
            tenant_id,
        )
    try:
        from apps.kuaizhizao.finance.services.payment_refund_audit_service import (
            assert_payment_refund_review_editable,
        )

        assert_payment_refund_review_editable(payment)
    except BusinessLogicError as exc:
        raise _http_exception_with_trace(400, str(exc), "/payment-refunds/{id}/cancel", tenant_id) from exc
    await Payment.filter(id=id).update(status="Cancelled")
    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))
