"""海尔物联批次编排：含跨天班次窗口。"""

from datetime import time

from apps.haoligo.services.haier_iot.shift_windows import ShiftWindow, time_in_window


def test_time_in_window_crosses_midnight_evening():
    w = ShiftWindow(shift_start="22:00", shift_end="06:00", crosses_midnight=True)
    assert time_in_window(time(23, 30), w)
    assert time_in_window(time(2, 0), w)
    assert not time_in_window(time(12, 0), w)


def test_time_in_window_same_day():
    w = ShiftWindow(shift_start="08:00", shift_end="17:00")
    assert time_in_window(time(9, 0), w)
    assert not time_in_window(time(20, 0), w)