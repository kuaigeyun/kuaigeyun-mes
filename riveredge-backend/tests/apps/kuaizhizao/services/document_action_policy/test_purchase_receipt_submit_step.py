"""采购入库保存并审核：建单已进入待审核/已通过时，提交步骤视为完成。"""

from types import SimpleNamespace

from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
    purchase_receipt_review_already_entered,
    purchase_receipt_submit_step_done,
)


def _row(review_status: str) -> SimpleNamespace:
    return SimpleNamespace(review_status=review_status, status="待入库")


def test_submit_step_done_for_auto_submitted_review_states() -> None:
    assert purchase_receipt_submit_step_done(_row("SUBMITTED"))
    assert purchase_receipt_submit_step_done(_row("待审核"))
    assert purchase_receipt_submit_step_done(_row("审核通过"))
    assert purchase_receipt_submit_step_done(_row("已通过"))
    assert not purchase_receipt_submit_step_done(_row("草稿"))
    assert not purchase_receipt_submit_step_done(_row("已驳回"))


def test_review_already_entered_skips_resubmit() -> None:
    assert purchase_receipt_review_already_entered(_row("待审核"))
    assert purchase_receipt_review_already_entered(_row("审核通过"))
    assert not purchase_receipt_review_already_entered(_row("SUBMITTED"))
    assert not purchase_receipt_review_already_entered(_row("草稿"))
