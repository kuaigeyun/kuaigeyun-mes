from core.tasks.worker_stall_guard import should_exit_stalled_worker


def test_grace_period_does_not_exit():
    assert (
        should_exit_stalled_worker(
            now=100,
            started_at=0,
            loop_heartbeat_at=0,
            last_task_at=0,
            production=True,
            grace_sec=180,
        )
        is None
    )


def test_loop_stall_exits_after_grace():
    assert (
        should_exit_stalled_worker(
            now=400,
            started_at=0,
            loop_heartbeat_at=100,
            last_task_at=390,
            production=False,
            loop_stall_sec=180,
            grace_sec=180,
        )
        == "loop"
    )


def test_fresh_heartbeat_stays_up():
    assert (
        should_exit_stalled_worker(
            now=400,
            started_at=0,
            loop_heartbeat_at=390,
            last_task_at=0,
            production=False,
            grace_sec=180,
        )
        is None
    )


def test_production_task_silence_exits():
    assert (
        should_exit_stalled_worker(
            now=900,
            started_at=0,
            loop_heartbeat_at=890,
            last_task_at=200,
            production=True,
            task_silence_sec=600,
            grace_sec=180,
        )
        == "task_silence"
    )


def test_non_production_ignores_task_silence():
    assert (
        should_exit_stalled_worker(
            now=900,
            started_at=0,
            loop_heartbeat_at=890,
            last_task_at=200,
            production=False,
            task_silence_sec=600,
            grace_sec=180,
        )
        is None
    )


def test_production_never_received_task_exits_after_grace_plus_silence():
    assert (
        should_exit_stalled_worker(
            now=800,
            started_at=0,
            loop_heartbeat_at=790,
            last_task_at=-1,
            production=True,
            task_silence_sec=600,
            grace_sec=180,
        )
        == "no_task"
    )
