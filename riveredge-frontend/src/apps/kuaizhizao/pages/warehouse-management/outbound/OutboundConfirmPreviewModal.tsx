/**
 * 出库 Hub — 统一确认预览 Modal（批号/库位/序列号）
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, App, Button, Col, DatePicker, Form, Input, Modal, Row, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import {
  warehouseApi,
  type EnsureOqcForSalesDeliveryLineSummary,
  type EnsureOqcForSalesDeliveryResult,
} from '../../../services/warehouse-execution';
import { outsourceMaterialIssueApi } from '../../../services/production';
import { fetchStorageLocationsForWarehouse } from '../inbound/inboundPoReceiptEntryUtils';
import {
  lineLocationSelectionRequired,
  probeWarehouseHasLocations,
} from '../../../../../components/uni-wh-dropdown';
import { warehouseApi as masterWarehouseApi } from '../../../../master-data/services/warehouse';
import {
  buildOutboundConfirmPayloadFromForm,
  loadConfirmPreviewMaterialMeta,
  type ConfirmPreviewMaterialMeta,
} from './outboundItemTracking';
import type { OutboundHubOrder, OutboundIssueType } from './outboundHubTypes';
import { getOutboundIssueTypeLabel, outboundDocumentCode } from './outboundHubTypes';
import {
  loadAvailableQtyByMaterialId,
  loadBatchOptionsByMaterialId,
  loadInStockSerialOptions,
  resolveAllowNegativeInventory,
  type InventoryPickOption,
} from './outboundConfirmInventoryOptions';
import {
  allocateBatchQuantitiesFifo,
  coerceBatchAllocationsDraft,
  isValidOutboundBatchAllocations,
  sumBatchAllocationQty,
  type OutboundBatchAllocation,
} from './outboundBatchAllocation';
import OutboundBatchAllocationField from './OutboundBatchAllocationField';
import OutboundSerialPickerField from './OutboundSerialPickerField';
import {
  mapWarehouseSelectOptions,
  OutboundEntryOperatorField,
  type WarehouseSelectOption,
  useOutboundOperatorSelect,
} from './outboundEntryShared';
import { buildInboundConfirmReceiverPayload } from '../inbound/inboundEntryShared';
import { coerceFormDate, toApiBusinessDocumentDateTime } from '../../../../../utils/formDate';
import { formatQuantity, todaySiteDateString } from '../../../../../utils/format';
import { useGlobalStore } from '../../../../../stores';
import { isAdminBypass } from '../../../../../utils/permission';
import {
  filterWarehouseTrackingColumns,
  isMaterialBatchEntryEnabled,
  isMaterialSerialEntryEnabled,
  isOutboundConfirmBatchLineEnabled,
  useWarehouseTrackingFlags,
} from '../shared/warehouseTrackingFlags';

const OQC_INSPECTION_PATH = '/apps/kuaizhizao/quality-management/oqc-inspection';

/** 库存/批号按明细行 id 索引（同行可换仓；同物料多行不可共用表头仓库存） */
function inventoryLookupKey(
  _outboundType: OutboundIssueType | undefined,
  it: Record<string, unknown>,
): number {
  return Number(it.id);
}

/**
 * 生产领料确认数量：待领时 issue 写入 required_quantity、picked_quantity=0；
 * 不可用 `picked ?? required`（0 不会落到 required，会导致明细被滤空）。
 */
function productionPickingConfirmQty(it: Record<string, unknown>): number {
  const picked = Number(it.picked_quantity);
  if (Number.isFinite(picked) && picked > 0) return picked;
  const required = Number(it.required_quantity);
  return Number.isFinite(required) && required > 0 ? required : 0;
}

function lineWarehouseId(
  it: Record<string, unknown>,
  fallbackWhId: number,
): number {
  const lineWh = Number(it.warehouse_id ?? 0);
  return lineWh > 0 ? lineWh : fallbackWhId;
}

function renderOqcOutboundTag(
  t: (key: string) => string,
  row: EnsureOqcForSalesDeliveryLineSummary | undefined,
) {
  if (!row) return '—';
  if (!row.oqc_required) {
    return <Tag>{t('app.kuaizhizao.warehouseOutbound.oqcReview.notRequired')}</Tag>;
  }
  return row.can_outbound ? (
    <Tag color="success">{t('app.kuaizhizao.warehouseOutbound.oqcReview.canOutbound')}</Tag>
  ) : (
    <Tag color="warning">{t('app.kuaizhizao.warehouseOutbound.oqcReview.pendingOutbound')}</Tag>
  );
}

async function fetchOutboundDetail(record: OutboundHubOrder): Promise<Record<string, unknown> | null> {
  const id = String(record.id);
  if (record.outbound_type === 'production_picking') {
    return (await warehouseApi.productionPicking.get(id)) as Record<string, unknown>;
  }
  if (record.outbound_type === 'sales_delivery') {
    return (await warehouseApi.salesDelivery.get(id)) as Record<string, unknown>;
  }
  if (record.outbound_type === 'other_outbound') {
    return (await warehouseApi.otherOutbound.get(id)) as Record<string, unknown>;
  }
  if (record.outbound_type === 'material_borrow') {
    return (await warehouseApi.materialBorrow.get(id)) as Record<string, unknown>;
  }
  if (record.outbound_type === 'outsource_issue') {
    return (await outsourceMaterialIssueApi.get(id)) as Record<string, unknown>;
  }
  return null;
}

function parseConfirmResult(raw: unknown): { status?: string } {
  if (!raw || typeof raw !== 'object') return {};
  const o = raw as Record<string, unknown>;
  if (typeof o.status === 'string') return { status: o.status };
  const inner = o.data;
  if (inner && typeof inner === 'object' && typeof (inner as Record<string, unknown>).status === 'string') {
    return { status: (inner as { status: string }).status };
  }
  return {};
}

export type OutboundConfirmPreviewModalProps = {
  open: boolean;
  record: OutboundHubOrder | null;
  executionConfig: { current_user_can_confirm_picking?: boolean } | null;
  onClose: () => void;
  onSuccess: () => void;
};

const OutboundConfirmPreviewModal: React.FC<OutboundConfirmPreviewModalProps> = ({
  open,
  record,
  executionConfig,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const trackingFlags = useWarehouseTrackingFlags();
  const navigate = useNavigate();
  const { message: messageApi } = App.useApp();
  const currentUser = useCurrentUser();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [documentDate, setDocumentDate] = useState<Dayjs | null>(null);
  const operatorHook = useOutboundOperatorSelect();
  const [materialMeta, setMaterialMeta] = useState<Record<number, ConfirmPreviewMaterialMeta>>({});
  const [batchOptionsByMaterialId, setBatchOptionsByMaterialId] = useState<
    Record<number, InventoryPickOption[]>
  >({});
  const [stockQtyByMaterialId, setStockQtyByMaterialId] = useState<Record<number, number>>({});
  const [stockQtyLoading, setStockQtyLoading] = useState(false);
  const [batchOptionsLoading, setBatchOptionsLoading] = useState(false);
  const [serialOptionsByLineId, setSerialOptionsByLineId] = useState<
    Record<number, InventoryPickOption[]>
  >({});
  const [serialOptionsLoading, setSerialOptionsLoading] = useState(false);
  const [locationOptionsByWh, setLocationOptionsByWh] = useState<
    Record<number, { value: number; label: string; code: string }[]>
  >({});
  const [whHasLoc, setWhHasLoc] = useState<Record<number, boolean>>({});
  const [warehouseOptions, setWarehouseOptions] = useState<WarehouseSelectOption[]>([]);
  const [oqcEnsure, setOqcEnsure] = useState<EnsureOqcForSalesDeliveryResult | null>(null);
  const [oqcEnsureLoading, setOqcEnsureLoading] = useState(false);
  const [allowNegativeInventory, setAllowNegativeInventory] = useState(false);

  const outboundType = record?.outbound_type;
  const recordId = record?.id;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const oqcByLineId = useMemo(() => {
    const map: Record<number, EnsureOqcForSalesDeliveryLineSummary> = {};
    for (const row of oqcEnsure?.line_summaries ?? []) {
      map[row.delivery_item_id] = row;
    }
    return map;
  }, [oqcEnsure]);

  const oqcBlocksConfirm =
    outboundType === 'sales_delivery' &&
    oqcEnsure != null &&
    oqcEnsure.can_confirm_outbound !== true;

  const lineOutboundQty = (it: Record<string, unknown>): number => {
    if (outboundType === 'sales_delivery') return Number(it.delivery_quantity ?? 0);
    if (outboundType === 'production_picking') {
      return productionPickingConfirmQty(it);
    }
    if (outboundType === 'other_outbound') return Number(it.outbound_quantity ?? 0);
    if (outboundType === 'material_borrow') return Number(it.borrow_quantity ?? 0);
    return Number(it.quantity ?? 0);
  };

  const activeLines: Record<string, unknown>[] = useMemo(() => {
    const items = Array.isArray(detail?.items) ? detail!.items as Record<string, unknown>[] : [];
    if (outboundType === 'sales_delivery') {
      return items.filter((it) => Number(it.delivery_quantity ?? 0) > 0);
    }
    if (outboundType === 'production_picking') {
      return items.filter((it) => productionPickingConfirmQty(it) > 0);
    }
    if (outboundType === 'other_outbound') {
      return items.filter((it) => Number(it.outbound_quantity ?? 0) > 0);
    }
    if (outboundType === 'material_borrow') {
      return items.filter((it) => Number(it.borrow_quantity ?? 0) > 0);
    }
    return items;
  }, [detail, outboundType]);

  useEffect(() => {
    if (
      !open ||
      outboundType !== 'production_picking' ||
      !executionConfig ||
      executionConfig.current_user_can_confirm_picking !== false ||
      isAdminBypass(currentUser)
    ) {
      return;
    }
    messageApi.warning(t('app.kuaizhizao.warehouseOutbound.msg.noConfirmPickingPermission'));
    onCloseRef.current();
  }, [open, outboundType, executionConfig, currentUser, messageApi, t]);

  useEffect(() => {
    if (!open || recordId == null || !outboundType) {
      setDetail(null);
      setOqcEnsure(null);
      setDocumentDate(null);
      form.resetFields();
      return;
    }
    const hubRecord = { id: recordId, outbound_type: outboundType, warehouse_id: record?.warehouse_id };
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setOqcEnsure(null);
      try {
        const [detailData, allowNegative] = await Promise.all([
          fetchOutboundDetail(hubRecord),
          resolveAllowNegativeInventory(),
        ]);
        if (!cancelled) setAllowNegativeInventory(allowNegative);
        if (cancelled) return;
        if (!detailData) {
          messageApi.error(t('app.kuaizhizao.warehouseOutbound.msg.loadDetailFailed'));
          onCloseRef.current();
          return;
        }
        setDetail(detailData);
        if (outboundType === 'sales_delivery') {
          const rawDate = detailData.delivery_time ?? detailData.delivery_date;
          const parsedDate = coerceFormDate(rawDate);
          setDocumentDate(
            (parsedDate ?? coerceFormDate(todaySiteDateString()))!.startOf('day'),
          );
          const rawDelivererId = detailData.deliverer_id;
          const delivererId =
            rawDelivererId != null && Number(rawDelivererId) > 0
              ? Number(rawDelivererId)
              : undefined;
          const delivererName = String(detailData.deliverer_name ?? '').trim();
          operatorHook.restoreReceiver({
            id: delivererId,
            name: delivererName || undefined,
          });
        } else if (outboundType === 'production_picking') {
          const rawDate = detailData.picking_time;
          const parsedDate = coerceFormDate(rawDate);
          setDocumentDate(
            (parsedDate ?? coerceFormDate(todaySiteDateString()))!.startOf('day'),
          );
          const rawPickerId = detailData.picker_id;
          const pickerId =
            rawPickerId != null && Number(rawPickerId) > 0 ? Number(rawPickerId) : undefined;
          const pickerName = String(detailData.picker_name ?? '').trim();
          operatorHook.restoreReceiver({
            id: pickerId,
            name: pickerName || undefined,
          });
        }
        const items = Array.isArray(detailData.items) ? detailData.items as Record<string, unknown>[] : [];
        const meta = await loadConfirmPreviewMaterialMeta(
          items.map((it) => ({
            id: Number(it.id),
            material_id: it.material_id as number | undefined,
            material_code: String(it.material_code ?? ''),
            serial_numbers: it.serial_numbers as string[] | null | undefined,
          })),
        );
        if (cancelled) return;
        setMaterialMeta(meta);

        const headerWhId = Number(detailData.warehouse_id ?? record?.warehouse_id ?? 0);
        const headerWhName = String(detailData.warehouse_name ?? record?.warehouse_name ?? '').trim();
        const init: Record<string, unknown> = {};
        items.forEach((it) => {
          const lineId = Number(it.id);
          if (!Number.isFinite(lineId)) return;
          init[`batch_${lineId}`] = String(it.batch_number ?? '').trim() || undefined;
          const confirmQty =
            outboundType === 'production_picking'
              ? productionPickingConfirmQty(it)
              : Number(it.delivery_quantity ?? it.outbound_quantity ?? it.borrow_quantity ?? it.quantity ?? 0);
          const coerced = coerceBatchAllocationsDraft(it.batch_number, confirmQty);
          if (coerced?.length) {
            init[`batch_alloc_${lineId}`] = coerced;
          }
          const lineWhId = Number(it.warehouse_id ?? 0);
          const resolvedWhId = lineWhId > 0 ? lineWhId : headerWhId;
          if (resolvedWhId > 0) {
            init[`warehouse_${lineId}`] = resolvedWhId;
            init[`warehouse_name_${lineId}`] =
              String(it.warehouse_name ?? '').trim() || (lineWhId > 0 ? '' : headerWhName);
          }
          init[`location_${lineId}`] = it.location_id ?? undefined;
          init[`location_code_${lineId}`] = it.location_code ?? '';
          init[`serial_${lineId}`] = Array.isArray(it.serial_numbers) ? it.serial_numbers : [];
        });
        form.setFieldsValue(init);

        try {
          const whRes = await masterWarehouseApi.list({ is_active: true, limit: 500 });
          if (!cancelled) setWarehouseOptions(mapWarehouseSelectOptions(whRes));
        } catch {
          if (!cancelled) setWarehouseOptions([]);
        }

        const itemRows = Array.isArray(detailData.items) ? detailData.items as Record<string, unknown>[] : [];
        const warehouseIds = new Set<number>();
        if (headerWhId > 0) warehouseIds.add(headerWhId);
        for (const it of itemRows) {
          const lineWhId = Number(it.warehouse_id ?? 0);
          if (lineWhId > 0) warehouseIds.add(lineWhId);
        }
        await Promise.all(
          [...warehouseIds].map(async (whId) => {
            try {
              const [opts, hasLoc] = await Promise.all([
                fetchStorageLocationsForWarehouse(whId),
                probeWarehouseHasLocations(whId),
              ]);
              if (!cancelled) {
                setLocationOptionsByWh((prev) => ({ ...prev, [whId]: opts }));
                setWhHasLoc((prev) => ({ ...prev, [whId]: hasLoc }));
              }
            } catch {
              /* optional */
            }
          }),
        );

        if (outboundType === 'sales_delivery') {
          setOqcEnsureLoading(true);
          try {
            const ensure = await warehouseApi.salesDelivery.ensureOqc(String(recordId));
            if (!cancelled) setOqcEnsure(ensure);
          } catch (e: unknown) {
            if (!cancelled) {
              const err = e as { message?: string; response?: { data?: { detail?: string } } };
              messageApi.error(
                err?.message ||
                  err?.response?.data?.detail ||
                  t('app.kuaizhizao.warehouseOutbound.oqcReview.ensureFailed'),
              );
            }
          } finally {
            if (!cancelled) setOqcEnsureLoading(false);
          }
        }
      } catch {
        if (!cancelled) {
          messageApi.error(t('app.kuaizhizao.warehouseOutbound.confirm.loadPreviewFailed'));
          onCloseRef.current();
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, recordId, outboundType, record?.warehouse_id, form, messageApi, t]);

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

  /** 解析行出库仓：表单选择 > 行仓 > 表头仓（与过账按行扣减一致） */
  const resolveLineWarehouseId = useCallback(
    (it: Record<string, unknown>, lineId: number): number => {
      const formWh = Number(form.getFieldValue(`warehouse_${lineId}`) ?? 0);
      if (formWh > 0) return formWh;
      const headerWh = Number(detail?.warehouse_id ?? record?.warehouse_id ?? 0);
      return lineWarehouseId(it, headerWh);
    },
    [detail?.warehouse_id, form, record?.warehouse_id],
  );

  /** 换仓后按行仓重载库存与批号（不闪整表 loading） */
  const refreshLineInventory = useCallback(
    async (it: Record<string, unknown>, warehouseId: number) => {
      const lineId = Number(it.id);
      const mid = Number(it.material_id);
      if (!Number.isFinite(lineId) || lineId <= 0 || !Number.isFinite(mid) || mid <= 0) return;
      const whFilter = warehouseId > 0 ? warehouseId : undefined;
      try {
        const stock = await loadAvailableQtyByMaterialId([mid], whFilter);
        setStockQtyByMaterialId((prev) => ({ ...prev, [lineId]: stock[mid] ?? 0 }));
        if (
          isOutboundConfirmBatchLineEnabled(
            outboundType,
            trackingFlags,
            materialMeta[lineId]?.batchManaged,
          )
        ) {
          const batchByMid = await loadBatchOptionsByMaterialId([mid], whFilter, batchOptionLabel);
          setBatchOptionsByMaterialId((prev) => ({ ...prev, [lineId]: batchByMid[mid] ?? [] }));
          form.setFieldValue(`batch_alloc_${lineId}`, undefined);
          form.setFieldValue(`batch_${lineId}`, undefined);
        } else {
          setBatchOptionsByMaterialId((prev) => {
            if (!(lineId in prev)) return prev;
            const next = { ...prev };
            delete next[lineId];
            return next;
          });
        }
      } catch {
        setStockQtyByMaterialId((prev) => ({ ...prev, [lineId]: 0 }));
        setBatchOptionsByMaterialId((prev) => ({ ...prev, [lineId]: [] }));
      }
    },
    [batchOptionLabel, form, materialMeta, outboundType, trackingFlags],
  );

  useEffect(() => {
    if (!open || !activeLines.length) {
      setBatchOptionsByMaterialId({});
      setStockQtyByMaterialId({});
      return;
    }
    const hasAnyMaterial = activeLines.some((x) => {
      const mid = Number(x.material_id);
      return Number.isFinite(mid) && mid > 0;
    });
    if (!hasAnyMaterial) {
      setBatchOptionsByMaterialId({});
      setStockQtyByMaterialId({});
      return;
    }

    let cancelled = false;
    void (async () => {
      const needBatch = activeLines.some((it) =>
        isOutboundConfirmBatchLineEnabled(
          outboundType,
          trackingFlags,
          materialMeta[Number(it.id)]?.batchManaged,
        ),
      );
      setBatchOptionsLoading(needBatch);
      setStockQtyLoading(true);
      try {
        // 按行仓加载：销售出库可换行仓；禁止只用表头仓导致库存不随仓变
        const batchMap: Record<number, InventoryPickOption[]> = {};
        const stockMap: Record<number, number> = {};
        await Promise.all(
          activeLines.map(async (it) => {
            const lineId = Number(it.id);
            const mid = Number(it.material_id);
            if (!Number.isFinite(lineId) || lineId <= 0 || !Number.isFinite(mid) || mid <= 0) return;
            const whFilterRaw = resolveLineWarehouseId(it, lineId);
            const whFilter = whFilterRaw > 0 ? whFilterRaw : undefined;
            const stock = await loadAvailableQtyByMaterialId([mid], whFilter);
            stockMap[lineId] = stock[mid] ?? 0;
            if (
              isOutboundConfirmBatchLineEnabled(
                outboundType,
                trackingFlags,
                materialMeta[lineId]?.batchManaged,
              )
            ) {
              const batchByMid = await loadBatchOptionsByMaterialId(
                [mid],
                whFilter,
                batchOptionLabel,
              );
              batchMap[lineId] = batchByMid[mid] ?? [];
            }
          }),
        );
        if (cancelled) return;
        setStockQtyByMaterialId(stockMap);
        setBatchOptionsByMaterialId(batchMap);
      } catch {
        if (!cancelled) {
          setBatchOptionsByMaterialId({});
          setStockQtyByMaterialId({});
        }
      } finally {
        if (!cancelled) {
          setBatchOptionsLoading(false);
          setStockQtyLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    activeLines,
    materialMeta,
    detail?.id,
    detail?.warehouse_id,
    record?.warehouse_id,
    batchOptionLabel,
    resolveLineWarehouseId,
    trackingFlags,
  ]);

  useEffect(() => {
    if (!open || batchOptionsLoading || !activeLines.length) return;
    const patches: Record<string, unknown> = {};
    for (const it of activeLines) {
      const lineId = Number(it.id);
      const meta = materialMeta[lineId];
      if (!isOutboundConfirmBatchLineEnabled(outboundType, trackingFlags, meta?.batchManaged)) {
        continue;
      }
      const lookupKey = inventoryLookupKey(outboundType, it);
      const opts = batchOptionsByMaterialId[lookupKey] ?? [];
      if (!opts.length) continue;
      const qty = lineOutboundQty(it);

      const currentAlloc = form.getFieldValue(`batch_alloc_${lineId}`) as
        | OutboundBatchAllocation[]
        | undefined;
      if (isValidOutboundBatchAllocations(currentAlloc, opts, qty)) continue;
      const seeded = coerceBatchAllocationsDraft(
        form.getFieldValue(`batch_${lineId}`) ?? it.batch_number,
        qty,
      );
      if (seeded && isValidOutboundBatchAllocations(seeded, opts, qty)) {
        patches[`batch_alloc_${lineId}`] = seeded;
        patches[`batch_${lineId}`] = seeded[0]?.batchNo;
        continue;
      }
      const allNos = opts.map((o) => String(o.value ?? '').trim()).filter(Boolean);
      const fifo = allocateBatchQuantitiesFifo(qty, allNos, opts).filter(
        (a) => Number(a.quantity) > 0,
      );
      if (isValidOutboundBatchAllocations(fifo, opts, qty)) {
        patches[`batch_alloc_${lineId}`] = fifo;
        patches[`batch_${lineId}`] = fifo[0]?.batchNo;
      }
    }
    if (Object.keys(patches).length) {
      form.setFieldsValue(patches);
    }
  }, [open, activeLines, materialMeta, batchOptionsByMaterialId, batchOptionsLoading, form, outboundType, trackingFlags]);

  useEffect(() => {
    if (!open || !activeLines.length) {
      setSerialOptionsByLineId({});
      return;
    }
    const serialLines = activeLines.filter((it) => {
      const lineId = Number(it.id);
      return (
        isMaterialSerialEntryEnabled(trackingFlags, materialMeta[lineId]?.serialManaged) &&
        materialMeta[lineId]?.materialUuid
      );
    });
    if (!serialLines.length) {
      setSerialOptionsByLineId({});
      return;
    }

    let cancelled = false;
    void (async () => {
      setSerialOptionsLoading(true);
      try {
        const next: Record<number, InventoryPickOption[]> = {};
        await Promise.all(
          serialLines.map(async (it) => {
            const lineId = Number(it.id);
            const uuid = materialMeta[lineId]?.materialUuid;
            if (!uuid) return;
            next[lineId] = await loadInStockSerialOptions(uuid);
          }),
        );
        if (!cancelled) setSerialOptionsByLineId(next);
      } catch {
        if (!cancelled) setSerialOptionsByLineId({});
      } finally {
        if (!cancelled) setSerialOptionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, activeLines, materialMeta, trackingFlags]);

  const qtyColumn = (it: Record<string, unknown>) => {
    if (outboundType === 'sales_delivery') {
      return `${it.delivery_quantity ?? ''}${it.material_unit ? ` ${it.material_unit}` : ''}`;
    }
    if (outboundType === 'production_picking') {
      const qty = productionPickingConfirmQty(it);
      return `${qty || ''}${it.material_unit ? ` ${it.material_unit}` : ''}`;
    }
    if (outboundType === 'other_outbound') {
      return `${it.outbound_quantity ?? ''}${it.material_unit ? ` ${it.material_unit}` : ''}`;
    }
    if (outboundType === 'material_borrow') {
      return `${it.borrow_quantity ?? ''}${it.material_unit ? ` ${it.material_unit}` : ''}`;
    }
    return String(it.quantity ?? '—');
  };

  const whId = Number(detail?.warehouse_id ?? record?.warehouse_id ?? 0);
  const whName = String(detail?.warehouse_name ?? record?.warehouse_name ?? '').trim();
  const locOptions = whId > 0 ? locationOptionsByWh[whId] ?? [] : [];

  const columns: ColumnsType<Record<string, unknown>> = useMemo(
    () =>
      filterWarehouseTrackingColumns(
        [
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.lineNo'),
        key: 'idx',
        width: 52,
        align: 'center',
        render: (_: unknown, __: unknown, index: number) => index + 1,
      },
      { title: t('app.kuaizhizao.warehouseOutbound.col.materialCode'), dataIndex: 'material_code', width: 120, ellipsis: true },
      { title: t('app.kuaizhizao.warehouseOutbound.col.materialName'), dataIndex: 'material_name', width: 140, ellipsis: true },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.deliveryQty'),
        key: 'qty',
        width: 110,
        align: 'right',
        render: (_: unknown, it) => qtyColumn(it),
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.stockQty'),
        key: 'stockQty',
        width: 110,
        align: 'right',
        render: (_: unknown, it) => {
          const lookupKey = inventoryLookupKey(outboundType, it);
          const mid = Number(it.material_id);
          if (!Number.isFinite(mid) || mid <= 0) return '—';
          if (stockQtyLoading) return '…';
          const stock = stockQtyByMaterialId[lookupKey];
          if (stock == null) return '—';
          const need = lineOutboundQty(it);
          const unit = String(it.material_unit ?? '').trim();
          const text = `${formatQuantity(stock)}${unit ? ` ${unit}` : ''}`;
          const insufficient = need > 0 && stock < need;
          return (
            <Typography.Text type={insufficient ? 'danger' : undefined} strong={insufficient}>
              {text}
            </Typography.Text>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.warehouseName'),
        key: 'warehouse',
        width: 160,
        ellipsis: true,
        render: (_: unknown, it) => {
          if (outboundType !== 'sales_delivery') {
            return String(it.warehouse_name ?? (whName || '—'));
          }
          const lineId = Number(it.id);
          return (
            <Form.Item
              name={`warehouse_${lineId}`}
              style={{ marginBottom: 0 }}
              rules={[
                {
                  required: true,
                  message: t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse'),
                },
              ]}
            >
              <Select
                size="small"
                style={{ width: '100%', minWidth: 118 }}
                showSearch
                optionFilterProp="label"
                placeholder={t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse')}
                options={warehouseOptions}
                onChange={async (v, option) => {
                  const opt = option as { label?: string; name?: string } | undefined;
                  const name =
                    (typeof opt?.label === 'string' ? opt.label : undefined) ||
                    opt?.name ||
                    warehouseOptions.find((o) => o.value === v)?.name ||
                    '';
                  form.setFieldValue(`warehouse_name_${lineId}`, name);
                  form.setFieldValue(`location_${lineId}`, undefined);
                  form.setFieldValue(`location_code_${lineId}`, '');
                  const nextWh = Number(v);
                  void refreshLineInventory(it, nextWh);
                  if (nextWh > 0 && locationOptionsByWh[nextWh] === undefined) {
                    try {
                      const [opts, hasLoc] = await Promise.all([
                        fetchStorageLocationsForWarehouse(nextWh),
                        probeWarehouseHasLocations(nextWh),
                      ]);
                      setLocationOptionsByWh((prev) => ({ ...prev, [nextWh]: opts }));
                      setWhHasLoc((prev) => ({ ...prev, [nextWh]: hasLoc }));
                    } catch {
                      /* optional */
                    }
                  }
                }}
              />
            </Form.Item>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.location'),
        key: 'location',
        width: 180,
        render: (_: unknown, it) => {
          const lineId = Number(it.id);
          const formWh = Number(form.getFieldValue(`warehouse_${lineId}`) ?? 0);
          const lineWh = formWh > 0 ? formWh : lineWarehouseId(it, whId);
          const lineLocOptions = lineWh > 0 ? locationOptionsByWh[lineWh] ?? [] : locOptions;
          if (lineWh > 0 && whHasLoc[lineWh] === false) {
            return (
              <>
                <Form.Item name={`location_${lineId}`} hidden>
                  <Input />
                </Form.Item>
                <span className="uni-wh-whole-location-auto">
                  {t('app.kuaizhizao.warehouseOutbound.pull.wholeLocationAuto')}
                </span>
              </>
            );
          }
          return (
            <Form.Item
              name={`location_${lineId}`}
              style={{ marginBottom: 0 }}
              rules={[
                {
                  validator: async (_, value) => {
                    if (!(lineWh > 0)) return;
                    const code = form.getFieldValue(`location_code_${lineId}`);
                    const need = await lineLocationSelectionRequired(lineWh, value, code);
                    if (need) {
                      throw new Error(t('app.kuaizhizao.warehouseOutbound.msg.selectLocation'));
                    }
                  },
                },
              ]}
            >
              <Select
                size="small"
                showSearch
                optionFilterProp="label"
                disabled={!(lineWh > 0)}
                placeholder={
                  lineWh > 0
                    ? t('app.kuaizhizao.warehouseOutbound.field.selectLocationPlaceholder')
                    : t('app.kuaizhizao.warehouseOutbound.field.selectWarehouseFirst')
                }
                options={lineLocOptions.map((o) => ({ value: o.value, label: o.label }))}
                onOpenChange={(openSel) => {
                  if (openSel && lineWh > 0 && !locationOptionsByWh[lineWh]?.length) {
                    void fetchStorageLocationsForWarehouse(lineWh).then((opts) =>
                      setLocationOptionsByWh((prev) => ({ ...prev, [lineWh]: opts })),
                    );
                  }
                }}
                onChange={(v) => {
                  const picked = lineLocOptions.find((o) => o.value === v);
                  form.setFieldValue(`location_code_${lineId}`, picked?.code ?? '');
                }}
              />
            </Form.Item>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.batchNo'),
        key: 'batch',
        width: 260,
        render: (_: unknown, it) => {
          const lineId = Number(it.id);
          const meta = materialMeta[lineId];
          if (!isOutboundConfirmBatchLineEnabled(outboundType, trackingFlags, meta?.batchManaged)) {
            return '—';
          }
          const opts = batchOptionsByMaterialId[inventoryLookupKey(outboundType, it)] ?? [];
          const qty = lineOutboundQty(it);
          const materialLabel = [it.material_code, it.material_name].filter(Boolean).join(' - ');
          return (
            <Form.Item
              name={`batch_alloc_${lineId}`}
              style={{ marginBottom: 0 }}
              trigger="onChange"
              getValueFromEvent={(next: OutboundBatchAllocation[]) => next}
            >
              <OutboundBatchAllocationField
                options={opts}
                totalQuantity={qty}
                loading={batchOptionsLoading}
                materialLabel={materialLabel}
              />
            </Form.Item>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.serialNo'),
        key: 'serial',
        width: 200,
        render: (_: unknown, it) => {
          const lineId = Number(it.id);
          const meta = materialMeta[lineId];
          if (!isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged)) return '—';
          const qty = lineOutboundQty(it);
          const opts = serialOptionsByLineId[lineId] ?? [];
          const materialLabel = [it.material_code, it.material_name].filter(Boolean).join(' - ');
          return (
            <Form.Item name={`serial_${lineId}`} style={{ marginBottom: 0 }}>
              <OutboundSerialPickerField
                options={opts}
                maxCount={qty > 0 ? qty : undefined}
                loading={serialOptionsLoading}
                materialLabel={materialLabel}
              />
            </Form.Item>
          );
        },
      },
      ...(outboundType === 'sales_delivery'
        ? ([
            {
              title: t('app.kuaizhizao.warehouseOutbound.oqcReview.colStatus'),
              key: 'oqc',
              width: 200,
              render: (_: unknown, it: Record<string, unknown>) => {
                const lineId = Number(it.id);
                const row = oqcByLineId[lineId];
                if (oqcEnsureLoading && !row) {
                  return t('app.kuaizhizao.warehouseOutbound.oqcReview.loading');
                }
                if (!row?.oqc_required) {
                  return renderOqcOutboundTag(t, row);
                }
                const statusText = !row.inspection_status
                  ? t('app.kuaizhizao.warehouseOutbound.oqcReview.statusNotCreated')
                  : [row.inspection_status, row.quality_status].filter(Boolean).join(' / ');
                return (
                  <Space size={4} wrap>
                    {renderOqcOutboundTag(t, row)}
                    {row.inspection_code ? (
                      <Typography.Link
                        onClick={() => {
                          onClose();
                          navigate(
                            `${OQC_INSPECTION_PATH}?sales_delivery_id=${recordId}${
                              row.inspection_id ? `&oqc_inspection_id=${row.inspection_id}` : ''
                            }`,
                          );
                        }}
                      >
                        {row.inspection_code}
                      </Typography.Link>
                    ) : (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {statusText}
                      </Typography.Text>
                    )}
                  </Space>
                );
              },
            },
          ] as ColumnsType<Record<string, unknown>>)
        : []),
        ],
        trackingFlags,
      ),
    [
      batchOptionsByMaterialId,
      batchOptionsLoading,
      form,
      locationOptionsByWh,
      locOptions,
      materialMeta,
      navigate,
      oqcByLineId,
      oqcEnsureLoading,
      onClose,
      outboundType,
      recordId,
      refreshLineInventory,
      serialOptionsByLineId,
      serialOptionsLoading,
      stockQtyByMaterialId,
      stockQtyLoading,
      t,
      trackingFlags,
      warehouseOptions,
      whId,
      whName,
    ],
  );

  const handleSubmit = async () => {
    if (!record?.id || !record.outbound_type || !detail) return;
    if (oqcBlocksConfirm) {
      messageApi.warning(
        oqcEnsure?.message || t('app.kuaizhizao.warehouseOutbound.oqcReview.blockedHint'),
      );
      return;
    }
    if (record.outbound_type === 'sales_delivery') {
      const operatorPayload = buildInboundConfirmReceiverPayload(operatorHook);
      if (!operatorPayload.receiver_id && !operatorPayload.receiver_name) {
        messageApi.warning(t('app.kuaizhizao.warehouseOutbound.msg.selectOperatorRequired'));
        return;
      }
    }
    if (record.outbound_type === 'production_picking') {
      const operatorPayload = buildInboundConfirmReceiverPayload(operatorHook);
      if (!operatorPayload.receiver_id && !operatorPayload.receiver_name) {
        messageApi.warning(t('app.kuaizhizao.warehouseOutbound.msg.selectPickerRequired'));
        return;
      }
    }
    try {
      await form.validateFields();
    } catch {
      return;
    }
    const vals = form.getFieldsValue(true);
    const negativeStockWarnings: string[] = [];

    for (const it of activeLines) {
      const lineId = Number(it.id);
      const formWh = Number(vals[`warehouse_${lineId}`] ?? 0);
      const lineWh = formWh > 0 ? formWh : lineWarehouseId(it, whId);
      if (!(lineWh > 0)) {
        messageApi.error(
          t('app.kuaizhizao.warehouseOutbound.msg.selectLineWarehouse', {
            material: String(it.material_code || it.material_name || '-'),
          }),
        );
        return;
      }
      const locId = Number(vals[`location_${lineId}`] ?? 0);
      const locCode = String(vals[`location_code_${lineId}`] ?? it.location_code ?? '').trim();
      const needLoc = await lineLocationSelectionRequired(
        lineWh,
        locId > 0 ? locId : undefined,
        locCode,
      );
      if (needLoc) {
        messageApi.error(
          t('app.kuaizhizao.warehouseOutbound.msg.selectLocationForMaterial', {
            material: String(it.material_code || it.material_name || '-'),
          }),
        );
        return;
      }
      const meta = materialMeta[lineId];
      const lookupKey = inventoryLookupKey(outboundType, it);
      const qty = lineOutboundQty(it);
      const opts = batchOptionsByMaterialId[lookupKey] ?? [];

      const batchLine = isOutboundConfirmBatchLineEnabled(
        outboundType,
        trackingFlags,
        meta?.batchManaged,
      );
      const batchStrict = isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged);
      const batchRequired =
        batchStrict || (outboundType === 'sales_delivery' && opts.length > 0);

      if (!batchLine || !batchRequired) {
        const available =
          opts.length > 0
            ? opts.reduce((sum, o) => sum + (Number(o.quantity) || 0), 0)
            : Number(stockQtyByMaterialId[lookupKey] ?? 0);
        if (batchLine && !batchStrict && opts.length > 0) {
          const allocsOptional =
            (vals[`batch_alloc_${lineId}`] as OutboundBatchAllocation[] | undefined) ?? [];
          if (
            allocsOptional.length > 0 &&
            !isValidOutboundBatchAllocations(allocsOptional, opts, qty)
          ) {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.confirm.batchAllocationRequired', {
                material: String(it.material_code ?? ''),
                qty,
                batches: opts.map((o) => o.value).join('、') || '—',
              }),
            );
            return;
          }
        }
        if (qty > 0 && !stockQtyLoading && available < qty) {
          if (allowNegativeInventory) {
            negativeStockWarnings.push(
              t('app.kuaizhizao.warehouseOutbound.confirm.negativeStockLineHint', {
                material: String(it.material_code ?? ''),
                available,
                required: qty,
              }),
            );
          } else {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.confirm.batchQtyInsufficient', {
                material: String(it.material_code ?? ''),
                batch: opts.length ? opts.map((o) => o.value).join('、') : '—',
                available,
                required: qty,
              }),
            );
            return;
          }
        }
        continue;
      }

      const allocs = (vals[`batch_alloc_${lineId}`] as OutboundBatchAllocation[] | undefined) ?? [];
      if (!isValidOutboundBatchAllocations(allocs, opts, qty)) {
        const code = String(it.material_code ?? '');
        if (!opts.length) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchNotInStock', {
              material: code,
              warehouse:
                String(vals[`warehouse_name_${lineId}`] ?? '').trim() ||
                String(it.warehouse_name ?? '').trim() ||
                whName ||
                t('app.kuaizhizao.warehouseOutbound.field.selectWarehouse'),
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
      if (
        isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged) &&
        allocs.filter((a) => Number(a.quantity) > 0).length > 1
      ) {
        messageApi.error(
          t('app.kuaizhizao.warehouseOutbound.confirm.batchSerialMultiNotSupported', {
            material: String(it.material_code ?? ''),
          }),
        );
        return;
      }
      const availableSum = sumBatchAllocationQty(
        opts.map((o) => ({
          batchNo: String(o.value ?? ''),
          quantity: Number(o.quantity) || 0,
        })),
      );
      if (qty > 0 && !stockQtyLoading && availableSum + 1e-6 < qty) {
        if (allowNegativeInventory) {
          negativeStockWarnings.push(
            t('app.kuaizhizao.warehouseOutbound.confirm.negativeStockLineHint', {
              material: String(it.material_code ?? ''),
              available: availableSum,
              required: qty,
            }),
          );
        } else {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchQtyInsufficient', {
              material: String(it.material_code ?? ''),
              batch: opts.map((o) => o.value).join('、'),
              available: availableSum,
              required: qty,
            }),
          );
          return;
        }
      }
    }

    const executeConfirm = async () => {
      const payloadWhName = String(detail.warehouse_name ?? record.warehouse_name ?? whName);
      const operatorPayload =
        record.outbound_type === 'sales_delivery' || record.outbound_type === 'production_picking'
          ? buildInboundConfirmReceiverPayload(operatorHook)
          : {};
      let header:
        | {
            delivery_time?: string;
            deliverer_id?: number;
            deliverer_name?: string;
            picker_id?: number;
            picker_name?: string;
          }
        | undefined;
      if (record.outbound_type === 'sales_delivery') {
        header = {
          ...(documentDate?.isValid()
            ? { delivery_time: toApiBusinessDocumentDateTime(documentDate) }
            : {}),
          deliverer_id: operatorPayload.receiver_id,
          deliverer_name: operatorPayload.receiver_name,
        };
      } else if (record.outbound_type === 'production_picking') {
        header = {
          ...(documentDate?.isValid()
            ? { delivery_time: toApiBusinessDocumentDateTime(documentDate) }
            : {}),
          picker_id: operatorPayload.receiver_id,
          picker_name: operatorPayload.receiver_name,
        };
      }
      const payload = buildOutboundConfirmPayloadFromForm(
        record.outbound_type,
        activeLines,
        vals,
        whId > 0 ? whId : undefined,
        payloadWhName,
        header,
      );

      setSubmitting(true);
      try {
        const id = String(record.id);
        let raw: unknown;
        if (record.outbound_type === 'production_picking') {
          raw = await warehouseApi.productionPicking.confirm(id, payload);
        } else if (record.outbound_type === 'sales_delivery') {
          raw = await warehouseApi.salesDelivery.confirm(id, payload);
        } else if (record.outbound_type === 'other_outbound') {
          raw = await warehouseApi.otherOutbound.confirm(id, payload);
        } else if (record.outbound_type === 'material_borrow') {
          raw = await warehouseApi.materialBorrow.confirm(id, payload);
        } else {
          messageApi.error(t('app.kuaizhizao.warehouseOutbound.confirm.typeNotSupported'));
          return;
        }
        const updated = parseConfirmResult(raw);
        const st = (updated.status ?? '').trim();
        const posted =
          st === '已出库' ||
          st === '已领料' ||
          st === '已完成' ||
          st === 'completed' ||
          st === '已借出';
        if (!posted && record.outbound_type !== 'production_picking') {
          messageApi.error(t('app.kuaizhizao.warehouseOutbound.confirm.notPosted', { status: st || t('app.kuaizhizao.warehouseOutbound.msg.unknownError') }));
        } else {
          messageApi.success(t('app.kuaizhizao.warehouseOutbound.confirm.success'));
        }
        onSuccess();
        onClose();
      } catch (e: unknown) {
        const err = e as { message?: string; response?: { data?: { detail?: string } } };
        messageApi.error(err?.message || err?.response?.data?.detail || t('app.kuaizhizao.warehouseOutbound.confirm.failed'));
      } finally {
        setSubmitting(false);
      }
    };

    if (negativeStockWarnings.length > 0) {
      Modal.confirm({
        title: t('app.kuaizhizao.warehouseOutbound.confirm.negativeStockTitle'),
        content: (
          <div>
            <Typography.Paragraph type="warning" style={{ marginBottom: 8 }}>
              {t('app.kuaizhizao.warehouseOutbound.confirm.negativeStockHint')}
            </Typography.Paragraph>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {negativeStockWarnings.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        ),
        okText: t('app.kuaizhizao.warehouseOutbound.confirm.negativeStockContinue'),
        cancelText: t('common.cancel'),
        onOk: executeConfirm,
      });
      return;
    }

    await executeConfirm();
  };

  const typeLabel = record?.outbound_type
    ? getOutboundIssueTypeLabel(t, record.outbound_type as OutboundIssueType)
    : t('app.kuaizhizao.warehouseOutbound.fallbackDoc');

  const goInspectOqc = () => {
    onClose();
    navigate(`${OQC_INSPECTION_PATH}?sales_delivery_id=${recordId}`);
  };

  return (
    <Modal
      title={`${t('app.kuaizhizao.warehouseOutbound.confirm.title')} — ${typeLabel}`}
      open={open}
      confirmLoading={submitting}
      destroyOnHidden
      width={outboundType === 'sales_delivery' ? 1320 : 1200}
      styles={{ body: { paddingTop: 12, maxHeight: '78vh', overflowY: 'auto' } }}
      onCancel={onClose}
      footer={
        <Space>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          {outboundType === 'sales_delivery' && oqcEnsure?.requires_oqc && oqcBlocksConfirm ? (
            <Button type="primary" onClick={goInspectOqc}>
              {t('app.kuaizhizao.warehouseOutbound.oqcReview.goInspect')}
            </Button>
          ) : null}
          <Button
            type="primary"
            loading={submitting}
            disabled={oqcBlocksConfirm || oqcEnsureLoading}
            onClick={() => void handleSubmit()}
          >
            {t('app.kuaizhizao.warehouseOutbound.action.confirmAndPost')}
          </Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
        {outboundType === 'production_picking' ||
        outboundType === 'sales_delivery' ||
        outboundType === 'other_outbound' ||
        outboundType === 'material_borrow'
          ? t('app.kuaizhizao.warehouseOutbound.confirm.hintMultiBatch')
          : t('app.kuaizhizao.warehouseOutbound.confirm.hint')}
      </Typography.Paragraph>
      {outboundType === 'sales_delivery' ? (
        <Typography.Paragraph type="secondary" style={{ marginBottom: 12, fontSize: 12 }}>
          {t('app.kuaizhizao.warehouseOutbound.confirm.fifoHint')}{' '}
          <Link to="/system/config-center">{t('app.kuaizhizao.warehouseOutbound.confirm.fifoLink')}</Link>。
        </Typography.Paragraph>
      ) : null}
      {outboundType === 'sales_delivery' && oqcEnsure?.created_count ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title={t('app.kuaizhizao.warehouseOutbound.oqcReview.autoCreated', {
            count: oqcEnsure.created_count,
          })}
        />
      ) : null}
      {outboundType === 'sales_delivery' && oqcBlocksConfirm && oqcEnsure?.message ? (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }} title={oqcEnsure.message} />
      ) : null}
      {record ? (
        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          {t('app.kuaizhizao.warehouseOutbound.detail.docNo')}：
          <Typography.Text strong>
            {outboundDocumentCode({
              ...record,
              ...(detail
                ? {
                    picking_code: (detail.picking_code as string | undefined) ?? record.picking_code,
                    delivery_code: (detail.delivery_code as string | undefined) ?? record.delivery_code,
                    outbound_code: (detail.outbound_code as string | undefined) ?? record.outbound_code,
                    borrow_code: (detail.borrow_code as string | undefined) ?? record.borrow_code,
                    issue_code: (detail.issue_code as string | undefined) ?? record.issue_code,
                  }
                : null),
            })}
          </Typography.Text>
        </Typography.Text>
      ) : null}
      {outboundType === 'sales_delivery' || outboundType === 'production_picking' ? (
        <Form layout="vertical" style={{ marginBottom: 12 }} requiredMark={false}>
          <Row gutter={16}>
            <Col xs={24} sm={12} md={8}>
              <Form.Item label={t('app.kuaizhizao.warehouseOutbound.field.documentDate')}>
                <DatePicker
                  style={{ width: '100%' }}
                  value={documentDate}
                  onChange={(v) => setDocumentDate(v ? v.startOf('day') : null)}
                  disabled={loading || submitting}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12} md={8}>
              <OutboundEntryOperatorField
                hook={operatorHook}
                label={
                  outboundType === 'production_picking'
                    ? t('app.kuaizhizao.warehouseOutbound.field.picker')
                    : undefined
                }
              />
            </Col>
          </Row>
        </Form>
      ) : null}
      <Form form={form} component={false}>
        <Table
          size="small"
          loading={loading || oqcEnsureLoading}
          rowKey={(it) => String(it.id ?? `${it.material_id}-${it.material_code}`)}
          columns={columns}
          dataSource={activeLines}
          pagination={false}
          scroll={{
            x: outboundType === 'sales_delivery' ? 1380 : 1180,
            y: Math.min(Math.max(activeLines.length * 52 + 40, 360), 560),
          }}
        />
      </Form>
    </Modal>
  );
};

export default OutboundConfirmPreviewModal;
