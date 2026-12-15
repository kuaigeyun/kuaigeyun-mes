"""统一待检：六类检验单在工作台待办、深链、权限与待检队列里同口径。"""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Dict

import pytest

from apps.kuaizhizao.api.dashboards.dashboards import todo_source_prefixes_for_module
from apps.kuaizhizao.services import quality_pending_queue
from apps.kuaizhizao.services.dashboard_todo_link import (
    build_dashboard_todo_link,
    dashboard_todo_handle_message,
)
from apps.kuaizhizao.services.dashboard_todo_permission import (
    TODO_SOURCE_READ_PERMISSION,
    resolve_todo_prefix,
)

INSPECTION_TODO_TYPES = ("incoming", "process", "finished", "oqc", "outsource", "patrol")

# 各类检验单列表页读取深链的参数
INSPECTION_LIST_LINK = {
    "incoming": "/apps/kuaizhizao/quality-management/incoming-inspection?id={id}",
    "process": "/apps/kuaizhizao/quality-management/process-inspection?process_inspection_id={id}",
    "finished": (
        "/apps/kuaizhizao/quality-management/finished-goods-inspection"
        "?finished_goods_inspection_id={id}"
    ),
    "oqc": "/apps/kuaizhizao/quality-management/oqc-inspection?oqc_inspection_id={id}",
    "outsource": "/apps/kuaizhizao/quality-management/outsource-inspection?id={id}",
    "patrol": "/apps/kuaizhizao/quality-management/quality-patrol?id={id}",
}


@pytest.mark.parametrize("inspection_type", INSPECTION_TODO_TYPES)
def test_each_inspection_type_has_read_permission_and_deep_link(inspection_type: str) -> None:
    prefix = f"inspection_{inspection_type}_"
    todo_id = f"{prefix}12"

    assert TODO_SOURCE_READ_PERMISSION[prefix].endswith(f"quality-management-{_module(inspection_type)}:read")
    assert resolve_todo_prefix(todo_id) == prefix
    assert build_dashboard_todo_link(todo_id) == INSPECTION_LIST_LINK[inspection_type].format(id=12)
    assert dashboard_todo_handle_message(todo_id) != "正在跳转到对应单据"


def test_quality_module_todos_cover_all_inspection_types() -> None:
    prefixes = todo_source_prefixes_for_module("quality")
    assert prefixes is not None
    for inspection_type in INSPECTION_TODO_TYPES:
        assert f"inspection_{inspection_type}_" in prefixes


def _module(inspection_type: str) -> str:
    return {
        "incoming": "incoming-inspection",
        "process": "process-inspection",
        "finished": "finished-goods-inspection",
        "oqc": "oqc-inspection",
        "outsource": "outsource-inspection",
        "patrol": "quality-patrol",
    }[inspection_type]


class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows

    def order_by(self, *_args):
        return self

    def only(self, *_args):
        return self

    def limit(self, _n):
        return self

    async def count(self) -> int:
        return len(self._rows)

    def __await__(self):
        async def _rows():
            return self._rows

        return _rows().__await__()


class _FakeModel:
    def __init__(self, rows):
        self._rows = rows

    def filter(self, **_kwargs):
        return _FakeQuery(self._rows)


@pytest.mark.asyncio
async def test_pending_queue_merges_types_oldest_first_and_hides_unread_types(monkeypatch) -> None:
    now = datetime.now(timezone.utc)
    rows_by_type: Dict[str, list] = {
        "incoming": [
            SimpleNamespace(
                id=7, inspection_code="IQC-7", material_name="钢板", material_spec="2.0",
                inspection_quantity=100, created_at=now - timedelta(hours=5),
                supplier_name="某供应商", purchase_receipt_code="RK-1", purchase_order_code=None,
                customer_material_registration_code=None,
            ),
            SimpleNamespace(
                id=8, inspection_code="IQC-8", material_name=None, material_spec=None,
                inspection_quantity=None, created_at=now - timedelta(minutes=30),
                supplier_name=None, purchase_receipt_code=None, purchase_order_code="PO-2",
                customer_material_registration_code=None,
            ),
        ],
        "process": [
            SimpleNamespace(
                id=3, inspection_code="PQC-3", material_name="主机", material_spec=None,
                inspection_quantity=1, created_at=now - timedelta(hours=50),
                work_order_code="WO-1", operation_name="装配", workshop_name="一车间", batch_number="B1",
            ),
        ],
        "patrol": [
            SimpleNamespace(
                id=9, inspection_code="XL-9", material_name="端面板", material_spec=None,
                inspection_quantity=2, created_at=now - timedelta(hours=1),
                work_order_code=None, source_code="SRC-9", workshop_name="二车间",
                operation_name="研磨", batch_number=None,
            ),
        ],
    }
    # 出货检验有 4 张待检验单，但当前用户没有它的 :read 权限，不应出现在队列里
    rows_by_type["oqc"] = [
        SimpleNamespace(
            id=100 + i, inspection_code=f"OQC-{i}", material_name="成品", material_spec=None,
            inspection_quantity=1, created_at=now - timedelta(hours=2),
            customer_name="客户", source_code="FH-1", shipment_notice_code=None,
            sales_order_code=None, batch_number=None,
        )
        for i in range(4)
    ]
    models = {
        inspection_type: _FakeModel(rows)
        for inspection_type, rows in rows_by_type.items()
    }
    monkeypatch.setattr(
        quality_pending_queue,
        "_model_for",
        lambda inspection_type: models.setdefault(inspection_type, _FakeModel([])),
    )
    allowed = frozenset(
        prefix
        for prefix in TODO_SOURCE_READ_PERMISSION
        if not prefix.startswith("inspection_oqc_")
    )

    result = await quality_pending_queue.load_pending_inspection_queue(1, limit=3, allowed_prefixes=allowed)

    # 各类型合并后按建单时间升序：过程（50 小时）→ 来料 7（5 小时）→ 巡检（1 小时）
    assert [(row["inspection_type"], row["id"]) for row in result["items"]] == [
        ("process", 3),
        ("incoming", 7),
        ("patrol", 9),
    ]
    first = result["items"][0]
    assert first["waiting_hours"] == 50
    assert first["source_code"] == "WO-1"
    assert first["operation_name"] == "装配"
    assert "counterparty_name" not in first
    assert first["link"] == INSPECTION_LIST_LINK["process"].format(id=3)
    assert result["items"][1]["waiting_hours"] == 5
    assert result["items"][1]["counterparty_name"] == "某供应商"
    assert result["items"][1]["inspection_quantity"] == 100.0
    assert result["items"][2]["source_code"] == "SRC-9"
    # 合计数不受 limit 影响；没有权限的类型计 0
    assert result["total_by_type"] == {
        "incoming": 2,
        "process": 1,
        "finished": 0,
        "oqc": 0,
        "outsource": 0,
        "patrol": 1,
    }
    assert result["total"] == 4


@pytest.mark.asyncio
async def test_pending_queue_without_any_inspection_permission_is_empty(monkeypatch) -> None:
    def _unexpected(_inspection_type):
        raise AssertionError("没有任何检验单读权限时不应查库")

    monkeypatch.setattr(quality_pending_queue, "_model_for", _unexpected)

    result = await quality_pending_queue.load_pending_inspection_queue(1, limit=20, allowed_prefixes=frozenset())

    assert result == {
        "items": [],
        "total": 0,
        "total_by_type": {s["inspection_type"]: 0 for s in quality_pending_queue._QUEUE_SOURCES},
    }
