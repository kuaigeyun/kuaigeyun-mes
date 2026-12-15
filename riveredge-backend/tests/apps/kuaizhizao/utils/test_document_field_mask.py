import asyncio
from unittest.mock import AsyncMock, patch

from apps.kuaizhizao.utils.document_field_mask import (
    KUAIZHIZAO_OUTBOUND_RESOURCE,
    mask_kuaizhizao_dict,
    mask_kuaizhizao_page,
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


def test_mask_kuaizhizao_page_masks_headers_and_lines_once_each():
    page = {
        "data": [
            {"total_amount": 1, "items": [{"unit_price": 1}, {"unit_price": 2}]},
            {"total_amount": 3, "items": []},
            {"total_amount": 4},
        ]
    }

    async def _echo_list(**kwargs):
        return [dict(row) for row in kwargs["payloads"]]

    async def _run():
        with patch(
            "apps.kuaizhizao.utils.document_field_mask.PermissionPolicyService.apply_field_masks_to_dict",
            new=AsyncMock(),
        ) as apply_dict, patch(
            "apps.kuaizhizao.utils.document_field_mask.PermissionPolicyService.apply_field_masks_to_list",
            new=AsyncMock(side_effect=_echo_list),
        ) as apply_list:
            result = await mask_kuaizhizao_page(
                tenant_id=1,
                user_id=2,
                resource=KUAIZHIZAO_OUTBOUND_RESOURCE,
                page=page,
            )
            apply_dict.assert_not_awaited()
            assert apply_list.await_count == 2
            assert len(apply_list.await_args_list[0].kwargs["payloads"]) == 3
            assert len(apply_list.await_args_list[1].kwargs["payloads"]) == 2
            return result

    result = asyncio.run(_run())
    assert result["data"][0]["items"] == [{"unit_price": 1}, {"unit_price": 2}]
    assert result["data"][1]["items"] == []
    assert "items" not in result["data"][2]