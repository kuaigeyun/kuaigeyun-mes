"""
采购发票 API 路由
"""

import uuid
from datetime import date
from decimal import Decimal
from typing import Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status, Query, Path, Request
from loguru import logger

from tortoise.transactions import in_transaction

from apps.kuaizhizao.finance.schemas.finance import (
    PurchaseInvoiceCreate,
    PurchaseInvoiceUpdate,
    PurchaseInvoiceResponse,
    PurchaseInvoiceDetailResponse,
    PurchaseInvoiceListResponse,
)
from apps.kuaizhizao.finance.services.finance_service import PurchaseInvoiceService
from apps.kuaizhizao.finance.services.finance_tax import resolve_invoice_amounts_for_create
from apps.kuaizhizao.finance.services.invoice_concurrent_settlement import (
    create_concurrent_payment_for_payable,
)
from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import PurchaseInvoicePullService
from apps.kuaizhizao.finance.services.purchase_invoice_amounts import (
    purchase_invoice_occupancy_amount,
)
from apps.kuaizhizao.api.pull_query_params import PullQueryDateFrom, PullQueryDateTo
from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice
from core.api.deps.access import AuthContext, ensure_permission_codes, require_permission_codes
from core.api.deps.deps import get_current_tenant
from apps.kuaizhizao.finance.services.partner_statement_invoice_pull import (
    parse_partner_statement_id_csv,
)
from core.utils.timezone_utils import today_site_str
from infra.api.deps.deps import get_current_user
from infra.models.user import User
from infra.exceptions.exceptions import NotFoundError, ValidationError, BusinessLogicError
from core.services.authorization.permission_policy_service import PermissionPolicyService
from apps.kuaizhizao.utils.document_field_mask import KUAICAIWU_PURCHASE_INVOICE_RESOURCE

router = APIRouter(prefix="/purchase-invoices", tags=["App - Kuaizhizao Finance - Finance"])

invoice_service = PurchaseInvoiceService()
purchase_invoice_pull_service = PurchaseInvoicePullService()


def _http_exception_with_trace(
    status_code: int,
    message: str,
    route: str,
    tenant_id: Optional[int] = None,
) -> HTTPException:
    trace_id = uuid.uuid4().hex
    logger.warning(
        "kuaicaiwu_purchase_invoices_api_error trace_id={} tenant_id={} route={} status_code={} message={}",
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


@router.post("", response_model=PurchaseInvoiceResponse, status_code=status.HTTP_201_CREATED)
async def create_purchase_invoice(
    data: PurchaseInvoiceCreate,
    request: Request,
    auth: AuthContext = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:create")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant)
):
    try:
        from apps.kuaizhizao.finance.services.finance_tax import resolve_invoice_amounts_for_create

        _, _, total_for_gate = resolve_invoice_amounts_for_create(
            Decimal(str(data.invoice_amount)),
            Decimal(str(data.tax_rate)),
            Decimal(str(data.total_amount)) if data.total_amount is not None else None,
        )
        discount_for_gate = Decimal(str(data.discount_amount or 0))
        occupancy_for_gate = total_for_gate + discount_for_gate
        if total_for_gate <= 0:
            raise BusinessLogicError("价税合计须大于 0")
        if bool(data.adjust_payable):
            if str(data.source_type or "").strip() != "payable":
                raise BusinessLogicError("仅应付单收票可勾选调整应付")
            if discount_for_gate == 0:
                raise BusinessLogicError("无优惠金额时无需调整应付")
        concurrent = data.concurrent_settlement
        want_payment = bool(concurrent and concurrent.enabled)
        settle_amount = Decimal("0")
        if want_payment:
            if str(data.source_type or "").strip() != "payable" or not data.source_id:
                raise BusinessLogicError("仅从应付单开票时可同时付款")
            await ensure_permission_codes(
                auth, tenant_id, request, ["kuaicaiwu:payment:create"]
            )
            if not concurrent.payment_method or concurrent.voucher_date is None:
                raise BusinessLogicError("同时付款须填写付款方式与付款日期")
            settle_amount = Decimal(str(concurrent.total_amount or total_for_gate))
            if settle_amount <= 0:
                raise BusinessLogicError("同时付款金额须大于 0")

        from apps.kuaizhizao.finance.config.finance_settlement_contract import SETTLEMENT_MODE_DETAIL
        from apps.kuaizhizao.finance.services.invoice_settlement_policy import (
            assert_invoice_settlement_mode_allowed,
        )

        settlement_mode = await assert_invoice_settlement_mode_allowed(
            tenant_id, data.settlement_mode
        )

        pull_preview: Optional[Dict[str, Any]] = None
        pull_source_ids: list[int] = []
        if data.source_ids:
            pull_source_ids = [int(x) for x in data.source_ids if x]
        elif data.source_id:
            pull_source_ids = [int(data.source_id)]
        if data.source_type and pull_source_ids:
            if (
                want_payment
                and str(data.source_type or "").strip() == "payable"
                and len(pull_source_ids) > 1
            ):
                raise BusinessLogicError("多应付合并开票不支持同时付款，请先开票再付款")
            pull_preview = await purchase_invoice_pull_service.assert_pull_create_allowed(
                tenant_id=tenant_id,
                source_type=str(data.source_type).strip(),
                source_id=int(pull_source_ids[0]),
                total_amount=occupancy_for_gate,
                pull_receipt_lines=data.pull_receipt_lines,
                source_ids=pull_source_ids,
                partner_statement_ids=data.partner_statement_ids,
            )
            if pull_preview:
                po_id = pull_preview.get("purchase_order_id")
                po_code = pull_preview.get("purchase_order_code")
                if po_id and not data.purchase_order_id:
                    data = data.model_copy(
                        update={
                            "purchase_order_id": int(po_id),
                            "purchase_order_code": str(po_code or data.purchase_order_code or "") or None,
                            "supplier_id": int(pull_preview.get("supplier_id") or data.supplier_id),
                            "supplier_name": str(
                                pull_preview.get("supplier_name") or data.supplier_name or ""
                            ),
                        }
                    )
                elif not po_id and not data.purchase_order_id:
                    # 无采购订单来源（委外/手工应付等）：显式置空，避免客户端脏值
                    data = data.model_copy(
                        update={
                            "purchase_order_id": None,
                            "purchase_order_code": None,
                        }
                    )
                if str(data.source_type or "").strip() == "payable":
                    payable_id = pull_preview.get("payable_id")
                    payable_code = pull_preview.get("payable_code")
                    if payable_id:
                        data = data.model_copy(
                            update={
                                "payable_id": int(payable_id),
                                "payable_code": str(payable_code or data.payable_code or ""),
                                "supplier_id": int(pull_preview.get("supplier_id") or data.supplier_id),
                                "supplier_name": str(
                                    pull_preview.get("supplier_name") or data.supplier_name or ""
                                ),
                            }
                        )

        invoice_id: Optional[int] = None
        allocated_code = await invoice_service.generate_code(
            tenant_id, "PURCHASE_INVOICE_CODE", prefix=f"PI{today_site_str()}"
        )
        async with in_transaction():
            invoice = await invoice_service.create_purchase_invoice(
                tenant_id,
                data,
                current_user.id,
                skip_legacy_amount_gate=bool(pull_preview),
                submit_review=False,
                invoice_code=allocated_code,
            )
            invoice_id = int(invoice.id)
            occupancy_amt = purchase_invoice_occupancy_amount(invoice)
            if settlement_mode == SETTLEMENT_MODE_DETAIL:
                from apps.kuaizhizao.finance.services.purchase_invoice_detail_occupancy import (
                    rebuild_detail_purchase_invoice_occupancy,
                )

                await rebuild_detail_purchase_invoice_occupancy(
                    tenant_id,
                    invoice_id,
                    created_by=current_user.id,
                )
            elif pull_preview and data.source_type and pull_source_ids:
                code_by_source: dict[int, str] = {}
                for item in pull_preview.get("items") or []:
                    iid = int(item.get("item_id") or 0)
                    if iid > 0:
                        code_by_source[iid] = str(item.get("source_code") or iid)
                allocated_by_source: dict[int, Decimal] = {}
                if len(pull_source_ids) > 1:
                    allocated_by_source = (
                        purchase_invoice_pull_service._fifo_allocate_amount_by_preview_items(
                            pull_source_ids,
                            pull_preview.get("items") or [],
                            occupancy_amt,
                        )
                    )
                outsource_ids = {
                    int(x)
                    for x in (pull_preview.get("outsource_order_receipt_ids") or [])
                    if int(x) > 0
                }
                receipt_only_ids = [
                    int(sid)
                    for sid in pull_source_ids
                    if int(sid) not in outsource_ids
                ]
                for sid in pull_source_ids:
                    rel_type = (
                        "outsource_order_receipt"
                        if int(sid) in outsource_ids
                        else str(data.source_type).strip()
                    )
                    await purchase_invoice_pull_service.create_pull_relation(
                        tenant_id=tenant_id,
                        source_type=rel_type,
                        source_id=int(sid),
                        source_code=code_by_source.get(int(sid), str(pull_preview.get("source_code") or "")),
                        invoice_id=invoice_id,
                        invoice_code=str(invoice.invoice_code),
                        created_by=current_user.id,
                        allocated_amount=(
                            allocated_by_source.get(int(sid))
                            if allocated_by_source
                            else None
                        ),
                    )
                if str(data.source_type).strip() == "purchase_order":
                    from apps.kuaizhizao.finance.services.purchase_order_finance_lifecycle import (
                        link_purchase_invoice_to_order_receipt_payables,
                    )

                    for sid in pull_source_ids:
                        await link_purchase_invoice_to_order_receipt_payables(
                            tenant_id,
                            purchase_order_id=int(sid),
                            invoice_id=invoice_id,
                            invoice_code=str(invoice.invoice_code),
                            created_by=current_user.id,
                        )
                if str(data.source_type).strip() == "purchase_receipt" and receipt_only_ids:
                    await purchase_invoice_pull_service.record_multi_receipt_invoice_occupancy(
                        tenant_id,
                        receipt_only_ids,
                        int(invoice_id),
                        occupancy_amt,
                        pull_receipt_lines=data.pull_receipt_lines,
                        created_by=current_user.id,
                        skip_receipt_occupancy=(settlement_mode == SETTLEMENT_MODE_DETAIL),
                    )
            if pull_preview and str(data.source_type or "").strip() == "payable" and pull_source_ids:
                await purchase_invoice_pull_service.record_multi_payable_invoice_side_effects(
                    tenant_id,
                    pull_source_ids,
                    int(invoice_id),
                    occupancy_amt,
                    pull_receipt_lines=data.pull_receipt_lines,
                    invoice_number=data.invoice_number,
                    created_by=current_user.id,
                    skip_receipt_occupancy=(settlement_mode == SETTLEMENT_MODE_DETAIL),
                )
                if want_payment and concurrent:
                    await create_concurrent_payment_for_payable(
                        tenant_id=tenant_id,
                        payable_id=int(data.payable_id),
                        total_amount=settle_amount,
                        payment_method=str(concurrent.payment_method),
                        bank_account_id=concurrent.bank_account_id,
                        bank_account=concurrent.bank_account,
                        payment_date=concurrent.voucher_date,
                        notes=concurrent.notes
                        or f"进项发票 {invoice.invoice_code} 开票同时付款",
                        current_user=current_user,
                    )
        # 审核/审批通知不得放在写库事务内：create_task 会与连接行锁互相等待，网关 504。
        # 采购发票页面创建只落草稿；按票立账的应付在发票审核通过后生成并送审。
        return await invoice_service.get_purchase_invoice_by_id(tenant_id, int(invoice_id))
    except ValidationError as e:
        raise _http_exception_with_trace(422, str(e), "/purchase-invoices", tenant_id) from e
    except BusinessLogicError as e:
        raise _http_exception_with_trace(422, str(e), "/purchase-invoices", tenant_id) from e


@router.get("", response_model=PurchaseInvoiceListResponse)
async def list_purchase_invoices(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1),
    status: Optional[str] = None,
    supplier_id: Optional[int] = None,
    purchase_order_id: Optional[int] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    keyword: Optional[str] = Query(None),
    invoice_code: Optional[str] = Query(None),
    supplier_name: Optional[str] = Query(None),
    invoice_number: Optional[str] = Query(None),
    review_status: Optional[str] = None,
    verification_status: Optional[str] = Query(None),
    tax_period: Optional[str] = Query(None),
    settlement_mode: Optional[str] = Query(None, description="summary|detail"),
    created_start_date: Optional[str] = Query(None),
    created_end_date: Optional[str] = Query(None),
    updated_start_date: Optional[str] = Query(None),
    updated_end_date: Optional[str] = Query(None),
    sort_field: Optional[str] = Query(None),
    sort_order: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant)
):
    doc_date_start = start_date.isoformat() if start_date else None
    doc_date_end = end_date.isoformat() if end_date else None
    invoices, total = await invoice_service.list_purchase_invoices(
        tenant_id,
        skip,
        limit,
        status=status,
        supplier_id=supplier_id,
        purchase_order_id=purchase_order_id,
        keyword=keyword,
        invoice_code=invoice_code,
        supplier_name=supplier_name,
        invoice_number=invoice_number,
        review_status=review_status,
        settlement_mode=settlement_mode,
        start_date=doc_date_start,
        end_date=doc_date_end,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
        updated_start_date=updated_start_date,
        updated_end_date=updated_end_date,
        sort_field=sort_field,
        sort_order=sort_order,
        verification_status=verification_status,
        tax_period=tax_period,
        viewer_id=current_user.id,
    )
    payloads = [row.model_dump() if hasattr(row, "model_dump") else dict(row) for row in invoices]
    masked_payloads = await PermissionPolicyService.apply_field_masks_to_list(
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource=KUAICAIWU_PURCHASE_INVOICE_RESOURCE,
        payloads=payloads,
    )
    masked_items = [PurchaseInvoiceResponse.model_validate(row) for row in masked_payloads]
    return PurchaseInvoiceListResponse(
        items=masked_items,
        total=total,
        skip=skip,
        limit=limit
    )


@router.get(
    "/pull-preview",
    summary="Preview pull purchase invoice (unified dispatch)",
)
async def preview_pull_purchase_invoice_unified(
    source_type: str = Query(
        ...,
        description="purchase_order|purchase_receipt|payable|outsource_order_receipt",
    ),
    source_ids: str = Query(..., description="源单 ID，逗号分隔"),
    partner_statement_ids: Optional[str] = Query(
        None, description="往来对账单 ID，逗号分隔（入库/委外来自对账时必传）"
    ),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import BusinessLogicError, NotFoundError

    def _parse_csv(raw: Optional[str]) -> list[int]:
        parsed: list[int] = []
        for part in str(raw or "").split(","):
            part = part.strip()
            if not part:
                continue
            parsed.append(int(part))
        return parsed

    ids = _parse_csv(source_ids)
    if not ids:
        raise _http_exception_with_trace(422, "须指定源单", "/purchase-invoices/pull-preview", tenant_id)
    stmt_ids = parse_partner_statement_id_csv(partner_statement_ids) if partner_statement_ids else None
    try:
        return await purchase_invoice_pull_service.preview_pull(
            tenant_id=tenant_id,
            source_type=str(source_type).strip(),
            source_ids=ids,
            partner_statement_ids=stmt_ids,
        )
    except (NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/purchase-invoices/pull-preview", tenant_id
        ) from exc


@router.get(
    "/pull-candidates/purchase-orders",
    summary="List purchase order pull candidates for purchase invoice",
)
async def list_purchase_invoice_purchase_order_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    date_from: PullQueryDateFrom = None,
    date_to: PullQueryDateTo = None,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await purchase_invoice_pull_service.list_purchase_order_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        date_from=date_from,
        date_to=date_to,
    )


@router.get(
    "/pull-candidates/purchase-receipts",
    summary="List purchase receipt pull candidates for purchase invoice",
)
async def list_purchase_invoice_purchase_receipt_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    date_from: PullQueryDateFrom = None,
    date_to: PullQueryDateTo = None,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await purchase_invoice_pull_service.list_purchase_receipt_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        date_from=date_from,
        date_to=date_to,
    )


@router.get(
    "/pull-candidates/purchase-receipt-lines",
    summary="List purchase receipt detail lines for detail purchase invoice pull",
)
async def list_purchase_invoice_purchase_receipt_detail_pull_lines(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    date_from: PullQueryDateFrom = None,
    date_to: PullQueryDateTo = None,
    pullable_only: bool = Query(False, description="仅可加载行（对应取单「可加载」分段）"),
    include_total: bool = Query(True, description="是否全量扫描以统计 total；取单弹窗建议 false"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await purchase_invoice_pull_service.list_purchase_receipt_detail_invoice_pull_lines(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        date_from=date_from,
        date_to=date_to,
        pullable_only=pullable_only,
        include_total=include_total,
    )


@router.get(
    "/from-purchase-order/{order_id}/pull-preview",
    summary="Preview pull purchase invoice from purchase order",
)
async def preview_pull_purchase_invoice_from_purchase_order(
    order_id: int = Path(..., description="采购订单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await purchase_invoice_pull_service.preview_pull_from_purchase_order(
        tenant_id=tenant_id,
        order_id=order_id,
    )


@router.get(
    "/from-purchase-orders/pull-preview",
    summary="Preview merge pull purchase invoice from purchase orders",
)
async def preview_pull_purchase_invoice_from_purchase_orders(
    order_ids: str = Query(..., description="采购订单ID，逗号分隔"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import BusinessLogicError, NotFoundError

    parsed: list[int] = []
    for part in str(order_ids or "").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            parsed.append(int(part))
        except ValueError as exc:
            raise _http_exception_with_trace(
                422,
                f"无效的采购订单ID: {part}",
                "/purchase-invoices/from-purchase-orders/pull-preview",
                tenant_id,
            ) from exc
    try:
        return await purchase_invoice_pull_service.preview_pull_from_purchase_orders(
            tenant_id=tenant_id,
            order_ids=parsed,
        )
    except (NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/purchase-invoices/from-purchase-orders/pull-preview", tenant_id
        ) from exc


@router.get(
    "/from-purchase-receipt/{receipt_id}/pull-preview",
    summary="Preview pull purchase invoice from purchase receipt",
)
async def preview_pull_purchase_invoice_from_purchase_receipt(
    receipt_id: int = Path(..., description="采购入库单ID"),
    partner_statement_ids: Optional[str] = Query(
        None, description="往来对账单ID（逗号分隔），从对账单按发票立账开票时传入"
    ),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await purchase_invoice_pull_service.preview_pull_from_purchase_receipt(
        tenant_id=tenant_id,
        receipt_id=receipt_id,
        partner_statement_ids=parse_partner_statement_id_csv(partner_statement_ids),
    )


@router.get(
    "/from-purchase-receipts/pull-preview",
    summary="Preview merge pull purchase invoice from purchase receipts",
)
async def preview_pull_purchase_invoice_from_purchase_receipts(
    receipt_ids: str = Query(..., description="采购入库单ID，逗号分隔"),
    partner_statement_ids: Optional[str] = Query(
        None, description="往来对账单ID（逗号分隔），从对账单按发票立账开票时传入"
    ),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import BusinessLogicError, NotFoundError

    parsed: list[int] = []
    for part in str(receipt_ids or "").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            parsed.append(int(part))
        except ValueError as exc:
            raise _http_exception_with_trace(
                422,
                f"无效的入库单ID: {part}",
                "/purchase-invoices/from-purchase-receipts/pull-preview",
                tenant_id,
            ) from exc
    try:
        return await purchase_invoice_pull_service.preview_pull_from_purchase_receipts(
            tenant_id=tenant_id,
            receipt_ids=parsed,
            partner_statement_ids=parse_partner_statement_id_csv(partner_statement_ids),
        )
    except (NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/purchase-invoices/from-purchase-receipts/pull-preview", tenant_id
        ) from exc


@router.get(
    "/from-outsource-order-receipt/{batch_id}/pull-preview",
    summary="Preview pull purchase invoice from outsource order receipt batch",
)
async def preview_pull_purchase_invoice_from_outsource_order_receipt(
    batch_id: int = Path(..., description="工序委外收货批次ID"),
    partner_statement_ids: Optional[str] = Query(
        None, description="往来对账单ID（逗号分隔），从对账单按发票立账开票时传入"
    ),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await purchase_invoice_pull_service.preview_pull_from_outsource_order_receipt(
        tenant_id=tenant_id,
        batch_id=batch_id,
        partner_statement_ids=parse_partner_statement_id_csv(partner_statement_ids),
    )


@router.get(
    "/from-outsource-order-receipts/pull-preview",
    summary="Preview merge pull purchase invoice from outsource order receipt batches",
)
async def preview_pull_purchase_invoice_from_outsource_order_receipts(
    outsource_order_receipt_ids: str = Query(
        ..., description="工序委外收货批次ID，逗号分隔"
    ),
    partner_statement_ids: Optional[str] = Query(
        None, description="往来对账单ID（逗号分隔），从对账单按发票立账开票时传入"
    ),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import BusinessLogicError, NotFoundError

    parsed: list[int] = []
    for part in str(outsource_order_receipt_ids or "").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            parsed.append(int(part))
        except ValueError as exc:
            raise _http_exception_with_trace(
                422,
                f"无效的工序委外收货批次ID: {part}",
                "/purchase-invoices/from-outsource-order-receipts/pull-preview",
                tenant_id,
            ) from exc
    try:
        return await purchase_invoice_pull_service.preview_pull_from_outsource_order_receipts(
            tenant_id=tenant_id,
            batch_ids=parsed,
            partner_statement_ids=parse_partner_statement_id_csv(partner_statement_ids),
        )
    except (NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/purchase-invoices/from-outsource-order-receipts/pull-preview", tenant_id
        ) from exc


@router.get(
    "/from-partner-statement-supplier-sources/pull-preview",
    summary="Preview pull purchase invoice from partner statement supplier sources",
)
async def preview_pull_purchase_invoice_from_partner_statement_supplier_sources(
    receipt_ids: Optional[str] = Query(None, description="采购入库单ID，逗号分隔"),
    outsource_order_receipt_ids: Optional[str] = Query(
        None, description="工序委外收货批次ID，逗号分隔"
    ),
    partner_statement_ids: str = Query(..., description="往来对账单ID（逗号分隔）"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import BusinessLogicError, NotFoundError

    def _parse_csv(raw: Optional[str]) -> list[int]:
        parsed_ids: list[int] = []
        for part in str(raw or "").split(","):
            part = part.strip()
            if not part:
                continue
            parsed_ids.append(int(part))
        return parsed_ids

    stmt_ids = parse_partner_statement_id_csv(partner_statement_ids)
    if not stmt_ids:
        raise _http_exception_with_trace(
            422,
            "须指定往来对账单",
            "/purchase-invoices/from-partner-statement-supplier-sources/pull-preview",
            tenant_id,
        )
    try:
        return await purchase_invoice_pull_service.preview_pull_from_partner_statement_supplier_sources(
            tenant_id=tenant_id,
            receipt_ids=_parse_csv(receipt_ids),
            outsource_order_receipt_ids=_parse_csv(outsource_order_receipt_ids),
            partner_statement_ids=stmt_ids,
        )
    except (NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422,
            str(exc),
            "/purchase-invoices/from-partner-statement-supplier-sources/pull-preview",
            tenant_id,
        ) from exc


@router.get(
    "/pull-candidates/payables",
    summary="List payable pull candidates for purchase invoice",
)
async def list_purchase_invoice_payable_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    date_from: PullQueryDateFrom = None,
    date_to: PullQueryDateTo = None,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await purchase_invoice_pull_service.list_payable_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        date_from=date_from,
        date_to=date_to,
    )


@router.get(
    "/pull-candidates/partner-statements",
    summary="List partner statement pull candidates for purchase invoice",
)
async def list_purchase_invoice_partner_statement_pull_candidates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    keyword: Optional[str] = Query(None),
    ids: Optional[str] = Query(None, description="逗号分隔的对账单 id，下推直开预览用"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await purchase_invoice_pull_service.list_partner_statement_pull_candidates(
        tenant_id=tenant_id,
        skip=skip,
        limit=limit,
        keyword=keyword,
        ids=parse_partner_statement_id_csv(ids),
    )


@router.get(
    "/from-payable/{payable_id}/pull-preview",
    summary="Preview pull purchase invoice from payable",
)
async def preview_pull_purchase_invoice_from_payable(
    payable_id: int = Path(..., description="应付单ID"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    return await purchase_invoice_pull_service.preview_pull_from_payable(
        tenant_id=tenant_id,
        payable_id=payable_id,
    )


@router.get(
    "/from-payables/pull-preview",
    summary="Preview merge pull purchase invoice from payables",
)
async def preview_pull_purchase_invoice_from_payables(
    payable_ids: str = Query(..., description="应付单ID，逗号分隔"),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant),
) -> Dict[str, Any]:
    from infra.exceptions.exceptions import BusinessLogicError, NotFoundError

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
                "/purchase-invoices/from-payables/pull-preview",
                tenant_id,
            ) from exc
    try:
        return await purchase_invoice_pull_service.preview_pull_from_payables(
            tenant_id=tenant_id,
            payable_ids=parsed,
        )
    except (NotFoundError, BusinessLogicError) as exc:
        raise _http_exception_with_trace(
            422, str(exc), "/purchase-invoices/from-payables/pull-preview", tenant_id
        ) from exc


@router.get("/{id}", response_model=PurchaseInvoiceDetailResponse)
async def get_purchase_invoice(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:read")),
    tenant_id: int = Depends(get_current_tenant)
):
    try:
        invoice = await invoice_service.get_purchase_invoice_by_id(tenant_id, id)
        return invoice
    except NotFoundError as e:
        raise _http_exception_with_trace(404, str(e), "/purchase-invoices/{id}", tenant_id)


@router.put("/{id}", response_model=PurchaseInvoiceResponse)
async def update_purchase_invoice(
    id: int,
    data: PurchaseInvoiceUpdate,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:update")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """更新采购发票；已审核仅允许补全发票号码与附件。"""
    from apps.common.audit_actor import apply_update_audit
    from apps.kuaizhizao.finance.utils.tax_period import tax_period_from_date

    invoice = await PurchaseInvoice.get_or_none(
        tenant_id=tenant_id, id=id, deleted_at__isnull=True
    )
    if not invoice:
        raise _http_exception_with_trace(404, f"采购发票不存在: {id}", "/purchase-invoices/{id}", tenant_id)

    provided = data.model_dump(exclude_unset=True)
    status_text = str(invoice.status or "").strip()
    if status_text in ("已作废", "已红冲"):
        raise _http_exception_with_trace(
            400, "已作废或已红冲的发票不能修改", "/purchase-invoices/{id}", tenant_id
        )
    if status_text in ("已审核", "已开票"):
        extra = set(provided) - {"invoice_number", "attachments"}
        if extra:
            raise _http_exception_with_trace(
                400,
                "已审核发票仅可补全发票号码与附件",
                "/purchase-invoices/{id}",
                tenant_id,
            )

    update_data: dict = {}
    if data.invoice_number is not None:
        update_data["invoice_number"] = data.invoice_number
    if data.invoice_date is not None:
        update_data["invoice_date"] = data.invoice_date
        update_data["tax_period"] = tax_period_from_date(data.invoice_date)
    if data.invoice_type is not None:
        update_data["invoice_type"] = data.invoice_type
    if data.notes is not None:
        update_data["notes"] = data.notes
    if data.attachments is not None:
        update_data["attachments"] = data.attachments
    if data.attachment_path is not None:
        update_data["attachment_path"] = data.attachment_path or None
    if data.invoice_amount is not None or data.tax_rate is not None or data.total_amount is not None:
        amount_excl = (
            Decimal(str(data.invoice_amount))
            if data.invoice_amount is not None
            else Decimal(str(invoice.invoice_amount or 0))
        )
        tax_rate_percent = (
            Decimal(str(data.tax_rate))
            if data.tax_rate is not None
            else Decimal(str(invoice.tax_rate or 0))
        )
        amount_excl, tax_amount, total_amount = resolve_invoice_amounts_for_create(
            amount_excl,
            tax_rate_percent,
            Decimal(str(data.total_amount)) if data.total_amount is not None else None,
        )
        update_data["invoice_amount"] = amount_excl
        update_data["tax_amount"] = tax_amount
        update_data["total_amount"] = total_amount
        if data.tax_rate is not None:
            update_data["tax_rate"] = tax_rate_percent
    if data.discount_amount is not None:
        update_data["discount_amount"] = Decimal(str(data.discount_amount))
    if data.adjust_payable is not None:
        update_data["adjust_payable"] = bool(data.adjust_payable)

    if update_data:
        apply_update_audit(update_data, current_user)
        await PurchaseInvoice.filter(tenant_id=tenant_id, id=id).update(**update_data)
        if data.invoice_number is not None and invoice.payable_id:
            await Payable.filter(tenant_id=tenant_id, id=int(invoice.payable_id)).update(
                invoice_number=data.invoice_number,
                updated_by=current_user.id,
            )

    try:
        return await invoice_service.get_purchase_invoice_by_id(tenant_id, id)
    except NotFoundError as e:
        raise _http_exception_with_trace(404, str(e), "/purchase-invoices/{id}", tenant_id) from e


@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_purchase_invoice(
    id: int,
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:delete")),
    tenant_id: int = Depends(get_current_tenant),
):
    """删除采购进项发票（软删除）并清理单据关联。"""
    try:
        await invoice_service.delete_purchase_invoice(tenant_id, id)
    except NotFoundError as e:
        raise _http_exception_with_trace(404, str(e), "/purchase-invoices/{id}", tenant_id)
    except BusinessLogicError as e:
        raise _http_exception_with_trace(400, str(e), "/purchase-invoices/{id}", tenant_id)


@router.post("/{id}/approve", response_model=PurchaseInvoiceResponse)
async def approve_purchase_invoice(
    id: int,
    rejection_reason: Optional[str] = Query(None),
    _auth: object = Depends(require_permission_codes("kuaicaiwu:purchase-invoice:audit")),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    try:
        invoice = await invoice_service.approve_invoice(tenant_id, id, current_user.id, rejection_reason)
        return invoice
    except BusinessLogicError as e:
        raise _http_exception_with_trace(
            400,
            str(e),
            "/purchase-invoices/{id}/approve",
            tenant_id,
        )
