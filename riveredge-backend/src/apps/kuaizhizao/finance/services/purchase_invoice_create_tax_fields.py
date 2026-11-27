"""采购发票创建默认税务字段（宿主业财，读 gl_tax_settings 表）。"""

from __future__ import annotations

import uuid
from copy import deepcopy
from datetime import date
from typing import Any, Dict

from apps.kuaizhizao.finance.models.gl_tax_settings import GlTaxSettings
from apps.kuaizhizao.finance.utils.tax_period import tax_period_from_date

TAXPAYER_SMALL_SCALE = "small_scale"
VERIFICATION_PENDING = "pending"
VERIFICATION_NOT_DEDUCTIBLE = "not_deductible"
TAXPAYER_GENERAL = "general"

_DEFAULT_TAX_RATES = [
    {"rate": 13, "label": "13%", "is_active": True},
    {"rate": 9, "label": "9%", "is_active": True},
    {"rate": 6, "label": "6%", "is_active": True},
    {"rate": 3, "label": "3%", "is_active": True},
    {"rate": 1, "label": "1%", "is_active": True},
    {"rate": 0, "label": "0%", "is_active": True},
    {"rate": -1, "label": "免税", "is_active": True},
]
_DEFAULT_SURCHARGE_RATES = {
    "urban_construction": 7.0,
    "education": 3.0,
    "local_education": 2.0,
}


async def _tax_settings_row(tenant_id: int) -> GlTaxSettings:
    row = await GlTaxSettings.get_or_none(tenant_id=tenant_id, deleted_at__isnull=True)
    if row:
        return row
    return await GlTaxSettings.create(
        tenant_id=tenant_id,
        uuid=str(uuid.uuid4()),
        taxpayer_type=TAXPAYER_GENERAL,
        tax_rates=deepcopy(_DEFAULT_TAX_RATES),
        surcharge_rates=deepcopy(_DEFAULT_SURCHARGE_RATES),
        account_bindings={},
    )


async def purchase_invoice_default_tax_fields(
    tenant_id: int,
    invoice_date: date,
) -> Dict[str, Any]:
    settings = await _tax_settings_row(tenant_id)
    verification = (
        VERIFICATION_NOT_DEDUCTIBLE
        if settings.taxpayer_type == TAXPAYER_SMALL_SCALE
        else VERIFICATION_PENDING
    )
    return {
        "tax_period": tax_period_from_date(invoice_date),
        "verification_status": verification,
    }