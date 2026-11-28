import React, { useMemo, useState } from 'react';
import { Checkbox, Input, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { TFunction } from 'i18next';
import { formatBusinessDateOnly } from '../../../utils/format';
import type { PartnerStatementLine } from '../services/finance/partnerStatement';
import { renderFinanceHierarchyDocType } from './partnerStatementLineDisplay';
import {
  partnerStatementLineCanCloseReconciliation,
  partnerStatementMoney,
} from './partnerStatementAmountUtils';
import { isPartnerStatementFinanceVoucherLine } from './financeVoucherDocType';

const PS = 'app.kuaicaiwu.partnerStatement';

export type PartnerStatementPartnerKind = 'Customer' | 'Supplier' | 'Outsource';

function resolveMaterialQuantityTitle(t: TFunction, kind?: PartnerStatementPartnerKind) {
  if (kind === 'Customer') return t(`${PS}.lineDetail.salesDeliveryQuantity`);
  if (kind === 'Outsource') return t(`${PS}.lineDetail.outsourceQuantity`);
  return t(`${PS}.lineDetail.purchaseQuantity`);
}

function resolveMaterialUnitPriceTitle(t: TFunction, kind?: PartnerStatementPartnerKind) {
  if (kind === 'Customer') return t(`${PS}.lineDetail.salesDeliveryUnitPrice`);
  if (kind === 'Outsource') return t(`${PS}.lineDetail.outsourceUnitPrice`);
  return t(`${PS}.lineDetail.purchaseUnitPrice`);
}

export type PartnerStatementLineColumnOptions = {
  t: TFunction;
  balanceLabel: string;
  editable?: boolean;
  /** 客户/供应商/外协：物料数量、单价列文案与展开明细一致 */
  partnerKind?: PartnerStatementPartnerKind;
  /** 物料明细行平铺展示时追加物料/数量/单价列 */
  materialDetailMode?: boolean;
  onStatementAmountChange?: (lineKey: string, amount: number) => void;
  onReconciliationCompleteChange?: (lineKey: string, complete: boolean) => void;
  lineKey?: (line: PartnerStatementLine, index: number) => string;
  onDocCodeClick?: (line: PartnerStatementLine) => void;
};

function formatAmountSeed(value: number): string {
  if (!Number.isFinite(value)) return '';
  return String(value);
}

/**
 * 未聚焦：展示值唯一来自 props（行上的 statement_amount）。
 * 聚焦：仅草稿字符串；失焦交回父级 patch + recalc。禁止 useEffect 从父级回写子 state。
 */
function PartnerStatementAmountInput({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (amount: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const displayValue = editing ? draft : formatAmountSeed(value);

  const finishEdit = (raw: string) => {
    setEditing(false);
    const next = Number(String(raw).replace(/,/g, '').trim());
    if (!Number.isFinite(next) || next <= 0) {
      return;
    }
    if (Math.abs(next - value) > 1e-9) {
      onCommit(next);
    }
  };

  return (
    <Input
      size="small"
      inputMode="decimal"
      value={displayValue}
      style={{ width: '100%', textAlign: 'right' }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onFocus={(e) => {
        setDraft(formatAmountSeed(value));
        setEditing(true);
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => finishEdit(e.target.value)}
      onPressEnter={(e) => {
        (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

export function usePartnerStatementLineColumns(
  options: PartnerStatementLineColumnOptions,
): ColumnsType<PartnerStatementLine> {
  const {
    t,
    balanceLabel,
    editable,
    materialDetailMode,
    partnerKind,
    onStatementAmountChange,
    onReconciliationCompleteChange,
    lineKey,
    onDocCodeClick,
  } = options;

  const materialColumns: ColumnsType<PartnerStatementLine> = materialDetailMode
    ? [
        {
          title: t(`${PS}.lineDetail.materialCode`),
          dataIndex: 'material_code',
          width: 112,
          ellipsis: true,
          render: (v: string | undefined) => (v && String(v).trim() ? v : '—'),
        },
        {
          title: t(`${PS}.lineDetail.materialName`),
          dataIndex: 'material_name',
          width: 140,
          ellipsis: true,
          render: (v: string | undefined) => (v && String(v).trim() ? v : '—'),
        },
        {
          title: t(`${PS}.lineDetail.materialSpec`),
          dataIndex: 'material_spec',
          width: 100,
          ellipsis: true,
          render: (v: string | null | undefined) => (v && String(v).trim() ? v : '—'),
        },
        {
          title: resolveMaterialQuantityTitle(t, partnerKind),
          dataIndex: 'quantity',
          width: 88,
          align: 'right' as const,
          render: (v: number | null | undefined) =>
            v != null && Number(v) > 0 ? String(v) : '—',
        },
        {
          title: resolveMaterialUnitPriceTitle(t, partnerKind),
          width: 96,
          align: 'right' as const,
          render: (_: unknown, row: PartnerStatementLine) => {
            const qty = Number(row.quantity ?? 0);
            const docAmt = Number(row.doc_amount ?? row.debit ?? row.credit ?? 0);
            if (!(qty > 0) || !(docAmt > 0)) return '—';
            return partnerStatementMoney(docAmt / qty);
          },
        },
      ]
    : [];

  return useMemo(
    () => [
      { title: t(`${PS}.col.date`), dataIndex: 'date', width: 110 },
      {
        title: t(`${PS}.col.docType`),
        dataIndex: 'doc_type',
        width: 120,
        render: (v: string, record: PartnerStatementLine) => renderFinanceHierarchyDocType(v, record),
      },
      {
        title: t(`${PS}.col.docCode`),
        dataIndex: 'doc_code',
        width: 140,
        ellipsis: true,
        render: (value: string, record: PartnerStatementLine) => {
          if (onDocCodeClick && isPartnerStatementFinanceVoucherLine(record)) {
            return (
              <Typography.Link onClick={() => onDocCodeClick(record)}>
                {value || '—'}
              </Typography.Link>
            );
          }
          return value || '—';
        },
      },
      ...materialColumns,
      { title: t(`${PS}.col.summary`), dataIndex: 'summary', ellipsis: true },
      {
        title: t(`${PS}.col.invoiceDate`),
        dataIndex: 'invoice_date',
        width: 110,
        render: (v: string | null | undefined) => formatBusinessDateOnly(v, '—'),
      },
      {
        title: t(`${PS}.col.amountExcludingTax`),
        dataIndex: 'amount_excluding_tax',
        width: 110,
        align: 'right' as const,
        render: (v: number | null | undefined) => (v == null ? '—' : partnerStatementMoney(v)),
      },
      {
        title: t(`${PS}.col.taxAmount`),
        dataIndex: 'tax_amount',
        width: 100,
        align: 'right' as const,
        render: (v: number | null | undefined) => (v == null ? '—' : partnerStatementMoney(v)),
      },
      {
        title: t(`${PS}.col.amountIncludingTax`),
        dataIndex: 'amount_including_tax',
        width: 110,
        align: 'right' as const,
        render: (v: number | null | undefined) => (v == null ? '—' : partnerStatementMoney(v)),
      },
      {
        title: t(`${PS}.col.docAmount`),
        dataIndex: 'doc_amount',
        width: 110,
        align: 'right' as const,
        render: (_: unknown, row: PartnerStatementLine) =>
          partnerStatementMoney(row.doc_amount ?? row.debit ?? row.credit),
      },
      {
        title: t(`${PS}.col.priorStatedAmount`),
        dataIndex: 'prior_stated_amount',
        width: 110,
        align: 'right' as const,
        render: (v: unknown) => partnerStatementMoney(v as number),
      },
      {
        title: t(`${PS}.col.remainingAmount`),
        dataIndex: 'remaining_amount',
        width: 110,
        align: 'right' as const,
        render: (v: unknown) => partnerStatementMoney(v as number),
      },
      {
        title: t(`${PS}.col.statementAmount`),
        dataIndex: 'statement_amount',
        width: 140,
        align: 'right' as const,
        onCell: () => ({
          onClick: (e: React.MouseEvent) => e.stopPropagation(),
        }),
        render: (_: unknown, row: PartnerStatementLine, index: number) => {
          const value = Number(row.statement_amount ?? row.debit ?? row.credit ?? 0);
          if (!editable) {
            return partnerStatementMoney(value);
          }
          const key = lineKey ? lineKey(row, index) : `${row.doc_code}-${index}`;
          return (
            <PartnerStatementAmountInput
              value={value}
              onCommit={(amount) => onStatementAmountChange?.(key, amount)}
            />
          );
        },
      },
      {
        title: t(`${PS}.col.reconciliationComplete`),
        dataIndex: 'reconciliation_complete',
        width: 108,
        align: 'center' as const,
        onCell: () => ({
          onClick: (e: React.MouseEvent) => e.stopPropagation(),
        }),
        render: (_: unknown, row: PartnerStatementLine, index: number) => {
          const checked = Boolean(row.reconciliation_complete);
          const canToggle = partnerStatementLineCanCloseReconciliation(row) || checked;
          if (!editable) {
            return checked ? t(`${PS}.reconciliationComplete.yes`) : t(`${PS}.reconciliationComplete.no`);
          }
          const key = lineKey ? lineKey(row, index) : `${row.doc_code}-${index}`;
          const box = (
            <Checkbox
              checked={checked}
              disabled={!canToggle}
              onChange={(e) =>
                onReconciliationCompleteChange?.(key, e.target.checked)
              }
            />
          );
          return (
            <Tooltip title={t(`${PS}.col.reconciliationCompleteHint`)}>
              {box}
            </Tooltip>
          );
        },
      },
      {
        title: t(`${PS}.col.debit`),
        dataIndex: 'debit',
        width: 100,
        align: 'right' as const,
        render: (v: unknown) => (v ? partnerStatementMoney(v as number) : '—'),
      },
      {
        title: t(`${PS}.col.credit`),
        dataIndex: 'credit',
        width: 100,
        align: 'right' as const,
        render: (v: unknown) => (v ? partnerStatementMoney(v as number) : '—'),
      },
      {
        title: balanceLabel,
        dataIndex: 'balance',
        width: 110,
        align: 'right' as const,
        render: (v: unknown) => partnerStatementMoney(v as number),
      },
    ],
    [
      balanceLabel,
      editable,
      lineKey,
      materialDetailMode,
      partnerKind,
      onDocCodeClick,
      onReconciliationCompleteChange,
      onStatementAmountChange,
      t,
    ],
  );
}