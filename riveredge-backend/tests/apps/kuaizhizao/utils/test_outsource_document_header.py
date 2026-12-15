"""委外工单 / 工序委外表头取值（写路径）与销售订单建单快照（单元级，无库）。"""

from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.utils.document_sales_order_snapshot import resolve_sales_order_snapshot
from apps.kuaizhizao.utils.outsource_document_header import (
    resolve_outsource_currency_fields,
    resolve_outsource_price_fields,
    resolve_outsource_supplier_contact_fields,
)
from apps.kuaizhizao.utils.production_record_snapshot import (
    manufacturing_department_snapshot_from_work_order,
    sales_snapshot_from_work_order,
)
from apps.kuaizhizao.utils.outsource_work_order_state import outsource_work_order_product_unit

pytestmark = pytest.mark.asyncio


def _supplier(**overrides):
    values = dict(
        id=8,
        code="S008",
        name="供应商八",
        # 联系人明细（单据表头的真源）
        contacts=[{"contact_person": " 王经理 ", "phone": " 13800000000 "}],
        default_currency_code=None,
        default_exchange_rate=None,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


# ---------- 价格类型 / 税率 / 未税金额 / 税额 ----------

async def test_price_fields_split_tax_inclusive_total():
    fields = resolve_outsource_price_fields(
        total_amount=Decimal("1130"), price_type=None, tax_rate=Decimal("13")
    )
    assert fields == {
        "price_type": "tax_inclusive",
        "tax_rate": Decimal("13"),
        "net_amount": Decimal("1000.00"),
        "tax_amount": Decimal("130.00"),
    }


async def test_price_fields_split_tax_exclusive_total():
    fields = resolve_outsource_price_fields(
        total_amount=Decimal("1000"), price_type="tax_exclusive", tax_rate=13
    )
    assert fields["price_type"] == "tax_exclusive"
    assert (fields["net_amount"], fields["tax_amount"]) == (Decimal("1000.00"), Decimal("130.00"))


async def test_price_fields_keep_amounts_empty_without_tax_rate():
    # 没填税率：不拆未税金额 / 税额（两项留空），不猜默认税率
    fields = resolve_outsource_price_fields(total_amount=Decimal("1130"), price_type=None, tax_rate=None)
    assert fields == {"price_type": "tax_inclusive", "tax_rate": None, "net_amount": None, "tax_amount": None}


async def test_price_fields_zero_tax_rate_splits_as_zero_tax():
    fields = resolve_outsource_price_fields(total_amount=Decimal("1000"), price_type=None, tax_rate=0)
    assert (fields["tax_rate"], fields["net_amount"], fields["tax_amount"]) == (
        Decimal("0"),
        Decimal("1000.00"),
        Decimal("0.00"),
    )


async def test_price_fields_invalid_price_type_falls_back_to_inclusive():
    fields = resolve_outsource_price_fields(total_amount=100, price_type="含税", tax_rate=None)
    assert fields["price_type"] == "tax_inclusive"


# ---------- 币种 / 汇率 / 供应商联系人 ----------

async def test_currency_defaults_to_document_currency_when_not_provided():
    # 委外单价是本币口径：没传币种时不拿供应商默认币种顶替
    fields = resolve_outsource_currency_fields(
        _supplier(default_currency_code="USD", default_exchange_rate=Decimal("7.1000")),
        currency=None,
        exchange_rate=None,
    )
    assert fields == {"currency": "CNY", "exchange_rate": Decimal("1")}


async def test_currency_uses_supplier_default_rate_for_supplier_default_currency():
    fields = resolve_outsource_currency_fields(
        _supplier(default_currency_code="usd", default_exchange_rate=Decimal("7.1000")),
        currency=" USD ",
        exchange_rate=None,
    )
    assert fields == {"currency": "USD", "exchange_rate": Decimal("7.1000")}


async def test_currency_keeps_provided_values():
    fields = resolve_outsource_currency_fields(
        _supplier(default_currency_code="USD", default_exchange_rate=Decimal("7.1000")),
        currency="EUR",
        exchange_rate=Decimal("7.8"),
    )
    assert fields == {"currency": "EUR", "exchange_rate": Decimal("7.8")}
    other = resolve_outsource_currency_fields(
        _supplier(default_currency_code="USD", default_exchange_rate=Decimal("7.1000")),
        currency="EUR",
        exchange_rate=None,
    )
    assert other == {"currency": "EUR", "exchange_rate": Decimal("1")}


async def test_supplier_contact_taken_from_contact_rows_when_not_provided():
    fields = resolve_outsource_supplier_contact_fields(_supplier(), supplier_contact=None, supplier_phone="")
    assert fields == {"supplier_contact": "王经理", "supplier_phone": "13800000000"}
    provided = resolve_outsource_supplier_contact_fields(
        _supplier(), supplier_contact=" 李工 ", supplier_phone="021-1"
    )
    assert provided == {"supplier_contact": "李工", "supplier_phone": "021-1"}


async def test_supplier_contact_ignores_legacy_head_fields_and_rows_without_name():
    # 真源只认 contacts 明细：供应商的 legacy 单联系人头字段不作数
    legacy_only = resolve_outsource_supplier_contact_fields(
        _supplier(contacts=[], contact_person="张工", phone="13920002467"), supplier_contact=None, supplier_phone=None
    )
    assert legacy_only == {"supplier_contact": None, "supplier_phone": None}
    # 只有电话没有姓名的行不顶替；取第一条有姓名的行（camelCase 键也认）
    rows = resolve_outsource_supplier_contact_fields(
        _supplier(
            contacts=[
                {"phone": "0512-66003003"},
                {"contactPerson": " 李采购 ", "phone": "0755-26003002"},
                {"contact_person": "第三人", "phone": "3"},
            ]
        ),
        supplier_contact=None,
        supplier_phone=None,
    )
    assert rows == {"supplier_contact": "李采购", "supplier_phone": "0755-26003002"}


# ---------- 销售订单建单快照 ----------

def _sales_order():
    return SimpleNamespace(
        id=501,
        order_code="XS20261207001",
        customer_id=9,
        customer_name=" 长安客户 ",
        customer_order_no="PO-77",
        project_name="新车项目",
    )


async def test_sales_order_snapshot_fills_missing_fields_without_querying_when_complete():
    current = {
        "sales_order_code": "XS1",
        "customer_id": 1,
        "customer_name": "甲",
        "customer_order_no": "PO1",
        "project_name": "项目",
    }
    with patch("apps.kuaizhizao.models.sales_order.SalesOrder") as so_cls:
        resolved = await resolve_sales_order_snapshot(1, 501, current)
    so_cls.get_or_none.assert_not_called()
    assert resolved == current


async def test_sales_order_snapshot_resolves_from_sales_order():
    with patch(
        "apps.kuaizhizao.models.sales_order.SalesOrder",
        SimpleNamespace(get_or_none=AsyncMock(return_value=_sales_order())),
    ) as so_cls:
        resolved = await resolve_sales_order_snapshot(
            1,
            501,
            {
                "sales_order_code": None,
                "customer_id": None,
                "customer_name": None,
                "customer_order_no": None,
                "project_name": None,
            },
        )
    so_cls.get_or_none.assert_awaited_once_with(id=501, tenant_id=1, deleted_at__isnull=True)
    assert resolved == {
        "sales_order_code": "XS20261207001",
        "customer_id": 9,
        "customer_name": "长安客户",
        "customer_order_no": "PO-77",
        "project_name": "新车项目",
    }


async def test_sales_order_snapshot_keeps_given_values_and_only_touches_requested_keys():
    with patch(
        "apps.kuaizhizao.models.sales_order.SalesOrder",
        SimpleNamespace(get_or_none=AsyncMock(return_value=_sales_order())),
    ):
        resolved = await resolve_sales_order_snapshot(
            1,
            501,
            {"customer_name": "指定客户", "customer_order_no": "  ", "project_name": None},
        )
    # 没给出的键（销售订单编码等）不补；给了的客户名保留；客户订单号缺省用销售订单自己的客户订单号
    assert resolved == {
        "customer_name": "指定客户",
        "customer_order_no": "PO-77",
        "project_name": "新车项目",
    }


async def test_sales_order_snapshot_customer_order_no_defaults_to_order_code():
    sales_order = _sales_order()
    sales_order.customer_order_no = None
    with patch(
        "apps.kuaizhizao.models.sales_order.SalesOrder",
        SimpleNamespace(get_or_none=AsyncMock(return_value=sales_order)),
    ):
        resolved = await resolve_sales_order_snapshot(1, 501, {"customer_order_no": None})
    assert resolved == {"customer_order_no": "XS20261207001"}


async def test_sales_order_snapshot_unchanged_without_order_or_when_order_missing():
    current = {"customer_id": None}
    with patch("apps.kuaizhizao.models.sales_order.SalesOrder") as so_cls:
        assert await resolve_sales_order_snapshot(1, None, current) is current
        so_cls.get_or_none = AsyncMock(return_value=None)
        assert await resolve_sales_order_snapshot(1, 501, current) is current


async def test_sales_order_snapshot_priority_follows_order_unless_given():
    sales_order = _sales_order()
    sales_order.priority = " urgent "
    with patch(
        "apps.kuaizhizao.models.sales_order.SalesOrder",
        SimpleNamespace(get_or_none=AsyncMock(return_value=sales_order)),
    ):
        # 没显式传：随销售订单
        assert await resolve_sales_order_snapshot(1, 501, {"priority": None}) == {"priority": "urgent"}
        # 显式传了：用传的（已有值的键原样返回，不查库）
        assert await resolve_sales_order_snapshot(1, 501, {"priority": "low"}) == {"priority": "low"}
    # 销售订单没有优先级：留空，由调用方落默认值
    sales_order.priority = None
    with patch(
        "apps.kuaizhizao.models.sales_order.SalesOrder",
        SimpleNamespace(get_or_none=AsyncMock(return_value=sales_order)),
    ):
        assert await resolve_sales_order_snapshot(1, 501, {"priority": None}) == {"priority": None}


async def test_sales_order_snapshot_derives_order_name_for_work_orders():
    with patch(
        "apps.kuaizhizao.models.sales_order.SalesOrder",
        SimpleNamespace(get_or_none=AsyncMock(return_value=_sales_order())),
    ):
        resolved = await resolve_sales_order_snapshot(1, 501, {"sales_order_name": None})
    assert resolved == {"sales_order_name": "XS20261207001 - 长安客户"}


# ---------- 工序委外从工单原样带的快照 ----------

async def test_work_order_snapshots_copied_as_is():
    work_order = SimpleNamespace(
        sales_order_id=501,
        sales_order_code="XS501",
        customer_id=9,
        customer_name="客户九",
        customer_order_no="PO-9",
        project_name=None,
        manufacturing_department_id=3,
        manufacturing_department_name=" 生产三部 ",
    )
    assert sales_snapshot_from_work_order(work_order) == {
        "sales_order_id": 501,
        "sales_order_code": "XS501",
        "customer_id": 9,
        "customer_name": "客户九",
        "customer_order_no": "PO-9",
        "project_name": None,
    }
    assert manufacturing_department_snapshot_from_work_order(work_order) == {
        "department_id": 3,
        "department_name": "生产三部",
    }


async def test_work_order_product_snapshot_prefers_work_order_then_master():
    from apps.kuaizhizao.utils import production_record_snapshot as mod

    work_order = SimpleNamespace(
        product_id=31,
        product_code="P0031",
        product_name="产品三一",
        product_spec=" 规格A ",
        product_model=None,
        required_date=datetime(2026, 12, 31, 23, 59, 59),
    )
    master = AsyncMock(
        return_value={"product_spec": "主数据规格", "product_model": "M-31", "product_unit": "件"}
    )
    with patch.object(mod, "load_product_master_snapshot", master):
        snapshot = await mod.load_work_order_snapshot_product(1, work_order)
    master.assert_awaited_once_with(1, 31)
    assert snapshot == {
        "product_id": 31,
        "product_code": "P0031",
        "product_name": "产品三一",
        "product_spec": "规格A",
        "product_model": "M-31",
        "product_unit": "件",
    }


async def test_product_unit_reads_own_snapshot():
    assert outsource_work_order_product_unit(SimpleNamespace(product_unit="千克")) == "千克"
    assert outsource_work_order_product_unit(SimpleNamespace()) == "件"
