"""列表 /count：与列表共用筛选条件、一条 COUNT、路由排在 /{uuid} 之前。

改造前前端为了显示 total，用 countWithPagedRequests 把整张表逐页拉回来再数行数。
"""

import importlib
import inspect
from datetime import datetime

import pytest

from core.models.print_device import PrintDevice
from core.models.script import Script
from core.schemas.base import CountResponse
from core.services.print.print_device_service import PrintDeviceService
from core.services.scheduling.script_service import ScriptService

TENANT = 1
OTHER_TENANT = 2
DELETED_AT = datetime(2026, 12, 1)
MODEL_MODULES = ("core.models.print_device", "core.models.script")


async def _seed_devices() -> None:
    await PrintDevice.create(tenant_id=TENANT, name="仓库打印机", code="D-1", type="network", config={})
    await PrintDevice.create(tenant_id=TENANT, name="办公室打印机", code="D-2", type="network", config={})
    await PrintDevice.create(tenant_id=TENANT, name="前台打印机", code="D-3", type="local", config={})
    await PrintDevice.create(tenant_id=TENANT, name="停用打印机", code="D-4", type="network", config={}, is_active=False)
    await PrintDevice.create(tenant_id=TENANT, name="已删除打印机", code="D-5", type="network", config={}, deleted_at=DELETED_AT)
    await PrintDevice.create(tenant_id=OTHER_TENANT, name="别家仓库打印机", code="D-6", type="network", config={})


async def _seed_scripts() -> None:
    await Script.create(tenant_id=TENANT, name="仓库对账", code="S-1", type="python", content="print(1)")
    await Script.create(tenant_id=TENANT, name="办公清理", code="S-2", type="python", content="print(1)")
    await Script.create(tenant_id=TENANT, name="前台导出", code="S-3", type="shell", content="echo 1")
    await Script.create(tenant_id=TENANT, name="停用巡检", code="S-4", type="python", content="print(1)", is_active=False)
    await Script.create(tenant_id=TENANT, name="已删除脚本", code="S-5", type="python", content="print(1)", deleted_at=DELETED_AT)
    await Script.create(tenant_id=OTHER_TENANT, name="别家仓库对账", code="S-6", type="python", content="print(1)")


LIST_COUNT_PAIRS = [
    pytest.param(PrintDeviceService, _seed_devices, "network", "仓库", id="print-devices"),
    pytest.param(ScriptService, _seed_scripts, "python", "仓库", id="scripts"),
]


def _pair(service: type) -> tuple:
    list_name, count_name = ("list_print_devices", "count_print_devices") if service is PrintDeviceService else ("list_scripts", "count_scripts")
    return getattr(service, list_name), getattr(service, count_name)


@pytest.mark.asyncio
@pytest.mark.parametrize("service,seed,type_value,keyword", LIST_COUNT_PAIRS)
async def test_count_equals_full_list_under_every_filter(sqlite_models, service, seed, type_value, keyword):
    await sqlite_models(*MODEL_MODULES)
    await seed()
    list_rows, count_rows = _pair(service)
    filters = [
        {},
        {"type": type_value},
        {"is_active": False},
        {"keyword": keyword},
        {"type": type_value, "is_active": True, "keyword": keyword},
        {"keyword": "不存在的关键字"},
        {"type": type_value, "is_active": False, "keyword": "不存在的关键字"},
    ]
    for tenant_id in (TENANT, OTHER_TENANT):
        for current in filters:
            expected = len(await list_rows(tenant_id=tenant_id, skip=0, limit=1000, **current))
            assert await count_rows(tenant_id=tenant_id, **current) == expected, (tenant_id, current)


@pytest.mark.asyncio
@pytest.mark.parametrize("service,seed,type_value,keyword", LIST_COUNT_PAIRS)
async def test_count_excludes_other_tenants_and_soft_deleted_rows(sqlite_models, service, seed, type_value, keyword):
    await sqlite_models(*MODEL_MODULES)
    await seed()
    list_rows, count_rows = _pair(service)
    assert len(await list_rows(tenant_id=TENANT, skip=0, limit=1000)) == 4
    assert len(await list_rows(tenant_id=OTHER_TENANT, skip=0, limit=1000)) == 1
    assert await count_rows(tenant_id=TENANT) == 4
    assert await count_rows(tenant_id=OTHER_TENANT) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("service,seed,type_value,keyword", LIST_COUNT_PAIRS)
async def test_count_is_a_single_sql(sqlite_models, count_sql, service, seed, type_value, keyword):
    await sqlite_models(*MODEL_MODULES)
    await seed()
    _, count_rows = _pair(service)
    async with count_sql() as counter:
        total = await count_rows(tenant_id=TENANT, type=type_value, is_active=True, keyword=keyword)
    assert total == 1
    assert counter.count == 1, counter.statements
    assert "COUNT(" in counter.statements[0].upper()


# ---------------------------------------------------------------- 统计卡
@pytest.mark.asyncio
async def test_print_device_stats_match_row_flags_in_one_sql(sqlite_models, count_sql):
    await sqlite_models(*MODEL_MODULES)
    await _seed_devices()
    await PrintDevice.filter(code__in=["D-1", "D-4", "D-6"]).update(is_online=True)

    async with count_sql() as counter:
        stats = await PrintDeviceService.get_print_device_stats(TENANT)
    assert counter.count == 1, counter.statements
    # 租户 1：D-1 在线、D-2/D-3 离线（都启用）、D-4 停用；D-5 已删除、D-6 属别的租户，都不计
    assert stats == {"total": 4, "active": 3, "online": 1, "offline": 2}
    other = await PrintDeviceService.get_print_device_stats(OTHER_TENANT)
    assert other == {"total": 1, "active": 1, "online": 1, "offline": 0}


# ---------------------------------------------------------------- 路由
def _api_routes(module_path: str) -> list:
    return importlib.import_module(module_path).router.routes


COUNT_ROUTE_MODULES = [
    "core.api.print_devices.print_devices",
    "core.api.scripts.scripts",
    "core.api.print_templates.print_templates",
    "core.api.messages.message_templates",
]


def _get_paths(routes: list) -> list[str]:
    return [route.path for route in routes if "GET" in route.methods]


@pytest.mark.parametrize("module_path", COUNT_ROUTE_MODULES)
def test_count_route_is_matched_before_uuid_route(module_path):
    """FastAPI 按声明顺序匹配：/count 排在 /{uuid} 之后就永远匹配不到。"""
    paths = _get_paths(_api_routes(module_path))
    prefix = paths[0]
    assert f"{prefix}/count" in paths, paths
    assert paths.index(f"{prefix}/count") < paths.index(f"{prefix}/{{uuid}}"), paths


def test_print_device_stats_route_is_matched_before_uuid_route():
    paths = _get_paths(_api_routes("core.api.print_devices.print_devices"))
    prefix = paths[0]
    assert f"{prefix}/stats" in paths, paths
    assert paths.index(f"{prefix}/stats") < paths.index(f"{prefix}/{{uuid}}"), paths


@pytest.mark.parametrize("module_path", COUNT_ROUTE_MODULES)
def test_count_route_exposes_the_same_filters_as_list(module_path):
    """/count 的筛选参数必须与列表一致（少一个，页面显示的总数就和列表对不上）。"""
    routes = _api_routes(module_path)
    list_path = _get_paths(routes)[0]
    list_route, count_route = None, None
    for route in routes:
        if "GET" not in route.methods:
            continue
        if route.path.endswith("/count"):
            count_route = route
        elif route.path == list_path:
            list_route = route
    assert list_route is not None and count_route is not None
    assert count_route.response_model is CountResponse
    list_filters = set(inspect.signature(list_route.endpoint).parameters) - {"skip", "limit"}
    count_filters = set(inspect.signature(count_route.endpoint).parameters)
    assert list_filters == count_filters, (sorted(list_filters - count_filters), sorted(count_filters - list_filters))
