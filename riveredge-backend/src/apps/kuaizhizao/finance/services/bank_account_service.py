"""
银行账户 CRUD 服务
"""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
import csv
import io
from datetime import datetime
from typing import Any, Dict, List, Optional

from apps.common.audit_actor import apply_create_audit, apply_update_audit
from apps.kuaizhizao.finance.models.bank_account import BankAccount
from infra.exceptions.exceptions import NotFoundError, ValidationError
from infra.models.user import User
from core.utils.timezone_utils import now_utc

_ACCOUNT_TYPES = frozenset({"bank", "cash"})
_BANK_TRANSFER_METHOD = "银行转账"
_CASH_METHOD = "现金"
_EMPLOYEE_ADVANCE_METHOD = "员工垫付"
_SUMMARY_MAX_LEN = 500


def clip_bank_summary(text: Optional[str], max_len: int = _SUMMARY_MAX_LEN) -> Optional[str]:
    value = (text or "").strip()
    if not value:
        return None
    if len(value) <= max_len:
        return value
    return value[: max_len - 1] + "…"


def build_voucher_bank_summary(
    *,
    voucher_kind: str,
    voucher_code: Optional[str] = None,
    partner_name: Optional[str] = None,
    source_codes: Optional[List[str]] = None,
    notes: Optional[str] = None,
    payee_name: Optional[str] = None,
) -> Optional[str]:
    """收/付款确认写入银行流水时的摘要。备注优先；否则拼单号、往来与关联应收/应付单号。"""
    notes_text = (notes or "").strip()
    if notes_text:
        return clip_bank_summary(notes_text)

    codes = [str(c).strip() for c in (source_codes or []) if str(c or "").strip()]
    code = (voucher_code or "").strip()
    partner = (partner_name or "").strip()
    kind = (voucher_kind or "").strip().lower()
    if kind == "receipt":
        label = "合并收款" if len(codes) > 1 else "收款"
        source_label = "应收"
    elif kind == "payment":
        label = "合并付款" if len(codes) > 1 else "付款"
        source_label = "应付"
    else:
        return None

    parts: List[str] = [label]
    if code:
        parts.append(code)
    if partner:
        parts.append(partner)
    payee = (payee_name or "").strip()
    if payee:
        parts.append(f"领款 {payee}")
    if codes:
        parts.append(f"{source_label} {','.join(codes)}")
    return clip_bank_summary(" ".join(parts))


class BankAccountService:
    @staticmethod
    def normalize_account_type(account_type: Optional[str]) -> str:
        value = str(account_type or "bank").strip().lower() or "bank"
        if value not in _ACCOUNT_TYPES:
            raise ValidationError("账户类型仅支持 bank（银行）或 cash（库存现金）")
        return value

    @staticmethod
    def resolve_payment_method_for_account_type(account_type: Optional[str]) -> Optional[str]:
        """按账户类型推断收/付款方式（bank→银行转账，cash→现金）。"""
        value = str(account_type or "bank").strip().lower() or "bank"
        if value == "cash":
            return _CASH_METHOD
        if value == "bank":
            return _BANK_TRANSFER_METHOD
        return None

    @classmethod
    def normalize_bank_fields(
        cls,
        *,
        account_type: str,
        bank_name: Optional[str],
        account_number: Optional[str],
    ) -> tuple[Optional[str], Optional[str]]:
        name = (bank_name or "").strip() or None
        number = (account_number or "").strip() or None
        if account_type == "bank":
            if not name or not number:
                raise ValidationError("银行账户须填写开户行和银行账号")
            return name, number
        return name, number

    async def validate_voucher_account(
        self,
        tenant_id: int,
        *,
        payment_method: Optional[str],
        bank_account_id: Optional[int],
    ) -> None:
        """收/付款方式与入账账户匹配校验。"""
        method = str(payment_method or "").strip()
        if method == _BANK_TRANSFER_METHOD:
            if not bank_account_id:
                raise ValidationError("银行转账须选择银行账户")
            account = await self.get_by_id(tenant_id, int(bank_account_id))
            if self.normalize_account_type(getattr(account, "account_type", None)) == "cash":
                raise ValidationError("银行转账不能使用库存现金账户")
            return
        if method == _CASH_METHOD:
            if not bank_account_id:
                raise ValidationError("现金收付款须选择库存现金账户")
            account = await self.get_by_id(tenant_id, int(bank_account_id))
            if self.normalize_account_type(getattr(account, "account_type", None)) != "cash":
                raise ValidationError("现金收付款请选择库存现金类账户")
            return
        if method == _EMPLOYEE_ADVANCE_METHOD:
            if not bank_account_id:
                raise ValidationError("员工垫付须选择出账账户")
            account = await self.get_by_id(tenant_id, int(bank_account_id))
            if self.normalize_account_type(getattr(account, "account_type", None)) == "cash":
                return
            return

    async def create(
        self,
        tenant_id: int,
        *,
        account_code: str,
        account_name: str,
        bank_name: Optional[str] = None,
        account_number: Optional[str] = None,
        account_type: str = "bank",
        currency: str = "CNY",
        opening_balance: Decimal = Decimal("0"),
        notes: Optional[str] = None,
        attachments: Optional[list] = None,
        current_user: Optional[User] = None,
    ) -> BankAccount:
        exists = await BankAccount.filter(
            tenant_id=tenant_id,
            account_code=account_code,
            deleted_at__isnull=True,
        ).exists()
        if exists:
            raise ValidationError(f"银行账户编码 {account_code} 已存在")

        normalized_type = self.normalize_account_type(account_type)
        name, number = self.normalize_bank_fields(
            account_type=normalized_type,
            bank_name=bank_name,
            account_number=account_number,
        )

        ob = Decimal(str(opening_balance or 0))
        create_payload = {
            "tenant_id": tenant_id,
            "uuid": str(uuid.uuid4()),
            "account_code": account_code,
            "account_name": account_name,
            "account_type": normalized_type,
            "bank_name": name,
            "account_number": number,
            "currency": currency,
            "opening_balance": ob,
            "current_balance": ob,
            "notes": notes,
            "attachments": attachments,
        }
        apply_create_audit(create_payload, current_user)
        return await BankAccount.create(**create_payload)

    async def get_by_id(self, tenant_id: int, account_id: int) -> BankAccount:
        row = await BankAccount.get_or_none(
            tenant_id=tenant_id, id=account_id, deleted_at__isnull=True
        )
        if not row:
            raise NotFoundError(f"银行账户不存在: {account_id}")
        return row

    async def list_accounts(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 50,
        is_active: Optional[bool] = None,
        keyword: Optional[str] = None,
        account_code: Optional[str] = None,
        account_name: Optional[str] = None,
        bank_name: Optional[str] = None,
        account_number: Optional[str] = None,
        created_start_date: Optional[str] = None,
        created_end_date: Optional[str] = None,
        updated_start_date: Optional[str] = None,
        updated_end_date: Optional[str] = None,
        sort_field: Optional[str] = None,
        sort_order: Optional[str] = None,
    ) -> tuple[List[BankAccount], int]:
        from apps.kuaizhizao.finance.services.finance_list_core import (
            FINANCE_BANK_ACCOUNT_KEYWORD_FIELDS,
            apply_finance_bank_account_list_filters,
        )
        from core.utils.search_utils import is_pinyin_keyword, page_queryset_by_keyword

        keyword_text = (keyword or "").strip()
        use_pinyin = is_pinyin_keyword(keyword_text)
        q = BankAccount.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        q, order_expr = apply_finance_bank_account_list_filters(
            q,
            keyword=None if use_pinyin else keyword,
            account_code=account_code,
            account_name=account_name,
            bank_name=bank_name,
            account_number=account_number,
            is_active=is_active,
            created_start_date=created_start_date,
            created_end_date=created_end_date,
            updated_start_date=updated_start_date,
            updated_end_date=updated_end_date,
            sort_field=sort_field,
            sort_order=sort_order,
        )
        if use_pinyin:
            return await page_queryset_by_keyword(
                q,
                keyword=keyword_text,
                fields=FINANCE_BANK_ACCOUNT_KEYWORD_FIELDS,
                offset=skip,
                page_size=limit,
                order_by=(order_expr,),
            )
        total = await q.count()
        rows = await q.offset(skip).limit(limit).order_by(order_expr)
        return rows, total

    async def update(
        self,
        tenant_id: int,
        account_id: int,
        current_user: Optional[User] = None,
        **fields,
    ) -> BankAccount:
        row = await self.get_by_id(tenant_id, account_id)
        allowed = {
            "account_name", "account_type", "bank_name", "account_number", "currency",
            "is_active", "notes", "current_balance", "attachments",
        }
        for key, val in fields.items():
            if key not in allowed:
                continue
            if key in ("bank_name", "account_number") and val is None:
                setattr(row, key, None)
            elif val is not None:
                setattr(row, key, val)

        next_type = self.normalize_account_type(
            fields.get("account_type", getattr(row, "account_type", None))
        )
        row.account_type = next_type
        name, number = self.normalize_bank_fields(
            account_type=next_type,
            bank_name=row.bank_name if "bank_name" not in fields else fields.get("bank_name"),
            account_number=(
                row.account_number if "account_number" not in fields else fields.get("account_number")
            ),
        )
        row.bank_name = name
        row.account_number = number
        apply_update_audit(row, current_user)
        await row.save()
        return row

    async def delete(self, tenant_id: int, account_id: int) -> None:
        row = await self.get_by_id(tenant_id, account_id)
        row.deleted_at = now_utc()
        row.is_active = False
        await row.save()

    @staticmethod
    async def _get_allow_negative_balance(tenant_id: int) -> bool:
        """组织财务参数：是否允许付款账户账面余额为负。"""
        from infra.services.business_config_service import BusinessConfigService

        cfg = await BusinessConfigService().get_business_config(tenant_id)
        fin = cfg.get("parameters", {}).get("finance", {})
        return bool(fin.get("allow_negative_balance", False))

    async def assert_out_funds(
        self,
        tenant_id: int,
        bank_account_id: int,
        amount: Decimal,
    ) -> None:
        """出款预检：余额不足且未开启「允许账户负余额」时拦截。"""
        amt = Decimal(str(amount or 0))
        if amt <= 0:
            return
        account = await self.get_by_id(tenant_id, int(bank_account_id))
        current = Decimal(str(account.current_balance or 0))
        if current - amt >= 0:
            return
        if await self._get_allow_negative_balance(tenant_id):
            return
        raise ValidationError(
            f"账户 {account.account_code} 余额不足，当前 {current}，本次出款 {amt}"
        )

    async def record_transaction(
        self,
        tenant_id: int,
        *,
        bank_account_id: int,
        direction: str,
        amount: Decimal,
        transaction_date,
        source_doc_type: Optional[str] = None,
        source_doc_id: Optional[int] = None,
        source_doc_code: Optional[str] = None,
        summary: Optional[str] = None,
        operator: Optional[User] = None,
        operator_id: Optional[int] = None,
    ):
        """登记银行流水并更新账户余额。"""
        import uuid
        from apps.kuaizhizao.finance.models.bank_transaction import BankTransaction

        account = await self.get_by_id(tenant_id, bank_account_id)
        amt = Decimal(str(amount or 0))
        if amt <= 0:
            raise ValidationError("流水金额必须大于 0")
        if direction not in ("in", "out"):
            raise ValidationError("流水方向必须为 in 或 out")

        current = Decimal(str(account.current_balance or 0))
        balance_after = current + amt if direction == "in" else current - amt
        if balance_after < 0 and not await self._get_allow_negative_balance(tenant_id):
            raise ValidationError(f"账户 {account.account_code} 余额不足，当前 {current}，本次出款 {amt}")

        user = operator
        if user is None and operator_id is not None:
            user = await User.filter(id=operator_id).first()
        tx_payload = {
            "tenant_id": tenant_id,
            "uuid": str(uuid.uuid4()),
            "bank_account_id": bank_account_id,
            "transaction_date": transaction_date,
            "direction": direction,
            "amount": amt,
            "balance_after": balance_after,
            "source_doc_type": source_doc_type,
            "source_doc_id": source_doc_id,
            "source_doc_code": source_doc_code,
            "summary": summary,
        }
        apply_create_audit(tx_payload, user)
        tx = await BankTransaction.create(**tx_payload)
        account.current_balance = balance_after
        apply_update_audit(account, user)
        await account.save()
        return tx

    async def list_transactions(
        self,
        tenant_id: int,
        *,
        bank_account_id: Optional[int] = None,
        skip: int = 0,
        limit: int = 50,
        keyword: Optional[str] = None,
        source_doc_code: Optional[str] = None,
        direction: Optional[str] = None,
        transaction_date_start: Optional[str] = None,
        transaction_date_end: Optional[str] = None,
        sort_field: Optional[str] = None,
        sort_order: Optional[str] = None,
    ):
        from apps.kuaizhizao.finance.models.bank_transaction import BankTransaction
        from apps.kuaizhizao.finance.services.finance_list_core import apply_finance_bank_transaction_list_filters

        q = BankTransaction.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if bank_account_id is not None:
            q = q.filter(bank_account_id=bank_account_id)
        q, order_expr = apply_finance_bank_transaction_list_filters(
            q,
            keyword=keyword,
            source_doc_code=source_doc_code,
            direction=direction,
            transaction_date_start=transaction_date_start,
            transaction_date_end=transaction_date_end,
            sort_field=sort_field,
            sort_order=sort_order,
        )
        total = await q.count()
        rows = await q.offset(skip).limit(limit).order_by(order_expr, "-id")
        await self._backfill_blank_voucher_summaries(tenant_id, rows)
        return rows, total

    async def sync_from_confirmed_voucher(
        self,
        tenant_id: int,
        *,
        voucher_type: str,
        voucher_id: int,
        operator_id: Optional[int] = None,
    ):
        """收付款单确认时写入银行流水（需指定 bank_account_id）。"""
        from apps.kuaizhizao.finance.models.receipt import Receipt
        from apps.kuaizhizao.finance.models.payment import Payment
        from apps.kuaizhizao.finance.models.bank_transaction import BankTransaction

        if voucher_type == "receipt":
            row = await Receipt.get_or_none(tenant_id=tenant_id, id=voucher_id, deleted_at__isnull=True)
            if not row or not row.bank_account_id:
                return None
            summary = await self._resolve_voucher_bank_summary(tenant_id, "receipt", row)
            existing = await BankTransaction.filter(
                tenant_id=tenant_id,
                source_doc_type="receipt",
                source_doc_id=voucher_id,
                deleted_at__isnull=True,
            ).first()
            if existing:
                await self._fill_transaction_summary_if_blank(existing, summary)
                return None
            is_refund = str(getattr(row, "settlement_type", "") or "") == "refund"
            return await self.record_transaction(
                tenant_id,
                bank_account_id=int(row.bank_account_id),
                direction="out" if is_refund else "in",
                amount=row.total_amount,
                transaction_date=row.receipt_date,
                source_doc_type="receipt",
                source_doc_id=row.id,
                source_doc_code=row.receipt_code,
                summary=summary,
                operator_id=operator_id or getattr(row, "updated_by", None) or getattr(row, "created_by", None),
            )

        row = await Payment.get_or_none(tenant_id=tenant_id, id=voucher_id, deleted_at__isnull=True)
        if not row or not row.bank_account_id:
            return None
        summary = await self._resolve_voucher_bank_summary(tenant_id, "payment", row)
        existing = await BankTransaction.filter(
            tenant_id=tenant_id,
            source_doc_type="payment",
            source_doc_id=voucher_id,
            deleted_at__isnull=True,
        ).first()
        if existing:
            await self._fill_transaction_summary_if_blank(existing, summary)
            return None
        is_refund = str(getattr(row, "settlement_type", "") or "") == "refund"
        return await self.record_transaction(
            tenant_id,
            bank_account_id=int(row.bank_account_id),
            direction="in" if is_refund else "out",
            amount=row.total_amount,
            transaction_date=row.payment_date,
            source_doc_type="payment",
            source_doc_id=row.id,
            source_doc_code=row.payment_code,
            summary=summary,
            operator_id=operator_id or getattr(row, "updated_by", None) or getattr(row, "created_by", None),
        )

    async def reverse_from_source_doc(
        self,
        tenant_id: int,
        *,
        source_doc_type: str,
        source_doc_id: int,
        operator_id: Optional[int] = None,
    ) -> int:
        """按来源单据冲回全部银行流水并回滚账户余额。返回冲回条数。"""
        from apps.kuaizhizao.finance.models.bank_transaction import BankTransaction

        txs = await BankTransaction.filter(
            tenant_id=tenant_id,
            source_doc_type=str(source_doc_type or "").strip(),
            source_doc_id=int(source_doc_id),
            deleted_at__isnull=True,
        ).all()
        if not txs:
            return 0

        user = await User.filter(id=operator_id).first() if operator_id else None
        reversed_count = 0
        for tx in txs:
            account = await self.get_by_id(tenant_id, int(tx.bank_account_id))
            amt = Decimal(str(tx.amount or 0))
            current = Decimal(str(account.current_balance or 0))
            direction = str(tx.direction or "").strip()
            if direction == "in":
                new_bal = current - amt
            elif direction == "out":
                new_bal = current + amt
            else:
                raise ValidationError(f"无法冲回未知方向的银行流水: {direction}")
            if new_bal < 0 and not await self._get_allow_negative_balance(tenant_id):
                raise ValidationError(
                    f"账户 {account.account_code} 冲回后余额不足，当前 {current}，冲回收入 {amt}"
                )
            account.current_balance = new_bal
            apply_update_audit(account, user)
            await account.save()
            tx.deleted_at = now_utc()
            apply_update_audit(tx, user)
            await tx.save()
            reversed_count += 1
        return reversed_count

    async def reverse_from_voucher(
        self,
        tenant_id: int,
        *,
        voucher_type: str,
        voucher_id: int,
        operator_id: Optional[int] = None,
    ) -> int:
        """冲回收/付款确认产生的银行流水，并回滚账户余额。返回冲回条数。"""
        source_type = "receipt" if voucher_type == "receipt" else "payment"
        return await self.reverse_from_source_doc(
            tenant_id,
            source_doc_type=source_type,
            source_doc_id=int(voucher_id),
            operator_id=operator_id,
        )

    async def _related_source_codes(
        self,
        tenant_id: int,
        *,
        source_type: str,
        target_type: str,
        target_id: int,
    ) -> List[str]:
        from apps.kuaizhizao.models.document_relation import DocumentRelation

        rels = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type=source_type,
            target_type=target_type,
            target_id=target_id,
        ).order_by("id")
        codes: List[str] = []
        for rel in rels:
            code = str(getattr(rel, "source_code", None) or "").strip()
            if code and code not in codes:
                codes.append(code)
        return codes

    async def _resolve_voucher_bank_summary(self, tenant_id: int, voucher_type: str, row: Any) -> Optional[str]:
        if voucher_type == "receipt":
            codes = await self._related_source_codes(
                tenant_id,
                source_type="receivable",
                target_type="receipt",
                target_id=int(row.id),
            )
            return build_voucher_bank_summary(
                voucher_kind="receipt",
                voucher_code=getattr(row, "receipt_code", None),
                partner_name=getattr(row, "customer_name", None),
                source_codes=codes,
                notes=getattr(row, "notes", None),
            )
        codes = await self._related_source_codes(
            tenant_id,
            source_type="payable",
            target_type="payment",
            target_id=int(row.id),
        )
        payee_name = None
        if str(getattr(row, "payment_method", "") or "").strip() == _EMPLOYEE_ADVANCE_METHOD:
            payee_name = getattr(row, "advance_payee_name", None)
        return build_voucher_bank_summary(
            voucher_kind="payment",
            voucher_code=getattr(row, "payment_code", None),
            partner_name=getattr(row, "supplier_name", None),
            source_codes=codes,
            notes=getattr(row, "notes", None),
            payee_name=payee_name,
        )

    @staticmethod
    async def _fill_transaction_summary_if_blank(tx: Any, summary: Optional[str]) -> bool:
        if not summary or (getattr(tx, "summary", None) or "").strip():
            return False
        tx.summary = summary
        await tx.save(update_fields=["summary", "updated_at"])
        return True

    async def _backfill_blank_voucher_summaries(self, tenant_id: int, rows: List[Any]) -> None:
        """列表页回填：历史上空摘要的收/付款流水补关联单号。"""
        from apps.kuaizhizao.finance.models.receipt import Receipt
        from apps.kuaizhizao.finance.models.payment import Payment

        for tx in rows:
            if (getattr(tx, "summary", None) or "").strip():
                continue
            source_type = str(getattr(tx, "source_doc_type", None) or "").strip()
            source_id = getattr(tx, "source_doc_id", None)
            if source_id is None:
                continue
            if source_type == "receipt":
                voucher = await Receipt.get_or_none(
                    tenant_id=tenant_id, id=int(source_id), deleted_at__isnull=True
                )
                if not voucher:
                    continue
                summary = await self._resolve_voucher_bank_summary(tenant_id, "receipt", voucher)
            elif source_type == "payment":
                voucher = await Payment.get_or_none(
                    tenant_id=tenant_id, id=int(source_id), deleted_at__isnull=True
                )
                if not voucher:
                    continue
                summary = await self._resolve_voucher_bank_summary(tenant_id, "payment", voucher)
            else:
                continue
            await self._fill_transaction_summary_if_blank(tx, summary)

    async def _transaction_exists(self, tenant_id: int, source_doc_type: str, source_doc_id: int) -> bool:
        from apps.kuaizhizao.finance.models.bank_transaction import BankTransaction

        return await BankTransaction.filter(
            tenant_id=tenant_id,
            source_doc_type=source_doc_type,
            source_doc_id=source_doc_id,
            deleted_at__isnull=True,
        ).exists()

    @staticmethod
    def _parse_direction(raw: str) -> str:
        val = (raw or "").strip().lower()
        if val in ("in", "收入", "收", "credit", "cr", "+"):
            return "in"
        if val in ("out", "支出", "付", "debit", "dr", "-"):
            return "out"
        raise ValidationError(f"无法识别流水方向: {raw}")

    @staticmethod
    def _parse_date(raw: str):
        text = (raw or "").strip()
        for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%Y.%m.%d"):
            try:
                return datetime.strptime(text, fmt).date()
            except ValueError:
                continue
        raise ValidationError(f"无法解析日期: {raw}")

    def parse_statement_csv(self, content: str) -> List[Dict[str, Any]]:
        """
        解析银行对账单 CSV。
        表头：transaction_date,direction,amount,summary（方向 in/out 或 收入/支出）
        """
        reader = csv.DictReader(io.StringIO(content.strip()))
        if not reader.fieldnames:
            raise ValidationError("CSV 为空或缺少表头")

        field_map = {name.strip().lower(): name for name in reader.fieldnames if name}
        date_key = field_map.get("transaction_date") or field_map.get("date") or field_map.get("交易日期")
        dir_key = field_map.get("direction") or field_map.get("方向") or field_map.get("收支方向")
        amt_key = field_map.get("amount") or field_map.get("金额")
        sum_key = field_map.get("summary") or field_map.get("摘要") or field_map.get("备注")
        if not all([date_key, dir_key, amt_key]):
            raise ValidationError("CSV 需包含 transaction_date/date、direction/方向、amount/金额 列")

        rows: List[Dict[str, Any]] = []
        for line_no, row in enumerate(reader, start=2):
            if not any(str(v or "").strip() for v in row.values()):
                continue
            try:
                rows.append({
                    "transaction_date": self._parse_date(row[date_key]),
                    "direction": self._parse_direction(row[dir_key]),
                    "amount": Decimal(str(row[amt_key]).replace(",", "")),
                    "summary": (row.get(sum_key) if sum_key else None) or f"导入行 {line_no}",
                })
            except Exception as exc:
                raise ValidationError(f"第 {line_no} 行解析失败: {exc}") from exc
        if not rows:
            raise ValidationError("CSV 无有效数据行")
        return rows

    async def import_statement_csv(
        self,
        tenant_id: int,
        bank_account_id: int,
        csv_content: str,
    ) -> Dict[str, Any]:
        """手工导入银行对账单，写入流水并更新余额。"""
        await self.get_by_id(tenant_id, bank_account_id)
        parsed = self.parse_statement_csv(csv_content)
        created = 0
        for row in parsed:
            await self.record_transaction(
                tenant_id,
                bank_account_id=bank_account_id,
                direction=row["direction"],
                amount=row["amount"],
                transaction_date=row["transaction_date"],
                source_doc_type="manual_import",
                source_doc_id=None,
                source_doc_code=None,
                summary=row["summary"],
            )
            created += 1
        account = await self.get_by_id(tenant_id, bank_account_id)
        return {
            "imported_count": created,
            "current_balance": float(account.current_balance),
        }
