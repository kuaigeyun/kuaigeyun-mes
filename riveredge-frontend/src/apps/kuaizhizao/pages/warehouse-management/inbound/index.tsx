/**
 * 入库管理页面
 *
 * 提供入库单的管理功能，支持多种入库类型：采购入库、成品入库（产品入库）、生产退料等。
 */

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  prepareRowActionButton,
  rowActionKind,
  rowActionLabelKeep,
  rowActionPackingBinding,
} from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { getBusinessConfig } from '../../../../../services/businessConfig';
import {
  TOOLBAR_SYNC_PUSH_FLAGS_QUERY_KEY,
} from '../../../../../hooks/useToolbarSyncPushFlags';
import { useNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import { ActionType, ProColumns, ProForm, ProFormItem, type ProFormInstance } from '@ant-design/pro-components';
import { App, Button, Col, DatePicker, Form, Tag, Space, Modal, Row, Table, InputNumber, Input, Typography, Select, Spin, Descriptions, Empty, Upload, theme as AntdTheme } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import {
  EyeOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  RollbackOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { UniTable, type UniTableRequestMeta } from '../../../../../components/uni-table';
import {
  UniTableStackedPrimaryCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import {
  MaterialUnitSelect,
  prefetchMaterialsForUnitSelect,
  registerMaterialsForUnitSelect,
} from '../../../../../components/material-unit-select';
import { useTranslation } from 'react-i18next';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';
import { buildHubMergedCustomFieldColumns } from '../../../../../components/custom-fields/hubCustomFieldListColumns';
import { ListPageTemplate, MODAL_CONFIG, DRAWER_CONFIG, WAREHOUSE_DETAIL_TABLE_STYLES } from '../../../../../components/layout-templates';
import { LinkedDocumentCodesFromFields } from '../../../../../components/linked-document-code';
import { UniPullCreateToolbar, UniPullLoadButton } from '../../../../../components/uni-pull';
import {
  UniBatchMenuButton,
  UniCapabilityExclusiveBatchButton,
  runDocumentBatchDelete,
  pickCapability,
  runCapabilityBatchLoop,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import {
  buildUniPushMenuItems,
  buildUniPushToolbarDisabledReason,
  UniPushToolbarButton,
} from '../../../../../components/uni-push';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { SyncPushHubButton } from '../../../../../components/sync-push-hub';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { inboundHubCapabilityReasonMessage } from '../../../../../hooks/useDocumentCapabilities';
import { useToolbarSyncPushFlags } from '../../../../../hooks/useToolbarSyncPushFlags';
import PurchaseReceiptDocumentPushPanel from './PurchaseReceiptDocumentPushPanel';
import FinishedGoodsReceiptDocumentPushPanel from './FinishedGoodsReceiptDocumentPushPanel';
import { useGlobalStore } from '../../../../../stores';
import { UniTableDetailHeader } from '../../../../../components/uni-table-detail/UniTableDetail';
import { InboundDetailDrawer } from './components/InboundDetailDrawer';
import { WarehouseTraceBriefPrimaryActions } from '../WarehouseTraceBriefFooter';
import {
  warehouseApi,
  outsourceMaterialReceiptApi,
  outsourceMaterialReturnApi,
  outsourceProductReturnApi,
} from '../../../services/production';
import { LinkedIqcPanel, LinkedFqcPanel } from '../../quality-management/components/LinkedInspectionPanel';
import { getInboundLifecycle } from '../../../utils/inboundLifecycle';
import {
  materialApi,
  materialBatchApi,
  materialSerialApi,
  MATERIAL_SERIAL_GENERATE_MAX_COUNT,
} from '../../../../master-data/services/material';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
import { SerialNumbersImportTrigger } from '../../../../../components/serial-numbers-import';
import { loadPullWarehouseReferenceOptions } from '../../../../../components/uni-pull-query';
import {
  PURCHASE_INBOUND_WH_HOST,
  PurchaseInboundLineLocationCell,
  PurchaseInboundLineWarehouseCell,
} from './PurchaseInboundLineWhCells';
import { lineLocationSelectionRequired } from '../../../../../components/uni-wh-dropdown';
import {
  loadConfirmPreviewMaterialMeta,
  type ConfirmPreviewMaterialMeta,
} from './inboundItemTracking';
import {
  fetchWarehouseTrackingFlags,
  filterWarehouseTrackingColumns,
  isMaterialSerialEntryEnabled,
  useWarehouseTrackingFlags,
} from '../shared/warehouseTrackingFlags';
import { buildKuaizhizaoPullCreateMenuItems } from '../../../constants/documentActionRegistry';
import { customerMaterialRegistrationApi } from '../../../services/customer-material-registration';
import { formatBusinessDateOnly, formatQuantity, todaySiteDateString } from '../../../../../utils/format';
import {
  enrichInboundHubOrdersForExport,
  exportWarehouseDocLinesXlsx,
  fetchAllPaged,
  filterWarehouseFlatRowsByExportKeys,
  flattenInboundHubForExport,
  isWarehouseFlatExportRow,
  resolveWarehouseListExportHeaders,
} from '../shared/warehouseDocListExport';
import { getAntdModal } from '../../../../../utils/antdAppApis';
import { renderWarehouseLineQuantity, renderWarehouseHeaderQuantity } from '../shared/warehouseListQuantity';
import { formatApiErrorDetail } from '../../../../../services/api';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { pickAppliedListSearchFormValues } from '../../../../../utils/listLifecycleStage';

import { alignProColumns } from '../../sales-management/shared/documentFieldAlignment';
import {
  DocumentPushProgressBar,
  DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
  ratioToPushProgressPercent,
} from '../../sales-management/shared/DocumentPushProgressBar';
import { WAREHOUSE_DOC_LIST_FIELD_RANK } from '../shared/warehouseDocListFieldRank';
import {
  WarehouseShowAmountSwitch,
  appendWarehouseLineAmountColumns,
  buildWarehouseTotalAmountListColumn,
  KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
  resolveWarehouseHubStackedPartyPrimary,
  renderWarehouseAmountDisplay,
  renderWarehouseAmountCell,
  useWarehouseShowAmount,
} from '../shared/warehouseAmountDisplay';
import { resolvePurchaseReceiptDisplayAmount } from '../../purchase-management/shared/purchaseOrderAmounts';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../../sales-management/shared/documentLineMaterialsPreview';
import InboundQuickPullModals, {
  type InboundQuickPullModalsRef,
} from './InboundQuickPullModals';
import type {
  InboundPullEntryNavigationState,
  PurchaseReceiptEntryHandoff,
} from './inboundPullEntryTypes';
import { fetchInboundHubList } from './inboundListAggregate';
import { fetchInboundHubDetail } from './inboundHubDetail';
import {
  filterInboundHubRowsByDeepLink,
  inboundHubDeepLinkStub,
  parseInboundHubDeepLink,
  resolveInboundDeepLinkId,
  type InboundHubDeepLinkFilter,
} from './inboundHubDeepLink';
import { fetchPurchaseReceiptIqcEnsure } from './inboundPurchaseIqcGate';
import { pullPaymentApplicationFromPurchaseReceipt } from '../../../services/payment-application';
import { PurchaseReceiptIqcReviewModal } from './PurchaseReceiptIqcReviewModal';
import OtherInboundEditModal from './OtherInboundEditModal';
import { ROUTES } from '../../../constants/routes';
import {
  productionReceiptCreatePath,
  productionReceiptEditPath,
  purchaseReceiptCopyCreatePath,
  purchaseReceiptCreatePath,
  purchaseReceiptEditPath,
  resolveInboundListPath,
} from './inboundPaths';
import { materialReturnEditPath } from '../material-returns/materialReturnPaths';
import { fetchCustomerMaterialIqcEnsure } from './inboundCustomerMaterialIqcGate';
import { CustomerMaterialIqcReviewModal } from './CustomerMaterialIqcReviewModal';
import {
  fetchFinishedGoodsReceiptFqcEnsure,
  fetchSemiFinishedGoodsReceiptFqcEnsure,
} from './inboundFinishedGoodsFqcGate';
import { FinishedGoodsReceiptFqcReviewModal } from './FinishedGoodsReceiptFqcReviewModal';
import type {
  EnsureIqcForPurchaseReceiptResult,
  EnsureIqcForCustomerMaterialRegistrationResult,
  EnsureFqcForFinishedGoodsReceiptResult,
} from '../../../services/quality-execution';
import {
  type InboundHubOrder,
  type InboundHubPageProps,
  type InboundReceiptType,
  inboundReceiptTypeLabel,
  inboundReceiptTypeSegmentOptions,
  inboundDocumentTrackingType,
  isInboundConfirmable,
  isInboundEditable,
  isInboundWithdrawable,
  inboundConfirmCapabilityReasonMessage,
  INBOUND_SOURCE_DOC_CODE_FIELDS,
  resolveInboundHubOperator,
  resolveInboundHubDateRaw,
  filterInboundPullCreateMenuSpecs,
  resolveDefaultInboundQuickPullKey,
  isProductionInboundHubScope,
  resolveInboundDocumentPushMode,
} from './inboundHubTypes';
import { formDateRangeFormItemProps, toApiBusinessDocumentDateTime } from '../../../../../utils/formDate';
import {
  requestActiveSupplierNameSelectOptions,
  requestActiveWarehouseSelectOptions,
} from '../shared/warehouseDocHubSearchHelpers';
import { inboundReceiptTypeMarkerValueEnum, renderInboundReceiptTypeMarkerTag } from '../shared/warehouseMarkerTags';
import { readExternalWithdrawMessage } from '../shared/externalWithdrawMessage';
import {
  normalizeInboundHubDetail,
  resolveInboundHubDetailItems,
  resolveInboundHubLineQuantity,
  resolveInboundHubStatusLabel,
  resolveInboundHubStatusTagColor,
} from './inboundHubNormalize';
import { MarkerTag, StatusTag } from '../../../../../constants/statusBadges';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { inboundReceiptTypeToPrintDocumentType } from '../../../utils/kuaizhizaoPrintConfig';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import {
  WAREHOUSE_DOC_PINNED_STATUS_FIELD,
  buildInboundHubStatusValueEnum,
  resolveInboundHubListParams,
} from '../../../utils/warehouseListCore';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  buildInboundConfirmReceiverPayload,
  InboundEntryReceiverField,
  resolveInboundConfirmReceiverFromDetail,
  useInboundReceiverSelect,
} from './inboundEntryShared';
import { runInboundHubConfirmFromRecord } from './inboundHubRunConfirm';
import {
  buildInboundHubDetailLineColumns,
  INBOUND_DETAIL_ITEMS_MIN_WIDTH,
} from '../shared/warehouseLineDetailColumns';

interface InboundOrder extends InboundHubOrder {
  workshop_name?: string;
  notes?: string;
  attachments?: { uid?: string; name?: string; url?: string }[];
  review_status?: string;
  items?: InboundOrderItem[];
}

interface InboundOrderItem {
  id?: number;
  tenant_id?: number;
  receipt_id?: number;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string;
  material_model?: string;
  material_unit?: string;
  purchase_order_item_id?: number;
  receipt_quantity?: number;
  unit_price?: number;
  total_amount?: number;
  qualified_quantity?: number;
  unqualified_quantity?: number;
  process_waste_qty?: number;
  material_waste_qty?: number;
  batch_number?: string;
  serial_numbers?: string[];
  return_quantity?: number;
  status?: string;
  quantity?: number;
  unit?: string;
  notes?: string;
  warehouse_id?: number;
  warehouse_name?: string;
  location_id?: number;
  location_code?: string;
}

/** 单位列展示：直接显示物料单位码，避免 DictionaryLabel 请求 unit 字典（未配置时 404） */
function formatInboundMaterialUnit(val: unknown): string {
  if (val == null || val === '') return '-';
  return String(val);
}

function renderInboundDetailUnitCell(row: InboundOrderItem): React.ReactNode {
  if (row.material_id != null) {
    return (
      <MaterialUnitSelect
        materialId={row.material_id}
        value={row.material_unit ?? row.unit}
        size="small"
        disabled
        noStyle
      />
    );
  }
  return formatInboundMaterialUnit(row.material_unit ?? row.unit);
}

/**
 * 对「已启用批号管理且当前批号为空」的明细，按主数据物料默认批号规则生成批号（每行独立一条，便于多行同料多批次）。
 */
async function prefetchPurchasePreviewBatchNumbers(
  items: any[] | undefined,
  initialBatch: Record<number, string>
): Promise<Record<number, string>> {
  const out: Record<number, string> = { ...initialBatch };
  const { batchManagement } = await fetchWarehouseTrackingFlags();
  if (!batchManagement) return out;
  const rowsNeed = (items || []).filter((it) => {
    if (it?.id == null) return false;
    const id = Number(it.id);
    const existing = String(out[id] ?? it.batch_number ?? '').trim();
    return !existing && String(it.material_code || '').trim() !== '';
  });
  if (rowsNeed.length === 0) return out;

  const codes = [...new Set(rowsNeed.map((it) => String(it.material_code || '').trim()))];
  const materialByCode = new Map<
    string,
    { uuid: string; batchManaged: boolean; defaultBatchRuleId: number | null }
  >();

  await Promise.all(
    codes.map(async (code) => {
      try {
        const res = await materialApi.list({ code, limit: 1 });
        const m = res.items?.[0] ?? null;
        if (!m?.uuid) return;
        const batchManaged = !!(m.batchManaged ?? (m as any).batch_managed);
        const defaultBatchRuleId =
          (m.defaultBatchRuleId ?? (m as any).default_batch_rule_id ?? null) as number | null;
        materialByCode.set(code, {
          uuid: m.uuid,
          batchManaged,
          defaultBatchRuleId:
            defaultBatchRuleId != null && Number(defaultBatchRuleId) > 0 ? Number(defaultBatchRuleId) : null,
        });
      } catch {
        /* 主数据不可用时跳过自动批号 */
      }
    })
  );

  /** 同物料多行：先同步算好每行 offset，避免 Promise.all 并发导致多行同取 offset=0 */
  const previewOffsetByCode = new Map<string, number>();
  const rowPreviewOffset = new Map<number, number>();
  for (const it of rowsNeed) {
    const code = String(it.material_code || '').trim();
    const id = Number(it.id);
    const n = previewOffsetByCode.get(code) ?? 0;
    rowPreviewOffset.set(id, n);
    previewOffsetByCode.set(code, n + 1);
  }
  await Promise.all(
    rowsNeed.map(async (it) => {
      const id = Number(it.id);
      const code = String(it.material_code || '').trim();
      const meta = materialByCode.get(code);
      if (!meta?.batchManaged || !meta.uuid) return;
      const off = rowPreviewOffset.get(id) ?? 0;
      try {
        const res = await materialBatchApi.generate(meta.uuid, {
          ruleId: meta.defaultBatchRuleId != null ? meta.defaultBatchRuleId : undefined,
          preview: true,
          previewOffset: off,
        });
        if (res?.batch_no) out[id] = res.batch_no;
      } catch {
        /* 生成失败则保留空，由用户手工填写 */
      }
    })
  );

  return out;
}

/** 对「已启用序列号管理且当前无序列号」的明细，按主数据默认序列号规则自动生成 */
async function prefetchPurchasePreviewSerialNumbers(
  items: any[] | undefined,
  initialSerial: Record<number, string[]>,
  materialMeta: Record<number, ConfirmPreviewMaterialMeta>,
  qtyMap: Record<number, number>,
): Promise<Record<number, string[]>> {
  const out: Record<number, string[]> = { ...initialSerial };
  const { serialManagement } = await fetchWarehouseTrackingFlags();
  if (!serialManagement) return out;
  const rowsNeed = (items || []).filter((it) => {
    if (it?.id == null) return false;
    const id = Number(it.id);
    if ((out[id]?.length ?? 0) > 0) return false;
    const meta = materialMeta[id];
    if (!meta?.serialManaged || !meta.materialUuid) return false;
    return Number(qtyMap[id] ?? 0) > 0;
  });
  if (rowsNeed.length === 0) return out;

  await Promise.all(
    rowsNeed.map(async (it) => {
      const id = Number(it.id);
      const meta = materialMeta[id];
      if (!meta?.materialUuid) return;
      const count = Math.max(1, Math.floor(Number(qtyMap[id] ?? 0)));
      if (count > MATERIAL_SERIAL_GENERATE_MAX_COUNT) return;
      try {
        const res = await materialSerialApi.generate(meta.materialUuid, count, {
          ruleId: meta.defaultSerialRuleId ?? undefined,
        });
        if (res?.serial_nos?.length) out[id] = res.serial_nos;
      } catch {
        /* 生成失败则保留空，由用户手动录入 */
      }
    }),
  );

  return out;
}

/** 详情明细：物料编码/名称后接规格、型号（与库存即时查询列一致） */
function buildInboundDetailMaterialCols(t: (key: string) => string) {
  const dash = (v: unknown) => (v != null && String(v).trim() ? String(v) : '—');
  return [
    { title: t('app.kuaizhizao.warehouseInbound.col.materialCode'), dataIndex: 'material_code', width: 120, ellipsis: true },
    { title: t('app.kuaizhizao.warehouseInbound.col.materialName'), dataIndex: 'material_name', width: 150, ellipsis: true },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.spec'),
      dataIndex: 'material_spec',
      width: 120,
      ellipsis: true,
      render: (v: unknown) => dash(v),
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.model'),
      dataIndex: 'material_model',
      width: 100,
      ellipsis: true,
      render: (v: unknown) => dash(v),
    },
  ];
}

/** 打开详情时用已预取的物料档案补齐规格/型号（行无快照时） */
function enrichInboundItemsMaterialSpecModel<T extends Record<string, unknown>>(
  items: T[],
  materialById: Map<string, { specification?: string; model?: string }>,
): T[] {
  return items.map((it) => {
    const mid = it.material_id;
    const m = mid != null && mid !== '' ? materialById.get(String(mid)) : undefined;
    const spec =
      String(it.material_spec ?? '').trim() || String(m?.specification ?? '').trim() || undefined;
    const model =
      String(it.material_model ?? it.model ?? '').trim() || String(m?.model ?? '').trim() || undefined;
    if (spec === it.material_spec && model === it.material_model) return it;
    return { ...it, material_spec: spec, material_model: model };
  });
}

function renderInboundDetailSerialCell(t: (key: string, options?: { count?: number }) => string, val: unknown): string {
  if (!Array.isArray(val) || val.length === 0) return '—';
  return t('app.kuaizhizao.warehouseInbound.detail.serialCount', { count: val.length });
}

const PURCHASE_RECEIPT_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_purchase_receipts';
const PRODUCTION_RETURN_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_production_returns';
const FINISHED_GOODS_RECEIPT_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_finished_goods_receipts';
const SEMI_FINISHED_GOODS_RECEIPT_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_semi_finished_goods_receipts';

/** 列表行状态（兼容大小写/空格） */
function inboundRowStatus(record: InboundOrder): string {
  const v = record?.status ?? (record as Record<string, unknown>)?.document_status;
  return String(v ?? '').trim();
}

/** 已入账库存的入库类单据（可撤回冲减库存） */
function isInboundStockPosted(record: InboundOrder): boolean {
  const s = inboundRowStatus(record);
  const sl = s.toLowerCase();
  if (record.receipt_type === 'production_return') {
    return s === '已退料';
  }
  if (record.receipt_type === 'customer_material') {
    return s === 'processed' || s === '已入库';
  }
  if (record.receipt_type === 'sales_return') {
    return s === '已退货' || sl === 'completed';
  }
  if (record.receipt_type === 'material_return') {
    return s === '已归还' || sl === 'completed';
  }
  return (
    s === '已入库' ||
    s === '已退货' ||
    s === '已退料' ||
    s === '已归还' ||
    s === '已完成' ||
    s === '已确认' ||
    sl === 'completed' ||
    sl === 'posted'
  );
}

const INBOUND_DELETABLE_TYPES = new Set([
  'production_return',
  'purchase',
  'finished_goods',
  'semi_finished_goods',
  'sales_return',
  'other_inbound',
  'material_return',
]);

/**
 * 可删判定须与后端一致：
 * - 采购入库：草稿/驳回可删（与 update / purchase_receipt_mutation_block_reason 同门）；
 *   禁止再绑「可确认入库」（确认要先审核，会把草稿误判成不可删）。
 * - 其它入库类型：仍为待确认未过账可删。
 */
function isInboundDeletable(record: InboundOrder): boolean {
  if (!record.id) return false;
  if (!INBOUND_DELETABLE_TYPES.has(String(record.receipt_type ?? ''))) return false;
  if (record.receipt_type === 'purchase') {
    if (record.capabilities?.update != null) {
      return record.capabilities.update.allowed === true;
    }
    return isInboundEditable(record);
  }
  return isInboundConfirmable(record);
}

async function deleteInboundDocument(record: InboundOrder): Promise<void> {
  if (record.receipt_type === 'purchase') {
    await warehouseApi.purchaseReceipt.delete(String(record.id));
  } else if (record.receipt_type === 'finished_goods') {
    await warehouseApi.finishedGoodsReceipt.delete(String(record.id));
  } else if (record.receipt_type === 'semi_finished_goods') {
    await warehouseApi.semiFinishedGoodsReceipt.delete(String(record.id));
  } else if (record.receipt_type === 'production_return') {
    await warehouseApi.productionReturn.delete(String(record.id));
  } else if (record.receipt_type === 'sales_return') {
    await warehouseApi.salesReturn.delete(String(record.id));
  } else if (record.receipt_type === 'other_inbound') {
    await warehouseApi.otherInbound.delete(String(record.id));
  } else if (record.receipt_type === 'material_return') {
    await warehouseApi.materialReturn.delete(String(record.id));
  } else {
    throw new Error('unsupported_inbound_delete_type');
  }
}

/** 工具栏批量撤回：只调接口，不弹 Toast（由 UniCapabilityBatchButton 汇总） */
async function withdrawInboundDocument(record: InboundOrder): Promise<void> {
  const idStr = String(record.id);
  if (record.receipt_type === 'finished_goods') {
    await warehouseApi.finishedGoodsReceipt.withdraw(idStr);
  } else if (record.receipt_type === 'semi_finished_goods') {
    await warehouseApi.semiFinishedGoodsReceipt.withdraw(idStr);
  } else if (record.receipt_type === 'purchase') {
    await warehouseApi.purchaseReceipt.withdraw(idStr);
  } else if (record.receipt_type === 'other_inbound') {
    await warehouseApi.otherInbound.withdraw(idStr);
  } else if (record.receipt_type === 'sales_return') {
    await warehouseApi.salesReturn.withdraw(idStr);
  } else if (record.receipt_type === 'production_return') {
    await warehouseApi.productionReturn.withdraw(idStr);
  } else {
    throw new Error('unsupported_inbound_withdraw_type');
  }
}

function renderInboundRowActions(nodes: React.ReactNode[], keyPrefix: string): React.ReactNode {
  return nodes;
}

const InboundPage: React.FC<InboundHubPageProps> = ({
  fixedReceiptType,
  scopedReceiptTypes,
  headerTitle,
  columnPersistenceId,
  permissionResource = 'kuaizhizao:inbound',
}) => {
  const hubScopedReceiptTypes = useMemo(
    () => (fixedReceiptType ? [fixedReceiptType] : scopedReceiptTypes),
    [fixedReceiptType, scopedReceiptTypes],
  );
  const initialReceiptTypeFilter = fixedReceiptType
    ?? (scopedReceiptTypes?.length === 1 ? scopedReceiptTypes[0] : 'all');
  const hideReceiptTypeFilter = Boolean(fixedReceiptType);
  const { message: messageApi } = App.useApp();
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const { data: businessConfig } = useQuery({
    queryKey: TOOLBAR_SYNC_PUSH_FLAGS_QUERY_KEY,
    queryFn: getBusinessConfig,
    staleTime: 60_000,
  });
  const requireProductionInboundNoticeBeforeConfirm = Boolean(
    businessConfig?.parameters?.production?.require_production_inbound_notice_before_confirm,
  );
  const quantityDecimals = useNumericPrecisionPlaces('quantity');
  const trackingFlags = useWarehouseTrackingFlags();
  const inboundAuditColumn = useMemo(
    () => createListAuditPhaseColumn<InboundOrder>({ t }),
    [t],
  );
  const { token } = AntdTheme.useToken();
  const inboundDetailDrawerZIndex = token.zIndexPopupBase;
  const actionRef = useRef<ActionType>(null);
  const searchFormRef = useRef<ProFormInstance>();
  const tableSearchParamsRef = useRef<Record<string, unknown> | undefined>(undefined);
  const quickPullRef = useRef<InboundQuickPullModalsRef>(null);
  const receiptTypeFilterRef = useRef<string>(initialReceiptTypeFilter);
  const [receiptTypeFilter, setReceiptTypeFilter] = useState<string>(initialReceiptTypeFilter);
  const [showAmount, setShowAmount] = useWarehouseShowAmount();
  const defaultInboundQuickPullKey = useMemo(
    () => resolveDefaultInboundQuickPullKey(hubScopedReceiptTypes),
    [hubScopedReceiptTypes],
  );
  const inboundPullMenuSpecs = useMemo(
    () =>
      filterInboundPullCreateMenuSpecs(
        [
          {
            actionKey: 'purchase_receipt.pull_from_purchase_order',
            onClick: () => quickPullRef.current?.open('purchase_order'),
          },
          {
            actionKey: 'purchase_receipt.pull_from_receipt_notice',
            onClick: () => quickPullRef.current?.open('receipt_notice'),
          },
          {
            actionKey: 'finished_goods_receipt.pull_from_production_inbound_notice',
            onClick: () => quickPullRef.current?.open('production_inbound_notice'),
          },
          ...(requireProductionInboundNoticeBeforeConfirm
            ? []
            : [
                {
                  actionKey: 'inbound.pull_from_work_order',
                  onClick: () => quickPullRef.current?.open('work_order'),
                },
              ]),
          {
            actionKey: 'inbound.pull_from_work_order_for_production_return',
            onClick: () => quickPullRef.current?.open('production_return'),
          },
          {
            actionKey: 'inbound.pull_from_sales_order',
            onClick: () => quickPullRef.current?.open('sales_return'),
          },
          {
            actionKey: 'inbound.pull_from_outsource_work_order',
            onClick: () => quickPullRef.current?.open('outsource'),
          },
          {
            actionKey: 'inbound.pull_from_incoming_inspection',
            onClick: () => quickPullRef.current?.open('incoming_inspection'),
          },
          {
            actionKey: 'inbound.pull_from_finished_goods_inspection',
            onClick: () => quickPullRef.current?.open('finished_goods_inspection'),
          },
        ],
        hubScopedReceiptTypes,
      ),
    [hubScopedReceiptTypes, requireProductionInboundNoticeBeforeConfirm],
  );
  const handleReceiptTypeFilterChange = useCallback((value: string) => {
    const next = value || 'all';
    // 同步写入 ref，避免 setState 后立刻 reload 仍读到旧筛选值
    receiptTypeFilterRef.current = next;
    setReceiptTypeFilter(next);
    searchFormRef.current?.setFieldsValue({
      receipt_type: next === 'all' ? undefined : next,
    });
    actionRef.current?.reload();
  }, []);

  const receiptTypeSelect = useMemo(
    () =>
      hideReceiptTypeFilter ? null : (
        <Select
          value={receiptTypeFilter}
          options={inboundReceiptTypeSegmentOptions(t, hubScopedReceiptTypes)}
          onChange={(v) => handleReceiptTypeFilterChange(String(v))}
          popupMatchSelectWidth={false}
          style={{ width: 160 }}
        />
      ),
    [t, receiptTypeFilter, handleReceiptTypeFilterChange, hideReceiptTypeFilter, hubScopedReceiptTypes],
  );
  const pullLoadLabel = useMemo(
    () => withSingleNewShortcutHint(t('components.uniPull.loadFromDocument')),
    [t],
  );
  const inboundPerms = useResourcePermissions(permissionResource);
  const inboundFormListPath = useMemo(
    () => resolveInboundListPath(location.pathname),
    [location.pathname],
  );
  const handledPoComposeKeyRef = useRef<string | null>(null);
  const enablePurchaseBlankCreate = fixedReceiptType === 'purchase' && inboundPerms.canCreate;
  const enableFinishedGoodsBlankCreate =
    inboundPerms.canCreate &&
    (fixedReceiptType === 'finished_goods' ||
      fixedReceiptType === 'semi_finished_goods' ||
      isProductionInboundHubScope(hubScopedReceiptTypes));

  const productionInboundDualBlankCreate = useMemo(
    () =>
      enableFinishedGoodsBlankCreate &&
      isProductionInboundHubScope(hubScopedReceiptTypes) &&
      !fixedReceiptType,
    [enableFinishedGoodsBlankCreate, hubScopedReceiptTypes, fixedReceiptType],
  );

  const handleCreate = useCallback(() => {
    if (enablePurchaseBlankCreate) {
      navigate(purchaseReceiptCreatePath(inboundFormListPath));
      return;
    }
    if (enableFinishedGoodsBlankCreate) {
      const kind =
        fixedReceiptType === 'semi_finished_goods' ? 'semi_finished_goods' : 'finished_goods';
      navigate(productionReceiptCreatePath(kind, inboundFormListPath));
      return;
    }
    quickPullRef.current?.open(defaultInboundQuickPullKey);
  }, [
    defaultInboundQuickPullKey,
    enableFinishedGoodsBlankCreate,
    enablePurchaseBlankCreate,
    fixedReceiptType,
    inboundFormListPath,
    navigate,
  ]);
  useNewShortcut(handleCreate);

  const purchaseCreateButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.warehouseInbound.createPurchaseReceipt')),
    [t],
  );
  const finishedGoodsCreateButtonLabel = useMemo(() => {
    const key =
      fixedReceiptType === 'semi_finished_goods'
        ? 'app.kuaizhizao.warehouseInbound.createSemiFinishedGoodsReceipt'
        : 'app.kuaizhizao.warehouseInbound.createFinishedGoodsReceipt';
    return withSingleNewShortcutHint(t(key));
  }, [fixedReceiptType, t]);

  const paymentApplicationPerms = useResourcePermissions('kuaizhizao:payment-application');
  const purchaseReturnPerms = useResourcePermissions('kuaizhizao:purchase-return');
  const currentUser = useCurrentUser();
  const packingBindingPerms = useResourcePermissions('kuaizhizao:production-execution-packing-binding');
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const handledDirectConfirmKeyRef = useRef<string | null>(null);
  const handledOpenDetailKeyRef = useRef<string | null>(null);
  const inboundDeepLinkRef = useRef<InboundHubDeepLinkFilter | null>(null);
  const inboundDeepLinkOpenedRef = useRef(false);

  const {
    customFields: purchaseReceiptListCustomFields,
    enrichRecordsWithCustomFields: enrichPurchaseReceiptRecordsWithCustomFields,
    customFieldValues: purchaseReceiptDetailCustomFieldValues,
    loadFieldValuesForDetail: loadPurchaseReceiptFieldValuesForDetail,
    resetDetailFieldValues: resetPurchaseReceiptDetailFieldValues,
  } = useCustomFieldsForList<InboundOrder>({
    tableName: PURCHASE_RECEIPT_CUSTOM_FIELD_TABLE,
    hostResource: KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
  });

  const {
    customFields: productionReturnListCustomFields,
    enrichRecordsWithCustomFields: enrichProductionReturnRecordsWithCustomFields,
    customFieldValues: productionReturnDetailCustomFieldValues,
    loadFieldValuesForDetail: loadProductionReturnFieldValuesForDetail,
    resetDetailFieldValues: resetProductionReturnDetailFieldValues,
  } = useCustomFieldsForList<InboundOrder>({
    tableName: PRODUCTION_RETURN_CUSTOM_FIELD_TABLE,
    hostResource: KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
  });

  const {
    customFields: finishedGoodsReceiptListCustomFields,
    enrichRecordsWithCustomFields: enrichFinishedGoodsReceiptRecordsWithCustomFields,
    customFieldValues: finishedGoodsReceiptDetailCustomFieldValues,
    loadFieldValuesForDetail: loadFinishedGoodsReceiptFieldValuesForDetail,
    resetDetailFieldValues: resetFinishedGoodsReceiptDetailFieldValues,
  } = useCustomFieldsForList<InboundOrder>({
    tableName: FINISHED_GOODS_RECEIPT_CUSTOM_FIELD_TABLE,
    hostResource: KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
  });

  const {
    customFields: semiFinishedGoodsReceiptListCustomFields,
    enrichRecordsWithCustomFields: enrichSemiFinishedGoodsReceiptRecordsWithCustomFields,
    customFieldValues: semiFinishedGoodsReceiptDetailCustomFieldValues,
    loadFieldValuesForDetail: loadSemiFinishedGoodsReceiptFieldValuesForDetail,
    resetDetailFieldValues: resetSemiFinishedGoodsReceiptDetailFieldValues,
  } = useCustomFieldsForList<InboundOrder>({
    tableName: SEMI_FINISHED_GOODS_RECEIPT_CUSTOM_FIELD_TABLE,
    hostResource: KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
  });

  const inboundHubCustomFieldColumns = useMemo(
    () =>
      buildHubMergedCustomFieldColumns<InboundOrder>(
        [
          { docTypes: ['purchase'], customFields: purchaseReceiptListCustomFields },
          { docTypes: ['production_return'], customFields: productionReturnListCustomFields },
          { docTypes: ['finished_goods'], customFields: finishedGoodsReceiptListCustomFields },
          { docTypes: ['semi_finished_goods'], customFields: semiFinishedGoodsReceiptListCustomFields },
        ],
        'receipt_type',
        [t('app.kuaizhizao.warehouseInbound.field.documentDate')],
      ),
    [
      purchaseReceiptListCustomFields,
      productionReturnListCustomFields,
      finishedGoodsReceiptListCustomFields,
      semiFinishedGoodsReceiptListCustomFields,
      t,
    ],
  );
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [currentOrder, setCurrentOrder] = useState<InboundOrder | null>(null);
  const [inboundTrackingRefreshKey, setInboundTrackingRefreshKey] = useState(0);
  const detailRetryRecordRef = useRef<InboundOrder | null>(null);
  const inboundDetailLoadSeqRef = useRef(0);
  const [editModalRecord, setEditModalRecord] = useState<InboundOrder | null>(null);
  const [purchaseReceiptAttachments, setPurchaseReceiptAttachments] = useState<any[]>([]);

  const [iqcReviewOpen, setIqcReviewOpen] = useState(false);
  const [iqcReviewLoading, setIqcReviewLoading] = useState(false);
  const [iqcReviewEnsure, setIqcReviewEnsure] = useState<EnsureIqcForPurchaseReceiptResult | null>(null);
  const [iqcReviewPurchaseReceiptId, setIqcReviewPurchaseReceiptId] = useState<number | string | undefined>();
  const [cmIqcReviewOpen, setCmIqcReviewOpen] = useState(false);
  const [cmIqcReviewLoading, setCmIqcReviewLoading] = useState(false);
  const [cmIqcReviewEnsure, setCmIqcReviewEnsure] = useState<EnsureIqcForCustomerMaterialRegistrationResult | null>(null);
  const [cmIqcReviewRegistrationId, setCmIqcReviewRegistrationId] = useState<number | string | undefined>();
  const [fqcReviewOpen, setFqcReviewOpen] = useState(false);
  const [fqcReviewLoading, setFqcReviewLoading] = useState(false);
  const [fqcReviewEnsure, setFqcReviewEnsure] = useState<EnsureFqcForFinishedGoodsReceiptResult | null>(null);
  const [fqcReviewFinishedGoodsReceiptId, setFqcReviewFinishedGoodsReceiptId] = useState<number | string | undefined>();
  const pendingConfirmRecordRef = useRef<InboundOrder | null>(null);
  const pendingConfirmHandoffRef = useRef<PurchaseReceiptEntryHandoff | undefined>(undefined);

  const { saveCustomFieldValues: saveProductionReturnCustomFieldValues } = useCustomFields({
    tableName: PRODUCTION_RETURN_CUSTOM_FIELD_TABLE,
    hostResource: KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
    loadWhenOpen: false,
    open: false,
  });

  const inboundDocTrackingType = currentOrder
    ? inboundDocumentTrackingType(currentOrder)
    : undefined;

  const handleDetail = async (record: InboundOrder) => {
    const loadSeq = ++inboundDetailLoadSeqRef.current;
    detailRetryRecordRef.current = record;
    setDetailDrawerVisible(true);
    setDetailLoading(true);
    setDetailError(null);
    setCurrentOrder(null);
    setPurchaseReceiptAttachments([]);
    try {
      let detailData: any;
      if (record.receipt_type === 'purchase') {
        detailData = await warehouseApi.purchaseReceipt.get(record.id!.toString());
      } else if (record.receipt_type === 'finished_goods') {
        detailData = await warehouseApi.finishedGoodsReceipt.get(record.id!.toString());
      } else if (record.receipt_type === 'semi_finished_goods') {
        detailData = await warehouseApi.semiFinishedGoodsReceipt.get(record.id!.toString());
      } else if (record.receipt_type === 'production_return') {
        detailData = await warehouseApi.productionReturn.get(record.id!.toString());
      } else if (record.receipt_type === 'customer_material') {
        detailData = await customerMaterialRegistrationApi.get(record.id!.toString());
      } else if (record.receipt_type === 'sales_return') {
        detailData = await warehouseApi.salesReturn.get(record.id!.toString());
      } else if (record.receipt_type === 'other_inbound') {
        detailData = await warehouseApi.otherInbound.get(record.id!.toString());
      } else if (record.receipt_type === 'material_return') {
        detailData = await warehouseApi.materialReturn.get(record.id!.toString());
      } else if (record.receipt_type === 'outsource_receipt') {
        detailData = await outsourceMaterialReceiptApi.get(record.id!.toString());
      } else if (record.receipt_type === 'outsource_material_return') {
        detailData = await outsourceMaterialReturnApi.get(record.id!.toString());
      } else if (record.receipt_type === 'outsource_product_return') {
        detailData = await outsourceProductReturnApi.get(record.id!.toString());
      }
      if (loadSeq !== inboundDetailLoadSeqRef.current) return;

      if (detailData) {
        const rawItems = Array.isArray(detailData.items) ? detailData.items : [];
        const materialById = await prefetchMaterialsForUnitSelect(
          rawItems.map((it: { material_id?: number }) => it?.material_id),
        );
        if (loadSeq !== inboundDetailLoadSeqRef.current) return;
        const items = enrichInboundItemsMaterialSpecModel(rawItems, materialById);
        const detailWithItems = { ...detailData, items };
        if (record.receipt_type === 'purchase') {
          setPurchaseReceiptAttachments(mapAttachmentsToUploadList(detailWithItems.attachments));
        }
        setCurrentOrder(
          normalizeInboundHubDetail(
            record.receipt_type!,
            detailWithItems as Record<string, unknown>,
            record,
          ),
        );
        setInboundTrackingRefreshKey((k) => k + 1);
        if (record.receipt_type === 'purchase' && record.id != null) {
          await loadPurchaseReceiptFieldValuesForDetail(record.id);
        } else if (record.receipt_type === 'production_return' && record.id != null) {
          await loadProductionReturnFieldValuesForDetail(record.id);
        } else if (record.receipt_type === 'finished_goods' && record.id != null) {
          await loadFinishedGoodsReceiptFieldValuesForDetail(record.id);
        } else if (record.receipt_type === 'semi_finished_goods' && record.id != null) {
          await loadSemiFinishedGoodsReceiptFieldValuesForDetail(record.id);
        }
        if (loadSeq !== inboundDetailLoadSeqRef.current) return;
      }
    } catch (error: any) {
      if (loadSeq !== inboundDetailLoadSeqRef.current) return;
      const msg =
        error?.response?.data?.detail ??
        error?.response?.data?.message ??
        error?.message ??
        t('app.kuaizhizao.warehouseInbound.msg.loadDetailFailed');
      const text = typeof msg === 'string' ? msg : t('app.kuaizhizao.warehouseInbound.msg.loadDetailFailed');
      setDetailError(text);
      messageApi.error(text);
    } finally {
      if (loadSeq === inboundDetailLoadSeqRef.current) {
        setDetailLoading(false);
      }
    }
  };

  useEffect(() => {
    const st = location.state as InboundPullEntryNavigationState | null;
    const od = st?.inboundOpenDetail;
    if (!od?.id || !od.receipt_type) return;
    const key = `${od.receipt_type}:${od.id}`;
    if (handledOpenDetailKeyRef.current === key) return;
    handledOpenDetailKeyRef.current = key;
    const hubEntry = st?.inboundHubEntry;
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: hubEntry ? { inboundHubEntry: hubEntry } : null,
    });
    void handleDetail({ id: od.id, receipt_type: od.receipt_type } as InboundOrder);
  }, [location.pathname, location.search, location.state, navigate, handleDetail]);

  useEffect(() => {
    const entry = (location.state as InboundPullEntryNavigationState | null)?.inboundHubEntry;
    if (!entry) return;
    if (entry.receiptTypeFilter && entry.receiptTypeFilter !== 'all') {
      handleReceiptTypeFilterChange(entry.receiptTypeFilter);
    }
    if (entry.toastMessage) {
      messageApi.success(entry.toastMessage);
    }
  }, [location.state, handleReceiptTypeFilterChange, messageApi]);

  const isEditablePurchaseReceipt = (order?: InboundOrder | null) =>
    order?.receipt_type === 'purchase' && isInboundEditable(order);

  const isEditableOtherInbound = (order?: InboundOrder | null) =>
    order?.receipt_type === 'other_inbound' && isInboundEditable(order);

  const isEditableMaterialReturn = (order?: InboundOrder | null) =>
    order?.receipt_type === 'material_return' && isInboundEditable(order);

  const isEditableFinishedGoodsReceipt = (order?: InboundOrder | null) =>
    (order?.receipt_type === 'finished_goods' ||
      order?.receipt_type === 'semi_finished_goods') &&
    isInboundEditable(order);

  const isInboundHubEditable = (order?: InboundOrder | null) =>
    isEditablePurchaseReceipt(order) ||
    isEditableOtherInbound(order) ||
    isEditableMaterialReturn(order) ||
    isEditableFinishedGoodsReceipt(order);

  const handleEdit = useCallback((record: InboundOrder) => {
    if (record.receipt_type === 'material_return' && record.id != null) {
      navigate(materialReturnEditPath(Number(record.id)));
      return;
    }
    if (record.receipt_type === 'purchase' && record.id != null) {
      navigate(purchaseReceiptEditPath(Number(record.id), inboundFormListPath));
      return;
    }
    if (
      (record.receipt_type === 'finished_goods' || record.receipt_type === 'semi_finished_goods') &&
      record.id != null &&
      Number(record.id) > 0
    ) {
      navigate(
        productionReceiptEditPath(record.receipt_type, Number(record.id), inboundFormListPath),
      );
      return;
    }
    inboundDetailLoadSeqRef.current += 1;
    setDetailDrawerVisible(false);
    setDetailLoading(false);
    setDetailError(null);
    setCurrentOrder(null);
    setEditModalRecord(record);
  }, [inboundFormListPath, navigate]);

  const handleEditModalClose = useCallback(() => {
    setEditModalRecord(null);
  }, []);

  const handleEditModalSuccess = useCallback(() => {
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
    const editing = editModalRecord;
    if (editing && currentOrder?.id === editing.id) {
      void handleDetail(editing);
    }
  }, [currentOrder?.id, editModalRecord, invalidateMenuBadgeCounts]);

  const executeStoredInboundConfirm = useCallback(
    async (record: InboundOrder) => {
      try {
        const confirmResult = await runInboundHubConfirmFromRecord({
          t,
          record,
          trackingFlags,
          onSaveProductionReturnCustomFields: saveProductionReturnCustomFieldValues,
        });
        messageApi.success(
          record.receipt_type === 'production_return'
            ? t('app.kuaizhizao.warehouseInbound.msg.returnConfirmSuccess')
            : t('app.kuaizhizao.warehouseInbound.msg.inboundConfirmSuccess'),
        );
        if (confirmResult.externalPushMessage) {
          messageApi.warning(confirmResult.externalPushMessage);
        }
        invalidateMenuBadgeCounts();
        await actionRef.current?.reload?.();
        if (currentOrder?.id === record.id && currentOrder?.receipt_type === record.receipt_type) {
          void handleDetail(record);
        }
        setInboundTrackingRefreshKey((k) => k + 1);
      } catch (error: unknown) {
        const err = error as { message?: string; response?: { data?: { detail?: unknown } } };
        messageApi.error(
          formatApiErrorDetail(err?.response?.data?.detail) ||
            err?.message ||
            t('app.kuaizhizao.warehouseInbound.msg.confirmFailed'),
        );
        throw error;
      }
    },
    [
      currentOrder?.id,
      currentOrder?.receipt_type,
      handleDetail,
      invalidateMenuBadgeCounts,
      messageApi,
      saveProductionReturnCustomFieldValues,
      t,
      trackingFlags,
    ],
  );


  const openConfirmPreview = async (
    record: InboundOrder,
    purchaseReceiptHandoff?: PurchaseReceiptEntryHandoff,
  ) => {
    if (!record.id) return;
    if (record.receipt_type === 'purchase') {
      pendingConfirmRecordRef.current = record;
      pendingConfirmHandoffRef.current = purchaseReceiptHandoff;
      setIqcReviewLoading(true);
      try {
        const ensure = await fetchPurchaseReceiptIqcEnsure(record.id);
        if (!ensure.requires_iqc) {
          pendingConfirmRecordRef.current = null;
          pendingConfirmHandoffRef.current = undefined;
          await executeStoredInboundConfirm(record);
          return;
        }
        setIqcReviewPurchaseReceiptId(record.id);
        setIqcReviewEnsure(ensure);
        setIqcReviewOpen(true);
      } catch (e: any) {
        pendingConfirmRecordRef.current = null;
        pendingConfirmHandoffRef.current = undefined;
        messageApi.error(
          formatApiErrorDetail(e?.response?.data?.detail) ||
            e?.message ||
            t('app.kuaizhizao.warehouseInbound.iqc.ensureFailed'),
        );
      } finally {
        setIqcReviewLoading(false);
      }
      return;
    }
    if (record.receipt_type === 'finished_goods') {
      pendingConfirmRecordRef.current = record;
      pendingConfirmHandoffRef.current = purchaseReceiptHandoff;
      setFqcReviewFinishedGoodsReceiptId(record.id);
      setFqcReviewEnsure(null);
      setFqcReviewOpen(true);
      setFqcReviewLoading(true);
      try {
        const ensure = await fetchFinishedGoodsReceiptFqcEnsure(record.id);
        setFqcReviewEnsure(ensure);
      } catch (e: any) {
        setFqcReviewOpen(false);
        pendingConfirmRecordRef.current = null;
        pendingConfirmHandoffRef.current = undefined;
        messageApi.error(
          formatApiErrorDetail(e?.response?.data?.detail) ||
            e?.message ||
            t('app.kuaizhizao.warehouseInbound.fqc.ensureFailed'),
        );
      } finally {
        setFqcReviewLoading(false);
      }
      return;
    }
    if (record.receipt_type === 'semi_finished_goods') {
      pendingConfirmRecordRef.current = record;
      pendingConfirmHandoffRef.current = purchaseReceiptHandoff;
      setFqcReviewFinishedGoodsReceiptId(record.id);
      setFqcReviewEnsure(null);
      setFqcReviewOpen(true);
      setFqcReviewLoading(true);
      try {
        const ensure = await fetchSemiFinishedGoodsReceiptFqcEnsure(record.id);
        setFqcReviewEnsure(ensure);
      } catch (e: any) {
        setFqcReviewOpen(false);
        pendingConfirmRecordRef.current = null;
        pendingConfirmHandoffRef.current = undefined;
        messageApi.error(
          formatApiErrorDetail(e?.response?.data?.detail) ||
            e?.message ||
            t('app.kuaizhizao.warehouseInbound.fqc.ensureFailed'),
        );
      } finally {
        setFqcReviewLoading(false);
      }
      return;
    }
  };

  const openCustomerMaterialIqcReview = async (record: InboundOrder) => {
    if (!record.id) return;
    pendingConfirmRecordRef.current = record;
    setCmIqcReviewRegistrationId(record.id);
    setCmIqcReviewEnsure(null);
    setCmIqcReviewOpen(true);
    setCmIqcReviewLoading(true);
    try {
      const ensure = await fetchCustomerMaterialIqcEnsure(record.id);
      setCmIqcReviewEnsure(ensure);
    } catch (e: any) {
      setCmIqcReviewOpen(false);
      pendingConfirmRecordRef.current = null;
      messageApi.error(
        e?.message || e?.response?.data?.detail || t('app.kuaizhizao.warehouseInbound.cmIqc.ensureFailed'),
      );
    } finally {
      setCmIqcReviewLoading(false);
    }
  };

  const handleCmIqcReviewContinue = async () => {
    const record = pendingConfirmRecordRef.current;
    setCmIqcReviewOpen(false);
    setCmIqcReviewEnsure(null);
    setCmIqcReviewRegistrationId(undefined);
    pendingConfirmRecordRef.current = null;
    if (!record?.id) return;
    try {
      await customerMaterialRegistrationApi.process(String(record.id));
      messageApi.success(t('app.kuaizhizao.warehouseInbound.msg.customerMaterialConfirmed'));
      invalidateMenuBadgeCounts();
      await actionRef.current?.reload?.();
    } catch (e: any) {
      messageApi.error(
        e?.message || e?.response?.data?.detail || t('app.kuaizhizao.warehouseInbound.msg.confirmFailed'),
      );
    }
  };

  const handleCmIqcReviewCancel = () => {
    setCmIqcReviewOpen(false);
    setCmIqcReviewEnsure(null);
    setCmIqcReviewRegistrationId(undefined);
    pendingConfirmRecordRef.current = null;
  };

  const handleFqcReviewContinue = async () => {
    const record = pendingConfirmRecordRef.current;
    const handoff = pendingConfirmHandoffRef.current;
    setFqcReviewOpen(false);
    setFqcReviewEnsure(null);
    pendingConfirmRecordRef.current = null;
    pendingConfirmHandoffRef.current = undefined;
    if (!record?.id) return;
    try {
      await executeStoredInboundConfirm(record);
    } catch {
      /* toast in executeStoredInboundConfirm */
    }
  };

  const handleFqcReviewCancel = () => {
    setFqcReviewOpen(false);
    setFqcReviewEnsure(null);
    pendingConfirmRecordRef.current = null;
    pendingConfirmHandoffRef.current = undefined;
  };

  const handleIqcReviewContinue = async () => {
    const record = pendingConfirmRecordRef.current;
    const handoff = pendingConfirmHandoffRef.current;
    setIqcReviewOpen(false);
    setIqcReviewEnsure(null);
    pendingConfirmRecordRef.current = null;
    pendingConfirmHandoffRef.current = undefined;
    if (!record?.id) return;
    try {
      await executeStoredInboundConfirm(record);
    } catch {
      /* toast in executeStoredInboundConfirm */
    }
  };

  const handleIqcReviewCancel = () => {
    setIqcReviewOpen(false);
    setIqcReviewEnsure(null);
    pendingConfirmRecordRef.current = null;
    pendingConfirmHandoffRef.current = undefined;
  };

  useEffect(() => {
    const compose = (location.state as InboundPullEntryNavigationState | null)
      ?.purchaseReceiptPoCompose;
    if (compose?.purchaseOrderId) {
      const orderKey = (
        compose.purchaseOrderIds?.length
          ? [...compose.purchaseOrderIds].sort((a, b) => a - b)
          : [compose.purchaseOrderId]
      ).join(',');
      const key = `po:${orderKey}:${JSON.stringify(compose.quantities)}`;
      if (handledPoComposeKeyRef.current !== key) {
        handledPoComposeKeyRef.current = key;
        navigate(purchaseReceiptCreatePath(inboundFormListPath), {
          replace: true,
          state: { purchaseReceiptPoCompose: compose },
        });
      }
    }
  }, [inboundFormListPath, location.state, navigate]);

  useEffect(() => {
    const dc = (location.state as InboundPullEntryNavigationState | null)?.inboundDirectConfirm;
    if (!dc?.id) return;
    if (dc.receipt_type === 'finished_goods' || dc.receipt_type === 'semi_finished_goods') return;
    const key = `${dc.receipt_type}:${dc.id}`;
    if (handledDirectConfirmKeyRef.current === key) return;
    handledDirectConfirmKeyRef.current = key;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    if (
      dc.receipt_type === 'outsource_receipt' ||
      dc.receipt_type === 'outsource_material_return' ||
      dc.receipt_type === 'outsource_product_return'
    ) {
      if (dc.receipt_type === 'outsource_receipt') {
        messageApi.success(t('app.kuaizhizao.warehouseInbound.msg.outsourceReceiptConfirmed'));
      } else if (dc.receipt_type === 'outsource_material_return') {
        messageApi.success(t('app.kuaizhizao.warehouseInbound.msg.outsourceMaterialReturnConfirmed', { count: 1 }));
      } else {
        messageApi.success(t('app.kuaizhizao.warehouseInbound.msg.outsourceProductReturnConfirmed', { count: 1 }));
      }
      invalidateMenuBadgeCounts();
      void actionRef.current?.reload?.();
      return;
    }
    void executeStoredInboundConfirm({
      id: dc.id,
      receipt_type: dc.receipt_type,
    } as InboundOrder);
  }, [location.state, location.pathname, location.search, navigate, executeStoredInboundConfirm]);

  useEffect(() => {
    const filter = parseInboundHubDeepLink(searchParams);
    inboundDeepLinkRef.current = filter;
    if (!filter) {
      inboundDeepLinkOpenedRef.current = false;
      actionRef.current?.reload();
      return;
    }
    if (filter.receiptType !== receiptTypeFilterRef.current) {
      handleReceiptTypeFilterChange(filter.receiptType);
    }
    if (inboundDeepLinkOpenedRef.current) {
      actionRef.current?.reload();
      return;
    }
    inboundDeepLinkOpenedRef.current = true;
    void (async () => {
      try {
        const id = await resolveInboundDeepLinkId(filter);
        if (id) {
          const stub = inboundHubDeepLinkStub({ ...filter, id });
          if (filter.action === 'edit') {
            handleEdit(stub as InboundOrder);
          } else {
            await handleDetail(stub as InboundOrder);
          }
        }
      } catch {
        messageApi.error(t('app.kuaizhizao.warehouseInbound.msg.loadListFailed'));
      }
      actionRef.current?.reload();
    })();
  }, [searchParams, handleReceiptTypeFilterChange, messageApi, t]);


  /**
   * 处理确认入库/退料
   */

  const handleConfirm = async (record: InboundOrder) => {
    if (!(inboundPerms.canAction?.('execute') ?? false)) {
      messageApi.warning(t('app.kuaizhizao.warehouseInbound.msg.noConfirmExecutePermission'));
      return;
    }
    if (!isInboundConfirmable(record)) {
      messageApi.warning(
        inboundConfirmCapabilityReasonMessage(record, t) ||
          t('app.kuaizhizao.warehouseInbound.msg.notConfirmable'),
      );
      return;
    }
    if (record.receipt_type === 'customer_material') {
      await openCustomerMaterialIqcReview(record);
      return;
    }
    if (
      record.receipt_type === 'sales_return' ||
      record.receipt_type === 'other_inbound' ||
      record.receipt_type === 'material_return' ||
      record.receipt_type === 'outsource_receipt' ||
      record.receipt_type === 'production_return'
    ) {
      getAntdModal().confirm({
        title: t('app.kuaizhizao.warehouseInbound.action.confirmInbound'),
        content: t('app.kuaizhizao.warehouseInbound.simpleConfirmPreview.description'),
        onOk: () => executeStoredInboundConfirm(record),
      });
      return;
    }
    await openConfirmPreview(record);
  };

  /**
   * 撤回已入库/已退料：后端按明细冲减即时库存
   */
  const executeWithdrawInbound = async (record: InboundOrder) => {
    const isReturn = record.receipt_type === 'production_return';
    const idStr = String(record.id);
    try {
      let kingdeeWarn: string | undefined;
      if (record.receipt_type === 'finished_goods') {
        kingdeeWarn = readExternalWithdrawMessage(
          await warehouseApi.finishedGoodsReceipt.withdraw(idStr),
        );
      } else if (record.receipt_type === 'semi_finished_goods') {
        await warehouseApi.semiFinishedGoodsReceipt.withdraw(idStr);
      } else if (record.receipt_type === 'purchase') {
        kingdeeWarn = readExternalWithdrawMessage(await warehouseApi.purchaseReceipt.withdraw(idStr));
      } else if (record.receipt_type === 'customer_material') {
        await customerMaterialRegistrationApi.withdraw(idStr);
      } else if (record.receipt_type === 'other_inbound') {
        kingdeeWarn = readExternalWithdrawMessage(await warehouseApi.otherInbound.withdraw(idStr));
      } else if (record.receipt_type === 'sales_return') {
        await warehouseApi.salesReturn.withdraw(idStr);
      } else if (record.receipt_type === 'production_return') {
        await warehouseApi.productionReturn.withdraw(idStr);
      } else {
        messageApi.warning(
          t('app.kuaizhizao.warehouseInbound.msg.withdrawUnsupportedType', {
            type: record.receipt_type
              ? inboundReceiptTypeLabel(t, record.receipt_type)
              : String(record.receipt_type ?? ''),
          }),
        );
        return;
      }
      if (kingdeeWarn) {
        messageApi.warning(kingdeeWarn);
      }
      messageApi.success(
        isReturn
          ? t('app.kuaizhizao.warehouseInbound.msg.withdrawReturnSuccess')
          : t('app.kuaizhizao.warehouseInbound.msg.withdrawInboundSuccess'),
      );
      invalidateMenuBadgeCounts();

      await actionRef.current?.reload?.();
      if (currentOrder?.id === record.id && currentOrder?.receipt_type === record.receipt_type) {
        try {
          let detailData: any;
          if (record.receipt_type === 'finished_goods') {
            detailData = await warehouseApi.finishedGoodsReceipt.get(idStr);
          } else if (record.receipt_type === 'semi_finished_goods') {
            detailData = await warehouseApi.semiFinishedGoodsReceipt.get(idStr);
          } else if (record.receipt_type === 'purchase') {
            detailData = await warehouseApi.purchaseReceipt.get(idStr);
          } else if (record.receipt_type === 'other_inbound') {
            detailData = await warehouseApi.otherInbound.get(idStr);
          } else if (record.receipt_type === 'sales_return') {
            detailData = await warehouseApi.salesReturn.get(idStr);
          } else if (record.receipt_type === 'customer_material') {
            detailData = await customerMaterialRegistrationApi.get(idStr);
          } else if (record.receipt_type === 'production_return') {
            detailData = await warehouseApi.productionReturn.get(idStr);
          }
          if (detailData) {
            setCurrentOrder(
              normalizeInboundHubDetail(
                record.receipt_type!,
                detailData as Record<string, unknown>,
                record,
              ),
            );
            if (record.receipt_type === 'purchase' && record.id != null) {
              await loadPurchaseReceiptFieldValuesForDetail(record.id);
            } else if (record.receipt_type === 'production_return' && record.id != null) {
              await loadProductionReturnFieldValuesForDetail(record.id);
            } else if (record.receipt_type === 'finished_goods' && record.id != null) {
              await loadFinishedGoodsReceiptFieldValuesForDetail(record.id);
            }
          }
        } catch {
          /* ignore */
        }
      }
      setInboundTrackingRefreshKey((k) => k + 1);
    } catch (error: any) {
      messageApi.error(
        formatApiErrorDetail(error?.response?.data?.detail) ||
          error?.message ||
          t('app.kuaizhizao.warehouseInbound.msg.withdrawFailed'),
      );
    }
  };

  const handleWithdrawInbound = async (record: InboundOrder) => {
    const code = record.receipt_code || record.return_code || '';
    const isReturn = record.receipt_type === 'production_return';
    getAntdModal().confirm({
      title: isReturn ? t('app.kuaizhizao.warehouseInbound.confirm.withdrawReturn.title') : t('app.kuaizhizao.warehouseInbound.confirm.withdrawInbound.title'),
      content: t('app.kuaizhizao.warehouseInbound.confirm.withdraw.content', { code }),
      okText: t('app.kuaizhizao.warehouseInbound.action.withdraw'),
      okType: 'danger',
      onOk: () => executeWithdrawInbound(record),
    });
  };

  /**
   * 处理删除：采购/成品仅草稿或待入库；生产退料为待退料（与行内按钮一致）
   */
  const listRowsRef = useRef<Map<string, InboundOrder>>(new Map());
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const toolbarSyncPush = useToolbarSyncPushFlags('kuaizhizao:inbound');
  /** 目标设置「是否推送」：关闭后隐藏详情外推状态区（缺省开启）；手动推送走功能区 SyncPushHub */
  const [purchasePushTargetEnabled, setPurchasePushTargetEnabled] = useState(true);
  const reloadPurchasePushTargetEnabled = useCallback(async () => {
    if (!toolbarSyncPush.pushEnabled) {
      setPurchasePushTargetEnabled(false);
      return;
    }
    try {
      const binding = await warehouseApi.purchaseReceipt.getPushBinding();
      const rows = (binding.targets || []).filter(
        (row) =>
          row.user_saved !== false &&
          String(row.target_profile || '').trim() === 'kingdee_im_purinbill',
      );
      if (!rows.length) {
        setPurchasePushTargetEnabled(true);
        return;
      }
      setPurchasePushTargetEnabled(rows.some((row) => row.push_enabled !== false));
    } catch {
      setPurchasePushTargetEnabled(true);
    }
  }, [toolbarSyncPush.pushEnabled]);

  useEffect(() => {
    void reloadPurchasePushTargetEnabled();
  }, [reloadPurchasePushTargetEnabled]);

  const purchaseExternalPushVisible =
    toolbarSyncPush.pushEnabled && purchasePushTargetEnabled;

  const inboundRowKey = (record: InboundOrder) => `${record.receipt_type}::${record.id}`;

  const isInboundPrintable = useCallback(
    (record: InboundOrder) =>
      !!record.id &&
      !!inboundReceiptTypeToPrintDocumentType(record.receipt_type) &&
      inboundPerms.canPrint &&
      record.capabilities?.print?.allowed !== false,
    [inboundPerms.canPrint],
  );

  const selectedInboundForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => listRowsRef.current.get(String(key)))
        .filter((row): row is InboundOrder => row != null),
    [selectedRowKeys],
  );

  /** 采购入库功能区下推：仅单选且单据类型为采购入库 */
  const selectedPurchaseReceiptForPush = useMemo(() => {
    if (selectedInboundForBatch.length !== 1) return null;
    const row = selectedInboundForBatch[0];
    return row?.receipt_type === 'purchase' && row.id != null ? row : null;
  }, [selectedInboundForBatch]);

  const handlePushPurchaseReceiptToPaymentApplication = useCallback(
    async (record: InboundOrder) => {
      if (record.id == null) return;
      try {
        const app = await pullPaymentApplicationFromPurchaseReceipt({
          purchaseReceiptId: Number(record.id),
        });
        messageApi.success(
          t('app.kuaizhizao.paymentApplication.createFromReceiptSuccess', {
            code: app.applicationCode,
          }),
        );
        navigate('/apps/kuaizhizao/purchase-management/payment-applications');
      } catch (error: unknown) {
        messageApi.error(
          formatApiErrorDetail(error) || t('app.kuaizhizao.paymentApplication.createFailed'),
        );
      }
    },
    [messageApi, navigate, t],
  );

  const handlePushPurchaseReceiptToPurchaseReturn = useCallback(
    (record: InboundOrder) => {
      if (record.id == null) return;
      navigate(
        `/apps/kuaizhizao/purchase-management/purchase-returns?pullPurchaseReceiptId=${record.id}`,
      );
    },
    [navigate],
  );

  const buildPurchaseReceiptToolbarPushMenuItems = useCallback(
    (record: InboundOrder) => {
      const capReason = (cap?: { allowed?: boolean; reason?: string | null }) =>
        cap?.allowed === true
          ? undefined
          : inboundHubCapabilityReasonMessage(cap?.reason, t) || undefined;
      const canPushPayment =
        paymentApplicationPerms.canCreate &&
        record.capabilities?.push_payment_application?.allowed === true;
      const canPushReturn =
        purchaseReturnPerms.canCreate &&
        record.capabilities?.push_purchase_return?.allowed === true;
      return buildUniPushMenuItems([
        {
          key: 'purchase-return',
          label: t('app.kuaizhizao.warehouseInbound.action.pushPurchaseReturn'),
          disabled: !canPushReturn,
          title: !purchaseReturnPerms.canCreate
            ? t('app.kuaizhizao.warehouseInbound.push.returnNoPermission')
            : capReason(record.capabilities?.push_purchase_return),
          onClick: () => {
            if (!canPushReturn) return;
            handlePushPurchaseReceiptToPurchaseReturn(record);
          },
        },
        {
          key: 'payment-application',
          label: t('app.kuaizhizao.paymentApplication.pushFromPurchaseReceipt'),
          disabled: !canPushPayment,
          title: !paymentApplicationPerms.canCreate
            ? t('app.kuaizhizao.warehouseInbound.push.paymentApplicationNoPermission')
            : capReason(record.capabilities?.push_payment_application),
          onClick: () => {
            if (!canPushPayment) return;
            void handlePushPurchaseReceiptToPaymentApplication(record);
          },
        },
      ]);
    },
    [
      handlePushPurchaseReceiptToPaymentApplication,
      handlePushPurchaseReceiptToPurchaseReturn,
      paymentApplicationPerms.canCreate,
      purchaseReturnPerms.canCreate,
      t,
    ],
  );

  const purchaseReceiptToolbarPushMenuItems = useMemo(
    () =>
      selectedPurchaseReceiptForPush
        ? buildPurchaseReceiptToolbarPushMenuItems(selectedPurchaseReceiptForPush)
        : buildUniPushMenuItems([]),
    [buildPurchaseReceiptToolbarPushMenuItems, selectedPurchaseReceiptForPush],
  );

  const purchaseReceiptToolbarPushDisabledReason = useMemo(() => {
    const base = buildUniPushToolbarDisabledReason(t, {
      selectedCount: selectedRowKeys.length,
      hasSelectedRecord: !!selectedPurchaseReceiptForPush,
    });
    if (base) return base;
    const caps = selectedPurchaseReceiptForPush?.capabilities;
    const anyAllowed =
      (paymentApplicationPerms.canCreate &&
        caps?.push_payment_application?.allowed === true) ||
      (purchaseReturnPerms.canCreate && caps?.push_purchase_return?.allowed === true);
    if (!anyAllowed) {
      return (
        inboundHubCapabilityReasonMessage(
          caps?.push_purchase_return?.reason || caps?.push_payment_application?.reason,
          t,
        ) || t('app.kuaizhizao.warehouseInbound.push.noActions')
      );
    }
    return undefined;
  }, [
    paymentApplicationPerms.canCreate,
    purchaseReturnPerms.canCreate,
    selectedPurchaseReceiptForPush,
    selectedRowKeys.length,
    t,
  ]);

  /** 出入库统一：操作列只留详情、编辑（及装箱等专属入口）；确认/撤回/业务下推/外推同步进功能区 */
  const hideRowExecutionActions = true;

  const parseInboundRowKey = useCallback((key: React.Key): { type: string; id: number } | null => {
    const raw = String(key ?? '');
    const sep = raw.indexOf('::');
    if (sep <= 0) return null;
    const id = Number(raw.slice(sep + 2));
    if (!Number.isFinite(id) || id <= 0) return null;
    return { type: raw.slice(0, sep), id };
  }, []);

  const resolveInboundCapabilityRowId = useCallback(
    (key: React.Key, record: InboundOrder | undefined) => {
      if (record?.id != null && Number(record.id) > 0) return Number(record.id);
      const parsed = parseInboundRowKey(key);
      return parsed?.id && parsed.id > 0 ? parsed.id : null;
    },
    [parseInboundRowKey],
  );

  const reloadInboundListAfterCapability = useCallback(() => {
    setSelectedRowKeys([]);
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
  }, [invalidateMenuBadgeCounts]);

  const inboundToolbarConfirmLabel = useMemo(() => {
    const type =
      fixedReceiptType ??
      (selectedInboundForBatch.length === 1 ? selectedInboundForBatch[0]?.receipt_type : undefined);
    if (type === 'production_return') {
      return t('app.kuaizhizao.warehouseInbound.action.confirmReturn');
    }
    if (type === 'sales_return') {
      return t('app.kuaizhizao.salesReturn.confirmReturn');
    }
    return t('app.kuaizhizao.warehouseInbound.action.confirmInbound');
  }, [fixedReceiptType, selectedInboundForBatch, t]);

  const inboundToolbarWithdrawLabel = useMemo(() => {
    const type =
      fixedReceiptType ??
      (selectedInboundForBatch.length === 1 ? selectedInboundForBatch[0]?.receipt_type : undefined);
    if (type === 'production_return') {
      return t('app.kuaizhizao.warehouseInbound.action.withdrawReturn');
    }
    if (type === 'sales_return') {
      return t('app.kuaizhizao.salesReturn.withdrawReturn');
    }
    return t('app.kuaizhizao.warehouseInbound.action.withdrawInbound');
  }, [fixedReceiptType, selectedInboundForBatch, t]);

  const selectedPurchaseReceiptIds = useMemo(
    () =>
      selectedInboundForBatch
        .filter((row) => row.receipt_type === 'purchase' && Number(row.id) > 0)
        .map((row) => Number(row.id)),
    [selectedInboundForBatch],
  );

  const purchaseReceiptToolbarAuditMenus = useMemo(() => {
    const rows = selectedInboundForBatch.filter((row) => row.receipt_type === 'purchase');
    const reload = () => {
      setSelectedRowKeys([]);
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    };
    const reviewOf = (row: InboundOrder) => String(row.review_status || '').trim();
    const allowed = (row: InboundOrder, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      keys: React.Key[],
      records: InboundOrder[],
      capabilityKey: string,
      permAllowed: boolean,
      onRun: (id: number) => Promise<unknown>,
      notAllowedMessage?: string,
    ) =>
      runCapabilityBatchLoop({
        keys,
        records,
        capabilityKey,
        permAllowed,
        resolveId: resolveInboundCapabilityRowId,
        notAllowedMessage,
        onRun,
        onSuccess: reload,
        message: messageApi,
        t,
      });
    const submitRows = rows.filter((row) => allowed(row, 'submit'));
    const committedRows = rows.filter(
      (row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit'),
    );
    const pendingRows = rows.filter((row) => {
      const review = reviewOf(row);
      return review !== 'SUBMITTED' && isPendingReviewStatus(review) && allowed(row, 'withdraw_submit');
    });
    const reviewRows = rows.filter((row) => allowed(row, 'submit_review'));
    const approveRows = rows.filter(
      (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'approve'),
    );
    const revokeRows = rows.filter((row) => allowed(row, 'revoke_approval'));
    const canSubmit = inboundPerms.canAction?.('submit') ?? false;
    const canApprove = inboundPerms.canAction?.('approve') ?? false;
    const canRevoke = inboundPerms.canAction?.('revoke') ?? false;
    const hasSelection = rows.length > 0;
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);
    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: (keys) =>
            run(keys, submitRows, 'submit', canSubmit, (id) => warehouseApi.purchaseReceipt.commit(id)),
        },
        {
          key: 'withdraw-submit',
          label: t('app.kuaizhizao.warehouseInbound.toolbar.withdrawSubmit'),
          disabled: hasSelection && committedRows.length === 0,
          onClick: (keys) =>
            run(
              keys,
              committedRows,
              'withdraw_submit',
              canSubmit,
              (id) => warehouseApi.purchaseReceipt.withdrawSubmit(id),
            ),
        },
        {
          key: 'submit-review',
          label: t('app.kuaizhizao.warehouseInbound.toolbar.submitReview'),
          disabled: hasSelection && !(canSubmit && reviewRows.length > 0),
          onClick: (keys) =>
            run(
              keys,
              reviewRows,
              'submit_review',
              canSubmit,
              (id) => warehouseApi.purchaseReceipt.submitForReview(id),
              t('app.kuaizhizao.warehouseInbound.toolbar.submitReviewNotAllowed'),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        resolveId: resolveInboundCapabilityRowId,
        commit: (id) => warehouseApi.purchaseReceipt.commit(id),
        submitReview: (id) => warehouseApi.purchaseReceipt.submitForReview(id),
        onSuccess: reload,
      },
    );
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('common.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: (keys) => run(keys, approveRows, 'approve', canApprove, (id) => warehouseApi.purchaseReceipt.approve(id)),
      },
      {
        key: 'withdraw-review',
        label: t('app.kuaizhizao.warehouseInbound.toolbar.withdrawReview'),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: (keys) =>
          run(keys, pendingRows, 'withdraw_submit', canApprove, (id) => warehouseApi.purchaseReceipt.withdrawSubmit(id)),
      },
      {
        key: 'revoke',
        label: t('app.kuaizhizao.warehouseInbound.toolbar.revoke'),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: (keys) =>
          run(keys, revokeRows, 'revoke_approval', canRevoke, (id) => warehouseApi.purchaseReceipt.revokeApproval(id)),
      },
    ];
    return { submitItems, auditItems };
  }, [
    inboundPerms,
    invalidateMenuBadgeCounts,
    messageApi,
    resolveInboundCapabilityRowId,
    selectedInboundForBatch,
    t,
  ]);

  const purchaseReceiptToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...purchaseReceiptToolbarAuditMenus.submitItems,
      { key: 'purchase-receipt-inbound-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...purchaseReceiptToolbarAuditMenus.auditItems,
    ],
    [purchaseReceiptToolbarAuditMenus.auditItems, purchaseReceiptToolbarAuditMenus.submitItems],
  );

  const handleCopySelectedPurchaseReceipt = useCallback(() => {
    if (selectedInboundForBatch.length !== 1) {
      messageApi.warning(t('app.kuaizhizao.warehouseInbound.selectToCopy'));
      return;
    }
    const row = selectedInboundForBatch[0];
    if (row.receipt_type !== 'purchase' || !row.id) return;
    navigate(purchaseReceiptCopyCreatePath(Number(row.id), inboundFormListPath));
  }, [inboundFormListPath, messageApi, navigate, selectedInboundForBatch, t]);

  const selectedFinishedGoodsReceiptIds = useMemo(
    () =>
      selectedInboundForBatch
        .filter((row) => row.receipt_type === 'finished_goods' && Number(row.id) > 0)
        .map((row) => Number(row.id)),
    [selectedInboundForBatch],
  );

  const inboundDocumentPushMode = useMemo(
    () =>
      resolveInboundDocumentPushMode({
        fixedReceiptType,
        scopedReceiptTypes: hubScopedReceiptTypes,
        receiptTypeFilter,
        selectedReceiptTypes: selectedInboundForBatch.map((row) => row.receipt_type),
      }),
    [fixedReceiptType, hubScopedReceiptTypes, receiptTypeFilter, selectedInboundForBatch],
  );

  /** 同步对账：有勾选用勾选，否则用当前列表页对应类型单据 */
  const getInboundReconcileDocumentIds = useCallback(() => {
    if (inboundDocumentPushMode === 'finished_goods') {
      if (selectedFinishedGoodsReceiptIds.length) {
        return selectedFinishedGoodsReceiptIds;
      }
      return [...listRowsRef.current.values()]
        .filter((row) => row.receipt_type === 'finished_goods' && Number(row.id) > 0)
        .map((row) => Number(row.id));
    }
    if (selectedPurchaseReceiptIds.length) {
      return selectedPurchaseReceiptIds;
    }
    return [...listRowsRef.current.values()]
      .filter((row) => row.receipt_type === 'purchase' && Number(row.id) > 0)
      .map((row) => Number(row.id));
  }, [
    inboundDocumentPushMode,
    selectedFinishedGoodsReceiptIds,
    selectedPurchaseReceiptIds,
  ]);

  const canToolbarPrint =
    selectedRowKeys.length === 1 &&
    !!selectedInboundForBatch[0] &&
    isInboundPrintable(selectedInboundForBatch[0]);

  const handlePrint = (record: InboundOrder) => {
    if (!record.id) return;
    const printDocType = inboundReceiptTypeToPrintDocumentType(record.receipt_type);
    if (!printDocType) return;
    openPrint({ documentType: printDocType, documentId: record.id });
  };

  const executeDelete = async (record: InboundOrder) => {
    try {
          await deleteInboundDocument(record);
          messageApi.success(t('common.deleteSuccess'));
          invalidateMenuBadgeCounts();

          await actionRef.current?.reload?.();
        } catch (error: any) {
          const msg =
            error?.response?.data?.detail ??
            error?.response?.data?.message ??
            error?.message ??
            t('common.deleteFailed');
          messageApi.error(typeof msg === 'string' ? msg : t('common.deleteFailed'));
        }
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    await runDocumentBatchDelete({
      keys,
      resolveRecord: (key) => listRowsRef.current.get(String(key)) ?? null,
      isDeletable: isInboundDeletable,
      deleteRecord: deleteInboundDocument,
      message: messageApi,
      t,
      noneDeletableMessage: t('app.kuaizhizao.warehouseCommon.batchDeleteNoneDeletable'),
      successMessage: (count) =>
        t('app.kuaizhizao.warehouseCommon.deleteSuccess', { count }),
      allFailedMessage: () => t('app.kuaizhizao.warehouseCommon.batchDeleteFailed'),
      onAnySuccess: () => {
        invalidateMenuBadgeCounts();
        void actionRef.current?.reload?.();
      },
    });
  };

  /**
   * 表格列定义
   */
  const resolveInboundStackedPrimary = (
    record: InboundOrder,
  ): { primary: string; primaryContent?: React.ReactNode } => {
    const party = resolveWarehouseHubStackedPartyPrimary(KUAIZHIZAO_INBOUND_FIELD_RESOURCE, record);
    if (party) return party;
    // 无客户/供应商时回落源单号或仓库（非 party_name 字段，不做脱敏）
    if (record.outsource_work_order_code) return { primary: String(record.outsource_work_order_code) };
    if (record.work_order_code) return { primary: String(record.work_order_code) };
    if (record.picking_code) return { primary: String(record.picking_code) };
    if (record.warehouse_name) return { primary: String(record.warehouse_name) };
    return { primary: t('app.kuaizhizao.warehouseInbound.fallbackDoc') };
  };

  const columns: ProColumns<InboundOrder>[] = useMemo(
  () => alignProColumns<InboundOrder>([
    {
      title: t('common.updatedAt'),
      dataIndex: 'updated_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('common.createdAt'),
      dataIndex: 'created_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.field.documentDate'),
      dataIndex: 'receipt_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.subjectDocNo'),
      key: 'receipt_code',
      dataIndex: ['receipt_code', 'return_code'],
      width: 200,
      minWidth: 200,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: false,
      fixed: 'left',
      hideInSearch: true,
      render: (_, record) => {
        const stacked = resolveInboundStackedPrimary(record);
        return (
          <UniTableStackedPrimaryCell
            primary={stacked.primary}
            primaryContent={stacked.primaryContent}
            secondary={String(record.receipt_code || record.return_code || '')}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.docNo'),
      dataIndex: ['receipt_code', 'return_code'],
      hideInTable: true,
      sorter: true,
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.receiptType'),
      dataIndex: 'receipt_type',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      hideInSearch: true,
      valueEnum: inboundReceiptTypeMarkerValueEnum(t),
      render: (_, record) => renderInboundReceiptTypeMarkerTag(t, record.receipt_type),
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      hideInTable: true,
      valueType: 'select',
      valueEnum: buildInboundHubStatusValueEnum(t),
      initialValue: 'pending',
    },
    {
      title: t('app.kuaizhizao.common.colLineMaterials'),
      dataIndex: 'material_keyword',
      hideInTable: true,
      fieldProps: {
        placeholder: t('app.kuaizhizao.warehouseInbound.search.lineMaterialKeywordPlaceholder'),
      },
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.sourceDocNo'),
      dataIndex: 'purchase_order_code',
      hideInTable: true,
      fieldProps: {
        placeholder: t('app.kuaizhizao.warehouseInbound.col.sourceDocNo'),
      },
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.sourceDocNo'),
      key: 'sourceDocNo',
      dataIndex: 'source_doc_no',
      width: 160,
      minWidth: 160,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      render: (_, record) => (
        <LinkedDocumentCodesFromFields
          record={record as Record<string, unknown>}
          codeFields={INBOUND_SOURCE_DOC_CODE_FIELDS}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.supplier'),
      dataIndex: 'supplier_name',
      hideInTable: true,
      valueType: 'select',
      request: requestActiveSupplierNameSelectOptions,
      fieldProps: { showSearch: true, allowClear: true },
    },
    {
      title: t('app.kuaizhizao.common.colLineMaterials'),
      ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
      hideInSearch: true,
      render: (_, record) => renderDocumentLineMaterialsPreview(record.items, t),
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.totalQuantity'),
      dataIndex: 'total_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      render: (_, record) => renderWarehouseHeaderQuantity(record, t),
    },
    ...buildWarehouseTotalAmountListColumn<InboundOrder>(
      t,
      showAmount,
      KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
    ).map((col) => ({
      ...col,
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_dom: unknown, record: InboundOrder) =>
        renderWarehouseAmountDisplay(
          record.receipt_type === 'purchase'
            ? resolvePurchaseReceiptDisplayAmount(record)
            : record.total_amount,
          'amount',
          KUAIZHIZAO_INBOUND_FIELD_RESOURCE,
          'total_amount',
        ),
    })),
    {
      title: t('app.kuaizhizao.warehouseInbound.col.receiptProgress'),
      dataIndex: 'receipt_progress',
      ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
      hideInSearch: true,
      render: (_, record) => {
        let required = Number(record.total_quantity ?? 0);
        const posted = isInboundStockPosted(record);
        let done = posted ? required : 0;
        if (!(required > 0) && posted) {
          required = 1;
          done = 1;
        }
        if (!(required > 0) && !(done > 0)) return '-';
        const percent = ratioToPushProgressPercent(done, required);
        return (
          <DocumentPushProgressBar
            percent={percent}
            tooltip={t('app.kuaizhizao.warehouseInbound.col.receiptProgressTip', {
              done: formatQuantity(done),
              required: formatQuantity(required),
              percent,
            })}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.warehouse'),
      dataIndex: 'warehouse_id',
      hideInTable: true,
      valueType: 'select',
      request: requestActiveWarehouseSelectOptions,
      fieldProps: { showSearch: true, allowClear: true },
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.warehouse'),
      dataIndex: 'warehouse_name',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) =>
        r.warehouse_name != null && r.warehouse_name !== '' ? String(r.warehouse_name) : '-',
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.field.documentDate'),
      key: 'receipt_date',
      dataIndex: 'receipt_date',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => {
        const raw = resolveInboundHubDateRaw(record);
        return raw != null && String(raw).trim() !== ''
          ? formatBusinessDateOnly(String(raw))
          : '-';
      },
    },
    {
      title: t('app.kuaizhizao.warehouseInbound.col.receiver'),
      key: 'biz_time_operator',
      dataIndex: 'biz_time_operator',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => resolveInboundHubOperator(record) || '-',
    },
    ...buildDocumentAuditColumns<Record<string, unknown>>(t).map((col) => ({
      ...col,
      hideInSearch: true,
    })),
    inboundAuditColumn,
    {
      title: t('app.kuaizhizao.warehouseInbound.col.lifecycle'),
      dataIndex: 'lifecycle_stage',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const lifecycle = getInboundLifecycle(record as Record<string, unknown>, t);
        return (
          <UniLifecycle
            percent={lifecycle.percent}
            stageName={lifecycle.stageName}
            status={lifecycle.status}
            subStages={lifecycle.subStages}
            showLabel
            size="small"
            showCircleTooltip={false}
          />
        );
      },
    },
    ...inboundHubCustomFieldColumns,
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const posted = isInboundStockPosted(record);
        const confirmable = isInboundConfirmable(record);
        const confirmReason = inboundConfirmCapabilityReasonMessage(record, t);
        // 确认入库与后端 /confirm → execute、出库确认一致；勿用 approve（审核）
        const hasConfirmPerm = inboundPerms.canAction?.('execute') ?? false;
        const canConfirm = confirmable && hasConfirmPerm;
        const code = record.receipt_code || record.return_code || record.inbound_code || record.registration_code || '';
        const isReturn = record.receipt_type === 'production_return';
        const typeLabel = record.receipt_type
          ? inboundReceiptTypeLabel(t, record.receipt_type)
          : t('app.kuaizhizao.warehouseInbound.title');
        const nodes: React.ReactNode[] = [
          <Button {...rowActionKind('read')} key="detail" onClick={() => void handleDetail(record)} />,
        ];
        if (isInboundHubEditable(record) && inboundPerms.canUpdate) {
          nodes.push(
            <Button
              {...rowActionKind('update')}
              key="edit"
              onClick={(e) => {
                e.stopPropagation();
                handleEdit(record);
              }}
            />,
          );
        }
        if (record.receipt_type === 'finished_goods' && record.id && packingBindingPerms.canRead) {
          nodes.push(
            <Button
              {...rowActionPackingBinding()}
              {...rowActionLabelKeep()}
              key="packing-binding"
              onClick={() =>
                navigate(
                  `/apps/kuaizhizao/production-execution/packing-binding?action=bind&source_type=finished_goods_receipt&source_id=${record.id}`,
                )
              }
            >
              {t('app.kuaizhizao.packingBinding.title')}
            </Button>
          );
        }
        if (!hideRowExecutionActions && canConfirm) {
          nodes.push(
            <Button
              {...rowActionKind('execute')}
              {...rowActionLabelKeep()}
              key="confirm"
              onClick={() => void handleConfirm(record)}
            >
              {record.receipt_type === 'production_return' ? t('app.kuaizhizao.warehouseInbound.action.confirmReturn') : t('app.kuaizhizao.warehouseInbound.action.confirmInbound')}
            </Button>
          );
        } else if (!hideRowExecutionActions && !posted && confirmable && !hasConfirmPerm) {
          nodes.push(
            <Button
              {...rowActionKind('execute')}
              {...rowActionLabelKeep()}
              key="confirm-disabled-perm"
              disabled
              title={t('app.kuaizhizao.warehouseInbound.msg.noConfirmExecutePermission')}
              data-row-action-visible-when-disabled
            >
              {record.receipt_type === 'production_return' ? t('app.kuaizhizao.warehouseInbound.action.confirmReturn') : t('app.kuaizhizao.warehouseInbound.action.confirmInbound')}
            </Button>
          );
        } else if (!hideRowExecutionActions && !posted && confirmReason) {
          nodes.push(
            <Button
              {...rowActionKind('execute')}
              {...rowActionLabelKeep()}
              key="confirm-disabled"
              disabled
              title={confirmReason}
            >
              {record.receipt_type === 'production_return' ? t('app.kuaizhizao.warehouseInbound.action.confirmReturn') : t('app.kuaizhizao.warehouseInbound.action.confirmInbound')}
            </Button>
          );
        }
        if (!hideRowExecutionActions && inboundPerms.canDelete && isInboundDeletable(record)) {
          nodes.push(
            <ActionConfirmPopconfirm title={t('app.kuaizhizao.warehouseInbound.confirm.delete.title', { type: typeLabel })} description={t('app.kuaizhizao.warehouseInbound.confirm.delete.content', { code: code || '-' })} okType="danger" onConfirm={() => executeDelete(record)}>
              <Button {...rowActionKind('delete')} key="delete" onClick={(e) => e.stopPropagation()} />
            </ActionConfirmPopconfirm>
          );
        }
        if (
          !hideRowExecutionActions &&
          isInboundWithdrawable(record) &&
          (inboundPerms.canAction?.('revoke') ?? false)
        ) {
          nodes.push(
            <ActionConfirmPopconfirm title={isReturn ? t('app.kuaizhizao.warehouseInbound.confirm.withdrawReturn.title') : t('app.kuaizhizao.warehouseInbound.confirm.withdrawInbound.title')} description={t('app.kuaizhizao.warehouseInbound.confirm.withdraw.content', { code })} okType="danger" onConfirm={() => executeWithdrawInbound(record)}>
              <Button
              {...rowActionKind('revoke')}
              {...rowActionLabelKeep()}
              key="withdraw"
              onClick={(e) => e.stopPropagation()}
            >
              {record.receipt_type === 'production_return' ? t('app.kuaizhizao.warehouseInbound.action.withdrawReturn') : t('app.kuaizhizao.warehouseInbound.action.withdrawInbound')}
            </Button>
            </ActionConfirmPopconfirm>
          );
        }
        return nodes;
      },
    },
  ], WAREHOUSE_DOC_LIST_FIELD_RANK),
  [
    t,
    navigate,
    inboundHubCustomFieldColumns,
    inboundAuditColumn,
    inboundPerms,
    packingBindingPerms.canRead,
    showAmount,
  ],
  );

  const inboundTraceDocument = useMemo(() => {
    if (!currentOrder || !inboundDocTrackingType || currentOrder.id == null) return undefined;
    return {
      documentType: inboundDocTrackingType,
      documentId: currentOrder.id,
      selfDocumentId: currentOrder.id,
      renderBriefActions: (doc: Parameters<typeof WarehouseTraceBriefPrimaryActions>[0]['doc']) => (
        <WarehouseTraceBriefPrimaryActions
          doc={doc}
          t={t}
          navigate={navigate}
          closeDrawer={() => {
            setDetailDrawerVisible(false);
            setCurrentOrder(null);
          }}
        />
      ),
    };
  }, [currentOrder, inboundDocTrackingType, navigate, t]);

  const inboundDetailSupplementary = useMemo(() => {
    if (!currentOrder) return undefined;
    const nodes: React.ReactNode[] = [];
    if (
      currentOrder.receipt_type === 'purchase' &&
      hasCustomFieldsDetailContent(purchaseReceiptListCustomFields, purchaseReceiptDetailCustomFieldValues)
    ) {
      nodes.push(
        <CustomFieldsDetailSection
          key="purchase-custom-fields"
          customFields={purchaseReceiptListCustomFields}
          customFieldValues={purchaseReceiptDetailCustomFieldValues}
        />,
      );
    }
    if (
      currentOrder.receipt_type === 'production_return' &&
      hasCustomFieldsDetailContent(productionReturnListCustomFields, productionReturnDetailCustomFieldValues)
    ) {
      nodes.push(
        <CustomFieldsDetailSection
          key="production-return-custom-fields"
          customFields={productionReturnListCustomFields}
          customFieldValues={productionReturnDetailCustomFieldValues}
        />,
      );
    }
    if (
      currentOrder.receipt_type === 'finished_goods' &&
      hasCustomFieldsDetailContent(finishedGoodsReceiptListCustomFields, finishedGoodsReceiptDetailCustomFieldValues)
    ) {
      nodes.push(
        <CustomFieldsDetailSection
          key="finished-goods-custom-fields"
          customFields={finishedGoodsReceiptListCustomFields}
          customFieldValues={finishedGoodsReceiptDetailCustomFieldValues}
        />,
      );
    }
    if (
      currentOrder.receipt_type === 'semi_finished_goods' &&
      hasCustomFieldsDetailContent(
        semiFinishedGoodsReceiptListCustomFields,
        semiFinishedGoodsReceiptDetailCustomFieldValues,
      )
    ) {
      nodes.push(
        <CustomFieldsDetailSection
          key="semi-finished-goods-custom-fields"
          customFields={semiFinishedGoodsReceiptListCustomFields}
          customFieldValues={semiFinishedGoodsReceiptDetailCustomFieldValues}
        />,
      );
    }
    if (currentOrder.receipt_type === 'purchase' && currentOrder.id) {
      nodes.push(
        <div key="iqc" style={{ marginTop: nodes.length > 0 ? 16 : undefined }}>
          <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
            {t('app.kuaizhizao.warehouseInbound.section.iqc')}
          </Typography.Text>
          <LinkedIqcPanel
            purchaseReceiptId={currentOrder.id}
            active={detailDrawerVisible}
            onNavigate={(path) => {
              setDetailDrawerVisible(false);
              navigate(path);
            }}
          />
        </div>,
      );
    }
    if (currentOrder.receipt_type === 'customer_material' && currentOrder.id) {
      nodes.push(
        <div key="iqc-cm" style={{ marginTop: nodes.length > 0 ? 16 : undefined }}>
          <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
            {t('app.kuaizhizao.warehouseInbound.section.iqc')}
          </Typography.Text>
          <LinkedIqcPanel
            customerMaterialRegistrationId={currentOrder.id}
            active={detailDrawerVisible}
            onNavigate={(path) => {
              setDetailDrawerVisible(false);
              navigate(path);
            }}
          />
        </div>,
      );
    }
    if (
      (currentOrder.receipt_type === 'finished_goods' || currentOrder.receipt_type === 'semi_finished_goods') &&
      currentOrder.work_order_id
    ) {
      nodes.push(
        <div key="fqc" style={{ marginTop: nodes.length > 0 ? 16 : undefined }}>
          <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
            {t('app.kuaizhizao.warehouseInbound.section.fqc')}
          </Typography.Text>
          <LinkedFqcPanel
            workOrderId={currentOrder.work_order_id}
            active={detailDrawerVisible}
            onNavigate={(path) => {
              setDetailDrawerVisible(false);
              navigate(path);
            }}
          />
        </div>,
      );
    }
    if (nodes.length === 0) return undefined;
    return <>{nodes}</>;
  }, [
    currentOrder,
    detailDrawerVisible,
    finishedGoodsReceiptDetailCustomFieldValues,
    finishedGoodsReceiptListCustomFields,
    navigate,
    productionReturnDetailCustomFieldValues,
    productionReturnListCustomFields,
    purchaseReceiptDetailCustomFieldValues,
    purchaseReceiptListCustomFields,
    semiFinishedGoodsReceiptDetailCustomFieldValues,
    semiFinishedGoodsReceiptListCustomFields,
    t,
  ]);

  const inboundDetailLinesTitle = useMemo(() => {
    if (!currentOrder) return undefined;
    return currentOrder.receipt_type === 'production_return'
      ? t('app.kuaizhizao.warehouseInbound.section.returnDetails')
      : t('app.kuaizhizao.warehouseInbound.section.detailInfo');
  }, [currentOrder, t]);

  const inboundDetailItems = useMemo(
    () => (currentOrder ? resolveInboundHubDetailItems(currentOrder) : []),
    [currentOrder],
  );

  const inboundDetailLineColumns = useMemo(() => {
    if (!currentOrder) return [];
    return buildInboundHubDetailLineColumns({
      t,
      receiptType: currentOrder.receipt_type,
      trackingFlags,
      showAmount,
      renderUnitCell: renderInboundDetailUnitCell,
      renderLineQuantity: (qty, unit) => renderWarehouseLineQuantity(qty, unit),
    });
  }, [currentOrder, t, showAmount, trackingFlags]);

  return (
    <ListPageTemplate>
      <UniTable
        headerTitle={headerTitle ?? t('app.kuaizhizao.warehouseInbound.title')}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.purchaseReceipt)}
        columnPersistenceId={
          columnPersistenceId ?? 'apps.kuaizhizao.pages.warehouse-management.inbound-width-v9'
        }
        actionRef={actionRef}
        formRef={searchFormRef}
        searchParamsRef={tableSearchParamsRef}
        rowKey={inboundRowKey}
        columns={columns}
        showAdvancedSearch={true}
        beforeSearchButtons={receiptTypeSelect}
        pinnedTabsField={WAREHOUSE_DOC_PINNED_STATUS_FIELD}
        skipFuzzyPinyinClientFilter
        enableRowSelection={
          inboundPerms.canDelete || inboundPerms.canPrint || toolbarSyncPush.pushEnabled
        }
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        showSyncButton={toolbarSyncPush.hubVisible && toolbarSyncPush.pushEnabled}
        onSync={() => undefined}
        syncToolbarExtra={
          toolbarSyncPush.hubVisible && toolbarSyncPush.pushEnabled
            ? () => (
                <SyncPushHubButton
                  syncEnabled={false}
                  pushEnabled={toolbarSyncPush.pushEnabled}
                  historySourceType={
                    inboundDocumentPushMode === 'finished_goods'
                      ? 'finished_goods_receipt'
                      : 'purchase_receipt'
                  }
                  historyTargetProfiles={
                    inboundDocumentPushMode === 'finished_goods'
                      ? ['kingdee_im_otherinbill']
                      : ['kingdee_im_purinbill']
                  }
                  getReconcileDocumentIds={getInboundReconcileDocumentIds}
                  size="middle"
                  renderPushPanel={({ active, close }) =>
                    inboundDocumentPushMode === 'finished_goods' ? (
                      <FinishedGoodsReceiptDocumentPushPanel
                        embedded
                        open={active}
                        onClose={close}
                        receiptIds={selectedFinishedGoodsReceiptIds}
                        onComplete={() => {
                          actionRef.current?.reload?.();
                          close();
                        }}
                      />
                    ) : (
                      <PurchaseReceiptDocumentPushPanel
                        embedded
                        open={active}
                        onClose={() => {
                          void reloadPurchasePushTargetEnabled();
                          close();
                        }}
                        receiptIds={selectedPurchaseReceiptIds}
                        onComplete={() => {
                          actionRef.current?.reload?.();
                          void reloadPurchasePushTargetEnabled();
                          close();
                        }}
                      />
                    )
                  }
                />
              )
            : undefined
        }
        showDeleteButton={inboundPerms.canDelete}
        deleteButtonText={t('common.delete')}
        rowSelectionGetCheckboxProps={(record) => ({
          disabled:
            fixedReceiptType === 'purchase'
              ? false
              : !isInboundDeletable(record) && !isInboundPrintable(record),
        })}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={(count) =>
          t('app.kuaizhizao.warehouseCommon.batchDeleteConfirm', {
            count,
            noun: t('app.kuaizhizao.warehouseInbound.title'),
          })
        }
        showExportButton
        onExport={async (type, keys, pageData) => {
          try {
            const loadAll = async () => {
              const typeFilter = receiptTypeFilterRef.current;
              const searchFormValues = pickAppliedListSearchFormValues(
                tableSearchParamsRef,
                () => searchFormRef.current?.getFieldsValue?.() ?? {},
              );
              const listParams = resolveInboundHubListParams(
                {
                  ...(searchFormValues as Record<string, unknown>),
                  receipt_type: typeFilter === 'all' ? undefined : typeFilter,
                  hub_scoped_receipt_types: hubScopedReceiptTypes?.length
                    ? [...hubScopedReceiptTypes]
                    : undefined,
                },
                undefined,
              );
              return fetchAllPaged(async (current, pageSize) => {
                const result = await fetchInboundHubList(
                  { current, pageSize, ...listParams },
                  {
                    enrichPurchaseReceiptRecordsWithCustomFields,
                    enrichFinishedGoodsReceiptRecordsWithCustomFields,
                    enrichSemiFinishedGoodsReceiptRecordsWithCustomFields,
                    enrichProductionReturnRecordsWithCustomFields,
                  },
                  currentUser,
                );
                const filtered = filterInboundHubRowsByDeepLink(result.data, inboundDeepLinkRef.current);
                return {
                  data: filtered,
                  total: inboundDeepLinkRef.current ? filtered.length : result.total,
                };
              });
            };
            const headers = await resolveWarehouseListExportHeaders(
              type,
              keys,
              pageData as InboundOrder[] | undefined,
              listRowsRef.current,
              loadAll,
            );
            if (headers.length === 0) {
              messageApi.warning(t('common.exportNoData'));
              return;
            }
            const enriched = await enrichInboundHubOrdersForExport(headers);
            let flatRows = flattenInboundHubForExport(enriched);
            if (type === 'currentPage' && pageData?.length) {
              const first = pageData[0] as Record<string, unknown>;
              if (isWarehouseFlatExportRow(first)) {
                flatRows = pageData as Array<Record<string, unknown>>;
              }
            }
            if (type === 'selected' && keys?.length) {
              flatRows = filterWarehouseFlatRowsByExportKeys(flatRows, keys);
            }
            const exportCtx = {
              t,
              sheetName: t('app.kuaizhizao.warehouseInbound.title'),
              includeDocTypeColumn: true,
              direction: 'inbound' as const,
            };
            await exportWarehouseDocLinesXlsx(
              flatRows,
              `inbound-doc-lines-${todaySiteDateString()}.xlsx`,
              exportCtx,
            );
            messageApi.success(t('common.exportSuccess', { count: flatRows.length }));
          } catch (error: unknown) {
            messageApi.error((error as { message?: string })?.message || t('common.exportFailed'));
          }
        }}
        request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
          try {
            const typeFilter = receiptTypeFilterRef.current;
            const listParams = resolveInboundHubListParams(
              {
                ...(searchFormValues as Record<string, unknown>),
                receipt_type: typeFilter === 'all' ? undefined : typeFilter,
                hub_scoped_receipt_types: hubScopedReceiptTypes?.length
                  ? [...hubScopedReceiptTypes]
                  : undefined,
              },
              sort,
            );
            const skipEnrich = meta?.purpose === 'prefetch';
            const passthrough = async <T,>(rows: T[]) => rows;
            const result = await fetchInboundHubList(
              {
                ...(params as Record<string, unknown>),
                ...listParams,
              },
              {
                enrichPurchaseReceiptRecordsWithCustomFields: skipEnrich
                  ? passthrough
                  : enrichPurchaseReceiptRecordsWithCustomFields,
                enrichFinishedGoodsReceiptRecordsWithCustomFields: skipEnrich
                  ? passthrough
                  : enrichFinishedGoodsReceiptRecordsWithCustomFields,
                enrichSemiFinishedGoodsReceiptRecordsWithCustomFields: skipEnrich
                  ? passthrough
                  : enrichSemiFinishedGoodsReceiptRecordsWithCustomFields,
                enrichProductionReturnRecordsWithCustomFields: skipEnrich
                  ? passthrough
                  : enrichProductionReturnRecordsWithCustomFields,
              },
              currentUser,
            );
            const filtered = filterInboundHubRowsByDeepLink(result.data, inboundDeepLinkRef.current);
            // 预取失败不打扰用户；展示请求才提示部分来源失败
            if (!result.success && meta?.purpose !== 'prefetch') {
              const sources = result.failedSources?.length
                ? result.failedSources
                    .map((key) => inboundReceiptTypeLabel(t, key))
                    .join('、')
                : undefined;
              messageApi.warning(
                sources
                  ? t('app.kuaizhizao.warehouseInbound.msg.loadListPartialFailedWithSources', {
                      sources,
                    })
                  : t('app.kuaizhizao.warehouseInbound.msg.loadListPartialFailed'),
              );
            }
            return {
              ...result,
              data: filtered,
              total: inboundDeepLinkRef.current ? filtered.length : result.total,
            };
          } catch (error: unknown) {
            const alreadyToasted =
              Boolean((error as { response?: { status?: number } })?.response?.status) &&
              Number((error as { response?: { status?: number } })?.response?.status) >= 500;
            if (!alreadyToasted) {
              messageApi.error(t('app.kuaizhizao.warehouseInbound.msg.loadListFailed'));
            }
            return { data: [], success: false, total: 0 };
          }
        }}
        onTableDataChange={(rows) => {
          const next = new Map<string, InboundOrder>();
          for (const row of rows) {
            next.set(inboundRowKey(row), row);
          }
          listRowsRef.current = next;
        }}
        toolBarRender={() => {
          const pullMenuItems = [
            ...(productionInboundDualBlankCreate
              ? [
                  {
                    key: 'inbound-blank-semi-finished-goods',
                    label: t('app.kuaizhizao.warehouseInbound.createSemiFinishedGoodsReceipt'),
                    onClick: () =>
                      navigate(
                        productionReceiptCreatePath('semi_finished_goods', inboundFormListPath),
                      ),
                  },
                ]
              : []),
            ...buildKuaizhizaoPullCreateMenuItems(t, inboundPullMenuSpecs),
            ...(fixedReceiptType === 'purchase'
              ? [
                  { type: 'divider' as const, key: 'copy-selected-divider' },
                  {
                    key: 'copy-selected',
                    label: t('app.kuaizhizao.warehouseInbound.copySelectedCreate'),
                    disabled: selectedInboundForBatch.length !== 1,
                    onClick: () => void handleCopySelectedPurchaseReceipt(),
                  },
                ]
              : []),
          ];
          const purchasePushButton =
            fixedReceiptType === 'purchase' ? (
              <UniPushToolbarButton
                key={`purchase-receipt-push-${selectedPurchaseReceiptForPush?.id ?? 'none'}`}
                menuItems={purchaseReceiptToolbarPushMenuItems}
                disabled={selectedRowKeys.length !== 1 || !selectedPurchaseReceiptForPush}
                disabledReason={purchaseReceiptToolbarPushDisabledReason}
                sourceDocument={
                  selectedPurchaseReceiptForPush?.id
                    ? {
                        type: 'purchase_receipt',
                        id: Number(selectedPurchaseReceiptForPush.id),
                      }
                    : null
                }
                pushTargets={{
                  'purchase-return': 'purchase_return',
                  'payment-application': 'payment_application',
                }}
              />
            ) : null;
          const purchaseAuditButtons =
            fixedReceiptType === 'purchase'
              ? [
                  ...(purchasePushButton ? [purchasePushButton] : []),
                  <UniBatchMenuButton
                    key="purchase-receipt-submit"
                    selectedRowKeys={selectedRowKeys}
                    menuItems={purchaseReceiptToolbarAuditMenus.submitItems}
                    buttonText={t('common.submit')}
                  />,
                  <UniBatchMenuButton
                    key="purchase-receipt-audit"
                    selectedRowKeys={selectedRowKeys}
                    menuItems={purchaseReceiptToolbarAuditMenus.auditItems}
                    buttonText={t('components.uniAction.audit')}
                  />,
                ]
              : [];
          const blankCreateEnabled = enablePurchaseBlankCreate || enableFinishedGoodsBlankCreate;
          if (!inboundPullMenuSpecs.length && !blankCreateEnabled) return purchaseAuditButtons;
          const createLabel = enablePurchaseBlankCreate
            ? purchaseCreateButtonLabel
            : finishedGoodsCreateButtonLabel;
          if (blankCreateEnabled && inboundPullMenuSpecs.length) {
            return [
              <UniPullCreateToolbar
                key="inbound-blank-create-with-pull"
                compactKey={
                  enablePurchaseBlankCreate
                    ? 'inbound-purchase-blank-create'
                    : 'inbound-finished-goods-blank-create'
                }
                createIcon={<PlusOutlined />}
                createLabel={createLabel}
                onCreate={handleCreate}
                menuItems={pullMenuItems}
              />,
              ...purchaseAuditButtons,
            ];
          }
          if (blankCreateEnabled) {
            return [
              <Button key="inbound-blank-create-only" type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
                {createLabel}
              </Button>,
              ...purchaseAuditButtons,
            ];
          }
          return [
            <UniPullLoadButton
              key="inbound-pull-load"
              compactKey="inbound-pull-load"
              label={pullLoadLabel}
              menuItems={pullMenuItems}
              type="primary"
              variant="solid"
            />,
          ];
        }}
        toolBarActionsAfterBatch={[
          ...(fixedReceiptType === 'purchase'
            ? [
                <UniBatchMenuButton
                  key="purchase-receipt-inbound-batch-actions"
                  selectedRowKeys={selectedRowKeys}
                  menuItems={purchaseReceiptToolbarBatchMenuItems}
                  buttonText={t('components.uniBatch.batchActions')}
                  appendAuditDetail={false}
                />,
              ]
            : []),
          <UniCapabilityExclusiveBatchButton
            key="inbound-hub-confirm-withdraw"
            selectedRowKeys={selectedRowKeys}
            selectedRecords={selectedInboundForBatch}
            confirmSide={{
              capabilityKey: 'confirm',
              permAllowed: inboundPerms.canAction?.('execute') ?? false,
              resolveId: resolveInboundCapabilityRowId,
              onRun: async (id) => {
                const row = selectedInboundForBatch.find((r) => Number(r.id) === id);
                if (!row) {
                  throw new Error(t('app.kuaizhizao.warehouseInbound.msg.notConfirmable'));
                }
                await runInboundHubConfirmFromRecord({
                  t,
                  record: row,
                  trackingFlags,
                });
              },
              onSuccess: reloadInboundListAfterCapability,
              requireConfirm: true,
              labels: {
                single: inboundToolbarConfirmLabel,
                batch: inboundToolbarConfirmLabel,
                singleConfirmTitle: inboundToolbarConfirmLabel,
              },
              icon: <CheckCircleOutlined />,
              size: 'medium',
              color: 'green',
              variant: 'solid',
            }}
            withdrawSide={{
              capabilityKey: 'withdraw',
              permAllowed: inboundPerms.canAction?.('revoke') ?? false,
              resolveId: resolveInboundCapabilityRowId,
              onRun: async (id) => {
                const row = selectedInboundForBatch.find((r) => Number(r.id) === id);
                if (!row) {
                  throw new Error(t('app.kuaizhizao.warehouseInbound.msg.withdrawFailed'));
                }
                await withdrawInboundDocument(row);
              },
              onSuccess: reloadInboundListAfterCapability,
              requireConfirm: true,
              labels: {
                single: inboundToolbarWithdrawLabel,
                batch: inboundToolbarWithdrawLabel,
                singleConfirmTitle: inboundToolbarWithdrawLabel,
              },
              icon: <RollbackOutlined />,
              size: 'medium',
              color: 'orange',
              variant: 'solid',
            }}
          />,
        ]}
        options={{
          setting: {
            extra: (
              <WarehouseShowAmountSwitch checked={showAmount} onChange={setShowAmount} />
            ),
          },
        }}
        showPrintButton={inboundPerms.canPrint}
        printButtonDisabled={!canToolbarPrint}
        printButtonText={t('components.uniAction.print')}
        onPrint={() => {
          const row = selectedInboundForBatch[0];
          if (row) handlePrint(row);
        }}
      />

      <InboundQuickPullModals
        ref={quickPullRef}
        hubScopedReceiptTypes={hubScopedReceiptTypes}
        onSuccess={(result) => {
          if (result?.purchaseReceiptPoCompose?.purchaseOrderId) {
            navigate(purchaseReceiptCreatePath(inboundFormListPath), {
              state: { purchaseReceiptPoCompose: result.purchaseReceiptPoCompose },
            });
            return;
          }
          invalidateMenuBadgeCounts();
          actionRef.current?.reload();
          const editId = Number(result?.editPurchaseReceiptId);
          if (Number.isFinite(editId) && editId > 0) {
            navigate(purchaseReceiptEditPath(editId, inboundFormListPath));
            return;
          }
          const od = result?.inboundOpenDetail;
          if (od?.id && od.receipt_type) {
            handledOpenDetailKeyRef.current = null;
            navigate(`${location.pathname}${location.search}`, {
              state: {
                inboundOpenDetail: od,
                inboundHubEntry: { receiptTypeFilter: od.receipt_type },
              },
            });
          }
        }}
      />

      <InboundDetailDrawer
        open={detailDrawerVisible}
        zIndex={inboundDetailDrawerZIndex}
        order={currentOrder}
        loading={detailLoading}
        error={detailError}
        onRetry={() => {
          const record = detailRetryRecordRef.current;
          if (record) void handleDetail(record);
        }}
        trackingRefreshKey={inboundTrackingRefreshKey}
        showExternalPushRecords={purchaseExternalPushVisible}
        onClose={() => {
          setDetailDrawerVisible(false);
          setCurrentOrder(null);
          setDetailError(null);
          setPurchaseReceiptAttachments([]);
          resetPurchaseReceiptDetailFieldValues();
          resetProductionReturnDetailFieldValues();
          resetFinishedGoodsReceiptDetailFieldValues();
          resetSemiFinishedGoodsReceiptDetailFieldValues();
        }}
        extra={
          currentOrder ? (
            <Space>
              {currentOrder.receipt_type === 'purchase' ? (
                <UniWorkflowActions
                  {...rowActionKind('skip')}
                  record={currentOrder}
                  entityName={t('app.kuaizhizao.warehouseInbound.purchaseReceiptEntity')}
                  entityType="purchase_receipt"
                  auditNodeKey="purchase_receipt"
                  unifiedAudit
                  resourcePrefix="kuaizhizao:inbound"
                  statusField="status"
                  reviewStatusField="review_status"
                  draftStatuses={['草稿', '待入库', 'DRAFT', 'draft']}
                  pendingStatuses={['待审核']}
                  approvedStatuses={['审核通过', '已通过', '已审核']}
                  rejectedStatuses={['审核驳回', '已驳回']}
                  onSuccess={() => {
                    actionRef.current?.reload();
                  }}
                />
              ) : null}
              {isInboundHubEditable(currentOrder) && inboundPerms.canUpdate
                ? prepareRowActionButton('update', {
                    onClick: () => {
                      handleEdit(currentOrder);
                    },
                  })
                : null}
              {isInboundConfirmable(currentOrder) &&
              (inboundPerms.canAction?.('execute') ?? false) ? (
                <>
                  <Button
                    type="primary"
                    icon={<CheckCircleOutlined />}
                    onClick={() => void handleConfirm(currentOrder)}
                  >
                    {currentOrder.receipt_type === 'production_return'
                      ? t('app.kuaizhizao.warehouseInbound.action.confirmReturn')
                      : t('app.kuaizhizao.warehouseInbound.action.confirmInbound')}
                  </Button>
                </>
              ) : isInboundConfirmable(currentOrder) &&
                !(inboundPerms.canAction?.('execute') ?? false) ? (
                <Button
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  disabled
                  title={t('app.kuaizhizao.warehouseInbound.msg.noConfirmExecutePermission')}
                >
                  {currentOrder.receipt_type === 'production_return'
                    ? t('app.kuaizhizao.warehouseInbound.action.confirmReturn')
                    : t('app.kuaizhizao.warehouseInbound.action.confirmInbound')}
                </Button>
              ) : !isInboundStockPosted(currentOrder) &&
                inboundConfirmCapabilityReasonMessage(currentOrder, t) ? (
                <Button
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  disabled
                  title={inboundConfirmCapabilityReasonMessage(currentOrder, t)}
                >
                  {currentOrder.receipt_type === 'production_return'
                    ? t('app.kuaizhizao.warehouseInbound.action.confirmReturn')
                    : t('app.kuaizhizao.warehouseInbound.action.confirmInbound')}
                </Button>
              ) : null}
              {isInboundWithdrawable(currentOrder) && (inboundPerms.canAction?.('revoke') ?? false) && (
                <Button
                  danger
                  icon={<RollbackOutlined />}
                  onClick={() => handleWithdrawInbound(currentOrder)}
                >
                  {currentOrder.receipt_type === 'production_return'
                    ? t('app.kuaizhizao.warehouseInbound.action.withdrawReturn')
                    : t('app.kuaizhizao.warehouseInbound.action.withdrawInbound')}
                </Button>
              )}
            </Space>
          ) : null
        }
        traceDocument={inboundTraceDocument}
        supplementary={inboundDetailSupplementary}
        linesTitle={inboundDetailLinesTitle}
        lines={
          currentOrder ? (
            <>
                <style>{`
                  .inbound-detail-drawer-items .ant-table-wrapper .ant-table-body,
                  .inbound-detail-drawer-items .ant-table-wrapper .ant-table-content {
                    overflow: visible !important;
                  }
                `}</style>
                <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
                {inboundDetailItems.length > 0 ? (
                  <div
                    className="inbound-detail-drawer-items"
                    style={{ width: '100%', maxWidth: '100%', overflowX: 'auto', overflowY: 'hidden' }}
                  >
                    <Table
                      className="warehouse-detail-table"
                      size="small"
                      tableLayout="fixed"
                      style={{ minWidth: INBOUND_DETAIL_ITEMS_MIN_WIDTH }}
                      rowKey={(r, idx) => (r.id != null ? String(r.id) : `m-${r.material_id ?? idx}`)}
                      pagination={false}
                      bordered
                      columns={inboundDetailLineColumns}
                      dataSource={inboundDetailItems}
                    />
                  </div>
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.warehouseInbound.detail.noDetails')} />
                )}

            </>
          ) : undefined
        }
      />
      <PurchaseReceiptIqcReviewModal
        open={iqcReviewOpen}
        loading={iqcReviewLoading}
        purchaseReceiptId={iqcReviewPurchaseReceiptId}
        ensure={iqcReviewEnsure}
        t={t}
        navigate={navigate}
        onCancel={handleIqcReviewCancel}
        onContinue={() => void handleIqcReviewContinue()}
      />
      <CustomerMaterialIqcReviewModal
        open={cmIqcReviewOpen}
        loading={cmIqcReviewLoading}
        registrationId={cmIqcReviewRegistrationId}
        ensure={cmIqcReviewEnsure}
        t={t}
        navigate={navigate}
        onCancel={handleCmIqcReviewCancel}
        onContinue={() => void handleCmIqcReviewContinue()}
      />
      <FinishedGoodsReceiptFqcReviewModal
        open={fqcReviewOpen}
        loading={fqcReviewLoading}
        finishedGoodsReceiptId={fqcReviewFinishedGoodsReceiptId}
        ensure={fqcReviewEnsure}
        t={t}
        navigate={navigate}
        onCancel={handleFqcReviewCancel}
        onContinue={() => void handleFqcReviewContinue()}
      />
      <OtherInboundEditModal
        open={editModalRecord?.receipt_type === 'other_inbound'}
        record={editModalRecord?.receipt_type === 'other_inbound' ? editModalRecord : null}
        onClose={handleEditModalClose}
        onSuccess={handleEditModalSuccess}
      />
      {PrintModal}
    </ListPageTemplate>
  );
};

export default InboundPage;
