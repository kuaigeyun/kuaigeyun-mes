from datetime import datetime

from apps.kuaizhizao.api.dashboards.dashboards import TodoItem
from apps.kuaizhizao.services.dashboard_todo_select import select_dashboard_todos_for_limit

_NOW = datetime(2026, 10, 4, 8, 0, 0)


def _todo(todo_id: str, *, priority: str = "high") -> TodoItem:
    return TodoItem(
        id=todo_id,
        type="exception" if todo_id.startswith("exception_") else "warehouse",
        title=todo_id,
        priority=priority,
        status="pending",
        created_at=_NOW,
    )


def test_balanced_select_includes_multiple_buckets():
    items = [_todo(f"exception_delay_{i}") for i in range(80)]
    items += [_todo(f"purchase_receipt_{i}", priority="medium") for i in range(40)]
    selected = select_dashboard_todos_for_limit(items, 20)
    prefixes = {row.id.rsplit("_", 1)[0] + "_" for row in selected}
    assert "exception_delay_" in prefixes
    assert "purchase_receipt_" in prefixes
    assert len(selected) == 20