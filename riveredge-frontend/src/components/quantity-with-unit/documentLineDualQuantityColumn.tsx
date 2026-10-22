import React from 'react';
import { Form as AntForm } from 'antd';
import type { FormInstance } from 'antd/es/form';
import type { Material } from '../../apps/master-data/types/material';
import { fetchMaterialForUnitSelectCache } from '../material-unit-select';
import type { MaterialScenario } from '../../utils/materialScenarioUnit';
import { DocumentLineDualQuantity } from './DocumentLineDualQuantity';
import type { DocumentDualQuantityValue } from '../../utils/materialDualQuantity';

export type DocumentLineDualQuantityColumnOptions = {
  form: FormInstance;
  listName: string;
  rowIndex: number;
  quantityField: string;
  unitField: string;
  scenario?: MaterialScenario;
  quantityPrecision?: number;
  materialId?: number | string | null;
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
}) => {
  const [material, setMaterial] = React.useState<Material | null>(null);

  React.useEffect(() => {
    if (!materialId) {
      setMaterial(null);
      return;
    }
    let cancelled = false;
    fetchMaterialForUnitSelectCache(materialId).then((m) => {
      if (!cancelled) setMaterial(m ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [materialId]);

  return (
    <AntForm.Item noStyle shouldUpdate>
      {() => {
        const items = form.getFieldValue(listName) ?? [];
        const row = items[rowIndex] ?? {};
        const value: DocumentDualQuantityValue = {
          quantity: row[quantityField],
          material_unit: row[unitField],
          aux_quantity: row.aux_quantity,
          aux_unit: row.aux_unit,
          unit_conversion_rate: row.unit_conversion_rate,
        };
        return (
          <DocumentLineDualQuantity
            material={material}
            scenario={scenario}
            quantityField={quantityField as keyof DocumentDualQuantityValue}
            unitField={unitField as keyof DocumentDualQuantityValue}
            quantityPrecision={quantityPrecision}
            value={value}
            onChange={(next) => {
              const nextItems = [...items];
              nextItems[rowIndex] = {
                ...row,
                [quantityField]: next.quantity ?? row[quantityField],
                [unitField]: next.material_unit ?? row[unitField],
                aux_quantity: next.aux_quantity,
                aux_unit: next.aux_unit,
                unit_conversion_rate: next.unit_conversion_rate,
              };
              form.setFieldsValue({ [listName]: nextItems });
            }}
          />
        );
      }}
    </AntForm.Item>
  );
};
