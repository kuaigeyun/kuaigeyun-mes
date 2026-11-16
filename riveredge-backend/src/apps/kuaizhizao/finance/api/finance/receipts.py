"""
收款单管理 API 路由
"""

import uuid
from decimal import Decimal
from typing import Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status, Query, Path
from datetime import date, datetime
from loguru import logger

from apps.common.audit_actor import apply_create_audit, apply_update_audit
from apps.kuaizhizao.finance.schemas.finance import (
    ReceiptVoucherCreate, ReceiptVoucherUpdate,
    ReceiptVoucherResponse, ReceiptVoucherListResponse,
)
from apps.kuaizhizao.finance.models.receipt import Receipt
from apps.kuaizhizao.finance.services.receipt_pull_service import ReceiptPullService
from core.api.deps.access import require_permission_codes
from core.api.deps.deps import get_current_tenant
from core.services.authorization.permission_policy_service import PermissionPolicyService
from infra.api.deps.deps import get_current_user
from infra.models.user import User
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError

router = APIRouter(prefix="/receipts", tags=["App - Kuaizhizao Finance - Finance"])
receipt_pull_service = ReceiptPullService()


def _http_exception_with_trace(
    status_code: int,
    message: str,
    route: str,
    tenant_id: Optional[int] = None,
) -> HTTPException:
    trace_id = uuid.uuid4().hex
    logger.warning(
        "kuaicaiwu_receipts_api_error trace_id={} tenant_id={} route={} status_code={} message={}",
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


async def _get_or_404(tenant_id: int, receipt_id: int, route: str = "/receipts/{id}") -> Receipt:
    obj = await Receipt.get_or_none(tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True)
    if not obj:
        raise _http_exception_with_trace(404, f"收款单不存在: {receipt_id}", route, tenant_id)
    return obj


async def _serialize(tenant_id: int, user_id: int, obj: Receipt) -> ReceiptVoucherResponse:
    payload = ReceiptVoucherResponse.model_validate(obj).model_dump()
    masked = await PermissionPolicyService.apply_field_masks_to_dict(
        tenant_id=tenant_id,
        user_id=user_id,
        resource="kuaicaiwu:receipt",
        payload=payload,
    )
    return ReceiptVoucherResponse.model_validate(masked)


async def _serialize_detail(tenant_id: int, user_id: int, obj: Receipt) -> ReceiptVoucherResponse:
    from apps.kuaizhizao.finance.services.finance_voucher_enrichment import enrich_voucher_detail

    base = await _serialize(tenant_id, user_id, obj)
    enriched = await enrich_voucher_detail(tenant_id, base.model_dump(), kind="receipt")
    pull_lines = await receipt_pull_service.list_pull_lines_for_receipt(
        tenant_id, int(obj.id)
    )
    if pull_lines:
        enriched["pull_lines"] = pull_lines
    detailed = ReceiptVoucherResponse.model_validate(enriched)
    audited = await _attach_audit(tenant_id, user_id, [detailed])
    return audited[0]


async def _attach_audit(
    tenant_id: int,
    user_id: int,
    items: list[ReceiptVoucherResponse],
) -> list[ReceiptVoucherResponse]:
    if not items:
        return items
    from core.services.approval.audit_record_enricher import enrich_items

    payloads = [item.model_dump() for item in items]
    enriched = await enrich_items(tenant_id, "receipt", payloads, viewer_id=user_id)
    return [ReceiptVoucherResponse.model_validate(row) for row in enriched]


@router.post("", response_model=ReceiptVoucherResponse, status_code=status.HTTP_201_CREATED)
async def create_receipt(
    data: ReceiptVoucherCreate,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:create")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant)
):
    """创建收款单"""
    try:
        from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService
        from infra.exceptions.exceptions import ValidationError as FinanceValidationError

        try:
            await BankAccountService().validate_voucher_account(
                tenant_id,
                payment_method=data.payment_method,
                bank_account_id=data.bank_account_id,
            )
        except FinanceValidationError as exc:
            raise _http_exception_with_trace(400, str(exc), "/receipts", tenant_id) from exc

        has_pull_lines = bool(data.pull_lines)
        has_legacy_pull = bool(data.source_type and (data.source_id or data.source_ids))
        if has_pull_lines and has_legacy_pull:
            raise _http_exception_with_trace(
                400,
                "加载明细与 source_type/source_id 不可同时提交",
                "/receipts",
                tenant_id,
            )

        pull_preview: Optional[Dict[str, Any]] = None
        pull_source_type = str(data.source_type or "").strip()
        pull_source_ids: list[int] = []
        if has_pull_lines:
            pull_preview = await receipt_pull_service.validate_pull_lines_for_create(
                tenant_id,
                pull_lines=data.pull_lines or [],
                total_amount=Decimal(data.total_amount),
                settlement_type=data.settlement_type,
                operator_id=current_user.id,
            )
        if data.source_ids:
            pull_source_ids = [int(x) for x in data.source_ids if x]
        elif data.source_id:
            pull_source_ids = [int(data.source_id)]
        if not has_pull_lines and pull_source_type and pull_source_ids:
            pull_preview = await receipt_pull_service.assert_pull_create_allowed(
                tenant_id=tenant_id,
                source_type=pull_source_type,
                source_id=int(pull_source_ids[0]),
                total_amount=Decimal(data.total_amount),
                pull_source_ids=pull_source_ids,
                operator_id=current_user.id,
            )

        from apps.kuaizhizao.finance.services.finance_voucher_codes import allocate_receipt_code

        code = await allocate_receipt_code(tenant_id)
        customer_id = data.customer_id
        customer_name = data.customer_name
        if pull_preview:
            customer_id = int(pull_preview.get("customer_id") or customer_id)
            customer_name = str(pull_preview.get("customer_name") or customer_name or "")

        receipt_payload = {
            "tenant_id": tenant_id,
            "receipt_code": code,
            "customer_id": customer_id,
            "customer_name": customer_name,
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
            "settlement_type": data.settlement_type or "normal",
            "status": "Draft",
            "review_status": "草稿",
            "notes": data.notes,
            "attachments": data.attachments,
        }
        apply_create_audit(receipt_payload, current_user)
        receipt = await Receipt.create(**receipt_payload)
        if has_pull_lines and data.pull_lines:
            await receipt_pull_service.persist_pull_lines(
                tenant_id,
                receipt_id=int(receipt.id),
                receipt_code=str(receipt.receipt_code),
                pull_lines=data.pull_lines,
                created_by=current_user.id,
            )
        elif pull_preview and pull_source_type and pull_source_ids:
            code_by_source: Dict[int, str] = {}
            for item in pull_preview.get("items") or []:
                iid = int(item.get("item_id") or 0)
                if iid > 0:
                    code_by_source[iid] = str(item.get("source_code") or iid)
            for sid in pull_source_ids:
                await receipt_pull_service.create_pull_relation(
                    tenant_id=tenant_id,
                    source_type=pull_source_type,
                    source_id=int(sid),
                    source_code=code_by_source.get(
                        int(sid), str(pull_preview.get("source_code") or "")
                    ),
                    receipt_id=int(receipt.id),
                    receipt_code=str(receipt.receipt_code),
                    created_by=current_user.id,
                )
        return await _serialize_detail(tenant_id, current_user.id, receipt)
    except BusinessLogicError as e:
        raise _http_exception_with_trace(422, str(e), "/receipts", tenant_id) from e


@router.get("", response_model=ReceiptVoucherListResponse)
async def list_receipts(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=200),
    status: Optional[str] = None,
    customer_id: Optional[int] = None,
    unsettled_only: bool = Query(False, description="仅返回有余额的收款单（unsettled_amount > 0）"),
    settlement_type: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    keyword: Optional[str] = Query(None),
    receipt_code: Optional[str] = Query(None),
    customer_name: Optional[str] = Query(None),
    created_start_date: Optional[str] = Query(None),
    created_end_date: Optional[str] = Query(None),
    updated_start_date: Optional[str] = Query(None),
    updated_end_date: Optional[str] = Query(None),
    sort_field: Optional[str] = Query(None),
    sort_order: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    """获取收款单列表"""
    from apps.kuaizhizao.finance.services.finance_list_core import apply_finance_voucher_list_filters

    query = Receipt.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    if settlement_type:
        query = query.filter(settlement_type=settlement_type)
    else:
        query = query.exclude(settlement_type="refund")
    if status:
        query = query.filter(status=status)
    if unsettled_only:
        query = query.filter(unsettled_amount__gt=0).exclude(status="Cancelled")
    if customer_id:
        query = query.filter(customer_id=customer_id)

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
        created_start_date=created_start_date,
        created_end_date=created_end_date,
        updated_start_date=updated_start_date,
        updated_end_date=updated_end_date,
        sort_field=sort_field,
        sort_order=sort_order,
        default_sort_col="receipt_date",
    )

    total = await query.count()
    items = await query.order_by(order_expr, "-id").offset(skip).limit(limit).all()
    serialized = [await _serialize(tenant_id, current_user.id, r) for r in items]
    serialized = await _attach_audit(tenant_id, current_user.id, serialized)
    return ReceiptVoucherListResponse(
        items=serialized,
        total=total, skip=skip, limit=limit
    )


@router.get(
    "/pull-candidates/sales-orders",
    summary="List sales order prepayment pull candidates for receipt",
)
async def list_receipt_sales_order_prepayment_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    customer_id: Optional[int] = Query(None, description="客户 ID（必选，与收款单表头一致）"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await receipt_pull_service.list_sales_order_prepayment_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        customer_id=customer_id,
    )


@router.get(
    "/pull-candidates/receivables",
    summary="List receivable pull candidates for receipt",
)
async def list_receipt_receivable_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await receipt_pull_service.list_receivable_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
    )


@router.get(
    "/from-receivable/{receivable_id}/pull-preview",
    summary="Preview pull receipt from receivable",
)
async def preview_pull_receipt_from_receivable(
    receivable_id: int = Path(..., description="应收单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    return await receipt_pull_service.preview_pull_from_receivable(
        tenant_id=tenant_id,
        receivable_id=receivable_id,
        operator_id=current_user.id,
    )


@router.get(
    "/from-receivables/pull-preview",
    summary="Preview merge pull receipt from receivables",
)
async def preview_pull_receipt_from_receivables(
    receivable_ids: str = Query(..., description="应收单ID，逗号分隔"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    parsed: list[int] = []
    for part in str(receivable_ids or "").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            parsed.append(int(part))
        except ValueError as exc:
            raise _http_exception_with_trace(
                422,
                f"无效的应收单ID: {part}",
                "/receipts/from-receivables/pull-preview",
                tenant_id,
            ) from exc
    try:
        return await receipt_pull_service.preview_pull_from_receivables(
            tenant_id=tenant_id,
            receivable_ids=parsed,
            operator_id=current_user.id,
        )
    except (NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/receipts/from-receivables/pull-preview", tenant_id
        ) from exc


@router.get(
    "/from-sales-order/{sales_order_id}/pull-preview",
    summary="Preview pull prepayment receipt lines from sales order",
)
async def preview_pull_receipt_from_sales_order(
    sales_order_id: int = Path(..., description="销售订单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    try:
        return await receipt_pull_service.preview_pull_from_sales_order(
            tenant_id=tenant_id,
            sales_order_id=sales_order_id,
        )
    except NotFoundError as e:
        raise _http_exception_with_trace(
            404,
            str(e),
            f"/receipts/from-sales-order/{sales_order_id}/pull-preview",
            tenant_id,
        ) from e


@router.get("/{id}", response_model=ReceiptVoucherResponse)
async def get_receipt(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:read")),
    tenant_id: int = Depends(get_current_tenant),
    current_user: User = Depends(get_current_user),
):
    """获取收款单详情"""
    receipt = await _get_or_404(tenant_id, id)
    return await _serialize_detail(tenant_id, current_user.id, receipt)


@router.put("/{id}", response_model=ReceiptVoucherResponse)
async def update_receipt(
    id: int,
    data: ReceiptVoucherUpdate,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:update")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """更新收款单（仅草稿；已确认请先撤回确认）"""
    from apps.kuaizhizao.finance.services.finance_voucher_correction import assert_voucher_correction_allowed
    from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService
    from infra.exceptions.exceptions import ValidationError as FinanceValidationError

    receipt = await _get_or_404(tenant_id, id)
    try:
        assert_voucher_correction_allowed(receipt, action="update")
        from apps.kuaizhizao.finance.services.receipt_audit_service import (
            assert_receipt_review_editable,
        )

        assert_receipt_review_editable(receipt)
    except BusinessLogicError as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipts/{id}", tenant_id) from exc
    update_data = data.model_dump(exclude_unset=True)
    pull_lines = update_data.pop("pull_lines", None)
    method = update_data.get("payment_method", receipt.payment_method)
    account_id = update_data.get("bank_account_id", receipt.bank_account_id)
    try:
        await BankAccountService().validate_voucher_account(
            tenant_id, payment_method=method, bank_account_id=account_id
        )
    except FinanceValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipts/{id}", tenant_id) from exc
    if pull_lines is not None:
        effective_total = Decimal(
            str(update_data.get("total_amount", receipt.total_amount) or 0)
        )
        effective_settlement = str(
            update_data.get("settlement_type", receipt.settlement_type) or "normal"
        )
        if pull_lines:
            try:
                await receipt_pull_service.replace_receipt_pull_lines(
                    tenant_id,
                    receipt_id=int(receipt.id),
                    receipt_code=str(receipt.receipt_code),
                    pull_lines=pull_lines,
                    total_amount=effective_total,
                    operator_id=current_user.id,
                    settlement_type=effective_settlement,
                )
            except BusinessLogicError as exc:
                raise _http_exception_with_trace(422, str(exc), "/receipts/{id}", tenant_id) from exc
        else:
            await receipt_pull_service.clear_receipt_pull_sources(tenant_id, int(receipt.id))
    if "total_amount" in update_data:
        total = update_data["total_amount"]
        update_data["settled_amount"] = 0
        update_data["unsettled_amount"] = total
    apply_update_audit(update_data, current_user)
    await Receipt.filter(id=id).update(**update_data)
    return await _serialize_detail(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/confirm", response_model=ReceiptVoucherResponse)
async def confirm_receipt(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:audit")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """确认收款单（过账：核销往来 + 记入资金流水）。"""
    receipt = await _get_or_404(tenant_id, id)
    if receipt.status not in ("Draft", "Confirmed"):
        raise _http_exception_with_trace(
            400,
            f"只有草稿状态的收款单可以确认，当前状态: {receipt.status}",
            "/receipts/{id}/confirm",
            tenant_id,
        )
    from apps.kuaizhizao.finance.services.finance_voucher_posting_service import FinanceVoucherPostingService
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        receipt = await FinanceVoucherPostingService().post_receipt(
            tenant_id,
            id,
            operator=current_user,
        )
    except NotFoundError as exc:
        raise _http_exception_with_trace(404, str(exc), "/receipts/{id}/confirm", tenant_id) from exc
    except ValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipts/{id}/confirm", tenant_id) from exc
    return await _serialize(tenant_id, current_user.id, receipt)


@router.post("/{id}/repair-settlement", response_model=ReceiptVoucherResponse)
async def repair_receipt_settlement(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:audit")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """已确认收款单按创建时关联的应收补核销（无需再选手工匹配）。"""
    await _get_or_404(tenant_id, id)
    from infra.exceptions.exceptions import NotFoundError, ValidationError

    try:
        await receipt_pull_service.repair_confirmed_receipt_settlement(
            tenant_id,
            receipt_id=id,
            operator_id=current_user.id,
        )
    except NotFoundError as exc:
        raise _http_exception_with_trace(404, str(exc), "/receipts/{id}/repair-settlement", tenant_id) from exc
    except ValidationError as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipts/{id}/repair-settlement", tenant_id) from exc
    receipt = await _get_or_404(tenant_id, id)
    return await _serialize(tenant_id, current_user.id, receipt)


@router.post("/{id}/cancel", response_model=ReceiptVoucherResponse)
async def cancel_receipt(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:revoke")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """作废收款单（已确认须冲回核销与银行流水）"""
    from apps.kuaizhizao.finance.services.finance_voucher_correction import (
        assert_voucher_correction_allowed,
        apply_confirmed_voucher_unpost,
    )
    from infra.exceptions.exceptions import ValidationError

    receipt = await _get_or_404(tenant_id, id)
    try:
        assert_voucher_correction_allowed(receipt, action="cancel")
        if str(receipt.status or "") == "Confirmed":
            await apply_confirmed_voucher_unpost(
                tenant_id,
                voucher_type="receipt",
                voucher_id=id,
                operator_id=current_user.id,
            )
    except (BusinessLogicError, ValidationError) as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipts/{id}/cancel", tenant_id) from exc
    payload = {"status": "Cancelled"}
    apply_update_audit(payload, current_user)
    await Receipt.filter(id=id).update(**payload)
    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.post("/{id}/unconfirm", response_model=ReceiptVoucherResponse)
async def unconfirm_receipt(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:revoke")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """撤回确认：已确认 → 草稿（冲回核销与银行流水），便于修改后重新确认。"""
    from apps.kuaizhizao.finance.services.finance_voucher_correction import (
        assert_voucher_correction_allowed,
        apply_confirmed_voucher_unpost,
    )
    from infra.exceptions.exceptions import ValidationError

    receipt = await _get_or_404(tenant_id, id)
    try:
        assert_voucher_correction_allowed(receipt, action="unconfirm")
        await apply_confirmed_voucher_unpost(
            tenant_id,
            voucher_type="receipt",
            voucher_id=id,
            operator_id=current_user.id,
        )
    except (BusinessLogicError, ValidationError) as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipts/{id}/unconfirm", tenant_id) from exc
    payload = {"status": "Draft", "review_status": "草稿"}
    apply_update_audit(payload, current_user)
    await Receipt.filter(id=id).update(**payload)
    return await _serialize(tenant_id, current_user.id, await _get_or_404(tenant_id, id))


@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_receipt(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:receipt:delete")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant)
):
    """删除收款单（草稿/已作废/已确认无退款；已确认须冲回核销与银行流水）"""
    from apps.kuaizhizao.finance.services.finance_voucher_correction import (
        assert_voucher_correction_allowed,
        apply_confirmed_voucher_unpost,
    )
    from infra.exceptions.exceptions import ValidationError

    receipt = await _get_or_404(tenant_id, id)
    try:
        assert_voucher_correction_allowed(receipt, action="delete")
        if str(receipt.status or "") == "Draft":
            from apps.kuaizhizao.finance.services.receipt_audit_service import (
                assert_receipt_review_editable,
            )

            assert_receipt_review_editable(receipt)
        if str(receipt.status or "") == "Confirmed":
            await apply_confirmed_voucher_unpost(
                tenant_id,
                voucher_type="receipt",
                voucher_id=id,
                operator_id=current_user.id,
            )
    except (BusinessLogicError, ValidationError) as exc:
        raise _http_exception_with_trace(400, str(exc), "/receipts/{id}", tenant_id) from exc
    await Receipt.filter(id=id).delete()
