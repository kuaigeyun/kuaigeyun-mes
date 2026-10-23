#!/usr/bin/env python3
"""Fail when host code still imports migrated finance ORM from kuaicaiwu.models."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"

PATTERN = re.compile(
    r"apps\.kuaicaiwu\.models\.(payable|receivable|payment|receipt|invoice|"
    r"purchase_invoice|bank_account|settlement|partner_statement)\b"
)

ALLOW_UNDER = SRC / "apps" / "kuaicaiwu"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fail-on", choices=("high", "medium", "low"), default="high")
    args = parser.parse_args()
    if args.fail_on != "high":
        print("only --fail-on high is supported", file=sys.stderr)
        return 2

    hits: list[str] = []
    for path in SRC.rglob("*.py"):
        if ALLOW_UNDER in path.parents:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except OSError:
            continue
        for i, line in enumerate(text.splitlines(), 1):
            if PATTERN.search(line):
                hits.append(f"{path.relative_to(ROOT)}:{i}:{line.strip()[:120]}")

    if hits:
        print("Migrated finance ORM must use apps.kuaizhizao.finance.models.*:\n")
        print("\n".join(hits))
        return 1
    print("scan_finance_host_orm_imports: ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
