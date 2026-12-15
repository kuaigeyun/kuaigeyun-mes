import React from 'react';
import type { FormInstance } from 'antd/es/form';
import type { ColumnsType, ColumnType } from 'antd/es/table';
import { normalizeFormListItems } from '../../utils/formListItems';
import { getCachedNumericPrecisionPlaces } from '../../hooks/useNumericPrecision';
import {
  applyDocumentLineAmountBatchRow,
  applyDocumentLineUnitPriceBatchRow,
} from '../../apps/kuaizhizao/utils/documentLineAmounts';
import {
  DOCUMENT_LINE_AMOUNT_BATCH_PROP,
  DOCUMENT_LINE_QUANTITY_BINDING_PROP,
  applyDocumentLineQuantityBatchToForm,
  type DocumentLineQuantityBinding,
} from '../quantity-with-unit/documentLineQuantityBinding';
import {
  DocumentDetailNumericBatchColumnTitle,
  type DocumentDetailNumericBatchKind,
} from './DocumentDetailNumericBatchColumnTitle';

export type UniDetailNumericBatchKind = Exclude<DocumentDetailNumericBatchKind, 'tax_rate'>;

function readFormPriceType(form: FormInstance): string | undefined {
  const raw = String(form.getFieldValue('price_type') ?? '').trim();
  if (raw === 'tax_inclusive' || raw === 'tax_exclusive') return raw;
  return undefined;
}

function isAlreadyBatchedTitle(title: unknown): boolean {
  return React.isValidElement(title) && title.type === DocumentDetailNumericBatchColumnTitle;
}

function resolveNumericBatchKind(col: Record<string, unknown>): UniDetailNumericBatchKind | null {
  const explicit = col.uniDetailNumericBatch;
  if (explicit === false) return null;
  if (explicit === 'quantity' || explicit === 'unit_price' || explicit === 'amount') {
    return explicit;
  }
  if (col[DOCUMENT_LINE_QUANTITY_BINDING_PROP]) return 'quantity';
  const dataIndex = col.dataIndex;
  if (dataIndex === 'tax_rate') return null;
  if (dataIndex === 'unit_price') return 'unit_price';
  if (dataIndex === 'item_amount') return 'amount';
  if (col[DOCUMENT_LINE_AMOUNT_BATCH_PROP]) return 'amount';
  return null;
}

function applyPriceOrAmountBatchToForm(params: {
  form: FormInstance;
  listName: string;
  kind: 'unit_price' | 'amount';
  value: number;
  quantityField?: string;
}): void {
  const items = normalizeFormListItems<Record<string, unknown>>(params.form.getFieldValue(params.listName));
  if (items.length === 0) return;
  const priceType = readFormPriceType(params.form);
  const priceDecimals = getCachedNumericPrecisionPlaces('price');
  const next = items.map((row) =>
    params.kind === 'unit_price'
      ? applyDocumentLineUnitPriceBatchRow(row, {
          unitPrice: params.value,
          quantityField: params.quantityField,
          priceType,
        })
      : applyDocumentLineAmountBatchRow(row, {
          amount: params.value,
          quantityField: params.quantityField,
          priceType,
          priceDecimals,
        }),
  );
  params.form.setFieldsValue({ [params.listName]: next });
}

function wrapColumnTitle<RecordType>(
  col: ColumnType<RecordType>,
  ctx: {
    form: FormInstance;
    listName: string;
    quantityBinding: DocumentLineQuantityBinding | null;
  },
): ColumnType<RecordType> {
  const rec = col as ColumnType<RecordType> & Record<string, unknown>;
  const kind = resolveNumericBatchKind(rec);
  if (!kind || isAlreadyBatchedTitle(col.title)) return col;
  return {
    ...col,
    title: (
      <DocumentDetailNumericBatchColumnTitle
        kind={kind}
        label={col.title}
        precision={kind === 'quantity' ? ctx.quantityBinding?.precision : undefined}
        onBatch={(value) => {
          if (kind === 'quantity') {
            if (!ctx.quantityBinding) return;
            applyDocumentLineQuantityBatchToForm({
              form: ctx.form,
              listName: ctx.quantityBinding.listName || ctx.listName,
              quantityField: ctx.quantityBinding.quantityField,
              quantity: value,
              precision: ctx.quantityBinding.precision,
              onAfterQuantityChange: ctx.quantityBinding.onAfterQuantityChange,
            });
            return;
          }
          applyPriceOrAmountBatchToForm({
            form: ctx.form,
            listName: ctx.listName,
            kind,
            value,
            quantityField: ctx.quantityBinding?.quantityField,
          });
        }}
      />
    ),
  };
}

/** UniTableDetail：主数量 / 单价 / 价税合计表头挂与税率相同的批量录入 */
export function withDocumentDetailNumericBatchTitles<RecordType>(
  columns: ColumnsType<RecordType>,
  ctx: {
    form: FormInstance;
    listName?: string;
    quantityBinding: DocumentLineQuantityBinding | null;
  },
): ColumnsType<RecordType> {
  const listName = ctx.listName || ctx.quantityBinding?.listName;
  if (!listName) return columns;

  const mapCols = (cols: ColumnsType<RecordType>): ColumnsType<RecordType> =>
    cols.map((col) => {
      if (!col || typeof col !== 'object') return col;
      const rec = col as ColumnType<RecordType> & { children?: ColumnsType<RecordType> };
      if (Array.isArray(rec.children) && rec.children.length > 0) {
        return { ...rec, children: mapCols(rec.children) };
      }
      return wrapColumnTitle(rec, { form: ctx.form, listName, quantityBinding: ctx.quantityBinding });
    });

  return mapCols(columns);
}
