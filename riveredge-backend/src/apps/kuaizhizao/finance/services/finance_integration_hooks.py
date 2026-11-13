"""
业财集成钩子：会计事件链路 + 单据关联（供 kuaizhizao 仓库/委外/订单等触发）。
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Optional

from loguru import logger

from apps.kuaizhizao.finance.services.accounting_event_service import AccountingEventService
from core.utils.timezone_utils import resolve_business_datetime, to_site_date

_MONEY = Decimal("0.01")


def _q_money(value: Decimal | float | int | str) -> Decimal:
    return Decimal(str(value or 0)).quantize(_MONEY)


async def record_finance_accounting_event(
    *,
    tenant_id: int,
    event_type: str,
    business_type: str,
    source_doc_type: str,
    source_doc_id: int,
    source_doc_code: Optional[str],
    target_doc_type: str,
    target_doc_id: int,
    target_doc_code: Optional[str],
    amount: Optional[Decimal] = None,
    operator_id: Optional[int] = None,
    operator_name: Optional[str] = None,
    notes: Optional[str] = None,
    payload: Optional[dict[str, Any]] = None,
) -> None:
    try:
        enriched = dict(payload or {})
        # 从应收/应付补齐辅助核算维度，供总账凭证模板使用
        if target_doc_type and str(target_doc_type).lower() in {"receivable", "receivables"} and target_doc_id:
            from apps.kuaizhizao.finance.models.receivable import Receivable

            row = await Receivable.get_or_none(tenant_id=tenant_id, id=target_doc_id)
            if row:
                enriched.setdefault("customer_id", getattr(row, "customer_id", None) or getattr(row, "partner_id", None))
                enriched.setdefault(
                    "customer_name",
                    getattr(row, "customer_name", None) or getattr(row, "partner_name", None),
                )
                enriched.setdefault("partner_id", enriched.get("customer_id"))
                enriched.setdefault("partner_name", enriched.get("customer_name"))
        if target_doc_type and str(target_doc_type).lower() in {"payable", "payables"} and target_doc_id:
            from apps.kuaizhizao.finance.models.payable import Payable

            row = await Payable.get_or_none(tenant_id=tenant_id, id=target_doc_id)
            if row:
                enriched.setdefault("supplier_id", getattr(row, "supplier_id", None) or getattr(row, "partner_id", None))
                enriched.setdefault(
                    "supplier_name",
                    getattr(row, "supplier_name", None) or getattr(row, "partner_name", None),
                )
                enriched.setdefault("partner_id", enriched.get("supplier_id"))
                enriched.setdefault("partner_name", enriched.get("supplier_name"))
        _tdt = str(target_doc_type or "").strip().lower().replace("-", "").replace("_", "")
        if target_doc_id and _tdt in {"purchaseinvoice"}:
            from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice

            row = await PurchaseInvoice.get_or_none(tenant_id=tenant_id, id=target_doc_id)
            if row:
                enriched.setdefault("supplier_id", getattr(row, "supplier_id", None))
                enriched.setdefault("supplier_name", getattr(row, "supplier_name", None))
                enriched.setdefault("partner_id", enriched.get("supplier_id"))
                enriched.setdefault("partner_name", enriched.get("supplier_name"))
        if target_doc_id and _tdt == "invoice":
            from apps.kuaizhizao.finance.models.invoice import Invoice

            row = await Invoice.get_or_none(
                tenant_id=tenant_id, id=target_doc_id, deleted_at__isnull=True
            )
            if row:
                pid = getattr(row, "partner_id", None)
                pname = getattr(row, "partner_name", None)
                enriched.setdefault("partner_id", pid)
                enriched.setdefault("partner_name", pname)
                category = str(getattr(row, "category", "") or "").upper()
                if category == "OUT":
                    enriched.setdefault("customer_id", pid)
                    enriched.setdefault("customer_name", pname)
                elif category == "IN":
                    enriched.setdefault("supplier_id", pid)
                    enriched.setdefault("supplier_name", pname)

        await AccountingEventService.record_event(
            tenant_id=tenant_id,
            event_type=event_type,
            business_type=business_type,
            source_doc_type=source_doc_type,
            source_doc_id=source_doc_id,
            source_doc_code=source_doc_code,
            target_doc_type=target_doc_type,
            target_doc_id=target_doc_id,
            target_doc_code=target_doc_code,
            amount=amount,
            operator_id=operator_id,
            operator_name=operator_name,
            notes=notes,
            payload=enriched or None,
        )
    except Exception as e:
        logger.error(
            "记录会计事件失败 %s→%s (source=%s#%s target=%s#%s): %s",
            source_doc_type,
            target_doc_type,
            source_doc_type,
            source_doc_id,
            target_doc_type,
            target_doc_id,
            e,
        )


async def link_finance_document_relation(
    *,
    tenant_id: int,
    source_type: str,
    source_id: int,
    source_code: Optional[str],
    target_type: str,
    target_id: int,
    target_code: Optional[str],
    relation_desc: str,
    created_by: int,
) -> None:
    try:
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

        rel_svc = DocumentRelationNewService()
        await rel_svc.create_relation(
            tenant_id=tenant_id,
            relation_data=DocumentRelationCreate(
                source_type=source_type,
                source_id=source_id,
                source_code=source_code,
                source_name=None,
                target_type=target_type,
                target_id=target_id,
                target_code=target_code,
                target_name=None,
                relation_type="source",
                relation_mode="push",
                relation_desc=relation_desc,
            ),
            created_by=created_by,
        )
    except Exception as e:
        logger.error(
            "创建单据关联失败 %s→%s (source=%s#%s target=%s#%s): %s",
            source_type,
            target_type,
            source_type,
            source_id,
            target_type,
            target_id,
            e,
        )


async def _unwind_payable_review_for_receipt_cleanup(
    tenant_id: int,
    payable_id: int,
    acting_user_id: int,
    code_label: str,
) -> None:
    """入库撤回/删除前：将自动生成的应付单从已审/待审回到草稿，以便 delete_payable。"""
    from infra.exceptions.exceptions import BusinessLogicError
    from apps.kuaizhizao.finance.services.finance_audit_workflow import (
        _APPROVED_REVIEW,
        _PENDING_REVIEW,
        _norm_review,
    )
    from apps.kuaizhizao.finance.services.finance_service import PayableService

    operator_id = acting_user_id if acting_user_id > 0 else 1
    svc = PayableService()
    for _ in range(8):
        payable = await svc.get_payable_by_id(tenant_id, payable_id)
        raw = str(getattr(payable, "review_status", None) or "").strip()
        norm = _norm_review(raw)
        if norm in {"", "草稿", "draft", "驳回", "rejected", "已驳回"}:
            return
        if raw == "SUBMITTED" or norm in _PENDING_REVIEW:
            await svc.withdraw_payable(tenant_id, payable_id, operator_id)
            continue
        if norm in _APPROVED_REVIEW:
            await svc.revoke_payable(tenant_id, payable_id, operator_id)
            continue
        raise BusinessLogicError(
            f"关联应付单 {code_label} 审核状态为「{raw}」，无法随入库撤回自动清理，请先在应付单撤销审核"
        )
    raise BusinessLogicError(
        f"关联应付单 {code_label} 审核状态回退未结束，请人工处理应付单后再撤回入库"
    )


async def cleanup_payables_for_purchase_receipt(
    *,
    tenant_id: int,
    receipt_id: int,
    receipt_code: Optional[str] = None,
    acting_user_id: int = 0,
) -> int:
    """
    采购入库撤回确认 / 删除时，清理由该入库单生成的应付单。

    仅处理来源为采购入库的应付（不含订单里程碑、采购退货冲减等）。
    已有付款、退款或关联采购发票时拒绝清理，由调用方中止撤回/删除，避免账务悬空。
    """
    from apps.kuaizhizao.finance.constants.finance_source_types import PAYABLE_SOURCE_PURCHASE_RECEIPT
    from apps.kuaizhizao.finance.models.payable import Payable
    from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice
    from apps.kuaizhizao.finance.services.finance_service import PayableService
    from apps.kuaizhizao.models.document_relation import DocumentRelation
    from infra.exceptions.exceptions import BusinessLogicError

    receipt_id = int(receipt_id)
    source_types = (PAYABLE_SOURCE_PURCHASE_RECEIPT, "purchase_receipt")
    by_id: dict[int, Any] = {}

    for row in await Payable.filter(
        tenant_id=tenant_id,
        source_id=receipt_id,
        source_type__in=list(source_types),
        deleted_at__isnull=True,
    ).all():
        by_id[int(row.id)] = row

    rel_rows = await DocumentRelation.filter(
        tenant_id=tenant_id,
        source_type="purchase_receipt",
        source_id=receipt_id,
        target_type="payable",
    ).all()
    rel_payable_ids = [int(r.target_id) for r in rel_rows if getattr(r, "target_id", None)]
    if rel_payable_ids:
        for row in await Payable.filter(
            tenant_id=tenant_id,
            id__in=rel_payable_ids,
            deleted_at__isnull=True,
        ).all():
            st = str(getattr(row, "source_type", "") or "").strip()
            # 关联表可能链到其它来源应付，仅清理采购入库来源，避免误删里程碑/手工单
            if st in source_types:
                by_id[int(row.id)] = row

    code = str(receipt_code or "").strip()
    if code:
        for row in await Payable.filter(
            tenant_id=tenant_id,
            source_code=code,
            source_type__in=list(source_types),
            deleted_at__isnull=True,
        ).all():
            by_id[int(row.id)] = row

    if not by_id:
        return 0

    money = _q_money
    payable_svc = PayableService()
    deleted = 0
    for payable_id, payable in by_id.items():
        code_label = str(getattr(payable, "payable_code", None) or payable_id)
        if money(getattr(payable, "paid_amount", 0) or 0) > Decimal("0.00"):
            raise BusinessLogicError(
                f"关联应付单 {code_label} 已有付款，无法撤回或删除入库单，请先处理付款"
            )
        if money(getattr(payable, "refunded_amount", 0) or 0) > Decimal("0.00"):
            raise BusinessLogicError(
                f"关联应付单 {code_label} 已有退款，无法撤回或删除入库单，请先处理退款"
            )
        inv_count = await PurchaseInvoice.filter(
            tenant_id=tenant_id,
            payable_id=payable_id,
            deleted_at__isnull=True,
        ).count()
        if inv_count > 0:
            raise BusinessLogicError(
                f"关联应付单 {code_label} 已关联采购发票，无法撤回或删除入库单，请先处理发票"
            )

        await _unwind_payable_review_for_receipt_cleanup(
            tenant_id,
            payable_id,
            acting_user_id,
            code_label,
        )
        await payable_svc.delete_payable(tenant_id, payable_id)
        await DocumentRelation.filter(
            tenant_id=tenant_id,
            target_type="payable",
            target_id=payable_id,
        ).delete()
        await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="payable",
            source_id=payable_id,
        ).delete()
        deleted += 1
        logger.info(
            "采购入库撤回/删除已清理应付单 tenant_id=%s receipt_id=%s payable_id=%s code=%s",
            tenant_id,
            receipt_id,
            payable_id,
            code_label,
        )
    return deleted


async def _resolve_bank_account_for_voucher(
    tenant_id: int, bank_account_id: Optional[int]
) -> tuple[Optional[int], Optional[str], str]:
    """解析入账账户及对应收/付款方式。"""
    if not bank_account_id:
        return None, None, "其他"
    from apps.kuaizhizao.finance.models.bank_account import BankAccount
    from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService

    account = await BankAccount.get_or_none(
        tenant_id=tenant_id, id=bank_account_id, deleted_at__isnull=True
    )
    if not account:
        return bank_account_id, None, "其他"
    account_type = BankAccountService.normalize_account_type(
        getattr(account, "account_type", None)
    )
    payment_method = (
        BankAccountService.resolve_payment_method_for_account_type(account_type) or "其他"
    )
    if account_type == "cash":
        return account.id, account.account_name, payment_method
    label = f"{account.bank_name or ''} {account.account_number or ''}".strip()
    return account.id, label or account.account_name, payment_method


async def _existing_order_prepayment_relation(
    tenant_id: int, source_type: str, source_id: int, target_type: str
) -> bool:
    from apps.kuaizhizao.models.document_relation import DocumentRelation

    return await DocumentRelation.filter(
        tenant_id=tenant_id,
        source_type=source_type,
        source_id=source_id,
        target_type=target_type,
    ).exists()


async def backfill_missing_purchase_order_prepayments(
    tenant_id: int, *, operator_id: int
) -> int:
    """
    运维补齐（勿在业务热路径调用）：已确认 PO 有预付金额但未关联预付付款单的历史数据。
    现行规则为人工下推/付款申请出单，默认不再自动调用本函数。
    幂等（已有 purchase_order→payment 关联则跳过）。
    """
    from apps.kuaizhizao.constants import DocumentStatus, LEGACY_AUDITED_VALUES, normalize_status
    from apps.kuaizhizao.models.purchase_order import PurchaseOrder

    orders = await PurchaseOrder.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
        prepayment_amount__gt=0,
    ).all()
    created = 0
    for order in orders:
        raw_status = str(order.status or "").strip()
        normalized = normalize_status(raw_status)
        confirmed = (
            normalized
            in (DocumentStatus.CONFIRMED.value, DocumentStatus.AUDITED.value)
            or raw_status in LEGACY_AUDITED_VALUES
        )
        if not confirmed:
            continue
        if await _existing_order_prepayment_relation(
            tenant_id, "purchase_order", int(order.id), "payment"
        ):
            continue
        try:
            payment_id = await ensure_prepayment_payment_for_purchase_order(
                tenant_id=tenant_id,
                order_id=int(order.id),
                order_code=str(order.order_code or ""),
                supplier_id=int(order.supplier_id),
                supplier_name=str(order.supplier_name or ""),
                prepayment_amount=order.prepayment_amount,
                prepayment_bank_account_id=order.prepayment_bank_account_id,
                operator_id=operator_id,
            )
            if payment_id:
                created += 1
        except Exception as e:
            logger.warning(
                "补齐采购订单 %s 预付付款单失败: %s",
                getattr(order, "order_code", order.id),
                e,
            )
    return created


async def ensure_prepayment_payment_for_purchase_order(
    *,
    tenant_id: int,
    order_id: int,
    order_code: str,
    supplier_id: int,
    supplier_name: str,
    prepayment_amount: Optional[Decimal],
    prepayment_bank_account_id: Optional[int],
    operator_id: int,
    amount_override: Optional[Decimal] = None,
    bank_account_id_override: Optional[int] = None,
    notes_override: Optional[str] = None,
    raise_if_exists: bool = False,
) -> Optional[int]:
    """采购订单下推预付或运维补齐：按预付金额生成预付付款单（幂等）。审单确认不再调用。"""
    amount = _q_money(
        amount_override if amount_override is not None else (prepayment_amount or 0)
    )
    if amount <= 0:
        return None

    if await _existing_order_prepayment_relation(
        tenant_id, "purchase_order", order_id, "payment"
    ):
        logger.info(
            "采购订单 %s 已存在预付付款单关联，跳过重复生成", order_code
        )
        if raise_if_exists:
            from infra.exceptions.exceptions import BusinessLogicError

            raise BusinessLogicError("该采购订单已关联预付付款单，请勿重复下推")
        return None

    try:
        from apps.common.base_service import AppBaseService
        from apps.kuaizhizao.finance.models.payment import Payment

        user_info = await AppBaseService().get_user_info(operator_id)
        bank_account_id, bank_account_label, payment_method = await _resolve_bank_account_for_voucher(
            tenant_id,
            bank_account_id_override
            if bank_account_id_override is not None
            else prepayment_bank_account_id,
        )
        if bank_account_id:
            from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService

            await BankAccountService().validate_voucher_account(
                tenant_id,
                payment_method=payment_method,
                bank_account_id=bank_account_id,
            )
        from apps.kuaizhizao.finance.services.finance_voucher_codes import allocate_payment_code

        payment_code = await allocate_payment_code(tenant_id)
        biz_date = to_site_date(resolve_business_datetime())

        note_text = (notes_override or "").strip() or (
            f"采购订单 {order_code} 预付付款单"
        )
        payment = await Payment.create(
            tenant_id=tenant_id,
            payment_code=payment_code,
            supplier_id=supplier_id,
            supplier_name=supplier_name,
            total_amount=amount,
            settled_amount=Decimal("0.00"),
            unsettled_amount=amount,
            payment_date=biz_date,
            payment_method=payment_method,
            bank_account=bank_account_label,
            bank_account_id=bank_account_id,
            settlement_type="prepayment",
            status="Confirmed",
            notes=note_text,
            created_by=operator_id,
            created_by_name=user_info["name"],
            updated_by=operator_id,
            updated_by_name=user_info["name"],
        )

        await link_finance_document_relation(
            tenant_id=tenant_id,
            source_type="purchase_order",
            source_id=order_id,
            source_code=order_code,
            target_type="payment",
            target_id=payment.id,
            target_code=payment.payment_code,
            relation_desc=note_text,
            created_by=operator_id,
        )
        await record_finance_accounting_event(
            tenant_id=tenant_id,
            event_type="PURCHASE_ORDER_TO_PREPAYMENT",
            business_type="payment",
            source_doc_type="purchase_order",
            source_doc_id=order_id,
            source_doc_code=order_code,
            target_doc_type="Payment",
            target_doc_id=payment.id,
            target_doc_code=payment.payment_code,
            amount=amount,
            operator_id=operator_id,
            notes=f"采购订单 {order_code} 预付付款单",
        )
        return payment.id
    except Exception as e:
        logger.error(
            "采购订单 %s 生成预付付款单失败: %s", order_code, e
        )
        from infra.exceptions.exceptions import BusinessLogicError

        raise BusinessLogicError(
            f"采购订单 {order_code} 生成预付付款单失败: {e}"
        ) from e


async def ensure_prepayment_receipt_for_sales_order(
    *,
    tenant_id: int,
    order_id: int,
    order_code: str,
    customer_id: int,
    customer_name: str,
    prepayment_amount: Optional[Decimal],
    prepayment_bank_account_id: Optional[int],
    operator_id: int,
    amount_override: Optional[Decimal] = None,
    bank_account_id_override: Optional[int] = None,
    notes_override: Optional[str] = None,
    raise_if_exists: bool = False,
) -> Optional[int]:
    """销售订单审核通过或下推：按预收金额生成预收收款单（幂等）。"""
    amount = _q_money(
        amount_override if amount_override is not None else (prepayment_amount or 0)
    )
    if amount <= 0:
        return None

    if await _existing_order_prepayment_relation(
        tenant_id, "sales_order", order_id, "receipt"
    ):
        logger.info(
            "销售订单 %s 已存在预收收款单关联，跳过重复生成", order_code
        )
        if raise_if_exists:
            from infra.exceptions.exceptions import BusinessLogicError

            raise BusinessLogicError("该销售订单已关联预收收款单，请勿重复下推")
        return None

    try:
        from apps.common.base_service import AppBaseService
        from apps.kuaizhizao.finance.models.receipt import Receipt

        user_info = await AppBaseService().get_user_info(operator_id)
        bank_account_id, bank_account_label, payment_method = await _resolve_bank_account_for_voucher(
            tenant_id,
            bank_account_id_override
            if bank_account_id_override is not None
            else prepayment_bank_account_id,
        )
        if bank_account_id:
            from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService

            await BankAccountService().validate_voucher_account(
                tenant_id,
                payment_method=payment_method,
                bank_account_id=bank_account_id,
            )
        from apps.kuaizhizao.finance.services.finance_voucher_codes import allocate_receipt_code

        receipt_code = await allocate_receipt_code(tenant_id)
        biz_date = to_site_date(resolve_business_datetime())

        note_text = (notes_override or "").strip() or (
            f"销售订单 {order_code} 审核通过自动生成预收收款单"
        )
        receipt = await Receipt.create(
            tenant_id=tenant_id,
            receipt_code=receipt_code,
            customer_id=customer_id,
            customer_name=customer_name,
            total_amount=amount,
            settled_amount=Decimal("0.00"),
            unsettled_amount=amount,
            receipt_date=biz_date,
            payment_method=payment_method,
            bank_account=bank_account_label,
            bank_account_id=bank_account_id,
            settlement_type="prepayment",
            status="Confirmed",
            review_status="已审核",
            notes=note_text,
            created_by=operator_id,
            created_by_name=user_info["name"],
            updated_by=operator_id,
            updated_by_name=user_info["name"],
        )

        await link_finance_document_relation(
            tenant_id=tenant_id,
            source_type="sales_order",
            source_id=order_id,
            source_code=order_code,
            target_type="receipt",
            target_id=receipt.id,
            target_code=receipt.receipt_code,
            relation_desc=note_text,
            created_by=operator_id,
        )
        await record_finance_accounting_event(
            tenant_id=tenant_id,
            event_type="SALES_ORDER_TO_PREPAYMENT",
            business_type="receipt",
            source_doc_type="sales_order",
            source_doc_id=order_id,
            source_doc_code=order_code,
            target_doc_type="Receipt",
            target_doc_id=receipt.id,
            target_doc_code=receipt.receipt_code,
            amount=amount,
            operator_id=operator_id,
            notes=f"销售订单 {order_code} 自动生成预收收款单",
        )
        from apps.common.optional_pro import finance_orm_ready

        if finance_orm_ready():
            from apps.kuaizhizao.finance.services.receivable_pull_service import (
                ReceivablePullService,
            )

            await ReceivablePullService().auto_apply_after_prepayment_confirmed(
                tenant_id,
                receipt_id=int(receipt.id),
                operator_id=operator_id,
            )
        return receipt.id
    except Exception as e:
        logger.error(
            "销售订单 %s 自动生成预收收款单失败: %s", order_code, e
        )
        from infra.exceptions.exceptions import BusinessLogicError

        raise BusinessLogicError(
            f"销售订单 {order_code} 自动生成预收收款单失败: {e}"
        ) from e
