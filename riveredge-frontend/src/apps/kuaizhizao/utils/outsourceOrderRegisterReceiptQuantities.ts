import type { OutsourceReceiptLine } from '../components/OutsourceReceiptFormContent';
import { applyOutsourceReceiptQuantityChange, isOutsourceReceiptQuantityBalanced } from './outsourceReceiptLineQuantities';

export type OutsourceRegisterReceiptFormQty = {
  received_quantity: number;
  qualified_quantity: number;
  unqualified_quantity: number;
};

export type OutsourceRegisterReceiptQtyField = keyof OutsourceRegisterReceiptFormQty;

function emptyReceiptLine(pendingQuantity: number, values: OutsourceRegisterReceiptFormQty): OutsourceReceiptLine {
  return {
    key: 0,
    productCode: '',
    productName: '',
    unit: '',
    orderedQuantity: 0,
    receivedQuantity: 0,
    pendingQuantity,
    receiptQuantity: Number(values.received_quantity ?? 0),
    qualifiedQuantity: Number(values.qualified_quantity ?? 0),
    unqualifiedQuantity: Number(values.unqualified_quantity ?? 0),
  };
}

const FIELD_TO_LINE: Record<
  OutsourceRegisterReceiptQtyField,
  'receiptQuantity' | 'qualifiedQuantity' | 'unqualifiedQuantity'
> = {
  received_quantity: 'receiptQuantity',
  qualified_quantity: 'qualifiedQuantity',
  unqualified_quantity: 'unqualifiedQuantity',
};

/** 登记委外收货弹窗：与本批收货明细同一套合格/不合格联动（与报工双数量可编辑一致）。 */
export function applyOutsourceRegisterReceiptQuantityChange(
  pendingQuantity: number,
  current: OutsourceRegisterReceiptFormQty,
  field: OutsourceRegisterReceiptQtyField,
  rawValue: number,
  quantityDecimals: number,
): OutsourceRegisterReceiptFormQty {
  const line = applyOutsourceReceiptQuantityChange(
    emptyReceiptLine(pendingQuantity, current),
    FIELD_TO_LINE[field],
    rawValue,
    quantityDecimals,
  );
  return {
    received_quantity: line.receiptQuantity,
    qualified_quantity: line.qualifiedQuantity,
    unqualified_quantity: line.unqualifiedQuantity,
  };
}

export function isOutsourceRegisterReceiptQuantityBalanced(values: OutsourceRegisterReceiptFormQty): boolean {
  return isOutsourceReceiptQuantityBalanced({
    key: 0,
    productCode: '',
    productName: '',
    unit: '',
    orderedQuantity: 0,
    receivedQuantity: 0,
    pendingQuantity: 0,
    receiptQuantity: Number(values.received_quantity ?? 0),
    qualifiedQuantity: Number(values.qualified_quantity ?? 0),
    unqualifiedQuantity: Number(values.unqualified_quantity ?? 0),
  });
}