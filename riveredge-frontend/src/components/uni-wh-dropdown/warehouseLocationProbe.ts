import { fetchStorageLocationsForWarehouse } from '../../apps/kuaizhizao/pages/warehouse-management/inbound/inboundPoReceiptEntryUtils';

const warehouseHasLocationsCache: Record<number, boolean> = {};

export function readWarehouseHasLocationsCache(warehouseId: number): boolean | undefined {
  const wid = Number(warehouseId);
  if (!Number.isFinite(wid) || wid <= 0) return undefined;
  return warehouseHasLocationsCache[wid];
}

/** 仓下是否存在可选库位；无库位时 false（整仓由后端 ensure）。 */
export async function probeWarehouseHasLocations(warehouseId: number): Promise<boolean> {
  const wid = Number(warehouseId);
  if (!Number.isFinite(wid) || wid <= 0) return true;
  const cached = warehouseHasLocationsCache[wid];
  if (cached !== undefined) return cached;
  const opts = await fetchStorageLocationsForWarehouse(wid);
  const hasLoc = opts.length > 0;
  warehouseHasLocationsCache[wid] = hasLoc;
  return hasLoc;
}

export function invalidateWarehouseHasLocationsCache(warehouseId?: number): void {
  if (warehouseId == null) {
    for (const key of Object.keys(warehouseHasLocationsCache)) {
      delete warehouseHasLocationsCache[Number(key)];
    }
    return;
  }
  const wid = Number(warehouseId);
  if (Number.isFinite(wid) && wid > 0) {
    delete warehouseHasLocationsCache[wid];
  }
}

/** 下拉「未分库位」哨兵：数字 0 或字符串 "0"。null / undefined / '' 不是未分库位。 */
export function isExplicitUnlocatedLocationId(locationId: unknown): boolean {
  if (locationId == null || locationId === '') return false;
  return Number(locationId) === 0;
}

/**
 * 有库位仓须已选库位；无库位仓返回 false（不必选手选）。
 * acceptUnlocatedSentinel：出库下拉「未分库位」的 location_id=0 算已选。入库不要打开。
 */
export async function lineLocationSelectionRequired(
  warehouseId: number,
  locationId?: number | null,
  locationCode?: string | null,
  acceptUnlocatedSentinel = false,
): Promise<boolean> {
  const wh = Number(warehouseId);
  if (!(wh > 0)) return true;
  const hasLoc = await probeWarehouseHasLocations(wh);
  if (!hasLoc) return false;
  if (acceptUnlocatedSentinel && isExplicitUnlocatedLocationId(locationId)) return false;
  const lid = Number(locationId);
  if (Number.isFinite(lid) && lid > 0) return false;
  return !String(locationCode || '').trim();
}

/** 与主数据 `find_first_storage_location_for_warehouse` 一致：取仓下最小 id 的可用库位。 */
export async function resolveFirstStorageLocationForWarehouse(
  warehouseId: number,
): Promise<{ id: number; code: string } | null> {
  const wid = Number(warehouseId);
  if (!(wid > 0)) return null;
  const opts = await fetchStorageLocationsForWarehouse(wid);
  if (!opts.length) return null;
  let best = opts[0];
  for (const o of opts) {
    if (o.value < best.value) best = o;
  }
  const code = String(best.code || '').trim();
  if (!code) return null;
  return { id: best.value, code };
}
