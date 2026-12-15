"""工厂日历主数据假期/班次 OR 海尔工厂日历权限。"""

from apps.master_data.api._performance_route_access import build_performance_permission_codes


def test_build_performance_permission_codes_holidays_includes_haier_modules():
    codes = build_performance_permission_codes("performance-holidays", "read")
    assert "kuaizhizao:performance-holidays:read" in codes
    assert "haoligo:haier-iot-factory-calendar:read" in codes
    assert "haoligo:haier-iot-config:read" in codes