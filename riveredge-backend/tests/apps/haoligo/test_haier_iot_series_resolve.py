"""OID 产品名称匹配产品系列单测。"""

from types import SimpleNamespace

from apps.haoligo.services.haier_iot.oid_parser import infer_compose_date_from_oid_rows, ParsedOidRow
from apps.haoligo.services.haier_iot.constants import build_haier_prod_no
from apps.haoligo.services.haier_iot.series_resolve_service import (
    _series_matches_prod_name,
    extract_series_code_from_prod_name,
)


def test_build_haier_prod_no_idi_format():
    assert build_haier_prod_no("6022UG") == "0020806022UG"
    assert build_haier_prod_no("6022UK") == "0020806022UK"


def test_extract_series_code_from_prod_name_tail():
    assert extract_series_code_from_prod_name("洗衣机排水泵6022UD") == "6022UD"
    assert extract_series_code_from_prod_name("洗衣机排水泵6022UK") == "6022UK"
    assert extract_series_code_from_prod_name("洗衣机排水泵743A") == "743A"
    assert extract_series_code_from_prod_name("洗衣机排水泵743") == "743"


def test_series_matches_by_prod_name_template():
    series = SimpleNamespace(
        series_code="6022UG",
        series_name="排水泵 6022UG",
        prod_name_template="排水泵",
    )
    assert _series_matches_prod_name(series, "洗衣机排水泵6022UK")


def test_series_matches_743a_not_prefix_743():
    series_743 = SimpleNamespace(
        series_code="743",
        series_name="洗衣机排水泵743",
        prod_name_template="",
    )
    series_743a = SimpleNamespace(
        series_code="743A",
        series_name="洗衣机排水泵743A",
        prod_name_template="",
    )
    oid_prod = "洗衣机排水泵743A"
    assert not _series_matches_prod_name(series_743, oid_prod)
    assert _series_matches_prod_name(series_743a, oid_prod)


def test_infer_compose_date_from_prod_batch():
    oid = ParsedOidRow(
        line_no=1,
        unique_code="MA.x.20261106.1",
        query_url="",
        serial_no="1",
        tag_path="",
        tail_flag="",
        prod_batch="20261106",
        prod_name="泵",
        line_code="F线",
    )
    assert infer_compose_date_from_oid_rows([oid]).isoformat() == "2026-11-06"