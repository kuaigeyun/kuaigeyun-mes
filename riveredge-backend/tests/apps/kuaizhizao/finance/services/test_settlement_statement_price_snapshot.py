"""批次 6-4：核销快照、对账单表头快照与定价行税率口径的纯逻辑用例（不连库）。"""

import pytest

from apps.kuaizhizao.finance.services.settlement_snapshot import (
    settlement_snapshot_from_debit_doc,
)


pytestmark = pytest.mark.asyncio


class _DebitDoc:
    def __init__(self, **kwargs):
        self.exchange_rate = None
        self.department_id = None
        self.department_name = None
        self.salesman_id = None
        self.salesman_name = None
        self.buyer_id = None
        self.buyer_name = None
        for key, value in kwargs.items():
            setattr(self, key, value)


async def test_snapshot_from_receivable_takes_salesman_and_rate():
    doc = _DebitDoc(
        exchange_rate="6.5",
        department_id=2,
        department_name="销售部",
        salesman_id=7,
        salesman_name="张三",
    )
    result = settlement_snapshot_from_debit_doc(doc)
    assert result["exchange_rate"] is not None
    assert result["department_id"] == 2
    assert result["staff_id"] == 7
    assert result["staff_name"] == "张三"


async def test_snapshot_from_payable_takes_buyer():
    doc = _DebitDoc(
        exchange_rate="1",
        department_id=3,
        department_name="采购部",
        buyer_id=9,
        buyer_name="李四",
    )
    result = settlement_snapshot_from_debit_doc(doc)
    assert result["staff_id"] == 9
    assert result["staff_name"] == "李四"


async def test_snapshot_zero_rate_and_missing_staff_stay_empty():
    doc = _DebitDoc(exchange_rate=0, buyer_id=None)
    result = settlement_snapshot_from_debit_doc(doc)
    assert result["exchange_rate"] is None
    assert result["staff_id"] is None
    assert result["staff_name"] is None


async def test_snapshot_department_falls_back_to_operator(monkeypatch):
    from apps.kuaizhizao.finance.services import settlement_snapshot as snap

    doc = _DebitDoc(exchange_rate="1")
    captured = {}

    async def fake_resolve(**kwargs):
        captured.update(kwargs)
        return {"department_id": 5, "department_name": "财务部"}

    monkeypatch.setattr(snap, "resolve_department_snapshot", fake_resolve)
    result = await snap.settlement_snapshot_kwargs(doc, operator_id=42)
    assert captured["fallback_user_id"] == 42
    assert result["department_id"] == 5
    assert result["department_name"] == "财务部"
    assert result["staff_id"] is None


async def test_statement_line_persists_tax_split():
    """replace_statement_lines 应把预览行上的未税 / 税额 / 税率落列。"""
    from tortoise import Tortoise

    from apps.kuaizhizao.finance.models.partner_statement import PartnerStatement
    from apps.kuaizhizao.finance.services.partner_statement_line_service import (
        PartnerStatementLineService,
    )

    await Tortoise.init(db_url="sqlite://:memory:", modules={"models": ["apps.kuaizhizao.finance.models"]})
    await Tortoise.generate_schemas()
    try:
        statement = await PartnerStatement.create(
            tenant_id=1,
            statement_code="DZTEST-1",
            partner_id=1,
            partner_name="客户",
            partner_type="Customer",
            statement_period="2026-12",
            start_date="2026-12-01",
            end_date="2026-12-31",
            opening_balance=0,
            debit_total=100,
            credit_total=0,
            closing_balance=100,
        )
        svc = PartnerStatementLineService()
        await svc.replace_statement_lines(
            1,
            statement,
            [
                {
                    "line_kind": "material",
                    "source_doc_type": "purchase_receipt",
                    "source_doc_id": 11,
                    "source_line_id": 22,
                    "doc_code": "PR-1",
                    "tax_rate": 13,
                    "amount_excluding_tax": 88.0,
                    "tax_amount": 11.44,
                    "doc_amount": 100.0,
                    "statement_amount": 100.0,
                    "remaining_amount": 100.0,
                }
            ],
            amount_basis="tax_inclusive",
        )
        rows = await statement.statement_lines.all()
        row = rows[0]
        assert float(row.tax_rate) == 13
        assert float(row.untaxed_amount) == 88
        assert float(row.tax_amount) == 11.44
        dicts = await svc.list_line_dicts(1, statement.id)
        assert dicts[0]["tax_rate"] == 13
        assert dicts[0]["untaxed_amount"] == 88
        assert dicts[0]["tax_amount"] == 11.44
    finally:
        await Tortoise.close_connections()
