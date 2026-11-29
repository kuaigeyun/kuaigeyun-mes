import type { Dispatch, SetStateAction } from 'react';
import { useState } from 'react';
import type { TableColumnsType } from 'antd';
import { Button, Input, InputNumber, Popover, Space } from 'antd';
import type { TFunction } from 'i18next';
import type { PullReceiptFinanceDetailLine } from '../../../utils/pullReceiptFinanceLines';
import {
  quantizePullLineQuantity,
  resolveSourceUnitPriceIncl,
  sumPullReceiptLineAmounts,
} from '../../../utils/pullReceiptFinanceLines';
import { getCachedNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';

const P = 'app.kuaicaiwu.purchaseInvoice';
const PAGE = 'app.kuaicaiwu.purchaseDetailInvoice';

export type BuildPurchaseDetailPullLineColumnsArgs = {
  t: TFunction;
  pullReceiptSelectedIds: number[];
  pullReceiptLineAmounts: Record<number, number>;
  setPullReceiptLineAmounts: Dispatch<SetStateAction<Record<number, number>>>;
  pullReceiptLineQuantities: Record<number, number>;
  setPullReceiptLineQuantities: Dispatch<SetStateAction<Record<number, number>>>;
  pullReceiptLineInvoiceNumbers: Record<number, string>;
  setPullReceiptLineInvoiceNumbers: Dispatch<SetStateAction<Record<number, string>>>;
  invoiceNumberLineIds: number[];
  headerInvoiceNumber: string;
  syncPullReceiptSumToInvoiceForm: (sumIncl: number) => void;
  formatMoney: (value: number) => string;
  formatPercent: (rate?: number) => string;
  formatQty: (qty?: number) => string;
};

function InvoiceNumberBatchTitle({
  t,
  lineIds,
  onFill,
}: {
  t: TFunction;
  lineIds: number[];
  onFill: (lineIds: number[], value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const apply = () => {
    const value = draft.trim();
    if (!value || lineIds.length === 0) return;
    onFill(lineIds, value);
    setOpen(false);
  };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span>{t(`${PAGE}.pull.col.lineInvoiceNumber`)}</span>
      <Popover
        trigger="click"
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setDraft('');
        }}
        content={(
          <Space.Compact>
            <Input
              size="small"
              value={draft}
              maxLength={100}
              placeholder={t(`${PAGE}.pull.batchInvoiceNumberPlaceholder`)}
              onChange={(e) => setDraft(e.target.value)}
              onPressEnter={apply}
              style={{ width: 160 }}
            />
            <Button type="primary" size="small" onClick={apply}>
              {t(`${PAGE}.pull.batchInvoiceNumberApply`)}
            </Button>
          </Space.Compact>
        )}
      >
        <Button type="link" size="small" style={{ padding: 0, height: 'auto' }}>
          {t(`${PAGE}.pull.batchInvoiceNumber`)}
        </Button>
      </Popover>
    </span>
  );
}

export function buildPurchaseDetailInvoicePullLineColumns(
  args: BuildPurchaseDetailPullLineColumnsArgs,
): TableColumnsType<PullReceiptFinanceDetailLine> {
  const {
    t,
    pullReceiptSelectedIds,
    pullReceiptLineAmounts,
    setPullReceiptLineAmounts,
    pullReceiptLineQuantities,
    setPullReceiptLineQuantities,
    pullReceiptLineInvoiceNumbers,
    setPullReceiptLineInvoiceNumbers,
    invoiceNumberLineIds,
    headerInvoiceNumber,
    syncPullReceiptSumToInvoiceForm,
    formatMoney,
    formatPercent,
    formatQty,
  } = args;

  return [
    {
      title: t(`${PAGE}.pull.col.sourceDocCode`),
      dataIndex: 'source_doc_code',
      width: 148,
      ellipsis: true,
      fixed: 'left',
    },
    {
      title: t(`${PAGE}.pull.col.materialCode`),
      dataIndex: 'material_code',
      width: 112,
      ellipsis: true,
    },
    {
      title: t(`${PAGE}.pull.col.materialName`),
      dataIndex: 'material_name',
      width: 140,
      ellipsis: true,
    },
    {
      title: t(`${PAGE}.pull.col.sourceQuantity`),
      dataIndex: 'quantity',
      width: 88,
      align: 'right',
      render: (v: number) => formatQty(v),
    },
    {
      title: t(`${PAGE}.pull.col.invoicedQuantity`),
      dataIndex: 'invoiced_quantity',
      width: 88,
      align: 'right',
      render: (v: number | undefined) => formatQty(v),
    },
    {
      title: t(`${PAGE}.pull.col.receivableQuantity`),
      dataIndex: 'max_push_quantity',
      width: 88,
      align: 'right',
      render: (v: number) => formatQty(v),
    },
    {
      title: (
        <InvoiceNumberBatchTitle
          t={t}
          lineIds={invoiceNumberLineIds}
          onFill={(ids, value) => {
            setPullReceiptLineInvoiceNumbers((prev) => {
              const next = { ...prev };
              for (const id of ids) next[id] = value;
              return next;
            });
          }}
        />
      ),
      width: 168,
      render: (_: unknown, row: PullReceiptFinanceDetailLine) => {
        const id = row.purchase_receipt_item_id;
        if (!pullReceiptSelectedIds.includes(id)) {
          return '—';
        }
        const value = pullReceiptLineInvoiceNumbers[id] ?? headerInvoiceNumber ?? '';
        return (
          <Input
            size="small"
            value={value}
            maxLength={100}
            onChange={(e) => {
              setPullReceiptLineInvoiceNumbers((prev) => ({ ...prev, [id]: e.target.value }));
            }}
          />
        );
      },
    },
    {
      title: t(`${PAGE}.pull.col.invoiceQuantity`),
      width: 104,
      align: 'right',
      render: (_, row) => {
        const id = row.purchase_receipt_item_id;
        const selected = pullReceiptSelectedIds.includes(id);
        const cap = Number(row.max_push_amount ?? 0);
        const maxQty = Number(row.max_push_quantity ?? row.quantity ?? 0);
        const qty = pullReceiptLineQuantities[id];
        return (
          <InputNumber
            size="small"
            min={0}
            max={maxQty > 0 ? maxQty : undefined}
            disabled={!selected || cap <= 0}
            value={selected ? qty : undefined}
            onChange={(val) => {
              const nextQty = quantizePullLineQuantity(Number(val ?? 0));
              setPullReceiptLineQuantities((prev) => ({ ...prev, [id]: nextQty }));
            }}
            precision={getCachedNumericPrecisionPlaces('quantity')}
            style={{ width: '100%' }}
          />
        );
      },
    },
    {
      title: t(`${PAGE}.pull.col.sourceUnitPrice`),
      width: 96,
      align: 'right',
      render: (_, row) => formatMoney(resolveSourceUnitPriceIncl(row)),
    },
    {
      title: t(`${PAGE}.pull.col.invoiceUnitPrice`),
      width: 96,
      align: 'right',
      render: (_, row) => {
        const id = row.purchase_receipt_item_id;
        const incl = Number(pullReceiptLineAmounts[id] ?? 0);
        const qty = Number(pullReceiptLineQuantities[id] ?? 0);
        if (!(qty > 0) || !(incl > 0)) return '—';
        return formatMoney(incl / qty);
      },
    },
    {
      title: t(`${PAGE}.pull.col.thisInvoiceAmount`),
      width: 120,
      align: 'right',
      render: (_, row) => {
        const id = row.purchase_receipt_item_id;
        const selected = pullReceiptSelectedIds.includes(id);
        const cap = Number(row.max_push_amount ?? 0);
        return (
          <InputNumber
            size="small"
            min={0}
            max={cap}
            precision={2}
            disabled={!selected || cap <= 0}
            value={pullReceiptLineAmounts[id]}
            onChange={(val) => {
              const next = Number(val ?? 0);
              setPullReceiptLineAmounts((prev) => {
                const merged = { ...prev, [id]: next };
                const sum = sumPullReceiptLineAmounts(pullReceiptSelectedIds, merged);
                syncPullReceiptSumToInvoiceForm(sum);
                return merged;
              });
            }}
            style={{ width: '100%' }}
          />
        );
      },
    },
    {
      title: t(`${PAGE}.pull.col.sourceGrossAmount`),
      dataIndex: 'gross_amount',
      width: 104,
      align: 'right',
      render: (v: number | undefined) => formatMoney(Number(v ?? 0)),
    },
    {
      title: t(`${PAGE}.pull.col.receivableAmount`),
      dataIndex: 'max_push_amount',
      width: 104,
      align: 'right',
      render: (v: number) => formatMoney(v),
    },
    {
      title: t(`${PAGE}.pull.col.occupiedAmount`),
      dataIndex: 'occupied_amount',
      width: 96,
      align: 'right',
      render: (v: number) => formatMoney(v),
    },
    {
      title: t(`${P}.col.taxRate`),
      dataIndex: 'tax_rate',
      width: 72,
      align: 'right',
      render: (v: number | undefined) => formatPercent(v),
    },
    {
      title: t(`${PAGE}.pull.col.warehouse`),
      dataIndex: 'warehouse_name',
      width: 96,
      ellipsis: true,
    },
    {
      title: t(`${PAGE}.pull.col.location`),
      dataIndex: 'location_code',
      width: 88,
      ellipsis: true,
    },
    {
      title: t(`${PAGE}.pull.col.batchNumber`),
      dataIndex: 'batch_number',
      width: 96,
      ellipsis: true,
    },
    {
      title: t(`${PAGE}.pull.col.secondarySourceQuantity`),
      dataIndex: 'secondary_source_quantity',
      width: 96,
      align: 'right',
      render: (v: number | null | undefined) =>
        v != null && Number(v) > 0 ? formatQty(Number(v)) : '—',
    },
  ];
}