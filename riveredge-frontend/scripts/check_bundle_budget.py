#!/usr/bin/env python3
"""入口首屏与 vendor 分包体积预算：构建产物的 gz 体积较基线上浮不得超过 10%。

用法:
  python scripts/check_bundle_budget.py                  # 检查 dist/
  python scripts/check_bundle_budget.py --dist path/dist # 指定构建产物目录
  python scripts/check_bundle_budget.py --update-baseline
  python scripts/check_bundle_budget.py --list           # 列出首屏闭包与各 vendor 体积

规范见 docs/notes/core-performance-contract.md（L5 构建）。
真源: riveredge-frontend/perf/bundle_budget.json

口径:
- 入口 = dist/*.html 里 <script type="module" src=...> 引用的 chunk；
- 首屏闭包 = 入口 chunk + 它的静态 import 依赖链（浏览器打开页面必须先下完的那部分），懒加载的页面 chunk 不计；
- vendor 分包 = vite.config.ts manualChunks 拆出的 vendor* 独立分包，逐个对比；
- 体积取构建预压缩的 .js.gz；没有预压缩文件的按 gzip -9 现算。
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST_DIR = ROOT / "dist"
BASELINE_FILE = ROOT / "perf" / "bundle_budget.json"
TOLERANCE = 0.10

ENTRY_SCRIPT = re.compile(r'<script[^>]*type="module"[^>]*src="([^"]+\.js)"')
# 压缩产物里的静态 import（语句边界 + import/export，排除动态 import(...)）：
#   import"./a.js"  import{a}from"./a.js"  import*as n from"./a.js"  export{x}from"./a.js"
STATIC_IMPORT = re.compile(r'(?:\A|[;}])(?:import|export)(?!\()\s*(?:[\w$*{},\s]+?\bfrom\s*)?"(\./[^"]+?\.js)"')
# Rollup 把静态 import 全部放在 chunk 开头，读文件头足够
IMPORT_HEAD_BYTES = 65536
HASH_SUFFIX = re.compile(r"-[A-Za-z0-9_-]{8}\.js$")


def _strip_hash(name: str) -> str:
    return HASH_SUFFIX.sub(".js", name)


def _gz_size(js: Path) -> int:
    precompressed = js.with_name(js.name + ".gz")
    if precompressed.exists():
        return precompressed.stat().st_size
    return len(gzip.compress(js.read_bytes(), compresslevel=9))


def collect(dist: Path) -> dict:
    """返回入口（按 html 名）、首屏闭包、各 vendor 分包与全量 JS 的 gz 体积。"""
    chunks = {path.name: path for path in dist.rglob("*.js") if not path.name.endswith(".js.map")}
    static_imports: dict[str, list[str]] = {}
    for name, path in chunks.items():
        with path.open("rb") as handle:
            head = handle.read(IMPORT_HEAD_BYTES).decode("utf8", errors="replace")
        static_imports[name] = [Path(specifier).name for specifier in STATIC_IMPORT.findall(head)]

    def closure(entry: Path) -> set[str]:
        seen: set[str] = set()
        pending = [entry.name]
        while pending:
            current = pending.pop()
            if current in seen:
                continue
            seen.add(current)
            pending.extend(static_imports.get(current, []))
        return seen

    entries: dict[str, dict] = {}
    for html in sorted(dist.glob("*.html")):
        match = ENTRY_SCRIPT.search(html.read_text(encoding="utf8", errors="replace"))
        if not match:
            continue
        script = (dist / match.group(1).lstrip("/")).resolve()
        if not script.exists():
            script = dist / "assets" / "js" / Path(match.group(1)).name
        if not script.exists():
            continue
        names = closure(script)
        entries[html.stem] = {
            "entry": script.name,
            "chunks": len(names),
            "gz": sum(_gz_size(chunks[name]) for name in names),
            "closure": sorted((name, _gz_size(chunks[name])) for name in names),
        }

    vendors: dict[str, int] = {}
    for name, path in chunks.items():
        if Path(name).name.startswith("vendor"):
            vendors[_strip_hash(name)] = max(vendors.get(_strip_hash(name), 0), _gz_size(path))
    return {
        "entries": entries,
        "vendors": dict(sorted(vendors.items())),
        "total_gz": sum(_gz_size(path) for path in chunks.values()),
        "chunk_count": len(chunks),
    }


def _git_commit() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def _over(now: int, base: int) -> bool:
    return now > base * (1 + TOLERANCE)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="入口首屏与 vendor 分包体积预算")
    parser.add_argument("--dist", type=Path, default=DIST_DIR, help="构建产物目录（默认 dist/）")
    parser.add_argument("--update-baseline", action="store_true", help="把本次结果写成新基线")
    parser.add_argument("--force", action="store_true", help="配合 --update-baseline：允许基线上浮")
    parser.add_argument("--list", action="store_true", help="列出首屏闭包与各 vendor 体积")
    args = parser.parse_args(argv)

    if not args.dist.exists():
        print(f"找不到构建产物目录 {args.dist}：先执行构建再检查")
        return 1
    now = collect(args.dist)
    baseline = json.loads(BASELINE_FILE.read_text(encoding="utf8")) if BASELINE_FILE.exists() else {}

    def kb(value: int) -> str:
        return f"{value / 1024:.0f} KB"


    print(f"构建产物 {args.dist}：JS 分包 {now['chunk_count']} 个，合计 gz {kb(now['total_gz'])}")
    violations: list[str] = []
    new_items: list[str] = []

    print("\n入口首屏闭包（入口 chunk + 静态 import 依赖链）：")
    base_entries = baseline.get("entries", {})
    for name, info in sorted(now["entries"].items()):
        base = base_entries.get(name)
        if base is None:
            new_items.append(f"入口 {name}：{kb(info['gz'])}（{info['chunks']} 个 chunk，新入口，下次 --update-baseline 纳入）")
            print(f"   {name:<16} {kb(info['gz']):>10}  {info['chunks']} 个 chunk  （新入口）")
        else:
            ratio = info["gz"] / base["gz"] if base["gz"] else 0
            flag = ""
            if _over(info["gz"], base["gz"]):
                violations.append(f"入口 {name} 首屏闭包 {kb(base['gz'])} → {kb(info['gz'])}（+{(ratio - 1) * 100:.0f}%，上限 +{TOLERANCE * 100:.0f}%）")
                flag = "  ❌ 超预算"
            print(f"   {name:<16} {kb(info['gz']):>10}  {info['chunks']} 个 chunk  基线 {kb(base['gz'])}（{(ratio - 1) * 100:+.0f}%）{flag}")
            if args.list:
                for chunk, size in info["closure"]:
                    print(f"        {kb(size):>9}  {chunk}")

    print("\nvendor 分包：")
    base_vendors = baseline.get("vendors", {})
    for name, size in now["vendors"].items():
        base = base_vendors.get(name)
        if base is None:
            new_items.append(f"vendor {name}：{kb(size)}（新分包）")
            print(f"   {name:<24} {kb(size):>10}  （新分包）")
        else:
            ratio = size / base if base else 0
            flag = ""
            if _over(size, base):
                violations.append(f"vendor {name} {kb(base)} → {kb(size)}（+{(ratio - 1) * 100:.0f}%，上限 +{TOLERANCE * 100:.0f}%）")
                flag = "  ❌ 超预算"
            print(f"   {name:<24} {kb(size):>10}  基线 {kb(base)}（{(ratio - 1) * 100:+.0f}%）{flag}")
    for name in sorted(set(base_vendors) - set(now["vendors"])):
        print(f"   {name:<24} 已不存在（基线 {kb(base_vendors[name])}）")
    for name in sorted(set(base_entries) - set(now["entries"])):
        print(f"   入口 {name} 已不存在")

    base_total = baseline.get("total_gz")
    if base_total:
        ratio = now["total_gz"] / base_total
        note = "（只报告）" if ratio > 1 + TOLERANCE else ""
        print(f"\n全量 JS：{kb(now['total_gz'])}，基线 {kb(base_total)}（{(ratio - 1) * 100:+.0f}%）{note}")

    if args.update_baseline:
        grew_total = base_total and now["total_gz"] > base_total * (1 + TOLERANCE)
        grew_parts = any(
            _over(info["gz"], base_entries[name]["gz"]) for name, info in now["entries"].items() if name in base_entries
        ) or any(_over(size, base_vendors[name]) for name, size in now["vendors"].items() if name in base_vendors)
        if (grew_total or grew_parts) and baseline and not args.force:
            print("\n基线只降不升：本次产物比基线大，拒绝写入（确认是有意引入的体积请加 --force）")
            return 1
        payload = {
            "generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
            "git_commit": _git_commit(),
            "tolerance": TOLERANCE,
            "note": "入口首屏闭包与 vendor 分包的 gz 体积；较基线上浮超过 tolerance 即阻断发版",
            "entries": {name: {key: value for key, value in info.items() if key != "closure"} for name, info in now["entries"].items()},
            "vendors": now["vendors"],
            "total_gz": now["total_gz"],
            "chunk_count": now["chunk_count"],
        }
        BASELINE_FILE.parent.mkdir(parents=True, exist_ok=True)
        BASELINE_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
        print(f"\n基线已写入 {BASELINE_FILE.relative_to(ROOT).as_posix()}")
        return 0

    for line in new_items:
        print(f"ℹ️  {line}")
    if violations:
        print(f"\n❌ 超出体积预算 {len(violations)} 项（规范 L5：较基线上浮不得超过 {TOLERANCE * 100:.0f}%）：")
        for line in violations:
            print(f"   {line}")
        return 1
    print("\n✅ 体积预算通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
