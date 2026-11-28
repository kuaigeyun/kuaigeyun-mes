import pytest

from apps.kuaizhizao.finance.config.finance_settlement_contract import (
    PARTNER_STATEMENT_LINE_KIND_MATERIAL,
)
from apps.kuaizhizao.finance.services.partner_statement_line_service import (
    PartnerStatementLineService,
)


class _ExpandStubStatementSvc:
    call_count = 0

    async def get_statement_line_detail(self, tenant_id, doc_type, doc_id):
        type(self).call_count += 1
        return {
            "items": [
                {"id": 850, "source_line_id": 850, "material_code": "M1", "amount": 100},
                {"id": 851, "source_line_id": 851, "material_code": "M2", "amount": 50},
            ]
        }


@pytest.mark.asyncio
async def test_expand_skips_already_materialized_lines():
    """预览已是物料行时不得按单据头再次展开，否则会重复 source_line_id。"""
    _ExpandStubStatementSvc.call_count = 0
    svc = PartnerStatementLineService()
    stub = _ExpandStubStatementSvc()
    already = {
        "line_kind": PARTNER_STATEMENT_LINE_KIND_MATERIAL,
        "doc_type": "采购入库",
        "doc_id": 652,
        "source_doc_type": "purchase_receipt",
        "source_doc_id": 652,
        "source_line_id": 850,
        "statement_amount": 80,
    }
    out = await svc.expand_preview_lines_to_material_lines(1, [already], stub)
    assert len(out) == 1
    assert out[0]["source_line_id"] == 850
    assert _ExpandStubStatementSvc.call_count == 0


@pytest.mark.asyncio
async def test_expand_document_header_still_loads_detail():
    _ExpandStubStatementSvc.call_count = 0
    svc = PartnerStatementLineService()
    stub = _ExpandStubStatementSvc()
    header = {
        "doc_type": "采购入库",
        "doc_id": 652,
        "statement_amount": 60,
        "doc_amount": 150,
        "prior_stated_amount": 90,
        "amount_including_tax": 999,
    }
    out = await svc.expand_preview_lines_to_material_lines(1, [header], stub)
    assert len(out) == 2
    by_id = {r["source_line_id"]: r for r in out}
    assert by_id[850]["doc_amount"] == 100
    assert by_id[851]["doc_amount"] == 50
    assert by_id[850]["prior_stated_amount"] == 0
    assert "amount_including_tax" not in by_id[850]
    assert _ExpandStubStatementSvc.call_count == 1


@pytest.mark.asyncio
async def test_expand_material_line_uses_statement_basis_not_header_tax():
    """含税口径取行上已保存价税合计，不含税取未税；不得沿用单据头税额。"""
    svc = PartnerStatementLineService()

    class _TaxStub:
        async def get_statement_line_detail(self, tenant_id, doc_type, doc_id):
            return {
                "items": [
                    {
                        "id": 850,
                        "source_line_id": 850,
                        "material_code": "M1",
                        "amount": 6265.13,
                        "amount_excluding_tax": 6265.13,
                        "tax_amount": 814.47,
                        "amount_including_tax": 7079.60,
                    }
                ]
            }

    header = {
        "doc_type": "采购入库",
        "doc_id": 652,
        "doc_amount": 15929.20,
        "amount_excluding_tax": 14096.63,
        "tax_amount": 1832.57,
        "amount_including_tax": 15929.20,
    }
    inclusive = await svc.expand_preview_lines_to_material_lines(
        1, [header], _TaxStub(), "tax_inclusive"
    )
    exclusive = await svc.expand_preview_lines_to_material_lines(
        1, [header], _TaxStub(), "tax_exclusive"
    )
    assert inclusive[0]["doc_amount"] == 7079.60
    assert inclusive[0]["amount_including_tax"] == 7079.60
    assert inclusive[0]["tax_amount"] == 814.47
    assert exclusive[0]["doc_amount"] == 6265.13
    assert exclusive[0]["amount_excluding_tax"] == 6265.13