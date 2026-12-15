"""装箱绑定：箱上落来源明细行的快照与来源单号；编辑序列号清单时行跟着对齐。

批次 4 生产（五）：内存桩，不依赖数据库。
"""

from __future__ import annotations

import asyncio
from contextlib import ExitStack
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.schemas.packing_binding import (
    PackingBindingCreateFromDelivery,
    PackingBindingCreateFromReceipt,
    PackingBindingResponse,
    PackingBindingUpdate,
)
from apps.kuaizhizao.services import packing_binding_service as ps
from apps.kuaizhizao.services import packing_hu_operations as pho
from apps.kuaizhizao.models.packing_binding_line import PackingBindingLine
from infra.exceptions.exceptions import BusinessLogicError, ValidationError


def _material(**overrides):
    data = dict(
        id=10,
        code="M-010",
        name="螺丝",
        specification="M6*20",
        model="SUS304",
        base_unit="个",
    )
    data.update(overrides)
    return SimpleNamespace(**data)


def _line(**overrides):
    data = dict(
        id=55,
        material_id=10,
        material_code="M-010",
        material_name="螺丝",
        material_spec="  M6*20  ",
        material_unit="盒",
        receipt_quantity=Decimal("100"),
        qualified_quantity=Decimal("100"),
        delivery_quantity=Decimal("100"),
        warehouse_id=3,
        warehouse_name=" 成品仓 ",
        location_id=9,
        location_code=" A-01 ",
        batch_number="B20261201",
        production_date=date(2026, 12, 1),
        expiry_date=date(2028, 12, 1),
        work_order_id=66,
        work_order_code="WO-0066",
    )
    data.update(overrides)
    return SimpleNamespace(**data)


def _product_patches(stack: ExitStack, material):
    stack.enter_context(patch.object(ps.Material, "get_or_none", new=AsyncMock(return_value=material)))


def test_product_snapshot_prefers_line_then_master_for_spec_and_unit():
    async def _run():
        with ExitStack() as stack:
            _product_patches(stack, _material())
            svc = ps.PackingBindingService()
            from_line = await svc._load_product_snapshot(1, 10, line=_line(), code="REQ-CODE", name="请求名称")
            from_master = await svc._load_product_snapshot(1, 10, line=_line(material_spec=None, material_unit=""))
            return from_line, from_master

    from_line, from_master = asyncio.run(_run())
    # 编码 / 名称以物料主数据为准（不看请求体与来源行）
    assert from_line["product_code"] == "M-010"
    assert from_line["product_name"] == "螺丝"
    # 规格 / 单位先取来源明细行，去掉首尾空白
    assert from_line["product_spec"] == "M6*20"
    assert from_line["product_unit"] == "盒"
    # 型号只来自物料主数据
    assert from_line["product_model"] == "SUS304"
    # 来源行没有规格 / 单位：取物料主数据
    assert from_master["product_spec"] == "M6*20"
    assert from_master["product_unit"] == "个"


def test_product_snapshot_rejects_missing_material():
    async def _run():
        with ExitStack() as stack:
            _product_patches(stack, None)
            return await ps.PackingBindingService()._load_product_snapshot(1, 10, line=_line())

    with pytest.raises(ValidationError):
        asyncio.run(_run())


def test_source_line_carry_cleans_text_and_keeps_ids_and_dates():
    carry = ps.source_line_carry(_line(), ps.RECEIPT_LINE_CARRY_FIELDS)
    assert carry == {
        "warehouse_id": 3,
        "warehouse_name": "成品仓",
        "location_id": 9,
        "location_code": "A-01",
        "batch_number": "B20261201",
        "production_date": date(2026, 12, 1),
        "expiry_date": date(2028, 12, 1),
        "work_order_id": 66,
        "work_order_code": "WO-0066",
    }
    # 销售出库行没有生产日期与工单两项；空串归 None
    delivery = ps.source_line_carry(
        _line(warehouse_name="", location_code=None, batch_number="   "),
        ps.DELIVERY_LINE_CARRY_FIELDS,
    )
    assert set(delivery) == {
        "warehouse_id", "warehouse_name", "location_id", "location_code", "batch_number", "expiry_date",
    }
    assert delivery["warehouse_name"] is None
    assert delivery["location_code"] is None
    assert delivery["batch_number"] is None
    assert delivery["expiry_date"] == date(2028, 12, 1)


def test_source_doc_code_goes_to_its_own_column():
    receipt_code = ps.source_doc_code_fields(
        "finished_goods_receipt", SimpleNamespace(receipt_code=" CPRK20261207001 ")
    )
    delivery_code = ps.source_doc_code_fields(
        "sales_delivery", SimpleNamespace(delivery_code="XSCK20261207001")
    )
    assert receipt_code == {"finished_goods_receipt_code": "CPRK20261207001"}
    assert delivery_code == {"sales_delivery_code": "XSCK20261207001"}
    with pytest.raises(ValidationError):
        ps.source_doc_code_fields("purchase_receipt", SimpleNamespace())


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


def _create_patches(stack: ExitStack, created: list, *, line, user=None):
    """建箱路径的桩：只拦查询与落库，业务判断照跑。"""
    stack.enter_context(patch.object(ps, "in_transaction", new=lambda *a, **k: _FakeTx()))
    stack.enter_context(patch.object(ps.User, "get_or_none", new=AsyncMock(return_value=user)))
    stack.enter_context(
        patch.object(ps.PackingBinding, "create", new=AsyncMock(side_effect=lambda **kw: created.append(kw) or SimpleNamespace(id=501, **kw)))
    )

    async def _get_binding(**kwargs):
        now = datetime.now()
        stored = dict(created[-1])
        return SimpleNamespace(
            **{
                "uuid": "uuid-501",
                "bound_by": 7,
                "bound_by_name": "装箱员",
                "bound_at": now,
                "created_at": now,
                "updated_at": now,
                **stored,
                "id": 501,
            }
        )

    stack.enter_context(patch.object(ps.PackingBinding, "get", new=_get_binding))
    stack.enter_context(
        patch.object(
            ps,
            "enrich_packing_binding_capabilities_on_response",
            new=lambda binding, resp: resp,
        )
    )


def test_create_from_receipt_carries_source_line_snapshot_and_code():
    created: list = []

    async def _run():
        with ExitStack() as stack:
            _product_patches(stack, _material())
            receipt = SimpleNamespace(id=81, receipt_code="CPRK20261207001")
            line = _line(receipt_id=81)
            stack.enter_context(patch.object(ps.FinishedGoodsReceipt, "get_or_none", new=AsyncMock(return_value=receipt)))
            stack.enter_context(patch.object(ps.FinishedGoodsReceiptItem, "get_or_none", new=AsyncMock(return_value=line)))
            _create_patches(stack, created, line=line, user=SimpleNamespace(id=7, full_name="装箱员", username="packer"))
            svc = ps.PackingBindingService()
            stack.enter_context(patch.object(svc, "_assert_remaining", new=AsyncMock()))
            stack.enter_context(patch.object(svc, "_allocate_box_no", new=AsyncMock(return_value="BOX-0001")))
            stack.enter_context(patch.object(svc, "_create_document_relation", new=AsyncMock()))
            data = PackingBindingCreateFromReceipt(
                product_id=10,
                source_line_id=55,
                product_code="页面带的编码",
                product_name="页面带的名称",
                packing_quantity=Decimal("30"),
            )
            return await svc.create_packing_binding_from_receipt(1, 81, data, bound_by=7)

    resp = asyncio.run(_run())
    payload = created[0]
    assert payload["finished_goods_receipt_id"] == 81
    assert payload["finished_goods_receipt_code"] == "CPRK20261207001"
    # 另一种来源的单号不写（落库为空）
    assert "sales_delivery_code" not in payload
    assert payload["product_code"] == "M-010"
    assert payload["product_name"] == "螺丝"
    assert payload["product_spec"] == "M6*20"
    assert payload["product_model"] == "SUS304"
    assert payload["product_unit"] == "盒"
    assert payload["warehouse_id"] == 3
    assert payload["warehouse_name"] == "成品仓"
    assert payload["location_id"] == 9
    assert payload["location_code"] == "A-01"
    assert payload["batch_number"] == "B20261201"
    assert payload["production_date"] == date(2026, 12, 1)
    assert payload["expiry_date"] == date(2028, 12, 1)
    assert payload["work_order_id"] == 66
    assert payload["work_order_code"] == "WO-0066"
    assert payload["source_line_id"] == 55
    assert resp.finished_goods_receipt_code == "CPRK20261207001"
    assert resp.product_unit == "盒"


def test_create_from_delivery_carries_source_line_snapshot_and_code():
    created: list = []

    async def _run():
        with ExitStack() as stack:
            _product_patches(stack, _material())
            delivery = SimpleNamespace(id=102, delivery_code="XSCK20261207001")
            line = _line(delivery_id=102)
            stack.enter_context(patch.object(ps.SalesDelivery, "get_or_none", new=AsyncMock(return_value=delivery)))
            stack.enter_context(patch.object(ps.SalesDeliveryItem, "get_or_none", new=AsyncMock(return_value=line)))
            _create_patches(stack, created, line=line)
            svc = ps.PackingBindingService()
            stack.enter_context(patch.object(svc, "_assert_remaining", new=AsyncMock()))
            stack.enter_context(patch.object(svc, "_allocate_box_no", new=AsyncMock(return_value="BOX-0002")))
            stack.enter_context(patch.object(svc, "_create_document_relation", new=AsyncMock()))
            data = PackingBindingCreateFromDelivery(product_id=10, source_line_id=55, packing_quantity=Decimal("5"))
            return await svc.create_packing_binding_from_delivery(1, 102, data, bound_by=7)

    asyncio.run(_run())
    payload = created[0]
    assert payload["sales_delivery_id"] == 102
    assert payload["sales_delivery_code"] == "XSCK20261207001"
    assert "finished_goods_receipt_code" not in payload
    # 销售出库行没有生产日期与工单：箱上这三项不落
    assert "production_date" not in payload
    assert "work_order_id" not in payload
    assert "work_order_code" not in payload
    assert payload["warehouse_id"] == 3
    assert payload["batch_number"] == "B20261201"
    assert payload["expiry_date"] == date(2028, 12, 1)
    assert payload["product_spec"] == "M6*20"
    assert payload["product_unit"] == "盒"


def test_open_session_carries_the_same_snapshot_as_manual_create():
    created: list = []

    async def _run():
        with ExitStack() as stack:
            _product_patches(stack, _material())
            receipt = SimpleNamespace(id=81, receipt_code="CPRK20261207001")
            line = _line(receipt_id=81, qualified_quantity=Decimal("100"))
            stack.enter_context(
                patch.object(pho.FinishedGoodsReceipt, "get_or_none", new=AsyncMock(return_value=receipt))
            )
            stack.enter_context(patch.object(ps.FinishedGoodsReceiptItem, "get_or_none", new=AsyncMock(return_value=line)))
            stack.enter_context(
                patch.object(
                    pho.PackingBinding,
                    "create",
                    new=AsyncMock(side_effect=lambda **kw: created.append(kw) or SimpleNamespace(id=601, **kw)),
                )
            )
            stack.enter_context(patch.object(pho.User, "get_or_none", new=AsyncMock(return_value=None)))
            profile = SimpleNamespace(
                id=1, allow_manual_box_code=True, max_quantity=Decimal("50"), material_id=10
            )
            stack.enter_context(
                patch.object(pho.PackingProfileService, "get_effective_profile", new=AsyncMock(return_value=profile))
            )
            svc = ps.PackingBindingService()
            stack.enter_context(patch.object(svc, "_assert_remaining", new=AsyncMock()))
            stack.enter_context(patch.object(svc, "_allocate_box_no", new=AsyncMock(return_value="BOX-0003")))
            return await pho.open_packing_session_core(
                svc,
                1,
                source_type="finished_goods_receipt",
                source_id=81,
                product_id=10,
                source_line_id=55,
                bound_by=7,
                box_no=None,
                packing_material_id=None,
                packing_material_code=None,
                packing_material_name=None,
            )

    asyncio.run(_run())
    payload = created[0]
    assert payload["binding_method"] == "scan"
    assert payload["finished_goods_receipt_code"] == "CPRK20261207001"
    assert payload["product_spec"] == "M6*20"
    assert payload["product_unit"] == "盒"
    assert payload["warehouse_name"] == "成品仓"
    assert payload["batch_number"] == "B20261201"
    assert payload["work_order_code"] == "WO-0066"


def _line_patches(stack: ExitStack, active_lines, created: list, unavailable=()):
    async def _filter(**kwargs):
        assert kwargs["line_status"] == "active"
        return list(active_lines)

    stack.enter_context(patch.object(PackingBindingLine, "filter", new=_filter))
    stack.enter_context(
        patch.object(
            PackingBindingLine,
            "create",
            new=AsyncMock(side_effect=lambda **kw: created.append(kw) or SimpleNamespace(id=900 + len(created), **kw)),
        )
    )

    async def _assert_available(tenant_id, sn, *, exclude_binding_id=None):
        if sn in unavailable:
            raise BusinessLogicError(f"序列号 {sn} 已在其它有效装箱中")

    stack.enter_context(patch.object(pho, "assert_serial_available", new=_assert_available))


def _active_line(line_id: int, sn: str):
    line = SimpleNamespace(id=line_id, product_serial_no=sn)
    line.save = AsyncMock()
    return line


def test_align_lines_unbinds_removed_and_adds_new_serials():
    created: list = []

    async def _run():
        with ExitStack() as stack:
            old = _active_line(1, "SN-001")
            kept = _active_line(2, "SN-002")
            _line_patches(stack, [old, kept], created)
            binding = SimpleNamespace(id=501, product_id=10)
            await ps.PackingBindingService()._align_binding_lines(1, binding, ["SN-002", "SN-003"])
            return old, kept

    old, kept = asyncio.run(_run())
    # 清单里没有的有效行解绑留痕
    assert old.line_status == "unbound"
    assert old.unbound_at is not None
    old.save.assert_awaited_once()
    # 还在清单里的行不动
    assert kept.save.await_count == 0
    # 新增的序列号补一行，数量 1
    assert [row["product_serial_no"] for row in created] == ["SN-003"]
    assert created[0]["binding_id"] == 501
    assert created[0]["product_id"] == 10
    assert created[0]["quantity"] == Decimal("1")
    assert created[0]["line_status"] == "active"


def test_align_lines_validates_new_serials_before_writing():
    created: list = []
    holders: list = []

    async def _run():
        with ExitStack() as stack:
            old = _active_line(1, "SN-001")
            holders.append(old)
            _line_patches(stack, [old], created, unavailable={"SN-009"})
            await ps.PackingBindingService()._align_binding_lines(
                1, SimpleNamespace(id=501, product_id=10), ["SN-009"]
            )

    with pytest.raises(BusinessLogicError):
        asyncio.run(_run())
    # 新序列号不可用时：原有行不动、不落新行
    old = holders[0]
    assert old.save.await_count == 0
    assert getattr(old, "line_status", None) is None
    assert created == []


def test_align_lines_refuses_unbinding_while_sealing():
    async def _run():
        with ExitStack() as stack:
            old = _active_line(1, "SN-001")
            _line_patches(stack, [old], [])
            await ps.PackingBindingService()._align_binding_lines(
                1, SimpleNamespace(id=501, product_id=10), [], sealing=True
            )
            return old

    with pytest.raises(BusinessLogicError):
        asyncio.run(_run())


def test_update_reconciles_lines_with_submitted_serial_list():
    calls: list = []

    async def _run():
        with ExitStack() as stack:
            stack.enter_context(patch.object(ps, "in_transaction", new=lambda *a, **k: _FakeTx()))
            binding = SimpleNamespace(
                id=501,
                packing_quantity=Decimal("3"),
                product_serial_no="SN-001",
                serial_numbers=["SN-001", "SN-002"],
                box_no="BOX-0001",
                remarks=None,
                attachments=None,
            )
            binding.save = AsyncMock()
            stack.enter_context(patch.object(ps.PackingBinding, "get_or_none", new=AsyncMock(return_value=binding)))
            stack.enter_context(patch.object(ps, "assert_packing_binding_capability", new=lambda *a, **k: None))
            stack.enter_context(
                patch.object(ps.PackingBindingResponse, "model_validate", new=lambda obj: SimpleNamespace())
            )
            stack.enter_context(
                patch.object(ps, "enrich_packing_binding_capabilities_on_response", new=lambda b, resp: resp)
            )
            svc = ps.PackingBindingService()

            async def _align(tenant_id, target, serials, *, sealing=False):
                calls.append((serials, sealing))

            stack.enter_context(patch.object(svc, "_align_binding_lines", new=_align))
            # 编辑表单清空主序列号、改了清单：行对齐到新清单
            await svc.update_packing_binding(
                1,
                501,
                PackingBindingUpdate(product_serial_no="", serial_numbers=["SN-002", "SN-003"]),
                updated_by=7,
            )
            return binding

    binding = asyncio.run(_run())
    assert calls == [(["SN-002", "SN-003"], False)]
    # 表头镜像是有效行的清单；数量不因序列号清单变化而改
    assert binding.serial_numbers == ["SN-002", "SN-003"]
    assert binding.product_serial_no == "SN-002"
    assert binding.packing_quantity == Decimal("3")


def test_update_without_serial_fields_leaves_lines_alone():
    calls: list = []

    async def _run():
        with ExitStack() as stack:
            stack.enter_context(patch.object(ps, "in_transaction", new=lambda *a, **k: _FakeTx()))
            binding = SimpleNamespace(
                id=501,
                source_line_id=None,
                finished_goods_receipt_id=None,
                sales_delivery_id=None,
                product_id=10,
                packing_quantity=Decimal("8"),
                remarks=None,
                box_no="BOX-0001",
            )
            binding.save = AsyncMock()
            stack.enter_context(patch.object(ps.PackingBinding, "get_or_none", new=AsyncMock(return_value=binding)))
            stack.enter_context(patch.object(ps, "assert_packing_binding_capability", new=lambda *a, **k: None))
            stack.enter_context(
                patch.object(ps.PackingBindingResponse, "model_validate", new=lambda obj: SimpleNamespace())
            )
            stack.enter_context(
                patch.object(ps, "enrich_packing_binding_capabilities_on_response", new=lambda b, resp: resp)
            )
            svc = ps.PackingBindingService()

            async def _align(*a, **k):
                calls.append(a)

            stack.enter_context(patch.object(svc, "_align_binding_lines", new=_align))
            await svc.update_packing_binding(
                1, 501, PackingBindingUpdate(packing_quantity=Decimal("8")), updated_by=7
            )

    asyncio.run(_run())
    assert calls == []


def test_asn_lines_carry_spec_unit_and_batch():
    async def _run():
        with ExitStack() as stack:
            delivery = SimpleNamespace(id=102, delivery_code="XSCK20261207001", customer_name="客户甲")
            stack.enter_context(patch.object(ps.SalesDelivery, "get_or_none", new=AsyncMock(return_value=delivery)))
            box = SimpleNamespace(
                box_no="BOX-0001",
                packing_level="carton",
                parent_box_no=None,
                pallet_no=None,
                product_code="M-010",
                product_name="螺丝",
                product_spec="M6*20",
                product_unit="盒",
                batch_number="B20261201",
                packing_quantity=Decimal("5"),
                product_serial_no=None,
                serial_numbers=None,
                seal_status="bound",
            )

            class _Rows:
                def __init__(self, rows):
                    self.rows = rows

                def order_by(self, *args, **kwargs):
                    async def _aw():
                        return self.rows

                    return _aw()

            stack.enter_context(patch.object(ps.PackingBinding, "filter", new=lambda **kwargs: _Rows([box])))
            return await ps.PackingBindingService().get_asn_for_delivery(1, 102)

    asn = asyncio.run(_run())
    assert asn.lines[0].product_spec == "M6*20"
    assert asn.lines[0].product_unit == "盒"
    assert asn.lines[0].batch_number == "B20261201"


def _stored_binding(**overrides):
    data = dict(
        id=501,
        uuid="uuid-501",
        tenant_id=1,
        bound_by=7,
        bound_by_name="装箱员",
        packing_quantity=Decimal("3"),
        product_id=10,
        product_code="M-010",
        product_name="螺丝",
        bound_at=datetime.now(),
        created_at=datetime.now(),
        updated_at=datetime.now(),
    )
    data.update(overrides)
    return SimpleNamespace(**data)


def test_detail_response_accepts_empty_scan_box():
    """开箱扫码会话先建空箱（数量 0）再扫入：详情响应不能沿用创建时的「数量必须大于 0」。"""
    resp = PackingBindingResponse.model_validate(_stored_binding(packing_quantity=Decimal("0")))
    assert resp.packing_quantity == Decimal("0")
    # 创建入参仍然必须大于 0
    with pytest.raises(ValueError):
        PackingBindingCreateFromReceipt(product_id=10, packing_quantity=Decimal("0"))
