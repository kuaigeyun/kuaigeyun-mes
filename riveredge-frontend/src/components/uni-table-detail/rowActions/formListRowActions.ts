import type { FormInstance } from 'antd/es/form';
import { normalizeFormListItems } from '../../../utils/formListItems';
import {
  afterDocumentLinePrimaryQuantityChanged,
  planDocumentLineSplit,
  type DocumentLineQuantityBinding,
} from '../../quantity-with-unit/documentLineQuantityBinding';

/**
 * 复制 / 拆分出的新行不带：
 * - 行身份：保存时有的页面按行 id 更新，带上会覆盖原行；
 * - 执行进度：采购订单等页面会把行上的已收数量一起提交；
 * - 序列号：唯一，不能两行共用。
 * 其余照抄（含来源单行外键、行号、锁价标记），页面可用 omitFields 追加。
 */
export const NEW_FORM_LIST_ROW_STRIP_FIELDS = [
  'id',
  'uuid',
  'tenant_id',
  'created_at',
  'updated_at',
  'delivered_quantity',
  'remaining_quantity',
  'delivery_status',
  'received_quantity',
  'outstanding_quantity',
  'released_quantity',
  'serial_numbers',
  'serial_numbers_json',
] as const;

export function buildNewFormListRow(
  row: Record<string, unknown>,
  omitFields: readonly string[] = [],
): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if ((NEW_FORM_LIST_ROW_STRIP_FIELDS as readonly string[]).includes(key) || omitFields.includes(key)) continue;
    next[key] = value;
  }
  return next;
}

export type FormListLineActionResult = 'done' | 'missing' | 'invalid';

type FormListLineActionBase = {
  form: FormInstance;
  listName: string;
  rowIndex: number;
  add: (row: Record<string, unknown>, insertIndex: number) => void;
  omitFields?: readonly string[];
};

function readRow(form: FormInstance, listName: string, rowIndex: number): Record<string, unknown> | null {
  const row = normalizeFormListItems<unknown>(form.getFieldValue(listName))[rowIndex];
  return row && typeof row === 'object' ? (row as Record<string, unknown>) : null;
}

/** 复制明细行：新行插在原行下方；有数量绑定时数量留空（主数量 0、副数量清空），行金额归零 */
export function copyFormListLine(
  params: FormListLineActionBase & { quantity: DocumentLineQuantityBinding | null },
): FormListLineActionResult {
  const row = readRow(params.form, params.listName, params.rowIndex);
  if (!row) return 'missing';
  const next = buildNewFormListRow(row, params.omitFields);
  if (params.quantity) {
    next[params.quantity.quantityField] = 0;
    next.aux_quantity = undefined;
  }
  params.add(next, params.rowIndex + 1);
  if (params.quantity) {
    afterDocumentLinePrimaryQuantityChanged({
      form: params.form,
      listName: params.listName,
      rowIndex: params.rowIndex + 1,
      quantityField: params.quantity.quantityField,
      quantity: 0,
      onAfterQuantityChange: params.quantity.onAfterQuantityChange,
    });
  }
  return 'done';
}

/** 拆分明细行：拆出数量进新行（插在原行下方），原行变为剩余数量；两行都走与手改数量相同的收尾 */
export function splitFormListLine(
  params: FormListLineActionBase & {
    quantity: DocumentLineQuantityBinding;
    splitQuantity: number;
  },
): FormListLineActionResult {
  const { form, listName, rowIndex, quantity } = params;
  const row = readRow(form, listName, rowIndex);
  if (!row) return 'missing';
  const plan = planDocumentLineSplit({
    row,
    quantityField: quantity.quantityField,
    splitQuantity: params.splitQuantity,
    precision: quantity.precision,
  });
  if (!plan) return 'invalid';

  params.add(
    {
      ...buildNewFormListRow(row, params.omitFields),
      [quantity.quantityField]: plan.splitQuantity,
      ...plan.splitDual,
    },
    rowIndex + 1,
  );
  form.setFieldValue([listName, rowIndex, quantity.quantityField], plan.remainingQuantity);
  form.setFieldValue([listName, rowIndex, 'aux_quantity'], plan.remainingDual.aux_quantity);
  afterDocumentLinePrimaryQuantityChanged({
    form,
    listName,
    rowIndex,
    quantityField: quantity.quantityField,
    quantity: plan.remainingQuantity,
    onAfterQuantityChange: quantity.onAfterQuantityChange,
  });
  afterDocumentLinePrimaryQuantityChanged({
    form,
    listName,
    rowIndex: rowIndex + 1,
    quantityField: quantity.quantityField,
    quantity: plan.splitQuantity,
    onAfterQuantityChange: quantity.onAfterQuantityChange,
  });
  return 'done';
}
