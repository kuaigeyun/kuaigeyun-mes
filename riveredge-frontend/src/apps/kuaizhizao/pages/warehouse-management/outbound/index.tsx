/**
 * 出库管理页面
 *
 * 提供出库单的管理功能，支持多种出库类型：生产领料、销售出库、退货出库等。
 */

import React, { useRef, useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { getBusinessConfig } from '../../../../../services/businessConfig';
import {
  TOOLBAR_SYNC_PUSH_FLAGS_QUERY_KEY,
  useToolbarSyncPushFlags,
} from '../../../../../hooks/useToolbarSyncPushFlags';
import { SyncPushHubButton } from '../../../../../components/sync-push-hub';
import SalesDeliveryDocumentPushPanel from './SalesDeliveryDocumentPushPanel';
import ProductionPickingDocumentPushPanel from './ProductionPickingDocumentPushPanel';
import { ActionType, ProColumns, type ProFormInstance } from '@ant-design/pro-components';
import { App, Button, Tag, Space, Modal, Table, Tooltip, Typography, Spin, Empty, Select, theme as AntdTheme } from 'antd';
import { CheckCircleOutlined, PlayCircleOutlined, PlusOutlined, RollbackOutlined } from '@ant-design/icons';
import { UniTable, type UniTableRequestMeta } from '../../../../../components/uni-table';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import {
  UniTableStackedPrimaryCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../../sales-management/shared/documentLineMaterialsPreview';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';
import { buildHubMergedCustomFieldColumns } from '../../../../../components/custom-fields/hubCustomFieldListColumns';

import { ListPageTemplate, WAREHOUSE_DETAIL_TABLE_STYLES } from '../../../../../components/layout-templates';
import { LinkedDocumentCodesFromFields } from '../../../../../components/linked-document-code';
import { UniPullCreateToolbar, UniPullLoadButton } from '../../../../../components/uni-pull';
import { WarehouseTraceBriefPrimaryActions } from '../WarehouseTraceBriefFooter';

const LazyOutboundDetailDrawer = lazy(() =>
  import('./components/OutboundDetailDrawer').then((m) => ({ default: m.OutboundDetailDrawer })),
);
import { warehouseApi, workOrderApi, outsourceMaterialIssueApi } from '../../../services/production';
import {
  approvePurchaseReturn,
  commitPurchaseReturn,
  revokePurchaseReturn,
  submitPurchaseReturnForReview,
  withdrawPurchaseReturn,
} from '../../../services/purchase-return';
import { LinkedOqcPanel } from '../../quality-management/components/LinkedInspectionPanel';
import { getOutboundLifecycle } from '../../../utils/outboundLifecycle';
import dayjs from 'dayjs';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
import {
  buildKuaizhizaoPullCreateMenuItems,
  resolveKuaizhizaoDocumentAction,
} from '../../../constants/documentActionRegistry';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { outboundTypeToPrintDocumentType } from '../../../utils/kuaizhizaoPrintConfig';
import {
  prepareRowActionButton,
  rowActionKind,
  rowActionLabelKeep,
  rowActionPackingBinding,
} from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import {
  buildUniPushMenuItems,
  buildUniPushToolbarDisabledReason,
  UniPushToolbarButton,
} from '../../../../../components/uni-push';
import { deliveryNoticeApi } from '../../../services/delivery-notice';
import { salesDeliveryCapabilityReasonMessage } from '../../../../../hooks/useDocumentCapabilities';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import OutboundQuickPullModals, {
  type OutboundQuickPullModalsRef,
  type OutboundQuickPullSuccessDetail,
} from './OutboundQuickPullModals';
import OutboundHubEditModal from './OutboundHubEditModal';
import { runOutboundHubConfirmFromRecord, formatOutboundConfirmError } from './outboundHubRunConfirm';
import { SalesDeliveryOqcReviewModal } from './SalesDeliveryOqcReviewModal';
import {
  fetchSalesDeliveryOqcEnsure,
  isSalesDeliveryOqcReviewDismissed,
  SalesDeliveryOqcReviewDismissedError,
} from './outboundSalesDeliveryOqcGate';
import type { EnsureOqcForSalesDeliveryResult } from '../../../services/warehouse-execution';
import { buildOutboundHubDetailLineColumns } from '../shared/warehouseLineDetailColumns';
import { useWarehouseTrackingFlags } from '../shared/warehouseTrackingFlags';
import {
  productionPickingCreatePath,
  productionPickingEditPath,
  resolveOutboundListPath,
  salesDeliveryCreatePath,
  salesDeliveryEditPath,
} from './outboundPaths';
import { formatBusinessDateOnly, formatQuantity, todaySiteDateString } from '../../../../../utils/format';
import {
  enrichOutboundHubOrdersForExport,
  exportWarehouseDocLinesXlsx,
  fetchAllPaged,
  filterWarehouseFlatRowsByExportKeys,
  flattenOutboundHubForExport,
  isWarehouseFlatExportRow,
  resolveWarehouseListExportHeaders,
} from '../shared/warehouseDocListExport';
import { renderWarehouseHeaderQuantity } from '../shared/warehouseListQuantity';
import { getAntdModal } from '../../../../../utils/antdAppApis';
import { alignProColumns } from '../../sales-management/shared/documentFieldAlignment';
import { WAREHOUSE_DOC_LIST_FIELD_RANK } from '../shared/warehouseDocListFieldRank';
import {
  KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE,
  WarehouseShowAmountSwitch,
  buildWarehouseTotalAmountListColumn,
  useWarehouseShowAmount,
} from '../shared/warehouseAmountDisplay';
import { PartyNameDisplay } from '../../../../../components/permission';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  DocumentPushProgressBar,
  DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
  ratioToPushProgressPercent,
} from '../../sales-management/shared/DocumentPushProgressBar';
import {
  WAREHOUSE_DOC_PINNED_STATUS_FIELD,
  buildOutboundHubStatusValueEnum,
  resolveOutboundHubListParams,
} from '../../../utils/warehouseListCore';
import { fetchOutboundHubList } from './outboundListAggregate';
import {
  filterOutboundHubRowsByDeepLink,
  outboundHubDeepLinkStub,
  parseOutboundHubDeepLink,
  resolveOutboundDeepLinkId,
  type OutboundHubDeepLinkFilter,
} from './outboundHubDeepLink';
import { withdrawOutboundDocument, deleteOutboundDocument } from './outboundHubWithdraw';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { isAdminBypass } from '../../../../../utils/permission';
import { useGlobalStore } from '../../../../../stores';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import {
  UniBatchMenuButton,
  UniCapabilityExclusiveBatchButton,
  pickCapability,
  runCapabilityBatchLoop,
  runDocumentBatchDelete,
  useAuditBatchRunner,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import { isManualAuditEnabled } from '../../../../../utils/auditMode';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
import {
  type OutboundHubOrder,
  type OutboundHubPageProps,
  type OutboundIssueType,
  getOutboundIssueTypeLabel,
  outboundIssueTypeSegmentOptions,
  isOutboundConfirmable,
  isOutboundWithdrawable,
  isOutboundDeletable,
  isOutboundEditable,
  OUTBOUND_POSTED_STATUSES,
  outboundConfirmCapabilityReasonMessage,
  outboundWithdrawCapabilityReasonMessage,
  mapOutsourceIssueToOutbound,
  outboundDocumentCode,
  OUTBOUND_SOURCE_DOC_CODE_FIELDS,
  resolveOutboundHubOperator,
  resolveOutboundHubDateRaw,
  outboundDocumentTrackingType,
  filterOutboundPullCreateMenuSpecs,
  resolveDefaultOutboundQuickPullKey,
} from './outboundHubTypes';
import { outboundIssueTypeMarkerValueEnum, renderOutboundIssueTypeMarkerTag } from '../shared/warehouseMarkerTags';
import { StatusTag } from '../../../../../constants/statusBadges';
import { renderDocumentStatusTag } from '../../../../../utils/documentLifecycleStatusTag';
import type { OutboundPullEntryNavigationState } from './outboundPullEntryTypes';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
interface OutboundOrder extends OutboundHubOrder {
  items?: OutboundOrderItem[];
}

interface OutboundOrderItem {
  id?: number;
  tenant_id?: number;
  delivery_id?: number; // 销售出库单明细ID
  picking_id?: number; // 生产领料单明细ID
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string;
  quantity?: number;
  unit?: string;
  notes?: string;
  required_quantity?: number;
  picked_quantity?: number;
  warehouse_id?: number;
  warehouse_name?: string;
  batch_number?: string;
  serial_numbers?: string[];
  material_unit?: string;
  delivery_quantity?: number;
  unit_price?: number;
  total_amount?: number;
}

const SALES_DELIVERY_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_sales_deliveries';
const PRODUCTION_PICKING_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_production_pickings';
const OUTBOUND_RESOURCE = 'kuaizhizao:outbound';

/** UniWorkflowActions 状态集合（与后端 review_status / status 对齐；领料/销售出库/采购退货共用） */
const OUTBOUND_WORKFLOW_DRAFT_STATUSES = ['草稿', 'draft'];
const SALES_DELIVERY_WORKFLOW_DRAFT_STATUSES = ['待出库', '草稿', 'draft'];
const PURCHASE_RETURN_WORKFLOW_DRAFT_STATUSES = ['待退货', '草稿', 'draft'];
const OUTBOUND_WORKFLOW_PENDING_STATUSES = ['待审核', 'pending_review', 'pending_approval', 'PENDING'];
const OUTBOUND_WORKFLOW_APPROVED_STATUSES = ['已通过', '审核通过', 'approved', 'APPROVED'];
const OUTBOUND_WORKFLOW_REJECTED_STATUSES = ['已驳回', '审核驳回', 'rejected', 'REJECTED'];
const PURCHASE_RETURN_RESOURCE = 'kuaizhizao:purchase-return';

const OutboundPage: React.FC<OutboundHubPageProps> = ({
  fixedOutboundType,
  scopedOutboundTypes,
  headerTitle,
  columnPersistenceId,
  permissionResource = 'kuaizhizao:outbound',
}) => {
  const hubScopedOutboundTypes = useMemo(
    () => (fixedOutboundType ? [fixedOutboundType] : scopedOutboundTypes),
    [fixedOutboundType, scopedOutboundTypes],
  );
  const initialOutboundTypeFilter = fixedOutboundType
    ?? (scopedOutboundTypes?.length === 1 ? scopedOutboundTypes[0] : 'all');
  const hideOutboundTypeFilter = Boolean(fixedOutboundType);
  const { t } = useTranslation();
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { token } = AntdTheme.useToken();
  const outboundDetailDrawerZIndex = token.zIndexPopupBase;
  const { message: messageApi } = App.useApp();
  const { data: businessConfig } = useQuery({
    queryKey: TOOLBAR_SYNC_PUSH_FLAGS_QUERY_KEY,
    queryFn: getBusinessConfig,
    staleTime: 60_000,
  });
  const requireShipmentNoticeBeforeDelivery = Boolean(
    businessConfig?.parameters?.sales?.require_shipment_notice_before_delivery,
  );
  const actionRef = useRef<ActionType>(null);
  const searchFormRef = useRef<ProFormInstance>();
  const quickPullRef = useRef<OutboundQuickPullModalsRef>(null);
  const outboundTypeFilterRef = useRef<string>(initialOutboundTypeFilter);
  const [outboundTypeFilter, setOutboundTypeFilter] = useState<string>(initialOutboundTypeFilter);
  const [showAmount, setShowAmount] = useWarehouseShowAmount();
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();

  const handleOutboundTypeFilterChange = useCallback((value: string) => {
    const next = value || 'all';
    // 同步写入 ref，避免 setState 后立刻 reload 仍读到旧筛选值
    outboundTypeFilterRef.current = next;
    setOutboundTypeFilter(next);
    searchFormRef.current?.setFieldsValue({
      outbound_type: next === 'all' ? undefined : next,
    });
    actionRef.current?.reload();
  }, []);

  const outboundTypeSelect = useMemo(
    () =>
      hideOutboundTypeFilter ? null : (
        <Select
          value={outboundTypeFilter}
          options={outboundIssueTypeSegmentOptions(t, hubScopedOutboundTypes)}
          onChange={(v) => handleOutboundTypeFilterChange(String(v))}
          popupMatchSelectWidth={false}
          style={{ width: 140 }}
        />
      ),
    [t, outboundTypeFilter, handleOutboundTypeFilterChange, hideOutboundTypeFilter, hubScopedOutboundTypes],
  );

  const {
    customFields: salesDeliveryListCustomFields,
    enrichRecordsWithCustomFields: enrichSalesDeliveryRecordsWithCustomFields,
    customFieldValues: salesDeliveryDetailCustomFieldValues,
    loadFieldValuesForDetail: loadSalesDeliveryFieldValuesForDetail,
    resetDetailFieldValues: resetSalesDeliveryDetailFieldValues,
  } = useCustomFieldsForList<OutboundOrder>({
    tableName: SALES_DELIVERY_CUSTOM_FIELD_TABLE,
    // sales-delivery 的 permission_prefix 为 outbound，勿传不存在的 sales-delivery 码
    hostResource: OUTBOUND_RESOURCE,
  });

  const {
    customFields: productionPickingListCustomFields,
    enrichRecordsWithCustomFields: enrichProductionPickingRecordsWithCustomFields,
    customFieldValues: productionPickingDetailCustomFieldValues,
    loadFieldValuesForDetail: loadProductionPickingFieldValuesForDetail,
    resetDetailFieldValues: resetProductionPickingDetailFieldValues,
  } = useCustomFieldsForList<OutboundOrder>({
    tableName: PRODUCTION_PICKING_CUSTOM_FIELD_TABLE,
    // production-picking 的 permission_prefix 为 inbound
    hostResource: 'kuaizhizao:inbound',
  });

  const outboundHubCustomFieldColumns = useMemo(
    () =>
      buildHubMergedCustomFieldColumns<OutboundOrder>(
        [
          { docTypes: ['sales_delivery'], customFields: salesDeliveryListCustomFields },
          { docTypes: ['production_picking'], customFields: productionPickingListCustomFields },
        ],
        'outbound_type',
        // 原生「制单日期」列已读 delivery_time；同名自定义列会显示为空并排在出库人之后
        [t('app.kuaizhizao.warehouseOutbound.field.documentDate')],
      ),
    [salesDeliveryListCustomFields, productionPickingListCustomFields, t],
  );

  // Drawer 相关状态（详情查看）
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [currentOrder, setCurrentOrder] = useState<OutboundOrder | null>(null);
  const [outboundTrackingRefreshKey, setOutboundTrackingRefreshKey] = useState(0);
  const detailRetryRecordRef = useRef<OutboundOrder | null>(null);
  const [editModalRecord, setEditModalRecord] = useState<OutboundOrder | null>(null);
  const outboundFormListPath = useMemo(
    () => resolveOutboundListPath(location.pathname),
    [location.pathname],
  );
  const [oqcReviewOpen, setOqcReviewOpen] = useState(false);
  const [oqcReviewLoading, setOqcReviewLoading] = useState(false);
  const [oqcReviewEnsure, setOqcReviewEnsure] = useState<EnsureOqcForSalesDeliveryResult | null>(null);
  const [oqcReviewSalesDeliveryId, setOqcReviewSalesDeliveryId] = useState<number | string | undefined>();
  const oqcPendingRef = useRef<{
    record: OutboundOrder;
    silentSuccess?: boolean;
    resolve: () => void;
    reject: (error: unknown) => void;
  } | null>(null);

  const [executionConfig, setExecutionConfig] = useState<any>(null);
  const outboundPerms = useResourcePermissions(permissionResource);
  const inboundPerms = useResourcePermissions('kuaizhizao:inbound');
  const workOrderPerms = useResourcePermissions('kuaizhizao:work-order');
  const purchaseReturnPerms = useResourcePermissions(PURCHASE_RETURN_RESOURCE);
  const deliveryNoticePerms = useResourcePermissions('kuaizhizao:delivery-notice');
  const currentUser = useCurrentUser();
  const packingBindingPerms = useResourcePermissions('kuaizhizao:production-execution-packing-binding');
  const canLoadExecutionConfig =
    workOrderPerms.canRead || inboundPerms.canRead || outboundPerms.canRead;
  const toolbarSyncPush = useToolbarSyncPushFlags(
    permissionResource === 'kuaizhizao:outbound' ? 'kuaizhizao:outbound' : permissionResource,
  );

  const handledDirectConfirmKeyRef = useRef<string | null>(null);
  const handledOpenDetailKeyRef = useRef<string | null>(null);
  const handledOutboundHubEntryKeyRef = useRef<string | null>(null);
  const outboundDeepLinkRef = useRef<OutboundHubDeepLinkFilter | null>(null);
  const outboundDeepLinkOpenedRef = useRef(false);
  const productionPickingAuditEnabled = useAuditRequired('production_picking', false);
  const salesDeliveryAuditEnabled = useAuditRequired('sales_delivery', false);
  const purchaseReturnAuditEnabled = useAuditRequired('purchase_return', false);
  /** 固定「生产领料」页与销出固定页一致：始终挂审核功能区；混合出库 Hub 仍按配置开关 */
  const showProductionPickingAuditActions =
    fixedOutboundType === 'production_picking' || productionPickingAuditEnabled;
  const trackingFlags = useWarehouseTrackingFlags();

  const outboundAuditColumn = useMemo(
    () => createListAuditPhaseColumn<OutboundOrder>({ t }),
    [t],
  );

  const canUpdateOutboundDocument = useCallback(
    () => Boolean(inboundPerms.canUpdate || outboundPerms.canUpdate),
    [inboundPerms.canUpdate, outboundPerms.canUpdate],
  );

  const isEditableHubOutboundRecord = useCallback(
    (order?: OutboundOrder | null) => {
      if (!order?.outbound_type || !isOutboundEditable(order)) return false;
      if (order.outbound_type === 'purchase_return') {
        return purchaseReturnPerms.canUpdate === true;
      }
      if (
        order.outbound_type === 'production_picking' ||
        order.outbound_type === 'sales_delivery' ||
        order.outbound_type === 'other_outbound' ||
        order.outbound_type === 'material_borrow'
      ) {
        return canUpdateOutboundDocument();
      }
      return false;
    },
    [canUpdateOutboundDocument, purchaseReturnPerms.canUpdate],
  );

  const handleEdit = useCallback((record: OutboundOrder) => {
    if (record.outbound_type === 'sales_delivery' && record.id != null && Number(record.id) > 0) {
      navigate(salesDeliveryEditPath(Number(record.id), outboundFormListPath));
      return;
    }
    if (
      record.outbound_type === 'production_picking' &&
      record.id != null &&
      Number(record.id) > 0
    ) {
      navigate(productionPickingEditPath(Number(record.id), outboundFormListPath));
      return;
    }
    setEditModalRecord(record);
  }, [navigate, outboundFormListPath]);

  const handleOutboundEdit = useCallback(
    (record: OutboundOrder) => {
      if (record.outbound_type === 'purchase_return') {
        if (!(record.id != null && record.id > 0)) return;
        navigate(`/apps/kuaizhizao/purchase-management/purchase-returns/${record.id}/edit`);
        return;
      }
      handleEdit(record);
    },
    [handleEdit, navigate],
  );

  const handleProductionPickingAuditSuccess = useCallback(async () => {
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
    if (currentOrder?.outbound_type === 'production_picking' && currentOrder.id != null) {
      try {
        const updated = await warehouseApi.productionPicking.get(String(currentOrder.id));
        const merged = {
          ...(updated as OutboundOrder),
          outbound_type: 'production_picking' as const,
        };
        setCurrentOrder(merged);
        setOutboundTrackingRefreshKey((k) => k + 1);
      } catch {
        /* 详情刷新失败不影响列表 */
      }
    }
  }, [currentOrder, invalidateMenuBadgeCounts]);

  const handleSalesDeliveryAuditSuccess = useCallback(async () => {
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
    if (currentOrder?.outbound_type === 'sales_delivery' && currentOrder.id != null) {
      try {
        const updated = await warehouseApi.salesDelivery.get(String(currentOrder.id));
        const merged = {
          ...(updated as OutboundOrder),
          outbound_type: 'sales_delivery' as const,
        };
        setCurrentOrder(merged);
        setOutboundTrackingRefreshKey((k) => k + 1);
      } catch {
        /* 详情刷新失败不影响列表 */
      }
    }
  }, [currentOrder, invalidateMenuBadgeCounts]);

  const handlePurchaseReturnAuditSuccess = useCallback(async () => {
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
    if (currentOrder?.outbound_type === 'purchase_return' && currentOrder.id != null) {
      try {
        const updated = await warehouseApi.purchaseReturn.get(String(currentOrder.id));
        const merged = {
          ...(updated as OutboundOrder),
          outbound_type: 'purchase_return' as const,
          return_code: (updated as { return_code?: string }).return_code,
          delivery_code: (updated as { return_code?: string }).return_code,
        };
        setCurrentOrder(merged);
        setOutboundTrackingRefreshKey((k) => k + 1);
      } catch {
        /* 详情刷新失败不影响列表 */
      }
    }
  }, [currentOrder, invalidateMenuBadgeCounts]);

  const executeStoredOutboundConfirm = useCallback(
    async (
      record: OutboundOrder,
      options?: { skipOqcEnsure?: boolean; silentSuccess?: boolean },
    ) => {
      try {
        const confirmed = await runOutboundHubConfirmFromRecord({
          t,
          record,
          trackingFlags,
          skipOqcEnsure: options?.skipOqcEnsure,
        });
        if (!options?.silentSuccess) {
          messageApi.success(t('app.kuaizhizao.warehouseOutbound.confirm.success'));
        }
        if (confirmed.externalPushMessage) {
          messageApi.warning(confirmed.externalPushMessage);
        }
        invalidateMenuBadgeCounts();
        await actionRef.current?.reload?.();
        if (currentOrder?.id === record.id && currentOrder?.outbound_type === record.outbound_type) {
          setDetailDrawerVisible(false);
          setCurrentOrder(null);
        }
        setOutboundTrackingRefreshKey((k) => k + 1);
      } catch (error: unknown) {
        messageApi.error(formatOutboundConfirmError(error, t));
        throw error;
      }
    },
    [currentOrder?.id, currentOrder?.outbound_type, invalidateMenuBadgeCounts, messageApi, t, trackingFlags],
  );

  const openOutboundConfirmFlow = useCallback(
    async (record: OutboundOrder, options?: { silentSuccess?: boolean }) => {
      if (record.outbound_type === 'sales_delivery' && record.id != null) {
        setOqcReviewLoading(true);
        let ensure: EnsureOqcForSalesDeliveryResult;
        try {
          ensure = await fetchSalesDeliveryOqcEnsure(record.id);
        } catch (error: unknown) {
          messageApi.error(
            formatOutboundConfirmError(error, t) ||
              t('app.kuaizhizao.warehouseOutbound.oqcReview.ensureFailed'),
          );
          throw error;
        } finally {
          setOqcReviewLoading(false);
        }
        if (!ensure.requires_oqc) {
          await executeStoredOutboundConfirm(record, {
            skipOqcEnsure: true,
            silentSuccess: options?.silentSuccess,
          });
          return;
        }
        await new Promise<void>((resolve, reject) => {
          oqcPendingRef.current = {
            record,
            silentSuccess: options?.silentSuccess,
            resolve,
            reject,
          };
          setOqcReviewSalesDeliveryId(record.id);
          setOqcReviewEnsure(ensure);
          setOqcReviewOpen(true);
        });
        return;
      }
      await executeStoredOutboundConfirm(record, { silentSuccess: options?.silentSuccess });
    },
    [executeStoredOutboundConfirm, messageApi, t],
  );

  const handleOqcReviewContinue = useCallback(async () => {
    const pending = oqcPendingRef.current;
    setOqcReviewOpen(false);
    setOqcReviewEnsure(null);
    setOqcReviewSalesDeliveryId(undefined);
    oqcPendingRef.current = null;
    if (!pending?.record?.id) return;
    try {
      await executeStoredOutboundConfirm(pending.record, {
        skipOqcEnsure: true,
        silentSuccess: pending.silentSuccess,
      });
      pending.resolve();
    } catch (error) {
      pending.reject(error);
    }
  }, [executeStoredOutboundConfirm]);

  const handleOqcReviewCancel = useCallback(() => {
    const pending = oqcPendingRef.current;
    setOqcReviewOpen(false);
    setOqcReviewEnsure(null);
    setOqcReviewSalesDeliveryId(undefined);
    oqcPendingRef.current = null;
    pending?.reject(new SalesDeliveryOqcReviewDismissedError());
  }, []);

  const outboundDocTrackingType = currentOrder ? outboundDocumentTrackingType(currentOrder) : undefined;

  useEffect(() => {
    if (!canLoadExecutionConfig) {
      setExecutionConfig(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const cfg = await workOrderApi.getExecutionConfig();
        if (!cancelled) setExecutionConfig(cfg);
      } catch {
        if (!cancelled) setExecutionConfig(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canLoadExecutionConfig]);

  useEffect(() => {
    const dc = (location.state as OutboundPullEntryNavigationState | null)?.outboundDirectConfirm;
    if (!dc?.id || !dc.outbound_type) return;
    if (dc.outbound_type === 'production_picking') return;
    const key = `${dc.outbound_type}:${dc.id}`;
    if (handledDirectConfirmKeyRef.current === key) return;
    handledDirectConfirmKeyRef.current = key;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    void openOutboundConfirmFlow({ id: dc.id, outbound_type: dc.outbound_type }).catch((error) => {
      if (!isSalesDeliveryOqcReviewDismissed(error)) {
        /* toast already in openOutboundConfirmFlow / executeStoredOutboundConfirm */
      }
    });
  }, [location.pathname, location.search, location.state, navigate, openOutboundConfirmFlow]);

  useEffect(() => {
    const entry = (location.state as OutboundPullEntryNavigationState | null)?.outboundHubEntry;
    if (!entry) return;
    const key = JSON.stringify(entry);
    if (handledOutboundHubEntryKeyRef.current === key) return;
    handledOutboundHubEntryKeyRef.current = key;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    if (entry.outboundTypeFilter && entry.outboundTypeFilter !== 'all') {
      handleOutboundTypeFilterChange(entry.outboundTypeFilter);
    }
    if (entry.openPullModal) {
      quickPullRef.current?.open(entry.openPullModal);
    }
    if (entry.toastMessage) {
      messageApi.success(entry.toastMessage);
    }
  }, [
    location.pathname,
    location.search,
    location.state,
    navigate,
    handleOutboundTypeFilterChange,
    messageApi,
  ]);

  const handleQuickPullSuccess = useCallback(
    (detail?: OutboundQuickPullSuccessDetail) => {
      if (detail?.pullKey === 'sales_order' && detail.salesDeliveryDraft) {
        navigate(salesDeliveryCreatePath(outboundFormListPath), {
          state: { salesDeliveryCreateDraft: detail.salesDeliveryDraft },
        });
        return;
      }
      invalidateMenuBadgeCounts();
      if (detail?.pullKey === 'work_order') {
        handleOutboundTypeFilterChange('production_picking');
      }
      actionRef.current?.reload();
      const pickingId = detail?.pickingId;
      if (pickingId != null && pickingId > 0) {
        handledOpenDetailKeyRef.current = null;
        navigate(`${location.pathname}${location.search}`, {
          state: {
            outboundOpenDetail: {
              id: pickingId,
              outbound_type: 'production_picking',
            },
            outboundHubEntry: { outboundTypeFilter: 'production_picking' },
          },
        });
      }
    },
    [
      handleOutboundTypeFilterChange,
      invalidateMenuBadgeCounts,
      location.pathname,
      location.search,
      navigate,
      outboundFormListPath,
    ],
  );

  const defaultOutboundQuickPullKey = useMemo(
    () => resolveDefaultOutboundQuickPullKey(hubScopedOutboundTypes),
    [hubScopedOutboundTypes],
  );
  const outboundPullMenuSpecs = useMemo(
    () =>
      filterOutboundPullCreateMenuSpecs(
        [
          {
            key: 'pull-from-work-order',
            actionKey: 'outbound.pull_from_work_order',
            label: t('app.kuaizhizao.warehouseOutbound.pull.fromWorkOrder'),
            onClick: () => quickPullRef.current?.open('work_order'),
          },
          {
            actionKey: 'sales_delivery.pull_from_shipment_notice',
            onClick: () => quickPullRef.current?.open('shipment_notice'),
          },
          ...(requireShipmentNoticeBeforeDelivery
            ? []
            : [
                {
                  key: 'pull-from-sales-order',
                  actionKey: 'sales_delivery.pull_from_sales_order',
                  onClick: () => quickPullRef.current?.open('sales_order'),
                },
              ]),
          {
            actionKey: 'outbound.pull_from_outsource_work_order',
            onClick: () => quickPullRef.current?.open('outsource'),
          },
          {
            key: 'pull-from-sales-delivery',
            actionKey: 'delivery_note.pull_from_sales_delivery',
            onClick: () => quickPullRef.current?.open('delivery_note'),
          },
        ],
        hubScopedOutboundTypes,
      ),
    [hubScopedOutboundTypes, requireShipmentNoticeBeforeDelivery, t],
  );
  const enableSalesDeliveryBlankCreate =
    fixedOutboundType === 'sales_delivery' && outboundPerms.canCreate;
  const enableProductionPickingBlankCreate =
    fixedOutboundType === 'production_picking' && outboundPerms.canCreate;
  /** 采购退货出库：仅取单开单（单据维护在采购退货单页，与销售退货入库 Hub 分工一致） */
  const purchaseReturnsListPath = '/apps/kuaizhizao/purchase-management/purchase-returns';
  const enablePurchaseReturnOutboundPull =
    fixedOutboundType === 'purchase_return' && purchaseReturnPerms.canCreate === true;

  const handleCreate = useCallback(() => {
    if (enableSalesDeliveryBlankCreate) {
      navigate(salesDeliveryCreatePath(outboundFormListPath));
      return;
    }
    if (enableProductionPickingBlankCreate) {
      navigate(productionPickingCreatePath(outboundFormListPath));
      return;
    }
    quickPullRef.current?.open(defaultOutboundQuickPullKey);
  }, [
    defaultOutboundQuickPullKey,
    enableProductionPickingBlankCreate,
    enableSalesDeliveryBlankCreate,
    navigate,
    outboundFormListPath,
  ]);

  useNewShortcut(fixedOutboundType === 'purchase_return' ? undefined : handleCreate);

  const salesDeliveryCreateButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.warehouseOutbound.createSalesDelivery')),
    [t],
  );
  const productionPickingCreateButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.warehouseOutbound.createProductionPicking')),
    [t],
  );
  const purchaseReturnPullMenuItems = useMemo(
    () =>
      enablePurchaseReturnOutboundPull
        ? buildKuaizhizaoPullCreateMenuItems(t, [
            {
              key: 'pull-from-purchase-receipt',
              actionKey: 'purchase_return.pull_from_purchase_receipt',
              onClick: () => navigate(`${purchaseReturnsListPath}?openPull=purchase_receipt`),
            },
            {
              key: 'pull-from-purchase-order',
              actionKey: 'purchase_return.pull_from_purchase_order',
              onClick: () => navigate(`${purchaseReturnsListPath}?openPull=purchase_order`),
            },
          ])
        : [],
    [enablePurchaseReturnOutboundPull, navigate, purchaseReturnsListPath, t],
  );
  const pullLoadLabel = useMemo(
    () => withSingleNewShortcutHint(t('components.uniPull.loadFromDocument')),
    [t],
  );

  /**
   * 处理查看详情
   */
  const handleDetail = async (record: OutboundOrder) => {
    detailRetryRecordRef.current = record;
    setDetailDrawerVisible(true);
    setDetailLoading(true);
    setDetailError(null);
    setCurrentOrder(null);
    try {
      let detailData;
      if (record.outbound_type === 'production_picking') {
        detailData = await warehouseApi.productionPicking.get(record.id!.toString());
      } else if (record.outbound_type === 'sales_delivery') {
        detailData = await warehouseApi.salesDelivery.get(record.id!.toString());
      } else if (record.outbound_type === 'other_outbound') {
        detailData = await warehouseApi.otherOutbound.get(record.id!.toString());
      } else if (record.outbound_type === 'material_borrow') {
        detailData = await warehouseApi.materialBorrow.get(record.id!.toString());
      } else if (record.outbound_type === 'outsource_issue') {
        const raw = await outsourceMaterialIssueApi.get(record.id!.toString());
        detailData = mapOutsourceIssueToOutbound(raw as Record<string, unknown>);
        setCurrentOrder({ ...detailData, items: detailData.items as OutboundOrderItem[] });
        setOutboundTrackingRefreshKey((k) => k + 1);
        return;
      } else if (record.outbound_type === 'purchase_return') {
        detailData = await warehouseApi.purchaseReturn.get(record.id!.toString());
      }
      const merged = detailData
        ? ({
            ...detailData,
            outbound_type: record.outbound_type,
            ...(record.outbound_type === 'purchase_return'
              ? {
                  delivery_code: (detailData as Record<string, unknown>).return_code,
                  delivery_date:
                    (detailData as Record<string, unknown>).return_time ??
                    (detailData as Record<string, unknown>).created_at,
                  delivered_by: (detailData as Record<string, unknown>).returner_name,
                }
              : {}),
          } as OutboundOrder)
        : null;
      setCurrentOrder(merged);
      setOutboundTrackingRefreshKey((k) => k + 1);
      if (record.outbound_type === 'sales_delivery' && record.id != null) {
        await loadSalesDeliveryFieldValuesForDetail(record.id);
      } else if (record.outbound_type === 'production_picking' && record.id != null) {
        await loadProductionPickingFieldValuesForDetail(record.id);
      }
    } catch {
      const text = t('app.kuaizhizao.warehouseOutbound.msg.loadDetailFailed');
      setDetailError(text);
      messageApi.error(text);
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    const st = location.state as OutboundPullEntryNavigationState | null;
    const od = st?.outboundOpenDetail;
    if (!od?.id || !od.outbound_type) return;
    const key = `${od.outbound_type}:${od.id}`;
    if (handledOpenDetailKeyRef.current === key) return;
    handledOpenDetailKeyRef.current = key;
    const hubEntry = st?.outboundHubEntry;
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: hubEntry ? { outboundHubEntry: hubEntry } : null,
    });
    void handleDetail({ id: od.id, outbound_type: od.outbound_type } as OutboundOrder);
  }, [location.pathname, location.search, location.state, navigate, handleDetail]);

  useEffect(() => {
    const filter = parseOutboundHubDeepLink(searchParams);
    outboundDeepLinkRef.current = filter;
    if (!filter) {
      outboundDeepLinkOpenedRef.current = false;
      actionRef.current?.reload();
      return;
    }
    if (filter.outboundType !== outboundTypeFilterRef.current) {
      handleOutboundTypeFilterChange(filter.outboundType);
    }
    if (outboundDeepLinkOpenedRef.current) {
      actionRef.current?.reload();
      return;
    }
    outboundDeepLinkOpenedRef.current = true;
    void (async () => {
      try {
        const id = await resolveOutboundDeepLinkId(filter);
        if (id) {
          await handleDetail(outboundHubDeepLinkStub({ ...filter, id }));
        }
      } catch {
        messageApi.error(t('app.kuaizhizao.warehouseOutbound.msg.loadListFailed'));
      }
      actionRef.current?.reload();
    })();
  }, [searchParams, handleOutboundTypeFilterChange, messageApi, t]);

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

  const refreshOrderAfterConfirm = async (record: OutboundOrder) => {
    actionRef.current?.reload();
    if (currentOrder?.id === record.id) {
      try {
        let detailData: Record<string, unknown> | undefined;
        const id = record.id!.toString();
        if (record.outbound_type === 'production_picking') {
          detailData = (await warehouseApi.productionPicking.get(id)) as Record<string, unknown>;
        } else if (record.outbound_type === 'sales_delivery') {
          detailData = (await warehouseApi.salesDelivery.get(id)) as Record<string, unknown>;
        } else if (record.outbound_type === 'other_outbound') {
          detailData = (await warehouseApi.otherOutbound.get(id)) as Record<string, unknown>;
        } else if (record.outbound_type === 'material_borrow') {
          detailData = (await warehouseApi.materialBorrow.get(id)) as Record<string, unknown>;
        } else if (record.outbound_type === 'purchase_return') {
          detailData = (await warehouseApi.purchaseReturn.get(id)) as Record<string, unknown>;
        }
        if (detailData) {
          const mergedOrder = {
            ...detailData,
            outbound_type: record.outbound_type,
            ...(record.outbound_type === 'purchase_return'
              ? {
                  delivery_code: detailData.return_code,
                  delivery_date: detailData.return_time ?? detailData.created_at,
                  delivered_by: detailData.returner_name,
                }
              : {}),
          } as OutboundOrder;
          setCurrentOrder(mergedOrder);
          if (record.outbound_type === 'sales_delivery' && record.id != null) {
            await loadSalesDeliveryFieldValuesForDetail(record.id);
          } else if (record.outbound_type === 'production_picking' && record.id != null) {
            await loadProductionPickingFieldValuesForDetail(record.id);
          }
        }
      } catch {
        /* ignore */
      }
    }
    setOutboundTrackingRefreshKey((k) => k + 1);
  };

  const executeWithdraw = async (record: OutboundOrder) => {
    try {
          const kingdeeWarn = await withdrawOutboundDocument(record);
          if (kingdeeWarn) {
            messageApi.warning(kingdeeWarn);
          }
          messageApi.success(t('app.kuaizhizao.warehouseOutbound.msg.withdrawSuccess'));
          invalidateMenuBadgeCounts();
          await refreshOrderAfterConfirm(record);
        } catch (e: unknown) {
          const err = e as { message?: string; response?: { data?: { detail?: string } } };
          messageApi.error(err?.message || err?.response?.data?.detail || t('app.kuaizhizao.warehouseOutbound.msg.withdrawFailed'));
        }
  };

  const handleWithdraw = (record: OutboundOrder) => {
    if (!isOutboundWithdrawable(record)) {
      messageApi.warning(
        outboundWithdrawCapabilityReasonMessage(record, t) ||
          t('app.kuaizhizao.warehouseOutbound.msg.withdrawFailed'),
      );
      return;
    }
    getAntdModal().confirm({
      title: t('app.kuaizhizao.warehouseOutbound.msg.withdrawTitle'),
      content: t('app.kuaizhizao.warehouseOutbound.msg.withdrawConfirm', { code: outboundDocumentCode(record) }),
      onOk: () => executeWithdraw(record),
    });
  };

  const handlePrint = (record: OutboundOrder) => {
    if (!record.id) return;
    const docType = outboundTypeToPrintDocumentType(record.outbound_type);
    if (!docType) {
      messageApi.warning(t('app.kuaizhizao.warehouseOutbound.msg.printNotSupported'));
      return;
    }
    openPrint({ documentType: docType, documentId: record.id });
  };

  const listRowsRef = useRef<Map<string, OutboundOrder>>(new Map());
  /** 列表数据写入 ref 后递增，驱动选中行解析重算（避免仅改 ref 时打印按钮不刷新） */
  const [listRowsVersion, setListRowsVersion] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const outboundRowKey = (record: OutboundOrder) => `${record.outbound_type}::${record.id}`;

  const parseOutboundRowKey = useCallback((key: React.Key): { type: string; id: number } | null => {
    const raw = String(key ?? '');
    const sep = raw.indexOf('::');
    if (sep <= 0) return null;
    const type = raw.slice(0, sep);
    const id = Number(raw.slice(sep + 2));
    if (!type || !Number.isFinite(id) || id <= 0) return null;
    return { type, id };
  }, []);

  const resolveOutboundRowByKey = useCallback(
    (key: React.Key): OutboundOrder | undefined => {
      const raw = String(key ?? '');
      const direct = listRowsRef.current.get(raw);
      if (direct) return direct;
      const parsed = parseOutboundRowKey(key);
      if (!parsed) return undefined;
      for (const row of listRowsRef.current.values()) {
        if (String(row.outbound_type) === parsed.type && Number(row.id) === parsed.id) {
          return row;
        }
      }
      return undefined;
    },
    [parseOutboundRowKey, listRowsVersion],
  );

  const getOutboundConfirmLabel = (record: OutboundOrder) =>
    record.outbound_type === 'production_picking'
      ? t('app.kuaizhizao.warehouseOutbound.action.confirmPicking')
      : record.outbound_type === 'purchase_return'
        ? t('app.kuaizhizao.purchaseReturn.confirmReturn')
        : t('app.kuaizhizao.warehouseOutbound.action.confirmOutbound');

  const getOutboundWithdrawLabel = (record: OutboundOrder) =>
    record.outbound_type === 'production_picking'
      ? t('app.kuaizhizao.warehouseOutbound.action.withdrawPicking')
      : record.outbound_type === 'purchase_return'
        ? t('app.kuaizhizao.purchaseReturn.withdrawReturn')
        : t('app.kuaizhizao.warehouseOutbound.action.withdrawOutbound');

  const canRunOutboundConfirm = (record: OutboundOrder): boolean => {
    if (record.outbound_type === 'production_picking') {
      return (
        (inboundPerms.canAction?.('execute') ?? false) ||
        (outboundPerms.canAction?.('execute') ?? false)
      );
    }
    if (record.outbound_type === 'sales_delivery') {
      return outboundPerms.canAction?.('execute') ?? false;
    }
    if (record.outbound_type === 'purchase_return') {
      return purchaseReturnPerms.canAction?.('execute') ?? false;
    }
    return outboundPerms.canAction?.('execute') ?? outboundPerms.canUpdate;
  };

  const getOutboundConfirmBlockedReason = (record: OutboundOrder): string | undefined => {
    if (
      record.outbound_type === 'production_picking' &&
      executionConfig &&
      executionConfig.current_user_can_confirm_picking === false &&
      !isAdminBypass(currentUser)
    ) {
      return t('app.kuaizhizao.warehouseOutbound.msg.noConfirmPickingPermission');
    }
    if (!canRunOutboundConfirm(record)) {
      return t('app.kuaizhizao.warehouseOutbound.msg.noConfirmExecutePermission');
    }
    return undefined;
  };

  const isOutboundPrintable = useCallback(
    (record: OutboundOrder) =>
      !!record.id &&
      !!outboundTypeToPrintDocumentType(record.outbound_type) &&
      outboundPerms.canPrint &&
      record.capabilities?.print?.allowed !== false,
    [outboundPerms.canPrint],
  );

  const selectedOutboundForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => resolveOutboundRowByKey(key))
        .filter((row): row is OutboundOrder => row != null),
    [selectedRowKeys, resolveOutboundRowByKey],
  );

  const resolveOutboundCapabilityRowId = useCallback(
    (key: React.Key, record: OutboundOrder | undefined) => {
      if (record?.id != null && Number(record.id) > 0) return Number(record.id);
      const parsed = parseOutboundRowKey(key);
      return parsed?.id && parsed.id > 0 ? parsed.id : null;
    },
    [parseOutboundRowKey],
  );

  const reloadOutboundToolbarAudit = useCallback(() => {
    setSelectedRowKeys([]);
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
  }, [invalidateMenuBadgeCounts]);

  const outboundToolbarAuditEntity = useMemo(() => {
    if (fixedOutboundType === 'sales_delivery') {
      return {
        entityType: 'sales_delivery',
        entityName: t('app.kuaizhizao.warehouseOutbound.delivery.entityName'),
      };
    }
    if (fixedOutboundType === 'purchase_return') {
      return {
        entityType: 'purchase_return',
        entityName: t('app.kuaizhizao.purchaseReturn.entityName'),
      };
    }
    if (fixedOutboundType === 'production_picking') {
      return {
        entityType: 'production_picking',
        entityName: t('app.kuaizhizao.warehouseOutbound.picking.entityName'),
      };
    }
    return undefined;
  }, [fixedOutboundType, t]);

  const outboundToolbarAuditHandlers = useMemo(() => {
    if (fixedOutboundType === 'sales_delivery') {
      return { approve: (id: number) => warehouseApi.salesDelivery.approve(id) };
    }
    if (fixedOutboundType === 'purchase_return') {
      return { approve: (id: number) => approvePurchaseReturn(id) };
    }
    if (fixedOutboundType === 'production_picking') {
      return { approve: (id: number) => warehouseApi.productionPicking.approve(id) };
    }
    return {};
  }, [fixedOutboundType]);

  const resolveOutboundToolbarAuditId = useCallback(
    (key: React.Key) => {
      const parsed = parseOutboundRowKey(key);
      return parsed?.id && parsed.id > 0 ? parsed.id : null;
    },
    [parseOutboundRowKey],
  );

  const {
    runAction: runOutboundToolbarAudit,
    auditModal: outboundToolbarAuditModal,
  } = useAuditBatchRunner<OutboundOrder>({
    permGates: fixedOutboundType === 'purchase_return' ? purchaseReturnPerms : outboundPerms,
    handlers: outboundToolbarAuditHandlers,
    onBatchComplete: reloadOutboundToolbarAudit,
    resolveIdFromKey: resolveOutboundToolbarAuditId,
    selectedRecords: selectedOutboundForBatch,
    auditEntity: outboundToolbarAuditEntity,
  });

  const salesDeliveryToolbarAuditMenus = useMemo(() => {
    if (fixedOutboundType !== 'sales_delivery') {
      return { submitItems: [] as UniBatchMenuItem[], auditItems: [] as UniBatchMenuItem[] };
    }
    const rows = selectedOutboundForBatch.filter((row) => row.outbound_type === 'sales_delivery');
    const reload = () => {
      setSelectedRowKeys([]);
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    };
    const reviewOf = (row: OutboundOrder) => String(row.review_status || '').trim();
    const allowed = (row: OutboundOrder, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      keys: React.Key[],
      records: OutboundOrder[],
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
        // 出库 Hub rowKey 为 type::id，须解析；禁止 Number(key) 直接取 id
        resolveId: resolveOutboundCapabilityRowId,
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
    const canSubmit = outboundPerms.canAction?.('submit') ?? false;
    const canApprove = outboundPerms.canAction?.('approve') ?? false;
    const canRevoke = outboundPerms.canAction?.('revoke') ?? false;
    const hasSelection = rows.length > 0;
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);
    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: (keys) =>
            run(keys, submitRows, 'submit', canSubmit, (id) => warehouseApi.salesDelivery.commit(id)),
        },
        {
          key: 'withdraw-submit',
          label: t('app.kuaizhizao.warehouseOutbound.toolbar.withdrawSubmit'),
          disabled: hasSelection && committedRows.length === 0,
          onClick: (keys) =>
            run(
              keys,
              committedRows,
              'withdraw_submit',
              canSubmit,
              (id) => warehouseApi.salesDelivery.withdrawSubmit(id),
            ),
        },
        {
          key: 'submit-review',
          label: t('app.kuaizhizao.warehouseOutbound.toolbar.submitReview'),
          disabled: hasSelection && !(canSubmit && reviewRows.length > 0),
          onClick: (keys) =>
            run(
              keys,
              reviewRows,
              'submit_review',
              canSubmit,
              (id) => warehouseApi.salesDelivery.submitForReview(id),
              t('app.kuaizhizao.warehouseOutbound.toolbar.submitReviewNotAllowed'),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        resolveId: resolveOutboundCapabilityRowId,
        commit: (id) => warehouseApi.salesDelivery.commit(id),
        submitReview: (id) => warehouseApi.salesDelivery.submitForReview(id),
        onSuccess: reload,
      },
    );
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('components.uniAction.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: (keys) => runOutboundToolbarAudit('approve', keys, approveRows, true),
      },
      {
        key: 'withdraw-review',
        label: t('app.kuaizhizao.warehouseOutbound.toolbar.withdrawReview'),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: (keys) =>
          run(keys, pendingRows, 'withdraw_submit', canApprove, (id) => warehouseApi.salesDelivery.withdrawSubmit(id)),
      },
      {
        key: 'revoke',
        label: t('app.kuaizhizao.warehouseOutbound.toolbar.revoke'),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: (keys) =>
          run(keys, revokeRows, 'revoke_approval', canRevoke, (id) => warehouseApi.salesDelivery.revokeApproval(id)),
      },
    ];
    return { submitItems, auditItems };
  }, [
    fixedOutboundType,
    invalidateMenuBadgeCounts,
    messageApi,
    outboundPerms,
    resolveOutboundCapabilityRowId,
    runOutboundToolbarAudit,
    selectedOutboundForBatch,
    t,
  ]);

  const purchaseReturnToolbarAuditMenus = useMemo(() => {
    if (fixedOutboundType !== 'purchase_return') {
      return { submitItems: [] as UniBatchMenuItem[], auditItems: [] as UniBatchMenuItem[] };
    }
    const rows = selectedOutboundForBatch.filter((row) => row.outbound_type === 'purchase_return');
    const reload = () => {
      setSelectedRowKeys([]);
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    };
    const reviewOf = (row: OutboundOrder) => String(row.review_status || '').trim();
    const allowed = (row: OutboundOrder, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      keys: React.Key[],
      records: OutboundOrder[],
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
        resolveId: resolveOutboundCapabilityRowId,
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
    const canSubmit = purchaseReturnPerms.canAction?.('submit') ?? false;
    const canApprove = purchaseReturnPerms.canAction?.('approve') ?? false;
    const canRevoke = purchaseReturnPerms.canAction?.('revoke') ?? false;
    const hasSelection = rows.length > 0;
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);
    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: (keys) => run(keys, submitRows, 'submit', canSubmit, (id) => commitPurchaseReturn(id)),
        },
        {
          key: 'withdraw-submit',
          label: t('app.kuaizhizao.purchaseReturn.toolbar.withdrawSubmit'),
          disabled: hasSelection && committedRows.length === 0,
          onClick: (keys) =>
            run(keys, committedRows, 'withdraw_submit', canSubmit, (id) => withdrawPurchaseReturn(id)),
        },
        {
          key: 'submit-review',
          label: t('app.kuaizhizao.purchaseReturn.toolbar.submitReview'),
          disabled: hasSelection && !(canSubmit && reviewRows.length > 0),
          onClick: (keys) =>
            run(
              keys,
              reviewRows,
              'submit_review',
              canSubmit,
              (id) => submitPurchaseReturnForReview(id),
              t('app.kuaizhizao.purchaseReturn.toolbar.submitReviewNotAllowed'),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        resolveId: resolveOutboundCapabilityRowId,
        commit: (id) => commitPurchaseReturn(id),
        submitReview: (id) => submitPurchaseReturnForReview(id),
        onSuccess: reload,
      },
    );
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('components.uniAction.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: (keys) => runOutboundToolbarAudit('approve', keys, approveRows, true),
      },
      {
        key: 'withdraw-review',
        label: t('app.kuaizhizao.purchaseReturn.toolbar.withdrawReview'),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: (keys) =>
          run(keys, pendingRows, 'withdraw_submit', canApprove, (id) => withdrawPurchaseReturn(id)),
      },
      {
        key: 'revoke',
        label: t('app.kuaizhizao.purchaseReturn.toolbar.revoke'),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: (keys) =>
          run(keys, revokeRows, 'revoke_approval', canRevoke, (id) => revokePurchaseReturn(id)),
      },
    ];
    return { submitItems, auditItems };
  }, [
    fixedOutboundType,
    invalidateMenuBadgeCounts,
    messageApi,
    purchaseReturnPerms,
    resolveOutboundCapabilityRowId,
    runOutboundToolbarAudit,
    selectedOutboundForBatch,
    t,
  ]);

  const productionPickingToolbarAuditMenus = useMemo(() => {
    if (fixedOutboundType !== 'production_picking') {
      return { submitItems: [] as UniBatchMenuItem[], auditItems: [] as UniBatchMenuItem[] };
    }
    const rows = selectedOutboundForBatch.filter((row) => row.outbound_type === 'production_picking');
    const reload = () => {
      setSelectedRowKeys([]);
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    };
    const allowed = (row: OutboundOrder, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      keys: React.Key[],
      records: OutboundOrder[],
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
        resolveId: resolveOutboundCapabilityRowId,
        notAllowedMessage,
        onRun,
        onSuccess: reload,
        message: messageApi,
        t,
      });
    const submitRows = rows.filter((row) => allowed(row, 'submit'));
    const pendingRows = rows.filter((row) => allowed(row, 'withdraw_submit'));
    const approveRows = rows.filter((row) => allowed(row, 'approve'));
    const revokeRows = rows.filter((row) => allowed(row, 'revoke_approval'));
    const canSubmit = outboundPerms.canAction?.('submit') ?? false;
    const canApprove = outboundPerms.canAction?.('approve') ?? false;
    const canRevoke = outboundPerms.canAction?.('revoke') ?? false;
    const hasSelection = rows.length > 0;
    const submitItems: UniBatchMenuItem[] = [
      {
        key: 'submit-review',
        label: t('app.kuaizhizao.warehouseOutbound.toolbar.submitReview'),
        disabled: hasSelection && !(canSubmit && submitRows.length > 0),
        onClick: (keys) =>
          run(
            keys,
            submitRows,
            'submit',
            canSubmit,
            (id) => warehouseApi.productionPicking.submitForReview(id),
            t('app.kuaizhizao.warehouseOutbound.picking.toolbar.submitReviewNotAllowed'),
          ),
      },
    ];
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('components.uniAction.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: (keys) => runOutboundToolbarAudit('approve', keys, approveRows, true),
      },
      {
        key: 'withdraw-review',
        label: t('app.kuaizhizao.warehouseOutbound.toolbar.withdrawReview'),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: (keys) =>
          run(
            keys,
            pendingRows,
            'withdraw_submit',
            canSubmit,
            (id) => warehouseApi.productionPicking.withdrawSubmit(id),
          ),
      },
      {
        key: 'revoke',
        label: t('app.kuaizhizao.warehouseOutbound.toolbar.revoke'),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: (keys) =>
          run(
            keys,
            revokeRows,
            'revoke_approval',
            canRevoke,
            (id) => warehouseApi.productionPicking.revokeApproval(id),
          ),
      },
    ];
    return { submitItems, auditItems };
  }, [
    fixedOutboundType,
    invalidateMenuBadgeCounts,
    messageApi,
    outboundPerms,
    resolveOutboundCapabilityRowId,
    runOutboundToolbarAudit,
    selectedOutboundForBatch,
    t,
  ]);

  const outboundToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(() => {
    const menus =
      fixedOutboundType === 'sales_delivery'
        ? salesDeliveryToolbarAuditMenus
        : fixedOutboundType === 'purchase_return'
          ? purchaseReturnToolbarAuditMenus
          : fixedOutboundType === 'production_picking'
            ? productionPickingToolbarAuditMenus
            : { submitItems: [] as UniBatchMenuItem[], auditItems: [] as UniBatchMenuItem[] };
    if (menus.submitItems.length === 0 && menus.auditItems.length === 0) return [];
    return [
      ...menus.submitItems,
      { key: 'outbound-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...menus.auditItems,
    ];
  }, [
    fixedOutboundType,
    productionPickingToolbarAuditMenus.auditItems,
    productionPickingToolbarAuditMenus.submitItems,
    purchaseReturnToolbarAuditMenus.auditItems,
    purchaseReturnToolbarAuditMenus.submitItems,
    salesDeliveryToolbarAuditMenus.auditItems,
    salesDeliveryToolbarAuditMenus.submitItems,
  ]);

  /** 出入库统一：操作列只留详情、编辑（及装箱绑定）；确认/撤回进功能区 */
  const hideRowExecutionActions = true;

  const reloadOutboundListAfterCapability = useCallback(() => {
    setSelectedRowKeys([]);
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
  }, [invalidateMenuBadgeCounts]);

  const outboundToolbarConfirmLabel = useMemo(() => {
    const type =
      fixedOutboundType ??
      (selectedOutboundForBatch.length === 1
        ? selectedOutboundForBatch[0]?.outbound_type
        : undefined);
    if (type === 'production_picking') {
      return t('app.kuaizhizao.warehouseOutbound.action.confirmPicking');
    }
    if (type === 'purchase_return') {
      return t('app.kuaizhizao.purchaseReturn.confirmReturn');
    }
    if (type === 'material_borrow') {
      return t('app.kuaizhizao.materialBorrow.action.confirmBorrow');
    }
    return t('app.kuaizhizao.warehouseOutbound.action.confirmOutbound');
  }, [fixedOutboundType, selectedOutboundForBatch, t]);

  const outboundToolbarWithdrawLabel = useMemo(() => {
    const type =
      fixedOutboundType ??
      (selectedOutboundForBatch.length === 1
        ? selectedOutboundForBatch[0]?.outbound_type
        : undefined);
    if (type === 'production_picking') {
      return t('app.kuaizhizao.warehouseOutbound.action.withdrawPicking');
    }
    if (type === 'purchase_return') {
      return t('app.kuaizhizao.purchaseReturn.withdrawReturn');
    }
    if (type === 'material_borrow') {
      return t('app.kuaizhizao.materialBorrow.action.withdrawBorrow');
    }
    return t('app.kuaizhizao.warehouseOutbound.action.withdrawOutbound');
  }, [fixedOutboundType, selectedOutboundForBatch, t]);

  const outboundToolbarConfirmPerm = outboundPerms.canAction?.('execute') ?? false;
  const outboundToolbarWithdrawPerm = outboundPerms.canAction?.('revoke') ?? false;

  const outboundToolbarConfirmDisabledTitle = useMemo(() => {
    if (!outboundToolbarConfirmPerm) {
      return t('app.kuaizhizao.warehouseOutbound.msg.noConfirmExecutePermission');
    }
    if (selectedOutboundForBatch.length === 0) return undefined;
    const blocked = selectedOutboundForBatch.find(
      (row) => pickCapability(row, 'confirm')?.allowed !== true,
    );
    if (!blocked) return undefined;
    return (
      outboundConfirmCapabilityReasonMessage(blocked, t) ||
      t('app.kuaizhizao.warehouseOutbound.msg.noneConfirmable')
    );
  }, [outboundToolbarConfirmPerm, selectedOutboundForBatch, t]);

  const outboundToolbarWithdrawDisabledTitle = useMemo(() => {
    if (!outboundToolbarWithdrawPerm) return undefined;
    if (selectedOutboundForBatch.length === 0) return undefined;
    const blocked = selectedOutboundForBatch.find(
      (row) => pickCapability(row, 'withdraw')?.allowed !== true,
    );
    if (!blocked) return undefined;
    return (
      outboundWithdrawCapabilityReasonMessage(blocked, t) ||
      t('app.kuaizhizao.warehouseOutbound.msg.withdrawFailed')
    );
  }, [outboundToolbarWithdrawPerm, selectedOutboundForBatch, t]);

  const showSalesDeliveryPush = useMemo(() => {
    if (hubScopedOutboundTypes?.length) {
      return hubScopedOutboundTypes.includes('sales_delivery');
    }
    return true;
  }, [hubScopedOutboundTypes]);

  const pushToDeliveryNoticeAction = useMemo(
    () => resolveKuaizhizaoDocumentAction(t, 'delivery_note.pull_from_sales_delivery'),
    [t],
  );

  const selectedSalesDeliveryForPush = useMemo(() => {
    if (!showSalesDeliveryPush || selectedOutboundForBatch.length !== 1) return null;
    const row = selectedOutboundForBatch[0];
    if (!row || row.outbound_type !== 'sales_delivery' || row.id == null) return null;
    return row;
  }, [selectedOutboundForBatch, showSalesDeliveryPush]);

  const selectedSalesDeliveryIdsForDocumentPush = useMemo(
    () =>
      selectedOutboundForBatch
        .filter((row) => row.outbound_type === 'sales_delivery' && Number(row.id) > 0)
        .map((row) => Number(row.id)),
    [selectedOutboundForBatch],
  );

  const selectedProductionPickingIdsForDocumentPush = useMemo(
    () =>
      selectedOutboundForBatch
        .filter((row) => row.outbound_type === 'production_picking' && Number(row.id) > 0)
        .map((row) => Number(row.id)),
    [selectedOutboundForBatch],
  );

  const outboundDocumentPushMode = useMemo(() => {
    if (fixedOutboundType === 'production_picking') return 'production_picking';
    if (fixedOutboundType === 'sales_delivery') return 'sales_delivery';
    if (outboundTypeFilter === 'production_picking') return 'production_picking';
    if (outboundTypeFilter === 'sales_delivery') return 'sales_delivery';
    const types = new Set(
      selectedOutboundForBatch.map((row) => row.outbound_type).filter(Boolean),
    );
    if (types.size === 1) {
      const only = [...types][0];
      if (only === 'production_picking' || only === 'sales_delivery') return only;
    }
    return 'sales_delivery';
  }, [fixedOutboundType, outboundTypeFilter, selectedOutboundForBatch]);

  const getOutboundReconcileDocumentIds = useCallback(() => {
    if (outboundDocumentPushMode === 'production_picking') {
      if (selectedProductionPickingIdsForDocumentPush.length) {
        return selectedProductionPickingIdsForDocumentPush;
      }
      return [...listRowsRef.current.values()]
        .filter((row) => row.outbound_type === 'production_picking' && Number(row.id) > 0)
        .map((row) => Number(row.id));
    }
    if (selectedSalesDeliveryIdsForDocumentPush.length) {
      return selectedSalesDeliveryIdsForDocumentPush;
    }
    return [...listRowsRef.current.values()]
      .filter((row) => row.outbound_type === 'sales_delivery' && Number(row.id) > 0)
      .map((row) => Number(row.id));
  }, [
    outboundDocumentPushMode,
    selectedProductionPickingIdsForDocumentPush,
    selectedSalesDeliveryIdsForDocumentPush,
  ]);

  const handlePushToDeliveryNotice = useCallback(
    async (record: OutboundOrder) => {
      const salesDeliveryId = Number(record.id);
      if (!Number.isFinite(salesDeliveryId) || salesDeliveryId <= 0) return;
      try {
        const linesRes = await deliveryNoticeApi.listSalesDeliveryPullLines({
          skip: 0,
          limit: 100,
          sales_delivery_id: salesDeliveryId,
          pullable_only: true,
        });
        const selectedIds = (linesRes?.data ?? [])
          .filter((row) => Number(row.remaining_quantity ?? 0) > 0)
          .map((row) => Number(row.id))
          .filter((id) => Number.isFinite(id) && id > 0);
        if (!selectedIds.length) {
          const reason = salesDeliveryCapabilityReasonMessage(
            record.capabilities?.push_delivery_notice?.reason,
            t,
          );
          messageApi.warning(
            reason ||
              t('app.kuaizhizao.salesDelivery.capability.sales_delivery.push_delivery_notice.no_lines'),
          );
          return;
        }
        const res = await deliveryNoticeApi.pullFromSalesDeliveryItems(selectedIds);
        messageApi.success(
          res.message ||
            t('app.kuaizhizao.shipmentNotice.createFromSourceSuccess', {
              source: pushToDeliveryNoticeAction.sourceLabel,
              target: pushToDeliveryNoticeAction.targetLabel,
            }),
        );
        invalidateMenuBadgeCounts();
        setSelectedRowKeys([]);
        actionRef.current?.reload();
      } catch (error: unknown) {
        messageApi.error(
          getApiErrorMessage(
            error,
            t('app.kuaizhizao.shipmentNotice.createFromSourceFailed', {
              source: pushToDeliveryNoticeAction.sourceLabel,
              target: pushToDeliveryNoticeAction.targetLabel,
            }),
          ),
        );
      }
    },
    [invalidateMenuBadgeCounts, messageApi, pushToDeliveryNoticeAction, t],
  );

  const canPushDeliveryNoticeToolbar = useMemo(() => {
    if (!selectedSalesDeliveryForPush || !deliveryNoticePerms.canCreate) return false;
    return selectedSalesDeliveryForPush.capabilities?.push_delivery_notice?.allowed === true;
  }, [deliveryNoticePerms.canCreate, selectedSalesDeliveryForPush]);

  const toolbarPushMenuItems = useMemo(
    () =>
      buildUniPushMenuItems([
        {
          key: 'push-delivery-notice',
          label: pushToDeliveryNoticeAction.label,
          disabled: !canPushDeliveryNoticeToolbar,
          title:
            selectedSalesDeliveryForPush && !canPushDeliveryNoticeToolbar
              ? !deliveryNoticePerms.canCreate
                ? t('app.kuaizhizao.warehouseOutbound.push.deliveryNoticeNoPermission')
                : salesDeliveryCapabilityReasonMessage(
                    selectedSalesDeliveryForPush.capabilities?.push_delivery_notice?.reason,
                    t,
                  )
              : undefined,
          onClick: () => {
            if (selectedSalesDeliveryForPush && canPushDeliveryNoticeToolbar) {
              void handlePushToDeliveryNotice(selectedSalesDeliveryForPush);
            }
          },
          targetDocumentType: 'delivery_notice',
        },
      ]),
    [
      canPushDeliveryNoticeToolbar,
      deliveryNoticePerms.canCreate,
      handlePushToDeliveryNotice,
      pushToDeliveryNoticeAction.label,
      selectedSalesDeliveryForPush,
      t,
    ],
  );

  const salesDeliveryToolbarPushDisabledReason = useMemo(() => {
    const base = buildUniPushToolbarDisabledReason(t, {
      selectedCount: selectedRowKeys.length,
      hasSelectedRecord: !!selectedSalesDeliveryForPush,
      extraReason:
        selectedRowKeys.length === 1 &&
        selectedOutboundForBatch[0] &&
        selectedOutboundForBatch[0].outbound_type !== 'sales_delivery'
          ? t('app.kuaizhizao.warehouseOutbound.push.salesDeliveryOnly')
          : undefined,
    });
    if (base) return base;
    if (!deliveryNoticePerms.canCreate) {
      return t('app.kuaizhizao.warehouseOutbound.push.deliveryNoticeNoPermission');
    }
    if (
      selectedSalesDeliveryForPush &&
      selectedSalesDeliveryForPush.capabilities?.push_delivery_notice?.allowed !== true
    ) {
      return (
        salesDeliveryCapabilityReasonMessage(
          selectedSalesDeliveryForPush.capabilities?.push_delivery_notice?.reason,
          t,
        ) || t('app.kuaizhizao.warehouseOutbound.push.noActions')
      );
    }
    return undefined;
  }, [
    deliveryNoticePerms.canCreate,
    selectedOutboundForBatch,
    selectedRowKeys.length,
    selectedSalesDeliveryForPush,
    t,
  ]);

  const canToolbarPrint = useMemo(() => {
    if (!outboundPerms.canPrint || selectedRowKeys.length !== 1) return false;
    const row = selectedOutboundForBatch[0];
    if (row) return isOutboundPrintable(row);
    // listRowsRef 偶发未命中时，仍按复合 rowKey 判断类型是否可打印
    const parsed = parseOutboundRowKey(selectedRowKeys[0]);
    return !!parsed && !!outboundTypeToPrintDocumentType(parsed.type as OutboundOrder['outbound_type']);
  }, [
    outboundPerms.canPrint,
    selectedRowKeys,
    selectedOutboundForBatch,
    isOutboundPrintable,
    parseOutboundRowKey,
  ]);

  const executeDelete = async (record: OutboundOrder) => {
    try {
          await deleteOutboundDocument(record);
          messageApi.success(t('common.deleteSuccess'));
          invalidateMenuBadgeCounts();
    actionRef.current?.reload();
          if (currentOrder?.id === record.id && currentOrder?.outbound_type === record.outbound_type) {
            setDetailDrawerVisible(false);
            setCurrentOrder(null);
          }
        } catch (e: unknown) {
          const err = e as { message?: string; response?: { data?: { detail?: string } } };
          messageApi.error(err?.message || err?.response?.data?.detail || t('common.deleteFailed'));
        }
  };

  const handleDelete = (record: OutboundOrder) => {
    const code = outboundDocumentCode(record);
    getAntdModal().confirm({
      title: t('app.kuaizhizao.warehouseOutbound.msg.deleteConfirmOne'),
      content: t('app.kuaizhizao.warehouseOutbound.msg.withdrawConfirm', { code }),
      okType: 'danger',
      onOk: () => executeDelete(record),
    });
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    await runDocumentBatchDelete({
      keys,
      resolveRecord: (key) => resolveOutboundRowByKey(key) ?? null,
      isDeletable: isOutboundDeletable,
      deleteRecord: deleteOutboundDocument,
      message: messageApi,
      t,
      noneDeletableMessage: t('app.kuaizhizao.warehouseCommon.batchDeleteNoneDeletable'),
      successMessage: (count) =>
        t('app.kuaizhizao.warehouseCommon.deleteSuccess', { count }),
      allFailedMessage: () => t('app.kuaizhizao.warehouseCommon.batchDeleteFailed'),
      onAnySuccess: () => {
        invalidateMenuBadgeCounts();
        actionRef.current?.reload();
      },
    });
  };

  const handleConfirm = async (record: OutboundOrder) => {
    if (record.outbound_type === 'outsource_issue') return;
    if (!isOutboundConfirmable(record)) {
      messageApi.warning(
        outboundConfirmCapabilityReasonMessage(record, t) ||
          t('app.kuaizhizao.warehouseOutbound.msg.noneConfirmable'),
      );
      return;
    }
    if (record.outbound_type === 'sales_delivery') {
      try {
        await openOutboundConfirmFlow(record);
      } catch (error) {
        if (!isSalesDeliveryOqcReviewDismissed(error)) {
          /* toast already handled */
        }
      }
      return;
    }
    getAntdModal().confirm({
      title:
        record.outbound_type === 'purchase_return'
          ? t('app.kuaizhizao.purchaseReturn.confirmTitle')
          : t('app.kuaizhizao.warehouseOutbound.action.confirmAndPost'),
      content:
        record.outbound_type === 'purchase_return'
          ? t('app.kuaizhizao.purchaseReturn.confirmContent', {
              code: outboundDocumentCode(record),
            })
          : t('app.kuaizhizao.warehouseOutbound.confirm.hintMultiBatch'),
      onOk: () => executeStoredOutboundConfirm(record),
    });
  };

  /**
   * 表格列定义
   */
  const resolveOutboundStackedPrimary = (record: OutboundOrder): {
    primary: string;
    primaryContent?: React.ReactNode;
  } => {
    const fallback = t('app.kuaizhizao.warehouseOutbound.fallbackDoc');
    if (record.outbound_type === 'purchase_return' && record.supplier_name) {
      const value = String(record.supplier_name);
      return {
        primary: value,
        primaryContent: (
          <PartyNameDisplay
            resource={KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE}
            fieldName="supplier_name"
            value={value}
          />
        ),
      };
    }
    if (record.outbound_type === 'sales_delivery' && record.customer_name) {
      const value = String(record.customer_name);
      return {
        primary: value,
        primaryContent: (
          <PartyNameDisplay
            resource={KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE}
            fieldName="customer_name"
            value={value}
          />
        ),
      };
    }
    if (record.work_order_code) {
      return { primary: String(record.work_order_code) };
    }
    if (record.customer_name) {
      const value = String(record.customer_name);
      return {
        primary: value,
        primaryContent: (
          <PartyNameDisplay
            resource={KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE}
            fieldName="customer_name"
            value={value}
          />
        ),
      };
    }
    return { primary: fallback };
  };

  const resolveOutboundDetailLineColumns = useCallback(
    (outboundType: OutboundOrder['outbound_type']) =>
      buildOutboundHubDetailLineColumns({
        t,
        outboundType,
        trackingFlags,
        showAmount,
      }),
    [showAmount, t, trackingFlags],
  );

  const columns: ProColumns<OutboundOrder>[] = useMemo(
    () => alignProColumns<OutboundOrder>([
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.subjectDocNo'),
      key: 'subject_doc',
      dataIndex: ['delivery_code', 'picking_code'],
      width: 200,
      minWidth: 200,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: false,
      fixed: 'left',
      hideInSearch: true,
      render: (_, record) => {
        const stacked = resolveOutboundStackedPrimary(record);
        return (
          <UniTableStackedPrimaryCell
            primary={stacked.primary}
            primaryContent={stacked.primaryContent}
            secondary={String(record.delivery_code || record.picking_code || '')}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.subjectDocNo'),
      dataIndex: 'keyword',
      hideInTable: true,
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.outboundCode'),
      dataIndex: 'delivery_code',
      hideInTable: true,
      sorter: true,
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.outboundType'),
      dataIndex: 'outbound_type',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      sorter: true,
      hideInSearch: true,
      valueEnum: outboundIssueTypeMarkerValueEnum(t),
      render: (_, record) => renderOutboundIssueTypeMarkerTag(t, record.outbound_type),
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      hideInTable: true,
      valueType: 'select',
      valueEnum: buildOutboundHubStatusValueEnum(t),
      initialValue: 'pending',
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.customer'),
      dataIndex: 'customer_name',
      hideInTable: true,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.sourceDocNo'),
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
          codeFields={OUTBOUND_SOURCE_DOC_CODE_FIELDS}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.common.colLineMaterials'),
      ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
      render: (_, record) => renderDocumentLineMaterialsPreview(record.items, t),
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.field.documentDate'),
      dataIndex: 'delivery_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('common.updatedAt'),
      dataIndex: 'updated_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.totalQuantity'),
      dataIndex: 'total_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      render: (_, record) => renderWarehouseHeaderQuantity(record, t),
    },
    ...buildWarehouseTotalAmountListColumn<OutboundOrder>(
      t,
      showAmount,
      KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE,
    ).map((col) => ({
      ...col,
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
    })),
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.outboundProgress'),
      dataIndex: 'fulfillment_progress',
      ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
      hideInSearch: true,
      render: (_, record) => {
        let done = 0;
        let required = 0;
        if (record.outbound_type === 'production_picking') {
          required = Number(record.required_quantity_total ?? record.total_quantity ?? 0);
          done = Number(record.picked_quantity_total ?? 0);
        } else {
          required = Number(record.total_quantity ?? 0);
          const posted = OUTBOUND_POSTED_STATUSES.has(String(record.status || '').trim());
          done = posted ? required : 0;
          if (!(required > 0) && posted) {
            required = 1;
            done = 1;
          }
        }
        if (!(required > 0) && !(done > 0)) return '-';
        const percent = ratioToPushProgressPercent(done, required);
        return (
          <DocumentPushProgressBar
            percent={percent}
            tooltip={t('app.kuaizhizao.warehouseOutbound.col.outboundProgressTip', {
              done: formatQuantity(done),
              required: formatQuantity(required),
              percent,
            })}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.warehouse'),
      dataIndex: 'warehouse_name',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      render: (_, r) =>
        r.warehouse_name != null && r.warehouse_name !== '' ? String(r.warehouse_name) : '-',
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.field.documentDate'),
      key: 'delivery_date',
      dataIndex: 'delivery_date',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => {
        const raw = resolveOutboundHubDateRaw(record);
        return raw != null && String(raw).trim() !== ''
          ? formatBusinessDateOnly(String(raw))
          : '-';
      },
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.operatorPerson'),
      key: 'biz_time_operator',
      dataIndex: 'biz_time_operator',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => resolveOutboundHubOperator(record) || '-',
    },
    ...buildDocumentAuditColumns<Record<string, unknown>>(t),
    outboundAuditColumn,
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.lifecycle'),
      dataIndex: 'lifecycle_stage',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const lifecycle = getOutboundLifecycle(record as Record<string, unknown>, t);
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
    ...outboundHubCustomFieldColumns,
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      search: false,
      render: (_, record) => (
        <Space wrap>
          <Button {...rowActionKind('read')} onClick={() => void handleDetail(record)} />
          {isEditableHubOutboundRecord(record) && (
            <Button {...rowActionKind('update')} onClick={() => handleOutboundEdit(record)} />
          )}
          {record.outbound_type === 'sales_delivery' && record.id && packingBindingPerms.canRead && (
            <Button
              {...rowActionPackingBinding()}
              {...rowActionLabelKeep()}
              onClick={() =>
                navigate(
                  `/apps/kuaizhizao/production-execution/packing-binding?action=bind&source_type=sales_delivery&source_id=${record.id}`,
                )
              }
            >
              {t('app.kuaizhizao.packingBinding.title')}
            </Button>
          )}
          {record.outbound_type === 'production_picking' && showProductionPickingAuditActions ? (
            <UniWorkflowActions
              {...rowActionKind('skip')}
              key="pp-workflow"
              record={record}
              entityName={t('app.kuaizhizao.warehouseOutbound.picking.entityName')}
              entityType="production_picking"
              auditNodeKey="production_picking"
              unifiedAudit
              resourcePrefix={OUTBOUND_RESOURCE}
              statusField="status"
              reviewStatusField="review_status"
              draftStatuses={OUTBOUND_WORKFLOW_DRAFT_STATUSES}
              pendingStatuses={OUTBOUND_WORKFLOW_PENDING_STATUSES}
              approvedStatuses={OUTBOUND_WORKFLOW_APPROVED_STATUSES}
              rejectedStatuses={OUTBOUND_WORKFLOW_REJECTED_STATUSES}
              theme="link"
              size="small"
              onSuccess={() => {
                void handleProductionPickingAuditSuccess();
              }}
              confirmMessages={{
                submit: isManualAuditEnabled(record.audit)
                  ? t('app.kuaizhizao.warehouseOutbound.picking.submitConfirmAudit')
                  : t('app.kuaizhizao.warehouseOutbound.picking.submitConfirmAuto'),
              }}
            />
          ) : null}
          {!hideRowExecutionActions &&
          record.outbound_type === 'sales_delivery' &&
          salesDeliveryAuditEnabled ? (
            <UniWorkflowActions
              {...rowActionKind('skip')}
              key="sd-workflow"
              record={record}
              entityName={t('app.kuaizhizao.warehouseOutbound.delivery.entityName')}
              entityType="sales_delivery"
              auditNodeKey="sales_delivery"
              unifiedAudit
              resourcePrefix={OUTBOUND_RESOURCE}
              statusField="status"
              reviewStatusField="review_status"
              draftStatuses={SALES_DELIVERY_WORKFLOW_DRAFT_STATUSES}
              pendingStatuses={OUTBOUND_WORKFLOW_PENDING_STATUSES}
              approvedStatuses={OUTBOUND_WORKFLOW_APPROVED_STATUSES}
              rejectedStatuses={OUTBOUND_WORKFLOW_REJECTED_STATUSES}
              theme="link"
              size="small"
              onSuccess={() => {
                void handleSalesDeliveryAuditSuccess();
              }}
              confirmMessages={{
                submit: isManualAuditEnabled(record.audit)
                  ? t('app.kuaizhizao.warehouseOutbound.delivery.submitConfirmAudit')
                  : t('app.kuaizhizao.warehouseOutbound.delivery.submitConfirmAuto'),
              }}
            />
          ) : null}
          {!hideRowExecutionActions &&
            isOutboundConfirmable(record) &&
            record.outbound_type !== 'outsource_issue' && (
            <Tooltip
              title={getOutboundConfirmBlockedReason(record)}
              data-row-action-visible-when-disabled={true}
            >
              <Button
                {...rowActionKind('skip')}
                {...rowActionLabelKeep()}
                className="ant-btn-row-action ant-btn-row-action-success"
                icon={
                  record.outbound_type === 'production_picking' ? (
                    <CheckCircleOutlined />
                  ) : (
                    <PlayCircleOutlined />
                  )
                }
                type={record.outbound_type === 'production_picking' ? 'primary' : undefined}
                onClick={() => void handleConfirm(record)}
                disabled={!!getOutboundConfirmBlockedReason(record)}
              >
                {getOutboundConfirmLabel(record)}
              </Button>
            </Tooltip>
          )}
          {!hideRowExecutionActions &&
            isOutboundWithdrawable(record) &&
            record.outbound_type !== 'outsource_issue' && (
            <ActionConfirmPopconfirm title={t('app.kuaizhizao.warehouseOutbound.msg.withdrawTitle')} description={t('app.kuaizhizao.warehouseOutbound.msg.withdrawConfirm', { code: outboundDocumentCode(record) })} onConfirm={() => executeWithdraw(record)}>
              <Button {...rowActionKind('revoke')} {...rowActionLabelKeep()} onClick={(e) => e.stopPropagation()}>
              {getOutboundWithdrawLabel(record)}
            </Button>
            </ActionConfirmPopconfirm>
          )}
          {!hideRowExecutionActions &&
            isOutboundDeletable(record) &&
            (record.outbound_type === 'purchase_return'
              ? purchaseReturnPerms.canDelete
              : outboundPerms.canDelete) && (
            <ActionConfirmPopconfirm title={t('app.kuaizhizao.warehouseOutbound.msg.deleteConfirmOne')} description={t('app.kuaizhizao.warehouseOutbound.msg.withdrawConfirm', { code: outboundDocumentCode(record) || '-' })} okType="danger" onConfirm={() => executeDelete(record)}>
              <Button {...rowActionKind('delete')} onClick={(e) => e.stopPropagation()} />
            </ActionConfirmPopconfirm>
          )}
        </Space>
      ),
    },
  ], WAREHOUSE_DOC_LIST_FIELD_RANK),
    [
      t,
      executionConfig,
      handleDetail,
      handleOutboundEdit,
      isEditableHubOutboundRecord,
      handleConfirm,
      handleWithdraw,
      handleDelete,
      navigate,
      inboundPerms,
      outboundPerms,
      canUpdateOutboundDocument,
      getOutboundConfirmBlockedReason,
      getOutboundConfirmLabel,
      canRunOutboundConfirm,
      packingBindingPerms.canRead,
      currentUser,
      outboundHubCustomFieldColumns,
      outboundAuditColumn,
      showProductionPickingAuditActions,
      salesDeliveryAuditEnabled,
      handleProductionPickingAuditSuccess,
      handleSalesDeliveryAuditSuccess,
      hideRowExecutionActions,
      showAmount,
    ],
  );

  const outboundTraceDocument = useMemo(() => {
    if (!currentOrder?.id || !outboundDocTrackingType) return undefined;
    return {
      documentType: outboundDocTrackingType,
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
  }, [currentOrder, outboundDocTrackingType, navigate, t]);

  const outboundDetailSupplementary = useMemo(() => {
    if (!currentOrder) return undefined;
    const nodes: React.ReactNode[] = [];
    if (
      currentOrder.outbound_type === 'sales_delivery' &&
      hasCustomFieldsDetailContent(salesDeliveryListCustomFields, salesDeliveryDetailCustomFieldValues)
    ) {
      nodes.push(
        <CustomFieldsDetailSection
          key="sales-custom-fields"
          customFields={salesDeliveryListCustomFields}
          customFieldValues={salesDeliveryDetailCustomFieldValues}
        />,
      );
    }
    if (
      currentOrder.outbound_type === 'production_picking' &&
      hasCustomFieldsDetailContent(productionPickingListCustomFields, productionPickingDetailCustomFieldValues)
    ) {
      nodes.push(
        <CustomFieldsDetailSection
          key="picking-custom-fields"
          customFields={productionPickingListCustomFields}
          customFieldValues={productionPickingDetailCustomFieldValues}
        />,
      );
    }
    // 备注已展示在基本信息区，不再 supplementary 重复
    if (currentOrder.outbound_type === 'sales_delivery' && currentOrder.id) {
      nodes.push(
        <div key="oqc" style={{ marginTop: nodes.length > 0 ? 16 : undefined }}>
          <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
            {t('app.kuaizhizao.warehouseOutbound.section.oqc')}
          </Typography.Text>
          <LinkedOqcPanel
            salesDeliveryId={currentOrder.id}
            active={detailDrawerVisible}
            onNavigate={(path) => {
              setDetailDrawerVisible(false);
              setCurrentOrder(null);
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
    navigate,
    productionPickingDetailCustomFieldValues,
    productionPickingListCustomFields,
    salesDeliveryDetailCustomFieldValues,
    salesDeliveryListCustomFields,
    t,
  ]);

  return (
    <ListPageTemplate>
      <UniTable
        headerTitle={headerTitle ?? t('app.kuaizhizao.warehouseOutbound.title')}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.salesDelivery)}
        columnPersistenceId={
          columnPersistenceId ?? 'apps.kuaizhizao.pages.warehouse-management.outbound-width-v13'
        }
        actionRef={actionRef}
        formRef={searchFormRef}
        rowKey={outboundRowKey}
        columns={columns}
        showAdvancedSearch={true}
        beforeSearchButtons={outboundTypeSelect}
        pinnedTabsField={WAREHOUSE_DOC_PINNED_STATUS_FIELD}
        skipFuzzyPinyinClientFilter
        enableRowSelection={
          outboundPerms.canDelete ||
          outboundPerms.canPrint ||
          (showSalesDeliveryPush && deliveryNoticePerms.canCreate) ||
          toolbarSyncPush.pushEnabled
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
                    outboundDocumentPushMode === 'production_picking'
                      ? 'production_picking'
                      : 'sales_delivery'
                  }
                  historyTargetProfiles={
                    outboundDocumentPushMode === 'production_picking'
                      ? ['kingdee_im_otheroutbill']
                      : ['kingdee_im_saloutbill']
                  }
                  getReconcileDocumentIds={getOutboundReconcileDocumentIds}
                  size="middle"
                  renderPushPanel={({ active, close }) =>
                    outboundDocumentPushMode === 'production_picking' ? (
                      <ProductionPickingDocumentPushPanel
                        embedded
                        open={active}
                        onClose={close}
                        pickingIds={selectedProductionPickingIdsForDocumentPush}
                        onComplete={() => {
                          actionRef.current?.reload?.();
                          close();
                        }}
                      />
                    ) : (
                      <SalesDeliveryDocumentPushPanel
                        embedded
                        open={active}
                        onClose={close}
                        deliveryIds={selectedSalesDeliveryIdsForDocumentPush}
                        onComplete={() => {
                          actionRef.current?.reload?.();
                          close();
                        }}
                      />
                    )
                  }
                />
              )
            : undefined
        }
        showDeleteButton={outboundPerms.canDelete}
        deleteButtonText={t('common.delete')}
        rowSelectionGetCheckboxProps={(record) => ({
          disabled: !isOutboundDeletable(record) && !isOutboundPrintable(record),
        })}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={(count) =>
          t('app.kuaizhizao.warehouseCommon.batchDeleteConfirm', {
            count,
            noun:
              fixedOutboundType === 'purchase_return'
                ? t('app.kuaizhizao.purchaseReturn.entityName')
                : t('app.kuaizhizao.warehouseOutbound.title'),
          })
        }
        showExportButton
        onExport={async (type, keys, pageData) => {
          try {
            const loadAll = async () => {
              const typeFilter = outboundTypeFilterRef.current;
              const searchFormValues = searchFormRef.current?.getFieldsValue?.() ?? {};
              const listParams = resolveOutboundHubListParams(
                {
                  ...(searchFormValues as Record<string, unknown>),
                  outbound_type: typeFilter === 'all' ? undefined : typeFilter,
                  hub_scoped_outbound_types: hubScopedOutboundTypes?.length
                    ? [...hubScopedOutboundTypes]
                    : undefined,
                },
                undefined,
              );
              return fetchAllPaged(async (current, pageSize) => {
                const result = await fetchOutboundHubList(
                  { current, pageSize, ...listParams },
                  {
                    enrichProductionPickingRecordsWithCustomFields,
                    enrichSalesDeliveryRecordsWithCustomFields,
                  },
                  currentUser,
                );
                const filtered = filterOutboundHubRowsByDeepLink(result.data, outboundDeepLinkRef.current);
                return {
                  data: filtered,
                  total: outboundDeepLinkRef.current ? filtered.length : result.total,
                };
              });
            };
            const headers = await resolveWarehouseListExportHeaders(
              type,
              keys,
              pageData as OutboundOrder[] | undefined,
              listRowsRef.current,
              loadAll,
            );
            if (headers.length === 0) {
              messageApi.warning(t('common.exportNoData'));
              return;
            }
            const enriched = await enrichOutboundHubOrdersForExport(headers);
            let flatRows = flattenOutboundHubForExport(enriched);
            if (type === 'currentPage' && pageData?.length) {
              const first = pageData[0] as Record<string, unknown>;
              if (isWarehouseFlatExportRow(first)) {
                flatRows = pageData as Array<Record<string, unknown>>;
              }
            }
            if (type === 'selected' && keys?.length) {
              flatRows = filterWarehouseFlatRowsByExportKeys(flatRows, keys);
            }
            await exportWarehouseDocLinesXlsx(
              flatRows,
              `outbound-doc-lines-${todaySiteDateString()}.xlsx`,
              {
                t,
                sheetName: t('app.kuaizhizao.warehouseOutbound.title'),
                includeDocTypeColumn: true,
                direction: 'outbound',
              },
            );
            messageApi.success(t('common.exportSuccess', { count: flatRows.length }));
          } catch (error: unknown) {
            messageApi.error((error as { message?: string })?.message || t('common.exportFailed'));
          }
        }}
        request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
          try {
            const typeFilter = outboundTypeFilterRef.current;
            const listParams = resolveOutboundHubListParams(
              {
                ...(searchFormValues as Record<string, unknown>),
                outbound_type: typeFilter === 'all' ? undefined : typeFilter,
                hub_scoped_outbound_types: hubScopedOutboundTypes?.length
                  ? [...hubScopedOutboundTypes]
                  : undefined,
              },
              sort,
            );
            const skipEnrich = meta?.purpose === 'prefetch';
            const passthrough = async <T,>(rows: T[]) => rows;
            const result = await fetchOutboundHubList(
              {
                ...(params as Record<string, unknown>),
                ...listParams,
              },
              {
                enrichProductionPickingRecordsWithCustomFields: skipEnrich
                  ? passthrough
                  : enrichProductionPickingRecordsWithCustomFields,
                enrichSalesDeliveryRecordsWithCustomFields: skipEnrich
                  ? passthrough
                  : enrichSalesDeliveryRecordsWithCustomFields,
              },
              currentUser,
            );
            const filtered = filterOutboundHubRowsByDeepLink(result.data, outboundDeepLinkRef.current);
            if (!result.success) {
              messageApi.warning(t('app.kuaizhizao.warehouseOutbound.msg.loadListPartialFailed'));
            }
            return {
              ...result,
              data: filtered,
              total: outboundDeepLinkRef.current ? filtered.length : result.total,
            };
          } catch (error: unknown) {
            // apiRequest 对 5xx 已弹过「服务器内部错误」；此处只补列表失败提示，避免重复堆叠无意义文案
            const alreadyToasted =
              Boolean((error as { response?: { status?: number } })?.response?.status) &&
              Number((error as { response?: { status?: number } })?.response?.status) >= 500;
            if (!alreadyToasted) {
              messageApi.error(t('app.kuaizhizao.warehouseOutbound.msg.loadListFailed'));
            }
            return { data: [], success: false, total: 0 };
          }
        }}
        onTableDataChange={(rows) => {
          const next = new Map<string, OutboundOrder>();
          for (const row of rows) {
            next.set(outboundRowKey(row), row);
          }
          listRowsRef.current = next;
          setListRowsVersion((v) => v + 1);
        }}
        toolBarRender={() => {
          const items: React.ReactNode[] = [];
          if (enablePurchaseReturnOutboundPull && purchaseReturnPullMenuItems.length) {
            items.push(
              <UniPullLoadButton
                key="purchase-return-outbound-pull"
                compactKey="purchase-return-outbound-pull"
                label={pullLoadLabel}
                type="primary"
                variant="solid"
                menuItems={purchaseReturnPullMenuItems}
              />,
            );
            return items;
          }
          const pullMenuItems = buildKuaizhizaoPullCreateMenuItems(t, outboundPullMenuSpecs);
          const blankCreateEnabled =
            enableSalesDeliveryBlankCreate || enableProductionPickingBlankCreate;
          const createLabel = enableSalesDeliveryBlankCreate
            ? salesDeliveryCreateButtonLabel
            : productionPickingCreateButtonLabel;
          if (blankCreateEnabled && outboundPullMenuSpecs.length) {
            items.push(
              <UniPullCreateToolbar
                key={
                  enableSalesDeliveryBlankCreate
                    ? 'outbound-sales-delivery-blank-create'
                    : 'outbound-production-picking-blank-create'
                }
                compactKey={
                  enableSalesDeliveryBlankCreate
                    ? 'outbound-sales-delivery-blank-create'
                    : 'outbound-production-picking-blank-create'
                }
                createIcon={<PlusOutlined />}
                createLabel={createLabel}
                onCreate={handleCreate}
                menuItems={pullMenuItems}
              />,
            );
          } else if (blankCreateEnabled) {
            items.push(
              <Button
                key="outbound-blank-create-only"
                type="primary"
                icon={<PlusOutlined />}
                onClick={handleCreate}
              >
                {createLabel}
              </Button>,
            );
          } else if (outboundPullMenuSpecs.length) {
            items.push(
              <UniPullLoadButton
                key="pull"
                compactKey="outbound-pull-load"
                label={pullLoadLabel}
                type="primary"
                variant="solid"
                menuItems={pullMenuItems}
              />,
            );
          }
          if (showSalesDeliveryPush) {
            items.push(
              <UniPushToolbarButton
                key={`outbound-push-delivery-notice-${selectedSalesDeliveryForPush?.id ?? 'none'}`}
                menuItems={toolbarPushMenuItems}
                disabled={selectedRowKeys.length !== 1 || !selectedSalesDeliveryForPush}
                disabledReason={salesDeliveryToolbarPushDisabledReason}
                sourceDocument={
                  selectedSalesDeliveryForPush?.id
                    ? { type: 'sales_delivery', id: Number(selectedSalesDeliveryForPush.id) }
                    : null
                }
                pushTargets={{ 'push-delivery-notice': 'delivery_notice' }}
              />,
            );
          }
          if (fixedOutboundType === 'sales_delivery') {
            items.push(
              <UniBatchMenuButton
                key="sales-delivery-submit"
                selectedRowKeys={selectedRowKeys}
                menuItems={salesDeliveryToolbarAuditMenus.submitItems}
                buttonText={t('common.submit')}
              />,
              <UniBatchMenuButton
                key="sales-delivery-audit"
                selectedRowKeys={selectedRowKeys}
                menuItems={salesDeliveryToolbarAuditMenus.auditItems}
                buttonText={t('components.uniAction.audit')}
              />,
            );
          }
          if (fixedOutboundType === 'production_picking') {
            items.push(
              <UniBatchMenuButton
                key="production-picking-submit"
                selectedRowKeys={selectedRowKeys}
                menuItems={productionPickingToolbarAuditMenus.submitItems}
                buttonText={t('common.submit')}
              />,
              <UniBatchMenuButton
                key="production-picking-audit"
                selectedRowKeys={selectedRowKeys}
                menuItems={productionPickingToolbarAuditMenus.auditItems}
                buttonText={t('components.uniAction.audit')}
              />,
            );
          }
          return items;
        }}
        toolBarActionsAfterBatch={[
          ...(outboundToolbarBatchMenuItems.length > 0
            ? [
                <UniBatchMenuButton
                  key="outbound-batch-actions"
                  selectedRowKeys={selectedRowKeys}
                  menuItems={outboundToolbarBatchMenuItems}
                  buttonText={t('components.uniBatch.batchActions')}
                  appendAuditDetail={false}
                />,
              ]
            : []),
          <UniCapabilityExclusiveBatchButton
            key="outbound-hub-confirm-withdraw"
            selectedRowKeys={selectedRowKeys}
            selectedRecords={selectedOutboundForBatch}
            confirmSide={{
              capabilityKey: 'confirm',
              permAllowed: outboundToolbarConfirmPerm,
              resolveId: resolveOutboundCapabilityRowId,
              onRunSelected: async (eligibleIds) => {
                let success = 0;
                let failed = 0;
                let lastError: unknown = null;
                let dismissed = 0;
                const multi = eligibleIds.length > 1;
                for (const id of eligibleIds) {
                  const row = selectedOutboundForBatch.find((r) => Number(r.id) === id);
                  if (!row) {
                    failed += 1;
                    lastError = new Error(t('app.kuaizhizao.warehouseOutbound.msg.noneConfirmable'));
                    continue;
                  }
                  try {
                    await openOutboundConfirmFlow(row, { silentSuccess: multi });
                    success += 1;
                  } catch (error) {
                    if (isSalesDeliveryOqcReviewDismissed(error)) {
                      dismissed += 1;
                      continue;
                    }
                    failed += 1;
                    lastError = error;
                  }
                }
                if (success === 0 && failed === 0 && dismissed > 0) {
                  return;
                }
                if (multi) {
                  if (failed === 0 && success > 0) {
                    messageApi.success(
                      t('components.uniBatch.capability.success', { count: success }),
                    );
                  } else if (failed > 0) {
                    const reason = getApiErrorMessage(lastError, '');
                    messageApi.warning(
                      reason
                        ? t('components.uniBatch.capability.partialWithReason', {
                            success,
                            failed,
                            reason,
                          })
                        : t('components.uniBatch.capability.partial', { success, failed }),
                    );
                  }
                }
              },
              onSuccess: reloadOutboundListAfterCapability,
              requireConfirm: true,
              notAllowedMessage: outboundToolbarConfirmDisabledTitle,
              disabledTitle: outboundToolbarConfirmDisabledTitle,
              labels: {
                single: outboundToolbarConfirmLabel,
                batch: outboundToolbarConfirmLabel,
                singleConfirmTitle: outboundToolbarConfirmLabel,
              },
              icon: <CheckCircleOutlined />,
              size: 'medium',
              color: 'green',
              variant: 'solid',
            }}
            withdrawSide={{
              capabilityKey: 'withdraw',
              permAllowed: outboundToolbarWithdrawPerm,
              resolveId: resolveOutboundCapabilityRowId,
              onRun: async (id) => {
                const row = selectedOutboundForBatch.find((r) => Number(r.id) === id);
                if (!row) {
                  throw new Error(t('app.kuaizhizao.warehouseOutbound.msg.withdrawFailed'));
                }
                await withdrawOutboundDocument(row);
              },
              onSuccess: reloadOutboundListAfterCapability,
              requireConfirm: true,
              notAllowedMessage: outboundToolbarWithdrawDisabledTitle,
              disabledTitle: outboundToolbarWithdrawDisabledTitle,
              labels: {
                single: outboundToolbarWithdrawLabel,
                batch: outboundToolbarWithdrawLabel,
                singleConfirmTitle: outboundToolbarWithdrawLabel,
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
        showPrintButton={outboundPerms.canPrint}
        printButtonDisabled={!canToolbarPrint}
        printButtonText={t('components.uniAction.print')}
        onPrint={() => {
          const key = selectedRowKeys[0];
          const row =
            selectedOutboundForBatch[0] ??
            (key != null ? resolveOutboundRowByKey(key) : undefined);
          if (row) {
            handlePrint(row);
            return;
          }
          const parsed = key != null ? parseOutboundRowKey(key) : null;
          const docType = parsed
            ? outboundTypeToPrintDocumentType(parsed.type as OutboundOrder['outbound_type'])
            : null;
          if (parsed && docType) {
            openPrint({ documentType: docType, documentId: parsed.id });
            return;
          }
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.msg.printNotSupported'));
        }}
      />

      <OutboundQuickPullModals ref={quickPullRef} onSuccess={handleQuickPullSuccess} />

      <Suspense fallback={null}>
        <LazyOutboundDetailDrawer
          open={detailDrawerVisible}
          zIndex={outboundDetailDrawerZIndex}
          order={currentOrder}
          loading={detailLoading}
          error={detailError}
          onRetry={() => {
            const record = detailRetryRecordRef.current;
            if (record) void handleDetail(record);
          }}
          trackingRefreshKey={outboundTrackingRefreshKey}
          onClose={() => {
            setDetailDrawerVisible(false);
            setCurrentOrder(null);
            setDetailError(null);
            resetSalesDeliveryDetailFieldValues();
            resetProductionPickingDetailFieldValues();
          }}
          extra={
            currentOrder ? (
              <Space>
                {isEditableHubOutboundRecord(currentOrder)
                  ? prepareRowActionButton('update', {
                      onClick: () => {
                        const order = currentOrder;
                        setDetailDrawerVisible(false);
                        handleOutboundEdit(order);
                      },
                    })
                  : null}
                {currentOrder.outbound_type === 'production_picking' && showProductionPickingAuditActions ? (
                  <UniWorkflowActions
                    record={currentOrder}
                    entityName={t('app.kuaizhizao.warehouseOutbound.picking.entityName')}
                    entityType="production_picking"
                    auditNodeKey="production_picking"
                    unifiedAudit
                    resourcePrefix={OUTBOUND_RESOURCE}
                    statusField="status"
                    reviewStatusField="review_status"
                    draftStatuses={OUTBOUND_WORKFLOW_DRAFT_STATUSES}
                    pendingStatuses={OUTBOUND_WORKFLOW_PENDING_STATUSES}
                    approvedStatuses={OUTBOUND_WORKFLOW_APPROVED_STATUSES}
                    rejectedStatuses={OUTBOUND_WORKFLOW_REJECTED_STATUSES}
                    onSuccess={() => {
                      void handleProductionPickingAuditSuccess();
                    }}
                    confirmMessages={{
                      submit: isManualAuditEnabled(currentOrder.audit)
                        ? t('app.kuaizhizao.warehouseOutbound.picking.submitConfirmAudit')
                        : t('app.kuaizhizao.warehouseOutbound.picking.submitConfirmAuto'),
                    }}
                  />
                ) : null}
                {currentOrder.outbound_type === 'sales_delivery' && salesDeliveryAuditEnabled ? (
                  <UniWorkflowActions
                    record={currentOrder}
                    entityName={t('app.kuaizhizao.warehouseOutbound.delivery.entityName')}
                    entityType="sales_delivery"
                    auditNodeKey="sales_delivery"
                    unifiedAudit
                    resourcePrefix={OUTBOUND_RESOURCE}
                    statusField="status"
                    reviewStatusField="review_status"
                    draftStatuses={SALES_DELIVERY_WORKFLOW_DRAFT_STATUSES}
                    pendingStatuses={OUTBOUND_WORKFLOW_PENDING_STATUSES}
                    approvedStatuses={OUTBOUND_WORKFLOW_APPROVED_STATUSES}
                    rejectedStatuses={OUTBOUND_WORKFLOW_REJECTED_STATUSES}
                    onSuccess={() => {
                      void handleSalesDeliveryAuditSuccess();
                    }}
                    confirmMessages={{
                      submit: isManualAuditEnabled(currentOrder.audit)
                        ? t('app.kuaizhizao.warehouseOutbound.delivery.submitConfirmAudit')
                        : t('app.kuaizhizao.warehouseOutbound.delivery.submitConfirmAuto'),
                    }}
                  />
                ) : null}
                {currentOrder.outbound_type === 'purchase_return' && purchaseReturnAuditEnabled ? (
                  <UniWorkflowActions
                    record={currentOrder}
                    entityName={t('app.kuaizhizao.purchaseReturn.entityName')}
                    entityType="purchase_return"
                    auditNodeKey="purchase_return"
                    unifiedAudit
                    resourcePrefix={PURCHASE_RETURN_RESOURCE}
                    statusField="status"
                    reviewStatusField="review_status"
                    draftStatuses={PURCHASE_RETURN_WORKFLOW_DRAFT_STATUSES}
                    pendingStatuses={OUTBOUND_WORKFLOW_PENDING_STATUSES}
                    approvedStatuses={OUTBOUND_WORKFLOW_APPROVED_STATUSES}
                    rejectedStatuses={OUTBOUND_WORKFLOW_REJECTED_STATUSES}
                    onSuccess={() => {
                      void handlePurchaseReturnAuditSuccess();
                    }}
                    confirmMessages={{
                      submit: isManualAuditEnabled(currentOrder.audit)
                        ? t('app.kuaizhizao.purchaseReturn.submitConfirmAudit')
                        : t('app.kuaizhizao.purchaseReturn.submitConfirmAuto'),
                    }}
                  />
                ) : null}
                {isOutboundConfirmable(currentOrder) && currentOrder.outbound_type !== 'outsource_issue' && (
                  <Tooltip title={getOutboundConfirmBlockedReason(currentOrder)}>
                    <Button
                      type="primary"
                      icon={<CheckCircleOutlined />}
                      onClick={() => void handleConfirm(currentOrder)}
                      disabled={!!getOutboundConfirmBlockedReason(currentOrder)}
                    >
                      {getOutboundConfirmLabel(currentOrder)}
                    </Button>
                  </Tooltip>
                )}
                {isOutboundWithdrawable(currentOrder) && currentOrder.outbound_type !== 'outsource_issue' && (
                  <Button danger icon={<RollbackOutlined />} onClick={() => handleWithdraw(currentOrder)}>
                    {getOutboundWithdrawLabel(currentOrder)}
                  </Button>
                )}
              </Space>
            ) : null
          }
          traceDocument={outboundTraceDocument}
          supplementary={outboundDetailSupplementary}
          linesTitle={t('app.kuaizhizao.warehouseOutbound.section.outboundDetails')}
          lines={
            currentOrder?.items && currentOrder.items.length > 0 ? (
              <>
                <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
                <Table
                  className="warehouse-detail-table"
                  size="small"
                  rowKey={(record, idx) => {
                    const r = record as OutboundOrderItem;
                    return r.id != null ? String(r.id) : `row-${idx ?? 0}`;
                  }}
                  pagination={false}
                  columns={resolveOutboundDetailLineColumns(currentOrder.outbound_type)}
                  dataSource={currentOrder.items}
                />
              </>
            ) : undefined
          }
        />
      </Suspense>

      <OutboundHubEditModal
        open={editModalRecord != null}
        record={editModalRecord}
        onClose={handleEditModalClose}
        onSuccess={handleEditModalSuccess}
      />
      <SalesDeliveryOqcReviewModal
        open={oqcReviewOpen}
        loading={oqcReviewLoading}
        salesDeliveryId={oqcReviewSalesDeliveryId}
        ensure={oqcReviewEnsure}
        t={t}
        navigate={navigate}
        onCancel={handleOqcReviewCancel}
        onContinue={() => {
          void handleOqcReviewContinue();
        }}
      />
      {outboundToolbarAuditModal}
      {PrintModal}
    </ListPageTemplate>
  );
};

export default OutboundPage;
