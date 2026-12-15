"""装箱任务池 / 菜单角标装箱数：剩余量必须整批取，SQL 条数不随单据数增长。"""

from datetime import datetime, timezone
from decimal import Decimal

import pytest
import pytest_asyncio
from tortoise import Tortoise

from apps.kuaizhizao.models.finished_goods_receipt import FinishedGoodsReceipt
from apps.kuaizhizao.models.finished_goods_receipt_item import FinishedGoodsReceiptItem
from apps.kuaizhizao.models.packing_binding import PackingBinding
from apps.kuaizhizao.models.sales_delivery import SalesDelivery
from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem
from apps.kuaizhizao.services.packing_binding_service import PackingBindingService

from query_budget import assert_constant_query_count, count_queries_for, init_sqlite_models

NOW = datetime(2026, 12, 4, tzinfo=timezone.utc)
TENANT = 1


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models(
        "apps.kuaizhizao.models.sales_delivery",
        "apps.kuaizhizao.models.sales_delivery_item",
        "apps.kuaizhizao.models.finished_goods_receipt",
        "apps.kuaizhizao.models.finished_goods_receipt_item",
        "apps.kuaizhizao.models.packing_binding",
    )
    yield
    await Tortoise.close_connections()


async def _delivery(index: int, *, review_status: str = "已审核", status: str = "待出库") -> SalesDelivery:
    return await SalesDelivery.create(
        tenant_id=TENANT,
        delivery_code=f"SO-D{index:03d}",
        customer_id=1,
        customer_name="客户",
        warehouse_id=1,
        warehouse_name="仓库",
        review_status=review_status,
        status=status,
    )


async def _delivery_item(delivery: SalesDelivery, index: int, quantity: str) -> SalesDeliveryItem:
    return await SalesDeliveryItem.create(
        tenant_id=TENANT,
        delivery_id=delivery.id,
        material_id=index,
        material_code=f"M{index:03d}",
        material_name=f"物料{index}",
        material_unit="件",
        delivery_quantity=Decimal(quantity),
        unit_price=Decimal("1"),
        total_amount=Decimal(quantity),
    )


async def _receipt(index: int, *, status: str = "待入库") -> FinishedGoodsReceipt:
    return await FinishedGoodsReceipt.create(
        tenant_id=TENANT,
        receipt_code=f"RC-R{index:03d}",
        warehouse_id=1,
        warehouse_name="仓库",
        status=status,
    )


async def _receipt_item(receipt: FinishedGoodsReceipt, index: int, quantity: str) -> FinishedGoodsReceiptItem:
    return await FinishedGoodsReceiptItem.create(
        tenant_id=TENANT,
        receipt_id=receipt.id,
        material_id=index,
        material_code=f"M{index:03d}",
        material_name=f"物料{index}",
        material_unit="件",
        receipt_quantity=Decimal(quantity),
        qualified_quantity=Decimal(quantity),
        unqualified_quantity=Decimal("0"),
    )


async def _bind(*, line_id: int, product_id: int, quantity: str, delivery_id=None, receipt_id=None) -> None:
    await PackingBinding.create(
        tenant_id=TENANT,
        sales_delivery_id=delivery_id,
        finished_goods_receipt_id=receipt_id,
        source_line_id=line_id,
        product_id=product_id,
        product_code=f"M{product_id:03d}",
        product_name=f"物料{product_id}",
        packing_quantity=Decimal(quantity),
        bound_by=1,
        bound_by_name="装箱工",
        bound_at=NOW,
    )


@pytest.mark.asyncio
async def test_batch_remaining_matches_per_document(db):
    service = PackingBindingService()
    for index in range(1, 5):
        delivery = await _delivery(index)
        line_a = await _delivery_item(delivery, index, "10")
        line_b = await _delivery_item(delivery, index + 10, "5")
        await _bind(delivery_id=delivery.id, line_id=line_a.id, product_id=index, quantity="4")
        await _bind(delivery_id=delivery.id, line_id=line_a.id, product_id=index, quantity="3")
        await _bind(delivery_id=delivery.id, line_id=line_b.id, product_id=index + 10, quantity="5")
        receipt = await _receipt(index)
        r_line = await _receipt_item(receipt, index + 20, "8")
        await _bind(receipt_id=receipt.id, line_id=r_line.id, product_id=index + 20, quantity="6")

    for source_type, ids in (("sales_delivery", [1, 2, 3, 4, 999]), ("finished_goods_receipt", [1, 2, 3, 4, 999])):
        batch = await service._source_remaining_map(TENANT, source_type=source_type, source_ids=ids)
        for source_id in ids:
            if source_id == 999:
                assert batch[source_id].required_quantity == 0
                continue
            single = await service.get_source_remaining(TENANT, source_type=source_type, source_id=source_id)
            assert batch[source_id].model_dump() == single.model_dump(), (source_type, source_id)


@pytest.mark.asyncio
async def test_task_pool_query_count_is_independent_of_document_count(db):
    service = PackingBindingService()

    async def seed(size: int) -> None:
        for index in range(size):
            delivery = await _delivery(index + 1)
            line = await _delivery_item(delivery, index + 1, "10")
            await _bind(delivery_id=delivery.id, line_id=line.id, product_id=index + 1, quantity="1")
            receipt = await _receipt(index + 1)
            r_line = await _receipt_item(receipt, index + 1, "10")
            await _bind(receipt_id=receipt.id, line_id=r_line.id, product_id=index + 1, quantity="1")
            # 已完成的单据不该进任务池
            await _delivery(1000 + index, review_status="已审核", status="已完成")
            await _receipt(1000 + index, status="已入库")

    async def run() -> None:
        summary = await service.get_task_pool_summary(TENANT, limit=200)
        sizes.append(len(summary.items))

    sizes: list[int] = []
    counts = await assert_constant_query_count(seed=seed, run=run, sizes=(1, 12), label="任务池")
    assert max(counts.values()) <= 9
    # seed 是累积的：第二个规模时库里有 1 + 12 张出库单和同样数量的入库单有剩余量
    assert sizes == [2, 26]


@pytest.mark.asyncio
async def test_badge_count_matches_documents_with_remaining(db):
    service = PackingBindingService()
    fully_packed = await _delivery(1)
    line = await _delivery_item(fully_packed, 1, "10")
    await _bind(delivery_id=fully_packed.id, line_id=line.id, product_id=1, quantity="10")
    partially = await _delivery(2)
    line = await _delivery_item(partially, 2, "10")
    await _bind(delivery_id=partially.id, line_id=line.id, product_id=2, quantity="4")
    untouched = await _delivery(3, review_status="待审核")
    await _delivery_item(untouched, 3, "1")

    # 3 个状态计数 + 1 次出库单候选行 + 明细/装箱聚合各 1 条；没有入库单所以不发起那两条
    assert await count_queries_for(lambda: service.count_pending_task_pool(TENANT)) == 7
    assert await service.count_pending_task_pool(TENANT) == 2
