"""返工单表单档案：通用默认，或行业扩展 / 定制应用启用时写入租户的 profile，通用侧不再拼任何客户的分区。"""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.services.rework_order_service import ReworkOrderService
from core.services.application.industry_extension_runtime_service import (
    IndustryExtensionRuntimeService,
)


def _profile(**extra):
    return {
        "field_labels": {"rework_reason": "返工原因"},
        "form_sections": [
            {"key": "reason", "label": "返工原因", "sort": 10, "fields": ["rework_reason"]},
        ],
        "signoff_depts": [{"code": "qa", "label": "质量", "sort": 10}],
        **extra,
    }


@pytest.mark.asyncio
async def test_enabled_industry_profile_is_returned_exactly_as_written():
    profile = _profile()
    with (
        patch.object(
            IndustryExtensionRuntimeService,
            "is_industry_profile_enabled",
            AsyncMock(return_value=True),
        ),
        patch.object(
            IndustryExtensionRuntimeService, "resolve_profile", AsyncMock(return_value=profile)
        ),
    ):
        result = await ReworkOrderService().get_form_profile(3)

    assert result.industry_profile_enabled is True
    assert [s["key"] for s in result.form_sections] == ["reason"]
    assert result.signoff_depts == [{"code": "qa", "label": "质量", "sort": 10}]
    assert result.field_labels == {"rework_reason": "返工原因"}
    # 没有节点绑定的档案不会被通用侧偷偷补上会签分区
    assert all("bind_node_key" not in s for s in result.form_sections)
