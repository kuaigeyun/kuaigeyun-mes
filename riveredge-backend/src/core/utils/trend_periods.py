"""指标卡趋势的日期区间：近 N 天、近 N 个月（含当天 / 当月），最早在前。"""

from __future__ import annotations

from datetime import date, timedelta


def recent_days(today: date, span: int = 7) -> list[date]:
    """近 span 天（含今天）。"""
    return [today - timedelta(days=offset) for offset in range(span - 1, -1, -1)]


def recent_months(today: date, span: int = 7) -> list[tuple[str, date, date]]:
    """近 span 个月（含当月）的 (年-月, 月初, 月末)。"""
    months: list[tuple[str, date, date]] = []
    for offset in range(span - 1, -1, -1):
        month = today.month - offset
        year = today.year
        while month <= 0:
            month += 12
            year -= 1
        next_month_first = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
        months.append((f"{year}-{month:02d}", date(year, month, 1), next_month_first - timedelta(days=1)))
    return months
