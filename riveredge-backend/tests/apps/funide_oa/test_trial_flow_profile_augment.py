"""试流 profile 增补：物料名称、供应商、分期与 step_fields。"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.funide_oa.trial_flow_profile import (
    PHASE_INITIATE,
    PHASE_STEP_ONLY,
    augment_funide_trial_flow_profile,
    funide_trial_flow_profile_active,
)


def test_augment_adds_material_name_and_supplier_after_title_sort():
    base = {
        "header_fields": [
            {"key": "urgency_level", "label": "级别", "sort": 10, "type": "select"},
            {"key": "order_no", "label": "订单号", "sort": 30, "type": "text"},
            {"key": "trial_reason", "label": "提出原因", "sort": 60, "type": "textarea"},
        ],
        "field_labels": {"urgency_level": "级别"},
        "step_templates": {
            "component": [
                {"step_key": "purchasing", "step_name": "采购", "dept_code": "purchasing", "sort": 20},
            ],
        },
    }
    out = augment_funide_trial_flow_profile(base)
    keys = [h["key"] for h in out["header_fields"]]
    assert "material_name" in keys
    assert "supplier_name" in keys
    by_key = {h["key"]: h for h in out["header_fields"]}
    assert by_key["material_name"]["sort"] == 5
    assert by_key["order_no"]["phase"] == PHASE_STEP_ONLY
    assert by_key["trial_reason"]["phase"] == PHASE_INITIATE
    purchasing = out["step_templates"]["component"][0]
    assert purchasing["step_fields"]
    assert {f["key"] for f in purchasing["step_fields"]} >= {
        "product_model",
        "order_no",
        "order_qty",
    }
    assert out.get("dept_gate_enabled") is True
    assert "purchasing" in (out.get("dept_code_map") or {})


def test_augment_idempotent_when_keys_exist():
    base = {
        "header_fields": [
            {"key": "material_name", "label": "物料名称", "sort": 5, "phase": PHASE_INITIATE},
            {"key": "supplier_name", "label": "供应商", "sort": 6, "phase": PHASE_INITIATE},
        ],
    }
    out = augment_funide_trial_flow_profile(base)
    assert len(out["header_fields"]) == 2


@pytest.mark.asyncio
async def test_funide_trial_flow_profile_active_uses_infra_tenant_service():
    row = MagicMock()
    row.config_value = {"enabled": True, "module_app_code": "funide-oa"}
    mock_get = AsyncMock(return_value=row)
    with patch(
        "infra.services.tenant_service.TenantService.get_tenant_config",
        mock_get,
    ):
        assert await funide_trial_flow_profile_active(1) is True
    mock_get.assert_awaited_once()
