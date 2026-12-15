"""进程内存、在途请求，以及待办按模块缩小查询范围。"""

from apps.kuaizhizao.api.dashboards.dashboards import todo_source_prefixes_for_module
from core.metrics.http_metrics import (
    api_request_enter,
    api_request_exit,
    api_requests_in_flight,
    read_process_rss_bytes,
)


def test_process_rss_is_positive() -> None:
    assert read_process_rss_bytes() > 0


def test_api_inflight_tracks_enter_and_exit() -> None:
    before = api_requests_in_flight()
    api_request_enter()
    api_request_enter()
    try:
        assert api_requests_in_flight() == before + 2
    finally:
        api_request_exit()
        api_request_exit()
    assert api_requests_in_flight() == before


def test_manufacturing_todos_only_include_that_module() -> None:
    prefixes = todo_source_prefixes_for_module("manufacturing")
    assert prefixes == frozenset({
        "work_order_",
        "exception_material_",
        "production_return_",
        "production_picking_",
        "material_call_",
        "exception_delay_",
    })
    assert todo_source_prefixes_for_module(None) is None
    assert todo_source_prefixes_for_module("unknown") is None
