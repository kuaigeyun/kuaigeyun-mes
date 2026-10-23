#!/usr/bin/env python3
"""Fail when paths that .gitignore excludes are still in the Git index (主仓瘦身/契约)."""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# 与 .gitignore 对齐：不得出现在主仓索引（显式清单，避免误扫 core/api/scripts）
FORBIDDEN_PREFIXES = (
    "aoci.txt",
    "aoci.meta.txt",
    "aoci.code.txt",
    ".aoci/baseline.json",
    ".aoci/config.json",
    ".aoci/curation.json",
    ".aoci/database-baseline.json",
    "riveredge-frontend/dist/",
    "riveredge-backend/src/apps/kuaicaiwu/",
    "riveredge-frontend/src/apps/kuaicaiwu/",
    "riveredge-backend/src/core/scripts/",
    "riveredge-backend/src/apps/kuaizhizao/scripts/",
    "riveredge-backend/src/apps/master_data/scripts/",
    "docs/optimize/",
    "docs/feedback/",
    ".custom/",
    ".gen/",
)

FORBIDDEN_EXACT = frozenset(
    {
        "fast-deploy/config/deploy.env",
        "fast-deploy/config/workbuddy-mcp.env",
        "fast-deploy/config/boot-service.env",
        "fast-deploy/config/caddy-extra-proxies.list",
    }
)

ALLOW_TRACKED_UNDER_AOCI = frozenset({".aoci/.gitignore"})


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
        if norm in ALLOW_TRACKED_UNDER_AOCI:
            continue
        if norm in FORBIDDEN_EXACT:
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
