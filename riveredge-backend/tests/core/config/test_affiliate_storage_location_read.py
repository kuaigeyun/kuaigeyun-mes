"""仓库可读时，库位/库区列表 GET 应命中附属只读白名单。"""

from core.config.affiliate_read_allowlist import resolve_affiliate_read_codes


def test_storage_locations_affiliate_includes_warehouse_read() -> None:
    codes = resolve_affiliate_read_codes(
        "master-data",
        "GET",
        "/api/v1/apps/master-data/warehouse/storage-locations",
    )
    assert codes is not None
    assert "master-data:warehouse:storage-location:read" in codes
    assert "master-data:warehouse:warehouse:read" in codes
    assert "master-data:warehouse:warehouse:display" in codes


def test_storage_areas_affiliate_includes_warehouse_read() -> None:
    codes = resolve_affiliate_read_codes(
        "master-data",
        "GET",
        "/api/v1/apps/master-data/warehouse/storage-areas?warehouse_id=1",
    )
    assert codes is not None
    assert "master-data:warehouse:storage-area:read" in codes
    assert "master-data:warehouse:warehouse:read" in codes
