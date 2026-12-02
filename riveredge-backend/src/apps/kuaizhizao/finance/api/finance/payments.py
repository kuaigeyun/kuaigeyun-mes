"""
付款单管理 API 路由
"""

import uuid
from decimal import Decimal
from typing import Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status, Query, Path
from datetime import date, datetime
from loguru import logger

from apps.common.audit_actor import apply_create_audit, apply_update_audit
from apps.kuaizhizao.finance.schemas.finance import (
    PaymentVoucherCreate, PaymentVoucherUpdate,
    PaymentVoucherResponse, PaymentVoucherListResponse,
    PaymentVoucherListSummaryResponse,
)
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.finance.services.payment_list_enrichment import (
    build_payment_list_query,
    enrich_payment_list_linked_payable_totals,
    summarize_payment_list,
)
from apps.kuaizhizao.finance.services.payment_pull_service import PaymentPullService
from core.api.deps.access import require_permission_codes
from core.api.deps.deps import get_current_tenant
from infra.api.deps.deps import get_current_user
from infra.models.user import User
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError
from core.services.authorization.permission_policy_service import PermissionPolicyService
from apps.kuaizhizao.utils.document_field_mask import KUAICAIWU_PAYMENT_RESOURCE

router = APIRouter(prefix="/payments", tags=["App - Kuaizhizao Finance - Finance"])
payment_pull_service = PaymentPullService()


def _http_exception_with_trace(
    status_code: int,
    message: str,
    route: str,
    tenant_id: Optional[int] = None,
) -> HTTPException:
    trace_id = uuid.uuid4().hex
    logger.warning(
        "kuaicaiwu_payments_api_error trace_id={} tenant_id={} route={} status_code={} message={}",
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


async def _get_or_404(tenant_id: int, payment_id: int, route: str = "/payments/{id}") -> Payment:
    obj = await Payment.get_or_none(tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True)
    if not obj:
        raise _http_exception_with_trace(404, f"付款单不存在: {payment_id}", route, tenant_id)
    return obj


def _serialize(obj: Payment) -> PaymentVoucherResponse:
    return PaymentVoucherResponse.model_validate(obj)


async def _attach_audit(
    tenant_id: int,
    user_id: int,
    items: list[PaymentVoucherResponse],
) -> list[PaymentVoucherResponse]:
    if not items:
        return items
    from core.services.approval.audit_record_enricher import enrich_items

    payloads = [item.model_dump() for item in items]
    enriched = await enrich_items(tenant_id, "payment", payloads, viewer_id=user_id)
    return [PaymentVoucherResponse.model_validate(row) for row in enriched]


async def _serialize_detail(tenant_id: int, user_id: int, obj: Payment) -> PaymentVoucherResponse:
    from apps.kuaizhizao.finance.services.finance_voucher_enrichment import enrich_voucher_detail

    base = _serialize(obj)
    enriched = await enrich_voucher_detail(tenant_id, base.model_dump(), kind="payment")
    enrich_max = str(getattr(obj, "status", "") or "") == "Draft"
    pull_lines = await payment_pull_service.list_pull_lines_for_payment(
        tenant_id, int(obj.id), enrich_max=enrich_max
    )
    if pull_lines:
        enriched["pull_lines"] = pull_lines
    enrich_offset = str(getattr(obj, "status", "") or "") == "Draft"
    offset_lines = await payment_pull_service.list_offset_prepayment_lines_for_payment(
        tenant_id, int(obj.id), enrich=enrich_offset
    )
    if offset_lines:
        enriched["offset_prepayment_lines"] = offset_lines
    detailed = PaymentVoucherResponse.model_validate(enriched)
    audited = await _attach_audit(tenant_id, user_id, [detailed])
    return audited[0]


@router.post("", response_model=PaymentVoucherResponse, status_code=status.HTTP_201_CREATED)
async def create_payment(
    data: PaymentVoucherCreate,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:create")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant)
):
    """创建付款单"""
    try:
        from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService
        from infra.exceptions.exceptions import ValidationError as FinanceValidationError

        from apps.kuaizhizao.finance.constants.payment_method import (
            assert_payment_voucher_payee_fields,
            assert_prepayment_offset_payment_contract,
            is_prepayment_offset_payment_method,
        )

        try:
            assert_payment_voucher_payee_fields(
                payment_method=data.payment_method,
                advance_payee_id=data.advance_payee_id,
                advance_payee_name=data.advance_payee_name,
                settlement_type=data.settlement_type,
            )
            assert_prepayment_offset_payment_contract(
                payment_method=data.payment_method,
                settlement_type=data.settlement_type,
                pull_lines=data.pull_lines,
                offset_prepayment_lines=data.offset_prepayment_lines,
            )
            await BankAccountService().validate_voucher_account(
                tenant_id,
                payment_method=data.payment_method,
                bank_account_id=data.bank_account_id,
            )
        except FinanceValidationError as exc:
            raise _http_exception_with_trace(400, str(exc), "/payments", tenant_id) from exc

        has_pull_lines = bool(data.pull_lines)
        has_legacy_pull = bool(data.source_type and data.source_id)
        if has_pull_lines and has_legacy_pull:
            raise _http_exception_with_trace(
                400,
                "加载明细与 source_type/source_id 不可同时提交",
                "/payments",
                tenant_id,
            )

        pull_preview: Optional[Dict[str, Any]] = None
        if has_pull_lines:
            pull_preview = await payment_pull_service.validate_pull_lines_for_create(
                tenant_id,
                pull_lines=data.pull_lines or [],
                total_amount=Decimal(data.total_amount),
                settlement_type=data.settlement_type,
                payment_method=data.payment_method,
            )
        if is_prepayment_offset_payment_method(data.payment_method):
            if not has_pull_lines:
                raise _http_exception_with_trace(
                    400,
                    "预付抵扣须加载应付明细",
                    "/payments",
                    tenant_id,
                )
            try:
                await payment_pull_service.validate_offset_prepayment_lines_for_create(
                    tenant_id,
                    offset_prepayment_lines=data.offset_prepayment_lines or [],
                    pull_lines=data.pull_lines or [],
                    total_amount=Decimal(data.total_amount),
                )
            except BusinessLogicError as exc:
                raise _http_exception_with_trace(422, str(exc), "/payments", tenant_id) from exc
        elif has_legacy_pull:
            pull_preview = await payment_pull_service.assert_pull_create_allowed(
                tenant_id=tenant_id,
                source_type=str(data.source_type).strip(),
                source_id=int(data.source_id),
                total_amount=Decimal(data.total_amount),
            )

        from apps.kuaizhizao.finance.services.finance_voucher_codes import allocate_payment_code

        code = await allocate_payment_code(tenant_id)
        supplier_id = data.supplier_id
        supplier_name = data.supplier_name
        if pull_preview:
            supplier_id = int(pull_preview.get("supplier_id") or supplier_id)
            supplier_name = str(pull_preview.get("supplier_name") or supplier_name or "")

        require_payment_voucher = bool(data.require_payment_voucher)
        pull_app = (
            has_pull_lines
            and data.pull_lines
            and str(data.pull_lines[0].source_type or "").strip() == "payment_application"
        )
        legacy_app = str(data.source_type or "").strip() == "payment_application"
        if pull_preview and (pull_app or legacy_app):
            require_payment_voucher = bool(pull_preview.get("require_payment_voucher"))

        bank_account = data.bank_account
        bank_account_id = data.bank_account_id
        if is_prepayment_offset_payment_method(data.payment_method):
            bank_account = None
            bank_account_id = None

        payment_payload = {
            "tenant_id": tenant_id,
            "payment_code": code,
            "supplier_id": supplier_id,
            "supplier_name": supplier_name,
            "total_amount": data.total_amount,
            "settled_amount": 0,
            "unsettled_amount": data.total_amount,
            "payment_date": data.payment_date,
            "payment_method": data.payment_method,
            "bank_account": bank_account,
            "bank_account_id": bank_account_id,
            "counterparty_account_name": data.counterparty_account_name,
            "counterparty_bank_name": data.counterparty_bank_name,
            "counterparty_bank_account": data.counterparty_bank_account,
            "advance_payee_id": data.advance_payee_id,
            "advance_payee_name": data.advance_payee_name,
            "settlement_type": data.settlement_type or "normal",
            "status": "Draft",
            "review_status": "草稿",
            "notes": data.notes,
            "require_payment_voucher": require_payment_voucher,
            "attachments": data.attachments,
        }
        apply_create_audit(payment_payload, current_user)
        payment = await Payment.create(**payment_payload)
        if has_pull_lines and data.pull_lines:
            await payment_pull_service.persist_pull_lines(
                tenant_id,
                payment_id=int(payment.id),
                payment_code=str(payment.payment_code),
                pull_lines=data.pull_lines,
                created_by=current_user.id,
            )
        if is_prepayment_offset_payment_method(data.payment_method) and data.offset_prepayment_lines:
            await payment_pull_service.persist_offset_prepayment_lines(
                tenant_id,
                payment_id=int(payment.id),
                offset_prepayment_lines=data.offset_prepayment_lines,
                created_by=current_user.id,
            )
        if pull_preview and data.source_type and data.source_id and not has_pull_lines:
            await payment_pull_service.create_pull_relation(
                tenant_id=tenant_id,
                source_type=str(data.source_type).strip(),
                source_id=int(data.source_id),
                source_code=str(pull_preview.get("source_code") or ""),
                payment_id=int(payment.id),
                payment_code=str(payment.payment_code),
                created_by=current_user.id,
            )
        return await _serialize_detail(tenant_id, current_user.id, payment)
    except BusinessLogicError as e:
        raise _http_exception_with_trace(422, str(e), "/payments", tenant_id) from e


@router.get("", response_model=PaymentVoucherListResponse)
async def list_payments(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=200),
    status: Optional[str] = None,
    supplier_id: Optional[int] = None,
    unsettled_only: bool = Query(False, description="仅返回有余额的付款单（unsettled_amount > 0）"),
    settlement_type: Optional[str] = None,
    payment_method: Optional[str] = Query(None, description="付款方式筛选"),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    keyword: Optional[str] = Query(None),
    payment_code: Optional[str] = Query(None),
    supplier_name: Optional[str] = Query(None),
    created_start_date: Optional[str] = Query(None),
    created_end_date: Optional[str] = Query(None),
    updated_start_date: Optional[str] = Query(None),
    updated_end_date: Optional[str] = Query(None),
    sort_field: Optional[str] = Query(None),
    sort_order: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    """获取付款单列表"""
    doc_date_start = start_date.isoformat() if start_date else None
    doc_date_end = end_date.isoformat() if end_date else None

    query, order_expr = build_payment_list_query(
        tenant_id,
        status=status,
        supplier_id=supplier_id,
        unsettled_only=unsettled_only,
        settlement_type=settlement_type,
        payment_method=payment_method,
        doc_date_start=doc_date_start,
        doc_date_end=doc_date_end,
        keyword=keyword,
        doc_code=payment_code,
        partner_name=supplier_name,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
        updated_start_date=updated_start_date,
        updated_end_date=updated_end_date,
        sort_field=sort_field,
        sort_order=sort_order,
    )

    total = await query.count()
    items = await query.order_by(order_expr, "-id").offset(skip).limit(limit)
    serialized = [_serialize(p) for p in items]
    await enrich_payment_list_linked_payable_totals(tenant_id, serialized)
    audited = await _attach_audit(tenant_id, current_user.id, serialized)
    payloads = [item.model_dump() for item in audited]
    masked_payloads = await PermissionPolicyService.apply_field_masks_to_list(
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource=KUAICAIWU_PAYMENT_RESOURCE,
        payloads=payloads,
    )
    items = [PaymentVoucherResponse.model_validate(row) for row in masked_payloads]
    return PaymentVoucherListResponse(
        items=items,
        total=total, skip=skip, limit=limit
    )


@router.get("/summary", response_model=PaymentVoucherListSummaryResponse)
async def summarize_payments(
    status: Optional[str] = None,
    supplier_id: Optional[int] = None,
    unsettled_only: bool = Query(False),
    settlement_type: Optional[str] = None,
    payment_method: Optional[str] = Query(None, description="付款方式筛选"),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    keyword: Optional[str] = Query(None),
    payment_code: Optional[str] = Query(None),
    supplier_name: Optional[str] = Query(None),
    created_start_date: Optional[str] = Query(None),
    created_end_date: Optional[str] = Query(None),
    updated_start_date: Optional[str] = Query(None),
    updated_end_date: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    tenant_id: int = Depends(get_current_tenant),
):
    """付款单列表当前筛选条件下的金额合计。

    与列表接口同一套筛选（``build_payment_list_query``），一条条件聚合 SQL；
    取代前端为算合计而全量分页拉取付款单。金额口径与前端
    ``resolvePaymentListDisplayAmounts`` 一致（预付抵扣/预付款的空值列不计入）。
    """
    doc_date_start = start_date.isoformat() if start_date else None
    doc_date_end = end_date.isoformat() if end_date else None
    summary = await summarize_payment_list(
        tenant_id,
        status=status,
        supplier_id=supplier_id,
        unsettled_only=unsettled_only,
        settlement_type=settlement_type,
        payment_method=payment_method,
        doc_date_start=doc_date_start,
        doc_date_end=doc_date_end,
        keyword=keyword,
        doc_code=payment_code,
        partner_name=supplier_name,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
        updated_start_date=updated_start_date,
        updated_end_date=updated_end_date,
    )
    return PaymentVoucherListSummaryResponse(**summary)


@router.get(
    "/pull-candidates/payables",
    summary="List payable pull candidates for payment",
)
async def list_payment_payable_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    supplier_id: Optional[int] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await payment_pull_service.list_payable_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        supplier_id=supplier_id,
    )


@router.get(
    "/from-payables/pull-preview",
    summary="Preview merge pull payment from payables",
)
async def preview_pull_payment_from_payables(
    payable_ids: str = Query(..., description="应付单ID，逗号分隔"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    parsed: list[int] = []
    for part in str(payable_ids or "").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            parsed.append(int(part))
        except ValueError as exc:
            raise _http_exception_with_trace(
                422,
                f"无效的应付单ID: {part}",
                "/payments/from-payables/pull-preview",
                tenant_id,
            ) from exc
    try:
        return await payment_pull_service.preview_pull_from_payables(
            tenant_id=tenant_id,
            payable_ids=parsed,
            operator_id=current_user.id,
        )
    except (NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/payments/from-payables/pull-preview", tenant_id
        ) from exc


@router.get(
    "/from-payable/{payable_id}/pull-preview",
    summary="Preview pull payment from payable",
)
async def preview_pull_payment_from_payable(
    payable_id: int = Path(..., description="应付单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    return await payment_pull_service.preview_pull_from_payable(
        tenant_id=tenant_id,
        payable_id=payable_id,
        operator_id=current_user.id,
    )


@router.get(
    "/pull-candidates/prepayment-payments",
    summary="List prepayment payment pull candidates for offset payment",
)
async def list_prepayment_payment_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    supplier_id: int = Query(..., description="供应商ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    try:
        return await payment_pull_service.list_prepayment_payment_pull_candidates(
            tenant_id=tenant_id,
            skip=skip,
            limit=limit,
            keyword=keyword,
            supplier_id=supplier_id,
        )
    except BusinessLogicError as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/payments/pull-candidates/prepayment-payments", tenant_id
        ) from exc


@router.get(
    "/pull-candidates/payment-applications",
    summary="List payment application pull candidates for payment",
)
async def list_payment_application_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    supplier_id: Optional[int] = Query(None),
    application_kind: Optional[str] = Query(None, description="prepayment|goods"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await payment_pull_service.list_payment_application_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        supplier_id=supplier_id,
        application_kind=application_kind,
    )


@router.get(
    "/from-purchase-order/{purchase_order_id}/pull-preview",
    summary="Preview pull prepayment payment lines from purchase order",
)
async def preview_pull_payment_from_purchase_order(
    purchase_order_id: int = Path(..., description="采购订单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import NotFoundError

    try:
        return await payment_pull_service.preview_pull_from_purchase_order(
            tenant_id=tenant_id,
            purchase_order_id=purchase_order_id,
        )
    except NotFoundError as e:
        raise _http_exception_with_trace(
            404,
            str(e),
            f"/payments/from-purchase-order/{purchase_order_id}/pull-preview",
            tenant_id,
        ) from e


@router.get(
    "/from-payment-application/{application_id}/pull-preview",
    summary="Preview pull payment from payment application",
)
async def preview_pull_payment_from_payment_application(
    application_id: int = Path(..., description="付款申请单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import NotFoundError

    try:
        return await payment_pull_service.preview_pull_from_payment_application(
            tenant_id=tenant_id,
            application_id=application_id,
        )
    except NotFoundError as e:
        raise _http_exception_with_trace(
            404,
            str(e),
            f"/payments/from-payment-application/{application_id}/pull-preview",
            tenant_id,
        ) from e


@router.get("/{id}", response_model=PaymentVoucherResponse)
async def get_payment(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:read")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant)
):
    """获取付款单详情"""
    payment = await _get_or_404(tenant_id, id)
    return await _serialize_detail(tenant_id, current_user.id, payment)


@router.put("/{id}", response_model=PaymentVoucherResponse)
async def update_payment(
    id: int,
    data: PaymentVoucherUpdate,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:update")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant)
):
    """更新付款单（仅草稿；已确认请先撤回确认）"""
    from apps.kuaizhizao.finance.services.finance_voucher_correction import assert_voucher_correction_allowed
    from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService
    from infra.exceptions.exceptions import ValidationError as FinanceValidationError

    payment = await _get_or_404(tenant_id, id)
    try:
        assert_voucher_correction_allowed(payment, action="update")
        from apps.kuaizhizao.finance.services.payment_audit_service import (
            assert_payment_review_editable,
        )

        assert_payment_review_editable(payment)
    except BusinessLogicError as exc:
        raise _http_exception_with_trace(400, str(exc), "/payments/{id}", tenant_id) from exc
    from apps.kuaizhizao.finance.constants.payment_method import (
        assert_payment_voucher_payee_fields,
        assert_prepayment_offset_payment_contract,
        is_prepayment_offset_payment_method,
    )

    update_data = data.model_dump(exclude_unset=True)
    method = update_data.get("payment_method", payment.payment_method)
    account_id = update_data.get("bank_account_id", payment.bank_account_id)
    settlement = update_data.get("settlement_type", payment.settlement_type)
    payee_id = update_data.get("advance_payee_id", payment.advance_payee_id)
    payee_name = update_data.get("advance_payee_name", payment.advance_payee_name)
    try:
        assert_payment_voucher_payee_fields(
            payment_method=method,
            advance_payee_id=payee_id,
            advance_payee_name=payee_name,
            settlement_type=settlement,
        )
        await BankAccountService().validate_voucher_account(
            tenant_id, payment_method=method, bank_account_id=account_id
        )
    except FinanceValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), "/payments/{id}", tenant_id) from exc
    pull_lines = update_data.pop("pull_lines", None)
    offset_prepayment_lines = update_data.pop("offset_prepayment_lines", None)
    if is_prepayment_offset_payment_method(method):
        update_data["bank_account"] = None
        update_data["bank_account_id"] = None
    try:
        effective_pull = pull_lines if pull_lines is not None else None
        effective_offset = offset_prepayment_lines if offset_prepayment_lines is not None else None
        if effective_pull is None and is_prepayment_offset_payment_method(method):
            effective_pull = await payment_pull_service.list_pull_lines_for_payment(
                tenant_id, int(payment.id), enrich_max=False
            )
        if effective_offset is None and is_prepayment_offset_payment_method(method):
            effective_offset = await payment_pull_service.list_offset_prepayment_lines_for_payment(
                tenant_id, int(payment.id), enrich=False
            )
        assert_prepayment_offset_payment_contract(
            payment_method=method,
            settlement_type=settlement,
            pull_lines=effective_pull,
            offset_prepayment_lines=effective_offset,
        )
    except FinanceValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), "/payments/{id}", tenant_id) from exc
    if "total_amount" in update_data:
        total = update_data["total_amount"]
        update_data["settled_amount"] = 0
        update_data["unsettled_amount"] = total
    apply_update_audit(update_data, current_user)
    if update_data:
        await Payment.filter(id=id).update(**update_data)
    payment = await _get_or_404(tenant_id, id)
    if pull_lines is not None:
        effective_total = Decimal(
            str(update_data.get("total_amount", payment.total_amount) or 0)
        )
        if pull_lines:
            await payment_pull_service.replace_payment_pull_lines(
                tenant_id,
                payment_id=int(payment.id),
                payment_code=str(payment.payment_code),
                pull_lines=pull_lines,
                total_amount=effective_total,
                operator_id=current_user.id,
                settlement_type=str(
                    update_data.get("settlement_type", payment.settlement_type) or "normal"
                ),
                payment_method=method,
            )
        else:
            await payment_pull_service.clear_payment_pull_sources(tenant_id, int(payment.id))
        payment = await _get_or_404(tenant_id, id)
    if offset_prepayment_lines is not None:
        effective_total = Decimal(
            str(update_data.get("total_amount", payment.total_amount) or 0)
        )
        effective_pull_for_offset = pull_lines
        if effective_pull_for_offset is None:
            effective_pull_for_offset = await payment_pull_service.list_pull_lines_for_payment(
                tenant_id, int(payment.id), enrich_max=False
            )
        if offset_prepayment_lines:
            try:
                await payment_pull_service.replace_payment_offset_prepayment_lines(
                    tenant_id,
                    payment_id=int(payment.id),
                    offset_prepayment_lines=offset_prepayment_lines,
                    pull_lines=effective_pull_for_offset or [],
                    total_amount=effective_total,
                    operator_id=current_user.id,
                )
            except BusinessLogicError as exc:
                raise _http_exception_with_trace(422, str(exc), "/payments/{id}", tenant_id) from exc
        else:
            await payment_pull_service.clear_offset_prepayment_lines(tenant_id, int(payment.id))
        payment = await _get_or_404(tenant_id, id)
    return await _serialize_detail(tenant_id, current_user.id, payment)


@router.post("/{id}/confirm", response_model=PaymentVoucherResponse)
async def confirm_payment(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:audit")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """确认付款单（过账：核销往来 + 记入资金流水）。"""
    payment = await _get_or_404(tenant_id, id)
    # Confirmed 允许再次进入过账以补写资金流水（修复历史「先改状态后流水失败」脏数据）
    if payment.status not in ("Draft", "Confirmed"):
        raise _http_exception_with_trace(
            400,
            f"只有草稿状态的付款单可以确认，当前状态: {payment.status}",
            "/payments/{id}/confirm",
            tenant_id,
        )
    from apps.kuaizhizao.finance.services.finance_voucher_posting_service import FinanceVoucherPostingService
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        payment = await FinanceVoucherPostingService().post_payment(
            tenant_id,
            id,
            operator=current_user,
        )
    except NotFoundError as exc:
        raise _http_exception_with_trace(404, str(exc), "/payments/{id}/confirm", tenant_id) from exc
    except ValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), "/payments/{id}/confirm", tenant_id) from exc
    return _serialize(payment)


@router.post("/{id}/repair-settlement", response_model=PaymentVoucherResponse)
async def repair_payment_settlement(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:audit")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """已确认付款单按创建时加载的应付/付款申请补核销（无需再选手工匹配）。"""
    await _get_or_404(tenant_id, id)
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        await payment_pull_service.repair_confirmed_payment_settlement(
            tenant_id,
            payment_id=id,
            operator_id=current_user.id,
        )
    except NotFoundError as exc:
        raise _http_exception_with_trace(404, str(exc), "/payments/{id}/repair-settlement", tenant_id) from exc
    except ValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), "/payments/{id}/repair-settlement", tenant_id) from exc
    payment = await _get_or_404(tenant_id, id)
    return await _serialize_detail(tenant_id, current_user.id, payment)


@router.post("/{id}/cancel", response_model=PaymentVoucherResponse)
async def cancel_payment(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:revoke")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """作废付款单（已确认须冲回核销与银行流水）"""
    from apps.kuaizhizao.finance.services.finance_voucher_correction import (
        assert_voucher_correction_allowed,
        apply_confirmed_voucher_unpost,
    )
    from infra.exceptions.exceptions import ValidationError

    payment = await _get_or_404(tenant_id, id)
    try:
        assert_voucher_correction_allowed(payment, action="cancel")
        if str(payment.status or "") == "Confirmed":
            await apply_confirmed_voucher_unpost(
                tenant_id,
                voucher_type="payment",
                voucher_id=id,
                operator_id=current_user.id,
            )
    except (BusinessLogicError, ValidationError) as exc:
        raise _http_exception_with_trace(400, str(exc), "/payments/{id}/cancel", tenant_id) from exc
    payload = {"status": "Cancelled"}
    apply_update_audit(payload, current_user)
    await Payment.filter(id=id).update(**payload)
    return _serialize(await _get_or_404(tenant_id, id))


@router.post("/{id}/unconfirm", response_model=PaymentVoucherResponse)
async def unconfirm_payment(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:revoke")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """撤回确认：已确认 → 草稿（冲回核销与银行流水），便于修改后重新确认。"""
    from apps.kuaizhizao.finance.services.finance_voucher_correction import (
        assert_voucher_correction_allowed,
        apply_confirmed_voucher_unpost,
    )
    from infra.exceptions.exceptions import ValidationError

    payment = await _get_or_404(tenant_id, id)
    try:
        assert_voucher_correction_allowed(payment, action="unconfirm")
        await apply_confirmed_voucher_unpost(
            tenant_id,
            voucher_type="payment",
            voucher_id=id,
            operator_id=current_user.id,
        )
    except (BusinessLogicError, ValidationError) as exc:
        raise _http_exception_with_trace(400, str(exc), "/payments/{id}/unconfirm", tenant_id) from exc
    payload = {"status": "Draft", "review_status": "草稿"}
    apply_update_audit(payload, current_user)
    await Payment.filter(id=id).update(**payload)
    return _serialize(await _get_or_404(tenant_id, id))


@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_payment(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:delete")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant)
):
    """删除付款单（草稿/已作废/已确认无退款；已确认须冲回核销与银行流水）"""
    from apps.kuaizhizao.finance.services.finance_voucher_correction import (
        assert_voucher_correction_allowed,
        apply_confirmed_voucher_unpost,
    )
    from infra.exceptions.exceptions import ValidationError

    payment = await _get_or_404(tenant_id, id)
    try:
        assert_voucher_correction_allowed(payment, action="delete")
        if str(payment.status or "") == "Draft":
            from apps.kuaizhizao.finance.services.payment_audit_service import (
                assert_payment_review_editable,
            )

            assert_payment_review_editable(payment)
        if str(payment.status or "") == "Confirmed":
            await apply_confirmed_voucher_unpost(
                tenant_id,
                voucher_type="payment",
                voucher_id=id,
                operator_id=current_user.id,
            )
    except (BusinessLogicError, ValidationError) as exc:
        raise _http_exception_with_trace(400, str(exc), "/payments/{id}", tenant_id) from exc
    from apps.kuaizhizao.models.document_relation import DocumentRelation

    await DocumentRelation.filter(
        tenant_id=tenant_id,
        target_type="payment",
        target_id=id,
    ).delete()
    await DocumentRelation.filter(
        tenant_id=tenant_id,
        source_type="payment",
        source_id=id,
    ).delete()
    await Payment.filter(tenant_id=tenant_id, id=id).delete()


@router.get("/{payment_id}/print", summary="Print payment voucher")
async def print_payment(
    payment_id: int = Path(..., ge=1),
    template_code: Optional[str] = Query(None, description="打印模板代码"),
    template_uuid: Optional[str] = Query(None, description="打印模板UUID"),
    output_format: str = Query("html", description="输出格式"),
    response_format: str = Query("json", description="响应格式"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:payment:print")),
):
    """打印付款单"""
    import base64

    from apps.kuaizhizao.services.print_service import DocumentPrintService
    from fastapi.responses import HTMLResponse, JSONResponse, Response

    route = f"/payments/{payment_id}/print"
    try:
        result = await DocumentPrintService().print_document(
            tenant_id=tenant_id,
            document_type="finance_payment",
            document_id=payment_id,
            template_code=template_code,
            template_uuid=template_uuid,
            output_format=output_format,
        )
    except NotFoundError as exc:
        raise _http_exception_with_trace(404, str(exc), route, tenant_id) from exc
    except ValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), route, tenant_id) from exc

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
                "Content-Disposition": f'inline; filename="payment-{payment_id}.pdf"',
            },
        )
    if response_format == "html":
        return HTMLResponse(content=result.get("content", ""), status_code=200)
    return JSONResponse(content=result, status_code=200)
