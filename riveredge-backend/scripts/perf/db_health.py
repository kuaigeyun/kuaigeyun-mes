"""数据库健康画像（只读）：系统目录/统计视图 + 模型声明索引与实际索引的漂移检测。

规范 L8：模型 ``Meta.indexes`` / ``unique_together`` 声明的索引必须经迁移落库，漂移 = 0。
权限关联表的索引曾只在模型里声明、建库后从未落库，按角色取权限 19~100ms（补索引后 0.2~0.5ms）。

用法::

    python scripts/perf/db_health.py                 # 打印全部段落
    python scripts/perf/db_health.py --json out.json # 另存机器可读结果
    python scripts/perf/db_health.py --only drift    # 只跑某段：overview|connections|tables|scans|bloat|cache|pgss|drift

连的库由 ``riveredge-backend/.env`` 决定。只发 SELECT，不改任何数据。
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parents[2]

os.chdir(BACKEND_ROOT)

_INDEX_COLUMNS_SQL = """
    SELECT c.relname AS table_name,
           i.relname AS index_name,
           ix.indisunique AS is_unique,
           ix.indisprimary AS is_primary,
           (SELECT array_to_string(array_agg(a.attname ORDER BY k.ord), ',')
              FROM generate_subscripts(ix.indkey::int2[], 1) AS k(ord)
              JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ix.indkey[k.ord]) AS columns
    FROM pg_index ix
    JOIN pg_class i ON i.oid = ix.indexrelid
    JOIN pg_class c ON c.oid = ix.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
"""

_TABLE_OPTIONS_SQL = """
    SELECT c.relname AS table_name,
           pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size,
           c.reloptions IS NULL AS autovacuum_default,
           c.relpersistence AS persistence
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
"""


async def _rows(conn: Any, sql: str, args: list[Any] | None = None) -> list[dict[str, Any]]:
    return await conn.execute_query_dict(sql, args)


def _print_rows(title: str, rows: list[dict[str, Any]], limit: int = 40) -> None:
    print(f"\n===== {title} =====")
    for row in rows[:limit]:
        print("  " + " | ".join(f"{key}={value}" for key, value in row.items()))
    if len(rows) > limit:
        print(f"  ... {len(rows) - limit} more")


async def section_overview(conn: Any) -> list[dict[str, Any]]:
    return await _rows(
        conn,
        """
        SELECT current_database() AS db,
               pg_size_pretty(pg_database_size(current_database())) AS size,
               (SELECT setting FROM pg_settings WHERE name='max_connections') AS max_connections,
               (SELECT setting FROM pg_settings WHERE name='shared_buffers') AS shared_buffers,
               (SELECT setting FROM pg_settings WHERE name='work_mem') AS work_mem,
               (SELECT setting FROM pg_settings WHERE name='effective_cache_size') AS effective_cache_size,
               (SELECT setting FROM pg_settings WHERE name='server_version') AS version
        """,
    )


async def section_connections(conn: Any) -> list[dict[str, Any]]:
    return await _rows(
        conn,
        """
        SELECT coalesce(application_name,'') AS app, state, count(*) AS n,
               max(extract(epoch FROM now() - state_change))::int AS longest_state_s
        FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid()
        GROUP BY 1,2 ORDER BY n DESC
        """,
    )


async def section_tables(conn: Any) -> list[dict[str, Any]]:
    return await _rows(
        conn,
        """
        SELECT c.relname AS table,
               pg_size_pretty(pg_total_relation_size(c.oid)) AS total,
               pg_size_pretty(pg_relation_size(c.oid)) AS heap,
               c.reltuples::bigint AS est_rows
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname='public' AND c.relkind='r'
        ORDER BY pg_total_relation_size(c.oid) DESC LIMIT 30
        """,
    )


async def section_scans(conn: Any) -> list[dict[str, Any]]:
    return await _rows(
        conn,
        """
        SELECT s.relname AS table, c.reltuples::bigint AS est_rows,
               s.seq_scan, s.seq_tup_read, s.idx_scan,
               CASE WHEN s.seq_scan > 0 THEN s.seq_tup_read / s.seq_scan ELSE 0 END AS avg_rows_per_seq_scan,
               s.n_live_tup, s.n_dead_tup,
               CASE WHEN s.n_live_tup > 0 THEN round(100.0 * s.n_dead_tup / s.n_live_tup, 1) ELSE 0 END AS dead_pct,
               last_autovacuum::date AS last_autovacuum
        FROM pg_stat_user_tables s JOIN pg_class c ON c.oid = s.relid
        ORDER BY s.seq_tup_read DESC LIMIT 35
        """,
    )


async def section_bloat(conn: Any) -> list[dict[str, Any]]:
    return await _rows(
        conn,
        """
        SELECT relname AS table, n_live_tup, n_dead_tup,
               round(100.0 * n_dead_tup / GREATEST(n_live_tup + n_dead_tup, 1), 1) AS dead_pct,
               last_autovacuum::date AS last_autovacuum, last_autoanalyze::date AS last_autoanalyze
        FROM pg_stat_user_tables
        WHERE n_dead_tup > 1000
        ORDER BY n_dead_tup DESC LIMIT 20
        """,
    )


async def section_cache(conn: Any) -> list[dict[str, Any]]:
    return await _rows(
        conn,
        """
        SELECT datname,
               round(100.0*blks_hit/GREATEST(blks_hit+blks_read,1), 2) AS cache_hit_pct,
               blks_read, xact_commit, xact_rollback, tup_inserted, tup_updated, tup_deleted
        FROM pg_stat_database WHERE datname = current_database()
        """,
    )


async def section_pgss(conn: Any) -> list[dict[str, Any]]:
    exists = await _rows(
        conn, "SELECT extname FROM pg_extension WHERE extname='pg_stat_statements'"
    )
    if not exists:
        print("\n===== pg_stat_statements: 未安装（规范 L7 建议开启）=====")
        return []
    by_total = await _rows(
        conn,
        """
        SELECT calls, round(total_exec_time::numeric/1000, 1) AS total_s,
               round(mean_exec_time::numeric, 2) AS mean_ms, round(max_exec_time::numeric, 1) AS max_ms,
               rows, left(regexp_replace(query, '\\s+', ' ', 'g'), 150) AS query
        FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 40
        """,
    )
    _print_rows("pg_stat_statements: top by total time", by_total)
    return by_total


async def section_drift(conn: Any) -> dict[str, Any]:
    """模型声明的索引（元组形式）与库里实际索引逐表比对。"""
    from tortoise import Tortoise

    actual: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in await _rows(conn, _INDEX_COLUMNS_SQL):
        if row["columns"]:
            row["column_list"] = tuple(column.strip() for column in row["columns"].split(","))
            actual[row["table_name"]].append(row)
    options = {row["table_name"]: row for row in await _rows(conn, _TABLE_OPTIONS_SQL)}

    declared = 0
    missing_tables: list[str] = []
    drift: list[dict[str, Any]] = []
    for app_models in Tortoise.apps.values():
        for model in app_models.values():
            meta = model._meta
            table = meta.db_table
            if table not in options:
                missing_tables.append(table)
                continue
            projection = meta.fields_db_projection
            specs = [(tuple(fields), False) for fields in meta.indexes]
            specs += [(tuple(fields), True) for fields in meta.unique_together]
            for fields, unique in specs:
                declared += 1
                columns = tuple(projection.get(field, field) for field in fields)
                if not _covered(actual[table], columns, unique):
                    drift.append({"table": table, "columns": list(columns), "unique": unique})

    big_tables_default_autovacuum = [
        {"table": row["table_name"], "size": row["total_size"]}
        for row in options.values()
        if row["autovacuum_default"] and _size_mb(row["total_size"]) >= 512
    ]
    result = {
        "declared_indexes": declared,
        "missing_tables": sorted(set(missing_tables)),
        "drift": drift,
        "big_tables_default_autovacuum": big_tables_default_autovacuum,
    }
    print(f"\n===== index drift: 模型声明 {declared} 条 =====")
    for item in drift:
        print(f"  [缺失] {item['table']} ({', '.join(item['columns'])}){' UNIQUE' if item['unique'] else ''}")
    if not drift:
        print("  模型声明的索引均已落库")
    if missing_tables:
        print(f"  [缺表] {len(set(missing_tables))} 张：{', '.join(sorted(set(missing_tables))[:12])}")
    print(f"\n===== ≥512MB 且未设置表级 autovacuum 参数 =====")
    for item in big_tables_default_autovacuum:
        print(f"  {item['table']}  {item['size']}")
    return result


def _covered(indexes: list[dict[str, Any]], columns: tuple[str, ...], unique: bool) -> bool:
    for index in indexes:
        prefix = index["column_list"][: len(columns)]
        if prefix != columns:
            continue
        if unique and not (index["is_unique"] or index["is_primary"]):
            continue
        if unique and index["column_list"] != columns:
            continue  # 唯一性要求列集完全一致，超集唯一索引不构成约束
        return True
    return False


def _size_mb(pretty: str) -> float:
    digits = "".join(char for char in pretty if char.isdigit() or char == ".")
    value = float(digits or 0)
    upper = pretty.upper()
    if "KB" in upper:
        return value / 1024
    if "MB" in upper:
        return value
    if "GB" in upper:
        return value * 1024
    if "TB" in upper:
        return value * 1024 * 1024
    return value / 1024 / 1024


SECTIONS = {
    "overview": section_overview,
    "connections": section_connections,
    "tables": section_tables,
    "scans": section_scans,
    "bloat": section_bloat,
    "cache": section_cache,
    "pgss": section_pgss,
}


async def main() -> None:
    parser = argparse.ArgumentParser(description="数据库健康画像（只读）")
    parser.add_argument("--json", help="把机器可读结果写到该路径")
    parser.add_argument("--only", help="只跑某段：overview|connections|tables|scans|bloat|cache|pgss|drift")
    args = parser.parse_args()

    from dotenv import load_dotenv

    load_dotenv(BACKEND_ROOT / ".env")
    sys.path.insert(0, str(BACKEND_ROOT / "src"))

    from tortoise import Tortoise

    from infra.infrastructure.database.database import TORTOISE_ORM

    await Tortoise.init(config=TORTOISE_ORM)
    collected: dict[str, Any] = {}
    try:
        conn = Tortoise.get_connection("default")
        names = list(SECTIONS) + ["drift"]
        if args.only:
            names = [name.strip() for name in args.only.split(",") if name.strip()]
        for name in names:
            if name == "drift":
                collected["drift"] = await section_drift(conn)
            elif name in SECTIONS:
                rows = await SECTIONS[name](conn)
                collected[name] = rows
                if name != "pgss":  # pgss 段自带标题（含未安装提示）
                    _print_rows(name, rows)
            else:
                sys.exit(f"未知段落: {name}")
    finally:
        await Tortoise.close_connections()

    if args.json:
        Path(args.json).write_text(
            json.dumps(collected, ensure_ascii=False, indent=2, default=str), encoding="utf8"
        )
        print(f"结果 → {args.json}")


if __name__ == "__main__":
    asyncio.run(main())
