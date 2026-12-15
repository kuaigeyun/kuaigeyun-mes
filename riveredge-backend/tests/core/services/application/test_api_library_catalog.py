"""系统预置接口库目录（含金蝶AI苍穹 OpenAPI 包）。"""

from core.services.application.api_library_catalog import (
    get_api_library_pack,
    list_api_library_catalog,
)


def test_system_api_library_includes_kingdee_cosmic_pack():
    items = list_api_library_catalog()
    pack_ids = {item["pack_id"] for item in items}
    assert "kingdee_galaxy" in pack_ids
    assert "kingdee_cosmic" in pack_ids
    assert "kingdee_cosmic_mfg" in pack_ids

    cosmic = get_api_library_pack("kingdee_cosmic")
    assert cosmic is not None
    assert cosmic["connector_type"] == "kingdee_cosmic"

    cosmic_item = next(item for item in items if item["pack_id"] == "kingdee_cosmic")
    assert cosmic_item["api_count"] >= 8
    assert cosmic_item["source"] == "system"

    mfg = get_api_library_pack("kingdee_cosmic_mfg")
    assert mfg is not None
    assert mfg["connector_type"] == "kingdee_cosmic"
    assert mfg["preset_loader"] == "kingdee_cosmic_mfg"
    mfg_item = next(item for item in items if item["pack_id"] == "kingdee_cosmic_mfg")
    assert mfg_item["api_count"] >= 100
    assert any("库存" in (it.get("name") or "") for it in mfg_item["items"])


def test_kingdee_cosmic_presets_use_concrete_sys_query_paths():
    from core.services.integration.kingdee_cosmic_api_presets import list_kingdee_cosmic_api_presets

    presets = list_kingdee_cosmic_api_presets()
    suffixes = {item["code_suffix"] for item in presets}
    assert "query_material" in suffixes
    assert "query_purchase_order" not in suffixes
    assert "query_measureunits" in suffixes
    assert "query_multimeasureunit" in suffixes
    assert "query_goods_class" not in suffixes
    assert "op_query" not in suffixes
    material = next(p for p in presets if p["code_suffix"] == "query_material")
    assert material["path"] == "kapi/v2/basedata/bd_material/batchQuery"
    material_select = str((material.get("request_body") or {}).get("select") or "")
    assert "baseunit.number" in material_select
    assert "number" in material_select
    measureunits = next(p for p in presets if p["code_suffix"] == "query_measureunits")
    assert measureunits["path"] == "kapi/v2/basedata/bd_material/batchQuery"
    assert "基础单位" in (measureunits.get("name") or "")
    assert "baseunit.number" in str(measureunits.get("request_body", {}).get("select") or "")
    multimeasure = next(p for p in presets if p["code_suffix"] == "query_multimeasureunit")
    assert multimeasure["path"] == "kapi/v2/basedata/bd_multimeasureunit/batchQuery"
    assert "materialid.number" in str(multimeasure.get("request_body", {}).get("select") or "")
    material_group = next(p for p in presets if p["code_suffix"] == "query_material_group")
    assert material_group["path"] == "kapi/v2/basedata/bd_materialgroup/batchQuery"
    assert material_group["method"] == "POST"
    assert (material_group.get("request_body") or {}).get("data") == {}
    assert (material_group.get("request_body") or {}).get("pageSize") == 500
    customer = next(p for p in presets if p["code_suffix"] == "query_customer")
    assert customer["path"] == "kapi/v2/basedata/bd_customer/batchQuery"
    assert customer.get("request_body", {}).get("pageSize") == 100
    supplier = next(p for p in presets if p["code_suffix"] == "query_supplier")
    assert supplier["path"] == "kapi/v2/basedata/bd_supplier/query"
    assert supplier["method"] == "POST"
    assert (supplier.get("request_body") or {}).get("data") == {}
    assert "__API_NUMBER__" not in material["path"]


def test_supplier_preset_needs_upgrade_detects_legacy_get_and_warehouse_body():
    from core.services.integration.kingdee_cosmic_api_presets import (
        build_supplier_query_preset_body,
        supplier_getsupplier_preset_needs_upgrade,
        supplier_preset_needs_upgrade,
    )

    assert supplier_preset_needs_upgrade(
        "kapi/v2/basedata/bd_supplier/query",
        "GET",
        {},
        {"number": "9chu"},
    )
    assert supplier_preset_needs_upgrade(
        "kapi/v2/basedata/b",
        "GET",
        {},
        {},
    )
    assert supplier_preset_needs_upgrade(
        "kapi/v2/basedata/bd_supplier/batchQuery",
        "POST",
        build_supplier_query_preset_body(),
    )
    assert supplier_preset_needs_upgrade(
        "kapi/v2/basedata/bd_supplier/query",
        "POST",
        {"data": {"createorg_number": "WANG"}, "pageNo": 1, "pageSize": 100},
    )
    assert supplier_preset_needs_upgrade(
        "kapi/v2/basedata/bd_supplier/query",
        "POST",
        {
            "data": {"createorg_number": ["WANG"], "status": ["C"]},
            "pageNo": 1,
            "pageSize": 100,
        },
    )
    assert not supplier_preset_needs_upgrade(
        "kapi/v2/basedata/bd_supplier/query",
        "POST",
        build_supplier_query_preset_body(),
    )
    # 接口管理/同步页常见：筛选项填成标量字符串，规范化后不应再整份刷回空 data
    assert not supplier_preset_needs_upgrade(
        "kapi/v2/basedata/bd_supplier/query",
        "POST",
        {
            "data": {"createorg_number": "100", "status": "C"},
            "pageNo": 1,
            "pageSize": 100,
        },
    )
    # 勾选空 id/number、以及误序列化的数组字符串，也不应触发整份升级
    assert not supplier_preset_needs_upgrade(
        "kapi/v2/basedata/bd_supplier/query",
        "POST",
        {
            "data": {
                "id": "",
                "number": "",
                "createorg_number": '["100"]',
                "status": '["C"]',
                "start_createtime": "",
                "end_createtime": "",
            },
            "pageNo": 1,
            "pageSize": 100,
        },
    )
    assert not supplier_preset_needs_upgrade(
        "kapi/v2/fd81/basedata/bd_supplier/getsupplier",
        "POST",
        {"data": {}, "pageNo": 1, "pageSize": 500},
        code="kingdee_getsupplier_bd_supplier",
    )
    assert supplier_getsupplier_preset_needs_upgrade(
        "kapi/v2/basedata/bd_supplier/query",
        "kingdee_getsupplier_bd_supplier",
    )


def test_customer_getcustomer_preset_in_catalog_and_upgrade():
    from core.services.integration.kingdee_cosmic_api_presets import (
        CUSTOMER_GETCUSTOMER_PATH,
        CUSTOMER_GETCUSTOMER_PRESET_CODE_SUFFIX,
        customer_getcustomer_preset_needs_upgrade,
        list_kingdee_cosmic_api_presets,
    )

    presets = list_kingdee_cosmic_api_presets()
    getcustomer = next(
        p for p in presets if p["code_suffix"] == CUSTOMER_GETCUSTOMER_PRESET_CODE_SUFFIX
    )
    assert getcustomer["path"] == CUSTOMER_GETCUSTOMER_PATH
    assert getcustomer["method"] == "POST"
    assert (getcustomer.get("request_body") or {}).get("pageSize") == 500
    assert customer_getcustomer_preset_needs_upgrade(
        "kapi/v2/basedata/bd_customer/batchQuery",
        "kingdee_getcustomer_bd_customer",
    )
    assert not customer_getcustomer_preset_needs_upgrade(
        CUSTOMER_GETCUSTOMER_PATH,
        "kingdee_getcustomer_bd_customer",
    )


def test_measureunits_preset_needs_upgrade_detects_legacy_path():
    from core.services.integration.kingdee_cosmic_api_presets import (
        measureunits_preset_needs_upgrade,
    )

    assert measureunits_preset_needs_upgrade("kapi/v2/basedata/bd_measureunits/batchQuery")
    assert measureunits_preset_needs_upgrade(
        "kapi/v2/basedata/bd_multimeasureunit/batchQuery"
    )
    assert measureunits_preset_needs_upgrade(
        "kapi/v2/basedata/bd_material/batchQuery",
        {"data": {}, "pageNo": 1, "pageSize": 100},
    )
    assert not measureunits_preset_needs_upgrade(
        "kapi/v2/basedata/bd_material/batchQuery",
        {
            "data": {},
            "pageNo": 1,
            "pageSize": 100,
            "select": "number,name,baseunit.number,baseunit.name",
        },
    )


def test_material_group_preset_needs_upgrade_detects_legacy_path():
    from core.services.integration.kingdee_cosmic_api_presets import (
        build_material_group_batch_query_preset_body,
        material_group_preset_needs_upgrade,
    )

    assert material_group_preset_needs_upgrade(
        "kapi/v2/gmc/mdr_goodsclass/getMalGoodsClass",
        "POST",
        {"pageNo": 1, "pageSize": 100},
    )
    assert material_group_preset_needs_upgrade(
        "kapi/v2/basedata/bd_materialgroup/batchQuery",
        "POST",
        {
            "data": {"createorg_number": ["WANG"], "status": ["C"]},
            "pageNo": 1,
            "pageSize": 100,
        },
    )
    assert not material_group_preset_needs_upgrade(
        "kapi/v2/basedata/bd_materialgroup/batchQuery",
        "POST",
        build_material_group_batch_query_preset_body(),
    )
    assert not material_group_preset_needs_upgrade(
        "kapi/v2/basedata/bd_materialgroup/batchQuery",
        "POST",
        build_material_group_batch_query_preset_body(createorg_numbers=["BU-00000"]),
    )
    assert material_group_preset_needs_upgrade(
        "kapi/v2/basedata/bd_materialgroup/batchQuery",
        "POST",
        {"data": {"createorg_number": "WANG"}, "pageNo": 1, "pageSize": 100},
    )


def test_material_preset_needs_upgrade_when_select_missing():
    from core.services.integration.kingdee_cosmic_api_presets import (
        material_preset_needs_upgrade,
    )

    path = "kapi/v2/basedata/bd_material/batchQuery"
    assert material_preset_needs_upgrade(path, {"data": {}, "pageNo": 1, "pageSize": 100})
    assert material_preset_needs_upgrade(
        path,
        {
            "data": {},
            "pageNo": 1,
            "pageSize": 100,
            "select": (
                "number,name,modelnum,baseunit.number,baseunit.name,"
                "group.number,group.name,status,enable"
            ),
        },
    )
    assert not material_preset_needs_upgrade(
        path,
        {
            "data": {},
            "pageNo": 1,
            "pageSize": 100,
            "select": (
                "number,name,modelnum,baseunit.number,baseunit.name,"
                "group.number,group.name,status,enable,enablelot,enableserial"
            ),
        },
    )


def test_kingdee_cosmic_mfg_presets_include_inventory_params_body():
    from core.services.integration.kingdee_cosmic_mfg_api_presets import (
        list_kingdee_cosmic_mfg_api_presets,
    )

    presets = list_kingdee_cosmic_mfg_api_presets()
    detail = next(p for p in presets if p["path"].endswith("getInventoryDetail"))
    body = detail.get("request_body") or {}
    assert "params" in body
    assert "org" in (body.get("params") or {})
    assert body.get("pageSize") == 100


def test_kingdee_cosmic_mfg_presets_include_production_aux_basedata():
    from core.services.integration.kingdee_cosmic_mfg_api_presets import (
        list_kingdee_cosmic_mfg_api_presets,
    )

    presets = list_kingdee_cosmic_mfg_api_presets()
    paths = {p["path"] for p in presets}
    assert "kapi/v2/basedata/bd_material/batchQuery" in paths
    assert "kapi/v2/basedata/bd_multimeasureunit/batchQuery" in paths
    assert "kapi/v2/basedata/bd_customer/query" in paths
    assert "kapi/v2/basedata/bd_supplier/query" in paths
    assert len([p for p in presets if "/basedata/" in p["path"]]) >= 12
    multi = next(p for p in presets if p["path"].endswith("bd_multimeasureunit/batchQuery"))
    assert "计量单位" in (multi.get("description") or "")


def test_production_picking_otheroutbill_preset_related_document():
    from core.config.api_library_contract import infer_related_document_from_kingdee_api
    from core.services.integration.kingdee_cosmic_api_presets import (
        IM_OTHEROUTBILL_BATCH_ADD_PATH,
        IM_OTHEROUTBILL_PRODUCTION_PICKING_BATCH_ADD_PRESET_CODE_SUFFIX,
        list_kingdee_cosmic_api_presets,
    )

    presets = list_kingdee_cosmic_api_presets()
    pp = next(
        p
        for p in presets
        if p["code_suffix"] == IM_OTHEROUTBILL_PRODUCTION_PICKING_BATCH_ADD_PRESET_CODE_SUFFIX
    )
    assert pp["path"] == IM_OTHEROUTBILL_BATCH_ADD_PATH
    assert "生产领料" in (pp.get("name") or "")
    row = ((pp.get("request_body") or {}).get("data") or [{}])[0]
    assert str(row.get("billtype_number") or "").endswith("PRODUCTION_PICKING")
    assert (
        infer_related_document_from_kingdee_api(
            path=pp["path"],
            preset_code_suffix=pp["code_suffix"],
        )
        == "production_picking"
    )
    assert (
        infer_related_document_from_kingdee_api(
            path=IM_OTHEROUTBILL_BATCH_ADD_PATH,
            preset_code_suffix="batch_add_im_otheroutbill",
        )
        == "other_outbound"
    )


def test_asset_otheroutbill_preset_related_document():
    from core.config.api_library_contract import infer_related_document_from_kingdee_api
    from core.services.integration.kingdee_cosmic_api_presets import (
        IM_OTHEROUTBILL_ASSET_BATCH_ADD_PRESET_CODE_SUFFIX,
        IM_OTHEROUTBILL_BATCH_ADD_PATH,
        list_kingdee_cosmic_api_presets,
    )

    presets = list_kingdee_cosmic_api_presets()
    asset = next(
        p
        for p in presets
        if p["code_suffix"] == IM_OTHEROUTBILL_ASSET_BATCH_ADD_PRESET_CODE_SUFFIX
    )
    assert asset["path"] == IM_OTHEROUTBILL_BATCH_ADD_PATH
    assert "资产" in (asset.get("name") or "")
    row = ((asset.get("request_body") or {}).get("data") or [{}])[0]
    assert str(row.get("billtype_number") or "").endswith("ASSET_OTHER_OUTBOUND")
    assert (
        infer_related_document_from_kingdee_api(
            path=asset["path"],
            preset_code_suffix=asset["code_suffix"],
        )
        == "other_outbound_asset"
    )
    assert (
        infer_related_document_from_kingdee_api(
            path=IM_OTHEROUTBILL_BATCH_ADD_PATH,
            preset_code_suffix="batch_add_im_otheroutbill",
        )
        == "other_outbound"
    )


def test_finished_goods_otherinbill_preset_related_document():
    from core.config.api_library_contract import infer_related_document_from_kingdee_api
    from core.services.integration.kingdee_cosmic_api_presets import (
        IM_OTHERINBILL_BATCH_ADD_PATH,
        IM_OTHERINBILL_FINISHED_GOODS_BATCH_ADD_PRESET_CODE_SUFFIX,
        list_kingdee_cosmic_api_presets,
    )

    presets = list_kingdee_cosmic_api_presets()
    fg = next(
        p
        for p in presets
        if p["code_suffix"] == IM_OTHERINBILL_FINISHED_GOODS_BATCH_ADD_PRESET_CODE_SUFFIX
    )
    assert fg["path"] == IM_OTHERINBILL_BATCH_ADD_PATH
    assert "成品入库" in (fg.get("name") or "")
    row = ((fg.get("request_body") or {}).get("data") or [{}])[0]
    assert str(row.get("billtype_number") or "").endswith("FINISHED_GOODS_RECEIPT")
    assert (
        infer_related_document_from_kingdee_api(
            path=fg["path"],
            preset_code_suffix=fg["code_suffix"],
        )
        == "finished_goods_receipt"
    )
    assert (
        infer_related_document_from_kingdee_api(
            path=IM_OTHERINBILL_BATCH_ADD_PATH,
            preset_code_suffix="batch_add_im_otherinbill",
        )
        == "other_inbound"
    )
