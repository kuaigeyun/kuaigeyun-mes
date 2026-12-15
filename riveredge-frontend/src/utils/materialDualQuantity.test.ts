import { describe, expect, it } from 'vitest';
import type { MaterialUnits } from '../apps/master-data/types/material';
import {
  isDocumentLineUnitOfMaterial,
  switchDocumentLineUnitsForMaterial,
  syncDualQuantitiesFixed,
} from './materialDualQuantity';

/** 电容：主单位个，1 包 = 10 个 */
const DIAN_RONG = {
  baseUnit: '个',
  units: {
    units: [{ unit: '包', conversionType: 'fixed', numerator: 10, denominator: 1 }],
    scenarios: {},
  } as MaterialUnits,
};

/** 香辛料：主单位公斤，1 克 = 1/1000 公斤 */
const SPICE = {
  baseUnit: '公斤',
  units: {
    units: [{ unit: '克', conversionType: 'fixed', numerator: 1, denominator: 1000 }],
    scenarios: {},
  } as MaterialUnits,
};

describe('固定换算同步：克与公斤按分子分母换算', () => {
  it('1.04 克折成 0.00104 公斤', () => {
    const next = syncDualQuantitiesFixed({
      material: SPICE,
      value: { aux_quantity: 1.04, aux_unit: '克', material_unit: '公斤' },
      changed: 'aux',
    });
    expect(next.quantity).toBe(0.00104);
    expect(next.aux_quantity).toBe(1.04);
    expect(next.unit_conversion_rate).toBe(0.001);
  });

  it('0.00104 公斤折回 1.04 克', () => {
    const next = syncDualQuantitiesFixed({
      material: SPICE,
      value: { quantity: 0.00104, material_unit: '公斤', aux_unit: '克' },
      changed: 'primary',
    });
    expect(next.quantity).toBe(0.00104);
    expect(next.aux_quantity).toBe(1.04);
    expect(String(next.aux_quantity)).toBe('1.04');
  });
});

describe('固定换算同步：行单位不属于当前物料时主数量照旧', () => {
  it('换料后行单位还停在上一个物料（件），换成电容时主数量不能被当成包数乘 10', () => {
    const next = syncDualQuantitiesFixed({
      material: DIAN_RONG,
      value: { quantity: 1, material_unit: '件', aux_unit: '包', aux_quantity: 1, unit_conversion_rate: 1 },
      changed: 'primary',
    });
    expect(next.quantity).toBe(1);
    expect(next.material_unit).toBe('个');
    expect(next.aux_quantity).toBe(0.1);
    expect(next.unit_conversion_rate).toBe(10);
  });

  it('行单位是主单位：主数量为准，副数量按行率折算', () => {
    const next = syncDualQuantitiesFixed({
      material: DIAN_RONG,
      value: { quantity: 10, material_unit: '个', aux_unit: '包' },
      changed: 'primary',
    });
    expect(next.quantity).toBe(10);
    expect(next.aux_quantity).toBe(1);
    expect(next.unit_conversion_rate).toBe(10);
  });

  it('行单位是本物料的副单位：主数量按行率折成主单位数量', () => {
    const next = syncDualQuantitiesFixed({
      material: DIAN_RONG,
      value: { quantity: 2, material_unit: '包', aux_unit: '包' },
      changed: 'primary',
    });
    expect(next.quantity).toBe(20);
    expect(next.aux_quantity).toBe(2);
    expect(next.material_unit).toBe('个');
  });

  it('改副数量：不受行单位影响', () => {
    const next = syncDualQuantitiesFixed({
      material: DIAN_RONG,
      value: { quantity: 1, material_unit: '件', aux_unit: '包', aux_quantity: 2 },
      changed: 'aux',
    });
    expect(next.quantity).toBe(20);
    expect(next.unit_conversion_rate).toBe(10);
  });
});

describe('行单位是否属于当前物料', () => {
  it('主单位与单位组里的单位属于；别的物料的单位不属于', () => {
    expect(isDocumentLineUnitOfMaterial(DIAN_RONG, '个')).toBe(true);
    expect(isDocumentLineUnitOfMaterial(DIAN_RONG, '包')).toBe(true);
    expect(isDocumentLineUnitOfMaterial(DIAN_RONG, '件')).toBe(false);
  });

  it('空单位视为页面尚未回写', () => {
    expect(isDocumentLineUnitOfMaterial(DIAN_RONG, '')).toBe(true);
    expect(isDocumentLineUnitOfMaterial(DIAN_RONG, undefined)).toBe(true);
    expect(isDocumentLineUnitOfMaterial(null, undefined)).toBe(true);
    expect(isDocumentLineUnitOfMaterial(null, '件')).toBe(false);
  });
});

describe('换物料后主副单位跟着新物料', () => {
  const noAux = { baseUnit: 'KG', base_unit: 'KG', units: null };
  const floatingZhi = {
    baseUnit: 'KG',
    base_unit: 'KG',
    units: {
      units: [{ unit: '支', conversionType: 'floating' as const }],
      scenarios: {},
    },
  };

  it('新物料没有副单位：主数量保留，主单位改成新物料，副单位和换算率清空', () => {
    const next = switchDocumentLineUnitsForMaterial({
      material: noAux,
      scenario: 'purchase',
      quantity: 100,
    });
    expect(next.quantity).toBe(100);
    expect(next.material_unit).toBe('KG');
    expect(next.aux_unit).toBeUndefined();
    expect(next.aux_quantity).toBeUndefined();
    expect(next.unit_conversion_rate).toBeUndefined();
  });

  it('新物料是浮动副单位：换上新副单位，不沿用上一颗物料的副数量和行率', () => {
    const next = switchDocumentLineUnitsForMaterial({
      material: floatingZhi,
      scenario: 'purchase',
      quantity: 100,
    });
    expect(next.quantity).toBe(100);
    expect(next.material_unit).toBe('KG');
    expect(next.aux_unit).toBe('支');
    expect(next.aux_quantity).toBeUndefined();
    expect(next.unit_conversion_rate).toBeUndefined();
  });

  it('新物料是固定换算：主数量保留，副数量按新物料换算', () => {
    const next = switchDocumentLineUnitsForMaterial({
      material: DIAN_RONG,
      scenario: 'purchase',
      quantity: 10,
    });
    expect(next.quantity).toBe(10);
    expect(next.material_unit).toBe('个');
    expect(next.aux_unit).toBe('包');
    expect(next.aux_quantity).toBe(1);
    expect(next.unit_conversion_rate).toBe(10);
  });
});
