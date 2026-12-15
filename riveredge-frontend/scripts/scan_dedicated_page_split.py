#!/usr/bin/env python3
"""守门：定制应用（is_dedicated）不得挂载/直链通用宿主页，也不得再打通用应用的接口。

检查：
  1. manifest menu_config.path 必须落在 /apps/{dedicated}/ 或 /apps/master-data/（主数据允许依赖，禁止侧栏直链 kuai*）
  2. 定制包不得 lazy/import() 宿主 pages/* 作为路由页（允许 import pages/shared 抽头）
  3. export { default } from 不得解析到宿主 pages（本地 Screen 薄封装允许）
  4. 宿主 kuai*/master-data 页面不得 compile-time import 定制应用页（documentReplacementRegistry 除外）
  5. 定制页 navigate/Link 到 /apps/kuai* → medium（页面跳转；补上定制页面后由 rewrite_dedicated_host_prefix.py 改掉）
  6. 定制页里出现通用应用的接口地址 → high
     - /apps/kuaiplm|kuaioa|kuaiqms|kuaiems|kuaicaiwu/...：一律算接口（这些接口已自挂在 /apps/{dedicated}/ 下）
     - /apps/kuaizhizao/<接口一级路径>/...：一级路径在同目录 dedicated_kz_api_groups.json 里（快制造接口自挂在 /apps/{dedicated}/kz/ 下）
     主数据 /apps/master-data/ 允许依赖，不报。
  7. 定制包不得 import 其它应用目录下的模块（静态 / 动态 / 类型引用都算；主数据与平台级 src/ 目录允许）
  8. 通用前端不得出现定制应用的标识（应用 code 及其目录名）；语言包与更新日志除外

用法:
  python scripts/scan_dedicated_page_split.py
  python scripts/scan_dedicated_page_split.py --fail-on high
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path

FRONTEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = FRONTEND_ROOT.parent
FRONTEND_SRC = FRONTEND_ROOT / "src"
BACKEND_APPS = REPO_ROOT / "riveredge-backend" / "src" / "apps"

HOST_APP_CODES = ("kuaiplm", "kuaizhizao", "kuaioa", "master-data", "kuaiqms", "kuaiems")
DEDICATED_DIR_ALLOWLIST = ("funide-oa", "haoligo")

MENU_PATH_HOST = re.compile(
    r'^/apps/(?:' + "|".join(re.escape(c) for c in HOST_APP_CODES) + r')(/|$)'
)
# 仅拦截「把宿主整页当路由模块挂进来」；允许 pages/shared、components 等共用抽头
LAZY_HOST_PAGE = re.compile(
    r"""(?:lazy\s*\(\s*\(\s*\)\s*=>\s*)?import\(\s*['"][^'"]*/(?:"""
    + "|".join(re.escape(c) for c in HOST_APP_CODES)
    + r""")/pages/(?!shared/)[^'"]+['"]\s*\)""",
)
EXPORT_DEFAULT_FROM = re.compile(
    r"""export\s+\{\s*default\s*\}\s+from\s+['"]([^'"]+)['"]""",
)
HOST_PAGES_SEG = re.compile(
    r"(?:^|/)(?:" + "|".join(re.escape(c) for c in HOST_APP_CODES) + r")/pages/(?!shared/)"
)
NAV_HOST_URL = re.compile(
    r"""['"`](/apps/(?:"""
    + "|".join(re.escape(c) for c in HOST_APP_CODES)
    + r""")/[^'"`]*)""",
)
IMPORT_DEDICATED_PAGE = re.compile(
    r"""from\s+['"][^'"]*/apps/(?:funide-oa|haoligo)/pages/""",
)
# import 说明符所在行：静态 import / 再导出的 `from '…'`、动态 import('…')、副作用 import '…'
IMPORT_SPEC_LINE = re.compile(
    r"""(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]"""
)
# 这些通用应用的接口在定制应用里整体自挂在应用根下：定制页里出现即算打通用接口
API_ONLY_HOST_APP_CODES = ("kuaiplm", "kuaioa", "kuaiqms", "kuaiems", "kuaicaiwu")
KZ_API_GROUPS_FILE = Path(__file__).resolve().parent / "dedicated_kz_api_groups.json"


def load_kz_api_groups() -> frozenset[str]:
    """快制造接口的一级路径；导出方式见 rewrite_dedicated_host_prefix.py 的说明。"""
    try:
        return frozenset(json.loads(KZ_API_GROUPS_FILE.read_text(encoding="utf-8")))
    except (OSError, json.JSONDecodeError):
        return frozenset()


def classify_host_url(url: str, kz_api_groups: frozenset[str]) -> str | None:
    """定制页里的 /apps/<通用应用>/... 地址：'api'（打通用接口）/'page'（跳通用页面）/None（允许）。"""
    parts = url.split("/")
    host = parts[2] if len(parts) > 2 else ""
    if host == "master-data":
        return None
    if host in API_ONLY_HOST_APP_CODES:
        return "api"
    if host == "kuaizhizao" and len(parts) > 3 and parts[3] in kz_api_groups:
        return "api"
    return "page"


@dataclass
class Finding:
    severity: str  # high | medium | info
    code: str
    path: str
    detail: str


def iter_menu_paths(node: object) -> list[str]:
    out: list[str] = []
    if isinstance(node, dict):
        p = node.get("path")
        if isinstance(p, str) and p.startswith("/apps/"):
            out.append(p.split("?")[0].rstrip("/"))
        for ch in node.get("children") or []:
            out.extend(iter_menu_paths(ch))
    elif isinstance(node, list):
        for item in node:
            out.extend(iter_menu_paths(item))
    return out


def discover_dedicated_apps() -> list[tuple[str, Path, dict]]:
    apps: list[tuple[str, Path, dict]] = []
    if not BACKEND_APPS.is_dir():
        return apps
    for manifest_path in sorted(BACKEND_APPS.glob("*/manifest.json")):
        try:
            data = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if not data.get("is_dedicated"):
            continue
        code = str(data.get("code") or "").strip()
        if not code:
            continue
        apps.append((code, manifest_path, data))
    return apps


def resolve_export_target(file_path: Path, spec: str) -> Path | None:
    if spec.startswith("."):
        # strip query; resolve relative
        base = (file_path.parent / spec).resolve()
        if base.suffix:
            return base if base.is_file() else None
        for cand in (base.with_suffix(".tsx"), base.with_suffix(".ts"), base / "index.tsx", base / "index.ts"):
            if cand.is_file():
                return cand.resolve()
        return None
    return None


def is_under(path: Path, root: Path) -> bool:
    try:
        path.resolve().relative_to(root.resolve())
        return True
    except ValueError:
        return False


def scan_manifest(code: str, manifest_path: Path, data: dict) -> list[Finding]:
    findings: list[Finding] = []
    prefix = f"/apps/{code}"
    for path in iter_menu_paths(data.get("menu_config") or {}):
        if path == prefix or path.startswith(prefix + "/"):
            continue
        # 主数据允许依赖：定制侧栏可以直接挂主数据页面
        if path == "/apps/master-data" or path.startswith("/apps/master-data/"):
            continue
        if MENU_PATH_HOST.match(path) or (
            path.startswith("/apps/") and not path.startswith(prefix)
        ):
            findings.append(
                Finding(
                    "high",
                    "menu_path_host",
                    str(manifest_path.relative_to(REPO_ROOT)).replace("\\", "/"),
                    f"menu path {path!r} 未落在 {prefix}/（禁止定制侧栏挂宿主 URL）",
                )
            )
    return findings


def scan_dedicated_frontend(code: str) -> list[Finding]:
    findings: list[Finding] = []
    app_root = FRONTEND_SRC / "apps" / code
    if not app_root.is_dir():
        findings.append(
            Finding(
                "high",
                "dedicated_fe_missing",
                f"riveredge-frontend/src/apps/{code}",
                "后端 is_dedicated 但前端应用目录不存在",
            )
        )
        return findings
    kz_api_groups = load_kz_api_groups()

    for path in app_root.rglob("*"):
        if path.suffix not in {".ts", ".tsx"} or not path.is_file():
            continue
        if "node_modules" in path.parts:
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        rel = str(path.relative_to(REPO_ROOT)).replace("\\", "/")

        if LAZY_HOST_PAGE.search(text):
            findings.append(
                Finding(
                    "high",
                    "lazy_host_page",
                    rel,
                    "定制包 lazy/import() 宿主 pages/* 作为路由页（须用本地副本）",
                )
            )

        for m in EXPORT_DEFAULT_FROM.finditer(text):
            spec = m.group(1)
            # 字面量已指向宿主 pages（非 shared）
            if HOST_PAGES_SEG.search(spec.replace("\\", "/")):
                findings.append(
                    Finding(
                        "high",
                        "reexport_host_page",
                        rel,
                        f"export default from 宿主页 {spec}",
                    )
                )
                continue
            target = resolve_export_target(path, spec)
            if target is None:
                continue
            try:
                rel_apps = target.resolve().relative_to(FRONTEND_SRC / "apps")
            except ValueError:
                continue
            parts = rel_apps.parts
            if (
                len(parts) >= 2
                and parts[0] in HOST_APP_CODES
                and parts[1] == "pages"
                and "shared" not in parts
            ):
                findings.append(
                    Finding(
                        "high",
                        "reexport_host_page",
                        rel,
                        f"export default from 宿主页 {rel_apps.as_posix()}",
                    )
                )

        # 定制页里出现通用应用的地址：接口 high，页面跳转 medium（允许注释行）
        if NAV_HOST_URL.search(text):
            for i, line in enumerate(text.splitlines(), 1):
                stripped = line.strip()
                if stripped.startswith("//") or stripped.startswith("*") or stripped.startswith("/*"):
                    continue
                hit = NAV_HOST_URL.search(line)
                if not hit:
                    continue
                url = hit.group(1)
                kind = classify_host_url(url, kz_api_groups)
                if kind == "api":
                    findings.append(
                        Finding(
                            "high",
                            "api_url_host",
                            f"{rel}:{i}",
                            f"定制页打通用应用接口 {url!r}（应打本应用自挂的前缀，"
                            "跑 scripts/rewrite_dedicated_host_prefix.py）",
                        )
                    )
                elif kind == "page":
                    findings.append(
                        Finding(
                            "medium",
                            "navigate_host_url",
                            f"{rel}:{i}",
                            f"页面内跳转通用应用 URL {url!r}（补上定制页面后由 "
                            "scripts/rewrite_dedicated_host_prefix.py 改掉）",
                        )
                    )
    return findings


def import_target_app(file_path: Path, spec: str) -> str | None:
    """import 说明符落到的应用目录名；落在平台级目录（非 apps/）或第三方包返回 None。"""
    target: Path | None = None
    if spec.startswith("@/"):
        target = FRONTEND_SRC / spec[2:]
    elif spec.startswith("."):
        target = file_path.parent / spec
    if target is None:
        return None
    try:
        rel = target.resolve().relative_to(FRONTEND_SRC.resolve())
    except (OSError, ValueError):
        return None
    parts = rel.parts
    if len(parts) >= 2 and parts[0] == "apps":
        return parts[1]
    return None


def scan_dedicated_imports(code: str, app_root: Path, rel_prefix: str) -> list[Finding]:
    """规则 7：定制包 import 其它应用目录下的模块（主数据除外）。"""
    findings: list[Finding] = []
    for path in app_root.rglob("*"):
        if path.suffix not in {".ts", ".tsx"} or not path.is_file():
            continue
        if "node_modules" in path.parts:
            continue
        rel = f"{rel_prefix}/{path.relative_to(app_root).as_posix()}"
        for number, line in enumerate(path.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
            for match in IMPORT_SPEC_LINE.finditer(line):
                target_app = import_target_app(path, match.group(1))
                if target_app and target_app != code and target_app != "master-data":
                    findings.append(
                        Finding(
                            "high",
                            "import_other_app",
                            f"{rel}:{number}",
                            f"定制包 import 应用 {target_app} 的模块 {match.group(1)!r}"
                            "（复制进本应用，或经 utils/appContributions 登记）",
                        )
                    )
    return findings


def dedicated_code_tokens(codes: list[str]) -> dict[str, tuple[str, ...]]:
    """每个定制应用的标识：应用 code 与前端目录名（funide_oa → funide-oa）。"""
    return {code: tuple(sorted({code, code.replace("_", "-")})) for code in codes}


def scan_generic_refs_dedicated(codes: list[str]) -> list[Finding]:
    """规则 8：通用前端（语言包、更新日志、定制应用自身目录除外）不得出现定制应用的标识。"""
    findings: list[Finding] = []
    # 文档替代注册表本身就是「行业 / 定制页替代宿主页」的登记入口，路由键必然带应用 code
    allow_files = {(FRONTEND_SRC / "utils" / "documentReplacementRegistry.ts").resolve()}
    skip_dirs = ("locales",)
    for code, tokens in dedicated_code_tokens(codes).items():
        patterns = [
            re.compile(r"(?<![A-Za-z0-9])" + re.escape(token) + r"(?![A-Za-z0-9])")
            for token in tokens
        ]
        dedicated_dirs = {FRONTEND_SRC / "apps" / token for token in tokens}
        for path in FRONTEND_SRC.rglob("*"):
            if path.suffix not in {".ts", ".tsx", ".less", ".css", ".json"} or not path.is_file():
                continue
            if "node_modules" in path.parts or "updatelog" in path.name.lower():
                continue
            rel_to_src = path.relative_to(FRONTEND_SRC)
            if rel_to_src.parts and rel_to_src.parts[0] in skip_dirs:
                continue
            if any(path.is_relative_to(directory) for directory in dedicated_dirs):
                continue
            if path.resolve() in allow_files:
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            for number, line in enumerate(text.splitlines(), 1):
                hit = next((p for p in patterns if p.search(line)), None)
                if hit is not None:
                    findings.append(
                        Finding(
                            "high",
                            "generic_refs_dedicated",
                            f"riveredge-frontend/src/{rel_to_src.as_posix()}:{number}",
                            f"通用前端出现定制应用 {code} 的标识：{line.strip()[:120]!r}",
                        )
                    )
    return findings


def scan_host_imports_dedicated() -> list[Finding]:
    findings: list[Finding] = []
    allow_files = {
        (FRONTEND_SRC / "utils" / "documentReplacementRegistry.ts").resolve(),
    }
    for host in HOST_APP_CODES:
        root = FRONTEND_SRC / "apps" / host
        if not root.is_dir():
            continue
        for path in root.rglob("*"):
            if path.suffix not in {".ts", ".tsx"} or not path.is_file():
                continue
            if path.resolve() in allow_files:
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            if IMPORT_DEDICATED_PAGE.search(text):
                rel = str(path.relative_to(REPO_ROOT)).replace("\\", "/")
                findings.append(
                    Finding(
                        "high",
                        "host_imports_dedicated",
                        rel,
                        "宿主页 compile-time import 定制应用页（禁止绑客户；用 document 替代注册表）",
                    )
                )
    # registry 本身若 import 定制页是允许的
    return findings


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--fail-on",
        choices=("high", "medium", "info", "never"),
        default="never",
        help="达到该级别及以上则 exit 1",
    )
    args = parser.parse_args()

    findings: list[Finding] = []
    dedicated = discover_dedicated_apps()
    if not dedicated:
        print("scan_dedicated_page_split: no is_dedicated apps found")
        return 0

    for code, manifest_path, data in dedicated:
        findings.extend(scan_manifest(code, manifest_path, data))
        findings.extend(scan_dedicated_frontend(code))
        app_root = FRONTEND_SRC / "apps" / code
        if app_root.is_dir():
            findings.extend(
                scan_dedicated_imports(code, app_root, f"riveredge-frontend/src/apps/{code}")
            )
    findings.extend(scan_host_imports_dedicated())
    findings.extend(scan_generic_refs_dedicated([code for code, _, _ in dedicated]))

    order = {"high": 0, "medium": 1, "info": 2}
    findings.sort(key=lambda f: (order.get(f.severity, 9), f.path, f.code))

    counts = {"high": 0, "medium": 0, "info": 0}
    for f in findings:
        counts[f.severity] = counts.get(f.severity, 0) + 1
        print(f"[{f.severity}] {f.code}  {f.path}")
        print(f"         {f.detail}")

    print(
        f"\nscan_dedicated_page_split: dedicated_apps={len(dedicated)} "
        f"high={counts['high']} medium={counts['medium']} info={counts['info']}"
    )

    if args.fail_on == "never":
        return 0
    rank = {"high": 0, "medium": 1, "info": 2}[args.fail_on]
    worst = min((order[f.severity] for f in findings), default=99)
    return 1 if findings and worst <= rank else 0


if __name__ == "__main__":
    sys.exit(main())
