from core.services.approval.audit_config_pending_guard import (
    stale_deleted_other_expense_ids,
)


def test_deleted_other_expense_instance_is_not_blocking():
    rows = [
        {"id": 444, "data": {"entity_type": "other_expense", "entity_id": "27"}},
        {"id": 445, "data": {"entity_type": "other_expense", "entity_id": 30}},
        {"id": 446, "data": {"entity_type": "sales_order", "entity_id": 9}},
    ]
    assert stale_deleted_other_expense_ids(rows, {30}) == [444]
