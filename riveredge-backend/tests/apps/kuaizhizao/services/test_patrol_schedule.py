"""巡检任务：按巡检频次切窗口、工序在中点进行才算任务、宽限期补巡与漏检判定。"""

from datetime import date, datetime, timedelta

from apps.kuaizhizao.services import patrol_schedule_service as svc

DAY = date(2026, 12, 13)


def at(hour: int, minute: int = 0, *, day: date = DAY) -> datetime:
    return datetime.combine(day, datetime.min.time()).replace(hour=hour, minute=minute)


EIGHT_TO_SEVENTEEN = [(at(8), at(12)), (at(13), at(17))]
EVERY_2_HOURS = {"type": "interval_hours", "interval_hours": 2, "times_per_shift": 2}
TWICE_A_SHIFT = {"type": "per_shift", "interval_hours": 2, "times_per_shift": 2}


def test_interval_windows_start_at_each_work_window_and_keep_the_tail():
    windows = svc.patrol_windows([(at(8), at(11)), (at(13), at(17))], EVERY_2_HOURS)

    assert windows == [
        (at(8), at(10)),
        (at(10), at(11)),
        (at(13), at(15)),
        (at(15), at(17)),
    ]


def test_per_shift_windows_split_the_shift_and_bridge_breaks():
    windows = svc.patrol_windows(EIGHT_TO_SEVENTEEN, TWICE_A_SHIFT)

    # 早班 + 午休 + 下午班是一整班，等分两段
    assert windows == [(at(8), at(12, 30)), (at(12, 30), at(17))]
    # 隔开超过两小时的不是同一个班：各算一班、各自等分
    assert svc.patrol_windows([(at(8), at(12)), (at(15), at(17))], TWICE_A_SHIFT) == [
        (at(8), at(10)),
        (at(10), at(12)),
        (at(15), at(16)),
        (at(16), at(17)),
    ]


def test_night_shift_crossing_midnight_is_one_shift():
    next_day = DAY + timedelta(days=1)
    night = [
        (at(22), datetime.combine(next_day, datetime.min.time())),
        (datetime.combine(next_day, datetime.min.time()), at(6, day=next_day)),
    ]

    assert svc.patrol_windows(night, TWICE_A_SHIFT) == [(at(22), at(2, day=next_day)), (at(2, day=next_day), at(6, day=next_day))]
    assert svc.patrol_windows(night, EVERY_2_HOURS) == [
        (at(22), datetime.combine(next_day, datetime.min.time())),
        (datetime.combine(next_day, datetime.min.time()), at(2, day=next_day)),
        (at(2, day=next_day), at(4, day=next_day)),
        (at(4, day=next_day), at(6, day=next_day)),
    ]


def test_windows_outside_the_counted_day_are_skipped():
    windows = [(at(22, day=DAY - timedelta(days=1)), at(2)), (at(8), at(10)), (at(10), at(12))]

    tasks = svc.operation_patrol_tasks(
        at(20, day=DAY - timedelta(days=1)),
        None,
        windows,
        [],
        now=at(11),
        since=at(0),
        until=at(0, day=DAY + timedelta(days=1)),
    )

    assert [(t["window_start"], t["window_end"], t["state"]) for t in tasks] == [
        (at(22, day=DAY - timedelta(days=1)), at(2), svc.PATROL_TASK_MISSED),
        (at(8), at(10), svc.PATROL_TASK_MISSED),
        (at(10), at(12), svc.PATROL_TASK_DUE),
    ]


def test_operation_started_past_the_midpoint_owes_the_next_window_not_this_one():
    windows = [(at(8), at(10)), (at(10), at(12))]

    # 09:30 开工：09:00 中点时还没开工，10 点前的窗口不算它的任务
    tasks = svc.operation_patrol_tasks(at(9, 30), None, windows, [], now=at(11), since=at(0), until=at(0, day=DAY + timedelta(days=1)))
    assert [(t["window_start"], t["state"]) for t in tasks] == [(at(10), svc.PATROL_TASK_DUE)]

    # 09:00 整开工：中点正在开工，算
    tasks = svc.operation_patrol_tasks(at(9), None, windows, [], now=at(11), since=at(0), until=at(0, day=DAY + timedelta(days=1)))
    assert [t["state"] for t in tasks] == [svc.PATROL_TASK_MISSED, svc.PATROL_TASK_DUE]


def test_operation_ended_before_the_midpoint_owes_nothing_for_that_window():
    windows = [(at(8), at(10)), (at(10), at(12))]

    # 10:40 完工：10–12 这个窗口只干了 40 分钟（不到一半），不算
    tasks = svc.operation_patrol_tasks(at(8), at(10, 40), windows, [], now=at(15), since=at(0), until=at(0, day=DAY + timedelta(days=1)))
    assert [(t["window_start"], t["state"]) for t in tasks] == [(at(8), svc.PATROL_TASK_MISSED)]

    # 11:00 完工：中点时还在做，算
    tasks = svc.operation_patrol_tasks(at(8), at(11), windows, [], now=at(15), since=at(0), until=at(0, day=DAY + timedelta(days=1)))
    assert [t["state"] for t in tasks] == [svc.PATROL_TASK_MISSED, svc.PATROL_TASK_MISSED]


def test_patrol_in_window_marks_done_and_keeps_its_document():
    windows = [(at(8), at(10)), (at(10), at(12))]

    tasks = svc.operation_patrol_tasks(
        at(8),
        None,
        windows,
        [(at(9, 5), 11, "PAT1"), (at(11), 12, "PAT2")],
        now=at(13),
        since=at(0),
        until=at(0, day=DAY + timedelta(days=1)),
    )

    assert [(t["state"], t["patrol_id"], t["patrol_code"], t["patrol_time"]) for t in tasks] == [
        (svc.PATROL_TASK_DONE, 11, "PAT1", at(9, 5)),
        (svc.PATROL_TASK_DONE, 12, "PAT2", at(11)),
    ]


def test_patrol_before_the_operation_started_does_not_count():
    tasks = svc.operation_patrol_tasks(
        at(9),
        None,
        [(at(8), at(10))],
        [(at(8, 30), 11, "PAT1")],
        now=at(11),
        since=at(0),
        until=at(0, day=DAY + timedelta(days=1)),
    )

    assert [(t["state"], t["patrol_id"]) for t in tasks] == [(svc.PATROL_TASK_MISSED, None)]


def test_late_patrol_within_grace_covers_the_previous_window_only():
    windows = [(at(8), at(10)), (at(10), at(12))]
    assert svc.task_grace(at(8), at(10)) == timedelta(minutes=15)
    # 短窗口的宽限不超过窗口的四分之一
    assert svc.task_grace(at(8), at(8, 20)) == timedelta(minutes=5)

    # 10:05 补巡：算 8–10 那个窗口；10–12 还得再巡一次
    tasks = svc.operation_patrol_tasks(
        at(8), None, windows, [(at(10, 5), 11, "PAT1")], now=at(10, 6), since=at(0), until=at(0, day=DAY + timedelta(days=1))
    )
    assert [t["state"] for t in tasks] == [svc.PATROL_TASK_DONE, svc.PATROL_TASK_DUE]

    # 10:20 才来：8–10 已过宽限算漏检，这一次算 10–12 的
    tasks = svc.operation_patrol_tasks(
        at(8), None, windows, [(at(10, 20), 11, "PAT1")], now=at(10, 21), since=at(0), until=at(0, day=DAY + timedelta(days=1))
    )
    assert [t["state"] for t in tasks] == [svc.PATROL_TASK_MISSED, svc.PATROL_TASK_DONE]


def test_states_follow_the_clock():
    windows = [(at(8), at(10)), (at(10), at(12))]

    def states(now: datetime) -> list:
        return [
            t["state"]
            for t in svc.operation_patrol_tasks(at(8), None, windows, [], now=now, since=at(0), until=at(0, day=DAY + timedelta(days=1)))
        ]

    assert states(at(9)) == [svc.PATROL_TASK_DUE, svc.PATROL_TASK_UPCOMING]
    assert states(at(10, 10)) == [svc.PATROL_TASK_DUE, svc.PATROL_TASK_DUE]  # 宽限期内还能补
    assert states(at(10, 15)) == [svc.PATROL_TASK_MISSED, svc.PATROL_TASK_DUE]
    assert states(at(23)) == [svc.PATROL_TASK_MISSED, svc.PATROL_TASK_MISSED]


def test_task_filters_and_envelope_keep_wall_clock_times():
    board = {
        "date": "2026-12-13",
        "summary": {"missed": 1, "due": 1, "upcoming": 0, "done": 1, "operations": 2},
        "items": [
            {"work_order_id": 1, "work_order_code": "WO-2", "operation_name": "车削", "material_code": "M-02",
             "workshop_id": 5, "window_start": at(8), "window_end": at(10), "patrol_time": None, "state": svc.PATROL_TASK_MISSED},
            {"work_order_id": 2, "work_order_code": "WO-1", "operation_name": "铣削", "material_code": "M-01",
             "workshop_id": 6, "window_start": at(8), "window_end": at(10), "patrol_time": at(9), "state": svc.PATROL_TASK_DONE},
            {"work_order_id": 3, "work_order_code": "WO-3", "operation_name": "钻孔", "material_code": "M-03",
             "workshop_id": 5, "window_start": at(10), "window_end": at(12), "patrol_time": None, "state": svc.PATROL_TASK_DUE},
        ],
    }

    missed = svc.query_patrol_task_items(board, states=["missed", "bogus"])
    assert [item["work_order_code"] for item in missed] == ["WO-2"]
    assert [item["work_order_code"] for item in svc.query_patrol_task_items(board, workshop_id=6)] == ["WO-1"]
    assert [item["work_order_code"] for item in svc.query_patrol_task_items(board, keyword="铣削")] == ["WO-1"]
    assert [item["work_order_code"] for item in svc.query_patrol_task_items(board, keyword="m-03")] == ["WO-3"]

    envelope = svc.patrol_tasks_envelope(board, skip=1, limit=1)
    assert envelope["total"] == 3
    assert envelope["summary"] == board["summary"]
    # 站点墙钟原样输出，不能再换时区
    assert envelope["items"] == [
        {
            "work_order_id": 2, "work_order_code": "WO-1", "operation_name": "铣削", "material_code": "M-01",
            "workshop_id": 6, "window_start": "2026-12-13 08:00:00", "window_end": "2026-12-13 10:00:00",
            "patrol_time": "2026-12-13 09:00:00", "state": svc.PATROL_TASK_DONE, "state_label": "已巡检",
        }
    ]
