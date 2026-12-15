"""质量管理检验单 document_action_policy 单元测试。"""

from types import SimpleNamespace

import pytest

from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
    assert_quality_inspection_capability,
    can_conduct_quality_inspection,
    derive_quality_inspection_capabilities,
)
from infra.exceptions.exceptions import BusinessLogicError


def _inspection(**kwargs):
    defaults = {
        "status": "待检验",
        "review_status": "待审核",
        "quality_status": "合格",
        "inspection_result": "待检验",
        "unqualified_quantity": 0,
    }
    defaults.update(kwargs)
    return SimpleNamespace(**defaults)


def test_conduct_when_pending():
    caps = derive_quality_inspection_capabilities(_inspection())
    assert caps.conduct.allowed


def test_conduct_after_inspected_allows_reedit():
    caps = derive_quality_inspection_capabilities(_inspection(status="已检验", inspection_result="已检验"))
    assert caps.conduct.allowed


def test_conduct_after_revoke_approval():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已检验", review_status="待审核", inspection_result="合格"),
    )
    assert caps.conduct.allowed
    assert caps.update.allowed


def test_conduct_blocked_when_approved():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已审核", review_status="通过", inspection_result="已检验"),
    )
    assert not caps.conduct.allowed
    assert caps.conduct.reason == "quality_inspection.conduct.approved_locked"
    assert caps.update_attachments.allowed
    assert not caps.apply_plan.allowed


def test_apply_plan_when_pending():
    caps = derive_quality_inspection_capabilities(_inspection())
    assert caps.apply_plan.allowed


def test_update_attachments_when_approved():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已审核", review_status="通过", inspection_result="已检验"),
    )
    assert caps.update_attachments.allowed


def test_conduct_blocked_when_auto_approved_unqualified():
    """关审自动通过：不合格保持「已检验」+ review 已通过，不可再点检验。"""
    caps = derive_quality_inspection_capabilities(
        _inspection(
            status="已检验",
            review_status="APPROVED",
            quality_status="不合格",
            inspection_result="不合格",
            unqualified_quantity=1,
        ),
    )
    assert not caps.conduct.allowed
    assert caps.conduct.reason == "quality_inspection.conduct.approved_locked"
    assert caps.create_defect.allowed


def test_conduct_after_rejected():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已驳回", review_status="已驳回", inspection_result="不合格"),
    )
    assert caps.conduct.allowed


def test_can_conduct_helper():
    assert can_conduct_quality_inspection("待检验", "待检验")
    assert can_conduct_quality_inspection("已检验", "合格")
    assert can_conduct_quality_inspection("已检验", "合格", "待审核")
    assert not can_conduct_quality_inspection("已审核", "合格")
    assert not can_conduct_quality_inspection("已检验", "不合格", "APPROVED")
    assert not can_conduct_quality_inspection("已检验", "不合格", "通过")

def test_create_defect_requires_inspected_unqualified():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已检验", quality_status="不合格", unqualified_quantity=2),
    )
    assert caps.create_defect.allowed

    caps_pending = derive_quality_inspection_capabilities(
        _inspection(status="待检验", quality_status="不合格", unqualified_quantity=2),
    )
    assert not caps_pending.create_defect.allowed


def test_push_purchase_return_allowed_when_approved_unqualified():
    """人工审核通过后 status=已审核，仍应允许下推采购退货。"""
    caps = derive_quality_inspection_capabilities(
        _inspection(
            status="已审核",
            review_status="通过",
            quality_status="不合格",
            unqualified_quantity=10,
            inspection_result="已检验",
        ),
        supports_purchase_return=True,
        pushed_purchase_return_quantity=0,
    )
    assert caps.push_purchase_return.allowed
    assert caps.create_defect.allowed


def test_push_purchase_return_blocked_when_fully_pushed():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已审核", quality_status="不合格", unqualified_quantity=10),
        supports_purchase_return=True,
        pushed_purchase_return_quantity=10,
    )
    assert not caps.push_purchase_return.allowed
    assert caps.push_purchase_return.reason == "quality_inspection.push_purchase_return.already_pushed"


def test_approve_when_pending_review():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已检验", review_status="待审核"),
    )
    assert caps.approve.allowed


def test_revoke_when_approved():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已审核", review_status="通过", inspection_result="已检验"),
    )
    assert caps.revoke_approval.allowed
    assert not caps.approve.allowed


def test_revoke_conduct_when_inspected():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已检验", inspection_result="已检验", review_status=""),
    )
    assert caps.revoke_conduct.allowed


def test_revoke_conduct_blocked_when_approved():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已审核", review_status="通过", inspection_result="已检验"),
    )
    assert not caps.revoke_conduct.allowed
    assert caps.revoke_conduct.reason == "quality_inspection.revoke_conduct.need_revoke_approval"


def test_revoke_conduct_blocked_when_pending():
    caps = derive_quality_inspection_capabilities(_inspection())
    assert not caps.revoke_conduct.allowed
    assert caps.revoke_conduct.reason == "quality_inspection.revoke_conduct.not_conducted"


def test_revoke_conduct_blocked_when_pushed_return():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已检验", inspection_result="已检验", quality_status="不合格", unqualified_quantity=2),
        supports_purchase_return=True,
        pushed_purchase_return_quantity=1.0,
    )
    assert not caps.revoke_conduct.allowed
    assert caps.revoke_conduct.reason == "quality_inspection.revoke_conduct.has_downstream"


def test_revoke_denied_when_inspected_pending():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已检验", review_status="待审核", inspection_result="已检验"),
    )
    assert not caps.revoke_approval.allowed


def test_assert_conduct_raises():
    with pytest.raises(BusinessLogicError):
        assert_quality_inspection_capability(
            _inspection(status="已审核", inspection_result="已检验"),
            "conduct",
        )


_AUTO_PASSED = dict(status="已审核", review_status="APPROVED", inspection_result="已检验", auto_approved=True)


def test_auto_approved_doc_can_revoke_conduct_without_revoking_approval():
    """未开启人工审核、系统自动通过的单据没有人审过：撤回检验不必先反审核。"""
    caps = derive_quality_inspection_capabilities(_inspection(**_AUTO_PASSED))
    assert caps.revoke_conduct.allowed
    assert caps.revoke_conduct.reason is None
    # 改结论仍走撤回检验；备注 / 处置这类非结论字段可以直接更正
    assert not caps.conduct.allowed
    assert caps.update.allowed


def test_auto_approved_doc_still_blocked_by_downstream():
    caps = derive_quality_inspection_capabilities(
        _inspection(**_AUTO_PASSED),
        supports_push_inbound=True,
        pushed_inbound_quantity=1.0,
    )
    assert not caps.revoke_conduct.allowed
    assert caps.revoke_conduct.reason == "quality_inspection.revoke_conduct.has_downstream"


def test_manually_approved_doc_still_needs_revoke_approval():
    caps = derive_quality_inspection_capabilities(
        _inspection(status="已审核", review_status="APPROVED", inspection_result="已检验", auto_approved=False),
    )
    assert not caps.revoke_conduct.allowed
    assert caps.revoke_conduct.reason == "quality_inspection.revoke_conduct.need_revoke_approval"
    assert not caps.update.allowed


def test_oqc_auto_approved_doc_can_revoke_conduct():
    from apps.kuaizhizao.services.document_action_policy.oqc_inspection import (
        derive_oqc_inspection_capabilities,
    )

    assert derive_oqc_inspection_capabilities(_inspection(**_AUTO_PASSED)).revoke_conduct.allowed
    manual = derive_oqc_inspection_capabilities(
        _inspection(**{**_AUTO_PASSED, "auto_approved": False}),
    )
    assert not manual.revoke_conduct.allowed
    assert manual.revoke_conduct.reason == "oqc_inspection.revoke_conduct.need_revoke_approval"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("audit_required", "expected_auto"),
    [(False, True), (True, False)],
)
async def test_conduct_finalize_marks_auto_approved(monkeypatch, audit_required, expected_auto):
    """执行检验时只有「未开启人工审核 → 自动通过」才记 auto_approved。"""
    from apps.kuaizhizao.services import quality_inspection_helpers as helpers

    async def _audit_required(tenant_id, stage_code):
        return audit_required

    monkeypatch.setattr(helpers, "_is_quality_audit_required", _audit_required)
    monkeypatch.setattr(helpers, "resolve_business_datetime", lambda: "2026-12-13T10:00:00")
    fields = await helpers._quality_inspection_conduct_finalize_fields(
        1, "incoming_inspection", quality_status="合格", inspected_by=7, inspector_name="检验员"
    )
    assert fields["auto_approved"] is expected_auto
    assert fields["status"] == ("已审核" if not audit_required else "已检验")
