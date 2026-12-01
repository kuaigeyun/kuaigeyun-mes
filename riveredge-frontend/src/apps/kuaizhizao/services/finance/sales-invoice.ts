import { apiRequest } from '../../../../services/api';
import type { FinancePullCandidateListParams } from './financePullListParams';
import type { DocumentPushPreview } from '../../../kuaizhizao/services/purchase-requisition';
import type { SalesInvoice, SalesInvoiceListParams } from '../../types/finance/sales-invoice';

export type { SalesInvoice, SalesInvoiceListParams };

export type SalesInvoicePullDetailLine = {
  line_no: number;
  sales_delivery_item_id?: number;
  purchase_receipt_item_id: number;
  sales_delivery_id?: number;
  material_code?: string;
  material_name: string;
  material_spec?: string | null;
  unit: string;
  quantity: number;
  unit_price: number;
  amount: number;
  tax_rate?: number;
  tax_amount?: number;
  occupied_amount: number;
  max_push_amount: number;
  max_push_quantity: number;
  partner_statement_invoice_budget?: number;
};

export type SalesInvoicePullPreview = DocumentPushPreview & {
  source_type?: 'sales_order' | 'sales_delivery' | 'receivable';
  ledger_posting_mode?: 'immediate' | 'by_invoice' | string;
  detail_lines?: SalesInvoicePullDetailLine[];
  partner_statement_invoice_budget?: number;
  customer_id?: number;
  customer_name?: string;
  sales_order_id?: number | null;
  sales_order_code?: string | null;
  receivable_id?: number;
  receivable_code?: string;
  price_type?: 'tax_inclusive' | 'tax_exclusive' | string;
  /** 同时收款上限（应收剩余可收） */
  remaining_settle_amount?: number;
  /** 源单建议税率（%），含 0 */
  tax_rate?: number;
};

/** 明细销售开票：销售出库开口行取单 */
export type SalesInvoiceDeliveryDetailPullLine = {
  id: number;
  sales_delivery_item_id: number;
  sales_delivery_id: number;
  delivery_code?: string;
  customer_id?: number | null;
  customer_name?: string;
  source_date?: string;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  quantity?: number;
  max_push_quantity?: number;
  invoiceable_amount?: number;
  invoiced_amount?: number;
  occupied_amount?: number;
  max_push_amount?: number;
  capabilities?: SalesInvoicePullCandidate['capabilities'];
};

export type SalesInvoicePullCandidate = {
  id: number;
  code: string;
  doc_code?: string;
  order_code?: string;
  delivery_code?: string;
  receivable_code?: string;
  statement_code?: string;
  customer_name?: string;
  customer_id?: number;
  source_status?: string;
  source_date?: string;
  amount?: number;
  period_amount?: number;
  closing_balance?: number;
  invoiceable_amount?: number;
  invoiced_amount?: number;
  detail_line_count?: number;
  invoiced_line_count?: number;
  amount_basis?: 'tax_inclusive' | 'tax_exclusive' | string;
  delivery_ids?: number[];
  receivable_ids?: number[];
  ledger_posting_mode?: 'immediate' | 'by_invoice' | string;
  capabilities?: { pull_sales_invoice?: { allowed?: boolean; reason?: string } };
};

export const salesInvoiceService = {
  list: (params: SalesInvoiceListParams) =>
    apiRequest<{ items: SalesInvoice[]; total: number }>('/apps/kuaizhizao/sales-invoices', {
      method: 'GET',
      params,
    }),

  listSalesOrderPullCandidates: async (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: SalesInvoicePullCandidate[]; total: number; success: boolean }>(
      '/apps/kuaizhizao/sales-invoices/pull-candidates/sales-orders',
      { method: 'GET', params },
    ),
  listSalesDeliveryPullCandidates: async (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: SalesInvoicePullCandidate[]; total: number; success: boolean }>(
      '/apps/kuaizhizao/sales-invoices/pull-candidates/sales-deliveries',
      { method: 'GET', params },
    ),
  listSalesDeliveryDetailInvoicePullLines: async (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: SalesInvoiceDeliveryDetailPullLine[]; total: number; success: boolean }>(
      '/apps/kuaizhizao/sales-invoices/pull-candidates/sales-delivery-lines',
      {
        method: 'GET',
        params,
        timeoutMs: 90_000,
        notifyOnGatewayError: true,
      },
    ),
  previewPull: async (params: {
    source_type: string;
    source_ids: number[];
    partner_statement_ids?: number[];
  }) =>
    apiRequest<SalesInvoicePullPreview>('/apps/kuaizhizao/sales-invoices/pull-preview', {
      method: 'GET',
      params: {
        source_type: params.source_type,
        source_ids: params.source_ids.join(','),
        ...(params.partner_statement_ids?.length
          ? { partner_statement_ids: params.partner_statement_ids.join(',') }
          : {}),
      },
      notifyOnGatewayError: true,
      timeoutMs: 90_000,
    }),

  previewPullFromSalesOrder: async (orderId: number) =>
    apiRequest<SalesInvoicePullPreview>(`/apps/kuaizhizao/sales-invoices/from-sales-order/${orderId}/pull-preview`, {
      method: 'GET',
      notifyOnGatewayError: true,
      timeoutMs: 60_000,
    }),
  previewPullFromSalesDelivery: async (
    deliveryId: number,
    partnerStatementIds?: number[],
  ) =>
    apiRequest<SalesInvoicePullPreview>(
      `/apps/kuaizhizao/sales-invoices/from-sales-delivery/${deliveryId}/pull-preview`,
      {
        method: 'GET',
        params: partnerStatementIds?.length
          ? { partner_statement_ids: partnerStatementIds.join(',') }
          : undefined,
        notifyOnGatewayError: true,
        timeoutMs: 60_000,
      },
    ),
  previewPullFromSalesDeliveries: async (
    deliveryIds: number[],
    partnerStatementIds?: number[],
  ) =>
    apiRequest<SalesInvoicePullPreview>(
      `/apps/kuaizhizao/sales-invoices/from-sales-deliveries/pull-preview?delivery_ids=${deliveryIds.join(',')}${
        partnerStatementIds?.length ? `&partner_statement_ids=${partnerStatementIds.join(',')}` : ''
      }`,
      { method: 'GET', notifyOnGatewayError: true, timeoutMs: 60_000 },
    ),
  listReceivablePullCandidates: async (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: SalesInvoicePullCandidate[]; total: number; success: boolean }>(
      '/apps/kuaizhizao/sales-invoices/pull-candidates/receivables',
      { method: 'GET', params },
    ),
  listPartnerStatementPullCandidates: async (
    params?: FinancePullCandidateListParams & { ids?: number[] },
  ) => {
    const { ids, ...rest } = params ?? {};
    return apiRequest<{ data: SalesInvoicePullCandidate[]; total: number; success: boolean }>(
      '/apps/kuaizhizao/sales-invoices/pull-candidates/partner-statements',
      {
        method: 'GET',
        params: {
          ...rest,
          ...(ids?.length ? { ids: ids.join(',') } : {}),
        },
      },
    );
  },
  previewPullFromReceivable: async (receivableId: number) =>
    apiRequest<SalesInvoicePullPreview>(
      `/apps/kuaizhizao/sales-invoices/from-receivable/${receivableId}/pull-preview`,
      { method: 'GET', notifyOnGatewayError: true, timeoutMs: 60_000 },
    ),

  commitSalesInvoice: (id: number) =>
    apiRequest<SalesInvoice>(`/core/uni-audit/sales_invoice/${id}/submit`, { method: 'POST' }),

  submitSalesInvoiceForReview: (id: number) =>
    apiRequest<SalesInvoice>(`/core/uni-audit/sales_invoice/${id}/submit_review`, { method: 'POST' }),

  withdrawSalesInvoice: (id: number) =>
    apiRequest<SalesInvoice>(`/core/uni-audit/sales_invoice/${id}/withdraw`, { method: 'POST' }),

  approveSalesInvoice: (id: number) =>
    apiRequest<SalesInvoice>(`/core/uni-audit/sales_invoice/${id}/approve`, { method: 'POST' }),

  revokeSalesInvoice: (id: number) =>
    apiRequest<SalesInvoice>(`/core/uni-audit/sales_invoice/${id}/revoke`, { method: 'POST' }),
};
