"""RequestTimeoutMiddleware 长请求路径归类（须与网关 300s 读超时对齐）。"""

from core.middleware.request_timeout_middleware import (
    RequestTimeoutMiddleware,
    _is_connector_test_path,
    _is_haier_iot_external_io_path,
    _is_long_request_path,
)


def test_sync_from_source_is_long_request() -> None:
    assert _is_long_request_path("/api/v1/apps/master-data/materials/sync-from-source")


def test_haier_iot_batch_confirm_is_long_request() -> None:
    assert _is_long_request_path(
        "/api/v1/apps/haoligo/haier-iot/batches/42/confirm"
    )


def test_haier_iot_batch_planned_end_suggestion_is_long_request() -> None:
    assert _is_long_request_path(
        "/api/v1/apps/haoligo/haier-iot/batches/42/planned-end-suggestion"
    )


def test_haier_iot_batch_import_is_long_request() -> None:
    assert _is_long_request_path("/api/v1/apps/haoligo/haier-iot/batches/import")


def test_storage_migrate_is_long_request() -> None:
    assert _is_long_request_path("/api/v1/core/files/storage-migrate")


def test_file_upload_is_long_request() -> None:
    assert _is_long_request_path("/api/v1/core/files/upload")
    assert _is_long_request_path("/api/v1/core/files/upload/multiple")


def test_unrelated_confirm_is_not_long_request() -> None:
    assert not _is_long_request_path("/api/v1/apps/kuaizhizao/purchase-orders/1/confirm")


def test_application_connection_test_is_long_request() -> None:
    uuid = "550e8400-e29b-41d4-a716-446655440000"
    path = f"/api/v1/core/application-connections/{uuid}/test"
    assert _is_connector_test_path(path)
    assert _is_long_request_path(path)


def test_application_connection_test_config_is_long_request() -> None:
    path = "/api/v1/core/application-connections/test-config"
    assert _is_connector_test_path(path)
    assert _is_long_request_path(path)


def test_nas_webdav_trial_upload_is_long_request() -> None:
    path = "/api/v1/core/application-connections/nas-webdav/trial-upload"
    assert _is_connector_test_path(path)
    assert _is_long_request_path(path)


def test_nas_webdav_trial_upload_auto_is_long_request() -> None:
    path = "/api/v1/core/application-connections/nas-webdav/trial-upload-auto"
    assert _is_connector_test_path(path)
    assert _is_long_request_path(path)


def test_integration_config_test_is_long_request() -> None:
    path = "/api/v1/core/integration-configs/test-config"
    assert _is_connector_test_path(path)
    assert _is_long_request_path(path)


def test_haier_upload_now_uses_external_io_tier() -> None:
    path = "/api/v1/apps/haoligo/haier-iot/batches/1/upload-now"
    assert _is_haier_iot_external_io_path(path)
    assert not _is_long_request_path(path)
    middleware = RequestTimeoutMiddleware(
        lambda *a, **k: None,
        long_timeout_seconds=280.0,
        haier_iot_io_timeout_seconds=600.0,
    )
    assert middleware._timeout_for_path(path) == 600.0
    assert (
        middleware._timeout_for_path("/api/v1/apps/haoligo/haier-iot/batches/1/confirm")
        == 280.0
    )