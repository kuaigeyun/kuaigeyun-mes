/**
 * 其他入库编辑弹窗（入库 Hub 列表「编辑」）。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App, Button, Input, InputNumber, Space, Table, Typography } from 'antd';
import { ThunderboltOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { SerialNumbersImportTrigger } from '../../../../../components/serial-numbers-import';
import { materialBatchApi, materialSerialApi, MATERIAL_SERIAL_GENERATE_MAX_COUNT } from '../../../../master-data/services/material';
import {
  FormModalTemplate,
  MODAL_CONFIG,
  WAREHOUSE_FORM_DETAIL_TABLE_FRAME_STYLES,
} from '../../../../../components/layout-templates';
import { warehouseApi } from '../../../services/production';
import { formatQuantity } from '../../../../../utils/format';
import { useNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import {
  appendWarehouseLineAmountColumns,
  KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
} from '../shared/warehouseAmountDisplay';
import {
  isInboundEditable,
  inboundUpdateCapabilityReasonMessage,
  type InboundHubOrder,
} from './inboundHubTypes';
import { normalizeInboundHubDetail } from './inboundHubNormalize';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { computeSimpleDocumentLineTotal } from '../../../utils/documentLineAmounts';
import {
  filterWarehouseTrackingColumns,
  isMaterialBatchEntryEnabled,
  isMaterialSerialEntryEnabled,
  useWarehouseTrackingFlags,
} from '../shared/warehouseTrackingFlags';
import {
  enrichInboundFormItemsTracking,
  loadConfirmPreviewMaterialMeta,
  type ConfirmPreviewMaterialMeta,
} from './inboundItemTracking';
import {
  UniWhDropdown,
  UniWhLocationDropdown,
  useWarehouseHasLocations,
  lineLocationSelectionRequired,
} from '../../../../../components/uni-wh-dropdown';
import { getPopupContainerInModal } from '../../../../../utils/modalEventIsolation';
import { DOCUMENT_DETAIL_CONTROL_SIZE } from '../../../components/document-detail-table/documentDetailTable';

const OTHER_INBOUND_HOST_RESOURCE = 'kuaizhizao:other-inbound';

type LineWarehouseState = { id: number; name: string };
type LineLocationState = { id?: number; code: string };

type OtherInboundLineItem = {
  id?: number;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_unit?: string;
  warehouse_id?: number;
  warehouse_name?: string;
  inbound_quantity?: number;
  unit_price?: number;
  location_id?: number;
  location_code?: string;
  batch_number?: string;
  serial_numbers?: string[];
  status?: string;
};

type OtherInboundDetail = InboundHubOrder & {
  inbound_code?: string;
  reason_type?: string;
  reason_desc?: string;
  warehouse_id?: number;
  warehouse_name?: string;
  review_status?: string;
  notes?: string;
  attachments?: unknown;
  items?: OtherInboundLineItem[];
};

export type OtherInboundEditModalProps = {
  open: boolean;
  record: { id?: number; receipt_type?: string } | null;
  onClose: () => void;
  onSuccess?: () => void;
  /** UniTab 编辑页：只渲染表单体，保存由页头触发 */
  embedded?: boolean;
  onSubmittingChange?: (loading: boolean) => void;
  bindPrimarySubmit?: (fn: (() => void) | null) => void;
};

function OtherInboundEditLocationCell({
  rowId,
  materialId,
  warehouseId,
  location,
  onChange,
  t,
}: {
  rowId: number;
  materialId?: number;
  warehouseId?: number;
  location: LineLocationState;
  onChange: (rowId: number, next: LineLocationState) => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const whId = Number(warehouseId) > 0 ? Number(warehouseId) : 0;
  const mid = Number(materialId) > 0 ? Number(materialId) : 0;
  const hasLocations = useWarehouseHasLocations(whId > 0 ? whId : undefined);

  if (hasLocations === false) {
    return (
      <span className="uni-wh-whole-location-auto">
        {t('app.kuaizhizao.warehouseOutbound.pull.wholeLocationAuto')}
      </span>
    );
  }

  return (
    <UniWhLocationDropdown
      warehouseId={whId > 0 ? whId : undefined}
      materialId={mid > 0 ? mid : undefined}
      hostResource={OTHER_INBOUND_HOST_RESOURCE}
      showStock={mid > 0}
      sortByStock={mid > 0}
      allowUnlocatedStockOption={false}
      allowClear={false}
      size={DOCUMENT_DETAIL_CONTROL_SIZE}
      getPopupContainer={getPopupContainerInModal}
      value={location.id}
      disabled={!(whId > 0) || hasLocations === undefined}
      placeholder={
        whId > 0
          ? t('app.kuaizhizao.warehouseOtherInbound.col.location')
          : t('app.kuaizhizao.warehouseOtherInbound.field.selectWarehouseFirst')
      }
      onChange={(value, loc) => {
        onChange(rowId, {
          id: value != null && Number(value) > 0 ? Number(value) : undefined,
          code: loc?.code ?? '',
        });
      }}
    />
  );
}

export const OtherInboundEditModal: React.FC<OtherInboundEditModalProps> = ({
  open,
  record,
  onClose,
  onSuccess,
  embedded = false,
  onSubmittingChange,
  bindPrimarySubmit,
}) => {
  const { t } = useTranslation();
  const quantityDecimals = useNumericPrecisionPlaces('quantity');
  const { message: messageApi } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<OtherInboundDetail | null>(null);
  const [reasonDesc, setReasonDesc] = useState('');
  const [notes, setNotes] = useState('');
  const [editableQuantities, setEditableQuantities] = useState<Record<number, number>>({});
  const [editableUnitPrices, setEditableUnitPrices] = useState<Record<number, number>>({});
  const [editableWarehouse, setEditableWarehouse] = useState<Record<number, LineWarehouseState>>({});
  const [editableLineLocation, setEditableLineLocation] = useState<Record<number, LineLocationState>>({});
  const [editableBatches, setEditableBatches] = useState<Record<number, string>>({});
  const [editableSerials, setEditableSerials] = useState<Record<number, string[]>>({});
  const [lineMaterialMeta, setLineMaterialMeta] = useState<Record<number, ConfirmPreviewMaterialMeta>>({});
  const [generatingBatchRowId, setGeneratingBatchRowId] = useState<number | null>(null);
  const [generatingSerialRowId, setGeneratingSerialRowId] = useState<number | null>(null);
  const trackingFlags = useWarehouseTrackingFlags();

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const modalActive = embedded ? Boolean(record?.id) : open;
  const loadKey =
    modalActive && record?.id && record.receipt_type === 'other_inbound'
      ? String(record.id)
      : null;

  const resetState = useCallback(() => {
    setDetail(null);
    setReasonDesc('');
    setNotes('');
    setEditableQuantities({});
    setEditableUnitPrices({});
    setEditableWarehouse({});
    setEditableLineLocation({});
    setEditableBatches({});
    setEditableSerials({});
    setLineMaterialMeta({});
  }, []);

  const handleLineLocationChange = useCallback((rowId: number, next: LineLocationState) => {
    setEditableLineLocation((prev) => ({ ...prev, [rowId]: next }));
  }, []);

  useEffect(() => {
    if (!embedded && !open) {
      resetState();
      setLoading(false);
    }
  }, [embedded, open, resetState]);

  useEffect(() => {
    if (!loadKey) return;

    let cancelled = false;
    setLoading(true);
    setDetail(null);

    void (async () => {
      try {
        const detailData = (await warehouseApi.otherInbound.get(loadKey)) as OtherInboundDetail;
        const merged = normalizeInboundHubDetail(
          'other_inbound',
          detailData as Record<string, unknown>,
          { id: Number(loadKey), receipt_type: 'other_inbound' },
        ) as OtherInboundDetail;
        if (cancelled) return;
        if (!isInboundEditable(merged)) {
          messageApi.warning(
            inboundUpdateCapabilityReasonMessage(merged, t) || t('common.saveFailed'),
          );
          onCloseRef.current();
          return;
        }
        const enrichedItems = await enrichInboundFormItemsTracking(
          (detailData.items ?? merged.items ?? []) as Record<string, unknown>[],
        );
        setDetail({ ...merged, ...detailData, items: enrichedItems as OtherInboundLineItem[] });
        setReasonDesc(String(detailData.reason_desc ?? '').trim());
        setNotes(String(detailData.notes ?? '').trim());
        const qtyMap: Record<number, number> = {};
        const priceMap: Record<number, number> = {};
        const whMap: Record<number, LineWarehouseState> = {};
        const locMap: Record<number, LineLocationState> = {};
        const batchMap: Record<number, string> = {};
        const serialMap: Record<number, string[]> = {};
        enrichedItems.forEach((it) => {
          if (it?.id == null) return;
          const rid = Number(it.id);
          const line = it as OtherInboundLineItem;
          qtyMap[rid] = Number(line.inbound_quantity ?? 0);
          priceMap[rid] = Number(line.unit_price ?? 0);
          const whId = Number(line.warehouse_id ?? detailData.warehouse_id ?? 0);
          const whName = String(line.warehouse_name ?? detailData.warehouse_name ?? '').trim();
          if (whId > 0) {
            whMap[rid] = { id: whId, name: whName };
          }
          locMap[rid] = {
            id: line.location_id != null && Number(line.location_id) > 0 ? Number(line.location_id) : undefined,
            code: String(line.location_code ?? '').trim(),
          };
          batchMap[rid] = String(line.batch_number ?? '').trim();
          serialMap[rid] = Array.isArray(line.serial_numbers)
            ? line.serial_numbers.map((s) => String(s).trim()).filter(Boolean)
            : [];
        });
        setEditableQuantities(qtyMap);
        setEditableUnitPrices(priceMap);
        setEditableWarehouse(whMap);
        setEditableLineLocation(locMap);
        setEditableBatches(batchMap);
        setEditableSerials(serialMap);
        const meta = await loadConfirmPreviewMaterialMeta(enrichedItems, new Map());
        setLineMaterialMeta(meta);
      } catch (e: unknown) {
        if (cancelled) return;
        const err = e as { message?: string };
        messageApi.error(err?.message || t('app.kuaizhizao.warehouseInbound.msg.loadDetailFailed'));
        onCloseRef.current();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadKey, messageApi, t]);

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleSubmit = async () => {
    if (!detail?.id) return;
    const items = detail.items || [];
    if (!items.length) {
      messageApi.warning(t('app.kuaizhizao.warehouseInbound.msg.noEditableLines'));
      return;
    }
    if (!detail.reason_type) {
      messageApi.error(t('common.saveFailed'));
      return;
    }

    try {
      const mappedItems = [];
      for (const it of items.filter((row) => row.material_id != null)) {
        const rowId = Number(it.id);
        const qty = Number(editableQuantities[rowId] ?? it.inbound_quantity ?? 0);
        if (!(qty > 0)) {
          throw new Error(
            t('app.kuaizhizao.warehouseInbound.msg.actualQtyMustBePositive', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
        const wh = editableWarehouse[rowId];
        if (!wh?.id) {
          throw new Error(t('app.kuaizhizao.warehouseOtherInbound.field.selectWarehouse'));
        }
        const loc = editableLineLocation[rowId] ?? { code: '' };
        const needLoc = await lineLocationSelectionRequired(wh.id, loc.id, loc.code);
        if (needLoc) {
          throw new Error(
            t('app.kuaizhizao.warehouseInbound.msg.selectLocationForMaterial', {
              material: it.material_code || it.material_name || '-',
            }),
          );
        }
        const unitPrice = Number(editableUnitPrices[rowId] ?? it.unit_price ?? 0);
        const meta = lineMaterialMeta[rowId];
        const batchStr = String(editableBatches[rowId] ?? it.batch_number ?? '').trim();
        if (isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged) && !batchStr) {
          throw new Error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchRequired', {
              material: it.material_code || it.material_name || '-',
              batches: '—',
            }),
          );
        }
        const serialList = editableSerials[rowId] ?? [];
        if (isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged)) {
          if (serialList.length !== qty) {
            throw new Error(
              t('app.kuaizhizao.warehouseOutbound.confirm.serialCountMismatch', {
                material: it.material_code || it.material_name || '-',
                expected: qty,
                actual: serialList.length,
              }),
            );
          }
        }
        mappedItems.push({
          material_id: Number(it.material_id),
          material_code: it.material_code || '',
          material_name: it.material_name || '',
          material_unit: it.material_unit || '个',
          warehouse_id: wh.id,
          warehouse_name: wh.name,
          inbound_quantity: qty,
          unit_price: unitPrice,
          total_amount: computeSimpleDocumentLineTotal(qty, unitPrice),
          location_id: loc.id != null && loc.id > 0 ? loc.id : undefined,
          location_code: loc.code || undefined,
          batch_number: batchStr || undefined,
          serial_numbers: serialList.length ? serialList : undefined,
          status: it.status || detail.status || '待入库',
        });
      }

      const firstLineWh = mappedItems.find((row) => Number(row.warehouse_id) > 0);
      setSaving(true);
      await warehouseApi.otherInbound.update(String(detail.id), {
        reason_type: detail.reason_type,
        reason_desc: reasonDesc.trim() || undefined,
        warehouse_id: Number(firstLineWh?.warehouse_id ?? 0),
        warehouse_name: String(firstLineWh?.warehouse_name ?? ''),
        status: detail.status || '待入库',
        review_status: detail.review_status || '待审核',
        notes: notes.trim() || undefined,
        attachments: normalizeDocumentAttachments(detail.attachments),
        items: mappedItems,
      });
      messageApi.success(t('common.saveSuccess'));
      handleClose();
      onSuccess?.();
    } catch (error: unknown) {
      const err = error as { message?: string; response?: { data?: { detail?: string } } };
      messageApi.error(err?.message || err?.response?.data?.detail || t('common.saveFailed'));
    } finally {
      setSaving(false);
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
    const code = String(detail?.inbound_code ?? detail?.receipt_code ?? '').trim();
    return `${t('common.edit')} ${t('app.kuaizhizao.warehouseInbound.receiptType.other_inbound')}${code ? ` - ${code}` : ''}`;
  }, [detail?.inbound_code, detail?.receipt_code, t]);

  const handleGenerateBatch = async (rowId: number, materialUuid: string | undefined) => {
    if (!materialUuid) return;
    setGeneratingBatchRowId(rowId);
    try {
      const res = await materialBatchApi.generate(materialUuid, {});
      setEditableBatches((prev) => ({ ...prev, [rowId]: res.batch_no }));
      messageApi.success(t('app.kuaizhizao.warehouseOtherInbound.msg.batchGenerated'));
    } catch (e: unknown) {
      const err = e as { message?: string };
      messageApi.error(err?.message || t('app.kuaizhizao.warehouseOtherInbound.msg.batchGenerateFailed'));
    } finally {
      setGeneratingBatchRowId(null);
    }
  };

  const handleGenerateSerials = async (rowId: number, qty: number, materialUuid: string | undefined) => {
    if (!materialUuid || !(qty > 0)) return;
    const count = Math.min(Math.floor(qty), MATERIAL_SERIAL_GENERATE_MAX_COUNT);
    setGeneratingSerialRowId(rowId);
    try {
      const res = await materialSerialApi.generate(materialUuid, count, {});
      setEditableSerials((prev) => ({ ...prev, [rowId]: res.serial_nos }));
      messageApi.success(t('app.kuaizhizao.warehouseInbound.msg.serialGenerated', { count: res.count }));
    } catch (e: unknown) {
      const err = e as { message?: string };
      messageApi.error(err?.message || t('app.kuaizhizao.warehouseInbound.msg.serialGenerateFailed'));
    } finally {
      setGeneratingSerialRowId(null);
    }
  };

  const lineColumns = useMemo(
    () =>
      filterWarehouseTrackingColumns(
        appendWarehouseLineAmountColumns(
          [
            {
              title: t('app.kuaizhizao.warehouseInbound.col.materialCode'),
              dataIndex: 'material_code',
              width: 120,
              ellipsis: true,
            },
            {
              title: t('app.kuaizhizao.warehouseInbound.col.materialName'),
              dataIndex: 'material_name',
              width: 150,
              ellipsis: true,
            },
            {
              title: t('app.kuaizhizao.warehouseOtherInbound.col.inboundQty'),
              dataIndex: 'inbound_quantity',
              width: 140,
              align: 'right' as const,
              render: (_: unknown, row: OtherInboundLineItem) => {
                if (row.id == null) return formatQuantity(row.inbound_quantity);
                const rid = Number(row.id);
                return (
                  <InputNumber
                    min={0.01}
                    precision={quantityDecimals}
                    value={editableQuantities[rid] ?? Number(row.inbound_quantity ?? 0)}
                    onChange={(v) =>
                      setEditableQuantities((prev) => ({ ...prev, [rid]: Number(v) || 0 }))
                    }
                    style={{ width: 110 }}
                    size="small"
                  />
                );
              },
            },
            {
              title: t('app.kuaizhizao.warehouseOtherInbound.col.unitPrice'),
              dataIndex: 'unit_price',
              width: 120,
              align: 'right' as const,
              render: (_: unknown, row: OtherInboundLineItem) => {
                if (row.id == null) return formatQuantity(row.unit_price);
                const rid = Number(row.id);
                return (
                  <InputNumber
                    min={0}
                    precision={2}
                    value={editableUnitPrices[rid] ?? Number(row.unit_price ?? 0)}
                    onChange={(v) =>
                      setEditableUnitPrices((prev) => ({ ...prev, [rid]: Number(v) || 0 }))
                    }
                    style={{ width: 100 }}
                    size="small"
                  />
                );
              },
            },
            {
              title: t('common.unit'),
              dataIndex: 'material_unit',
              width: 72,
              render: (_: unknown, row: OtherInboundLineItem) => row.material_unit || '-',
            },
            {
              title: t('app.kuaizhizao.warehouseOtherInbound.col.warehouse'),
              dataIndex: 'warehouse_id',
              width: 200,
              render: (_: unknown, row: OtherInboundLineItem) => {
                if (row.id == null) return row.warehouse_name || '—';
                const rid = Number(row.id);
                const wh = editableWarehouse[rid];
                return (
                  <UniWhDropdown
                    size={DOCUMENT_DETAIL_CONTROL_SIZE}
                    hostResource={OTHER_INBOUND_HOST_RESOURCE}
                    materialId={Number(row.material_id) > 0 ? Number(row.material_id) : undefined}
                    showStock={Number(row.material_id) > 0}
                    sortByStock={Number(row.material_id) > 0}
                    value={wh?.id}
                    placeholder={t('app.kuaizhizao.warehouseOtherInbound.field.selectWarehouse')}
                    getPopupContainer={getPopupContainerInModal}
                    onChange={(id, warehouse) => {
                      const whId = Number(warehouse?.id ?? id ?? 0);
                      if (!(whId > 0)) return;
                      setEditableWarehouse((prev) => ({
                        ...prev,
                        [rid]: {
                          id: whId,
                          name: String(warehouse?.name ?? prev[rid]?.name ?? ''),
                        },
                      }));
                      setEditableLineLocation((prev) => ({
                        ...prev,
                        [rid]: { code: '' },
                      }));
                    }}
                  />
                );
              },
            },
            {
              title: t('app.kuaizhizao.warehouseOtherInbound.col.location'),
              dataIndex: 'location_code',
              width: 180,
              render: (_: unknown, row: OtherInboundLineItem) => {
                if (row.id == null) return row.location_code || '—';
                const rid = Number(row.id);
                const wh = editableWarehouse[rid];
                const loc = editableLineLocation[rid] ?? { code: String(row.location_code ?? '') };
                return (
                  <OtherInboundEditLocationCell
                    rowId={rid}
                    materialId={row.material_id}
                    warehouseId={wh?.id}
                    location={loc}
                    onChange={handleLineLocationChange}
                    t={t}
                  />
                );
              },
            },
            {
              title: t('app.kuaizhizao.warehouseOtherInbound.col.batchNo'),
              dataIndex: 'batch_number',
              width: 130,
              render: (_: unknown, row: OtherInboundLineItem) => {
                if (row.id == null) return row.batch_number || '—';
                const rid = Number(row.id);
                const meta = lineMaterialMeta[rid];
                if (!isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) return '—';
                return (
                  <Space size={2}>
                    <Input
                      size="small"
                      style={{ width: 96 }}
                      value={editableBatches[rid] ?? ''}
                      onChange={(e) =>
                        setEditableBatches((prev) => ({ ...prev, [rid]: e.target.value }))
                      }
                    />
                    <Button
                      type="link"
                      size="small"
                      icon={<ThunderboltOutlined />}
                      loading={generatingBatchRowId === rid}
                      onClick={() => void handleGenerateBatch(rid, meta?.materialUuid)}
                      style={{ padding: 0 }}
                    />
                  </Space>
                );
              },
            },
            {
              title: t('app.kuaizhizao.warehouseOtherInbound.col.serialNo'),
              dataIndex: 'serial_numbers',
              width: 150,
              render: (_: unknown, row: OtherInboundLineItem) => {
                if (row.id == null) return '—';
                const rid = Number(row.id);
                const meta = lineMaterialMeta[rid];
                if (!isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged)) return '—';
                const qty = Number(editableQuantities[rid] ?? row.inbound_quantity ?? 0);
                return (
                  <SerialNumbersImportTrigger
                    serials={editableSerials[rid] ?? []}
                    expectedCount={qty > 0 ? qty : undefined}
                    materialLabel={row.material_code || row.material_name}
                    generateLoading={generatingSerialRowId === rid}
                    onSerialsChange={(next) => setEditableSerials((prev) => ({ ...prev, [rid]: next }))}
                    onGenerate={() => void handleGenerateSerials(rid, qty, meta?.materialUuid)}
                  />
                );
              },
            },
          ],
          t,
          false,
          KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
          -3,
        ),
        trackingFlags,
      ),
    [
      editableBatches,
      editableLineLocation,
      editableQuantities,
      editableSerials,
      editableUnitPrices,
      editableWarehouse,
      generatingBatchRowId,
      generatingSerialRowId,
      handleLineLocationChange,
      lineMaterialMeta,
      quantityDecimals,
      t,
      trackingFlags,
    ],
  );

  const formBody = (
    <>
      <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
        {t('app.kuaizhizao.warehouseOtherInbound.col.reasonType')}：{detail?.reason_type ?? '-'}
      </Typography.Text>
      <div style={{ marginBottom: 12 }}>
        <Typography.Text style={{ display: 'block', marginBottom: 4 }}>
          {t('app.kuaizhizao.warehouseOtherInbound.field.reasonDesc')}
        </Typography.Text>
        <Input.TextArea
          value={reasonDesc}
          onChange={(e) => setReasonDesc(e.target.value)}
          rows={2}
          placeholder={t('app.kuaizhizao.warehouseOtherInbound.field.optional')}
        />
      </div>
      <div style={{ marginBottom: 16 }}>
        <Typography.Text style={{ display: 'block', marginBottom: 4 }}>
          {t('common.notes')}
        </Typography.Text>
        <Input.TextArea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder={t('app.kuaizhizao.warehouseOtherInbound.field.optional')}
        />
      </div>
      <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
        {t('app.kuaizhizao.warehouseInbound.section.detailInfo')}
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
          columns={lineColumns}
          scroll={{ x: 'max-content' }}
          style={{ width: '100%', margin: 0 }}
        />
      </div>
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

export default OtherInboundEditModal;