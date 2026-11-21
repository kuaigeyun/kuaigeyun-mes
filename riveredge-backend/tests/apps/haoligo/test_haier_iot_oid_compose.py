"""OID 与系列检测项编排（不读 CSV）单测。"""

from datetime import date
from types import SimpleNamespace

import pytest

from apps.haoligo.services.haier_iot.merge_service import compose_oid_rows_from_test_items
from apps.haoligo.services.haier_iot.oid_parser import ParsedOidRow
def _item(*, code: str, name: str, standard: str, sort: int = 1):
    return SimpleNamespace(
        sort_order=sort,
        online_test_project_code=code,
        online_test_project=name,
        standard=standard,
    )


def test_compose_uses_dash_when_standard_not_configured():
    oid = ParsedOidRow(
        line_no=1,
        unique_code="MA.1",
        query_url="",
        serial_no="1",
        tag_path="",
        tail_flag="",
        prod_batch="20261106",
        prod_name="泵",
        line_code="F线",
    )
    merged = compose_oid_rows_from_test_items(
        oid_rows=[oid],
        test_items=[_item(code="J31000001", name="匝间绝缘", standard="")],
        test_date=date(2026, 11, 6),
        prod_no="6022UG",
        line_code_fallback="F线",
    )
    row = merged[0]["other_project"][0]
    assert row["standard"] == "-"
    assert row["testData"] == "-"
    assert row["testResult"] == "合格"


def test_compose_builds_other_project_from_items():
    oid = ParsedOidRow(
        line_no=1,
        unique_code="MA.1",
        query_url="",
        serial_no="1",
        tag_path="",
        tail_flag="",
        prod_batch="20261106",
        prod_name="泵",
        line_code="F线",
    )
    merged = compose_oid_rows_from_test_items(
        oid_rows=[oid],
        test_items=[
            _item(code="A1", name="接地", standard="OK", sort=1),
            _item(code="A2", name="泄露", standard="15mA", sort=2),
        ],
        test_date=date(2026, 11, 6),
        prod_no="6022UG",
        line_code_fallback="F线",
    )
    assert len(merged) == 1
    assert len(merged[0]["other_project"]) == 2
    assert merged[0]["other_project"][0]["testData"] == "OK"
    assert merged[0]["other_project"][1]["testData"] == "15mA"