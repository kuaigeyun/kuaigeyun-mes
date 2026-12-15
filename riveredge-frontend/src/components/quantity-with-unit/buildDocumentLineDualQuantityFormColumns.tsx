import React from 'react';
import { Form as AntForm } from 'antd';
import type { FormInstance } from 'antd/es/form';
import { DocumentLineUnitSelect } from './DocumentLineUnitSelect';
import { DocumentLineDualQuantityFormCell } from './documentLineDualQuantityColumn';
import { QuantityWithUnitDisplay } from './QuantityWithUnitDisplay';
import { EMPTY_VALUE_PLACEHOLDER } from '../../utils/format';
import type { MaterialScenario } from '../../utils/materialScenarioUnit';
import {
  DOCUMENT_LINE_QUANTITY_BINDING_PROP,
  type DocumentLineQuantityBinding,
} from './documentLineQuantityBinding';

export type DocumentLineDualQuantityFormColumnOptions = {
  t: (key: string) => string;
  getForm: () => FormInstance | null | undefined;
  listName?: string;
  quantityField: string;
  unitField: string;
  /** 行上物料 ID 的字段名（默认 material_id） */
  materialIdField?: string;
  scenario?: MaterialScenario;
  quantityDecimals?: number;
  unitWidth?: number;
  quantityWidth?: number;
  controlSize?: 'small' | 'middle' | 'large';
  alignQuantity?: 'left' | 'right' | 'center';
  unitColumnSpread?: Record<string, unknown>;
  quantityColumnSpread?: Record<string, unknown>;
  /** 数量变更后（未锁定行阶梯重算等） */
  onAfterQuantityChange?: (rowIndex: number) => void;
  /** 仓储领料/出库等：单位仅展示物料档案单位，不可改 */
  unitReadOnly?: boolean;
};

const DUAL_QUANTITY_COL_WIDTH = 168;

export type DocumentLineDualQuantityPairColumnOptions = {
  t: (key: string) => string;
  getForm: () => FormInstance | null | undefined;
  listName?: string;
  quantityField: string;
  unitField: string;
  /** 行上物料 ID 的字段名（默认 material_id；BOM 子件行是 componentId） */
  materialIdField?: string;
  scenario?: MaterialScenario;
  quantityPrecision?: number;
  width?: number;
  columnSpread?: Record<string, unknown>;
  /** 默认 true：单位贴主数量；有独立单位列时须显式 false */
  inlineUnitWithQuantity?: boolean;
  onAfterQuantityChange?: (rowIndex: number) => void;
};

/** 主数量、副数量两列。无副单位时副数量列仍显示；默认单位贴主数量（与采购申请一致）。 */
export function buildDocumentLineDualQuantityPairColumns(
  params: DocumentLineDualQuantityPairColumnOptions,
): Record<string, unknown>[] {
  const listName = params.listName ?? 'items';
  const width = params.width ?? DUAL_QUANTITY_COL_WIDTH;
  const scenario = params.scenario ?? 'purchase';
  const quantityPrecision = params.quantityPrecision ?? 4;
  const inlineUnitWithQuantity = params.inlineUnitWithQuantity !== false;
  const materialIdField = params.materialIdField ?? 'material_id';
  const binding: DocumentLineQuantityBinding = {
    listName,
    quantityField: params.quantityField,
    unitField: params.unitField,
    materialIdField,
    precision: quantityPrecision,
    onAfterQuantityChange: params.onAfterQuantityChange,
  };

  const makeColumn = (part: 'primary' | 'aux') => ({
    title: params.t(part === 'primary' ? 'common.primaryQuantity' : 'common.auxQuantity'),
    dataIndex: part === 'primary' ? params.quantityField : 'aux_quantity',
    width,
    ...params.columnSpread,
    // 主数量列带数量绑定：UniTableDetail 的行复制 / 行拆分据此找到数量字段
    ...(part === 'primary' ? { [DOCUMENT_LINE_QUANTITY_BINDING_PROP]: binding } : {}),
    render: (_: unknown, record: { key?: React.Key } | undefined, index: number) => (
      <AntForm.Item
        noStyle
        shouldUpdate={(prev: Record<string, unknown>, curr: Record<string, unknown>) =>
          (prev?.[listName] as Record<string, unknown>[])?.[index]?.[materialIdField] !==
          (curr?.[listName] as Record<string, unknown>[])?.[index]?.[materialIdField]
        }
      >
        {({ getFieldValue }) => {
          const materialId = getFieldValue([listName, index, materialIdField]);
          const form = params.getForm();
          if (!form) return null;
          const rowKey = record?.key != null ? String(record.key) : `idx-${index}`;
          return (
            <DocumentLineDualQuantityFormCell
              part={part}
              form={form}
              listName={listName}
              rowIndex={index}
              rowKey={rowKey}
              quantityField={params.quantityField}
              unitField={params.unitField}
              scenario={scenario}
              quantityPrecision={quantityPrecision}
              materialId={materialId}
              inlineUnitWithQuantity={inlineUnitWithQuantity}
              onAfterQuantityChange={
                params.onAfterQuantityChange
                  ? () => params.onAfterQuantityChange?.(index)
                  : undefined
              }
            />
          );
        }}
      </AntForm.Item>
    ),
  });

  return [makeColumn('primary'), makeColumn('aux')];
}

export type DocumentLineDualQuantityDetailColumnOptions = {
  t: (key: string) => string;
  quantityField?: string;
  unitField?: string;
  auxQuantityField?: string;
  auxUnitField?: string;
  width?: number;
};

/** 详情抽屉/只读 Table：副数量。无副单位时显示空值占位。 */
export function buildDocumentLineAuxQuantityDetailColumn(
  params: DocumentLineDualQuantityDetailColumnOptions,
): Record<string, unknown> {
  const auxQuantityField = params.auxQuantityField ?? 'aux_quantity';
  const auxUnitField = params.auxUnitField ?? 'aux_unit';
  const width = params.width ?? DUAL_QUANTITY_COL_WIDTH;

  return {
    title: params.t('common.auxQuantity'),
    dataIndex: auxQuantityField,
    width,
    align: 'left' as const,
    render: (_: unknown, row: Record<string, unknown>) => {
      const auxQty = row[auxQuantityField];
      const auxUnit = row[auxUnitField];
      const auxNum = auxQty != null && auxQty !== '' ? Number(auxQty) : NaN;
      const hasAux =
        (Number.isFinite(auxNum) && auxNum > 0) || String(auxUnit ?? '').trim().length > 0;
      if (!hasAux) {
        return EMPTY_VALUE_PLACEHOLDER;
      }
      return <QuantityWithUnitDisplay quantity={auxQty} unit={auxUnit} />;
    },
  };
}

/** 详情抽屉/只读 Table：主数量 + 副数量，与 buildDocumentLineDualQuantityPairColumns 列序一致 */
export function buildDocumentLineDualQuantityDetailColumns(
  params: DocumentLineDualQuantityDetailColumnOptions,
): Record<string, unknown>[] {
  const quantityField = params.quantityField ?? 'quantity';
  const unitField = params.unitField ?? 'unit';
  const width = params.width ?? DUAL_QUANTITY_COL_WIDTH;

  return [
    {
      title: params.t('common.primaryQuantity'),
      dataIndex: quantityField,
      width,
      align: 'left' as const,
      render: (val: unknown, row: Record<string, unknown>) => (
        <QuantityWithUnitDisplay quantity={val} unit={row[unitField]} />
      ),
    },
    buildDocumentLineAuxQuantityDetailColumn(params),
  ];
}

/** 单据明细表：单位列 + 主数量列 + 副数量列。 */
export function buildDocumentLineDualQuantityFormColumns(
  params: DocumentLineDualQuantityFormColumnOptions,
): Record<string, unknown>[] {
  const listName = params.listName ?? 'items';
  const unitWidth = params.unitWidth ?? 108;
  const quantityWidth = params.quantityWidth ?? DUAL_QUANTITY_COL_WIDTH;
  const scenario = params.scenario ?? 'purchase';
  const quantityDecimals = params.quantityDecimals ?? 4;
  const controlSize = params.controlSize ?? 'small';
  const alignQuantity = params.alignQuantity ?? 'left';
  const materialIdField = params.materialIdField ?? 'material_id';

  return [
    {
      title: params.t('common.unit'),
      dataIndex: params.unitField,
      width: unitWidth,
      ...params.unitColumnSpread,
      render: (_: unknown, __: unknown, index: number) => (
        <AntForm.Item
          noStyle
          shouldUpdate={(prev: Record<string, unknown>, curr: Record<string, unknown>) =>
            (prev?.[listName] as unknown[])?.[index] !== (curr?.[listName] as unknown[])?.[index] ||
            (prev?.[listName] as Record<string, unknown>[])?.[index]?.[materialIdField] !==
              (curr?.[listName] as Record<string, unknown>[])?.[index]?.[materialIdField]
          }
        >
          {({ getFieldValue }) => {
            const materialId = getFieldValue([listName, index, materialIdField]);
            const form = params.getForm();
            if (!form) return null;
            if (params.unitReadOnly) {
              const unit = String(getFieldValue([listName, index, params.unitField]) ?? '').trim();
              return unit || EMPTY_VALUE_PLACEHOLDER;
            }
            return (
              <AntForm.Item name={[index, params.unitField]} style={{ margin: 0 }}>
                <DocumentLineUnitSelect
                  form={form}
                  listName={listName}
                  rowIndex={index}
                  fields={{ quantity: params.quantityField, unit: params.unitField }}
                  materialId={materialId}
                  size={controlSize}
                  noStyle
                />
              </AntForm.Item>
            );
          }}
        </AntForm.Item>
      ),
    },
    ...buildDocumentLineDualQuantityPairColumns({
      t: params.t,
      getForm: params.getForm,
      listName,
      quantityField: params.quantityField,
      unitField: params.unitField,
      materialIdField,
      scenario,
      quantityPrecision: quantityDecimals,
      width: quantityWidth,
      columnSpread: { align: alignQuantity, ...params.quantityColumnSpread },
      inlineUnitWithQuantity: false,
      onAfterQuantityChange: params.onAfterQuantityChange,
    }),
  ];
}
