"""逐请求 SQL 画像：进程内跑真实应用 + 驱动层计数。

只发只读 GET，不发写请求。连的库由 ``riveredge-backend/.env`` 决定。共享联调库上禁止
触发启动对账（全库把「计算中」需求计算单改为失败，无租户过滤），默认替换为空操作；
本脚本进程也不写实例心跳，不影响其它进程的对账判断。

用法::

    export PERF_TOKEN=... PERF_TENANT_ID=1      # 或 --auth-file auth.json（含 token、tenant_id）
    python scripts/perf/req_profile.py                    # 全量标准请求集，写 perf/last_run.json
    python scripts/perf/req_profile.py --check            # 按 perf/query_budgets.json 校验，零容忍违规退出码 1
    python scripts/perf/req_profile.py --update-baseline  # 把本次结果写入棘轮基线（只降不升）
    python scripts/perf/req_profile.py --subset "menu-badge|todos" --stacks core_cache_entries

口径：联调库在远程时每次往返约 50ms，墙钟时间被成倍放大，**以 SQL 条数为唯一对比口径**；
``framework`` 组在进程内直连 ASGI，墙钟时间才反映请求管线自身的开销。

两条口径，别混用：

- 业务路由（``targets``）：每次请求前先清空进程内缓存，量的是「进程内缓存刚过期」时的上界。
  不清的话，5 秒的权限类 L1 在哪条路由上过期是随机的，同一条路由两次会差 1~4 条，棘轮没法比。
- 框架组（``baseline``：/health、/auth/me）：先预热再取中位数，量的是请求管线的稳态开销。
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import statistics
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parents[2]
PERF_DIR = BACKEND_ROOT / "perf"
TARGETS_FILE = PERF_DIR / "profile_targets.json"
BUDGETS_FILE = PERF_DIR / "query_budgets.json"
API_PREFIX = "/api/v1"

os.chdir(BACKEND_ROOT)
os.environ.setdefault("DOCS_ENABLED", "false")  # 跳过 OpenAPI 预热（纯 CPU，省资源）


def _load_auth(args: argparse.Namespace) -> dict[str, Any]:
    if args.auth_file:
        return json.loads(Path(args.auth_file).read_text(encoding="utf8"))
    token, tenant_id = os.environ.get("PERF_TOKEN"), os.environ.get("PERF_TENANT_ID")
    if token and tenant_id:
        return {"token": token, "tenant_id": int(tenant_id)}
    sys.exit(
        "缺少登录态：设置 PERF_TOKEN / PERF_TENANT_ID，或用 --auth-file 指向含 token、tenant_id 的 JSON"
    )


def _git_commit() -> str:
    try:
        return subprocess.check_output(
            ["git", "rev-parse", "--short", "HEAD"], cwd=BACKEND_ROOT, text=True
        ).strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def _subset_filter(targets: list[dict[str, Any]], subset: str) -> list[dict[str, Any]]:
    keys = [key for key in subset.split("|") if key]
    return [target for target in targets if any(key in target["path"] for key in keys)]


def _print_table(rows: list[dict[str, Any]]) -> None:
    print(f"{'group':12} {'st':>4} {'sql':>5} {'db_ms':>8} {'wall':>7}  url")
    for row in sorted(rows, key=lambda r: -r["n_sql"]):
        print(
            f"{row['group'][:12]:12} {str(row['status']):>4} {row['n_sql']:>5} "
            f"{row['db_ms']:>8} {row['wall_ms']:>7}  {row['path'][:96]}"
        )


def _check(results: list[dict[str, Any]], budgets: dict[str, Any]) -> tuple[list[str], list[str]]:
    """返回 (零容忍违规, 棘轮回退报告)。

    判定顺序：显式逐接口预算（严格）→ 超硬上限的存量例外（钉在实测值，连同抖动余量不许涨）
    → 棘轮基线（只报告）→ 类别默认预算（新接口）→ 硬上限。
    ``ratchet_tolerance`` 是同一路由两次画像的抖动余量：联调库的数据在变，个别路由会差 1~3 条。
    """
    defaults = budgets.get("defaults", {})
    baseline = budgets.get("baseline", {})
    route_budgets = budgets.get("routes", {})
    legacy_pins = budgets.get("legacy_over_hard_max", {})
    hard_max = int(defaults.get("hard_max", 60))
    tolerance = int(defaults.get("ratchet_tolerance", 0))
    violations: list[str] = []
    regressions: list[str] = []

    for row in results:
        if row["group"] == "framework" or row.get("status") != 200:
            continue
        path, n_sql, kind = row["path"], row["n_sql"], row.get("class", "simple")
        explicit = route_budgets.get(path)
        if explicit is not None:
            if n_sql > int(explicit):
                violations.append(f"{path}: {n_sql} > 预算 {explicit}")
            continue
        pinned = legacy_pins.get(path)
        if pinned is not None:
            if n_sql > int(pinned) + tolerance:
                violations.append(f"{path}: {n_sql} > 存量例外 {pinned}（含抖动余量 {tolerance}）")
            elif n_sql > int(pinned):
                regressions.append(f"{path}: {n_sql} > 存量例外 {pinned}")
            continue
        recorded = baseline.get(path)
        if recorded is None:
            budget = int(defaults.get(kind, defaults.get("simple", 8)))
            if n_sql > budget:
                violations.append(f"{path}: {n_sql} > {kind} 默认预算 {budget}（新接口，无基线）")
        elif n_sql > int(recorded["n_sql"]) + tolerance:
            regressions.append(f"{path}: {n_sql} > 基线 {recorded['n_sql']}（含抖动余量 {tolerance}）")
        if n_sql > hard_max:
            violations.append(f"{path}: {n_sql} > 硬上限 {hard_max}")

    for row in results:
        if row["group"] != "framework":
            continue
        explicit = route_budgets.get(row["path"])
        if explicit is not None and row["n_sql"] > int(explicit):
            violations.append(f"{row['path']}: {row['n_sql']} > 预算 {explicit}")

    return violations, regressions


def _update_baseline(results: list[dict[str, Any]]) -> None:
    """棘轮基线与存量例外只降不升；存量例外降到硬上限以内后转回普通基线。"""
    budgets = json.loads(BUDGETS_FILE.read_text(encoding="utf8"))
    baseline = budgets.setdefault("baseline", {})
    pins = budgets.setdefault("legacy_over_hard_max", {})
    hard_max = int(budgets.get("defaults", {}).get("hard_max", 60))
    commit, today = _git_commit(), datetime.now().strftime("%Y-%m-%d")
    changed = 0
    for row in results:
        if row["group"] == "framework" or row.get("status") != 200:
            continue
        path, n_sql = row["path"], row["n_sql"]
        pinned = pins.get(path)
        if pinned is not None:
            if n_sql >= int(pinned):
                continue
            changed += 1
            if n_sql > hard_max:
                pins[path] = n_sql
                continue
            pins.pop(path)
        else:
            recorded = baseline.get(path)
            if recorded is not None and n_sql >= int(recorded["n_sql"]):
                continue  # 基线只降不升
            changed += 1
        baseline[path] = {"n_sql": n_sql, "at": today, "commit": commit}
    BUDGETS_FILE.write_text(
        json.dumps(budgets, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
    )
    print(f"基线已更新 {changed} 条（只降不升）→ {BUDGETS_FILE}")


async def _run(args: argparse.Namespace, auth: dict[str, Any]) -> list[dict[str, Any]]:
    import httpx

    from _sql_counter import SqlRecorder  # 同目录模块：按 scripts/perf/xxx.py 方式运行

    from core.utils.process_cache import clear_all_process_caches

    recorder = SqlRecorder()
    recorder.install()

    import server.main as server_main

    # 共享联调库上不能触发「启动对账」的全库写操作
    from apps.kuaizhizao.services.demand_computation_service import DemandComputationService

    async def _noop_reconcile() -> int:
        return 0

    DemandComputationService.reconcile_interrupted_computations = staticmethod(_noop_reconcile)

    spec = json.loads(TARGETS_FILE.read_text(encoding="utf8"))
    targets = spec["targets"]
    if args.subset:
        targets = _subset_filter(targets, args.subset)
        framework: list[dict[str, Any]] = []
    else:
        framework = spec.get("baseline", [])

    headers = {
        "Authorization": f"Bearer {auth['token']}",
        "X-Tenant-ID": str(auth["tenant_id"]),
        "X-Client-Channel": "pc",
        "Content-Type": "application/json",
    }
    stack_tables = tuple(table for table in (args.stacks or "").split(",") if table)
    results: list[dict[str, Any]] = []

    async def _one(
        client: httpx.AsyncClient, target: dict[str, Any], *, cold_cache: bool = False
    ) -> dict[str, Any]:
        url = target["path"] if target.get("no_api_prefix") else API_PREFIX + target["path"]
        if cold_cache:
            clear_all_process_caches()
        recorder.start(stack_tables)
        started = time.perf_counter()
        status: Any = None
        srv: Any = None
        size = 0
        err = ""
        try:
            # 每个请求独立任务：与 uvicorn 一致（每请求独立 contextvars，请求级 memo 不跨请求）
            response = await asyncio.create_task(
                client.request(target.get("method", "GET"), url, headers=headers, timeout=180)
            )
            status, size = response.status_code, len(response.content)
            srv = response.headers.get("x-response-time")
            if status >= 400:
                err = response.text[:160].replace("\n", " ")
        except Exception as exc:  # noqa: BLE001
            status, err = "EXC", repr(exc)[:160]
        wall_ms = round((time.perf_counter() - started) * 1000)
        recorder.stop()
        tables = recorder.tables()
        shapes = recorder.shapes()
        row = {
            "group": target.get("group", ""),
            "class": target.get("class", "simple"),
            "method": target.get("method", "GET"),
            "path": target["path"],
            "status": status,
            "wall_ms": wall_ms,
            "srv_ms": srv,
            "n_sql": recorder.count,
            "db_ms": recorder.db_ms,
            "size": size,
            "error": err,
            "tables": tables.most_common(12),
            "n_distinct_sql": len(shapes),
            "top_repeated_sql": [[count, sql] for sql, count in shapes.most_common(4) if count > 1],
            "stacks": list(recorder.stacks),
        }
        if args.keep_queries:
            row["queries"] = list(recorder.records)
        return row

    boot_started = time.perf_counter()
    asgi_app = server_main.app
    app = getattr(asgi_app, "other_asgi_app", asgi_app)  # 启用实时推送时 app 是 socketio 的 ASGI 包装
    async with app.router.lifespan_context(app):
        print(f"[lifespan ready in {time.perf_counter() - boot_started:.1f}s]", flush=True)
        transport = httpx.ASGITransport(app=asgi_app, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transport, base_url="http://in-process-profiler") as client:
            for target in framework:
                # 重复请求取中位数：首个请求含懒加载，不代表请求管线的稳态开销
                for _ in range(3):
                    await _one(client, target)
                samples = [await _one(client, target) for _ in range(int(target.get("repeat", 1)))]
                merged = dict(samples[0])
                merged["wall_ms"] = round(statistics.median(sample["wall_ms"] for sample in samples))
                merged["wall_ms_max"] = max(sample["wall_ms"] for sample in samples)
                # SQL 条数取中位数：进程内缓存 5 秒过期恰好落在采样中途时，个别样本会多几条，不代表稳态
                merged["n_sql"] = int(statistics.median(sample["n_sql"] for sample in samples))
                merged["db_ms"] = round(statistics.median(sample["db_ms"] for sample in samples), 1)
                results.append(merged)
                print(
                    f"{target['path']:12} 中位 {merged['wall_ms']}ms 最大 {merged['wall_ms_max']}ms "
                    f"sql={merged['n_sql']}",
                    flush=True,
                )
            for target in targets:
                row = await _one(client, target, cold_cache=True)
                results.append(row)
                print(
                    f"{row['group'][:16]:16} | st={row['status']} | sql={row['n_sql']:4} "
                    f"| db={row['db_ms']:8} | wall={row['wall_ms']:7} | {row['path'][:80]}",
                    flush=True,
                )
                if row["error"]:
                    print(f"{'':16} | err: {row['error']}", flush=True)
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="逐请求 SQL 画像")
    parser.add_argument("--auth-file", help='含 token、tenant_id 的 JSON 文件')
    parser.add_argument("--out", default=str(PERF_DIR / "last_run.json"), help="结果输出路径")
    parser.add_argument("--subset", help='只跑路径含任一片段的接口，用 "|" 分隔')
    parser.add_argument("--stacks", help="对这些表的 SQL 抓取调用栈，逗号分隔")
    parser.add_argument("--keep-queries", action="store_true", help="结果里保留逐条 SQL")
    parser.add_argument("--check", action="store_true", help="按 perf/query_budgets.json 校验")
    parser.add_argument("--update-baseline", action="store_true", help="把本次结果写入棘轮基线")
    args = parser.parse_args()

    from dotenv import load_dotenv

    load_dotenv(BACKEND_ROOT / ".env")
    sys.path.insert(0, str(BACKEND_ROOT / "src"))
    sys.path.insert(0, str(BACKEND_ROOT))

    auth = _load_auth(args)
    results = asyncio.run(_run(args, auth))

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(
            {
                "generated_at": datetime.now().isoformat(timespec="seconds"),
                "commit": _git_commit(),
                "tenant_id": auth.get("tenant_id"),
                "results": results,
            },
            ensure_ascii=False,
        ),
        encoding="utf8",
    )
    print(f"结果 → {out_path}")

    if args.update_baseline:
        _update_baseline(results)
    if args.check:
        budgets = json.loads(BUDGETS_FILE.read_text(encoding="utf8"))
        violations, regressions = _check(results, budgets)
        for line in regressions:
            print(f"[棘轮回退·只报告] {line}")
        for line in violations:
            print(f"[零容忍违规] {line}")
        if violations:
            sys.exit(1)
        print(f"预算校验通过（{len(results)} 条）")


if __name__ == "__main__":
    main()
