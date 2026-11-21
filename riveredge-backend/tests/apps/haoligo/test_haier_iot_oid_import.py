"""海尔 OID 样例文件解析单测。"""

from pathlib import Path

from apps.haoligo.services.haier_iot.oid_parser import parse_oid_tsv_bytes

SAMPLE = Path(__file__).resolve().parents[4] / ".custom" / "haierlink" / "Generating-i-OID--2026_11_5-14_13_19.txt"


def test_oid_sample_row_count_and_batch():
    raw = SAMPLE.read_bytes()
    rows = parse_oid_tsv_bytes(raw)
    assert len(rows) == 964
    assert rows[0].prod_batch == "20261106"
    assert rows[0].prod_name == "洗衣机排水泵6022UK"
    assert rows[0].line_code == "F线"
    assert rows[0].unique_code.startswith("MA.")
    assert rows[0].query_url.startswith("http://s.i-oid.org/q?m=MA.")