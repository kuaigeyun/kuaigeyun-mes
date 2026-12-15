"""关联单据一览（详情页「关联单据」标签）。

- 登记表完整性：关联登记表与读权限登记表里的每个类型都登记了摘要列，列名都是模型的真实字段；
- 分页不变性：SQL 条数只随「关联单据类型数」变化，1 张关联单据与 20 张发出的 SQL 条数相等；
- 金额按对端单据的角色字段权限脱敏（与它的列表接口同一套策略）。
"""

from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from apps.kuaizhizao.config.document_type_read_resource import DOCUMENT_TYPE_READ_RESOURCE
from apps.kuaizhizao.models.demand import Demand
from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.models.purchase_order import PurchaseOrder
from apps.kuaizhizao.services import document_relation_brief as brief
from apps.kuaizhizao.services.document_relation_overview_service import DocumentRelationOverviewService
from apps.kuaizhizao.services.document_relation_service import DocumentRelationService
from core.config.field_permission_resource_registry import FIELD_PERMISSION_RESOURCE_KINDS
from core.services.authorization.effective_access_service import EffectiveAccessService, EffectiveUserAccess
from core.services.authorization.permission_policy_service import PermissionPolicyService
from core.services.document_tracking_service import DOCUMENT_TYPE_LABEL_ZH

from query_budget import assert_constant_query_count, count_queries, init_sqlite_models

TENANT = 1
HOST_TYPE = "purchase_requisition"  # 没有业务推导策略的类型：get_relations 只读关联表
HOST_ID = 9001
USER = SimpleNamespace(id=1)  # 权限并集已打桩，只用到用户 ID
D = Decimal
MODEL_MODULES = (
    "apps.kuaizhizao.models.document_relation",
    "apps.kuaizhizao.models.demand",
    "apps.kuaizhizao.models.purchase_order",
)
DEMAND_READ = "kuaizhizao:plan-management-demand-management:read"
ORDER_READ = "kuaizhizao:purchase-order:read"


@pytest.fixture(autouse=True)
def no_field_masks(monkeypatch) -> AsyncMock:
    """内存库里没有角色字段权限表：默认原样放行，用例可换成会打码的实现。返回桩便于断言调用。"""
    stub = AsyncMock(side_effect=lambda **kwargs: [list(rows) for _, rows in kwargs["groups"]])
    monkeypatch.setattr(PermissionPolicyService, "apply_field_masks_to_resource_groups", stub)
    return stub


# ---------------------------------------------------------------- 登记表完整性（不连库）
def test_every_related_document_type_has_registered_brief_columns():
    for doc_type in sorted(set(DocumentRelationService.DOCUMENT_TYPES) | set(DOCUMENT_TYPE_READ_RESOURCE)):
        spec = brief.DOCUMENT_BRIEF_FIELDS.get(doc_type)
        assert spec is not None, f"{doc_type} 没有登记摘要列"
        model = brief.brief_model_for(doc_type)
        field_map = model._meta.fields_map
        for column in spec.columns:
            assert column in field_map, f"{doc_type}.{column} 不是 {model.__name__} 的字段"
        assert "tenant_id" in field_map and "deleted_at" in field_map, doc_type


def test_every_brief_entry_belongs_to_a_registered_document_type():
    registered = set(DocumentRelationService.DOCUMENT_TYPES) | set(brief.EXTRA_BRIEF_MODELS)
    assert set(brief.DOCUMENT_BRIEF_FIELDS) <= registered


def test_every_readable_document_type_has_a_chinese_label():
    """分组标题直接取中文名登记表，缺了就是登记表漏项，不能把类型代码显示给用户。"""
    missing = sorted(set(DOCUMENT_TYPE_READ_RESOURCE) - set(DOCUMENT_TYPE_LABEL_ZH))
    assert missing == []


def test_read_resource_prefix_is_the_field_permission_resource():
    """金额脱敏直接拿读权限资源前缀当字段权限资源用：带金额的常用单据两者必须是同一个资源。"""
    amount_bearing = (
        "sales_order", "quotation", "sales_contract", "sales_order_change", "shipment_notice", "sales_return",
        "sales_delivery", "purchase_order", "purchase_requisition", "purchase_inquiry", "purchase_order_change",
        "payment_application", "receipt_notice", "purchase_receipt", "purchase_return", "work_order",
        "other_inbound", "other_outbound", "material_borrow", "inventory_transfer", "delivery_notice",
        "receivable", "payable", "sales_invoice", "purchase_invoice", "receipt", "payment",
        "other_income", "other_expense", "notes_receivable", "notes_payable",
    )
    without_policy = [
        doc_type
        for doc_type in amount_bearing
        if DOCUMENT_TYPE_READ_RESOURCE[doc_type] not in FIELD_PERMISSION_RESOURCE_KINDS
    ]
    assert without_policy == []


# ---------------------------------------------------------------- 造数
async def _link(source_type, source_id, target_type, target_id, *, target_code=None, source_code=None):
    return await DocumentRelation.create(
        tenant_id=TENANT,
        source_type=source_type,
        source_id=source_id,
        source_code=source_code,
        target_type=target_type,
        target_id=target_id,
        target_code=target_code,
        relation_type="source",
        relation_mode="push",
    )


async def _order(index, order_date, *, deleted_at=None):
    return await PurchaseOrder.create(
        tenant_id=TENANT,
        order_code=f"PO-{index:03d}",
        supplier_id=1,
        supplier_name="供应商",
        order_date=order_date,
        delivery_date=order_date,
        status="AUDITED",
        review_status="审核通过",
        total_amount=D(100 + index),
        deleted_at=deleted_at,
    )


async def _seed_links(size: int, *, with_demand: bool = True) -> list[PurchaseOrder]:
    """采购申请 → size 张采购订单；with_demand 时再挂一条上游需求。"""
    orders = []
    for index in range(size):
        order = await _order(index, date(2026, 12, 1 + index % 20))
        await _link(HOST_TYPE, HOST_ID, "purchase_order", order.id, target_code=order.order_code)
        orders.append(order)
    if with_demand:
        demand = await Demand.create(
            tenant_id=TENANT,
            demand_code="DM-001",
            demand_type="sales_order",
            demand_name="演示需求",
            business_mode="MTO",
            start_date=date(2026, 11, 1),
        )
        await _link("demand", demand.id, HOST_TYPE, HOST_ID, source_code=demand.demand_code)
    return orders


def _grant(monkeypatch, *permission_codes: str) -> AsyncMock:
    """把用户权限并集换成给定的权限码；返回桩，用例可断言权限只取了几次。"""
    access = EffectiveUserAccess(
        user_id=1,
        tenant_id=TENANT,
        roles=(),
        permission_codes=frozenset(permission_codes),
        role_resource_keys={},
        is_admin_bypass=False,
    )
    stub = AsyncMock(return_value=access)
    monkeypatch.setattr(EffectiveAccessService, "get", stub)
    return stub


# ---------------------------------------------------------------- 一览
@pytest.mark.asyncio
async def test_overview_sql_count_does_not_scale_with_related_documents(sqlite_models, monkeypatch):
    await sqlite_models(*MODEL_MODULES)
    _grant(monkeypatch, DEMAND_READ, ORDER_READ)
    service = DocumentRelationOverviewService()

    async def run() -> None:
        await service.get_overview(TENANT, HOST_TYPE, HOST_ID, user=USER)

    counts = await assert_constant_query_count(
        seed=lambda size: _seed_links(size),
        run=run,
        sizes=(1, 20),
        label="关联单据一览",
    )
    assert counts == {1: 6, 20: 6}, counts  # 关联表上下游 2 + 对端删除标记 2（需求、采购订单各一）+ 摘要 2


@pytest.mark.asyncio
async def test_overview_groups_by_direction_and_type_with_brief_fields(sqlite_models, monkeypatch):
    await sqlite_models(*MODEL_MODULES)
    _grant(monkeypatch, DEMAND_READ, ORDER_READ)
    await _seed_links(3)
    first, second, third = await PurchaseOrder.all().order_by("id")

    async with count_queries() as counter:
        result = await DocumentRelationOverviewService().get_overview(TENANT, HOST_TYPE, HOST_ID, user=USER)
    assert counter.count == 6, counter.statements
    assert (result.document_type, result.document_id) == (HOST_TYPE, HOST_ID)
    assert (result.upstream_count, result.downstream_count) == (1, 3)
    assert [(g.direction, g.document_type, g.label, g.total) for g in result.groups] == [
        ("upstream", "demand", "需求", 1),
        ("downstream", "purchase_order", "采购订单", 3),
    ]
    demand = result.groups[0].items[0]
    assert (demand.document_code, demand.status, demand.document_date) == ("DM-001", "DRAFT", date(2026, 11, 1))
    # 组内未删除的在前、日期倒序；数量 / 金额取登记表里这类单据的列（建单时没填总数量就是 0）
    items = result.groups[1].items
    assert [item.document_id for item in items] == [third.id, second.id, first.id]
    assert [(item.document_code, item.status, item.review_status, item.amount) for item in items] == [
        ("PO-002", "AUDITED", "审核通过", D(102)),
        ("PO-001", "AUDITED", "审核通过", D(101)),
        ("PO-000", "AUDITED", "审核通过", D(100)),
    ]
    assert items[0].document_date == date(2026, 12, 3) and items[0].quantity == D(0) and not items[0].is_deleted


@pytest.mark.asyncio
async def test_overview_hides_types_the_user_cannot_read(sqlite_models, monkeypatch):
    await sqlite_models(*MODEL_MODULES)
    access_stub = _grant(monkeypatch, DEMAND_READ)  # 没有采购订单读权限
    await _seed_links(2)

    async with count_queries() as counter:
        result = await DocumentRelationOverviewService().get_overview(TENANT, HOST_TYPE, HOST_ID, user=USER)
    assert [g.document_type for g in result.groups] == ["demand"]
    assert (result.upstream_count, result.downstream_count) == (1, 0)
    assert access_stub.await_count == 1  # 权限并集只取一次，不按类型逐个查
    assert counter.count == 5, counter.statements  # 少了采购订单摘要那一条


@pytest.mark.asyncio
async def test_overview_marks_missing_and_soft_deleted_documents_and_keeps_them_last(sqlite_models, monkeypatch):
    await sqlite_models(*MODEL_MODULES)
    _grant(monkeypatch, DEMAND_READ, ORDER_READ)
    alive = await _seed_links(1, with_demand=False)
    removed = await _order(9, date(2026, 12, 9), deleted_at=datetime(2026, 12, 10))
    await _link(HOST_TYPE, HOST_ID, "purchase_order", removed.id, target_code=removed.order_code)
    await _link(HOST_TYPE, HOST_ID, "purchase_order", 987654, target_code="PO-GONE")

    result = await DocumentRelationOverviewService().get_overview(TENANT, HOST_TYPE, HOST_ID, user=USER)
    group = result.groups[0]
    assert group.total == 3
    # 未删除的在前；已删除的没有摘要，日期为空，按单据 ID 倒序
    assert [(item.document_id, item.document_code, item.is_deleted) for item in group.items] == [
        (alive[0].id, "PO-000", False),
        (987654, "PO-GONE", True),
        (removed.id, "PO-009", True),
    ]
    assert group.items[0].amount == D(100)
    assert group.items[1].amount is None and group.items[2].amount is None


@pytest.mark.asyncio
async def test_overview_truncates_each_group_after_alive_documents(sqlite_models, monkeypatch):
    await sqlite_models(*MODEL_MODULES)
    _grant(monkeypatch, ORDER_READ)
    await _seed_links(3, with_demand=False)
    monkeypatch.setattr(DocumentRelationOverviewService, "GROUP_LIMIT", 2)

    result = await DocumentRelationOverviewService().get_overview(TENANT, HOST_TYPE, HOST_ID, user=USER)
    group = result.groups[0]
    assert (group.total, len(group.items)) == (3, 2)
    assert result.downstream_count == 3


@pytest.mark.asyncio
async def test_overview_does_not_repeat_the_code_as_document_name(sqlite_models, monkeypatch):
    await sqlite_models(*MODEL_MODULES)
    _grant(monkeypatch, ORDER_READ)
    (order,) = await _seed_links(1, with_demand=False)
    (other,) = await _seed_links(1, with_demand=False)
    (titled,) = await _seed_links(1, with_demand=False)
    label = DOCUMENT_TYPE_LABEL_ZH["purchase_order"]
    await DocumentRelation.filter(target_id=order.id).update(target_name=order.order_code)
    await DocumentRelation.filter(target_id=other.id).update(target_name="客户加急单")
    # 「类型名-单号」只是把单号复述一遍（需求计算行上就是这样），同样不算说明
    await DocumentRelation.filter(target_id=titled.id).update(target_name=f"{label}-{titled.order_code}")

    result = await DocumentRelationOverviewService().get_overview(TENANT, HOST_TYPE, HOST_ID, user=USER)
    by_id = {item.document_id: item.document_name for item in result.groups[0].items}
    assert by_id == {order.id: None, other.id: "客户加急单", titled.id: None}


# ---------------------------------------------------------------- 金额脱敏
@pytest.mark.asyncio
async def test_overview_masks_amounts_with_the_related_documents_field_permission(sqlite_models, monkeypatch, no_field_masks):
    await sqlite_models(*MODEL_MODULES)
    _grant(monkeypatch, DEMAND_READ, ORDER_READ)
    await _seed_links(3)
    calls: list[dict] = []

    async def mask(*, tenant_id, user_id, groups):
        calls.append({
            "tenant_id": tenant_id,
            "user_id": user_id,
            "groups": [(resource, len(rows)) for resource, rows in groups],
        })
        # 策略里配了「金额打码」的资源：保留首尾字符；没配的原样返回
        masked_policies = ("kuaizhizao:purchase-order", "kuaizhizao:plan-management-demand-management")
        return [
            [{**row, "total_amount": "1***0"} for row in rows] if resource in masked_policies else list(rows)
            for resource, rows in groups
        ]

    monkeypatch.setattr(PermissionPolicyService, "apply_field_masks_to_resource_groups", mask)

    result = await DocumentRelationOverviewService().get_overview(TENANT, HOST_TYPE, HOST_ID, user=USER)
    # 每类带金额策略的对端单据各一组，一次调用全部脱敏：调用次数不随单据类型数和单据数量变化
    assert calls == [{
        "tenant_id": TENANT,
        "user_id": USER.id,
        "groups": [
            ("kuaizhizao:plan-management-demand-management", 1),
            ("kuaizhizao:purchase-order", 3),
        ],
    }]
    assert result.groups[0].items[0].amount == "1***0"
    assert [item.amount for item in result.groups[1].items] == ["1***0"] * 3
    assert no_field_masks.await_count == 0


# ---------------------------------------------------------------- 财务摘要
@pytest.mark.asyncio
async def test_finance_briefs_are_not_queried_until_finance_orm_is_ready(sqlite_models, monkeypatch):
    await sqlite_models(*MODEL_MODULES)
    monkeypatch.setattr(brief, "finance_orm_ready", lambda: False)
    async with count_queries() as counter:
        rows = await brief.load_document_briefs(TENANT, {"purchase_order": set(), "receivable": {1, 2}})
    assert rows == {}
    assert counter.count == 0, counter.statements


def test_finance_briefs_use_their_own_models():
    assert brief.brief_model_for("receivable").__name__ == "Receivable"
    assert brief.brief_model_for("sales_invoice").__name__ == "Invoice"
    assert brief.brief_model_for("purchase_order").__name__ == "PurchaseOrder"
