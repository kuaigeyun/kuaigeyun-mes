"""NAS WebDAV 存储路径与配置校验。"""

import pytest

from core.services.file.storage.nas_webdav_storage import (
    NasWebDavStorage,
    _NAS_WEBDAV_WRITE_PROBE_KEY,
    _parse_content_range_total,
    _parse_dav_getcontentlength,
    build_nas_webdav_relative_key,
    build_nas_webdav_auto_trial_payload,
    build_nas_webdav_trial_upload_key,
    build_storage_migrate_preflight_key,
)
from infra.exceptions.exceptions import ValidationError


def test_nas_webdav_write_probe_matches_upload_depth():
    parts = _NAS_WEBDAV_WRITE_PROBE_KEY.split("/")
    assert len(parts) >= 4
    assert parts[0] == "_riveredge_probe"


def test_nas_webdav_auto_trial_payload_non_empty():
    name, body = build_nas_webdav_auto_trial_payload(2)
    assert name.startswith("riveredge-auto-trial-")
    assert name.endswith(".txt")
    assert len(body) > 32
    assert b"tenant_id=2" in body


def test_nas_webdav_trial_upload_key_layout():
    key = build_nas_webdav_trial_upload_key(2, "demo.txt")
    assert key.startswith("_riveredge_trial/2/")
    assert key.endswith("_demo.txt")
    assert len(key.split("/")) >= 5


def test_storage_migrate_preflight_probe_matches_upload_depth():
    key = build_storage_migrate_preflight_key(2)
    parts = key.split("/")
    assert len(parts) >= 4
    assert parts[0] == "_riveredge_migrate_probe"
    assert parts[2] == "2026"
    assert parts[3] == "11"


def test_build_nas_webdav_relative_key_root_and_key():
    assert build_nas_webdav_relative_key("/riveredge", "1/2026/11/uuid.bin") == (
        "riveredge/1/2026/11/uuid.bin"
    )
    assert build_nas_webdav_relative_key("", "1/2026/11/uuid.bin") == "1/2026/11/uuid.bin"
    assert build_nas_webdav_relative_key("riveredge", "") == "riveredge"


def test_nas_webdav_object_href_encodes_segments():
    storage = NasWebDavStorage(
        {
            "base_url": "https://nas.example:5006/dav",
            "username": "erp",
            "password": "secret",
            "root_path": "/files",
        }
    )
    href = storage.object_href("10/2026/11/测试.pdf")
    assert href.startswith("https://nas.example:5006/dav/")
    assert "%E6%B5%8B%E8%AF%95" in href


def test_parse_dav_getcontentlength_from_propfind():
    xml = (
        '<?xml version="1.0"?>'
        '<d:multistatus xmlns:d="DAV:">'
        '<d:response><d:propstat><d:prop>'
        "<d:getcontentlength>27</d:getcontentlength>"
        "</d:prop></d:propstat></d:response></d:multistatus>"
    )
    assert _parse_dav_getcontentlength(xml) == 27


def test_parse_content_range_total():
    assert _parse_content_range_total("bytes 0-0/1048576") == 1048576
    assert _parse_content_range_total("bytes */*") is None


def test_nas_webdav_requires_credentials():
    with pytest.raises(ValidationError):
        NasWebDavStorage(
            {
                "base_url": "https://nas.example:5006/",
                "username": "",
                "password": "x",
                "root_path": "/",
            }
        )


def test_nas_webdav_defaults_verify_ssl_off():
    storage = NasWebDavStorage(
        {
            "base_url": "https://nas.example:5006/dav",
            "username": "erp",
            "password": "secret",
            "root_path": "/",
        }
    )
    assert storage.verify_ssl is False
    storage_on = NasWebDavStorage(
        {
            "base_url": "https://nas.example:5006/dav",
            "username": "erp",
            "password": "secret",
            "verify_ssl": True,
        }
    )
    assert storage_on.verify_ssl is True