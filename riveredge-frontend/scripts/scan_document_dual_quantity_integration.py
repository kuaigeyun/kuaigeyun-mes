#!/usr/bin/env python3
"""只读：扫描 kuaizhizao 页面是否仍用单行 InputNumber 录数量（未接 DocumentLineDualQuantity）。"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGES = ROOT / "src" / "apps" / "kuaizhizao" / "pages"

INTEGRATED = re.compile(r"DocumentLineDualQuantityFormCell|buildDocumentLineDualQuantityFormColumns")
QTY_FIELD = re.compile(
    r"name=\{\[index,\s*['\"]([\w_]+(?:quantity|_qty)['\"])",
    re.I,
)
INPUT_QTY = re.compile(r"<InputNumber[^>]*placeholder=\{t\(['\"]common\.quantity")


def main() -> int:
    missing: list[tuple[str, set[str]]] = []
    integrated: list[str] = []

    for path in sorted(PAGES.rglob("*.tsx")):
        text = path.read_text(encoding="utf-8")
        if not INPUT_QTY.search(text):
            continue
        rel = path.relative_to(ROOT).as_posix()
        if INTEGRATED.search(text):
            integrated.append(rel)
            continue
        fields = set(QTY_FIELD.findall(text))
        missing.append((rel, fields))

    print("=== 已接主/副数量（含 InputNumber 但已有 DualQuantity 组件）===")
    for p in integrated:
        print(f"  {p}")
    print()
    print("=== 仍用 common.quantity + InputNumber、未接 DualQuantity ===")
    for p, fields in missing:
        fs = ", ".join(sorted(fields)) if fields else "?"
        print(f"  {p}  fields: {fs}")
    print()
    print(f"integrated={len(integrated)}  pending={len(missing)}")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
