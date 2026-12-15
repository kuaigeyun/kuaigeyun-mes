import { describe, expect, it, vi } from 'vitest';
import {
  DOCUMENT_LINE_QUANTITY_BINDING_PROP,
  applyDocumentLineQuantityBatchRow,
  findDocumentLineQuantityBinding,
  planDocumentLineSplit,
  type DocumentLineQuantityBinding,
} from './documentLineQuantityBinding';
import { buildDocumentLineDualQuantityFormColumns } from './buildDocumentLineDualQuantityFormColumns';

describe('明细行数量绑定', () => {
  it('双数量列工厂把绑定挂在主数量列上', () => {
    const onAfter = vi.fn();
    const columns = buildDocumentLineDualQuantityFormColumns({
      t: (key: string) => key,
      getForm: () => null,
      quantityField: 'required_quantity',
      unitField: 'material_unit',
      scenario: 'sale',
      quantityDecimals: 2,
      onAfterQuantityChange: onAfter,
    });

    expect(findDocumentLineQuantityBinding(columns)).toEqual({
      listName: 'items',
      quantityField: 'required_quantity',
      unitField: 'material_unit',
      materialIdField: 'material_id',
      precision: 2,
      onAfterQuantityChange: onAfter,
    });
    // 绑定只挂主数量列
    expect(columns[0][DOCUMENT_LINE_QUANTITY_BINDING_PROP]).toBeUndefined();
    expect(columns[2][DOCUMENT_LINE_QUANTITY_BINDING_PROP]).toBeUndefined();
  });

  it('列设置 / 拖宽展开列对象后仍能找到绑定；分组表头递归查找', () => {
    const binding: DocumentLineQuantityBinding = {
      listName: 'items',
      quantityField: 'quantity',
      unitField: 'unit',
      materialIdField: 'material_id',
      precision: 4,
    };
    const columns = [
      { dataIndex: 'material_id' },
      { dataIndex: 'quantity', [DOCUMENT_LINE_QUANTITY_BINDING_PROP]: binding },
      { dataIndex: 'aux_quantity' },
    ];
    expect(findDocumentLineQuantityBinding(columns.map((col) => ({ ...col, index: 0 })))).toEqual(binding);
    expect(findDocumentLineQuantityBinding([{ title: '数量', children: columns }])).toEqual(binding);
    expect(findDocumentLineQuantityBinding([{ dataIndex: 'x' }])).toBeNull();
    expect(findDocumentLineQuantityBinding(undefined)).toBeNull();
  });
});

describe('行拆分数量计算', () => {
  const row = {
    required_quantity: 10,
    aux_quantity: 1,
    aux_unit: '箱',
    unit_conversion_rate: 10,
  };
  const plan = (splitQuantity: number, source: Record<string, unknown> = row) =>
    planDocumentLineSplit({ row: source, quantityField: 'required_quantity', splitQuantity, precision: 4 });

  it('固定换算：副数量按比例缩放，行换算率原样带出', () => {
    expect(plan(4)).toEqual({
      splitQuantity: 4,
      remainingQuantity: 6,
      splitDual: { aux_quantity: 0.4, aux_unit: '箱', unit_conversion_rate: 10 },
      remainingDual: { aux_quantity: 0.6, aux_unit: '箱', unit_conversion_rate: 10 },
    });
  });

  it('浮动换算：行率不变，副数量按比例缩放并按精度取整', () => {
    const floating = { required_quantity: 25, aux_quantity: 10, aux_unit: '件', unit_conversion_rate: 2.5 };
    expect(plan(7.5, floating)).toMatchObject({
      splitQuantity: 7.5,
      remainingQuantity: 17.5,
      splitDual: { aux_quantity: 3, unit_conversion_rate: 2.5 },
      remainingDual: { aux_quantity: 7, unit_conversion_rate: 2.5 },
    });
    expect(plan(1, { ...row, aux_quantity: 3.3333, unit_conversion_rate: 3 })?.splitDual.aux_quantity).toBe(0.3333);
  });

  it('没有副数量的行拆分后仍没有副数量', () => {
    const plain = { required_quantity: 10 };
    expect(plan(3, plain)).toMatchObject({
      splitDual: { aux_quantity: undefined, aux_unit: undefined },
      remainingDual: { aux_quantity: undefined },
    });
  });

  it('浮点误差不误拦：0.3 拆出 0.1 剩 0.2', () => {
    expect(plan(0.1, { required_quantity: 0.3 })?.remainingQuantity).toBe(0.2);
  });

  it.each([0, -1, 10, 11, Number.NaN, Number.POSITIVE_INFINITY])('拆出数量 %s 不合法', (value) => {
    expect(plan(value)).toBeNull();
  });

  it('原数量不是数字时不拆', () => {
    expect(planDocumentLineSplit({ row: {}, quantityField: 'required_quantity', splitQuantity: 1, precision: 4 })).toBeNull();
  });
});

describe('明细数量批量', () => {
  it('主数量写入后副数量按行换算缩放，行金额按单价重算', () => {
    const next = applyDocumentLineQuantityBatchRow(
      {
        required_quantity: 10,
        aux_quantity: 1,
        aux_unit: '箱',
        unit_conversion_rate: 10,
        unit_price: 6,
        tax_rate: 13,
        item_amount: 60,
      },
      {
        quantity: 4,
        quantityField: 'required_quantity',
        precision: 4,
        priceType: 'tax_exclusive',
      },
    );
    expect(next.required_quantity).toBe(4);
    expect(next.aux_quantity).toBe(0.4);
    expect(next.unit_conversion_rate).toBe(10);
    expect(next.unit_price).toBe(6);
    expect(next.item_amount).toBe(24);
  });
});
