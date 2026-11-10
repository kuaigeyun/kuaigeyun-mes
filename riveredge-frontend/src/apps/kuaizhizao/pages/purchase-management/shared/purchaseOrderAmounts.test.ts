import { describe, expect, it } from 'vitest';
import {
  computePurchaseOrderHeaderAmountsForSave,
  purchaseOrderFormLineToStored,
  resolvePurchaseOrderDisplayAmount,
} from './purchaseOrderAmounts';

describe('purchaseOrderAmounts unified with documentLineAmounts', () => {
  it('tax_inclusive unit 800 qty 1: header net equals form goodsIncl', () => {
    const stored = purchaseOrderFormLineToStored(800, 1, 13, 'tax_inclusive', 2);
    expect(stored.incl).toBe(800);
    const header = computePurchaseOrderHeaderAmountsForSave(
      [{ ordered_quantity: 1, unit_price: 800, tax_rate: 13 }],
      'tax_inclusive',
    );
    expect(header.net_amount).toBe(800);
    expect(resolvePurchaseOrderDisplayAmount({ net_amount: header.net_amount })).toBe(800);
  });
});
