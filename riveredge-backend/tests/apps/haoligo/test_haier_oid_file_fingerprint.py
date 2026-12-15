"""海尔 OID 文件指纹。"""

from apps.haoligo.services.haier_iot.oid_file_fingerprint import compute_oid_file_fingerprint


def test_compute_oid_file_fingerprint_sha256_hex():
    content = b"MA.001\x09tag\x09path\x09batch\r\n"
    fp = compute_oid_file_fingerprint(content)
    assert len(fp) == 64
    assert fp == compute_oid_file_fingerprint(content)
    assert fp != compute_oid_file_fingerprint(content + b"x")