/**
 * 工序委外「工序发料」：仓库 / 库位 / 批号确认后发料并开工（对齐委外工单取单发料）
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, DatePicker, Modal, Spin, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { MODAL_CONFIG } from '../../../components/layout-templates';
import { warehouseApi as masterWarehouseApi } from '../../master-data/services/warehouse';
import { outsourceOrderApi } from '../services/production';
import { getApiErrorMessage } from '../../../utils/errorHandler';
import { toApiBusinessDocumentDateTime } from '../../../utils/formDate';
import OutsourceIssueFormContent, {
  type OutsourceIssueLine,
  type OutsourceIssueWorkOrderBrief,
} from './OutsourceIssueFormContent';
import {
  OutboundEntryOperatorField,
  OutboundEntryRemarksSection,
  mapWarehouseSelectOptions,
  useOutboundOperatorSelect,
} from '../pages/warehouse-management/outbound/outboundEntryShared';
import {
  loadAvailableQtyByMaterialWarehouse,
  loadBatchOptionsByMaterialId,
  type InventoryPickOption,
} from '../pages/warehouse-management/outbound/outboundConfirmInventoryOptions';
import { isValidOutboundBatchAllocations } from '../pages/warehouse-management/outbound/outboundBatchAllocation';
import { lineLocationSelectionRequired } from '../../../components/uni-wh-dropdown';
import {
  isMaterialBatchEntryEnabled,
  useWarehouseTrackingFlags,
} from '../pages/warehouse-management/shared/warehouseTrackingFlags';
import {
  loadConfirmPreviewMaterialMeta,
  type ConfirmPreviewMaterialMeta,
} from '../pages/warehouse-management/inbound/inboundItemTracking';
import type { OutsourceOrderProgressRecord } from './OutsourceOrderProgressKit';

type Props = {
  open: boolean;
  record: OutsourceOrderProgressRecord | null;
  onClose: () => void;
  onSaved: (record: OutsourceOrderProgressRecord) => void;
  t: TFunction;
};

function mapPreviewLines(raw: Record<string, unknown>[]): OutsourceIssueLine[] {
  return raw.map((line) => {
    const materialId = Number(line.materialId ?? line.material_id);
    const pending = Number(line.pendingQuantity ?? line.pending_quantity ?? 0);
    return {
      key: materialId,
      materialId,
      materialCode: String(line.materialCode ?? line.material_code ?? ''),
      materialName: String(line.materialName ?? line.material_name ?? ''),
      unit: String(line.unit ?? ''),
      requiredQuantity: Number(line.requiredQuantity ?? line.required_quantity ?? 0),
      issuedQuantity: Number(line.issuedQuantity ?? line.issued_quantity ?? 0),
      pendingQuantity: pending,
      availableQuantity: 0,
      issueQuantity: pending > 0 ? pending : 0,
    };
  });
}

export function OutsourceOrderProcessIssueModal({ open, record, onClose, onSaved, t }: Props) {
  const trackingFlags = useWarehouseTrackingFlags();
  const operatorHook = useOutboundOperatorSelect();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [warehouseOptions, setWarehouseOptions] = useState<
    { label: string; value: number; name: string }[]
  >([]);
  const [issueLines, setIssueLines] = useState<OutsourceIssueLine[]>([]);
  const [previewMessage, setPreviewMessage] = useState<string | null>(null);
  const [allowManualLines, setAllowManualLines] = useState(true);
  const [workOrderBrief, setWorkOrderBrief] = useState<OutsourceIssueWorkOrderBrief>({});
  const [notes, setNotes] = useState('');
  const [issueTime, setIssueTime] = useState<Dayjs | null>(null);
  const [stockByMaterialWh, setStockByMaterialWh] = useState<Record<number, Record<number, number>>>({});
  const [stockByWhStatus, setStockByWhStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [lineMaterialMeta, setLineMaterialMeta] = useState<Record<number, ConfirmPreviewMaterialMeta>>({});
  const [batchOptionsByMaterialId, setBatchOptionsByMaterialId] = useState<
    Record<number, InventoryPickOption[]>
  >({});
  const [batchLoadingMaterialId, setBatchLoadingMaterialId] = useState<number | null>(null);

  const pickMaterialIdsKey = useMemo(
    () =>
      [
        ...new Set(
          issueLines
            .map((line) => line.materialId)
            .filter((id) => Number.isFinite(id) && id > 0),
        ),
      ]
        .sort((a, b) => a - b)
        .join(','),
    [issueLines],
  );

  const resetState = useCallback(() => {
    setIssueLines([]);
    setPreviewMessage(null);
    setNotes('');
    setIssueTime(null);
    setWorkOrderBrief({});
    setStockByMaterialWh({});
    setStockByWhStatus('idle');
    setLineMaterialMeta({});
    setBatchOptionsByMaterialId({});
  }, []);

  useEffect(() => {
    if (!open || record?.id == null) {
      resetState();
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const [whRes, preview] = await Promise.all([
          masterWarehouseApi.list({ is_active: true, limit: 500 }),
          outsourceOrderApi.issuePreview(String(record.id)),
        ]);
        if (cancelled) return;
        setWarehouseOptions(mapWarehouseSelectOptions(whRes));
        setPreviewMessage(preview?.message ?? null);
        setAllowManualLines(preview?.allow_manual_lines !== false);
        setWorkOrderBrief({
          code: String(preview?.outsource_order_code ?? record.code ?? ''),
          product_name: String(preview?.product_name ?? ''),
          quantity: Number(preview?.quantity ?? record.outsource_quantity ?? 0),
        });
        const mapped = mapPreviewLines((preview?.lines ?? []) as Record<string, unknown>[]);
        setIssueLines(mapped);
        setLineMaterialMeta(
          await loadConfirmPreviewMaterialMeta(
            mapped.map((line) => ({
              id: line.materialId,
              material_id: line.materialId,
              material_code: line.materialCode,
            })),
          ),
        );
        setIssueTime(dayjs().startOf('day'));
      } catch (error: unknown) {
        if (!cancelled) {
          Modal.error({
            title: t('common.loadFailed'),
            content: getApiErrorMessage(error, t('app.kuaizhizao.outsourceOrder.processIssueFailed')),
          });
          onClose();
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, onClose, record?.code, record?.id, record?.outsource_quantity, resetState, t]);

  useEffect(() => {
    const mids = pickMaterialIdsKey
      .split(',')
      .map((s) => Number(s))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!open || !mids.length) {
      setStockByMaterialWh({});
      setStockByWhStatus('idle');
      return;
    }
    let cancelled = false;
    setStockByWhStatus('loading');
    void loadAvailableQtyByMaterialWarehouse(mids)
      .then((map) => {
        if (!cancelled) {
          setStockByMaterialWh(map);
          setStockByWhStatus('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStockByMaterialWh({});
          setStockByWhStatus('idle');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, pickMaterialIdsKey]);

  useEffect(() => {
    if (stockByWhStatus !== 'ready') return;
    setIssueLines((prev) =>
      prev.map((line) => {
        const whId = Number(line.warehouseId ?? 0);
        if (!(whId > 0)) return line;
        const available = Number(stockByMaterialWh[line.materialId]?.[whId] ?? 0);
        if (available === line.availableQuantity) return line;
        return { ...line, availableQuantity: available };
      }),
    );
  }, [stockByMaterialWh, stockByWhStatus]);

  const ensureBatchOptionsForLine = useCallback(async (materialId: number, warehouseId: number) => {
    setBatchLoadingMaterialId(materialId);
    try {
      const map = await loadBatchOptionsByMaterialId([materialId], warehouseId);
      setBatchOptionsByMaterialId((prev) => ({ ...prev, ...map }));
    } finally {
      setBatchLoadingMaterialId(null);
    }
  }, []);

  const handleBatchSetWarehouse = useCallback(
    (warehouseId: number) => {
      if (!(warehouseId > 0) || !issueLines.length) return;
      setIssueLines((prev) =>
        prev.map((line) => {
          const available =
            stockByWhStatus === 'ready'
              ? Number(stockByMaterialWh[line.materialId]?.[warehouseId] ?? 0)
              : line.availableQuantity;
          return { ...line, warehouseId, availableQuantity: available };
        }),
      );
    },
    [issueLines.length, stockByMaterialWh, stockByWhStatus],
  );

  const handleOk = async () => {
    if (record?.id == null) return;
    const activeLines = issueLines.filter((line) => line.issueQuantity > 0);
    if (!activeLines.length) {
      Modal.warning({ title: t('app.kuaizhizao.warehouseOutbound.entry.fillIssueQty') });
      return;
    }

    for (const line of activeLines) {
      const whId = Number(line.warehouseId ?? 0);
      const materialLabel = line.materialName || line.materialCode || String(line.materialId);
      if (!(whId > 0)) {
        Modal.error({
          content: t('app.kuaizhizao.warehouseOutbound.msg.selectLineWarehouse', { material: materialLabel }),
        });
        return;
      }
      const whOpt = warehouseOptions.find((o) => o.value === whId);
      if (!whOpt) {
        Modal.error({
          content: t('app.kuaizhizao.warehouseOutbound.msg.selectLineWarehouse', { material: materialLabel }),
        });
        return;
      }
      const needLoc = await lineLocationSelectionRequired(whId, line.locationId, line.locationCode);
      if (needLoc) {
        Modal.error({
          content: t('app.kuaizhizao.warehouseOutbound.msg.selectLocationForMaterial', { material: materialLabel }),
        });
        return;
      }
      const meta = lineMaterialMeta[line.materialId];
      if (isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) {
        const opts = batchOptionsByMaterialId[line.materialId] ?? [];
        const allocs = (line.batchAllocations ?? []).filter(
          (a) => String(a.batchNo).trim() && Number(a.quantity) > 0,
        );
        const fromSingle =
          !allocs.length && String(line.batchNumber ?? '').trim()
            ? [{ batchNo: String(line.batchNumber).trim(), quantity: line.issueQuantity }]
            : allocs;
        if (!isValidOutboundBatchAllocations(fromSingle, opts, line.issueQuantity)) {
          Modal.error({
            content: t('app.kuaizhizao.warehouseOutbound.confirm.batchAllocationRequired', {
              material: materialLabel,
              qty: line.issueQuantity,
              batches: opts.map((o) => o.value).join('、') || '—',
            }),
          });
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      await outsourceOrderApi.issueBatch(record.id, {
        outsource_order_id: record.id,
        outsource_order_code: String(record.code ?? workOrderBrief.code ?? ''),
        ...(issueTime?.isValid() ? { issued_at: toApiBusinessDocumentDateTime(issueTime) } : {}),
        issued_by: operatorHook.receiverId,
        issued_by_name: operatorHook.receiverName.trim() || undefined,
        remarks: notes.trim() || undefined,
        lines: activeLines.flatMap((line) => {
          const whId = Number(line.warehouseId);
          const whOpt = warehouseOptions.find((o) => o.value === whId)!;
          const base = {
            material_id: line.materialId,
            material_code: line.materialCode,
            material_name: line.materialName,
            unit: line.unit,
            warehouse_id: whId,
            warehouse_name: whOpt.name,
            location_id: line.locationId,
            location_name: line.locationCode?.trim() || undefined,
          };
          const allocs = (line.batchAllocations ?? []).filter(
            (a) => String(a.batchNo).trim() && Number(a.quantity) > 0,
          );
          if (allocs.length > 1) {
            return allocs.map((a) => ({
              ...base,
              quantity: a.quantity,
              batch_number: a.batchNo,
            }));
          }
          return [
            {
              ...base,
              quantity: line.issueQuantity,
              batch_number: allocs[0]?.batchNo || line.batchNumber?.trim() || undefined,
            },
          ];
        }),
      });
      const refreshed = await outsourceOrderApi.get(String(record.id));
      onSaved(refreshed as OutsourceOrderProgressRecord);
      onClose();
    } catch (error: unknown) {
      Modal.error({
        content: getApiErrorMessage(error, t('app.kuaizhizao.outsourceOrder.processIssueFailed')),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      {...MODAL_CONFIG}
      width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
      title={t('app.kuaizhizao.outsourceOrder.processIssueModalTitle', {
        code: record?.code ?? '',
      })}
      open={open}
      onCancel={onClose}
      onOk={() => void handleOk()}
      confirmLoading={submitting}
      destroyOnHidden
    >
      {loading ? (
        <div style={{ textAlign: 'center', padding: 48 }}>
          <Spin />
        </div>
      ) : (
        <>
          {previewMessage ? (
            <Alert type="info" title={previewMessage} style={{ marginBottom: 12 }} />
          ) : null}
          <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
            {t('app.kuaizhizao.outsourceOrder.processIssueBatchHint')}
          </Typography.Text>
          <OutboundEntryOperatorField hook={operatorHook} />
          <DatePicker
            value={issueTime}
            onChange={(v) => setIssueTime(v)}
            style={{ width: '100%', marginBottom: 12 }}
            placeholder={t('app.kuaizhizao.warehouseOutbound.field.documentDate')}
          />
          <OutsourceIssueFormContent
            workOrder={workOrderBrief}
            lines={issueLines}
            onLinesChange={setIssueLines}
            allowManualLines={allowManualLines}
            warehouseOptions={warehouseOptions}
            stockByMaterialWh={stockByMaterialWh}
            stockByWhStatus={stockByWhStatus}
            onBatchSetWarehouse={handleBatchSetWarehouse}
            trackingFlags={trackingFlags}
            lineMaterialMeta={lineMaterialMeta}
            batchOptionsByMaterialId={batchOptionsByMaterialId}
            batchLoadingMaterialId={batchLoadingMaterialId}
            onEnsureBatchOptions={ensureBatchOptionsForLine}
          />
          <OutboundEntryRemarksSection value={notes} onChange={setNotes} />
        </>
      )}
    </Modal>
  );
}