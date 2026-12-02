import { apiRequest } from '../../../../services/api';
import type { FinancePullCandidateListParams } from './financePullListParams';
import type { DocumentPushPreview } from '../../../kuaizhizao/services/purchase-requisition';

/** 与后端 `GET /payments` 的 `limit` 上限（`le=200`）一致；全量分页拉取（导出）须以此为页大小 */
export const PAYMENT_LIST_MAX_LIMIT = 200;

/** 当前筛选条件下的付款金额合计（后端一条条件聚合 SQL，与列表展示口径一致） */
export type PaymentListSummary = {
  total: number;
  total_amount: number | string;
  settled_amount: number | string;
  prepayment_deduction_amount: number | string;
  unsettled_amount: number | string;
};

export interface PaymentListParams {
  skip?: number;
  limit?: number;
  status?: string;
  supplier_id?: number;
  unsettled_only?: boolean;
  settlement_type?: string;
  source_id?: number;
  start_date?: string;
  end_date?: string;
  keyword?: string;
  payment_code?: string;
  supplier_name?: string;
  created_start_date?: string;
  created_end_date?: string;
  updated_start_date?: string;
  updated_end_date?: string;
  sort_field?: string;
  sort_order?: 'asc' | 'desc';
}

export interface PaymentVoucher {
  id: number;
  payment_code: string;
  supplier_id: number;
  supplier_name: string;
  total_amount: number;
  settled_amount: number;
  unsettled_amount: number;
  /** 列表 enrichment：关联应付单应付总额合计 */
  linked_payable_total_amount?: number | null;
  /** 列表 enrichment：关联应付单剩余金额合计 */
  linked_payable_remaining_amount?: number | null;
  payment_date: string;
  payment_method: string;
  bank_account?: string;
  bank_account_id?: number;
  counterparty_account_name?: string;
  counterparty_bank_name?: string;
  counterparty_bank_account?: string;
  advance_payee_id?: number;
  advance_payee_name?: string;
  status: string;
  review_status?: string;
  audit?: { phase?: string; allowed_actions?: string[] };
  settlement_type?: string;
  refunded_amount?: number;
  refund_execution_status?: string;
  notes?: string;
  /** 来自付款申请：确认过账前必须上传付款凭证 */
  require_payment_voucher?: boolean;
  attachments?: unknown;
  created_at: string;
  updated_at?: string;
  created_by_name?: string;
  updated_by_name?: string;
  linked_source_documents?: Array<{
    source_type: 'payable' | 'payment_application' | string;
    id: number;
    code: string;
  }>;
  capabilities?: {
    pull_payment_refund?: { allowed?: boolean; reason?: string };
    repair_bank_flow?: { allowed?: boolean; reason?: string };
    print?: { allowed?: boolean; reason?: string };
  };
  pull_lines?: Array<{
    line_no: number;
    source_type: string;
    source_id: number;
    source_code?: string;
    amount: number;
    max_amount?: number;
  }>;
  offset_prepayment_lines?: Array<{
    line_no: number;
    prepayment_payment_id: number;
    source_code?: string;
    amount: number;
    purchase_order_id?: number;
    purchase_order_code?: string;
    unsettled_amount?: number;
  }>;
}

export type PaymentPullPreview = DocumentPushPreview & {
  source_type?: 'payable' | 'payment_application';
  source_ids?: number[];
  supplier_id?: number;
  supplier_name?: string;
  payable_id?: number | null;
  payable_code?: string | null;
  require_payment_voucher?: boolean;
  max_push_total?: number;
  counterparty_account_name?: string | null;
  counterparty_bank_name?: string | null;
  counterparty_bank_account?: string | null;
  payment_method?: string | null;
  advance_payee_id?: number | null;
  advance_payee_name?: string | null;
};

export type PrepaymentPaymentPullCandidate = {
  id: number;
  prepayment_payment_id?: number;
  code: string;
  payment_code?: string;
  supplier_id?: number;
  supplier_name?: string;
  source_date?: string;
  source_status?: string;
  status?: string;
  payment_method?: string;
  total_amount?: number;
  settled_amount?: number;
  unsettled_amount?: number;
  remaining_amount?: number;
  purchase_order_id?: number;
  purchase_order_code?: string;
  capabilities?: { pull_payment?: { allowed?: boolean; reason?: string } };
};

export type PaymentPullCandidate = {
  id: number;
  code: string;
  payable_code?: string;
  application_kind?: 'prepayment' | 'goods' | 'mixed' | 'invoice' | string;
  supplier_id?: number;
  supplier_name?: string;
  source_status?: string;
  review_status?: string;
  source_date?: string;
  expected_payment_date?: string;
  amount?: number;
  remaining_amount?: number;
  capabilities?: { pull_payment?: { allowed?: boolean; reason?: string } };
};

export type PaymentCreateData = {
  supplier_id: number;
  supplier_name: string;
  total_amount: number;
  payment_date: string;
  payment_method: string;
  bank_account?: string;
  bank_account_id?: number;
  counterparty_account_name?: string;
  counterparty_bank_name?: string;
  counterparty_bank_account?: string;
  advance_payee_id?: number;
  advance_payee_name?: string;
  settlement_type?: string;
  notes?: string;
  require_payment_voucher?: boolean;
  attachments?: unknown;
  source_type?: 'payable' | 'payment_application';
  source_id?: number;
  source_ids?: number[];
  pull_lines?: Array<{
    source_type: string;
    source_id: number;
    source_code?: string;
    amount: number;
  }>;
  offset_prepayment_lines?: Array<{
    prepayment_payment_id: number;
    source_code?: string;
    amount: number;
  }>;
};

const PAYMENT_API = '/apps/kuaizhizao/payments';

function normalizePayableIdsForPull(payableIds: number[]): number[] {
  const ordered: number[] = [];
  const seen = new Set<number>();
  for (const raw of payableIds) {
    const id = Number(raw);
    if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    ordered.push(id);
  }
  if (!ordered.length) {
    throw new Error('请至少选择一张应付单');
  }
  return ordered;
}

function mergePaymentPayablePullPreviews(
  payableIds: number[],
  fragments: PaymentPullPreview[],
): PaymentPullPreview {
  const mergedItems: NonNullable<PaymentPullPreview['items']> = [];
  const blockingReasons: string[] = [];
  let supplierId: number | undefined;
  let supplierName = '';
  const codes: string[] = [];

  payableIds.forEach((pid, index) => {
    const fragment = fragments[index];
    const fragSupplier = Number(fragment.supplier_id ?? 0);
    if (supplierId === undefined) {
      supplierId = fragSupplier;
      supplierName = String(fragment.supplier_name ?? '');
    } else if (fragSupplier !== supplierId) {
      throw new Error('多笔一起加载须为同一供应商');
    }

    codes.push(String(fragment.source_code ?? pid));
    if (fragment.has_blocking_issues) {
      const reason = String(fragment.blocking_reason ?? '').trim();
      if (reason) blockingReasons.push(reason);
    }
    for (const item of fragment.items ?? []) {
      mergedItems.push({
        ...item,
        payable_id: pid,
      });
    }
  });

  const maxPushTotal = mergedItems.reduce(
    (sum, item) => sum + Number(item.max_push_quantity ?? 0),
    0,
  );
  const allowed = blockingReasons.length === 0 && maxPushTotal > 0;
  const joinedCodes = codes.join('、');

  return {
    target_type: 'payment',
    source_type: 'payable',
    source_id: payableIds[0],
    source_ids: payableIds,
    source_code: joinedCodes,
    summary: allowed
      ? `将从 ${payableIds.length} 张应付单创建付款单（可付款合计 ¥${maxPushTotal.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}）`
      : '所选应付单当前不可一起加载付款单',
    items: mergedItems,
    has_blocking_issues: !allowed,
    blocking_reason: blockingReasons[0] ?? null,
    tip: '付款金额不可超过可付款合计；作废未核销付款单后，可付款金额自动回退。',
    supplier_id: supplierId,
    supplier_name: supplierName,
    max_push_total: maxPushTotal,
    payable_id: payableIds[0],
    payable_code: codes[0] ?? null,
  };
}

export const paymentService = {
  create: (data: PaymentCreateData) =>
    apiRequest<PaymentVoucher>(PAYMENT_API, {
      method: 'POST',
      data,
    }),

  listPayments: (params: PaymentListParams) => {
    return apiRequest<{ items: PaymentVoucher[]; total: number }>(PAYMENT_API, {
      method: 'GET',
      params,
    });
  },

  summarizePayments: (
    params: Omit<PaymentListParams, 'skip' | 'limit' | 'sort_field' | 'sort_order'>,
  ) =>
    apiRequest<PaymentListSummary>(`${PAYMENT_API}/summary`, {
      method: 'GET',
      params,
    }),

  getPayment: (id: number) => {
    return apiRequest<PaymentVoucher>(`${PAYMENT_API}/${id}`, {
      method: 'GET',
    });
  },

  commitPayment: (id: number) =>
    apiRequest<PaymentVoucher>(`/core/uni-audit/payment/${id}/submit`, { method: 'POST' }),

  submitPaymentForReview: (id: number) =>
    apiRequest<PaymentVoucher>(`/core/uni-audit/payment/${id}/submit_review`, { method: 'POST' }),

  withdrawPayment: (id: number) =>
    apiRequest<PaymentVoucher>(`/core/uni-audit/payment/${id}/withdraw`, { method: 'POST' }),

  approvePayment: (id: number) =>
    apiRequest<PaymentVoucher>(`/core/uni-audit/payment/${id}/approve`, { method: 'POST' }),

  revokePayment: (id: number) =>
    apiRequest<PaymentVoucher>(`/core/uni-audit/payment/${id}/revoke`, { method: 'POST' }),

  confirmPayment: (id: number) => {
    return apiRequest<PaymentVoucher>(`${PAYMENT_API}/${id}/confirm`, {
      method: 'POST',
    });
  },

  repairSettlement: (id: number) => {
    return apiRequest<PaymentVoucher>(`${PAYMENT_API}/${id}/repair-settlement`, {
      method: 'POST',
    });
  },

  cancelPayment: (id: number) => {
    return apiRequest<PaymentVoucher>(`${PAYMENT_API}/${id}/cancel`, {
      method: 'POST',
    });
  },

  unconfirmPayment: (id: number) => {
    return apiRequest<PaymentVoucher>(`${PAYMENT_API}/${id}/unconfirm`, {
      method: 'POST',
    });
  },

  updatePayment: (id: number, data: Partial<PaymentCreateData>) => {
    return apiRequest<PaymentVoucher>(`${PAYMENT_API}/${id}`, {
      method: 'PUT',
      data,
    });
  },

  deletePayment: (id: number) => {
    return apiRequest<void>(`${PAYMENT_API}/${id}`, {
      method: 'DELETE',
    });
  },

  listPayablePullCandidates: async (params?: FinancePullCandidateListParams) =>
    apiRequest<{ data: PaymentPullCandidate[]; total: number; success: boolean }>(
      `${PAYMENT_API}/pull-candidates/payables`,
      { method: 'GET', params },
    ),

  previewPullFromPayable: async (payableId: number) =>
    apiRequest<PaymentPullPreview>(`${PAYMENT_API}/from-payable/${payableId}/pull-preview`, {
      method: 'GET',
    }),

  previewPullFromPayables: async (payableIds: number[]) => {
    const ids = normalizePayableIdsForPull(payableIds);
    if (ids.length === 1) {
      return paymentService.previewPullFromPayable(ids[0]);
    }
    const fragments = await Promise.all(
      ids.map((id) => paymentService.previewPullFromPayable(id)),
    );
    return mergePaymentPayablePullPreviews(ids, fragments);
  },

  listPrepaymentPaymentPullCandidates: async (params: {
    skip?: number;
    limit?: number;
    keyword?: string;
    supplier_id: number;
  }) =>
    apiRequest<{ data: PrepaymentPaymentPullCandidate[]; total: number; success: boolean }>(
      `${PAYMENT_API}/pull-candidates/prepayment-payments`,
      { method: 'GET', params },
    ),

  listPaymentApplicationPullCandidates: async (params?: {
    skip?: number;
    limit?: number;
    keyword?: string;
    supplier_id?: number;
    application_kind?: 'prepayment' | 'goods';
  }) =>
    apiRequest<{ data: PaymentPullCandidate[]; total: number; success: boolean }>(
      `${PAYMENT_API}/pull-candidates/payment-applications`,
      { method: 'GET', params },
    ),

  previewPullFromPaymentApplication: async (applicationId: number) =>
    apiRequest<PaymentPullPreview>(
      `${PAYMENT_API}/from-payment-application/${applicationId}/pull-preview`,
      { method: 'GET' },
    ),

  previewPullFromPurchaseOrder: async (purchaseOrderId: number) =>
    apiRequest<PaymentPullPreview>(
      `${PAYMENT_API}/from-purchase-order/${purchaseOrderId}/pull-preview`,
      { method: 'GET' },
    ),
};
