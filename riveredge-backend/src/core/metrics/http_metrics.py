"""HTTP request metrics exported for Prometheus scraping."""

from __future__ import annotations

import sys
import threading

from prometheus_client import Counter, Gauge, Histogram

SLOW_API_THRESHOLD_MS = 1000

HTTP_REQUEST_DURATION = Histogram(
    "riveredge_http_request_duration_seconds",
    "HTTP request latency in seconds for /api routes",
    ["method", "path"],
    buckets=(0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0),
)

HTTP_REQUESTS_TOTAL = Counter(
    "riveredge_http_requests_total",
    "Total HTTP requests for /api routes",
    ["method", "path", "status"],
)

HTTP_SLOW_REQUESTS_TOTAL = Counter(
    "riveredge_http_slow_requests_total",
    "HTTP requests exceeding the slow API threshold",
    ["method", "path"],
)

PROCESS_RSS_BYTES = Gauge(
    "riveredge_process_rss_bytes",
    "Resident set size of this API process, in bytes",
)

API_REQUESTS_IN_FLIGHT = Gauge(
    "riveredge_api_requests_in_flight",
    "In-flight /api requests in this process",
)

DB_POOL_CONNECTIONS = Gauge(
    "riveredge_db_pool_connections",
    "This process default database pool: in use, idle, and max size",
    ["state"],
)

_inflight = 0
_inflight_lock = threading.Lock()


def read_process_rss_bytes() -> int:
    """本进程常驻内存。Windows 读工作集，Linux 读 ru_maxrss（千字节）。"""
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class _ProcessMemoryCounters(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        counters = _ProcessMemoryCounters()
        counters.cb = ctypes.sizeof(_ProcessMemoryCounters)
        psapi = ctypes.WinDLL("psapi", use_last_error=True)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        get_process_memory_info = psapi.GetProcessMemoryInfo
        get_process_memory_info.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(_ProcessMemoryCounters),
            wintypes.DWORD,
        ]
        get_process_memory_info.restype = wintypes.BOOL
        ok = get_process_memory_info(
            kernel32.GetCurrentProcess(),
            ctypes.byref(counters),
            counters.cb,
        )
        if not ok:
            raise OSError(ctypes.get_last_error(), "GetProcessMemoryInfo failed")
        return int(counters.WorkingSetSize)

    import resource

    rss = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
    if sys.platform == "darwin":
        return rss
    return rss * 1024


def api_request_enter() -> None:
    global _inflight
    with _inflight_lock:
        _inflight += 1
        API_REQUESTS_IN_FLIGHT.set(_inflight)


def api_request_exit() -> None:
    global _inflight
    with _inflight_lock:
        _inflight = max(_inflight - 1, 0)
        API_REQUESTS_IN_FLIGHT.set(_inflight)


def api_requests_in_flight() -> int:
    with _inflight_lock:
        return _inflight


def refresh_runtime_gauges() -> dict:
    """把 RSS 和连接池占用写入 Gauge，并返回当前快照。在途请求由进出请求时更新。"""
    rss = read_process_rss_bytes()
    PROCESS_RSS_BYTES.set(rss)

    from infra.infrastructure.database.database import read_default_pool_occupancy

    pool = read_default_pool_occupancy()
    if pool is not None:
        DB_POOL_CONNECTIONS.labels(state="in_use").set(pool["in_use"])
        DB_POOL_CONNECTIONS.labels(state="idle").set(pool["idle"])
        DB_POOL_CONNECTIONS.labels(state="max").set(pool["max"])

    return {
        "rss_bytes": rss,
        "api_requests_in_flight": api_requests_in_flight(),
        "db_pool": pool,
    }
