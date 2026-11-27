#!/usr/bin/env python3
"""Fail when轻财务 Pro 段仍出现在主仓 Git 索引（finance 宿主只跟踪业财）。"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

FORBIDDEN_PREFIXES = (
    "riveredge-backend/src/apps/kuaiconnect/",
    "riveredge-backend/src/apps/kuaivision/",
    "riveredge-frontend/src/apps/kuaiconnect/",
    "riveredge-frontend/src/apps/kuaivision/",
    "riveredge-backend/src/apps/kuaizhizao/finance/manifest.json",
    "riveredge-backend/src/apps/kuaizhizao/finance/orm_models_gl.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/api/gl.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/api/router.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/api/tax.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/api/fixed_assets.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/api/management_report.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/api/cost/",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/gl/",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/tax/",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/fa_asset_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/fa_category_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/fa_change_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/fa_core.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/fa_depreciation_methods.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/fa_depreciation_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/fa_asset_import_template.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/posting_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/voucher_code_utils.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/voucher_export_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/voucher_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/voucher_template_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/period_close_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/management_report_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/cost_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/standard_cost_service.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/services/cost_list_core.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/account_balance.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/accounting_period.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/chart_of_account.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/cost_rule.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/fixed_asset.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/gl_accrual_item.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/gl_book_settings.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/gl_cash_flow_item.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/gl_cheque.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/gl_project.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/gl_transfer_template.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/standard_cost.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/tax_period_record.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/voucher.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/voucher_line.py",
    "riveredge-backend/src/apps/kuaizhizao/finance/models/voucher_summary.py",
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
        for prefix in FORBIDDEN_PREFIXES:
            if norm == prefix or norm.startswith(prefix):
                hits.append(norm)
                break

    if hits:
        print("轻财务 Pro / 专业应用源码不得跟踪在主仓:\n")
        print("\n".join(f"  {h}" for h in sorted(hits)))
        return 1
    print("scan_finance_host_pro_tracked: ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())