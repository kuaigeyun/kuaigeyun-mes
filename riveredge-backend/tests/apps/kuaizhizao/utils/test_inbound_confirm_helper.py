from datetime import date, datetime, timezone

from apps.kuaizhizao.utils.inbound_confirm_helper import (
    resolve_inbound_ledger_production_date,
    resolve_stock_restore_ledger_production_date,
)


def test_resolve_stock_restore_ledger_production_date_prefers_line_time():
    line = datetime(2026, 3, 15, 10, 0, 0, tzinfo=timezone.utc)
    header = datetime(2026, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
    got = resolve_stock_restore_ledger_production_date(line_time=line, header_time=header)
    assert got.year == 2026 and got.month == 3 and got.day == 15


def test_resolve_stock_restore_ledger_production_date_fallback_when_all_empty():
    got = resolve_stock_restore_ledger_production_date()
    assert got is not None


def test_resolve_inbound_ledger_production_date_prefers_line_manufacturing_date():
    receipt_day = date(2026, 12, 6)
    # 行上记了生产日期（date / datetime / 字符串）：用行上的，不被入库当天顶替
    assert resolve_inbound_ledger_production_date(
        line_manufacturing_date=date(2026, 10, 1), receipt_date=receipt_day
    ) == date(2026, 10, 1)
    assert resolve_inbound_ledger_production_date(
        line_manufacturing_date=datetime(2026, 10, 2, 8, 0, 0), receipt_date=receipt_day
    ) == date(2026, 10, 2)
    assert resolve_inbound_ledger_production_date(
        line_manufacturing_date="2026-10-03", receipt_date=receipt_day
    ) == date(2026, 10, 3)


def test_resolve_inbound_ledger_production_date_falls_back_to_receipt_day():
    receipt_day = date(2026, 12, 6)
    assert resolve_inbound_ledger_production_date(receipt_date=receipt_day) == receipt_day
    assert resolve_inbound_ledger_production_date(line_manufacturing_date="  ", receipt_date=receipt_day) == receipt_day
    assert resolve_inbound_ledger_production_date() is None