"""RequestTimeoutMiddleware 长请求路径归类（须与网关 300s 读超时对齐）。"""

from core.middleware.request_timeout_middleware import _is_long_request_path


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