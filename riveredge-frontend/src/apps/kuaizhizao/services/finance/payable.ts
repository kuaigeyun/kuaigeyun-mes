import { apiRequest } from '../../../../services/api';
import type { FinancePullCandidateListParams } from './financePullListParams';
import type { DocumentPushPreview } from '../../../kuaizhizao/services/purchase-requisition';
import { Payable, PayableCreateData, PayableListParams, PaymentRecordCreate } from '../../types/finance/payable';

const PAYABLE_API = '/apps/kuaizhizao/payables';

/** 与后端 `GET /payables` 的 `limit` 上限（`le=200`）一致；全量分页拉取（导出）须以此为页大小 */
export const PAYABLE_LIST_MAX_LIMIT = 200;

export type PayablePullReceiptDetailLine = {
  line_no: number;
  purchase_receipt_item_id: number;
  material_code: string;
  material_name: string;
  material_spec?: string | null;
  unit: string;
  quantity: number;
  unit_price: number;
  amount: number;
  occupied_amount: number;
  max_push_amount: number;
  max_push_quantity: number;
};

export type PayablePullPreview = DocumentPushPreview & {
  source_type?: 'purchase_order' | 'purchase_receipt';
  source_ids?: number[];
  supplier_id?: number;
  supplier_name?: string;
  purchase_order_id?: number | null;
  purchase_order_code?: string | null;
  max_push_total?: number;
  detail_lines?: PayablePullReceiptDetailLine[];
};

export type PullPurchaseReceiptLinePayload = {
  purchase_receipt_item_id: number;
  amount: number;
};

export type PayablePullCandidate = {
  id: number;
  code: string;
  order_code?: string;
  receipt_code?: string;
  supplier_name?: string;
  supplier_id?: number;
  source_status?: string;
  source_date?: string;
  amount?: number;
  capabilities?: { pull_payable?: { allowed?: boolean; reason?: string } };
};

export type PayableListItem = Payable & {
  capabilities?: { push_payment?: { allowed?: boolean; reason?: string } };
};

/** 当前筛选条件下的应付金额合计（后端一条聚合 SQL，与列表同筛选口径） */
export type PayableListSummary = {
  total: number;
  total_amount: number | string;
  paid_amount: number | string;
  remaining_amount: number | string;
};

export const payableService = {
  createPayable: (data: PayableCreateData) => {
    return apiRequest<Payable>(PAYABLE_API, {
      method: 'POST',
      data,
    });
  },

  listPayables: (params: PayableListParams) => {
    return apiRequest<{ items: PayableListItem[]; total: number }>(PAYABLE_API, {
      method: 'GET',
      params,
    });
  },

  summarizePayables: (params: Omit<PayableListParams, 'skip' | 'limit' | 'sort_field' | 'sort_order'>) =>
    apiRequest<PayableListSummary>(`${PAYABLE_API}/summary`, {
      method: 'GET',
      params,
    }),

  listPurchaseOrderPullCandidates: async (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: PayablePullCandidate[]; total: number; success: boolean }>(
      `${PAYABLE_API}/pull-candidates/purchase-orders`,
      { method: 'GET', params },
    ),

  listPurchaseReceiptPullCandidates: async (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: PayablePullCandidate[]; total: number; success: boolean }>(
      `${PAYABLE_API}/pull-candidates/purchase-receipts`,
      { method: 'GET', params },
    ),

  previewPullFromPurchaseOrder: async (orderId: number) =>
    apiRequest<PayablePullPreview>(`${PAYABLE_API}/from-purchase-order/${orderId}/pull-preview`, {
      method: 'GET',
    }),

  previewPullFromPurchaseReceipt: async (receiptId: number) =>
    apiRequest<PayablePullPreview>(`${PAYABLE_API}/from-purchase-receipt/${receiptId}/pull-preview`, {
      method: 'GET',
    }),

  previewPullFromPurchaseReceipts: async (receiptIds: number[]) =>
    apiRequest<PayablePullPreview>(
      `${PAYABLE_API}/from-purchase-receipts/pull-preview?receipt_ids=${receiptIds.join(',')}`,
      { method: 'GET' },
    ),

  getPayable: (id: number) => {
    return apiRequest<Payable>(`${PAYABLE_API}/${id}`, {
      method: 'GET',
    });
  },

  updatePayable: (id: number, data: Partial<PayableCreateData>) => {
    return apiRequest<Payable>(`${PAYABLE_API}/${id}`, {
      method: 'PUT',
      data,
    });
  },

  recordPayment: (id: number, data: PaymentRecordCreate) => {
    return apiRequest<Payable>(`${PAYABLE_API}/${id}/payment`, {
      method: 'POST',
      data,
    });
  },

  deletePayable: (id: number) => {
    return apiRequest<void>(`${PAYABLE_API}/${id}`, {
      method: 'DELETE',
    });
  },

  commitPayable: (id: number) =>
    apiRequest<Payable>(`/core/uni-audit/payable/${id}/submit`, { method: 'POST' }),

  submitPayableForReview: (id: number) =>
    apiRequest<Payable>(`/core/uni-audit/payable/${id}/submit_review`, { method: 'POST' }),

  withdrawPayable: (id: number) =>
    apiRequest<Payable>(`/core/uni-audit/payable/${id}/withdraw`, { method: 'POST' }),

  approvePayable: (id: number) =>
    apiRequest<Payable>(`/core/uni-audit/payable/${id}/approve`, { method: 'POST' }),

  revokePayable: (id: number) =>
    apiRequest<Payable>(`/core/uni-audit/payable/${id}/revoke`, { method: 'POST' }),

  mergeCreatePayment: (data: MergePaymentCreatePayload) =>
    apiRequest<MergeFinanceVoucherResult>(`${PAYABLE_API}/merge-payment`, {
      method: 'POST',
      data,
    }),

  mergeCreatePurchaseInvoice: (data: MergePurchaseInvoiceCreatePayload) =>
    apiRequest<MergeFinanceVoucherResult>(`${PAYABLE_API}/merge-purchase-invoice`, {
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

export type MergePaymentCreatePayload = {
  allocations: MergeFinanceAllocationLine[];
  payment_date: string;
  payment_method: string;
  bank_account?: string;
  bank_account_id?: number;
  settlement_type?: string;
  notes?: string;
  attachments?: Record<string, unknown>[];
};

export type MergePurchaseInvoiceCreatePayload = {
  allocations: MergeFinanceAllocationLine[];
  invoice_date: string;
  invoice_number: string;
  invoice_type?: string;
  tax_rate?: number;
  notes?: string;
};
