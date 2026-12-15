"""出库选在库序列号：只放行序列号列表 GET。明细、发号、写入不在这条白名单。"""

from core.config.affiliate_read_allowlist import resolve_affiliate_read_codes


def test_serial_list_allows_outbound_read() -> None:
    codes = resolve_affiliate_read_codes(
        "master-data",
        "GET",
        "/api/v1/apps/master-data/materials/serials?material_uuid=abc&status=in_stock",
    )
    assert codes is not None
    assert "master-data:material:read" in codes
    assert "kuaizhizao:outbound:read" in codes
    assert "kuaizhizao:other-outbound:read" in codes
    assert "kuaizhizao:warehouse-management-inventory-transfer:read" in codes
    assert "kuaizhizao:outsource-issue:read" in codes
    assert "kuaizhizao:material-borrow:read" in codes


def test_serial_list_matches_without_query() -> None:
    codes = resolve_affiliate_read_codes(
        "master-data",
        "GET",
        "/api/v1/apps/master-data/materials/serials",
    )
    assert codes is not None
    assert "kuaizhizao:outbound:execute" in codes


def test_serial_detail_generate_and_write_are_not_on_the_pick_allowlist() -> None:
    assert (
        resolve_affiliate_read_codes(
            "master-data",
            "GET",
            "/api/v1/apps/master-data/materials/serials/some-uuid",
        )
        is None
    )
    assert (
        resolve_affiliate_read_codes(
            "master-data",
            "GET",
            "/api/v1/apps/master-data/materials/serials/some-uuid/trace",
        )
        is None
    )
    assert (
        resolve_affiliate_read_codes(
            "master-data",
            "POST",
            "/api/v1/apps/master-data/materials/serials",
        )
        is None
    )
    assert (
        resolve_affiliate_read_codes(
            "master-data",
            "POST",
            "/api/v1/apps/master-data/materials/serials/generate",
        )
        is None
    )
