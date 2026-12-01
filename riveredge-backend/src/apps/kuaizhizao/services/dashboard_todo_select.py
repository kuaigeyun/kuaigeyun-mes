"""工作台待办：合并多来源后按类型均衡截取，避免高优异常占满 limit。"""

from __future__ import annotations

from typing import TYPE_CHECKING, Callable, Optional

from apps.kuaizhizao.services.dashboard_todo_permission import resolve_todo_prefix

if TYPE_CHECKING:
    from apps.kuaizhizao.api.dashboards.dashboards import TodoItem


def _priority_rank(priority: Optional[str]) -> int:
    return {"high": 0, "critical": 0, "medium": 1, "low": 2}.get(
        (priority or "medium").lower(),
        3,
    )


def _bucket_key(item: "TodoItem") -> str:
    prefix = resolve_todo_prefix(item.id)
    if prefix:
        return prefix
    if (item.id or "").startswith("approval_task_"):
        return "approval_task_"
    return (item.type or "other").strip() or "other"


def select_dashboard_todos_for_limit(
    items: list["TodoItem"],
    limit: int,
) -> list["TodoItem"]:
    """
    各来源前缀轮询取条，直至达到 limit。
    同桶内仍按 priority（紧急优先）再 created_at 排序。
    """
    if limit <= 0:
        return []
    if len(items) <= limit:
        return items

    buckets: dict[str, list[TodoItem]] = {}
    for it in items:
        buckets.setdefault(_bucket_key(it), []).append(it)

    sort_key: Callable[[TodoItem], tuple[int, object]] = lambda x: (
        _priority_rank(x.priority),
        x.created_at,
    )
    for bucket in buckets.values():
        bucket.sort(key=sort_key)

    bucket_keys = sorted(buckets.keys())
    positions = dict.fromkeys(bucket_keys, 0)
    selected: list[TodoItem] = []

    while len(selected) < limit:
        progressed = False
        for key in bucket_keys:
            pos = positions[key]
            rows = buckets[key]
            if pos >= len(rows):
                continue
            selected.append(rows[pos])
            positions[key] = pos + 1
            progressed = True
            if len(selected) >= limit:
                break
        if not progressed:
            break

    return selected