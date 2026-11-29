import asyncio
from unittest.mock import AsyncMock, patch

from apps.kuaizhizao.utils.document_field_mask import (
    KUAIZHIZAO_OUTBOUND_RESOURCE,
    mask_kuaizhizao_dict,
)


def test_mask_kuaizhizao_dict_masks_header_and_items():
    payload = {
        "customer_name": "客户甲",
        "total_amount": 100,
        "items": [{"unit_price": 10, "customer_name": "客户甲"}],
    }
    masked_header = {**payload, "customer_name": None, "total_amount": 0}
    masked_items = [{"unit_price": 0, "customer_name": "***"}]

    async def _run():
        with patch(
            "apps.kuaizhizao.utils.document_field_mask.PermissionPolicyService.apply_field_masks_to_dict",
            new=AsyncMock(return_value=masked_header),
        ) as apply_dict, patch(
            "apps.kuaizhizao.utils.document_field_mask.PermissionPolicyService.apply_field_masks_to_list",
            new=AsyncMock(return_value=masked_items),
        ) as apply_list:
            result = await mask_kuaizhizao_dict(
                tenant_id=1,
                user_id=2,
                resource=KUAIZHIZAO_OUTBOUND_RESOURCE,
                payload=payload,
            )
            apply_dict.assert_awaited_once()
            apply_list.assert_awaited_once()
            return result

    result = asyncio.run(_run())
    assert result["customer_name"] is None
    assert result["items"][0]["customer_name"] == "***"