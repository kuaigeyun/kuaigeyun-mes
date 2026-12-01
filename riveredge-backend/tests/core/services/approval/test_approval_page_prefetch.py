"""Page-scoped approval reads must not issue task/history queries per invoice."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from tortoise import Tortoise

from core.models.approval_history import ApprovalHistory
from core.models.approval_instance import ApprovalInstance
from core.models.approval_process import ApprovalProcess
from core.models.approval_task import ApprovalTask
from core.services.approval.approval_flow_policy import compute_viewer_flow_withdraw_revoke
from core.services.approval.approval_instance_service import ApprovalInstanceService as Service
from core.services.authorization.user_permission_service import UserPermissionService


@pytest_asyncio.fixture
async def process():
    await Tortoise.init(
        db_url="sqlite://:memory:",
        modules={"models": [
            "core.models.resource_category", "core.models.approval_process",
            "core.models.approval_instance", "core.models.approval_task",
            "core.models.approval_history",
        ]},
    )
    await Tortoise.generate_schemas()
    try:
        yield await ApprovalProcess.create(
            tenant_id=1, code="invoice", name="invoice", config={},
            nodes={
                "nodes": [
                    {"id": "n1", "type": "approval", "data": {}},
                    {"id": "n2", "type": "approval", "data": {}},
                ],
                "edges": [{"source": "n1", "target": "n2"}],
            },
        )
    finally:
        await Tortoise.close_connections()


async def make_instance(process, eid, status):
    return await ApprovalInstance.create(
        tenant_id=1, process=process, submitter_id=1,
        submitted_at=datetime.now(timezone.utc), title="invoice",
        data={"entity_type": "purchase_invoice", "entity_id": eid},
        status=status, current_node="n2",
    )


async def make_task(instance, node, user, status, at=None):
    return await ApprovalTask.create(
        tenant_id=1, approval_instance=instance, node_id=node, approver_id=user,
        status=status, action_at=at or datetime.now(timezone.utc),
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("status", ["approved", "pending"])
async def test_page_query_count_is_constant(process, status):
    for eid in range(1, 21):
        instance = await make_instance(process, eid, status)
        await make_task(instance, "n1", 10, "approved")
        if status == "pending":
            await make_task(instance, "n2", 11, "pending")
    # Off-page instances must never contribute to the page's task query.
    other = await make_instance(process, 999, status)
    await make_task(other, "n2", 99, "approved")
    connection = Tortoise.get_connection("default")
    with (
        patch("core.services.approval.approval_instance_service.User.get_or_none",
              new=AsyncMock(return_value=SimpleNamespace(id=10))),
        patch.object(UserPermissionService, "is_admin_bypass",
                     new=AsyncMock(return_value=False)),
        patch.object(UserPermissionService, "has_permission",
                     new=AsyncMock(return_value=True)),
        patch("core.services.approval.admin_revoke_policy.resolve_admin_revoke_bypass",
              new=AsyncMock(return_value=False)),
        patch.object(ApprovalTask, "filter", wraps=ApprovalTask.filter) as task_filter,
        patch.object(connection, "execute_query",
                     wraps=connection.execute_query) as query,
    ):
        counts = []
        for size in (1, 20):
            query.reset_mock()
            task_filter.reset_mock()
            result = await Service.batch_flow_withdraw_revoke_flags_for_entities(
                1, "purchase_invoice", list(range(1, size + 1)), 10,
            )
            counts.append(query.call_count)
            assert len(result) == size
            for flags in result.values():
                assert flags == {
                    "viewer_can_revoke": status == "approved",
                    "viewer_can_withdraw_submit": False,
                    "viewer_can_recall_own": status == "pending",
                }
            task_filter.assert_called_once()
            assert task_filter.call_args.kwargs["tenant_id"] == 1
            assert other.id not in task_filter.call_args.kwargs["approval_instance_id__in"]
        assert counts == [4, 4]  # Instances, processes, history, tasks.


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "viewer,task_user,task_status",
    [(10, 10, "pending"), (10, 10, "approved"), (1, 11, "pending")],
)
async def test_task_decided_actions_do_not_build_graph(process, viewer, task_user, task_status):
    for eid in range(1, 21):
        instance = await make_instance(process, eid, "pending")
        await make_task(instance, "n2", task_user, task_status)
    with patch.object(Service, "_build_nodes_overview", new=AsyncMock()) as overview:
        result = await Service.batch_flow_viewer_actions_for_entities(
            1, "purchase_invoice", list(range(1, 21)), viewer,
        )
        overview.assert_not_awaited()
    assert len(result) == 20
    for actions in result.values():
        assert actions["approve"] == (viewer == task_user and task_status == "pending")
        assert actions["my_acted"] == (viewer == task_user and task_status == "approved")


@pytest.mark.asyncio
async def test_other_viewer_still_receives_node_reason(process):
    instance = await make_instance(process, 1, "pending")
    await make_task(instance, "n2", 11, "pending")
    with patch.object(Service, "_build_nodes_overview", new=AsyncMock(return_value=[
        {"is_current": True, "eligible_approvers": [{"user_id": 11, "name": "Reviewer"}]},
    ])) as overview:
        result = await Service.batch_flow_viewer_actions_for_entities(1, "purchase_invoice", [1], 99)
        overview.assert_awaited_once()
    assert result[1]["approve"] is False
    assert result[1]["block_reason"].endswith("Reviewer")


@pytest.mark.asyncio
@pytest.mark.parametrize("source", ["tasks", "history", "auto_pass"])
@pytest.mark.parametrize("viewer,permission,admin", [
    (10, True, False), (11, True, False), (99, True, False),
    (10, False, False), (99, False, True),
])
async def test_prefetch_matches_direct_revoke(process, source, viewer, permission, admin):
    instance = await make_instance(process, 1, "approved")
    at = datetime.now(timezone.utc)
    if source == "tasks":
        await make_task(instance, "n1", 99, "approved", at - timedelta(seconds=1))
        await make_task(instance, "n2", 10, "approved", at)
        await make_task(instance, "n2", 11, "approved", at)
    elif source == "history":
        for node, user in [("n1", 99), ("n2", 10), ("n2", 11)]:
            await ApprovalHistory.create(
                tenant_id=1, approval_instance_id=instance.id, action="approve",
                action_by=user, action_at=at, from_node=node,
            )
    tasks = await ApprovalTask.all()
    history = await ApprovalHistory.all()
    args = dict(
        tenant_id=1, viewer_id=viewer, instance=instance, process_nodes=process.nodes,
        has_revoke_permission=permission, admin_revoke_bypass=admin,
    )
    direct = await compute_viewer_flow_withdraw_revoke(**args)
    with (
        patch.object(ApprovalTask, "filter", side_effect=AssertionError("per-row task query")),
        patch.object(ApprovalHistory, "filter", side_effect=AssertionError("per-row history query")),
    ):
        prefetched = await compute_viewer_flow_withdraw_revoke(
            **args, tasks=tasks, history=history,
        )
    assert prefetched == direct
    assert prefetched["viewer_can_revoke"] == (
        admin or (permission and (source == "auto_pass" or viewer in (10, 11)))
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("downstream,mine_pending,allow_revoke", [
    (False, False, True), (True, False, False), (False, True, False),
])
async def test_prefetch_recall_blocks_real_downstream(process, downstream, mine_pending, allow_revoke):
    instance = await make_instance(process, 1, "pending")
    await make_task(instance, "n1", 10, "approved")
    if downstream:
        await make_task(instance, "n2", 11, "approved")
    if mine_pending:
        await make_task(instance, "n1", 10, "pending")
    unrelated = await make_instance(process, 2, "pending")
    await make_task(unrelated, "n2", 99, "approved")
    tasks = await ApprovalTask.all()
    args = dict(tenant_id=1, viewer_id=10, instance=instance, process_nodes=process.nodes)
    direct = await compute_viewer_flow_withdraw_revoke(**args)
    with patch.object(ApprovalTask, "filter", side_effect=AssertionError("per-row task query")):
        prefetched = await compute_viewer_flow_withdraw_revoke(**args, tasks=tasks, history=[])
    assert prefetched == direct
    assert prefetched["viewer_can_recall_own"] is allow_revoke


@pytest.mark.asyncio
@pytest.mark.parametrize("admin", [False, True])
async def test_prefetch_respects_disabled_revoke_policy(process, admin):
    process.nodes["nodes"][1]["data"]["allowRevokeAfterApproved"] = False
    instance = await make_instance(process, 1, "approved")
    await make_task(instance, "n2", 10, "approved")
    flags = await compute_viewer_flow_withdraw_revoke(
        tenant_id=1, viewer_id=10, instance=instance, process_nodes=process.nodes,
        tasks=await ApprovalTask.all(), history=[], has_revoke_permission=True,
        admin_revoke_bypass=admin,
    )
    assert flags["viewer_can_revoke"] is False


@pytest.mark.asyncio
async def test_prefetch_withdraw_ignores_other_instance_history(process):
    process.nodes["nodes"][0]["data"]["submitterWithdrawOnlyBeforeAnyApprove"] = True
    instance = await make_instance(process, 1, "pending")
    other = await make_instance(process, 2, "approved")
    await ApprovalHistory.create(
        tenant_id=1, approval_instance_id=other.id, action="approve",
        action_by=10, action_at=datetime.now(timezone.utc), from_node="n1",
    )
    args = dict(
        tenant_id=1, viewer_id=1, instance=instance, process_nodes=process.nodes,
        tasks=[], history=await ApprovalHistory.all(),
    )
    flags = await compute_viewer_flow_withdraw_revoke(**args)
    assert flags["viewer_can_withdraw_submit"] is True
    await ApprovalHistory.create(
        tenant_id=1, approval_instance_id=instance.id, action="approve",
        action_by=10, action_at=datetime.now(timezone.utc), from_node="n1",
    )
    args["history"] = await ApprovalHistory.all()
    flags = await compute_viewer_flow_withdraw_revoke(**args)
    assert flags["viewer_can_withdraw_submit"] is False
