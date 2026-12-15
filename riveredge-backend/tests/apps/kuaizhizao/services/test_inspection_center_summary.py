"""质检中心汇总：五类检验单按站点日历日聚合，今日 / 本月 / 上月 / 近 7 日从同一份日合计里取。"""

from datetime import date, datetime, timezone
from decimal import Decimal

import pytest

from apps.kuaizhizao.services import finished_goods_inspection_service as service_module

NOW = datetime(2026, 12, 13, 5, 0, tzinfo=timezone.utc)  # 站点时间 2026-12-13 13:00（Asia/Shanghai）

# 表名 → [(站点日, 送检数量, 合格数量)]
ROWS_BY_TABLE = {
    "apps_kuaizhizao_incoming_inspections": [
        (date(2026, 11, 10), 10, 9),
        (date(2026, 12, 1), 10, 10),
        (date(2026, 12, 12), 4, 4),
        (date(2026, 12, 13), 2, 1),
    ],
    "apps_kuaizhizao_quality_patrols": [
        (date(2026, 12, 13), 1, 1),
        (date(2026, 12, 7), 3, 3),
        (date(2026, 10, 31), 5, 0),  # 早于上月：不计入任何窗口
    ],
}


class _FakeConnection:
    def __init__(self):
        self.calls: list[tuple[str, list]] = []

    async def execute_query_dict(self, sql: str, params: list) -> list[dict]:
        self.calls.append((sql, params))
        for table, rows in ROWS_BY_TABLE.items():
            if f'FROM "{table}"' in sql:
                return [
                    {"day": day, "total": Decimal(total), "qualified": Decimal(qualified)}
                    for day, total, qualified in rows
                ]
        return []


@pytest.fixture
def connection(monkeypatch) -> _FakeConnection:
    import core.utils.timezone_utils as tz_utils
    from tortoise import Tortoise

    fake = _FakeConnection()
    monkeypatch.setattr(tz_utils, "site_timezone_name", lambda: "Asia/Shanghai")
    monkeypatch.setattr(Tortoise, "get_connection", lambda *_args, **_kwargs: fake)
    monkeypatch.setattr(service_module, "resolve_business_datetime", lambda: NOW)
    return fake


@pytest.mark.asyncio
async def test_summary_sums_by_site_day_from_one_query_per_type(connection) -> None:
    data = await service_module.FinishedGoodsInspectionService().get_inspection_center_summary(7)

    # 今日：来料 2/1 + 巡检 1/1；本月：20/19；上月：10/9
    assert data["total_inspected_today"] == 3.0
    assert data["today_qualified_rate"] == 66.67
    assert data["month_qualified_rate"] == 95.0
    assert data["last_month_qualified_rate"] == 90.0
    assert [row["date"] for row in data["daily_pass_rate_trend"]] == [
        "2026-12-07",
        "2026-12-08",
        "2026-12-09",
        "2026-12-10",
        "2026-12-11",
        "2026-12-12",
        "2026-12-13",
    ]
    # 12-07 巡检 3/3、12-12 来料 4/4、今日 3/2；其余日子没有单据
    assert data["sparkline_rates"] == [100.0, 0.0, 0.0, 0.0, 0.0, 100.0, 66.67]

    # 每类一条 SQL，按站点日分组；只扫上月 1 日以来的行；租户、时区、截止时刻都走参数
    assert len(connection.calls) == 5
    for sql, params in connection.calls:
        assert "GROUP BY 1" in sql
        assert "AT TIME ZONE $3" in sql
        assert "inspection_time >= $2 AND inspection_time <= $4" in sql
        assert "deleted_at IS NULL" in sql
        assert params[0] == 7
        assert params[2] == "Asia/Shanghai"
        assert params[3] == NOW


@pytest.mark.asyncio
async def test_summary_of_a_tenant_without_records_is_all_zero(monkeypatch) -> None:
    import core.utils.timezone_utils as tz_utils
    from tortoise import Tortoise

    class _Empty:
        async def execute_query_dict(self, sql: str, params: list) -> list[dict]:
            return []

    monkeypatch.setattr(tz_utils, "site_timezone_name", lambda: "Asia/Shanghai")
    monkeypatch.setattr(Tortoise, "get_connection", lambda *_args, **_kwargs: _Empty())
    monkeypatch.setattr(service_module, "resolve_business_datetime", lambda: NOW)

    data = await service_module.FinishedGoodsInspectionService().get_inspection_center_summary(8)

    assert data["total_inspected_today"] == 0.0
    assert data["today_qualified_rate"] == 0.0
    assert data["month_qualified_rate"] == 0.0
    assert data["last_month_qualified_rate"] == 0.0
    assert data["sparkline_rates"] == [0.0] * 7
