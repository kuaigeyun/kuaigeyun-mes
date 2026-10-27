"""审批消息企微推送配置解析与链接变量。"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from core.services.messaging import approval_wecom_push_service as svc


@pytest.mark.asyncio
async def test_ensure_approval_document_url_prefers_connector_base_url():
    variables: dict = {"detail_path": "/personal/tasks?highlight=9"}
    tenant = MagicMock()
    tenant.domain = "default"

    with patch(
        "core.services.integration.wecom_public_base_url.resolve_wecom_public_base_url",
        new=AsyncMock(return_value="https://erp.example.com:16666"),
    ):
        with patch.object(svc.Tenant, "get_or_none", new=AsyncMock(return_value=tenant)):
            await svc.ensure_approval_document_url(1, variables)

    assert (
        variables["document_url"]
        == "https://erp.example.com:16666/default?redirect=/personal/tasks%3Fhighlight%3D9"
    )


@pytest.mark.asyncio
async def test_ensure_approval_document_url_skips_when_no_origin():
    variables: dict = {"detail_path": "/personal/tasks"}
    with patch(
        "core.services.integration.wecom_public_base_url.resolve_wecom_public_base_url",
        new=AsyncMock(return_value=""),
    ):
        await svc.ensure_approval_document_url(1, variables)
    assert "document_url" not in variables
