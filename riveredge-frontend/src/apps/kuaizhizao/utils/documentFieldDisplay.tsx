/**
 * 业务单据列表/详情：金额与客户供应商名称字段权限展示（与角色 registry resource 一致）
 */
import React from 'react';
import { AmountDisplay, PartyNameDisplay } from '../../../components/permission';
import { resolveDocumentCurrencyInputPrefix } from './documentCurrencyDisplay';

export type DocumentPartyRecord = {
  customer_name?: string | null;
  supplier_name?: string | null;
};

export function renderDocumentPartyNameDisplay(
  val: unknown,
  fieldResource: string,
  fieldName: 'customer_name' | 'supplier_name',
): React.ReactNode {
  return (
    <PartyNameDisplay
      resource={fieldResource}
      fieldName={fieldName}
      value={val == null ? '' : String(val)}
    />
  );
}

/** 叠列主行：客户或供应商名称走字段权限 */
export function resolveDocumentStackedPartyPrimary(
  fieldResource: string,
  record: DocumentPartyRecord,
): { primary: string; primaryContent: React.ReactNode } | null {
  if (record.customer_name) {
    const value = String(record.customer_name);
    return {
      primary: value,
      primaryContent: renderDocumentPartyNameDisplay(value, fieldResource, 'customer_name'),
    };
  }
  if (record.supplier_name) {
    const value = String(record.supplier_name);
    return {
      primary: value,
      primaryContent: renderDocumentPartyNameDisplay(value, fieldResource, 'supplier_name'),
    };
  }
  return null;
}

export function renderDocumentAmountDisplay(
  val: unknown,
  fieldResource: string,
  fieldName:
    | 'total_amount'
    | 'unit_price'
    | 'amount'
    | 'tax_amount'
    | 'untaxed_amount'
    | 'total_request_amount'
    | 'remaining_amount'
    | 'paid_amount'
    | 'invoice_amount'
    | 'discount_amount'
    | 'before_total_amount'
    | 'after_total_amount' = 'total_amount',
  currencyCode?: string | null,
): React.ReactNode {
  const num = val == null || val === '' ? null : Number(val);
  if (num == null || !Number.isFinite(num)) {
    return '-';
  }
  const prefix = resolveDocumentCurrencyInputPrefix(currencyCode);
  return (
    <AmountDisplay resource={fieldResource} fieldName={fieldName} value={num} prefix={prefix} />
  );
}