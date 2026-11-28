import { describe, expect, it } from 'vitest';

import {
  buildPurchaseDetailItemsFromPullLines,
  planPurchaseInvoicesByInvoiceNumber,
  resolveSourceUnitPriceIncl,
  type PullReceiptFinanceDetailLine,
  type PurchaseInvoiceDetailItemPayload,
} from './pullReceiptFinanceLines';

const baseLine: PullReceiptFinanceDetailLine = {
  line_no: 1,
  purchase_receipt_item_id: 1,
  purchase_receipt_id: 9,
  material_code: 'M1',
  material_name: '料',
  unit: 'EA',
  quantity: 7,
  unit_price: 61.95,
  amount: 433.65,
  gross_amount: 490,
  source_unit_price_incl: 70,
  tax_rate: 13,
  tax_amount: 56.35,
  occupied_amount: 0,
  max_push_amount: 490,
  max_push_quantity: 7,
};

describe('resolveSourceUnitPriceIncl', () => {
  it('prefers backend source_unit_price_incl over excl unit_price', () => {
    expect(resolveSourceUnitPriceIncl(baseLine)).toBe(70);
  });
});

describe('buildPurchaseDetailItemsFromPullLines', () => {
  it('uses explicit qty and amount without proportional coupling', () => {
    const items = buildPurchaseDetailItemsFromPullLines(
      [1],
      { 1: 70 },
      [baseLine],
      13,
      'purchase_receipt',
      9,
      { 1: 1 },
    );
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(1);
    expect(items[0].unit_price).toBeCloseTo(61.95, 2);
    expect(items[0].amount + items[0].tax_amount).toBeCloseTo(70, 2);
  });

  it('does not attribute purchase_receipt lines to the first selected source without purchase_receipt_id', () => {
    const missingReceiptOnLine = { ...baseLine, purchase_receipt_item_id: 1, purchase_receipt_id: undefined };
    const withReceipt = { ...baseLine, purchase_receipt_item_id: 2, purchase_receipt_id: 20 };
    const items = buildPurchaseDetailItemsFromPullLines(
      [1, 2],
      { 1: 10, 2: 20 },
      [missingReceiptOnLine, withReceipt],
      13,
      'purchase_receipt',
      999,
      { 1: 1, 2: 1 },
    );
    expect(items).toHaveLength(1);
    expect(items[0].source_doc_id).toBe(20);
    expect(items[0].source_line_id).toBe(2);
  });
});

function detailItem(
  invoiceNumber: string,
  incl: number,
): PurchaseInvoiceDetailItemPayload {
  const excl = Math.round((incl / 1.13) * 100) / 100;
  return {
    item_name: invoiceNumber,
    amount: excl,
    tax_rate: 0.13,
    tax_amount: Math.round((incl - excl) * 100) / 100,
    source_doc_type: 'purchase_receipt',
    source_doc_id: 1,
    source_line_id: 1,
    invoice_number: invoiceNumber,
  };
}

describe('planPurchaseInvoicesByInvoiceNumber', () => {
  it('keeps one document when every line uses the same invoice number', () => {
    const slices = planPurchaseInvoicesByInvoiceNumber(
      [detailItem('112233', 10), detailItem('112233', 100)],
      0,
    );
    expect(slices).toHaveLength(1);
    expect(slices[0].invoiceNumber).toBe('112233');
    expect(slices[0].items).toHaveLength(2);
    expect(slices[0].totalIncl).toBeCloseTo(110, 2);
    expect(slices[0].discountAmount).toBe(0);
  });

  it('splits each invoice number into its own document and keeps line order', () => {
    const slices = planPurchaseInvoicesByInvoiceNumber(
      [detailItem('112233', 10), detailItem('223344', 100)],
      0,
    );
    expect(slices.map((slice) => slice.invoiceNumber)).toEqual(['112233', '223344']);
    expect(slices.map((slice) => slice.totalIncl)).toEqual([10, 100]);
    expect(slices[0].items).toHaveLength(1);
    expect(slices[1].items).toHaveLength(1);
  });

  it('prorates discount by line total and lets the last number take the remainder', () => {
    const slices = planPurchaseInvoicesByInvoiceNumber(
      [detailItem('112233', 10), detailItem('223344', 100)],
      11,
    );
    expect(slices.map((slice) => slice.discountAmount)).toEqual([1, 10]);
    expect(slices.map((slice) => slice.totalIncl)).toEqual([9, 90]);
    const face = slices.reduce((sum, slice) => sum + slice.totalIncl, 0);
    const discount = slices.reduce((sum, slice) => sum + slice.discountAmount, 0);
    expect(face).toBeCloseTo(99, 2);
    expect(discount).toBeCloseTo(11, 2);
  });
});