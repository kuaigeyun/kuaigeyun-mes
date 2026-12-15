"""门禁扫描器自身的回归：形态识别对了，门禁才可信。"""

import importlib.util
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parents[2] / "scripts" / "perf"


def _load(name: str):
    spec = importlib.util.spec_from_file_location(f"perf_gate_{name}", SCRIPTS / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


n_plus_one = _load("scan_n_plus_one")
api_limits = _load("scan_api_limits")


def _write(tmp_path: Path, source: str) -> Path:
    path = tmp_path / "sample.py"
    path.write_text(source, encoding="utf8")
    return path


# ---------------------------------------------------------------- N+1 形态
def test_loop_with_awaited_query_is_one_hit_per_loop(tmp_path):
    path = _write(
        tmp_path,
        "\n".join(
            [
                "async def load(items):",
                "    out = []",
                "    for item in items:",
                "        row = await Item.get(id=item.id)          # 命中",
                "        out.append(await Item.filter(id=item.id).first())",
                "    while items:",
                "        await items.pop().save()                  # 命中",
                "    return [await Item.filter(id=x).first() async for x in items]  # 命中",
            ]
        ),
    )
    hits, error = n_plus_one.scan_file(path)
    assert error is None
    assert len(hits) == 3


def test_queries_that_run_once_or_are_not_orm_do_not_count(tmp_path):
    path = _write(
        tmp_path,
        "\n".join(
            [
                "async def load(items, queue, client):",
                "    for row in await Item.all():                  # 可迭代对象只取一次",
                "        pass",
                "    while True:",
                "        item = await queue.get()                   # 队列不是查库",
                "        resp = await client.get(item)              # HTTP 客户端不是查库",
                "        if item is None:",
                "            break",
                "    for item in items:",
                "        async def later():                         # 嵌套函数不在循环里执行",
                "            return await Item.all()",
                "    return [row for row in await Item.filter(active=True).all()]",
            ]
        ),
    )
    hits, error = n_plus_one.scan_file(path)
    assert error is None
    assert hits == []


def test_bom_and_syntax_error_are_reported_not_raised(tmp_path):
    path = tmp_path / "bom.py"
    path.write_bytes(b"\xef\xbb\xbfasync def f(items):\n    for x in items:\n        await Item.get(id=x)\n")
    hits, error = n_plus_one.scan_file(path)
    assert error is None and len(hits) == 1

    broken = _write(tmp_path, "def f(:\n")
    hits, error = n_plus_one.scan_file(broken)
    assert hits == [] and error and "SyntaxError" in error


# ---------------------------------------------------------------- 分页上限
def test_page_size_params_upper_bound_detection(tmp_path):
    path = _write(
        tmp_path,
        "\n".join(
            [
                "from typing import Optional, List",
                "def a(limit: int = Query(100, ge=1, le=100)): ...",
                "def b(limit: int = Query(100)): ...",
                "def c(limit: int = 1000): ...",
                "def d(page_size: Optional[int] = Query(None, le=50)): ...",
                "def e(limit: List[int] = Query(None)): ...",
                "def f(limit, skip: int = 0): ...",
                "def g(*, page_size: int = Query(10, le=10)): ...",
                "def h(limit: int | None = Query(20, le=200)): ...",
                "def i(take=Query(5, le=5)): ...",
            ]
        ),
    )
    params, error = api_limits.scan_file(path)
    assert error is None
    assert [(p["name"], p["le"]) for p in params] == [
        ("limit", 100),
        ("limit", None),
        ("limit", None),
        ("page_size", 50),
        ("page_size", 10),
        ("limit", 200),
        ("take", 5),
    ]


def test_api_file_scope(tmp_path, monkeypatch):
    src = tmp_path / "src"
    monkeypatch.setattr(api_limits, "SRC_DIR", src)
    inside = src / "core" / "api" / "x.py"
    outside = src / "core" / "services" / "x.py"
    routed = src / "apps" / "demo" / "routes" / "x.py"
    for path in (inside, outside, routed):
        path.parent.mkdir(parents=True)
        path.write_text("def f(limit: int = Query(10, le=10)): ...\n", encoding="utf8")
    results, errors = api_limits.scan_scope()
    assert errors == []
    assert sorted(results) == sorted(
        [inside.relative_to(tmp_path).as_posix(), routed.relative_to(tmp_path).as_posix()]
    )


def test_repository_scanners_run_clean_on_current_tree():
    """当前仓库：全部文件可解析，分页上限没有零容忍违规。

    循环内查库是棘轮报告（回升只在门禁输出里提示、不阻断），工作区里别人在途的改动也会让它波动，
    所以这里不断言它不回升——那是 gate.py 的职责。
    """
    results, errors = n_plus_one.scan_scope()
    assert errors == [], errors
    assert n_plus_one._load_baseline()["files"], "N+1 基线缺失：先跑 scan_n_plus_one.py --update-baseline"

    assert api_limits.main([]) == 0
