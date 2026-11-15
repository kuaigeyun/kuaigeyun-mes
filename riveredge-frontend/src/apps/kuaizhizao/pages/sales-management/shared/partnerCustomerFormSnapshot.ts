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

export function resolveCustomerContactFieldsFromPartner(
  customer: CustomerLike,
): { customer_contact?: string; customer_phone?: string } {
  const contacts = normalizeContactRows(customer);
  const deliveryAddress = pickAddressRow(normalizeAddressRows(customer), 'delivery');

  let contact: string | undefined;
  let phone: string | undefined;

  if (contacts.length > 0) {
    const first = contacts[0] as Record<string, unknown>;
    contact = pickText(first, 'contactPerson', 'contact_person');
    phone = pickText(first, 'phone');
  }

  if (deliveryAddress) {
    const row = deliveryAddress as Record<string, unknown>;
    contact = pickText(row, 'contactName', 'contact_name') ?? contact;
  phone = pickText(row, 'contactPhone', 'contact_phone') ?? phone;
  }

  contact =
    contact ??
    pickText(customer, 'contactPerson', 'contact_person', 'contact', 'customer_contact');
  phone = phone ?? pickText(customer, 'phone', 'customer_phone');

  return {
    ...(contact != null ? { customer_contact: contact } : {}),
    ...(phone != null ? { customer_phone: phone } : {}),
  };
}

export type CustomerContactPickOption = {
  value: string;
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
    const key = `${contact}\u0000${phone ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    const phoneText = phone?.trim();
    const base = phoneText ? `${contact} ${phoneText}` : contact;
    const label = suffix ? `${suffix} ${base}` : base;
    out.push({ value: contact, label, phone: phoneText });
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
    push(
      pickText(r, 'contactName', 'contact_name'),
      pickText(r, 'contactPhone', 'contact_phone'),
      undefined,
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
  const ranked = [...addresses].sort((a, b) => {
    const ta = pickText(a as Record<string, unknown>, 'addressType', 'address_type') || 'other';
    const tb = pickText(b as Record<string, unknown>, 'addressType', 'address_type') || 'other';
    return (ADDRESS_TYPE_RANK[ta] ?? 9) - (ADDRESS_TYPE_RANK[tb] ?? 9);
  });
  for (const row of ranked) {
    const r = row as Record<string, unknown>;
    const line = pickText(r, 'address');
    if (!line || seen.has(line)) continue;
    seen.add(line);
    const addressType = pickText(r, 'addressType', 'address_type') || 'other';
    const typeLabel = formatTypeLabel?.(addressType);
    out.push({
      value: line,
      label: typeLabel ? `${typeLabel}：${line}` : line,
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
    const delivery = pickAddressRow(addresses, 'delivery');
    const defaultRow = addresses.find((row) => Boolean(row.isDefault ?? (row as Record<string, unknown>).is_default));
    const registered = pickAddressRow(addresses, 'registered');
    const picked = delivery ?? defaultRow ?? registered ?? addresses[0];
    const line = pickText(picked as Record<string, unknown>, 'address');
    if (line) return line;
  }

  return (
    pickText(customer, 'deliveryAddress', 'delivery_address', 'address', 'shipping_address') ??
    undefined
  );
}
