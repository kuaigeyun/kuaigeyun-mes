import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { App, Col, DatePicker, Empty, Form, Input, Modal, Row, Spin, Table } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { MODAL_CONFIG } from '../../../../../components/layout-templates';
import { warehouseApi } from '../../../services/production';
import { formatApiErrorDetail } from '../../../../../services/api';
import { toApiBusinessDocumentDateTime } from '../../../../../utils/formDate';
import {
  buildInboundConfirmReceiverPayload,
  InboundEntryReceiverField,
  resolveInboundConfirmReceiverFromDetail,
  useInboundReceiverSelect,
} from '../inbound/inboundEntryShared';
import {
  filterWarehouseTrackingColumns,
  isMaterialBatchEntryEnabled,
  isMaterialSerialEntryEnabled,
  useWarehouseTrackingFlags,
} from '../shared/warehouseTrackingFlags';
import { prefetchInboundConfirmBatchNumbers } from '../shared/prefetchInboundConfirmBatchNumbers';
import {
  loadConfirmPreviewMaterialMeta,
  type ConfirmPreviewMaterialMeta,
} from '../inbound/inboundItemTracking';
import { SerialNumbersImportTrigger } from '../../../../../components/serial-numbers-import';
import { materialSerialApi, MATERIAL_SERIAL_GENERATE_MAX_COUNT } from '../../../../master-data/services/material';

export type OtherInboundConfirmPreviewModalProps = {
  open: boolean;
  inboundId: number | null;
  inboundCode?: string;
  onClose: () => void;
  onSuccess: () => void;
};

type LineRow = {
  id: number;
  material_code?: string;
  material_name?: string;
  inbound_quantity?: number;
  batch_number?: string;
};

export const OtherInboundConfirmPreviewModal: React.FC<OtherInboundConfirmPreviewModalProps> = ({
  open,
  inboundId,
  inboundCode,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const trackingFlags = useWarehouseTrackingFlags();
  const receiverHook = useInboundReceiverSelect();
  const { restoreReceiver } = receiverHook;
  const restoreReceiverRef = useRef(restoreReceiver);
  restoreReceiverRef.current = restoreReceiver;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lines, setLines] = useState<LineRow[]>([]);
  const [warehouseName, setWarehouseName] = useState('');
  const [documentDate, setDocumentDate] = useState<Dayjs | null>(null);
  const [batchByLineId, setBatchByLineId] = useState<Record<number, string>>({});
  const [serialByLineId, setSerialByLineId] = useState<Record<number, string[]>>({});
  const [materialMeta, setMaterialMeta] = useState<Record<number, ConfirmPreviewMaterialMeta>>({});
  const [generatingSerialLineId, setGeneratingSerialLineId] = useState<number | null>(null);

  const reset = useCallback(() => {
    setLoading(false);
    setSubmitting(false);
    setLines([]);
    setWarehouseName('');
    setDocumentDate(null);
    setBatchByLineId({});
    setSerialByLineId({});
    setMaterialMeta({});
    setGeneratingSerialLineId(null);
    restoreReceiverRef.current({});
  }, []);

  useEffect(() => {
    if (!open || inboundId == null || inboundId <= 0) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLines([]);
      try {
        const detail = (await warehouseApi.otherInbound.get(String(inboundId))) as Record<string, unknown>;
        if (cancelled) return;
        const items = (Array.isArray(detail.items) ? detail.items : []) as LineRow[];
        setLines(items.filter((it) => it.id != null));
        setWarehouseName(String(detail.warehouse_name || ''));
        restoreReceiverRef.current(resolveInboundConfirmReceiverFromDetail(detail));
        const rawDate = detail.receipt_time ?? detail.created_at;
        if (rawDate != null && String(rawDate).trim()) {
          const parsed = dayjs(String(rawDate));
          setDocumentDate(parsed.isValid() ? parsed.startOf('day') : null);
        } else {
          setDocumentDate(null);
        }
        const initialBatch: Record<number, string> = {};
        const initialSerial: Record<number, string[]> = {};
        const qtyMap: Record<number, number> = {};
        for (const it of items) {
          if (it.id == null) continue;
          const id = Number(it.id);
          initialBatch[id] = String(it.batch_number ?? '').trim();
          qtyMap[id] = Number(it.inbound_quantity ?? 0);
          const serials = (it as { serial_numbers?: string[] }).serial_numbers;
          if (Array.isArray(serials) && serials.length) initialSerial[id] = serials;
        }
        const meta = await loadConfirmPreviewMaterialMeta(items);
        const batchPrefilled = await prefetchInboundConfirmBatchNumbers(items, initialBatch);
        if (cancelled) return;
        setMaterialMeta(meta);
        setBatchByLineId(batchPrefilled);
        setSerialByLineId(initialSerial);
      } catch (err: unknown) {
        const e = err as { message?: string; response?: { data?: { detail?: unknown } } };
        messageApi.error(
          formatApiErrorDetail(e?.response?.data?.detail) ||
            e?.message ||
            t('app.kuaizhizao.warehouseOtherInbound.msg.loadDetailFailed'),
        );
        onCloseRef.current();
        reset();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, inboundId, messageApi, reset, t]);

  const handleGenerateSerial = useCallback(
    async (lineId: number, qty: number) => {
      const meta = materialMeta[lineId];
      if (!meta?.materialUuid || qty <= 0) return;
      const count = Math.floor(qty);
      if (count > MATERIAL_SERIAL_GENERATE_MAX_COUNT) {
        messageApi.warning(
          t('app.kuaizhizao.warehouseInbound.msg.serialGenerateFailed'),
        );
        return;
      }
      setGeneratingSerialLineId(lineId);
      try {
        const res = await materialSerialApi.generate(meta.materialUuid, count, {
          ruleId: meta.defaultSerialRuleId ?? undefined,
        });
        if (res?.serial_nos?.length) {
          setSerialByLineId((prev) => ({ ...prev, [lineId]: res.serial_nos }));
        }
      } catch (e: unknown) {
        const err = e as { message?: string };
        messageApi.error(err?.message || t('app.kuaizhizao.warehouseOtherInbound.msg.serialGenerateFailed'));
      } finally {
        setGeneratingSerialLineId(null);
      }
    },
    [materialMeta, messageApi, t],
  );

  const columns = useMemo(
    () =>
      filterWarehouseTrackingColumns(
        [
          {
            title: t('app.kuaizhizao.warehouseOtherInbound.col.materialCode'),
            dataIndex: 'material_code',
            width: 120,
            ellipsis: true,
          },
          {
            title: t('app.kuaizhizao.warehouseOtherInbound.col.materialName'),
            dataIndex: 'material_name',
            width: 160,
            ellipsis: true,
          },
          {
            title: t('common.quantity'),
            dataIndex: 'inbound_quantity',
            width: 100,
            align: 'right' as const,
            render: (v: unknown) => Number(v ?? 0),
          },
          {
            key: 'batch_number',
            dataIndex: 'batch_number',
            title: t('app.kuaizhizao.warehouseOtherInbound.col.batchNo'),
            width: 140,
            render: (_: unknown, row: LineRow) => {
              const rid = Number(row.id);
              const meta = materialMeta[rid];
              const batchStrict = isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged);
              return (
                <Input
                  size="small"
                  placeholder={
                    batchStrict
                      ? undefined
                      : t('app.kuaizhizao.warehouseInbound.field.optional')
                  }
                  value={batchByLineId[rid] ?? ''}
                  onChange={(e) =>
                    setBatchByLineId((prev) => ({ ...prev, [rid]: e.target.value }))
                  }
                  disabled={loading || submitting}
                />
              );
            },
          },
          {
            key: 'serial_numbers',
            dataIndex: 'serial_numbers',
            title: t('app.kuaizhizao.warehouseOtherInbound.col.serialNo'),
            width: 200,
            render: (_: unknown, row: LineRow) => {
              const rid = Number(row.id);
              const meta = materialMeta[rid];
              if (!isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged)) return '—';
              const qty = Number(row.inbound_quantity ?? 0);
              const serials = serialByLineId[rid] ?? [];
              return (
                <SerialNumbersImportTrigger
                  serials={serials}
                  expectedCount={qty > 0 ? qty : undefined}
                  materialLabel={row.material_code || row.material_name}
                  generateLoading={generatingSerialLineId === rid}
                  onSerialsChange={(next) =>
                    setSerialByLineId((prev) => ({ ...prev, [rid]: next }))
                  }
                  onGenerate={
                    qty > 0 && !loading
                      ? () => void handleGenerateSerial(rid, qty)
                      : undefined
                  }
                />
              );
            },
          },
          {
            title: t('app.kuaizhizao.warehouseOtherInbound.col.warehouse'),
            key: 'warehouse',
            width: 140,
            ellipsis: true,
            render: () => warehouseName || '—',
          },
        ],
        trackingFlags,
      ),
    [
      batchByLineId,
      generatingSerialLineId,
      handleGenerateSerial,
      loading,
      materialMeta,
      serialByLineId,
      submitting,
      t,
      trackingFlags,
      warehouseName,
    ],
  );

  const handleSubmit = async () => {
    if (inboundId == null || inboundId <= 0) return;
    const receiverPayload = buildInboundConfirmReceiverPayload(receiverHook);
    if (!receiverPayload.receiver_id && !receiverPayload.receiver_name) {
      messageApi.warning(t('app.kuaizhizao.warehouseInbound.msg.selectReceiverRequired'));
      return;
    }
    if (!lines.length) {
      messageApi.warning(t('app.kuaizhizao.warehouseInbound.msg.noInboundLines'));
      return;
    }
    try {
      for (const row of lines) {
        const rid = Number(row.id);
        const meta = materialMeta[rid];
        const qty = Number(row.inbound_quantity ?? 0);
        if (isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) {
          const batchStr = (batchByLineId[rid] ?? row.batch_number ?? '').trim();
          if (!batchStr) {
            throw new Error(
              t('app.kuaizhizao.warehouseOtherInbound.msg.batchRequiredForConfirm', {
                material: row.material_code || row.material_name || '-',
              }),
            );
          }
        }
        if (isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged)) {
          const expected = Math.floor(qty);
          const actual = serialByLineId[rid]?.length ?? 0;
          if (actual !== expected) {
            throw new Error(
              t('app.kuaizhizao.warehouseOutbound.entry.serialCountMismatch', {
                material: row.material_code || row.material_name || '-',
                required: expected,
                actual,
              }),
            );
          }
        }
      }
    } catch (err: unknown) {
      messageApi.error(err instanceof Error ? err.message : String(err));
      return;
    }

    const confirmItems = lines.map((row) => {
      const rid = Number(row.id);
      const batchStr = (batchByLineId[rid] ?? row.batch_number ?? '').trim();
      const serialList = serialByLineId[rid];
      return {
        item_id: rid,
        batch_number: batchStr || undefined,
        serial_numbers: serialList?.length ? serialList : undefined,
      };
    });

    setSubmitting(true);
    try {
      await warehouseApi.otherInbound.confirm(String(inboundId), {
        ...receiverPayload,
        ...(documentDate?.isValid()
          ? { receipt_time: toApiBusinessDocumentDateTime(documentDate) }
          : {}),
        items: confirmItems,
      });
      messageApi.success(t('app.kuaizhizao.warehouseOtherInbound.msg.confirmSuccess'));
      onSuccess();
      onClose();
      reset();
    } catch (err: unknown) {
      const e = err as { message?: string; response?: { data?: { detail?: unknown } } };
      messageApi.error(
        formatApiErrorDetail(e?.response?.data?.detail) ||
          e?.message ||
          t('app.kuaizhizao.warehouseOtherInbound.msg.confirmFailed'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={t('app.kuaizhizao.warehouseOtherInbound.confirm.previewTitle', {
        code: inboundCode || inboundId,
      })}
      open={open}
      onCancel={() => {
        if (!submitting) {
          onClose();
          reset();
        }
      }}
      onOk={() => void handleSubmit()}
      confirmLoading={submitting}
      width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
      style={{ maxWidth: 'min(1400px, calc(100vw - 48px))' }}
      okText={t('app.kuaizhizao.warehouseOtherInbound.action.confirmInbound')}
      destroyOnHidden
      okButtonProps={{ disabled: loading || !lines.length }}
    >
      <Spin spinning={loading}>
        <p style={{ marginBottom: 12, color: '#666' }}>
          {t('app.kuaizhizao.warehouseOtherInbound.confirm.previewHint')}
        </p>
        <Table
          size="small"
          pagination={false}
          scroll={{ x: 900 }}
          rowKey={(row) => String(row.id)}
          dataSource={lines}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
          columns={columns}
        />
        <Form layout="vertical" style={{ marginTop: 16, marginBottom: 0 }} requiredMark={false}>
          <Row gutter={16}>
            <Col xs={24} sm={12} md={8}>
              <Form.Item label={t('app.kuaizhizao.warehouseInbound.field.documentDate')}>
                <DatePicker
                  style={{ width: '100%' }}
                  value={documentDate}
                  onChange={(v) => setDocumentDate(v ? v.startOf('day') : null)}
                  disabled={loading || submitting}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12} md={8}>
              <InboundEntryReceiverField
                hook={receiverHook}
                label={t('app.kuaizhizao.warehouseInbound.field.receiver')}
              />
            </Col>
          </Row>
        </Form>
      </Spin>
    </Modal>
  );
};

export default OtherInboundConfirmPreviewModal;
