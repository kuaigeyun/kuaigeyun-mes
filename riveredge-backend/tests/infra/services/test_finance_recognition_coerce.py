"""财务确认时点：手工立账与开票开关互斥。"""

from infra.services.business_config_service import coerce_finance_parameter_dict


def test_coerce_manual_disables_invoice_auto_switches():
    fin = coerce_finance_parameter_dict(
        {
            "revenue_recognition": "manual",
            "payable_recognition": "manual",
            "auto_generate_receivable_from_sales_invoice": True,
            "auto_generate_payable_from_purchase_invoice": True,
        }
    )
    assert fin["revenue_recognition"] == "manual"
    assert fin["payable_recognition"] == "manual"
    assert fin["auto_generate_receivable_from_sales_invoice"] is False
    assert fin["auto_generate_payable_from_purchase_invoice"] is False


def test_coerce_on_invoice_keeps_receivable_auto_switch():
    fin = coerce_finance_parameter_dict(
        {
            "revenue_recognition": "on_invoice",
            "payable_recognition": "on_purchase_invoice",
            "auto_generate_receivable_from_sales_invoice": True,
            "auto_generate_payable_from_purchase_invoice": False,
        }
    )
    assert fin["auto_generate_receivable_from_sales_invoice"] is True
    # 组织按进项发票立账时强制开启自动应付，避免次开关默认关导致收票无应付
    assert fin["auto_generate_payable_from_purchase_invoice"] is True


def test_coerce_on_invoice_forces_receivable_auto_switch_when_false():
    fin = coerce_finance_parameter_dict(
        {
            "revenue_recognition": "on_invoice",
            "auto_generate_receivable_from_sales_invoice": False,
        }
    )
    assert fin["auto_generate_receivable_from_sales_invoice"] is True


def test_coerce_on_shipment_forces_receivable_invoice_auto_off():
    fin = coerce_finance_parameter_dict(
        {
            "revenue_recognition": "on_shipment",
            "auto_generate_receivable_from_sales_invoice": True,
        }
    )
    assert fin["auto_generate_receivable_from_sales_invoice"] is False


def test_coerce_on_partner_statement_disables_invoice_auto_switches():
    fin = coerce_finance_parameter_dict(
        {
            "revenue_recognition": "on_partner_statement",
            "payable_recognition": "on_partner_statement",
            "auto_generate_receivable_from_sales_invoice": True,
            "auto_generate_payable_from_purchase_invoice": True,
        }
    )
    assert fin["revenue_recognition"] == "on_partner_statement"
    assert fin["payable_recognition"] == "on_partner_statement"
    assert fin["auto_generate_receivable_from_sales_invoice"] is False
    assert fin["auto_generate_payable_from_purchase_invoice"] is False
