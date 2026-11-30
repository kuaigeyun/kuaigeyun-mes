"""
NAS WebDAV 文件存储适配器（铁威马 TOS 等）。

配置字段与应用连接器 nas_webdav 一致：base_url / username / password / root_path / verify_ssl。
"""

from __future__ import annotations

import asyncio
import os
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator, Dict, List, Optional
from urllib.parse import quote, unquote, urlunparse, urlparse

import httpx

from core.services.file.storage.base import FileStorageBackend
from core.utils.timezone_utils import resolve_business_datetime
from infra.exceptions.exceptions import NotFoundError, ValidationError

_NAS_WEBDAV_TRIAL_UPLOAD_MAX_BYTES = 20 * 1024 * 1024

# 铁威马等 WebDAV 常禁止在共享内 MKCOL；对象 key 扁平化，日期编在文件名段，直接 PUT
_NAS_WEBDAV_WRITE_PROBE_KEY = "riveredge-probe-writable.txt"
_MKCOL_COLLECTION_OK = frozenset({201, 204, 405, 409, 207, 200})

_TERRAMASTER_WEBDAV_PUT_FORBIDDEN_HINT = (
    "铁威马 WebDAV 定案：当前 URL 无写权限（与文件管理 SMB 读写不是同一开关）。"
    "请在应用服务器用 oAmanager 各 PUT 一次，仅采纳 HTTP 201/204 的路径配置连接器："
    "① /OAfiles/xxx → Root Path /OAfiles；"
    "② /oAmanager/xxx → Root Path /oAmanager；"
    "③ /oAmanager/OAfiles/xxx → Root Path /oAmanager/OAfiles。"
    "三条及官方 WebDAV 端口（如 5005/5006）均 403 时，WebDAV 不可用作文件存储，请改本地盘或对象存储。"
    "细则见仓库 .cursor/memory/features/terramaster-nas-webdav.md"
)


def build_storage_migrate_preflight_key(tenant_id: int) -> str:
    """历史文件迁移写探针（扁平 key，不含 key_prefix）。"""
    tid = int(tenant_id)
    return f"riveredge-migrate-probe-t{tid}.txt"


def build_nas_webdav_upload_object_key(tenant_id: int, storage_filename: str) -> str:
    """业务附件 NAS 对象 key：t{租户}-{YYYY}{MM}-{uuid.ext}，不建年月子目录。"""
    now = resolve_business_datetime()
    y, m = now.strftime("%Y"), now.strftime("%m")
    name = Path(str(storage_filename or "").strip()).name
    if not name or name in (".", ".."):
        raise ValidationError("存储文件名无效")
    return f"t{int(tenant_id)}-{y}{m}-{name}"


def build_nas_webdav_migrate_dest_key(local_relative_key: str) -> str:
    """本地相对路径迁 NAS：1/2026/11/uuid.jpg → 1-2026-11-uuid.jpg。"""
    parts = [p for p in str(local_relative_key or "").replace("\\", "/").split("/") if p]
    if not parts:
        raise ValidationError("迁移源路径为空")
    return "-".join(parts)


def build_nas_webdav_auto_trial_payload(tenant_id: int) -> tuple[str, bytes]:
    """连接器一键试传：服务端生成带租户与时间戳的探针文本。"""
    now = resolve_business_datetime()
    stamp = now.strftime("%Y%m%d%H%M%S")
    filename = f"riveredge-auto-trial-{stamp}.txt"
    site_clock = now.strftime("%Y-%m-%d %H:%M:%S")
    text = (
        "RiverEdge NAS WebDAV trial upload\n"
        f"tenant_id={int(tenant_id)}\n"
        f"generated_at={site_clock}\n"
        "This file can be deleted on NAS after verification.\n"
    )
    body = text.encode("utf-8")
    if not body:
        raise ValidationError("自动试传内容生成失败")
    return filename, body


def iter_object_key_parent_dir_keys(object_key: str) -> List[str]:
    """业务 object key 下各级父目录（不含文件名），用于 Root Path 内逐级 MKCOL。"""
    parts = _raw_path_segments(str(object_key or "").lstrip("/"))
    if len(parts) <= 1:
        return []
    return ["/".join(parts[:i]) for i in range(1, len(parts))]


def build_nas_webdav_trial_upload_key(tenant_id: int, original_filename: str) -> str:
    """连接器试传：扁平文件名写在 Root Path 下，不依赖 MKCOL。"""
    _ = original_filename
    now = resolve_business_datetime()
    stamp = now.strftime("%Y%m%d%H%M%S")
    tid = int(tenant_id)
    return f"riveredge-trial-t{tid}-{stamp}.txt"


_DAV_INVISIBLE_CHARS = ("\ufeff", "\u200b", "\u200c", "\u200d", "\u2060", "\u00a0")


def _sanitize_dav_name(text: Any) -> str:
    s = str(text or "")
    for ch in _DAV_INVISIBLE_CHARS:
        s = s.replace(ch, "")
    return s.strip()


def _normalize_root_path(root_path: Any) -> str:
    text = _sanitize_dav_name(str(root_path or "").strip().replace("\\", "/"))
    if text in ("", "/"):
        return ""
    return text.strip("/")


def _encode_path_segments(relative: str) -> str:
    parts = [p for p in relative.replace("\\", "/").split("/") if p]
    return "/".join(quote(p, safe="") for p in parts)


def _raw_path_segments(relative: str) -> List[str]:
    return [p for p in relative.replace("\\", "/").split("/") if p]


_PROPFIND_BODY = (
    '<?xml version="1.0" encoding="utf-8"?>'
    '<d:propfind xmlns:d="DAV:"><d:prop><d:getcontentlength/></d:prop></d:propfind>'
)
_PROPFIND_LIST_BODY = (
    '<?xml version="1.0" encoding="utf-8"?>'
    '<d:propfind xmlns:d="DAV:">'
    "<d:prop><d:resourcetype/><d:displayname/></d:prop>"
    "</d:propfind>"
)
_DAV_RESPONSE_BLOCK_RE = re.compile(
    r"<(?:[Dd]:)?response\b.*?</(?:[Dd]:)?response>",
    re.DOTALL | re.IGNORECASE,
)
_DAV_HREF_IN_BLOCK_RE = re.compile(
    r"<(?:[Dd]:)?href[^>]*>\s*([^<]+)\s*</(?:[Dd]:)?href>",
    re.IGNORECASE,
)
_DAV_COLLECTION_TAG_RE = re.compile(r"<(?:[Dd]:)?collection(?:\s*/>|>)", re.IGNORECASE)
_DAV_CONTENT_LENGTH_RE = re.compile(
    r"<(?:[Dd]:)?getcontentlength[^>]*>\s*(\d+)\s*</(?:[Dd]:)?getcontentlength>",
    re.IGNORECASE,
)

# 迁移单文件含 PUT + 存在校验，内网 NAS 也可能超过 60s
_NAS_WEBDAV_TIMEOUT = httpx.Timeout(180.0, connect=30.0)
_NAS_WEBDAV_RETRYABLE = (
    httpx.TimeoutException,
    httpx.ConnectError,
    httpx.ReadError,
    httpx.WriteError,
    httpx.RemoteProtocolError,
)
_NAS_WEBDAV_MAX_ATTEMPTS = 3


def _parse_content_range_total(content_range: str) -> Optional[int]:
    text = (content_range or "").strip()
    if not text or "/" not in text:
        return None
    total = text.rsplit("/", 1)[-1].strip()
    if not total or total == "*":
        return None
    try:
        return int(total)
    except ValueError:
        return None


def _basename_from_dav_href(href: str) -> str:
    path = unquote(str(href or "").split("?", 1)[0].rstrip("/"))
    if not path:
        return ""
    return path.rsplit("/", 1)[-1]


def _parse_propfind_collection_names(xml_text: str) -> List[str]:
    names: List[str] = []
    seen: set[str] = set()
    for block in _DAV_RESPONSE_BLOCK_RE.findall(xml_text or ""):
        if not _DAV_COLLECTION_TAG_RE.search(block):
            continue
        href_match = _DAV_HREF_IN_BLOCK_RE.search(block)
        if not href_match:
            continue
        base = _basename_from_dav_href(href_match.group(1))
        if not base or base in seen:
            continue
        seen.add(base)
        names.append(base)
    return names


def _suggest_root_path_case_fix(root_path: str, collection_names: List[str]) -> Optional[str]:
    want = _normalize_root_path(root_path)
    if not want:
        return None
    for name in collection_names:
        if name.lower() == want.lower() and name != want:
            return name
    return None


def _root_path_listed_at_webdav_root(root_path: str, collection_names: List[str]) -> bool:
    """铁威马等：Depth:1 根列表含该目录，但对该目录 Depth:0 PROPFIND 仍可能 403/404。"""
    want = _normalize_root_path(root_path)
    if not want:
        return True
    head = want.split("/")[0]
    for raw in collection_names:
        name = _sanitize_dav_name(raw)
        if not name:
            continue
        if name == want or name.lower() == want.lower():
            return True
        if name == head or name.lower() == head.lower():
            return True
    return False


def _root_path_tail_listed_at_webdav_root(root_url: str, collection_names: List[str]) -> bool:
    """Root Path URL 末段与 WebDAV 根目录列表比对（补 root_path 字段边缘差异）。"""
    path = unquote(urlparse(str(root_url or "")).path or "").strip("/")
    if not path:
        return False
    tail = _sanitize_dav_name(path.rsplit("/", 1)[-1])
    if not tail:
        return False
    for raw in collection_names:
        name = _sanitize_dav_name(raw)
        if name and (name == tail or name.lower() == tail.lower()):
            return True
    return False


def _parse_dav_getcontentlength(xml_text: str) -> Optional[int]:
    match = _DAV_CONTENT_LENGTH_RE.search(xml_text or "")
    if not match:
        return None
    try:
        return int(match.group(1))
    except ValueError:
        return None


def _coerce_verify_ssl(raw: Any) -> bool:
    if raw is False or raw is None:
        return False
    if isinstance(raw, str) and raw.strip().lower() in {"0", "false", "no", "off"}:
        return False
    return bool(raw)


def _is_private_ipv4_host(hostname: str) -> bool:
    host = (hostname or "").strip().lower()
    if not host:
        return False
    parts = host.split(".")
    if len(parts) != 4:
        return False
    try:
        octets = [int(p) for p in parts]
    except ValueError:
        return False
    if any(o < 0 or o > 255 for o in octets):
        return False
    if octets[0] == 10:
        return True
    if octets[0] == 172 and 16 <= octets[1] <= 31:
        return True
    if octets[0] == 192 and octets[1] == 168:
        return True
    return False


def nas_webdav_base_url_port_hint(base_url: str) -> Optional[str]:
    """
    内网 http://IP 无端口时多为 NAS 管理页（80）而非 WebDAV，上传常返回短 HTML 仍 HTTP 200。
    返回提示文案；配置正确时返回 None。
    """
    parsed = urlparse(str(base_url or "").strip())
    if parsed.scheme != "http":
        return None
    if parsed.port is not None:
        return None
    host = parsed.hostname or ""
    if not _is_private_ipv4_host(host):
        return None
    return (
        f"WebDAV URL 未指定端口（{base_url}）。请在连接器填写「WebDAV 端口」"
        f"（铁威马请在控制面板查看通讯端口），或把端口写入 URL，例如 http://{host}:9653/"
    )


def resolve_nas_webdav_base_url(base_url: str, webdav_port: Any = None) -> str:
    """
    合并连接器 base_url 与独立 webdav_port。
    URL 已含端口时以 URL 为准；否则在 hostname 后附加 webdav_port。
    """
    base = str(base_url or "").strip().rstrip("/")
    if not base:
        return base
    if not base.startswith("http://") and not base.startswith("https://"):
        base = f"https://{base}"
    parsed = urlparse(base)
    if parsed.port is not None:
        return base
    if webdav_port in (None, "", 0, "0"):
        return base
    try:
        port = int(webdav_port)
    except (TypeError, ValueError) as exc:
        raise ValidationError("WebDAV 端口须为 1–65535 的整数") from exc
    if port < 1 or port > 65535:
        raise ValidationError("WebDAV 端口须为 1–65535 的整数")
    host = parsed.hostname or ""
    if not host:
        return base
    userinfo = ""
    if parsed.username:
        userinfo = parsed.username
        if parsed.password:
            userinfo += f":{parsed.password}"
        userinfo += "@"
    netloc = f"{userinfo}{host}:{port}"
    resolved = urlunparse(
        (parsed.scheme, netloc, parsed.path or "", parsed.params, parsed.query, parsed.fragment)
    )
    return resolved.rstrip("/")


def validate_nas_webdav_base_url_for_upload(base_url: str) -> None:
    hint = nas_webdav_base_url_port_hint(base_url)
    if hint:
        raise ValidationError(hint)


def validate_nas_webdav_config_for_upload(config: Dict[str, Any]) -> None:
    """试传/探针前校验：先合并 webdav_port 再检查内网 http 无端口。"""
    effective = resolve_nas_webdav_base_url(
        str(config.get("base_url") or ""),
        config.get("webdav_port"),
    )
    if not effective:
        raise ValidationError("NAS WebDAV 配置缺少 WebDAV URL（base_url）")
    validate_nas_webdav_base_url_for_upload(effective)


def _looks_like_non_file_bytes(body: bytes) -> bool:
    if not body:
        return False
    head = body.lstrip()[:256].lower()
    if head.startswith(b"<!doctype") or head.startswith(b"<html"):
        return True
    if b"<d:multistatus" in head or b"<multistatus" in head:
        return True
    if head.startswith(b"<?xml") and b"multistatus" in head:
        return True
    return False


def _put_response_error_snippet(resp: httpx.Response) -> Optional[str]:
    # 铁威马等：PUT 成功仍返回 HTML「201 Created」说明页，不能当错误页
    if resp.status_code in (200, 201, 204):
        return None
    body = resp.content or b""
    if not body or len(body) > 8192:
        return None
    ct = (resp.headers.get("content-type") or "").lower()
    if "text/html" in ct or _looks_like_non_file_bytes(body):
        return body.decode("utf-8", errors="replace").strip()[:240]
    return None


def _format_upload_verify_failure(
    storage: "NasWebDavStorage",
    key: str,
    expected_len: int,
    head_len: Optional[int],
    got: Optional[bytes],
) -> str:
    href = storage.object_href(key)
    got_len = len(got) if got is not None else None
    parts = [
        f"试传后远端内容与本地不一致（key={key} 本地={expected_len} 远端 HEAD={head_len}",
    ]
    if got_len is not None:
        parts[0] += f" GET={got_len}"
    else:
        parts[0] += " GET 失败"
    parts[0] += "）。"
    parts.append(f"完整 URL：{href}")
    if storage.root_path:
        parts.append(
            f"请在 NAS 文件管理中进入 Root Path「{storage.root_path}」，查找文件夹 `_riveredge_trial`。"
        )
    else:
        parts.append("请在 WebDAV 根目录下查找文件夹 `_riveredge_trial`。")
    port_hint = nas_webdav_base_url_port_hint(storage.base_url)
    if port_hint:
        parts.append(port_hint)
    if got is not None and got != b"" and _looks_like_non_file_bytes(got):
        parts.append("GET 读回的是 HTML/XML 错误页而非所传文本，请修正 WebDAV URL 端口与路径后重试。")
    elif got is not None and len(got) < expected_len:
        preview = got[:96].decode("utf-8", errors="replace").replace("\n", " ")
        parts.append(f"GET 内容片段：{preview}")
    return " ".join(parts)


def build_nas_webdav_relative_key(root_path: str, object_key: str) -> str:
    """root_path + 业务 key → WebDAV 相对路径（无 scheme/host）。"""
    root = _normalize_root_path(root_path)
    key = str(object_key or "").lstrip("/")
    if root and key:
        return f"{root}/{key}"
    return root or key


def _http_error_message(exc: Exception, *, base_url: str) -> str:
    if isinstance(exc, httpx.ConnectError):
        return (
            f"服务器无法连接 NAS WebDAV（{base_url}）。"
            "请确认 WebDAV URL 对应用服务器可达，不要填仅本机浏览器能打开的地址。"
        )
    if isinstance(exc, httpx.TimeoutException):
        return f"访问 NAS WebDAV 超时（{base_url}）。请检查网络或稍后重试。"
    if isinstance(exc, (httpx.ReadError, httpx.WriteError, httpx.RemoteProtocolError)):
        return (
            f"访问 NAS WebDAV 连接中断（{base_url}）。"
            "请确认 NAS 未休眠、WebDAV 服务稳定，或在网络空闲时重试迁移。"
        )
    if isinstance(exc, httpx.HTTPStatusError):
        status = exc.response.status_code if exc.response is not None else "?"
        return f"NAS WebDAV 返回 HTTP {status}（{base_url}）"
    text = str(exc).strip() or exc.__class__.__name__
    lowered = text.lower()
    if "certificate" in lowered or "ssl" in lowered or "tls" in lowered:
        return (
            f"NAS WebDAV HTTPS 证书校验失败（{base_url}）。"
            "铁威马等自签证书请在连接器中关闭「校验证书」，保存后再试。"
        )
    return f"访问 NAS WebDAV 失败（{base_url}）：{text[:240]}"


class NasWebDavStorage(FileStorageBackend):
    backend_name = "nas_webdav"

    def __init__(self, config: Dict[str, Any], connection_uuid: Optional[str] = None):
        self.config = config
        self.connection_uuid = connection_uuid
        base_raw = str(config.get("base_url") or "").strip()
        if not base_raw:
            raise ValidationError("NAS WebDAV 配置缺少 WebDAV URL（base_url）")
        self.base_url = resolve_nas_webdav_base_url(base_raw, config.get("webdav_port"))
        self.root_path = _normalize_root_path(config.get("root_path"))
        username = str(config.get("username") or "").strip()
        password = str(config.get("password") or "")
        if not username:
            raise ValidationError("NAS WebDAV 配置缺少用户名")
        if not password or password == "****":
            raise ValidationError("NAS WebDAV 配置缺少密码")
        self._auth = httpx.BasicAuth(username, password)
        # 铁威马等常见自签证书：默认不校验，避免上传直接 500；需要强制校验时可显式打开。
        self.verify_ssl = _coerce_verify_ssl(config.get("verify_ssl"))

    def object_href(self, key: str) -> str:
        relative = build_nas_webdav_relative_key(self.root_path, key)
        encoded = _encode_path_segments(relative) if relative else ""
        if encoded:
            return f"{self.base_url}/{encoded}"
        return f"{self.base_url}/"

    @asynccontextmanager
    async def _client(self) -> AsyncIterator[httpx.AsyncClient]:
        async with httpx.AsyncClient(
            timeout=_NAS_WEBDAV_TIMEOUT,
            follow_redirects=True,
            verify=self.verify_ssl,
        ) as client:
            yield client

    def _request_kwargs(self) -> Dict[str, Any]:
        return {"auth": self._auth, "timeout": _NAS_WEBDAV_TIMEOUT}

    async def _request(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        last_exc: Optional[Exception] = None
        for attempt in range(_NAS_WEBDAV_MAX_ATTEMPTS):
            try:
                async with self._client() as client:
                    return await client.request(
                        method, url, **kwargs, **self._request_kwargs()
                    )
            except ValidationError:
                raise
            except _NAS_WEBDAV_RETRYABLE as exc:
                last_exc = exc
                if attempt + 1 < _NAS_WEBDAV_MAX_ATTEMPTS:
                    await asyncio.sleep(float(attempt + 1))
                    continue
                raise ValidationError(_http_error_message(exc, base_url=self.base_url)) from exc
            except Exception as exc:
                raise ValidationError(_http_error_message(exc, base_url=self.base_url)) from exc
        if last_exc is not None:
            raise ValidationError(_http_error_message(last_exc, base_url=self.base_url)) from last_exc
        raise ValidationError(f"访问 NAS WebDAV 失败（{self.base_url}）")

    async def _request_on_client(
        self,
        client: httpx.AsyncClient,
        method: str,
        url: str,
        **kwargs: Any,
    ) -> httpx.Response:
        """同一 TCP 连接上连续请求，减轻部分 NAS 对频繁短连接上传的 ReadError。"""
        last_exc: Optional[Exception] = None
        for attempt in range(_NAS_WEBDAV_MAX_ATTEMPTS):
            try:
                return await client.request(method, url, **kwargs, **self._request_kwargs())
            except _NAS_WEBDAV_RETRYABLE as exc:
                last_exc = exc
                if attempt + 1 < _NAS_WEBDAV_MAX_ATTEMPTS:
                    await asyncio.sleep(float(attempt + 1))
                    continue
                raise ValidationError(_http_error_message(exc, base_url=self.base_url)) from exc
            except Exception as exc:
                raise ValidationError(_http_error_message(exc, base_url=self.base_url)) from exc
        if last_exc is not None:
            raise ValidationError(_http_error_message(last_exc, base_url=self.base_url)) from last_exc
        raise ValidationError(f"访问 NAS WebDAV 失败（{self.base_url}）")

    async def _webdav_list_root_collections(self) -> List[str]:
        url = self.base_url.rstrip("/") + "/"
        resp = await self._request(
            "PROPFIND",
            url,
            headers={"Depth": "1", "Content-Type": "application/xml; charset=utf-8"},
            content=_PROPFIND_LIST_BODY,
        )
        if resp.status_code not in (200, 207):
            return []
        return _parse_propfind_collection_names(resp.text or "")

    async def _dav_collection_accessible(self, href: str) -> bool:
        url = href if href.endswith("/") else f"{href.rstrip('/')}/"
        resp = await self._request(
            "PROPFIND",
            url,
            headers={"Depth": "0", "Content-Type": "application/xml; charset=utf-8"},
            content=_PROPFIND_LIST_BODY,
        )
        return resp.status_code in (200, 207)

    async def _dav_collection_accessible_on_client(
        self,
        client: httpx.AsyncClient,
        href: str,
    ) -> bool:
        url = href if href.endswith("/") else f"{href.rstrip('/')}/"
        resp = await self._request_on_client(
            client,
            "PROPFIND",
            url,
            headers={"Depth": "0", "Content-Type": "application/xml; charset=utf-8"},
            content=_PROPFIND_LIST_BODY,
        )
        return resp.status_code in (200, 207)

    async def _root_path_hint_suffix(self) -> str:
        names = await self._webdav_list_root_collections()
        if not names:
            return ""
        hint = f" WebDAV 根下可见目录：{', '.join(names)}。"
        fix = _suggest_root_path_case_fix(self.root_path, names)
        if fix:
            hint += f" 建议将 Root Path 改为 /{fix}。"
        return hint

    async def ensure_root_path_accessible(self) -> None:
        """
        Root Path 可读判定：铁威马等先列 WebDAV 根（Depth:1），共享名在列表即放行 PUT；
        再尝试子目录 PROPFIND Depth:0。
        """
        root_norm = _normalize_root_path(self.root_path)
        if not root_norm:
            return
        href = self.object_href("")
        root_url = href if href.endswith("/") else f"{href.rstrip('/')}/"
        names = await self._webdav_list_root_collections()
        if _root_path_listed_at_webdav_root(self.root_path, names):
            return
        if _root_path_tail_listed_at_webdav_root(root_url, names):
            return
        if await self._dav_collection_accessible(root_url):
            return
        msg = f"无法访问 NAS WebDAV Root Path（{root_url}）。请核对共享名大小写与账号 WebDAV 读写权限。"
        if names:
            msg += f" WebDAV 根下可见目录：{', '.join(names)}。"
        fix = _suggest_root_path_case_fix(self.root_path, names)
        if fix:
            msg += f" 建议将 Root Path 改为 /{fix}。"
        raise ValidationError(msg)

    async def _format_put_failure(self, resp: httpx.Response, href: str) -> str:
        snippet = (resp.text or "")[:120]
        msg = f"WebDAV 上传失败 HTTP {resp.status_code}（{href}）{snippet}"
        if resp.status_code == 403:
            msg += f" {_TERRAMASTER_WEBDAV_PUT_FORBIDDEN_HINT}"
        elif resp.status_code in (404, 409):
            msg += " 请核对 Root Path 大小写与 WebDAV 端口。"
        if resp.status_code in (403, 404, 409):
            msg += await self._root_path_hint_suffix()
        return msg

    async def _ensure_mkcol_directory_on_client(
        self,
        client: httpx.AsyncClient,
        dir_key: str,
    ) -> None:
        """Root Path 内单级目录：已存在则跳过，否则 MKCOL 并校验。"""
        dir_href = self.object_href(dir_key)
        dir_url = dir_href if dir_href.endswith("/") else f"{dir_href}/"
        if await self._dav_collection_accessible_on_client(client, dir_url):
            return
        resp = await self._request_on_client(client, "MKCOL", dir_url)
        if resp.status_code not in _MKCOL_COLLECTION_OK:
            resp_alt = await self._request_on_client(client, "MKCOL", dir_href.rstrip("/"))
            if resp_alt.status_code in _MKCOL_COLLECTION_OK:
                resp = resp_alt
        if resp.status_code not in _MKCOL_COLLECTION_OK:
            if await self._dav_collection_accessible_on_client(client, dir_url):
                return
            snippet = (resp.text or "")[:160]
            raise ValidationError(
                f"WebDAV 创建目录失败 HTTP {resp.status_code}（{dir_url}）。"
                "铁威马等 NAS 常禁止 WebDAV MKCOL（与文件管理 SMB 读写不是同一开关）。"
                "当前版本对 NAS 附件使用扁平对象名、直接 PUT 进 Root Path，不应再 MKCOL；"
                "若仍出现本提示请检查对象 key 是否仍含多级路径。"
                f"{snippet}"
            )

    async def _ensure_parent_dir_collections(
        self,
        client: httpx.AsyncClient,
        key: str,
    ) -> None:
        """业务 key 各级父目录在 Root Path 内逐级 MKCOL（不对 WebDAV 根共享名 MKCOL）。"""
        for dir_key in iter_object_key_parent_dir_keys(key):
            await self._ensure_mkcol_directory_on_client(client, dir_key)

    async def put(self, key: str, data: bytes, content_type: Optional[str] = None) -> None:
        await self.ensure_root_path_accessible()
        href = self.object_href(key)
        headers: Dict[str, str] = {}
        ct = (content_type or "").strip()
        if ct:
            headers["Content-Type"] = ct
        async with self._client() as client:
            await self._ensure_parent_dir_collections(client, key)
            resp = await self._request_on_client(
                client,
                "PUT",
                href,
                content=data,
                headers=headers or None,
            )
        if resp.status_code not in (200, 201, 204):
            raise ValidationError(await self._format_put_failure(resp, href))
        put_err = _put_response_error_snippet(resp)
        if put_err:
            raise ValidationError(
                f"WebDAV PUT 未真正写入文件（{href}），响应体疑似错误页：{put_err}"
            )

    async def put_file(self, key: str, local_path: str, content_type: Optional[str] = None) -> None:
        if not os.path.isfile(local_path):
            raise ValidationError(f"本地文件不存在: {local_path}")
        await self.ensure_root_path_accessible()
        href = self.object_href(key)
        headers: Dict[str, str] = {}
        ct = (content_type or "").strip()
        if ct:
            headers["Content-Type"] = ct
        with open(local_path, "rb") as fh:
            body = fh.read()
        async with self._client() as client:
            await self._ensure_parent_dir_collections(client, key)
            resp = await self._request_on_client(
                client,
                "PUT",
                href,
                content=body,
                headers=headers or None,
            )
        if resp.status_code not in (200, 201, 204):
            raise ValidationError(await self._format_put_failure(resp, href))
        put_err = _put_response_error_snippet(resp)
        if put_err:
            raise ValidationError(
                f"WebDAV PUT 未真正写入文件（{href}），响应体疑似错误页：{put_err}"
            )

    async def get(self, key: str) -> bytes:
        href = self.object_href(key)
        resp = await self._request("GET", href)
        if resp.status_code == 404:
            raise NotFoundError("文件")
        if resp.status_code >= 400:
            raise ValidationError(
                f"WebDAV 下载失败 HTTP {resp.status_code}（{href}）{(resp.text or '')[:200]}"
            )
        return resp.content

    async def delete(self, key: str) -> bool:
        href = self.object_href(key)
        try:
            resp = await self._request("DELETE", href)
        except ValidationError:
            return False
        if resp.status_code in (200, 204, 404):
            return True
        return False

    async def _propfind_content_length(self, href: str) -> Optional[int]:
        resp = await self._request(
            "PROPFIND",
            href,
            headers={"Depth": "0", "Content-Type": "application/xml; charset=utf-8"},
            content=_PROPFIND_BODY,
        )
        if resp.status_code == 404:
            return None
        if resp.status_code >= 400:
            return None
        return _parse_dav_getcontentlength(resp.text or "")

    async def _length_via_range_get(self, href: str) -> Optional[int]:
        resp = await self._request("GET", href, headers={"Range": "bytes=0-0"})
        if resp.status_code == 404:
            return None
        if resp.status_code >= 400 and resp.status_code not in (200, 206):
            raise ValidationError(
                f"WebDAV 读取失败 HTTP {resp.status_code}（{href}）{(resp.text or '')[:200]}"
            )
        total = _parse_content_range_total(resp.headers.get("Content-Range") or "")
        if total is not None:
            return total
        raw = resp.headers.get("Content-Length")
        if raw is not None:
            try:
                return int(raw)
            except ValueError:
                pass
        if resp.status_code == 200 and resp.content is not None:
            return len(resp.content)
        return None

    async def head_content_length(self, key: str) -> Optional[int]:
        href = self.object_href(key)
        resp = await self._request("HEAD", href)
        if resp.status_code == 404:
            return None
        if resp.status_code in (405, 501):
            dav_len = await self._propfind_content_length(href)
            if dav_len is not None:
                return dav_len
            return await self._length_via_range_get(href)
        if resp.status_code >= 400:
            raise ValidationError(
                f"WebDAV HEAD 失败 HTTP {resp.status_code}（{href}）{(resp.text or '')[:200]}"
            )
        raw = resp.headers.get("Content-Length")
        if raw is not None:
            try:
                return int(raw)
            except ValueError:
                pass
        dav_len = await self._propfind_content_length(href)
        if dav_len is not None:
            return dav_len
        return await self._length_via_range_get(href)

    async def exists(self, key: str) -> bool:
        return (await self.head_content_length(key)) is not None

    async def verify_uploaded_bytes(self, key: str, expected: bytes) -> int:
        """
        上传后校验字节数。铁威马等 NAS 的 HEAD/PROPFIND 常误报 Content-Length，以 GET 全文比对为准。
        """
        expected_len = len(expected)
        head_len = await self.head_content_length(key)
        if head_len == expected_len:
            return expected_len
        try:
            got = await self.get(key)
        except (NotFoundError, ValidationError):
            got = None
        if got is not None and got == expected:
            return expected_len
        if head_len is None:
            raise ValidationError(
                f"试传写入后无法读回对象（{self.object_href(key)}）。请核对 Root Path 与读权限。"
            )
        raise ValidationError(
            _format_upload_verify_failure(self, key, expected_len, head_len, got)
        )

    async def verify_uploaded_file_from_disk(self, key: str, local_path: str) -> int:
        """迁移上传：HEAD 与本地不一致时，对小文件做 GET 全文比对。"""
        local_size = os.path.getsize(local_path)
        head_len = await self.head_content_length(key)
        if head_len == local_size:
            return local_size
        _GET_VERIFY_MAX_BYTES = 512 * 1024
        if local_size > _GET_VERIFY_MAX_BYTES:
            raise ValidationError(
                f"上传后对象大小不一致（key={key} 本地={local_size} 远端 HEAD={head_len}）。"
                "大文件无法在 HEAD 误报时自动 GET 校验，请检查 NAS WebDAV 或分片上传能力。"
            )
        with open(local_path, "rb") as fh:
            expected = fh.read()
        try:
            got = await self.get(key)
        except (NotFoundError, ValidationError):
            got = None
        if got is not None and got == expected:
            return local_size
        if head_len is None:
            raise ValidationError(f"上传后对象不存在（key={key}）")
        raise ValidationError(
            f"上传后对象大小不一致（key={key} 本地={local_size} 远端 HEAD={head_len}），未删除本地文件"
        )


async def trial_upload_nas_webdav_storage(
    config: Dict[str, Any],
    *,
    tenant_id: int,
    filename: str,
    body: bytes,
    content_type: Optional[str] = None,
) -> Dict[str, Any]:
    """
    将用户自选小文件写入 NAS（不落业务库），用于连接器配置页试传。
    上传后校验远端字节数，文件保留在 NAS 供管理员核对。
    """
    if not body:
        raise ValidationError("试传文件为空")
    if len(body) > _NAS_WEBDAV_TRIAL_UPLOAD_MAX_BYTES:
        raise ValidationError("试传文件不得超过 20MB")
    validate_nas_webdav_config_for_upload(config)
    key = build_nas_webdav_trial_upload_key(tenant_id, filename)
    storage = NasWebDavStorage(config)
    ct = (content_type or "").strip() or "application/octet-stream"
    await storage.put(key, body, content_type=ct)
    remote_size = await storage.verify_uploaded_bytes(key, body)
    href = storage.object_href(key)
    return {
        "message": f"试传成功，文件已保留在 NAS（{href}）",
        "object_key": key,
        "remote_url": href,
        "bytes": len(body),
        "remote_bytes": remote_size,
    }


async def probe_nas_webdav_storage(
    config: Dict[str, Any],
    *,
    write_probe: bool = True,
) -> Dict[str, Any]:
    """
    连接测试：PROPFIND root + 可选写探针（与文件迁移前置探测一致）。
    """
    validate_nas_webdav_config_for_upload(config)
    storage = NasWebDavStorage(config)
    root_href = storage.object_href("")
    propfind_url = root_href if root_href.endswith("/") else f"{root_href.rstrip('/')}/"
    resp = await storage._request(
        "PROPFIND",
        propfind_url,
        headers={"Depth": "0"},
    )
    if resp.status_code >= 400 and resp.status_code not in (404,):
        opt = await storage._request("OPTIONS", storage.base_url)
        if opt.status_code >= 400:
            raise ValueError(
                f"无法访问 WebDAV（PROPFIND HTTP {resp.status_code}，OPTIONS HTTP {opt.status_code}）"
            )
    if not write_probe:
        return {"message": "WebDAV 连接成功（只读探测）"}
    await storage.ensure_root_path_accessible()
    probe_key = _NAS_WEBDAV_WRITE_PROBE_KEY
    body = b"riveredge-nas-webdav-probe"
    await storage.put(probe_key, body, content_type="text/plain")
    try:
        await storage.verify_uploaded_bytes(probe_key, body)
    except ValidationError as exc:
        probe_href = storage.object_href(probe_key)
        raise ValueError(
            f"WebDAV 写探针失败：上传后内容与探针不一致（{probe_href}）。{exc}"
        ) from exc
    await storage.delete(probe_key)
    return {"message": "WebDAV 连接成功（读写探针通过）"}
