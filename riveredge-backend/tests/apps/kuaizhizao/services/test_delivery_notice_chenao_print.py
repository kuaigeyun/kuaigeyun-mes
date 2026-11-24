"""送货单宸澳版式：收货单位简称与模板选用。"""

import pytest

from apps.kuaizhizao.print.delivery_notice_chenao_print import (
    DELIVERY_NOTICE_CHENAO_PRINT_HTML,
)
from apps.kuaizhizao.print.document_qrcode import DOCUMENT_PRINT_QRCODE_SIZE
from apps.kuaizhizao.services.print_service import (
    _pick_buyer_header_initials_from_customer,
    _resolve_contract_buyer_header_initials,
    _site_date_dot_label,
)


class _NoticeStub:
    planned_delivery_date = None
    sent_at = None
    created_at = None


def test_site_date_dot_label_from_date():
    from datetime import date

    assert _site_date_dot_label(date(2026, 11, 2)) == "2026.11.02"


def test_chenao_template_has_internal_qrcode():
    assert "document_qrcode" in DELIVERY_NOTICE_CHENAO_PRINT_HTML
    assert f"| qrcode(size={DOCUMENT_PRINT_QRCODE_SIZE})" in DELIVERY_NOTICE_CHENAO_PRINT_HTML
    assert "内部识别码" in DELIVERY_NOTICE_CHENAO_PRINT_HTML


def test_chenao_template_line_notes_column():
    assert "<th>备注</th>" in DELIVERY_NOTICE_CHENAO_PRINT_HTML
    assert "row.notes" in DELIVERY_NOTICE_CHENAO_PRINT_HTML


def test_pick_buyer_latin_short_name():
    class C:
        short_name = "yj"
        invoice_title = ""
        name = "扬杰科技"

    assert _pick_buyer_header_initials_from_customer(C()) == "YJ"


def test_pick_buyer_pinyin_initials_from_company_name():
    class C:
        short_name = ""
        invoice_title = ""
        name = "无锡中鑫盛智能机械有限公司"

    assert _pick_buyer_header_initials_from_customer(C()) == "WXZXSZNJX"


def test_pick_buyer_pinyin_from_chinese_short_name():
    class C:
        short_name = "同韫"
        invoice_title = ""
        name = "镇江同韫电气科技有限公司"

    assert _pick_buyer_header_initials_from_customer(C()) == "TY"


@pytest.mark.asyncio
async def test_resolve_buyer_initials_without_order_returns_empty():
    result = await _resolve_contract_buyer_header_initials(
        1,
        sales_order_id=None,
        sales_delivery_id=None,
        customer_id=None,
    )
    assert result == ""