"""循环内查库（N+1 形态）静态扫描：按 AST 找「循环体里有 await 查库」，对照基线只降不升。

规范 L2：循环内禁止 await 查库。这是形态扫描，不判断业务对错——命中的循环要逐个确认是否
真的随数据量放大；基线里的是存量，只允许减少，新写的代码不允许再出现。

用法::

    python scripts/perf/scan_n_plus_one.py                   # 对照基线，只报告
    python scripts/perf/scan_n_plus_one.py --strict          # 比基线回升即退出码 1
    python scripts/perf/scan_n_plus_one.py --list            # 逐文件列出命中行号
    python scripts/perf/scan_n_plus_one.py --update-baseline # 治理有进展后刷新基线（只能降，回升要加 --force）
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
BASELINE_FILE = BACKEND_ROOT / "perf" / "scan_n_plus_one_baseline.json"

# ORM 一次往返的收尾调用：查询集/模型类上的取数方法，以及实例上的落库方法
QUERY_METHODS = {
    "all", "first", "get", "get_or_none", "exists", "count",
    "create", "get_or_create", "update_or_create", "bulk_create", "bulk_update",
    "update", "delete", "save", "fetch_related", "refresh_from_db",
}
# 这些对象上的 .get()/其它方法不是查库：队列、锁、HTTP 客户端、浏览器页等
NON_ORM_ROOTS = {
    "queue", "queues", "pool", "lock", "semaphore", "event", "condition", "future", "task",
    "asyncio", "client", "http", "httpx", "aiohttp", "requests", "response", "request",
    "websocket", "ws", "socket", "redis", "mqtt", "sio", "socketio", "channel", "broker",
    "publisher", "taskiq", "es", "elastic", "minio", "oss", "s3", "fs", "file", "path",
    "conn", "connection", "cursor", "driver", "browser", "page", "tab", "context", "ctx",
    "thread", "threading", "process", "executor", "server", "app", "router",
}
LOOP_TYPES = (ast.For, ast.AsyncFor, ast.While, ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)
SCOPE_TYPES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda, ast.ClassDef)


def _root_name(node: ast.AST) -> str | None:
    """取属性链最左边的名字：``a.b.c`` → ``a``；``self.x`` → ``self.x``。"""
    parts: list[str] = []
    current = node
    while isinstance(current, ast.Attribute):
        parts.append(current.attr)
        current = current.value
    if isinstance(current, ast.Name):
        parts.append(current.id)
    elif isinstance(current, ast.Call):
        return "<call>"
    else:
        return None
    parts.reverse()
    if parts and parts[0] == "self" and len(parts) > 1:
        return f"self.{parts[1]}"
    return parts[0] if parts else None


def _receiver_is_class_like(node: ast.AST) -> bool:
    """接收者是模型类的样子：``SalesOrder``、``models.SalesOrder``（离根最近的一段首字母大写）。"""
    name = None
    current = node
    while isinstance(current, ast.Attribute):
        name = current.attr
        current = current.value
    if name is None and isinstance(current, ast.Name):
        name = current.id
    return bool(name) and name[:1].isupper()


def _is_db_call(node: ast.AST) -> bool:
    """``await Model.filter(...).first()`` / ``await obj.save()`` 这类一次数据库往返。"""
    if not isinstance(node, ast.Await) or not isinstance(node.value, ast.Call):
        return False
    func = node.value.func
    if not isinstance(func, ast.Attribute) or func.attr not in QUERY_METHODS:
        return False
    if func.attr == "get" and not _receiver_is_class_like(func.value):
        # .get() 太泛：只有接收者是模型类才算查库，queue.get()/client.get() 都不是
        return False
    return _root_name(func.value) not in NON_ORM_ROOTS


def _in_iterable(node: ast.AST, loop: ast.AST) -> bool:
    """``for x in await Query.all()``：可迭代对象只在进循环前取一次，不算循环内查库。"""
    if isinstance(loop, (ast.For, ast.AsyncFor)):
        return any(descendant is node for descendant in ast.walk(loop.iter))
    if isinstance(loop, ast.While):
        return False
    return any(descendant is node for gen in loop.generators for descendant in ast.walk(gen.iter))


def scan_file(path: Path) -> tuple[list[int], str | None]:
    """返回（命中循环的行号，按出现顺序；语法错误时为空）和错误信息。"""
    try:
        source = path.read_text(encoding="utf-8-sig")  # 部分文件带 BOM
        tree = ast.parse(source)
    except (SyntaxError, UnicodeDecodeError, ValueError) as exc:
        return [], f"{type(exc).__name__}: {exc}"

    parents: dict[ast.AST, ast.AST] = {}
    for parent in ast.walk(tree):
        for child in ast.iter_child_nodes(parent):
            parents[child] = parent

    hits: list[int] = []
    for node in ast.walk(tree):
        if not _is_db_call(node):
            continue
        # 向上找到最近的循环；途中先碰到函数/类定义就不算外层循环的
        current = parents.get(node)
        while current is not None and not isinstance(current, LOOP_TYPES):
            if isinstance(current, SCOPE_TYPES):
                break
            current = parents.get(current)
        if isinstance(current, LOOP_TYPES) and not _in_iterable(node, current) and current.lineno not in hits:
            hits.append(current.lineno)
    return sorted(hits), None


def scan_scope() -> tuple[dict[str, list[int]], list[str]]:
    results: dict[str, list[int]] = {}
    errors: list[str] = []
    for path in sorted(SRC_DIR.rglob("*.py")):
        relative = path.relative_to(SRC_DIR.parent).as_posix()
        if "__pycache__" in path.parts:
            continue
        hits, error = scan_file(path)
        if error:
            errors.append(f"{relative}: {error}")
        if hits:
            results[relative] = hits
    return results, errors


def _git_commit() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=BACKEND_ROOT, text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def _load_baseline() -> dict:
    if not BASELINE_FILE.exists():
        return {"files": {}}
    return json.loads(BASELINE_FILE.read_text(encoding="utf8"))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="循环内查库（N+1 形态）静态扫描，对照基线只降不升")
    parser.add_argument("--strict", action="store_true", help="比基线回升即退出码 1")
    parser.add_argument("--list", action="store_true", help="逐文件列出命中行号")
    parser.add_argument("--update-baseline", action="store_true", help="把当前结果写成新基线")
    parser.add_argument("--force", action="store_true", help="配合 --update-baseline：允许基线回升")
    args = parser.parse_args(argv)

    results, errors = scan_scope()
    baseline = _load_baseline().get("files", {})
    baseline_counts = {path: len(lines) for path, lines in baseline.items()}
    current_counts = {path: len(lines) for path, lines in results.items()}

    total_now = sum(current_counts.values())
    total_before = sum(baseline_counts.values())
    regressions = sorted(
        (path, baseline_counts.get(path, 0), count)
        for path, count in current_counts.items()
        if count > baseline_counts.get(path, 0)
    )
    fixed = sum(max(0, before - current_counts.get(path, 0)) for path, before in baseline_counts.items())

    print(f"循环内查库扫描（N+1 形态）：现在 {total_now} 处 / {len(results)} 个文件；基线 {total_before} 处")
    if errors:
        print(f"无法解析的文件 {len(errors)} 个（已跳过）：")
        for line in errors[:10]:
            print(f"   {line}")
    if fixed:
        print(f"已比基线减少 {fixed} 处（治理有进展，可 --update-baseline 固化）")
    if regressions:
        print(f"比基线回升的文件 {len(regressions)} 个：")
        for path, before, now in regressions:
            print(f"   {path}  基线 {before} → 现在 {now}")
            if args.list:
                print(f"      行号：{results[path]}")
    elif not args.list:
        print("没有回升")
    if args.list and not regressions:
        for path, lines in sorted(results.items()):
            print(f"   {path}  {len(lines)} 处  行号：{lines}")

    if args.update_baseline:
        bootstrapping = not BASELINE_FILE.exists()
        if total_now > total_before and not bootstrapping and not args.force:
            print("基线只降不升：本次结果比基线多，拒绝写入（确属误报治理请加 --force）")
            return 1
        payload = {
            "generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
            "git_commit": _git_commit(),
            "scope": "src/**/*.py",
            "total": total_now,
            "files": {path: lines for path, lines in sorted(results.items())},
        }
        BASELINE_FILE.parent.mkdir(parents=True, exist_ok=True)
        BASELINE_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
        print(f"基线已写入 {BASELINE_FILE.relative_to(BACKEND_ROOT).as_posix()}")
        return 0

    if args.strict and regressions:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
