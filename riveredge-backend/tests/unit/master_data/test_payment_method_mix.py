from decimal import Decimal

import pytest

from apps.master_data.config.payment_method_mix import (
    PARTNER_MIXED_PAYMENT_METHOD,
    format_payment_method_mix_label_zh,
    normalize_payment_method_mix,
    validate_payment_method_mix,
)


def test_mixed_requires_percents_sum_100():
    code, wire, acc = normalize_payment_method_mix(
        PARTNER_MIXED_PAYMENT_METHOD, 60, 40
    )
    assert code == PARTNER_MIXED_PAYMENT_METHOD
    assert wire == Decimal("60.00")
    assert acc == Decimal("40.00")


def test_mixed_rejects_incomplete():
    with pytest.raises(ValueError, match="须分别填写"):
        normalize_payment_method_mix(PARTNER_MIXED_PAYMENT_METHOD, 60, None)


def test_mixed_rejects_sum_not_100():
    with pytest.raises(ValueError, match="合计须为 100"):
        normalize_payment_method_mix(PARTNER_MIXED_PAYMENT_METHOD, 60, 30)


def test_single_method_clears_percents():
    code, wire, acc = normalize_payment_method_mix("bank_transfer", None, None)
    assert code == "bank_transfer"
    assert wire is None
    assert acc is None


def test_single_method_rejects_percents():
    with pytest.raises(ValueError, match="不得填写比例"):
        validate_payment_method_mix("cash", 50, 50)


def test_format_mix_label():
    assert format_payment_method_mix_label_zh(60, 40) == "电汇60% 承兑40%"