"""付款单加载明细校验（单元）。"""

import pytest

from decimal import Decimal
from types import SimpleNamespace

from apps.kuaizhizao.finance.constants.payment_method import (
    assert_prepayment_offset_payment_contract,
)
from apps.kuaizhizao.finance.services.payment_pull_service import (
    PaymentPullService,
    prepayment_offset_po_coverage_error,
)
from apps.kuaizhizao.finance.services.receipt_pull_service import ReceiptPullService
from infra.exceptions.exceptions import BusinessLogicError, ValidationError


def test_prepayment_offset_contract_requires_normal_and_payable_lines():
    with pytest.raises(ValidationError, match="普通付款"):
        assert_prepayment_offset_payment_contract(
            payment_method="预付抵扣",
            settlement_type="prepayment",
            pull_lines=[],
        )
    with pytest.raises(ValidationError, match="须加载"):
        assert_prepayment_offset_payment_contract(
            payment_method="预付抵扣",
            settlement_type="normal",
            pull_lines=[],
            offset_prepayment_lines=[{"prepayment_payment_id": 1, "amount": 1}],
        )
    with pytest.raises(ValidationError, match="预付款明细"):
        assert_prepayment_offset_payment_contract(
            payment_method="预付抵扣",
            settlement_type="normal",
            pull_lines=[{"source_type": "payable", "source_id": 1}],
            offset_prepayment_lines=[],
        )
    with pytest.raises(ValidationError, match="采购订单"):
        assert_prepayment_offset_payment_contract(
            payment_method="预付抵扣",
            settlement_type="normal",
            pull_lines=[{"source_type": "purchase_order", "source_id": 1}],
            offset_prepayment_lines=[{"prepayment_payment_id": 1, "amount": 1}],
        )
    with pytest.raises(ValidationError, match="仅支持应付"):
        assert_prepayment_offset_payment_contract(
            payment_method="预付抵扣",
            settlement_type="normal",
            pull_lines=[{"source_type": "payment_application", "source_id": 1}],
            offset_prepayment_lines=[{"prepayment_payment_id": 1, "amount": 1}],
        )


def test_normalize_source_ids_dedupes():
    svc = PaymentPullService()
    assert svc._normalize_source_ids([3, 3, 5]) == [3, 5]


def test_normalize_source_ids_requires_one():
    svc = PaymentPullService()
    with pytest.raises(BusinessLogicError):
        svc._normalize_source_ids([])


@pytest.mark.asyncio
async def test_validate_pull_lines_rejects_mixed_sources():
    svc = PaymentPullService()
    lines = [
        SimpleNamespace(source_type="payable", source_id=1, amount=Decimal("10")),
        SimpleNamespace(source_type="payment_application", source_id=2, amount=Decimal("10")),
    ]
    with pytest.raises(BusinessLogicError, match="不可混选"):
        await svc.validate_pull_lines_for_create(
            1,
            pull_lines=lines,
            total_amount=Decimal("20"),
        )


@pytest.mark.asyncio
async def test_validate_pull_lines_total_must_match():
    svc = PaymentPullService()
    lines = [
        SimpleNamespace(source_type="payable", source_id=1, amount=Decimal("10")),
    ]
    with pytest.raises(BusinessLogicError, match="明细合计"):
        await svc.validate_pull_lines_for_create(
            1,
            pull_lines=lines,
            total_amount=Decimal("15"),
        )


@pytest.mark.asyncio
async def test_validate_pull_lines_purchase_order_requires_prepayment():
    svc = PaymentPullService()
    lines = [
        SimpleNamespace(source_type="purchase_order", source_id=1, amount=Decimal("10")),
    ]
    with pytest.raises(BusinessLogicError, match="预付款"):
        await svc.validate_pull_lines_for_create(
            1,
            pull_lines=lines,
            total_amount=Decimal("10"),
            settlement_type="normal",
        )


@pytest.mark.asyncio
async def test_validate_pull_lines_accepts_dict_payable_line(monkeypatch):
    svc = PaymentPullService()

    async def _allow(**_kwargs):
        return {}

    monkeypatch.setattr(svc, "assert_pull_create_allowed", _allow)

    lines = [{"source_type": "payable", "source_id": 101, "amount": Decimal("80.00")}]
    preview = await svc.validate_pull_lines_for_create(
        1,
        pull_lines=lines,
        total_amount=Decimal("80.00"),
    )
    assert preview == {}


@pytest.mark.asyncio
async def test_validate_pull_lines_accepts_multi_payable_total(monkeypatch):
    svc = PaymentPullService()

    async def _allow(**_kwargs):
        return {}

    monkeypatch.setattr(svc, "assert_pull_create_allowed", _allow)

    lines = [
        SimpleNamespace(source_type="payable", source_id=101, amount=Decimal("50.00")),
        SimpleNamespace(source_type="payable", source_id=102, amount=Decimal("30.00")),
    ]
    preview = await svc.validate_pull_lines_for_create(
        1,
        pull_lines=lines,
        total_amount=Decimal("80.00"),
    )
    assert preview == {}


def test_normal_payment_requires_settlement_source_flags():
    svc = PaymentPullService()
    prepay = SimpleNamespace(settlement_type="prepayment", unsettled_amount=Decimal("100"), settled_amount=Decimal("0"))
    assert svc.normal_payment_requires_settlement_source_before_confirm(prepay) is False

    merged = SimpleNamespace(settlement_type="normal", unsettled_amount=Decimal("0"), settled_amount=Decimal("100"))
    assert svc.normal_payment_requires_settlement_source_before_confirm(merged) is False

    draft = SimpleNamespace(settlement_type="normal", unsettled_amount=Decimal("100"), settled_amount=Decimal("0"))
    assert svc.normal_payment_requires_settlement_source_before_confirm(draft) is True


@pytest.mark.asyncio
async def test_resolve_payable_settlement_fallback_when_application_lines_marked_paid(
    monkeypatch,
):
    """补核销：申请行 paid 已满但应付未核销时，仍按待核销与应付剩余分摊。"""
    svc = PaymentPullService()
    payment = SimpleNamespace(
        settlement_type="normal",
        unsettled_amount=Decimal("10000"),
        total_amount=Decimal("10000"),
    )
    app_line = SimpleNamespace(
        id=1,
        payable_id=99,
        line_kind="goods",
        request_amount=Decimal("10000"),
        paid_amount=Decimal("10000"),
    )

    async def _payable_get(**_kwargs):
        return SimpleNamespace(remaining_amount=Decimal("10000"))

    monkeypatch.setattr(
        "apps.kuaizhizao.finance.services.payment_pull_service.Payable.get_or_none",
        _payable_get,
    )

    amounts = await svc._resolve_payable_settlement_amounts_from_application(
        1,
        lines=[app_line],
        pay_basis=Decimal("10000"),
        payment=payment,
    )
    assert amounts == {99: Decimal("10000")}


def test_normal_receipt_requires_settlement_source_flags():
    svc = ReceiptPullService()
    prepay = SimpleNamespace(settlement_type="prepayment", unsettled_amount=Decimal("50"), settled_amount=Decimal("0"))
    assert svc.normal_receipt_requires_settlement_source_before_confirm(prepay) is False

    merged = SimpleNamespace(settlement_type="normal", unsettled_amount=Decimal("0"), settled_amount=Decimal("50"))
    assert svc.normal_receipt_requires_settlement_source_before_confirm(merged) is False

    draft = SimpleNamespace(settlement_type="normal", unsettled_amount=Decimal("50"), settled_amount=Decimal("0"))
    assert svc.normal_receipt_requires_settlement_source_before_confirm(draft) is True


def test_offset_allows_payable_without_purchase_order():
    assert (
        prepayment_offset_po_coverage_error(
            prep_by_po={11: Decimal("400")},
            unlinked_prep=Decimal("0"),
            payable_by_po={},
            unlinked_payable=Decimal("400"),
            offset_total=Decimal("400"),
        )
        is None
    )


def test_offset_rejects_cross_purchase_order():
    message = prepayment_offset_po_coverage_error(
        prep_by_po={22: Decimal("400")},
        unlinked_prep=Decimal("0"),
        payable_by_po={11: Decimal("400")},
        unlinked_payable=Decimal("0"),
        offset_total=Decimal("400"),
    )
    assert message == "各采购订单下预付款抵扣合计须不少于同订单应付抵扣合计"


def test_offset_allows_multi_prep_pool_same_payable_po():
    """同应付订单：本分订单预付不足时，可用其它订单预付补足。"""
    assert (
        prepayment_offset_po_coverage_error(
            prep_by_po={3: Decimal("50"), 2: Decimal("100")},
            unlinked_prep=Decimal("0"),
            payable_by_po={3: Decimal("150")},
            unlinked_payable=Decimal("0"),
            offset_total=Decimal("150"),
        )
        is None
    )


def test_offset_rejects_unlinked_prepayment_against_linked_payable():
    message = prepayment_offset_po_coverage_error(
        prep_by_po={},
        unlinked_prep=Decimal("400"),
        payable_by_po={11: Decimal("400")},
        unlinked_payable=Decimal("0"),
        offset_total=Decimal("400"),
    )
    assert message == "预付款单未关联采购订单，不能抵扣已关联采购订单的应付单"


def test_offset_allows_both_sides_without_purchase_order():
    assert (
        prepayment_offset_po_coverage_error(
            prep_by_po={},
            unlinked_prep=Decimal("80"),
            payable_by_po={},
            unlinked_payable=Decimal("80"),
            offset_total=Decimal("80"),
        )
        is None
    )


def test_offset_linked_payable_keeps_its_prepayment_before_unlinked():
    assert (
        prepayment_offset_po_coverage_error(
            prep_by_po={11: Decimal("150")},
            unlinked_prep=Decimal("0"),
            payable_by_po={11: Decimal("100")},
            unlinked_payable=Decimal("50"),
            offset_total=Decimal("150"),
        )
        is None
    )
    message = prepayment_offset_po_coverage_error(
        prep_by_po={11: Decimal("100")},
        unlinked_prep=Decimal("0"),
        payable_by_po={11: Decimal("100")},
        unlinked_payable=Decimal("50"),
        offset_total=Decimal("100"),
    )
    assert message == "未关联采购订单的应付抵扣金额超过可用预付余额"


@pytest.mark.asyncio
async def test_resolve_purchase_order_skips_partner_statement(monkeypatch):
    from apps.kuaizhizao.finance.constants.finance_source_types import (
        PAYABLE_SOURCE_PARTNER_STATEMENT,
    )
    from apps.kuaizhizao.finance.services.payable_prepayment_apply_service import (
        PayablePrepaymentApplyService,
    )

    payable = SimpleNamespace(
        source_type=PAYABLE_SOURCE_PARTNER_STATEMENT,
        source_id=6,
    )

    async def fake_payable_get(**_kwargs):
        return payable

    async def fail_doc_rel_filter(**_kwargs):
        raise AssertionError("往来对账单应付不得解析采购订单")

    monkeypatch.setattr(
        "apps.kuaizhizao.finance.services.payable_prepayment_apply_service.Payable.get_or_none",
        fake_payable_get,
    )
    monkeypatch.setattr(
        "apps.kuaizhizao.finance.services.payable_prepayment_apply_service.DocumentRelation.filter",
        fail_doc_rel_filter,
    )

    po_id = await PayablePrepaymentApplyService().resolve_purchase_order_id_for_payable(1, 99)
    assert po_id is None


def test_offset_allows_statement_payable_with_other_po_prep():
    """对账单级应付无订单：可用同厂商另一订单预付部分抵扣。"""
    assert (
        prepayment_offset_po_coverage_error(
            prep_by_po={3: Decimal("1000")},
            unlinked_prep=Decimal("0"),
            payable_by_po={},
            unlinked_payable=Decimal("1000"),
            offset_total=Decimal("1000"),
        )
        is None
    )
