/**
 * 客户主数据 → 销售单据头联系人/收货地址（联系人明细 + 地址明细真源）
 */

import type { PartnerAddress, PartnerContact } from '../../../../master-data/types/supply-chain';
import type { CustomerLike } from './applyCustomerFormFields';

function pickText(row: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const raw = row[key];
    if (raw == null) continue;
    const text = String(raw).trim();
    if (text) return text;
  }
  return undefined;
}

function normalizeContactRows(customer: CustomerLike): PartnerContact[] {
  const raw = customer.contacts;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((row) => row && typeof row === 'object')
    .map((row) => row as PartnerContact);
}

function normalizeAddressRows(customer: CustomerLike): PartnerAddress[] {
  const raw = customer.addresses;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((row) => row && typeof row === 'object')
    .map((row) => row as PartnerAddress);
}

function pickAddressRow(
  rows: PartnerAddress[],
  type: string,
): PartnerAddress | undefined {
  return rows.find((row) => {
    const code = pickText(row as Record<string, unknown>, 'addressType', 'address_type');
    return code === type;
  });
}

function addressRowIdentityKey(row: Record<string, unknown>): string {
  return [
    pickText(row, 'addressType', 'address_type') ?? '',
    pickText(row, 'address') ?? '',
    pickText(row, 'contactName', 'contact_name') ?? '',
    pickText(row, 'contactPhone', 'contact_phone') ?? '',
  ].join('\u0000');
}

/** 合并列表缓存与引用详情，避免地址/联系人明细缺行 */
export function mergePartnerCustomerDetail(
  listCustomer: CustomerLike | null,
  fetched: CustomerLike | null,
): CustomerLike | null {
  if (!listCustomer && !fetched) return null;
  if (!listCustomer) return fetched;
  if (!fetched) return listCustomer;

  const contactMap = new Map<string, PartnerContact>();
  for (const row of [...normalizeContactRows(listCustomer), ...normalizeContactRows(fetched)]) {
    const r = row as Record<string, unknown>;
    const key = [
      pickText(r, 'contactPerson', 'contact_person') ?? '',
      pickText(r, 'phone') ?? '',
    ].join('\u0000');
    if (key === '\u0000') continue;
    contactMap.set(key, row);
  }

  const addressMap = new Map<string, PartnerAddress>();
  for (const row of [...normalizeAddressRows(listCustomer), ...normalizeAddressRows(fetched)]) {
    const r = row as Record<string, unknown>;
    if (!pickText(r, 'address')) continue;
    addressMap.set(addressRowIdentityKey(r), row);
  }

  return {
    ...listCustomer,
    ...fetched,
    ...(contactMap.size > 0 ? { contacts: Array.from(contactMap.values()) } : {}),
    ...(addressMap.size > 0 ? { addresses: Array.from(addressMap.values()) } : {}),
  };
}

function pickPrimaryContactRow(contacts: PartnerContact[]): PartnerContact | undefined {
  if (!contacts.length) return undefined;
  const defaultRow = contacts.find(
    (row) => Boolean(row.isDefault ?? (row as Record<string, unknown>).is_default),
  );
  return defaultRow ?? contacts[0];
}

function contactPickValue(contact: string, phone?: string): string {
  return `${contact}\u0000${String(phone ?? '').trim()}`;
}

export function resolveCustomerContactFieldsFromPartner(
  customer: CustomerLike,
): { customer_contact?: string; customer_phone?: string } {
  const contacts = normalizeContactRows(customer);

  const primary = pickPrimaryContactRow(contacts);
  if (primary) {
    const row = primary as Record<string, unknown>;
    const contact = pickText(row, 'contactPerson', 'contact_person');
    const phone = pickText(row, 'phone');
    return {
      ...(contact != null ? { customer_contact: contact } : {}),
      ...(phone != null ? { customer_phone: phone } : {}),
    };
  }

  const deliveryAddress = pickAddressRow(normalizeAddressRows(customer), 'delivery');
  if (deliveryAddress) {
    const row = deliveryAddress as Record<string, unknown>;
    const contact = pickText(row, 'contactName', 'contact_name');
    const phone = pickText(row, 'contactPhone', 'contact_phone');
    if (contact != null || phone != null) {
      return {
        ...(contact != null ? { customer_contact: contact } : {}),
        ...(phone != null ? { customer_phone: phone } : {}),
      };
    }
  }

  const contact = pickText(customer, 'contactPerson', 'contact_person', 'contact', 'customer_contact');
  const phone = pickText(customer, 'phone', 'customer_phone');

  return {
    ...(contact != null ? { customer_contact: contact } : {}),
    ...(phone != null ? { customer_phone: phone } : {}),
  };
}

export type CustomerContactPickOption = {
  /** 表单内唯一键（姓名与电话组合，不写入单据） */
  value: string;
  contact: string;
  label: string;
  phone?: string;
};

export type CustomerAddressPickOption = {
  value: string;
  label: string;
  addressType?: string;
};

export function buildCustomerContactPickOptions(customer: CustomerLike): CustomerContactPickOption[] {
  const seen = new Set<string>();
  const out: CustomerContactPickOption[] = [];
  const push = (name?: string, phone?: string, suffix?: string) => {
    const contact = name?.trim();
    if (!contact) return;
    const phoneText = phone?.trim() || undefined;
    const value = contactPickValue(contact, phoneText);
    if (seen.has(value)) return;
    seen.add(value);
    const base = phoneText ? `${contact} ${phoneText}` : contact;
    const label = suffix ? `${suffix} ${base}` : base;
    out.push({ value, contact, label, phone: phoneText });
  };

  for (const row of normalizeContactRows(customer)) {
    const r = row as Record<string, unknown>;
    push(
      pickText(r, 'contactPerson', 'contact_person'),
      pickText(r, 'phone'),
      undefined,
    );
  }
  for (const row of normalizeAddressRows(customer)) {
    const r = row as Record<string, unknown>;
    const addressType = pickText(r, 'addressType', 'address_type') || 'other';
    const suffix =
      addressType === 'delivery'
        ? '收货'
        : addressType === 'registered'
          ? '注册'
          : addressType === 'invoice'
            ? '开票'
            : '地址';
    push(
      pickText(r, 'contactName', 'contact_name'),
      pickText(r, 'contactPhone', 'contact_phone'),
      suffix,
    );
  }
  push(
    pickText(customer, 'contactPerson', 'contact_person', 'contact', 'customer_contact'),
    pickText(customer, 'phone', 'customer_phone'),
    undefined,
  );
  return out;
}

const ADDRESS_TYPE_RANK: Record<string, number> = {
  delivery: 0,
  registered: 1,
  invoice: 2,
  other: 3,
};

export function buildCustomerShippingAddressPickOptions(
  customer: CustomerLike,
  formatTypeLabel?: (type: string) => string,
): CustomerAddressPickOption[] {
  const seen = new Set<string>();
  const out: CustomerAddressPickOption[] = [];
  const addresses = normalizeAddressRows(customer);
  const typeCounts = new Map<string, number>();
  for (const row of addresses) {
    const t = pickText(row as Record<string, unknown>, 'addressType', 'address_type') || 'other';
    typeCounts.set(t, (typeCounts.get(t) ?? 0) + 1);
  }
  const ranked = [...addresses].sort((a, b) => {
    const ta = pickText(a as Record<string, unknown>, 'addressType', 'address_type') || 'other';
    const tb = pickText(b as Record<string, unknown>, 'addressType', 'address_type') || 'other';
    return (ADDRESS_TYPE_RANK[ta] ?? 9) - (ADDRESS_TYPE_RANK[tb] ?? 9);
  });
  for (const row of ranked) {
    const r = row as Record<string, unknown>;
    const line = pickText(r, 'address');
    if (!line) continue;
    const identity = addressRowIdentityKey(r);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const addressType = pickText(r, 'addressType', 'address_type') || 'other';
    const typeLabel = formatTypeLabel?.(addressType);
    const contactHint = pickText(r, 'contactName', 'contact_name');
    const multiSameType = (typeCounts.get(addressType) ?? 0) > 1;
    const label = typeLabel
      ? multiSameType && contactHint
        ? `${typeLabel}（${contactHint}）：${line}`
        : `${typeLabel}：${line}`
      : line;
    out.push({
      value: line,
      label,
      addressType,
    });
  }
  const legacy = resolveCustomerShippingAddressFromPartner(customer);
  if (legacy && !seen.has(legacy)) {
    out.push({ value: legacy, label: legacy });
  }
  return out;
}

export function resolveCustomerShippingAddressFromPartner(customer: CustomerLike): string | undefined {
  const addresses = normalizeAddressRows(customer);
  if (addresses.length > 0) {
    const deliveries = addresses.filter((row) => {
      const code = pickText(row as Record<string, unknown>, 'addressType', 'address_type');
      return code === 'delivery';
    });
    if (deliveries.length > 0) {
      const defaultDelivery = deliveries.find((row) =>
        Boolean(row.isDefault ?? (row as Record<string, unknown>).is_default),
      );
      const line = pickText((defaultDelivery ?? deliveries[0]) as Record<string, unknown>, 'address');
      if (line) return line;
    }
    const defaultRow = addresses.find((row) =>
      Boolean(row.isDefault ?? (row as Record<string, unknown>).is_default),
    );
    const registered = pickAddressRow(addresses, 'registered');
    const picked = defaultRow ?? registered ?? addresses[0];
    const line = pickText(picked as Record<string, unknown>, 'address');
    if (line) return line;
  }

  return (
    pickText(customer, 'deliveryAddress', 'delivery_address', 'address', 'shipping_address') ??
    undefined
  );
}
