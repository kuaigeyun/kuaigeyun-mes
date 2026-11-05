#!/usr/bin/env python3
"""HEAD-check Caddy release URLs before changing deploy mirror lists."""
from __future__ import annotations

import os
import sys
import urllib.error
import urllib.request

DEFAULT_VERSION = "2.11.7"

# Keep in sync with Get-GhProxyUrls / github_release_download_urls (mirror=1 order)
GH_PROXIES_MIRROR = (
    "https://ghproxy.net/",
    "https://gh-proxy.com/",
    "https://gh.llkk.cc/",
    "https://ghfast.top/",
    "https://hub.gitmirror.com/",
)


def head_ok(url: str, timeout: float = 45.0) -> tuple[bool, str]:
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "riveredge-fast-deploy"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if 200 <= resp.status < 300:
                return True, f"HTTP {resp.status}"
            return False, f"HTTP {resp.status}"
    except urllib.error.HTTPError as e:
        return False, f"HTTP {e.code}"
    except OSError as e:
        return False, str(e)


def main() -> int:
    ver = os.environ.get("CADDY_BINARY_VERSION", DEFAULT_VERSION).strip()
    assets = (
        f"caddy_{ver}_windows_amd64.zip",
        f"caddy_{ver}_linux_amd64.tar.gz",
    )
    failed = 0
    for asset in assets:
        direct = f"https://github.com/caddyserver/caddy/releases/download/v{ver}/{asset}"
        print(f"== {asset} ==")
        for prefix in GH_PROXIES_MIRROR:
            url = f"{prefix}{direct}"
            ok, detail = head_ok(url)
            mark = "OK" if ok else "FAIL"
            print(f"  {mark} {detail}  {url}")
            if not ok:
                failed += 1
        ok, detail = head_ok(direct)
        mark = "OK" if ok else "FAIL"
        print(f"  {mark} {detail}  {direct}")
        if not ok:
            failed += 1
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
