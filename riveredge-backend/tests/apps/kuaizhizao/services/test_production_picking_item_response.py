"""生产领料明细 API 响应构建（未指定仓库的行）。"""

from datetime import datetime, timezone
from types import SimpleNamespace

from apps.kuaizhizao.services.warehouse_service import _build_production_picking_item_response


def test_build_production_picking_item_response_allows_null_warehouse():
    now = datetime.now(timezone.utc)
    item = SimpleNamespace(
        id=1,
        tenant_id=2,
        picking_id=100,
        material_id=10,
        material_code="RM001",
        material_name="原料",
        material_spec=None,
        material_model=None,
        material_unit="kg",
        required_quantity=5,
        picked_quantity=0,
        remaining_quantity=5,
        warehouse_id=None,
        warehouse_name=None,
        location_id=None,
        location_code=None,
        status="待领料",
        picking_time=None,
        batch_number=None,
        expiry_date=None,
        serial_numbers=None,
        notes=None,
        work_order_id=None,
        work_order_code=None,
        created_at=now,
        updated_at=now,
        aux_quantity=None,
        aux_unit=None,
        conversion_rate=None,
    )
    resp = _build_production_picking_item_response(item)
    assert resp.warehouse_id is None
    assert resp.warehouse_name is None