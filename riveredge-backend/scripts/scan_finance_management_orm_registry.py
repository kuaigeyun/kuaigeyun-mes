#!/usr/bin/env python3
"""宿主财务管理 ORM 注册契约：业务代码 import 的模型须在 FINANCE_MANAGEMENT_ORM_MODEL_MODULES。"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
MGMT_FILE = SRC / "apps" / "kuaizhizao" / "finance" / "orm_models_finance_management.py"

IMPORT_RE = re.compile(
    r"from apps\.kuaizhizao\.finance\.models\.(\w+)"
    r"|import apps\.kuaizhizao\.finance\.models\.(\w+)"
)
MODULE_RE = re.compile(r'"apps\.kuaizhizao\.finance\.models\.([^"]+)"')

# 总账/成本/税/固定资产：允许未进宿主 MANAGEMENT 清单（由 Pro ORM 注册）
EXCLUDE_PATH_PARTS = (
    "/finance/services/gl/",
    "/finance/services/tax/",
    "/finance/services/fa_",
    "/finance/api/gl",
    "/finance/api/tax",
    "/finance/api/cost/",
)
EXCLUDE_FILENAMES = frozenset(
    {
        "posting_service.py",
        "voucher_template_service.py",
        "voucher_export_service.py",
        "voucher_service.py",
        # inventory_cost_service：成品入库等宿主写路径会调用，模型须进 MANAGEMENT 清单
        "management_report_service.py",
        "standard_cost_service.py",
        "cost_service.py",
    }
)


def _load_registered_modules() -> set[str]:
    text = MGMT_FILE.read_text(encoding="utf-8")
    return set(MODULE_RE.findall(text))


def _scan_management_imports() -> dict[str, set[str]]:
    hits: dict[str, set[str]] = {}
    for py in SRC.rglob("*.py"):
        if "apps/kuaicaiwu" in py.as_posix():
            continue
        rel = py.relative_to(SRC).as_posix()
        if any(part in rel for part in EXCLUDE_PATH_PARTS):
            continue
        if py.name in EXCLUDE_FILENAMES:
            continue
        try:
            text = py.read_text(encoding="utf-8")
        except OSError:
            continue
        for a, b in IMPORT_RE.findall(text):
            mod = a or b
            if not mod:
                continue
            hits.setdefault(mod, set()).add(rel)
    return hits


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fail-on", choices=("high", "medium", "low"), default="high")
    args = parser.parse_args()
    if args.fail_on != "high":
        print("only --fail-on high is supported", file=sys.stderr)
        return 2

    registered = _load_registered_modules()
    imports = _scan_management_imports()
    missing: list[str] = []
    for mod in sorted(imports):
        if mod in registered:
            continue
        sample = sorted(imports[mod])[0]
        missing.append(f"  models.{mod} used in {sample} (+{len(imports[mod]) - 1} files)")

    if missing:
        print(
            "Finance management code imports ORM modules not listed in "
            "FINANCE_MANAGEMENT_ORM_MODEL_MODULES:\n"
        )
        print("\n".join(missing))
        print(
            "\nFix: append apps.kuaizhizao.finance.models.<name> to "
            "orm_models_finance_management.py (not finance/orm_models.py alone)."
        )
        return 1

    print("scan_finance_management_orm_registry: ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
