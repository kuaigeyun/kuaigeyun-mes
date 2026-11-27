#!/usr/bin/env python3
"""Fail when paths that .gitignore excludes are still in the Git index (主仓瘦身/契约)."""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# 与 .gitignore 对齐：不得出现在主仓索引（显式清单，避免误扫 core/api/scripts）
DOCS_TRACKED_EXACT = frozenset(
    {
        "docs/media/kuaige.png",
        "docs/media/wechat.png",
    }
)

FORBIDDEN_PREFIXES = (
    "aoci.txt",
    "aoci.meta.txt",
    "aoci.code.txt",
    ".aoci/",
    ".cursor/",
    "AGENTS.md",
    ".gitattributes",
    "riveredge-frontend/dist/",
    "riveredge-backend/src/apps/kuaicaiwu/",
    "riveredge-backend/src/apps/kuaiconnect/",
    "riveredge-backend/src/apps/kuaivision/",
    "riveredge-frontend/src/apps/kuaicaiwu/",
    "riveredge-frontend/src/apps/kuaiconnect/",
    "riveredge-frontend/src/apps/kuaivision/",
    "riveredge-backend/src/apps/kuaizhizao/finance/api/gl.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/gl/",
    "riveredge-backend/src/core/scripts/",
    "riveredge-backend/src/apps/kuaizhizao/scripts/",
    "riveredge-backend/src/apps/master_data/scripts/",
    ".custom/",
    ".gen/",
)


def _docs_track_forbidden(path: str) -> bool:
    if not path.startswith("docs/"):
        return False
    return path not in DOCS_TRACKED_EXACT

FORBIDDEN_EXACT = frozenset(
    {
        "fast-deploy/config/deploy.env",
        "fast-deploy/config/workbuddy-mcp.env",
        "fast-deploy/config/boot-service.env",
        "fast-deploy/config/caddy-extra-proxies.list",
    }
)

def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fail-on", choices=("high", "medium", "low"), default="high")
    args = parser.parse_args()
    if args.fail_on != "high":
        print("only --fail-on high is supported", file=sys.stderr)
        return 2

    out = subprocess.run(
        ["git", "ls-files", "-z"],
        cwd=ROOT,
        capture_output=True,
        check=True,
    )
    tracked = [p.decode("utf-8") for p in out.stdout.split(b"\0") if p]
    hits: list[str] = []
    for path in tracked:
        norm = path.replace("\\", "/")
        if norm in FORBIDDEN_EXACT:
            hits.append(norm)
            continue
        if _docs_track_forbidden(norm):
            hits.append(norm)
            continue
        for prefix in FORBIDDEN_PREFIXES:
            if norm == prefix or norm.startswith(prefix):
                hits.append(norm)
                break

    if hits:
        print("Tracked paths must not be in main repo (see .gitignore / aoci-git-commit):\n")
        print("\n".join(f"  {h}" for h in sorted(hits)))
        return 1
    print("scan_tracked_gitignore_drift: ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
