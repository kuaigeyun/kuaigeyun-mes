"""AR/AP 列表与筛选合计共用同一套筛选条件（口径一致，禁止各自抄一份）。"""

import asyncio
from decimal import Decimal

from apps.kuaizhizao.finance.services import finance_service as svc_mod
from apps.kuaizhizao.finance.services.finance_service import (
    PayableService,
    ReceivableService,
)


class _RecordingQuery:
    """记录链式调用的全部条件；count / aggregate / offset 返回可控结果。"""

    def __init__(self, rows=None, totals=None):
        self._rows = rows or []
        self._totals = totals or {}
        self.calls = []
        self._aggregate_fields = None

    def _record(self, name, *args, **kwargs):
        self.calls.append((name, args, kwargs))
        return self

    def filter(self, *a, **kw):
        return self._record("filter", *a, **kw)

    def exclude(self, *a, **kw):
        return self._record("exclude", *a, **kw)

    def order_by(self, *a, **kw):
        return self._record("order_by", *a, **kw)

    def offset(self, *a, **kw):
        return self._record("offset", *a, **kw)

    def limit(self, *a, **kw):
        return self._record("limit", *a, **kw)

    def annotate(self, *a, **kw):
        return self._record("annotate", *a, **kw)

    async def count(self):
        return len(self._rows)

    async def aggregate(self, **kw):
        self._aggregate_fields = tuple(sorted(kw))
        return dict(self._totals)

    def __await__(self):
        # Tortoise 中 `await query` 取行；这里返回同一份可控结果
        async def _coro():
            return list(self._rows)

        return _coro().__await__()


COMMON_FILTERS = dict(
    status="未收款",
    customer_id=7,
    keyword="ACME",
    review_status="已审核",
    business_date_start="2026-01-01",
    business_date_end="2026-12-31",
    due_date_start="2026-02-01",
    aging_bucket="31_60",
    overdue_only=True,
    sort_field="total_amount",
    sort_order="asc",
)


def _filter_calls(query):
    """只比较「决定结果集」的条件调用，忽略分页/排序。"""
    skip = {"order_by", "offset", "limit"}
    return [c for c in query.calls if c[0] not in skip]


def _patch_service_model(monkeypatch, model_attr, rows, totals):
    created = []

    def fake_filter(**kwargs):
        q = _RecordingQuery(rows, totals)
        created.append(q)
        return q._record("filter", **kwargs)

    monkeypatch.setattr(svc_mod, model_attr, type("M", (), {"filter": staticmethod(fake_filter)}))
    return created


def _stub_list_post_processing(monkeypatch, response_cls_name):
    """列表取行之后的序列化 / 审批 enrichment 与「筛选口径」无关，打桩掉。"""
    import core.services.approval.audit_record_enricher as enricher

    async def fake_enrich(_tenant_id, _entity, items, viewer_id=None):
        return list(items)

    monkeypatch.setattr(enricher, "enrich_items", fake_enrich)
    monkeypatch.setattr(
        svc_mod,
        response_cls_name,
        type("Resp", (), {"model_validate": staticmethod(lambda row: row)}),
    )


def test_receivables_summary_uses_identical_filters_as_list(monkeypatch):
    rows = [object(), object(), object()]
    totals = {
        "total_amount": Decimal("300.00"),
        "received_amount": Decimal("120.50"),
        "remaining_amount": Decimal("179.50"),
    }
    created = _patch_service_model(monkeypatch, "Receivable", rows, totals)
    _stub_list_post_processing(monkeypatch, "ReceivableResponse")

    service = ReceivableService()
    list_filters = {k: v for k, v in COMMON_FILTERS.items() if k not in ("customer_id",)}
    list_filters["customer_id"] = COMMON_FILTERS["customer_id"]

    _, total = asyncio.run(service.list_receivables(1, 0, 20, **list_filters, viewer_id=1))
    summary = asyncio.run(service.summarize_receivables(1, **list_filters))

    assert total == 3
    assert summary == {"total": 3, **totals}
    assert len(created) == 2
    assert _filter_calls(created[0]) == _filter_calls(created[1]), "列表与合计的筛选条件必须逐条一致"


def test_payables_summary_uses_identical_filters_as_list(monkeypatch):
    rows = [object()]
    totals = {
        "total_amount": Decimal("1000.00"),
        "paid_amount": Decimal("400.00"),
        "remaining_amount": Decimal("600.00"),
    }
    created = _patch_service_model(monkeypatch, "Payable", rows, totals)
    _stub_list_post_processing(monkeypatch, "PayableResponse")
    # 应付列表取行后会按入库结算价税回写头表（对账修正）；与筛选口径无关，且测试不得写库
    import apps.kuaizhizao.finance.services.purchase_settlement as purchase_settlement

    async def no_align(_tenant_id, payables):
        return None

    monkeypatch.setattr(purchase_settlement, "align_payables_from_purchase_receipt_settlement", no_align)
    import apps.kuaizhizao.finance.services.finance_payment_terms as payment_terms

    async def no_terms(_tenant_id, payables):
        return None

    monkeypatch.setattr(payment_terms, "enrich_payable_payment_terms_fields", no_terms)

    service = PayableService()
    filters = dict(
        status="未付款",
        supplier_id=3,
        keyword="供应商",
        review_status="已审核",
        aging_bucket="over_90",
    )
    _, total = asyncio.run(service.list_payables(1, 0, 20, **filters, viewer_id=1))
    summary = asyncio.run(service.summarize_payables(1, **filters))

    assert total == 1
    assert summary == {"total": 1, **totals}
    assert len(created) == 2
    assert _filter_calls(created[0]) == _filter_calls(created[1]), "列表与合计的筛选条件必须逐条一致"


def test_summary_returns_zero_decimals_when_no_rows(monkeypatch):
    created = _patch_service_model(monkeypatch, "Receivable", [], {})
    service = ReceivableService()
    summary = asyncio.run(service.summarize_receivables(1))
    assert summary == {
        "total": 0,
        "total_amount": Decimal("0"),
        "received_amount": Decimal("0"),
        "remaining_amount": Decimal("0"),
    }
