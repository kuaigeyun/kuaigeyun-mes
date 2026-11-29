/**
 * 收货通知单管理页面
 *
 * 采购通知仓库收货，不直接动库存。来源为采购订单。
 * 行为与发货通知单对齐：ProForm、Row/Col、Form.List、编号规则、UniWarehouseSelect、UniMaterialSelect。
 *
 * @author RiverEdge Team
 * @date 2026-02-22
 */

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { rowActionKind } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { LinkedDocumentCode } from '../../../../../components/linked-document-code';
import { ActionType, ProColumns, ProDescriptionsItemProps, ProForm, ProFormText, ProFormDatePicker, ProFormTextArea, ProFormItem } from '@ant-design/pro-components';
import {
  App,
  Button,
  Tag,
  Space,
  Modal,
  Table,
  Form as AntForm,
  Select,
  InputNumber,
  Input,
  Row,
  Col,
  Typography,
  Descriptions,
  Empty,
  Dropdown,
  Spin,
  theme,
  Alert,
} from 'antd';
import { ArrowLeftOutlined, PlusOutlined, SendOutlined, AppstoreAddOutlined, ImportOutlined, DownOutlined, RollbackOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { UniTable, readPersistedUniTableViewType } from '../../../../../components/uni-table';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  UniBatchMenuButton,
  UniCapabilityBatchButton,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import {
  UniTableStackedPrimaryCell,
  UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,
  MaterialStackedCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../../sales-management/shared/documentLineMaterialsPreview';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';
import type { Material } from '../../../../master-data/types/material';
import { UniWarehouseSelect } from '../../../../../components/uni-warehouse-select';
import { UniTableDetail } from '../../../../../components/uni-table-detail';
import { DocumentAmountSummaryWatch } from '../../../components/document-amount-summary/DocumentAmountSummary';
import { computeSimpleDocumentLineTotal } from '../../../utils/documentLineAmounts';
import {
  ListPageTemplate,
  DetailDrawerTemplate,
  DetailDrawerActions,
  DRAWER_CONFIG,
  MODAL_CONFIG,
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  DetailDrawerSection,
  useDetailDrawerDescriptionItems,
  type StatCard,
} from '../../../../../components/layout-templates';
import { SALES_FORM_ROW_GUTTER, salesFormEqualColSpans } from '../../sales-management/shared/salesFormLayout';
import {
  DOCUMENT_DETAIL_COL_WIDTH,
  DOCUMENT_DETAIL_CONTROL_SIZE,
  DOCUMENT_DETAIL_NUM_COL,
  DOCUMENT_DETAIL_TABLE_PROPS,
  DOCUMENT_DETAIL_TEXT_COL,
  DocumentDetailTableStyles,
} from '../../../components/document-detail-table/documentDetailTable';
import {
  buildDocumentDetailLineNotesFormColumn,
  buildDocumentDetailPartnerMaterialFormColumns,
  buildDocumentDetailSpecModelFormColumns,
  withMaterialLineFillMapping,
} from '../../sales-management/shared/materialLineFormDetail';
import {
  buildMaterialModelSpecColumns,
  buildPartnerMaterialLineColumns,
} from '../../sales-management/shared/materialLineColumns';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { useDocumentFormCommitAndSubmitReview } from '../../../../../hooks/useDocumentFormCommitAndSubmitReview';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniPullQueryModal,
  isPullOpenLineSelectable,
  isPullableScope,
  renderPullCapabilityTag,
  useUniPullQuery,
  buildPullQueryMaterialIdentityColumn,
  buildPullQueryPartnerDocumentColumn,
} from '../../../../../components/uni-pull-query';
import { SimpleSparkline } from '../../../../../components';
import { UniLifecycle, UniLifecycleStepper } from '../../../../../components/uni-lifecycle';
import { DocumentTrackingTimelineBody, useDocumentTracking } from '../../../../../components/document-tracking-panel';
import { WarehouseTraceBriefPrimaryActions } from '../../warehouse-management/WarehouseTraceBriefFooter';
import { receiptNoticeApi, type ReceiptNotice, type ReceiptNoticeNotifyPreviewResponse } from '../../../services/receipt-notice';
import {
  PurchaseDepartmentFormField,
  resolvePurchaseDepartmentPayload,
  usePurchaseDepartmentOptions,
} from '../shared/PurchaseDepartmentFormField';
import {
  PurchaseSupplierContactFormField,
  PurchaseSupplierPartnerDetailBridge,
  PurchaseSupplierPhoneFormField,
} from '../shared/PurchaseSupplierContactFormFields';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import {
  receiptNoticeBatchNotifyAllowed,
  receiptNoticeBatchWithdrawAllowed,
  receiptNoticeCapabilityReasonMessage,
} from '../../../../../hooks/useDocumentCapabilities';
import {
  buildReceiptNoticeLifecycleValueEnum,
  getReceiptNoticeLifecycle,
  LIST_LIFECYCLE_STAGE_FIELD,
  resolveReceiptNoticeListApiParams,
} from '../../../utils/receiptNoticeLifecycle';
import { ListUniLifecycleCell } from '../../sales-management/shared/ListUniLifecycleCell';
import { alignProColumns, alignDescriptionColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { DocumentPushProgressBar, DOCUMENT_PROGRESS_COLUMN_DEFAULTS, DETAIL_TABLE_PROGRESS_COLUMN_DEFAULTS } from '../../sales-management/shared/DocumentPushProgressBar';
import {
  collectReceiptInboundPushDocuments,
  receiptNoticeInboundPushPercent,
} from '../../sales-management/shared/pushProgress';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { flattenDocumentDetailRows, resolveDetailTableViewMode } from '../../shared/detailTableFlatRows';
import {
  KUAIZHIZAO_DOC_HOST,
  loadSupplierFormReferenceList,
} from '../../../../../utils/documentFormReferenceLoad';
import { extractProTableSort } from '../../../../../utils/tableQueryKey';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import type { ReceiptNoticeListParams } from '../../../services/receipt-notice';
import {
  listPurchaseOrders,
  getPurchaseOrder,
  listPurchaseOrderReceiptNoticePullLines,
  pullReceiptNoticesFromPurchaseOrderItems,
  type PurchaseOrder,
  type PurchaseOrderReceiptPullLine,
} from '../../../services/purchase';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { testGenerateCode, generateCode, getCodeRulePageConfig } from '../../../../../services/codeRule';
import { isAutoGenerateEnabled, getPageRuleCode } from '../../../../../utils/codeRulePage';
import { buildFutureDateShortcutFieldProps } from '../../../../../utils/futureDatePickerShortcuts';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { useTranslation } from 'react-i18next';
import { useNumericPrecision } from '../../../../../hooks/useNumericPrecision';
import { ROUTES } from '../../../constants/routes';
import { inboundReceiptNoticeEntryPath } from '../../warehouse-management/inbound/inboundPaths';
import { buildKuaizhizaoPullCreateMenuItems, resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import { buildUniPushMenuItems, buildUniPushToolbarDisabledReason, UniPushToolbarButton } from '../../../../../components/uni-push';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import {
  DocumentAttachmentsReadonly,
  documentAttachmentsFromRecord,
  hasDocumentAttachments,
} from '../../../components/DocumentAttachmentsReadonly';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { formatBusinessDateOnly, formatDateTime, formatQuantity, formatPrice, formatAmount } from '../../../../../utils/format';
import {
  QuantityWithUnitDisplay,
  buildDocumentLineDualQuantityPairColumns,
} from '../../../../../components/quantity-with-unit';
import { pickDocumentLineDualQuantityFields } from '../../../../../utils/materialDualQuantity';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
interface ReceiptNoticeDetail extends ReceiptNotice {
  items?: { id?: number; material_code: string; material_name: string; material_unit: string; notice_quantity: number; unit_price?: number; total_amount?: number }[];
}

type ReceiptNoticeItemRow = {
  _rowKey: string;
  id?: number;
  notice_id: number;
  notice_code?: string;
  supplier_name?: string;
  purchase_order_code?: string;
  warehouse_name?: string;
  planned_receipt_date?: string;
  notified_at?: string;
  status?: string;
  purchase_receipt_id?: number;
  lifecycle?: Record<string, unknown>;
  material_code?: string;
  material_name?: string;
  material_unit?: string;
  notice_quantity?: number;
  unit_price?: number;
  total_amount?: number;
};

const RECEIPT_NOTICE_LIST_PERSISTENCE_ID =
  'apps.kuaizhizao.pages.purchase-management.receipt-notices-width-v1';

type PullPurchaseOrderCandidate = PurchaseOrderReceiptPullLine;

const RN_STAT_SPARK_1 = [10, 12, 11, 13, 14, 15, 16];
const RN_STAT_SPARK_2 = [6, 8, 7, 9, 8, 10, 9];
const RN_STAT_SPARK_3 = [4, 3, 5, 4, 6, 5, 7];
const RN_STAT_SPARK_4 = [18, 20, 22, 24, 26, 28, 30];

const RN_DETAIL_ITEMS_MIN_WIDTH = 960;

const RECEIPT_NOTICE_RESOURCE = 'kuaizhizao:receipt-notice';
const RECEIPT_NOTICE_LIST_PATH = '/apps/kuaizhizao/purchase-management/receipt-notices';
const RECEIPT_NOTICE_CREATE_PATH = `${RECEIPT_NOTICE_LIST_PATH}/new`;
const receiptNoticeEditPath = (id: number) => `${RECEIPT_NOTICE_LIST_PATH}/${id}/edit`;

const RECEIPT_NOTICE_FORM_FIFTH_SPANS = salesFormEqualColSpans(5);
const receiptNoticeFifthCol = (slotIndex: number) => ({
  span: RECEIPT_NOTICE_FORM_FIFTH_SPANS[slotIndex],
});

const ReceiptNoticesPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const {
    options: departmentOptions,
    loading: departmentOptionsLoading,
    resolveName: resolveDepartmentName,
  } = usePurchaseDepartmentOptions();
  const { quantity: quantityDecimals, price: priceDecimals } = useNumericPrecision();
  const navigate = useNavigate();
  const location = useLocation();
  const isCreatePage = location.pathname.endsWith('/receipt-notices/new');
  const editRouteMatch = location.pathname.match(/\/receipt-notices\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage = editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isFormPage = isCreatePage || isEditPage;
  const leaveReceiptNoticeFormPage = useLeaveFormTab(RECEIPT_NOTICE_LIST_PATH);

  const { runAfterPersist: runReceiptNoticeSaveAndAudit, initiatorModal: receiptNoticeInitiatorModal } =
    useDocumentFormCommitAndSubmitReview({
      entityType: 'receipt_notice',
      entityLabel: t('app.kuaizhizao.receiptNotice.entityName'),
      commit: (id) => receiptNoticeApi.commit(id),
    });
  const formPageInitKeyRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const pendingCreateFormValuesRef = useRef<Record<string, unknown> | null>(null);
  const { token } = theme.useToken();
  const receiptNoticeDetailDrawerZIndex = token.zIndexPopupBase;
  const { message: messageApi, modal: modalApi } = App.useApp();
  const pullFromPurchaseOrderAction = resolveKuaizhizaoDocumentAction(t, 'receipt_notice.pull_from_purchase_order');
  const pushToPurchaseReceiptAction = resolveKuaizhizaoDocumentAction(t, 'purchase_receipt.pull_from_receipt_notice');
  const defaultUnit = t('app.kuaizhizao.shipmentNotice.defaultUnit');
  const ReceiptNoticeFormSummary: React.FC = () => (
    <DocumentAmountSummaryWatch variant="basic" quantityField="notice_quantity" />
  );

  const defaultReceiptItem = useMemo(
    () => ({
      material_id: undefined,
      material_code: '',
      material_name: '',
      material_unit: defaultUnit,
      notice_quantity: 1,
      unit_price: 0,
    }),
    [defaultUnit],
  );
  const statusMap = useMemo(
    () => ({
      待收货: { text: t('app.kuaizhizao.receiptNotice.statusPendingReceipt'), color: 'default' },
      已通知: { text: t('app.kuaizhizao.shipmentNotice.statusNotified'), color: 'processing' },
      已入库: { text: t('app.kuaizhizao.receiptNotice.statusReceived'), color: 'success' },
    }),
    [t, i18n.language],
  );
  const actionRef = useRef<ActionType>(null);
  const [searchParams] = useSearchParams();
  const highlightOpenedRef = useRef(false);
  const tableRowsRef = useRef<ReceiptNotice[]>([]);
  const [viewTypeState, setViewTypeState] = useState<'table' | 'detailTable' | 'help'>(() =>
    readPersistedUniTableViewType(RECEIPT_NOTICE_LIST_PERSISTENCE_ID, 'table', [
      'table',
      'detailTable',
      'help',
    ]) as 'table' | 'detailTable' | 'help',
  );
  const dataViewMode = resolveDetailTableViewMode(viewTypeState);
  const dataViewModeRef = useRef(dataViewMode);
  useEffect(() => {
    dataViewModeRef.current = dataViewMode;
  }, [dataViewMode]);
  const receiptNoticeLifecycleValueEnum = useMemo(() => buildReceiptNoticeLifecycleValueEnum(t), [t]);
  const [supplierList, setSupplierList] = useState<Array<{ id: number; name?: string; code?: string }>>([]);

  useEffect(() => {
    void loadSupplierFormReferenceList(KUAIZHIZAO_DOC_HOST.receiptNotice).then(setSupplierList);
  }, []);

  const receiptNoticeSupplierSearchOptions = useMemo(
    () =>
      supplierList.map((s) => ({
        value: Number(s.id),
        label: [s.name, s.code].filter(Boolean).join(' - ') || String(s.id),
      })),
    [supplierList],
  );

  const receiptNoticePerms = useResourcePermissions(RECEIPT_NOTICE_RESOURCE);
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const [statsVersion, setStatsVersion] = useState(0);
  const [localStats, setLocalStats] = useState({ total: 0, pending: 0, notified: 0, received: 0 });

  const refreshLocalStats = useCallback(async () => {
    const stats = await receiptNoticeApi.statistics();
    setLocalStats({
      total: stats.total,
      pending: stats.pending,
      notified: stats.notified,
      received: stats.received,
    });
  }, []);

  useEffect(() => {
    refreshLocalStats();
  }, [statsVersion, refreshLocalStats]);
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [noticeDetail, setNoticeDetail] = useState<ReceiptNoticeDetail | null>(null);
  const receiptNoticeLifecycle = useMemo(
    () => (noticeDetail ? getReceiptNoticeLifecycle(noticeDetail as unknown as Record<string, unknown>, t) : null),
    [noticeDetail, t],
  );

  const pullSourceOrderIdRef = useRef<number | undefined>(undefined);
  const [pullSourceOrderId, setPullSourceOrderId] = useState<number | undefined>();
  const [pullSourceOrderOptions, setPullSourceOrderOptions] = useState<Array<{ value: number; label: string }>>([]);

  const [notifyPreviewOpen, setNotifyPreviewOpen] = useState(false);
  const [notifyPreviewLoading, setNotifyPreviewLoading] = useState(false);
  const [notifyPreviewConfirming, setNotifyPreviewConfirming] = useState(false);
  const [notifyPreviewData, setNotifyPreviewData] = useState<ReceiptNoticeNotifyPreviewResponse | null>(null);
  const [notifyPreviewTarget, setNotifyPreviewTarget] = useState<ReceiptNotice | null>(null);
  const [rnTrackingRefreshKey, setRnTrackingRefreshKey] = useState(0);
  const receiptNoticeTracking = useDocumentTracking(
    detailDrawerVisible && noticeDetail?.id ? 'receipt_notice' : undefined,
    noticeDetail?.id,
    rnTrackingRefreshKey,
  );

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingBusinessStatus, setEditingBusinessStatus] = useState('待收货');
  const [editingReviewStatus, setEditingReviewStatus] = useState('草稿');
  const createCommitAfterSaveRef = useRef(false);
  const editCommitAfterSaveRef = useRef(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const selectedNoticesForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is ReceiptNotice => row != null),
    [selectedRowKeys],
  );

  const selectedNoticeForToolbar = useMemo(() => {
    if (selectedRowKeys.length !== 1) return null;
    const id = Number(selectedRowKeys[0]);
    if (!Number.isFinite(id) || id <= 0) return null;
    return tableRowsRef.current.find((row) => row.id === id) ?? null;
  }, [selectedRowKeys]);

  const receiptNoticeToolbarAuditMenus = useMemo(() => {
    const rows = selectedNoticesForBatch;
    const reload = () => {
      setSelectedRowKeys([]);
      setStatsVersion((v) => v + 1);
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    };
    const reviewOf = (row: ReceiptNotice) => String(row.review_status || '').trim();
    const allowed = (row: ReceiptNotice, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      keys: React.Key[],
      records: ReceiptNotice[],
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
    const canSubmit = receiptNoticePerms.canAction?.('submit') ?? false;
    const canApprove = receiptNoticePerms.canAction?.('approve') ?? false;
    const canRevoke = receiptNoticePerms.canAction?.('revoke') ?? false;
    const hasSelection = rows.length > 0;
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);
    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: (keys) => run(keys, submitRows, 'submit', canSubmit, (id) => receiptNoticeApi.commit(id)),
        },
        {
          key: 'withdraw-submit',
          label: t('app.kuaizhizao.receiptNotice.toolbar.withdrawSubmit'),
          disabled: hasSelection && committedRows.length === 0,
          onClick: (keys) =>
            run(keys, committedRows, 'withdraw_submit', canSubmit, (id) => receiptNoticeApi.withdrawSubmit(id)),
        },
        {
          key: 'submit-review',
          label: t('app.kuaizhizao.receiptNotice.toolbar.submitReview'),
          disabled: hasSelection && !(canSubmit && reviewRows.length > 0),
          onClick: (keys) =>
            run(
              keys,
              reviewRows,
              'submit_review',
              canSubmit,
              (id) => receiptNoticeApi.submitForReview(id),
              t('app.kuaizhizao.receiptNotice.toolbar.submitReviewNotAllowed'),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        commit: (id) => receiptNoticeApi.commit(id),
        submitReview: (id) => receiptNoticeApi.submitForReview(id),
        onSuccess: reload,
      },
    );
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('common.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: (keys) => run(keys, approveRows, 'approve', canApprove, (id) => receiptNoticeApi.approve(id)),
      },
      {
        key: 'withdraw-review',
        label: t('app.kuaizhizao.receiptNotice.toolbar.withdrawReview'),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: (keys) =>
          run(keys, pendingRows, 'withdraw_submit', canApprove, (id) => receiptNoticeApi.withdrawSubmit(id)),
      },
      {
        key: 'revoke',
        label: t('app.kuaizhizao.receiptNotice.toolbar.revoke'),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: (keys) =>
          run(keys, revokeRows, 'revoke_approval', canRevoke, (id) => receiptNoticeApi.revokeApproval(id)),
      },
    ];
    return { submitItems, auditItems };
  }, [invalidateMenuBadgeCounts, messageApi, receiptNoticePerms, selectedNoticesForBatch, t]);

  const receiptNoticeToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(() => {
    if (viewTypeState === 'detailTable') return [];
    return [
      ...receiptNoticeToolbarAuditMenus.submitItems,
      { key: 'receipt-notice-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...receiptNoticeToolbarAuditMenus.auditItems,
    ];
  }, [receiptNoticeToolbarAuditMenus.auditItems, receiptNoticeToolbarAuditMenus.submitItems, viewTypeState]);

  const handleCopySelectedReceiptNotice = useCallback(async () => {
    if (selectedNoticesForBatch.length !== 1 || !selectedNoticesForBatch[0]?.id) {
      messageApi.warning(t('app.kuaizhizao.receiptNotice.selectToCopy'));
      return;
    }
    try {
      const detail = (await receiptNoticeApi.get(String(selectedNoticesForBatch[0].id))) as ReceiptNotice & {
        items?: Array<Record<string, unknown>>;
      };
      let noticeCode = '';
      let ruleCode = getPageRuleCode('kuaizhizao-receipt-notice');
      let autoGenerate = isAutoGenerateEnabled('kuaizhizao-receipt-notice');
      try {
        const pageConfig = await getCodeRulePageConfig('kuaizhizao-receipt-notice');
        if (pageConfig?.ruleCode) {
          ruleCode = pageConfig.ruleCode;
          autoGenerate = !!pageConfig.autoGenerate;
        }
      } catch {
        /* 编号规则读取失败时仍打开复制表单，编码留空由保存时再生成 */
      }
      if (autoGenerate && ruleCode) {
        setEffectiveRuleCode(ruleCode);
        const preview = await testGenerateCode({ rule_code: ruleCode });
        noticeCode = preview.code ?? '';
        setPreviewCode(noticeCode || null);
      }
      const items = Array.isArray(detail.items) ? detail.items : [];
      pendingCreateFormValuesRef.current = {
        notice_code: noticeCode,
        purchase_order_id: detail.purchase_order_id,
        purchase_order_code: detail.purchase_order_code,
        supplier_id: detail.supplier_id,
        supplier_name: detail.supplier_name,
        supplier_contact: detail.supplier_contact,
        supplier_phone: detail.supplier_phone,
        department_id: detail.department_id ?? undefined,
        department_name: detail.department_name ?? undefined,
        warehouse_id: detail.warehouse_id,
        warehouse_name: detail.warehouse_name,
        planned_receipt_date: dayjs(),
        notes: detail.notes,
        items: items.length
          ? items.map((it) => ({
              material_id: it.material_id,
              material_code: it.material_code || '',
              material_name: it.material_name || '',
              material_spec: it.material_spec,
              material_model: it.material_model,
              material_unit: it.material_unit || defaultUnit,
              notice_quantity: Number(it.notice_quantity) || 0,
              unit_price: Number(it.unit_price) || 0,
              partner_material_code: it.partner_material_code,
              partner_material_name: it.partner_material_name,
              purchase_order_item_id: it.purchase_order_item_id,
              notes: it.notes,
            }))
          : [defaultReceiptItem],
      };
      formPageInitKeyRef.current = null;
      navigate(RECEIPT_NOTICE_CREATE_PATH);
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.shipmentNotice.loadDetailFailed')));
    }
  }, [messageApi, selectedNoticesForBatch, t]);

  const canPushPurchaseReceiptToolbar = !!selectedNoticeForToolbar
    && selectedNoticeForToolbar.capabilities?.withdraw?.allowed === true
    && !selectedNoticeForToolbar.purchase_receipt_id;

  const toolbarPushDisabledReason = useMemo(() => {
    const base = buildUniPushToolbarDisabledReason(t, {
      selectedCount: selectedRowKeys.length,
      hasSelectedRecord: !!selectedNoticeForToolbar,
    });
    if (base) return base;
    if (selectedNoticeForToolbar && !canPushPurchaseReceiptToolbar) {
      if (selectedNoticeForToolbar.purchase_receipt_id) {
        return t('app.kuaizhizao.receiptNotice.capability.notify.already_notified', {
          defaultValue: '该收货通知单已关联采购入库单',
        });
      }
      return receiptNoticeCapabilityReasonMessage(
        selectedNoticeForToolbar.capabilities?.withdraw?.reason,
        t,
      ) || t('components.uniPush.disabled.unavailable');
    }
    return undefined;
  }, [canPushPurchaseReceiptToolbar, selectedNoticeForToolbar, selectedRowKeys.length, t]);

  const toolbarPushMenuItems = useMemo(() => {
    const pushBlockedReason = selectedNoticeForToolbar && !canPushPurchaseReceiptToolbar
      ? (selectedNoticeForToolbar.purchase_receipt_id
        ? t('app.kuaizhizao.receiptNotice.capability.notify.already_notified', {
          defaultValue: '该收货通知单已关联采购入库单',
        })
        : receiptNoticeCapabilityReasonMessage(
            selectedNoticeForToolbar.capabilities?.withdraw?.reason,
            t,
          ))
      : undefined;
    return buildUniPushMenuItems([
      {
        key: 'push-purchase-receipt',
        label: pushToPurchaseReceiptAction.label,
        disabled: !selectedNoticeForToolbar || !canPushPurchaseReceiptToolbar,
        title: pushBlockedReason,
        onClick: () => {
          if (selectedNoticeForToolbar && canPushPurchaseReceiptToolbar) {
            handlePushToInboundEntry(selectedNoticeForToolbar);
          }
        },
      },
    ]);
  }, [canPushPurchaseReceiptToolbar, pushToPurchaseReceiptAction.label, selectedNoticeForToolbar, t]);

  const createFormRef = useRef<any>(null);
  const editFormRef = useRef<any>(null);
  const [materialPickerOpen, setMaterialPickerOpen] = useState(false);
  const [purchaseOrderList, setPurchaseOrderList] = useState<any[]>([]);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [effectiveRuleCode, setEffectiveRuleCode] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const ordersRes = await listPurchaseOrders({ limit: 500 }).catch(() => ({ data: [], total: 0 }));
        setPurchaseOrderList(ordersRes?.data || []);
      } catch (e) {
        window.console.error(t('app.kuaizhizao.receiptNotice.loadPurchaseOrdersFailed'), e);
      }
    };
    load();
  }, []);

  const appendReceiptNoticeItemsFromMaterials = useCallback(
    (selected: Material[]) => {
      const current = createFormRef.current?.getFieldValue('items') ?? [];
      const newRows = selected.map((m) => ({
        material_id: m.id,
        material_code: m.mainCode ?? m.code ?? '',
        material_name: m.name ?? '',
        material_spec: m.specification,
        material_model: m.model,
        material_unit: m.baseUnit ?? defaultUnit,
        notice_quantity: 1,
        unit_price: 0,
      }));
      createFormRef.current?.setFieldsValue({ items: [...current, ...newRows] });
      messageApi.success(t('app.kuaizhizao.common.materialBatchAdded', { count: selected.length }));
    },
    [defaultUnit, messageApi, t]
  );

  const handleDetail = async (record: ReceiptNotice) => {
    try {
      const detail = await receiptNoticeApi.get(record.id!.toString());
      setNoticeDetail(detail as ReceiptNoticeDetail);
      setDetailDrawerVisible(true);
      setRnTrackingRefreshKey((k) => k + 1);
    } catch {
      messageApi.error(t('app.kuaizhizao.receiptNotice.detailFailed'));
    }
  };

  useEffect(() => {
    const highlightRaw = searchParams.get('highlight')?.trim();
    if (!highlightRaw) {
      highlightOpenedRef.current = false;
      actionRef.current?.reload();
      return;
    }
    if (highlightOpenedRef.current) {
      actionRef.current?.reload();
      return;
    }
    highlightOpenedRef.current = true;
    void (async () => {
      try {
        const id = Number(highlightRaw);
        if (Number.isFinite(id) && id > 0) {
          await handleDetail({ id });
        }
      } catch {
        messageApi.error(t('app.kuaizhizao.receiptNotice.detailFailed'));
      } finally {
    actionRef.current?.reload();
      }
    })();
  }, [searchParams, messageApi, t]);

  const loadReceiptNoticeEditForm = useCallback(
    async (id: number) => {
      setFormPageLoading(true);
      try {
        const detail = (await receiptNoticeApi.get(String(id))) as ReceiptNoticeDetail;
        const itemsForm = (detail.items || []).map(
          (it: {
            material_id?: number;
            material_code?: string;
            material_name?: string;
            material_spec?: string;
            material_model?: string;
            material_unit?: string;
            notice_quantity?: number;
            unit_price?: number;
            partner_material_code?: string;
            partner_material_name?: string;
            notes?: string;
          }) => ({
            material_id: it.material_id,
            material_code: it.material_code || '',
            material_name: it.material_name || '',
            material_spec: it.material_spec,
            material_model: it.material_model,
            material_unit: it.material_unit || defaultUnit,
            notice_quantity: Number(it.notice_quantity) || 0,
            unit_price: Number(it.unit_price) || 0,
            partner_material_code: it.partner_material_code,
            partner_material_name: it.partner_material_name,
            notes: it.notes,
          }),
        );
        setEditingId(id);
        setEditingBusinessStatus(String(detail.status || '待收货'));
        setEditingReviewStatus(String(detail.review_status || '草稿'));
        editFormRef.current?.resetFields();
        editFormRef.current?.setFieldsValue({
          purchase_order_id: detail.purchase_order_id,
          purchase_order_code: detail.purchase_order_code,
          supplier_id: detail.supplier_id,
          supplier_name: detail.supplier_name,
          supplier_contact: detail.supplier_contact,
          supplier_phone: detail.supplier_phone,
          department_id: detail.department_id ?? undefined,
          department_name: detail.department_name ?? undefined,
          warehouse_id: detail.warehouse_id,
          warehouse_name: detail.warehouse_name,
          planned_receipt_date: detail.planned_receipt_date ? dayjs(detail.planned_receipt_date) : undefined,
          notes: detail.notes,
          attachments: mapAttachmentsToUploadList(detail.attachments),
          items: itemsForm.length ? itemsForm : [defaultReceiptItem],
        });
      } catch {
        messageApi.error(t('app.kuaizhizao.shipmentNotice.loadDetailFailed'));
        leaveReceiptNoticeFormPage();
      } finally {
        setFormPageLoading(false);
      }
    },
    [defaultUnit, leaveReceiptNoticeFormPage, messageApi, t],
  );

  const handleEdit = (record: ReceiptNotice) => {
    if (record.id) navigate(receiptNoticeEditPath(record.id));
  };

  const resetNotifyPreviewModal = useCallback(() => {
    setNotifyPreviewOpen(false);
    setNotifyPreviewData(null);
    setNotifyPreviewTarget(null);
  }, []);

  const executeNotify = useCallback(
    async (record: ReceiptNotice) => {
      const res = (await receiptNoticeApi.notify(record.id!.toString())) as ReceiptNotice;
      messageApi.success(
        res?.purchase_receipt_code
          ? t('app.kuaizhizao.receiptNotice.notifySuccessWithDraft', { receiptCode: res.purchase_receipt_code })
          : t('app.kuaizhizao.receiptNotice.notifySuccess'),
      );
      setStatsVersion((v) => v + 1);
      if (noticeDetail?.id === record.id) {
        const fresh = await receiptNoticeApi.get(record.id!.toString());
        setNoticeDetail(fresh as ReceiptNoticeDetail);
      }
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    },
    [invalidateMenuBadgeCounts, messageApi, noticeDetail?.id, t],
  );

  const loadNotifyPreview = useCallback(
    async (record: ReceiptNotice) => {
      setNotifyPreviewLoading(true);
      try {
        const res = await receiptNoticeApi.previewNotify(record.id!.toString());
        setNotifyPreviewData(res);
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.receiptNotice.notifyPreviewFailed')));
        resetNotifyPreviewModal();
      } finally {
        setNotifyPreviewLoading(false);
      }
    },
    [messageApi, resetNotifyPreviewModal, t],
  );

  const handleNotify = useCallback(
    (record: ReceiptNotice) => {
      setNotifyPreviewOpen(true);
      setNotifyPreviewConfirming(false);
      setNotifyPreviewData(null);
      setNotifyPreviewTarget(record);
      void loadNotifyPreview(record);
    },
    [loadNotifyPreview],
  );

  const handleNotifyPreviewConfirm = useCallback(async () => {
    if (!notifyPreviewTarget?.id || !notifyPreviewData) return;
    if (notifyPreviewData.has_blocking_issues) return;
    setNotifyPreviewConfirming(true);
    try {
      await executeNotify(notifyPreviewTarget);
      resetNotifyPreviewModal();
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.shipmentNotice.notifyFailed')));
    } finally {
      setNotifyPreviewConfirming(false);
    }
  }, [executeNotify, messageApi, notifyPreviewData, notifyPreviewTarget, resetNotifyPreviewModal, t]);

  const executeWithdraw = async (record: ReceiptNotice) => {
    try {
          await receiptNoticeApi.withdraw(record.id!.toString());
          messageApi.success(t('app.kuaizhizao.receiptNotice.withdrawSuccess'));
          setStatsVersion((v) => v + 1);
          if (noticeDetail?.id === record.id) {
            const fresh = await receiptNoticeApi.get(record.id!.toString());
            setNoticeDetail(fresh as ReceiptNoticeDetail);
          }
          invalidateMenuBadgeCounts();
    actionRef.current?.reload();
        } catch (error: any) {
          messageApi.error(error.message || t('app.kuaizhizao.shipmentNotice.withdrawFailed'));
        }
  };

  const handleWithdraw = (record: ReceiptNotice) => {
    modalApi.confirm({
      title: t('app.kuaizhizao.shipmentNotice.withdrawNotify'),
      content: t('app.kuaizhizao.receiptNotice.withdrawConfirmContent', { code: record.notice_code }),
      onOk: () => executeWithdraw(record),
    });
  };

  const handlePushToInboundEntry = (record: ReceiptNotice) => {
    if (!record.id) return;
    navigate(inboundReceiptNoticeEntryPath(record.id));
  };

  const executeDelete = async (record: ReceiptNotice) => {
    try {
          await receiptNoticeApi.delete(record.id!.toString());
          messageApi.success(t('common.deleteSuccess'));
          if (noticeDetail?.id === record.id) {
            setNoticeDetail(null);
            setDetailDrawerVisible(false);
          }
          setStatsVersion((v) => v + 1);
          invalidateMenuBadgeCounts();
    actionRef.current?.reload();
        } catch (error: any) {
          messageApi.error(error.message || t('common.deleteFailed'));
        }
  };

  const handleDelete = (record: ReceiptNotice) => {
    modalApi.confirm({
      title: t('app.kuaizhizao.receiptNotice.deleteModalTitle'),
      content: t('app.kuaizhizao.shipmentNotice.deleteConfirmContent', { code: record.notice_code }),
      onOk: () => executeDelete(record),
    });
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    if (keys.length === 0) return;
    try {
      for (const k of keys) {
        await receiptNoticeApi.delete(String(k));
      }
      messageApi.success(t('app.kuaizhizao.receiptNotice.batchDeleteSuccess', { count: keys.length }));
      setSelectedRowKeys([]);
      setStatsVersion((v) => v + 1);
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('common.batchDeleteFailed'));
    }
  };

  const columns: ProColumns<ReceiptNotice>[] = useMemo(
    () => alignProColumns<ReceiptNotice>([
      {
        title: t('app.kuaizhizao.receiptNotice.plannedReceiptDate'),
        dataIndex: 'planned_receipt_date_range',
        valueType: 'dateRange',
        hideInTable: true,
        fieldProps: {
          placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
        },
        formItemProps: formDateRangeFormItemProps,
      },
      {
        title: t('app.kuaizhizao.receiptNotice.colSupplierNotice'),
        key: 'notice_code',
        dataIndex: 'notice_code',
        width: 240,
        minWidth: 240,
        uniTableKeepWidth: true,
        uniTablePrimaryFlex: false,
        resizable: false,
        fixed: 'left',
        sorter: true,
        render: (_, r) => (
          <UniTableStackedPrimaryCell
            primary={String(r.supplier_name ?? '')}
            secondary={String(r.notice_code ?? '')}
          />
        ),
      },
      { title: t('app.kuaizhizao.shipmentNotice.noticeCode'), dataIndex: 'notice_code', hideInTable: true, hideInSearch: false },
      {
        title: t('app.kuaizhizao.receiptNotice.supplier'),
        dataIndex: 'supplier_id',
        hideInTable: true,
        valueType: 'select',
        fieldProps: {
          showSearch: true,
          optionFilterProp: 'label',
          options: receiptNoticeSupplierSearchOptions,
          placeholder: t('app.kuaizhizao.receiptNotice.supplier'),
        },
      },
      { title: t('app.kuaizhizao.receiptNotice.supplier'), dataIndex: 'supplier_name', hideInTable: true, hideInSearch: true },
      {
        title: t('app.kuaizhizao.common.colLineMaterials'),
        ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
        // 收货通知专用段位：主标识后、入库仓库前
        key: 'receipt_line_materials',
        dataIndex: 'receipt_line_materials',
        render: (_, r) => renderDocumentLineMaterialsPreview(r.items, t),
      },
      {
        title: t('app.kuaizhizao.receiptNotice.inboundWarehouse'),
        key: 'inbound_warehouse',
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
        title: t('app.kuaizhizao.receiptNotice.purchaseOrderCode'),
        key: 'receipt_purchase_order_code',
        dataIndex: 'purchase_order_code',
        width: 180,
        minWidth: 180,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: false,
        // 单号由 LinkedDocumentCode 自行省略；列上 ellipsis 会与链接量宽冲突导致「完全折叠」
        ellipsis: false,
        render: (_, r) => (
          <LinkedDocumentCode
            documentType="purchase_order"
            documentId={r.purchase_order_id}
            code={r.purchase_order_code}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.receiptNotice.receiptConversion'),
        key: 'receipt_inbound_conversion',
        dataIndex: 'purchase_receipt_code',
        width: 180,
        minWidth: 180,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => {
          if (r.purchase_receipt_id) {
            return (
              <UniTableStackedPrimaryCell
                record={r as Record<string, unknown>}
                secondaryKeys={['purchase_receipt_code']}
                primary={t('app.kuaizhizao.receiptNotice.pulledToInbound')}
                secondary={String(r.purchase_receipt_code || `#${r.purchase_receipt_id}`)}
              />
            );
          }
          return (
            <UniTableStackedPrimaryCell
              primary={t('app.kuaizhizao.receiptNotice.notPulled')}
              secondary="-"
              secondaryCopyable={false}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.salesManagement.pushProgress.title'),
        dataIndex: 'inbound_push_progress',
        ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
        render: (_, r) => {
          const percent = receiptNoticeInboundPushPercent(r);
          return (
            <DocumentPushProgressBar
              percent={percent}
              tooltip={t('app.kuaizhizao.salesManagement.pushProgress.outboundTooltip', {
                percent,
                status: percent >= 100
                  ? t('app.kuaizhizao.salesManagement.pushProgress.pushed')
                  : t('app.kuaizhizao.salesManagement.pushProgress.notPushed'),
              })}
              documents={collectReceiptInboundPushDocuments(
                r,
                t('components.documentTrackingPanel.docType.purchase_receipt'),
              )}
              formatMoreDocs={(count) =>
                t('app.kuaizhizao.salesManagement.pushProgress.moreDocs', { count })
              }
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.receiptNotice.plannedReceiptDate'),
        dataIndex: 'planned_receipt_date',
        valueType: 'date',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.notifiedAt'),
        dataIndex: 'notified_at',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => (r.notified_at ? formatDateTime(r.notified_at, 'YYYY-MM-DD HH:mm') : '-'),
      },
      ...buildDocumentAuditColumns<ReceiptNotice>(t),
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
      {
        title: t('app.kuaizhizao.salesOrder.lifecycle'),
        key: 'lifecycle',
        dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
        fixed: 'right',
        valueType: 'select',
        valueEnum: receiptNoticeLifecycleValueEnum,
        render: (_, record) => (
          <ListUniLifecycleCell lifecycle={getReceiptNoticeLifecycle(record as unknown as Record<string, unknown>, t)} />
        ),
      },
      {
        title: t('common.actions'),
        key: 'option',
        valueType: 'option',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => {
          const parts: React.ReactNode[] = [
            <Button {...rowActionKind('read')}
              key="d"
              type="link"
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                handleDetail(record);
              }}
            >
              {t('common.detail')}
            </Button>,
          ];
          if (record.capabilities?.update?.allowed === true) {
            parts.push(
              <Button {...rowActionKind('update')}
                key="e"
                type="link"
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  handleEdit(record);
                }}
              >
                {t('common.edit')}
              </Button>
            );
          }
          if (record.capabilities?.notify?.allowed === true) {
            parts.push(
              <Button {...rowActionKind('dispatch')}
                key="n"
                type="link"
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNotify(record);
                }}
              >
                {t('app.kuaizhizao.shipmentNotice.notifyWarehouse')}
              </Button>
            );
          }
          if (record.capabilities?.withdraw?.allowed === true) {
            parts.push(
              <Button {...rowActionKind('revoke')}
                key="w"
                type="link"
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  handleWithdraw(record);
                }}
              >
                {t('app.kuaizhizao.shipmentNotice.withdrawNotify')}
              </Button>
            );
          }
          if (record.purchase_receipt_id) {
            parts.push(
              <Button {...rowActionKind('read')}
                key="to-pr"
                type="link"
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`${ROUTES.WM_INBOUND}?receipt_type=purchase&receipt_id=${record.purchase_receipt_id}`);
                }}
              >
                {t('app.kuaizhizao.receiptNotice.viewInboundReceipt')}
              </Button>
            );
          }
          return parts;
        },
      },
    ], SALES_DOC_LIST_FIELD_RANK),
    [handleDelete, handleDetail, handleEdit, handleNotify, handleWithdraw, navigate, receiptNoticeLifecycleValueEnum, receiptNoticeSupplierSearchOptions, t, i18n.language],
  );

  const detailTableColumns: ProColumns<ReceiptNoticeItemRow>[] = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.receiptNotice.colSupplierNotice'),
        key: 'notice_code',
        dataIndex: 'notice_code',
        ...UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,
        fixed: 'left',
        hideInSearch: false,
        fieldProps: { placeholder: t('app.kuaizhizao.shipmentNotice.noticeCode') },
        render: (_, record) => (
          <UniTableStackedPrimaryCell
            primary={String(record.supplier_name ?? '')}
            secondary={String(record.notice_code ?? '')}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.noticeCode'),
        dataIndex: 'notice_code',
        hideInTable: true,
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.import.materialName'),
        key: 'material_display',
        dataIndex: 'material_name',
        ...UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,
        render: (_, record) => (
          <MaterialStackedCell
            material_name={record.material_name}
            material_code={record.material_code}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.import.materialCode'),
        dataIndex: 'material_code',
        hideInTable: true,
      },
      {
        title: t('common.quantity'),
        dataIndex: 'notice_quantity',
        width: 120,
        align: 'right',
        render: (val: unknown, record) => (
          <QuantityWithUnitDisplay quantity={val} unit={record.material_unit} />
        ),
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.import.unitPrice'),
        dataIndex: 'unit_price',
        width: 100,
        align: 'right',
        render: (text: unknown) => formatPrice(text),
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.amount'),
        dataIndex: 'total_amount',
        width: 110,
        align: 'right',
        render: (text: unknown) => formatAmount(text),
      },
      {
        title: t('app.kuaizhizao.receiptNotice.plannedReceiptDate'),
        dataIndex: 'planned_receipt_date',
        width: 132,
        uniTableKeepWidth: true,
        hideInSearch: true,
        render: (_: unknown, row) =>
          row.planned_receipt_date ? formatDateTime(row.planned_receipt_date, 'YYYY-MM-DD') : '-',
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.notifiedAt'),
        dataIndex: 'notified_at',
        width: 132,
        uniTableKeepWidth: true,
        hideInSearch: true,
        render: (_: unknown, row) =>
          row.notified_at ? formatDateTime(row.notified_at, 'YYYY-MM-DD HH:mm') : '-',
      },
      {
        title: t('app.kuaizhizao.salesManagement.pushProgress.title'),
        key: 'line_inbound_progress',
        ...DETAIL_TABLE_PROGRESS_COLUMN_DEFAULTS,
        render: (_: unknown, record) => {
          const percent = receiptNoticeInboundPushPercent(record);
          return (
            <DocumentPushProgressBar
              percent={percent}
              tooltip={t('app.kuaizhizao.salesManagement.pushProgress.outboundTooltip', {
                percent,
                status: percent >= 100
                  ? t('app.kuaizhizao.salesManagement.pushProgress.pushed')
                  : t('app.kuaizhizao.salesManagement.pushProgress.notPushed'),
              })}
              documents={collectReceiptInboundPushDocuments(
                record,
                t('components.documentTrackingPanel.docType.purchase_receipt'),
              )}
              formatMoreDocs={(count) =>
                t('app.kuaizhizao.salesManagement.pushProgress.moreDocs', { count })
              }
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.salesOrder.lifecycle'),
        dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
        fixed: 'right',
        hideInSearch: false,
        valueEnum: receiptNoticeLifecycleValueEnum,
        render: (_, record) => (
          <ListUniLifecycleCell
            lifecycle={getReceiptNoticeLifecycle(record as unknown as Record<string, unknown>, t)}
          />
        ),
      },
    ],
    [receiptNoticeLifecycleValueEnum, t],
  );

  const pullPurchaseOrderColumns = useMemo(
    () => [
      buildPullQueryPartnerDocumentColumn<PullPurchaseOrderCandidate>(t, {
        titleKey: 'app.kuaizhizao.receiptNotice.purchaseOrderCode',
        codeDataIndex: 'order_code',
        partnerField: 'supplier_name',
      }),
      buildPullQueryMaterialIdentityColumn<PullPurchaseOrderCandidate>(t),
      {
        title: t('components.uniPullQuery.documentDateColumn'),
        dataIndex: 'document_date',
        width: 112,
        sorter: (a: PullPurchaseOrderCandidate, b: PullPurchaseOrderCandidate) =>
          String(a.document_date || a.order_date || '').localeCompare(
            String(b.document_date || b.order_date || ''),
          ),
        defaultSortOrder: 'descend' as const,
        render: (_: unknown, record: PullPurchaseOrderCandidate) => {
          const raw = record.document_date || record.order_date;
          return raw ? formatBusinessDateOnly(String(raw)) : '-';
        },
      },
      {
        title: t('common.quantity'),
        dataIndex: 'suggested_quantity',
        width: 100,
        align: 'right' as const,
        render: (v: number) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesOrder.colShippedQty'),
        dataIndex: 'pushed_quantity',
        width: 100,
        align: 'right' as const,
        render: (v: number) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesOrder.colShippableQty'),
        dataIndex: 'remaining_quantity',
        width: 100,
        align: 'right' as const,
        render: (v: number) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.purchaseRequisition.pull.convertStatus'),
        key: 'convert_status',
        width: 100,
        align: 'center' as const,
        render: (_: unknown, record: PullPurchaseOrderCandidate) =>
          renderPullCapabilityTag(
            isPullOpenLineSelectable(record),
            t('app.kuaizhizao.purchaseRequisition.pull.canCreate'),
            t('app.kuaizhizao.purchaseRequisition.pull.cannotCreate'),
          ),
      },
    ],
    [t],
  );

  const receiptNoticeFormItemColumns = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.shipmentNotice.import.materialName'),
        dataIndex: 'material_id',
        width: DOCUMENT_DETAIL_COL_WIDTH.material,
        ...DOCUMENT_DETAIL_TEXT_COL,
        render: (_: unknown, __: unknown, index: number) => (
          <AntForm.Item
            noStyle
            shouldUpdate={(prev: Record<string, unknown>, curr: Record<string, unknown>) =>
              prev?.items?.[index] !== curr?.items?.[index]
            }
          >
            {({ getFieldValue }: { getFieldValue: (name?: unknown) => unknown }) => {
              const row = (getFieldValue('items') as Record<string, unknown>[] | undefined)?.[index];
              const mid = row?.material_id ? Number(row.material_id) : null;
              const fallback =
                mid && (row?.material_code || row?.material_name)
                  ? {
                      value: mid,
                      label:
                        `${row.material_code || ''} - ${row.material_name || ''}`.trim() || String(mid),
                    }
                  : undefined;
              return (
                <div
                  className="uni-detail-material-cell quotation-material-cell"
                  style={{ display: 'flex', alignItems: 'center', width: '100%', minWidth: 0 }}
                >
                  <div style={{ flex: 1, minWidth: 0, width: '100%' }}>
                    <AntForm.Item name={[index, 'material_code']} hidden>
                      <Input />
                    </AntForm.Item>
                    <AntForm.Item name={[index, 'material_name']} hidden>
                      <Input />
                    </AntForm.Item>
                    <AntForm.Item name={[index, 'purchase_order_item_id']} hidden>
                      <Input />
                    </AntForm.Item>
                    <UniMaterialSelect
                      name={[index, 'material_id']}
                      label=""
                      placeholder={t('app.kuaizhizao.salesOrder.selectMaterial')}
                      required
                      size={DOCUMENT_DETAIL_CONTROL_SIZE}
                      listFieldKey={index}
                      listFieldName="items"
                      hostResource={KUAIZHIZAO_DOC_HOST.receiptNotice}
                      fillMapping={withMaterialLineFillMapping({ material_unit: 'baseUnit' })}
                      fallbackOption={fallback}
                      formItemProps={{ style: { margin: 0 } }}
                      fieldProps={{ style: { width: '100%' } }}
                      showQuickCreate
                      showAdvancedSearch
                      skipFuzzyPinyinClientFilter
                    />
                  </div>
                </div>
              );
            }}
          </AntForm.Item>
        ),
      },
      ...buildDocumentDetailSpecModelFormColumns(t),
      ...buildDocumentLineDualQuantityPairColumns({
        t,
        getForm: () => createFormRef.current,
        quantityField: 'notice_quantity',
        unitField: 'material_unit',
        scenario: 'purchase',
        quantityPrecision: quantityDecimals,
        columnSpread: DOCUMENT_DETAIL_NUM_COL,
      }),
      {
        title: t('app.kuaizhizao.shipmentNotice.import.unitPrice'),
        dataIndex: 'unit_price',
        width: DOCUMENT_DETAIL_COL_WIDTH.unitPrice,
        ...DOCUMENT_DETAIL_NUM_COL,
        render: (_: unknown, __: unknown, index: number) => (
          <AntForm.Item name={[index, 'unit_price']} style={{ margin: 0 }}>
            <InputNumber
              placeholder="0"
              min={0}
              precision={priceDecimals}
              style={{ width: '100%' }}
              size={DOCUMENT_DETAIL_CONTROL_SIZE}
            />
          </AntForm.Item>
        ),
      },
      ...buildDocumentDetailPartnerMaterialFormColumns(t, 'supplier'),
      buildDocumentDetailLineNotesFormColumn(t),
    ],
    [quantityDecimals, priceDecimals, t],
  );

  const receiptNoticeReadonlyItemColumns = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.shipmentNotice.import.materialCode'),
        dataIndex: 'material_code',
        width: DOCUMENT_DETAIL_COL_WIDTH.spec,
        ellipsis: true,
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.import.materialName'),
        dataIndex: 'material_name',
        width: DOCUMENT_DETAIL_COL_WIDTH.material,
        ellipsis: true,
      },
      ...buildMaterialModelSpecColumns(t, {
        readOnly: true,
        specWidth: DOCUMENT_DETAIL_COL_WIDTH.spec,
        modelWidth: DOCUMENT_DETAIL_COL_WIDTH.spec,
      }),
      {
        title: t('app.kuaizhizao.purchaseOrder.col.noticeQty'),
        dataIndex: 'notice_quantity',
        width: DOCUMENT_DETAIL_COL_WIDTH.quantity,
        align: 'right' as const,
        render: (val: unknown, record: { material_unit?: string }) => (
          <QuantityWithUnitDisplay quantity={val} unit={record.material_unit} />
        ),
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.import.unitPrice'),
        dataIndex: 'unit_price',
        width: DOCUMENT_DETAIL_COL_WIDTH.unitPrice,
        align: 'right' as const,
        render: (val: unknown) => formatPrice(val),
      },
      ...buildPartnerMaterialLineColumns(t, 'supplier', {
        width: DOCUMENT_DETAIL_COL_WIDTH.spec,
      }),
      {
        title: t('app.kuaizhizao.purchaseOrder.form.lineNotes'),
        dataIndex: 'notes',
        width: DOCUMENT_DETAIL_COL_WIDTH.notes,
        ellipsis: true,
      },
    ],
    [t],
  );

  const editItemColumns = receiptNoticeReadonlyItemColumns;

  const detailItemColumns = useMemo(
    () => [
      ...receiptNoticeReadonlyItemColumns,
      {
        title: t('app.kuaizhizao.shipmentNotice.amount'),
        dataIndex: 'total_amount',
        width: DOCUMENT_DETAIL_COL_WIDTH.lineAmount,
        align: 'right' as const,
        render: (val: unknown) => formatAmount(val),
      },
    ],
    [receiptNoticeReadonlyItemColumns, t],
  );

  const initReceiptNoticeCreateForm = useCallback(async () => {
    setEditingId(null);
    createFormRef.current?.resetFields();
    const pending = pendingCreateFormValuesRef.current;
    if (pending) {
      pendingCreateFormValuesRef.current = null;
      createFormRef.current?.setFieldsValue(pending);
      return;
    }
    setPreviewCode(null);
    setEffectiveRuleCode(null);
    let ruleCode = getPageRuleCode('kuaizhizao-receipt-notice');
    let autoGenerate = isAutoGenerateEnabled('kuaizhizao-receipt-notice');
    try {
      const pageConfig = await getCodeRulePageConfig('kuaizhizao-receipt-notice');
      if (pageConfig?.ruleCode) {
        ruleCode = pageConfig.ruleCode;
        autoGenerate = !!pageConfig.autoGenerate;
      }
    } catch {
      /* 编号规则读取失败时仍打开表单 */
    }
    let noticeCode = '';
    if (autoGenerate && ruleCode) {
      setEffectiveRuleCode(ruleCode);
      try {
        const preview = await testGenerateCode({ rule_code: ruleCode });
        noticeCode = preview.code ?? '';
        setPreviewCode(noticeCode || null);
      } catch (e) {
        window.console.warn(t('app.kuaizhizao.receiptNotice.codePreviewFailed'), e);
        setPreviewCode(null);
      }
    }
    createFormRef.current?.setFieldsValue({
      notice_code: noticeCode,
      items: [defaultReceiptItem],
    });
  }, [defaultReceiptItem, t]);

  const handleCreate = () => {
    pendingCreateFormValuesRef.current = null;
    navigate(RECEIPT_NOTICE_CREATE_PATH);
  };

  useEffect(() => {
    if (!isFormPage) {
      formPageInitKeyRef.current = null;
      return;
    }
    const initKey = isCreatePage ? 'create' : `edit-${editRouteId}`;
    if (formPageInitKeyRef.current === initKey) return;
    formPageInitKeyRef.current = initKey;
    if (isCreatePage) {
      void initReceiptNoticeCreateForm();
    } else if (editRouteId != null) {
      void loadReceiptNoticeEditForm(editRouteId);
    }
  }, [editRouteId, initReceiptNoticeCreateForm, isCreatePage, isFormPage, loadReceiptNoticeEditForm]);


  const pullFromPurchaseOrderScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromPurchaseOrderQuery = useUniPullQuery<PullPurchaseOrderCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullFromPurchaseOrderScopeOptions,
    defaultScope: 'pullable',
    onOpen: () => {
      pullSourceOrderIdRef.current = undefined;
      setPullSourceOrderId(undefined);
      void listPurchaseOrders({ skip: 0, limit: 100 })
        .then((res) => {
          setPullSourceOrderOptions(
            (res?.data ?? [])
              .filter((row) => row.id != null && row.order_code)
              .map((row) => ({ value: row.id!, label: String(row.order_code) })),
          );
        })
        .catch((error: unknown) => {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.receiptNotice.pull.loadSourceFailed')));
          setPullSourceOrderOptions([]);
        });
    },
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const listRes = await listPurchaseOrderReceiptNoticePullLines({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          keyword: keyword.trim() || undefined,
          order_id: pullSourceOrderIdRef.current,
          pullable_only: isPullableScope(scope),
        });
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.receiptNotice.loadPurchaseOrdersFailed')));
        return { data: [], total: 0 };
      }
    },
    isRowDisabled: (record) => !isPullOpenLineSelectable(record),
    onConfirm: async (_keys, rows) => {
      const selectedIds = rows
        .filter((row) => isPullOpenLineSelectable(row))
        .map((row) => Number(row.id))
        .filter((id) => id > 0);
      if (!selectedIds.length) {
        messageApi.warning(t('app.kuaizhizao.receiptNotice.pull.selectLinesFirst'));
        return;
      }
      try {
        const res = await pullReceiptNoticesFromPurchaseOrderItems(selectedIds);
        messageApi.success(
          res.message ||
            t('app.kuaizhizao.shipmentNotice.createFromSourceSuccess', {
              source: pullFromPurchaseOrderAction.sourceLabel,
              target: pullFromPurchaseOrderAction.targetLabel,
            }),
        );
        pullFromPurchaseOrderQuery.closeModal();
        setStatsVersion((v) => v + 1);
        invalidateMenuBadgeCounts();
    actionRef.current?.reload();
      } catch (error: unknown) {
        messageApi.error(
          getApiErrorMessage(
            error,
            t('app.kuaizhizao.shipmentNotice.createFromSourceFailed', {
              source: pullFromPurchaseOrderAction.sourceLabel,
              target: pullFromPurchaseOrderAction.targetLabel,
            }),
          ),
        );
      }
    },
  });

  const onPurchaseOrderSelect = async (orderId: number) => {
    let order = purchaseOrderList.find((o: any) => (o.id ?? o.purchase_order_id) === orderId);
    if (!order) return;
    try {
      const detail = await getPurchaseOrder(orderId);
      order = detail;
    } catch {
      // use list data
    }
    const code = order.order_code || order.purchase_order_code || order.code;
    createFormRef.current?.setFieldsValue({
      purchase_order_code: code,
      supplier_id: order.supplier_id,
      supplier_name: order.supplier_name,
      supplier_contact: order.supplier_contact,
      supplier_phone: order.supplier_phone,
      department_id: order.department_id ?? undefined,
      department_name: order.department_name ?? undefined,
    });
    if (order.items && order.items.length > 0) {
      const items = order.items.map((it: any) => ({
        material_id: it.material_id ?? it.materialId,
        material_code: it.material_code || it.materialCode || '',
        material_name: it.material_name || it.materialName || '',
        material_spec: it.material_spec || it.materialSpec,
        material_model: it.material_model || it.materialModel,
        material_unit: it.unit || it.material_unit || it.materialUnit || defaultUnit,
        notice_quantity: Number(it.ordered_quantity ?? it.quantity) || 0,
        unit_price: Number(it.unit_price ?? it.unitPrice) || 0,
        partner_material_code: it.partner_material_code ?? it.partnerMaterialCode,
        partner_material_name: it.partner_material_name ?? it.partnerMaterialName,
        purchase_order_item_id: it.id ?? it.purchase_order_item_id,
        notes: it.notes,
      }));
      createFormRef.current?.setFieldsValue({ items });
    }
  };
  useNewShortcut(() => {
    if (!isFormPage) handleCreate();
  });
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.receiptNotice.create')),
    [t],
  );

  const handleCreateSubmit = async (values: any) => {
    const validItems = (values.items ?? []).filter((it: any) => it.material_id && (Number(it.notice_quantity) || 0) > 0);
    if (!validItems.length) {
      messageApi.error(t('app.kuaizhizao.shipmentNotice.itemsRequired'));
      throw new Error(t('app.kuaizhizao.shipmentNotice.itemsRequired'));
    }
    if (!values.purchase_order_id || !values.purchase_order_code) {
      messageApi.error(t('app.kuaizhizao.receiptNotice.selectPurchaseOrder'));
      throw new Error(t('app.kuaizhizao.receiptNotice.selectPurchaseOrder'));
    }
    const supplier = purchaseOrderList.find((o: any) => (o.id ?? o.purchase_order_id) === values.purchase_order_id) || {};
    let noticeCode = values.notice_code;
    const ruleCodeToUse = effectiveRuleCode || getPageRuleCode('kuaizhizao-receipt-notice');
    if (
      ruleCodeToUse &&
      (isAutoGenerateEnabled('kuaizhizao-receipt-notice') || effectiveRuleCode) &&
      (noticeCode === previewCode || !noticeCode)
    ) {
      try {
        const res = await generateCode({ rule_code: ruleCodeToUse });
        noticeCode = res.code;
      } catch (e) {
        window.console.warn(t('app.kuaizhizao.receiptNotice.codeGenerateFailed'), e);
      }
    }
    const shouldCommit = createCommitAfterSaveRef.current;
    createCommitAfterSaveRef.current = false;
    try {
      const created = (await receiptNoticeApi.create({
        notice_code: noticeCode || undefined,
        purchase_order_id: values.purchase_order_id,
        purchase_order_code: values.purchase_order_code,
        supplier_id: values.supplier_id ?? supplier.supplier_id,
        supplier_name: values.supplier_name ?? supplier.supplier_name,
        supplier_contact: values.supplier_contact,
        supplier_phone: values.supplier_phone,
        ...resolvePurchaseDepartmentPayload(
          values.department_id,
          resolveDepartmentName,
          values.department_name,
        ),
        warehouse_id: values.warehouse_id,
        warehouse_name: values.warehouse_name,
        planned_receipt_date: values.planned_receipt_date ? formatDateTime(values.planned_receipt_date, 'YYYY-MM-DD') : undefined,
        notes: values.notes,
        attachments: normalizeDocumentAttachments(values.attachments),
        items: validItems.map((it: any) => ({
          material_id: it.material_id,
          material_code: it.material_code,
          material_name: it.material_name,
          material_spec: it.material_spec,
          material_model: it.material_model,
          material_unit: it.material_unit || defaultUnit,
          ...pickDocumentLineDualQuantityFields(it as Record<string, unknown>),
          notice_quantity: Number(it.notice_quantity) || 0,
          unit_price: it.unit_price || 0,
          partner_material_code: it.partner_material_code,
          partner_material_name: it.partner_material_name,
          purchase_order_item_id: it.purchase_order_item_id,
          notes: it.notes,
          total_amount: computeSimpleDocumentLineTotal(
            Number(it.notice_quantity) || 0,
            Number(it.unit_price) || 0,
          ),
        })),
      })) as { id?: number };
      const savedId = created?.id;
      if (shouldCommit) {
        if (savedId == null) {
          messageApi.error(t('common.operationFailed'));
          return;
        }
        try {
          const { completed } = await runReceiptNoticeSaveAndAudit(savedId);
          if (!completed) {
            setEditingId(savedId);
            setEditingBusinessStatus('待收货');
            setEditingReviewStatus('草稿');
            formPageInitKeyRef.current = null;
            navigate(receiptNoticeEditPath(savedId));
            return;
          }
        } catch (error: unknown) {
          setEditingId(savedId);
          setEditingBusinessStatus('待收货');
          setEditingReviewStatus('草稿');
          editFormRef.current?.setFieldsValue({
            purchase_order_id: values.purchase_order_id,
            purchase_order_code: values.purchase_order_code,
            supplier_id: values.supplier_id,
            supplier_name: values.supplier_name,
            supplier_contact: values.supplier_contact,
            supplier_phone: values.supplier_phone,
            department_id: values.department_id,
            department_name: values.department_name,
            warehouse_id: values.warehouse_id,
            warehouse_name: values.warehouse_name,
            planned_receipt_date: values.planned_receipt_date,
            notes: values.notes,
            attachments: normalizeDocumentAttachments(values.attachments),
            items: validItems,
          });
          formPageInitKeyRef.current = null;
          navigate(receiptNoticeEditPath(savedId));
          messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
          setStatsVersion((v) => v + 1);
          actionRef.current?.reload();
          return;
        }
      } else {
        messageApi.success(t('common.createSuccess'));
      }
      setEffectiveRuleCode(null);
      setStatsVersion((v) => v + 1);
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      leaveReceiptNoticeFormPage();
    } catch (error: any) {
      messageApi.error(error.message || t('common.createFailed'));
      throw error;
    }
  };

  const handleEditSubmit = async (values: any) => {
    const saveId = editingId ?? editRouteId;
    if (!saveId) return;
    const shouldCommit = editCommitAfterSaveRef.current;
    editCommitAfterSaveRef.current = false;
    try {
      await receiptNoticeApi.update(String(saveId), {
        supplier_contact: values.supplier_contact,
        supplier_phone: values.supplier_phone,
        ...resolvePurchaseDepartmentPayload(
          values.department_id,
          resolveDepartmentName,
          values.department_name,
        ),
        warehouse_id: values.warehouse_id,
        warehouse_name: values.warehouse_name,
        planned_receipt_date: values.planned_receipt_date ? formatDateTime(values.planned_receipt_date, 'YYYY-MM-DD') : undefined,
        notes: values.notes,
        attachments: normalizeDocumentAttachments(values.attachments),
      });
      if (shouldCommit) {
        try {
          const { completed } = await runReceiptNoticeSaveAndAudit(saveId);
          if (!completed) {
            return;
          }
        } catch (error: unknown) {
          messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
          actionRef.current?.reload();
          return;
        }
      } else {
        messageApi.success(t('common.updateSuccess'));
      }
      if (noticeDetail?.id === saveId) {
        const fresh = await receiptNoticeApi.get(String(saveId));
        setNoticeDetail(fresh as ReceiptNoticeDetail);
      }
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      leaveReceiptNoticeFormPage();
    } catch (error: any) {
      messageApi.error(error.message || t('common.updateFailed'));
      throw error;
    }
  };

  const detailColumns: ProDescriptionsItemProps<ReceiptNoticeDetail>[] = useMemo(
    () =>
      alignDescriptionColumns([
        {
          title: t('app.kuaizhizao.shipmentNotice.noticeCode'),
          dataIndex: 'notice_code',
          render: (_, entity) => (
            <Typography.Text copyable={{ text: String(entity.notice_code ?? '') }}>{entity.notice_code ?? '-'}</Typography.Text>
          ),
        },
        {
          title: t('app.kuaizhizao.receiptNotice.purchaseOrderCode'),
          dataIndex: 'purchase_order_code',
        },
        { title: t('app.kuaizhizao.receiptNotice.supplier'), dataIndex: 'supplier_name' },
        { title: t('field.supplier.contactPerson'), dataIndex: 'supplier_contact' },
        { title: t('field.supplier.phone'), dataIndex: 'supplier_phone' },
        { title: t('app.kuaizhizao.receiptNotice.inboundWarehouse'), dataIndex: 'warehouse_name' },
        { title: t('app.kuaizhizao.receiptNotice.plannedReceiptDate'), dataIndex: 'planned_receipt_date', valueType: 'date' },
        { title: t('app.kuaizhizao.shipmentNotice.notifiedAt'), dataIndex: 'notified_at', valueType: 'dateTime' },
        {
          title: t('app.kuaizhizao.receiptNotice.linkedInboundReceipt'),
          dataIndex: 'purchase_receipt_code',
        },
        { title: t('common.remark'), dataIndex: 'notes', span: 3 },
      ] as ProDescriptionsItemProps<ReceiptNoticeDetail>[]),
    [t, i18n.language],
  );

  const renderCreateForm = () => (
    <>
      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionBasic')}>
      <div className="document-form-untitled-groups">
        <div className="document-form-untitled-group">
      <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
        <Col {...receiptNoticeFifthCol(0)}>
          <ProFormText
            name="notice_code"
            label={t('app.kuaizhizao.shipmentNotice.noticeCode')}
            placeholder={isAutoGenerateEnabled('kuaizhizao-receipt-notice') ? t('app.kuaizhizao.receiptNotice.codeAutoPlaceholder') : t('app.kuaizhizao.receiptNotice.codeManualPlaceholder')}
            rules={[{ required: true, message: t('app.kuaizhizao.shipmentNotice.codeRequired') }]}
          />
        </Col>
        <Col {...receiptNoticeFifthCol(1)}>
          <ProForm.Item name="purchase_order_id" label={t('app.kuaizhizao.receiptNotice.purchaseOrder')} rules={[{ required: true, message: t('app.kuaizhizao.receiptNotice.selectPurchaseOrder') }]}>
            <Select
              placeholder={t('app.kuaizhizao.receiptNotice.selectPurchaseOrder')}
              showSearch
              optionFilterProp="label"
              options={purchaseOrderList.map((o: any) => ({
                value: o.id ?? o.purchase_order_id,
                label: `${o.order_code || o.purchase_order_code || o.code || ''} - ${o.supplier_name || ''}`,
              }))}
              onChange={onPurchaseOrderSelect}
            />
          </ProForm.Item>
        </Col>
        <Col {...receiptNoticeFifthCol(2)}>
          <ProFormText name="supplier_name" label={t('app.kuaizhizao.receiptNotice.supplier')} placeholder={t('app.kuaizhizao.receiptNotice.supplierPlaceholder')} rules={[{ required: true, message: t('app.kuaizhizao.receiptNotice.supplierRequired') }]} />
        </Col>
        <PurchaseSupplierPartnerDetailBridge
          supplierList={supplierList as unknown as Array<Record<string, unknown>>}
          hostResource={KUAIZHIZAO_DOC_HOST.receiptNotice}
        >
          <Col {...receiptNoticeFifthCol(3)}>
            <PurchaseSupplierContactFormField
              formRef={createFormRef}
              label={t('field.supplier.contactPerson')}
              placeholder={t('field.supplier.contactPersonPlaceholder')}
            />
          </Col>
          <Col {...receiptNoticeFifthCol(4)}>
            <PurchaseSupplierPhoneFormField
              label={t('field.supplier.phone')}
              placeholder={t('field.supplier.phonePlaceholder')}
            />
          </Col>
        </PurchaseSupplierPartnerDetailBridge>
      </Row>
      <ProFormText name="purchase_order_code" hidden />
      <ProFormText name="supplier_id" hidden />
      <PurchaseSupplierPartnerDetailBridge
        supplierList={supplierList as unknown as Array<Record<string, unknown>>}
        hostResource={KUAIZHIZAO_DOC_HOST.receiptNotice}
      >
        <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
          <Col {...receiptNoticeFifthCol(0)}>
            <UniWarehouseSelect
              name="warehouse_id"
              label={t('app.kuaizhizao.receiptNotice.inboundWarehouse')}
              placeholder={t('app.kuaizhizao.receiptNotice.selectInboundWarehouse')}
              onChange={(val, wh) => createFormRef.current?.setFieldsValue({ warehouse_name: wh?.name ?? '' })}
            />
          </Col>
          <Col {...receiptNoticeFifthCol(1)}>
            <ProFormDatePicker name="planned_receipt_date" label={t('app.kuaizhizao.receiptNotice.plannedReceiptDate')} fieldProps={buildFutureDateShortcutFieldProps({ getForm: () => createFormRef.current, fieldName: 'planned_receipt_date', t })} />
          </Col>
          <Col {...receiptNoticeFifthCol(2)}>
            <PurchaseDepartmentFormField
              options={departmentOptions}
              loading={departmentOptionsLoading}
            />
          </Col>
        </Row>
      </PurchaseSupplierPartnerDetailBridge>
      <ProFormText name="warehouse_name" hidden />
        </div>
      </div>
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionLines')}>
      <DocumentDetailTableStyles />
      <UniTableDetail
        name="items"
        title={t('app.kuaizhizao.shipmentNotice.noticeItems')}
        required
        requiredMessage={t('app.kuaizhizao.shipmentNotice.noticeItemsRequired')}
        headerExtra={(
          <Space size={8}>
            <Button
              type="default"
              icon={<ImportOutlined />}
              onClick={() => setImportVisible(true)}
            >
              {t('common.importDetail')}
            </Button>
            <Button
              type="default"
              icon={<PlusOutlined />}
              onClick={() => {
                const items = [...(createFormRef.current?.getFieldValue('items') ?? [])];
                items.push({ ...defaultReceiptItem });
                createFormRef.current?.setFieldsValue({ items });
              }}
            >
              {t('common.addDetail')}
            </Button>
            <Button
              type="default"
              icon={<AppstoreAddOutlined />}
              onClick={() => setMaterialPickerOpen(true)}
            >
              {t('app.kuaizhizao.common.materialBatchSelect')}
            </Button>
          </Space>
        )}
        columns={receiptNoticeFormItemColumns}
        disabledAdd
        minRows={1}
        initialValue={{ ...defaultReceiptItem }}
        tableProps={DOCUMENT_DETAIL_TABLE_PROPS}
      />
      <ReceiptNoticeFormSummary />
      <ProFormTextArea name="notes" label={t('common.remark')} placeholder={t('common.remark')} fieldProps={{ rows: 3 }} />
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionAttachments')} marginBottom={0}>
        <DocumentAttachmentsField category="receipt_notice_attachments" label={false} />
      </DetailDrawerSection>
    </>
  );

  const renderEditForm = () => (
    <>
      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionBasic')}>
      <div className="document-form-untitled-groups">
        <div className="document-form-untitled-group">
      <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
        <Col {...receiptNoticeFifthCol(0)}>
          <ProFormText name="purchase_order_code" label={t('app.kuaizhizao.receiptNotice.purchaseOrderCode')} disabled />
        </Col>
        <Col {...receiptNoticeFifthCol(1)}>
          <ProFormText name="supplier_name" label={t('app.kuaizhizao.receiptNotice.supplier')} disabled />
        </Col>
        <PurchaseSupplierPartnerDetailBridge
          supplierList={supplierList as unknown as Array<Record<string, unknown>>}
          hostResource={KUAIZHIZAO_DOC_HOST.receiptNotice}
        >
          <Col {...receiptNoticeFifthCol(2)}>
            <PurchaseSupplierContactFormField
              formRef={editFormRef}
              label={t('field.supplier.contactPerson')}
              placeholder={t('field.supplier.contactPersonPlaceholder')}
            />
          </Col>
          <Col {...receiptNoticeFifthCol(3)}>
            <PurchaseSupplierPhoneFormField
              label={t('field.supplier.phone')}
              placeholder={t('field.supplier.phonePlaceholder')}
            />
          </Col>
          <Col {...receiptNoticeFifthCol(4)}>
            <UniWarehouseSelect
              name="warehouse_id"
              label={t('app.kuaizhizao.receiptNotice.inboundWarehouse')}
              placeholder={t('app.kuaizhizao.receiptNotice.selectInboundWarehouse')}
              onChange={(val, wh) => editFormRef.current?.setFieldsValue({ warehouse_name: wh?.name ?? '' })}
            />
          </Col>
        </PurchaseSupplierPartnerDetailBridge>
      </Row>
      <ProFormText name="supplier_id" hidden />
      <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
        <Col {...receiptNoticeFifthCol(0)}>
          <ProFormDatePicker name="planned_receipt_date" label={t('app.kuaizhizao.receiptNotice.plannedReceiptDate')} fieldProps={buildFutureDateShortcutFieldProps({ getForm: () => editFormRef.current, fieldName: 'planned_receipt_date', t })} />
        </Col>
        <Col {...receiptNoticeFifthCol(1)}>
          <PurchaseDepartmentFormField
            options={departmentOptions}
            loading={departmentOptionsLoading}
          />
        </Col>
      </Row>
      <ProFormText name="warehouse_name" hidden />
        </div>
      </div>
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionLines')}>
      <DocumentDetailTableStyles />
      <div className="uni-table-detail" style={{ width: '100%' }}>
        <div style={{ fontWeight: 500, marginBottom: 8 }}>{t('app.kuaizhizao.shipmentNotice.noticeItems')}</div>
        <AntForm.Item noStyle shouldUpdate={(prev: any, curr: any) => prev?.items !== curr?.items}>
          {({ getFieldValue }: any) => {
            const items = getFieldValue('items') ?? [];
            return (
              <Table
                size="small"
                dataSource={items.map((it: any, i: number) => ({ ...it, key: i }))}
                rowKey="key"
                pagination={false}
                columns={editItemColumns}
              />
            );
          }}
        </AntForm.Item>
      </div>
      <ReceiptNoticeFormSummary />
      <ProFormTextArea name="notes" label={t('common.remark')} placeholder={t('common.remark')} fieldProps={{ rows: 3 }} />
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionAttachments')} marginBottom={0}>
        <DocumentAttachmentsField category="receipt_notice_attachments" label={false} />
      </DetailDrawerSection>
    </>
  );

  const statCards: StatCard[] = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.receiptNotice.statTotal'),
        value: localStats.total,
        valueStyle: { color: token.colorPrimary },
        backgroundChart: <SimpleSparkline data={RN_STAT_SPARK_1} color={token.colorPrimary} />,
      },
      {
        title: t('app.kuaizhizao.receiptNotice.statusPendingReceipt'),
        value: localStats.pending,
        valueStyle: { color: token.colorWarning },
        backgroundChart: <SimpleSparkline data={RN_STAT_SPARK_2} color={token.colorWarning} />,
      },
      {
        title: t('app.kuaizhizao.shipmentNotice.statusNotified'),
        value: localStats.notified,
        valueStyle: { color: token.colorInfo },
        backgroundChart: <SimpleSparkline data={RN_STAT_SPARK_3} color={token.colorInfo} />,
      },
      {
        title: t('app.kuaizhizao.receiptNotice.statusReceived'),
        value: localStats.received,
        valueStyle: { color: token.colorSuccess },
        backgroundChart: <SimpleSparkline data={RN_STAT_SPARK_4} color={token.colorSuccess} />,
      },
    ],
    [localStats, t, token, i18n.language],
  );

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    detailColumns, noticeDetail as unknown as Record<string, unknown>,
    'receipt_notice',
  );

  const receiptNoticeAttachments = documentAttachmentsFromRecord(noticeDetail);
  const showReceiptNoticeAttachments =
    Boolean(noticeDetail) && hasDocumentAttachments(receiptNoticeAttachments);

  const receiptNoticeCanCommitEdit =
    isCreatePage
    || (['待收货'].includes(String(editingBusinessStatus ?? '').trim())
      && ['', '草稿', 'draft', 'DRAFT', '已驳回', '审核驳回', 'rejected'].includes(
        String(editingReviewStatus ?? '').trim(),
      ));

  const triggerReceiptNoticeCommit = useCallback(() => {
    if (isCreatePage) {
      createCommitAfterSaveRef.current = true;
      void createFormRef.current?.submit?.();
      return;
    }
    editCommitAfterSaveRef.current = true;
    void editFormRef.current?.submit?.();
  }, [isCreatePage]);

  const submitReceiptNoticeForm = useCallback(() => {
    if (isCreatePage) {
      void createFormRef.current?.submit?.();
      return;
    }
    void editFormRef.current?.submit?.();
  }, [isCreatePage]);

  useSubmitShortcut(submitReceiptNoticeForm, isFormPage);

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
                  onClick={leaveReceiptNoticeFormPage}
                />
                <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
                  {isCreatePage
                    ? t('app.kuaizhizao.receiptNotice.create')
                    : t('app.kuaizhizao.receiptNotice.edit')}
                </Typography.Title>
              </Space>
              <DocumentFormPageHeaderActions
                onCancel={leaveReceiptNoticeFormPage}
                onSaveDraft={submitReceiptNoticeForm}
                onPrimarySubmit={submitReceiptNoticeForm}
                isCreatePage={isCreatePage}
                showSaveDraft={false}
                canSubmitAfterSave={false}
                showCommitSubmit={receiptNoticeCanCommitEdit}
                onCommitSubmit={triggerReceiptNoticeCommit}
              />
            </>
          }
        >
          <Spin spinning={formPageLoading}>
            <div className="form-modal-content-inner">
              <ProForm
                formRef={isCreatePage ? createFormRef : editFormRef}
                layout="vertical"
                submitter={false}
                scrollToFirstError
                initialValues={isCreatePage ? { items: [defaultReceiptItem] } : undefined}
                onFinish={isCreatePage ? handleCreateSubmit : handleEditSubmit}
              >
                {isCreatePage ? renderCreateForm() : renderEditForm()}
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
        {receiptNoticeInitiatorModal}
        {isCreatePage ? (
          <UniMaterialBatchPicker
            open={materialPickerOpen}
            onCancel={() => setMaterialPickerOpen(false)}
            onConfirm={appendReceiptNoticeItemsFromMaterials}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      <ListPageTemplate statCards={statCards}>
        <UniTable
          headerTitle={t('app.kuaizhizao.receiptNotice.title')}
          columnPersistenceId={RECEIPT_NOTICE_LIST_PERSISTENCE_ID}
          actionRef={actionRef}
          rowKey={dataViewMode === 'detail' ? '_rowKey' : 'id'}
          columns={columns}
          viewTypes={['table', 'detailTable', 'help']}
          defaultViewType={viewTypeState === 'help' ? 'table' : viewTypeState}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.receiptNotice)}
          onViewTypeChange={(v) => {
            dataViewModeRef.current = resolveDetailTableViewMode(v as 'table' | 'detailTable' | 'help');
            setViewTypeState(v as 'table' | 'detailTable' | 'help');
            setTimeout(() => actionRef.current?.reload(), 0);
          }}
          detailTableColumns={detailTableColumns}
          showAdvancedSearch={true}
          skipFuzzyPinyinClientFilter
          pinnedTabsField={LIST_LIFECYCLE_STAGE_FIELD}
          pinnedTabsValueEnum={receiptNoticeLifecycleValueEnum}
          showCreateButton={false}
          createButtonText={createButtonLabel}
          onCreate={handleCreate}
          toolBarRender={() => [
            <UniPullCreateToolbar
              compactKey="create-receipt-notice-with-pull"
              createIcon={<PlusOutlined />}
              createLabel={createButtonLabel}
              onCreate={handleCreate}
              menuItems={[
                ...buildKuaizhizaoPullCreateMenuItems(t, [
                  {
                    key: 'pull-from-purchase-order',
                    actionKey: 'receipt_notice.pull_from_purchase_order',
                    onClick: () => {
                      pullFromPurchaseOrderQuery.openModal();
                    },
                  },
                ]),
                { type: 'divider' as const, key: 'copy-selected-divider' },
                {
                  key: 'copy-selected',
                  label: t('app.kuaizhizao.receiptNotice.copySelectedCreate'),
                  disabled: selectedNoticesForBatch.length !== 1,
                  onClick: () => void handleCopySelectedReceiptNotice(),
                },
              ]}
            />,
            <UniPushToolbarButton
              key={`receipt-notice-push-${selectedNoticeForToolbar?.id ?? 'none'}`}
              menuItems={toolbarPushMenuItems}
              disabled={selectedRowKeys.length !== 1 || !selectedNoticeForToolbar}
              disabledReason={toolbarPushDisabledReason}
              sourceDocument={
                selectedNoticeForToolbar?.id
                  ? { type: 'receipt_notice', id: Number(selectedNoticeForToolbar.id) }
                  : null
              }
              pushTargets={{ 'push-purchase-receipt': 'purchase_receipt' }}
            />,
            <UniBatchMenuButton
              key="receipt-notice-submit"
              selectedRowKeys={selectedRowKeys}
              menuItems={receiptNoticeToolbarAuditMenus.submitItems}
              buttonText={t('common.submit')}
            />,
            <UniBatchMenuButton
              key="receipt-notice-audit"
              selectedRowKeys={selectedRowKeys}
              menuItems={receiptNoticeToolbarAuditMenus.auditItems}
              buttonText={t('components.uniAction.audit')}
            />,
          ]}
          enableRowSelection={viewTypeState !== 'detailTable'}
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          showDeleteButton
          deleteButtonText={t('common.delete')}
          onDelete={handleBatchDelete}
          deleteConfirmTitle={(count) => t('app.kuaizhizao.receiptNotice.confirmBatchDelete', { count })}
          toolBarActionsAfterBatch={[
            ...(viewTypeState !== 'detailTable'
              ? [
                  <UniBatchMenuButton
                    key="receipt-notice-batch-actions"
                    selectedRowKeys={selectedRowKeys}
                    menuItems={receiptNoticeToolbarBatchMenuItems}
                    buttonText={t('components.uniBatch.batchActions')}
                    appendAuditDetail={false}
                  />,
                ]
              : []),
            <UniCapabilityBatchButton
              key="receipt-notice-notify"
              selectedRowKeys={selectedRowKeys}
              selectedRecords={selectedNoticesForBatch}
              capabilityKey="notify"
              permAllowed={receiptNoticePerms.canAction?.('submit') ?? false}
              batchAllowed={receiptNoticeBatchNotifyAllowed}
              onRun={(id) => receiptNoticeApi.notify(String(id))}
              notAllowedMessage={t('app.kuaizhizao.shipmentNotice.batchNotifyNotAllowed')}
              onSuccess={() => {
                setSelectedRowKeys([]);
                setStatsVersion((v) => v + 1);
                invalidateMenuBadgeCounts();
    actionRef.current?.reload();
              }}
              requireConfirm
              labels={{
                single: t('app.kuaizhizao.receiptNotice.notifyWarehouse'),
                batch: t('app.kuaizhizao.shipmentNotice.batchNotifyWarehouse'),
              }}
              icon={<SendOutlined />}
              size="medium"
              color="green"
              variant="solid"
            />,
            <UniCapabilityBatchButton
              key="receipt-notice-withdraw"
              selectedRowKeys={selectedRowKeys}
              selectedRecords={selectedNoticesForBatch}
              capabilityKey="withdraw"
              permAllowed={receiptNoticePerms.canAction?.('revoke') ?? false}
              batchAllowed={receiptNoticeBatchWithdrawAllowed}
              onRun={(id) => receiptNoticeApi.withdraw(String(id))}
              notAllowedMessage={t('app.kuaizhizao.shipmentNotice.batchWithdrawNotAllowed')}
              onSuccess={() => {
                setSelectedRowKeys([]);
                setStatsVersion((v) => v + 1);
                invalidateMenuBadgeCounts();
    actionRef.current?.reload();
              }}
              requireConfirm
              labels={{
                single: t('app.kuaizhizao.shipmentNotice.withdrawNotify'),
                batch: t('app.kuaizhizao.shipmentNotice.batchWithdrawNotify'),
              }}
              icon={<RollbackOutlined />}
              size="medium"
              color="orange"
              variant="solid"
            />,
          ]}
          onTableDataChange={(rows) => {
            if (dataViewModeRef.current === 'order') {
              tableRowsRef.current = rows as ReceiptNotice[];
            }
          }}
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const apiParams = resolveReceiptNoticeListApiParams(
                params,
                sort,
                searchFormValues,
              ) as ReceiptNoticeListParams;
              const response = await receiptNoticeApi.list(apiParams);
              const notices = response?.data ?? [];
              const total = response?.total ?? notices.length;
              // 行缓存唯一真源：onTableDataChange（prefetch 会走本 request，禁止在此覆盖）
              if (dataViewModeRef.current === 'order') {
                return { data: notices, success: true, total };
              }
              const flatRows = flattenDocumentDetailRows<
                ReceiptNotice,
                NonNullable<ReceiptNoticeDetail['items']>[number]
              >({
                headers: notices,
                getHeaderId: (h) => h.id,
                getItems: (h) => (h as ReceiptNoticeDetail).items,
                buildRowKey: (h, item, index) =>
                  item?.id ? `rn-${h.id}-item-${item.id}` : `rn-${h.id}-idx-${index}`,
                mapItemRow: (h, item) => ({
                  ...item,
                  notice_id: h.id ?? 0,
                  notice_code: h.notice_code,
                  supplier_name: h.supplier_name,
                  purchase_order_code: h.purchase_order_code,
                  warehouse_name: h.warehouse_name,
                  planned_receipt_date: h.planned_receipt_date,
                  notified_at: h.notified_at,
                  status: h.status,
                  purchase_receipt_id: h.purchase_receipt_id,
                  purchase_receipt_code: h.purchase_receipt_code,
                  lifecycle: h.lifecycle,
                }),
                mapEmptyHeaderRow: (h) => ({
                  notice_id: h.id ?? 0,
                  notice_code: h.notice_code,
                  supplier_name: h.supplier_name,
                  material_code: '-',
                  material_name: '-',
                  material_unit: '',
                  notice_quantity: 0,
                  status: h.status,
                  purchase_receipt_id: h.purchase_receipt_id,
                  purchase_receipt_code: h.purchase_receipt_code,
                  lifecycle: h.lifecycle,
                  planned_receipt_date: h.planned_receipt_date,
                  notified_at: h.notified_at,
                }),
              }) as ReceiptNoticeItemRow[];
              return { data: flatRows, success: true, total };
            } catch {
              messageApi.error(t('app.kuaizhizao.shipmentNotice.listFailed'));
              return { data: [], success: false, total: 0 };
            }
          }}
        />
      </ListPageTemplate>

      <UniPullQueryModal<PullPurchaseOrderCandidate>
        open={pullFromPurchaseOrderQuery.open}
        title={pullFromPurchaseOrderAction.label}
        onCancel={pullFromPurchaseOrderQuery.closeModal}
        onOk={pullFromPurchaseOrderQuery.handleConfirm}
        rowKey="id"
        columns={pullPurchaseOrderColumns}
        dataSource={pullFromPurchaseOrderQuery.dataSource}
        loading={pullFromPurchaseOrderQuery.loading}
        confirmLoading={pullFromPurchaseOrderQuery.confirmLoading}
        selectionType={pullFromPurchaseOrderQuery.selectionType}
        selectedRowKeys={pullFromPurchaseOrderQuery.selectedRowKeys}
        selectedRows={pullFromPurchaseOrderQuery.selectedRows}
        onSelectedRowKeysChange={pullFromPurchaseOrderQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromPurchaseOrderQuery.isRowDisabled}
        searchDraft={pullFromPurchaseOrderQuery.searchDraft}
        onSearchDraftChange={pullFromPurchaseOrderQuery.setSearchDraft}
        onSearchApply={pullFromPurchaseOrderQuery.handleSearchApply}
        onSearchClear={pullFromPurchaseOrderQuery.handleSearchClear}
        appliedKeyword={pullFromPurchaseOrderQuery.appliedKeyword}
        searchPlaceholder={t('app.kuaizhizao.receiptNotice.pull.searchPlaceholder')}
        filterExtra={(
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t('app.kuaizhizao.receiptNotice.pull.sourceDocPlaceholder')}
            style={{ width: 220, flexShrink: 0 }}
            value={pullSourceOrderId}
            options={pullSourceOrderOptions}
            onChange={(value) => {
              const nextId = Number(value);
              const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
              pullSourceOrderIdRef.current = next;
              setPullSourceOrderId(next);
              pullFromPurchaseOrderQuery.handleSearchApply(
                pullFromPurchaseOrderQuery.appliedKeyword,
              );
            }}
          />
        )}
        getRowLabel={(row) =>
          [row.order_code, row.material_code].filter(Boolean).join(' ')
        }
        page={pullFromPurchaseOrderQuery.page}
        pageSize={pullFromPurchaseOrderQuery.pageSize}
        total={pullFromPurchaseOrderQuery.total}
        onPageChange={pullFromPurchaseOrderQuery.handlePageChange}
        scopeOptions={pullFromPurchaseOrderQuery.scopeOptions}
        scope={pullFromPurchaseOrderQuery.scope}
        onScopeChange={pullFromPurchaseOrderQuery.handleScopeChange}
        okText={t('app.kuaizhizao.receiptNotice.pull.ok')}
      />

      <DetailDrawerTemplate
        title={t('app.kuaizhizao.receiptNotice.detailTitle', {
          suffix: noticeDetail?.notice_code ? ` - ${noticeDetail.notice_code}` : '',
        })}
        open={detailDrawerVisible}
        zIndex={receiptNoticeDetailDrawerZIndex}
        onClose={() => {
          setDetailDrawerVisible(false);
          setNoticeDetail(null);
        }}
        size={DRAWER_CONFIG.HALF_WIDTH}
        extra={
          noticeDetail ? (
            <Space>
              <UniWorkflowActions
                {...rowActionKind('skip')}
                record={noticeDetail}
                entityName={t('app.kuaizhizao.receiptNotice.entityName')}
                entityType="receipt_notice"
                auditNodeKey="receipt_notice"
                unifiedAudit
                resourcePrefix={RECEIPT_NOTICE_RESOURCE}
                statusField="status"
                reviewStatusField="review_status"
                draftStatuses={['待收货']}
                pendingStatuses={['待审核']}
                approvedStatuses={['审核通过', '已通过', '已审核']}
                rejectedStatuses={['审核驳回', '已驳回']}
                onSuccess={() => {
                  actionRef.current?.reload();
                }}
              />
              <DetailDrawerActions
              items={[
                {
                  key: 'notify',
                  visible: noticeDetail.capabilities?.notify?.allowed === true,
                  render: () => (
                    <Button {...rowActionKind('submit')} onClick={() => handleNotify(noticeDetail)}>
                      {t('app.kuaizhizao.shipmentNotice.notifyWarehouse')}
                    </Button>
                  ),
                },
                {
                  key: 'withdraw',
                  visible: noticeDetail.capabilities?.withdraw?.allowed === true,
                  render: () => (
                    <ActionConfirmPopconfirm title={t('app.kuaizhizao.shipmentNotice.withdrawNotify')} description={t('app.kuaizhizao.receiptNotice.withdrawConfirmContent', { code: noticeDetail.notice_code })} onConfirm={() => executeWithdraw(noticeDetail)}>
              <Button {...rowActionKind('revoke')} onClick={(e) => e.stopPropagation()}>
                      {t('app.kuaizhizao.shipmentNotice.withdrawNotify')}
                    </Button>
            </ActionConfirmPopconfirm>
                  ),
                },
                {
                  key: 'edit',
                  visible: noticeDetail.capabilities?.update?.allowed === true,
                  render: () => (
                    <Button
                      {...rowActionKind('update')}
                      onClick={() => {
                        setDetailDrawerVisible(false);
                        handleEdit(noticeDetail);
                      }}
                    >
                      {t('common.edit')}
                    </Button>
                  ),
                },
                {
                  key: 'delete',
                  visible: noticeDetail.capabilities?.delete?.allowed === true,
                  render: () => (
                    <ActionConfirmPopconfirm title={t('app.kuaizhizao.receiptNotice.deleteModalTitle')} description={t('app.kuaizhizao.shipmentNotice.deleteConfirmContent', { code: noticeDetail.notice_code })} onConfirm={() => executeDelete(noticeDetail)}>
              <Button {...rowActionKind('delete')} onClick={(e) => e.stopPropagation()}>
                      {t('common.delete')}
                    </Button>
            </ActionConfirmPopconfirm>
                  ),
                },
              ]}
            />
            </Space>
          ) : null
        }
        collaborationTitleSuffix={
          receiptNoticeLifecycle?.nextStepSuggestions?.length ? (
            <Typography.Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>
              {t('common.next')}：
              {receiptNoticeLifecycle.nextStepSuggestions.join(t('components.uniLifecycle.nextStepSeparator'))}
            </Typography.Text>
          ) : undefined
        }
        collaborationAuditRecord={noticeDetail}
        basic={
          noticeDetail ? (
            <Descriptions
              column={3}
              size="small"
              items={timeconfigBasicItems}
            />
          ) : null
        }
        collaboration={
          receiptNoticeLifecycle && (receiptNoticeLifecycle.mainStages ?? []).length > 0 ? (
            <UniLifecycleStepper
              steps={receiptNoticeLifecycle.mainStages ?? []}
              status={receiptNoticeLifecycle.status}
              showLabels
              nextStepSuggestions={receiptNoticeLifecycle.nextStepSuggestions}
              hideNextStepSuggestions={Boolean(receiptNoticeLifecycle.nextStepSuggestions?.length)}
            />
          ) : null
        }
        supplementary={
          showReceiptNoticeAttachments ? (
            <DocumentAttachmentsReadonly attachments={receiptNoticeAttachments} />
          ) : undefined
        }
        supplementaryTitle={
          showReceiptNoticeAttachments ? t('app.uniDetail.sectionAttachments') : undefined
        }
        supplementaryVisible={showReceiptNoticeAttachments}
        lines={
          noticeDetail ? (
            noticeDetail.items && noticeDetail.items.length > 0 ? (
              <Table
                size="small"
                tableLayout="fixed"
                style={{ minWidth: RN_DETAIL_ITEMS_MIN_WIDTH }}
                rowKey={(record: any, idx?: number) => record?.id ?? idx}
                columns={detailItemColumns}
                dataSource={noticeDetail.items}
                pagination={false}
                bordered
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.shipmentNotice.noDetailItems')} />
            )
          ) : null
        }
        timeline={
          noticeDetail ? (
            receiptNoticeTracking.data && !receiptNoticeTracking.loading ? (
              <DocumentTrackingTimelineBody data={receiptNoticeTracking.data} />
            ) : receiptNoticeTracking.error ? (
              <Typography.Text type="danger">{receiptNoticeTracking.error}</Typography.Text>
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.shipmentNotice.noOperationRecords')} />
            )
          ) : null
        }
        traceDocument={
          noticeDetail?.id != null
            ? {
                documentType: 'receipt_notice',
                documentId: noticeDetail.id,
                selfDocumentId: noticeDetail.id,
                renderBriefActions: (doc) => (
                  <WarehouseTraceBriefPrimaryActions
                    doc={doc}
                    t={t}
                    navigate={navigate}
                    closeDrawer={() => {
                      setDetailDrawerVisible(false);
                      setNoticeDetail(null);
                    }}
                  />
                ),
              }
            : undefined
        }
      />

      <Modal
        title={t('app.kuaizhizao.shipmentNotice.notifyWarehouse')}
        open={notifyPreviewOpen}
        width={1100}
        onCancel={resetNotifyPreviewModal}
        okText={t('app.kuaizhizao.shipmentNotice.notifyWarehouse')}
        cancelText={t('common.cancel')}
        confirmLoading={notifyPreviewConfirming}
        onOk={() => void handleNotifyPreviewConfirm()}
        okButtonProps={{
          disabled: notifyPreviewLoading || !notifyPreviewData || !!notifyPreviewData?.has_blocking_issues,
        }}
      >
        {notifyPreviewLoading ? (
          <div style={{ minHeight: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Spin />
            <div style={{ color: 'var(--ant-color-primary)' }}>{t('app.kuaizhizao.salesOrder.loadingPreview')}</div>
          </div>
        ) : notifyPreviewData ? (
          <div>
            <p style={{ marginBottom: 12, fontWeight: 500 }}>{notifyPreviewData.summary}</p>
            {notifyPreviewData.has_blocking_issues ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                title={
                  (notifyPreviewData.line_blocking_issues && notifyPreviewData.line_blocking_issues.length > 0
                    ? notifyPreviewData.line_blocking_issues.join('；')
                    : null) ||
                  receiptNoticeCapabilityReasonMessage(notifyPreviewData.blocking_reason, t) ||
                  t('app.kuaizhizao.receiptNotice.notifyPreviewBlocked')
                }
              />
            ) : null}
            {notifyPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={notifyPreviewData.items}
                rowKey={(row) => String(row.item_id)}
                pagination={false}
                scroll={{ x: 960 }}
                columns={[
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', width: 130, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', width: 160, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', width: 90, align: 'right', render: formatQuantity },
                  { title: t('app.kuaizhizao.purchaseOrder.col.noticeQty'), dataIndex: 'notice_quantity', width: 90, align: 'right', render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colShippedQty'), dataIndex: 'pushed_quantity', width: 90, align: 'right', render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colShippableQty'), dataIndex: 'max_push_quantity', width: 90, align: 'right', render: formatQuantity },
                ]}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.receiptNotice.notifyPreviewNoLines')} />
            )}
            {notifyPreviewData.tip ? (
              <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
                {notifyPreviewData.tip}
              </Typography.Paragraph>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
};

export default ReceiptNoticesPage;
