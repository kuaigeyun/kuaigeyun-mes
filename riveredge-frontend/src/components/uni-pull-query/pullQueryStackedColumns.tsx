import type { TFunction } from 'i18next';
import type { ColumnType, TableColumnsType } from 'antd/es/table';
import { EMPTY_VALUE_PLACEHOLDER } from '../../utils/format';

type SplitColumnHost<T> = ColumnType<T> & {
  uniTableSplitColumns?: ColumnType<T>[];
};

function pullText(value: unknown): string {
  const text = String(value ?? '').trim();
  return text || EMPTY_VALUE_PLACEHOLDER;
}

/** 取单列若带 uniTableSplitColumns，展开成独立列。调用方仍传入一个列对象。 */
export function expandUniTableSplitColumns<T extends object>(
  columns: TableColumnsType<T>,
): TableColumnsType<T> {
  return columns.flatMap((col) => {
    const split = (col as SplitColumnHost<T>).uniTableSplitColumns;
    return split?.length ? split : [col];
  });
}

export type PullQueryPartnerField = 'customer_name' | 'supplier_name';

export type PullQueryMaterialIdentityRow = {
  material_name?: string | null;
  material_code?: string | null;
  material_spec?: string | null;
};

/** 取单：物料名称、编码、规格各一列。返回对象由取单弹窗展开。 */
export function buildPullQueryMaterialIdentityColumn<T extends PullQueryMaterialIdentityRow>(
  t: TFunction,
  options?: { titleKey?: string; width?: number },
): ColumnType<T> {
  const nameTitle = t(options?.titleKey ?? 'app.kuaizhizao.purchaseOrder.col.materialName');
  const split: ColumnType<T>[] = [
    {
      title: nameTitle,
      dataIndex: 'material_name',
      key: 'material_name',
      width: 160,
      ellipsis: true,
      render: (value) => pullText(value),
    },
    {
      title: t('app.kuaizhizao.purchaseOrder.col.materialCode'),
      dataIndex: 'material_code',
      key: 'material_code',
      width: 140,
      ellipsis: true,
      render: (value) => pullText(value),
    },
    {
      title: t('app.kuaizhizao.purchaseOrder.col.spec'),
      dataIndex: 'material_spec',
      key: 'material_spec',
      width: 140,
      ellipsis: true,
      render: (value) => pullText(value),
    },
  ];
  return {
    title: nameTitle,
    key: 'pull_material_identity',
    width: options?.width,
    uniTableSplitColumns: split,
  } as ColumnType<T>;
}

/** 取单：往来单位、单号各一列。返回对象由取单弹窗展开。 */
export function buildPullQueryPartnerDocumentColumn<
  T extends Record<string, unknown>,
>(t: TFunction, options: {
  titleKey: string;
  codeDataIndex: keyof T & string;
  partnerField: PullQueryPartnerField;
  width?: number;
}): ColumnType<T> {
  const partnerTitle = t(
    options.partnerField === 'customer_name'
      ? 'app.kuaizhizao.salesOrder.customerName'
      : 'app.kuaizhizao.purchaseOrder.col.supplier',
  );
  const codeTitle = t(options.titleKey);
  const split: ColumnType<T>[] = [
    {
      title: partnerTitle,
      dataIndex: options.partnerField,
      key: options.partnerField,
      width: 140,
      ellipsis: true,
      render: (value) => pullText(value),
    },
    {
      title: codeTitle,
      dataIndex: options.codeDataIndex,
      key: options.codeDataIndex,
      width: options.width ?? 160,
      ellipsis: true,
      render: (value) => pullText(value),
    },
  ];
  return {
    title: codeTitle,
    key: `pull_partner_${options.codeDataIndex}`,
    uniTableSplitColumns: split,
  } as ColumnType<T>;
}