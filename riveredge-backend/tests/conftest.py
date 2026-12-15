"""全局测试夹具。

进程内 TTL 缓存（权限版本、有效访问对象、PG 缓存表的 L1、租户配置等）统一登记在
``core.utils.process_cache``。每个用例前后各清一次，避免同一进程内跨用例串味——
例如用例 A 读到的权限版本被用例 B 当成现状。业务代码里新增进程内缓存时在该处登记即可。
"""

import pytest


@pytest.fixture(autouse=True)
def _clear_process_caches():
    from core.utils.process_cache import clear_all_process_caches

    clear_all_process_caches()
    yield
    clear_all_process_caches()
