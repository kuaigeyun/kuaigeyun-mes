/**
 * 从委外工单取单开入库 — 独立 Tab 页（委外收货/退料/退货）
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Spin,
  Table,
  Typography,
} from 'antd';
import { ArrowLeftOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { lineLocationSelectionRequired } from '../../../../../components/uni-wh-dropdown';
import { type Dayjs } from 'dayjs';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageLayout,
  PAGE_SPACING,
  WAREHOUSE_DETAIL_TABLE_STYLES,
} from '../../../../../components/layout-templates';
import { UniTableDetailHeader } from '../../../../../components/uni-table-detail/UniTableDetail';
import { warehouseApi as masterWarehouseApi } from '../../../../master-data/services/warehouse';
import {
  outsourceWorkOrderApi,
  outsourceMaterialReceiptApi,
  outsourceMaterialReturnApi,
  outsourceProductReturnApi,
} from '../../../services/production';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { useNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import { formatQuantity } from '../../../../../utils/format';
import { toApiBusinessDocumentDateTime } from '../../../../../utils/formDate';
import { setCustomPageTitle, removeCustomPageTitle } from '../../../../../utils/customPageTitle';
import { translateWorkOrderLifecycleStatus } from '../../../utils/workOrderLifecycle';
import type { OutsourceReceiptLine } from '../../../components/OutsourceReceiptFormContent';
import type { InboundOutsourcePullType } from './inboundCreateConfig';
import { inboundReceiptTypeLabel } from './inboundHubTypes';
import type { InboundReceiptType } from './inboundHubTypes';
import {
  InboundEntryReceiverField,
  InboundEntryRemarksSection,
  ReadOnlyFormValue,
  mapWarehouseSelectOptions,
  useInboundReceiverSelect,
} from './inboundEntryShared';
import {
  INBOUND_LIST_PATH,
  inboundOutsourceEntryPath,
  inboundOutsourceListPathForPullType,
  resolveInboundListPath,
} from './inboundPaths';
import {
  draftDayjs,
  draftOptionalNumber,
  mergeKeyedLineQuantities,
  usePullEntryFormDraft,
} from '../shared/pullEntryFormDraft';
import { navigateLeavingPullEntry, pullEntryTabKey } from '../shared/pullEntryCloseTab';
import { resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import {
  applyOutsourceReceiptQuantityChange,
  isOutsourceReceiptQuantityBalanced,
} from '../../../utils/outsourceReceiptLineQuantities';
import { PurchaseInboundLineLocationCell } from './PurchaseInboundLineWhCells';
import {
  filterWarehouseTrackingColumns,
  isMaterialBatchEntryEnabled,
  useWarehouseTrackingFlags,
} from '../shared/warehouseTrackingFlags';
import {
  loadConfirmPreviewMaterialMeta,
  type ConfirmPreviewMaterialMeta,
} from './inboundItemTracking';
import { materialBatchApi } from '../../../../master-data/services/material';

const PULL_TYPE_TO_RECEIPT_TYPE: Record<InboundOutsourcePullType, InboundReceiptType> = {
  outsource_receipt: 'outsource_receipt',
  outsource_material_return: 'outsource_material_return',
  outsource_product_return: 'outsource_product_return',
};

type PreviewLine = {
  key: string;
  issue_id?: number;
  receipt_id?: number;
  receipt_code?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  product_id?: number;
  product_code?: string;
  product_name?: string;
  warehouse_id?: number;
  warehouse_name?: string;
  unit?: string;
  returnable_quantity: number;
  return_quantity: number;
  location_id?: number;
  location_code?: string;
  batch_number?: string;
};

function parsePullType(value: string | null): InboundOutsourcePullType {
  if (value === 'outsource_material_return' || value === 'outsource_product_return') return value;
  return 'outsource_receipt';
}

const InboundOutsourcePullEntryPage: React.FC = () => {
  const { woId: woIdParam } = useParams<{ woId: string }>();
  const woId = Number(woIdParam);
  const [searchParams] = useSearchParams();
  const pullType = parsePullType(searchParams.get('pullType'));
  const navigate = useNavigate();
  const location = useLocation();
  const { message: messageApi } = App.useApp();
  const { t } = useTranslation();
  const quantityDecimals = useNumericPrecisionPlaces('quantity');
  const pullFromOutsourceWorkOrderAction = resolveKuaizhizaoDocumentAction(t, 'inbound.pull_from_outsource_work_order');
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const receiverHook = useInboundReceiverSelect();
  const trackingFlags = useWarehouseTrackingFlags();
  const initRef = useRef(false);
  const [receiptMaterialMeta, setReceiptMaterialMeta] = useState<ConfirmPreviewMaterialMeta | null>(null);
  const [materialReturnMeta, setMaterialReturnMeta] = useState<Record<number, ConfirmPreviewMaterialMeta>>({});
  const [productReturnMeta, setProductReturnMeta] = useState<ConfirmPreviewMaterialMeta | null>(null);
  const [generatingReceiptBatch, setGeneratingReceiptBatch] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submittingAction, setSubmittingAction] = useState<'draft' | 'confirm' | null>(null);
  const [workOrder, setWorkOrder] = useState<Record<string, unknown> | null>(null);
  const [receiptLine, setReceiptLine] = useState<OutsourceReceiptLine | null>(null);
  const [previewLines, setPreviewLines] = useState<PreviewLine[]>([]);
  const [warehouseOptions, setWarehouseOptions] = useState<{ label: string; value: number; name: string }[]>([]);
  const [warehouseId, setWarehouseId] = useState<number | undefined>();
  const [receiptTime, setReceiptTime] = useState<Dayjs | null>(null);
  const [notes, setNotes] = useState('');
  const { bindSnapshot, persistNow, clearDraft, applyDraftOnce, resetDraftRestore } = usePullEntryFormDraft(
    'kuaizhizao:inbound-outsource-pull',
  );

  const receiptType = PULL_TYPE_TO_RECEIPT_TYPE[pullType];
  const inboundTypeLabel = inboundReceiptTypeLabel(t, receiptType);
  const listPath = useMemo(() => resolveInboundListPath(location.pathname), [location.pathname]);
  const pagePath =
    Number.isFinite(woId) && woId > 0 ? inboundOutsourceEntryPath(woId, pullType, listPath) : listPath;
  const woCode = String(workOrder?.code || woId || '');
  const needsWarehouse = pullType === 'outsource_receipt' || pullType === 'outsource_material_return';
  const pageTitle = woCode ? `${pullFromOutsourceWorkOrderAction.label} — ${woCode}` : pullFromOutsourceWorkOrderAction.label;

  const pullTypeOptions = useMemo(
    () => [
      { label: t('app.kuaizhizao.warehouseInbound.pull.outsourceType.receipt'), value: 'outsource_receipt' as const },
      { label: t('app.kuaizhizao.warehouseInbound.pull.outsourceType.materialReturn'), value: 'outsource_material_return' as const },
      { label: t('app.kuaizhizao.warehouseInbound.pull.outsourceType.productReturn'), value: 'outsource_product_return' as const },
    ],
    [t],
  );

  const leavePage = useCallback(() => {
    clearDraft();
    navigateLeavingPullEntry(
      navigate,
      listPath,
      pullEntryTabKey(location.pathname, location.search),
    );
  }, [clearDraft, listPath, navigate, location.pathname, location.search]);

  useEffect(() => {
    bindSnapshot(() => ({
      warehouseId,
      receiptTime,
      notes,
      receiverUuid: receiverHook.receiverUuid,
      receiverName: receiverHook.receiverName,
      receiptLine: receiptLine
        ? {
            receiptQuantity: receiptLine.receiptQuantity,
            qualifiedQuantity: receiptLine.qualifiedQuantity,
            unqualifiedQuantity: receiptLine.unqualifiedQuantity,
            processWasteQty: receiptLine.processWasteQty,
            materialWasteQty: receiptLine.materialWasteQty,
            nonconformanceReason: receiptLine.nonconformanceReason,
          }
        : undefined,
      previewQtyByKey:
        pullType === 'outsource_receipt'
          ? undefined
          : Object.fromEntries(previewLines.map((line) => [line.key, line.return_quantity])),
    }));
    persistNow();
  }, [
    warehouseId,
    receiptTime,
    notes,
    receiptLine,
    previewLines,
    pullType,
    receiverHook.receiverUuid,
    receiverHook.receiverName,
    bindSnapshot,
    persistNow,
  ]);

  useEffect(() => {
    if (!(Number.isFinite(woId) && woId > 0)) {
      messageApi.error(t('app.kuaizhizao.warehouseInbound.entry.outsource.invalid'));
      leavePage();
    }
  }, [woId, leavePage, messageApi, t]);

  useEffect(() => {
    setCustomPageTitle(pagePath, pageTitle);
    window.dispatchEvent(
      new CustomEvent('riveredge:update-tab-title', {
        detail: { key: pagePath, path: pagePath, title: pageTitle },
      }),
    );
    return () => {
      removeCustomPageTitle(pagePath);
    };
  }, [pageTitle, pagePath]);

  useEffect(() => {
    if (!Number.isFinite(woId) || woId <= 0) return;
    initRef.current = false;
    resetDraftRestore();
  }, [woId, pullType, resetDraftRestore]);

  useEffect(() => {
    if (!Number.isFinite(woId) || woId <= 0 || initRef.current) return;
    initRef.current = true;
    void (async () => {
      setLoading(true);
      try {
        const [detail, whRes] = await Promise.all([
          outsourceWorkOrderApi.get(String(woId)),
          masterWarehouseApi.list({ is_active: true, limit: 500 }),
        ]);
        const wo = detail as Record<string, unknown>;
        setWorkOrder(wo);
        setWarehouseOptions(mapWarehouseSelectOptions(whRes));

        if (pullType === 'outsource_receipt') {
          const preview = (await outsourceMaterialReceiptApi.receiptPreview(woId)) as {
            lines?: Array<Record<string, unknown>>;
            data?: { lines?: Array<Record<string, unknown>>; message?: string };
            message?: string;
          };
          const lines = preview?.lines ?? preview?.data?.lines ?? [];
          if (!lines.length) {
            messageApi.warning(
              preview?.message ||
                preview?.data?.message ||
                t('app.kuaizhizao.warehouseInbound.entry.outsource.noReceiptQty'),
            );
            leavePage();
            return;
          }
          const line0 = lines[0];
          const pending = Number(line0.pending_quantity ?? line0.pendingQuantity ?? 0);
          setReceiptLine({
            key: Number(line0.product_id ?? line0.productId ?? woId),
            productId: line0.product_id != null ? Number(line0.product_id) : undefined,
            productCode: String(line0.product_code ?? line0.productCode ?? ''),
            productName: String(line0.product_name ?? line0.productName ?? ''),
            unit: String(line0.unit ?? '件'),
            orderedQuantity: Number(line0.ordered_quantity ?? line0.orderedQuantity ?? 0),
            receivedQuantity: Number(line0.received_quantity ?? line0.receivedQuantity ?? 0),
            pendingQuantity: pending,
            receiptQuantity: pending,
            qualifiedQuantity: pending,
            unqualifiedQuantity: 0,
          });
          setPreviewLines([]);
        } else if (pullType === 'outsource_material_return') {
          const preview = (await outsourceMaterialReturnApi.returnPreview(woId)) as {
            lines?: Array<Record<string, unknown>>;
            data?: { lines?: Array<Record<string, unknown>> };
            message?: string;
          };
          const lines = preview?.lines ?? preview?.data?.lines ?? [];
          if (!lines.length) {
            messageApi.warning(preview?.message || t('app.kuaizhizao.warehouseInbound.entry.outsource.noMaterialReturnLines'));
            leavePage();
            return;
          }
          const mappedReturnLines = lines.map((line, idx) => {
            const issueId = Number(line.issue_id ?? line.issueId ?? 0);
            const qty = Number(line.returnable_quantity ?? line.returnableQuantity ?? 0);
            return {
              key: `issue-${issueId || idx}`,
              issue_id: issueId || undefined,
              material_id: line.material_id != null ? Number(line.material_id) : undefined,
              material_code: String(line.material_code ?? line.materialCode ?? ''),
              material_name: String(line.material_name ?? line.materialName ?? ''),
              unit: String(line.unit ?? '个'),
              returnable_quantity: qty,
              return_quantity: 0,
            };
          });
          setPreviewLines(mappedReturnLines);
          setMaterialReturnMeta(
            await loadConfirmPreviewMaterialMeta(
              mappedReturnLines
                .filter((row) => row.material_id != null && row.material_id > 0)
                .map((row) => ({
                  id: row.material_id!,
                  material_id: row.material_id,
                  material_code: row.material_code,
                })),
            ),
          );
          setReceiptLine(null);
        } else {
          const preview = (await outsourceProductReturnApi.returnPreview(woId)) as {
            lines?: Array<Record<string, unknown>>;
            data?: { lines?: Array<Record<string, unknown>> };
            message?: string;
          };
          const lines = preview?.lines ?? preview?.data?.lines ?? [];
          if (!lines.length) {
            messageApi.warning(preview?.message || t('app.kuaizhizao.warehouseInbound.entry.outsource.noProductReturnLines'));
            leavePage();
            return;
          }
          const mappedProductLines = lines.map((line, idx) => {
            const receiptId = Number(line.receipt_id ?? line.receiptId ?? 0);
            const qty = Number(line.returnable_quantity ?? line.returnableQuantity ?? 0);
            const whId = line.warehouse_id != null ? Number(line.warehouse_id) : undefined;
            const locId = line.location_id != null ? Number(line.location_id) : undefined;
            const locName = String(line.location_name ?? line.locationName ?? '').trim();
            const productId =
              line.product_id != null
                ? Number(line.product_id)
                : wo.product_id != null
                  ? Number(wo.product_id)
                  : undefined;
            return {
              key: `receipt-${receiptId || idx}`,
              receipt_id: receiptId || undefined,
              receipt_code: String(line.receipt_code ?? line.receiptCode ?? ''),
              product_id: productId,
              product_code: String(line.product_code ?? line.productCode ?? wo.product_code ?? ''),
              product_name: String(line.product_name ?? line.productName ?? wo.product_name ?? ''),
              warehouse_id: whId != null && whId > 0 ? whId : undefined,
              warehouse_name: String(line.warehouse_name ?? line.warehouseName ?? '').trim() || undefined,
              location_id: locId != null && locId > 0 ? locId : undefined,
              location_code: locName || undefined,
              batch_number: String(line.batch_number ?? line.batchNumber ?? '').trim() || undefined,
              unit: String(line.unit ?? wo.unit ?? '件'),
              returnable_quantity: qty,
              return_quantity: 0,
            };
          });
          setPreviewLines(mappedProductLines);
          setReceiptLine(null);
          const pid = mappedProductLines.find((row) => row.product_id != null && row.product_id > 0)?.product_id;
          if (pid != null && pid > 0) {
            const metaMap = await loadConfirmPreviewMaterialMeta([
              {
                id: pid,
                material_id: pid,
                material_code: mappedProductLines[0]?.product_code,
              },
            ]);
            setProductReturnMeta(metaMap[pid] ?? null);
          } else {
            setProductReturnMeta(null);
          }
        }
        applyDraftOnce((draft) => {
          const whId = draftOptionalNumber(draft.warehouseId);
          if (whId != null) setWarehouseId(whId);
          if (draft.receiptTime) {
            const parsed = draftDayjs(draft.receiptTime);
            setReceiptTime(parsed?.isValid() ? parsed.startOf('day') : null);
          }
          if (typeof draft.notes === 'string') setNotes(draft.notes);
          receiverHook.restoreReceiver({
            uuid: typeof draft.receiverUuid === 'string' ? draft.receiverUuid : undefined,
            name: typeof draft.receiverName === 'string' ? draft.receiverName : undefined,
          });
          if (pullType === 'outsource_receipt' && draft.receiptLine) {
            setReceiptLine((prev) => (prev ? { ...prev, ...(draft.receiptLine as Partial<OutsourceReceiptLine>) } : prev));
          } else if (draft.previewQtyByKey) {
            setPreviewLines((prev) =>
              mergeKeyedLineQuantities(prev, draft.previewQtyByKey as Record<string, number>),
            );
          }
        });
      } catch (e: unknown) {
        messageApi.error((e as Error)?.message || t('app.kuaizhizao.warehouseInbound.entry.outsource.loadFailed'));
        leavePage();
      } finally {
        setLoading(false);
      }
    })();
  }, [woId, pullType, leavePage, messageApi, t, applyDraftOnce, receiverHook.restoreReceiver]);

  useEffect(() => {
    if (!receiptLine?.productId) {
      setReceiptMaterialMeta(null);
      return;
    }
    void (async () => {
      const metaMap = await loadConfirmPreviewMaterialMeta([
        {
          id: receiptLine.key,
          material_id: receiptLine.productId,
          material_code: receiptLine.productCode,
        },
      ]);
      setReceiptMaterialMeta(metaMap[receiptLine.key] ?? null);
    })();
  }, [receiptLine?.key, receiptLine?.productId, receiptLine?.productCode]);

  const receiptTableData = useMemo(() => (receiptLine ? [receiptLine] : []), [receiptLine]);

  const receiptColumns = useMemo(
    () =>
      filterWarehouseTrackingColumns(
        [
      { title: t('app.kuaizhizao.warehouseInbound.col.productCode'), dataIndex: 'productCode', width: 120, ellipsis: true },
      { title: t('app.kuaizhizao.warehouseInbound.col.productName'), dataIndex: 'productName', width: 160, ellipsis: true },
      { title: t('common.unit'), dataIndex: 'unit', width: 70, align: 'center' as const },
      { title: t('app.kuaizhizao.warehouseInbound.col.outsourceQty'), dataIndex: 'orderedQuantity', width: 100, align: 'right' as const, render: (v: number) => formatQuantity(v) },
      { title: t('app.kuaizhizao.warehouseInbound.col.receivedOutsource'), dataIndex: 'receivedQuantity', width: 90, align: 'right' as const, render: (v: number) => formatQuantity(v) },
      { title: t('app.kuaizhizao.warehouseInbound.col.pendingReceipt'), dataIndex: 'pendingQuantity', width: 90, align: 'right' as const, render: (v: number) => formatQuantity(v) },
      {
        title: t('app.kuaizhizao.warehouseInbound.col.thisReceiptOutsource'),
        width: 120,
        align: 'right' as const,
        render: (_: unknown, record: OutsourceReceiptLine) => (
          <InputNumber
            min={0}
            max={record.pendingQuantity > 0 ? record.pendingQuantity : undefined}
            precision={quantityDecimals}
            value={record.receiptQuantity}
            disabled={record.pendingQuantity <= 0}
            style={{ width: '100%' }}
            onChange={(v) => {
              setReceiptLine((prev) =>
                prev
                  ? applyOutsourceReceiptQuantityChange(prev, 'receiptQuantity', Number(v ?? 0), quantityDecimals)
                  : prev,
              );
            }}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.warehouseInbound.col.qualified'),
        width: 110,
        align: 'right' as const,
        render: (_: unknown, record: OutsourceReceiptLine) => (
          <InputNumber
            min={0}
            max={record.receiptQuantity}
            precision={quantityDecimals}
            value={record.qualifiedQuantity}
            style={{ width: '100%' }}
            onChange={(v) => {
              setReceiptLine((prev) =>
                prev
                  ? applyOutsourceReceiptQuantityChange(prev, 'qualifiedQuantity', Number(v ?? 0), quantityDecimals)
                  : prev,
              );
            }}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.warehouseInbound.col.unqualified'),
        width: 110,
        align: 'right' as const,
        render: (_: unknown, record: OutsourceReceiptLine) => (
          <InputNumber
            min={0}
            max={record.receiptQuantity}
            precision={quantityDecimals}
            value={record.unqualifiedQuantity}
            style={{ width: '100%' }}
            onChange={(v) => {
              setReceiptLine((prev) =>
                prev
                  ? applyOutsourceReceiptQuantityChange(prev, 'unqualifiedQuantity', Number(v ?? 0), quantityDecimals)
                  : prev,
              );
            }}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.warehouseInbound.col.location'),
        key: 'location',
        width: 150,
        render: (_: unknown, record: OutsourceReceiptLine) => {
          if (!(warehouseId != null && warehouseId > 0)) {
            return t('app.kuaizhizao.warehouseInbound.field.selectWarehouseFirst');
          }
          return (
            <PurchaseInboundLineLocationCell
              materialId={record.productId}
              warehouseId={warehouseId}
              locationId={record.location_id}
              selectWarehouseFirstPlaceholder={t('app.kuaizhizao.warehouseInbound.field.selectWarehouseFirst')}
              selectLocationPlaceholder={t('app.kuaizhizao.warehouseInbound.field.selectLocation')}
              onChange={(v, loc) => {
                setReceiptLine((prev) =>
                  prev
                    ? {
                        ...prev,
                        location_id: v ?? undefined,
                        location_code: loc?.code ?? '',
                      }
                    : prev,
                );
              }}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseInbound.col.batchNo'),
        key: 'batch',
        width: 130,
        render: (_: unknown, record: OutsourceReceiptLine) => {
          if (!isMaterialBatchEntryEnabled(trackingFlags, receiptMaterialMeta?.batchManaged)) return '—';
          return (
            <Space size={2}>
              <Input
                size="small"
                style={{ width: 96 }}
                value={record.batch_number ?? ''}
                onChange={(e) => {
                  const batch = e.target.value;
                  setReceiptLine((prev) => (prev ? { ...prev, batch_number: batch } : prev));
                }}
              />
              <Button
                type="link"
                size="small"
                icon={<ThunderboltOutlined />}
                loading={generatingReceiptBatch}
                style={{ padding: 0 }}
                onClick={() => {
                  const uuid = receiptMaterialMeta?.materialUuid;
                  if (!uuid) return;
                  setGeneratingReceiptBatch(true);
                  void materialBatchApi
                    .generate(uuid, {})
                    .then((res) => {
                      setReceiptLine((prev) => (prev ? { ...prev, batch_number: res.batch_no } : prev));
                    })
                    .finally(() => setGeneratingReceiptBatch(false));
                }}
              />
            </Space>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseInbound.col.serialNo'),
        key: 'serial_numbers',
        width: 100,
        render: () => '—',
      },
      {
        title: t('app.kuaizhizao.warehouseInbound.col.processWaste'),
        width: 100,
        align: 'right' as const,
        render: (_: unknown, record: OutsourceReceiptLine) => (
          <InputNumber
            min={0}
            max={record.unqualifiedQuantity}
            precision={quantityDecimals}
            value={record.processWasteQty ?? 0}
            disabled={!(record.unqualifiedQuantity > 0)}
            style={{ width: '100%' }}
            onChange={(v) => {
              setReceiptLine((prev) =>
                prev
                  ? applyOutsourceReceiptQuantityChange(prev, 'processWasteQty', Number(v ?? 0), quantityDecimals)
                  : prev,
              );
            }}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.warehouseInbound.col.materialWaste'),
        width: 100,
        align: 'right' as const,
        render: (_: unknown, record: OutsourceReceiptLine) => (
          <InputNumber
            min={0}
            max={record.unqualifiedQuantity}
            precision={quantityDecimals}
            value={record.materialWasteQty ?? 0}
            disabled={!(record.unqualifiedQuantity > 0)}
            style={{ width: '100%' }}
            onChange={(v) => {
              setReceiptLine((prev) =>
                prev
                  ? applyOutsourceReceiptQuantityChange(prev, 'materialWasteQty', Number(v ?? 0), quantityDecimals)
                  : prev,
              );
            }}
          />
        ),
      },
        ],
        trackingFlags,
      ),
    [
      t,
      quantityDecimals,
      warehouseId,
      trackingFlags,
      receiptMaterialMeta,
      generatingReceiptBatch,
    ],
  );

  const materialReturnColumns = useMemo(
    () =>
      filterWarehouseTrackingColumns(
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
          { title: t('common.unit'), dataIndex: 'unit', width: 70, align: 'center' as const },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.returnableQty'),
            dataIndex: 'returnable_quantity',
            width: 100,
            align: 'right' as const,
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.thisReturn'),
            width: 130,
            align: 'right' as const,
            render: (_: unknown, record: PreviewLine) => (
              <InputNumber
                min={0}
                max={record.returnable_quantity}
                precision={quantityDecimals}
                value={record.return_quantity}
                onChange={(v) => {
                  const qty = Number(v) || 0;
                  setPreviewLines((prev) =>
                    prev.map((row) =>
                      row.key === record.key ? { ...row, return_quantity: qty } : row,
                    ),
                  );
                }}
                style={{ width: 110 }}
              />
            ),
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.location'),
            key: 'location',
            width: 150,
            render: (_: unknown, record: PreviewLine) => {
              if (!(warehouseId != null && warehouseId > 0)) {
                return t('app.kuaizhizao.warehouseInbound.field.selectWarehouseFirst');
              }
              return (
                <PurchaseInboundLineLocationCell
                  materialId={record.material_id}
                  warehouseId={warehouseId}
                  locationId={record.location_id}
                  selectWarehouseFirstPlaceholder={t('app.kuaizhizao.warehouseInbound.field.selectWarehouseFirst')}
                  selectLocationPlaceholder={t('app.kuaizhizao.warehouseInbound.field.selectLocation')}
                  onChange={(v, loc) => {
                    setPreviewLines((prev) =>
                      prev.map((row) =>
                        row.key === record.key
                          ? { ...row, location_id: v ?? undefined, location_code: loc?.code ?? '' }
                          : row,
                      ),
                    );
                  }}
                />
              );
            },
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.batchNo'),
            key: 'batch',
            width: 130,
            render: (_: unknown, record: PreviewLine) => {
              const meta =
                record.material_id != null && record.material_id > 0
                  ? materialReturnMeta[record.material_id]
                  : undefined;
              if (!isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) return '—';
              return (
                <Input
                  size="small"
                  style={{ width: 110 }}
                  value={record.batch_number ?? ''}
                  onChange={(e) => {
                    const batch = e.target.value;
                    setPreviewLines((prev) =>
                      prev.map((row) =>
                        row.key === record.key ? { ...row, batch_number: batch } : row,
                      ),
                    );
                  }}
                />
              );
            },
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.serialNo'),
            key: 'serial_numbers',
            width: 100,
            render: () => '—',
          },
        ],
        trackingFlags,
      ),
    [t, quantityDecimals, warehouseId, trackingFlags, previewLines, materialReturnMeta],
  );

  const productReturnColumns = useMemo(
    () =>
      filterWarehouseTrackingColumns(
        [
          {
            title: t('app.kuaizhizao.warehouseInbound.col.receiptDoc'),
            dataIndex: 'receipt_code',
            width: 120,
            ellipsis: true,
            render: (_: unknown, record: PreviewLine) => record.receipt_code || record.receipt_id || '—',
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.productCode'),
            dataIndex: 'product_code',
            width: 110,
            ellipsis: true,
          },
          { title: t('common.unit'), dataIndex: 'unit', width: 70, align: 'center' as const },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.returnableQty'),
            dataIndex: 'returnable_quantity',
            width: 100,
            align: 'right' as const,
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.thisSalesReturn'),
            width: 130,
            align: 'right' as const,
            render: (_: unknown, record: PreviewLine) => (
              <InputNumber
                min={0}
                max={record.returnable_quantity}
                precision={quantityDecimals}
                value={record.return_quantity}
                onChange={(v) => {
                  const qty = Number(v) || 0;
                  setPreviewLines((prev) =>
                    prev.map((row) =>
                      row.key === record.key ? { ...row, return_quantity: qty } : row,
                    ),
                  );
                }}
                style={{ width: 110 }}
              />
            ),
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.warehouse'),
            key: 'warehouse',
            width: 120,
            ellipsis: true,
            render: (_: unknown, record: PreviewLine) =>
              record.warehouse_name || (record.warehouse_id != null ? String(record.warehouse_id) : '—'),
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.location'),
            key: 'location',
            width: 100,
            ellipsis: true,
            render: (_: unknown, record: PreviewLine) => record.location_code || '—',
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.batchNo'),
            key: 'batch',
            width: 110,
            ellipsis: true,
            render: (_: unknown, record: PreviewLine) => {
              if (!isMaterialBatchEntryEnabled(trackingFlags, productReturnMeta?.batchManaged)) return '—';
              return record.batch_number || '—';
            },
          },
          {
            title: t('app.kuaizhizao.warehouseInbound.col.serialNo'),
            key: 'serial_numbers',
            width: 100,
            render: () => '—',
          },
        ],
        trackingFlags,
      ),
    [t, quantityDecimals, trackingFlags, productReturnMeta],
  );

  const submit = async (mode: 'draft' | 'confirm') => {
    if (submittingAction) return;
    if (!workOrder) return;
    if (needsWarehouse && (!warehouseId || !(warehouseId > 0))) {
      messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.outsource.selectWarehouse'));
      return;
    }
    if (pullType === 'outsource_receipt') {
      if (!receiptLine || receiptLine.receiptQuantity <= 0) {
        messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.outsource.noReceiptQty'));
        return;
      }
    } else if (pullType === 'outsource_material_return') {
      const hasQty = previewLines.some((line) => line.issue_id && line.return_quantity > 0);
      if (!hasQty) {
        messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.outsource.fillMaterialReturnQty'));
        return;
      }
    } else {
      const hasQty = previewLines.some((line) => line.receipt_id && line.return_quantity > 0);
      if (!hasQty) {
        messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.outsource.fillProductReturnQty'));
        return;
      }
    }

    const whOpt = warehouseOptions.find((w) => w.value === warehouseId);

    if (pullType === 'outsource_receipt' && receiptLine) {
      const needLoc = await lineLocationSelectionRequired(
        warehouseId,
        receiptLine.location_id,
        receiptLine.location_code,
      );
      if (needLoc) {
        messageApi.error(t('app.kuaizhizao.warehouseInbound.msg.selectLocationForMaterial', { material: receiptLine.productName || receiptLine.productCode }));
        return;
      }
      if (isMaterialBatchEntryEnabled(trackingFlags, receiptMaterialMeta?.batchManaged)) {
        if (!String(receiptLine.batch_number ?? '').trim()) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchRequired', {
              material: receiptLine.productName || receiptLine.productCode,
              batches: '—',
            }),
          );
          return;
        }
      }
    }

    if (pullType === 'outsource_material_return') {
      for (const line of previewLines) {
        if (!line.issue_id || line.return_quantity <= 0) continue;
        const materialLabel = line.material_code || line.material_name || '-';
        const needLoc = await lineLocationSelectionRequired(
          warehouseId,
          line.location_id,
          line.location_code,
        );
        if (needLoc) {
          messageApi.error(
            t('app.kuaizhizao.warehouseInbound.msg.selectLocationForMaterial', { material: materialLabel }),
          );
          return;
        }
        const meta = line.material_id != null ? materialReturnMeta[line.material_id] : undefined;
        if (isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) {
          if (!String(line.batch_number ?? '').trim()) {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.confirm.batchRequired', {
                material: materialLabel,
                batches: '—',
              }),
            );
            return;
          }
        }
      }
    }

    if (pullType === 'outsource_product_return') {
      for (const line of previewLines) {
        if (!line.receipt_id || line.return_quantity <= 0) continue;
        const materialLabel =
          line.product_name || line.product_code || line.receipt_code || String(line.receipt_id);
        const whId = line.warehouse_id;
        if (whId == null || !(whId > 0)) {
          messageApi.error(
            t('app.kuaizhizao.warehouseInbound.msg.selectWarehouseForMaterial', { material: materialLabel }),
          );
          return;
        }
        const needLoc = await lineLocationSelectionRequired(
          whId,
          line.location_id,
          line.location_code,
        );
        if (needLoc) {
          messageApi.error(
            t('app.kuaizhizao.warehouseInbound.msg.selectLocationForMaterial', { material: materialLabel }),
          );
          return;
        }
        if (isMaterialBatchEntryEnabled(trackingFlags, productReturnMeta?.batchManaged)) {
          if (!String(line.batch_number ?? '').trim()) {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.confirm.batchRequired', {
                material: materialLabel,
                batches: '—',
              }),
            );
            return;
          }
        }
      }
    }

    setSubmittingAction(mode);
    try {
      const createdIds: number[] = [];

      if (pullType === 'outsource_receipt') {
        if (!isOutsourceReceiptQuantityBalanced(receiptLine)) {
          messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.outsource.receiptQtyMismatch'));
          return;
        }
        const processWaste = Number(receiptLine.processWasteQty || 0);
        const materialWaste = Number(receiptLine.materialWasteQty || 0);
        const unqualified = Number(receiptLine.unqualifiedQuantity || 0);
        if (unqualified > 0 && processWaste + materialWaste > unqualified + 1e-9) {
          messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.outsource.wasteExceedsUnqualified'));
          return;
        }
        if (receiptLine.qualifiedQuantity > receiptLine.pendingQuantity + 1e-9) {
          messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.outsource.qualifiedExceedsPending'));
          return;
        }
        const created = (await outsourceMaterialReceiptApi.create({
          outsource_work_order_id: woId,
          outsource_work_order_code: woCode,
          quantity: receiptLine.receiptQuantity,
          qualified_quantity: receiptLine.qualifiedQuantity || 0,
          unqualified_quantity: unqualified,
          process_waste_qty: processWaste > 0 ? processWaste : undefined,
          material_waste_qty: materialWaste > 0 ? materialWaste : undefined,
          nonconformance_reason: (receiptLine.nonconformanceReason || '').trim() || undefined,
          unit: receiptLine.unit || '件',
          warehouse_id: warehouseId,
          warehouse_name: whOpt?.name,
          location_id: receiptLine?.location_id,
          location_name: receiptLine?.location_code?.trim() || undefined,
          batch_number: receiptLine?.batch_number?.trim() || undefined,
          received_at: receiptTime?.isValid()
            ? toApiBusinessDocumentDateTime(receiptTime)
            : undefined,
          received_by: receiverHook.receiverId,
          received_by_name: receiverHook.receiverName.trim() || undefined,
          remarks: notes.trim() || undefined,
        })) as { id?: number; code?: string; receipt_code?: string };
        if (created?.id != null) createdIds.push(Number(created.id));
        const receiptCode = created.code ?? created.receipt_code;
        if (mode === 'draft') {
          messageApi.success(
            t('app.kuaizhizao.warehouseInbound.entry.outsource.receiptDraftCreated', {
              code: receiptCode
                ? t('app.kuaizhizao.warehouseInbound.entry.purchase.draftCreatedSuffix', { code: receiptCode })
                : '',
            }),
          );
        }
      } else if (pullType === 'outsource_material_return') {
        for (const line of previewLines) {
          if (!line.issue_id || line.return_quantity <= 0) continue;
          if (line.return_quantity > line.returnable_quantity) {
            messageApi.error(
              t('app.kuaizhizao.warehouseInbound.entry.outsource.materialReturnQtyExceeds', {
                material: line.material_code || line.material_name,
              }),
            );
            return;
          }
          const created = (await outsourceMaterialReturnApi.create({
            outsource_work_order_id: woId,
            outsource_work_order_code: woCode,
            outsource_material_issue_id: line.issue_id,
            material_id: line.material_id,
            material_code: line.material_code || '',
            material_name: line.material_name || '',
            quantity: line.return_quantity,
            unit: line.unit || '个',
            warehouse_id: warehouseId,
            warehouse_name: whOpt?.name,
            location_id: line.location_id,
            batch_number: line.batch_number?.trim() || undefined,
            returned_at: receiptTime?.isValid()
              ? toApiBusinessDocumentDateTime(receiptTime)
              : undefined,
            returned_by: receiverHook.receiverId,
            returned_by_name: receiverHook.receiverName.trim() || undefined,
            remarks: notes.trim() || undefined,
          })) as { id?: number };
          if (created?.id != null) createdIds.push(Number(created.id));
        }
        if (!createdIds.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.outsource.fillMaterialReturnQty'));
          return;
        }
        if (mode === 'draft') {
          messageApi.success(t('app.kuaizhizao.warehouseInbound.entry.outsource.materialReturnDraftsCreated', { count: createdIds.length }));
        }
      } else {
        for (const line of previewLines) {
          if (!line.receipt_id || line.return_quantity <= 0) continue;
          if (line.return_quantity > line.returnable_quantity) {
            messageApi.error(t('app.kuaizhizao.warehouseInbound.entry.outsource.productReturnQtyExceeds'));
            return;
          }
          const created = (await outsourceProductReturnApi.create({
            outsource_work_order_id: woId,
            outsource_work_order_code: woCode,
            outsource_material_receipt_id: line.receipt_id,
            quantity: line.return_quantity,
            unit: line.unit || '件',
            returned_at: receiptTime?.isValid()
              ? toApiBusinessDocumentDateTime(receiptTime)
              : undefined,
            returned_by: receiverHook.receiverId,
            returned_by_name: receiverHook.receiverName.trim() || undefined,
            remarks: notes.trim() || undefined,
          })) as { id?: number };
          if (created?.id != null) createdIds.push(Number(created.id));
        }
        if (!createdIds.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.outsource.fillProductReturnQty'));
          return;
        }
        if (mode === 'draft') {
          messageApi.success(t('app.kuaizhizao.warehouseInbound.entry.outsource.productReturnDraftsCreated', { count: createdIds.length }));
        }
      }

      invalidateMenuBadgeCounts();
      clearDraft();
      if (mode === 'confirm') {
        if (pullType === 'outsource_receipt') {
          messageApi.success(t('app.kuaizhizao.warehouseInbound.msg.outsourceReceiptConfirmed'));
          leavePage();
        } else if (pullType === 'outsource_material_return') {
          messageApi.success(
            t('app.kuaizhizao.warehouseInbound.msg.outsourceMaterialReturnConfirmed', {
              count: createdIds.length,
            }),
          );
          leavePage();
        } else if (pullType === 'outsource_product_return') {
          messageApi.success(
            t('app.kuaizhizao.warehouseInbound.msg.outsourceProductReturnConfirmed', {
              count: createdIds.length,
            }),
          );
          leavePage();
        } else if (createdIds.length === 1) {
          navigateLeavingPullEntry(
            navigate,
            listPath,
            pullEntryTabKey(location.pathname, location.search),
            {
              inboundDirectConfirm: {
                id: createdIds[0],
                receipt_type: receiptType,
              },
            },
          );
        } else {
          messageApi.success(t('app.kuaizhizao.warehouseInbound.entry.outsource.multiDraftConfirmInList', { count: createdIds.length }));
          leavePage();
        }
      } else {
        leavePage();
      }
    } catch (e: unknown) {
      const err = e as { message?: string; response?: { data?: { detail?: string | { message?: string } } } };
      const detail = err?.response?.data?.detail;
      const detailMessage =
        typeof detail === 'string'
          ? detail
          : detail && typeof detail === 'object' && typeof detail.message === 'string'
            ? detail.message
            : undefined;
      messageApi.error(detailMessage || err?.message || t('common.saveFailed'));
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <DocumentFormPageLayout
      header={
        <>
          <Space align="center" size={8}>
            <Button type="text" icon={<ArrowLeftOutlined />} aria-label={t('common.back')} onClick={leavePage} />
            <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
              {pageTitle}
            </Typography.Title>
          </Space>
          <Space wrap>
            <Button disabled={submittingAction !== null || loading} onClick={leavePage}>
              {t('common.cancel')}
            </Button>
            <Button
              loading={submittingAction === 'draft'}
              disabled={loading || submittingAction !== null}
              onClick={() => void submit('draft')}
            >
              {t('app.kuaizhizao.warehouseInbound.action.generateDraft')}
            </Button>
            <Button
              type="primary"
              loading={submittingAction === 'confirm'}
              disabled={loading || submittingAction !== null}
              onClick={() => void submit('confirm')}
            >
              {t('app.kuaizhizao.warehouseInbound.action.confirmInbound')}
            </Button>
          </Space>
        </>
      }
    >
      <Spin spinning={loading}>
        <Card styles={{ body: { padding: PAGE_SPACING.PADDING } }}>
          <div className="form-modal-content-inner">
            {workOrder && (
              <Form layout="vertical" requiredMark={false}>
                <Row gutter={16}>
                  <Col xs={24} sm={12} lg={6}>
                    <Form.Item label={t('app.kuaizhizao.warehouseInbound.field.inboundType')}>
                      <ReadOnlyFormValue value={inboundTypeLabel} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Form.Item label={t('app.kuaizhizao.warehouseInbound.field.outsourceWoCode')}>
                      <ReadOnlyFormValue value={woCode} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Form.Item label={t('app.kuaizhizao.warehouseInbound.field.product')}>
                      <ReadOnlyFormValue
                        value={workOrder.product_name ? String(workOrder.product_name) : undefined}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Form.Item label={t('app.kuaizhizao.warehouseInbound.field.outsourceSupplier')}>
                      <ReadOnlyFormValue
                        value={workOrder.supplier_name ? String(workOrder.supplier_name) : undefined}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Form.Item label={t('app.kuaizhizao.warehouseInbound.field.workOrderStatus')}>
                      <ReadOnlyFormValue value={translateWorkOrderLifecycleStatus(t, workOrder.status)} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Form.Item label={t('app.kuaizhizao.warehouseInbound.field.plannedQty')}>
                      <ReadOnlyFormValue
                        value={workOrder.quantity != null ? formatQuantity(workOrder.quantity) : undefined}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Form.Item label={t('app.kuaizhizao.warehouseInbound.field.businessType')}>
                      <Select
                        style={{ width: '100%' }}
                        value={pullType}
                        options={pullTypeOptions}
                        onChange={(v) => {
                          const targetList =
                            listPath === INBOUND_LIST_PATH
                              ? INBOUND_LIST_PATH
                              : inboundOutsourceListPathForPullType(v);
                          navigate(inboundOutsourceEntryPath(woId, v, targetList));
                        }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Form.Item label={t('app.kuaizhizao.warehouseInbound.field.receiptDate')}>
                      <DatePicker
                        style={{ width: '100%' }}
                        value={receiptTime}
                        onChange={(v) => setReceiptTime(v ? v.startOf('day') : null)}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <InboundEntryReceiverField hook={receiverHook} />
                  </Col>
                  {needsWarehouse && (
                    <Col xs={24} sm={12} lg={6}>
                      <Form.Item
                        label={
                          pullType === 'outsource_material_return'
                            ? t('app.kuaizhizao.warehouseInbound.field.returnInboundWarehouse')
                            : t('app.kuaizhizao.warehouseInbound.field.warehouse')
                        }
                        required
                      >
                        <Select
                          style={{ width: '100%' }}
                          placeholder={t('app.kuaizhizao.warehouseInbound.entry.outsource.selectWarehouse')}
                          showSearch
                          optionFilterProp="label"
                          value={warehouseId}
                          options={warehouseOptions}
                          onChange={(v) => {
                            setWarehouseId(v ?? undefined);
                            if (pullType === 'outsource_receipt') {
                              setReceiptLine((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      location_id: undefined,
                                      location_code: undefined,
                                      batch_number: undefined,
                                    }
                                  : prev,
                              );
                            }
                          }}
                        />
                      </Form.Item>
                    </Col>
                  )}
                </Row>
              </Form>
            )}

            {pullType === 'outsource_receipt' && receiptLine && (
              <div className="uni-table-detail" style={{ marginTop: PAGE_SPACING.BLOCK_GAP }}>
                <UniTableDetailHeader title={t('app.kuaizhizao.warehouseInbound.section.receiptDetails')} required />
                <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
                <div className="uni-table-detail-body">
                  <div className="uni-table-detail-scroll">
                    <Table
                      className="uni-detail-table warehouse-detail-table"
                      size="small"
                      rowKey="key"
                      pagination={false}
                      scroll={{ x: 1000 }}
                      dataSource={receiptTableData}
                      columns={receiptColumns}
                    />
                  </div>
                </div>
              </div>
            )}

            {pullType === 'outsource_material_return' && previewLines.length > 0 && (
              <div className="uni-table-detail" style={{ marginTop: PAGE_SPACING.BLOCK_GAP }}>
                <UniTableDetailHeader title={t('app.kuaizhizao.warehouseInbound.section.returnDetails')} required />
                <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
                <div className="uni-table-detail-body">
                  <div className="uni-table-detail-scroll">
                    <Table
                      className="uni-detail-table warehouse-detail-table"
                      size="small"
                      rowKey="key"
                      pagination={false}
                      scroll={{ x: 900 }}
                      dataSource={previewLines}
                      columns={materialReturnColumns}
                    />
                  </div>
                </div>
              </div>
            )}

            {pullType === 'outsource_product_return' && previewLines.length > 0 && (
              <div className="uni-table-detail" style={{ marginTop: PAGE_SPACING.BLOCK_GAP }}>
                <UniTableDetailHeader title={t('app.kuaizhizao.warehouseInbound.section.returnDetailsSales')} required />
                <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
                <div className="uni-table-detail-body">
                  <div className="uni-table-detail-scroll">
                    <Table
                      className="uni-detail-table warehouse-detail-table"
                      size="small"
                      rowKey="key"
                      pagination={false}
                      scroll={{ x: 980 }}
                      dataSource={previewLines}
                      columns={productReturnColumns}
                    />
                  </div>
                </div>
              </div>
            )}

            {workOrder && (
              <Form layout="vertical" requiredMark={false} style={{ marginTop: PAGE_SPACING.BLOCK_GAP }}>
                {pullType === 'outsource_receipt' ? (
                  <Form.Item
                    label={t('app.kuaizhizao.warehouseInbound.field.nonconformanceReason')}
                    style={{ marginBottom: 12 }}
                  >
                    <Input.TextArea
                      rows={2}
                      value={receiptLine?.nonconformanceReason || ''}
                      placeholder={t('app.kuaizhizao.warehouseInbound.field.nonconformanceReasonPlaceholder')}
                      onChange={(e) =>
                        setReceiptLine((prev) =>
                          prev ? { ...prev, nonconformanceReason: e.target.value } : prev,
                        )
                      }
                    />
                  </Form.Item>
                ) : null}
                <InboundEntryRemarksSection value={notes} onChange={setNotes} />
              </Form>
            )}
          </div>
        </Card>
      </Spin>
    </DocumentFormPageLayout>
  );
};

export default InboundOutsourcePullEntryPage;
