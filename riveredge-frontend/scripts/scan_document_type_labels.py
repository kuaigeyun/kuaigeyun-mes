#!/usr/bin/env python3
"""
扫描后端登记的单据类型是否都有「单据跟踪」面板用的中文名。

关联单据 / 全链路节点上的类型行取的是 `components.documentTrackingPanel.docType.<类型>`，
缺键时界面直接露出英文类型名（如 payment_application）。
类型清单以后端为准：关联登记表 DocumentRelationService.DOCUMENT_TYPES 与
单据跟踪中文名表 DOCUMENT_TYPE_LABEL_ZH，两处任一出现就算一类。

用法:
  python scripts/scan_document_type_labels.py
  python scripts/scan_document_type_labels.py --json
  python scripts/scan_document_type_labels.py --fail-on high

分级:
  high — zh-CN 缺键（节点类型行必坏）
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
BACKEND_SRC = REPO / "riveredge-backend" / "src"
RELATION_SERVICE = BACKEND_SRC / "apps" / "kuaizhizao" / "services" / "document_relation_service.py"
TRACKING_SERVICE = BACKEND_SRC / "core" / "services" / "document_tracking_service.py"
LOCALE = REPO / "riveredge-frontend" / "src" / "locales" / "zh-CN.ts"

PREFIX = "components.documentTrackingPanel.docType."
ENTRY_RE = re.compile(r"^\s*'([^']+)'\s*:", re.M)
# DOCUMENT_TYPES 里的条目："purchase_order": {"model": ...} / "demand": {\n
RELATION_TYPE_RE = re.compile(r'^\s{8}"([a-z_]+)":\s*\{', re.M)
LABEL_TYPE_RE = re.compile(r'^\s*"([a-z_]+)":\s*"[^"]+",?\s*$', re.M)


def backend_document_types() -> dict[str, list[str]]:
    """类型 → 登记出处（关联登记表 / 跟踪中文名表）。"""
    found: dict[str, list[str]] = {}

    def add(source: str, names: set[str]) -> None:
        for name in sorted(names):
            found.setdefault(name, []).append(source)

    relation_text = RELATION_SERVICE.read_text(encoding="utf-8")
    # 只看 DOCUMENT_TYPES 定义与结尾的 .update({...})，不把关联策略函数名当成类型
    types_block = relation_text.split("DOCUMENT_TYPES = {", 1)[1].split("\n    }\n", 1)[0]
    update_block = relation_text.split("DOCUMENT_TYPES.update(", 1)[1].split("\n    )\n", 1)[0]
    add("DocumentRelationService.DOCUMENT_TYPES", set(RELATION_TYPE_RE.findall(types_block)))
    add("DocumentRelationService.DOCUMENT_TYPES.update", set(RELATION_TYPE_RE.findall(update_block)))

    tracking_text = TRACKING_SERVICE.read_text(encoding="utf-8")
    label_block = tracking_text.split("DOCUMENT_TYPE_LABEL_ZH", 1)[1].split("\n}\n", 1)[0]
    add("DOCUMENT_TYPE_LABEL_ZH", set(LABEL_TYPE_RE.findall(label_block)))
    return found


def locale_doc_type_keys() -> set[str]:
    text = LOCALE.read_text(encoding="utf-8")
    return {key[len(PREFIX):] for key in ENTRY_RE.findall(text) if key.startswith(PREFIX)}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="Print machine-readable JSON")
    parser.add_argument(
        "--fail-on",
        choices=("high", "never"),
        default="never",
        help="Exit 1 when findings at this severity or higher exist",
    )
    args = parser.parse_args()

    for path in (RELATION_SERVICE, TRACKING_SERVICE, LOCALE):
        if not path.exists():
            print(f"[document-type-labels] 找不到文件：{path}", file=sys.stderr)
            return 2

    backend_types = backend_document_types()
    labeled = locale_doc_type_keys()
    missing = sorted(name for name in backend_types if name not in labeled)

    findings = [
        {
            "severity": "high",
            "document_type": name,
            "i18n_key": PREFIX + name,
            "registered_in": backend_types[name],
        }
        for name in missing
    ]

    if args.json:
        print(json.dumps({"total_types": len(backend_types), "missing": findings}, ensure_ascii=False, indent=2))
    else:
        print(f"[document-type-labels] 后端登记单据类型 {len(backend_types)} 类，zh-CN 已有中文名 {len(backend_types) - len(missing)} 类")
        for item in findings:
            sources = "、".join(item["registered_in"])
            print(f"  high  缺中文名 {item['document_type']}（{sources}）→ 补 '{item['i18n_key']}'")
        if not findings:
            print("  通过：没有缺中文名的单据类型")

    if missing and args.fail_on == "high":
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
