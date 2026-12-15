"""列表接口分页上限扫描：分页参数必须声明上限，新接口缺上限即阻断；上限超过 200 的只报告。

规范 L3：列表 limit ≤ 200 且必须声明上限。缺上限的 limit 一条请求就能把整张表拖走——
``limit: int = Query(100)`` 没有约束力，``limit: int = 100`` 同样没有，客户端可以传任意大的数。

用法::

    python scripts/perf/scan_api_limits.py                    # 缺上限：新文件或存量回升 → 退出码 1
    python scripts/perf/scan_api_limits.py --list             # 逐条列出参数与上限
    python scripts/perf/scan_api_limits.py --update-baseline  # 存量治理后刷新基线（只能降）
"""

from __future__ import annotations

import argparse
import ast
import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[2]
SRC_DIR = BACKEND_ROOT / "src"
TESTS_PERF_DIR = BACKEND_ROOT / "tests" / "perf"
BASELINE_FILE = BACKEND_ROOT / "perf" / "api_limits_baseline.json"

# 分页大小的参数名（统一小写、去掉下划线后比较）
PAGE_SIZE_NAMES = {"limit", "pagesize", "perpage", "maxresults", "topk", "take"}
RECOMMENDED_MAX = 200


def _is_api_file(path: Path) -> bool:
    parts = path.relative_to(SRC_DIR).parts[:-1]
    return "api" in parts or "routes" in parts


def _page_size_name(name: str) -> bool:
    return name.lower().replace("_", "") in PAGE_SIZE_NAMES


def _int_annotation(annotation: ast.AST | None) -> bool:
    """int、Optional[int]、Annotated[int, ...]、int | None 都算整数参数；没有注解的也算（类型由默认值决定）。"""
    if annotation is None:
        return True
    if isinstance(annotation, ast.Name):
        return annotation.id in {"int", "Any"}
    if isinstance(annotation, ast.Attribute):
        return annotation.attr == "int"
    if isinstance(annotation, ast.Subscript):
        if ast.unparse(annotation.value) not in {"Optional", "Annotated"}:
            return False  # list[int] 之类的容器不是单个整数
        return _int_annotation(annotation.slice)
    if isinstance(annotation, ast.BinOp) and isinstance(annotation.op, ast.BitOr):  # int | None
        return _int_annotation(annotation.left) or _int_annotation(annotation.right)
    if isinstance(annotation, ast.Tuple):  # Annotated[int, Query(...)] 的切片
        return any(_int_annotation(item) for item in annotation.elts)
    return False


def _query_upper_bound(default: ast.AST | None) -> int | None:
    """``Query(100, le=1000)`` → 1000；没有 le 关键字或默认值不是 Query(...) → None（缺上限）。"""
    if not isinstance(default, ast.Call):
        return None
    func = default.func
    if not (isinstance(func, ast.Name) and func.id == "Query"):
        return None
    for keyword in default.keywords:
        if keyword.arg in {"le", "max"} and isinstance(keyword.value, ast.Constant) and isinstance(keyword.value.value, int):
            return keyword.value.value
    return None


def scan_file(path: Path) -> tuple[list[dict], str | None]:
    """返回该文件里所有分页大小参数 [{name, line, le}]（le 为 None 表示缺上限）和错误信息。"""
    try:
        tree = ast.parse(path.read_text(encoding="utf-8-sig"))
    except (SyntaxError, UnicodeDecodeError, ValueError) as exc:
        return [], f"{type(exc).__name__}: {exc}"

    params: list[dict] = []
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        args = node.args
        # args.defaults 与「仅位置参数 + 普通参数」的末尾对齐；kwonlyargs 的默认值里 None 表示没有默认值
        positional = [*args.posonlyargs, *args.args]
        offset = len(positional) - len(args.defaults)
        defaults_by_arg: dict[ast.arg, ast.AST] = {arg: args.defaults[index - offset] for index, arg in enumerate(positional) if index >= offset}
        defaults_by_arg.update({arg: default for arg, default in zip(args.kwonlyargs, args.kw_defaults) if default is not None})
        for arg, default in defaults_by_arg.items():
            if not _page_size_name(arg.arg) or not _int_annotation(arg.annotation):
                continue
            params.append({"name": arg.arg, "line": arg.lineno, "le": _query_upper_bound(default)})
    return params, None


def scan_scope() -> tuple[dict[str, list[dict]], list[str]]:
    results: dict[str, list[dict]] = {}
    errors: list[str] = []
    for path in sorted(SRC_DIR.rglob("*.py")):
        if "__pycache__" in path.parts or not _is_api_file(path):
            continue
        relative = path.relative_to(SRC_DIR.parent).as_posix()
        params, error = scan_file(path)
        if error:
            errors.append(f"{relative}: {error}")
        if params:
            results[relative] = params
    return results, errors


def _registered_in_tests_perf(relative: str) -> bool:
    """tests/perf 里是否有测试引用了这个模块（按相对路径或点号模块名）。"""
    dotted = relative[len("src/"):-3].replace("/", ".")
    for test in TESTS_PERF_DIR.rglob("test_*.py"):
        text = test.read_text(encoding="utf8")
        if dotted in text or relative in text:
            return True
    return False


def _git_commit() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=BACKEND_ROOT, text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="列表接口分页上限扫描")
    parser.add_argument("--list", action="store_true", help="逐条列出参数与上限")
    parser.add_argument("--update-baseline", action="store_true", help="把当前结果写成新基线")
    parser.add_argument("--force", action="store_true", help="配合 --update-baseline：允许基线回升")
    args = parser.parse_args(argv)

    results, errors = scan_scope()
    baseline = json.loads(BASELINE_FILE.read_text(encoding="utf8"))["files"] if BASELINE_FILE.exists() else {}

    unbounded_now = {path: [p for p in params if p["le"] is None] for path, params in results.items()}
    over_now = {path: [p for p in params if p["le"] is not None and p["le"] > RECOMMENDED_MAX] for path, params in results.items()}
    unbounded_before = {path: entry["unbounded"] for path, entry in baseline.items()}
    over_before = {path: entry["over_200"] for path, entry in baseline.items()}

    total_unbounded = sum(len(items) for items in unbounded_now.values())
    total_over = sum(len(items) for items in over_now.values())
    print(
        f"分页上限扫描：分页大小参数 {sum(len(p) for p in results.values())} 个 / {len(results)} 个 API 文件；"
        f"缺上限 {total_unbounded} 个（基线 {sum(unbounded_before.values())}），上限 > {RECOMMENDED_MAX} 的 {total_over} 个（基线 {sum(over_before.values())}）"
    )
    if errors:
        print(f"无法解析的文件 {len(errors)} 个（已跳过）：")
        for line in errors[:10]:
            print(f"   {line}")

    # 缺上限：新文件零容忍，存量只降不升
    blocking: list[str] = []
    for path, items in sorted(unbounded_now.items()):
        before = unbounded_before.get(path)
        now = len(items)
        if before is None and now:
            blocking.append(f"{path}  新文件的分页参数缺上限（{now} 个）：{[p['name'] for p in items]}")
        elif before is not None and now > before:
            blocking.append(f"{path}  缺上限的参数 基线 {before} → 现在 {now}")
    # 新增的带分页接口必须在 tests/perf 有查询预算测试
    for path in sorted(results):
        if path not in baseline and not _registered_in_tests_perf(path):
            blocking.append(f"{path}  新增的带分页接口未在 tests/perf 登记查询预算测试")

    improved = sum(max(0, before - len(unbounded_now.get(path, []))) for path, before in unbounded_before.items())
    if improved:
        print(f"缺上限的参数比基线减少 {improved} 个（治理有进展，可 --update-baseline 固化）")

    # 上限超过建议值：只报告
    over_regressions = [
        (path, over_before.get(path, 0), len(items)) for path, items in sorted(over_now.items()) if len(items) > over_before.get(path, 0)
    ]
    if over_regressions:
        print(f"上限 > {RECOMMENDED_MAX} 的参数比基线增多（规范建议 ≤ {RECOMMENDED_MAX}，需列入治理）：")
        for path, before, now in over_regressions:
            print(f"   {path}  基线 {before} → 现在 {now}")
    if args.list:
        for path, params in sorted(results.items()):
            marks = ", ".join(f"{p['name']}@{p['line']}={p['le'] if p['le'] is not None else '缺上限'}" for p in params)
            print(f"   {path}  {marks}")

    if blocking:
        print(f"\n阻断 {len(blocking)} 项（规范 L3：分页参数必须用 Query(..., le=N) 声明上限）：")
        for line in blocking:
            print(f"   {line}")

    if args.update_baseline:
        payload_files = {
            path: {"unbounded": len(items), "over_200": len(over_now.get(path, []))} for path, items in sorted(unbounded_now.items())
        }
        grew = sum(v["unbounded"] for v in payload_files.values()) > sum(unbounded_before.values()) or sum(
            v["over_200"] for v in payload_files.values()
        ) > sum(over_before.values())
        bootstrapping = not BASELINE_FILE.exists()
        if grew and not bootstrapping and not args.force:
            print("基线只降不升：本次结果比基线多，拒绝写入（确属治理请加 --force）")
            return 1
        payload = {
            "generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
            "git_commit": _git_commit(),
            "recommended_max": RECOMMENDED_MAX,
            "files": payload_files,
        }
        BASELINE_FILE.parent.mkdir(parents=True, exist_ok=True)
        BASELINE_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
        print(f"基线已写入 {BASELINE_FILE.relative_to(BACKEND_ROOT).as_posix()}")
        return 0

    return 1 if blocking else 0


if __name__ == "__main__":
    sys.exit(main())
