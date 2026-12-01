"""
付款申请单 Schema
"""

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, ConfigDict, field_validator

from core.schemas.base import BaseSchema, UuidStrCoerceMixin


class PaymentApplicationLineBase(BaseModel):
    source_type: str = Field(..., max_length=50, alias="sourceType", description="来源类型")
    source_id: Optional[int] = Field(None, alias="sourceId", description="来源ID")
    source_code: Optional[str] = Field(None, max_length=50, alias="sourceCode", description="来源编码")
    payable_id: Optional[int] = Field(None, alias="payableId", description="应付单ID")
    payable_code: Optional[str] = Field(None, max_length=50, alias="payableCode", description="应付编码")
    line_kind: str = Field("goods", max_length=20, alias="lineKind", description="prepayment/goods/invoice")
    request_amount: Decimal = Field(..., gt=0, alias="requestAmount", description="申请金额")
    material_name: Optional[str] = Field(None, max_length=200, alias="materialName", description="品名")
    material_spec: Optional[str] = Field(None, max_length=200, alias="materialSpec", description="规格")
    quantity: Optional[Decimal] = Field(None, alias="quantity", description="数量")
    material_unit: Optional[str] = Field(None, max_length=20, alias="materialUnit", description="单位")
    source_line_id: Optional[int] = Field(None, alias="sourceLineId", description="来源明细行ID")
    tax_rate: Optional[Decimal] = Field(
        None,
        ge=0,
        le=100,
        alias="taxRate",
        description="税率百分比",
    )
    notes: Optional[str] = None

    model_config = ConfigDict(populate_by_name=True)


class PaymentApplicationLineCreate(PaymentApplicationLineBase):
    pass


class PaymentApplicationPurchaseOrderItemSnapshot(BaseModel):
    id: int
    material_code: str = Field(..., alias="materialCode")
    material_name: str = Field(..., alias="materialName")
    material_spec: Optional[str] = Field(None, alias="materialSpec")
    quantity: str
    unit: str
    unit_price: str = Field(..., alias="unitPrice")
    total_price: str = Field(..., alias="totalPrice")
    notes: Optional[str] = None

    model_config = ConfigDict(populate_by_name=True)


class PaymentApplicationPurchaseOrderSource(BaseModel):
    id: int
    order_code: str = Field(..., alias="orderCode")
    order_date: Optional[str] = Field(None, alias="orderDate")
    order_type: Optional[str] = Field(None, alias="orderType")
    buyer_name: Optional[str] = Field(None, alias="buyerName")
    total_amount: str = Field(..., alias="totalAmount")
    items: List[PaymentApplicationPurchaseOrderItemSnapshot] = Field(default_factory=list)

    model_config = ConfigDict(populate_by_name=True)


class PaymentApplicationLineResponse(PaymentApplicationLineBase):
    id: int
    line_no: int
    paid_amount: Optional[Decimal] = None
    max_request_amount: Optional[Decimal] = None

    model_config = ConfigDict(from_attributes=True)


class PaymentApplicationCreate(BaseModel):
    application_code: Optional[str] = Field(None, max_length=50, alias="applicationCode")
    supplier_id: int = Field(..., alias="supplierId")
    supplier_name: str = Field(..., max_length=200, alias="supplierName")
    application_kind: str = Field("goods", max_length=20, alias="applicationKind")
    application_date: Optional[date] = Field(None, alias="applicationDate")
    expected_payment_date: Optional[date] = Field(None, alias="expectedPaymentDate")
    applicant_id: Optional[int] = Field(None, alias="applicantId")
    applicant_name: Optional[str] = Field(None, alias="applicantName")
    department_id: Optional[int] = Field(None, alias="departmentId")
    department_name: Optional[str] = Field(None, max_length=200, alias="departmentName")
    supplier_account_name: Optional[str] = Field(None, alias="supplierAccountName")
    supplier_bank_name: Optional[str] = Field(None, alias="supplierBankName")
    supplier_bank_account: Optional[str] = Field(None, alias="supplierBankAccount")
    payment_reason: str = Field(..., min_length=1, alias="paymentReason")
    payment_method: Optional[str] = Field(None, alias="paymentMethod")
    advance_payee_id: Optional[int] = Field(None, alias="advancePayeeId")
    advance_payee_name: Optional[str] = Field(None, alias="advancePayeeName")
    invoice_status: Optional[str] = Field(None, alias="invoiceStatus")
    tax_rate: Optional[Decimal] = Field(
        None,
        ge=0,
        le=100,
        alias="taxRate",
        description="税率百分比（与采购订单行一致）",
    )
    payment_terms: Optional[str] = Field(None, alias="paymentTerms")
    notes: Optional[str] = None
    require_payment_voucher: bool = Field(
        False,
        alias="requirePaymentVoucher",
        description="是否要求后续付款单上传付款凭证",
    )
    attachments: Optional[List[dict]] = None
    items: List[PaymentApplicationLineCreate] = Field(..., min_length=1)

    @field_validator("payment_reason", mode="before")
    @classmethod
    def validate_payment_reason(cls, value):
        if not isinstance(value, str) or not value.strip():
            raise ValueError("请填写付款事由")
        return value.strip()

    model_config = ConfigDict(populate_by_name=True)


class PaymentApplicationUpdate(BaseModel):
    supplier_id: Optional[int] = Field(None, alias="supplierId")
    supplier_name: Optional[str] = Field(None, max_length=200, alias="supplierName")
    application_kind: Optional[str] = Field(None, alias="applicationKind")
    application_date: Optional[date] = Field(None, alias="applicationDate")
    expected_payment_date: Optional[date] = Field(None, alias="expectedPaymentDate")
    department_id: Optional[int] = Field(None, alias="departmentId")
    department_name: Optional[str] = Field(None, max_length=200, alias="departmentName")
    supplier_account_name: Optional[str] = Field(None, alias="supplierAccountName")
    supplier_bank_name: Optional[str] = Field(None, alias="supplierBankName")
    supplier_bank_account: Optional[str] = Field(None, alias="supplierBankAccount")
    payment_reason: Optional[str] = Field(None, alias="paymentReason")
    payment_method: Optional[str] = Field(None, alias="paymentMethod")
    advance_payee_id: Optional[int] = Field(None, alias="advancePayeeId")
    advance_payee_name: Optional[str] = Field(None, alias="advancePayeeName")
    invoice_status: Optional[str] = Field(None, alias="invoiceStatus")
    tax_rate: Optional[Decimal] = Field(None, ge=0, le=100, alias="taxRate")
    payment_terms: Optional[str] = Field(None, alias="paymentTerms")
    notes: Optional[str] = None
    require_payment_voucher: Optional[bool] = Field(
        None,
        alias="requirePaymentVoucher",
        description="是否要求后续付款单上传付款凭证",
    )
    attachments: Optional[List[dict]] = None
    items: Optional[List[PaymentApplicationLineCreate]] = None

    @field_validator("payment_reason", mode="before")
    @classmethod
    def validate_payment_reason(cls, value):
        if not isinstance(value, str) or not value.strip():
            raise ValueError("请填写付款事由")
        return value.strip()

    model_config = ConfigDict(populate_by_name=True)


class PaymentApplicationResponse(UuidStrCoerceMixin, BaseSchema):
    id: int
    uuid: str
    tenant_id: int = Field(..., alias="tenantId")
    application_code: str = Field(..., alias="applicationCode")
    supplier_id: int = Field(..., alias="supplierId")
    supplier_name: str = Field(..., alias="supplierName")
    application_kind: str = Field(..., alias="applicationKind")
    application_date: Optional[date] = Field(None, alias="applicationDate")
    expected_payment_date: Optional[date] = Field(None, alias="expectedPaymentDate")
    applicant_id: Optional[int] = Field(None, alias="applicantId")
    applicant_name: Optional[str] = Field(None, alias="applicantName")
    department_id: Optional[int] = Field(None, alias="departmentId")
    department_name: Optional[str] = Field(None, max_length=200, alias="departmentName")
    total_request_amount: Optional[Decimal] = Field(None, alias="totalRequestAmount")
    paid_amount: Optional[Decimal] = Field(None, alias="paidAmount")
    remaining_amount: Optional[Decimal] = Field(None, alias="remainingAmount")
    status: str
    review_status: str = Field(..., alias="reviewStatus")
    reviewer_id: Optional[int] = Field(None, alias="reviewerId")
    reviewer_name: Optional[str] = Field(None, alias="reviewerName")
    review_time: Optional[datetime] = Field(None, alias="reviewTime")
    review_remarks: Optional[str] = Field(None, alias="reviewRemarks")
    supplier_account_name: Optional[str] = Field(None, alias="supplierAccountName")
    supplier_bank_name: Optional[str] = Field(None, alias="supplierBankName")
    supplier_bank_account: Optional[str] = Field(None, alias="supplierBankAccount")
    payment_reason: Optional[str] = Field(None, alias="paymentReason")
    payment_method: Optional[str] = Field(None, alias="paymentMethod")
    advance_payee_id: Optional[int] = Field(None, alias="advancePayeeId")
    advance_payee_name: Optional[str] = Field(None, alias="advancePayeeName")
    invoice_status: Optional[str] = Field(None, alias="invoiceStatus")
    tax_rate: Optional[Decimal] = Field(None, alias="taxRate")
    payment_terms: Optional[str] = Field(None, alias="paymentTerms")
    notes: Optional[str] = None
    require_payment_voucher: bool = Field(
        False,
        alias="requirePaymentVoucher",
        description="是否要求后续付款单上传付款凭证",
    )
    attachments: Optional[List[dict]] = None
    items: List[PaymentApplicationLineResponse] = []
    linked_payments: Optional[List[Dict[str, Any]]] = Field(None, alias="linkedPayments")
    purchase_order_sources: Optional[List[PaymentApplicationPurchaseOrderSource]] = Field(
        None,
        alias="purchaseOrderSources",
        description="申请行涉及的来源采购订单（只读聚合）",
    )
    capabilities: Optional[Dict[str, Any]] = None
    created_at: datetime = Field(..., alias="createdAt")
    updated_at: datetime = Field(..., alias="updatedAt")
    created_by_name: Optional[str] = Field(None, alias="createdByName")
    updated_by_name: Optional[str] = Field(None, alias="updatedByName")

    model_config = ConfigDict(from_attributes=True, populate_by_name=True, by_alias=True)


class PaymentApplicationListResponse(BaseModel):
    data: List[PaymentApplicationResponse]
    total: int


class ApprovePaymentApplicationRequest(BaseModel):
    approved: bool = True
    review_remarks: Optional[str] = Field(None, alias="reviewRemarks")

    model_config = ConfigDict(populate_by_name=True)


class PushPaymentApplicationToPaymentRequest(BaseModel):
    payment_date: Optional[date] = Field(None, alias="paymentDate")
    payment_method: Optional[str] = Field(None, alias="paymentMethod")
    bank_account_id: Optional[int] = Field(None, alias="bankAccountId")
    line_ids: Optional[List[int]] = Field(None, alias="lineIds")
    notes: Optional[str] = None

    model_config = ConfigDict(populate_by_name=True)


class PullPaymentApplicationFromPurchaseOrderRequest(BaseModel):
    purchase_order_id: int = Field(..., alias="purchaseOrderId")
    amount: Decimal = Field(..., gt=0)

    model_config = ConfigDict(populate_by_name=True)


class PullPaymentApplicationFromPurchaseOrdersRequest(BaseModel):
    purchase_order_ids: List[int] = Field(
        ..., alias="purchaseOrderIds", min_length=1, description="同供应商可多选"
    )

    model_config = ConfigDict(populate_by_name=True)


class PullPaymentApplicationFromPurchaseReceiptRequest(BaseModel):
    purchase_receipt_id: int = Field(..., alias="purchaseReceiptId")
    amount: Optional[Decimal] = Field(None, gt=0)

    model_config = ConfigDict(populate_by_name=True)


class PullPaymentApplicationFromPurchaseReceiptsRequest(BaseModel):
    purchase_receipt_ids: List[int] = Field(
        ..., alias="purchaseReceiptIds", min_length=1, description="同供应商可多选"
    )

    model_config = ConfigDict(populate_by_name=True)


class PullPaymentApplicationFromReconciliationRequest(BaseModel):
    supplier_id: int = Field(..., alias="supplierId")
    items: List[Dict[str, Any]] = Field(..., min_length=1, description="doc_type/doc_id/amount")

    model_config = ConfigDict(populate_by_name=True)
