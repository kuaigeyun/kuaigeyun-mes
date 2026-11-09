import type { TFunction } from 'i18next';
import {
  lineLocationSelectionRequired,
  resolveFirstStorageLocationForWarehouse,
} from '../../../../../components/uni-wh-dropdown';
import {
  buildOutboundConfirmPayloadFromForm,
  type OutboundConfirmationPayload,
} from '../outbound/outboundItemTracking';
import type { OutboundIssueType } from '../outbound/outboundHubTypes';
import {
  isMaterialBatchEntryEnabled,
  isMaterialSerialEntryEnabled,
  type WarehouseTrackingFlags,
} from './warehouseTrackingFlags';
import type { ConfirmPreviewMaterialMeta } from '../inbound/inboundItemTracking';
import { isValidOutboundBatchAllocations } from '../outbound/outboundBatchAllocation';
import type { InventoryPickOption } from '../outbound/outboundConfirmInventoryOptions';

export function resolveOutboundConfirmLineQuantity(
  outboundType: OutboundIssueType,
  it: Record<string, unknown>,
): number {
  if (outboundType === 'purchase_return') {
    return Number(it.return_quantity ?? 0);
  }
  return Number(
    it.delivery_quantity ?? it.picked_quantity ?? it.outbound_quantity ?? it.borrow_quantity ?? 0,
  );
}

export function enrichOutboundDetailLinesWithHeaderWarehouse(
  detail: Record<string, unknown>,
): Record<string, unknown>[] {
  const headerWhId = Number(detail.warehouse_id ?? 0);
  const headerWhName = String(detail.warehouse_name ?? '');
  const lines = (Array.isArray(detail.items) ? detail.items : []) as Record<string, unknown>[];
  return lines.map((it) => ({
    ...it,
    warehouse_id: Number(it.warehouse_id ?? headerWhId),
    warehouse_name: String(it.warehouse_name ?? headerWhName),
  }));
}

/** 出库 Hub 列表确认：未存库位时按仓默认首库位，与后端 `_require_line_location` 对齐。 */
export async function hydrateOutboundDetailLinesDefaultLocation(
  lines: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
  const resolvedByWarehouse = new Map<number, { id: number; code: string } | null>();
  const out: Record<string, unknown>[] = [];
  for (const it of lines) {
    const whId = Number(it.warehouse_id ?? 0);
    const needLoc = await lineLocationSelectionRequired(whId, it.location_id, it.location_code);
    if (!needLoc) {
      out.push(it);
      continue;
    }
    if (!resolvedByWarehouse.has(whId)) {
      resolvedByWarehouse.set(whId, await resolveFirstStorageLocationForWarehouse(whId));
    }
    const resolved = resolvedByWarehouse.get(whId);
    if (!resolved) {
      out.push(it);
      continue;
    }
    out.push({
      ...it,
      location_id: resolved.id,
      location_code: resolved.code,
    });
  }
  return out;
}

export function formValuesFromOutboundDetailLines(lines: Record<string, unknown>[]): Record<string, unknown> {
  const vals: Record<string, unknown> = {};
  for (const it of lines) {
    const lineId = Number(it.id);
    if (!Number.isFinite(lineId) || lineId <= 0) continue;
    const whId = Number(it.warehouse_id);
    if (Number.isFinite(whId) && whId > 0) {
      vals[`warehouse_${lineId}`] = whId;
    }
    const whName = String(it.warehouse_name ?? '').trim();
    if (whName) vals[`warehouse_name_${lineId}`] = whName;
    const locId = it.location_id;
    if (locId != null && locId !== '') vals[`location_${lineId}`] = locId;
    const locCode = String(it.location_code ?? '').trim();
    if (locCode) vals[`location_code_${lineId}`] = locCode;
    const batch = String(it.batch_number ?? '').trim();
    if (batch) vals[`batch_${lineId}`] = batch;
    const allocs = it.batch_allocations;
    if (Array.isArray(allocs) && allocs.length) {
      vals[`batch_alloc_${lineId}`] = allocs;
    }
    if (Array.isArray(it.serial_numbers)) {
      vals[`serial_${lineId}`] = it.serial_numbers;
    }
  }
  return vals;
}

export function buildOutboundConfirmPayloadFromDetail(
  outboundType: OutboundIssueType,
  detail: Record<string, unknown>,
  header?: {
    delivery_time?: string;
    deliverer_id?: number;
    deliverer_name?: string;
    picker_id?: number;
    picker_name?: string;
  },
): OutboundConfirmationPayload {
  const lines = enrichOutboundDetailLinesWithHeaderWarehouse(detail);
  const whId = Number(detail.warehouse_id ?? 0);
  const whName = String(detail.warehouse_name ?? '').trim();
  const formValues = formValuesFromOutboundDetailLines(lines);
  return buildOutboundConfirmPayloadFromForm(
    outboundType,
    lines,
    formValues,
    whId > 0 ? whId : undefined,
    whName || undefined,
    header,
  );
}

export async function validateOutboundDetailBeforeConfirm(
  t: TFunction,
  outboundType: OutboundIssueType,
  lines: Record<string, unknown>[],
  materialMeta: Record<number, ConfirmPreviewMaterialMeta>,
  trackingFlags: WarehouseTrackingFlags,
  batchOptionsByKey: Record<string, InventoryPickOption[]>,
  lineBatchKey: (materialId: number, warehouseId: number) => string,
  headerWarehouseId?: number,
): Promise<void> {
  if (outboundType === 'purchase_return') {
    const headerWh = Number(headerWarehouseId ?? 0);
    if (!(headerWh > 0)) {
      throw new Error(t('app.kuaizhizao.purchaseReturn.pull.selectWarehouse'));
    }
  }
  for (const it of lines) {
    const mid = Number(it.material_id);
    const rowId = Number(it.id);
    const meta = materialMeta[rowId] ?? materialMeta[mid];
    const qty = resolveOutboundConfirmLineQuantity(outboundType, it);
    if (!(qty > 0)) continue;
    const whId = Number(it.warehouse_id ?? headerWarehouseId ?? 0);
    if (!(whId > 0)) {
      throw new Error(
        t('app.kuaizhizao.warehouseOutbound.msg.selectLineWarehouse', {
          material: String(it.material_code ?? it.material_name ?? mid),
        }),
      );
    }
    const needLoc = await lineLocationSelectionRequired(whId, it.location_id, it.location_code);
    if (needLoc) {
      throw new Error(
        t('app.kuaizhizao.warehouseOutbound.msg.selectLocationForMaterial', {
          material: String(it.material_code ?? it.material_name ?? mid),
        }),
      );
    }
    if (isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) {
      const key = lineBatchKey(mid, whId);
      const opts = batchOptionsByKey[key] ?? [];
      const allocs = Array.isArray(it.batch_allocations)
        ? (it.batch_allocations as Array<{ batchNo?: string; batch_number?: string; quantity?: number }>)
        : [];
      const normalized = allocs.map((a) => ({
        batchNo: String(a.batchNo ?? a.batch_number ?? '').trim(),
        quantity: Number(a.quantity ?? 0),
      }));
      const batchStr = String(it.batch_number ?? '').trim();
      if (normalized.length) {
        if (!isValidOutboundBatchAllocations(normalized, opts, qty)) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchAllocationRequired', {
              material: String(it.material_code ?? it.material_name ?? ''),
              qty,
              batches: opts.map((o) => o.value).join('、') || '—',
            }),
          );
        }
      } else if (!batchStr) {
        throw new Error(
          t('app.kuaizhizao.warehouseOutbound.confirm.batchAllocationRequired', {
            material: String(it.material_code ?? it.material_name ?? ''),
            qty,
            batches: opts.map((o) => o.value).join('、') || '—',
          }),
        );
      }
    }
    if (isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged)) {
      const serials = Array.isArray(it.serial_numbers) ? it.serial_numbers : [];
      const expected = Math.floor(qty);
      if (serials.length !== expected) {
        throw new Error(
          t('app.kuaizhizao.warehouseOutbound.entry.serialCountMismatch', {
            material: String(it.material_code ?? it.material_name ?? ''),
            required: expected,
            actual: serials.length,
          }),
        );
      }
    }
  }
}
