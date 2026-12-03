/**
 * 销售退货单管理页面
 *
 * 提供销售退货单的创建、查看和管理功能
 *
 * @author RiverEdge Team
 * @date 2026-01-17
 */

import React, { useRef, useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import type { TFunction } from 'i18next';
import { rowActionKind, rowActionCreateRefund } from '../../../../../components/uni-action';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDocumentHighlightDeepLink } from '../../../../../hooks/useDocumentHighlightDeepLink';
import {
  receiptRefundService,
  RECEIPT_REFUND_RESOURCE,
} from '../../../services/finance/receipt-refund';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { LinkedDocumentCode } from '../../../../../components/linked-document-code';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import {
  salesReturnBatchConfirmAllowed,
  salesReturnBatchWithdrawAllowed,
  salesReturnCapabilityReasonMessage,
} from '../../../../../hooks/useDocumentCapabilities';
import { useTranslation } from 'react-i18next';
import { ActionType, ProColumns, ProDescriptionsItemProps, ProForm, ProFormText, ProFormDatePicker, ProFormTextArea, ProFormDigit, ProFormSelect, ProFormInstance } from '@ant-design/pro-components';
import { App, Button, Space, Table, Row, Col, Form as AntForm, InputNumber, Input, Select, Dropdown, Typography, Spin, Empty, List, Descriptions } from 'antd';
import { ArrowLeftOutlined, EyeOutlined, CheckCircleOutlined, PlusOutlined, AppstoreAddOutlined, ImportOutlined, MoreOutlined, CopyOutlined, EditOutlined, PrinterOutlined } from '@ant-design/icons';
import { theme as AntdTheme } from 'antd';
import { UniTable, readPersistedUniTableViewType, type UniTableRequestMeta} from '../../../../../components/uni-table';
import {
  UniTableStackedPrimaryCell,
  MaterialStackedCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import {
  UniCapabilityBatchButton,
  UniBatchMenuButton,
  pickCapability,
  runCapabilityBatchLoop,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniPullQueryModal,
  isPullableScope,
  renderPullCapabilityTag,
  renderPullQueryDocStatus,
  useUniPullQuery,
  buildPullQueryMaterialIdentityColumn,
  buildPullQueryPartnerDocumentColumn,
} from '../../../../../components/uni-pull-query';
import {
  ListPageTemplate,
  DetailDrawerTemplate,
  DRAWER_CONFIG,
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  DetailDrawerSection,
  useDetailDrawerDescriptionItems,
} from '../../../../../components/layout-templates';
import { SALES_FORM_ROW_GUTTER, salesFormEqualColSpans } from '../shared/salesFormLayout';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
const LazyUniImport = lazy(() =>
  import('../../../../../components/uni-import').then((m) => ({ default: m.UniImport })),
);
import { UniTableDetail } from '../../../../../components/uni-table-detail';
import {
  DOCUMENT_DETAIL_COL_WIDTH,
  DOCUMENT_DETAIL_CONTROL_SIZE,
  DOCUMENT_DETAIL_NUM_COL,
  DOCUMENT_DETAIL_TABLE_PROPS,
  DOCUMENT_DETAIL_TEXT_COL,
  DocumentDetailTableStyles,
} from '../../../components/document-detail-table/documentDetailTable';
import { getDictionaryOptions } from '../../../../master-data/services/supply-chain';
import { initializeSystemDictionaries } from '../../../../../services/dataDictionary';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { ProductScopeColumnTitle } from '../shared/ProductScopeColumnTitle';
import type { Material } from '../../../../master-data/types/material';
import {
  collectImportMaterialCodes,
  resolveMaterialsByCodesForImport,
} from '../../../../master-data/utils/materialImportResolve';
import { warehouseApi } from '../../../services/production';
import type { SalesReturn, SalesReturnItem, SalesReturnListParams } from '../../../services/sales-return';
import {
  approveSalesReturn,
  commitSalesReturn,
  revokeSalesReturn,
  submitSalesReturnForReview,
  withdrawSalesReturnSubmit,
} from '../../../services/sales-return';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import {
  KUAIZHIZAO_DOC_HOST,
  loadCustomerFormReferenceList,
  loadMaterialFormReferenceList,
} from '../../../../../utils/documentFormReferenceLoad';
import { useWarehouseLocationOptions } from '../../../hooks/useWarehouseLocationOptions';
import { UniWarehouseSelect } from '../../../../../components/uni-warehouse-select';
import {
  documentCurrencyTitleVars,
  resolveDocumentCurrencyInputPrefix,
} from '../../../utils/documentCurrencyDisplay';
import {
  resolveDocumentStackedPartyPrimary,
  renderDocumentAmountDisplay,
  renderDocumentPartyNameDisplay,
} from '../../../utils/documentFieldDisplay';
import dayjs from 'dayjs';
import { UniLifecycleStepper } from '../../../../../components/uni-lifecycle';
import { getSalesReturnLifecycle, buildSalesReturnLifecycleValueEnum, resolveSalesReturnListApiParams } from '../../../utils/salesReturnLifecycle';
import { createListAuditPhaseColumn } from '../shared/listAuditPhaseColumn';
import {
  buildDocumentDetailPartnerMaterialFormColumns,
  buildDocumentDetailSpecModelFormColumns,
  withMaterialLineFillMapping,
} from '../shared/materialLineFormDetail';
import { alignProColumns, alignDescriptionColumns, SALES_DOC_LIST_FIELD_RANK } from '../shared/documentFieldAlignment';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../shared/documentLineMaterialsPreview';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { isManualAuditEnabled } from '../../../../../utils/auditMode';
import { listSalesOrders } from '../../../services/sales-order';
import { LIST_LIFECYCLE_STAGE_FIELD } from '../../../../../utils/listLifecycleStage';
import { ListUniLifecycleCell } from '../shared/ListUniLifecycleCell';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { flattenDocumentDetailRows } from '../../shared/detailTableFlatRows';
import {
  DocumentTrackingTimelineBody,
  useDocumentTracking,
} from '../../../../../components/document-tracking-panel';
import { WarehouseTraceBriefPrimaryActions } from '../../warehouse-management/WarehouseTraceBriefFooter';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import {
  DocumentAttachmentsReadonly,
  documentAttachmentsFromRecord,
  hasDocumentAttachments,
} from '../../../components/DocumentAttachmentsReadonly';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { buildKuaizhizaoPullCreateMenuItems, resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { formatBusinessDateOnly, formatDateTime, formatQuantity, formatAmount } from '../../../../../utils/format';
import { useNumericPrecision } from '../../../../../hooks/useNumericPrecision';
import type { SalesReturnDeliveryPullLine, SalesReturnOrderPullLine } from '../../../services/warehouse-execution';
import {
  buildDocumentLineAuxQuantityDetailColumn,
  buildDocumentLineDualQuantityFormColumns,
  QuantityWithUnitDisplay,
} from '../../../../../components/quantity-with-unit';
import { pickDocumentLineDualQuantityFields } from '../../../../../utils/materialDualQuantity';
import { extractProTableSort } from '../../../../../utils/tableQueryKey';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { useImportDictionaryOptions } from '../../../../../hooks/useImportDictionaryOptions';
import { pickImportExampleValue } from '../../../../../utils/loadImportDictionaryValues';
import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import { warehouseApi as masterWarehouseApi } from '../../../../master-data/services/warehouse';
import { useImportMaterialUnitOptions } from '../../../../master-data/hooks/useImportMaterialUnitOptions';
import {
  buildDocumentReturnListImportTemplate,
  parseDocumentReturnListImport,
} from '../../shared/documentReturnListImport';
import {
  referenceDisplayToIdOptions,
  searchReferenceDisplay,
} from '../../../../../utils/referenceDisplay';
import { CustomerSelectDropdown } from '../../../../master-data/components/CustomerSelectDropdown';
import { getAntdModal } from '../../../../../utils/antdAppApis';
import {
  applySalesDocumentLineMaterialPricing,
  repriceUnlockedSalesDocumentLineIfNeeded,
} from '../../../../master-data/utils/resolve-partner-material-price';
import { normalizeFormListItems } from '../../../../../utils/formListItems';
import {
  isMaterialSerialEntryEnabled,
  useWarehouseTrackingFlags,
} from '../../warehouse-management/shared/warehouseTrackingFlags';
import {
  applyMaterialTrackingToFormRow,
  enrichInboundFormItemsTracking,
  loadConfirmPreviewMaterialMeta,
  readMaterialTrackingFromPicker,
} from '../../warehouse-management/inbound/inboundItemTracking';
import { buildDocumentDetailSerialNumberColumn } from '../../../components/documentDetailSerialNumberColumn';

function resolveSalesReturnSnapshotName(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (raw == null) return '';
  return String(raw).trim();
}

const SALES_RETURN_RESOURCE = 'kuaizhizao:sales-return';
const SALES_RETURN_LIST_PERSISTENCE_ID =
  'apps.kuaizhizao.pages.sales-management.sales-returns-width-v2';
const SALES_RETURN_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-returns';
const salesReturnEditPath = (id: number) => `${SALES_RETURN_LIST_PATH}/${id}/edit`;
const SALES_RETURN_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_sales_returns';
const SALES_RETURN_REFUNDED_STATUSES = new Set(['已退货', 'completed', '已完成', 'RETURNED']);

const isSalesReturnRefundEligible = (record: { status?: string; id?: number }) =>
  record.id != null && SALES_RETURN_REFUNDED_STATUSES.has(String(record.status || '').trim());

type SalesReturnItemRow = SalesReturnItem & {
  _rowKey: string;
  return_id: number;
  return_code?: string;
  customer_name?: string;
  sales_delivery_code?: string;
  sales_order_code?: string;
  warehouse_name?: string;
  return_time?: string;
  status?: string;
  review_status?: string;
  lifecycle?: Record<string, unknown>;
  capabilities?: SalesReturn['capabilities'];
  audit?: SalesReturn['audit'];
};

/** 与后端 review_status / status 对齐，供 UniWorkflowActions 识别 */
const SR_WORKFLOW_DRAFT_STATUSES = ['草稿', 'draft'];
const SR_WORKFLOW_PENDING_STATUSES = ['待审核', 'pending_review', 'pending_approval', 'PENDING'];
const SR_WORKFLOW_APPROVED_STATUSES = ['审核通过', '已通过', 'approved', 'APPROVED'];
const SR_WORKFLOW_REJECTED_STATUSES = ['审核驳回', '已驳回', 'rejected', 'REJECTED'];

function isSalesReturnRowSelectable(record: SalesReturn): boolean {
  if (record.capabilities?.delete?.allowed === true) return true;
  if (record.capabilities?.confirm?.allowed === true) return true;
  if (record.capabilities?.withdraw?.allowed === true) return true;
  const st = record.status ?? '';
  const rs = record.review_status ?? '';
  if (SR_WORKFLOW_DRAFT_STATUSES.includes(st)) return true;
  if (SR_WORKFLOW_PENDING_STATUSES.includes(st) || SR_WORKFLOW_PENDING_STATUSES.includes(rs)) {
    return true;
  }
  if (SR_WORKFLOW_REJECTED_STATUSES.includes(rs)) return true;
  return false;
}

interface SalesReturnDetail extends SalesReturn {
  items?: SalesReturnItem[];
}

type CustomerOutboundBatchOption = {
  batch_number?: string | null;
  sales_delivery_id: number;
  sales_delivery_code: string;
  sales_delivery_item_id: number;
  material_id: number;
  material_code?: string;
  material_name?: string;
  returnable_quantity: number;
};

/** 手工建退货：按客户+物料加载已出库可退批号 */
const SalesReturnOutboundBatchSelect: React.FC<{
  customerId?: number;
  materialId?: number;
  deliveryItemId?: number;
  value?: string;
  onChange?: (value: string | undefined) => void;
  onPick?: (option: CustomerOutboundBatchOption | null) => void;
  size?: 'small' | 'middle' | 'large';
}> = ({ customerId, materialId, deliveryItemId, value, onChange, onPick, size }) => {
  const { t } = useTranslation();
  const [options, setOptions] = useState<CustomerOutboundBatchOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const cid = Number(customerId);
    const mid = Number(materialId);
    if (!Number.isFinite(cid) || cid <= 0 || !Number.isFinite(mid) || mid <= 0) {
      setOptions([]);
      return;
    }
    setLoading(true);
    void warehouseApi.salesReturn
      .listCustomerOutboundBatches({ customer_id: cid, material_id: mid })
      .then((res) => {
        if (cancelled) return;
        const rows = Array.isArray(res) ? res : [];
        setOptions(rows as CustomerOutboundBatchOption[]);
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [customerId, materialId]);

  const selectOptions = options.map((row) => {
    const batch = String(row.batch_number || '').trim();
    const label = batch
      ? `${batch} (${row.sales_delivery_code})`
      : `${row.sales_delivery_code}#${row.sales_delivery_item_id}`;
    return {
      label,
      value: String(row.sales_delivery_item_id),
      row,
    };
  });

  // 下推生成的退货行：可退额度已被本单占用，来源出库行不再出现在可退批号选项里。
  // 此时必须用「本行已保存批号 + 来源出库行 id」合成选项原样显示，否则 Select 会把
  // 裸的出库明细 id（如 812）当批号展示——用户看到的就是这个错误批号。
  const selectedItemId = Number(deliveryItemId);
  const selectedItemInOptions =
    Number.isFinite(selectedItemId) && selectedItemId > 0
      ? selectOptions.some((o) => o.value === String(selectedItemId))
      : false;
  const savedBatch = String(value ?? '').trim();
  const syntheticOption =
    selectedItemInOptions || !savedBatch
      ? null
      : {
          label: savedBatch,
          value:
            Number.isFinite(selectedItemId) && selectedItemId > 0
              ? String(selectedItemId)
              : `saved:${savedBatch}`,
          row: null,
        };
  const finalOptions = syntheticOption ? [syntheticOption, ...selectOptions] : selectOptions;

  const selectedValue = (() => {
    if (Number.isFinite(selectedItemId) && selectedItemId > 0) {
      const matchedById = finalOptions.find((o) => o.value === String(selectedItemId));
      if (matchedById) return String(selectedItemId);
    }
    if (!savedBatch) return undefined;
    const matched = finalOptions.find(
      (o) => String(o.row?.batch_number ?? '').trim() === savedBatch || o.label === savedBatch,
    );
    return matched ? matched.value : `saved:${savedBatch}`;
  })();

  const disabled = !Number(customerId) || !Number(materialId);

  return (
    <Select
      size={size}
      style={{ width: '100%' }}
      loading={loading}
      disabled={disabled}
      allowClear
      showSearch
      optionFilterProp="label"
      placeholder={
        disabled
          ? t('app.kuaizhizao.salesReturn.selectCustomerFirstForBatch')
          : options.length
            ? t('app.kuaizhizao.salesReturn.selectOutboundBatch')
            : t('app.kuaizhizao.salesReturn.noOutboundBatchForCustomer')
      }
      value={selectedValue}
      options={finalOptions}
      onChange={(next) => {
        if (next != null && String(next).startsWith('saved:')) {
          // 原样保留本行已保存批号（合成选项），不触发清空
          onChange?.(savedBatch || undefined);
          onPick?.(null);
          return;
        }
        const itemId = Number(next);
        const picked = options.find((row) => Number(row.sales_delivery_item_id) === itemId) || null;
        onChange?.(picked?.batch_number ? String(picked.batch_number) : undefined);
        onPick?.(picked);
      }}
    />
  );
};

/** 与后端 `system_dictionaries.py` 一致，租户未同步字典时的下拉兜底 */
const RETURN_REASON_VALUES = [
  'QUALITY_ISSUE',
  'SPEC_MISMATCH',
  'QTY_ERROR',
  'PACKAGE_DAMAGE',
  'WRONG_OR_MISSING',
  'CUSTOMER_CANCEL',
  'OTHER',
];
const RETURN_TYPE_VALUES = ['EXCHANGE', 'REFUND', 'REWORK', 'SCRAP_RETURN', 'OTHER'];
const SHIPPING_METHOD_VALUES = ['EXPRESS', 'LOGISTICS', 'SELF_PICKUP', 'DEDICATED', 'AIR', 'SEA'];

const DICT_VALUE_TO_KEY: Record<string, string> = {
  QUALITY_ISSUE: 'qualityIssue',
  SPEC_MISMATCH: 'specMismatch',
  QTY_ERROR: 'qtyError',
  PACKAGE_DAMAGE: 'packageDamage',
  WRONG_OR_MISSING: 'wrongOrMissing',
  CUSTOMER_CANCEL: 'customerCancel',
  OTHER: 'other',
  EXCHANGE: 'exchange',
  REFUND: 'refund',
  REWORK: 'rework',
  SCRAP_RETURN: 'scrapReturn',
  EXPRESS: 'express',
  LOGISTICS: 'logistics',
  SELF_PICKUP: 'selfPickup',
  DEDICATED: 'dedicated',
  AIR: 'air',
  SEA: 'sea',
};

function buildDictFallbackOptions(t: TFunction, values: string[]) {
  return values.map((value) => {
    const dictKey = DICT_VALUE_TO_KEY[value] ?? value.toLowerCase();
    return {
      label: t(`app.kuaizhizao.salesReturn.dict.${dictKey}`),
      value,
    };
  });
}

function getImportRowValue(row: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }
  return undefined;
}

const SalesReturnsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { quantity: quantityDecimals } = useNumericPrecision();
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const pullFromSalesOrderAction = resolveKuaizhizaoDocumentAction(t, 'sales_return.pull_from_sales_order');
  const pullFromSalesDeliveryAction = resolveKuaizhizaoDocumentAction(t, 'sales_return.pull_from_sales_delivery');
  const navigate = useNavigate();
  const location = useLocation();
  const isCreatePage = location.pathname.endsWith('/sales-returns/new');
  const editRouteMatch = location.pathname.match(/\/sales-returns\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage = editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isFormPage = isCreatePage || isEditPage;
  const leaveSalesReturnFormPage = useLeaveFormTab(SALES_RETURN_LIST_PATH);
  const formPageInitKeyRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const pendingCreateFormValuesRef = useRef<Record<string, unknown> | null>(null);
  const { message: messageApi } = App.useApp();
  const trackingFlags = useWarehouseTrackingFlags();
  const [generatingSerialIdx, setGeneratingSerialIdx] = useState<number | null>(null);
  const actionRef = useRef<ActionType>(null);
  const { token } = AntdTheme.useToken();
  const returnDetailDrawerZIndex = token.zIndexPopupBase;

  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const salesReturnPerms = useResourcePermissions(SALES_RETURN_RESOURCE);
  const receiptRefundPerms = useResourcePermissions(RECEIPT_REFUND_RESOURCE);
  // Drawer 相关状态
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [returnDetail, setReturnDetail] = useState<SalesReturnDetail | null>(null);
  const [trackingRefreshKey, setTrackingRefreshKey] = useState(0);
  const salesReturnTracking = useDocumentTracking(
    detailDrawerVisible && returnDetail?.id ? 'sales_return' : undefined,
    returnDetail?.id,
    trackingRefreshKey,
  );

  const fallbackReturnReasonOptions = useMemo(
    () => buildDictFallbackOptions(t, RETURN_REASON_VALUES),
    [t],
  );
  const fallbackReturnTypeOptions = useMemo(
    () => buildDictFallbackOptions(t, RETURN_TYPE_VALUES),
    [t],
  );
  const fallbackShippingMethodOptions = useMemo(
    () => buildDictFallbackOptions(t, SHIPPING_METHOD_VALUES),
    [t],
  );

  // 创建/编辑相关状态
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingDetail, setEditingDetail] = useState<SalesReturnDetail | null>(null);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const tableRowsRef = useRef<SalesReturn[]>([]);
  const [viewTypeState, setViewTypeState] = useState<'table' | 'help'>(() =>
    readPersistedUniTableViewType(SALES_RETURN_LIST_PERSISTENCE_ID, 'table', [
      'table',
      'help',
    ]) as 'table' | 'help',
  );
  const dataViewModeRef = useRef<'order' | 'detail'>('order');
  const [customerList, setCustomerList] = useState<any[]>([]);
  const salesReturnLifecycleValueEnum = useMemo(
    () => buildSalesReturnLifecycleValueEnum(t),
    [t],
  );
  const salesReturnAuditEnabled = useAuditRequired('sales_return', false);
  const salesReturnAuditColumn = useMemo(
    () => createListAuditPhaseColumn<SalesReturn>({ t, auditEnabled: salesReturnAuditEnabled }),
    [t, salesReturnAuditEnabled],
  );

  const handleSalesReturnAuditSuccess = async () => {
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
    if (returnDetail?.id != null) {
      try {
        const updated = await warehouseApi.salesReturn.get(String(returnDetail.id));
        setReturnDetail(updated as SalesReturnDetail);
        setTrackingRefreshKey((k) => k + 1);
      } catch {
        /* 详情刷新失败不影响列表 */
      }
    }
  };

  useEffect(() => {
    if (!isFormPage) return;
    let cancelled = false;
    void loadCustomerFormReferenceList(KUAIZHIZAO_DOC_HOST.salesReturn).then((list) => {
      if (!cancelled) setCustomerList(list);
    });
    return () => {
      cancelled = true;
    };
  }, [isFormPage]);

  const selectedReturnsForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is SalesReturn => row != null),
    [selectedRowKeys],
  );

  const salesReturnToolbarAuditMenus = useMemo(() => {
    const reload = () => {
      setSelectedRowKeys([]);
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    };
    const reviewOf = (row: SalesReturn) => String(row.review_status || '').trim();
    const allowed = (row: SalesReturn, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      keys: React.Key[],
      records: SalesReturn[],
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
        notAllowedMessage,
        onRun,
        onSuccess: reload,
        message: messageApi,
        t,
      });
    const submitRows = selectedReturnsForBatch.filter((row) => allowed(row, 'submit'));
    const committedRows = selectedReturnsForBatch.filter(
      (row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit'),
    );
    const pendingRows = selectedReturnsForBatch.filter((row) => {
      const review = reviewOf(row);
      return review !== 'SUBMITTED' && isPendingReviewStatus(review) && allowed(row, 'withdraw_submit');
    });
    const reviewRows = selectedReturnsForBatch.filter((row) => allowed(row, 'submit_review'));
    const approveRows = selectedReturnsForBatch.filter(
      (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'approve'),
    );
    const revokeRows = selectedReturnsForBatch.filter((row) => allowed(row, 'revoke_approval'));
    const canSubmit = salesReturnPerms.canAction?.('submit') ?? false;
    const canApprove = salesReturnPerms.canAction?.('approve') ?? false;
    const canRevoke = salesReturnPerms.canAction?.('revoke') ?? false;
    const hasSelection = selectedReturnsForBatch.length > 0;
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);
    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: (keys) => run(keys, submitRows, 'submit', canSubmit, (id) => commitSalesReturn(id)),
        },
        {
          key: 'withdraw-submit',
          label: t('app.kuaizhizao.salesReturn.toolbar.withdrawSubmit'),
          disabled: hasSelection && committedRows.length === 0,
          onClick: (keys) =>
            run(keys, committedRows, 'withdraw_submit', canSubmit, (id) => withdrawSalesReturnSubmit(id)),
        },
        {
          key: 'submit-review',
          label: t('app.kuaizhizao.salesReturn.toolbar.submitReview'),
          disabled: hasSelection && !(canSubmit && reviewRows.length > 0),
          onClick: (keys) =>
            run(
              keys,
              reviewRows,
              'submit_review',
              canSubmit,
              (id) => submitSalesReturnForReview(id),
              t('app.kuaizhizao.salesReturn.toolbar.submitReviewNotAllowed'),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        commit: (id) => commitSalesReturn(id),
        submitReview: (id) => submitSalesReturnForReview(id),
        onSuccess: reload,
      },
    );
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('common.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: (keys) => run(keys, approveRows, 'approve', canApprove, (id) => approveSalesReturn(id)),
      },
      {
        key: 'withdraw-review',
        label: t('app.kuaizhizao.salesReturn.toolbar.withdrawReview'),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: (keys) =>
          run(keys, pendingRows, 'withdraw_submit', canApprove, (id) => withdrawSalesReturnSubmit(id)),
      },
      {
        key: 'revoke',
        label: t('app.kuaizhizao.salesReturn.toolbar.revoke'),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: (keys) =>
          run(keys, revokeRows, 'revoke_approval', canRevoke, (id) => revokeSalesReturn(id)),
      },
    ];
    return { submitItems, auditItems };
  }, [
    invalidateMenuBadgeCounts,
    messageApi,
    salesReturnPerms,
    selectedReturnsForBatch,
    t,
  ]);

  const salesReturnToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(() => {
    return [
      ...salesReturnToolbarAuditMenus.submitItems,
      { key: 'sales-return-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...salesReturnToolbarAuditMenus.auditItems,
    ];
  }, [salesReturnToolbarAuditMenus.auditItems, salesReturnToolbarAuditMenus.submitItems]);

  const [materialPickerOpen, setMaterialPickerOpen] = useState(false);
  const [productScope, setProductScope] = useState<'make' | 'all'>('make');
  const materialSourceType = productScope === 'make' ? 'Make' : undefined;
  const productColumnTitle = (
    <ProductScopeColumnTitle productScope={productScope} onProductScopeChange={setProductScope} />
  );

  const pullSourceOrderIdRef = useRef<number | undefined>(undefined);
  const [pullSourceOrderId, setPullSourceOrderId] = useState<number | undefined>();
  const [pullSourceOrderOptions, setPullSourceOrderOptions] = useState<Array<{ value: number; label: string }>>([]);
  const pullSourceDeliveryIdRef = useRef<number | undefined>(undefined);
  const [pullSourceDeliveryId, setPullSourceDeliveryId] = useState<number | undefined>();
  const [pullSourceDeliveryOptions, setPullSourceDeliveryOptions] = useState<Array<{ value: number; label: string }>>([]);
  const formRef = useRef<ProFormInstance>(null);

  const {
    customFields: salesReturnFormCustomFields,
    customFieldValues: salesReturnFormCustomFieldValues,
    loadFieldValues: loadSalesReturnFormFieldValues,
    extractFormValues: extractSalesReturnFormValues,
    saveCustomFieldValues: saveSalesReturnCustomFieldValues,
    resetFieldValues: resetSalesReturnFormFieldValues,
  } = useCustomFields({ tableName: SALES_RETURN_CUSTOM_FIELD_TABLE, loadWhenOpen: true, open: isFormPage });

  const {
    customFields: salesReturnListCustomFields,
    generateCustomFieldColumns: generateSalesReturnCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichSalesReturnRecordsWithCustomFields,
    customFieldValues: salesReturnDetailCustomFieldValues,
    loadFieldValuesForDetail: loadSalesReturnFieldValuesForDetail,
    resetDetailFieldValues: resetSalesReturnDetailFieldValues,
  } = useCustomFieldsForList<SalesReturn>({ tableName: SALES_RETURN_CUSTOM_FIELD_TABLE });
  const {
    selectedWarehouseId,
    locationOptions,
    updateSelectedWarehouseId,
    resetSelectedWarehouseId,
  } = useWarehouseLocationOptions();
  const [returnReasonOptions, setReturnReasonOptions] = useState(fallbackReturnReasonOptions);
  const [returnTypeOptions, setReturnTypeOptions] = useState(fallbackReturnTypeOptions);
  const [shippingMethodOptions, setShippingMethodOptions] = useState(fallbackShippingMethodOptions);
  const [dictOptionsLoading, setDictOptionsLoading] = useState(false);
  const materialUnitImport = useImportMaterialUnitOptions();
  const salesReturnImportDict = useImportDictionaryOptions([
    'RETURN_REASON',
    'RETURN_TYPE',
    'SHIPPING_METHOD',
  ]);
  const salesReturnLineUnitOptions = materialUnitImport.options;
  const salesReturnImportDictBag = useMemo(
    () => ({
      ...salesReturnImportDict,
      MATERIAL_UNIT: materialUnitImport.options,
      parseDict: (code: string, raw?: string | null) =>
        code === 'MATERIAL_UNIT'
          ? materialUnitImport.parse(raw)
          : salesReturnImportDict.parseDict(code, raw),
    }),
    [salesReturnImportDict, materialUnitImport.options, materialUnitImport.parse],
  );
  const salesReturnLineImportColumnOptions = useMemo(
    () => [
      undefined,
      salesReturnLineUnitOptions,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ],
    [salesReturnLineUnitOptions],
  );
  const salesReturnListImportTemplate = useMemo(
    () =>
      buildDocumentReturnListImportTemplate(t, salesReturnImportDictBag, {
        partnerField: 'customer',
        codeLabelKey: 'app.kuaizhizao.salesReturn.colReturnCode',
        partnerLabelKey: 'app.kuaizhizao.salesReturn.customer',
        partnerAliases: ['客户', '客户名称'],
        materialLabelKey: 'app.kuaizhizao.salesReturn.import.materialCode',
        unitLabelKey: 'common.unit',
        qtyLabelKey: 'app.kuaizhizao.salesReturn.import.returnQuantity',
        unitPriceLabelKey: 'app.kuaizhizao.salesReturn.import.unitPrice',
        batchLabelKey: 'app.kuaizhizao.salesReturn.import.batchNumber',
        locationLabelKey: 'app.kuaizhizao.salesReturn.import.location',
        notesLabelKey: 'common.remark',
        defaultUnit: t('app.kuaizhizao.salesReturn.defaultUnit'),
        examplePartner: t('app.kuaizhizao.quotation.importExample.customerName'),
        exampleMaterial: 'MAT001',
        exampleWarehouse: t('app.kuaizhizao.salesReturn.listImport.exampleWarehouse'),
      }),
    [t, i18n.language, salesReturnImportDictBag],
  );

  /** 打开表单时拉取字典；若租户未初始化则尝试同步系统字典（与 core 配置一致） */
  useEffect(() => {
    if (!isFormPage) return;
    let cancelled = false;
    (async () => {
      setDictOptionsLoading(true);
      const loadAll = async () => {
        const [reason, rtype, ship] = await Promise.all([
          getDictionaryOptions('RETURN_REASON'),
          getDictionaryOptions('RETURN_TYPE'),
          getDictionaryOptions('SHIPPING_METHOD'),
        ]);
        return { reason, rtype, ship };
      };
      try {
        let { reason, rtype, ship } = await loadAll();
        if (!cancelled && (reason.length === 0 || rtype.length === 0 || ship.length === 0)) {
          try {
            await initializeSystemDictionaries();
            if (!cancelled) ({ reason, rtype, ship } = await loadAll());
          } catch (e) {
            console.warn('initializeSystemDictionaries failed:', e);
          }
        }
        if (!cancelled) {
          setReturnReasonOptions(reason.length ? reason : fallbackReturnReasonOptions);
          setReturnTypeOptions(rtype.length ? rtype : fallbackReturnTypeOptions);
          setShippingMethodOptions(ship.length ? ship : fallbackShippingMethodOptions);
        }
      } finally {
        if (!cancelled) setDictOptionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isFormPage, fallbackReturnReasonOptions, fallbackReturnTypeOptions, fallbackShippingMethodOptions]);

  const salesReturnCustomFieldColumns = generateSalesReturnCustomFieldColumns();

  const handleCreateRefund = useCallback(
    async (record: SalesReturn) => {
      if (!receiptRefundPerms.canCreate) {
        messageApi.warning(t('app.kuaizhizao.salesReturn.refundNoPermission'));
        return;
      }
      if (!isSalesReturnRefundEligible(record)) {
        messageApi.warning(t('app.kuaizhizao.salesReturn.refundNotCompleted'));
        return;
      }
      const returnId = Number(record.id);
      if (!Number.isFinite(returnId) || returnId <= 0) return;
      try {
        const resolved = await receiptRefundService.resolveFromSalesReturn(returnId);
        const ids = (resolved.source_ids || [])
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0);
        if (!ids.length) {
          messageApi.warning(t('app.kuaizhizao.salesReturn.refundNoReceipt'));
          return;
        }
        navigate('/apps/kuaizhizao/finance-management/receipt-refunds', {
          state: { pullSourceIds: ids },
        });
      } catch (error) {
        messageApi.error(
          getApiErrorMessage(error, t('app.kuaizhizao.salesReturn.refundResolveFailed')),
        );
      }
    },
    [messageApi, navigate, receiptRefundPerms.canCreate, t],
  );

  const columns: ProColumns<SalesReturn>[] = useMemo(
    () => alignProColumns<SalesReturn>([
    {
      title: t('app.kuaizhizao.salesReturn.colCustomerReturnCode'),
      key: 'return_code',
      dataIndex: 'return_code',
      width: 240,
      minWidth: 240,
      uniTableKeepWidth: true,
      uniTablePrimaryFlex: false,
      resizable: false,
      fixed: 'left',
      sorter: true,
      fieldProps: { placeholder: t('app.kuaizhizao.salesReturn.colReturnCode') },
      render: (_, record) => {
        const party = resolveDocumentStackedPartyPrimary(SALES_RETURN_RESOURCE, record);
        return (
          <UniTableStackedPrimaryCell
            primary={party?.primary ?? String(record.customer_name ?? '')}
            primaryContent={party?.primaryContent}
            secondary={String(record.return_code ?? '')}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.salesReturn.customer'),
      dataIndex: 'customer_id',
      hideInTable: true,
      valueType: 'select',
      fieldProps: {
        showSearch: true,
        filterOption: false,
        placeholder: t('app.kuaizhizao.salesReturn.customer'),
      },
      debounceTime: 300,
      request: async ({ keyWords }) => {
        const res = await searchReferenceDisplay({
          resource: 'master-data:supply-chain:customer',
          hostResource: SALES_RETURN_RESOURCE,
          keyword: typeof keyWords === 'string' ? keyWords.trim() : undefined,
          pageSize: 20,
        });
        return referenceDisplayToIdOptions(res.items);
      },
    },
    {
      title: t('app.kuaizhizao.common.colLineMaterials'),
      ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
      // 销退专用段位：主标识后、仓库前
      key: 'sales_return_line_materials',
      dataIndex: 'sales_return_line_materials',
      render: (_, record) => renderDocumentLineMaterialsPreview(record.items, t),
    },
    {
      title: t('app.kuaizhizao.salesReturn.colWarehouse'),
      key: 'sales_return_warehouse',
      dataIndex: 'warehouse_name',
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
    },
    {
      title: t('app.kuaizhizao.salesReturn.colRelatedDocs'),
      key: 'sales_return_related_docs',
      dataIndex: 'sales_order_code',
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      render: (_, record) => {
        // 退货来源一般为销售订单或销售出库单二选一，不会同时作为主来源
        const delivery = String(record.sales_delivery_code ?? '').trim();
        const order = String(record.sales_order_code ?? '').trim();
        if (delivery && record.sales_delivery_id) {
          return (
            <LinkedDocumentCode
              documentType="sales_delivery"
              documentId={record.sales_delivery_id}
              code={delivery}
            />
          );
        }
        if (order && record.sales_order_id) {
          return (
            <LinkedDocumentCode
              documentType="sales_order"
              documentId={record.sales_order_id}
              code={order}
            />
          );
        }
        return delivery || order || '-';
      },
    },
    {
      title: t('app.kuaizhizao.salesReturn.colSalesOrderCode'),
      dataIndex: 'sales_order_code',
      hideInTable: true,
      fieldProps: { placeholder: t('app.kuaizhizao.salesReturn.colSalesOrderCode') },
    },
    {
      title: t('app.kuaizhizao.salesReturn.colSalesDeliveryCode'),
      dataIndex: 'sales_delivery_code',
      hideInTable: true,
      fieldProps: { placeholder: t('app.kuaizhizao.salesReturn.colSalesDeliveryCode') },
    },
    {
      title: t('app.kuaizhizao.salesReturn.totalQuantity'),
      dataIndex: 'total_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      sorter: true,
      hideInSearch: true,
      render: formatQuantity,
    },
    {
      title: t('app.kuaizhizao.salesReturn.totalAmount'),
      dataIndex: 'total_amount',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      sorter: true,
      hideInSearch: true,
      render: (_, record) =>
        renderDocumentAmountDisplay(
          record.total_amount,
          SALES_RETURN_RESOURCE,
          'total_amount',
          record.currency_code,
        ),
    },
    {
      title: t('app.kuaizhizao.salesReturn.returnTime'),
      dataIndex: 'return_time',
      width: 132,
      minWidth: 132,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      render: (_, record) =>
        record.return_time ? formatDateTime(record.return_time, 'YYYY-MM-DD HH:mm') : '-',
    },
    {
      title: t('app.kuaizhizao.salesReturn.returnTime'),
      dataIndex: 'return_time_range',
      valueType: 'dateRange',
      hideInTable: true,
      fieldProps: {
        placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
      },
      formItemProps: formDateRangeFormItemProps,
    },
    ...buildDocumentAuditColumns<SalesReturn>(t),
    {
      title: t('common.createdAt'),
      dataIndex: 'created_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      fieldProps: {
        placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
      },
      formItemProps: formDateRangeFormItemProps,
    },
    ...(salesReturnAuditColumn ? [salesReturnAuditColumn] : []),
    {
      title: t('app.kuaizhizao.salesReturn.colLifecycle'),
      dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
      key: 'lifecycle',
      fixed: 'right',
      valueType: 'select',
      valueEnum: salesReturnLifecycleValueEnum,
      render: (_, record) => (
        <ListUniLifecycleCell lifecycle={getSalesReturnLifecycle(record as any, t)} />
      ),
    },
    ...salesReturnCustomFieldColumns,
    {
      title: t('common.actions'),
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => [
        <Button {...rowActionKind('read')} key="detail" onClick={() => handleDetail(record)}>{t('common.detail')}</Button>,
        record.capabilities?.update?.allowed && salesReturnPerms.canUpdate ? (
          <Button {...rowActionKind('update')} key="edit" onClick={() => void handleEdit(record)}>{t('common.edit')}</Button>
        ) : null,
        isSalesReturnRefundEligible(record) && receiptRefundPerms.canCreate ? (
          <Button
            {...rowActionCreateRefund('create')}
            key="refund"
            onClick={() => void handleCreateRefund(record)}
          />
        ) : null,
        <UniWorkflowActions {...rowActionKind('skip')}
          key="workflow-actions"
          record={record}
          entityName={t('app.kuaizhizao.salesReturn.entityName')}
          entityType="sales_return"
          auditNodeKey="sales_return"
          unifiedAudit
          resourcePrefix={SALES_RETURN_RESOURCE}
          statusField="status"
          reviewStatusField="review_status"
          draftStatuses={SR_WORKFLOW_DRAFT_STATUSES}
          pendingStatuses={SR_WORKFLOW_PENDING_STATUSES}
          approvedStatuses={SR_WORKFLOW_APPROVED_STATUSES}
          rejectedStatuses={SR_WORKFLOW_REJECTED_STATUSES}
          theme="link"
          size="small"
          onSuccess={() => { void handleSalesReturnAuditSuccess(); }}
          confirmMessages={{
            submit: isManualAuditEnabled(record.audit)
              ? t('app.kuaizhizao.salesReturn.submitConfirmAudit')
              : t('app.kuaizhizao.salesReturn.submitConfirmAuto'),
          }}
        />,
      ].filter(Boolean),
    },
  ], SALES_DOC_LIST_FIELD_RANK),
    [
      t,
      salesReturnCustomFieldColumns,
      salesReturnLifecycleValueEnum,
      salesReturnAuditColumn,
      salesReturnPerms.canUpdate,
      receiptRefundPerms.canCreate,
      handleCreateRefund,
    ],
  );

  // 处理详情查看
  const handleDetail = async (record: SalesReturn) => {
    try {
      const detail = await warehouseApi.salesReturn.get(record.id!.toString());
      setReturnDetail(detail as SalesReturnDetail);
      setDetailDrawerVisible(true);
      setTrackingRefreshKey((k) => k + 1);
      if (record.id != null) {
        await loadSalesReturnFieldValuesForDetail(record.id);
      }
    } catch (error) {
      messageApi.error(t('app.kuaizhizao.salesReturn.detailFailed'));
    }
  };

  useDocumentHighlightDeepLink(
    useCallback((id: number) => handleDetail({ id }), [messageApi, t]),
  );

  const buildSalesReturnItemsPayload = (items: any[]) =>
    (items || []).map((it) => {
      const qty = Number(it.return_quantity ?? 0);
      const price = Number(it.unit_price ?? 0);
      const total = Number((it.total_amount != null ? it.total_amount : qty * price).toFixed(2));
      return {
        sales_delivery_item_id: it.sales_delivery_item_id ?? undefined,
        material_id: it.material_id,
        material_code: it.material_code || '',
        material_name: it.material_name || '',
        material_spec: it.material_spec ?? undefined,
        material_model: it.material_model ?? undefined,
        partner_material_code: it.partner_material_code ?? undefined,
        partner_material_name: it.partner_material_name ?? undefined,
        material_unit: it.material_unit || t('app.kuaizhizao.salesReturn.defaultUnit'),
        ...pickDocumentLineDualQuantityFields(it as Record<string, unknown>),
        return_quantity: qty,
        unit_price: price,
        total_amount: total,
        batch_number: it.batch_number ?? undefined,
        serial_numbers: Array.isArray(it.serial_numbers)
          ? it.serial_numbers.map((s: unknown) => String(s ?? '').trim()).filter(Boolean)
          : undefined,
        location_code: it.location_code ?? undefined,
        notes: it.notes ?? undefined,
      };
    });

  // 处理新增
  const handleCreate = () => {
    pendingCreateFormValuesRef.current = null;
    navigate(`${SALES_RETURN_LIST_PATH}/new`);
  };

  const handleCopySelectedSalesReturn = async () => {
    const source = selectedReturnsForBatch.length === 1 ? selectedReturnsForBatch[0] : null;
    if (source?.id == null) {
      messageApi.warning(t('app.kuaizhizao.salesReturn.selectToCopy'));
      return;
    }
    try {
      const detail = (await warehouseApi.salesReturn.get(String(source.id))) as SalesReturnDetail;
      setEditingId(null);
      setEditingDetail(null);
      resetSalesReturnFormFieldValues();
      updateSelectedWarehouseId(detail.warehouse_id ?? null);
      pendingCreateFormValuesRef.current = {
        customer_id: detail.customer_id,
        customer_name: detail.customer_name,
        warehouse_id: detail.warehouse_id,
        warehouse_name: detail.warehouse_name,
        return_time: dayjs(),
        return_reason: detail.return_reason,
        return_type: detail.return_type,
        shipping_method: detail.shipping_method,
        currency_code: String(detail.currency_code || 'CNY').trim().toUpperCase() || 'CNY',
        exchange_rate: Number(detail.exchange_rate ?? 1) || 1,
        notes: detail.notes,
        items: (detail.items || []).map((it) => ({
          material_id: it.material_id,
          material_code: it.material_code,
          material_name: it.material_name,
          return_quantity: it.return_quantity,
          unit_price: it.unit_price,
          batch_number: it.batch_number,
          serial_numbers: Array.isArray((it as { serial_numbers?: unknown }).serial_numbers)
            ? (it as { serial_numbers: unknown[] }).serial_numbers
                .map((s) => String(s ?? '').trim())
                .filter(Boolean)
            : undefined,
          location_code: it.location_code,
          notes: it.notes,
          material_spec: (it as { material_spec?: string }).material_spec,
          material_unit:
            (it as { material_unit?: string }).material_unit ??
            t('app.kuaizhizao.salesReturn.defaultUnit'),
        })),
      };
      formPageInitKeyRef.current = null;
      navigate(`${SALES_RETURN_LIST_PATH}/new`);
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('common.loadFailed')));
    }
  };

  const isPullLineSelectable = useCallback(
    (record: { remaining_quantity?: number }) => Number(record.remaining_quantity ?? 0) > 0,
    [],
  );

  const pullDocumentScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullSalesOrderColumns: ProColumns<SalesReturnOrderPullLine>[] = useMemo(
    () => [
      buildPullQueryPartnerDocumentColumn<SalesReturnOrderPullLine>(t, {
        titleKey: 'app.kuaizhizao.salesReturn.salesOrderNo',
        codeDataIndex: 'order_code',
        partnerField: 'customer_name',
      }),
      buildPullQueryMaterialIdentityColumn<SalesReturnOrderPullLine>(t),
      {
        title: t('common.quantity'),
        dataIndex: 'suggested_quantity',
        width: 100,
        align: 'right',
        render: (v) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesOrder.colShippedQty'),
        dataIndex: 'pushed_quantity',
        width: 100,
        align: 'right',
        render: (v) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesOrder.colShippableQty'),
        dataIndex: 'remaining_quantity',
        width: 100,
        align: 'right',
        render: (v) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesReturn.deliveryDate'),
        dataIndex: 'required_date',
        width: 112,
        render: (v) => (v ? formatBusinessDateOnly(String(v)) : '-'),
      },
      {
        title: t('app.kuaizhizao.salesReturn.pull.gateStatus'),
        key: 'convert_status',
        width: 100,
        align: 'center',
        render: (_: unknown, record: SalesReturnOrderPullLine) =>
          renderPullCapabilityTag(
            Number(record.remaining_quantity ?? 0) > 0,
            t('app.kuaizhizao.salesReturn.pull.canCreate'),
            t('app.kuaizhizao.purchaseRequisition.pull.cannotCreate'),
          ),
      },
    ],
    [t],
  );

  const pullSalesDeliveryColumns: ProColumns<SalesReturnDeliveryPullLine>[] = useMemo(
    () => [
      buildPullQueryPartnerDocumentColumn<SalesReturnDeliveryPullLine>(t, {
        titleKey: 'app.kuaizhizao.salesReturn.colSalesDeliveryCode',
        codeDataIndex: 'delivery_code',
        partnerField: 'customer_name',
      }),
      buildPullQueryMaterialIdentityColumn<SalesReturnDeliveryPullLine>(t),
      {
        title: t('common.quantity'),
        dataIndex: 'suggested_quantity',
        width: 100,
        align: 'right',
        render: (v) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesOrder.colShippedQty'),
        dataIndex: 'pushed_quantity',
        width: 100,
        align: 'right',
        render: (v) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesOrder.colShippableQty'),
        dataIndex: 'remaining_quantity',
        width: 100,
        align: 'right',
        render: (v) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.pull.colOutboundDate'),
        dataIndex: 'required_date',
        width: 112,
        render: (v) => (v ? formatBusinessDateOnly(String(v)) : '-'),
      },
      {
        title: t('app.kuaizhizao.salesReturn.pull.gateStatus'),
        key: 'convert_status',
        width: 100,
        align: 'center',
        render: (_: unknown, record: SalesReturnDeliveryPullLine) =>
          renderPullCapabilityTag(
            Number(record.remaining_quantity ?? 0) > 0,
            t('app.kuaizhizao.salesReturn.pull.canCreate'),
            t('app.kuaizhizao.purchaseRequisition.pull.cannotCreate'),
          ),
      },
    ],
    [t],
  );

  const pullFromSalesOrderQuery = useUniPullQuery<SalesReturnOrderPullLine>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullDocumentScopeOptions,
    defaultScope: 'pullable',
    onOpen: () => {
      pullSourceOrderIdRef.current = undefined;
      setPullSourceOrderId(undefined);
      void listSalesOrders({ skip: 0, limit: 100 })
        .then((res) => {
          const rows = Array.isArray((res as { data?: Array<{ id?: number; order_code?: string }> })?.data)
            ? (res as { data: Array<{ id?: number; order_code?: string }> }).data
            : [];
          setPullSourceOrderOptions(
            rows
              .filter((row) => row.id != null && row.order_code)
              .map((row) => ({ value: row.id!, label: String(row.order_code) })),
          );
        })
        .catch((error: unknown) => {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.salesReturn.pull.loadSourceFailed')));
          setPullSourceOrderOptions([]);
        });
    },
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const listRes = await warehouseApi.salesReturn.listSalesOrderPullLines({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          keyword: keyword.trim() || undefined,
          sales_order_id: pullSourceOrderIdRef.current,
          pullable_only: isPullableScope(scope),
        });
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.salesReturn.loadSalesOrdersFailed')));
        return { data: [], total: 0 };
      }
    },
    isRowDisabled: (record) => !isPullLineSelectable(record),
    onConfirm: async (_keys, rows) => {
      const selectedIds = rows
        .filter((row) => isPullLineSelectable(row))
        .map((row) => Number(row.id))
        .filter((id) => id > 0);
      if (!selectedIds.length) {
        messageApi.warning(t('app.kuaizhizao.salesReturn.pull.selectLinesFirst'));
        return;
      }
      try {
        const res = await warehouseApi.salesReturn.pullFromSalesOrderItems(selectedIds);
        messageApi.success(res.message || t('app.kuaizhizao.salesReturn.pullSuccess'));
        pullFromSalesOrderQuery.closeModal();
        invalidateMenuBadgeCounts();
    actionRef.current?.reload();
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.salesReturn.pullFailed')));
      }
    },
  });

  const pullFromSalesDeliveryQuery = useUniPullQuery<SalesReturnDeliveryPullLine>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullDocumentScopeOptions,
    defaultScope: 'pullable',
    onOpen: () => {
      pullSourceDeliveryIdRef.current = undefined;
      setPullSourceDeliveryId(undefined);
      void warehouseApi.salesDelivery.list({ skip: 0, limit: 100 })
        .then((res: { items?: Array<{ id?: number; delivery_code?: string }>; data?: Array<{ id?: number; delivery_code?: string }> }) => {
          const rows = res?.items ?? res?.data ?? [];
          setPullSourceDeliveryOptions(
            rows
              .filter((row) => row.id != null && row.delivery_code)
              .map((row) => ({ value: row.id!, label: String(row.delivery_code) })),
          );
        })
        .catch((error: unknown) => {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.salesReturn.pull.loadSourceFailed')));
          setPullSourceDeliveryOptions([]);
        });
    },
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const listRes = await warehouseApi.salesReturn.listSalesDeliveryPullLines({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          keyword: keyword.trim() || undefined,
          sales_delivery_id: pullSourceDeliveryIdRef.current,
          pullable_only: isPullableScope(scope),
        });
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.salesReturn.loadSalesDeliveriesFailed')));
        return { data: [], total: 0 };
      }
    },
    isRowDisabled: (record) => !isPullLineSelectable(record),
    onConfirm: async (_keys, rows) => {
      const selectedIds = rows
        .filter((row) => isPullLineSelectable(row))
        .map((row) => Number(row.id))
        .filter((id) => id > 0);
      if (!selectedIds.length) {
        messageApi.warning(t('app.kuaizhizao.salesReturn.pull.selectLinesFirst'));
        return;
      }
      try {
        const res = await warehouseApi.salesReturn.pullFromSalesDeliveryItems(selectedIds);
        messageApi.success(res.message || t('app.kuaizhizao.salesReturn.pullSuccess'));
        pullFromSalesDeliveryQuery.closeModal();
        invalidateMenuBadgeCounts();
    actionRef.current?.reload();
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.salesReturn.pullFailed')));
      }
    },
  });

  const openPullFromSalesOrder = () => {
    pullFromSalesOrderQuery.openModal();
  };

  const openPullFromSalesDelivery = () => {
    pullFromSalesDeliveryQuery.openModal();
  };


  const handleEdit = (record: SalesReturn) => {
    if (record.id == null) return;
    navigate(salesReturnEditPath(record.id));
  };

  const loadSalesReturnEditForm = useCallback(
    async (id: number) => {
      setFormPageLoading(true);
      try {
        const detail = (await warehouseApi.salesReturn.get(String(id))) as SalesReturnDetail;
        if (detail.capabilities?.update?.allowed !== true) {
          messageApi.warning(t('app.kuaizhizao.salesReturn.editNotAllowed'));
          leaveSalesReturnFormPage();
          return;
        }
        setEditingId(id);
        setEditingDetail(detail);
        updateSelectedWarehouseId(detail.warehouse_id ?? null);
        const rt = detail.return_time ? dayjs(detail.return_time) : dayjs();
        formRef.current?.resetFields?.();
        formRef.current?.setFieldsValue({
          customer_id: detail.customer_id,
          customer_name: detail.customer_name,
          warehouse_id: detail.warehouse_id,
          warehouse_name: detail.warehouse_name,
          return_time: rt,
          return_reason: detail.return_reason,
          return_type: detail.return_type,
          shipping_method: detail.shipping_method,
          currency_code: String(detail.currency_code || 'CNY').trim().toUpperCase() || 'CNY',
          exchange_rate: Number(detail.exchange_rate ?? 1) || 1,
          notes: detail.notes,
          attachments: mapAttachmentsToUploadList(detail.attachments),
          items: (detail.items || []).map((it) => ({
            material_id: it.material_id,
            material_code: it.material_code,
            material_name: it.material_name,
            return_quantity: it.return_quantity,
            unit_price: it.unit_price,
            batch_number: it.batch_number,
            serial_numbers: Array.isArray((it as { serial_numbers?: unknown }).serial_numbers)
              ? (it as { serial_numbers: unknown[] }).serial_numbers
                  .map((s) => String(s ?? '').trim())
                  .filter(Boolean)
              : undefined,
            location_code: it.location_code,
            notes: it.notes,
            sales_delivery_item_id: it.sales_delivery_item_id,
            material_spec: (it as { material_spec?: string }).material_spec,
            material_unit:
              (it as { material_unit?: string }).material_unit ??
              t('app.kuaizhizao.salesReturn.defaultUnit'),
          })),
        });
        const rawItems = formRef.current?.getFieldValue('items');
        if (Array.isArray(rawItems) && rawItems.length) {
          const enriched = await enrichInboundFormItemsTracking(rawItems as Record<string, unknown>[]);
          formRef.current?.setFieldValue('items', enriched);
        }
        const fieldFormValues = await loadSalesReturnFormFieldValues(id);
        formRef.current?.setFieldsValue(fieldFormValues);
      } catch {
        messageApi.error(t('app.kuaizhizao.salesReturn.loadDetailFailed'));
        leaveSalesReturnFormPage();
      } finally {
        setFormPageLoading(false);
      }
    },
    [
      leaveSalesReturnFormPage,
      loadSalesReturnFormFieldValues,
      messageApi,
      t,
      updateSelectedWarehouseId,
    ],
  );

  const initSalesReturnCreateForm = useCallback(() => {
    setEditingId(null);
    setEditingDetail(null);
    resetSalesReturnFormFieldValues();
    resetSelectedWarehouseId();
    formRef.current?.resetFields?.();
    const pending = pendingCreateFormValuesRef.current;
    if (pending) {
      pendingCreateFormValuesRef.current = null;
      formRef.current?.setFieldsValue(pending);
      const warehouseId = pending.warehouse_id;
      if (warehouseId != null && warehouseId !== '') {
        updateSelectedWarehouseId(Number(warehouseId));
      }
      return;
    }
    formRef.current?.setFieldsValue({
      return_time: dayjs(),
      items: [{ return_quantity: 1, unit_price: 0 }],
    });
  }, [
    resetSalesReturnFormFieldValues,
    resetSelectedWarehouseId,
    updateSelectedWarehouseId,
  ]);

  useEffect(() => {
    if (!isFormPage) {
      formPageInitKeyRef.current = null;
      return;
    }
    const initKey = isCreatePage ? 'create' : `edit:${editRouteId}`;
    if (formPageInitKeyRef.current === initKey) return;
    formPageInitKeyRef.current = initKey;
    if (isCreatePage) {
      initSalesReturnCreateForm();
      return;
    }
    if (editRouteId != null) {
      void loadSalesReturnEditForm(editRouteId);
    }
  }, [
    editRouteId,
    initSalesReturnCreateForm,
    isCreatePage,
    isFormPage,
    loadSalesReturnEditForm,
  ]);

  // 处理批量删除
  const handleDelete = async (keys: React.Key[]) => {
    if (!keys || keys.length === 0) return;
    const rows = keys
      .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
      .filter((row): row is SalesReturn => row != null);
    const deletable = rows.filter((row) => row.capabilities?.delete?.allowed === true);
    if (deletable.length === 0) {
      const blocked = rows.find((row) => row.capabilities?.delete?.reason);
      messageApi.warning(
        salesReturnCapabilityReasonMessage(blocked?.capabilities?.delete?.reason, t)
          || t('common.deleteFailed'),
      );
      return;
    }
    if (deletable.length < rows.length) {
      messageApi.warning(t('app.kuaizhizao.salesReturn.batchDeletePartialSkipped'));
    }
    try {
      for (const row of deletable) {
        await warehouseApi.salesReturn.delete(String(row.id));
      }
      messageApi.success(t('app.kuaizhizao.salesReturn.batchDeleteSuccess', { count: deletable.length }));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('common.deleteFailed'));
    }
  };

  // 表单提交处理
  const onFinish = async (values: any) => {
    try {
      const { customData, standardValues } = extractSalesReturnFormValues(values);
      const formItems = formRef.current?.getFieldValue('items');
      const itemsPayload = buildSalesReturnItemsPayload(
        Array.isArray(formItems) ? formItems : standardValues.items,
      );
      if (itemsPayload.some((line) => !(line.return_quantity > 0))) {
        messageApi.warning(t('app.kuaizhizao.purchaseReturn.returnQuantityRequired'));
        return;
      }
      const materialMeta = await loadConfirmPreviewMaterialMeta(
        itemsPayload
          .filter((line) => line.material_id != null && Number(line.material_id) > 0)
          .map((line) => ({
            id: Number(line.material_id),
            material_id: Number(line.material_id),
            material_code: line.material_code,
          })),
      );
      for (const line of itemsPayload) {
        const material = line.material_code || line.material_name || '-';
        const mid = Number(line.material_id);
        const meta = materialMeta[mid];
        if (isMaterialSerialEntryEnabled(trackingFlags, meta?.serialManaged)) {
          const serials = Array.isArray(line.serial_numbers) ? line.serial_numbers : [];
          const expected = Math.floor(Number(line.return_quantity) || 0);
          if (expected > 0 && serials.length !== expected) {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.entry.serialCountMismatch', {
                material,
                required: expected,
                actual: serials.length,
              }),
            );
            return;
          }
        }
      }
      const returnTime =
        standardValues.return_time && typeof standardValues.return_time.format === 'function'
          ? standardValues.return_time.format('YYYY-MM-DD')
          : standardValues.return_time;
      const customerName = resolveSalesReturnSnapshotName(standardValues.customer_name);
      const warehouseName = resolveSalesReturnSnapshotName(standardValues.warehouse_name);
      if (!standardValues.customer_id || !customerName) {
        messageApi.warning(t('app.kuaizhizao.salesReturn.selectCustomer'));
        return;
      }
      if (!standardValues.warehouse_id || !warehouseName) {
        messageApi.warning(t('app.kuaizhizao.salesReturn.selectWarehouse'));
        return;
      }
      const saveId = editingId ?? editRouteId;
      let recordId: number | undefined;
      if (saveId) {
        const detail = editingDetail;
        if (!detail?.capabilities?.update?.allowed) {
          messageApi.warning(t('app.kuaizhizao.salesReturn.editNotAllowed'));
          return;
        }
        await warehouseApi.salesReturn.update(String(saveId), {
          customer_id: standardValues.customer_id,
          customer_name:
            customerName || resolveSalesReturnSnapshotName(detail.customer_name),
          warehouse_id: standardValues.warehouse_id,
          warehouse_name:
            warehouseName || resolveSalesReturnSnapshotName(detail.warehouse_name),
          return_time: returnTime,
          return_reason: standardValues.return_reason ?? null,
          return_type: standardValues.return_type ?? detail.return_type ?? '质量问题',
          shipping_method: standardValues.shipping_method ?? null,
          tracking_number: detail.tracking_number ?? null,
          shipping_address: detail.shipping_address ?? null,
          currency_code: String(standardValues.currency_code || detail.currency_code || 'CNY').trim().toUpperCase() || 'CNY',
          exchange_rate: Number(standardValues.exchange_rate ?? detail.exchange_rate ?? 1) || 1,
          notes: standardValues.notes ?? null,
          attachments: normalizeDocumentAttachments(standardValues.attachments),
          sales_delivery_id: detail.sales_delivery_id ?? null,
          sales_delivery_code: detail.sales_delivery_code ?? null,
          sales_order_id: detail.sales_order_id ?? null,
          sales_order_code: detail.sales_order_code ?? null,
          status: detail.status,
          items: itemsPayload,
        });
        recordId = saveId;
        messageApi.success(t('app.kuaizhizao.salesReturn.updateSuccess'));
      } else {
        const created = await warehouseApi.salesReturn.create({
          ...standardValues,
          customer_name: customerName,
          warehouse_name: warehouseName,
          return_time: returnTime,
          attachments: normalizeDocumentAttachments(standardValues.attachments),
          items: itemsPayload,
        });
        recordId = (created as any)?.id;
        messageApi.success(t('app.kuaizhizao.salesReturn.createSuccess'));
      }
      if (recordId != null) {
        await saveSalesReturnCustomFieldValues(recordId, customData);
      }
      resetSalesReturnFormFieldValues();
      setEditingId(null);
      setEditingDetail(null);
      resetSelectedWarehouseId();
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      formPageInitKeyRef.current = null;
      leaveSalesReturnFormPage();
    } catch (error: any) {
      messageApi.error(error.message || t('common.operationFailed'));
    }
  };

  // 产品选择器追加明细
  const appendItemsFromMaterials = (materials: Material[]) => {
    const currentItems = formRef.current?.getFieldValue('items') || [];
    const startIndex = currentItems.length;
    const newItems = materials.map((m) => ({
      material_id: m.id,
      material_code: m.mainCode,
      material_name: m.name,
      material_spec: m.specification,
      material_unit: m.baseUnit,
      return_quantity: 1,
      unit_price: m.defaults?.defaultSalePrice ?? 0,
    }));
    formRef.current?.setFieldsValue({
      items: [...currentItems, ...newItems],
    });
    newItems.forEach((_, offset) => {
      const idx = startIndex + offset;
      const mat = materials[offset];
      if (mat) {
        void applySalesDocumentLineMaterialPricing(formRef.current, idx, mat, {
          asOfField: 'return_time',
        });
      }
    });
    setMaterialPickerOpen(false);
  };

  const handleListImport = async (data: any[][]) => {
    if (!data || data.length < 2) {
      messageApi.warning(t('app.kuaizhizao.quotation.importDataInvalid'));
      return;
    }
    const rows = (data.slice(2) as any[][]).filter((row) =>
      row?.some((c) => c != null && String(c).trim() !== ''),
    );
    if (rows.length === 0) {
      messageApi.warning(t('app.kuaizhizao.quotation.noImportRows'));
      return;
    }

    try {
      const [materialsRes, warehousesRes] = await Promise.all([
        loadMaterialFormReferenceList(KUAIZHIZAO_DOC_HOST.salesReturn),
        masterWarehouseApi.list({ limit: 1000, is_active: true }),
      ]);
      const { resolveFactoryImportHeaderIndexMap } = await import(
        '../../../../../utils/spreadsheetImportTemplate'
      );
      const headers = (data[0] || []).map((h: unknown) => String(h || '').trim());
      const matColIdx =
        resolveFactoryImportHeaderIndexMap(headers, salesReturnListImportTemplate.importHeaderMap)
          .material ?? -1;
      const materials = await resolveMaterialsByCodesForImport(
        collectImportMaterialCodes(rows, matColIdx),
        materialsRes ?? [],
      );
      const warehouses = (warehousesRes as any)?.items ?? (Array.isArray(warehousesRes) ? warehousesRes : []);

      const { errors, items: toImport } = parseDocumentReturnListImport(data, {
        t,
        importHeaderMap: salesReturnListImportTemplate.importHeaderMap,
        partnerField: 'customer',
        partners: customerList,
        warehouses,
        materials,
        defaultUnit: t('app.kuaizhizao.salesReturn.defaultUnit'),
        defaultReturnType: 'OTHER',
        parseDict: salesReturnImportDictBag.parseDict,
      });

      if (errors.length > 0) {
        getAntdModal().warning({
          title: t('app.kuaizhizao.quotation.validationFailed'),
          width: 600,
          content: (
            <div>
              <p>{t('app.master-data.validationFailedIntro')}</p>
              <List
                size="small"
                dataSource={errors}
                renderItem={(item) => (
                  <List.Item>
                    <Typography.Text type="danger">
                      {t('app.kuaizhizao.quotation.importRowError', {
                        row: item.row,
                        message: item.message,
                      })}
                    </Typography.Text>
                  </List.Item>
                )}
              />
            </div>
          ),
        });
        return;
      }

      if (toImport.length === 0) {
        messageApi.warning(t('app.kuaizhizao.quotation.noImportData'));
        return;
      }

      const result = await importInChunksViaPerItemCreate({
        items: toImport,
        createOne: async (item, _index) =>
          warehouseApi.salesReturn.create({
            return_code: item.return_code,
            customer_id: item.partner_id,
            customer_name: item.partner_name,
            warehouse_id: item.warehouse_id,
            warehouse_name: item.warehouse_name,
            return_time: item.return_time,
            return_reason: item.return_reason,
            return_type: item.return_type,
            shipping_method: item.shipping_method,
            notes: item.notes,
            items: item.items,
          }),
        title: t('app.kuaizhizao.salesReturn.listImport.importing'),
        chunkSize: 100,
        concurrency: 4,
      });

      if (result.failureCount > 0) {
        getAntdModal().warning({
          title: t('app.kuaizhizao.quotation.importPartialTitle'),
          width: 600,
          content: (
            <div>
              <p>
                <strong>
                  {t('app.kuaizhizao.quotation.importResult', {
                    success: result.successCount,
                    failed: result.failureCount,
                  })}
                </strong>
              </p>
              {result.errors.length > 0 && (
                <List
                  size="small"
                  dataSource={result.errors}
                  renderItem={(e) => (
                    <List.Item>
                      <Typography.Text type="danger">
                        {t('app.kuaizhizao.quotation.importRowError', {
                          row: e.row,
                          message: e.error,
                        })}
                      </Typography.Text>
                    </List.Item>
                  )}
                />
              )}
            </div>
          ),
        });
      } else {
        messageApi.success(
          t('app.kuaizhizao.quotation.importSuccess', { count: result.successCount }),
        );
      }
      if (result.successCount > 0) {
        invalidateMenuBadgeCounts();
    actionRef.current?.reload();
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('common.importFailed'));
    }
  };

  // Excel导入处理
  const handleImport = (data: any[]) => {
    const materialCodeKeys = [
      t('app.kuaizhizao.salesReturn.import.materialCode'),
      t('app.kuaizhizao.salesOrder.materialCode'),
      '产品编号',
    ];
    const unitKeys = [
      t('common.unit'),
      t('common.unit'),
      '单位',
    ];
    const returnQuantityKeys = [
      t('app.kuaizhizao.salesReturn.import.returnQuantity'),
      '退货数量',
    ];
    const unitPriceKeys = [
      t('app.kuaizhizao.salesReturn.import.unitPrice'),
      t('app.kuaizhizao.salesOrder.unitPrice', documentCurrencyTitleVars(undefined, t)),
      '单价',
    ];
    const batchNumberKeys = [
      t('app.kuaizhizao.salesReturn.import.batchNumber'),
      '批次号',
    ];
    const locationKeys = [
      t('app.kuaizhizao.salesReturn.import.location'),
      '库位',
    ];
    const notesKeys = [
      t('common.remark'),
      t('common.remark'),
      '备注',
    ];
    const currentItems = formRef.current?.getFieldValue('items') || [];
    const newItems = data.map((row) => ({
      material_code: getImportRowValue(row, materialCodeKeys),
      material_unit:
        getImportRowValue(row, unitKeys) || t('app.kuaizhizao.salesReturn.defaultUnit'),
      return_quantity: Number(getImportRowValue(row, returnQuantityKeys) ?? 1),
      unit_price: Number(getImportRowValue(row, unitPriceKeys) ?? 0),
      batch_number: getImportRowValue(row, batchNumberKeys),
      location_code: getImportRowValue(row, locationKeys),
      notes: getImportRowValue(row, notesKeys),
    }));
    formRef.current?.setFieldsValue({
      items: [...currentItems, ...newItems]
    });
    setImportModalVisible(false);
  };

  const detailBasicColumns = useMemo<ProDescriptionsItemProps<SalesReturnDetail>[]>(
    () =>
      alignDescriptionColumns([
      {
        title: t('app.kuaizhizao.salesReturn.colReturnCode'),
        dataIndex: 'return_code',
        render: (_, record) =>
          record.return_code ? (
            <Typography.Text copyable={{ text: record.return_code }}>{record.return_code}</Typography.Text>
          ) : (
            '-'
          ),
      },
      {
        title: t('app.kuaizhizao.salesReturn.colSalesDeliveryCode'),
        dataIndex: 'sales_delivery_code',
      },
      {
        title: t('app.kuaizhizao.salesReturn.colSalesOrderCode'),
        dataIndex: 'sales_order_code',
      },
      {
        title: t('app.kuaizhizao.salesReturn.customer'),
        dataIndex: 'customer_name',
        render: (_, record) =>
          renderDocumentPartyNameDisplay(record.customer_name, SALES_RETURN_RESOURCE, 'customer_name'),
      },
      {
        title: t('app.kuaizhizao.salesReturn.colWarehouse'),
        dataIndex: 'warehouse_name',
      },
      {
        title: t('app.kuaizhizao.quotation.form.currency'),
        dataIndex: 'currency_code',
        render: (_, record) =>
          String(record.currency_code || 'CNY').trim().toUpperCase() || 'CNY',
      },
      {
        title: t('app.kuaizhizao.salesReturn.returnReason'),
        dataIndex: 'return_reason',
      },
      {
        title: t('app.kuaizhizao.salesReturn.returnType'),
        dataIndex: 'return_type',
      },
      {
        title: t('app.kuaizhizao.salesReturn.totalQuantity'),
        dataIndex: 'total_quantity',
        render: (_, record) => formatQuantity(record.total_quantity),
      },
      {
        title: t('app.kuaizhizao.salesReturn.totalAmount'),
        dataIndex: 'total_amount',
        render: (_, record) =>
          renderDocumentAmountDisplay(
            record.total_amount,
            SALES_RETURN_RESOURCE,
            'total_amount',
            record.currency_code,
          ),
      },
      {
        title: t('app.kuaizhizao.salesReturn.returnTime'),
        dataIndex: 'return_time',
        valueType: 'dateTime',
      },
      {
        title: t('app.kuaizhizao.salesReturn.returner'),
        dataIndex: 'returner_name',
      },
      {
        title: t('common.remark'),
        dataIndex: 'notes',
        span: 3,
      },
    ] as ProDescriptionsItemProps<SalesReturnDetail>[]),
    [t],
  );

  const detailCollaboration = useMemo(() => {
    if (!returnDetail) return undefined;
    const lifecycle = getSalesReturnLifecycle(returnDetail as any, t);
    const mainStages = lifecycle.mainStages ?? [];
    if (!mainStages.length) return undefined;
    return (
      <UniLifecycleStepper
        steps={mainStages}
        status={lifecycle.status}
        showLabels
        nextStepSuggestions={lifecycle.nextStepSuggestions}
        hideNextStepSuggestions
      />
    );
  }, [returnDetail, t]);

  const _detailTableColumnsDisabled: ProColumns<SalesReturnItemRow>[] = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.salesReturn.colCustomerReturnCode'),
        key: 'return_code',
        dataIndex: 'return_code',
        width: 240,
        minWidth: 240,
        uniTableKeepWidth: true,
        uniTablePrimaryFlex: false,
        resizable: false,
        fixed: 'left',
        hideInSearch: false,
        fieldProps: { placeholder: t('app.kuaizhizao.salesReturn.colReturnCode') },
        render: (_, record) => {
          const party = resolveDocumentStackedPartyPrimary(SALES_RETURN_RESOURCE, record);
          return (
            <UniTableStackedPrimaryCell
              primary={party?.primary ?? String(record.customer_name ?? '')}
              primaryContent={party?.primaryContent}
              secondary={String(record.return_code ?? '')}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.salesReturn.colReturnCode'),
        dataIndex: 'return_code',
        hideInTable: true,
      },
      {
        title: t('app.kuaizhizao.salesReturn.customer'),
        dataIndex: 'customer_id',
        hideInTable: true,
        valueType: 'select',
        fieldProps: {
          showSearch: true,
          filterOption: false,
          placeholder: t('app.kuaizhizao.salesReturn.customer'),
        },
        debounceTime: 300,
        request: async ({ keyWords }) => {
          const res = await searchReferenceDisplay({
            resource: 'master-data:supply-chain:customer',
            hostResource: SALES_RETURN_RESOURCE,
            keyword: typeof keyWords === 'string' ? keyWords.trim() : undefined,
            pageSize: 20,
          });
          return referenceDisplayToIdOptions(res.items);
        },
      },
      {
        title: t('app.kuaizhizao.salesOrder.materialName'),
        key: 'material_display',
        dataIndex: 'material_name',
        // 明细视图：物料叠列为 RemainderFlex（无头表明细预览列）
        minWidth: 160,
        uniTablePrimaryFlex: true,
        uniTableRemainderFlex: true,
        resizable: false,
        ellipsis: false,
        hideInSearch: true,
        render: (_, record) => (
          <MaterialStackedCell
            material_name={record.material_name}
            material_code={record.material_code}
            material_spec={record.material_spec}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.salesOrder.materialCode'),
        dataIndex: 'material_code',
        hideInTable: true,
        hideInSearch: true,
      },
      {
        title: t('app.kuaizhizao.salesReturn.returnQuantity'),
        dataIndex: 'return_quantity',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        render: (val: unknown, record) => (
          <QuantityWithUnitDisplay quantity={val} unit={record.material_unit} />
        ),
      },
      {
        title: t('app.kuaizhizao.salesReturn.unitPrice'),
        dataIndex: 'unit_price',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        render: (_, record) =>
          renderDocumentAmountDisplay(
            record.unit_price,
            SALES_RETURN_RESOURCE,
            'unit_price',
            record.currency_code,
          ),
      },
      {
        title: t('app.kuaizhizao.salesReturn.totalAmount'),
        dataIndex: 'total_amount',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        render: (_, record) =>
          renderDocumentAmountDisplay(
            record.total_amount,
            SALES_RETURN_RESOURCE,
            'total_amount',
            record.currency_code,
          ),
      },
      {
        title: t('app.kuaizhizao.salesReturn.batchNumber'),
        dataIndex: 'batch_number',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        ellipsis: true,
      },
      {
        title: t('app.kuaizhizao.warehouseCommon.colSerialNo'),
        dataIndex: 'serial_numbers',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (val: unknown) => {
          const list = Array.isArray(val) ? val : [];
          return list.length
            ? t('app.kuaizhizao.warehouseInbound.detail.serialCount', { count: list.length })
            : '—';
        },
      },
      {
        title: t('app.kuaizhizao.salesReturn.location'),
        dataIndex: 'location_code',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        ellipsis: true,
      },
      {
        title: t('app.kuaizhizao.salesReturn.colWarehouse'),
        dataIndex: 'warehouse_name',
        width: 140,
        minWidth: 140,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
      },
      {
        title: t('app.kuaizhizao.salesReturn.returnTime'),
        dataIndex: 'return_time',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, record) =>
          record.return_time ? formatDateTime(record.return_time, 'YYYY-MM-DD HH:mm') : '-',
      },
      {
        title: t('app.kuaizhizao.salesReturn.colLifecycle'),
        dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
        key: 'lifecycle',
        fixed: 'right',
        hideInSearch: false,
        valueType: 'select',
        valueEnum: salesReturnLifecycleValueEnum,
        render: (_, record) => (
          <ListUniLifecycleCell lifecycle={getSalesReturnLifecycle(record as SalesReturn, t)} />
        ),
      },
    ],
    [salesReturnLifecycleValueEnum, t],
  );

  const salesReturnTraceDocument = useMemo(() => {
    if (returnDetail?.id == null) return null;
    return {
      documentType: 'sales_return',
      documentId: returnDetail.id,
      selfDocumentId: returnDetail.id,
      renderBriefActions: (doc: Parameters<typeof WarehouseTraceBriefPrimaryActions>[0]['doc']) => (
        <WarehouseTraceBriefPrimaryActions
          doc={doc}
          t={t}
          navigate={navigate}
          closeDrawer={() => {
            setDetailDrawerVisible(false);
            setReturnDetail(null);
          }}
        />
      ),
    };
  }, [navigate, returnDetail?.id, t]);

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    detailBasicColumns.filter((col) => {
                    if (col.dataIndex !== 'notes') return true;
                    return String(returnDetail?.notes ?? '').trim().length > 0;
                  }),
                  returnDetail,
    'sales_return',
  );

  const salesReturnAttachments = documentAttachmentsFromRecord(returnDetail);
  const showSalesReturnAttachments =
    Boolean(returnDetail) && hasDocumentAttachments(salesReturnAttachments);


  const submitSalesReturnForm = useCallback(() => {
    void formRef.current?.submit?.();
  }, []);

  useSubmitShortcut(submitSalesReturnForm, isFormPage);

  const salesReturnFormColSpans = useMemo(() => salesFormEqualColSpans(5), []);
  const salesReturnFifthCol = useCallback(
    (slotIndex: number) => ({ span: salesReturnFormColSpans[slotIndex] }),
    [salesReturnFormColSpans],
  );

  const renderSalesReturnFormFields = () => (
    <>
      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionBasic')}>
        <div className="document-form-untitled-groups">
          <div className="document-form-untitled-group">
            <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
              <Col {...salesReturnFifthCol(0)}>
                <ProForm.Item
                  name="customer_id"
                  label={t('app.kuaizhizao.salesReturn.customer')}
                  rules={[{ required: true, message: t('app.kuaizhizao.salesReturn.selectCustomer') }]}
                >
                  <CustomerSelectDropdown
                    hostResource={SALES_RETURN_RESOURCE}
                    placeholder={t('app.kuaizhizao.salesReturn.selectCustomer')}
                    style={{ width: '100%' }}
                    onCustomerPick={(customer) => {
                      const name = customer
                        ? resolveSalesReturnSnapshotName(
                            (customer as { name?: unknown; customer_name?: unknown }).name ??
                              (customer as { customer_name?: unknown }).customer_name,
                          )
                        : '';
                      formRef.current?.setFieldsValue({ customer_name: name });
                      const items = normalizeFormListItems<Record<string, unknown>>(
                        formRef.current?.getFieldValue('items'),
                      );
                      items.forEach((_, idx) => {
                        void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, idx, {
                          asOfField: 'return_time',
                        });
                      });
                    }}
                  />
                </ProForm.Item>
                <ProFormText name="customer_name" hidden />
              </Col>
              <Col {...salesReturnFifthCol(1)}>
                <UniWarehouseSelect
                  name="warehouse_id"
                  label={t('app.kuaizhizao.salesReturn.returnWarehouse')}
                  placeholder={t('app.kuaizhizao.salesReturn.selectWarehouse')}
                  required
                  onChange={(value, wh) => {
                    formRef.current?.setFieldsValue({ warehouse_name: (wh as any)?.name ?? '' });
                    updateSelectedWarehouseId(value);
                  }}
                  rules={[{ required: true, message: t('app.kuaizhizao.salesReturn.selectWarehouse') }]}
                />
                <ProFormText name="warehouse_name" hidden />
              </Col>
              <Col {...salesReturnFifthCol(2)}>
                <ProFormDatePicker
                  name="return_time"
                  label={t('app.kuaizhizao.salesReturn.returnDate')}
                  required
                  fieldProps={{
                    style: { width: '100%' },
                    onChange: () => {
                      const items = normalizeFormListItems<Record<string, unknown>>(
                        formRef.current?.getFieldValue('items'),
                      );
                      items.forEach((_, idx) => {
                        void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, idx, {
                          asOfField: 'return_time',
                        });
                      });
                    },
                  }}
                  initialValue={dayjs()}
                />
              </Col>
              <Col {...salesReturnFifthCol(3)}>
                <ProFormSelect
                  name="return_reason"
                  label={t('app.kuaizhizao.salesReturn.returnReason')}
                  placeholder={t('app.kuaizhizao.salesReturn.selectReturnReason')}
                  options={returnReasonOptions}
                  fieldProps={{ showSearch: true, allowClear: true, loading: dictOptionsLoading }}
                />
              </Col>
              <Col {...salesReturnFifthCol(4)}>
                <ProFormSelect
                  name="return_type"
                  label={t('app.kuaizhizao.salesReturn.returnType')}
                  placeholder={t('app.kuaizhizao.salesReturn.selectReturnType')}
                  options={returnTypeOptions}
                  fieldProps={{ showSearch: true, allowClear: true, loading: dictOptionsLoading }}
                />
              </Col>
            </Row>
            <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
              <Col {...salesReturnFifthCol(0)}>
                <ProFormSelect
                  name="shipping_method"
                  label={t('app.kuaizhizao.salesOrder.shippingMethod')}
                  placeholder={t('app.kuaizhizao.salesReturn.selectShippingMethod')}
                  options={shippingMethodOptions}
                  fieldProps={{ showSearch: true, allowClear: true, loading: dictOptionsLoading }}
                />
              </Col>
            </Row>
          </div>
        </div>
        <ProFormText name="currency_code" hidden initialValue="CNY" />
        <ProForm.Item name="exchange_rate" hidden initialValue={1}>
          <InputNumber />
        </ProForm.Item>
        <CustomFieldsFormSection
          customFields={salesReturnFormCustomFields}
          customFieldValues={salesReturnFormCustomFieldValues}
          gridColumns={4}
        />
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionLines')}>
        <DocumentDetailTableStyles />
        <UniTableDetail
          name="items"
          title={t('app.kuaizhizao.salesReturn.itemsTitle')}
          required
          requiredMessage={t('app.kuaizhizao.salesReturn.itemsRequired')}
          headerExtra={(
            <Space size={8}>
              <Button
                type="default"
                icon={<ImportOutlined />}
                onClick={() => setImportModalVisible(true)}
              >
                {t('app.kuaizhizao.salesReturn.importItems')}
              </Button>
              <Button
                type="default"
                icon={<PlusOutlined />}
                onClick={() => {
                  const items = [...(formRef.current?.getFieldValue('items') ?? [])];
                  items.push({ return_quantity: 1, unit_price: 0 });
                  formRef.current?.setFieldsValue({ items });
                }}
              >
                {t('common.addDetail')}
              </Button>
              <Button
                type="default"
                icon={<AppstoreAddOutlined />}
                onClick={() => setMaterialPickerOpen(true)}
              >
                {t('app.kuaizhizao.sales.common.productBatchSelect')}
              </Button>
            </Space>
          )}
          columns={[
                    /* 物料组 */
                    {
                      title: productColumnTitle,
                      dataIndex: 'material_id',
                      width: DOCUMENT_DETAIL_COL_WIDTH.material,
                      ...DOCUMENT_DETAIL_TEXT_COL,
                      render: (_: unknown, __: unknown, index: number) => (
                        <UniMaterialSelect
                          name={[index, 'material_id']}
                          label=""
                          placeholder={t('app.kuaizhizao.salesOrder.materialPickerTitle')}
                          required
                          size={DOCUMENT_DETAIL_CONTROL_SIZE}
                          listFieldKey={index}
                          listFieldName="items"
                          fillMapping={withMaterialLineFillMapping({ material_unit: 'baseUnit' })}
                          sourceType={materialSourceType}
                          showAdvancedSearch
                          skipFuzzyPinyinClientFilter
                          onChange={(_v, material) => {
                            if (!material || !formRef.current) return;
                            void applySalesDocumentLineMaterialPricing(formRef.current, index, material, {
                              asOfField: 'return_time',
                            });
                            const meta = readMaterialTrackingFromPicker(material as unknown as Record<string, unknown>);
                            if (meta) {
                              applyMaterialTrackingToFormRow(
                                (name, value) => formRef.current!.setFieldValue(name, value),
                                'items',
                                index,
                                meta,
                              );
                              formRef.current.setFieldValue(
                                ['items', index, 'serial_managed'],
                                isMaterialSerialEntryEnabled(trackingFlags, meta.serialManaged),
                              );
                            }
                          }}
                        />
                      ),
                    },
                    ...buildDocumentDetailSpecModelFormColumns(t),
                    /* 数量组 */
                    ...buildDocumentLineDualQuantityFormColumns({
                      t,
                      getForm: () => formRef.current,
                      quantityField: 'return_quantity',
                      unitField: 'material_unit',
                      scenario: 'sale',
                      quantityDecimals,
                      unitWidth: DOCUMENT_DETAIL_COL_WIDTH.unit,
                      quantityWidth: DOCUMENT_DETAIL_COL_WIDTH.quantity + 80,
                      controlSize: DOCUMENT_DETAIL_CONTROL_SIZE,
                      unitColumnSpread: DOCUMENT_DETAIL_TEXT_COL,
                      quantityColumnSpread: DOCUMENT_DETAIL_NUM_COL,
                      onAfterQuantityChange: (rowIndex) => {
                        void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, rowIndex, {
                          asOfField: 'return_time',
                          trigger: 'quantity',
                        });
                      },
                    }),
                    /* 仓库组 */
                    {
                      title: t('app.kuaizhizao.salesReturn.batchNumber'),
                      dataIndex: 'batch_number',
                      width: 200,
                      ...DOCUMENT_DETAIL_TEXT_COL,
                      render: (_: unknown, __: unknown, index: number) => (
                        <AntForm.Item
                          noStyle
                          shouldUpdate={(prev, cur) =>
                            prev?.customer_id !== cur?.customer_id ||
                            prev?.items?.[index]?.material_id !== cur?.items?.[index]?.material_id
                          }
                        >
                          {() => {
                            const customerId = formRef.current?.getFieldValue('customer_id');
                            const materialId = formRef.current?.getFieldValue(['items', index, 'material_id']);
                            const deliveryItemId = formRef.current?.getFieldValue([
                              'items',
                              index,
                              'sales_delivery_item_id',
                            ]);
                            return (
                              <>
                                <AntForm.Item name={[index, 'batch_number']} noStyle>
                                  <SalesReturnOutboundBatchSelect
                                    customerId={customerId}
                                    materialId={materialId}
                                    deliveryItemId={deliveryItemId}
                                    size={DOCUMENT_DETAIL_CONTROL_SIZE}
                                    onPick={(picked) => {
                                      const items = [...(formRef.current?.getFieldValue('items') ?? [])];
                                      const row = { ...(items[index] || {}) };
                                      row.batch_number = picked?.batch_number
                                        ? String(picked.batch_number)
                                        : undefined;
                                      row.sales_delivery_item_id = picked?.sales_delivery_item_id;
                                      items[index] = row;
                                      formRef.current?.setFieldsValue({ items });
                                    }}
                                  />
                                </AntForm.Item>
                                <AntForm.Item name={[index, 'sales_delivery_item_id']} hidden>
                                  <Input />
                                </AntForm.Item>
                              </>
                            );
                          }}
                        </AntForm.Item>
                      ),
                    },
                    buildDocumentDetailSerialNumberColumn({
                      t,
                      trackingFlags,
                      formRef,
                      messageApi,
                      quantityField: 'return_quantity',
                      generatingSerialIdx,
                      setGeneratingSerialIdx,
                    }),
                    {
                      title: t('app.kuaizhizao.salesReturn.location'),
                      dataIndex: 'location_code',
                      width: 180,
                      ...DOCUMENT_DETAIL_TEXT_COL,
                      render: (_: unknown, __: unknown, index: number) => (
                        <AntForm.Item name={[index, 'location_code']} noStyle>
                          <Select
                            options={locationOptions}
                            placeholder={selectedWarehouseId ? t('app.kuaizhizao.salesReturn.selectLocation') : t('app.kuaizhizao.salesReturn.selectWarehouseFirst')}
                            style={{ width: '100%' }}
                            size={DOCUMENT_DETAIL_CONTROL_SIZE}
                            showSearch
                            optionFilterProp="label"
                            allowClear
                            disabled={!selectedWarehouseId}
                          />
                        </AntForm.Item>
                      ),
                    },
                    /* 价格组 */
                    {
                      title: (
                        <AntForm.Item
                          noStyle
                          shouldUpdate={(prev: any, curr: any) => prev?.currency_code !== curr?.currency_code}
                        >
                          {({ getFieldValue }) =>
                            t(
                              'app.kuaizhizao.salesOrder.unitPrice',
                              documentCurrencyTitleVars(getFieldValue('currency_code'), t),
                            )
                          }
                        </AntForm.Item>
                      ),
                      dataIndex: 'unit_price',
                      width: DOCUMENT_DETAIL_COL_WIDTH.unitPrice,
                      ...DOCUMENT_DETAIL_NUM_COL,
                      render: (_: unknown, __: unknown, index: number) => (
                        <AntForm.Item
                          noStyle
                          shouldUpdate={(prev: any, curr: any) => prev?.currency_code !== curr?.currency_code}
                        >
                          {({ getFieldValue }) => {
                            const moneyPrefix = resolveDocumentCurrencyInputPrefix(getFieldValue('currency_code'));
                            return (
                              <AntForm.Item name={[index, 'unit_price']} noStyle>
                                <InputNumber
                                  size={DOCUMENT_DETAIL_CONTROL_SIZE}
                                  style={{ width: '100%' }}
                                  min={0}
                                  prefix={moneyPrefix}
                                />
                              </AntForm.Item>
                            );
                          }}
                        </AntForm.Item>
                      ),
                    },
                    /* 其他组 */
                    ...buildDocumentDetailPartnerMaterialFormColumns(t, 'customer'),
                  ]}
          disabledAdd
          initialValue={{ return_quantity: 1, unit_price: 0 }}
          tableProps={DOCUMENT_DETAIL_TABLE_PROPS}
        />
        <ProFormTextArea
          name="notes"
          label={t('common.remark')}
          placeholder={t('app.kuaizhizao.salesReturn.notesPlaceholder')}
          fieldProps={{ rows: 3 }}
        />
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionAttachments')} marginBottom={0}>
        <DocumentAttachmentsField category="sales_return_attachments" label={false} />
      </DetailDrawerSection>
    </>
  );

  if (isFormPage) {
    return (
      <>
        <DocumentFormPageLayout
          header={
            <>
              <Space align="center" size={8}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  aria-label={t('common.back')}
                  onClick={leaveSalesReturnFormPage}
                />
                <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
                  {isCreatePage
                    ? t('app.kuaizhizao.salesReturn.createTitle')
                    : t('app.kuaizhizao.salesReturn.editTitle')}
                </Typography.Title>
              </Space>
              <DocumentFormPageHeaderActions
                onCancel={leaveSalesReturnFormPage}
                onSaveDraft={submitSalesReturnForm}
                onPrimarySubmit={submitSalesReturnForm}
                isCreatePage={isCreatePage}
                showSaveDraft={false}
                canSubmitAfterSave={false}
                showCommitSubmit={false}
              />
            </>
          }
        >
          <Spin spinning={formPageLoading}>
            <div className="form-modal-content-inner">
              <ProForm
                formRef={formRef}
                layout="vertical"
                submitter={false}
                scrollToFirstError
                onFinish={onFinish}
              >
                {renderSalesReturnFormFields()}
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
        <UniMaterialBatchPicker
          open={materialPickerOpen}
          onCancel={() => setMaterialPickerOpen(false)}
          onConfirm={appendItemsFromMaterials}
        />
        <Suspense fallback={null}>
          <LazyUniImport
            visible={importModalVisible}
            onCancel={() => setImportModalVisible(false)}
            onConfirm={handleImport}
            title={t('app.kuaizhizao.salesReturn.importTitle')}
            headers={[
              t('app.kuaizhizao.salesReturn.import.materialCode'),
              t('common.unit'),
              t('app.kuaizhizao.salesReturn.import.returnQuantity'),
              t('app.kuaizhizao.salesReturn.import.unitPrice'),
              t('app.kuaizhizao.salesReturn.import.batchNumber'),
              t('app.kuaizhizao.salesReturn.import.location'),
              t('common.remark'),
            ]}
            exampleRow={[
              'MAT001',
              pickImportExampleValue(
                salesReturnLineUnitOptions,
                t('app.kuaizhizao.salesReturn.defaultUnit'),
              ),
              '10',
              '99.5',
              'B001',
              'A-01',
              '',
            ]}
            columnOptions={salesReturnLineImportColumnOptions}
          />
        </Suspense>
      </>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable
          columnPersistenceId={SALES_RETURN_LIST_PERSISTENCE_ID}
          headerTitle={t('app.kuaizhizao.salesReturn.title')}
          actionRef={actionRef}
          viewTypes={['table', 'help']}
          defaultViewType={viewTypeState === 'help' ? 'table' : viewTypeState}
          onViewTypeChange={(v) => {
            setViewTypeState(v as 'table' | 'help');
            setSelectedRowKeys([]);
            setTimeout(() => actionRef.current?.reload(), 0);
          }}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.salesReturn)}
          rowKey="id"
          columns={columns}
          onTableDataChange={(rows) => {
            if (dataViewModeRef.current === 'order') {
              tableRowsRef.current = rows as SalesReturn[];
            }
          }}
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          showAdvancedSearch={true}
          skipFuzzyPinyinClientFilter
          pinnedTabsField={LIST_LIFECYCLE_STAGE_FIELD}
          pinnedTabsValueEnum={salesReturnLifecycleValueEnum}
          showCreateButton={false}
          createButtonText={t('app.kuaizhizao.salesReturn.create')}
          onCreate={handleCreate}
          showImportButton={salesReturnPerms.canCreate}
          onImport={handleListImport}
          importHeaders={salesReturnListImportTemplate.importHeaders}
          importExampleRow={salesReturnListImportTemplate.importExampleRow}
          importColumnOptions={salesReturnListImportTemplate.importColumnOptions}
          importFieldMap={salesReturnListImportTemplate.importHeaderMap}
          toolBarRender={() => [
            <UniPullCreateToolbar
              key="create-sales-return-with-pull"
              compactKey="create-sales-return-with-pull"
              createIcon={<PlusOutlined />}
              createLabel={t('app.kuaizhizao.salesReturn.create')}
              onCreate={handleCreate}
              menuItems={[
                ...buildKuaizhizaoPullCreateMenuItems(t, [
                  {
                    key: 'pull-from-sales-delivery',
                    actionKey: 'sales_return.pull_from_sales_delivery',
                    onClick: openPullFromSalesDelivery,
                  },
                  {
                    key: 'pull-from-sales-order',
                    actionKey: 'sales_return.pull_from_sales_order',
                    onClick: openPullFromSalesOrder,
                  },
                ]),
                { type: 'divider', key: 'copy-selected-divider' },
                {
                  key: 'copy-selected',
                  label: t('app.kuaizhizao.salesReturn.copySelectedCreate'),
                  disabled: selectedReturnsForBatch.length !== 1,
                  onClick: () => void handleCopySelectedSalesReturn(),
                },
              ]}
            />,
            <UniBatchMenuButton
              key="sales-return-submit"
              selectedRowKeys={selectedRowKeys}
              menuItems={salesReturnToolbarAuditMenus.submitItems}
              buttonText={t('common.submit')}
            />,
            <UniBatchMenuButton
              key="sales-return-audit"
              selectedRowKeys={selectedRowKeys}
              menuItems={salesReturnToolbarAuditMenus.auditItems}
              buttonText={t('components.uniAction.audit')}
            />,
          ]}
          request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
            try {
              const apiParams = resolveSalesReturnListApiParams(
                params,
                sort,
                searchFormValues,
              ) as SalesReturnListParams;
              const response = await warehouseApi.salesReturn.list(apiParams);
              const list = response?.data ?? [];
              const enriched = meta?.purpose === 'prefetch'
                ? list
                : await enrichSalesReturnRecordsWithCustomFields(list);
              // 行缓存唯一真源：onTableDataChange（prefetch 会走本 request，禁止在此覆盖）
              if (dataViewModeRef.current === 'order') {
                return {
                  data: enriched,
                  success: true,
                  total: response?.total ?? enriched.length,
                };
              }
              const flatRows = flattenDocumentDetailRows<SalesReturn, SalesReturnItem>({
                headers: enriched,
                getHeaderId: (h) => h.id,
                getItems: (h) => h.items,
                buildRowKey: (h, item, index) =>
                  item?.id
                    ? `return-${h.id}-item-${item.id}`
                    : `return-${h.id}-idx-${index}`,
                mapItemRow: (h, item) => ({
                  ...item,
                  return_id: h.id ?? 0,
                  return_code: h.return_code,
                  customer_name: h.customer_name,
                  sales_delivery_code: h.sales_delivery_code,
                  sales_order_code: h.sales_order_code,
                  warehouse_name: h.warehouse_name,
                  return_time: h.return_time,
                  status: h.status,
                  review_status: h.review_status,
                  lifecycle: h.lifecycle,
                  capabilities: h.capabilities,
                  audit: h.audit,
                }),
                mapEmptyHeaderRow: (h) => ({
                  return_id: h.id ?? 0,
                  return_code: h.return_code,
                  customer_name: h.customer_name,
                  sales_delivery_code: h.sales_delivery_code,
                  sales_order_code: h.sales_order_code,
                  warehouse_name: h.warehouse_name,
                  return_time: h.return_time,
                  status: h.status,
                  review_status: h.review_status,
                  lifecycle: h.lifecycle,
                  capabilities: h.capabilities,
                  audit: h.audit,
                  material_code: '-',
                  material_name: '-',
                  return_quantity: 0,
                  unit_price: 0,
                  total_amount: 0,
                }),
              }) as SalesReturnItemRow[];
              return {
                data: flatRows,
                success: true,
                total: response?.total ?? enriched.length,
              };
            } catch {
              messageApi.error(t('app.kuaizhizao.salesReturn.listFailed'));
              return {
                data: [],
                success: false,
                total: 0,
              };
            }
          }}
          enableRowSelection
          rowSelectionGetCheckboxProps={(record) => ({
            disabled: !isSalesReturnRowSelectable(record),
          })}
          showDeleteButton
          deleteButtonText={t('common.delete')}
          onDelete={handleDelete}
          deleteConfirmTitle={(count) => t('app.kuaizhizao.salesReturn.confirmBatchDelete', { count })}
          toolBarActionsAfterDelete={[]}
          toolBarActionsAfterBatch={[
            <UniBatchMenuButton
              key="sales-return-batch-actions"
              selectedRowKeys={selectedRowKeys}
              menuItems={salesReturnToolbarBatchMenuItems}
              buttonText={t('components.uniBatch.batchActions')}
              appendAuditDetail={false}
            />,
            <UniCapabilityBatchButton
              key="sales-return-confirm"
              selectedRowKeys={selectedRowKeys}
              selectedRecords={selectedReturnsForBatch}
              capabilityKey="confirm"
              permAllowed={salesReturnPerms.canAction?.('execute') ?? false}
              batchAllowed={salesReturnBatchConfirmAllowed}
              onRun={(id) => warehouseApi.salesReturn.confirm(String(id))}
              notAllowedMessage={t('app.kuaizhizao.salesReturn.batchConfirmNotAllowed')}
              onSuccess={() => {
                setSelectedRowKeys([]);
                invalidateMenuBadgeCounts();
    actionRef.current?.reload();
              }}
              requireConfirm
              labels={{
                single: t('app.kuaizhizao.salesReturn.confirmReturn'),
                batch: t('app.kuaizhizao.salesReturn.batchConfirm'),
                singleConfirmTitle: t('app.kuaizhizao.salesReturn.confirmTitle'),
              }}
              icon={<CheckCircleOutlined />}
              size="medium"
              color="green"
              variant="solid"
            />,
            <UniCapabilityBatchButton
              key="sales-return-withdraw"
              selectedRowKeys={selectedRowKeys}
              selectedRecords={selectedReturnsForBatch}
              capabilityKey="withdraw"
              permAllowed={salesReturnPerms.canAction?.('revoke') ?? false}
              batchAllowed={salesReturnBatchWithdrawAllowed}
              onRun={(id) => warehouseApi.salesReturn.withdraw(String(id))}
              notAllowedMessage={t('app.kuaizhizao.salesReturn.batchWithdrawNotAllowed')}
              onSuccess={() => {
                setSelectedRowKeys([]);
                invalidateMenuBadgeCounts();
    actionRef.current?.reload();
              }}
              requireConfirm
              labels={{
                single: t('app.kuaizhizao.salesReturn.withdrawConfirm'),
                batch: t('app.kuaizhizao.salesReturn.batchWithdraw'),
              }}
              icon={<CopyOutlined />}
              size="medium"
              color="orange"
              variant="solid"
            />,
          ]}
          rightToolBarActionsBeforeExport={[
            <UniCapabilityBatchButton
              key="sales-return-print"
              selectedRowKeys={selectedRowKeys}
              selectedRecords={selectedReturnsForBatch}
              capabilityKey="print"
              permAllowed={salesReturnPerms.canPrint}
              batchAllowed={(records, perm) =>
                Boolean(perm) && records.some((record) => record.capabilities?.print?.allowed === true)
              }
              singleOnly
              onRun={async (id) => {
                openPrint({ documentType: 'sales_return', documentId: id });
              }}
              labels={{
                single: t('components.uniAction.print'),
                batch: t('components.uniAction.print'),
              }}
              icon={<PrinterOutlined />}
              size="medium"
            />,
          ]}
        />
      </ListPageTemplate>


      <UniPullQueryModal<SalesReturnOrderPullLine>
        open={pullFromSalesOrderQuery.open}
        title={pullFromSalesOrderAction.label}
        onCancel={pullFromSalesOrderQuery.closeModal}
        onOk={pullFromSalesOrderQuery.handleConfirm}
        rowKey="id"
        columns={pullSalesOrderColumns}
        dataSource={pullFromSalesOrderQuery.dataSource}
        loading={pullFromSalesOrderQuery.loading}
        confirmLoading={pullFromSalesOrderQuery.confirmLoading}
        selectionType={pullFromSalesOrderQuery.selectionType}
        selectedRowKeys={pullFromSalesOrderQuery.selectedRowKeys}
        selectedRows={pullFromSalesOrderQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesOrderQuery.handleSelectedRowKeysChange}
        searchDraft={pullFromSalesOrderQuery.searchDraft}
        onSearchDraftChange={pullFromSalesOrderQuery.setSearchDraft}
        onSearchApply={pullFromSalesOrderQuery.handleSearchApply}
        onSearchClear={pullFromSalesOrderQuery.handleSearchClear}
        appliedKeyword={pullFromSalesOrderQuery.appliedKeyword}
        searchPlaceholder={t('app.kuaizhizao.salesReturn.pull.searchPlaceholder')}
        filterExtra={(
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t('app.kuaizhizao.salesReturn.pull.sourceDocPlaceholder')}
            style={{ width: 220, flexShrink: 0 }}
            value={pullSourceOrderId}
            options={pullSourceOrderOptions}
            onChange={(value) => {
              const nextId = Number(value);
              const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
              pullSourceOrderIdRef.current = next;
              setPullSourceOrderId(next);
              pullFromSalesOrderQuery.handleSearchApply(
                pullFromSalesOrderQuery.appliedKeyword,
              );
            }}
          />
        )}
        getRowLabel={(row) =>
          [row.order_code, row.material_code].filter(Boolean).join(' ')
        }
        page={pullFromSalesOrderQuery.page}
        pageSize={pullFromSalesOrderQuery.pageSize}
        total={pullFromSalesOrderQuery.total}
        onPageChange={pullFromSalesOrderQuery.handlePageChange}
        isRowDisabled={pullFromSalesOrderQuery.isRowDisabled}
        scopeOptions={pullFromSalesOrderQuery.scopeOptions}
        scope={pullFromSalesOrderQuery.scope}
        onScopeChange={pullFromSalesOrderQuery.handleScopeChange}
        okText={t('app.kuaizhizao.salesReturn.pull.ok')}
      />

      <UniPullQueryModal<SalesReturnDeliveryPullLine>
        open={pullFromSalesDeliveryQuery.open}
        title={pullFromSalesDeliveryAction.label}
        onCancel={pullFromSalesDeliveryQuery.closeModal}
        onOk={pullFromSalesDeliveryQuery.handleConfirm}
        rowKey="id"
        columns={pullSalesDeliveryColumns}
        dataSource={pullFromSalesDeliveryQuery.dataSource}
        loading={pullFromSalesDeliveryQuery.loading}
        confirmLoading={pullFromSalesDeliveryQuery.confirmLoading}
        selectionType={pullFromSalesDeliveryQuery.selectionType}
        selectedRowKeys={pullFromSalesDeliveryQuery.selectedRowKeys}
        selectedRows={pullFromSalesDeliveryQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesDeliveryQuery.handleSelectedRowKeysChange}
        searchDraft={pullFromSalesDeliveryQuery.searchDraft}
        onSearchDraftChange={pullFromSalesDeliveryQuery.setSearchDraft}
        onSearchApply={pullFromSalesDeliveryQuery.handleSearchApply}
        onSearchClear={pullFromSalesDeliveryQuery.handleSearchClear}
        appliedKeyword={pullFromSalesDeliveryQuery.appliedKeyword}
        searchPlaceholder={t('app.kuaizhizao.salesReturn.pull.searchPlaceholder')}
        filterExtra={(
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t('app.kuaizhizao.salesReturn.pull.sourceDocPlaceholder')}
            style={{ width: 220, flexShrink: 0 }}
            value={pullSourceDeliveryId}
            options={pullSourceDeliveryOptions}
            onChange={(value) => {
              const nextId = Number(value);
              const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
              pullSourceDeliveryIdRef.current = next;
              setPullSourceDeliveryId(next);
              pullFromSalesDeliveryQuery.handleSearchApply(
                pullFromSalesDeliveryQuery.appliedKeyword,
              );
            }}
          />
        )}
        getRowLabel={(row) =>
          [row.delivery_code, row.material_code].filter(Boolean).join(' ')
        }
        page={pullFromSalesDeliveryQuery.page}
        pageSize={pullFromSalesDeliveryQuery.pageSize}
        total={pullFromSalesDeliveryQuery.total}
        onPageChange={pullFromSalesDeliveryQuery.handlePageChange}
        isRowDisabled={pullFromSalesDeliveryQuery.isRowDisabled}
        scopeOptions={pullFromSalesDeliveryQuery.scopeOptions}
        scope={pullFromSalesDeliveryQuery.scope}
        onScopeChange={pullFromSalesDeliveryQuery.handleScopeChange}
        okText={t('app.kuaizhizao.salesReturn.pull.ok')}
      />

      <DetailDrawerTemplate
        title={t('app.kuaizhizao.salesReturn.detailTitle', {
          suffix: returnDetail?.return_code ? ` - ${returnDetail.return_code}` : '',
        })}
        open={detailDrawerVisible}
        zIndex={returnDetailDrawerZIndex}
        onClose={() => {
          setDetailDrawerVisible(false);
          setReturnDetail(null);
          resetSalesReturnDetailFieldValues();
        }}
        size={DRAWER_CONFIG.HALF_WIDTH}
        extra={
          returnDetail?.id != null ? (
            <Space size="small">
              <UniWorkflowActions {...rowActionKind('skip')}
                record={returnDetail}
                entityName={t('app.kuaizhizao.salesReturn.entityName')}
                entityType="sales_return"
                auditNodeKey="sales_return"
                unifiedAudit
                resourcePrefix={SALES_RETURN_RESOURCE}
                statusField="status"
                reviewStatusField="review_status"
                draftStatuses={SR_WORKFLOW_DRAFT_STATUSES}
                pendingStatuses={SR_WORKFLOW_PENDING_STATUSES}
                approvedStatuses={SR_WORKFLOW_APPROVED_STATUSES}
                rejectedStatuses={SR_WORKFLOW_REJECTED_STATUSES}
                onSuccess={() => { void handleSalesReturnAuditSuccess(); }}
                confirmMessages={{
                  submit: isManualAuditEnabled(returnDetail.audit)
                    ? t('app.kuaizhizao.salesReturn.submitConfirmAudit')
                    : t('app.kuaizhizao.salesReturn.submitConfirmAuto'),
                }}
              />
              {!(
                returnDetail.capabilities?.print?.allowed === false ||
                !salesReturnPerms.canPrint
              ) ? (
                <Button
                  icon={<PrinterOutlined />}
                  onClick={() => openPrint({ documentType: 'sales_return', documentId: returnDetail.id! })}
                >
                  {t('components.uniAction.print')}
                </Button>
              ) : null}
              {isSalesReturnRefundEligible(returnDetail) && receiptRefundPerms.canCreate ? (
                <Button
                  {...rowActionCreateRefund('create')}
                  onClick={() => void handleCreateRefund(returnDetail)}
                />
              ) : null}
            </Space>
          ) : null
        }
        basic={
          returnDetail ? (
            <>
              <Descriptions
                column={3}
                size="small"
                items={timeconfigBasicItems}
              />
              {hasCustomFieldsDetailContent(salesReturnListCustomFields, salesReturnDetailCustomFieldValues) ? (
                <div style={{ marginTop: 16 }}>
                  <CustomFieldsDetailSection
                    customFields={salesReturnListCustomFields}
                    customFieldValues={salesReturnDetailCustomFieldValues}
                  />
                </div>
              ) : null}
            </>
          ) : undefined
        }
        collaboration={detailCollaboration}
        collaborationTitle={t('app.kuaizhizao.salesOrder.lifecycle')}
        collaborationAuditRecord={returnDetail}
        supplementary={
          showSalesReturnAttachments ? (
            <DocumentAttachmentsReadonly attachments={salesReturnAttachments} />
          ) : undefined
        }
        supplementaryTitle={
          showSalesReturnAttachments ? t('app.uniDetail.sectionAttachments') : undefined
        }
        supplementaryVisible={showSalesReturnAttachments}
        traceDocument={salesReturnTraceDocument}
        linesTitle={t('app.kuaizhizao.salesReturn.itemsInfo')}
        lines={
          returnDetail ? (
            <>
              <style>{`
                .sales-return-detail-items .ant-table-wrapper .ant-table-body,
                .sales-return-detail-items .ant-table-wrapper .ant-table-content {
                  overflow: visible !important;
                }
                .sales-return-detail-items .ant-table-thead > tr > th {
                  white-space: nowrap !important;
                }
              `}</style>
              {returnDetail.items && returnDetail.items.length > 0 ? (
                <div className="sales-return-detail-items" style={{ width: '100%', maxWidth: '100%', overflowX: 'auto', overflowY: 'hidden' }}>
                  <Table
                    size="small"
                    pagination={false}
                    tableLayout="fixed"
                    style={{ minWidth: 980 }}
                    columns={[
                      { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', width: 120 },
                      { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', width: 150 },
                      { title: t('app.kuaizhizao.salesReturn.returnQuantity'), dataIndex: 'return_quantity', width: 100, align: 'right', render: formatQuantity },
                      buildDocumentLineAuxQuantityDetailColumn({ t, width: 120 }),
                      {
                        title: t(
                          'app.kuaizhizao.salesOrder.unitPrice',
                          documentCurrencyTitleVars(returnDetail?.currency_code, t),
                        ),
                        dataIndex: 'unit_price',
                        width: 100,
                        align: 'right',
                        render: (text) =>
                          `${resolveDocumentCurrencyInputPrefix(returnDetail?.currency_code)}${text || 0}`,
                      },
                      {
                        title: t('app.kuaizhizao.salesReturn.amount'),
                        dataIndex: 'total_amount',
                        width: 100,
                        align: 'right',
                        render: (text) =>
                          `${resolveDocumentCurrencyInputPrefix(returnDetail?.currency_code)}${text || 0}`,
                      },
                      { title: t('app.kuaizhizao.salesReturn.import.batchNumber'), dataIndex: 'batch_number', width: 120 },
                      {
                        title: t('app.kuaizhizao.warehouseCommon.colSerialNo'),
                        dataIndex: 'serial_numbers',
                        width: 100,
                        render: (val: unknown) => {
                          const list = Array.isArray(val) ? val : [];
                          return list.length
                            ? t('app.kuaizhizao.warehouseInbound.detail.serialCount', { count: list.length })
                            : '—';
                        },
                      },
                      { title: t('app.kuaizhizao.salesReturn.location'), dataIndex: 'location_code', width: 100 },
                    ]}
                    dataSource={returnDetail.items}
                    rowKey="id"
                  />
                </div>
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.salesReturn.emptyItems')} />
              )}
            </>
          ) : undefined
        }
        timelineTitle={t('app.kuaizhizao.salesReturn.operationHistory')}
        timeline={
          returnDetail ? (
            <>
              {salesReturnTracking.loading && <Spin />}
              {salesReturnTracking.error && <Typography.Text type="danger">{salesReturnTracking.error}</Typography.Text>}
              {salesReturnTracking.data && <DocumentTrackingTimelineBody data={salesReturnTracking.data} />}
            </>
          ) : undefined
        }
      />
      {PrintModal}
    </>
  );
};

export default SalesReturnsPage;
