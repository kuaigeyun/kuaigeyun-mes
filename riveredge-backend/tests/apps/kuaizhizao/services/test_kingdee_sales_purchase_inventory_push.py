"""销售/采购/库存 DocumentPush model builder 单测。"""

from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace

from apps.kuaizhizao.services.kingdee_inventory_push_service import (
    build_kingdee_inventory_misc_in_model,
    material_batch_push_skip_reason,
)
from apps.kuaizhizao.services.kingdee_purchase_order_push_service import (
    build_kingdee_purchase_order_model,
    purchase_order_push_skip_reason,
)
from apps.kuaizhizao.services.kingdee_sales_order_push_service import (
    build_kingdee_sales_order_model,
    sales_order_push_skip_reason,
)
from apps.kuaizhizao.services.document_push_service import SUPPORTED_PROFILES


def test_supported_profiles_include_sales_purchase_inventory():
    assert ("sales_order", "kingdee_sal_saleorder") in SUPPORTED_PROFILES
    assert ("purchase_order", "kingdee_pur_purchaseorder") in SUPPORTED_PROFILES
    assert ("material_batch", "kingdee_stk_miscellaneous") in SUPPORTED_PROFILES


def test_build_kingdee_sales_order_model():
    order = SimpleNamespace(
        id=1,
        order_code="SO-001",
        order_date=date(2026, 9, 1),
        delivery_date=date(2026, 9, 10),
        notes="急",
        created_at=datetime(2026, 9, 1),
        customer_id=9,
    )
    items = [
        SimpleNamespace(
            material_code="MAT-1",
            material_unit="个",
            order_quantity=Decimal("2"),
            unit_price=Decimal("10"),
            tax_rate=Decimal("13"),
            delivery_date=date(2026, 9, 10),
            notes=None,
        )
    ]
    model = build_kingdee_sales_order_model(
        order=order,
        items=items,
        cfg={"org_number": "100", "api_unit_code_map": {"个": "006"}},
        customer_number="CUST01",
    )
    assert model["FBillNo"] == "SO-001"
    assert model["FCustId"]["FNumber"] == "CUST01"
    assert model["FSaleOrderEntry"][0]["FMaterialId"]["FNumber"] == "MAT-1"
    assert model["FSaleOrderEntry"][0]["FQty"] == 2.0
    assert model["FSaleOrderEntry"][0]["FUnitID"]["FNumber"] == "006"


def test_sales_order_skip_external_sync():
    order = SimpleNamespace(
        external_sync_at=datetime.utcnow(),
        review_status="APPROVED",
        status="CONFIRMED",
    )
    assert sales_order_push_skip_reason(order) == "金蝶拉取导入的销售订单不可回推"


def test_build_kingdee_purchase_order_model():
    order = SimpleNamespace(
        id=2,
        order_code="PO-001",
        order_date=date(2026, 9, 2),
        delivery_date=date(2026, 9, 12),
        notes=None,
        created_at=datetime(2026, 9, 2),
        tax_rate=Decimal("13"),
        supplier_id=3,
    )
    items = [
        SimpleNamespace(
            material_code="RAW-1",
            unit="kg",
            ordered_quantity=Decimal("5"),
            unit_price=Decimal("3"),
            required_date=date(2026, 9, 12),
            notes=None,
        )
    ]
    model = build_kingdee_purchase_order_model(
        order=order,
        items=items,
        cfg={"org_number": "100", "api_unit_code_map": {"kg": "004"}},
        supplier_number="VEN01",
    )
    assert model["FBillNo"] == "PO-001"
    assert model["FSupplierId"]["FNumber"] == "VEN01"
    assert model["FPOOrderEntry"][0]["FQty"] == 5.0
    assert model["FPOOrderEntry"][0]["FUnitId"]["FNumber"] == "004"


def test_purchase_order_skip_already_pushed():
    order = SimpleNamespace(external_sync_at=None, review_status="APPROVED", status="CONFIRMED")
    assert purchase_order_push_skip_reason(order, already_pushed=True) == "已推送过金蝶采购订单"


def test_build_kingdee_inventory_misc_in_model():
    batch = SimpleNamespace(
        id=88,
        quantity=Decimal("12"),
        batch_no="B001",
        warehouse_name="原料仓",
        updated_at=datetime(2026, 9, 15),
        created_at=datetime(2026, 9, 1),
        status="in_stock",
    )
    model = build_kingdee_inventory_misc_in_model(
        batch=batch,
        material_code="MAT-9",
        stock_number="CK01",
        cfg={"org_number": "100", "unit_number": "006"},
    )
    assert model["FEntity"][0]["FMATERIALID"]["FNumber"] == "MAT-9"
    assert model["FEntity"][0]["FSTOCKID"]["FNumber"] == "CK01"
    assert model["FEntity"][0]["FQty"] == 12.0
    assert model["FEntity"][0]["FLot"]["FNumber"] == "B001"


def test_material_batch_skip_zero_qty():
    batch = SimpleNamespace(quantity=0, status="in_stock")
    assert material_batch_push_skip_reason(batch, material_code="M1") == "库存数量为 0，跳过推送"


def test_build_kingdee_other_outbound_model_pick_header():
    from apps.kuaizhizao.services.kingdee_other_outbound_push_service import (
        build_kingdee_other_outbound_model,
        validate_kingdee_other_outbound_header,
    )

    outbound = SimpleNamespace(
        outbound_code="QTCK001",
        delivery_time=None,
        created_at=datetime(2026, 10, 26),
        reason_type="其他",
        reason_desc=None,
        notes=None,
    )
    items = [
        SimpleNamespace(
            material_code="MAT-1",
            material_name="滑块",
            material_unit="件",
            outbound_quantity=Decimal("5"),
            unit_price=Decimal("0"),
            location_code=None,
            batch_number=None,
            expiry_date=None,
            notes=None,
        )
    ]
    cfg = {
        "org_number": "BU-00001",
        "billtype_number": "BT",
        "biztype_number": "355",
        "invscheme_number": "355",
        "linetype_number": "010",
        "pickdept_number": "BM-00001",
        "pickeroperator_number": "ID-000081",
    }
    model = build_kingdee_other_outbound_model(
        outbound=outbound,
        items=items,
        cfg=cfg,
        warehouse_number="1017",
    )
    assert model["pickdept_number"] == "BM-00001"
    assert model["pickeroperator_number"] == "ID-000081"
    assert model["pickeroperator_operatornumber"] == "ID-000081"
    validate_kingdee_other_outbound_header(model)


def test_build_kingdee_production_picking_model_picker_operator_write_key():
    from apps.kuaiconnect.services.document_push.kingdee_production_picking_push_service import (
        build_kingdee_production_picking_model,
    )

    picking = SimpleNamespace(
        picking_code="LL202611020001",
        picking_time=None,
        created_at=datetime(2026, 11, 2),
        work_order_code="WO1",
        notes=None,
    )
    items = [
        SimpleNamespace(
            id=1,
            material_code="0102000002",
            material_name="螺旋边丝刀",
            material_unit="件",
            picked_quantity=Decimal("1"),
            required_quantity=Decimal("1"),
            warehouse_id=1,
            batch_number=None,
            expiry_date=None,
            notes=None,
        )
    ]
    cfg = {
        "org_number": "BU-00001",
        "billtype_number": "im_otheroutbill_BT",
        "biztype_number": "355",
        "invscheme_number": "355",
        "linetype_number": "010",
        "pickdept_number": "Org-00015",
        "bizoperator_operatornumber": "ID-000081",
    }
    model = build_kingdee_production_picking_model(
        picking=picking,
        items=items,
        cfg=cfg,
        warehouse_numbers={1: "1001"},
    )
    assert model["pickeroperator_operatornumber"] == "ID-000081"
    assert model["bizdept_number"] == "Org-00015"


def test_build_kingdee_production_picking_model_uses_line_unit_plan_not_kg_alias():
    """行单位须吃 dual-qty 计划（如 kg），禁止 builtin 别名 004。"""
    from apps.kuaiconnect.services.document_push.kingdee_production_picking_push_service import (
        build_kingdee_production_picking_model,
    )

    picking = SimpleNamespace(
        picking_code="LL202611250002",
        picking_time=None,
        created_at=datetime(2026, 11, 25),
        work_order_code="WO1",
        notes=None,
    )
    items = [
        SimpleNamespace(
            id=11,
            material_code="M-LN2",
            material_name="新-液氮",
            material_unit="kg",
            picked_quantity=Decimal("3.738"),
            required_quantity=Decimal("3.738"),
            warehouse_id=1,
            batch_number=None,
            expiry_date=None,
            notes=None,
        )
    ]
    cfg = {
        "org_number": "BU-00003",
        "billtype_number": "im_otheroutbill_BT",
        "biztype_number": "355",
        "invscheme_number": "355",
        "linetype_number": "010",
        "unit_number": "pcs",
    }
    model = build_kingdee_production_picking_model(
        picking=picking,
        items=items,
        cfg=cfg,
        warehouse_numbers={11: "1001"},
        line_unit_qty_by_item_id={
            11: {"unit_number": "kg", "qty": 3.738, "baseqty": 3.738},
        },
    )
    entry = model["billentry"][0]
    assert entry["unit_number"] == "kg"
    assert entry["qty"] == 3.738
    assert entry["baseqty"] == 3.738


def test_build_kingdee_other_inbound_model_inventory_fields():
    from apps.kuaizhizao.services.kingdee_other_inbound_push_service import (
        build_kingdee_other_inbound_model,
    )

    inbound = SimpleNamespace(
        inbound_code="QTRK001",
        receipt_time=None,
        created_at=datetime(2026, 11, 2),
        reason_type="其他",
        reason_desc=None,
        notes=None,
    )
    items = [
        SimpleNamespace(
            material_code="0102000002",
            material_name="螺旋边丝刀",
            material_unit="件",
            inbound_quantity=Decimal("1"),
            unit_price=Decimal("0"),
            location_code=None,
            batch_number="123",
            expiry_date=None,
            notes=None,
        )
    ]
    cfg = {
        "org_number": "BU-00001",
        "billtype_number": "im_OtherInBill_STD_BT_S",
        "biztype_number": "354",
        "invscheme_number": "354",
        "linetype_number": "010",
        "invstatus_number": "110",
        "invtype_number": "110",
        "bizdept_number": "Org-00015",
        "operatorgroup_number": "KGZ-001",
        "operator_operatornumber": "ID-000081",
    }
    model = build_kingdee_other_inbound_model(
        inbound=inbound,
        items=items,
        cfg=cfg,
        warehouse_number="1001",
    )
    line = model["billentry"][0]
    assert line["invstatus_number"] == "110"
    assert line["outinvstatus_number"] == "110"
    assert line["outinvtype_number"] == "110"
    assert line["owner_number"] == "BU-00001"
    assert model["operator_operatornumber"] == "ID-000081"
    assert model["bizoperator_operatornumber"] == "ID-000081"
