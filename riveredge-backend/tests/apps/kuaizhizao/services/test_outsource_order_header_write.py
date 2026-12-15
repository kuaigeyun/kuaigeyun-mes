"""委外工单 / 工序委外建单与编辑时的表头落值（服务级，无库：查询全部打桩，create 的关键字按真实模型字段校验）。

覆盖：单据日期默认建单当天、产品快照、附件落库、价格类型 / 税率 / 未税金额 / 税额、币种 / 汇率、经办部门、
供应商联系人、销售订单与客户；工序委外从来源工单原样带产品 / 生产部门 / 销售订单 / 客户 / 需求日期。
"""

from contextlib import asynccontextmanager
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.models.outsource_order import OutsourceOrder
from apps.kuaizhizao.models.outsource_work_order import OutsourceWorkOrder
from apps.kuaizhizao.schemas.outsource_order import OutsourceOrderCreateFromWorkOrder, OutsourceOrderUpdate
from apps.kuaizhizao.schemas.outsource_work_order import OutsourceWorkOrderCreate, OutsourceWorkOrderUpdate
from apps.kuaizhizao.services.outsource_service import OutsourceService
from apps.kuaizhizao.services.outsource_work_order_service import OutsourceWorkOrderService

pytestmark = pytest.mark.asyncio

SITE_TODAY = date(2026, 12, 7)


class _FakeModel:
    """替身模型：create 的关键字必须是真实模型的字段名，否则按 Tortoise 的 FieldError 报错。"""

    real = None
    created: list = []

    def __init__(self, **values):
        self.__dict__.update(values)

    @classmethod
    def filter(cls, **kwargs):
        return _FakeQuery(cls, **kwargs)

    @classmethod
    async def create(cls, **kwargs):
        unknown = set(kwargs) - set(cls.real._meta.fields_db_projection)
        if unknown:
            raise AssertionError(f"{cls.__name__}.create 收到非模型字段: {sorted(unknown)}")
        cls.created.append(kwargs)
        return cls(**kwargs)


class _FakeModelWorkOrder(_FakeModel):
    real = OutsourceWorkOrder
    created = []


class _FakeModelOrder(_FakeModel):
    real = OutsourceOrder
    created = []


class _FakeQuery:
    def __init__(self, cls, **kwargs):
        self._cls = cls
        self.result = None

    def order_by(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    async def values_list(self, *args, **kwargs):
        return []

    async def first(self):
        return self.result


def _material():
    return SimpleNamespace(
        id=31, code="P0031", name="产品三一", is_active=True, specification=" 规格A ", model="M-31"
    )


def _supplier():
    return SimpleNamespace(
        id=8,
        code="S008",
        name="供应商八",
        # 联系人明细（单据表头的真源）
        contacts=[{"contact_person": "王经理", "phone": "13800000000"}],
        default_currency_code="USD",
        default_exchange_rate=Decimal("7.1000"),
    )


def _work_order():
    return SimpleNamespace(
        id=900,
        code="GD20261207001",
        name="工单九百",
        product_id=31,
        product_code="P0031",
        product_name="产品三一",
        product_spec="规格A",
        product_model=None,
        required_date=datetime(2026, 12, 31, 23, 59, 59),
        sales_order_id=501,
        sales_order_code="XS501",
        customer_id=9,
        customer_name="客户九",
        customer_order_no="PO-9",
        project_name="新车项目",
        priority="high",
        manufacturing_department_id=3,
        manufacturing_department_name="生产三部",
    )


@asynccontextmanager
async def _tx():
    yield


def _patched_first(target: str, result):
    """把 `<模块>.<Model>.filter(...).first()` 打成固定返回 result。"""
    query = _FakeQuery(None)
    query.result = result
    return patch(target, SimpleNamespace(filter=lambda **kwargs: query))


# ==================== 委外工单 ====================

def _owo_create_data(**overrides):
    values = dict(
        product_id=31,
        product_code="P0031",
        product_name="产品三一",
        quantity=Decimal("10"),
        supplier_id=8,
        supplier_code="S008",
        supplier_name="供应商八",
        unit_price=Decimal("113"),
        total_amount=Decimal("1130"),
        tax_rate=Decimal("13"),
        department_id=3,
        sales_order_id=501,
        attachments=[{"name": "外协要求.pdf", "url": "/files/a.pdf"}],
    )
    values.update(overrides)
    return OutsourceWorkOrderCreate(**values)


async def _create_owo(data):
    svc = OutsourceWorkOrderService()
    svc.business_config_service = SimpleNamespace(check_node_enabled=AsyncMock(return_value=True))
    svc.get_user_info = AsyncMock(return_value={"name": "张三"})
    svc._to_response = AsyncMock(return_value="RESP")
    code_query = _FakeQuery(None)

    class _CodeLookup:
        @staticmethod
        def filter(**kwargs):
            return code_query

    _CodeLookup.create = _FakeModelWorkOrder.create

    sales_fields = {
        "sales_order_code": "XS501",
        "customer_id": 9,
        "customer_name": "客户九",
        "customer_order_no": "PO-9",
        "project_name": "新车项目",
    }

    async def _sales_resolver(tenant_id, sales_order_id, current):
        # 与真实函数同口径：没关联销售订单原样返回；优先级请求体给了用请求体的，否则给销售订单的
        if not sales_order_id:
            return dict(current)
        return {**sales_fields, "priority": current.get("priority") or "urgent"}

    with patch("apps.kuaizhizao.services.outsource_work_order_service.in_transaction", _tx), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.OutsourceWorkOrder", _CodeLookup
    ), _patched_first("apps.kuaizhizao.services.outsource_work_order_service.Material", _material()), _patched_first(
        "apps.kuaizhizao.services.outsource_work_order_service.Supplier", _supplier()
    ), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.get_material_source_type",
        AsyncMock(return_value="Outsource"),
    ), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.get_material_source_config",
        AsyncMock(return_value={"outsource_supplier_id": 8, "outsource_operation": "电镀"}),
    ), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.validate_material_source_config",
        AsyncMock(return_value=(True, [])),
    ), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.normalize_outsource_operation_value",
        AsyncMock(return_value="电镀"),
    ), patch(
        "apps.kuaizhizao.services.document_recognition.ensure_payable_recognition_on_create",
        AsyncMock(return_value="on_receipt"),
    ), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.material_snapshot_unit_name",
        AsyncMock(return_value="个"),
    ), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.snapshot_department_field",
        AsyncMock(return_value={"department_id": 3, "department_name": "生产三部"}),
    ), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.resolve_sales_order_snapshot",
        AsyncMock(side_effect=_sales_resolver),
    ) as sales_resolver, patch(
        "apps.kuaizhizao.services.outsource_work_order_service.to_site_date", lambda value: SITE_TODAY
    ):
        _FakeModelWorkOrder.created = []
        result = await svc.create_outsource_work_order(1, data, created_by=5)

    assert result == "RESP"
    sales_resolver.assert_awaited_once()
    assert _FakeModelWorkOrder.created, "没有调用建单"
    return _FakeModelWorkOrder.created[0], sales_resolver.await_args


async def test_create_outsource_work_order_writes_header_snapshots():
    created, sales_call = await _create_owo(_owo_create_data())

    assert created["order_date"] == SITE_TODAY  # 没填单据日期取建单当天
    assert created["attachments"] == [{"name": "外协要求.pdf", "url": "/files/a.pdf"}]
    assert (created["product_spec"], created["product_model"], created["product_unit"]) == ("规格A", "M-31", "个")
    # 含税口径：总金额 1130 是价税合计，按 13% 拆成 1000 + 130
    assert (created["total_amount"], created["price_type"], created["tax_rate"]) == (
        Decimal("1130"),
        "tax_inclusive",
        Decimal("13"),
    )
    assert (created["net_amount"], created["tax_amount"]) == (Decimal("1000.00"), Decimal("130.00"))
    # 没传币种：单据本币 CNY / 1，不拿供应商默认币种（USD）顶替
    assert (created["currency"], created["exchange_rate"]) == ("CNY", Decimal("1"))
    assert (created["supplier_contact"], created["supplier_phone"]) == ("王经理", "13800000000")
    assert (created["department_id"], created["department_name"]) == (3, "生产三部")
    # 销售订单与客户从销售订单补（调用方只给销售订单 ID）
    assert sales_call.args[1] == 501
    assert "sales_order_name" not in sales_call.args[2]
    assert {k: created[k] for k in ("sales_order_code", "customer_id", "customer_name", "customer_order_no", "project_name")} == {
        "sales_order_code": "XS501",
        "customer_id": 9,
        "customer_name": "客户九",
        "customer_order_no": "PO-9",
        "project_name": "新车项目",
    }
    # 优先级没显式传：交给销售订单补（传 None），落销售订单的优先级
    assert sales_call.args[2]["priority"] is None
    assert created["priority"] == "urgent"


async def test_create_outsource_work_order_explicit_priority_wins():
    created, sales_call = await _create_owo(_owo_create_data(priority=" low "))
    assert sales_call.args[2]["priority"] == "low"
    assert created["priority"] == "low"


async def test_create_outsource_work_order_priority_defaults_without_sales_order():
    created, sales_call = await _create_owo(_owo_create_data(sales_order_id=None))
    assert sales_call.args[2]["priority"] is None
    assert created["priority"] == "normal"


async def test_create_outsource_work_order_without_tax_rate_keeps_amounts_unsplit():
    created, _ = await _create_owo(
        _owo_create_data(
            tax_rate=None,
            currency="USD",
            exchange_rate=None,
            department_id=None,
            sales_order_id=None,
            attachments=None,
            required_date=datetime(2026, 12, 20, 23, 59, 59),
            order_date=date(2026, 12, 1),
        )
    )
    assert created["order_date"] == date(2026, 12, 1)
    assert created["required_date"] == datetime(2026, 12, 20, 23, 59, 59)
    assert created["attachments"] is None
    assert (created["price_type"], created["tax_rate"], created["net_amount"], created["tax_amount"]) == (
        "tax_inclusive",
        None,
        None,
        None,
    )
    # 币种是供应商默认币种而汇率没传：取供应商默认汇率
    assert (created["currency"], created["exchange_rate"]) == ("USD", Decimal("7.1000"))


async def _update_owo(existing, data):
    svc = OutsourceWorkOrderService()
    svc.get_user_info = AsyncMock(return_value={"name": "李四"})
    svc._to_response = AsyncMock(return_value="RESP")
    existing.save = AsyncMock()
    existing.supplier_id = 8
    supplier_query = _FakeQuery(None)
    supplier_query.result = _supplier()

    class _Existing:
        @staticmethod
        def filter(**kwargs):
            q = _FakeQuery(None)
            q.result = existing
            return q

    with patch(
        "apps.kuaizhizao.services.outsource_work_order_service.in_transaction", _tx
    ), patch("apps.kuaizhizao.services.outsource_work_order_service.OutsourceWorkOrder", _Existing), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.Supplier",
        SimpleNamespace(filter=lambda **kwargs: supplier_query),
    ), patch(
        "apps.kuaizhizao.services.outsource_work_order_service.snapshot_department_field",
        AsyncMock(return_value={"department_id": 4, "department_name": "采购部"}),
    ):
        result = await svc.update_outsource_work_order(1, 1, data, updated_by=6)
    assert result == "RESP"
    existing.save.assert_awaited_once()
    return existing


def _existing_owo():
    return SimpleNamespace(
        id=1,
        code="WW2026120700001",
        status="draft",
        quantity=Decimal("10"),
        unit_price=Decimal("113"),
        total_amount=Decimal("1130"),
        price_type="tax_inclusive",
        tax_rate=Decimal("13"),
        net_amount=Decimal("1000.00"),
        tax_amount=Decimal("130.00"),
        currency="CNY",
        exchange_rate=Decimal("1"),
        supplier_contact="旧联系人",
        supplier_phone=None,
        department_id=3,
        department_name="生产三部",
        sales_order_id=501,
        sales_order_code="XS501",
        customer_id=9,
        customer_name="客户九",
        customer_order_no="PO-9",
        project_name=None,
        order_date=date(2026, 12, 1),
        remarks=None,
        attachments=None,
    )


async def test_update_outsource_work_order_recomputes_amounts_and_tax():
    existing = _existing_owo()
    await _update_owo(
        existing,
        OutsourceWorkOrderUpdate(
            quantity=Decimal("20"), tax_rate=Decimal("6"), department_id=4, supplier_contact="  "
        ),
    )
    assert (existing.quantity, existing.total_amount) == (Decimal("20"), Decimal("2260"))
    # 含税 2260 按 6% 拆：未税 2132.08、税额 127.92
    assert (existing.net_amount, existing.tax_amount) == (Decimal("2132.08"), Decimal("127.92"))
    assert existing.tax_rate == Decimal("6")
    assert (existing.department_id, existing.department_name) == (4, "采购部")
    assert existing.supplier_contact is None  # 传空即清空
    assert existing.supplier_phone is None
    # 没传的字段不动
    assert existing.sales_order_code == "XS501" and existing.order_date == date(2026, 12, 1)


async def test_update_outsource_work_order_clearing_tax_rate_clears_split():
    existing = _existing_owo()
    await _update_owo(existing, OutsourceWorkOrderUpdate(tax_rate=None))
    assert (existing.tax_rate, existing.net_amount, existing.tax_amount) == (None, None, None)
    assert existing.total_amount == Decimal("1130")


async def test_update_outsource_work_order_exclusive_price_type_recomputes():
    existing = _existing_owo()
    await _update_owo(existing, OutsourceWorkOrderUpdate(price_type="tax_exclusive"))
    # 不含税口径：1130 是未税金额，税额 146.90
    assert existing.price_type == "tax_exclusive"
    assert (existing.net_amount, existing.tax_amount) == (Decimal("1130.00"), Decimal("146.90"))


async def test_update_outsource_work_order_currency_change_without_rate():
    existing = _existing_owo()
    await _update_owo(existing, OutsourceWorkOrderUpdate(currency="USD"))
    assert (existing.currency, existing.exchange_rate) == ("USD", Decimal("7.1000"))
    existing = _existing_owo()
    await _update_owo(existing, OutsourceWorkOrderUpdate(currency="EUR"))
    assert (existing.currency, existing.exchange_rate) == ("EUR", Decimal("1"))
    existing = _existing_owo()
    await _update_owo(existing, OutsourceWorkOrderUpdate(currency="CNY"))
    assert (existing.currency, existing.exchange_rate) == ("CNY", Decimal("1"))


async def test_update_outsource_work_order_fills_sales_snapshot_from_order():
    existing = _existing_owo()
    existing.project_name = None
    existing.customer_name = None
    with patch(
        "apps.kuaizhizao.services.outsource_work_order_service.resolve_sales_order_snapshot",
        AsyncMock(
            return_value={
                "sales_order_code": "XS501",
                "customer_id": 9,
                "customer_name": "客户九",
                "customer_order_no": "PO-9",
                "project_name": "新车项目",
            }
        ),
    ) as resolver:
        await _update_owo(existing, OutsourceWorkOrderUpdate(project_name="  ", customer_name=""))
    assert resolver.await_args.args[1] == 501
    # 空白的项目名称 / 客户名按销售订单补回
    assert (existing.project_name, existing.customer_name) == ("新车项目", "客户九")


async def test_update_outsource_work_order_changing_order_reloads_order_code():
    existing = _existing_owo()
    with patch(
        "apps.kuaizhizao.services.outsource_work_order_service.resolve_sales_order_snapshot",
        AsyncMock(
            return_value={
                "sales_order_code": "XS999",
                "customer_id": 1,
                "customer_name": "甲",
                "customer_order_no": "X",
                "project_name": None,
            }
        ),
    ) as resolver:
        await _update_owo(existing, OutsourceWorkOrderUpdate(sales_order_id=999))
    # 换了销售订单：编号重取，不沿用旧编号
    assert resolver.await_args.args[:2] == (1, 999)
    assert resolver.await_args.args[2]["sales_order_code"] is None
    assert existing.sales_order_code == "XS999"


# ==================== 工序委外 ====================

async def _create_order(data, work_order=None, work_order_operation=None):
    svc = OutsourceService()
    svc.get_user_info = AsyncMock(return_value={"name": "张三"})
    svc.generate_code = AsyncMock(return_value="OS20261207000001")
    svc._compute_outsourceable_breakdown = AsyncMock(return_value={"outsourceable_quantity": Decimal("100")})
    svc._apply_outsource_to_work_order_operation = AsyncMock()
    work_order = work_order or _work_order()
    work_order_operation = work_order_operation or SimpleNamespace(
        id=71,
        operation_id=5,
        operation_code="OP05",
        operation_name="电镀",
        planned_start_date=None,
        planned_end_date=None,
    )
    _FakeModelOrder.created = []
    with patch(
        "apps.kuaizhizao.utils.stock_posting.reuse_or_begin_transaction", _tx
    ), patch("apps.kuaizhizao.utils.stock_posting._lock", AsyncMock()), patch(
        "apps.kuaizhizao.services.outsource_service.in_transaction", _tx
    ), _patched_first(
        "apps.kuaizhizao.services.outsource_service.WorkOrder", work_order
    ), _patched_first(
        "apps.kuaizhizao.services.outsource_service.WorkOrderOperation", work_order_operation
    ), _patched_first("apps.kuaizhizao.services.outsource_service.Supplier", _supplier()), patch(
        "apps.kuaizhizao.services.outsource_service.OutsourceOrder", _FakeModelOrder
    ), patch(
        "apps.kuaizhizao.services.document_recognition.ensure_payable_recognition_on_create",
        AsyncMock(return_value="on_receipt"),
    ), patch(
        "apps.kuaizhizao.services.outsource_service.load_work_order_snapshot_product",
        AsyncMock(
            return_value={
                "product_id": 31,
                "product_code": "P0031",
                "product_name": "产品三一",
                "product_spec": "规格A",
                "product_model": "M-31",
                "product_unit": "件",
            }
        ),
    ), patch(
        "apps.kuaizhizao.services.outsource_service.snapshot_department_field",
        AsyncMock(side_effect=lambda value: {"department_id": value, "department_name": "采购部" if value else None}),
    ) as department_resolver, patch(
        "apps.kuaizhizao.services.outsource_service.OutsourceOrderResponse",
        SimpleNamespace(model_validate=lambda value: value),
    ), patch(
        "apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService"
    ) as relation_svc, patch(
        "apps.kuaizhizao.services.outsource_service.to_site_date", lambda value: SITE_TODAY
    ):
        relation_svc.return_value.create_relation = AsyncMock()
        # 走「从工单工序创建」的完整路径：请求体 → 委外单创建数据 → 建单
        result = await svc.create_outsource_order_from_work_order(1, 900, data, created_by=5)
    assert isinstance(result, _FakeModelOrder)
    return _FakeModelOrder.created[0], department_resolver


def _from_work_order_request(**overrides):
    values = dict(work_order_operation_id=71, supplier_id=8, outsource_quantity=Decimal("5"), unit_price=Decimal("20"))
    values.update(overrides)
    return OutsourceOrderCreateFromWorkOrder(**values)


async def test_create_outsource_order_carries_work_order_snapshots():
    created, department_resolver = await _create_order(_from_work_order_request(tax_rate=Decimal("13")))
    assert created["order_date"] == SITE_TODAY
    assert created["required_date"] == datetime(2026, 12, 31, 23, 59, 59)  # 工单的需求交期
    assert (created["product_id"], created["product_code"], created["product_name"], created["product_spec"], created["product_unit"]) == (
        31, "P0031", "产品三一", "规格A", "件",
    )
    assert (created["sales_order_id"], created["sales_order_code"], created["customer_id"], created["customer_name"], created["customer_order_no"], created["project_name"]) == (
        501, "XS501", 9, "客户九", "PO-9", "新车项目",
    )
    # 没传部门：取来源工单的生产部门，不查部门主数据
    assert (created["department_id"], created["department_name"]) == (3, "生产三部")
    department_resolver.assert_not_awaited()
    assert (created["total_amount"], created["net_amount"], created["tax_amount"]) == (
        Decimal("100.00"),
        Decimal("88.50"),
        Decimal("11.50"),
    )
    assert (created["currency"], created["exchange_rate"]) == ("CNY", Decimal("1"))
    assert (created["supplier_contact"], created["supplier_phone"]) == ("王经理", "13800000000")
    assert created["priority"] == "high"  # 没传优先级：取来源工单的


async def test_create_outsource_order_explicit_priority_wins():
    created, _ = await _create_order(_from_work_order_request(priority=" urgent "))
    assert created["priority"] == "urgent"


async def test_create_outsource_order_explicit_department_uses_master_name():
    created, department_resolver = await _create_order(_from_work_order_request(department_id=4))
    assert (created["department_id"], created["department_name"]) == (4, "采购部")
    assert department_resolver.await_args.args == (4,)


async def test_create_outsource_order_explicit_empty_department_stays_empty():
    created, department_resolver = await _create_order(_from_work_order_request(department_id=None))
    assert (created["department_id"], created["department_name"]) == (None, None)
    department_resolver.assert_awaited_once_with(None)


async def test_create_from_work_order_endpoint_carries_header_fields():
    svc = OutsourceService()
    captured = {}

    async def _capture(tenant_id, outsource_order_data, created_by):
        captured.update(outsource_order_data.model_dump())
        captured["__fields_set__"] = set(outsource_order_data.model_fields_set)
        return "RESP"

    svc.create_outsource_order = _capture
    request = _from_work_order_request(
        order_date=date(2026, 12, 1),
        currency="USD",
        exchange_rate=Decimal("7.1"),
        tax_rate=Decimal("13"),
        department_id=None,
        supplier_contact="李工",
        supplier_phone="010",
        attachments=[{"name": "a.pdf"}],
        remarks="加急",
        priority="urgent",
    )
    work_order_operation = SimpleNamespace(
        id=71, operation_id=5, operation_code="OP05", operation_name="电镀", planned_start_date=None, planned_end_date=None
    )
    with _patched_first("apps.kuaizhizao.services.outsource_service.WorkOrder", _work_order()), _patched_first(
        "apps.kuaizhizao.services.outsource_service.WorkOrderOperation", work_order_operation
    ), _patched_first("apps.kuaizhizao.services.outsource_service.Supplier", _supplier()):
        result = await svc.create_outsource_order_from_work_order(1, 900, request, created_by=5)

    assert result == "RESP"
    assert captured["order_date"] == date(2026, 12, 1)
    assert (captured["currency"], captured["exchange_rate"], captured["tax_rate"]) == ("USD", Decimal("7.1"), Decimal("13"))
    # 请求体显式传了空部门：进入字段集合，建单按「传了部门」处理（不留部门）
    assert "department_id" in captured["__fields_set__"] and captured["department_id"] is None
    assert (captured["supplier_contact"], captured["supplier_phone"]) == ("李工", "010")
    assert captured["attachments"] == [{"name": "a.pdf"}]
    assert captured["priority"] == "urgent"

    captured.clear()
    with _patched_first("apps.kuaizhizao.services.outsource_service.WorkOrder", _work_order()), _patched_first(
        "apps.kuaizhizao.services.outsource_service.WorkOrderOperation", work_order_operation
    ), _patched_first("apps.kuaizhizao.services.outsource_service.Supplier", _supplier()):
        await svc.create_outsource_order_from_work_order(1, 900, _from_work_order_request(), created_by=5)
    # 请求体没传部门：不进入字段集合，建单取来源工单的生产部门
    assert "department_id" not in captured["__fields_set__"]


async def test_update_outsource_order_recomputes_and_clears():
    existing = SimpleNamespace(
        id=1,
        code="OS2026120700001",
        status="draft",
        supplier_id=8,
        unit_price=Decimal("20"),
        outsource_quantity=Decimal("5"),
        total_amount=Decimal("100"),
        price_type="tax_inclusive",
        tax_rate=Decimal("13"),
        net_amount=Decimal("88.50"),
        tax_amount=Decimal("11.50"),
        currency="CNY",
        exchange_rate=Decimal("1"),
        supplier_contact="旧联系人",
        supplier_phone=None,
        department_id=3,
        department_name="生产三部",
        priority="high",
        work_order_operation_id=71,
        save=AsyncMock(),
    )
    svc = OutsourceService()
    svc.get_user_info = AsyncMock(return_value={"name": "李四"})
    supplier_query = _FakeQuery(None)
    supplier_query.result = _supplier()

    class _Existing:
        @staticmethod
        def filter(**kwargs):
            q = _FakeQuery(None)
            q.result = existing
            return q

    with patch("apps.kuaizhizao.services.outsource_service.in_transaction", _tx), patch(
        "apps.kuaizhizao.services.outsource_service.OutsourceOrder", _Existing
    ), patch(
        "apps.kuaizhizao.services.outsource_service.Supplier",
        SimpleNamespace(filter=lambda **kwargs: supplier_query),
    ), patch(
        "apps.kuaizhizao.services.outsource_service.snapshot_department_field",
        AsyncMock(return_value={"department_id": 4, "department_name": "采购部"}),
    ), patch(
        "apps.kuaizhizao.services.outsource_service.OutsourceOrderResponse",
        SimpleNamespace(model_validate=lambda value: value),
    ):
        await svc.update_outsource_order(
            1,
            1,
            OutsourceOrderUpdate(
                outsource_quantity=Decimal("10"), tax_rate=None, department_id=4, supplier_contact=" ", priority=" low "
            ),
            updated_by=6,
        )
    assert (existing.outsource_quantity, existing.total_amount) == (Decimal("10"), Decimal("200.00"))
    assert (existing.tax_rate, existing.net_amount, existing.tax_amount) == (None, None, None)
    assert (existing.department_id, existing.department_name) == (4, "采购部")
    assert existing.supplier_contact is None  # 传空即清空
    assert existing.supplier_phone is None  # 没传的不动
    assert existing.priority == "low"  # 传了的去首尾空白


async def test_update_outsource_order_untouched_header_stays():
    existing = SimpleNamespace(
        id=1,
        code="OS2026120700001",
        status="draft",
        supplier_id=8,
        unit_price=Decimal("20"),
        outsource_quantity=Decimal("5"),
        total_amount=Decimal("100"),
        price_type="tax_inclusive",
        tax_rate=Decimal("13"),
        net_amount=Decimal("88.50"),
        tax_amount=Decimal("11.50"),
        currency="CNY",
        exchange_rate=Decimal("1"),
        supplier_contact="原联系人",
        supplier_phone="111",
        department_id=3,
        department_name="生产三部",
        priority="high",
        work_order_operation_id=71,
        save=AsyncMock(),
    )
    svc = OutsourceService()
    svc.get_user_info = AsyncMock(return_value={"name": "李四"})

    class _Existing:
        @staticmethod
        def filter(**kwargs):
            q = _FakeQuery(None)
            q.result = existing
            return q

    with patch("apps.kuaizhizao.services.outsource_service.in_transaction", _tx), patch(
        "apps.kuaizhizao.services.outsource_service.OutsourceOrder", _Existing
    ), patch(
        "apps.kuaizhizao.services.outsource_service.OutsourceOrderResponse",
        SimpleNamespace(model_validate=lambda value: value),
    ):
        await svc.update_outsource_order(1, 1, OutsourceOrderUpdate(remarks="只改备注"), updated_by=6)

    assert (existing.tax_rate, existing.net_amount, existing.tax_amount) == (
        Decimal("13"),
        Decimal("88.50"),
        Decimal("11.50"),
    )
    assert (existing.supplier_contact, existing.department_id, existing.currency) == ("原联系人", 3, "CNY")
    assert existing.priority == "high"


async def test_update_outsource_order_changing_supplier_refreshes_contact():
    existing = SimpleNamespace(
        id=1,
        code="OS2026120700001",
        status="draft",
        supplier_id=7,
        unit_price=Decimal("20"),
        outsource_quantity=Decimal("5"),
        total_amount=Decimal("100"),
        price_type="tax_inclusive",
        tax_rate=None,
        net_amount=None,
        tax_amount=None,
        currency="CNY",
        exchange_rate=Decimal("1"),
        supplier_contact="旧供应商联系人",
        supplier_phone="111",
        department_id=None,
        priority="high",
        work_order_operation_id=71,
        save=AsyncMock(),
    )
    svc = OutsourceService()
    svc.get_user_info = AsyncMock(return_value={"name": "李四"})
    supplier_query = _FakeQuery(None)
    supplier_query.result = _supplier()

    class _Existing:
        @staticmethod
        def filter(**kwargs):
            q = _FakeQuery(None)
            q.result = existing
            return q

    with patch("apps.kuaizhizao.services.outsource_service.in_transaction", _tx), patch(
        "apps.kuaizhizao.services.outsource_service.OutsourceOrder", _Existing
    ), patch(
        "apps.kuaizhizao.services.outsource_service.Supplier",
        SimpleNamespace(filter=lambda **kwargs: supplier_query),
    ), patch(
        "apps.kuaizhizao.services.outsource_service.OutsourceOrderResponse",
        SimpleNamespace(model_validate=lambda value: value),
    ):
        await svc.update_outsource_order(1, 1, OutsourceOrderUpdate(supplier_id=8), updated_by=6)

    assert (existing.supplier_code, existing.supplier_name) == ("S008", "供应商八")
    # 换了供应商：没显式填的联系人跟着换成新供应商主数据的首条联系人
    assert (existing.supplier_contact, existing.supplier_phone) == ("王经理", "13800000000")
