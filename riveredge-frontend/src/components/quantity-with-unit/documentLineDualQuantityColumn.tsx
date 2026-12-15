import React from 'react';
import { Form as AntForm, Input } from 'antd';
import type { FormInstance } from 'antd/es/form';
import type { Material } from '../../apps/master-data/types/material';
import { fetchMaterialForUnitSelectCache } from '../material-unit-select';
import type { MaterialScenario } from '../../utils/materialScenarioUnit';
import { DocumentLineDualQuantity } from './DocumentLineDualQuantity';
import { afterDocumentLinePrimaryQuantityChanged } from './documentLineQuantityBinding';
import {
  coerceDocumentLineQuantity,
  switchDocumentLineUnitsForMaterial,
  type DocumentDualQuantityValue,
} from '../../utils/materialDualQuantity';

export type DocumentLineDualQuantityColumnOptions = {
  form: FormInstance;
  listName: string;
  rowIndex: number;
  quantityField: string;
  unitField: string;
  scenario?: MaterialScenario;
  quantityPrecision?: number;
  materialId?: number | string | null;
  /** 单位贴在主数量右侧（默认 true，与采购申请一致）。仅 `buildDocumentLineDualQuantityFormColumns` 已有独立单位列时传 false */
  inlineUnitWithQuantity?: boolean;
  /** 数量写入表单后回调（用于未锁定行阶梯重算等） */
  onAfterQuantityChange?: (quantity: number, rowIndex: number) => void;
  /** 主数量列或副数量列 */
  part?: 'primary' | 'aux';
  /** Form.List 行 key。同一行换物料才改单位；行序变化不算换物料 */
  rowKey?: string;
};

/** 行上的主数量若被写成对象，输入框会显示 [object Object]。见到非数字就收回数字。 */
const LineQuantityStoreRepair: React.FC<{
  form: FormInstance;
  listName: string;
  rowIndex: number;
  quantityField: string;
  raw: unknown;
}> = ({ form, listName, rowIndex, quantityField, raw }) => {
  const repairKey =
    typeof raw === 'number' || raw == null || raw === ''
      ? ''
      : `bad:${coerceDocumentLineQuantity(raw) ?? ''}`;
  React.useEffect(() => {
    if (!repairKey) return;
    const items = form.getFieldValue(listName) ?? [];
    const current = items[rowIndex]?.[quantityField];
    if (typeof current === 'number' && Number.isFinite(current)) return;
    if (current == null || current === '') return;
    const recovered = coerceDocumentLineQuantity(current);
    if (recovered == null) return;
    form.setFieldValue([listName, rowIndex, quantityField], recovered);
  }, [form, listName, quantityField, repairKey, rowIndex]);
  return null;
};

export const DocumentLineDualQuantityFormCell: React.FC<DocumentLineDualQuantityColumnOptions> = ({
  form,
  listName,
  rowIndex,
  quantityField,
  unitField,
  scenario = 'purchase',
  quantityPrecision = 4,
  materialId,
  inlineUnitWithQuantity = true,
  onAfterQuantityChange,
  part,
  rowKey,
}) => {
  const [resolved, setResolved] = React.useState<{ id: string | null; material: Material | null }>({
    id: null,
    material: null,
  });
  const materialKey = materialId == null || materialId === '' ? null : String(materialId);
  // 物料 ID 一变就先当作未加载：拿上一个物料去同步新行，会把旧副单位、旧行率写回去
  const material = resolved.id === materialKey ? resolved.material : null;
  const lineRef = React.useRef<{ rowKey: string | null; materialKey: string | null }>({
    rowKey: null,
    materialKey: null,
  });
  const afterQtyRef = React.useRef(onAfterQuantityChange);
  afterQtyRef.current = onAfterQuantityChange;

  React.useEffect(() => {
    const prev = lineRef.current;
    const sameRow = rowKey != null && prev.rowKey === rowKey;
    const switched = sameRow && prev.materialKey != null && prev.materialKey !== materialKey;
    if (!materialKey || materialId == null || materialId === '') {
      if (switched && part !== 'aux') {
        form.setFieldValue([listName, rowIndex, unitField], undefined);
        form.setFieldValue([listName, rowIndex, 'aux_unit'], undefined);
        form.setFieldValue([listName, rowIndex, 'aux_quantity'], undefined);
        form.setFieldValue([listName, rowIndex, 'unit_conversion_rate'], undefined);
      }
      lineRef.current = { rowKey: rowKey ?? null, materialKey: null };
      setResolved({ id: null, material: null });
      return;
    }
    // 先记下这一行当前物料，取数还在途时再换料也能认成切换，而不是当成第一次加载
    lineRef.current = { rowKey: rowKey ?? null, materialKey };
    let cancelled = false;
    const key = materialKey;
    fetchMaterialForUnitSelectCache(materialId).then((m) => {
      if (cancelled) return;
      if (switched && part !== 'aux' && m) {
        const items = form.getFieldValue(listName) ?? [];
        const qty = coerceDocumentLineQuantity(items[rowIndex]?.[quantityField]);
        const next = switchDocumentLineUnitsForMaterial({
          material: m,
          scenario,
          quantity: qty,
        });
        form.setFieldValue([listName, rowIndex, unitField], next.material_unit);
        form.setFieldValue([listName, rowIndex, 'aux_unit'], next.aux_unit);
        form.setFieldValue([listName, rowIndex, 'aux_quantity'], next.aux_quantity);
        form.setFieldValue([listName, rowIndex, 'unit_conversion_rate'], next.unit_conversion_rate);
        if (next.quantity != null && next.quantity !== qty) {
          form.setFieldValue([listName, rowIndex, quantityField], next.quantity);
          afterQtyRef.current?.(next.quantity, rowIndex);
        }
      }
      setResolved((current) =>
        current.id === key && current.material === (m ?? null)
          ? current
          : { id: key, material: m ?? null },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [
    form,
    listName,
    materialId,
    materialKey,
    part,
    quantityField,
    rowIndex,
    rowKey,
    scenario,
    unitField,
  ]);

  return (
    <>
      {/* Form.List 提交只收集带 name 的字段；主/副数量与换算率须全部注册，否则 setFieldsValue 写入也会在 finish 时丢掉 */}
      {part !== 'aux' ? (
        <>
          {inlineUnitWithQuantity ? (
            <AntForm.Item name={[rowIndex, unitField]} hidden preserve>
              <Input type="hidden" />
            </AntForm.Item>
          ) : null}
          <AntForm.Item name={[rowIndex, quantityField]} hidden preserve>
            <Input type="hidden" />
          </AntForm.Item>
          <AntForm.Item name={[rowIndex, 'aux_quantity']} hidden preserve>
            <Input type="hidden" />
          </AntForm.Item>
          <AntForm.Item name={[rowIndex, 'aux_unit']} hidden preserve>
            <Input type="hidden" />
          </AntForm.Item>
          <AntForm.Item name={[rowIndex, 'unit_conversion_rate']} hidden preserve>
            <Input type="hidden" />
          </AntForm.Item>
        </>
      ) : null}
      <AntForm.Item noStyle shouldUpdate>
        {() => {
          const items = form.getFieldValue(listName) ?? [];
          const row = items[rowIndex] ?? {};
          const value: DocumentDualQuantityValue = {
            quantity: coerceDocumentLineQuantity(row[quantityField]),
            material_unit: row[unitField],
            aux_quantity: row.aux_quantity,
            aux_unit: row.aux_unit,
            unit_conversion_rate: row.unit_conversion_rate,
          };
          return (
            <>
            {part !== 'aux' ? (
              <LineQuantityStoreRepair
                form={form}
                listName={listName}
                rowIndex={rowIndex}
                quantityField={quantityField}
                raw={row[quantityField]}
              />
            ) : null}
            <DocumentLineDualQuantity
              material={material}
              scenario={scenario}
              quantityField={quantityField as keyof DocumentDualQuantityValue}
              unitField={unitField as keyof DocumentDualQuantityValue}
              quantityPrecision={quantityPrecision}
              inlineUnitWithQuantity={inlineUnitWithQuantity}
              part={part}
              value={value}
              onChange={(next) => {
                const rawPrimary = row[quantityField];
                const rowQty = coerceDocumentLineQuantity(
                  next.quantity ??
                    (next as Record<string, unknown>)[quantityField] ??
                    rawPrimary,
                );
                const prevPrimary = coerceDocumentLineQuantity(rawPrimary);
                const primaryChanged =
                  rowQty != null && (prevPrimary == null || rowQty !== prevPrimary);
                // 只写数量/单位相关字段，禁止整行 setFieldsValue 冲掉规格等快照列。
                // 数量必须是数字；对象写进去会在输入框显示 [object Object]。
                if (rowQty != null && rowQty !== rawPrimary) {
                  form.setFieldValue([listName, rowIndex, quantityField], rowQty);
                } else if (rowQty == null && typeof rawPrimary === 'number') {
                  form.setFieldValue([listName, rowIndex, quantityField], undefined);
                }
                const nextUnit = next.material_unit ?? row[unitField];
                if (
                  (typeof nextUnit === 'string' || nextUnit == null || nextUnit === '') &&
                  nextUnit !== row[unitField]
                ) {
                  form.setFieldValue([listName, rowIndex, unitField], nextUnit);
                }
                form.setFieldValue([listName, rowIndex, 'aux_quantity'], next.aux_quantity);
                form.setFieldValue([listName, rowIndex, 'aux_unit'], next.aux_unit);
                form.setFieldValue(
                  [listName, rowIndex, 'unit_conversion_rate'],
                  next.unit_conversion_rate,
                );
                // 主数量走 setFieldValue，不触发 onValuesChange：行金额同步 + 页面的数量后续，与行拆分共用同一收尾。
                // 副数量自动换算不得触发阶梯重价（否则下推打开页会把来源单价冲成 0）
                if (primaryChanged && rowQty != null) {
                  afterDocumentLinePrimaryQuantityChanged({
                    form,
                    listName,
                    rowIndex,
                    quantityField,
                    quantity: rowQty,
                    onAfterQuantityChange: onAfterQuantityChange
                      ? () => onAfterQuantityChange(rowQty, rowIndex)
                      : undefined,
                  });
                }
              }}
            />
            </>
          );
        }}
      </AntForm.Item>
    </>
  );
};
