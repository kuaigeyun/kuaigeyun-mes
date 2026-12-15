"""付款申请单生命周期：已批准 → 部分付款 → 已付款；审批前是模式 A，已驳回是终态异常。"""

from types import SimpleNamespace

import pytest

from apps.kuaizhizao.services.document_action_policy.payment_application import (
    derive_payment_application_capabilities,
)
from apps.kuaizhizao.services.document_lifecycle_service import (
    get_payment_application_lifecycle,
)


def _app(status: str, review_status: str = "APPROVED", *, remaining=0, paid=0) -> SimpleNamespace:
    return SimpleNamespace(
        status=status,
        review_status=review_status,
        remaining_amount=remaining,
        paid_amount=paid,
    )


@pytest.mark.parametrize(
    ("status", "review_status", "expected_suggestions"),
    [
        ("草稿", "PENDING", ["提交"]),
        ("已提交", "SUBMITTED", []),
        ("待审核", "PENDING", ["审核"]),
    ],
)
def test_before_approval_is_pre_effective(status, review_status, expected_suggestions):
    lc = get_payment_application_lifecycle(_app(status, review_status))

    assert lc["current_stage_key"] == ""
    assert lc["current_stage_name"] == "—"
    assert [s["status"] for s in lc["main_stages"]] == ["pending"] * 3
    # 审批进度不进业务主轴（由提交 / 审核菜单和 record.audit 展示）；
    # 首节点用专用 key：前端把 approved 当审核态显示成「已通过」
    assert [s["key"] for s in lc["main_stages"]] == ["payment_approved", "partial_paid", "paid"]
    assert [s["label"] for s in lc["main_stages"]] == ["已批准", "部分付款", "已付款"]
    assert lc["next_step_suggestions"] == expected_suggestions


def test_rejected_is_terminal_exception():
    lc = get_payment_application_lifecycle(_app("已驳回", "REJECTED"))

    assert lc["current_stage_name"] == "已驳回"
    assert lc["status"] == "exception"
    assert all(s["status"] == "pending" for s in lc["main_stages"])


@pytest.mark.parametrize(
    ("status", "remaining", "paid", "expected"),
    [
        ("已批准", 100, 0, ("payment_approved", ["active", "pending", "pending"], "normal", ["下推付款单"])),
        ("部分付款", 40, 60, ("partial_paid", ["done", "active", "pending"], "normal", ["下推付款单"])),
        ("已付款", 0, 100, ("paid", ["done", "done", "active"], "success", [])),
    ],
)
def test_payment_progress_after_approval(status, remaining, paid, expected):
    key, stage_statuses, result_status, suggestions = expected

    lc = get_payment_application_lifecycle(_app(status, remaining=remaining, paid=paid))

    assert lc["current_stage_key"] == key
    assert lc["current_stage_name"] == status
    assert lc["status"] == result_status
    assert [s["status"] for s in lc["main_stages"]] == stage_statuses
    assert lc["next_step_suggestions"] == suggestions


def test_caps_from_caller_are_used():
    """调用方带着「已关联付款单」算出的能力位直接传入，不在这里重新推导。"""
    app = _app("已批准", remaining=100)
    caps = derive_payment_application_capabilities(app, has_linked_payment=True)

    lc = get_payment_application_lifecycle(app, caps=caps)

    assert lc["current_stage_key"] == "payment_approved"
    assert lc["next_step_suggestions"] == ["下推付款单"]
