# -*- coding: utf-8 -*-
"""定制应用（is_dedicated）前端副本里的通用应用地址，改写到定制应用自己的前缀下。

背景：定制应用与通用应用绝对隔离——副本页面不能再打通用应用的接口、不能再跳通用应用的页面。
快制造接口由定制应用自挂在 /apps/{code}/kz 下，所以：

  接口地址        /apps/kuaizhizao/<接口路径>   ->  /apps/{code}/kz/<接口路径>
  页面地址        /apps/kuaizhizao/<页面路径>   ->  /apps/{code}/<页面路径>（仅当定制应用已注册该页面）
  研发 / 轻办公   /apps/kuaiplm/...、/apps/kuaioa/...  ->  /apps/{code}/...（接口与页面都挂在应用根下）

主数据（/apps/master-data/）允许依赖通用，不改。/apps/kuaicaiwu/ 不改只报告：
轻管理会计已不再挂应收应付等财务接口，真源在快制造 /apps/kuaizhizao/ 下，出现即需人工处理。

怎么区分接口与页面：看地址第一段。在「快制造接口一级路径」清单里（同目录
dedicated_kz_api_groups.json，由后端 apps.kuaizhizao.api.router 的路由表导出）就是接口，否则按页面处理。
页面地址只在定制应用确有该页面路由时才改（路由取自应用 index.tsx 与 routes.host-mirror.generated.tsx）；
没有对应页面的保持指向通用页面并列进报告——那是要补页面的事，不能改成跳回应用首页的死链。

只改字符串里的地址前缀，不动其它内容；重复执行无副作用（已改写的地址不会再匹配）。
从通用同步副本之后重跑一遍即可。

用法（在 riveredge-frontend 下）:
    python scripts/rewrite_dedicated_host_prefix.py                 # 改写
    python scripts/rewrite_dedicated_host_prefix.py --check         # 只报告；有需人工处理的项时退出码非 0
    python scripts/rewrite_dedicated_host_prefix.py --check --routes kz_routes.json
        # 另把改写后的接口地址与后端路由模板匹配，${...} 段按通配处理
    python scripts/rewrite_dedicated_host_prefix.py --patch rewrite.patch --patch-prefix frontend/apps/funide-oa/
        # 不直接改文件，出补丁；再到定制仓根目录 git apply rewrite.patch

kz_routes.json 的导出方式（riveredge-backend 下）:
    PYTHONPATH=src python -c "import json; from apps.kuaizhizao.api.router import router as r; \
        json.dump([sorted(x.methods) + [x.path] for x in r.routes if getattr(x, 'methods', None)], open('kz_routes.json', 'w'))"
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOURCE_EXTS = (".ts", ".tsx")
SKIP_DIRS = {"node_modules", "dist", ".git", "__pycache__"}


def keep_line_ends(text: str) -> list[str]:
    """只按 \\n 切行并保留行尾，补丁里的 \\r 原样带出去，才能对上 CRLF 的工作区文件。"""
    lines = text.split("\n")
    out = [line + "\n" for line in lines[:-1]]
    if lines[-1]:
        out.append(lines[-1])
    return out

# '...'、"..."、`...` 里以 /apps/<通用应用> 开头的地址；path 只收静态部分，遇到 ${ 或 ? 即止
URL_RE = re.compile(
    r"(?<=['\"`])(?P<url>/apps/(?P<app>kuaizhizao|kuaiplm|kuaioa|kuaicaiwu|kuaiqms|kuaiems)"
    r"(?P<path>[A-Za-z0-9_\-/]*))(?=$|\$\{|\?|[^A-Za-z0-9_\-/])"
)
IMPORT_LINE_RE = re.compile(r"^\s*(?:import|export)\b.*\bfrom\s+['\"]")
ROUTE_PROP_RE = re.compile(r'\bpath="([^"]+)"')


def load_page_routes(app_dir: Path) -> set[str]:
    routes: set[str] = set()
    for name in ("index.tsx", "routes.host-mirror.generated.tsx"):
        path = app_dir / name
        if path.is_file():
            routes.update(ROUTE_PROP_RE.findall(path.read_text(encoding="utf-8")))
    return routes


def page_covered(path: str, routes: set[str]) -> bool:
    """定制应用是否有这个页面：等于某条路由、是它的子路径（/new、/:id/edit 一类），或本身是带参父路径。"""
    target = "/" + path.strip("/")
    if not path.strip("/"):
        return False
    for route in routes:
        norm = "/" + route.strip("/")
        if target == norm or target.startswith(norm + "/") or norm.startswith(target + "/"):
            return True
    return False


def load_route_patterns(path: Path) -> list[tuple[set[str], str, re.Pattern]]:
    """后端路由模板 -> (方法集合, 模板原文, 正则)。模板是应用内相对路径，不含 /api/v1/apps/... 前缀。"""
    patterns = []
    for methods, route in json.loads(path.read_text(encoding="utf-8")):
        parts = [re.escape(p) if not p.startswith("{") else r"[^/]+" for p in route.split("/")]
        patterns.append((set(methods), route.rstrip("/"), re.compile("^" + "/".join(parts) + "/?$")))
    return patterns


def route_matches(url_path: str, patterns: list[tuple[set[str], str, re.Pattern]]) -> bool:
    """接口地址（去掉应用前缀后）能否对上后端路由。

    带参数的地址只校验 ${ 之前的静态部分是不是某条路由的开头；
    不带参数的地址要么整条匹配，要么本身是某条路由的公共前缀（随后再拼 id 的基路径）。
    """
    head = url_path.split("${", 1)[0].rstrip("/")
    if not head:
        return True
    dynamic = "${" in url_path
    for _methods, route, pattern in patterns:
        if dynamic:
            if route == head or route.startswith(head + "/"):
                return True
        elif pattern.match(url_path) or (url_path.endswith("/") and route.startswith(head + "/")):
            return True
    return False


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--app", default="src/apps/funide-oa", help="定制应用前端目录")
    parser.add_argument("--app-code", default="funide-oa")
    parser.add_argument("--kz-prefix", default="/kz", help="快制造接口自挂的子前缀")
    parser.add_argument("--api-groups", default=str(HERE / "dedicated_kz_api_groups.json"))
    parser.add_argument("--routes", help="后端路由表 JSON（kz_routes.json），提供时校验接口地址能否匹配")
    parser.add_argument("--check", action="store_true", help="只报告，不改文件")
    parser.add_argument("--patch", help="不直接改文件，把改写做成统一差异补丁写到这个路径")
    parser.add_argument("--patch-prefix", default="", help="补丁里文件路径的前缀（相对定制仓根目录）")
    args = parser.parse_args()

    app_dir = Path(args.app)
    api_groups = set(json.loads(Path(args.api_groups).read_text(encoding="utf-8")))
    page_routes = load_page_routes(app_dir)
    patterns = load_route_patterns(Path(args.routes)) if args.routes else []

    stats: Counter = Counter()
    kept: dict[str, list[str]] = defaultdict(list)
    unmatched: list[str] = []
    changed_files = 0
    patch_parts: list[str] = []

    for path in sorted(app_dir.rglob("*")):
        if not path.is_file() or path.suffix not in SOURCE_EXTS:
            continue
        if any(part in SKIP_DIRS for part in path.parts):
            continue
        raw = path.read_bytes()
        crlf = b"\r\n" in raw
        text = raw.decode("utf-8").replace("\r\n", "\n")
        rel = path.relative_to(app_dir).as_posix()
        in_services = "/services/" in f"/{rel}"
        lines_out: list[str] = []

        for number, line in enumerate(text.split("\n"), 1):
            if IMPORT_LINE_RE.match(line) or "/apps/" not in line:
                lines_out.append(line)
                continue
            where = f"{rel}:{number}"

            def replace(match: re.Match) -> str:
                app, tail = match.group("app"), match.group("path")
                old = match.group("url")
                if app == "kuaicaiwu":
                    kept["kuaicaiwu 需人工处理"].append(f"{where}: {old}")
                    stats["kept_kuaicaiwu"] += 1
                    return old
                if app != "kuaizhizao":
                    new = f"/apps/{args.app_code}{tail}"
                    kind = "api" if in_services else "page"
                elif tail.startswith("/"):
                    if tail.split("/")[1] in api_groups:
                        new, kind = f"/apps/{args.app_code}{args.kz_prefix}{tail}", "api"
                    elif page_covered(tail, page_routes):
                        new, kind = f"/apps/{args.app_code}{tail}", "page"
                    else:
                        kept["定制应用没有这个页面，仍指向通用页面"].append(f"{where}: {old}")
                        stats["kept_page_missing"] += 1
                        return old
                elif in_services:
                    new, kind = f"/apps/{args.app_code}{args.kz_prefix}", "api"
                else:
                    kept["页面根路径常量（多数页面定制应用没有），未改"].append(f"{where}: {old}")
                    stats["kept_page_base"] += 1
                    return old
                stats[f"rewrote_{kind}"] += 1
                api_root = f"/apps/{args.app_code}{args.kz_prefix}"
                if kind == "api" and patterns and new.startswith(api_root) and not route_matches(
                    new[len(api_root):], patterns
                ):
                    unmatched.append(f"{where}: {old} -> {new}")
                return new

            new_line = URL_RE.sub(replace, line)
            lines_out.append(new_line)

        new_text = "\n".join(lines_out)
        # 不改写的地址必须原样保留：kept 项不改变任何字符，否则报告与落盘会不一致
        if new_text != text and stats["rewrote_api"] + stats["rewrote_page"] == 0:
            raise SystemExit(f"ABORT: {rel} 内容变了却没有改写任何地址")
        if new_text != text:
            changed_files += 1
            new_raw = new_text.replace("\n", "\r\n") if crlf else new_text
            if args.patch:
                patch_parts.extend(
                    difflib.unified_diff(
                        keep_line_ends(raw.decode("utf-8")),
                        keep_line_ends(new_raw),
                        fromfile=f"a/{args.patch_prefix}{rel}",
                        tofile=f"b/{args.patch_prefix}{rel}",
                    )
                )
            elif not args.check:
                path.write_bytes(new_raw.encode("utf-8"))

    if args.patch:
        Path(args.patch).write_bytes("".join(patch_parts).encode("utf-8"))
        print(f"补丁已写到 {args.patch}（在定制仓根目录执行 git apply）")

    print(f"{'检查' if args.check else '改写'}文件数: {changed_files}")
    for key, value in sorted(stats.items()):
        print(f"  {key}: {value}")
    for title, items in kept.items():
        print(f"-- {title}: {len(items)}")
        for item in items:
            print("   ", item)
    if patterns:
        print(f"-- 改写后匹配不到后端路由的接口地址: {len(unmatched)}")
        for item in unmatched:
            print("   ", item)
    needs_attention = stats["kept_kuaicaiwu"] > 0 or bool(unmatched)
    if args.check and needs_attention:
        sys.exit(1)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
