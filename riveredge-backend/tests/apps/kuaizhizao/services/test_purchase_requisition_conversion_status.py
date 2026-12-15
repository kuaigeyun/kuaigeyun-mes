"""采购申请转单状态回写契约（占用真源，无 DB）。"""

from __future__ import annotations

from decimal import Decimal

import pytest

from apps.kuaizhizao.constants import DocumentStatus
from apps.kuaizhizao.services.purchase_requisition_service import (
    compute_requisition_conversion_status_from_occupancy,
    split_requisition_pushed_quantity,
)


def test_full_converted_when_all_lines_fully_occupied():
    lines = [(Decimal("2"), Decimal("2")), (Decimal("3"), Decimal("3"))]
    assert (
        compute_requisition_conversion_status_from_occupancy("已通过", lines)
        == DocumentStatus.FULL_CONVERTED.value
    )


def test_partial_when_one_line_not_fully_occupied():
    lines = [(Decimal("2"), Decimal("2")), (Decimal("5"), Decimal("0"))]
    assert (
        compute_requisition_conversion_status_from_occupancy("已通过", lines)
        == DocumentStatus.PARTIAL_CONVERTED.value
    )


def test_partial_when_one_line_partially_occupied():
    lines = [(Decimal("10"), Decimal("2"))]
    assert (
        compute_requisition_conversion_status_from_occupancy("已通过", lines)
        == DocumentStatus.PARTIAL_CONVERTED.value
    )


def test_no_full_convert_when_link_without_occupancy():
    """仅有挂链、占用为 0 时不得视为全部转单。"""
    assert (
        compute_requisition_conversion_status_from_occupancy(
            "全部转单", [(Decimal("2"), Decimal("0")), (Decimal("1"), Decimal("0"))]
        )
        == "已通过"
    )


def test_heal_back_to_approved_when_no_occupancy():
    assert (
        compute_requisition_conversion_status_from_occupancy(
            DocumentStatus.FULL_CONVERTED.value,
            [(Decimal("2"), Decimal("0")), (Decimal("1"), Decimal("0"))],
        )
        == "已通过"
    )
    assert (
        compute_requisition_conversion_status_from_occupancy(
            DocumentStatus.PARTIAL_CONVERTED.value,
            [(Decimal("2"), Decimal("0"))],
        )
        == "已通过"
    )


def test_draft_and_pending_not_rewritten_when_no_occupancy():
    assert (
        compute_requisition_conversion_status_from_occupancy(
            "草稿", [(Decimal("2"), Decimal("0"))]
        )
        == "草稿"
    )
    assert (
        compute_requisition_conversion_status_from_occupancy(
            "待审核", [(Decimal("2"), Decimal("0"))]
        )
        == "待审核"
    )

# ---------------------------------------------------------------------------
# 明细「已下推数量」：与占用同一来源，只按订单是否审下来分成草稿 / 已确认
# ---------------------------------------------------------------------------

_UNCONFIRMED = ["DRAFT", "草稿", "SUBMITTED", "PENDING_REVIEW", "REJECTED", ""]
_CONFIRMED = [
    "CONFIRMED",
    "AUDITED",
    "已审核",
    "审核通过",
    "已确认",
    "已生效",
    "IN_PROGRESS",
    "COMPLETED",
    "CLOSED",
]


@pytest.mark.parametrize("status", _UNCONFIRMED)
def test_pushed_quantity_counts_unconfirmed_order_as_draft(status):
    assert split_requisition_pushed_quantity([(Decimal("15"), status)]) == (Decimal("15"), Decimal("0"))


@pytest.mark.parametrize("status", _CONFIRMED)
def test_pushed_quantity_counts_confirmed_order_and_after_as_confirmed(status):
    assert split_requisition_pushed_quantity([(Decimal("15"), status)]) == (Decimal("0"), Decimal("15"))


def test_pushed_quantity_unknown_status_is_not_treated_as_confirmed():
    assert split_requisition_pushed_quantity([(Decimal("15"), "待确认")]) == (Decimal("15"), Decimal("0"))


def test_pushed_quantity_sums_every_order_line_of_the_requisition_line():
    """一个申请行分几次下推到多张订单：每一行订单量都算，不是只看挂链的那一行。"""
    lines = [
        (Decimal("6.0000"), "DRAFT"),
        (Decimal("9.0000"), "CONFIRMED"),
        (Decimal("4.0000"), "CLOSED"),
    ]
    assert split_requisition_pushed_quantity(lines) == (Decimal("6.0000"), Decimal("13.0000"))


def test_pushed_quantity_total_equals_occupancy_for_every_order_status():
    lines = [(Decimal("2"), status) for status in _UNCONFIRMED + _CONFIRMED + ["待确认"]]
    draft, confirmed = split_requisition_pushed_quantity(lines)
    assert draft + confirmed == Decimal("2") * len(lines)


def test_pushed_quantity_without_downstream_order_is_zero():
    assert split_requisition_pushed_quantity([]) == (Decimal("0"), Decimal("0"))
