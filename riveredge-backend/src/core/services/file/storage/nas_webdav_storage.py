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
from urllib.parse import quote

import httpx

from core.services.file.storage.base import FileStorageBackend
from core.utils.timezone_utils import resolve_business_datetime
from infra.exceptions.exceptions import NotFoundError, ValidationError

_NAS_WEBDAV_TRIAL_UPLOAD_MAX_BYTES = 20 * 1024 * 1024

# 写探针路径须与业务上传一致（多级 MKCOL + PUT），避免「浅层探针通过、深路径上传失败」
_NAS_WEBDAV_WRITE_PROBE_KEY = "_riveredge_probe/1/2026/11/writable.txt"


def build_storage_migrate_preflight_key(tenant_id: int) -> str:
    """
    历史文件迁移首批写探针相对 key（不含站点 key_prefix）。

    目录深度与连接测试探针、业务附件路径（租户/年/月）对齐，避免浅路径探针通过而迁移 MKCOL 失败。
    """
    tid = int(tenant_id)
    return f"_riveredge_migrate_probe/{tid}/2026/11/writable.txt"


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


def build_nas_webdav_trial_upload_key(tenant_id: int, original_filename: str) -> str:
    """应用连接器试传：与业务附件相同多级目录，写在 Root Path 下 _riveredge_trial 前缀。"""
    safe_name = Path(str(original_filename or "").strip()).name
    if not safe_name or safe_name in (".", ".."):
        raise ValidationError("试传文件名无效")
    now = resolve_business_datetime()
    stamp = now.strftime("%Y%m%d%H%M%S")
    year = now.strftime("%Y")
    month = now.strftime("%m")
    tid = int(tenant_id)
    return f"_riveredge_trial/{tid}/{year}/{month}/{stamp}_{safe_name}"


def _normalize_root_path(root_path: Any) -> str:
    text = str(root_path or "").strip().replace("\\", "/")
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
_DAV_CONTENT_LENGTH_RE = re.compile(
    r"<(?:[Dd]:)?getcontentlength[^>]*>\s*(\d+)\s*</(?:[Dd]:)?getcontentlength>",
    re.IGNORECASE,
)

# 迁移单文件含 MKCOL + PUT + 存在校验，内网 NAS 也可能超过 60s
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
        base = str(config.get("base_url") or "").strip().rstrip("/")
        if not base:
            raise ValidationError("NAS WebDAV 配置缺少 WebDAV URL（base_url）")
        if not base.startswith("http://") and not base.startswith("https://"):
            base = f"https://{base}"
        self.base_url = base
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
        """同一 TCP 连接上连续 MKCOL/PUT，减轻部分 NAS 对频繁短连接上传的 ReadError。"""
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

    async def _ensure_parent_collections(
        self,
        object_key: str,
        *,
        client: httpx.AsyncClient,
    ) -> None:
        """按未编码路径段递归 MKCOL，避免对已编码路径再次 quote。"""
        relative = build_nas_webdav_relative_key(self.root_path, object_key)
        parts = _raw_path_segments(relative)
        if len(parts) <= 1:
            return
        dir_parts = parts[:-1]
        base = self.base_url.rstrip("/") + "/"
        built: List[str] = []
        for part in dir_parts:
            built.append(part)
            coll_href = base + "/".join(quote(p, safe="") for p in built) + "/"
            resp = await self._request_on_client(client, "MKCOL", coll_href)
            if resp.status_code in (201, 405, 301, 302, 307, 308, 409):
                continue
            if resp.status_code >= 400:
                body = (resp.text or "")[:200]
                raise ValidationError(
                    f"WebDAV 创建目录失败 HTTP {resp.status_code}（{coll_href}）{body}"
                )

    async def put(self, key: str, data: bytes, content_type: Optional[str] = None) -> None:
        href = self.object_href(key)
        headers: Dict[str, str] = {}
        ct = (content_type or "").strip()
        if ct:
            headers["Content-Type"] = ct
        async with self._client() as client:
            await self._ensure_parent_collections(key, client=client)
            resp = await self._request_on_client(
                client,
                "PUT",
                href,
                content=data,
                headers=headers or None,
            )
        if resp.status_code not in (200, 201, 204):
            raise ValidationError(
                f"WebDAV 上传失败 HTTP {resp.status_code}（{href}）{(resp.text or '')[:200]}"
            )

    async def put_file(self, key: str, local_path: str, content_type: Optional[str] = None) -> None:
        if not os.path.isfile(local_path):
            raise ValidationError(f"本地文件不存在: {local_path}")
        href = self.object_href(key)
        headers: Dict[str, str] = {}
        ct = (content_type or "").strip()
        if ct:
            headers["Content-Type"] = ct
        with open(local_path, "rb") as fh:
            body = fh.read()
        async with self._client() as client:
            await self._ensure_parent_collections(key, client=client)
            resp = await self._request_on_client(
                client,
                "PUT",
                href,
                content=body,
                headers=headers or None,
            )
        if resp.status_code not in (200, 201, 204):
            raise ValidationError(
                f"WebDAV 上传失败 HTTP {resp.status_code}（{href}）{(resp.text or '')[:200]}"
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
            f"试传后远端大小不一致（本地={expected_len} 远端 HEAD={head_len} key={key}）。"
            "若 NAS 上文件内容完整，多为 WebDAV 元数据误报，已尝试 GET 校验仍不匹配。"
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
    probe_key = _NAS_WEBDAV_WRITE_PROBE_KEY
    body = b"riveredge-nas-webdav-probe"
    await storage.put(probe_key, body, content_type="text/plain")
    if not await storage.exists(probe_key):
        probe_href = storage.object_href(probe_key)
        raise ValueError(
            "WebDAV 写探针失败：上传后无法 HEAD 读回"
            f"（{probe_href}）。请核对 WebDAV URL、Root Path 与账号对该目录的读写权限。"
        )
    await storage.delete(probe_key)
    return {"message": "WebDAV 连接成功（读写探针通过）"}
