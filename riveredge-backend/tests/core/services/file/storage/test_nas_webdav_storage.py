"""NAS WebDAV 存储路径与配置校验。"""

import pytest

from core.services.file.storage.nas_webdav_storage import (
    NasWebDavStorage,
    _NAS_WEBDAV_WRITE_PROBE_KEY,
    _looks_like_non_file_bytes,
    _put_response_error_snippet,
    _parse_content_range_total,
    _parse_dav_getcontentlength,
    build_nas_webdav_relative_key,
    build_nas_webdav_auto_trial_payload,
    build_nas_webdav_trial_upload_key,
    iter_object_key_parent_dir_keys,
    build_storage_migrate_preflight_key,
    _parse_propfind_collection_names,
    _root_path_listed_at_webdav_root,
    _root_path_tail_listed_at_webdav_root,
    _suggest_root_path_case_fix,
    nas_webdav_base_url_port_hint,
    resolve_nas_webdav_base_url,
    validate_nas_webdav_base_url_for_upload,
    validate_nas_webdav_config_for_upload,
)
from infra.exceptions.exceptions import ValidationError


def test_nas_webdav_write_probe_flat_key():
    assert "/" not in _NAS_WEBDAV_WRITE_PROBE_KEY
    assert _NAS_WEBDAV_WRITE_PROBE_KEY.startswith("riveredge-probe-")


def test_nas_webdav_auto_trial_payload_non_empty():
    name, body = build_nas_webdav_auto_trial_payload(2)
    assert name.startswith("riveredge-auto-trial-")
    assert name.endswith(".txt")
    assert len(body) > 32
    assert b"tenant_id=2" in body


def test_nas_webdav_trial_upload_key_layout():
    key = build_nas_webdav_trial_upload_key(2, "demo.txt")
    assert "/" not in key
    assert key.startswith("riveredge-trial-t2-")
    assert key.endswith(".txt")


def test_iter_object_key_parent_dir_keys_trial_layout():
    assert iter_object_key_parent_dir_keys("riveredge-trial-t1-x.txt") == []
    parents = iter_object_key_parent_dir_keys("a/b/c.txt")
    assert parents == ["a", "a/b"]


def test_storage_migrate_preflight_probe_flat():
    key = build_storage_migrate_preflight_key(2)
    assert key == "riveredge-migrate-probe-t2.txt"


def test_build_nas_webdav_migrate_dest_key():
    from core.services.file.storage.nas_webdav_storage import (
        build_nas_webdav_migrate_dest_key,
        build_nas_webdav_upload_object_key,
    )

    assert build_nas_webdav_migrate_dest_key("1/2026/11/uuid.jpg") == "1-2026-11-uuid.jpg"
    assert build_nas_webdav_upload_object_key(3, "abc.pdf").startswith("t3-")
    assert build_nas_webdav_upload_object_key(3, "abc.pdf").endswith("-abc.pdf")


def test_root_path_listed_at_webdav_root_matches_name():
    names = ["OAfiles", "public", "oAmanager"]
    assert _root_path_listed_at_webdav_root("/OAfiles", names) is True
    assert _root_path_listed_at_webdav_root("/missing", names) is False
    assert _root_path_listed_at_webdav_root("/OAfiles/sub", names) is True


def test_root_path_tail_listed_at_webdav_root():
    names = ["OAfiles", "public"]
    assert _root_path_tail_listed_at_webdav_root("http://192.168.1.3:9653/OAfiles/", names) is True
    assert _root_path_tail_listed_at_webdav_root("http://192.168.1.3:9653/missing/", names) is False


def test_parse_propfind_collection_names_and_case_hint():
    xml = (
        '<?xml version="1.0"?>'
        '<d:multistatus xmlns:d="DAV:">'
        '<d:response>'
        "<d:href>/OAFiles/</d:href>"
        "<d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat>"
        "</d:response>"
        "</d:multistatus>"
    )
    names = _parse_propfind_collection_names(xml)
    assert names == ["OAFiles"]
    assert _suggest_root_path_case_fix("/OAfiles", names) == "OAFiles"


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


def test_resolve_nas_webdav_base_url_merges_port():
    assert resolve_nas_webdav_base_url("http://192.168.1.3", 9653) == "http://192.168.1.3:9653"
    assert (
        resolve_nas_webdav_base_url("http://192.168.1.3:5005/", 9653) == "http://192.168.1.3:5005"
    )


def test_nas_webdav_config_validate_accepts_port_field():
    validate_nas_webdav_config_for_upload(
        {"base_url": "http://192.168.1.3", "webdav_port": 9653}
    )


def test_nas_webdav_private_http_without_port_hint():
    hint = nas_webdav_base_url_port_hint("http://192.168.1.3")
    assert hint is not None
    assert "WebDAV 端口" in hint
    assert nas_webdav_base_url_port_hint("http://192.168.1.3:5005/") is None
    assert nas_webdav_base_url_port_hint("https://192.168.1.3:5006/") is None
    with pytest.raises(ValidationError):
        validate_nas_webdav_base_url_for_upload("http://192.168.1.3")


def test_looks_like_non_file_bytes_html():
    assert _looks_like_non_file_bytes(b"<!DOCTYPE html><html></html>")
    assert not _looks_like_non_file_bytes(b"riveredge-nas-webdav-probe")


def test_put_response_error_snippet_ignores_terramaster_201_html():
    class _Resp:
        status_code = 201
        content = b"<!DOCTYPE HTML><html><head><title>201 Created</title></head><body>Created</body></html>"
        headers = {"content-type": "text/html"}

    assert _put_response_error_snippet(_Resp()) is None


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