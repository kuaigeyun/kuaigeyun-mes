import { describe, expect, it, vi } from 'vitest';
import type { FormInstance } from 'antd/es/form';
import type { DocumentLineQuantityBinding } from '../../quantity-with-unit/documentLineQuantityBinding';
import { buildNewFormListRow, copyFormListLine, splitFormListLine } from './formListRowActions';

type FakeForm = FormInstance & {
  store: Record<string, unknown>;
  setFieldValue: ReturnType<typeof vi.fn>;
};

/** 只实现行操作用到的三个接口；add 与 Form.List 一样真的插进 store */
function createForm(initial: Record<string, unknown>): FakeForm {
  const store: Record<string, unknown> = structuredClone(initial);
  const read = (path: (string | number)[]) =>
    path.reduce<unknown>((acc, key) => (acc == null ? undefined : (acc as Record<string | number, unknown>)[key]), store);
  const form = {
    store,
    getFieldValue: vi.fn((name: string | (string | number)[]) => (Array.isArray(name) ? read(name) : store[name])),
    setFieldValue: vi.fn((name: (string | number)[], value: unknown) => {
      const parent = read(name.slice(0, -1)) as Record<string | number, unknown> | null | undefined;
      if (parent != null) parent[name[name.length - 1]] = value;
    }),
    setFieldsValue: vi.fn((values: Record<string, unknown>) => {
      Object.assign(store, values);
    }),
  };
  return form as unknown as FakeForm;
}

function listAdd(form: FakeForm, listName: string) {
  return vi.fn((row: Record<string, unknown>, insertIndex?: number) => {
    const items = [...(form.store[listName] as Record<string, unknown>[])];
    items.splice(insertIndex ?? items.length, 0, row);
    form.store[listName] = items;
  });
}

const BINDING: DocumentLineQuantityBinding = {
  listName: 'items',
  quantityField: 'required_quantity',
  unitField: 'material_unit',
  materialIdField: 'material_id',
  precision: 4,
};

function sourceRow(): Record<string, unknown> {
  return {
    id: 501,
    uuid: 'u-1',
    tenant_id: 3,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-02T00:00:00Z',
    line_no: 2,
    purchase_order_item_id: 77,
    unit_price_locked: true,
    material_id: 10,
    material_code: 'M-10',
    material_unit: '个',
    required_quantity: 10,
    aux_quantity: 1,
    aux_unit: '箱',
    unit_conversion_rate: 10,
    unit_price: 10,
    tax_rate: 13,
    item_amount: 100,
    is_gift: false,
    received_quantity: 4,
    outstanding_quantity: 6,
    serial_numbers: ['S1'],
    delivery_date: '2026-12-20',
    notes: '备注',
  };
}

describe('buildNewFormListRow', () => {
  it('去掉行身份 / 执行进度 / 序列号，其余（含来源行外键、行号、锁价标记）照抄', () => {
    const next = buildNewFormListRow(sourceRow());
    for (const key of [
      'id', 'uuid', 'tenant_id', 'created_at', 'updated_at',
      'received_quantity', 'outstanding_quantity', 'serial_numbers',
    ]) {
      expect(key in next).toBe(false);
    }
    expect(next).toMatchObject({
      line_no: 2,
      purchase_order_item_id: 77,
      unit_price_locked: true,
      material_id: 10,
      required_quantity: 10,
      aux_quantity: 1,
      item_amount: 100,
      notes: '备注',
    });
  });

  it('页面追加的 omitFields 一并去掉', () => {
    expect(buildNewFormListRow(sourceRow(), ['notes', 'line_no'])).not.toHaveProperty('notes');
    expect(buildNewFormListRow(sourceRow(), ['notes', 'line_no'])).not.toHaveProperty('line_no');
  });
});

describe('copyFormListLine', () => {
  it('有数量绑定：新行插在原行下方，数量留空、行金额归零，不触发阶梯重价', () => {
    const form = createForm({
      price_type: 'tax_exclusive',
      items: [sourceRow(), { material_id: 11, required_quantity: 1, unit_price: 10, item_amount: 10 }],
    });
    const add = listAdd(form, 'items');
    const onAfter = vi.fn();

    const result = copyFormListLine({
      form,
      listName: 'items',
      rowIndex: 0,
      add,
      quantity: { ...BINDING, onAfterQuantityChange: onAfter },
    });

    expect(result).toBe('done');
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][1]).toBe(1);
    const [original, copy, untouched] = form.store.items as Record<string, unknown>[];
    expect(original).toMatchObject({ id: 501, required_quantity: 10, item_amount: 100 });
    expect(copy).toMatchObject({
      material_id: 10,
      required_quantity: 0,
      aux_unit: '箱',
      unit_conversion_rate: 10,
      unit_price: 10,
      tax_rate: 13,
      item_amount: 0,
      delivery_date: '2026-12-20',
      notes: '备注',
    });
    expect(copy.aux_quantity).toBeUndefined();
    expect(copy).not.toHaveProperty('id');
    expect(untouched).toMatchObject({ material_id: 11, required_quantity: 1, item_amount: 10 });
    expect(onAfter).not.toHaveBeenCalled();
  });

  it('没有数量绑定：整行照抄（数量不变）', () => {
    const form = createForm({ items: [sourceRow()] });
    const add = listAdd(form, 'items');

    expect(copyFormListLine({ form, listName: 'items', rowIndex: 0, add, quantity: null })).toBe('done');

    const [, copy] = form.store.items as Record<string, unknown>[];
    expect(copy).toMatchObject({ required_quantity: 10, aux_quantity: 1, item_amount: 100 });
    expect(copy).not.toHaveProperty('id');
  });

  it('原行不存在时不动表单', () => {
    const form = createForm({ items: [] });
    const add = listAdd(form, 'items');
    expect(copyFormListLine({ form, listName: 'items', rowIndex: 3, add, quantity: BINDING })).toBe('missing');
    expect(add).not.toHaveBeenCalled();
  });
});

describe('splitFormListLine', () => {
  it('拆出的数量进新行、原行变剩余；两行行金额重算并各走一次数量后续', () => {
    const form = createForm({ price_type: 'tax_exclusive', items: [sourceRow()] });
    const add = listAdd(form, 'items');
    const onAfter = vi.fn();

    const result = splitFormListLine({
      form,
      listName: 'items',
      rowIndex: 0,
      add,
      quantity: { ...BINDING, onAfterQuantityChange: onAfter },
      splitQuantity: 4,
    });

    expect(result).toBe('done');
    const [original, split] = form.store.items as Record<string, unknown>[];
    expect(original).toMatchObject({
      id: 501,
      required_quantity: 6,
      aux_quantity: 0.6,
      unit_conversion_rate: 10,
      item_amount: 60,
      received_quantity: 4,
    });
    expect(split).toMatchObject({
      material_id: 10,
      required_quantity: 4,
      aux_quantity: 0.4,
      aux_unit: '箱',
      unit_conversion_rate: 10,
      unit_price: 10,
      item_amount: 40,
      purchase_order_item_id: 77,
    });
    expect(split).not.toHaveProperty('id');
    expect(split).not.toHaveProperty('received_quantity');
    expect(onAfter.mock.calls).toEqual([[0], [1]]);
  });

  it('浮动换算的行拆分后行率不变', () => {
    const form = createForm({
      items: [{ material_id: 10, required_quantity: 25, aux_quantity: 10, aux_unit: '件', unit_conversion_rate: 2.5 }],
    });
    const add = listAdd(form, 'items');

    expect(
      splitFormListLine({ form, listName: 'items', rowIndex: 0, add, quantity: BINDING, splitQuantity: 7.5 }),
    ).toBe('done');

    const [original, split] = form.store.items as Record<string, unknown>[];
    expect([original.required_quantity, original.aux_quantity, original.unit_conversion_rate]).toEqual([17.5, 7, 2.5]);
    expect([split.required_quantity, split.aux_quantity, split.unit_conversion_rate]).toEqual([7.5, 3, 2.5]);
  });

  it.each([0, -1, 10, 11, Number.NaN])('拆出数量 %s 不合法时整行不动', (splitQuantity) => {
    const form = createForm({ items: [sourceRow()] });
    const add = listAdd(form, 'items');

    expect(
      splitFormListLine({ form, listName: 'items', rowIndex: 0, add, quantity: BINDING, splitQuantity }),
    ).toBe('invalid');
    expect(add).not.toHaveBeenCalled();
    expect(form.setFieldValue).not.toHaveBeenCalled();
    expect(form.store.items).toHaveLength(1);
  });

  it('原行不存在时不动表单', () => {
    const form = createForm({ items: [] });
    const add = listAdd(form, 'items');
    expect(splitFormListLine({ form, listName: 'items', rowIndex: 1, add, quantity: BINDING, splitQuantity: 1 })).toBe('missing');
    expect(add).not.toHaveBeenCalled();
  });
});
