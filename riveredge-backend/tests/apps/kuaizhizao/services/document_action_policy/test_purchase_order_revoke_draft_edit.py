"""采购订单反审核一律回草稿；无进行中审批时待审核单可直接改。"""

from apps.kuaizhizao.constants import DocumentStatus, ReviewStatus
from apps.kuaizhizao.services.document_action_policy.purchase_order import (
    purchase_order_pending_review_blocks_direct_edit,
    purchase_order_revoke_draft_fields,
)


def test_revoke_always_lands_editable_draft() -> None:
    fields = purchase_order_revoke_draft_fields()
    assert fields["status"] == DocumentStatus.DRAFT.value
    assert fields["review_status"] == ReviewStatus.DRAFT.value
    assert fields["reviewer_id"] is None
    assert fields["review_time"] is None


def test_pending_without_live_approval_can_be_edited() -> None:
    assert not purchase_order_pending_review_blocks_direct_edit(
        DocumentStatus.PENDING_REVIEW.value,
        has_pending_approval=False,
        approval_edit_context=False,
    )
    assert not purchase_order_pending_review_blocks_direct_edit(
        DocumentStatus.DRAFT.value,
        has_pending_approval=False,
        approval_edit_context=False,
    )


def test_live_approval_still_blocks_direct_edit() -> None:
    assert purchase_order_pending_review_blocks_direct_edit(
        DocumentStatus.PENDING_REVIEW.value,
        has_pending_approval=True,
        approval_edit_context=False,
    )
    assert not purchase_order_pending_review_blocks_direct_edit(
        DocumentStatus.PENDING_REVIEW.value,
        has_pending_approval=True,
        approval_edit_context=True,
    )
