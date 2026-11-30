"""采购申请转单状态回写契约（占用真源，无 DB）。"""

from __future__ import annotations

from decimal import Decimal

from apps.kuaizhizao.constants import DocumentStatus
from apps.kuaizhizao.services.purchase_requisition_service import (
    compute_requisition_conversion_status_from_occupancy,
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