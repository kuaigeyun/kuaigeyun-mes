/**
 * 自定义字段表单布局（唯一真源）
 *
 * 栅格常量、CSS 类名、ProForm 控件 props 均由此文件导出；
 * 视觉规则见 customFieldFormLayout.less。
 *
 * 渲染策略（CustomFieldsFormSection 内自动判断）：
 * - 父级 ProForm grid={true}：字段带 colProps，直接参与页面 Row（与标准字段同一栅格）
 * - embedInParentRow：仅 Col 片段，嵌在页面 Row 内
 * - 默认：独立 Row gutter={[16, 16]}（水平+换行垂直），与页面其它 Row 同级
 */

import type { CustomField } from '../../services/customField';

/**
 * 与父表单栏位对齐：5 栏与销售/工单头表单 flex 五列（精确五分之一）；
 * 1～4 栏走 Ant Design 24 栅格 span。
 */
export type CustomFieldGridColumns = 1 | 2 | 3 | 4 | 5;

/** 与 SALES_FORM_ROW_GUTTER / 头表单 Row 一致 */
export const CUSTOM_FIELD_FLEX_FIVE_ROW_GUTTER = 16;

/** ProForm grid 模式下 5 栏时的 span（24 不可整除 5，仅 grid 嵌套用） */
const PRO_FORM_GRID_FIVE_COL_SPANS = [5, 5, 5, 5, 4] as const;

export const CUSTOM_FIELD_FORM_CLASS_NAMES = {
  /** 单个字段 Col */
  fieldCol: 'custom-fields-form-field-col',
  /** 独立一行时的外层 Row（与 document-form-untitled-groups 间隙对齐） */
  sectionRow: 'custom-fields-form-section-row',
  /** JSON 字段容器 */
  jsonItem: 'custom-fields-form-json-item',
  /** 字段标题行（名称 + 「自定义字段」徽章） */
  label: 'custom-fields-form-label',
  /** 标题旁「自定义字段」标签 */
  labelTag: 'custom-fields-form-label-tag',
} as const;

const GRID_COL_SPAN: Record<Exclude<CustomFieldGridColumns, 5>, number> = {
  1: 24,
  2: 12,
  3: 8,
  4: 6,
};

export const CUSTOM_FIELD_FULL_ROW_COL_SPAN = 24;

const FULL_ROW_FIELD_TYPES = new Set<CustomField['field_type']>([
  'textarea',
  'image',
  'file',
  'json',
]);

export const isCustomFieldFullRowType = (fieldType: CustomField['field_type']) =>
  FULL_ROW_FIELD_TYPES.has(fieldType);

export const resolveCustomFieldColSpan = (
  fieldType: CustomField['field_type'],
  gridColumns: CustomFieldGridColumns,
  fieldIndex = 0,
) => {
  if (isCustomFieldFullRowType(fieldType)) return CUSTOM_FIELD_FULL_ROW_COL_SPAN;
  if (gridColumns === 5) {
    return PRO_FORM_GRID_FIVE_COL_SPANS[fieldIndex % PRO_FORM_GRID_FIVE_COL_SPANS.length];
  }
  return GRID_COL_SPAN[gridColumns];
};

/** 将自定义字段切成「每行最多 5 个常规字段」；整行型字段单独成行 */
export function chunkCustomFieldsForFlexFiveRows(
  fields: CustomField[],
): CustomField[][] {
  const rows: CustomField[][] = [];
  let current: CustomField[] = [];
  for (const field of fields) {
    if (isCustomFieldFullRowType(field.field_type)) {
      if (current.length) {
        rows.push(current);
        current = [];
      }
      rows.push([field]);
      continue;
    }
    current.push(field);
    if (current.length === 5) {
      rows.push(current);
      current = [];
    }
  }
  if (current.length) rows.push(current);
  return rows;
}

/** 从表单 schema 推断栏位数（24 栅格：colSpan 12 → 2 栏，6 → 4 栏） */
export function inferCustomFieldGridColumns(
  schema: Array<{ type?: string; colSpan?: number }>,
): CustomFieldGridColumns {
  const spans = schema
    .filter((field) => field.type !== 'slot' && (field.colSpan ?? 12) < CUSTOM_FIELD_FULL_ROW_COL_SPAN)
    .map((field) => field.colSpan ?? 12);
  if (spans.length === 0) return 2;

  const counts = new Map<number, number>();
  for (const span of spans) {
    counts.set(span, (counts.get(span) ?? 0) + 1);
  }
  let dominantSpan = 12;
  let dominantCount = 0;
  for (const [span, count] of counts) {
    if (count > dominantCount) {
      dominantSpan = span;
      dominantCount = count;
    }
  }

  const columns = CUSTOM_FIELD_FULL_ROW_COL_SPAN / dominantSpan;
  if (columns === 1 || columns === 2 || columns === 3 || columns === 4 || columns === 5) {
    return columns as CustomFieldGridColumns;
  }
  return 2;
}

/** ProForm grid 模式：传 colProps 参与父级 Row；非 grid 模式：由外层 Col 控制栏宽 */
export function customFieldControlLayout(colProps?: { span?: number }) {
  if (colProps) {
    return { width: '100%' as const, colProps };
  }
  return {};
}

/** 输入控件 fieldProps（唯一宽度来源，禁止页面内联 style.width） */
export function customFieldFieldProps(
  extra?: Record<string, unknown>,
): { style: { width: '100%' } } & Record<string, unknown> {
  return { style: { width: '100%' }, ...extra };
}

/** @deprecated 使用 customFieldFieldProps */
export const fullWidthFieldProps = customFieldFieldProps();
