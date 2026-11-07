import React, { useEffect, useRef, useState } from 'react';
import { Col, Form, Row, Select } from 'antd';
import { ProFormDependency, ProFormText } from '@ant-design/pro-components';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../../../../services/api';
import { hidesSupplierPayeeAccount } from '../../../utils/financeSharedOptions';

const P = 'app.kuaicaiwu.payment';

type PayeeAccount = {
  accountName: string;
  bankName: string;
  bankAccount: string;
  isDefault: boolean;
};

function readPayeeAccounts(raw: unknown): PayeeAccount[] {
  if (!Array.isArray(raw)) return [];
  const rows: PayeeAccount[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const accountName = String(row.accountName ?? row.account_name ?? '').trim();
    const bankName = String(row.bankName ?? row.bank_name ?? '').trim();
    const bankAccount = String(row.bankAccount ?? row.bank_account ?? '').trim();
    if (!accountName && !bankName && !bankAccount) continue;
    rows.push({
      accountName,
      bankName,
      bankAccount,
      isDefault: Boolean(row.isDefault ?? row.is_default),
    });
  }
  return rows;
}

function unwrapSupplierList(res: unknown): Record<string, unknown>[] {
  if (Array.isArray(res)) return res as Record<string, unknown>[];
  if (res && typeof res === 'object') {
    const body = res as Record<string, unknown>;
    const list = body.data ?? body.items;
    if (Array.isArray(list)) return list as Record<string, unknown>[];
  }
  return [];
}

function payeeOptionLabel(account: PayeeAccount, defaultMark: string): string {
  const text = [account.accountName, account.bankName, account.bankAccount].filter(Boolean).join(' ');
  return account.isDefault ? `${text}（${defaultMark}）` : text;
}

function sameAccount(account: PayeeAccount, name: unknown, bank: unknown, acct: unknown): boolean {
  return (
    account.accountName === String(name || '').trim() &&
    account.bankName === String(bank || '').trim() &&
    account.bankAccount === String(acct || '').trim()
  );
}

function PaymentCounterpartyAccountFields() {
  const { t } = useTranslation();
  const form = Form.useFormInstance();
  const supplierId = Form.useWatch('supplier_id', form);
  const accountName = Form.useWatch('counterparty_account_name', form);
  const bankName = Form.useWatch('counterparty_bank_name', form);
  const bankAccount = Form.useWatch('counterparty_bank_account', form);
  const [accounts, setAccounts] = useState<PayeeAccount[]>([]);
  const [supplierFound, setSupplierFound] = useState(false);
  const [loading, setLoading] = useState(false);
  const prevSupplierId = useRef<number | null>(null);

  useEffect(() => {
    const id = Number(supplierId);
    if (!Number.isFinite(id) || id <= 0) {
      setAccounts([]);
      setSupplierFound(false);
      prevSupplierId.current = null;
      return;
    }
    let cancelled = false;
    setLoading(true);
    apiRequest<unknown>('/apps/master-data/supply-chain/suppliers', {
      params: { limit: 1000, is_active: true },
    })
      .then((res) => {
        if (cancelled) return;
        const row = unwrapSupplierList(res).find((item) => Number(item.id) === id);
        const rows = readPayeeAccounts(row?.settlementAccounts ?? row?.settlement_accounts);
        setSupplierFound(Boolean(row));
        setAccounts(rows);
        const currentName = String(form.getFieldValue('counterparty_account_name') || '').trim();
        const currentBank = String(form.getFieldValue('counterparty_bank_name') || '').trim();
        const currentAcct = String(form.getFieldValue('counterparty_bank_account') || '').trim();
        const supplierChanged = prevSupplierId.current != null && prevSupplierId.current !== id;
        prevSupplierId.current = id;
        const shouldFill = supplierChanged || (!currentName && !currentBank && !currentAcct);
        if (!shouldFill) return;
        const picked = rows.find((item) => item.isDefault) ?? rows[0];
        if (picked) {
          form.setFieldsValue({
            counterparty_account_name: picked.accountName || undefined,
            counterparty_bank_name: picked.bankName || undefined,
            counterparty_bank_account: picked.bankAccount || undefined,
          });
          return;
        }
        if (supplierChanged) {
          form.setFieldsValue({
            counterparty_account_name: undefined,
            counterparty_bank_name: undefined,
            counterparty_bank_account: undefined,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSupplierFound(false);
          setAccounts([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [supplierId, form]);

  const supplierReady = Number.isFinite(Number(supplierId)) && Number(supplierId) > 0;
  const matchedIndex = accounts.findIndex((item) => sameAccount(item, accountName, bankName, bankAccount));
  const placeholder = !supplierReady
    ? t(`${P}.counterpartyAccountNeedSupplier`)
    : loading || !supplierFound || accounts.length > 0
      ? t(`${P}.counterpartyAccountPickPlaceholder`)
      : t(`${P}.counterpartyAccountEmpty`);

  return (
    <Row gutter={16}>
      <Col span={24}>
        <Form.Item label={t(`${P}.counterpartyAccountPick`)} style={{ marginBottom: 8 }}>
          <Select
            allowClear
            loading={loading}
            disabled={!supplierReady || loading || !supplierFound || accounts.length === 0}
            placeholder={placeholder}
            value={matchedIndex >= 0 ? matchedIndex : undefined}
            options={accounts.map((item, index) => ({
              value: index,
              label: payeeOptionLabel(item, t(`${P}.counterpartyAccountDefaultMark`)),
            }))}
            onChange={(value) => {
              if (value == null) {
                form.setFieldsValue({
                  counterparty_account_name: undefined,
                  counterparty_bank_name: undefined,
                  counterparty_bank_account: undefined,
                });
                return;
              }
              const picked = accounts[Number(value)];
              if (!picked) return;
              form.setFieldsValue({
                counterparty_account_name: picked.accountName || undefined,
                counterparty_bank_name: picked.bankName || undefined,
                counterparty_bank_account: picked.bankAccount || undefined,
              });
            }}
          />
        </Form.Item>
      </Col>
      <Col span={8}>
        <ProFormText name="counterparty_account_name" label={t(`${P}.counterpartyAccountName`)} />
      </Col>
      <Col span={8}>
        <ProFormText name="counterparty_bank_name" label={t(`${P}.counterpartyBankName`)} />
      </Col>
      <Col span={8}>
        <ProFormText name="counterparty_bank_account" label={t(`${P}.counterpartyBankAccount`)} />
      </Col>
    </Row>
  );
}

/** 付款单对方收款账户（从供应商收款账户带出；预付抵扣/员工垫付不展示） */
export function PaymentCounterpartyFormSection() {
  return (
    <ProFormDependency name={['payment_method']}>
      {({ payment_method: method }) => {
        if (hidesSupplierPayeeAccount(method)) {
          return null;
        }
        return <PaymentCounterpartyAccountFields />;
      }}
    </ProFormDependency>
  );
}
