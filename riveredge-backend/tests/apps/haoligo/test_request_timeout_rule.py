"""好力 GO 自带接口的请求超时规则（由 extension_hooks 导入时登记，内核不写应用接口路径）。"""

import pytest

from core.config.extension_hooks_loader import load_dedicated_runtime_hooks
from core.middleware.request_timeout_middleware import RequestTimeoutMiddleware


@pytest.fixture(scope="module")
def middleware():
    load_dedicated_runtime_hooks()
    return RequestTimeoutMiddleware(lambda *a, **k: None, long_timeout_seconds=280.0)


def test_haier_iot_batch_long_endpoints_use_long_request_timeout(middleware) -> None:
    for path in (
        "/api/v1/apps/haoligo/haier-iot/batches/42/confirm",
        "/api/v1/apps/haoligo/haier-iot/batches/import",
        "/api/v1/apps/haoligo/haier-iot/batches/42/planned-end-suggestion",
        "/api/v1/apps/haoligo/haier-iot/batches/42/fetch-detection-data-chunk",
    ):
        assert middleware._timeout_for_path(path) == 280.0, path
        assert middleware._is_special_request_path(path), path


def test_haier_iot_upload_now_uses_external_io_tier(middleware) -> None:
    path = "/api/v1/apps/haoligo/haier-iot/batches/1/upload-now"
    assert middleware._timeout_for_path(path) == 600.0
    assert middleware._is_special_request_path(path)


def test_haier_iot_other_batch_endpoints_keep_normal_timeout(middleware) -> None:
    path = "/api/v1/apps/haoligo/haier-iot/batches/42"
    assert not middleware._is_special_request_path(path)
    assert middleware._timeout_for_path(path) == middleware.timeout_seconds
