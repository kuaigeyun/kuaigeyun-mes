import { describe, expect, it } from 'vitest';
import { convertUnitPriceByPriceType, toFormUnitPriceFromExclusive } from './resolve-partner-material-price';

describe('convertUnitPriceByPriceType', () => {
  it('含税 800 @13% 剥未税再乘回仍为 800（禁止分位中间舍入变成 799.99）', () => {
    const exclusive = convertUnitPriceByPriceType(800, 13, 'tax_inclusive', 'tax_exclusive');
    const back = convertUnitPriceByPriceType(exclusive, 13, 'tax_exclusive', 'tax_inclusive');
    expect(Math.round(back * 100) / 100).toBe(800);
    expect(toFormUnitPriceFromExclusive(exclusive, 'tax_inclusive', 13)).toBeCloseTo(800, 6);
  });
});
