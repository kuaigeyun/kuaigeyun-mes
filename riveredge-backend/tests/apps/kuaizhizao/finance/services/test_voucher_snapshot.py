"""收 / 付款单表头快照与加载明细行（批次 6-2）：来源单据解析、取值顺序、多张来源须一致、更新只改传了的。"""

from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.finance.services import finance_voucher_snapshot as snap
from apps.kuaizhizao.finance.services import voucher_pull_lines as lines
from infra.exceptions.exceptions import BusinessLogicError, ValidationError

_D = Decimal
_MOD = "apps.kuaizhizao.finance.services.finance_voucher_snapshot"


def _receivable(**overrides):
    base = dict(
        id=11, currency_code="CNY", exchange_rate=_D("1"), due_date=date(2026, 12, 31),
        department_id=3, department_name="销售部", salesman_id=8, salesman_name="赵业务",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _payable(**overrides):
    base = dict(
        id=21, currency_code="CNY", exchange_rate=_D("1"), due_date=date(2026, 12, 20),
        department_id=4, department_name="采购部", buyer_id=9, buyer_name="钱采购",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


@pytest.fixture
def base_currency_cny():
    with patch(
        "apps.kuaizhizao.finance.utils.base_currency.read_tenant_base_currency",
        new=AsyncMock(return_value="CNY"),
    ):
        yield


def _sources(*headers):
    """把来源单据的读取换成固定返回（None 表示读不到来源）。"""
    present = [h for h in headers if h is not None]
    return patch(f"{_MOD}.load_voucher_sources", new=AsyncMock(return_value=present))


def _partner(**overrides):
    return patch(f"{_MOD}._partner_defaults", new=AsyncMock(return_value=snap.SourceVoucherHeader(**overrides)))


# ── 来源单据 → 表头信息（纯映射） ──


def test_source_header_maps_receivable_and_payable_with_their_own_staff_columns():
    ar = snap.voucher_source_header("receivable", _receivable())
    assert (ar.currency_code, ar.exchange_rate, ar.due_date) == ("CNY", _D("1"), date(2026, 12, 31))
    assert (ar.staff_id, ar.staff_name) == (8, "赵业务")
    ap = snap.voucher_source_header("payable", _payable())
    assert (ap.staff_id, ap.staff_name, ap.due_date) == (9, "钱采购", date(2026, 12, 20))


def test_source_header_maps_order_application_and_source_voucher():
    order = snap.voucher_source_header(
        "purchase_order",
        SimpleNamespace(currency="USD", exchange_rate=_D("7.1"), department_id=4, department_name="采购部", buyer_id=9, buyer_name="钱采购"),
    )
    assert (order.currency_code, order.exchange_rate, order.due_date) == ("USD", _D("7.1"), None)
    application = snap.voucher_source_header(
        "payment_application",
        SimpleNamespace(currency="USD", exchange_rate=_D("7.2"), expected_payment_date=date(2026, 12, 25),
                        department_id=4, department_name="采购部", buyer_id=9, buyer_name="钱采购"),
    )
    assert application.due_date == date(2026, 12, 25)
    source_voucher = snap.voucher_source_header(
        "receipt",
        SimpleNamespace(currency_code="USD", exchange_rate=_D("7.1"), due_date=date(2026, 12, 31),
                        department_id=3, department_name="销售部", salesman_id=8, salesman_name="赵业务",
                        counterparty_account_name="甲客户", counterparty_bank_name="工行", counterparty_bank_account="6222"),
    )
    assert (source_voucher.staff_id, source_voucher.counterparty_bank_account) == (8, "6222")


def test_source_header_is_none_without_document_or_known_type():
    assert snap.voucher_source_header("receivable", None) is None
    assert snap.voucher_source_header("unknown_type", _receivable()) is None


# ── 多张来源须一致 ──


def test_agree_keeps_single_header_and_drops_disagreeing_values():
    one = snap.voucher_source_header("receivable", _receivable())
    assert snap.agree_voucher_source_headers([one]) is one
    same = snap.agree_voucher_source_headers([one, snap.voucher_source_header("receivable", _receivable(id=12))])
    assert (same.department_id, same.department_name) == (3, "销售部")
    assert (same.staff_id, same.staff_name) == (8, "赵业务")
    assert same.due_date == date(2026, 12, 31)

    other = snap.voucher_source_header(
        "receivable", _receivable(id=13, department_id=5, department_name="华东销售部", due_date=date(2027, 1, 15))
    )
    mixed = snap.agree_voucher_source_headers([one, other])
    assert mixed.currency_code == "CNY"
    assert (mixed.department_id, mixed.department_name) == (None, None)
    assert (mixed.staff_id, mixed.staff_name) == (8, "赵业务")
    assert mixed.due_date is None


def test_agree_treats_missing_value_in_one_source_as_not_agreed():
    one = snap.voucher_source_header("receivable", _receivable())
    no_staff = snap.voucher_source_header("receivable", _receivable(id=12, salesman_id=None, salesman_name=None))
    agreed = snap.agree_voucher_source_headers([one, no_staff])
    assert (agreed.staff_id, agreed.staff_name) == (None, None)


def test_agree_pairs_id_and_name_separately():
    one = snap.voucher_source_header("receivable", _receivable())
    renamed = snap.voucher_source_header("receivable", _receivable(id=12, salesman_name="赵业务（旧名）"))
    agreed = snap.agree_voucher_source_headers([one, renamed])
    assert (agreed.staff_id, agreed.staff_name) == (None, None)


@pytest.mark.asyncio
async def test_preview_header_rejects_mixed_source_currencies_before_the_form_is_filled():
    headers = [
        snap.voucher_source_header("payable", _payable()),
        snap.voucher_source_header(
            "payable", _payable(id=22, currency_code="USD", exchange_rate=_D("7.1"))
        ),
    ]
    with _sources(*headers), pytest.raises(BusinessLogicError, match="一张付款单的来源单据币种不一致"):
        await snap.voucher_source_header_fields(
            1, kind="payment", source_type="payable", source_ids=[21, 22]
        )
    with _sources(headers[0]):
        fields = await snap.voucher_source_header_fields(
            1, kind="payment", source_type="payable", source_ids=[21]
        )
    assert fields == {
        "currency_code": "CNY", "exchange_rate": _D("1"), "due_date": date(2026, 12, 20),
        "department_id": 4, "department_name": "采购部", "buyer_id": 9, "buyer_name": "钱采购",
    }


# ── 建单快照：取值顺序 ──


@pytest.mark.asyncio
async def test_snapshot_takes_everything_from_the_source_and_operator_from_creator(base_currency_cny):
    with _sources(snap.voucher_source_header("receivable", _receivable())), _partner():
        out = await snap.resolve_voucher_snapshot(
            1, kind="receipt", partner_id=5, sources=[("receivable", 11)],
            operator_user=SimpleNamespace(id=77, full_name="经办甲", username="jingban"),
        )
    assert out == {
        "currency_code": "CNY", "exchange_rate": _D("1"), "due_date": date(2026, 12, 31),
        "department_id": 3, "department_name": "销售部", "salesman_id": 8, "salesman_name": "赵业务",
        "operator_id": 77, "operator_name": "经办甲",
    }


@pytest.mark.asyncio
async def test_snapshot_falls_back_to_partner_then_base_currency_and_partner_staff(base_currency_cny):
    with _sources(), _partner(currency_code=None, staff_id=8, staff_name="赵业务"):
        out = await snap.resolve_voucher_snapshot(1, kind="receipt", partner_id=5)
    assert out["currency_code"] == "CNY"
    assert (out["salesman_id"], out["salesman_name"]) == (8, "赵业务")
    assert out["operator_id"] is None


@pytest.mark.asyncio
async def test_snapshot_rejects_mixed_source_currencies(base_currency_cny):
    headers = [
        snap.voucher_source_header("receivable", _receivable()),
        snap.voucher_source_header("receivable", _receivable(id=12, currency_code="USD")),
    ]
    with _sources(*headers), _partner(), pytest.raises(BusinessLogicError, match="币种不一致"):
        await snap.resolve_voucher_snapshot(1, kind="receipt", partner_id=5)


@pytest.mark.asyncio
async def test_snapshot_rejects_explicit_currency_that_differs_from_source(base_currency_cny):
    with _sources(snap.voucher_source_header("receivable", _receivable(currency_code="USD", exchange_rate=_D("7.1")))), _partner():
        with pytest.raises(BusinessLogicError, match="与来源单据币种 USD 不一致"):
            await snap.resolve_voucher_snapshot(
                1, kind="receipt", partner_id=5, explicit={"currency_code": "cny"}
            )
        same = await snap.resolve_voucher_snapshot(
            1, kind="receipt", partner_id=5, explicit={"currency_code": "usd"}
        )
    assert (same["currency_code"], same["exchange_rate"]) == ("USD", _D("7.1"))


@pytest.mark.asyncio
async def test_snapshot_exchange_rate_order_explicit_then_source_then_lookup(base_currency_cny):
    usd = snap.voucher_source_header("receivable", _receivable(currency_code="USD", exchange_rate=_D("7.1")))
    with _sources(usd), _partner(), patch(
        "apps.kuaizhizao.finance.services.exchange_rate_service.ExchangeRateService.lookup_rate",
        new=AsyncMock(return_value=(True, _D("7.3"), "USD")),
    ) as lookup:
        explicit = await snap.resolve_voucher_snapshot(
            1, kind="receipt", partner_id=5, explicit={"exchange_rate": _D("7.2")}
        )
        from_source = await snap.resolve_voucher_snapshot(1, kind="receipt", partner_id=5)
        lookup.assert_not_awaited()
        # 两张来源汇率不一致：查收 / 付款日当天的汇率
        disagree = [usd, snap.voucher_source_header("receivable", _receivable(id=12, currency_code="USD", exchange_rate=_D("7.4")))]
        with _sources(*disagree):
            looked_up = await snap.resolve_voucher_snapshot(
                1, kind="receipt", partner_id=5, voucher_date=date(2026, 12, 7)
            )
    assert (explicit["exchange_rate"], from_source["exchange_rate"], looked_up["exchange_rate"]) == (_D("7.2"), _D("7.1"), _D("7.3"))
    assert lookup.await_count == 1
    assert lookup.await_args.kwargs["as_of_date"] == date(2026, 12, 7)


@pytest.mark.asyncio
async def test_snapshot_base_currency_rate_is_one_even_for_foreign_source_partner(base_currency_cny):
    with _sources(), _partner(currency_code="CNY", exchange_rate=_D("9")):
        out = await snap.resolve_voucher_snapshot(1, kind="payment", partner_id=6)
    assert (out["currency_code"], out["exchange_rate"]) == ("CNY", _D("1"))


@pytest.mark.asyncio
async def test_snapshot_staff_disagrees_across_sources_then_partner_staff_wins(base_currency_cny):
    headers = [
        snap.voucher_source_header("payable", _payable()),
        snap.voucher_source_header("payable", _payable(id=22, buyer_id=10, buyer_name="孙采购")),
    ]
    with _sources(*headers), _partner(staff_id=11, staff_name="周采购"):
        out = await snap.resolve_voucher_snapshot(1, kind="payment", partner_id=6)
    assert (out["buyer_id"], out["buyer_name"]) == (11, "周采购")
    # 部门两张来源一致，照带
    assert (out["department_id"], out["department_name"]) == (4, "采购部")


@pytest.mark.asyncio
async def test_snapshot_explicit_staff_id_resolves_name_from_user_master(base_currency_cny):
    user = SimpleNamespace(id=30, full_name="李业务", username="liyewu")
    with _sources(snap.voucher_source_header("receivable", _receivable())), _partner(), patch(
        "infra.services.user_service.UserService.get_user_by_id", new=AsyncMock(return_value=user)
    ):
        out = await snap.resolve_voucher_snapshot(
            1, kind="receipt", partner_id=5, explicit={"salesman_id": 30}
        )
        cleared = await snap.resolve_voucher_snapshot(
            1, kind="receipt", partner_id=5, explicit={"salesman_id": None}
        )
    assert (out["salesman_id"], out["salesman_name"]) == (30, "李业务")
    assert (cleared["salesman_id"], cleared["salesman_name"]) == (None, None)


@pytest.mark.asyncio
async def test_snapshot_explicit_staff_id_must_exist(base_currency_cny):
    with _sources(snap.voucher_source_header("receivable", _receivable())), _partner(), patch(
        "infra.services.user_service.UserService.get_user_by_id", new=AsyncMock(return_value=None)
    ), pytest.raises(ValidationError, match="业务员不存在"):
        await snap.resolve_voucher_snapshot(1, kind="receipt", partner_id=5, explicit={"salesman_id": 999})


@pytest.mark.asyncio
async def test_snapshot_explicit_department_takes_master_name_and_rejects_unknown(base_currency_cny):
    department = SimpleNamespace(id=3, name="销售一部")
    with _sources(snap.voucher_source_header("receivable", _receivable())), _partner(), patch(
        "core.models.department.Department.get_or_none", new=AsyncMock(return_value=department)
    ):
        out = await snap.resolve_voucher_snapshot(1, kind="receipt", partner_id=5, explicit={"department_id": 3})
        cleared = await snap.resolve_voucher_snapshot(1, kind="receipt", partner_id=5, explicit={"department_id": None})
    assert (out["department_id"], out["department_name"]) == (3, "销售一部")
    assert (cleared["department_id"], cleared["department_name"]) == (None, None)


@pytest.mark.asyncio
async def test_snapshot_operator_by_user_id_lookup_and_explicit_override(base_currency_cny):
    user = SimpleNamespace(id=30, full_name="李经办", username="lijingban")
    with _sources(snap.voucher_source_header("receivable", _receivable())), _partner(), patch(
        "infra.services.user_service.UserService.get_user_by_id", new=AsyncMock(return_value=user)
    ):
        by_id = await snap.resolve_voucher_snapshot(1, kind="receipt", partner_id=5, operator_user_id=30)
        explicit = await snap.resolve_voucher_snapshot(
            1, kind="receipt", partner_id=5, operator_user_id=30, explicit={"operator_id": 30}
        )
    assert (by_id["operator_id"], by_id["operator_name"]) == (30, "李经办")
    assert (explicit["operator_id"], explicit["operator_name"]) == (30, "李经办")


@pytest.mark.asyncio
async def test_snapshot_explicit_due_date_wins_including_null_for_refunds(base_currency_cny):
    with _sources(snap.voucher_source_header("receipt", SimpleNamespace(
        currency_code="CNY", exchange_rate=_D("1"), due_date=date(2026, 12, 31),
        department_id=3, department_name="销售部", salesman_id=8, salesman_name="赵业务",
    ))), _partner():
        out = await snap.resolve_voucher_snapshot(
            1, kind="receipt", partner_id=5, explicit={"due_date": None}
        )
    assert out["due_date"] is None
    assert out["currency_code"] == "CNY"


# ── 退款单对方账户 ──


def test_refund_counterparty_request_first_then_source_and_hidden_clears():
    agreed = snap.SourceVoucherHeader(
        counterparty_account_name="甲客户", counterparty_bank_name="工行", counterparty_bank_account="6222"
    )
    carried = snap.refund_counterparty_fields(agreed, {"counterparty_account_name": "  "})
    assert carried == {
        "counterparty_account_name": "甲客户", "counterparty_bank_name": "工行", "counterparty_bank_account": "6222"
    }
    explicit = snap.refund_counterparty_fields(agreed, {"counterparty_account_name": "乙客户"})
    assert explicit["counterparty_account_name"] == "乙客户"
    assert snap.refund_counterparty_fields(agreed, {}, hidden=True) == {
        "counterparty_account_name": None, "counterparty_bank_name": None, "counterparty_bank_account": None
    }


def test_split_snapshot_input_removes_snapshot_keys_from_update_payload():
    update_data = {"notes": "x", "department_id": 3, "currency_code": "USD", "exchange_rate": None, "buyer_name": "钱采购"}
    assert snap.split_voucher_snapshot_input(update_data, kind="payment") == {
        "department_id": 3, "currency_code": "USD", "exchange_rate": None, "buyer_name": "钱采购"
    }
    assert update_data == {"notes": "x"}
    # 收款单没有采购员列：不动的键留在原载荷里
    receipt_update = {"buyer_name": "钱采购", "salesman_id": 8}
    assert snap.split_voucher_snapshot_input(receipt_update, kind="receipt") == {"salesman_id": 8}
    assert receipt_update == {"buyer_name": "钱采购"}


# ── 更新：只改传了的 ──


@pytest.mark.asyncio
async def test_update_pairs_ids_with_names_and_ignores_untouched_fields(base_currency_cny):
    user = SimpleNamespace(id=30, full_name="李经办", username="lijingban")
    department = SimpleNamespace(id=3, name="销售一部")
    current = SimpleNamespace(id=500, currency_code="CNY", receipt_date=date(2026, 12, 7))
    with patch("infra.services.user_service.UserService.get_user_by_id", new=AsyncMock(return_value=user)), patch(
        "core.models.department.Department.get_or_none", new=AsyncMock(return_value=department)
    ):
        out = await snap.resolve_voucher_snapshot_references(
            1, kind="receipt", current=current,
            explicit={"salesman_id": 30, "operator_id": 30, "department_id": 3, "due_date": None},
        )
    assert out == {
        "salesman_id": 30, "salesman_name": "李经办", "operator_id": 30, "operator_name": "李经办",
        "department_id": 3, "department_name": "销售一部", "due_date": None,
    }
    assert await snap.resolve_voucher_snapshot_references(1, kind="receipt", current=current, explicit={}) == {}


@pytest.mark.asyncio
async def test_update_currency_is_checked_against_new_sources_and_rate_recomputed(base_currency_cny):
    current = SimpleNamespace(id=500, currency_code="CNY", exchange_rate=_D("1"), payment_date=date(2026, 12, 7))
    usd = snap.SourceVoucherHeader(currency_code="USD", exchange_rate=_D("7.1"))
    with patch(f"{_MOD}.load_voucher_sources", new=AsyncMock(return_value=[usd])):
        out = await snap.resolve_voucher_snapshot_references(
            1, kind="payment", current=current, explicit={"currency_code": "USD"}, new_sources=[("payable", 21)]
        )
        with pytest.raises(BusinessLogicError, match="与来源单据币种 USD 不一致"):
            await snap.resolve_voucher_snapshot_references(
                1, kind="payment", current=current, explicit={"currency_code": "CNY"}, new_sources=[("payable", 21)]
            )
    assert out == {"currency_code": "USD", "exchange_rate": _D("7.1")}


@pytest.mark.asyncio
async def test_update_rate_only_or_empty_rate(base_currency_cny):
    current = SimpleNamespace(id=500, currency_code="CNY", exchange_rate=_D("1"))
    assert await snap.resolve_voucher_snapshot_references(
        1, kind="receipt", current=current, explicit={"exchange_rate": _D("2")}
    ) == {"exchange_rate": _D("2")}
    # 汇率传空 = 不改
    assert await snap.resolve_voucher_snapshot_references(
        1, kind="receipt", current=current, explicit={"exchange_rate": None}
    ) == {}


@pytest.mark.asyncio
async def test_update_rejects_empty_currency(base_currency_cny):
    current = SimpleNamespace(id=500, currency_code="CNY")
    with pytest.raises(BusinessLogicError, match="币种不能为空"):
        await snap.resolve_voucher_snapshot_references(1, kind="receipt", current=current, explicit={"currency_code": ""})


# ── 加载明细行 ──


def test_line_numbers_sequential_unless_every_line_carries_a_unique_one():
    sequential = [{"source_type": "receivable", "source_id": 1}, {"source_type": "receivable", "source_id": 2}]
    assert lines.resolve_pull_line_numbers(sequential, _dict_field) == [1, 2]
    explicit = [{"line_no": 3}, {"line_no": 1}]
    assert lines.resolve_pull_line_numbers(explicit, _dict_field) == [3, 1]
    partly = [{"line_no": 2}, {}]
    assert lines.resolve_pull_line_numbers(partly, _dict_field) == [1, 2]
    with pytest.raises(BusinessLogicError, match="行号重复"):
        lines.resolve_pull_line_numbers([{"line_no": 2}, {"line_no": 2}], _dict_field)
    with pytest.raises(BusinessLogicError, match="正整数"):
        lines.resolve_pull_line_numbers([{"line_no": 0}], _dict_field)


def _dict_field(line, key, default=None):
    return line.get(key, default)


def test_line_object_values_follow_source_type_and_carry_order_line_snapshot():
    order_line = {
        "source_line_id": "501", "material_name": " 轴承 ", "material_spec": "6205", "quantity": "10.5",
        "material_unit": "个", "notes": " 首付款 ", "line_kind": None,
    }
    assert lines.pull_line_object_values("sales_order", order_line, _dict_field) == {
        "line_kind": "prepayment", "source_line_id": 501, "material_name": "轴承", "material_spec": "6205",
        "quantity": _D("10.5"), "material_unit": "个", "notes": "首付款",
    }
    goods = lines.pull_line_object_values("receivable", {"amount": 1}, _dict_field)
    assert goods == {
        "line_kind": "goods", "source_line_id": None, "material_name": None, "material_spec": None,
        "quantity": None, "material_unit": None, "notes": None,
    }
    named = lines.pull_line_object_values("receivable", {"line_kind": "goods"}, _dict_field)
    assert named["line_kind"] == "goods"


@pytest.mark.asyncio
async def test_settled_by_source_groups_active_settlements_in_one_query():
    captured = {}

    class _Rows:
        def __init__(self, rows):
            self._rows = rows

        def __await__(self):
            async def _run():
                return self._rows

            return _run().__await__()

    class _Query:
        def annotate(self, **kwargs):
            return self

        def group_by(self, *columns):
            captured["group_by"] = columns
            return self

        def values(self, *names):
            captured["names"] = names
            return _Rows([
                {"debit_doc_id": 11, "settled": _D("60.00")},
                {"debit_doc_id": 12, "settled": None},
            ])

    def _filter(**kwargs):
        captured["filter"] = kwargs
        return _Query()

    with patch("apps.kuaizhizao.finance.models.settlement.SettlementRecord.filter", new=_filter):
        out = await lines.sum_settled_by_source(
            1, kind="receipt", voucher_id=500, source_type="receivable", source_ids=[12, 11, 11]
        )
    assert out == {11: _D("60.00"), 12: _D("0")}
    assert captured["filter"] == {
        "tenant_id": 1, "credit_doc_type": "Receipt", "credit_doc_id": 500,
        "debit_doc_type": "Receivable", "debit_doc_id__in": [11, 12], "is_active": True, "deleted_at__isnull": True,
    }
    assert captured["group_by"] == ("debit_doc_id",)
    assert captured["names"] == ("debit_doc_id", "settled")


@pytest.mark.asyncio
async def test_settled_by_source_skips_query_without_sources():
    with patch(
        "apps.kuaizhizao.finance.models.settlement.SettlementRecord.filter",
        new=AsyncMock(side_effect=AssertionError("不应查询")),
    ):
        assert await lines.sum_settled_by_source(1, kind="receipt", voucher_id=500, source_type="receivable", source_ids=[]) == {}
