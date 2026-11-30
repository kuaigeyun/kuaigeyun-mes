"""仓储金蝶写钩子门禁。"""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.services.kingdee_warehouse_write_hooks import (
    warehouse_kingdee_integration_configured,
)


@pytest.mark.asyncio
async def test_integration_not_configured_without_pro_package() -> None:
    with patch(
        "apps.kuaizhizao.services.kingdee_warehouse_write_hooks.pro_orm_ready",
        return_value=False,
    ):
        assert not await warehouse_kingdee_integration_configured(1, "sales_delivery")


@pytest.mark.asyncio
async def test_integration_not_configured_without_binding_row() -> None:
    with patch(
        "apps.kuaizhizao.services.kingdee_warehouse_write_hooks.pro_orm_ready",
        return_value=True,
    ):
        with patch(
            "core.services.integration.document_push_silent._load_binding_row",
            new=AsyncMock(return_value=None),
        ):
            assert not await warehouse_kingdee_integration_configured(1, "sales_delivery")