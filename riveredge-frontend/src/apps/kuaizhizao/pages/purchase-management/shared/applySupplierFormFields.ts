/**
 * 供应商选中后回填采购单据头字段（结算/付款/立账；对齐销售订单 applyCustomerFormFields）。
 */
import type { ProFormInstance } from '@ant-design/pro-components';
import {
  orgFinancePayableDefault,
  resolvePayableRecognitionFromPartner,
} from '../../../../../utils/documentLedgerRecognition';
import { formatUserDisplayLabel, normalizeUserDisplayName } from '../../../../../utils/userDisplay';
import {
  resolvePaymentMethodFromCustomer,
  resolvePaymentMixPercentsFromCustomer,
  resolvePaymentTermsDaysFromCustomer,
  resolveSettlementTermsFromCustomer,
} from '../../sales-management/shared/applyCustomerFormFields';
import {
  resolveSupplierContactFieldsFromPartner,
  supplierHasContactRows,
} from './partnerSupplierFormSnapshot';
import { mapPartnerReferenceDisplayItem, resolveReferenceDisplay } from '../../../../../utils/referenceDisplay';

export type SupplierLike = Record<string, unknown>;

export type UserLike = { id: number | string; [key: string]: unknown };

export function resolveFullSupplierFromList(
  supplier: SupplierLike,
  supplierList: SupplierLike[],
): SupplierLike {
  const id = Number(supplier.id ?? supplier.supplier_id);
  if (!Number.isFinite(id)) return supplier;
  const found = supplierList.find((x) => Number(x.id ?? x.supplier_id) === id);
  if (!found) return supplier;
  return { ...found, ...supplier };
}

function normalizeDocumentCurrencyCode(raw: unknown, fallback = 'CNY'): string {
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim().toUpperCase();
  }
  return fallback.trim().toUpperCase() || 'CNY';
}

/** 从供应商主数据解析需回填的表单字段 */
/** 采购入库等用 `pay_mode` 字段名的付款方式回填（含电汇/承兑比例） */
export function mapSupplierPaymentToReceiptForm(
  resolved: Record<string, unknown>,
): {
  pay_mode?: string;
  payment_wire_percent?: unknown;
  payment_acceptance_percent?: unknown;
  currency?: string;
} {
  return {
    ...(resolved.payment_method_code != null
      ? { pay_mode: resolved.payment_method_code as string }
      : { pay_mode: undefined }),
    payment_wire_percent: resolved.payment_wire_percent,
    payment_acceptance_percent: resolved.payment_acceptance_percent,
    ...(resolved.currency != null ? { currency: String(resolved.currency) } : {}),
  };
}

export function resolveSupplierFormFieldValues(
  supplier: SupplierLike,
  users: UserLike[] = [],
  orgPayableDefault = 'on_receipt',
  /** 供应商未维护默认币种时的单据本币（站点 default_currency，缺省 CNY） */
  defaultCurrency = 'CNY',
): Record<string, unknown> {
  const documentCurrency = normalizeDocumentCurrencyCode(defaultCurrency);
  const bIdRaw = supplier.buyerId ?? supplier.buyer_id;
  const bId =
    bIdRaw != null && bIdRaw !== '' && Number.isFinite(Number(bIdRaw)) ? Number(bIdRaw) : undefined;
  const buyer = bId != null ? users.find((u) => Number(u.id) === bId) : undefined;
  const bName = normalizeUserDisplayName(
    supplier.buyerName ??
      supplier.buyer_name ??
      (buyer ? formatUserDisplayLabel(buyer) : ''),
  );
  const paymentTermsDays = resolvePaymentTermsDaysFromCustomer(supplier);
  const paymentMethod = resolvePaymentMethodFromCustomer(supplier);
  const paymentMix = resolvePaymentMixPercentsFromCustomer(supplier);
  const settlementTerms = resolveSettlementTermsFromCustomer(supplier);
  const currencyRaw =
    supplier.defaultCurrencyCode ??
    supplier.default_currency_code ??
    supplier.currency ??
    supplier.currency_code;
  // 客商未维护默认币种 → 单据本币（禁止写 undefined 冲掉表单已有 CNY）
  const currency = normalizeDocumentCurrencyCode(currencyRaw, documentCurrency);
  const rateRaw = supplier.defaultExchangeRate ?? supplier.default_exchange_rate;
  const rateNum = rateRaw != null && rateRaw !== '' ? Number(rateRaw) : undefined;
  const exchangeRate =
    rateNum != null && Number.isFinite(rateNum) && rateNum > 0 ? rateNum : 1;
  const { supplier_contact, supplier_phone } = resolveSupplierContactFieldsFromPartner(supplier);
  return {
    supplier_name: supplier.name ?? supplier.supplier_name,
    supplier_contact,
    supplier_phone,
    ...(bId != null ? { buyer_id: bId, buyer_name: bName } : {}),
    ...(paymentMethod != null
      ? { payment_method_code: paymentMethod, ...paymentMix }
      : {
          payment_method_code: undefined,
          payment_wire_percent: undefined,
          payment_acceptance_percent: undefined,
        }),
    ...(settlementTerms != null
      ? { settlement_terms_code: settlementTerms }
      : { settlement_terms_code: undefined }),
    ...(paymentTermsDays != null
      ? { payment_terms_days: paymentTermsDays }
      : { payment_terms_days: undefined }),
    currency,
    exchange_rate: exchangeRate,
    payable_recognition: resolvePayableRecognitionFromPartner(supplier, orgPayableDefault),
  };
}

function buildClearSupplierFormFields(defaultCurrency = 'CNY'): Record<string, unknown> {
  const currency = normalizeDocumentCurrencyCode(defaultCurrency);
  return {
    supplier_name: undefined,
    supplier_contact: undefined,
    supplier_phone: undefined,
    payment_method_code: undefined,
    payment_wire_percent: undefined,
    payment_acceptance_percent: undefined,
    settlement_terms_code: undefined,
    payment_terms_days: undefined,
    currency,
    exchange_rate: 1,
    payable_recognition: undefined,
  };
}

export type ApplySupplierFormFieldsOptions = {
  users?: UserLike[];
  supplierList?: SupplierLike[];
  includeSupplierId?: boolean;
  orgPayableDefault?: string;
  /** 供应商未维护币种时回落；清空供应商时恢复为本币 */
  defaultCurrency?: string;
  /** 列表项无 contacts 时拉引用展示补联系人（采购订单等） */
  hostResource?: string;
};

/**
 * 用户点选供应商：列表缓存常无 contacts，须引用展示补全后再 apply（默认第一条联系人/电话）。
 */
export async function applySupplierFormFieldsWhenSelected(
  formRef: React.RefObject<ProFormInstance | undefined | null> | { current?: ProFormInstance | null },
  supplier: SupplierLike | null,
  options: ApplySupplierFormFieldsOptions = {},
): Promise<void> {
  if (!supplier) {
    applySupplierFormFields(formRef, null, options);
    return;
  }
  const full = options.supplierList
    ? resolveFullSupplierFromList(supplier, options.supplierList)
    : supplier;
  if (supplierHasContactRows(full)) {
    applySupplierFormFields(formRef, full, options);
    return;
  }
  const sid = Number(full.id ?? full.supplier_id);
  const hostResource = options.hostResource?.trim();
  if (!Number.isFinite(sid) || sid <= 0 || !hostResource) {
    applySupplierFormFields(formRef, full, options);
    return;
  }
  try {
    const items = await resolveReferenceDisplay({
      resource: 'master-data:supply-chain:supplier',
      recordIds: [sid],
      hostResource,
    });
    if (items.length) {
      applySupplierFormFields(formRef, mapPartnerReferenceDisplayItem(items[0]) as SupplierLike, options);
      return;
    }
  } catch {
    /* 权限或网络失败时仍回填列表已有字段 */
  }
  applySupplierFormFields(formRef, full, options);
}

export function applySupplierFormFields(
  formRef: React.RefObject<ProFormInstance | undefined | null> | { current?: ProFormInstance | null },
  supplier: SupplierLike | null,
  options: ApplySupplierFormFieldsOptions = {},
): void {
  const defaultCurrency = normalizeDocumentCurrencyCode(options.defaultCurrency);
  if (!supplier) {
    formRef.current?.setFieldsValue({
      ...buildClearSupplierFormFields(defaultCurrency),
      ...(options.includeSupplierId ? { supplier_id: undefined } : {}),
    });
    return;
  }
  const full = options.supplierList
    ? resolveFullSupplierFromList(supplier, options.supplierList)
    : supplier;
  const next = resolveSupplierFormFieldValues(
    full,
    options.users,
    options.orgPayableDefault ?? 'on_receipt',
    defaultCurrency,
  );
  const applyingSid = Number(full.id ?? full.supplier_id);
  const formSid = Number(formRef.current?.getFieldValue('supplier_id') ?? NaN);
  const sameSupplier =
    Number.isFinite(applyingSid) &&
    applyingSid > 0 &&
    Number.isFinite(formSid) &&
    formSid === applyingSid;
  if (sameSupplier) {
    const currentContact = String(formRef.current?.getFieldValue('supplier_contact') ?? '').trim();
    const currentPhone = String(formRef.current?.getFieldValue('supplier_phone') ?? '').trim();
    if (!String(next.supplier_contact ?? '').trim() && currentContact) {
      next.supplier_contact = currentContact;
    }
    if (!String(next.supplier_phone ?? '').trim() && currentPhone) {
      next.supplier_phone = currentPhone;
    }
  }
  if (next.buyer_id == null) {
    const currentId = formRef.current?.getFieldValue('buyer_id');
    const currentName = formRef.current?.getFieldValue('buyer_name');
    if (currentId != null && currentId !== '' && Number.isFinite(Number(currentId))) {
      next.buyer_id = Number(currentId);
      next.buyer_name = currentName;
    }
  }
  formRef.current?.setFieldsValue({
    ...(options.includeSupplierId ? { supplier_id: full.id ?? full.supplier_id } : {}),
    ...next,
  });
}

/** @deprecated 请用 applySupplierFormFields；保留给仅需立账回填的调用方 */
export function applySupplierLedgerRecognition(
  formRef: React.RefObject<ProFormInstance | undefined | null> | { current?: ProFormInstance | null },
  supplier: SupplierLike | null,
  orgPayableDefault = 'on_receipt',
): void {
  if (!supplier) {
    formRef.current?.setFieldsValue({ payable_recognition: undefined });
    return;
  }
  formRef.current?.setFieldsValue({
    payable_recognition: resolvePayableRecognitionFromPartner(supplier, orgPayableDefault),
  });
}

export function resolveOrgPayableDefaultFromBusinessConfig(
  businessConfig: { parameters?: { finance?: Record<string, unknown> } } | undefined,
): string {
  return orgFinancePayableDefault(businessConfig);
}
