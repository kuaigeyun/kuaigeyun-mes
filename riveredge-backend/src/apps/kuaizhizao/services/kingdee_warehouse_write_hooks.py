"""仓储写路径金蝶钩子：未安装快连接或未配置出站绑定时不 import、不执行。

与 document_push_silent 门禁一致：无 push_targets / 接口绑定时视为未启用数据互通。
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import List, Optional

from apps.common.optional_pro import pro_orm_ready


async def warehouse_kingdee_integration_configured(tenant_id: int, entity_type: str) -> bool:
    """租户是否已配置该单据类型的出站/同步绑定（与应用连接器数据互通配置一致）。"""
    if not pro_orm_ready("kuaiconnect"):
        return False
    from core.services.integration.document_push_silent import (
        _ENTITY_SOURCE_TYPE,
        _load_binding_row,
        _normalize_push_targets_readonly,
    )

    if entity_type not in _ENTITY_SOURCE_TYPE:
        return False
    row = await _load_binding_row(entity_type, tenant_id)
    if not row:
        return False
    _, targets = _normalize_push_targets_readonly(entity_type, row)
    if targets:
        return True
    if str(getattr(row, "api_uuid", None) or "").strip():
        return True
    if str(getattr(row, "dataset_uuid", None) or "").strip():
        return True
    sources = getattr(row, "sources", None)
    return isinstance(sources, list) and len(sources) > 0


@dataclass(frozen=True)
class OutboundAvbDemand:
    material_id: int
    material_code: str
    material_name: Optional[str]
    warehouse_id: Optional[int]
    location_code: Optional[str]
    batch_no: Optional[str]
    quantity: Decimal


async def assert_kingdee_outbound_avb_if_configured(
    tenant_id: int,
    outbound_doc_type: str,
    lines: List[OutboundAvbDemand],
) -> None:
    """金蝶可用量预检：仅已配置出站绑定时执行。"""
    entity_type = outbound_doc_type
    if not lines or not await warehouse_kingdee_integration_configured(tenant_id, entity_type):
        return
    from apps.kuaiconnect.services.document_push.kingdee_outbound_avb_precheck_service import (
        OutboundAvbDemandLine,
        assert_kingdee_avb_before_outbound_confirm,
    )

    avb_lines = [
        OutboundAvbDemandLine(
            material_id=line.material_id,
            material_code=line.material_code,
            material_name=line.material_name,
            warehouse_id=line.warehouse_id,
            location_code=line.location_code,
            batch_no=line.batch_no,
            quantity=line.quantity,
        )
        for line in lines
    ]
    await assert_kingdee_avb_before_outbound_confirm(tenant_id, outbound_doc_type, avb_lines)


async def sync_production_picking_kingdee_after_update_if_configured(
    tenant_id: int,
    picking_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "production_picking"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_batch_update_sync import (
        sync_production_picking_kingdee_after_update,
    )

    await sync_production_picking_kingdee_after_update(
        tenant_id, picking_id, acting_user_id=acting_user_id
    )


async def sync_production_picking_kingdee_after_delete_if_configured(
    tenant_id: int,
    picking_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "production_picking"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_production_picking_kingdee_after_delete,
    )

    await sync_production_picking_kingdee_after_delete(
        tenant_id, picking_id, acting_user_id=acting_user_id
    )


async def sync_production_picking_kingdee_after_withdraw_if_configured(
    tenant_id: int,
    picking_id: int,
    *,
    acting_user_id: int,
) -> Optional[str]:
    if not await warehouse_kingdee_integration_configured(tenant_id, "production_picking"):
        return None
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_production_picking_kingdee_after_withdraw,
    )

    return await sync_production_picking_kingdee_after_withdraw(
        tenant_id, picking_id, acting_user_id=acting_user_id
    )


async def sync_finished_goods_receipt_kingdee_after_update_if_configured(
    tenant_id: int,
    receipt_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "finished_goods_receipt"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_batch_update_sync import (
        sync_finished_goods_receipt_kingdee_after_update,
    )

    await sync_finished_goods_receipt_kingdee_after_update(
        tenant_id, receipt_id, acting_user_id=acting_user_id
    )


async def sync_finished_goods_receipt_kingdee_after_delete_if_configured(
    tenant_id: int,
    receipt_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "finished_goods_receipt"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_finished_goods_receipt_kingdee_after_delete,
    )

    await sync_finished_goods_receipt_kingdee_after_delete(
        tenant_id, receipt_id, acting_user_id=acting_user_id
    )


async def sync_finished_goods_receipt_kingdee_after_withdraw_if_configured(
    tenant_id: int,
    receipt_id: int,
    *,
    acting_user_id: int,
) -> Optional[str]:
    if not await warehouse_kingdee_integration_configured(tenant_id, "finished_goods_receipt"):
        return None
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_finished_goods_receipt_kingdee_after_withdraw,
    )

    return await sync_finished_goods_receipt_kingdee_after_withdraw(
        tenant_id, receipt_id, acting_user_id=acting_user_id
    )


async def sync_sales_delivery_kingdee_after_update_if_configured(
    tenant_id: int,
    delivery_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "sales_delivery"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_batch_update_sync import (
        sync_sales_delivery_kingdee_after_update,
    )

    await sync_sales_delivery_kingdee_after_update(
        tenant_id, delivery_id, acting_user_id=acting_user_id
    )


async def sync_sales_delivery_kingdee_after_delete_if_configured(
    tenant_id: int,
    delivery_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "sales_delivery"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_sales_delivery_kingdee_after_delete,
    )

    await sync_sales_delivery_kingdee_after_delete(
        tenant_id, delivery_id, acting_user_id=acting_user_id
    )


async def sync_sales_delivery_kingdee_after_withdraw_if_configured(
    tenant_id: int,
    delivery_id: int,
    *,
    acting_user_id: int,
) -> Optional[str]:
    if not await warehouse_kingdee_integration_configured(tenant_id, "sales_delivery"):
        return None
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_sales_delivery_kingdee_after_withdraw,
    )

    return await sync_sales_delivery_kingdee_after_withdraw(
        tenant_id, delivery_id, acting_user_id=acting_user_id
    )


async def sync_purchase_receipt_kingdee_after_update_if_configured(
    tenant_id: int,
    receipt_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "purchase_receipt"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_batch_update_sync import (
        sync_purchase_receipt_kingdee_after_update,
    )

    await sync_purchase_receipt_kingdee_after_update(
        tenant_id, receipt_id, acting_user_id=acting_user_id
    )


async def sync_purchase_receipt_kingdee_after_delete_if_configured(
    tenant_id: int,
    receipt_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "purchase_receipt"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_purchase_receipt_revoke_service import (
        sync_purchase_receipt_kingdee_after_delete,
    )

    await sync_purchase_receipt_kingdee_after_delete(
        tenant_id, receipt_id, acting_user_id=acting_user_id
    )


async def sync_purchase_receipt_kingdee_after_withdraw_if_configured(
    tenant_id: int,
    receipt_id: int,
    *,
    acting_user_id: int,
) -> Optional[str]:
    if not await warehouse_kingdee_integration_configured(tenant_id, "purchase_receipt"):
        return None
    from apps.kuaiconnect.services.document_push.kingdee_purchase_receipt_revoke_service import (
        sync_purchase_receipt_kingdee_after_withdraw,
    )

    return await sync_purchase_receipt_kingdee_after_withdraw(
        tenant_id, receipt_id, acting_user_id=acting_user_id
    )


async def sync_other_inbound_kingdee_after_update_if_configured(
    tenant_id: int,
    inbound_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "other_inbound"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_batch_update_sync import (
        sync_other_inbound_kingdee_after_update,
    )

    await sync_other_inbound_kingdee_after_update(
        tenant_id, inbound_id, acting_user_id=acting_user_id
    )


async def sync_other_inbound_kingdee_after_delete_if_configured(
    tenant_id: int,
    inbound_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "other_inbound"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_other_inbound_kingdee_after_delete,
    )

    await sync_other_inbound_kingdee_after_delete(
        tenant_id, inbound_id, acting_user_id=acting_user_id
    )


async def sync_other_inbound_kingdee_after_withdraw_if_configured(
    tenant_id: int,
    inbound_id: int,
    *,
    acting_user_id: int,
) -> Optional[str]:
    if not await warehouse_kingdee_integration_configured(tenant_id, "other_inbound"):
        return None
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_other_inbound_kingdee_after_withdraw,
    )

    return await sync_other_inbound_kingdee_after_withdraw(
        tenant_id, inbound_id, acting_user_id=acting_user_id
    )


async def sync_other_outbound_kingdee_after_update_if_configured(
    tenant_id: int,
    outbound_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "other_outbound"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_batch_update_sync import (
        sync_other_outbound_kingdee_after_update,
    )

    await sync_other_outbound_kingdee_after_update(
        tenant_id, outbound_id, acting_user_id=acting_user_id
    )


async def sync_other_outbound_kingdee_after_delete_if_configured(
    tenant_id: int,
    outbound_id: int,
    *,
    acting_user_id: int,
) -> None:
    if not await warehouse_kingdee_integration_configured(tenant_id, "other_outbound"):
        return
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_other_outbound_kingdee_after_delete,
    )

    await sync_other_outbound_kingdee_after_delete(
        tenant_id, outbound_id, acting_user_id=acting_user_id
    )


async def sync_other_outbound_kingdee_after_withdraw_if_configured(
    tenant_id: int,
    outbound_id: int,
    *,
    acting_user_id: int,
) -> Optional[str]:
    if not await warehouse_kingdee_integration_configured(tenant_id, "other_outbound"):
        return None
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        sync_other_outbound_kingdee_after_withdraw,
    )

    return await sync_other_outbound_kingdee_after_withdraw(
        tenant_id, outbound_id, acting_user_id=acting_user_id
    )