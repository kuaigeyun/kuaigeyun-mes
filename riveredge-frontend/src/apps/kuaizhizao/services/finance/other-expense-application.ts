import { apiRequest } from '../../../../services/api';
import type { OtherVoucherLine } from './other-expense';

export const OTHER_EXPENSE_APPLICATION_RESOURCE = 'kuaicaiwu:other-expense-application';

const base = '/apps/kuaizhizao/other-expense-applications';

export type OtherExpenseApplicationVoucher = {
  id: number;
  application_code: string;
  business_date: string;
  counterparty_kind: string;
  counterparty_id?: number;
  counterparty_name?: string;
  total_amount: number;
  pushed_amount?: number;
  remaining_amount?: number;
  payment_method: string;
  bank_account_id?: number;
  status: string;
  notes?: string;
  attachments?: unknown[];
  lines: OtherVoucherLine[];
  capabilities?: Record<string, { allowed: boolean; reason?: string }>;
  linked_expenses?: { id: number; code: string }[];
};

const noop = async () => undefined;

export const otherExpenseApplicationService = {
  list: (params?: Record<string, unknown>) =>
    apiRequest<{ items: OtherExpenseApplicationVoucher[]; total: number }>(base, {
      method: 'GET',
      params,
    }),
  get: (id: number) => apiRequest<OtherExpenseApplicationVoucher>(`${base}/${id}`, { method: 'GET' }),
  create: (data: Record<string, unknown>) =>
    apiRequest<OtherExpenseApplicationVoucher>(base, { method: 'POST', data }),
  update: (id: number, data: Record<string, unknown>) =>
    apiRequest<OtherExpenseApplicationVoucher>(`${base}/${id}`, { method: 'PUT', data }),
  delete: (id: number) => apiRequest(`${base}/${id}`, { method: 'DELETE' }),
  submit: (id: number) => apiRequest<OtherExpenseApplicationVoucher>(`${base}/${id}/submit`, { method: 'POST' }),
  approve: (id: number, body?: { review_remarks?: string }) =>
    apiRequest<OtherExpenseApplicationVoucher>(`${base}/${id}/approve`, {
      method: 'POST',
      data: { approved: true, ...body },
    }),
  reject: (id: number, body?: { review_remarks?: string }) =>
    apiRequest<OtherExpenseApplicationVoucher>(`${base}/${id}/reject`, {
      method: 'POST',
      data: { approved: false, ...body },
    }),
  withdrawSubmit: (id: number) =>
    apiRequest<OtherExpenseApplicationVoucher>(`${base}/${id}/withdraw-submit`, { method: 'POST' }),
  pushOtherExpense: (id: number, data?: Record<string, unknown>) =>
    apiRequest<{ expense_id: number; expense_code: string }>(`${base}/${id}/push-other-expense`, {
      method: 'POST',
      data: data ?? {},
    }),
  confirm: noop,
  unconfirm: noop,
  cancel: noop,
};
