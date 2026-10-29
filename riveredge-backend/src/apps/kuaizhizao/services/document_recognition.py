"""业务单据头立账策略：默认解析与门控（单据字段为真源）。"""

from __future__ import annotations

from typing import Any, Optional

from core.config.finance_recognition import (
    PAYABLE_RECOGNITION_VALUES,
    REVENUE_RECOGNITION_VALUES,
)
from infra.services.business_config_service import BusinessConfigService

DEFAULT_REVENUE_RECOGNITION = "on_shipment"
DEFAULT_PAYABLE_RECOGNITION = "on_receipt"

_business_config = BusinessConfigService()


def coerce_revenue_recognition(value: Any, *, fallback: str = DEFAULT_REVENUE_RECOGNITION) -> str:
    s = str(value or "").strip()
    return s if s in REVENUE_RECOGNITION_VALUES else fallback


def coerce_payable_recognition(value: Any, *, fallback: str = DEFAULT_PAYABLE_RECOGNITION) -> str:
    s = str(value or "").strip()
    return s if s in PAYABLE_RECOGNITION_VALUES else fallback


def revenue_recognition_from_doc(doc: Any, *, fallback: str = DEFAULT_REVENUE_RECOGNITION) -> str:
    return coerce_revenue_recognition(getattr(doc, "revenue_recognition", None), fallback=fallback)


def payable_recognition_from_doc(doc: Any, *, fallback: str = DEFAULT_PAYABLE_RECOGNITION) -> str:
    return coerce_payable_recognition(getattr(doc, "payable_recognition", None), fallback=fallback)


async def default_revenue_recognition(tenant_id: int, customer_id: Optional[int]) -> str:
    return await _business_config.resolve_revenue_recognition(tenant_id, customer_id)


async def default_payable_recognition(tenant_id: int, supplier_id: Optional[int]) -> str:
    return await _business_config.resolve_payable_recognition(tenant_id, supplier_id)


async def ensure_revenue_recognition_on_create(
    tenant_id: int,
    customer_id: Optional[int],
    provided: Any,
) -> str:
    if provided is not None and str(provided).strip() in REVENUE_RECOGNITION_VALUES:
        return str(provided).strip()
    return await default_revenue_recognition(tenant_id, customer_id)


async def ensure_payable_recognition_on_create(
    tenant_id: int,
    supplier_id: Optional[int],
    provided: Any,
) -> str:
    if provided is not None and str(provided).strip() in PAYABLE_RECOGNITION_VALUES:
        return str(provided).strip()
    return await default_payable_recognition(tenant_id, supplier_id)


async def resolve_revenue_for_downstream(
    tenant_id: int,
    customer_id: Optional[int],
    *,
    upstream: Any = None,
    provided: Any = None,
) -> str:
    if provided is not None and str(provided).strip() in REVENUE_RECOGNITION_VALUES:
        return str(provided).strip()
    if upstream is not None:
        return revenue_recognition_from_doc(upstream)
    return await default_revenue_recognition(tenant_id, customer_id)


async def resolve_payable_for_downstream(
    tenant_id: int,
    supplier_id: Optional[int],
    *,
    upstream: Any = None,
    provided: Any = None,
) -> str:
    if provided is not None and str(provided).strip() in PAYABLE_RECOGNITION_VALUES:
        return str(provided).strip()
    if upstream is not None:
        return payable_recognition_from_doc(upstream)
    return await default_payable_recognition(tenant_id, supplier_id)


def should_auto_receivable_on_sales_delivery(strategy: str) -> bool:
    return coerce_revenue_recognition(strategy) in ("on_shipment", "mixed")


def should_auto_receivable_on_sales_return(strategy: str) -> bool:
    s = coerce_revenue_recognition(strategy)
    return s not in ("manual", "on_partner_statement")


def should_auto_payable_on_purchase_receipt(strategy: str) -> bool:
    return coerce_payable_recognition(strategy) == "on_receipt"


def should_auto_payable_on_purchase_return(strategy: str) -> bool:
    s = coerce_payable_recognition(strategy)
    return s not in ("manual", "on_partner_statement")


def describe_purchase_return_payable_auto_skip(strategy: str) -> str | None:
    """未自动立红字应付时的原因（供 finance_outcome 展示）。"""
    s = coerce_payable_recognition(strategy)
    if s == "manual":
        return "组织应付确认为手工立账，确认退货时未自动生成红字应付"
    if s == "on_partner_statement":
        return "组织应付确认为对账立账，确认退货时未自动生成红字应付"
    return None


def describe_purchase_receipt_payable_auto_skip(strategy: str) -> str | None:
    """确认入库未自动生成蓝字应付时的原因（供 finance_outcome 展示）。"""
    s = coerce_payable_recognition(strategy)
    if s == "on_purchase_invoice":
        return "立账策略为以进项发票为准，确认入库时未自动生成应付"
    if s == "manual":
        return "立账策略为手工立账，确认入库时未自动生成应付"
    if s == "on_partner_statement":
        return "立账策略为对账立账，确认入库时未自动生成应付"
    return None


def should_auto_receivable_on_misc_voucher_approve(strategy: str) -> bool:
    s = coerce_revenue_recognition(strategy)
    return s not in ("manual", "on_partner_statement")


def should_auto_payable_on_misc_voucher_approve(strategy: str) -> bool:
    s = coerce_payable_recognition(strategy)
    return s not in ("manual", "on_partner_statement")
