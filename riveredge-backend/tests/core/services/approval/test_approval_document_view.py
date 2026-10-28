"""审批关联单据视图：loader 覆盖不得拖垮单条详情；采购申请明细可组成 lines。"""

from decimal import Decimal
from datetime import date

import pytest

from core.services.approval.approval_document_view import (
    DOCUMENT_LOADERS,
    _assert_loader_coverage,
    compose_document_view,
)
from core.services.approval.uni_audit_handlers import HANDLERS


def test_document_loaders_cover_all_handlers() -> None:
    missing = sorted(set(HANDLERS) - set(DOCUMENT_LOADERS))
    assert missing == []
    _assert_loader_coverage()


def test_compose_purchase_request_lines() -> None:
    view = compose_document_view(
        entity_type="purchase_request",
        entity_name="采购申请",
        payload={
            "requisition_code": "PR001",
            "requisition_name": "补料",
            "status": "待审核",
            "applicant_name": "张三",
            "items": [
                {
                    "id": 11,
                    "material_name": "垫片",
                    "material_code": "M-01",
                    "material_spec": "Φ10",
                    "quantity": Decimal("12.5"),
                    "unit": "件",
                    "required_date": date(2026, 11, 1),
                }
            ],
        },
    )
    assert view.code == "PR001"
    assert len(view.lines) == 1
    assert "垫片" in view.lines[0].title
    assert view.lines[0].qty_text and "12.5" in view.lines[0].qty_text


def test_compose_ignores_empty_items_none() -> None:
    view = compose_document_view(
        entity_type="purchase_request",
        entity_name="采购申请",
        payload={"requisition_code": "PR002", "items": None},
    )
    assert view.lines == []
