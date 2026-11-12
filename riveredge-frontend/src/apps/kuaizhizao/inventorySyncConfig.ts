import type { TFunction } from 'i18next';
import type { SyncFromSourceConfig } from '../../components/sync-from-source-modal/types';
import { getInventorySyncBinding, syncInventoryFromSource } from './services/inventory';

export const INVENTORY_SYNC_TARGET_FIELDS: import('../../components/sync-from-source-modal/types').SyncTargetField[] = [
  { value: 'material_code', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.materialCode', required: true },
  { value: 'quantity', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.quantity', required: true },
  { value: 'base_quantity', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.baseQuantity' },
  { value: 'aux_quantity', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.auxQuantity' },
  { value: 'aux_unit', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.auxUnit' },
  { value: 'warehouse_code', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.warehouseCode' },
  { value: 'warehouse_name', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.warehouseName' },
  { value: 'location_code', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.locationCode' },
  { value: 'location_name', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.locationName' },
  { value: 'batch_no', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.batchNo' },
  { value: 'material_name', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.materialName' },
  { value: 'unit', labelKey: 'app.kuaizhizao.warehouseInventory.syncField.unit' },
];

/** 苍穹 warehouse 是对方内码，不是本系统仓库主键；即时库存按编码/名称解析即可。 */
export const INVENTORY_SYNC_AVAILABLE_TARGET_FIELDS: import('../../components/sync-from-source-modal/types').SyncTargetField[] =
  [];

const COSMIC_WAREHOUSE_SOURCE_KEYS = new Set(['warehouse', 'warehouse.number', 'warehouse.name']);

export function sanitizeInventorySyncMapping(
  targetToSource: Record<string, string>,
): Record<string, string> {
  const next = { ...targetToSource };
  const warehouseIdSource = String(next.warehouse_id || '').trim();
  if (warehouseIdSource && COSMIC_WAREHOUSE_SOURCE_KEYS.has(warehouseIdSource)) {
    delete next.warehouse_id;
  }
  return next;
}

export const INVENTORY_SYNC_REQUIRED_TARGETS = ['material_code', 'quantity'];

export function validateInventorySyncMapping(
  targetToSource: Record<string, string>,
  t: TFunction,
): string | null {
  for (const required of INVENTORY_SYNC_REQUIRED_TARGETS) {
    if (!targetToSource[required]) {
      const field = INVENTORY_SYNC_TARGET_FIELDS.find((item) => item.value === required);
      return t('components.syncFromSource.mappingRequired', {
        field: field?.labelKey ? t(field.labelKey) : required,
      });
    }
  }
  if (
    !targetToSource.warehouse_code &&
    !targetToSource.warehouse_name &&
    !targetToSource.warehouse_id
  ) {
    return t('app.kuaizhizao.warehouseInventory.syncWarehouseRequired');
  }
  // 苍穹同行常按仓位+库存类型拆行；缺仓位映射会把多行压成默认同键，后写 0 冲掉赠品等数量。
  if (!targetToSource.location_code && !targetToSource.location_name) {
    return t('app.kuaizhizao.warehouseInventory.syncLocationRequired');
  }
  return null;
}

export function createInventorySyncConfig(): SyncFromSourceConfig {
  return {
    titleKey: 'app.kuaizhizao.warehouseInventory.syncFromSource',
    hintKey: 'app.kuaizhizao.warehouseInventory.syncHint',
    apiRealtimeHintKey: 'app.kuaizhizao.warehouseInventory.syncApiHint',
    datasetBatchHintKey: 'app.kuaizhizao.warehouseInventory.syncDatasetHint',
    mainStepTitleKey: 'app.kuaizhizao.warehouseInventory.syncStep.inventory',
    targetFields: INVENTORY_SYNC_TARGET_FIELDS,
    availableTargetFields: INVENTORY_SYNC_AVAILABLE_TARGET_FIELDS,
    requiredTargets: INVENTORY_SYNC_REQUIRED_TARGETS,
    validateMapping: validateInventorySyncMapping,
    sanitizeMapping: sanitizeInventorySyncMapping,
    getBinding: getInventorySyncBinding,
    syncFromSource: syncInventoryFromSource,
    completeSuccessKey: 'app.kuaizhizao.warehouseInventory.syncComplete',
    completePartialKey: 'app.kuaizhizao.warehouseInventory.syncPartial',
    failedKey: 'app.kuaizhizao.warehouseInventory.syncFailed',
    historySourceType: 'material_batch',
    preferredApiCodeSuffixes: ['query_inventory_detail', 'query_inventory_balance'],
    previewPreferredSourceKeys: [
      'material.number',
      'material_number',
      'avbqty',
      'qty',
      'baseqty',
      'avbqty2nd',
      'qty2nd',
      'unit2nd.number',
      'unit2nd.name',
      'secqty',
      'secunit_number',
      'warehouse.number',
      'location.number',
      'location.name',
      'lotnum',
    ],
    targetAliases: {
      material_code: ['material.number', 'material_number', 'material.number', 'number'],
      quantity: ['avbqty', 'qty', 'quantity'],
      base_quantity: ['baseqty', 'avbbaseqty', 'FBaseQty', 'base_qty', 'base_quantity'],
      aux_quantity: [
        'avbqty2nd',
        'qty2nd',
        'secqty',
        'sec_qty',
        'secQty',
        'auxqty',
        'FSecQty',
        'FExtAuxUnitQty',
      ],
      aux_unit: [
        'unit2nd.number',
        'unit2nd.name',
        'unit2nd',
        'secunit_number',
        'secunit.number',
        'secunit_name',
        'secunit.name',
        'secunit',
        'auxunit_number',
      ],
      warehouse_code: ['warehouse.number', 'warehouse_number', 'stock.number'],
      warehouse_name: ['warehouse.name', 'warehouse_name', 'stock.name'],
      batch_no: ['lotnum', 'lot_number', 'lot.number', 'batch_no'],
      location_code: ['location.number', 'location_number', 'loc.number'],
      location_name: ['location.name', 'location_name'],
      unit: ['unit.number', 'unit_number', 'unit.name', 'inventoryunit_number'],
    },
  };
}
