"""付款申请字段随单携带（内存桩，不依赖数据库）。

批次 2 付款申请：表头记录币种 / 汇率 / 付款账户 / 采购员 / 付款条件，建单时没传就按申请行解析出的
来源（采购订单 / 订单里程碑 / 采购入库单 / 应付单）带入；收款账户没填时取供应商默认结算账户；
申请下推付款单带对方收款账户 / 垫付人，付款日与付款账户默认取申请上的值；明细响应的行号 /
已付金额 / 最大可申请按页面读取的 camelCase 键返回（此前三列没有别名，详情「已付金额」一直是空的）。
"""

from __future__ import annotations

from contextlib import ExitStack
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.schemas.payment_application import (
    PaymentApplicationCreate,
    PaymentApplicationLineResponse,
    PaymentApplicationUpdate,
)
from apps.kuaizhizao.services.payment_application_po_header import (
    payment_application_header_from_purchase_order,
)
from apps.kuaizhizao.services.payment_application_pull_service import (
    PaymentApplicationPullService,
    _department_payload_from_payable,
    _preview_po_header_aliases,
)
from apps.kuaizhizao.services.payment_application_push_service import PaymentApplicationPushService
from apps.kuaizhizao.services.payment_application_service import PaymentApplicationService
from apps.master_data.services.supply_chain_service import default_partner_settlement_account
from infra.exceptions.exceptions import BusinessLogicError, ValidationError


class _Await:
    def __init__(self, value: Any):
        self._value = value

    def __await__(self):
        async def _run():
            return self._value

        return _run().__await__()


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Q:
    """最小的 filter() 替身：自身可 await，all 返回给定结果。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self._rows = list(rows or [])

    def __await__(self):
        return _Await(list(self._rows)).__await__()

    def all(self):
        return _Await(list(self._rows))

    def order_by(self, *a, **k):
        return self

    def filter(self, *a, **k):
        return self


class _AppStub:
    def __init__(self, **attrs: Any):
        self.__dict__.update(attrs)
        self.saved: Dict[str, Any] = {}

    def update_from_dict(self, dump: Dict[str, Any]):
        self.saved = dict(dump)
        self.__dict__.update(dump)
        return self

    async def save(self):
        return None


def _capture_create(store: Dict[str, Any], row_id: int = 1):
    async def _create(**kwargs: Any):
        store.update(kwargs)
        return SimpleNamespace(id=row_id, **kwargs)

    return _create


def _order(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=501,
        order_code="PO-501",
        supplier_id=5,
        supplier_name="甲供应商",
        currency="USD",
        exchange_rate=Decimal("7.1000"),
        buyer_id=8,
        buyer_name="李四",
        department_id=3,
        department_name="采购部",
        prepayment_bank_account_id=77,
        payment_method_code="bank_transfer",
        advance_payee_id=None,
        advance_payee_name=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _payable(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=31,
        payable_code="YF-31",
        supplier_id=5,
        source_type="采购入库",
        source_id=31,
        payment_terms="月结 30天",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _create_payload(**overrides: Any) -> PaymentApplicationCreate:
    base: Dict[str, Any] = dict(
        applicationCode="FKSQ-TEST-01",
        supplierId=5,
        supplierName="甲供应商",
        departmentId=3,
        departmentName="采购部",
        paymentReason="测试请款",
        paymentMethod="银行转账",
        invoiceStatus="已到",
        items=[
            {
                "sourceType": "purchase_order",
                "sourceId": 501,
                "sourceCode": "PO-501",
                "lineKind": "prepayment",
                "requestAmount": "100",
                "materialName": "钢板",
            }
        ],
    )
    base.update(overrides)
    return PaymentApplicationCreate.model_validate(base)


def _goods_payload(**overrides: Any) -> PaymentApplicationCreate:
    base: Dict[str, Any] = dict(
        items=[
            {
                "sourceType": "purchase_receipt",
                "sourceId": 31,
                "sourceCode": "CGRK-31",
                "payableId": 31,
                "payableCode": "YF-31",
                "lineKind": "goods",
                "requestAmount": "100",
                "materialName": "钢板",
            }
        ]
    )
    base.update(overrides)
    return _create_payload(**base)


def _patch_sources(
    stack: ExitStack,
    *,
    payables: tuple = (),
    receipts: tuple = (),
    orders: tuple = (),
    milestones: tuple = (),
) -> None:
    stack.enter_context(
        patch("apps.kuaizhizao.finance.models.payable.Payable.filter", new=lambda *a, **k: _Q(list(payables)))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.models.purchase_receipt.PurchaseReceipt.filter",
            new=lambda *a, **k: _Q(list(receipts)),
        )
    )
    stack.enter_context(
        patch("apps.kuaizhizao.models.purchase_order.PurchaseOrder.filter", new=lambda *a, **k: _Q(list(orders)))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.models.purchase_order_milestone.PurchaseOrderMilestone.filter",
            new=lambda *a, **k: _Q(list(milestones)),
        )
    )


def _supplier_with_default_account() -> SimpleNamespace:
    return SimpleNamespace(
        id=5,
        settlement_accounts=[
            {"accountName": "乙公司", "bankName": "建行", "bankAccount": "9999", "isDefault": False},
            {"accountName": "甲供应商", "bankName": "工行", "bankAccount": "6222", "isDefault": True},
        ],
    )


_SVC = "apps.kuaizhizao.services.payment_application_service"
_PUSH = "apps.kuaizhizao.services.payment_application_push_service"
_TERMS = "apps.kuaizhizao.finance.services.finance_payment_terms.resolve_supplier_payable_payment_terms"


async def _run_create(
    data: PaymentApplicationCreate,
    stack: ExitStack,
    *,
    supplier: Any = None,
    line_create: Optional[AsyncMock] = None,
) -> Dict[str, Any]:
    created: Dict[str, Any] = {}
    svc = PaymentApplicationService()
    # 银行转账需要收款账户：默认给一个没登记结算账户的供应商，需要默认账户的用例自己传
    stack.enter_context(
        patch(
            "apps.master_data.models.supplier.Supplier.get_or_none",
            new=supplier if isinstance(supplier, AsyncMock) else AsyncMock(
                return_value=supplier if supplier is not None else SimpleNamespace(id=5, settlement_accounts=None)
            ),
        )
    )
    stack.enter_context(patch(f"{_SVC}.in_transaction", new=lambda: _FakeTx()))
    stack.enter_context(patch(f"{_SVC}.PaymentApplication.create", new=_capture_create(created, 9001)))
    stack.enter_context(
        patch(f"{_SVC}.PaymentApplicationLine.create", new=line_create or AsyncMock(return_value=None))
    )
    stack.enter_context(patch.object(svc, "_validate_lines", new=AsyncMock(return_value=Decimal("100"))))
    stack.enter_context(patch.object(svc, "get_user_info", new=AsyncMock(return_value={"name": "制单人"})))
    stack.enter_context(patch.object(svc, "get_by_id", new=AsyncMock(return_value="response")))
    stack.enter_context(patch(f"{_SVC}.Payable.get", new=AsyncMock(return_value=_payable())))
    stack.enter_context(
        patch.object(
            svc._open_amount, "max_request_for_payable", new=AsyncMock(return_value=Decimal("500"))
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit",
            new=AsyncMock(return_value=None),
        )
    )
    await svc.create_application(1, data, created_by=7)
    return created


# ── 建单：表头随来源带入 ──


@pytest.mark.asyncio
async def test_create_inherits_currency_buyer_prepay_account_and_terms_from_order():
    terms = AsyncMock(return_value="账期结算 30天")
    with ExitStack() as stack:
        _patch_sources(stack, orders=(_order(),))
        stack.enter_context(patch(_TERMS, new=terms))
        created = await _run_create(_create_payload(), stack)

    assert created["currency"] == "USD"
    assert created["exchange_rate"] == Decimal("7.1000")
    assert created["buyer_id"] == 8
    assert created["buyer_name"] == "李四"
    assert created["bank_account_id"] == 77
    assert created["payment_terms"] == "账期结算 30天"
    terms.assert_awaited_once_with(1, supplier_id=5, purchase_order_id=501)


@pytest.mark.asyncio
async def test_create_explicit_currency_without_rate_does_not_reuse_source_rate():
    with ExitStack() as stack:
        _patch_sources(stack, orders=(_order(),))
        stack.enter_context(patch(_TERMS, new=AsyncMock(return_value=None)))
        created = await _run_create(_create_payload(currency="EUR"), stack)

    assert created["currency"] == "EUR"
    assert created["exchange_rate"] == Decimal("1")
    # 采购员没传仍随来源订单带入
    assert created["buyer_name"] == "李四"


@pytest.mark.asyncio
async def test_create_explicit_buyer_id_without_name_resolves_user_name():
    user = SimpleNamespace(id=12, full_name="王五", username="wangwu")
    with ExitStack() as stack:
        _patch_sources(stack, orders=(_order(),))
        stack.enter_context(patch(_TERMS, new=AsyncMock(return_value=None)))
        stack.enter_context(
            patch(
                "infra.services.user_service.UserService.get_user_by_id",
                new=AsyncMock(return_value=user),
            )
        )
        created = await _run_create(_create_payload(buyerId=12), stack)

    assert created["buyer_id"] == 12
    assert created["buyer_name"] == "王五"


@pytest.mark.asyncio
async def test_create_goods_lines_take_buyer_from_order_via_receipt_and_terms_from_payable():
    terms = AsyncMock(return_value="不应被调用")
    with ExitStack() as stack:
        _patch_sources(
            stack,
            payables=(_payable(),),
            receipts=(SimpleNamespace(id=31, purchase_order_id=501, currency=None, buyer_id=None, buyer_name=None),),
            orders=(_order(currency="CNY", exchange_rate=Decimal("1")),),
        )
        stack.enter_context(patch(_TERMS, new=terms))
        created = await _run_create(_goods_payload(), stack)

    assert created["buyer_id"] == 8
    assert created["buyer_name"] == "李四"
    # 货款申请不是预付，不取订单的预付款账户
    assert created["bank_account_id"] is None
    # 付款条件先取应付单落库的文本
    assert created["payment_terms"] == "月结 30天"
    terms.assert_not_awaited()


@pytest.mark.asyncio
async def test_create_milestone_payable_resolves_order_through_milestone():
    with ExitStack() as stack:
        _patch_sources(
            stack,
            payables=(_payable(source_type="订单里程碑", source_id=900),),
            milestones=(SimpleNamespace(id=900, purchase_order_id=501),),
            orders=(_order(),),
        )
        stack.enter_context(patch(_TERMS, new=AsyncMock(return_value=None)))
        created = await _run_create(_goods_payload(), stack)

    assert created["buyer_id"] == 8
    assert created["currency"] == "USD"


@pytest.mark.asyncio
async def test_create_without_source_keeps_cny_default():
    with ExitStack() as stack:
        _patch_sources(stack)
        stack.enter_context(patch(_TERMS, new=AsyncMock(return_value=None)))
        created = await _run_create(_goods_payload(), stack)

    assert created["currency"] == "CNY"
    assert created["exchange_rate"] == Decimal("1")
    assert created["buyer_id"] is None


@pytest.mark.asyncio
async def test_create_rejects_mixed_currency_sources():
    payables = (_payable(id=31, source_id=31), _payable(id=32, payable_code="YF-32", source_id=32))
    receipts = (
        SimpleNamespace(id=31, purchase_order_id=501, currency=None, buyer_id=None),
        SimpleNamespace(id=32, purchase_order_id=502, currency=None, buyer_id=None),
    )
    orders = (_order(), _order(id=502, currency="EUR", exchange_rate=Decimal("7.8")))
    with ExitStack() as stack:
        _patch_sources(stack, payables=payables, receipts=receipts, orders=orders)
        with pytest.raises(BusinessLogicError, match="币种或汇率不一致"):
            await _run_create(_goods_payload(), stack)


@pytest.mark.asyncio
async def test_create_takes_supplier_default_payee_account_when_missing():
    with ExitStack() as stack:
        _patch_sources(stack, orders=(_order(),))
        stack.enter_context(patch(_TERMS, new=AsyncMock(return_value=None)))
        created = await _run_create(_create_payload(), stack, supplier=_supplier_with_default_account())

    assert created["supplier_account_name"] == "甲供应商"
    assert created["supplier_bank_name"] == "工行"
    assert created["supplier_bank_account"] == "6222"


@pytest.mark.asyncio
async def test_create_keeps_explicit_payee_account_over_supplier_default():
    supplier = AsyncMock(return_value=_supplier_with_default_account())
    with ExitStack() as stack:
        _patch_sources(stack, orders=(_order(),))
        stack.enter_context(patch(_TERMS, new=AsyncMock(return_value=None)))
        created = await _run_create(
            _create_payload(supplierAccountName="指定户名", supplierBankName="指定行", supplierBankAccount="0001"),
            stack,
            supplier=supplier,
        )

    assert created["supplier_account_name"] == "指定户名"
    assert created["supplier_bank_account"] == "0001"
    supplier.assert_not_awaited()


@pytest.mark.asyncio
async def test_create_employee_advance_does_not_fill_supplier_payee_account():
    supplier = AsyncMock(return_value=_supplier_with_default_account())
    with ExitStack() as stack:
        _patch_sources(stack, orders=(_order(),))
        stack.enter_context(patch(_TERMS, new=AsyncMock(return_value=None)))
        created = await _run_create(
            _create_payload(paymentMethod="员工垫付", advancePayeeId=8, advancePayeeName="李四"),
            stack,
            supplier=supplier,
        )

    assert created["supplier_account_name"] is None
    assert created["advance_payee_id"] == 8
    supplier.assert_not_awaited()


# ── 建单 / 保存：行号 ──


@pytest.mark.asyncio
async def test_create_line_no_explicit_or_by_position():
    lines = [
        {"sourceType": "purchase_order", "sourceId": 501, "lineKind": "prepayment", "requestAmount": "60", "materialName": "钢板", "lineNo": 4},
        {"sourceType": "purchase_order", "sourceId": 501, "lineKind": "prepayment", "requestAmount": "40", "materialName": "圆钢"},
    ]
    with ExitStack() as stack:
        _patch_sources(stack, orders=(_order(),))
        stack.enter_context(patch(_TERMS, new=AsyncMock(return_value=None)))
        line_create = AsyncMock(return_value=None)
        await _run_create(_create_payload(items=lines), stack, line_create=line_create)

    assert [call.kwargs["line_no"] for call in line_create.await_args_list] == [4, 2]


@pytest.mark.asyncio
async def test_expand_payable_line_resets_line_numbers():
    svc = PaymentApplicationService()
    expanded = [
        PaymentApplicationCreate.model_validate(
            {
                "supplierId": 5,
                "supplierName": "甲供应商",
                "paymentReason": "请款",
                "items": [{"sourceType": "payable", "requestAmount": "1", "materialName": "A"}],
            }
        ).items[0]
    ]
    source_line = PaymentApplicationCreate.model_validate(
        {
            "supplierId": 5,
            "supplierName": "甲供应商",
            "paymentReason": "请款",
            "items": [{"sourceType": "payable", "payableId": 31, "requestAmount": "90"}],
        }
    ).items[0]
    with patch(f"{_SVC}.Payable.get_or_none", new=AsyncMock(return_value=_payable())), patch(
        "apps.kuaizhizao.services.payment_application_line_materials.lines_for_payable",
        new=AsyncMock(return_value=expanded),
    ):
        out = await svc._expand_items_with_source_materials(
            1,
            [
                source_line.model_copy(update={"line_no": 1}),
                source_line.model_copy(update={"line_no": 2}),
            ],
        )

    # 两条来源行各展开成一行，原来带的行号 1 / 2 已对不上位置
    assert [row.line_no for row in out] == [None, None]


# ── 保存：收款账户仍为空时取供应商默认结算账户 ──


@pytest.mark.asyncio
async def test_update_fills_supplier_default_payee_account_before_asserting():
    svc = PaymentApplicationService()
    app = _AppStub(
        id=9001,
        tenant_id=1,
        payment_reason="请款",
        payment_method="银行转账",
        supplier_id=5,
        supplier_account_name=None,
        supplier_bank_name=None,
        supplier_bank_account=None,
        advance_payee_id=None,
        advance_payee_name=None,
        department_id=3,
        department_name="采购部",
    )
    data = PaymentApplicationUpdate.model_validate({"paymentReason": "请款", "notes": "改备注"})
    with patch(f"{_SVC}.PaymentApplication.get_or_none", new=AsyncMock(return_value=app)), patch(
        f"{_SVC}.assert_payment_application_capability", new=lambda *a, **k: None
    ), patch(
        "apps.master_data.models.supplier.Supplier.get_or_none",
        new=AsyncMock(return_value=_supplier_with_default_account()),
    ), patch.object(svc, "get_user_info", new=AsyncMock(return_value={"name": "张三"})), patch.object(
        svc, "get_by_id", new=AsyncMock(return_value="response")
    ):
        await svc.update_application(1, 9001, data, updated_by=7)

    assert app.saved["supplier_account_name"] == "甲供应商"
    assert app.saved["supplier_bank_name"] == "工行"
    assert app.saved["supplier_bank_account"] == "6222"


@pytest.mark.asyncio
async def test_update_partially_entered_payee_account_still_rejected():
    svc = PaymentApplicationService()
    app = _AppStub(
        id=9001,
        tenant_id=1,
        payment_reason="请款",
        payment_method="银行转账",
        supplier_id=5,
        supplier_account_name="只填了户名",
        supplier_bank_name=None,
        supplier_bank_account=None,
        advance_payee_id=None,
        advance_payee_name=None,
    )
    supplier = AsyncMock(return_value=_supplier_with_default_account())
    with patch(f"{_SVC}.PaymentApplication.get_or_none", new=AsyncMock(return_value=app)), patch(
        f"{_SVC}.assert_payment_application_capability", new=lambda *a, **k: None
    ), patch("apps.master_data.models.supplier.Supplier.get_or_none", new=supplier):
        with pytest.raises(ValidationError, match="请选择完整的收款账户"):
            await svc.update_application(
                1,
                9001,
                PaymentApplicationUpdate.model_validate({"paymentReason": "请款"}),
                updated_by=7,
            )
    supplier.assert_not_awaited()


# ── 申请 → 付款单 ──


def _push_app(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=9001,
        tenant_id=1,
        application_code="FKSQ-1",
        supplier_id=5,
        supplier_name="甲供应商",
        payment_method="银行转账",
        bank_account_id=77,
        supplier_account_name="甲供应商",
        supplier_bank_name="工行",
        supplier_bank_account="6222",
        advance_payee_id=None,
        advance_payee_name=None,
        expected_payment_date=date(2026, 12, 20),
        require_payment_voucher=True,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _push_line(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=1,
        line_no=1,
        request_amount=Decimal("100"),
        paid_amount=Decimal("0"),
        line_kind="goods",
        payable_id=31,
        payable_code="YF-31",
        source_type="purchase_receipt",
        source_id=31,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


async def _run_push(
    app: SimpleNamespace,
    stack: ExitStack,
    data: Any = None,
    *,
    lines: Optional[List[Any]] = None,
    relations_out: Optional[List[Any]] = None,
):
    created: Dict[str, Any] = {}
    validated: Dict[str, Any] = {}
    relations: List[Any] = relations_out if relations_out is not None else []
    line_rows = list(lines) if lines is not None else [_push_line()]

    class _BankAccountService:
        async def validate_voucher_account(self, tenant_id, *, payment_method, bank_account_id):
            validated.update(tenant_id=tenant_id, payment_method=payment_method, bank_account_id=bank_account_id)

    async def _allocate_code(_tenant_id):
        return "FK001"

    class _RelationService:
        def __init__(self) -> None:
            self._seen: set[tuple[Any, ...]] = set()

        async def create_relation(self, **kwargs):
            data = kwargs.get("relation_data")
            key = (
                getattr(data, "source_type", None),
                getattr(data, "source_id", None),
                getattr(data, "target_type", None),
                getattr(data, "target_id", None),
            )
            if key in self._seen:
                raise BusinessLogicError("关联关系已存在")
            self._seen.add(key)
            relations.append(kwargs)

    class _PullService:
        async def create_pull_relation(self, **kwargs):
            relations.append(kwargs)

    def _import_pro_attr(module: str, name: str):
        if name == "allocate_payment_code":
            return _allocate_code
        if name == "BankAccountService":
            return _BankAccountService
        raise AssertionError(f"unexpected pro attr {module}.{name}")

    snapshot_calls: List[Dict[str, Any]] = []
    pull_lines: List[Dict[str, Any]] = []

    async def _resolve_voucher_snapshot(_tenant_id, **kwargs):
        snapshot_calls.append(kwargs)
        return {
            "currency_code": "CNY", "exchange_rate": Decimal("1"), "due_date": date(2026, 12, 20),
            "department_id": 3, "department_name": "采购部", "buyer_id": 9, "buyer_name": "王采购",
            "operator_id": 7, "operator_name": "张三",
        }

    async def _create_pull_line(**kwargs):
        pull_lines.append(kwargs)

    stack.enter_context(patch(f"{_PUSH}.PaymentApplication.get_or_none", new=AsyncMock(return_value=app)))
    stack.enter_context(patch(f"{_PUSH}.assert_payment_application_capability", new=lambda *a, **k: None))
    stack.enter_context(patch(f"{_PUSH}.PaymentApplicationLine.filter", new=lambda *a, **k: _Q(line_rows)))
    stack.enter_context(patch(f"{_PUSH}.import_pro_attr", new=_import_pro_attr))
    stack.enter_context(patch(f"{_PUSH}.in_transaction", new=lambda: _FakeTx()))
    stack.enter_context(patch(f"{_PUSH}.Payment.create", new=_capture_create(created, 3001)))
    stack.enter_context(patch(f"{_PUSH}.resolve_voucher_snapshot", new=_resolve_voucher_snapshot))
    stack.enter_context(patch(f"{_PUSH}.PaymentPullLine.create", new=_create_pull_line))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService",
            new=_RelationService,
        )
    )
    stack.enter_context(patch(f"{_PUSH}.PaymentPullService", new=_PullService))
    if data is None:
        data = SimpleNamespace(
            line_ids=None, payment_method=None, payment_date=None, bank_account_id=None, notes=None
        )
    result = await PaymentApplicationPushService().push_to_payment(
        1, 9001, data, SimpleNamespace(id=7, full_name="张三", username="zhangsan")
    )
    return created, validated, result, snapshot_calls, pull_lines


@pytest.mark.asyncio
async def test_push_carries_counterparty_account_expected_date_and_bank_account():
    with ExitStack() as stack:
        created, validated, result, _snapshot, _lines = await _run_push(_push_app(), stack)

    assert created["payment_date"] == date(2026, 12, 20)
    assert created["bank_account_id"] == 77
    assert validated["bank_account_id"] == 77
    assert created["counterparty_account_name"] == "甲供应商"
    assert created["counterparty_bank_name"] == "工行"
    assert created["counterparty_bank_account"] == "6222"
    assert created["advance_payee_id"] is None
    assert created["require_payment_voucher"] is True
    # 申请附件不带过去：付款单附件是付款凭证的存放处，带了会让「必须上传付款凭证」形同虚设
    assert "attachments" not in created
    assert result["payment_code"] == "FK001"


@pytest.mark.asyncio
async def test_push_writes_header_snapshot_and_one_application_pull_line():
    """批次 6-2：下推付款单的表头快照随付款申请解析，加载明细行一行（来源 = 付款申请）。"""
    with ExitStack() as stack:
        created, _validated, _result, snapshot_calls, pull_lines = await _run_push(_push_app(), stack)

    assert len(snapshot_calls) == 1
    assert snapshot_calls[0]["kind"] == "payment"
    assert snapshot_calls[0]["sources"] == [("payment_application", 9001)]
    assert snapshot_calls[0]["voucher_date"] == date(2026, 12, 20)
    assert created["currency_code"] == "CNY"
    assert created["exchange_rate"] == Decimal("1")
    assert created["due_date"] == date(2026, 12, 20)
    assert created["department_id"] == 3
    assert created["buyer_id"] == 9
    assert created["buyer_name"] == "王采购"
    assert created["operator_id"] == 7
    assert created["operator_name"] == "张三"
    assert pull_lines == [{
        "tenant_id": 1,
        "payment_id": 3001,
        "line_no": 1,
        "source_type": "payment_application",
        "source_id": 9001,
        "source_code": "FKSQ-1",
        "amount": Decimal("100"),
        "line_kind": "goods",
    }]


@pytest.mark.asyncio
async def test_push_request_overrides_application_defaults():
    data = SimpleNamespace(
        line_ids=None, payment_method="银行转账", payment_date=date(2026, 12, 25), bank_account_id=99, notes=None
    )
    with ExitStack() as stack:
        created, validated, _result, _snapshot, _lines = await _run_push(_push_app(), stack, data)

    assert created["payment_date"] == date(2026, 12, 25)
    assert created["bank_account_id"] == 99
    assert validated["bank_account_id"] == 99


@pytest.mark.asyncio
async def test_push_employee_advance_carries_payee_and_drops_supplier_account():
    app = _push_app(payment_method="员工垫付", advance_payee_id=8, advance_payee_name="李四")
    with ExitStack() as stack:
        created, _, _result, _snapshot, _lines = await _run_push(app, stack)

    assert created["advance_payee_id"] == 8
    assert created["advance_payee_name"] == "李四"
    assert created["counterparty_account_name"] is None
    assert created["counterparty_bank_name"] is None
    assert created["counterparty_bank_account"] is None


@pytest.mark.asyncio
async def test_push_employee_advance_without_payee_is_rejected():
    app = _push_app(payment_method="员工垫付", advance_payee_id=None, advance_payee_name=None)
    with ExitStack() as stack:
        with pytest.raises(ValidationError, match="员工垫付须指定领款人"):
            await _run_push(app, stack)


@pytest.mark.asyncio
async def test_push_prepayment_same_po_lines_link_order_once():
    """同一采购订单多行预付申请，下推只记一条「订单→付款单」，避免关联关系已存在。"""
    lines = [
        _push_line(
            id=i,
            line_no=i,
            line_kind="prepayment",
            payable_id=None,
            payable_code=None,
            source_type="purchase_order",
            source_id=6006,
            source_code="CG202612050006",
            request_amount=Decimal("100"),
        )
        for i in range(1, 5)
    ]
    relations: List[Any] = []
    with ExitStack() as stack:
        _created, _validated, result, _snapshot, _lines = await _run_push(
            _push_app(), stack, lines=lines, relations_out=relations
        )

    po_links = [
        r
        for r in relations
        if getattr(r.get("relation_data"), "source_type", None) == "purchase_order"
    ]
    assert len(po_links) == 1
    assert po_links[0]["relation_data"].source_id == 6006
    assert po_links[0]["relation_data"].target_type == "payment"
    assert result["settlement_type"] == "prepayment"
    assert result["total_amount"] == 400.0


# ── 取单：来源解析与表头回填 ──


@pytest.mark.asyncio
async def test_department_from_milestone_payable_resolves_order_through_milestone():
    with ExitStack() as stack:
        _patch_sources(
            stack,
            payables=(_payable(source_type="订单里程碑", source_id=900),),
            milestones=(SimpleNamespace(id=900, purchase_order_id=501),),
            orders=(_order(department_id=3, department_name="采购一部"),),
        )
        department = await _department_payload_from_payable(1, _payable(source_type="订单里程碑", source_id=900))

    assert department == {"department_id": 3, "department_name": "采购一部"}


@pytest.mark.asyncio
async def test_department_from_unresolvable_payable_keeps_blocking_message():
    with ExitStack() as stack:
        _patch_sources(stack, payables=(_payable(source_type="手工", source_id=None),))
        with pytest.raises(BusinessLogicError, match="无法解析申请部门"):
            await _department_payload_from_payable(1, _payable(source_type="手工", source_id=None))


def test_preview_po_header_aliases_expose_both_key_styles():
    out = _preview_po_header_aliases({"invoice_status": "已到", "payment_method": "银行转账"})

    assert out == {
        "invoice_status": "已到",
        "invoiceStatus": "已到",
        "payment_method": "银行转账",
        "paymentMethod": "银行转账",
    }


@pytest.mark.asyncio
async def test_order_header_maps_employee_advance_and_carries_payee():
    order = _order(payment_method_code="employee_advance", advance_payee_id=8, advance_payee_name="李四")
    with patch(
        "apps.kuaizhizao.services.payment_application_po_header.resolve_invoice_status_from_purchase_order",
        new=AsyncMock(return_value="未到"),
    ):
        payload = await payment_application_header_from_purchase_order(1, order)

    assert payload == {
        "invoice_status": "未到",
        "payment_method": "员工垫付",
        "advance_payee_id": 8,
        "advance_payee_name": "李四",
    }


@pytest.mark.asyncio
async def test_milestone_payable_terms_lookup_does_not_filter_soft_delete():
    """里程碑模型没有软删列：应付快照按订单里程碑取来源时不得带 deleted_at 过滤。"""
    recorded: Dict[str, Any] = {}

    async def _recorder(**kwargs):
        recorded.update(kwargs)
        return SimpleNamespace(purchase_order_id=501)

    async def _no_order(*_args, **_kwargs):
        return None

    with patch(
        "apps.kuaizhizao.models.purchase_order_milestone.PurchaseOrderMilestone.get_or_none", new=_recorder
    ), patch(
        "apps.kuaizhizao.models.purchase_order.PurchaseOrder.get_or_none", new=_no_order
    ):
        from apps.kuaizhizao.finance.services.finance_partner_snapshot import load_payable_source

        header = await load_payable_source(1, source_type="订单里程碑", source_id=900)

    assert header is None
    assert recorded == {"tenant_id": 1, "id": 900}


# ── 供应商默认结算账户 / 明细响应键 ──


def test_default_partner_settlement_account_prefers_flagged_default():
    entity = _supplier_with_default_account()

    assert default_partner_settlement_account(entity) == {
        "account_name": "甲供应商",
        "bank_name": "工行",
        "bank_account": "6222",
        "is_default": True,
    }


def test_default_partner_settlement_account_incomplete_or_empty_returns_none():
    only_name = SimpleNamespace(settlement_accounts=[{"accountName": "只有户名", "isDefault": True}])
    flagged_incomplete = SimpleNamespace(
        settlement_accounts=[
            {"accountName": "甲", "bankName": "工行", "bankAccount": "111"},
            {"accountName": "缺账号", "bankName": "建行", "isDefault": True},
        ]
    )

    assert default_partner_settlement_account(SimpleNamespace(settlement_accounts=None)) is None
    assert default_partner_settlement_account(only_name) is None
    # 标了默认的那条三要素不齐，不退而取别的账户
    assert default_partner_settlement_account(flagged_incomplete) is None


def test_line_response_serializes_camel_case_keys_the_page_reads():
    row = SimpleNamespace(
        id=1,
        line_no=3,
        source_type="payable",
        source_id=31,
        source_code="YF-31",
        payable_id=31,
        payable_code="YF-31",
        line_kind="goods",
        request_amount=Decimal("100"),
        material_name="钢板",
        material_spec=None,
        quantity=Decimal("1"),
        material_unit="吨",
        source_line_id=71,
        tax_rate=Decimal("13"),
        notes=None,
        paid_amount=Decimal("40"),
        max_request_amount=Decimal("300"),
    )

    dumped = PaymentApplicationLineResponse.model_validate(row, from_attributes=True).model_dump(by_alias=True)

    assert dumped["lineNo"] == 3
    assert dumped["paidAmount"] == Decimal("40")
    assert dumped["maxRequestAmount"] == Decimal("300")
    assert "line_no" not in dumped and "paid_amount" not in dumped


def test_header_response_exposes_new_fields_in_camel_case():
    from datetime import datetime

    from apps.kuaizhizao.schemas.payment_application import PaymentApplicationResponse

    app = SimpleNamespace(
        id=9001,
        uuid="u-1",
        tenant_id=1,
        application_code="FKSQ-1",
        supplier_id=5,
        supplier_name="甲供应商",
        application_kind="prepayment",
        application_date=date(2026, 12, 6),
        expected_payment_date=date(2026, 12, 20),
        applicant_id=7,
        applicant_name="制单人",
        department_id=3,
        department_name="采购部",
        buyer_id=8,
        buyer_name="李四",
        currency="USD",
        exchange_rate=Decimal("7.1"),
        bank_account_id=77,
        total_request_amount=Decimal("100"),
        paid_amount=Decimal("0"),
        remaining_amount=Decimal("100"),
        status="草稿",
        review_status="PENDING",
        reviewer_id=None,
        reviewer_name=None,
        review_time=None,
        review_remarks=None,
        supplier_account_name="甲供应商",
        supplier_bank_name="工行",
        supplier_bank_account="6222",
        payment_reason="请款",
        payment_method="银行转账",
        advance_payee_id=None,
        advance_payee_name=None,
        invoice_status="已到",
        tax_rate=Decimal("13"),
        payment_terms="账期结算 30天",
        notes=None,
        require_payment_voucher=False,
        attachments=None,
        created_at=datetime(2026, 12, 6, 9, 0, 0),
        updated_at=datetime(2026, 12, 6, 9, 0, 0),
        created_by_name="制单人",
        updated_by_name="制单人",
    )

    dumped = PaymentApplicationResponse.model_validate(app, from_attributes=True).model_dump(by_alias=True)

    assert dumped["currency"] == "USD"
    assert dumped["exchangeRate"] == Decimal("7.1")
    assert dumped["bankAccountId"] == 77
    assert dumped["buyerId"] == 8
    assert dumped["buyerName"] == "李四"
    assert dumped["paymentTerms"] == "账期结算 30天"

    # 字段权限脱敏走 model_dump() → model.__class__(**masked)：按字段名重建，补了别名也不受影响
    rebuilt = PaymentApplicationResponse(**PaymentApplicationResponse.model_validate(app, from_attributes=True).model_dump())

    assert rebuilt.buyer_id == 8
    assert rebuilt.bank_account_id == 77
    assert rebuilt.exchange_rate == Decimal("7.1")
