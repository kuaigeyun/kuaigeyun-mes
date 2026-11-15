import { apiRequest } from '../../../../services/api';
import type { FinancePullCandidateListParams } from './financePullListParams';
import type { DocumentPushPreview } from '../../../kuaizhizao/services/purchase-requisition';
import type { ReceiptListParams, ReceiptVoucher } from './receipt';

export type ReceiptRefundPullCandidate = {
  id: number;
  code: string;
  receipt_code?: string;
  customer_id?: number;
  customer_name?: string;
  source_status?: string;
  source_date?: string;
  amount?: number;
  refunded_amount?: number;
  remaining_amount?: number;
  capabilities?: { pull_receipt_refund?: { allowed?: boolean; reason?: string } };
};

export type ReceiptRefundPullPreview = DocumentPushPreview & {
  source_type?: 'receipt';
  source_ids?: number[];
  customer_id?: number;
  customer_name?: string;
  max_push_total?: number;
};

export type ReceiptRefundCreateData = {
  customer_id: number;
  customer_name: string;
  total_amount: number;
  receipt_date: string;
  payment_method: string;
  bank_account?: string;
  bank_account_id?: number;
  counterparty_account_name?: string;
  counterparty_bank_name?: string;
  counterparty_bank_account?: string;
  notes?: string;
  attachments?: unknown;
  source_type: 'receipt';
  source_id?: number;
  source_ids?: number[];
};

const API = '/apps/kuaizhizao/receipt-refunds';

export const receiptRefundService = {
  create: (data: ReceiptRefundCreateData) =>
    apiRequest<ReceiptVoucher>(API, { method: 'POST', data }),

  list: (params: Omit<ReceiptListParams, 'settlement_type'>) =>
    apiRequest<{ items: ReceiptVoucher[]; total: number }>(API, { method: 'GET', params }),

  get: (id: number) => apiRequest<ReceiptVoucher>(`${API}/${id}`, { method: 'GET' }),

  confirm: (id: number) => apiRequest<ReceiptVoucher>(`${API}/${id}/confirm`, { method: 'POST' }),

  unconfirm: (id: number) =>
    apiRequest<ReceiptVoucher>(`${API}/${id}/unconfirm`, { method: 'POST' }),

  syncBank: (id: number) =>
    apiRequest<ReceiptVoucher>(`${API}/${id}/sync-bank`, { method: 'POST' }),

  cancel: (id: number) => apiRequest<ReceiptVoucher>(`${API}/${id}/cancel`, { method: 'POST' }),

  listPullCandidates: (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: ReceiptRefundPullCandidate[]; total: number; success: boolean }>(
      `${API}/pull-candidates/receipts`,
      { method: 'GET', params },
    ),

  previewPull: (receiptId: number) =>
    apiRequest<ReceiptRefundPullPreview>(`${API}/from-receipt/${receiptId}/pull-preview`, {
      method: 'GET',
    }),

  previewPullMulti: (receiptIds: number[]) =>
    apiRequest<ReceiptRefundPullPreview>(`${API}/from-receipts/pull-preview`, {
      method: 'GET',
      params: { receipt_ids: receiptIds.join(',') },
    }),

  resolveFromSalesReturn: (salesReturnId: number) =>
    apiRequest<{
      sales_return_id: number;
      sales_return_code?: string;
      customer_id?: number;
      customer_name?: string;
      source_ids: number[];
      source_codes?: string[];
    }>(`${API}/resolve-from-sales-return/${salesReturnId}`, { method: 'GET' }),

  commit: (id: number) =>
    apiRequest<ReceiptVoucher>(`/core/uni-audit/receipt_refund/${id}/submit`, { method: 'POST' }),

  submitForReview: (id: number) =>
    apiRequest<ReceiptVoucher>(`/core/uni-audit/receipt_refund/${id}/submit_review`, {
      method: 'POST',
    }),

  withdraw: (id: number) =>
    apiRequest<ReceiptVoucher>(`/core/uni-audit/receipt_refund/${id}/withdraw`, { method: 'POST' }),

  approve: (id: number) =>
    apiRequest<ReceiptVoucher>(`/core/uni-audit/receipt_refund/${id}/approve`, { method: 'POST' }),

  revoke: (id: number) =>
    apiRequest<ReceiptVoucher>(`/core/uni-audit/receipt_refund/${id}/revoke`, { method: 'POST' }),
};

export const RECEIPT_REFUND_RESOURCE = 'kuaicaiwu:receipt-refund';
