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
    field_map = {f.key: f.value for f in view.lines[0].fields}
    assert field_map.get("code") == "M-01"
    assert "12.5" in (field_map.get("quantity") or "")


def test_compose_ignores_empty_items_none() -> None:
    view = compose_document_view(
        entity_type="purchase_request",
        entity_name="采购申请",
        payload={"requisition_code": "PR002", "items": None},
    )
    assert view.lines == []


def test_compose_payment_application_lines() -> None:
    """付款申请行以 request_amount/source_code 为主，不能只显示「明细 N」。"""
    view = compose_document_view(
        entity_type="payment_application",
        entity_name="付款申请",
        payload={
            "application_code": "FKSQ202611110003",
            "supplier_name": "淘宝",
            "applicant_name": "程艳",
            "total_request_amount": Decimal("50.44"),
            "remaining_amount": Decimal("50.44"),
            "items": [
                {
                    "id": 1,
                    "source_type": "payable",
                    "source_code": "YF202611110001",
                    "payable_code": "YF202611110001",
                    "line_kind": "goods",
                    "request_amount": Decimal("50.44"),
                    "notes": "货款请款",
                }
            ],
        },
    )
    assert view.code == "FKSQ202611110003"
    assert len(view.lines) == 1
    line = view.lines[0]
    assert line.title == "YF202611110001"
    field_map = {f.key: f.value for f in line.fields}
    assert field_map.get("source_code") == "YF202611110001"
    assert field_map.get("payable_code") == "YF202611110001"
    assert field_map.get("line_kind") == "货款"
    assert field_map.get("amount") == "50.44"
    assert field_map.get("notes") == "货款请款"


def test_compose_other_expense_header_shows_payee_account() -> None:
    view = compose_document_view(
        entity_type="other_expense",
        entity_name="其他费用支出",
        payload={
            "expense_code": "QTFY202611110001",
            "business_date": date(2026, 11, 11),
            "counterparty_name": "某供应商",
            "payment_method": "银行转账",
            "counterparty_account_name": "某某公司",
            "counterparty_bank_name": "工商银行无锡支行",
            "counterparty_bank_account": "6222021234567890",
            "total_amount": Decimal("1000"),
            "items": [
                {
                    "category_name": "交通费",
                    "amount": Decimal("1000"),
                    "gl_account_code": "6601",
                }
            ],
        },
    )
    assert view.code == "QTFY202611110001"
    header_map = {f.key: f.value for f in view.header}
    assert header_map.get("counterparty_account_name") == "某某公司"
    assert header_map.get("counterparty_bank_name") == "工商银行无锡支行"
    assert header_map.get("counterparty_bank_account") == "6222021234567890"
    assert len(view.lines) == 1
    assert view.lines[0].title == "交通费"
    line_fields = {f.key: f.value for f in view.lines[0].fields}
    assert line_fields.get("gl_account_code") == "6601"
    assert line_fields.get("amount") == "1000"


def test_compose_payment_application_header_shows_supplier_bank() -> None:
    view = compose_document_view(
        entity_type="payment_application",
        entity_name="付款申请",
        payload={
            "application_code": "FKSQ001",
            "supplier_name": "淘宝",
            "application_kind": "goods",
            "payment_method": "银行转账",
            "supplier_account_name": "淘宝（中国）软件有限公司",
            "supplier_bank_name": "支付宝",
            "supplier_bank_account": "2088",
            "total_request_amount": Decimal("50.44"),
            "items": [],
        },
    )
    header_map = {f.key: f.value for f in view.header}
    assert header_map.get("application_kind") == "货款"
    assert header_map.get("supplier_account_name") == "淘宝（中国）软件有限公司"
    assert header_map.get("supplier_bank_account") == "2088"
