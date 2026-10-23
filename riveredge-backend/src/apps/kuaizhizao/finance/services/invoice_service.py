"""
发票服务模块（销项/进项统一，从快制造迁移）

提供发票的业务逻辑处理。
"""

import uuid
from typing import List, Optional, Dict, Any
from datetime import datetime
from tortoise.transactions import in_transaction
from tortoise.functions import Sum

from apps.common.audit_actor import apply_create_audit, apply_update_audit
from apps.common.base_service import AppBaseService
from apps.kuaizhizao.finance.models.invoice import Invoice, InvoiceItem
from apps.kuaizhizao.finance.schemas.invoice import InvoiceCreate, InvoiceUpdate
from apps.kuaizhizao.finance.services.accounting_event_service import AccountingEventService
from apps.master_data.services.master_data_list_core import (
    apply_master_crud_created_date_range,
    apply_master_crud_updated_date_range,
)
from infra.exceptions.exceptions import NotFoundError, BusinessLogicError
from infra.models.user import User
from infra.services.business_config_service import BusinessConfigService
from core.utils.timezone_utils import resolve_business_datetime, today_site_str


class InvoiceService(AppBaseService[Invoice]):
    """发票服务"""

    def __init__(self):
        super().__init__(Invoice)
        self.business_config_service = BusinessConfigService()
        self.accounting_event_service = AccountingEventService()

    async def create_invoice(self, tenant_id: int, data: InvoiceCreate, created_by: int) -> Invoice:
        """创建发票"""
        is_enabled = await self.business_config_service.check_node_enabled(tenant_id, "invoice")
        if not is_enabled:
            raise BusinessLogicError("发票节点未启用，无法创建发票")
        async with in_transaction():
            category = (data.category or "IN").strip().upper()
            if category == "OUT":
                today = today_site_str()
                code = await self.generate_code(tenant_id, "SALES_INVOICE_CODE", prefix=f"SI{today}")
            else:
                code = str(uuid.uuid4())
            invoice_data = data.model_dump(exclude={'items'})
            user = await User.filter(id=created_by).first()
            apply_create_audit(invoice_data, user)
            invoice = await Invoice.create(
                tenant_id=tenant_id,
                invoice_code=code,
                **invoice_data
            )
            for item_data in data.items:
                await InvoiceItem.create(
                    tenant_id=tenant_id,
                    invoice=invoice,
                    **item_data.model_dump()
                )
            partner_payload: dict = {
                "category": invoice.category,
                "status": invoice.status,
                "item_count": len(data.items),
                "partner_id": invoice.partner_id,
                "partner_name": invoice.partner_name,
            }
            category = str(invoice.category or "").upper()
            if category == "OUT":
                partner_payload["customer_id"] = invoice.partner_id
                partner_payload["customer_name"] = invoice.partner_name
            elif category == "IN":
                partner_payload["supplier_id"] = invoice.partner_id
                partner_payload["supplier_name"] = invoice.partner_name
            await self.accounting_event_service.record_event(
                tenant_id=tenant_id,
                event_type="INVOICE_CREATED",
                business_type="invoice",
                target_doc_type="Invoice",
                target_doc_id=invoice.id,
                target_doc_code=invoice.invoice_code,
                amount=invoice.total_amount,
                currency="CNY",
                operator_id=created_by,
                payload=partner_payload,
            )
            return await self.get_invoice_by_uuid(tenant_id, code)

    async def get_invoice_by_uuid(self, tenant_id: int, code: str) -> Invoice:
        """根据编号获取发票详情（包含明细）"""
        invoice = await Invoice.get_or_none(
            tenant_id=tenant_id, invoice_code=code, deleted_at__isnull=True
        ).prefetch_related('items')
        if not invoice:
            raise NotFoundError(f"发票不存在: {code}")
        return invoice

    async def get_invoice_by_id(self, tenant_id: int, invoice_id: int) -> Invoice:
        """根据ID获取发票详情"""
        invoice = await Invoice.get_or_none(
            tenant_id=tenant_id, id=invoice_id, deleted_at__isnull=True
        ).prefetch_related('items')
        if not invoice:
            raise NotFoundError(f"发票不存在: {invoice_id}")
        return invoice

    async def get_invoice_statistics(self, tenant_id: int) -> Dict[str, Any]:
        """发票列表页指标：总张数、进/销项价税合计合计、待认证进项张数"""
        base = Invoice.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        total_count = await base.count()
        agg_in = await Invoice.filter(
            tenant_id=tenant_id, category="IN", deleted_at__isnull=True
        ).aggregate(in_total=Sum("total_amount"))
        agg_out = await Invoice.filter(
            tenant_id=tenant_id, category="OUT", deleted_at__isnull=True
        ).aggregate(out_total=Sum("total_amount"))
        in_total = float(agg_in.get("in_total") or 0)
        out_total = float(agg_out.get("out_total") or 0)
        # 进项已确认、尚未税务认证
        pending_verification_count = await Invoice.filter(
            tenant_id=tenant_id,
            category="IN",
            status="CONFIRMED",
            verification_date__isnull=True,
            deleted_at__isnull=True,
        ).count()
        return {
            "total_count": total_count,
            "in_total_amount": round(in_total, 2),
            "out_total_amount": round(out_total, 2),
            "pending_verification_count": pending_verification_count,
        }

    async def list_invoices(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        category: Optional[str] = None,
        status: Optional[str] = None,
        search: Optional[str] = None,
        created_start_date: Optional[str] = None,
        created_end_date: Optional[str] = None,
        updated_start_date: Optional[str] = None,
        updated_end_date: Optional[str] = None,
    ) -> tuple[List[Invoice], int]:
        """获取发票列表"""
        query = Invoice.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if category:
            query = query.filter(category=category)
        if status:
            query = query.filter(status=status)
        if search:
            query = query.filter(invoice_number__icontains=search)
        query = apply_master_crud_created_date_range(
            query, start_date=created_start_date, end_date=created_end_date
        )
        query = apply_master_crud_updated_date_range(
            query, start_date=updated_start_date, end_date=updated_end_date
        )
        total = await query.count()
        items = await query.offset(skip).limit(limit).order_by('-created_at').prefetch_related('items')
        return items, total

    async def update_invoice(
        self, tenant_id: int, code: str, data: InvoiceUpdate, updated_by: int
    ) -> Invoice:
        """更新发票信息"""
        invoice = await Invoice.get_or_none(
            tenant_id=tenant_id, invoice_code=code, deleted_at__isnull=True
        )
        if not invoice:
            raise NotFoundError(f"发票不存在: {code}")
        update_data = data.model_dump(exclude_unset=True)
        if update_data:
            for key, value in update_data.items():
                setattr(invoice, key, value)
        user = await User.filter(id=updated_by).first()
        apply_update_audit(invoice, user)
        await invoice.save()
        return await self.get_invoice_by_uuid(tenant_id, code)

    async def delete_invoice(self, tenant_id: int, code: str):
        """删除发票（软删除）"""
        from datetime import datetime

        invoice = await Invoice.get_or_none(
            tenant_id=tenant_id, invoice_code=code, deleted_at__isnull=True
        )
        if not invoice:
            raise NotFoundError(f"发票不存在: {code}")
        await Invoice.filter(tenant_id=tenant_id, id=invoice.id).update(
            deleted_at=resolve_business_datetime()
        )
