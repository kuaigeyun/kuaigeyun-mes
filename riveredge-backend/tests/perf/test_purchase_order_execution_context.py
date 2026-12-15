"""采购订单详情「执行进度」：每行通知 / 入库 / 退货 / 待入库与来料检验结果。

- 数量口径：与订单行回写共用同一函数（已确认入库减已确认退货，供应商补货的退货量计回未到货）；
- 分页不变性：SQL 条数不随订单行数变化（1 行与 20 行相等）；
- 只读：取数不回写订单行。
"""

from datetime import date
from decimal import Decimal

import pytest

from apps.kuaizhizao.models.incoming_inspection import IncomingInspection
from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
from apps.kuaizhizao.models.purchase_return import PurchaseReturn
from apps.kuaizhizao.models.purchase_return_item import PurchaseReturnItem
from apps.kuaizhizao.models.receipt_notice import ReceiptNotice
from apps.kuaizhizao.models.receipt_notice_item import ReceiptNoticeItem
from apps.kuaizhizao.services.purchase_order_execution_context_service import PurchaseOrderExecutionContextService
from infra.exceptions.exceptions import NotFoundError

from query_budget import assert_constant_query_count, count_queries, init_sqlite_models

TENANT = 1
D = Decimal
MODEL_MODULES = (
    "apps.kuaizhizao.models.purchase_order",
    "apps.kuaizhizao.models.purchase_receipt",
    "apps.kuaizhizao.models.purchase_receipt_item",
    "apps.kuaizhizao.models.receipt_notice",
    "apps.kuaizhizao.models.receipt_notice_item",
    "apps.kuaizhizao.models.purchase_return",
    "apps.kuaizhizao.models.purchase_return_item",
    "apps.kuaizhizao.models.incoming_inspection",
)
ORDER = {"id": None, "seeded_once": False}


@pytest.fixture(autouse=True)
def fresh_order():
    """每个用例各是一张新的内存库：清掉上一个用例留下的订单 id。"""
    ORDER.update(id=None, seeded_once=False)


async def _seed(total_lines: int) -> None:
    """第一次建单据与关联单，之后只把订单行补到 total_lines 行。"""
    if ORDER["id"] is None:
        order = await PurchaseOrder.create(
            tenant_id=TENANT, order_code="PO-E-1", supplier_id=1, supplier_name="供应商",
            order_date=date(2026, 12, 1), delivery_date=date(2026, 12, 31),
        )
        ORDER["id"] = order.id
    existing = await PurchaseOrderItem.filter(tenant_id=TENANT, order_id=ORDER["id"]).count()
    for index in range(existing, total_lines):
        await PurchaseOrderItem.create(
            tenant_id=TENANT, order_id=ORDER["id"], material_id=1000 + index, material_code=f"M-{index:03d}",
            material_name=f"物料{index}", ordered_quantity=D(100), unit="个", unit_price=D(2), total_price=D(200),
            required_date=date(2026, 12, 31),
        )
    if ORDER["seeded_once"]:
        return
    ORDER["seeded_once"] = True
    (first,) = await PurchaseOrderItem.filter(tenant_id=TENANT, order_id=ORDER["id"]).order_by("id")[:1]

    notice = await ReceiptNotice.create(
        tenant_id=TENANT, notice_code="SH-1", purchase_order_id=ORDER["id"], purchase_order_code="PO-E-1",
        supplier_id=1, supplier_name="供应商", status="已通知",
    )
    await ReceiptNoticeItem.create(
        tenant_id=TENANT, notice_id=notice.id, material_id=first.material_id, material_code=first.material_code,
        material_name=first.material_name, material_unit="个", notice_quantity=D(40), purchase_order_item_id=first.id,
    )
    # 已作废的通知单不计入已通知
    voided = await ReceiptNotice.create(
        tenant_id=TENANT, notice_code="SH-2", purchase_order_id=ORDER["id"], purchase_order_code="PO-E-1",
        supplier_id=1, supplier_name="供应商", status="已取消",
    )
    await ReceiptNoticeItem.create(
        tenant_id=TENANT, notice_id=voided.id, material_id=first.material_id, material_code=first.material_code,
        material_name=first.material_name, material_unit="个", notice_quantity=D(70), purchase_order_item_id=first.id,
    )
    receipt = await PurchaseReceipt.create(
        tenant_id=TENANT, receipt_code="RK-1", purchase_order_id=ORDER["id"], purchase_order_code="PO-E-1",
        supplier_id=1, supplier_name="供应商", status="已入库",
    )
    await PurchaseReceiptItem.create(
        tenant_id=TENANT, receipt_id=receipt.id, material_id=first.material_id, material_code=first.material_code,
        material_name=first.material_name, material_unit="个", receipt_quantity=D(60), unit_price=D(2),
        total_amount=D(120), qualified_quantity=D(60), unqualified_quantity=D(0),
        purchase_order_item_id=first.id, receipt_notice_item_id=None,
    )
    returned = await PurchaseReturn.create(
        tenant_id=TENANT, return_code="TH-1", supplier_id=1, supplier_name="供应商", warehouse_id=1,
        warehouse_name="仓库", purchase_order_id=ORDER["id"], purchase_order_code="PO-E-1", status="已退货",
    )
    await PurchaseReturnItem.create(
        tenant_id=TENANT, return_id=returned.id, material_id=first.material_id, material_code=first.material_code,
        material_name=first.material_name, material_unit="个", return_quantity=D(10), unit_price=D(2),
        total_amount=D(20), purchase_order_item_id=first.id,
    )
    # 同一物料两张检验单：取最新一张（已检验且合格）
    for code, result, quality in (("JY-1", "已检验", "不合格"), ("JY-2", "已检验", "合格")):
        await IncomingInspection.create(
            tenant_id=TENANT, inspection_code=code, source_type="purchase_order",
            purchase_order_id=ORDER["id"], purchase_order_code="PO-E-1",
            material_id=first.material_id, material_code=first.material_code, material_name=first.material_name,
            material_unit="个", inspection_quantity=D(60), qualified_quantity=D(60), unqualified_quantity=D(0),
            inspection_result=result, quality_status=quality, status="已检验",
        )


@pytest.mark.asyncio
async def test_execution_context_sql_count_does_not_scale_with_lines(sqlite_models):
    await sqlite_models(*MODEL_MODULES)
    service = PurchaseOrderExecutionContextService()

    async def run() -> None:
        await service.get_execution_context(TENANT, ORDER["id"])

    counts = await assert_constant_query_count(seed=_seed, run=run, sizes=(1, 20), label="采购订单执行进度")
    # 订单 1 + 订单行 1 + 已确认入库 4（入库明细 / 入库单 / 订单入库单 / 未写订单行的入库明细）
    # + 已确认退货与补货退货 6 + 已通知 2 + 本单入库单 1 + 来料检验单 1
    assert counts == {1: 15, 20: 15}, counts


@pytest.mark.asyncio
async def test_execution_context_reports_line_progress_without_writing_back(sqlite_models):
    await sqlite_models(*MODEL_MODULES)
    await _seed(3)
    # 订单行上存的已到货故意写错：执行进度按单据现算，且不回写
    await PurchaseOrderItem.filter(tenant_id=TENANT, order_id=ORDER["id"]).update(
        received_quantity=D(999), outstanding_quantity=D(0),
    )

    async with count_queries() as counter:
        result = await PurchaseOrderExecutionContextService().get_execution_context(TENANT, ORDER["id"])
    assert not any(statement.lstrip().upper().startswith(("UPDATE", "INSERT", "DELETE")) for statement in counter.statements)
    assert result.order_id == ORDER["id"]

    first, second, third = result.lines
    assert (first.ordered_quantity, first.noticed_quantity, first.received_quantity, first.returned_quantity, first.pending_quantity) == (
        D(100), D(40), D(50), D(10), D(50),
    )
    assert (first.inspection_conclusion, first.inspection.inspection_code, first.inspection.quality_status) == ("passed", "JY-2", "合格")
    assert (second.ordered_quantity, second.noticed_quantity, second.received_quantity, second.pending_quantity) == (D(100), D(0), D(0), D(100))
    assert second.inspection is None and second.inspection_conclusion == "none"
    assert third.item_id != second.item_id

    assert (result.totals.ordered_quantity, result.totals.noticed_quantity, result.totals.received_quantity) == (D(300), D(40), D(50))
    assert (result.totals.returned_quantity, result.totals.pending_quantity) == (D(10), D(250))
    assert (result.inspection_counts.none, result.inspection_counts.pending, result.inspection_counts.passed, result.inspection_counts.failed) == (2, 0, 1, 0)
    # 订单行没有被回写
    stored = await PurchaseOrderItem.filter(tenant_id=TENANT, order_id=ORDER["id"]).order_by("id").values_list("received_quantity", flat=True)
    assert list(stored) == [D(999)] * 3


@pytest.mark.asyncio
async def test_execution_context_treats_unfinished_inspection_as_pending(sqlite_models):
    await sqlite_models(*MODEL_MODULES)
    await _seed(1)
    await IncomingInspection.create(
        tenant_id=TENANT, inspection_code="JY-3", source_type="purchase_order",
        purchase_order_id=ORDER["id"], purchase_order_code="PO-E-1",
        material_id=1000, material_code="M-000", material_name="物料0", material_unit="个",
        inspection_quantity=D(10), qualified_quantity=D(0), unqualified_quantity=D(0),
        inspection_result="待检验", quality_status="合格", status="待检验",
    )
    result = await PurchaseOrderExecutionContextService().get_execution_context(TENANT, ORDER["id"])
    assert result.lines[0].inspection_conclusion == "pending"
    assert result.inspection_counts.pending == 1 and result.inspection_counts.passed == 0


@pytest.mark.asyncio
async def test_execution_context_rejects_missing_order(sqlite_models):
    await sqlite_models(*MODEL_MODULES)
    with pytest.raises(NotFoundError):
        await PurchaseOrderExecutionContextService().get_execution_context(TENANT, 987654)
