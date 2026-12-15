"""客商取价来源优先级：读兼容与展开 resolver 步骤。"""

import pytest

from apps.master_data.services.partner_price_resolution_config import (
    DEFAULT_PARTNER_PRICE_SOURCE_ORDER,
    expand_partner_price_source_order_to_resolution_steps,
    normalize_partner_price_source_order,
    resolve_partner_price_source_order_from_bucket,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (["recent", "price_book"], ["recent", "price_book"]),
        (["price_book", "recent"], ["price_book", "recent"]),
        (["recent"], ["recent"]),
        (["price_book"], ["price_book"]),
        ("recent", ["recent"]),
        ("price_book", ["price_book"]),
    ],
)
def test_normalize_partner_price_source_order(raw, expected):
    assert normalize_partner_price_source_order(raw) == expected


def test_normalize_rejects_invalid_list_and_falls_back():
    assert normalize_partner_price_source_order(["invalid"]) == list(
        DEFAULT_PARTNER_PRICE_SOURCE_ORDER
    )


def test_normalize_legacy_supply_recent_before_book():
    legacy = "recent,book_standard,book_tier"
    assert normalize_partner_price_source_order(None, legacy_supply_raw=legacy) == [
        "recent",
        "price_book",
    ]


def test_normalize_legacy_supply_book_before_recent():
    legacy = "book_standard,book_tier,recent"
    assert normalize_partner_price_source_order(None, legacy_supply_raw=legacy) == [
        "price_book",
        "recent",
    ]


def test_resolve_bucket_scalar_only_recent():
    assert resolve_partner_price_source_order_from_bucket("recent", None) == ["recent"]


def test_resolve_bucket_ignores_supply_when_side_config_present():
    legacy = "book_standard,book_tier,recent"
    assert resolve_partner_price_source_order_from_bucket("recent", legacy) == ["recent"]


def test_resolve_bucket_uses_supply_when_missing_side():
    legacy = "book_standard,book_tier,recent"
    assert resolve_partner_price_source_order_from_bucket(None, legacy) == [
        "price_book",
        "recent",
    ]


def test_expand_price_book_before_recent():
    assert expand_partner_price_source_order_to_resolution_steps(
        ["price_book", "recent"]
    ) == ["book_standard", "book_tier", "recent"]


def test_expand_recent_only():
    assert expand_partner_price_source_order_to_resolution_steps(["recent"]) == ["recent"]