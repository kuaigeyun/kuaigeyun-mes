"""综测 CSV 样例解析与合并。"""

from datetime import date
from pathlib import Path

from apps.haoligo.models.haier_iot import HaierIotSeriesTestItem
from apps.haoligo.services.haier_iot.csv_import import parse_device_csv_bytes
from apps.haoligo.services.haier_iot.merge_service import merge_oid_csv_rows
from apps.haoligo.services.haier_iot.oid_parser import parse_oid_tsv_bytes

ROOT = Path(__file__).resolve().parents[4]
OID_SAMPLE = ROOT / ".custom" / "haierlink" / "Generating-i-OID--2026_11_5-14_13_19.txt"
CSV_SAMPLE = ROOT / ".custom" / "haierlink" / "22-1-4.CSV"


def _preset_items() -> list[HaierIotSeriesTestItem]:
    base = {
        "tenant_id": 1,
        "series_id": 1,
        "skip_when_dash": True,
        "value_kind": "device",
        "standard": None,
    }
    return [
        HaierIotSeriesTestItem(
            id=1,
            sort_order=1,
            online_test_project_code="J131000003",
            online_test_project="冷态电阻",
            csv_column="电阻1(Ω)",
            **base,
        ),
        HaierIotSeriesTestItem(
            id=2,
            sort_order=2,
            online_test_project_code="J131000004",
            online_test_project="绝缘电阻",
            csv_column="绝缘(MΩ)",
            **base,
        ),
        HaierIotSeriesTestItem(
            id=3,
            sort_order=3,
            online_test_project_code="J131000001",
            online_test_project="匝间绝缘",
            csv_column="匝间1电晕",
            **base,
        ),
        HaierIotSeriesTestItem(
            id=4,
            sort_order=4,
            online_test_project_code="J131000002",
            online_test_project="电气强度",
            csv_column="耐压(mA)",
            **base,
        ),
    ]


def test_csv_sample_row_count():
    _, rows = parse_device_csv_bytes(CSV_SAMPLE.read_bytes())
    assert len(rows) == 62


def test_merge_first_62_lines_other_project():
    oid_rows = parse_oid_tsv_bytes(OID_SAMPLE.read_bytes())[:62]
    _, csv_rows = parse_device_csv_bytes(CSV_SAMPLE.read_bytes())
    merged = merge_oid_csv_rows(
        oid_rows=oid_rows,
        csv_rows=csv_rows,
        test_items=_preset_items(),
        test_date=date(2026, 11, 6),
        prod_no="0020806022UG",
        line_code_fallback="F线",
    )
    assert len(merged) == 62
    assert len(merged[0]["other_project"]) == 4