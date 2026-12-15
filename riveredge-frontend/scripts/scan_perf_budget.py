#!/usr/bin/env python3
"""前端取数预算扫描：已禁用的取数写法直接阻断，存量的取数坏习惯对照基线只报告。

用法:
  python scripts/scan_perf_budget.py
  python scripts/scan_perf_budget.py --list
  python scripts/scan_perf_budget.py --update-baseline
  python scripts/scan_perf_budget.py --bootstrap-new-rules  # 新加棘轮规则后：只把新规则的当前数量写入基线

零容忍（退出码 1）:
  banned        已禁用的取数写法：countWithPagedRequests（逐页把整张表拉回来数总数）
  heavy_static  重库被静态 import（必须动态 import 或经懒加载的封装；存量封装在基线的 heavy_static_allow 里）

棘轮（只报告，对照 perf/scan_perf_baseline.json 只降不升）:
  big_limit         limit: 500 / 1000 / 10000 这类整表取数字面量
  fetch_all         fetchAllListItems(...)
  fast_poll         refetchInterval < 60 秒
  measured_ellipsis Typography 的 ellipsis 带 tooltip（每个实例挂载都插 <em> 量宽度、逼整张表重排；
                    列表单元格改用 UniEllipsisText：CSS 省略 + 原生 title）

规范见 docs/notes/core-performance-contract.md（L4 前端取数、L5 构建）。
真源: riveredge-frontend/perf/scan_perf_baseline.json
"""

from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
BASELINE_FILE = ROOT / "perf" / "scan_perf_baseline.json"

SKIP_PARTS = {"node_modules", "locales", "__snapshots__", "dist", "__tests__"}
BIG_LIMIT_MIN = 500
POLL_FLOOR_MS = 60_000

# 重库：与 vite.config.ts manualChunks 的独立 vendor 分包一一对应；新增分包时同步加到这里
HEAVY_PACKAGES = {
    "@univerjs": "vendor-univerjs",
    "monaco-editor": "vendor-monaco",
    "@monaco-editor": "vendor-monaco",
    "@mlightcad": "vendor-libredwg",
    "three": "vendor-three",
    "occt-import-js": "vendor-occt",
    "altium-toolkit": "vendor-altium",
    "circuitjson-toolkit": "vendor-altium",
    "@cyntler/react-doc-viewer": "vendor-doc-viewer",
    "echarts": "vendor-echarts",
    "xlsx": "vendor-xlsx",
    "exceljs": "vendor-xlsx",
    "html2canvas": "vendor-html2canvas",
    "jspdf": "vendor-pdf",
    "pdf-lib": "vendor-pdf",
    "pdfjs-dist": "vendor-pdf",
    "@svar-ui/react-gantt": "vendor-gantt",
}

# 静态 import / re-export：import x from 'pkg'、import 'pkg'、export { x } from 'pkg'；import type 与动态 import(...) 不算。
# 子句里不会出现分号、引号、反引号，遇到即止，避免从 export const 一路懒匹配到后面别的 import 语句
STATIC_IMPORT = re.compile(
    r"(?m)^[ \t]*(?:import|export)(?!\s+type\b)(?!\()[^;'\"`]*?\bfrom\s*['\"]([^'\"]+)['\"]"
    r"|^[ \t]*import\s*['\"]([^'\"]+)['\"]"
)
BANNED = re.compile(r"\bcountWithPagedRequests\b|utils/pagedCount")
BIG_LIMIT = re.compile(r"\blimit\s*:\s*(\d{3,})\b")
FETCH_ALL = re.compile(r"\bfetchAllListItems\s*\(")
FAST_POLL = re.compile(r"refetchInterval\s*:\s*([^,\n})]+)")
# `ellipsis={{ tooltip ... }}`（含换行写法）；`ellipsis={{ showTitle: false }}` 这种纯 CSS 省略不算
MEASURED_ELLIPSIS = re.compile(r"ellipsis\s*=\s*\{\s*\{\s*tooltip\b")


def _iter_files() -> list[Path]:
    return sorted(
        path
        for path in SRC.rglob("*")
        if path.suffix in {".ts", ".tsx"}
        and not path.name.endswith((".d.ts", ".test.ts", ".test.tsx", ".spec.ts", ".spec.tsx"))
        and not SKIP_PARTS.intersection(path.relative_to(ROOT).parts)
    )


def _package_of(specifier: str) -> str | None:
    if specifier.startswith((".", "/", "~", "@/", "src/")):
        return None
    parts = specifier.split("/")
    return "/".join(parts[:2]) if specifier.startswith("@") else parts[0]


def _poll_ms(expression: str) -> int | None:
    """`15000`、`15 * 1000`、`60_000` 这类字面量算出毫秒数；引用变量的算不了，返回 None。

    条件表达式（`isVisible ? 15000 : false`）取「在轮询」的那个分支：规范管的是轮询间隔本身。
    """
    text = expression.strip()
    if "?" in text:
        text = text.split("?", 1)[1].split(":", 1)[0]
    text = text.replace("_", "").strip()
    if not re.fullmatch(r"\d[\d\s*]*", text):
        return None
    return math.prod(int(token) for token in text.split("*"))


def scan_file(path: Path) -> tuple[dict[str, int], list[str]]:
    """返回各类规则的命中数，以及静态 import 的重库包名列表。"""
    text = path.read_text(encoding="utf8", errors="replace")
    counts = {
        "banned": len(BANNED.findall(text)),
        "big_limit": sum(1 for value in BIG_LIMIT.findall(text) if int(value) >= BIG_LIMIT_MIN),
        "fetch_all": len(FETCH_ALL.findall(text)),
        "fast_poll": 0,
        "measured_ellipsis": len(MEASURED_ELLIPSIS.findall(text)),
    }
    for expression in FAST_POLL.findall(text):
        ms = _poll_ms(expression)
        if ms is not None and ms < POLL_FLOOR_MS:
            counts["fast_poll"] += 1
    heavy: list[str] = []
    for from_specifier, bare_specifier in STATIC_IMPORT.findall(text):
        package = _package_of(from_specifier or bare_specifier)
        if package in HEAVY_PACKAGES and package not in heavy:
            heavy.append(package)
    return counts, heavy


def scan_scope() -> tuple[dict[str, dict[str, int]], dict[str, list[str]]]:
    files: dict[str, dict[str, int]] = {}
    heavy: dict[str, list[str]] = {}
    for path in _iter_files():
        relative = path.relative_to(ROOT).as_posix()
        counts, packages = scan_file(path)
        if any(counts.values()):
            files[relative] = counts
        if packages:
            heavy[relative] = packages
    return files, heavy


def _git_commit() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


RATCHET_RULES = ("big_limit", "fetch_all", "fast_poll", "measured_ellipsis")


def _baselined_rules(baseline: dict) -> tuple[str, ...]:
    """基线里登记过的棘轮规则。

    新加的规则在第一次写入基线之前不参与「只降不升」比较：否则存量写法会被整体当成回升。
    旧格式基线没有 rules 字段时，按全部规则比较。
    """
    recorded = baseline.get("rules")
    if not isinstance(recorded, dict):
        return RATCHET_RULES
    return tuple(rule for rule in RATCHET_RULES if rule in recorded)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="前端取数预算扫描")
    parser.add_argument("--list", action="store_true", help="逐文件列出命中数")
    parser.add_argument("--update-baseline", action="store_true", help="把当前结果写成新基线")
    parser.add_argument("--force", action="store_true", help="配合 --update-baseline：允许基线回升")
    parser.add_argument(
        "--bootstrap-new-rules",
        action="store_true",
        help="只把尚未入基线的新规则按当前数量写入基线，其它规则的数字不动（新加棘轮规则时用）",
    )
    args = parser.parse_args(argv)

    files, heavy = scan_scope()
    baseline = json.loads(BASELINE_FILE.read_text(encoding="utf8")) if BASELINE_FILE.exists() else {}
    base_files: dict[str, dict[str, int]] = baseline.get("files", {})
    heavy_allow: set[str] = set(baseline.get("heavy_static_allow", []))
    baselined = _baselined_rules(baseline)

    # 零容忍
    blocking: list[str] = []
    for path, counts in sorted(files.items()):
        if counts["banned"]:
            blocking.append(f"{path}  已禁用的取数写法 countWithPagedRequests ×{counts['banned']}：总数改调后端 /count")
    for path, packages in sorted(heavy.items()):
        if path not in heavy_allow:
            blocking.append(f"{path}  静态 import 重库 {packages}：改为动态 import，或确认该文件本身是懒加载封装后加入基线 heavy_static_allow")

    # 棘轮
    print(
        "前端取数预算："
        + "，".join(
            f"{rule} 现在 {sum(c[rule] for c in files.values())}（基线 {sum(c.get(rule, 0) for c in base_files.values())}）"
            for rule in RATCHET_RULES
        )
        + f"；重库静态 import {len(heavy)} 个文件（白名单 {len(heavy_allow)}）"
    )
    new_rules = [rule for rule in RATCHET_RULES if rule not in baselined]
    if new_rules:
        print(f"新增棘轮规则 {', '.join(new_rules)} 尚未写入基线：用 --update-baseline 把当前数量固化为起点")
    regressions = [
        (path, rule, base_files.get(path, {}).get(rule, 0), counts[rule])
        for path, counts in sorted(files.items())
        for rule in baselined
        if counts[rule] > base_files.get(path, {}).get(rule, 0)
    ]
    improved = sum(
        max(0, counts.get(rule, 0) - files.get(path, {}).get(rule, 0))
        for path, counts in base_files.items()
        for rule in baselined
    )
    if regressions:
        print(f"比基线增多的文件 {len(set(path for path, *_ in regressions))} 个（规范 L4：这些写法不要再新增）：")
        for path, rule, before, now in regressions[:60]:
            print(f"   {path}  {rule} 基线 {before} → 现在 {now}")
        if len(regressions) > 60:
            print(f"   …… 另有 {len(regressions) - 60} 处")
    else:
        print("棘轮项没有增多")
    if improved:
        print(f"比基线减少 {improved} 处（治理有进展，可 --update-baseline 固化）")
    if args.list:
        for path, counts in sorted(files.items()):
            marks = ", ".join(f"{rule}={value}" for rule, value in counts.items() if value and rule != "banned")
            if marks:
                print(f"   {path}  {marks}")

    if args.bootstrap_new_rules:
        if not new_rules:
            print("没有尚未入基线的新规则")
            return 0
        merged = dict(base_files)
        added = 0
        for path, counts in sorted(files.items()):
            for rule in new_rules:
                if counts[rule]:
                    entry = dict(merged.get(path, {}))
                    entry[rule] = counts[rule]
                    merged[path] = entry
                    added += counts[rule]
        payload = dict(baseline)
        payload["rules"] = {
            **(baseline.get("rules") or {}),
            **{rule: "棘轮：只降不升" for rule in new_rules},
        }
        payload["files"] = merged
        BASELINE_FILE.parent.mkdir(parents=True, exist_ok=True)
        # 基线文件固定 LF（.gitattributes eol=lf），不能让 Windows 的文本模式写成 CRLF
        with BASELINE_FILE.open("w", encoding="utf8", newline="\n") as handle:
            handle.write(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
        print(
            f"已把新规则 {', '.join(new_rules)} 的当前数量写入基线（共 {added} 处）；"
            "其它规则的数字未动"
        )
        return 0

    if args.update_baseline:
        grew = sum(sum(c[r] for r in baselined) for c in files.values()) > sum(
            sum(c.get(r, 0) for r in baselined) for c in base_files.values()
        )
        bootstrapping = not BASELINE_FILE.exists()
        if (grew or blocking) and not bootstrapping and not args.force:
            print("基线只降不升：本次结果比基线多或有零容忍项，拒绝写入（确属有意变更请加 --force）")
            return 1
        payload = {
            "generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
            "git_commit": _git_commit(),
            "rules": {
                "banned": "零容忍：countWithPagedRequests",
                "heavy_static": "零容忍：静态 import 重库（heavy_static_allow 里的封装文件除外）",
                **{rule: "棘轮：只降不升" for rule in RATCHET_RULES},
            },
            "heavy_static_allow": sorted(heavy),
            "files": files,
        }
        BASELINE_FILE.parent.mkdir(parents=True, exist_ok=True)
        BASELINE_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
        print(f"基线已写入 {BASELINE_FILE.relative_to(ROOT).as_posix()}")
        return 0

    if blocking:
        print(f"\n阻断 {len(blocking)} 项（零容忍）：")
        for line in blocking:
            print(f"   {line}")
        return 1
    print("零容忍项通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
