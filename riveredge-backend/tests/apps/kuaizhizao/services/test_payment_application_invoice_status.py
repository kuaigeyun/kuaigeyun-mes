"""付款申请发票情况校验"""

import pytest

from apps.kuaizhizao.services.payment_application_service import PaymentApplicationService
from infra.exceptions.exceptions import ValidationError


def test_coerce_invoice_status_default() -> None:
    assert PaymentApplicationService._coerce_invoice_status(None, allow_default=True) == "未到"


def test_coerce_invoice_status_required() -> None:
    with pytest.raises(ValidationError):
        PaymentApplicationService._coerce_invoice_status("", allow_default=False)


def test_coerce_invoice_status_valid() -> None:
    assert PaymentApplicationService._coerce_invoice_status("已到", allow_default=False) == "已到"
    assert PaymentApplicationService._coerce_invoice_status("未到", allow_default=False) == "未到"


def test_coerce_invoice_status_rejects_old_labels() -> None:
    with pytest.raises(ValidationError):
        PaymentApplicationService._coerce_invoice_status("有发票", allow_default=False)
