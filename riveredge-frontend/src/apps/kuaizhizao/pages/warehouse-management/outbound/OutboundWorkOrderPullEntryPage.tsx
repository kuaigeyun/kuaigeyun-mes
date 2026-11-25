/**
 * 从生产工单取单开生产领料 — 独立 Tab 页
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
  InputNumber,
  Modal,
  Row,
  Space,
  Alert,
  Spin,
  Table,
  Typography,
} from 'antd';
import { ArrowLeftOutlined, DeleteOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { type Dayjs } from 'dayjs';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageLayout,
  MODAL_CONFIG,
  PAGE_SPACING,
  WAREHOUSE_DETAIL_TABLE_STYLES,
} from '../../../../../components/layout-templates';
import { UniTableDetailHeader } from '../../../../../components/uni-table-detail/UniTableDetail';
import { warehouseApi as masterWarehouseApi } from '../../../../master-data/services/warehouse';
import { workOrderApi } from '../../../services/work-order';
import { warehouseApi } from '../../../services/warehouse-execution';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { setCustomPageTitle, removeCustomPageTitle } from '../../../../../utils/customPageTitle';
import { formatDateBySiteSetting, formatQuantity } from '../../../../../utils/format';
import { translateWorkOrderLifecycleStatus } from '../../../utils/workOrderLifecycle';
import { formatQuantityWithUnit } from '../../../../../utils/materialUnitDisplay';
import { fetchMaterialForUnitSelectCache } from '../../../../../components/material-unit-select';
import {
  OutboundEntryOperatorField,
  OutboundEntryPickDepartmentField,
  OutboundEntryRemarksSection,
  ReadOnlyFormValue,
  mapWarehouseSelectOptions,
  resolvePrimaryDefaultWarehouse,
  useOutboundOperatorSelect,
  useOutboundPickDepartmentSelect,
} from './outboundEntryShared';
import { PurchaseInboundLineLocationCell } from '../inbound/PurchaseInboundLineWhCells';
import { lineLocationSelectionRequired } from '../../../../../components/uni-wh-dropdown';
import { getOutboundIssueTypeLabel } from './outboundHubTypes';
import { OUTBOUND_LIST_PATH, outboundWorkOrderEntryPath } from './outboundPaths';
import {
  navigateLeavingPullEntry,
  pullEntryTabKey,
} from '../shared/pullEntryCloseTab';
import {
  draftDayjs,
  draftOptionalNumber,
  mergeLineIssueQuantities,
  mergeMaterialIssueQuantities,
  mergeRecordMaps,
  sanitizePullEntryLineQuantities,
  usePullEntryFormDraft,
} from '../shared/pullEntryFormDraft';
import { DOCUMENT_DETAIL_COL_WIDTH, DOCUMENT_DETAIL_TEXT_COL } from '../../../components/document-detail-table/documentDetailTable';
import { resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import type { PushPreviewResponse } from '../../../services/sales-order';
import { toApiBusinessDocumentDateTime } from '../../../../../utils/formDate';
import {
  loadConfirmPreviewMaterialMeta,
  type ConfirmPreviewMaterialMeta,
} from './outboundItemTracking';
import {
  loadBatchOptionsByMaterialId,
  loadInStockSerialOptions,
  resolveOutboundConfirmBatchValue,
  sumInventoryPickOptionQty,
  type InventoryPickOption,
} from './outboundConfirmInventoryOptions';
import {
  allocateBatchQuantitiesFifo,
  coerceBatchAllocationsDraft,
  isValidOutboundBatchAllocations,
  type OutboundBatchAllocation,
} from './outboundBatchAllocation';
import OutboundBatchAllocationField from './OutboundBatchAllocationField';
import OutboundSerialPickerField from './OutboundSerialPickerField';
import {
  filterWarehouseTrackingColumns,
  isMaterialBatchEntryEnabled,
  isMaterialSerialEntryEnabled,
  useWarehouseTrackingFlags,
} from '../shared/warehouseTrackingFlags';
import { getBusinessConfig } from '../../../../../services/businessConfig';
import { TOOLBAR_SYNC_PUSH_FLAGS_QUERY_KEY } from '../../../../../hooks/useToolbarSyncPushFlags';
import {
  buildNumericInputNumberProps,
  useNumericPrecisionPlaces,
} from '../../../../../hooks/useNumericPrecision';
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';
import { UniWhDropdown } from '../../../../../components/uni-wh-dropdown';
import type { Material } from '../../../../master-data/types/material';
import { getPopupContainerInModal } from '../../../../../utils/modalEventIsolation';

const OUTBOUND_HOST_RESOURCE = 'kuaizhizao:outbound';
import { resolveMaterialScenarioUnit } from '../../../../../utils/materialScenarioUnit';

type PickLine = {
  key: number;
  materialId: number;
  materialCode: string;
  materialName: string;
  unit: string;
  requiredQuantity: number;
  pickedQuantity: number;
  pendingQuantity: number;
  issueQuantity: number;
  /** 组织开启 BOM 外领料时手工添加的行 */
  isNonBomExtra?: boolean;
};

type LineLocEntry = {
  location_id?: number;
  location_code?: string;
};

/** 选仓后默认本次发料：按 BOM 待领（需求−已领），不灌超发上限；超发仍可手调至可领上限 */
function defaultIssueQuantityForLine(row: PickLine): number {
  if (row.isNonBomExtra) return Number(row.issueQuantity || 0);
  const pending = Number(row.pendingQuantity || 0);
  if (!(pending > 0)) return 0;
  const bomRemain = Math.max(
    0,
    Number(row.requiredQuantity || 0) - Number(row.pickedQuantity || 0),
  );
  return Math.min(pending, bomRemain);
}

function lineBatchKey(materialId: number, warehouseId?: number): string {
  return `${materialId}_${warehouseId ?? 0}`;
}

/** 数量比较：按配置小数位允许半个步长误差，避免 0.53 被草稿里的 max=0 误杀。 */
function issueQtyExceedsPending(issueQty: number, pendingQty: number, decimalPlaces: number): boolean {
  const places = Math.max(0, Math.min(4, Math.floor(decimalPlaces)));
  const step = places > 0 ? 10 ** -places : 1;
  const issue = Number(issueQty);
  const pending = Number(pendingQty);
  if (!Number.isFinite(issue) || !Number.isFinite(pending)) return true;
  return issue - pending > step / 2;
}

const OutboundWorkOrderPullEntryPage: React.FC = () => {
  const { t } = useTranslation();
  const quantityDecimals = useNumericPrecisionPlaces('quantity');
  const trackingFlags = useWarehouseTrackingFlags();
  const pullFromWorkOrderAction = resolveKuaizhizaoDocumentAction(t, 'outbound.pull_from_work_order');
  const { woId: woIdParam } = useParams<{ woId: string }>();
  const woId = Number(woIdParam);
  const [searchParams] = useSearchParams();
  const materialCallId = Number(searchParams.get('materialCallId') ?? 0);
  const fromMaterialCall = Number.isFinite(materialCallId) && materialCallId > 0;
  const navigate = useNavigate();
  const location = useLocation();
  const { message: messageApi } = App.useApp();
  const operatorHook = useOutboundOperatorSelect();
  const pickDepartmentHook = useOutboundPickDepartmentSelect();
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const productionPickingAuditRequired = useAuditRequired('production_picking', false);
  const initRef = useRef(false);
  const extraLineKeyRef = useRef(-1);
  const { data: businessConfig } = useQuery({
    queryKey: TOOLBAR_SYNC_PUSH_FLAGS_QUERY_KEY,
    queryFn: getBusinessConfig,
    staleTime: 60_000,
  });
  const allowNonBomProductionIssue =
    !fromMaterialCall &&
    Boolean(businessConfig?.parameters?.warehouse?.allow_non_bom_production_issue);
  const [nonBomMaterialPickerOpen, setNonBomMaterialPickerOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [workOrder, setWorkOrder] = useState<Record<string, unknown> | null>(null);
  const [previewSummary, setPreviewSummary] = useState<string | null>(null);
  const [warehouseOptions, setWarehouseOptions] = useState<{ label: string; value: number; name: string }[]>([]);
  const [lineWh, setLineWh] = useState<Record<number, number>>({});
  const [lineWhName, setLineWhName] = useState<Record<number, string>>({});
  const [lineLoc, setLineLoc] = useState<Record<number, LineLocEntry>>({});
  const [batchAllocations, setBatchAllocations] = useState<Record<number, OutboundBatchAllocation[]>>(
    {},
  );
  const [serials, setSerials] = useState<Record<number, string[]>>({});
  const [materialMeta, setMaterialMeta] = useState<Record<number, ConfirmPreviewMaterialMeta>>({});
  const [batchOptionsByKey, setBatchOptionsByKey] = useState<Record<string, InventoryPickOption[]>>({});
  const [batchOptionsLoading, setBatchOptionsLoading] = useState(false);
  const [serialOptionsByUuid, setSerialOptionsByUuid] = useState<Record<string, InventoryPickOption[]>>({});
  const [serialOptionsLoading, setSerialOptionsLoading] = useState(false);
  const [batchWhModalOpen, setBatchWhModalOpen] = useState(false);
  const [batchWhSelectedId, setBatchWhSelectedId] = useState<number | undefined>();
  const [batchWhApplying, setBatchWhApplying] = useState(false);
  const [notes, setNotes] = useState('');
  const [pickingTime, setPickingTime] = useState<Dayjs | null>(null);
  const [pickLines, setPickLines] = useState<PickLine[]>([]);
  const [maxQuantities, setMaxQuantities] = useState<Record<number, number>>({});
  const [pendingPickingMeta, setPendingPickingMeta] = useState<{
    id?: number;
    code?: string;
    warning?: string;
  } | null>(null);
  const { bindSnapshot, persistNow, clearDraft, applyDraftOnce } = usePullEntryFormDraft(
    'kuaizhizao:outbound-work-order-pull',
  );

  const pagePath = Number.isFinite(woId) && woId > 0 ? outboundWorkOrderEntryPath(woId) : OUTBOUND_LIST_PATH;
  const woCode = String(workOrder?.code ?? workOrder?.work_order_code ?? '');
  const pageTitle = woCode
    ? `${pullFromWorkOrderAction.label} — ${woCode}`
    : pullFromWorkOrderAction.label;

  const totalIssueQty = useMemo(
    () => pickLines.reduce((sum, line) => sum + Number(line.issueQuantity || 0), 0),
    [pickLines],
  );

  const applyLineWarehouse = useCallback((
    lineIds: number[],
    warehouseId: number,
    warehouseName?: string,
  ) => {
    if (!lineIds.length) return;
    const idSet = new Set(lineIds);
    setLineWh((prev) => {
      const next = { ...prev };
      lineIds.forEach((id) => {
        next[id] = warehouseId;
      });
      return next;
    });
    if (warehouseName != null) {
      setLineWhName((prev) => {
        const next = { ...prev };
        lineIds.forEach((id) => {
          next[id] = warehouseName;
        });
        return next;
      });
    }
    setLineLoc((prev) => {
      const next = { ...prev };
      lineIds.forEach((id) => {
        delete next[id];
      });
      return next;
    });
    setBatchAllocations((prev) => {
      const next = { ...prev };
      lineIds.forEach((id) => {
        delete next[id];
      });
      return next;
    });
    setSerials((prev) => {
      const next = { ...prev };
      lineIds.forEach((id) => {
        delete next[id];
      });
      return next;
    });
    // 选仓后：本次发料仍为 0 时填 BOM 待领（不灌超发上限，避免默认高于需求数量）
    setPickLines((prev) =>
      prev.map((row) => {
        if (!idSet.has(row.key)) return row;
        if (Number(row.issueQuantity || 0) > 0) return row;
        const next = defaultIssueQuantityForLine(row);
        if (next <= 0) return row;
        return { ...row, issueQuantity: next };
      }),
    );
  }, []);

  const applyDefaultWarehousesForLines = useCallback(async (lines: PickLine[]) => {
    if (!lines.length) return;
    const whPatch: Record<number, number> = {};
    const whNamePatch: Record<number, string> = {};
    await Promise.all(
      lines.map(async (line) => {
        if (!(line.materialId > 0)) return;
        const material = await fetchMaterialForUnitSelectCache(line.materialId);
        const primaryWh = material ? resolvePrimaryDefaultWarehouse(material) : null;
        if (primaryWh && primaryWh.id > 0) {
          whPatch[line.key] = primaryWh.id;
          whNamePatch[line.key] = primaryWh.name;
        }
      }),
    );
    if (Object.keys(whPatch).length) {
      setLineWh((prev) => ({ ...prev, ...whPatch }));
      setLineWhName((prev) => ({ ...prev, ...whNamePatch }));
    }
  }, []);

  const handleBatchApplyWarehouse = useCallback(
    async (warehouseId: number) => {
      const lineIds = pickLines.map((line) => line.key);
      if (!lineIds.length) {
        messageApi.warning(t('app.kuaizhizao.warehouseInbound.msg.noLinesToSetWarehouse'));
        return;
      }
      const whName =
        warehouseOptions.find((o) => o.value === warehouseId)?.name ?? '';
      applyLineWarehouse(lineIds, warehouseId, whName);
      messageApi.success(
        t('app.kuaizhizao.warehouseOutbound.entry.batchWarehouseApplied', { count: lineIds.length }),
      );
    },
    [applyLineWarehouse, messageApi, pickLines, t, warehouseOptions],
  );

  const handleBatchWhModalConfirm = async () => {
    if (batchWhSelectedId == null || !(batchWhSelectedId > 0)) {
      messageApi.warning(t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse'));
      return;
    }
    setBatchWhApplying(true);
    try {
      await handleBatchApplyWarehouse(batchWhSelectedId);
      setBatchWhModalOpen(false);
    } finally {
      setBatchWhApplying(false);
    }
  };

  const appendNonBomMaterialsFromPicker = useCallback(
    async (materials: Material[]) => {
      if (!materials.length) {
        setNonBomMaterialPickerOpen(false);
        return;
      }
      const newLines: PickLine[] = [];
      let skipped = 0;
      for (const mat of materials) {
        const materialId = Number(mat.id);
        if (!(materialId > 0)) continue;
        if (pickLines.some((row) => row.materialId === materialId)) {
          skipped += 1;
          continue;
        }
        const nextKey = extraLineKeyRef.current;
        extraLineKeyRef.current -= 1;
        const code = String(mat.mainCode ?? (mat as { code?: string }).code ?? '').trim();
        const name = String(mat.name ?? '').trim();
        newLines.push({
          key: nextKey,
          materialId,
          materialCode: code,
          materialName: name,
          unit: resolveMaterialScenarioUnit(mat, 'production'),
          requiredQuantity: 0,
          pickedQuantity: 0,
          pendingQuantity: 0,
          issueQuantity: 0,
          isNonBomExtra: true,
        });
      }
      if (!newLines.length) {
        if (skipped > 0) {
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.entry.nonBomMaterialDuplicate'));
        }
        setNonBomMaterialPickerOpen(false);
        return;
      }
      setPickLines((prev) => [...prev, ...newLines]);
      await applyDefaultWarehousesForLines(newLines);
      const meta = await loadConfirmPreviewMaterialMeta(
        newLines.map((line) => ({
          id: line.materialId,
          material_id: line.materialId,
          material_code: line.materialCode,
        })),
      );
      setMaterialMeta((prev) => ({ ...prev, ...meta }));
      setNonBomMaterialPickerOpen(false);
      if (skipped > 0) {
        messageApi.warning(t('app.kuaizhizao.warehouseOutbound.entry.nonBomMaterialPartialSkipped', { count: skipped }));
      }
      messageApi.success(
        t('app.kuaizhizao.warehouseOutbound.entry.nonBomMaterialsAdded', { count: newLines.length }),
      );
    },
    [applyDefaultWarehousesForLines, messageApi, pickLines, t],
  );

  useEffect(() => {
    const pairs = pickLines
      .map((line) => ({ materialId: line.materialId, warehouseId: lineWh[line.key] }))
      .filter((p) => p.warehouseId != null && p.warehouseId > 0);
    if (!pairs.length) {
      setBatchOptionsByKey({});
      return;
    }

    let cancelled = false;
    void (async () => {
      setBatchOptionsLoading(true);
      try {
        const next: Record<string, InventoryPickOption[]> = {};
        await Promise.all(
          pairs.map(async ({ materialId, warehouseId }) => {
            const key = lineBatchKey(materialId, warehouseId);
            const map = await loadBatchOptionsByMaterialId(
              [materialId],
              warehouseId,
              (batch, qty, warehouseName) =>
                warehouseName
                  ? t('app.kuaizhizao.warehouseOutbound.confirm.batchAvailableWithWh', {
                      batch,
                      qty,
                      warehouse: warehouseName,
                    })
                  : t('app.kuaizhizao.warehouseOutbound.confirm.batchAvailable', { batch, qty }),
            );
            next[key] = map[materialId] ?? [];
          }),
        );
        if (!cancelled) setBatchOptionsByKey(next);
      } catch {
        if (!cancelled) setBatchOptionsByKey({});
      } finally {
        if (!cancelled) setBatchOptionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lineWh, pickLines, t]);

  useEffect(() => {
    const uuids = [
      ...new Set(
        pickLines
          .map((line) => materialMeta[line.materialId]?.materialUuid)
          .filter((uuid): uuid is string => !!uuid),
      ),
    ];
    if (!uuids.length) {
      setSerialOptionsByUuid({});
      return;
    }

    let cancelled = false;
    void (async () => {
      setSerialOptionsLoading(true);
      try {
        const next: Record<string, InventoryPickOption[]> = {};
        await Promise.all(
          uuids.map(async (uuid) => {
            next[uuid] = await loadInStockSerialOptions(uuid);
          }),
        );
        if (!cancelled) setSerialOptionsByUuid(next);
      } catch {
        if (!cancelled) setSerialOptionsByUuid({});
      } finally {
        if (!cancelled) setSerialOptionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pickLines, materialMeta]);

  useEffect(() => {
    if (!pickLines.length) return;
    setBatchAllocations((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const line of pickLines) {
        const meta = materialMeta[line.materialId];
        if (!isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) continue;
        const whId = lineWh[line.key];
        if (!(whId > 0)) continue;
        const opts = batchOptionsByKey[lineBatchKey(line.materialId, whId)] ?? [];
        if (!opts.length) continue;
        const current = prev[line.key] ?? [];
        const issueQty = Number(line.issueQuantity || 0);
        // 仅一条在库批号且尚未选择时自动带出，并按本次发料分摊
        if (!current.length) {
          if (opts.length !== 1) continue;
          const resolved = resolveOutboundConfirmBatchValue(undefined, opts);
          if (!resolved) continue;
          next[line.key] = allocateBatchQuantitiesFifo(issueQty, [resolved], opts);
          changed = true;
          continue;
        }
        // 本次发料变化时，在已选批号间重新 FIFO 分摊（保留批号选择）
        const nos = current.map((a) => a.batchNo);
        const redistributed = allocateBatchQuantitiesFifo(issueQty, nos, opts, current);
        const same =
          redistributed.length === current.length &&
          redistributed.every(
            (a, i) =>
              a.batchNo === current[i]?.batchNo &&
              Math.abs(a.quantity - (current[i]?.quantity ?? 0)) < 1e-6,
          );
        if (!same) {
          next[line.key] = redistributed;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [batchOptionsByKey, lineWh, materialMeta, pickLines]);

  const lineColumns = useMemo(
    () =>
      filterWarehouseTrackingColumns(
        [
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.materialCode'),
        dataIndex: 'materialCode',
        width: 120,
        ellipsis: true,
        ...DOCUMENT_DETAIL_TEXT_COL,
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.materialName'),
        dataIndex: 'materialName',
        width: 168,
        ellipsis: true,
        ...DOCUMENT_DETAIL_TEXT_COL,
        render: (value: string) => (
          <Typography.Text ellipsis={{ tooltip: value }} style={{ maxWidth: '100%' }}>
            {value}
          </Typography.Text>
        ),
      },
      {
        title: t('common.unit'),
        dataIndex: 'unit',
        width: DOCUMENT_DETAIL_COL_WIDTH.unit,
        align: 'center' as const,
        ellipsis: true,
        render: (value: string) => String(value ?? '').trim() || '—',
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.entry.requiredQty'),
        dataIndex: 'requiredQuantity',
        width: 120,
        align: 'right' as const,
        render: (value: number, line: PickLine) =>
          line.isNonBomExtra ? '—' : formatQuantityWithUnit(value, line.unit),
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.pull.colPickedQty'),
        dataIndex: 'pickedQuantity',
        width: 120,
        align: 'right' as const,
        render: (value: number, line: PickLine) =>
          line.isNonBomExtra ? '—' : formatQuantityWithUnit(value, line.unit),
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.pull.colPickableQty'),
        dataIndex: 'pendingQuantity',
        width: 120,
        align: 'right' as const,
        render: (value: number, line: PickLine) =>
          line.isNonBomExtra ? '—' : formatQuantityWithUnit(value, line.unit),
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.pull.colCurrentStock'),
        key: 'currentStock',
        width: 100,
        align: 'right' as const,
        render: (_: unknown, line: PickLine) => {
          const whId = lineWh[line.key];
          if (!(whId > 0)) return '—';
          if (batchOptionsLoading) return '…';
          const stock = sumInventoryPickOptionQty(
            batchOptionsByKey[lineBatchKey(line.materialId, whId)],
          );
          const insufficient = !line.isNonBomExtra && stock < line.pendingQuantity;
          return (
            <Typography.Text type={insufficient ? 'danger' : undefined}>
              {formatQuantity(stock)}
            </Typography.Text>
          );
        },
      },
      {
        title: (
          <>
            {t('app.kuaizhizao.warehouseOutbound.col.warehouseName')}
            <Typography.Text type="danger"> *</Typography.Text>
          </>
        ),
        key: 'warehouse',
        width: 220,
        render: (_: unknown, line: PickLine) => (
          <UniWhDropdown
            style={{ width: '100%', minWidth: 160 }}
            hostResource={OUTBOUND_HOST_RESOURCE}
            materialId={line.materialId > 0 ? line.materialId : undefined}
            showStock={line.materialId > 0}
            sortByStock={line.materialId > 0}
            placeholder={t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse')}
            value={lineWh[line.key]}
            getPopupContainer={getPopupContainerInModal}
            onChange={(nv, wh) => {
              const warehouseId = Number(nv || 0);
              if (!(warehouseId > 0)) return;
              applyLineWarehouse([line.key], warehouseId, wh?.name ?? '');
            }}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.location'),
        key: 'location',
        width: 150,
        render: (_: unknown, line: PickLine) => {
          const whId = lineWh[line.key];
          if (!(whId > 0)) {
            return t('app.kuaizhizao.warehouseInbound.field.selectWarehouseFirst');
          }
          const tr = lineLoc[line.key] ?? {};
          return (
            <PurchaseInboundLineLocationCell
              materialId={line.materialId > 0 ? line.materialId : undefined}
              warehouseId={whId}
              locationId={tr.location_id}
              selectWarehouseFirstPlaceholder={t('app.kuaizhizao.warehouseInbound.field.selectWarehouseFirst')}
              selectLocationPlaceholder={t('app.kuaizhizao.warehouseInbound.field.selectLocation')}
              onChange={(v, loc) => {
                setLineLoc((prev) => ({
                  ...prev,
                  [line.key]: {
                    location_id: v ?? undefined,
                    location_code: loc?.code ?? '',
                  },
                }));
              }}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.batchNo'),
        key: 'batch',
        width: 220,
        render: (_: unknown, line: PickLine) => {
          const meta = materialMeta[line.materialId];
          if (!isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) return '—';
          const whId = lineWh[line.key];
          if (!(whId > 0)) return '—';
          const opts = batchOptionsByKey[lineBatchKey(line.materialId, whId)] ?? [];
          const materialLabel = [line.materialCode, line.materialName].filter(Boolean).join(' - ');
          return (
            <OutboundBatchAllocationField
              value={batchAllocations[line.key] ?? []}
              onChange={(next) =>
                setBatchAllocations((prev) => ({
                  ...prev,
                  [line.key]: next,
                }))
              }
              options={opts}
              totalQuantity={Number(line.issueQuantity || 0)}
              loading={batchOptionsLoading}
              materialLabel={materialLabel}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.serialNo'),
        key: 'serial',
        width: 160,
        render: (_: unknown, line: PickLine) => {
          const meta = materialMeta[line.materialId];
          if (!isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged)) return '—';
          const qty = Number(line.issueQuantity || 0);
          const uuid = meta.materialUuid;
          const opts = uuid ? serialOptionsByUuid[uuid] ?? [] : [];
          const materialLabel = [line.materialCode, line.materialName].filter(Boolean).join(' - ');
          return (
            <OutboundSerialPickerField
              value={serials[line.key] ?? []}
              onChange={(next) => setSerials((prev) => ({ ...prev, [line.key]: next }))}
              options={opts}
              maxCount={qty > 0 ? qty : undefined}
              loading={serialOptionsLoading}
              materialLabel={materialLabel}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.entry.thisIssue'),
        key: 'issueQuantity',
        width: 140,
        render: (_: unknown, line: PickLine) => (
          <InputNumber
            {...buildNumericInputNumberProps('quantity', quantityDecimals, {
              max: line.isNonBomExtra ? undefined : line.pendingQuantity,
              value: line.issueQuantity,
              onChange: (v) => {
                let qty = Number(v ?? 0);
                if (!Number.isFinite(qty) || qty < 0) qty = 0;
                if (!line.isNonBomExtra) {
                  const pending = Number(line.pendingQuantity);
                  if (Number.isFinite(pending) && qty > pending) qty = pending;
                }
                setPickLines((prev) =>
                  prev.map((row) =>
                    row.key === line.key ? { ...row, issueQuantity: qty } : row,
                  ),
                );
              },
            })}
          />
        ),
      },
      ...(allowNonBomProductionIssue
        ? [
            {
              title: t('common.action'),
              key: 'rowActions',
              width: 56,
              align: 'center' as const,
              fixed: 'right' as const,
              render: (_: unknown, line: PickLine) =>
                line.isNonBomExtra ? (
                  <Button
                    type="link"
                    danger
                    size="small"
                    icon={<DeleteOutlined />}
                    aria-label={t('common.delete')}
                    onClick={() => {
                      setPickLines((prev) => prev.filter((row) => row.key !== line.key));
                      setLineWh((prev) => {
                        const next = { ...prev };
                        delete next[line.key];
                        return next;
                      });
                      setLineWhName((prev) => {
                        const next = { ...prev };
                        delete next[line.key];
                        return next;
                      });
                      setLineLoc((prev) => {
                        const next = { ...prev };
                        delete next[line.key];
                        return next;
                      });
                      setBatchAllocations((prev) => {
                        const next = { ...prev };
                        delete next[line.key];
                        return next;
                      });
                      setSerials((prev) => {
                        const next = { ...prev };
                        delete next[line.key];
                        return next;
                      });
                    }}
                  />
                ) : null,
            },
          ]
        : []),
        ],
        trackingFlags,
      ),
    [
      allowNonBomProductionIssue,
      applyLineWarehouse,
      batchAllocations,
      batchOptionsByKey,
      batchOptionsLoading,
      lineLoc,
      lineWh,
      materialMeta,
      quantityDecimals,
      serialOptionsByUuid,
      serialOptionsLoading,
      serials,
      t,
      trackingFlags,
    ],
  );

  const leavePage = useCallback(() => {
    clearDraft();
    navigateLeavingPullEntry(
      navigate,
      OUTBOUND_LIST_PATH,
      pullEntryTabKey(location.pathname, location.search),
    );
  }, [clearDraft, navigate, location.pathname, location.search]);

  useEffect(() => {
    bindSnapshot(() => ({
      lineWh,
      lineWhName,
      lineLoc,
      batchAllocations,
      serials,
      notes,
      pickingTime:
        pickingTime?.isValid() ? toApiBusinessDocumentDateTime(pickingTime) : undefined,
      receiverUuid: operatorHook.receiverUuid,
      receiverName: operatorHook.receiverName,
      issueQuantities: Object.fromEntries(pickLines.map((line) => [line.key, line.issueQuantity])),
      // 可领上限以预览接口 pending 为准，不把 maxQuantities 写入草稿（避免 0 覆盖小数待领）
    }));
    persistNow();
  }, [
    lineWh,
    lineWhName,
    lineLoc,
    batchAllocations,
    serials,
    notes,
    pickingTime,
    pickLines,
    operatorHook.receiverUuid,
    operatorHook.receiverName,
    bindSnapshot,
    persistNow,
  ]);

  useEffect(() => {
    if (!(Number.isFinite(woId) && woId > 0)) {
      messageApi.error(t('app.kuaizhizao.warehouseOutbound.entry.invalidWorkOrder'));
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
  }, [pagePath, pageTitle]);

  useEffect(() => {
    if (!Number.isFinite(woId) || woId <= 0 || initRef.current) return;
    initRef.current = true;
    void (async () => {
      setLoading(true);
      try {
        const [woRaw, whRes, previewRaw] = await Promise.all([
          workOrderApi.get(String(woId)),
          masterWarehouseApi.list({ is_active: true, limit: 500 }),
          fromMaterialCall
            ? warehouseApi.materialCall.previewPushProductionPicking(materialCallId)
            : (workOrderApi.previewPushProductionPicking(woId) as Promise<PushPreviewResponse>),
        ]);
        const previewItems = (previewRaw as { items?: typeof previewRaw.items })?.items ?? [];
        if (previewRaw?.has_blocking_issues && !previewItems.length) {
          messageApi.warning(
            (previewRaw as { blocking_reason?: string }).blocking_reason ||
              t('app.kuaizhizao.warehouseOutbound.pull.woPreviewNoLines'),
          );
          leavePage();
          return;
        }
        if (!previewItems.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.pull.woPreviewNoLines'));
          leavePage();
          return;
        }
        const previewMeta = previewRaw as {
          pending_picking_id?: number;
          pending_picking_code?: string;
          pending_picking_warning?: string;
        };
        if (previewMeta.pending_picking_warning) {
          setPendingPickingMeta({
            id: Number(previewMeta.pending_picking_id) || undefined,
            code: previewMeta.pending_picking_code,
            warning: previewMeta.pending_picking_warning,
          });
        } else {
          setPendingPickingMeta(null);
        }
        setWorkOrder(woRaw as Record<string, unknown>);
        setWarehouseOptions(mapWarehouseSelectOptions(whRes));
        setPreviewSummary(previewRaw.summary ?? null);
        const maxMap: Record<number, number> = {};
        const lines = previewItems.map((row) => {
          const materialId = Number(row.item_id);
          const pending = Number(row.max_push_quantity ?? 0);
          maxMap[materialId] = pending;
          const baseLine: PickLine = {
            key: materialId,
            materialId,
            materialCode: String(row.material_code ?? ''),
            materialName: String(row.material_name ?? ''),
            unit: String(row.material_unit ?? ''),
            requiredQuantity: Number(row.quantity ?? 0),
            pickedQuantity: Number(row.pushed_quantity ?? 0),
            pendingQuantity: pending,
            issueQuantity: 0,
          };
          return {
            ...baseLine,
            issueQuantity: defaultIssueQuantityForLine(baseLine),
          };
        });
        setPickLines(lines);
        setMaxQuantities(maxMap);
        const meta = await loadConfirmPreviewMaterialMeta(
          lines.map((line) => ({
            id: line.materialId,
            material_id: line.materialId,
            material_code: line.materialCode,
          })),
        );
        setMaterialMeta(meta);
        let hasDraftWh = false;
        applyDraftOnce((draft) => {
          // 兼容历史草稿：曾把表头「默认仓」写成 defaultWarehouseId / warehouseId
          const legacyHeaderWhId = draftOptionalNumber(draft.defaultWarehouseId ?? draft.warehouseId);
          if (typeof draft.notes === 'string') setNotes(draft.notes);
          if (draft.pickingTime) {
            const parsed = draftDayjs(draft.pickingTime);
            setPickingTime(parsed?.isValid() ? parsed.startOf('day') : null);
          }
          // 不恢复 draft.maxQuantities：可领上限始终以本次预览 pendingQuantity 为准
          if (draft.lineWh) {
            hasDraftWh = true;
            setLineWh(mergeRecordMaps({}, draft.lineWh as Record<number, number>));
          } else if (legacyHeaderWhId != null) {
            hasDraftWh = true;
            setLineWh(Object.fromEntries(lines.map((line) => [line.key, legacyHeaderWhId])));
          }
          if (draft.lineWhName) {
            setLineWhName(mergeRecordMaps({}, draft.lineWhName as Record<number, string>));
          }
          if (draft.lineLoc) {
            setLineLoc(mergeRecordMaps({}, draft.lineLoc as Record<number, LineLocEntry>));
          }
          const draftBatchRaw = (draft.batchAllocations ?? draft.batchNumbers) as
            | Record<number, unknown>
            | undefined;
          if (draftBatchRaw) {
            const restored: Record<number, OutboundBatchAllocation[]> = {};
            for (const [midStr, raw] of Object.entries(draftBatchRaw)) {
              const mid = Number(midStr);
              if (!(mid > 0)) continue;
              const issueQty = Number(
                (draft.issueQuantities as Record<number, number> | undefined)?.[mid] ?? 0,
              );
              const allocs = coerceBatchAllocationsDraft(raw, issueQty);
              if (allocs?.length) restored[mid] = allocs;
            }
            if (Object.keys(restored).length) setBatchAllocations(restored);
          }
          if (draft.serials) {
            setSerials(mergeRecordMaps({}, draft.serials as Record<number, string[]>));
          }
          operatorHook.restoreReceiver(
            typeof draft.receiverUuid === 'string' ? draft.receiverUuid : undefined,
            typeof draft.receiverName === 'string' ? draft.receiverName : undefined,
          );
          if (draft.issueQuantities) {
            const qtyRaw = draft.issueQuantities as Record<string, unknown>;
            const byLineKey = sanitizePullEntryLineQuantities(qtyRaw);
            setPickLines((prev) =>
              mergeLineIssueQuantities(
                mergeMaterialIssueQuantities(prev, byLineKey),
                byLineKey,
              ).map((row) => {
                if (row.isNonBomExtra) return row;
                const pending = Number(row.pendingQuantity);
                const issue = Number(row.issueQuantity);
                if (Number.isFinite(pending) && Number.isFinite(issue) && issue > pending) {
                  return { ...row, issueQuantity: pending };
                }
                return row;
              }),
            );
          }
        });
        if (!hasDraftWh) {
          await applyDefaultWarehousesForLines(lines);
        }
      } catch (e: unknown) {
        messageApi.error((e as Error)?.message || t('app.kuaizhizao.warehouseOutbound.entry.loadWorkOrderFailed'));
        leavePage();
      } finally {
        setLoading(false);
      }
    })();
  }, [
    woId,
    materialCallId,
    fromMaterialCall,
    leavePage,
    messageApi,
    t,
    applyDraftOnce,
    operatorHook.restoreReceiver,
    applyDefaultWarehousesForLines,
  ]);

  const submit = async (mode: 'draft' | 'confirm') => {
    const activeLines = pickLines.filter((line) => line.issueQuantity > 0);
    if (!activeLines.length) {
      messageApi.warning(t('app.kuaizhizao.warehouseOutbound.entry.fillIssueQty'));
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
    for (const line of activeLines) {
      if (!line.isNonBomExtra) {
        // 真源：行上待领数量（与表列一致）。禁止用 maxQuantities?? 因草稿/历史 0 会挡住小数尾差。
        const max = Number(line.pendingQuantity);
        if (issueQtyExceedsPending(line.issueQuantity, max, quantityDecimals)) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.entry.qtyExceedsPickable', {
              material: line.materialCode || line.materialName,
              max: formatQuantity(max),
            }),
          );
          return;
        }
      }
      const wh = lineWh[line.key];
      const materialLabel = line.materialCode || line.materialName || String(line.materialId);
      if (wh == null || !(wh > 0)) {
        messageApi.error(
          t('app.kuaizhizao.salesOrder.pushShipmentSelectLineWarehouse', {
            material: materialLabel,
          }),
        );
        return;
      }
      const loc = lineLoc[line.key] ?? {};
      const needLoc = await lineLocationSelectionRequired(wh, loc.location_id, loc.location_code);
      if (needLoc) {
        messageApi.error(
          t('app.kuaizhizao.warehouseOutbound.msg.selectLocationForMaterial', {
            material: materialLabel,
          }),
        );
        return;
      }
      const meta = materialMeta[line.materialId];
      if (mode === 'confirm' && isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged)) {
        const opts = batchOptionsByKey[lineBatchKey(line.materialId, wh)] ?? [];
        const allocs = batchAllocations[line.key] ?? [];
        if (!isValidOutboundBatchAllocations(allocs, opts, line.issueQuantity)) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchAllocationRequired', {
              material: line.materialCode || line.materialName,
              qty: line.issueQuantity,
              batches: opts.map((o) => o.value).join('、') || '—',
            }),
          );
          return;
        }
      }
      if (mode === 'confirm' && isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged)) {
        const pickedSerials = serials[line.key] ?? [];
        if (pickedSerials.length !== line.issueQuantity) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.entry.serialCountMismatch', {
              material: line.materialCode || line.materialName,
              required: line.issueQuantity,
              actual: pickedSerials.length,
            }),
          );
          return;
        }
      }
      // 序列号物料暂不支持同一次领料拆多批（序列归属批号需一一对应）
      if (
        isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged) &&
        (batchAllocations[line.key] ?? []).filter((a) => Number(a.quantity) > 0).length > 1
      ) {
        messageApi.error(
          t('app.kuaizhizao.warehouseOutbound.confirm.batchSerialMultiNotSupported', {
            material: line.materialCode || line.materialName,
          }),
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const submitLines = activeLines.flatMap((line) => {
        const whId = lineWh[line.key];
        const lineSerials = serials[line.key] ?? [];
        const meta = materialMeta[line.materialId];
        const allocs = (batchAllocations[line.key] ?? []).filter(
          (a) => String(a.batchNo).trim() && Number(a.quantity) > 0,
        );
        const locEntry = lineLoc[line.key] ?? {};
        const base = {
          material_id: line.materialId,
          material_code: line.materialCode,
          material_name: line.materialName,
          material_unit: line.unit || '个',
          warehouse_id: whId,
          warehouse_name:
            lineWhName[line.key] ||
            warehouseOptions.find((o) => o.value === whId)?.name,
          location_id:
            locEntry.location_id != null && Number(locEntry.location_id) > 0
              ? Number(locEntry.location_id)
              : undefined,
          location_code: String(locEntry.location_code ?? '').trim() || undefined,
          serial_numbers: lineSerials.length ? lineSerials : undefined,
        };
        // 批号管理：按批拆行（同物料多批 → 多条 ProductionPickingItem）
        if (isMaterialBatchEntryEnabled(trackingFlags, meta?.batchManaged) && allocs.length > 0) {
          return allocs.map((a) => ({
            ...base,
            issue_quantity: a.quantity,
            batch_number: a.batchNo,
          }));
        }
        return [
          {
            ...base,
            issue_quantity: line.issueQuantity,
            batch_number: undefined as string | undefined,
          },
        ];
      });
      const pickingHeader = {
        ...(pickingTime?.isValid() ? { picking_time: toApiBusinessDocumentDateTime(pickingTime) } : {}),
        picker_id: operatorHook.receiverId,
        picker_name: operatorHook.receiverName.trim() || undefined,
        ...pickDept,
      };
      const created = fromMaterialCall
        ? await warehouseApi.materialCall.pushProductionPicking(materialCallId, {
            material_call_id: materialCallId,
            ...pickingHeader,
            notes: notes.trim() || undefined,
            lines: submitLines,
          })
        : await warehouseApi.productionPicking.pullFromWorkOrder({
            work_order_id: woId,
            ...pickingHeader,
            notes: notes.trim() || undefined,
            lines: submitLines,
          });
      if (created?.id == null) {
        messageApi.error(t('app.kuaizhizao.warehouseOutbound.entry.noPickingId'));
        return;
      }
      invalidateMenuBadgeCounts();
      clearDraft();
      if (mode === 'confirm') {
        if (productionPickingAuditRequired) {
          messageApi.success(
            t('app.kuaizhizao.warehouseOutbound.picking.createdPendingAudit', {
              code: created.picking_code ? `：${created.picking_code}` : '',
            }),
          );
        }
        navigateLeavingPullEntry(
          navigate,
          OUTBOUND_LIST_PATH,
          pullEntryTabKey(location.pathname, location.search),
          {
            outboundOpenDetail: {
              id: Number(created.id),
              outbound_type: 'production_picking',
            },
            outboundHubEntry: { outboundTypeFilter: 'production_picking' },
          },
        );
      } else {
        messageApi.success(
          t('app.kuaizhizao.warehouseOutbound.entry.draftPickingCreated', {
            code: created.picking_code ? `：${created.picking_code}` : '',
          }),
        );
        leavePage();
      }
    } catch (e: unknown) {
      const err = e as { message?: string; response?: { data?: { detail?: string } } };
      messageApi.error(err?.message || err?.response?.data?.detail || t('common.saveFailed'));
    } finally {
      setSubmitting(false);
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
            <Button disabled={submitting || loading} onClick={leavePage}>
              {t('common.cancel')}
            </Button>
            <Button loading={submitting} disabled={loading || pickLines.length === 0} onClick={() => void submit('draft')}>
              {t('app.kuaizhizao.warehouseOutbound.action.generateDraft')}
            </Button>
            <Button type="primary" loading={submitting} disabled={loading || pickLines.length === 0} onClick={() => void submit('confirm')}>
              {t('app.kuaizhizao.warehouseOutbound.action.confirmOutbound')}
            </Button>
          </Space>
        </>
      }
    >
      <Spin spinning={loading}>
        <Card styles={{ body: { padding: PAGE_SPACING.PADDING } }}>
          {pendingPickingMeta?.warning ? (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: PAGE_SPACING.BLOCK_GAP }}
              title={t('app.kuaizhizao.warehouseOutbound.entry.pendingPickingHintTitle')}
              description={
                pendingPickingMeta.code
                  ? t('app.kuaizhizao.warehouseOutbound.entry.pendingPickingHintWithCode', {
                      code: pendingPickingMeta.code,
                      hint: pendingPickingMeta.warning,
                    })
                  : pendingPickingMeta.warning
              }
            />
          ) : null}
          {!fromMaterialCall && !allowNonBomProductionIssue ? (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: PAGE_SPACING.BLOCK_GAP }}
              title={t('app.kuaizhizao.warehouseOutbound.entry.nonBomDisabledHintTitle')}
              description={t('app.kuaizhizao.warehouseOutbound.entry.nonBomDisabledHintDesc')}
            />
          ) : null}
          {workOrder && (
            <Form layout="vertical" requiredMark={false}>
              <Row gutter={16}>
                <Col xs={24} sm={12} lg={6}>
                  <Form.Item label={t('app.kuaizhizao.warehouseOutbound.field.outboundType')}>
                    <ReadOnlyFormValue value={getOutboundIssueTypeLabel(t, 'production_picking')} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <Form.Item label={t('app.kuaizhizao.warehouseOutbound.col.workOrderCode')}>
                    <ReadOnlyFormValue value={woCode} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <Form.Item label={t('app.kuaizhizao.warehouseOutbound.entry.product')}>
                    <ReadOnlyFormValue value={String(workOrder.product_name ?? workOrder.name ?? '')} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <Form.Item label={t('app.kuaizhizao.warehouseOutbound.entry.workOrderStatus')}>
                    <ReadOnlyFormValue value={translateWorkOrderLifecycleStatus(t, workOrder.status)} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <Form.Item label={t('app.kuaizhizao.warehouseOutbound.entry.plannedQty')}>
                    <ReadOnlyFormValue value={String(workOrder.quantity ?? '')} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <Form.Item label={t('app.kuaizhizao.warehouseOutbound.entry.plannedStart')}>
                    <ReadOnlyFormValue
                      value={
                        workOrder.planned_start_date
                          ? formatDateBySiteSetting(String(workOrder.planned_start_date))
                          : undefined
                      }
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <Form.Item label={t('app.kuaizhizao.warehouseOutbound.field.documentDate')}>
                    <DatePicker
                      style={{ width: '100%' }}
                      value={pickingTime}
                      onChange={(v) => setPickingTime(v ? v.startOf('day') : null)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <OutboundEntryOperatorField
                    hook={operatorHook}
                    label={t('app.kuaizhizao.warehouseOutbound.field.picker')}
                  />
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <OutboundEntryPickDepartmentField hook={pickDepartmentHook} />
                </Col>
              </Row>
            </Form>
          )}
          <div className="uni-table-detail" style={{ marginTop: PAGE_SPACING.BLOCK_GAP }}>
            <UniTableDetailHeader
              title={t('app.kuaizhizao.warehouseOutbound.entry.issueDetails')}
              headerExtra={
                <Space wrap size={8}>
                  {previewSummary ? (
                    <Typography.Text type="secondary">
                      {previewSummary}
                      {totalIssueQty > 0 ? ` / 本次领料 ${totalIssueQty}` : ''}
                    </Typography.Text>
                  ) : null}
                  <Button size="small" onClick={() => setBatchWhModalOpen(true)} disabled={!pickLines.length}>
                    {t('app.kuaizhizao.warehouseOutbound.entry.batchSetLineWarehouse')}
                  </Button>
                  {allowNonBomProductionIssue ? (
                    <Button
                      size="small"
                      type="primary"
                      ghost
                      onClick={() => setNonBomMaterialPickerOpen(true)}
                    >
                      {t('app.kuaizhizao.warehouseOutbound.entry.addNonBomMaterial')}
                    </Button>
                  ) : null}
                </Space>
              }
            />
            <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
            <div className="uni-table-detail-body">
              <div className="uni-table-detail-scroll">
                <Table
                  className="uni-detail-table warehouse-detail-table"
                  size="small"
                  rowKey="key"
                  tableLayout="fixed"
                  pagination={false}
                  scroll={{ x: 1680 }}
                  dataSource={pickLines}
                  columns={lineColumns}
                  locale={{ emptyText: t('app.kuaizhizao.warehouseOutbound.pull.woPreviewNoLines') }}
                />
              </div>
            </div>
          </div>
          {workOrder ? (
            <Form layout="vertical" requiredMark={false} style={{ marginTop: PAGE_SPACING.BLOCK_GAP }}>
              <OutboundEntryRemarksSection value={notes} onChange={setNotes} />
            </Form>
          ) : null}
        </Card>
      </Spin>
      <UniMaterialBatchPicker
        open={nonBomMaterialPickerOpen}
        onCancel={() => setNonBomMaterialPickerOpen(false)}
        onConfirm={(materials) => void appendNonBomMaterialsFromPicker(materials)}
        hostResource={OUTBOUND_HOST_RESOURCE}
      />
      <Modal
        {...MODAL_CONFIG}
        title={t('app.kuaizhizao.warehouseOutbound.entry.batchSetLineWarehouse')}
        open={batchWhModalOpen}
        onCancel={() => setBatchWhModalOpen(false)}
        onOk={() => void handleBatchWhModalConfirm()}
        confirmLoading={batchWhApplying}
        destroyOnHidden
      >
        <UniWhDropdown
          style={{ width: '100%' }}
          hostResource={OUTBOUND_HOST_RESOURCE}
          placeholder={t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse')}
          value={batchWhSelectedId}
          getPopupContainer={getPopupContainerInModal}
          onChange={(v) => setBatchWhSelectedId(v != null ? Number(v) : undefined)}
        />
      </Modal>
    </DocumentFormPageLayout>
  );
};

export default OutboundWorkOrderPullEntryPage;
