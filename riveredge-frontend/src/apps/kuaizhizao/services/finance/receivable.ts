import { apiRequest } from '../../../../services/api';
import type { FinancePullCandidateListParams } from './financePullListParams';
import type { DocumentPushPreview } from '../../../kuaizhizao/services/purchase-requisition';
import { Receivable, ReceivableCreateData, ReceivableListParams, ReceiptRecordCreate } from '../../types/finance/receivable';

const RECEIVABLE_API = '/apps/kuaizhizao/receivables';

/** 与后端 `GET /receivables` 的 `limit` 上限（`le=200`）一致；全量分页拉取（导出）须以此为页大小 */
export const RECEIVABLE_LIST_MAX_LIMIT = 200;

export type ReceivablePullPreview = DocumentPushPreview & {
  source_type?: 'sales_order' | 'sales_delivery';
  source_ids?: number[];
  customer_id?: number;
  customer_name?: string;
  sales_order_id?: number | null;
  sales_order_code?: string | null;
  max_push_total?: number;
  prepaid_offset_total?: number;
};

export type ReceivablePullCandidate = {
  id: number;
  code: string;
  order_code?: string;
  delivery_code?: string;
  customer_id?: number;
  customer_name?: string;
  source_status?: string;
  source_date?: string;
  amount?: number;
  capabilities?: { pull_receivable?: { allowed?: boolean; reason?: string } };
};

export type ReceivableListItem = Receivable & {
  capabilities?: { push_receipt?: { allowed?: boolean; reason?: string } };
};

/** 当前筛选条件下的应收金额合计（后端一条聚合 SQL，与列表同筛选口径） */
export type ReceivableListSummary = {
  total: number;
  total_amount: number | string;
  received_amount: number | string;
  remaining_amount: number | string;
};

export const receivableService = {
  createReceivable: (data: ReceivableCreateData) => {
    return apiRequest<Receivable>(RECEIVABLE_API, {
      method: 'POST',
      data,
    });
  },

  listReceivables: (params: ReceivableListParams) => {
    return apiRequest<{ items: ReceivableListItem[]; total: number }>(RECEIVABLE_API, {
      method: 'GET',
      params,
    });
  },

  summarizeReceivables: (params: Omit<ReceivableListParams, 'skip' | 'limit' | 'sort_field' | 'sort_order'>) =>
    apiRequest<ReceivableListSummary>(`${RECEIVABLE_API}/summary`, {
      method: 'GET',
      params,
    }),

  listSalesOrderPullCandidates: async (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: ReceivablePullCandidate[]; total: number; success: boolean }>(
      `${RECEIVABLE_API}/pull-candidates/sales-orders`,
      { method: 'GET', params },
    ),

  listSalesDeliveryPullCandidates: async (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: ReceivablePullCandidate[]; total: number; success: boolean }>(
      `${RECEIVABLE_API}/pull-candidates/sales-deliveries`,
      { method: 'GET', params },
    ),

  previewPullFromSalesOrder: async (orderId: number) =>
    apiRequest<ReceivablePullPreview>(`${RECEIVABLE_API}/from-sales-order/${orderId}/pull-preview`, {
      method: 'GET',
    }),

  previewPullFromSalesDelivery: async (deliveryId: number) =>
    apiRequest<ReceivablePullPreview>(`${RECEIVABLE_API}/from-sales-delivery/${deliveryId}/pull-preview`, {
      method: 'GET',
    }),

  previewPullFromSalesDeliveries: async (deliveryIds: number[]) =>
    apiRequest<ReceivablePullPreview>(
      `${RECEIVABLE_API}/from-sales-deliveries/pull-preview?delivery_ids=${deliveryIds.join(',')}`,
      { method: 'GET' },
    ),

  getReceivable: (id: number) => {
    return apiRequest<Receivable>(`${RECEIVABLE_API}/${id}`, {
      method: 'GET',
    });
  },

  updateReceivable: (id: number, data: Partial<ReceivableCreateData>) => {
    return apiRequest<Receivable>(`${RECEIVABLE_API}/${id}`, {
      method: 'PUT',
      data,
    });
  },

  recordReceipt: (id: number, data: ReceiptRecordCreate) => {
    return apiRequest<Receivable>(`${RECEIVABLE_API}/${id}/receipt`, {
      method: 'POST',
      data,
    });
  },

  deleteReceivable: (id: number) => {
    return apiRequest<void>(`${RECEIVABLE_API}/${id}`, {
      method: 'DELETE',
    });
  },

  commitReceivable: (id: number) =>
    apiRequest<Receivable>(`/core/uni-audit/receivable/${id}/submit`, { method: 'POST' }),

  submitReceivableForReview: (id: number) =>
    apiRequest<Receivable>(`/core/uni-audit/receivable/${id}/submit_review`, { method: 'POST' }),

  withdrawReceivable: (id: number) =>
    apiRequest<Receivable>(`/core/uni-audit/receivable/${id}/withdraw`, { method: 'POST' }),

  approveReceivable: (id: number) =>
    apiRequest<Receivable>(`/core/uni-audit/receivable/${id}/approve`, { method: 'POST' }),

  revokeReceivable: (id: number) =>
    apiRequest<Receivable>(`/core/uni-audit/receivable/${id}/revoke`, { method: 'POST' }),

  mergeCreateReceipt: (data: MergeReceiptCreatePayload) =>
    apiRequest<MergeFinanceVoucherResult>(`${RECEIVABLE_API}/merge-receipt`, {
      method: 'POST',
      data,
    }),

  mergeCreateSalesInvoice: (data: MergeSalesInvoiceCreatePayload) =>
    apiRequest<MergeFinanceVoucherResult>(`${RECEIVABLE_API}/merge-sales-invoice`, {
      method: 'POST',
      data,
    }),
};

export type MergeFinanceAllocationLine = {
  source_id: number;
  amount: number;
};

export type MergeFinanceVoucherResult = {
  voucher_type: string;
  voucher_id: number;
  voucher_code: string;
  total_amount: number;
  partner_id: number;
  partner_name: string;
  allocations: Array<{ source_id: number; source_code?: string; amount: number }>;
};

export type MergeReceiptCreatePayload = {
  allocations: MergeFinanceAllocationLine[];
  receipt_date: string;
  payment_method: string;
  bank_account?: string;
  bank_account_id?: number;
  settlement_type?: string;
  notes?: string;
  attachments?: Record<string, unknown>[];
};

export type MergeSalesInvoiceCreatePayload = {
  allocations: MergeFinanceAllocationLine[];
  invoice_date: string;
  invoice_number?: string;
  invoice_type?: string;
  tax_rate?: number;
  notes?: string;
};
