#!/usr/bin/env python3
"""页签表单路由登记检查：哪些页面的新建/编辑走 UniTab 页签，必须逐页登记并说明类别。

规范见 .cursor/skills/document-form-unitab/SKILL.md「先判类：弹窗还是页签」。判据一句话：
业务单据走页签；非单据只在表单重（明细表 / 多页签 / 台账级字段量）时走页签，轻表单用弹窗；
处理类动作轻的用弹窗。本脚本保证「代码里的页签表单路由」与「登记表」一致，避免再出现
没有判据的整模块扫尾（5f34e10830 一次转了 89 页，其中假期、汇率这类四五个字段的配置也在里面）。

用法:
  python scripts/scan_form_routes.py                     # 校验，有阻断项退出码 1
  python scripts/scan_form_routes.py --list              # 另外逐条列出页签表单路由与类别
  python scripts/scan_form_routes.py --dump-unregistered  # 未登记项按登记表格式输出，便于补登记

阻断（退出码 1）:
  unregistered  路由文件里有页签表单路由，但登记表里没有它
  no_reason     非单据（master / config / action）开了页签却没写明「重」的理由
  bad_class     登记类别不是 doc / master / config / action / designer 之一
  stale         登记了，但路由文件里已经没有它的页签表单路由

只读，不改任何代码。真源: riveredge-frontend/scripts/form_routes.json
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTRY_FILE = ROOT / "scripts" / "form_routes.json"

ROUTE_TAG = re.compile(r"<Route\b")
ROUTE_PATH = re.compile(r'\bpath="([^"]+)"')
# `element={<Navigate … />}` 是重定向不是页面；PermissionGuard 的 fallback 里出现 <Navigate> 不算
REDIRECT_ELEMENT = re.compile(r"element=\{\s*<Navigate\b")
CREATE_KIND = re.compile(r"/(new|create)$")
# `…/:id/edit`、`…/:uuid/handle`、`…/finished-goods/:id/edit`：参数段之后还有一段，就是某种表单/作业页
PARAM_ACTION = re.compile(r"/:[A-Za-z]+/([a-z-]+)$")
CLASSES = ("doc", "master", "config", "action", "designer")
CLASSES_NEEDING_REASON = ("master", "config", "action")


def route_kind(path: str) -> str | None:
    """页签表单路由的类型；不是表单路由返回 None（列表、详情不管）。"""
    matched = CREATE_KIND.search(path)
    if matched:
        return "new"
    matched = PARAM_ACTION.search(path)
    if matched:
        return matched.group(1)
    if "/entry/" in path:
        return "entry"
    if "design" in path.rsplit("/", 1)[-1]:
        return "design"
    return None


def form_base(path: str, kind: str) -> str:
    """去掉表单后缀后的路由基路径；登记表按它做最长前缀匹配。

    `warehouse-management/inbound/finished-goods/:id/edit` → `warehouse-management/inbound/finished-goods`
    `quality-management/supplier-evaluations/templates/new` → `…/supplier-evaluations/templates`
    """
    if kind == "new":
        return path.rsplit("/", 1)[0]
    matched = PARAM_ACTION.search(path)
    if matched:
        return path[: matched.start()]
    if kind == "entry":
        return path.split("/entry/", 1)[0]
    return path.rsplit("/", 1)[0]


def iter_routes(text: str):
    """逐个 <Route …> 取 path；<Navigate> 重定向不是页面，跳过。"""
    for chunk in ROUTE_TAG.split(text)[1:]:
        matched = ROUTE_PATH.search(chunk)
        if not matched:
            continue
        yield matched.group(1), REDIRECT_ELEMENT.search(chunk) is None


def scan_routes(relative_file: str) -> list[dict[str, str]]:
    text = (ROOT / relative_file).read_text(encoding="utf8", errors="replace")
    found: list[dict[str, str]] = []
    for path, is_page in iter_routes(text):
        kind = route_kind(path)
        if kind is None or not is_page:
            continue
        found.append({"route": path, "kind": kind, "base": form_base(path, kind)})
    return found


def parse_entry(value: str) -> tuple[str, str]:
    """`"doc"` 或 `"master: 多页签 + 自定义字段"` → (类别, 理由)。"""
    cls, _, reason = value.partition(":")
    return cls.strip(), reason.strip()


def match_key(registered: dict[str, str], base: str) -> str | None:
    """登记键按最长前缀匹配：登记 `a/b` 即覆盖 `a/b`、`a/b/c` 等所有表单路由。"""
    candidates = [key for key in registered if base == key or base.startswith(key + "/")]
    return max(candidates, key=len) if candidates else None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="页签表单路由登记检查")
    parser.add_argument("--list", action="store_true", help="逐条列出页签表单路由与类别")
    parser.add_argument(
        "--dump-unregistered", action="store_true", help="未登记项按登记表格式输出，便于补登记"
    )
    args = parser.parse_args(argv)

    registry = json.loads(REGISTRY_FILE.read_text(encoding="utf8"))
    forms: dict[str, dict[str, str]] = registry["forms"]
    violations: list[str] = []
    unregistered: dict[str, list[str]] = {}
    matched_keys: dict[str, set[str]] = {app: set() for app in forms}
    total = 0

    for relative_file, spec in registry["route_files"].items():
        app = spec["app"]
        registered = forms.get(app, {})
        for item in scan_routes(relative_file):
            total += 1
            base = item["base"]
            key = match_key(registered, base)
            if key is None:
                unregistered.setdefault(app, []).append(base)
                violations.append(
                    f"[unregistered] {relative_file}  {item['route']}  → 表单页 {base} 未登记"
                )
                continue
            matched_keys[app].add(key)
            cls, reason = parse_entry(registered[key])
            if cls not in CLASSES:
                violations.append(
                    f"[bad_class] {app}  {key}  类别「{cls}」不在 {' / '.join(CLASSES)} 之内"
                )
                continue
            if cls in CLASSES_NEEDING_REASON and not reason:
                violations.append(f"[no_reason] {app}  {key}  类别 {cls} 开了页签却没写明「重」的理由")
            if args.list:
                print(f"   {item['route']:78} {item['kind']:9} {cls:8} {reason}")

    for app, registered in forms.items():
        for key in registered:
            if key not in matched_keys.get(app, set()):
                violations.append(f"[stale] {app}  {key}  已登记，但路由文件里没有它的页签表单路由")

    if args.dump_unregistered:
        for app, bases in unregistered.items():
            for base in sorted(set(bases)):
                print(f'      "{base}": "doc",')
        return 0

    print(
        f"页签表单路由：{total} 条，登记表单页 "
        f"{sum(len(v) for v in forms.values())} 个（{len(forms)} 个应用）"
    )
    if violations:
        # 同一表单页的 new / edit 两条路由会各报一次，输出时去重
        unique = list(dict.fromkeys(violations))
        print(f"\n阻断 {len(unique)} 项：")
        for line in unique:
            print(f"   {line}")
        return 1
    print("通过：页签表单路由全部已登记，非单据均已写明「重」的理由")
    return 0


if __name__ == "__main__":
    sys.exit(main())
