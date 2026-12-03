/**
 * 出库 Hub 编辑弹窗（生产领料 / 销售出库）。
 * 列表「编辑」与详情抽屉内「编辑」均打开本 Modal，详情抽屉保持只读。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App, DatePicker, Form, Input, InputNumber, Row, Col, Select, Table, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useTranslation } from 'react-i18next';
import { FormModalTemplate, MODAL_CONFIG, WAREHOUSE_FORM_DETAIL_TABLE_FRAME_STYLES } from '../../../../../components/layout-templates';
import { getPopupContainerInModal } from '../../../../../utils/modalEventIsolation';
import { coerceFormDate, toApiBusinessDocumentDateTime, toApiDateString } from '../../../../../utils/formDate';
import { todaySiteDateString } from '../../../../../utils/format';
import { warehouseApi } from '../../../services/production';
import { warehouseApi as warehouseExecutionApi } from '../../../services/warehouse-execution';
import { warehouseApi as masterWarehouseApi } from '../../../../master-data/services/warehouse';
import {
  mapWarehouseSelectOptions,
  OutboundEntryOperatorField,
  OutboundEntryPickDepartmentField,
  type WarehouseSelectOption,
  useOutboundOperatorSelect,
  useOutboundPickDepartmentSelect,
} from './outboundEntryShared';
import { fetchStorageLocationsForWarehouse } from '../inbound/inboundPoReceiptEntryUtils';
import {
  UniWhDropdown,
  lineLocationSelectionRequired,
  probeWarehouseHasLocations,
} from '../../../../../components/uni-wh-dropdown';

const OUTBOUND_HOST_RESOURCE = 'kuaizhizao:outbound';
import OutboundSerialPickerField from './OutboundSerialPickerField';
import {
  filterWarehouseTrackingColumns,
  isMaterialBatchEntryEnabled,
  isMaterialSerialEntryEnabled,
  useWarehouseTrackingFlags,
} from '../shared/warehouseTrackingFlags';
import {
  loadConfirmPreviewMaterialMeta,
  type ConfirmPreviewMaterialMeta,
} from './outboundItemTracking';
import {
  loadBatchOptionsByMaterialId,
  loadInStockSerialOptions,
  intersectSerialNumbersWithInStock,
  type InventoryPickOption,
} from './outboundConfirmInventoryOptions';
import OutboundBatchAllocationField from './OutboundBatchAllocationField';
import {
  coerceBatchAllocationsDraft,
  isValidOutboundBatchAllocations,
  type OutboundBatchAllocation,
} from './outboundBatchAllocation';
import { formatQuantity } from '../../../../../utils/format';
import { useNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import {
  appendWarehouseLineAmountColumns,
  KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE,
} from '../shared/warehouseAmountDisplay';
import {
  getOutboundIssueTypeLabel,
  isOutboundEditable,
  outboundDocumentCode,
  outboundUpdateCapabilityReasonMessage,
  type OutboundHubOrder,
  type OutboundIssueType,
} from './outboundHubTypes';

type OutboundLineItem = {
  id?: number;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_unit?: string;
  required_quantity?: number;
  picked_quantity?: number;
  delivery_quantity?: number;
  outbound_quantity?: number;
  borrow_quantity?: number;
  unit_price?: number;
  warehouse_id?: number;
  warehouse_name?: string;
  location_id?: number;
  location_code?: string;
  batch_number?: string;
  serial_numbers?: unknown;
};

type OutboundEditDetail = OutboundHubOrder & {
  items?: OutboundLineItem[];
};

function parseOutboundLineSerialNumbers(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x).trim()).filter(Boolean);
      }
    } catch {
      /* ignore */
    }
  }
  return [];
}

export type OutboundHubEditModalProps = {
  open: boolean;
  record: { id?: number; outbound_type?: OutboundIssueType | string } | null;
  onClose: () => void;
  onSuccess?: () => void;
  /** UniTab 编辑页：只渲染表单体，保存由页头触发 */
  embedded?: boolean;
  onSubmittingChange?: (loading: boolean) => void;
  bindPrimarySubmit?: (fn: (() => void) | null) => void;
};

export const OutboundHubEditModal: React.FC<OutboundHubEditModalProps> = ({
  open,
  record,
  onClose,
  onSuccess,
  embedded = false,
  onSubmittingChange,
  bindPrimarySubmit,
}) => {
  const { t } = useTranslation();
  const trackingFlags = useWarehouseTrackingFlags();
  const quantityDecimals = useNumericPrecisionPlaces('quantity');
  const priceDecimals = useNumericPrecisionPlaces('price');
  const { message: messageApi } = App.useApp();
  const operatorHook = useOutboundOperatorSelect();
  const modalActive = embedded ? Boolean(record?.id) : open;
  const pickDepartmentHook = useOutboundPickDepartmentSelect(modalActive);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<OutboundEditDetail | null>(null);

  const [editablePickingQuantities, setEditablePickingQuantities] = useState<Record<number, number>>({});
  const [editablePickingWarehouses, setEditablePickingWarehouses] = useState<
    Record<number, { id: number; name: string }>
  >({});
  const [editablePickingBatchAllocs, setEditablePickingBatchAllocs] = useState<
    Record<number, OutboundBatchAllocation[]>
  >({});
  const [editablePickingNotes, setEditablePickingNotes] = useState('');
  const [editablePickingTime, setEditablePickingTime] = useState<Dayjs | null>(null);

  const [editableDeliveryQuantities, setEditableDeliveryQuantities] = useState<Record<number, number>>({});
  const [editableDeliveryWarehouses, setEditableDeliveryWarehouses] = useState<
    Record<number, { id: number; name: string }>
  >({});
  const [editableDeliveryLocations, setEditableDeliveryLocations] = useState<
    Record<number, { id?: number; code?: string }>
  >({});
  const [editableDeliveryBatchAllocs, setEditableDeliveryBatchAllocs] = useState<
    Record<number, OutboundBatchAllocation[]>
  >({});
  const [editableDeliverySerials, setEditableDeliverySerials] = useState<Record<number, string[]>>({});
  /** 其他出库选填单价（不自动带价） */
  const [editableOtherOutboundUnitPrices, setEditableOtherOutboundUnitPrices] = useState<
    Record<number, number | undefined>
  >({});
  const [editableDeliveryNotes, setEditableDeliveryNotes] = useState('');
  const [editableDeliveryTime, setEditableDeliveryTime] = useState<Dayjs | null>(null);
  const [editablePickDate, setEditablePickDate] = useState<Dayjs | null>(null);

  const [deliveryWarehouseOptions, setDeliveryWarehouseOptions] = useState<WarehouseSelectOption[]>([]);
  const [whHasLoc, setWhHasLoc] = useState<Record<number, boolean>>({});
  const [locOptionsByWarehouse, setLocOptionsByWarehouse] = useState<
    Record<number, { value: number; label: string; code: string }[]>
  >({});
  const [deliveryMaterialMeta, setDeliveryMaterialMeta] = useState<Record<number, ConfirmPreviewMaterialMeta>>({});
  const [deliverySerialOptionsByLineId, setDeliverySerialOptionsByLineId] = useState<
    Record<number, { label: string; value: string }[]>
  >({});
  const [deliverySerialOptionsLoadingByLineId, setDeliverySerialOptionsLoadingByLineId] = useState<
    Record<number, boolean>
  >({});
  const deliverySerialOptionsLoadingRef = useRef<Record<number, boolean>>({});
  const [deliveryBatchOptionsByLineId, setDeliveryBatchOptionsByLineId] = useState<
    Record<number, InventoryPickOption[]>
  >({});
  const [pickingBatchOptionsByLineId, setPickingBatchOptionsByLineId] = useState<
    Record<number, InventoryPickOption[]>
  >({});
  const [batchOptionsLoading, setBatchOptionsLoading] = useState(false);

  const outboundType = record?.outbound_type;
  const isPicking = outboundType === 'production_picking';
  const isDelivery = outboundType === 'sales_delivery';
  const isOtherOutbound = outboundType === 'other_outbound';
  const isMaterialBorrow = outboundType === 'material_borrow';
  const isDeliveryLike = isDelivery || isOtherOutbound || isMaterialBorrow;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const loadKey =
    modalActive && record?.id && (isPicking || isDeliveryLike)
      ? `${outboundType}:${record.id}`
      : null;

  const resetState = useCallback(() => {
    setDetail(null);
    setEditablePickingQuantities({});
    setEditablePickingWarehouses({});
    setEditablePickingBatchAllocs({});
    setEditablePickingNotes('');
    setEditablePickingTime(null);
    setEditableDeliveryQuantities({});
    setEditableDeliveryWarehouses({});
    setEditableDeliveryLocations({});
    setEditableDeliveryBatchAllocs({});
    setEditableDeliverySerials({});
    setEditableOtherOutboundUnitPrices({});
    setEditableDeliveryNotes('');
    setEditableDeliveryTime(null);
    setEditablePickDate(null);
    setDeliveryWarehouseOptions([]);
    setLocOptionsByWarehouse({});
    setDeliveryMaterialMeta({});
    setDeliverySerialOptionsByLineId({});
    setDeliverySerialOptionsLoadingByLineId({});
    deliverySerialOptionsLoadingRef.current = {};
    setDeliveryBatchOptionsByLineId({});
    setPickingBatchOptionsByLineId({});
    setBatchOptionsLoading(false);
  }, []);

  const batchOptionLabel = useCallback(
    (batch: string, qty: number, warehouseName?: string) =>
      warehouseName
        ? t('app.kuaizhizao.warehouseOutbound.confirm.batchAvailableWithWh', {
            batch,
            qty,
            warehouse: warehouseName,
          })
        : t('app.kuaizhizao.warehouseOutbound.confirm.batchAvailable', { batch, qty }),
    [t],
  );

  const loadPickingBatchOptions = useCallback(
    async (
      detailData: OutboundEditDetail,
      meta: Record<number, ConfirmPreviewMaterialMeta>,
      warehouses: Record<number, { id: number; name: string }>,
    ) => {
      const items = detailData.items || [];
      const lineIds = items
        .filter((it) => {
          const rid = Number(it.id);
          return (
            Number.isFinite(rid) &&
            rid > 0 &&
            isMaterialBatchEntryEnabled(trackingFlags, meta[rid]?.batchManaged)
          );
        })
        .map((it) => Number(it.id));
      if (!lineIds.length) {
        setPickingBatchOptionsByLineId({});
        setBatchOptionsLoading(false);
        return;
      }
      setBatchOptionsLoading(true);
      try {
        const next: Record<number, InventoryPickOption[]> = {};
        await Promise.all(
          items.map(async (it) => {
            const rid = Number(it.id);
            const mid = Number(it.material_id);
            if (!Number.isFinite(rid) || rid <= 0 || !Number.isFinite(mid) || mid <= 0) return;
            if (!isMaterialBatchEntryEnabled(trackingFlags, meta[rid]?.batchManaged)) return;
            const wh = warehouses[rid];
            const whFilter = Number(wh?.id ?? it.warehouse_id ?? 0);
            const batchByMid = await loadBatchOptionsByMaterialId(
              [mid],
              whFilter > 0 ? whFilter : undefined,
              batchOptionLabel,
            );
            next[rid] = batchByMid[mid] ?? [];
          }),
        );
        setPickingBatchOptionsByLineId(next);
      } finally {
        setBatchOptionsLoading(false);
      }
    },
    [batchOptionLabel, trackingFlags],
  );

  const loadDeliveryBatchOptions = useCallback(
    async (
      detailData: OutboundEditDetail,
      meta: Record<number, ConfirmPreviewMaterialMeta>,
      warehouses: Record<number, { id: number; name: string }>,
    ) => {
      const items = detailData.items || [];
      const lineIds = items
        .filter((it) => {
          const rid = Number(it.id);
          return (
            Number.isFinite(rid) &&
            rid > 0 &&
            isMaterialBatchEntryEnabled(trackingFlags, meta[rid]?.batchManaged)
          );
        })
        .map((it) => Number(it.id));
      if (!lineIds.length) {
        setDeliveryBatchOptionsByLineId({});
        setBatchOptionsLoading(false);
        return;
      }
      setBatchOptionsLoading(true);
      try {
        const next: Record<number, InventoryPickOption[]> = {};
        await Promise.all(
          items.map(async (it) => {
            const rid = Number(it.id);
            const mid = Number(it.material_id);
            if (!Number.isFinite(rid) || rid <= 0 || !Number.isFinite(mid) || mid <= 0) return;
            if (!isMaterialBatchEntryEnabled(trackingFlags, meta[rid]?.batchManaged)) return;
            const wh = warehouses[rid];
            const whFilter = Number(wh?.id ?? it.warehouse_id ?? detailData.warehouse_id ?? 0);
            const batchByMid = await loadBatchOptionsByMaterialId(
              [mid],
              whFilter > 0 ? whFilter : undefined,
              batchOptionLabel,
            );
            next[rid] = batchByMid[mid] ?? [];
          }),
        );
        setDeliveryBatchOptionsByLineId(next);
      } finally {
        setBatchOptionsLoading(false);
      }
    },
    [batchOptionLabel, trackingFlags],
  );

  const initPickingEditState = useCallback((detailData: OutboundEditDetail) => {
    const quantities: Record<number, number> = {};
    const warehouses: Record<number, { id: number; name: string }> = {};
    const batchAllocs: Record<number, OutboundBatchAllocation[]> = {};
    (detailData.items || []).forEach((it) => {
      if (it?.id == null) return;
      const rid = Number(it.id);
      const qty = Number(it.required_quantity ?? 0);
      quantities[rid] = qty;
      warehouses[rid] = {
        id: Number(it.warehouse_id ?? 0),
        name: String(it.warehouse_name ?? ''),
      };
      const coerced = coerceBatchAllocationsDraft(it.batch_number, qty);
      if (coerced?.length) batchAllocs[rid] = coerced;
    });
    setEditablePickingQuantities(quantities);
    setEditablePickingWarehouses(warehouses);
    setEditablePickingBatchAllocs(batchAllocs);
    setEditablePickingNotes(String(detailData.notes ?? ''));
  }, []);

  const initDeliveryEditState = useCallback((detailData: OutboundEditDetail) => {
    const quantities: Record<number, number> = {};
    const warehouses: Record<number, { id: number; name: string }> = {};
    const locations: Record<number, { id?: number; code?: string }> = {};
    const batchAllocs: Record<number, OutboundBatchAllocation[]> = {};
    const serials: Record<number, string[]> = {};
    const unitPrices: Record<number, number | undefined> = {};
    const headerWhId = Number(detailData.warehouse_id ?? 0);
    const headerWhName = String(detailData.warehouse_name ?? '');
    (detailData.items || []).forEach((it) => {
      if (it?.id == null) return;
      const rid = Number(it.id);
      const qty = Number(it.delivery_quantity ?? it.outbound_quantity ?? it.borrow_quantity ?? 0);
      quantities[rid] = qty;
      const lineWhId = Number(it.warehouse_id ?? 0);
      warehouses[rid] = {
        id: lineWhId > 0 ? lineWhId : headerWhId,
        name: String(it.warehouse_name ?? '').trim() || (lineWhId > 0 ? '' : headerWhName),
      };
      const locId = Number(it.location_id ?? 0);
      locations[rid] = {
        id: it.location_id != null && Number.isFinite(locId) ? locId : undefined,
        code: String(it.location_code ?? '').trim() || undefined,
      };
      const coerced = coerceBatchAllocationsDraft(it.batch_number, qty);
      if (coerced?.length) batchAllocs[rid] = coerced;
      serials[rid] = parseOutboundLineSerialNumbers(it.serial_numbers);
      const rawPrice = Number(it.unit_price);
      unitPrices[rid] = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : undefined;
    });
    setEditableDeliveryQuantities(quantities);
    setEditableDeliveryWarehouses(warehouses);
    setEditableDeliveryLocations(locations);
    setEditableDeliveryBatchAllocs(batchAllocs);
    setEditableDeliverySerials(serials);
    setEditableOtherOutboundUnitPrices(unitPrices);
    setEditableDeliveryNotes(String(detailData.notes ?? ''));
  }, []);

  const mapLinesForMaterialMeta = useCallback(
    (items: OutboundLineItem[]) =>
      items.map((it) => ({
        id: it.id,
        material_id: it.material_id,
        material_code: it.material_code,
        serial_numbers: it.serial_numbers as string[] | null | undefined,
      })),
    [],
  );

  const loadDeliveryEditMaterialMeta = useCallback(
    async (detailData: OutboundEditDetail) => {
      const items = detailData.items || [];
      if (!items.length) {
        setDeliveryMaterialMeta({});
        return {};
      }
      const meta = await loadConfirmPreviewMaterialMeta(mapLinesForMaterialMeta(items));
      setDeliveryMaterialMeta(meta);
      return meta;
    },
    [mapLinesForMaterialMeta],
  );

  const ensureDeliverySerialOptions = useCallback(
    async (lineId: number) => {
      if (lineId <= 0 || deliverySerialOptionsLoadingRef.current[lineId]) return;
      if (deliverySerialOptionsByLineId[lineId]?.length) return;

      const meta = deliveryMaterialMeta[lineId];
      if (!meta?.serialManaged || !meta.materialUuid) return;

      deliverySerialOptionsLoadingRef.current[lineId] = true;
      setDeliverySerialOptionsLoadingByLineId((prev) => ({ ...prev, [lineId]: true }));
      try {
        const opts = await loadInStockSerialOptions(meta.materialUuid);
        setDeliverySerialOptionsByLineId((prev) => ({ ...prev, [lineId]: opts }));
        const selected = editableDeliverySerials[lineId] ?? [];
        const trimmed = intersectSerialNumbersWithInStock(selected, opts);
        if (trimmed.length !== selected.length) {
          setEditableDeliverySerials((prev) => ({
            ...prev,
            [lineId]: trimmed,
          }));
        }
      } catch {
        setDeliverySerialOptionsByLineId((prev) => ({ ...prev, [lineId]: [] }));
      } finally {
        deliverySerialOptionsLoadingRef.current[lineId] = false;
        setDeliverySerialOptionsLoadingByLineId((prev) => ({ ...prev, [lineId]: false }));
      }
    },
    [deliveryMaterialMeta, deliverySerialOptionsByLineId, editableDeliverySerials],
  );

  useEffect(() => {
    if (!embedded && !open) {
      resetState();
      setLoading(false);
    }
  }, [embedded, open, resetState]);

  useEffect(() => {
    if (!loadKey) return;

    const sep = loadKey.indexOf(':');
    const type = loadKey.slice(0, sep);
    const recordId = loadKey.slice(sep + 1);
    const picking = type === 'production_picking';
    const delivery = type === 'sales_delivery';
    const otherOutbound = type === 'other_outbound';
    const materialBorrow = type === 'material_borrow';
    const deliveryLike = delivery || otherOutbound || materialBorrow;

    let cancelled = false;
    setLoading(true);
    setDetail(null);

    void (async () => {
      try {
        let detailData: OutboundEditDetail;
        if (picking) {
          detailData = (await warehouseApi.productionPicking.get(recordId)) as OutboundEditDetail;
        } else if (delivery) {
          detailData = (await warehouseApi.salesDelivery.get(recordId)) as OutboundEditDetail;
        } else if (otherOutbound) {
          detailData = (await warehouseExecutionApi.otherOutbound.get(recordId)) as OutboundEditDetail;
        } else if (materialBorrow) {
          detailData = (await warehouseExecutionApi.materialBorrow.get(recordId)) as OutboundEditDetail;
        } else {
          return;
        }
        const normalizedItems = (detailData.items || []).map((it) => ({
          ...it,
          delivery_quantity: Number(
            it.delivery_quantity ?? it.outbound_quantity ?? it.borrow_quantity ?? 0,
          ),
        }));
        const merged = {
          ...detailData,
          outbound_type: type,
          items: normalizedItems,
        } as OutboundEditDetail;
        if (cancelled) return;
        if (!isOutboundEditable(merged)) {
          messageApi.warning(
            outboundUpdateCapabilityReasonMessage(merged, t) ||
              t('app.kuaizhizao.warehouseOutbound.msg.pickingEditFailed'),
          );
          onCloseRef.current();
          return;
        }
        setDetail(merged);
        if (cancelled) return;
        if (picking) {
          initPickingEditState(merged);
          const rawPickingDate = merged.picking_time;
          if (rawPickingDate != null) {
            const parsed = dayjs(String(rawPickingDate));
            setEditablePickingTime(parsed.isValid() ? parsed.startOf('day') : null);
          } else {
            setEditablePickingTime(null);
          }
          const rawPickerId = merged.picker_id;
          operatorHook.restoreReceiver({
            id: rawPickerId != null && Number(rawPickerId) > 0 ? Number(rawPickerId) : undefined,
            name: String(merged.picker_name ?? '').trim() || undefined,
          });
          pickDepartmentHook.restoreFromDetail(merged);
          const meta = await loadConfirmPreviewMaterialMeta(mapLinesForMaterialMeta(merged.items || []));
          if (cancelled) return;
          setDeliveryMaterialMeta(meta);
        } else if (deliveryLike) {
          initDeliveryEditState(merged);
          if (otherOutbound) {
            const parsedPickDate = coerceFormDate(
              (merged as { pick_date?: unknown }).pick_date,
            );
            setEditablePickDate(parsedPickDate ? parsedPickDate.startOf('day') : null);
          }
          const rawDeliveryDate =
            merged.delivery_time ?? merged.delivery_date ?? merged.borrow_time;
          const parsedDeliveryDate = coerceFormDate(rawDeliveryDate);
          setEditableDeliveryTime(
            (parsedDeliveryDate ?? coerceFormDate(todaySiteDateString()))!.startOf('day'),
          );
          const rawDelivererId = merged.deliverer_id ?? merged.borrower_id;
          operatorHook.restoreReceiver({
            id:
              rawDelivererId != null && Number(rawDelivererId) > 0 ? Number(rawDelivererId) : undefined,
            name: String(merged.deliverer_name ?? merged.borrower_name ?? '').trim() || undefined,
          });
          const whRes = await masterWarehouseApi.list({ is_active: true, limit: 500 });
          if (cancelled) return;
          setDeliveryWarehouseOptions(mapWarehouseSelectOptions(whRes));
          await loadDeliveryEditMaterialMeta(merged);
          if (cancelled) return;
        }
      } catch (e: unknown) {
        if (cancelled) return;
        const err = e as { message?: string };
        messageApi.error(err?.message || t('app.kuaizhizao.warehouseOutbound.msg.loadDetailFailed'));
        onCloseRef.current();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // 勿依赖 restoreReceiver：用户对象引用抖动会整单重灌，冲掉已改的出库人/领料人
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open-bound by loadKey
  }, [
    loadKey,
    initPickingEditState,
    initDeliveryEditState,
    loadDeliveryEditMaterialMeta,
    mapLinesForMaterialMeta,
    messageApi,
    t,
  ]);

  useEffect(() => {
    if (!open || loading || !isDeliveryLike || !detail?.items?.length) return;
    if (!Object.keys(deliveryMaterialMeta).length) return;

    let cancelled = false;
    void (async () => {
      await loadDeliveryBatchOptions(detail, deliveryMaterialMeta, editableDeliveryWarehouses);
      if (cancelled) return;
      const whIds = [
        ...new Set(
          Object.values(editableDeliveryWarehouses)
            .map((w) => Number(w?.id ?? 0))
            .filter((id) => id > 0),
        ),
      ];
      await Promise.all(
        whIds.map(async (whId) => {
          const [opts, hasLoc] = await Promise.all([
            fetchStorageLocationsForWarehouse(whId),
            probeWarehouseHasLocations(whId),
          ]);
          if (cancelled) return;
          setLocOptionsByWarehouse((prev) =>
            prev[whId]?.length ? prev : { ...prev, [whId]: opts },
          );
          setWhHasLoc((prev) => ({ ...prev, [whId]: hasLoc }));
        }),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    loading,
    isDeliveryLike,
    detail,
    deliveryMaterialMeta,
    editableDeliveryWarehouses,
    loadDeliveryBatchOptions,
  ]);

  useEffect(() => {
    if (!open || loading || !isPicking || !detail?.items?.length) return;
    if (!Object.keys(deliveryMaterialMeta).length) return;

    let cancelled = false;
    void (async () => {
      await loadPickingBatchOptions(detail, deliveryMaterialMeta, editablePickingWarehouses);
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    loading,
    isPicking,
    detail,
    deliveryMaterialMeta,
    editablePickingWarehouses,
    loadPickingBatchOptions,
  ]);

  // 销售出库编辑：仓下仅 1 个库位时自动带入（与 UniWhLocationDropdown 契约一致）
  useEffect(() => {
    if (!open || !isDeliveryLike) return;
    setEditableDeliveryLocations((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [ridStr, wh] of Object.entries(editableDeliveryWarehouses)) {
        const rid = Number(ridStr);
        const whId = Number(wh?.id ?? 0);
        if (!(rid > 0) || !(whId > 0)) continue;
        if (whHasLoc[whId] === false) continue;
        const opts = locOptionsByWarehouse[whId];
        if (!opts || opts.length !== 1) continue;
        const existing = Number(next[rid]?.id ?? 0);
        if (existing > 0) continue;
        const only = opts[0];
        const locId = Number(only?.value ?? 0);
        if (!(locId > 0)) continue;
        next[rid] = {
          id: locId,
          code: String(only.code ?? '').trim() || undefined,
        };
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [
    open,
    isDeliveryLike,
    editableDeliveryWarehouses,
    locOptionsByWarehouse,
    whHasLoc,
  ]);

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleSavePicking = async () => {
    if (!detail?.id) return;
    const items = detail.items || [];
    if (!items.length) {
      messageApi.warning(t('app.kuaizhizao.warehouseOutbound.msg.noEditableLines'));
      return;
    }
    if (!operatorHook.receiverId) {
      messageApi.error(t('app.kuaizhizao.warehouseOutbound.msg.requesterRequired'));
      return;
    }
    const pickDept = pickDepartmentHook.toPayload();
    if (!pickDept.pick_department_id && !pickDept.pick_department_code) {
      messageApi.error(t('app.kuaizhizao.warehouseOutbound.msg.pickDepartmentRequired'));
      return;
    }
    const mappedItems = items
      .filter((it) => it.id != null)
      .map((it) => {
        const rid = Number(it.id);
        const qty = Number(editablePickingQuantities[rid] ?? it.required_quantity ?? 0);
        if (!(qty > 0)) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.msg.requiredQtyMustBePositive', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
        const wh = editablePickingWarehouses[rid];
        const warehouseId = Number(wh?.id ?? it.warehouse_id ?? 0);
        if (!(warehouseId > 0)) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.msg.selectLineWarehouse', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
        const allocs = editablePickingBatchAllocs[rid] ?? [];
        const payload: {
          id: number;
          required_quantity: number;
          warehouse_id: number;
          warehouse_name: string;
          batch_number?: string;
          batch_allocations?: { batch_number: string; quantity: number }[];
        } = {
          id: rid,
          required_quantity: qty,
          warehouse_id: warehouseId,
          warehouse_name: String(wh?.name ?? it.warehouse_name ?? ''),
        };
        if (allocs.length) {
          payload.batch_allocations = allocs.map((a) => ({
            batch_number: a.batchNo,
            quantity: a.quantity,
          }));
          if (allocs.length === 1) {
            payload.batch_number = allocs[0].batchNo;
          }
        } else {
          payload.batch_number = String(it.batch_number ?? '');
        }
        return payload;
      });

    for (const it of mappedItems) {
      const row = items.find((line) => Number(line.id) === it.id);
      const meta = deliveryMaterialMeta[it.id];
      if (!isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) continue;
      const opts = pickingBatchOptionsByLineId[it.id] ?? [];
      const qty = Number(it.required_quantity ?? 0);
      const allocs = editablePickingBatchAllocs[it.id] ?? [];
      if (!isValidOutboundBatchAllocations(allocs, opts, qty)) {
        const code = String(row?.material_code ?? row?.material_name ?? '-');
        if (!opts.length) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchNotInStock', {
              material: code,
              warehouse:
                String(
                  editablePickingWarehouses[it.id]?.name ?? row?.warehouse_name ?? '',
                ).trim() || t('app.kuaizhizao.warehouseOutbound.field.selectWarehouse'),
            }),
          );
        } else {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchAllocationRequired', {
              material: code,
              qty,
              batches: opts.map((o) => o.value).join('、') || '—',
            }),
          );
        }
        return;
      }
    }

    setSaving(true);
    try {
      await warehouseApi.productionPicking.update(String(detail.id), {
        notes: editablePickingNotes,
        ...(editablePickingTime?.isValid()
          ? { picking_time: toApiBusinessDocumentDateTime(editablePickingTime) }
          : {}),
        picker_id: operatorHook.receiverId,
        picker_name: operatorHook.receiverName.trim() || undefined,
        ...pickDept,
        items: mappedItems,
      });
      messageApi.success(t('app.kuaizhizao.warehouseOutbound.msg.pickingEditSaved'));
      handleClose();
      onSuccess?.();
    } catch (error: unknown) {
      const err = error as { message?: string; response?: { data?: { detail?: string } } };
      messageApi.error(
        err?.message || err?.response?.data?.detail || t('app.kuaizhizao.warehouseOutbound.msg.pickingEditFailed'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDelivery = async () => {
    if (!detail?.id) return;
    const items = detail.items || [];
    if (!items.length) {
      messageApi.warning(t('app.kuaizhizao.warehouseOutbound.msg.noEditableLines'));
      return;
    }
    try {
      for (const it of items) {
        if (it.id == null) continue;
        const rid = Number(it.id);
        const wh = editableDeliveryWarehouses[rid];
        const warehouseId = Number(wh?.id ?? it.warehouse_id ?? detail.warehouse_id ?? 0);
        if (!(warehouseId > 0)) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.msg.selectLineWarehouse', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
        const loc = editableDeliveryLocations[rid];
        const locId = loc?.id != null && loc.id > 0 ? loc.id : null;
        const locCode = loc?.code?.trim() ? loc.code.trim() : null;
        const needLoc = await lineLocationSelectionRequired(warehouseId, locId, locCode);
        if (needLoc) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.msg.selectLocationForMaterial', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
      }
    } catch (e: unknown) {
      messageApi.error(e instanceof Error ? e.message : String(e));
      return;
    }
    const mappedItems = items
      .filter((it) => it.id != null)
      .map((it) => {
        const rid = Number(it.id);
        const qty = Number(editableDeliveryQuantities[rid] ?? it.delivery_quantity ?? 0);
        if (!(qty > 0)) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.msg.requiredQtyMustBePositive', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
        const wh = editableDeliveryWarehouses[rid];
        const warehouseId = Number(wh?.id ?? it.warehouse_id ?? detail.warehouse_id ?? 0);
        if (!(warehouseId > 0)) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.msg.selectLineWarehouse', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
        const loc = editableDeliveryLocations[rid];
        const locId = loc?.id != null && loc.id > 0 ? loc.id : null;
        const locCode = loc?.code?.trim() ? loc.code.trim() : null;
        const allocs = editableDeliveryBatchAllocs[rid] ?? [];
        const payload: {
          id: number;
          delivery_quantity: number;
          warehouse_id: number;
          warehouse_name: string;
          location_id?: number | null;
          location_code?: string | null;
          batch_number?: string;
          batch_allocations?: { batch_number: string; quantity: number }[];
          serial_numbers: string[];
        } = {
          id: rid,
          delivery_quantity: qty,
          warehouse_id: warehouseId,
          warehouse_name: String(wh?.name ?? it.warehouse_name ?? detail.warehouse_name ?? ''),
          location_id: locId,
          location_code: locCode,
          serial_numbers: editableDeliverySerials[rid] ?? parseOutboundLineSerialNumbers(it.serial_numbers),
        };
        if (allocs.length) {
          payload.batch_allocations = allocs.map((a) => ({
            batch_number: a.batchNo,
            quantity: a.quantity,
          }));
          if (allocs.length === 1) {
            payload.batch_number = allocs[0].batchNo;
          }
        } else {
          payload.batch_number = String(it.batch_number ?? '');
        }
        return payload;
      });

    for (const it of mappedItems) {
      const row = items.find((line) => Number(line.id) === it.id);
      const meta = deliveryMaterialMeta[it.id];
      if (isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) {
        const opts = deliveryBatchOptionsByLineId[it.id] ?? [];
        const qty = Number(it.delivery_quantity ?? 0);
        const allocs = editableDeliveryBatchAllocs[it.id] ?? [];
        if (!isValidOutboundBatchAllocations(allocs, opts, qty)) {
          const code = String(row?.material_code ?? row?.material_name ?? '-');
          if (!opts.length) {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.confirm.batchNotInStock', {
                material: code,
                warehouse:
                  String(
                    editableDeliveryWarehouses[it.id]?.name ??
                      row?.warehouse_name ??
                      detail.warehouse_name ??
                      '',
                  ).trim() || t('app.kuaizhizao.warehouseOutbound.field.selectWarehouse'),
              }),
            );
          } else {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.confirm.batchAllocationRequired', {
                material: code,
                qty,
                batches: opts.map((o) => o.value).join('、') || '—',
              }),
            );
          }
          return;
        }
        if (meta?.serialManaged && allocs.filter((a) => Number(a.quantity) > 0).length > 1) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchSerialMultiNotSupported', {
              material: String(row?.material_code ?? ''),
            }),
          );
          return;
        }
      }
      if (!meta?.serialManaged) continue;
      const qty = Number(it.delivery_quantity ?? 0);
      const serials = (it.serial_numbers ?? []).filter(Boolean);
      if (qty > 0 && serials.length !== Math.round(qty)) {
        messageApi.warning(
          t('app.kuaizhizao.warehouseOutbound.entry.serialCountMismatch', {
            material:
              items.find((row) => Number(row.id) === it.id)?.material_code ||
              items.find((row) => Number(row.id) === it.id)?.material_name ||
              '-',
            required: Math.round(qty),
            actual: serials.length,
          }),
        );
        return;
      }
    }

    setSaving(true);
    try {
      await warehouseApi.salesDelivery.update(String(detail.id), {
        notes: editableDeliveryNotes,
        ...(editableDeliveryTime?.isValid()
          ? { delivery_time: toApiBusinessDocumentDateTime(editableDeliveryTime) }
          : {}),
        deliverer_id: operatorHook.receiverId,
        deliverer_name: operatorHook.receiverName.trim() || undefined,
        items: mappedItems,
      });
      messageApi.success(t('app.kuaizhizao.warehouseOutbound.msg.pickingEditSaved'));
      handleClose();
      onSuccess?.();
    } catch (error: unknown) {
      const err = error as { message?: string; response?: { data?: { detail?: string } } };
      messageApi.error(
        err?.message || err?.response?.data?.detail || t('app.kuaizhizao.warehouseOutbound.msg.pickingEditFailed'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOtherOutbound = async () => {
    if (!detail?.id) return;
    const headerWhId = Number(detail.warehouse_id ?? 0);
    if (!(headerWhId > 0)) {
      messageApi.error(t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse'));
      return;
    }
    const items = detail.items || [];
    try {
      for (const it of items) {
        if (it.id == null) continue;
        const rid = Number(it.id);
        const loc = editableDeliveryLocations[rid];
        const locId = loc?.id != null && loc.id > 0 ? loc.id : null;
        const locCode = loc?.code?.trim() ? loc.code.trim() : null;
        const needLoc = await lineLocationSelectionRequired(headerWhId, locId, locCode);
        if (needLoc) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.msg.selectLocationForMaterial', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
      }
      const mappedItems = items
        .filter((it) => it.id != null)
        .map((it) => {
          const rid = Number(it.id);
          const qty = Number(editableDeliveryQuantities[rid] ?? it.delivery_quantity ?? 0);
          if (!(qty > 0)) {
            throw new Error(
              t('app.kuaizhizao.warehouseOutbound.msg.requiredQtyMustBePositive', {
                material: it.material_code || it.material_name || '-',
              }),
            );
          }
          const loc = editableDeliveryLocations[rid];
          const allocs = editableDeliveryBatchAllocs[rid] ?? [];
          const rawPrice = editableOtherOutboundUnitPrices[rid];
          const unitPrice =
            rawPrice != null && Number.isFinite(Number(rawPrice)) && Number(rawPrice) >= 0
              ? Number(rawPrice)
              : 0;
          const payload: Record<string, unknown> = {
            id: rid,
            outbound_quantity: qty,
            unit_price: unitPrice,
            location_id: loc?.id != null ? loc.id : undefined,
            location_code: loc?.code?.trim() || undefined,
          };
          if (allocs.length) {
            payload.batch_allocations = allocs.map((a) => ({
              batch_number: a.batchNo,
              quantity: a.quantity,
            }));
            if (allocs.length === 1) payload.batch_number = allocs[0].batchNo;
          } else {
            payload.batch_number = String(it.batch_number ?? '').trim() || undefined;
          }
          return payload;
        });
      for (const it of mappedItems) {
        const rid = Number(it.id);
        const meta = deliveryMaterialMeta[rid];
        const qty = Number(it.outbound_quantity ?? 0);
        if (!isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) continue;
        const opts = deliveryBatchOptionsByLineId[rid] ?? [];
        const allocs = editableDeliveryBatchAllocs[rid] ?? [];
        if (!isValidOutboundBatchAllocations(allocs, opts, qty)) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchAllocationRequired', {
              material: String(items.find((r) => Number(r.id) === rid)?.material_code ?? '-'),
              qty,
              batches: opts.map((o) => o.value).join('、') || '—',
            }),
          );
          return;
        }
      }
      if (!editablePickDate?.isValid()) {
        messageApi.error(t('app.kuaizhizao.otherOutbound.field.pickDateRequired'));
        return;
      }
      setSaving(true);
      await warehouseExecutionApi.otherOutbound.update(String(detail.id), {
        notes: editableDeliveryNotes,
        ...(editableDeliveryTime?.isValid()
          ? { delivery_time: toApiBusinessDocumentDateTime(editableDeliveryTime) }
          : {}),
        pick_date: toApiDateString(editablePickDate),
        deliverer_id: operatorHook.receiverId,
        deliverer_name: operatorHook.receiverName.trim() || undefined,
        items: mappedItems,
      });
      messageApi.success(t('app.kuaizhizao.warehouseOutbound.msg.pickingEditSaved'));
      handleClose();
      onSuccess?.();
    } catch (error: unknown) {
      const err = error as { message?: string; response?: { data?: { detail?: string } } };
      messageApi.error(
        err?.message || err?.response?.data?.detail || t('app.kuaizhizao.warehouseOutbound.msg.pickingEditFailed'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMaterialBorrow = async () => {
    if (!detail?.id) return;
    const items = detail.items || [];
    try {
      for (const it of items) {
        if (it.id == null) continue;
        const rid = Number(it.id);
        const wh = editableDeliveryWarehouses[rid];
        const warehouseId = Number(wh?.id ?? it.warehouse_id ?? detail.warehouse_id ?? 0);
        if (!(warehouseId > 0)) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.msg.selectLineWarehouse', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
        const loc = editableDeliveryLocations[rid];
        const locId = loc?.id != null && loc.id > 0 ? loc.id : null;
        const locCode = loc?.code?.trim() ? loc.code.trim() : null;
        const needLoc = await lineLocationSelectionRequired(warehouseId, locId, locCode);
        if (needLoc) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.msg.selectLocationForMaterial', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
      }
      const mappedItems = items
        .filter((it) => it.id != null)
        .map((it) => {
          const rid = Number(it.id);
          const qty = Number(editableDeliveryQuantities[rid] ?? it.delivery_quantity ?? 0);
          if (!(qty > 0)) {
            throw new Error(
              t('app.kuaizhizao.warehouseOutbound.msg.requiredQtyMustBePositive', {
                material: it.material_code || it.material_name || '-',
              }),
            );
          }
          const wh = editableDeliveryWarehouses[rid];
          const warehouseId = Number(wh?.id ?? it.warehouse_id ?? detail.warehouse_id ?? 0);
          const loc = editableDeliveryLocations[rid];
          const allocs = editableDeliveryBatchAllocs[rid] ?? [];
          const payload: Record<string, unknown> = {
            id: rid,
            borrow_quantity: qty,
            warehouse_id: warehouseId,
            warehouse_name: String(wh?.name ?? it.warehouse_name ?? detail.warehouse_name ?? ''),
            location_id: loc?.id != null ? loc.id : undefined,
            location_code: loc?.code?.trim() || undefined,
          };
          if (allocs.length) {
            payload.batch_allocations = allocs.map((a) => ({
              batch_number: a.batchNo,
              quantity: a.quantity,
            }));
            if (allocs.length === 1) payload.batch_number = allocs[0].batchNo;
          } else {
            payload.batch_number = String(it.batch_number ?? '').trim() || undefined;
          }
          return payload;
        });
      for (const it of mappedItems) {
        const rid = Number(it.id);
        const meta = deliveryMaterialMeta[rid];
        const qty = Number(it.borrow_quantity ?? 0);
        if (!isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) continue;
        const opts = deliveryBatchOptionsByLineId[rid] ?? [];
        const allocs = editableDeliveryBatchAllocs[rid] ?? [];
        if (!isValidOutboundBatchAllocations(allocs, opts, qty)) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchAllocationRequired', {
              material: String(items.find((r) => Number(r.id) === rid)?.material_code ?? '-'),
              qty,
              batches: opts.map((o) => o.value).join('、') || '—',
            }),
          );
          return;
        }
      }
      setSaving(true);
      await warehouseExecutionApi.materialBorrow.update(String(detail.id), {
        notes: editableDeliveryNotes,
        ...(editableDeliveryTime?.isValid()
          ? { borrow_time: toApiBusinessDocumentDateTime(editableDeliveryTime) }
          : {}),
        borrower_id: operatorHook.receiverId,
        borrower_name: operatorHook.receiverName.trim() || undefined,
        items: mappedItems,
      });
      messageApi.success(t('app.kuaizhizao.warehouseOutbound.msg.pickingEditSaved'));
      handleClose();
      onSuccess?.();
    } catch (error: unknown) {
      const err = error as { message?: string; response?: { data?: { detail?: string } } };
      messageApi.error(
        err?.message || err?.response?.data?.detail || t('app.kuaizhizao.warehouseOutbound.msg.pickingEditFailed'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (isPicking) {
      await handleSavePicking();
      return;
    }
    if (isDelivery) {
      await handleSaveDelivery();
      return;
    }
    if (isOtherOutbound) {
      await handleSaveOtherOutbound();
      return;
    }
    if (isMaterialBorrow) {
      await handleSaveMaterialBorrow();
    }
  };

  const handleSubmitRef = useRef(handleSubmit);
  handleSubmitRef.current = handleSubmit;

  useEffect(() => {
    onSubmittingChange?.(saving);
  }, [onSubmittingChange, saving]);

  useEffect(() => {
    if (!embedded || !bindPrimarySubmit) return;
    bindPrimarySubmit(() => void handleSubmitRef.current());
    return () => bindPrimarySubmit(null);
  }, [bindPrimarySubmit, embedded]);

  const modalTitle = useMemo(() => {
    const code = detail
      ? outboundDocumentCode(detail)
      : record
        ? outboundDocumentCode(record as OutboundHubOrder)
        : '';
    const typeLabel = isPicking
      ? t('app.kuaizhizao.warehouseOutbound.entry.productionPicking')
      : outboundType
        ? getOutboundIssueTypeLabel(t, outboundType as OutboundIssueType)
        : t('common.edit');
    return `${t('common.edit')}${typeLabel ? ` ${typeLabel}` : ''}${code ? ` - ${code}` : ''}`;
  }, [detail, isPicking, outboundType, record, t]);

  const pickingColumns = useMemo(
    () =>
      filterWarehouseTrackingColumns(
        [
      { title: t('app.kuaizhizao.warehouseOutbound.col.materialCode'), dataIndex: 'material_code', width: 120 },
      { title: t('app.kuaizhizao.warehouseOutbound.col.materialName'), dataIndex: 'material_name', width: 150 },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.requiredQty'),
        dataIndex: 'required_quantity',
        width: 120,
        align: 'right' as const,
        render: (_: unknown, row: OutboundLineItem) => {
          if (row.id == null) return formatQuantity(row.required_quantity);
          const rid = Number(row.id);
          return (
            <InputNumber
              min={0.01}
              precision={quantityDecimals}
              value={editablePickingQuantities[rid] ?? Number(row.required_quantity ?? 0)}
              onChange={(v) =>
                setEditablePickingQuantities((prev) => ({ ...prev, [rid]: Number(v) || 0 }))
              }
              style={{ width: 100 }}
              size="small"
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.pickedQty'),
        dataIndex: 'picked_quantity',
        width: 100,
        align: 'right' as const,
        render: (v: unknown) => formatQuantity(v),
      },
      { title: t('common.unit'), dataIndex: 'material_unit', width: 60 },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.warehouseName'),
        dataIndex: 'warehouse_name',
        width: 160,
        render: (_: unknown, row: OutboundLineItem) => {
          if (row.id == null) return row.warehouse_name || '-';
          const rid = Number(row.id);
          const current = editablePickingWarehouses[rid];
          const materialId = Number(row.material_id || 0);
          return (
            <UniWhDropdown
              size="small"
              style={{ width: 160 }}
              hostResource={OUTBOUND_HOST_RESOURCE}
              materialId={materialId > 0 ? materialId : undefined}
              showStock={materialId > 0}
              sortByStock={materialId > 0}
              value={current?.id > 0 ? current.id : undefined}
              placeholder={t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse')}
              getPopupContainer={getPopupContainerInModal}
              onChange={(value, wh) => {
                const whId = Number(value || 0);
                setEditablePickingWarehouses((prev) => ({
                  ...prev,
                  [rid]: { id: whId, name: wh?.name ?? '' },
                }));
                setEditablePickingBatchAllocs((prev) => {
                  const next = { ...prev };
                  delete next[rid];
                  return next;
                });
              }}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.batchNo'),
        dataIndex: 'batch_number',
        width: 260,
        render: (_: unknown, row: OutboundLineItem) => {
          if (row.id == null) return row.batch_number || '-';
          const rid = Number(row.id);
          const meta = deliveryMaterialMeta[rid];
          if (!isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) return '—';
          const opts = pickingBatchOptionsByLineId[rid] ?? [];
          const qty = Number(editablePickingQuantities[rid] ?? row.required_quantity ?? 0);
          const materialLabel = [row.material_code, row.material_name].filter(Boolean).join(' - ');
          return (
            <OutboundBatchAllocationField
              value={editablePickingBatchAllocs[rid] ?? []}
              onChange={(next) =>
                setEditablePickingBatchAllocs((prev) => ({ ...prev, [rid]: next }))
              }
              options={opts}
              totalQuantity={qty}
              loading={batchOptionsLoading}
              materialLabel={materialLabel}
            />
          );
        },
      },
        ],
        trackingFlags,
      ),
    [
      t,
      trackingFlags,
      quantityDecimals,
      editablePickingQuantities,
      editablePickingWarehouses,
      editablePickingBatchAllocs,
      deliveryMaterialMeta,
      pickingBatchOptionsByLineId,
      batchOptionsLoading,
    ],
  );

  const deliveryColumns = useMemo(
    () =>
      filterWarehouseTrackingColumns(
      appendWarehouseLineAmountColumns(
        [
          { title: t('app.kuaizhizao.warehouseOutbound.col.materialCode'), dataIndex: 'material_code', width: 120 },
          { title: t('app.kuaizhizao.warehouseOutbound.col.materialName'), dataIndex: 'material_name', width: 150 },
          {
            title: t('app.kuaizhizao.warehouseOutbound.col.deliveryQty'),
            dataIndex: 'delivery_quantity',
            width: 120,
            align: 'right' as const,
            render: (_: unknown, row: OutboundLineItem) => {
              if (row.id == null) return formatQuantity(row.delivery_quantity);
              const rid = Number(row.id);
              return (
                <InputNumber
                  min={0.01}
                  precision={quantityDecimals}
                  value={editableDeliveryQuantities[rid] ?? Number(row.delivery_quantity ?? 0)}
                  onChange={(v) =>
                    setEditableDeliveryQuantities((prev) => ({ ...prev, [rid]: Number(v) || 0 }))
                  }
                  style={{ width: 100 }}
                  size="small"
                />
              );
            },
          },
          ...(isOtherOutbound
            ? [
                {
                  title: t('app.kuaizhizao.warehouseOutbound.field.unitPrice'),
                  dataIndex: 'unit_price',
                  width: 120,
                  align: 'right' as const,
                  render: (_: unknown, row: OutboundLineItem) => {
                    if (row.id == null) return formatQuantity(row.unit_price);
                    const rid = Number(row.id);
                    return (
                      <InputNumber
                        min={0}
                        precision={priceDecimals}
                        value={editableOtherOutboundUnitPrices[rid]}
                        onChange={(v) =>
                          setEditableOtherOutboundUnitPrices((prev) => ({
                            ...prev,
                            [rid]: v == null ? undefined : Number(v),
                          }))
                        }
                        placeholder="0"
                        style={{ width: 100 }}
                        size="small"
                      />
                    );
                  },
                },
              ]
            : []),
          { title: t('common.unit'), dataIndex: 'material_unit', width: 60 },
          {
            title: t('app.kuaizhizao.warehouseOutbound.col.warehouseName'),
            dataIndex: 'warehouse_name',
            width: 160,
            render: (_: unknown, row: OutboundLineItem) => {
              if (row.id == null) return row.warehouse_name || '-';
              const rid = Number(row.id);
              const current = editableDeliveryWarehouses[rid];
              return (
                <Select
                  size="small"
                  style={{ width: 140 }}
                  options={deliveryWarehouseOptions}
                  value={current?.id > 0 ? current.id : undefined}
                  placeholder={t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse')}
                  getPopupContainer={getPopupContainerInModal}
                  onChange={async (value, option) => {
                    const opt = option as { label?: string; name?: string } | undefined;
                    const name =
                      (typeof opt?.label === 'string' ? opt.label : undefined) ||
                      opt?.name ||
                      deliveryWarehouseOptions.find((o) => o.value === value)?.name ||
                      '';
                    const whId = Number(value);
                    setEditableDeliveryWarehouses((prev) => ({
                      ...prev,
                      [rid]: { id: whId, name },
                    }));
                    setEditableDeliveryLocations((prev) => {
                      const next = { ...prev };
                      delete next[rid];
                      return next;
                    });
                    if (whId > 0 && locOptionsByWarehouse[whId] === undefined) {
                      const [opts, hasLoc] = await Promise.all([
                        fetchStorageLocationsForWarehouse(whId),
                        probeWarehouseHasLocations(whId),
                      ]);
                      setLocOptionsByWarehouse((prev) => ({ ...prev, [whId]: opts }));
                      setWhHasLoc((prev) => ({ ...prev, [whId]: hasLoc }));
                    }
                  }}
                  showSearch
                  optionFilterProp="label"
                />
              );
            },
          },
          {
            title: t('app.kuaizhizao.warehouseOutbound.col.location'),
            dataIndex: 'location_code',
            width: 160,
            render: (_: unknown, row: OutboundLineItem) => {
              if (row.id == null) return row.location_code || '-';
              const rid = Number(row.id);
              const whId = Number(editableDeliveryWarehouses[rid]?.id ?? 0);
              const locOpts = whId > 0 ? locOptionsByWarehouse[whId] ?? [] : [];
              const locVal = editableDeliveryLocations[rid]?.id;
              if (whId > 0 && whHasLoc[whId] === false) {
                return (
                  <span className="uni-wh-whole-location-auto">
                    {t('app.kuaizhizao.warehouseOutbound.pull.wholeLocationAuto')}
                  </span>
                );
              }
              return (
                <Select
                  size="small"
                  style={{ width: 140 }}
                  showSearch
                  optionFilterProp="label"
                  options={locOpts}
                  value={locVal}
                  placeholder={
                    whId > 0
                      ? t('app.kuaizhizao.warehouseOutbound.field.selectLocationPlaceholder')
                      : t('app.kuaizhizao.warehouseOutbound.field.selectWarehouseFirst')
                  }
                  getPopupContainer={getPopupContainerInModal}
                  disabled={!(whId > 0)}
                  onOpenChange={(openSel) => {
                    if (openSel && whId > 0 && !locOptionsByWarehouse[whId]?.length) {
                      void fetchStorageLocationsForWarehouse(whId).then((opts) =>
                        setLocOptionsByWarehouse((prev) => ({ ...prev, [whId]: opts })),
                      );
                    }
                  }}
                  onChange={(v) => {
                    const o = locOpts.find((x) => x.value === v);
                    setEditableDeliveryLocations((prev) => {
                      const next = { ...prev };
                      if (v == null) delete next[rid];
                      else next[rid] = { id: Number(v), code: o?.code ?? '' };
                      return next;
                    });
                  }}
                />
              );
            },
          },
          {
            title: t('app.kuaizhizao.warehouseOutbound.col.batchNo'),
            dataIndex: 'batch_number',
            width: 260,
            render: (_: unknown, row: OutboundLineItem) => {
              if (row.id == null) return row.batch_number || '-';
              const rid = Number(row.id);
              const meta = deliveryMaterialMeta[rid];
              if (!isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) return '—';
              const opts = deliveryBatchOptionsByLineId[rid] ?? [];
              const qty = Number(editableDeliveryQuantities[rid] ?? row.delivery_quantity ?? 0);
              const materialLabel = [row.material_code, row.material_name].filter(Boolean).join(' - ');
              return (
                <OutboundBatchAllocationField
                  value={editableDeliveryBatchAllocs[rid] ?? []}
                  onChange={(next) =>
                    setEditableDeliveryBatchAllocs((prev) => ({ ...prev, [rid]: next }))
                  }
                  options={opts}
                  totalQuantity={qty}
                  loading={batchOptionsLoading}
                  materialLabel={materialLabel}
                />
              );
            },
          },
          {
            title: t('app.kuaizhizao.warehouseOutbound.col.serialNo'),
            dataIndex: 'serial_numbers',
            width: 160,
            render: (_: unknown, row: OutboundLineItem) => {
              if (row.id == null) return '-';
              const rid = Number(row.id);
              const meta = deliveryMaterialMeta[rid];
              const serials =
                editableDeliverySerials[rid] ?? parseOutboundLineSerialNumbers(row.serial_numbers);
              if (meta && !isMaterialSerialEntryEnabled(trackingFlags, meta.serialManaged)) {
                return '—';
              }
              const qty = Math.max(
                1,
                Math.round(Number(editableDeliveryQuantities[rid] ?? row.delivery_quantity ?? 0)),
              );
              if (!isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged) && !serials.length) {
                return '—';
              }
              return (
                <OutboundSerialPickerField
                  value={serials}
                  onChange={(next) =>
                    setEditableDeliverySerials((prev) => ({ ...prev, [rid]: next }))
                  }
                  options={deliverySerialOptionsByLineId[rid] ?? []}
                  maxCount={qty}
                  loading={!!deliverySerialOptionsLoadingByLineId[rid]}
                  onOpenPicker={() => ensureDeliverySerialOptions(rid)}
                  materialLabel={String(row.material_code || row.material_name || '')}
                />
              );
            },
          },
        ],
        t,
        // 其他出库不体现金额列；销售出库仍可按开关展示（编辑态固定展示金额）
        isDelivery,
        KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE,
      ),
      trackingFlags,
      ),
    [
      t,
      trackingFlags,
      quantityDecimals,
      priceDecimals,
      isDelivery,
      isOtherOutbound,
      editableDeliveryQuantities,
      editableDeliveryWarehouses,
      editableDeliveryLocations,
      editableDeliveryBatchAllocs,
      editableDeliverySerials,
      editableOtherOutboundUnitPrices,
      deliveryMaterialMeta,
      deliveryWarehouseOptions,
      locOptionsByWarehouse,
      deliveryBatchOptionsByLineId,
      batchOptionsLoading,
      deliverySerialOptionsByLineId,
      deliverySerialOptionsLoadingByLineId,
      ensureDeliverySerialOptions,
    ],
  );

  const activeDeliveryColumns = useMemo(() => {
    if (isOtherOutbound) {
      return deliveryColumns.filter(
        (c) => c.dataIndex !== 'warehouse_name' && c.dataIndex !== 'serial_numbers',
      );
    }
    if (isMaterialBorrow) {
      return deliveryColumns.filter((c) => c.dataIndex !== 'serial_numbers');
    }
    return deliveryColumns;
  }, [deliveryColumns, isMaterialBorrow, isOtherOutbound]);

  if (!isPicking && !isDeliveryLike) {
    return null;
  }

  const formBody = (
    <>
      {isPicking ? (
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item label={t('app.kuaizhizao.warehouseOutbound.field.documentDate')}>
              <DatePicker
                style={{ width: '100%' }}
                value={editablePickingTime}
                onChange={(v) => setEditablePickingTime(v ? v.startOf('day') : null)}
                getPopupContainer={getPopupContainerInModal}
                disabled={loading || saving}
              />
            </Form.Item>
          </Col>
          <Col span={8}>
            <OutboundEntryOperatorField
              hook={operatorHook}
              label={t('app.kuaizhizao.warehouseOutbound.field.picker')}
            />
          </Col>
          <Col span={8}>
            <OutboundEntryPickDepartmentField hook={pickDepartmentHook} />
          </Col>
        </Row>
      ) : null}
      {isDeliveryLike ? (
        <Row gutter={16}>
          {isOtherOutbound ? (
            <Col span={8}>
              <Form.Item
                label={t('app.kuaizhizao.otherOutbound.field.pickDate')}
                required
              >
                <DatePicker
                  style={{ width: '100%' }}
                  value={editablePickDate}
                  onChange={(v) => setEditablePickDate(v ? v.startOf('day') : null)}
                  getPopupContainer={getPopupContainerInModal}
                  disabled={loading || saving}
                />
              </Form.Item>
            </Col>
          ) : null}
          <Col span={8}>
            <Form.Item label={t('app.kuaizhizao.warehouseOutbound.field.documentDate')}>
              <DatePicker
                style={{ width: '100%' }}
                value={editableDeliveryTime}
                onChange={(v) => setEditableDeliveryTime(v ? v.startOf('day') : null)}
                getPopupContainer={getPopupContainerInModal}
                disabled={loading || saving}
              />
            </Form.Item>
          </Col>
          <Col span={8}>
            <OutboundEntryOperatorField
              hook={operatorHook}
              label={
                isMaterialBorrow
                  ? t('app.kuaizhizao.materialBorrow.col.borrower')
                  : undefined
              }
            />
          </Col>
        </Row>
      ) : null}
      <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
        {t('app.kuaizhizao.warehouseOutbound.section.outboundDetails')}
      </Typography.Text>
      <style>{WAREHOUSE_FORM_DETAIL_TABLE_FRAME_STYLES}</style>
      <div className="warehouse-form-detail-table-frame">
        <Table
          className="warehouse-detail-table"
          size="small"
          pagination={false}
          loading={loading}
          rowKey={(row) => String(row.id ?? row.material_code)}
          dataSource={detail?.items || []}
          columns={isPicking ? pickingColumns : activeDeliveryColumns}
          scroll={{ x: 'max-content' }}
          style={{ width: '100%', margin: 0 }}
        />
      </div>
      <Row gutter={16} style={{ marginTop: 16 }}>
        <Col span={24}>
          <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
            {t('common.remark')}
          </Typography.Text>
          <Input.TextArea
            rows={2}
            value={isPicking ? editablePickingNotes : editableDeliveryNotes}
            onChange={(e) => {
              if (isPicking) setEditablePickingNotes(e.target.value);
              else setEditableDeliveryNotes(e.target.value);
            }}
            placeholder={t('common.remark')}
          />
        </Col>
      </Row>
    </>
  );

  if (embedded) {
    if (!modalActive) return null;
    return formBody;
  }

  return (
    <FormModalTemplate
      title={modalTitle}
      open={open}
      onClose={handleClose}
      onFinish={handleSubmit}
      isEdit
      loading={saving}
      width={MODAL_CONFIG.LARGE_WIDTH}
      grid={false}
    >
      {formBody}
    </FormModalTemplate>
  );
};

export default OutboundHubEditModal;
