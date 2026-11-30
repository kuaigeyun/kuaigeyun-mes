import type { TFunction } from 'i18next';
import type { ProColumns } from '@ant-design/pro-components';
import React from 'react';
import {
  extractProTableSort,
  pickListSearchKeyword,
  pickSearchString,
  pickSearchTriStateBoolean,
} from '../../../utils/tableQueryKey';
import { parseSalesReportDateRange } from '../services/reports';
import { formatDateTime } from '../../../utils/format';
import { formDateRangeFormItemProps } from '../../../utils/formDate';
import {
  UniTableStackedPrimaryCell,
  UNI_TABLE_STACKED_AUDIT_COLUMN_DEFAULTS,
} from '../../../components/uni-table/stackedPrimaryColumn';

export const FINANCE_DOC_PINNED_STATUS_FIELD = 'status';

export const FINANCE_CRUD_PINNED_ACTIVE_FIELD = 'isActive';

export const FINANCE_AGING_BUCKET_VALUES = ['within_30', '31_60', '61_90', 'over_90'] as const;

export type FinanceAgingBucket = (typeof FINANCE_AGING_BUCKET_VALUES)[number];

export function parseFinanceAgingUrlFilters(searchParams: URLSearchParams): {
  aging_bucket?: FinanceAgingBucket;
  overdue_only?: boolean;
} {
  const rawBucket = searchParams.get('aging_bucket');
  const aging_bucket = FINANCE_AGING_BUCKET_VALUES.includes(rawBucket as FinanceAgingBucket)
    ? (rawBucket as FinanceAgingBucket)
    : undefined;
  const overdueRaw = searchParams.get('overdue_only');
  const overdue_only = overdueRaw === 'true' || overdueRaw === '1';
  return {
    aging_bucket,
    overdue_only: overdue_only || undefined,
  };
}

export function buildFinanceAgingListQuery(filters: {
  aging_bucket?: string;
  overdue_only?: boolean;
}): string {
  const params = new URLSearchParams();
  if (filters.aging_bucket) params.set('aging_bucket', filters.aging_bucket);
  if (filters.overdue_only) params.set('overdue_only', 'true');
  const query = params.toString();
  return query ? `?${query}` : '';
}

function pickBoolean(search: Record<string, unknown>, key: string): boolean | undefined {
  const v = search[key];
  if (v === true || v === 'true' || v === 1 || v === '1') return true;
  if (v === false || v === 'false' || v === 0 || v === '0') return false;
  return undefined;
}

function pickAgingBucket(
  searchFormValues?: Record<string, unknown> | null,
): FinanceAgingBucket | undefined {
  const v = pickSearchString(searchFormValues, 'aging_bucket');
  return v && FINANCE_AGING_BUCKET_VALUES.includes(v as FinanceAgingBucket)
    ? (v as FinanceAgingBucket)
    : undefined;
}

function pickOptionalId(search: Record<string, unknown>, key: string): number | undefined {
  const v = search[key];
  if (v == null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function resolveFinanceSort(sort?: Record<string, unknown>) {
  const { sortBy, sortOrder } = extractProTableSort(sort ?? {});
  if (!sortBy || !sortOrder) {
    return { sort_field: undefined, sort_order: undefined };
  }
  return {
    sort_field: sortBy,
    sort_order: sortOrder === 'desc' ? 'desc' : 'asc',
  };
}

export function normalizeFinanceListResponse<T>(
  res: { items?: T[]; data?: T[]; total?: number } | T[] | null | undefined,
): { data: T[]; total: number } {
  if (Array.isArray(res)) {
    return { data: res, total: res.length };
  }
  if (res && typeof res === 'object') {
    const data = Array.isArray(res.items) ? res.items : Array.isArray(res.data) ? res.data : [];
    const total = typeof res.total === 'number' ? res.total : data.length;
    return { data, total };
  }
  return { data: [], total: 0 };
}

export function formatFinanceDateTimeCell(value: unknown): string {
  if (!value) return '-';
  return formatDateTime(value as string | Date, 'YYYY-MM-DD HH:mm');
}

function resolveFinanceOperatorName(record: Record<string, unknown>, key: 'created' | 'updated'): string {
  const candidates =
    key === 'created'
      ? ['created_by_name', 'creator_name', 'created_user_name', 'createdByName', 'creatorName']
      : ['updated_by_name', 'updater_name', 'updated_user_name', 'updatedByName', 'updaterName'];
  for (const candidate of candidates) {
    const value = String(record[candidate] ?? '').trim();
    if (value) return value;
  }
  return '-';
}

function resolveFinanceAuditTime(record: Record<string, unknown>, key: 'created' | 'updated'): string {
  const value =
    key === 'created'
      ? (record.created_at ?? record.createdAt)
      : (record.updated_at ?? record.updatedAt);
  return formatFinanceDateTimeCell(value);
}

function resolveFinancePreferredAudit(record: Record<string, unknown>): { operator: string; time: string } {
  const updatedOperator = resolveFinanceOperatorName(record, 'updated');
  const updatedTime = resolveFinanceAuditTime(record, 'updated');
  if (updatedOperator !== '-' && updatedTime !== '-') {
    return { operator: updatedOperator, time: updatedTime };
  }
  const createdOperator = resolveFinanceOperatorName(record, 'created');
  const createdTime = resolveFinanceAuditTime(record, 'created');
  if (createdOperator !== '-' && createdTime !== '-') {
    return { operator: createdOperator, time: createdTime };
  }
  if (updatedTime !== '-') {
    return { operator: updatedOperator, time: updatedTime };
  }
  return { operator: createdOperator, time: createdTime };
}

export function financeDocCodePartnerSearchColumns(options: {
  docCodeLabel: string;
  docCodeField: string;
  partnerLabel: string;
  partnerIdField: string;
  partnerNameField: string;
  partnerOptions?: { label: string; value: number }[];
  /** 远程搜伙伴；与 partnerOptions 二选一，优先 request */
  partnerRequest?: (params: { keyWords?: string }) => Promise<{ label: string; value: number }[]>;
}): ProColumns[] {
  const partnerSelect: ProColumns = options.partnerRequest
    ? {
        title: options.partnerLabel,
        dataIndex: options.partnerIdField,
        hideInTable: true,
        order: 11,
        valueType: 'select',
        fieldProps: {
          showSearch: true,
          filterOption: false,
          allowClear: true,
        },
        debounceTime: 300,
        request: async ({ keyWords }) =>
          options.partnerRequest!({
            keyWords: typeof keyWords === 'string' ? keyWords : undefined,
          }),
      }
    : {
        title: options.partnerLabel,
        dataIndex: options.partnerIdField,
        hideInTable: true,
        order: 11,
        valueType: 'select',
        fieldProps: {
          options: options.partnerOptions ?? [],
          showSearch: true,
          optionFilterProp: 'label',
          allowClear: true,
        },
      };
  return [
    {
      title: options.docCodeLabel,
      dataIndex: options.docCodeField,
      hideInTable: true,
      order: 10,
      fieldProps: { allowClear: true },
    },
    partnerSelect,
    {
      title: options.partnerLabel,
      dataIndex: options.partnerNameField,
      hideInTable: true,
      order: 12,
      fieldProps: { allowClear: true },
    },
  ];
}

/** 统一审计列：表内仅一列「更新时间」（操作人 + 时间堆叠）；搜索区保留创建/更新日期范围。 */
export function financeDocCreatedUpdatedColumns<T extends object>(t: TFunction): ProColumns<T>[] {
  return [
    {
      title: t('common.updatedAt'),
      dataIndex: 'updated_at',
      ...UNI_TABLE_STACKED_AUDIT_COLUMN_DEFAULTS,
      sorter: true,
      render: (_, r) => {
        const preferred = resolveFinancePreferredAudit(r as Record<string, unknown>);
        return React.createElement(UniTableStackedPrimaryCell, {
          primary: preferred.operator,
          secondary: preferred.time,
          secondaryCopyable: false,
          primaryBold: false,
        });
      },
    } as ProColumns<T>,
    {
      title: t('common.createdAt'),
      dataIndex: 'created_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      order: 30,
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('common.updatedAt'),
      dataIndex: 'updated_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      order: 31,
      formItemProps: formDateRangeFormItemProps,
    },
  ];
}

function resolveFinanceArApListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
  options?: {
    docCodeField: string;
    partnerIdField: string;
    partnerNameField: string;
  },
): Record<string, string | number | boolean | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const { sort_field, sort_order } = resolveFinanceSort(sort);
  const { date_start: created_start_date, date_end: created_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'created_at_range',
    'createdAtRange',
  ]);
  const { date_start: updated_start_date, date_end: updated_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'updated_at_range',
    'updatedAtRange',
  ]);
  const { date_start: business_date_start, date_end: business_date_end } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'business_date_range',
    'businessDateRange',
  ]);
  const { date_start: due_date_start, date_end: due_date_end } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'due_date_range',
    'dueDateRange',
  ]);

  const params: Record<string, string | number | boolean | undefined> = {
    status: pickSearchString(searchFormValues, 'status'),
    review_status: pickSearchString(searchFormValues, 'review_status'),
    sort_field,
    sort_order,
    created_start_date,
    created_end_date,
    updated_start_date,
    updated_end_date,
    business_date_start,
    business_date_end,
    due_date_start,
    due_date_end,
    aging_bucket: pickAgingBucket(searchFormValues),
    overdue_only: pickBoolean(searchFormValues ?? {}, 'overdue_only'),
  };

  if (options) {
    const partnerId = pickOptionalId(searchFormValues ?? {}, options.partnerIdField);
    if (partnerId) params[options.partnerIdField] = partnerId;
  }

  if (fuzzyKeyword) {
    params.keyword = fuzzyKeyword;
  } else if (options) {
    const docCode = pickSearchString(searchFormValues, options.docCodeField);
    const partnerName = pickSearchString(searchFormValues, options.partnerNameField);
    if (docCode) params[options.docCodeField] = docCode;
    if (partnerName) params[options.partnerNameField] = partnerName;
  }

  return params;
}

export function resolveReceivableListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
  urlFilters?: { aging_bucket?: string; overdue_only?: boolean },
) {
  const params = resolveFinanceArApListParams(searchFormValues, sort, {
    docCodeField: 'receivable_code',
    partnerIdField: 'customer_id',
    partnerNameField: 'customer_name',
  });
  if (urlFilters?.aging_bucket && !params.aging_bucket) {
    params.aging_bucket = urlFilters.aging_bucket;
  }
  if (urlFilters?.overdue_only && params.overdue_only !== false) {
    params.overdue_only = true;
  }
  return params;
}

export function resolvePayableListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
  urlFilters?: { aging_bucket?: string; overdue_only?: boolean },
) {
  const params = resolveFinanceArApListParams(searchFormValues, sort, {
    docCodeField: 'payable_code',
    partnerIdField: 'supplier_id',
    partnerNameField: 'supplier_name',
  });
  if (urlFilters?.aging_bucket && !params.aging_bucket) {
    params.aging_bucket = urlFilters.aging_bucket;
  }
  if (urlFilters?.overdue_only && params.overdue_only !== false) {
    params.overdue_only = true;
  }
  return params;
}

function resolveFinanceVoucherListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
  options: {
    docCodeField: string;
    partnerIdField: string;
    partnerNameField: string;
    docDateRangeKeys: [string, string];
  },
): Record<string, string | number | boolean | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const { sort_field, sort_order } = resolveFinanceSort(sort);
  const { date_start: created_start_date, date_end: created_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'created_at_range',
    'createdAtRange',
  ]);
  const { date_start: updated_start_date, date_end: updated_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'updated_at_range',
    'updatedAtRange',
  ]);
  const { date_start: start_date, date_end: end_date } = parseSalesReportDateRange(searchFormValues ?? {}, options.docDateRangeKeys);

  const params: Record<string, string | number | boolean | undefined> = {
    status: pickSearchString(searchFormValues, 'status'),
    settlement_type: pickSearchString(searchFormValues, 'settlement_type'),
    sort_field,
    sort_order,
    created_start_date,
    created_end_date,
    updated_start_date,
    updated_end_date,
    start_date,
    end_date,
  };

  const partnerId = pickOptionalId(searchFormValues ?? {}, options.partnerIdField);
  if (partnerId) params[options.partnerIdField] = partnerId;

  if (fuzzyKeyword) {
    params.keyword = fuzzyKeyword;
  } else {
    const docCode = pickSearchString(searchFormValues, options.docCodeField);
    const partnerName = pickSearchString(searchFormValues, options.partnerNameField);
    if (docCode) params[options.docCodeField] = docCode;
    if (partnerName) params[options.partnerNameField] = partnerName;
  }

  return params;
}

export function resolveReceiptListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
) {
  return resolveFinanceVoucherListParams(searchFormValues, sort, {
    docCodeField: 'receipt_code',
    partnerIdField: 'customer_id',
    partnerNameField: 'customer_name',
    docDateRangeKeys: ['receipt_date_range', 'receiptDateRange'],
  });
}

/** 付款申请列表：模糊词走 keyword；高级搜索单号/供应商名亦映射 keyword */
export function resolvePaymentApplicationListParams(
  searchFormValues?: Record<string, unknown> | null,
): Record<string, string | number | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const params: Record<string, string | number | undefined> = {
    approvalPhase: pickSearchString(searchFormValues, 'approvalPhase'),
    paymentSettlement: pickSearchString(searchFormValues, 'paymentSettlement'),
  };

  const supplierId = pickOptionalId(searchFormValues ?? {}, 'supplierId');
  if (supplierId) params.supplier_id = supplierId;

  if (fuzzyKeyword) {
    params.keyword = fuzzyKeyword;
    return params;
  }

  const docCode = pickSearchString(searchFormValues, 'applicationCode');
  const supplierName = pickSearchString(searchFormValues, 'supplierName');
  const paymentReason =
    pickSearchString(searchFormValues, 'paymentReason')
    ?? pickSearchString(searchFormValues, 'payment_reason');
  if (docCode) {
    params.keyword = docCode;
  } else if (supplierName) {
    params.keyword = supplierName;
  } else if (paymentReason) {
    params.keyword = paymentReason;
  }

  return params;
}

/** 其他费用支出/申请：模糊词与高级搜索单号、往来、明细摘要合并为 keyword */
export function resolveMiscVoucherListKeywordParams(
  searchFormValues: Record<string, unknown> | null | undefined,
  options: {
    codeField: string;
    partnerNameField: string;
    lineSearchField?: string;
  },
): { keyword?: string } {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  if (fuzzyKeyword) {
    return { keyword: fuzzyKeyword };
  }
  const docCode = pickSearchString(searchFormValues, options.codeField);
  const partnerName = pickSearchString(searchFormValues, options.partnerNameField);
  const lineField = options.lineSearchField ?? 'lineKeyword';
  const lineHint = pickSearchString(searchFormValues, lineField);
  if (docCode) {
    return { keyword: docCode };
  }
  if (partnerName) {
    return { keyword: partnerName };
  }
  if (lineHint) {
    return { keyword: lineHint };
  }
  return {};
}

export const FINANCE_INVOICE_PINNED_REVIEW_FIELD = 'review_status';

export function financeInvoiceNumberSearchColumn(title: string, order = 13): ProColumns {
  return {
    title,
    dataIndex: 'invoice_number',
    hideInTable: true,
    order,
    fieldProps: { allowClear: true },
  };
}

function resolveFinanceInvoiceListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
  options: {
    docCodeField: string;
    partnerIdField: string;
    partnerNameField: string;
    docDateRangeKeys: [string, string];
  },
): Record<string, string | number | boolean | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const { sort_field, sort_order } = resolveFinanceSort(sort);
  const { date_start: created_start_date, date_end: created_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'created_at_range',
    'createdAtRange',
  ]);
  const { date_start: updated_start_date, date_end: updated_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'updated_at_range',
    'updatedAtRange',
  ]);
  const { date_start: start_date, date_end: end_date } = parseSalesReportDateRange(searchFormValues ?? {}, options.docDateRangeKeys);

  const params: Record<string, string | number | boolean | undefined> = {
    status: pickSearchString(searchFormValues, 'status'),
    review_status: pickSearchString(searchFormValues, 'review_status'),
    sort_field,
    sort_order,
    created_start_date,
    created_end_date,
    updated_start_date,
    updated_end_date,
    start_date,
    end_date,
  };

  const partnerId = pickOptionalId(searchFormValues ?? {}, options.partnerIdField);
  if (partnerId) params[options.partnerIdField] = partnerId;

  if (fuzzyKeyword) {
    params.keyword = fuzzyKeyword;
  } else {
    const docCode = pickSearchString(searchFormValues, options.docCodeField);
    const partnerName = pickSearchString(searchFormValues, options.partnerNameField);
    const invoiceNumber = pickSearchString(searchFormValues, 'invoice_number');
    if (docCode) params[options.docCodeField] = docCode;
    if (partnerName) params[options.partnerNameField] = partnerName;
    if (invoiceNumber) params.invoice_number = invoiceNumber;
  }

  return params;
}

export function resolveSalesInvoiceListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
) {
  const params = resolveFinanceInvoiceListParams(searchFormValues, sort, {
    docCodeField: 'invoice_code',
    partnerIdField: 'customer_id',
    partnerNameField: 'customer_name',
    docDateRangeKeys: ['invoice_date_range', 'invoiceDateRange'],
  });
  return params;
}

export function resolvePurchaseInvoiceListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
) {
  return resolveFinanceInvoiceListParams(searchFormValues, sort, {
    docCodeField: 'invoice_code',
    partnerIdField: 'supplier_id',
    partnerNameField: 'supplier_name',
    docDateRangeKeys: ['invoice_date_range', 'invoiceDateRange'],
  });
}

export function resolvePaymentListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
) {
  return resolveFinanceVoucherListParams(searchFormValues, sort, {
    docCodeField: 'payment_code',
    partnerIdField: 'supplier_id',
    partnerNameField: 'supplier_name',
    docDateRangeKeys: ['payment_date_range', 'paymentDateRange'],
  });
}

export function partnerStatementSearchColumns(options: {
  statementCodeLabel: string;
  partnerLabel: string;
  partnerOptions?: { label: string; value: number }[];
  partnerRequest?: (params: { keyWords?: string }) => Promise<{ label: string; value: number }[]>;
  periodLabel: string;
}): ProColumns[] {
  const partnerSelect: ProColumns = options.partnerRequest
    ? {
        title: options.partnerLabel,
        dataIndex: 'partner_id',
        hideInTable: true,
        order: 11,
        valueType: 'select',
        fieldProps: {
          showSearch: true,
          filterOption: false,
          allowClear: true,
        },
        debounceTime: 300,
        request: async ({ keyWords }) =>
          options.partnerRequest!({
            keyWords: typeof keyWords === 'string' ? keyWords : undefined,
          }),
      }
    : {
        title: options.partnerLabel,
        dataIndex: 'partner_id',
        hideInTable: true,
        order: 11,
        valueType: 'select',
        fieldProps: {
          options: options.partnerOptions ?? [],
          showSearch: true,
          optionFilterProp: 'label',
          allowClear: true,
        },
      };
  return [
    {
      title: options.statementCodeLabel,
      dataIndex: 'statement_code',
      hideInTable: true,
      order: 10,
      fieldProps: { allowClear: true },
    },
    partnerSelect,
    {
      title: options.partnerLabel,
      dataIndex: 'partner_name',
      hideInTable: true,
      order: 12,
      fieldProps: { allowClear: true },
    },
    {
      title: options.periodLabel,
      dataIndex: 'statement_period',
      hideInTable: true,
      order: 13,
      fieldProps: { allowClear: true, placeholder: 'YYYY-MM' },
    },
  ];
}

export function resolvePartnerStatementListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
  partnerType?: 'Customer' | 'Supplier' | 'Outsource',
): Record<string, string | number | boolean | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const { sort_field, sort_order } = resolveFinanceSort(sort);
  const { date_start: created_start_date, date_end: created_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'created_at_range',
    'createdAtRange',
  ]);
  const { date_start: updated_start_date, date_end: updated_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'updated_at_range',
    'updatedAtRange',
  ]);

  const params: Record<string, string | number | boolean | undefined> = {
    status: pickSearchString(searchFormValues, 'status'),
    statement_period: pickSearchString(searchFormValues, 'statement_period'),
    sort_field,
    sort_order,
    created_start_date,
    created_end_date,
    updated_start_date,
    updated_end_date,
  };

  if (partnerType) {
    params.partner_type = partnerType;
  }

  const partnerId = pickOptionalId(searchFormValues ?? {}, 'partner_id');
  if (partnerId) params.partner_id = partnerId;

  if (fuzzyKeyword) {
    params.keyword = fuzzyKeyword;
  } else {
    const statementCode = pickSearchString(searchFormValues, 'statement_code');
    const partnerName = pickSearchString(searchFormValues, 'partner_name');
    if (statementCode) params.statement_code = statementCode;
    if (partnerName) params.partner_name = partnerName;
  }

  return params;
}

export function prepaymentBalanceSearchColumns(partnerLabel: string): ProColumns[] {
  return [
    {
      title: partnerLabel,
      dataIndex: 'partner_name',
      hideInTable: true,
      order: 10,
      fieldProps: { allowClear: true },
    },
  ];
}

export function resolvePrepaymentBalanceListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
): Record<string, string | number | boolean | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const { sort_field, sort_order } = resolveFinanceSort(sort);

  const params: Record<string, string | number | boolean | undefined> = {
    sort_field,
    sort_order,
  };

  if (fuzzyKeyword) {
    params.keyword = fuzzyKeyword;
  } else {
    const name = pickSearchString(searchFormValues, 'partner_name');
    if (name) params.partner_name = name;
  }

  return params;
}

export function bankAccountSearchColumns(labels: {
  accountCode: string;
  accountName: string;
  bankName: string;
  accountNumber: string;
}): ProColumns[] {
  return [
    {
      title: labels.accountCode,
      dataIndex: 'account_code',
      hideInTable: true,
      order: 10,
      fieldProps: { allowClear: true },
    },
    {
      title: labels.accountName,
      dataIndex: 'account_name',
      hideInTable: true,
      order: 11,
      fieldProps: { allowClear: true },
    },
    {
      title: labels.bankName,
      dataIndex: 'bank_name',
      hideInTable: true,
      order: 12,
      fieldProps: { allowClear: true },
    },
    {
      title: labels.accountNumber,
      dataIndex: 'account_number',
      hideInTable: true,
      order: 13,
      fieldProps: { allowClear: true },
    },
  ];
}

export function resolveBankAccountListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
): Record<string, string | number | boolean | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const { sort_field, sort_order } = resolveFinanceSort(sort);
  const { date_start: created_start_date, date_end: created_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'created_at_range',
    'createdAtRange',
  ]);
  const { date_start: updated_start_date, date_end: updated_end_date } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'updated_at_range',
    'updatedAtRange',
  ]);

  const is_active = pickSearchTriStateBoolean(searchFormValues, FINANCE_CRUD_PINNED_ACTIVE_FIELD);

  const params: Record<string, string | number | boolean | undefined> = {
    sort_field,
    sort_order,
    is_active,
    created_start_date,
    created_end_date,
    updated_start_date,
    updated_end_date,
  };

  if (fuzzyKeyword) {
    params.keyword = fuzzyKeyword;
  } else {
    const accountCode = pickSearchString(searchFormValues, 'account_code');
    const accountName = pickSearchString(searchFormValues, 'account_name');
    const bankName = pickSearchString(searchFormValues, 'bank_name');
    const accountNumber = pickSearchString(searchFormValues, 'account_number');
    if (accountCode) params.account_code = accountCode;
    if (accountName) params.account_name = accountName;
    if (bankName) params.bank_name = bankName;
    if (accountNumber) params.account_number = accountNumber;
  }

  return params;
}

export function documentReconciliationGapSearchColumns(options: {
  docCodeLabel: string;
  docTypeLabel: string;
  docTypeEnum: Record<string, { text: string }>;
}): ProColumns[] {
  return [
    {
      title: options.docTypeLabel,
      dataIndex: 'doc_type',
      hideInTable: true,
      order: 10,
      valueType: 'select',
      valueEnum: options.docTypeEnum,
      fieldProps: { allowClear: true },
    },
    {
      title: options.docCodeLabel,
      dataIndex: 'doc_code',
      hideInTable: true,
      order: 11,
      fieldProps: { allowClear: true },
    },
  ];
}

export function resolveDocumentReconciliationGapListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
): Record<string, string | number | boolean | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const { sort_field, sort_order } = resolveFinanceSort(sort);

  const params: Record<string, string | number | boolean | undefined> = {
    sort_field,
    sort_order,
  };

  if (fuzzyKeyword) {
    params.keyword = fuzzyKeyword;
  } else {
    const docType = pickSearchString(searchFormValues, 'doc_type');
    const docCode = pickSearchString(searchFormValues, 'doc_code');
    if (docType) params.doc_type = docType;
    if (docCode) params.doc_code = docCode;
  }

  return params;
}

export function resolveSettlementHistoryListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
): Record<string, string | number | boolean | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const { sort_field, sort_order } = resolveFinanceSort(sort);
  const { date_start: settlement_date_start, date_end: settlement_date_end } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'settlement_date_range',
    'settlementDateRange',
  ]);
  const businessRaw = pickSearchString(searchFormValues, 'business_type');
  const business_type =
    businessRaw === 'receivable' || businessRaw === 'payable' ? businessRaw : undefined;
  const partnerId = pickOptionalId(searchFormValues ?? {}, 'partner_id');

  const params: Record<string, string | number | boolean | undefined> = {
    business_type,
    sort_field,
    sort_order,
    settlement_date_start,
    settlement_date_end,
  };
  if (partnerId) params.partner_id = partnerId;
  if (fuzzyKeyword) params.keyword = fuzzyKeyword;
  return params;
}

export function resolveBankTransactionListParams(
  searchFormValues?: Record<string, unknown> | null,
  sort?: Record<string, unknown>,
): Record<string, string | number | boolean | undefined> {
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
  const { sort_field, sort_order } = resolveFinanceSort(sort);
  const { date_start: transaction_date_start, date_end: transaction_date_end } = parseSalesReportDateRange(searchFormValues ?? {}, [
    'transaction_date_range',
    'transactionDateRange',
  ]);

  const params: Record<string, string | number | boolean | undefined> = {
    sort_field,
    sort_order,
    direction: pickSearchString(searchFormValues, 'direction'),
    transaction_date_start,
    transaction_date_end,
  };

  if (fuzzyKeyword) {
    params.keyword = fuzzyKeyword;
  } else {
    const sourceDocCode = pickSearchString(searchFormValues, 'source_doc_code');
    if (sourceDocCode) params.source_doc_code = sourceDocCode;
  }

  return params;
}

/** 轻财务列表表尾合计：对指定数值字段求和 */
export function sumNumericFieldsFromRows(
  rows: readonly Record<string, unknown>[],
  fields: readonly string[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const field of fields) {
    out[field] = rows.reduce((acc, row) => {
      const v = row[field];
      const n = typeof v === 'number' ? v : Number(v);
      return acc + (Number.isFinite(n) ? n : 0);
    }, 0);
  }
  return out;
}

export const PAYABLE_LIST_AMOUNT_SUMMARY_FIELDS = [
  'total_amount',
  'paid_amount',
  'remaining_amount',
] as const;

export const RECEIVABLE_LIST_AMOUNT_SUMMARY_FIELDS = [
  'total_amount',
  'received_amount',
  'remaining_amount',
] as const;

export const PAYMENT_LIST_AMOUNT_SUMMARY_FIELDS = [
  'total_amount',
  'settled_amount',
  'prepayment_deduction_amount',
  'unsettled_amount',
] as const;
