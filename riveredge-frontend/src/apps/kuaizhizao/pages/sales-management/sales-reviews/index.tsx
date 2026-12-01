/**
 * 订单评审列表与详情
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ActionType, ProColumns, ProDescriptionsItemProps } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Descriptions,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Result,
  Select,
  Space,
  Spin,
  Table,
  Typography,
} from 'antd';
import { ArrowLeftOutlined, DeleteOutlined, EditOutlined, PlusOutlined, PrinterOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { UniTable } from '../../../../../components/uni-table';
import {
  MaterialStackedCell,
  UniTableStackedPrimaryCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../shared/documentLineMaterialsPreview';
import {
  ListPageTemplate,
  DetailDrawerTemplate,
  DRAWER_CONFIG,
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageLayout,
  DocumentFormPageHeaderActions,
  useDetailDrawerDescriptionItems,
} from '../../../../../components/layout-templates';
import { rowActionKind, rowActionLabelKeep } from '../../../../../components/uni-action';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { UniBatchButton, UniAuditBatchMenuButton } from '../../../../../components/uni-batch';
import { buildUniPushMenuItems, UniPushToolbarButton } from '../../../../../components/uni-push';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { setCustomPageTitle, removeCustomPageTitle } from '../../../../../utils/customPageTitle';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import {
  quotationCapabilityAllowed,
  quotationCapabilityReasonMessage,
} from '../../../../../hooks/useDocumentCapabilities';
import { NEW_SHORTCUT_HINT } from '../../../../../utils/globalNewShortcut';
import { formatDateTime, formatBusinessDateOnly, todaySiteDateString, formatAmount, formatPrice, formatQuantity } from '../../../../../utils/format';
import {
  resolveDocumentStackedPartyPrimary,
  renderDocumentAmountDisplay,
} from '../../../utils/documentFieldDisplay';
import { resolveSalesReviewListApiParams } from '../../../utils/salesReviewListCore';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { getAntdModal } from '../../../../../utils/antdAppApis';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import { downloadRecordsAsXlsx } from '../../../../../utils/exportRecordsXlsx';
import {
  renderSalesReviewRiskMarkerTag,
  renderSalesReviewStatusTag,
  renderSalesReviewUrgencyMarkerTag,
  translateSalesReviewStatus,
} from '../../../utils/salesReviewPresentation';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniPullQueryModal,
  buildDefaultPullOpenLineQtyColumns,
  buildPullQueryMaterialIdentityColumn,
  buildPullQueryPartnerDocumentColumn,
  isPullOpenLineSelectable,
  isPullableScope,
  renderPullCapabilityTag,
  renderPullQueryOptionalDate,
  renderPullQueryOptionalText,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import { buildKuaizhizaoPullCreateMenuItems, resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import {
  handoffQuotationsToSalesReviewCreate,
  handoffSalesReviewToSalesOrderCreate,
  continuePoHandoffQueueIfAny,
} from '../../../utils/documentFlowHandoff';
import {
  buildDocumentCreateDraftKey,
  clearDocumentFormDraft,
  getDocumentFormDraft,
} from '../../../../../utils/documentFormDraftCache';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  salesReviewApi,
  type SalesReview,
  type SalesReviewListItem,
} from '../../../services/sales-review';
import {
  listQuotations,
  listQuotationSalesReviewPullLines,
  type Quotation,
  type QuotationSalesOrderPullLine,
} from '../../../services/quotation';
import { SalesReviewFormModal } from './FormModal';
import { SalesReviewReviewModal } from './ReviewModal';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  SalesReviewDeptOpinionsPanel,
  validateDeptOpinionForm,
} from './DeptOpinionsPanel';
import { buildSalesReviewBasicColumns } from './SalesReviewBasicInfo';

type SalesReviewBatchRecord = SalesReviewListItem & {
  capabilities: {
    submit: { allowed: boolean };
    withdraw_submit: { allowed: boolean };
  };
};

function synthesizeSalesReviewBatchCapabilities(row: SalesReviewListItem): SalesReviewBatchRecord {
  return {
    ...row,
    capabilities: {
      submit: { allowed: row.status === 'draft' || row.status === 'rejected' },
      withdraw_submit: { allowed: row.status === 'reviewing' },
    },
  };
}

const SALES_REVIEW_RESOURCE = 'kuaizhizao:sales-review';
const COLUMN_PERSISTENCE_ID = 'apps.kuaizhizao.pages.sales-management.sales-reviews-width-v3';
const SALES_REVIEW_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-reviews';
const SALES_REVIEW_CREATE_PATH = `${SALES_REVIEW_LIST_PATH}/new`;
const salesReviewEditPath = (id: number) => `${SALES_REVIEW_LIST_PATH}/${Number(id)}/edit`;

function canEditStatus(status?: string): boolean {
  return status === 'draft' || status === 'rejected';
}

/** 与后端 delete 允许状态一致 */
function canDeleteStatus(status?: string): boolean {
  return status === 'draft' || status === 'rejected' || status === 'cancelled';
}

type DocumentFlowSubmitExtras = {
  documentFlowSourceType?: string;
  documentFlowSourceId?: number;
  documentFlowSourceItemIds?: number[];
};

const SalesReviewsPage: React.FC = () => {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const isCreatePage = location.pathname.endsWith('/sales-reviews/new');
  const editRouteMatch = location.pathname.match(/\/sales-reviews\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage = editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isFormPage = isCreatePage || isEditPage;
  const leaveSalesReviewFormPage = useLeaveFormTab(SALES_REVIEW_LIST_PATH);
  const formPageInitKeyRef = useRef<string | null>(null);
  const formSubmitRef = useRef<(() => void) | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formEditing, setFormEditing] = useState<SalesReview | null>(null);
  const [formCreateSeed, setFormCreateSeed] = useState<Record<string, unknown> | null>(null);
  const pullFromQuotationAction = resolveKuaizhizaoDocumentAction(t, 'sales_review.pull_from_quotation');
  const pullSourceQuotationIdRef = useRef<number | undefined>(undefined);
  const [pullSourceQuotationId, setPullSourceQuotationId] = useState<number | undefined>();
  const [pullSourceQuotationOptions, setPullSourceQuotationOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const pushToSalesOrderAction = resolveKuaizhizaoDocumentAction(t, 'sales_order.pull_from_sales_review');
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const actionRef = useRef<ActionType>(null);
  const detailIdRef = useRef<number | null>(null);
  const tableRowsRef = useRef<SalesReviewListItem[]>([]);
  const perms = useResourcePermissions(SALES_REVIEW_RESOURCE);
  const canSubmit = perms.canAction?.('submit') ?? false;
  const canApprove = perms.canAction?.('approve') ?? false;
  const canReject = perms.canAction?.('reject') ?? false;
  const canRevoke = perms.canAction?.('revoke') ?? false;
  const canExecute = perms.canAction?.('execute') ?? false;

  const documentFlowSubmitExtrasRef = useRef<DocumentFlowSubmitExtras | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SalesReview | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [opinionForms, setOpinionForms] = useState<Record<string, { result: 'pass' | 'fail'; opinion: string }>>({});
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewModalId, setReviewModalId] = useState<number | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const reloadTable = () => actionRef.current?.reload();

  const clearTableSelection = useCallback(() => {
    actionRef.current?.clearSelected?.();
    setSelectedRowKeys([]);
  }, []);

  const selectedRecordsForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is SalesReviewListItem => row != null)
        .map(synthesizeSalesReviewBatchCapabilities),
    [selectedRowKeys],
  );

  const canToolbarBatchDelete = useMemo(
    () =>
      Boolean(perms.canDelete) &&
      selectedRecordsForBatch.length > 0 &&
      selectedRecordsForBatch.some((row) => canDeleteStatus(row.status)),
    [perms.canDelete, selectedRecordsForBatch],
  );

  const canToolbarBatchReject = useMemo(
    () =>
      Boolean(canReject) &&
      selectedRecordsForBatch.length > 0 &&
      selectedRecordsForBatch.some((row) => row.status === 'reviewing'),
    [canReject, selectedRecordsForBatch],
  );

  const selectedSingleReview = useMemo(() => {
    if (selectedRowKeys.length !== 1) return null;
    const id = Number(selectedRowKeys[0]);
    if (!Number.isFinite(id) || id <= 0) return null;
    return tableRowsRef.current.find((row) => Number(row.id) === id) ?? null;
  }, [selectedRowKeys]);

  const canToolbarPush = Boolean(
    selectedSingleReview &&
      canExecute &&
      selectedSingleReview.status === 'passed' &&
      !selectedSingleReview.sales_order_code,
  );

  const canToolbarPrint = Boolean(selectedSingleReview && perms.canPrint);

  const pushDisabledReason = useMemo(() => {
    if (selectedRowKeys.length === 0) {
      return t('app.kuaizhizao.salesReview.push.selectOne');
    }
    if (selectedRowKeys.length !== 1) {
      return t('app.kuaizhizao.salesReview.push.singleOnly', { count: selectedRowKeys.length });
    }
    if (!canToolbarPush) {
      return t('app.kuaizhizao.salesReview.push.notAllowed');
    }
    return undefined;
  }, [canToolbarPush, selectedRowKeys.length, t]);

  const openPrintForReview = useCallback(
    (record: { id: number; review_code?: string | null }) => {
      if (!record.id) return;
      openPrint({
        documentType: 'sales_review',
        documentId: record.id,
        pdfDownloadFilename: record.review_code
          ? `${record.review_code}.pdf`
          : `sales-review-${record.id}.pdf`,
      });
    },
    [openPrint],
  );

  const loadDetail = useCallback(
    async (id: number) => {
      detailIdRef.current = id;
      setDetailOpen(true);
      setDetailLoading(true);
      setDetailError(null);
      setDetail(null);
      try {
        const row = await salesReviewApi.get(id);
        if (detailIdRef.current !== id) return;
        setDetail(row);
      } catch (err) {
        if (detailIdRef.current !== id) return;
        setDetailError(getApiErrorMessage(err, t('app.kuaizhizao.salesReview.loadFailed')));
      } finally {
        if (detailIdRef.current === id) setDetailLoading(false);
      }
    },
    [t],
  );

  const refreshDetail = useCallback(async () => {
    const id = detailIdRef.current;
    if (id == null) return;
    try {
      const row = await salesReviewApi.get(id);
      setDetail(row);
      setDetailError(null);
    } catch (err) {
      setDetailError(getApiErrorMessage(err, t('app.kuaizhizao.salesReview.loadFailed')));
    }
  }, [t]);

  const openCreate = useCallback(() => {
    documentFlowSubmitExtrasRef.current = null;
    navigate(SALES_REVIEW_CREATE_PATH);
  }, [navigate]);

  const initSalesReviewCreateForm = useCallback(() => {
    const search = location.search || '';
    const draftKey = buildDocumentCreateDraftKey('kuaizhizao:sales-review', SALES_REVIEW_CREATE_PATH, search);
    const handoffState =
      location.state && typeof location.state === 'object'
        ? (location.state as { documentFlowCreate?: Record<string, unknown> }).documentFlowCreate
        : undefined;
    const handoffDraft = handoffState ?? getDocumentFormDraft<Record<string, unknown>>(draftKey);
    const draft = handoffDraft ?? undefined;
    if (!draft) {
      setFormCreateSeed(null);
      documentFlowSubmitExtrasRef.current = null;
    } else {
      const {
        _documentFlowMeta: _meta,
        documentFlowSourceType,
        documentFlowSourceId,
        documentFlowSourceItemIds,
        ...formValues
      } = draft;
      documentFlowSubmitExtrasRef.current = {
        documentFlowSourceType: documentFlowSourceType as string | undefined,
        documentFlowSourceId: documentFlowSourceId as number | undefined,
        documentFlowSourceItemIds: documentFlowSourceItemIds as number[] | undefined,
      };
      setFormCreateSeed(formValues);
      if (!handoffState) clearDocumentFormDraft(draftKey);
    }
    setFormEditing(null);
  }, [location.search, location.state]);

  useEffect(() => {
    if (!isFormPage) {
      formPageInitKeyRef.current = null;
      setFormEditing(null);
      setFormCreateSeed(null);
      return;
    }
    const titleKey = isCreatePage
      ? 'app.kuaizhizao.menu.sales-management.sales-reviews.new'
      : 'app.kuaizhizao.menu.sales-management.sales-reviews.edit';
    const title = t(titleKey);
    const searchParams = new URLSearchParams(location.search || '');
    searchParams.delete('_refresh');
    const cleanSearch = searchParams.toString();
    const tabKey = location.pathname + (cleanSearch ? `?${cleanSearch}` : '');
    setCustomPageTitle(location.pathname, title);
    setCustomPageTitle(tabKey, title);
    window.dispatchEvent(
      new CustomEvent('riveredge:update-tab-title', {
        detail: { key: tabKey, path: location.pathname, title },
      }),
    );
    return () => {
      removeCustomPageTitle(location.pathname);
      removeCustomPageTitle(tabKey);
    };
  }, [isCreatePage, isFormPage, location.pathname, location.search, t]);

  useEffect(() => {
    if (!isFormPage) return;
    const initKey = isCreatePage ? `create:${location.search}` : `edit:${editRouteId}`;
    if (formPageInitKeyRef.current === initKey) return;
    formPageInitKeyRef.current = initKey;
    if (isCreatePage) {
      initSalesReviewCreateForm();
      return;
    }
    if (editRouteId == null) return;
    setFormPageLoading(true);
    void salesReviewApi
      .get(editRouteId)
      .then((full) => {
        setFormEditing(full);
        setFormCreateSeed(null);
        documentFlowSubmitExtrasRef.current = null;
      })
      .catch((err) => {
        message.error(getApiErrorMessage(err, t('app.kuaizhizao.salesReview.loadFailed')));
        leaveSalesReviewFormPage();
      })
      .finally(() => setFormPageLoading(false));
  }, [
    editRouteId,
    initSalesReviewCreateForm,
    isCreatePage,
    isFormPage,
    leaveSalesReviewFormPage,
    location.search,
    message,
    t,
  ]);

  const openReviewModal = useCallback((record: SalesReviewListItem | SalesReview) => {
    if (record.status !== 'reviewing') return;
    setReviewModalId(record.id);
    setReviewModalOpen(true);
  }, []);

  const openEdit = (record: SalesReviewListItem | SalesReview) => {
    if (!record.id) return;
    navigate(salesReviewEditPath(record.id));
  };

  const closeDetail = () => {
    setDetailOpen(false);
    setDetail(null);
    setDetailError(null);
    detailIdRef.current = null;
    setOpinionForms({});
  };

  const handleDelete = useCallback(
    async (record: { id: number }, options?: { closeDrawer?: boolean }) => {
      try {
        await salesReviewApi.remove(record.id);
        message.success(t('common.deleteSuccess'));
        if (options?.closeDrawer) closeDetail();
        clearTableSelection();
        reloadTable();
      } catch (err) {
        message.error(getApiErrorMessage(err, t('common.deleteFailed')));
      }
    },
    [clearTableSelection, message, t],
  );

  const handleBatchDelete = useCallback(
    async (keys: React.Key[]) => {
      if (!perms.canDelete) return;
      const deletable = keys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is SalesReviewListItem => row != null && canDeleteStatus(row.status));
      if (deletable.length === 0) return;
      let success = 0;
      let failed = 0;
      for (const row of deletable) {
        try {
          await salesReviewApi.remove(row.id);
          success += 1;
        } catch {
          failed += 1;
        }
      }
      if (success > 0) {
        message.success(t('app.kuaizhizao.salesReview.batchDeleteSuccess', { count: success }));
      }
      if (failed > 0) {
        message.warning(
          t('app.kuaizhizao.salesReview.batchOperationPartial', {
            action: t('common.delete'),
            success,
            failed,
          }),
        );
      }
      clearTableSelection();
      reloadTable();
    },
    [clearTableSelection, message, perms.canDelete, t],
  );

  const handleBatchReject = useCallback(
    async (keys: React.Key[]) => {
      if (!canReject) return;
      const eligible = keys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is SalesReviewListItem => row != null && row.status === 'reviewing');
      if (eligible.length === 0) return;
      let success = 0;
      let failed = 0;
      for (const row of eligible) {
        try {
          await salesReviewApi.reject(row.id);
          success += 1;
        } catch {
          failed += 1;
        }
      }
      const actionLabel = t('app.kuaizhizao.salesReview.actionReject');
      if (success > 0) {
        message.success(
          t('app.kuaizhizao.salesReview.batchOperationSuccess', { action: actionLabel, count: success }),
        );
      }
      if (failed > 0) {
        message.warning(
          t('app.kuaizhizao.salesReview.batchOperationPartial', {
            action: actionLabel,
            success,
            failed,
          }),
        );
      }
      clearTableSelection();
      reloadTable();
    },
    [canReject, clearTableSelection, message, t],
  );

  const salesReviewAuditBatchHandlers = useMemo(
    () => ({
      submit: (id: number) => salesReviewApi.issue(id),
      withdraw: (id: number) => salesReviewApi.withdraw(id),
    }),
    [],
  );

  const handleAuditBatchSuccess = useCallback(() => {
    clearTableSelection();
    reloadTable();
    if (detailOpen && detailIdRef.current != null) {
      void refreshDetail();
    }
  }, [clearTableSelection, detailOpen, refreshDetail]);

  const runDetailAction = async (fn: () => Promise<SalesReview>, successKey: string) => {
    setActionLoading(true);
    try {
      const row = await fn();
      setDetail(row);
      message.success(t(successKey));
      reloadTable();
    } catch (err) {
      message.error(getApiErrorMessage(err, t('common.operationFailed')));
    } finally {
      setActionLoading(false);
    }
  };

  const handleIssue = () => {
    if (!detail) return;
    void runDetailAction(() => salesReviewApi.issue(detail.id), 'app.kuaizhizao.salesReview.issueSuccess');
  };

  const handleIssueFromList = useCallback(
    async (record: SalesReviewListItem) => {
      if (!canSubmit || (record.status !== 'draft' && record.status !== 'rejected')) return;
      try {
        await salesReviewApi.issue(record.id);
        message.success(t('app.kuaizhizao.salesReview.issueSuccess'));
        clearTableSelection();
        reloadTable();
        if (detailOpen && detailIdRef.current === record.id) {
          void refreshDetail();
        }
      } catch (err) {
        message.error(getApiErrorMessage(err, t('common.operationFailed')));
      }
    },
    [canSubmit, clearTableSelection, detailOpen, message, refreshDetail, t],
  );

  const handleWithdraw = () => {
    if (!detail) return;
    void runDetailAction(
      () => salesReviewApi.withdraw(detail.id),
      'app.kuaizhizao.salesReview.withdrawSuccess',
    );
  };

  const handleReject = () => {
    if (!detail) return;
    let reason = '';
    getAntdModal().confirm({
      title: t('app.kuaizhizao.salesReview.rejectConfirm'),
      content: (
        <Input.TextArea
          rows={3}
          placeholder={t('app.kuaizhizao.salesReview.rejectReasonPlaceholder')}
          onChange={(e) => {
            reason = e.target.value;
          }}
        />
      ),
      onOk: () =>
        runDetailAction(
          () => salesReviewApi.reject(detail.id, reason),
          'app.kuaizhizao.salesReview.rejectSuccess',
        ),
    });
  };

  const openPushPreview = async (id?: number) => {
    const targetId = id ?? detail?.id ?? null;
    if (targetId == null) return;
    setActionLoading(true);
    const hideLoading = message.loading(t('app.kuaizhizao.salesOrder.loadingPreview'), 0);
    try {
      const preview = await salesReviewApi.previewPushToSalesOrder(targetId);
      if (!preview.can_push) {
        message.warning(preview.blocking_reason || t('common.operationFailed'));
        return;
      }
      await handoffSalesReviewToSalesOrderCreate(navigate, targetId);
      message.success(
        t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
          target: pushToSalesOrderAction.targetLabel,
        }),
      );
      clearTableSelection();
    } catch (err) {
      message.error(getApiErrorMessage(err, t('common.operationFailed')));
    } finally {
      hideLoading();
      setActionLoading(false);
    }
  };

  const submitDeptOpinion = async (deptCode: string) => {
    if (!detail) return;
    const formState = opinionForms[deptCode] || { result: 'pass' as const, opinion: '' };
    const invalid = validateDeptOpinionForm(
      formState,
      t('app.kuaizhizao.salesReview.failOpinionRequired'),
      t('app.kuaizhizao.salesReview.reviewerRequired'),
    );
    if (invalid) {
      message.error(invalid);
      return;
    }
    setActionLoading(true);
    try {
      const row = await salesReviewApi.submitDeptOpinion(detail.id, deptCode, {
        result: formState.result,
        opinion: formState.opinion || null,
        reviewed_by: formState.reviewed_by ?? null,
      });
      setDetail(row);
      message.success(t('app.kuaizhizao.salesReview.deptOpinionSuccess'));
      setOpinionForms((prev) => {
        const next = { ...prev };
        delete next[deptCode];
        return next;
      });
      reloadTable();
    } catch (err) {
      message.error(getApiErrorMessage(err, t('common.operationFailed')));
    } finally {
      setActionLoading(false);
    }
  };

  useNewShortcut(openCreate);

  const pullFromQuotationScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromQuotationQuery = useUniPullQuery<QuotationSalesOrderPullLine>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullFromQuotationScopeOptions,
    defaultScope: 'pullable',
    onOpen: () => {
      pullSourceQuotationIdRef.current = undefined;
      setPullSourceQuotationId(undefined);
      void listQuotations({ skip: 0, limit: 100 })
        .then((result) => {
          const rows: Quotation[] = Array.isArray(result) ? result : result.data || [];
          setPullSourceQuotationOptions(
            rows
              .filter(
                (row) =>
                  row.id != null &&
                  row.quotation_code &&
                  quotationCapabilityAllowed(row, 'convert_to_sales_review'),
              )
              .map((row) => ({ value: Number(row.id), label: String(row.quotation_code) })),
          );
        })
        .catch(() => setPullSourceQuotationOptions([]));
    },
    isRowDisabled: (record) => !isPullOpenLineSelectable(record),
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const listRes = await listQuotationSalesReviewPullLines({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          keyword: keyword.trim() || undefined,
          quotation_id: pullSourceQuotationIdRef.current,
          pullable_only: isPullableScope(scope),
        });
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
      } catch (err) {
        message.error(getApiErrorMessage(err, t('app.kuaizhizao.salesOrder.loadQuotationsFailed')));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (_keys, rows) => {
      const selected = rows.filter((row) => isPullOpenLineSelectable(row));
      if (!selected.length) {
        message.warning(t('app.kuaizhizao.salesOrder.selectAtLeastOneLine'));
        return;
      }
      const byQuotation = new Map<number, number[]>();
      for (const row of selected) {
        const qid = Number(row.quotation_id);
        const itemId = Number(row.id);
        if (qid > 0 && itemId > 0) {
          const bucket = byQuotation.get(qid) ?? [];
          bucket.push(itemId);
          byQuotation.set(qid, bucket);
        }
      }
      try {
        await handoffQuotationsToSalesReviewCreate(
          navigate,
          [...byQuotation.entries()].map(([quotationId, itemIds]) => ({
            quotationId,
            selectedItemIds: itemIds,
          })),
        );
        message.success(
          t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
            target: pullFromQuotationAction.targetLabel,
          }),
        );
        pullFromQuotationQuery.closeModal();
      } catch (err) {
        message.error(
          getApiErrorMessage(
            err,
            t('app.kuaizhizao.salesOrder.pullCreateFailed', {
              source: pullFromQuotationAction.sourceLabel,
              target: pullFromQuotationAction.targetLabel,
            }),
          ),
        );
        throw err;
      }
    },
  });

  const pullQuotationColumns = useMemo(
    () => [
      {
        title: t('components.uniPullQuery.documentDateColumn'),
        dataIndex: 'document_date',
        width: 112,
        render: (_: unknown, record: QuotationSalesOrderPullLine) =>
          renderPullQueryOptionalDate(
            record.document_date || record.quotation_date,
            (s) => formatBusinessDateOnly(s),
          ),
      },
      buildPullQueryPartnerDocumentColumn<QuotationSalesOrderPullLine>(t, {
        titleKey: 'app.kuaizhizao.quotation.colQuotationCode',
        codeDataIndex: 'quotation_code',
        partnerField: 'customer_name',
      }),
      buildPullQueryMaterialIdentityColumn<QuotationSalesOrderPullLine>(t),
      ...buildDefaultPullOpenLineQtyColumns(t, {
        keys: {
          suggested: 'app.kuaizhizao.quotation.colQuoteQuantity',
          pushed: 'app.kuaizhizao.purchaseOrder.pull.col.convertedQty',
        },
        includeRemaining: false,
        widths: { suggested: 112, pushed: 112 },
      }),
      {
        title: t('app.kuaizhizao.quotation.form.validUntil'),
        dataIndex: 'valid_until',
        width: 112,
        render: (v: string | null | undefined) =>
          renderPullQueryOptionalDate(v, (s) => formatBusinessDateOnly(s)),
      },
      {
        title: t('app.kuaizhizao.purchaseOrder.form.lineNotes'),
        dataIndex: 'line_notes',
        width: 160,
        ellipsis: true,
        render: (v: string | null | undefined) => renderPullQueryOptionalText(v),
      },
    ],
    [t],
  );

  const handlePullFromQuotation = () => {
    pullFromQuotationQuery.openModal();
  };

  const statusFilterSkipReloadRef = useRef(true);
  useEffect(() => {
    if (statusFilterSkipReloadRef.current) {
      statusFilterSkipReloadRef.current = false;
      return;
    }
    actionRef.current?.reload();
  }, [statusFilter]);

  const columns: ProColumns<SalesReviewListItem>[] = useMemo(() => {
    const cols = [
          {
            title: t('app.kuaizhizao.salesReview.colReviewCode'),
            dataIndex: 'keyword',
            hideInTable: true,
            order: 1,
            fieldProps: {
              placeholder: t('app.kuaizhizao.salesReview.keywordPlaceholder'),
            },
          },
          {
            title: t('app.kuaizhizao.salesReview.colReviewCode'),
            dataIndex: 'review_code',
            key: 'review_code',
            width: 240,
            minWidth: 240,
            uniTableKeepWidth: true,
            uniTablePrimaryFlex: false,
            resizable: false,
            fixed: 'left',
            sorter: true,
            hideInSearch: true,
            render: (_, row) => {
              const party = resolveDocumentStackedPartyPrimary(SALES_REVIEW_RESOURCE, row);
              return (
                <UniTableStackedPrimaryCell
                  primary={party?.primary ?? (row.customer_name || '—')}
                  primaryContent={party?.primaryContent}
                  secondary={row.review_code || '—'}
                />
              );
            },
          },
          {
            title: t('app.kuaizhizao.salesReview.colCustomer'),
            dataIndex: 'customer_name',
            hideInTable: true,
            hideInSearch: true,
          },
          {
            title: t('app.kuaizhizao.salesReview.colProjectName'),
            dataIndex: 'project_name',
            hideInSearch: true,
            width: 200,
            minWidth: 200,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            sorter: true,
          },
          {
            title: t('app.kuaizhizao.salesReview.colUrgency'),
            dataIndex: 'urgency',
            hideInSearch: true,
            ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
            render: (_, row) => renderSalesReviewUrgencyMarkerTag(t, row.urgency),
          },
          {
            title: t('app.kuaizhizao.salesReview.colRiskLevel'),
            dataIndex: 'risk_level',
            hideInSearch: true,
            ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
            render: (_, row) => renderSalesReviewRiskMarkerTag(t, row.risk_level),
          },
          {
            title: t('app.kuaizhizao.salesReview.colDeliveryDate'),
            dataIndex: 'delivery_date',
            hideInSearch: true,
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            sorter: true,
            render: (_, row) => (row.delivery_date ? formatBusinessDateOnly(row.delivery_date) : '—'),
          },
          {
            title: t('app.kuaizhizao.common.colLineMaterials'),
            ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
            render: (_, row) => renderDocumentLineMaterialsPreview(row.items, t),
          },
          {
            title: t('app.kuaizhizao.salesReview.colTotalAmount'),
            dataIndex: 'total_amount',
            hideInSearch: true,
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            align: 'right',
            render: (_, row) =>
              renderDocumentAmountDisplay(row.total_amount, SALES_REVIEW_RESOURCE, 'total_amount'),
          },
          {
            title: t('common.status'),
            dataIndex: 'status',
            key: 'lifecycle',
            fixed: 'right',
            hideInSearch: true,
            render: (_, row) => renderSalesReviewStatusTag(t, row.status),
          },
          {
            title: t('app.kuaizhizao.salesReview.fieldReviewInitiator'),
            dataIndex: 'salesman_name',
            hideInSearch: true,
            width: 100,
            minWidth: 100,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
          },
          ...buildDocumentAuditColumns(t),
          {
            title: t('common.actions'),
            key: 'action',
            fixed: 'right',
            hideInSearch: true,
            render: (_: unknown, record: SalesReviewListItem) => {
              const parts: React.ReactNode[] = [
                <Button
                  {...rowActionKind('read')}
                  key="d"
                  onClick={() => void loadDetail(record.id)}
                />,
              ];
              if (canApprove && record.status === 'reviewing') {
                parts.push(
                  <Button
                    {...rowActionKind('approve')}
                    {...rowActionLabelKeep()}
                    key="review"
                    onClick={() => openReviewModal(record)}
                  >
                    {t('app.kuaizhizao.salesReview.actionReview')}
                  </Button>,
                );
              }
              if (canSubmit && (record.status === 'draft' || record.status === 'rejected')) {
                parts.push(
                  <Button
                    {...rowActionKind('submit')}
                    {...rowActionLabelKeep()}
                    key="issue"
                    onClick={() => void handleIssueFromList(record)}
                  >
                    {t('app.kuaizhizao.salesReview.actionIssue')}
                  </Button>,
                );
              }
              if (perms.canUpdate && canEditStatus(record.status)) {
                parts.push(
                  <Button
                    {...rowActionKind('update')}
                    key="e"
                    onClick={() => void openEdit(record)}
                  />,
                );
              }
              return parts;
            },
          },
    ];
    return alignProColumns(cols as any, GLOBAL_DOC_LIST_FIELD_RANK) as ProColumns<SalesReviewListItem>[];
  }, [
    t,
    loadDetail,
    openReviewModal,
    handleIssueFromList,
    handleDelete,
    canApprove,
    canSubmit,
    perms.canUpdate,
    perms.canDelete,
  ]);

  const detailBasicColumns: ProDescriptionsItemProps<SalesReview>[] = useMemo(
    () => buildSalesReviewBasicColumns(t, 'drawer'),
    [t],
  );

  const lineColumns = useMemo(
    () => [
      { title: t('app.kuaizhizao.salesReview.colMaterialCode'), dataIndex: 'material_code', width: 120, ellipsis: true },
      { title: t('app.kuaizhizao.salesReview.colMaterialName'), dataIndex: 'material_name', ellipsis: true },
      {
        title: t('common.quantity'),
        dataIndex: 'quantity',
        width: 90,
        align: 'right' as const,
        render: (v: unknown) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesReview.colUnitPrice'),
        dataIndex: 'unit_price',
        width: 100,
        align: 'right' as const,
        render: (_, row) =>
          renderDocumentAmountDisplay(row.unit_price, SALES_REVIEW_RESOURCE, 'unit_price'),
      },
      {
        title: t('app.kuaizhizao.salesReview.colAmount'),
        dataIndex: 'amount',
        width: 110,
        align: 'right' as const,
        render: (_, row) =>
          renderDocumentAmountDisplay(row.amount, SALES_REVIEW_RESOURCE, 'amount'),
      },
    ],
    [t],
  );

  const detailExtra = detail ? (
    <Space size="small" wrap>
      {perms.canUpdate && canEditStatus(detail.status) ? (
        <Button icon={<EditOutlined />} onClick={() => void openEdit(detail)}>
          {t('common.edit')}
        </Button>
      ) : null}
      {perms.canDelete && canDeleteStatus(detail.status) ? (
        <Popconfirm
          title={t('app.kuaizhizao.salesReview.deleteConfirm')}
          onConfirm={() => void handleDelete(detail, { closeDrawer: true })}
          okText={t('common.confirm')}
          cancelText={t('common.cancel')}
        >
          <Button danger icon={<DeleteOutlined />}>
            {t('common.delete')}
          </Button>
        </Popconfirm>
      ) : null}
      {perms.canPrint ? (
        <Button icon={<PrinterOutlined />} onClick={() => openPrintForReview(detail)}>
          {t('components.uniAction.print')}
        </Button>
      ) : null}
      {canSubmit && (detail.status === 'draft' || detail.status === 'rejected') ? (
        <Button type="primary" loading={actionLoading} onClick={handleIssue}>
          {t('app.kuaizhizao.salesReview.actionIssue')}
        </Button>
      ) : null}
      {canRevoke && detail.status === 'reviewing' ? (
        <ActionConfirmPopconfirm
          title={t('app.kuaizhizao.salesReview.withdrawConfirm')}
          onConfirm={handleWithdraw}
        >
          <Button loading={actionLoading} onClick={(e) => e.stopPropagation()}>
            {t('app.kuaizhizao.salesReview.actionWithdraw')}
          </Button>
        </ActionConfirmPopconfirm>
      ) : null}
      {canReject && detail.status === 'reviewing' ? (
        <Button danger loading={actionLoading} onClick={handleReject}>
          {t('app.kuaizhizao.salesReview.actionReject')}
        </Button>
      ) : null}
      {canExecute && detail.status === 'passed' && !detail.sales_order_id ? (
        <Button type="primary" loading={actionLoading} onClick={() => void openPushPreview(detail.id)}>
          {t('app.kuaizhizao.salesReview.actionPush')}
        </Button>
      ) : null}
    </Space>
  ) : undefined;

  const contentReady = Boolean(detail);
  const showError = Boolean(detailError) && !contentReady && !detailLoading;
  const showLoading = detailLoading || (!contentReady && !showError && detailOpen);

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    detailBasicColumns,
    detail!,
    'sales_review',
  );

  useSubmitShortcut(() => formSubmitRef.current?.(), isFormPage);

  if (isFormPage) {
    return (
      <DocumentFormPageLayout
        header={
          <>
            <Space align="center" size={8}>
              <Button
                type="text"
                icon={<ArrowLeftOutlined />}
                aria-label={t('common.back')}
                onClick={leaveSalesReviewFormPage}
              />
              <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
                {isCreatePage
                  ? t('app.kuaizhizao.menu.sales-management.sales-reviews.new')
                  : t('app.kuaizhizao.menu.sales-management.sales-reviews.edit')}
              </Typography.Title>
            </Space>
            <DocumentFormPageHeaderActions
              onCancel={leaveSalesReviewFormPage}
              onSaveDraft={() => formSubmitRef.current?.()}
              onPrimarySubmit={() => formSubmitRef.current?.()}
              isCreatePage={isCreatePage}
              showSaveDraft
              showCommitSubmit={false}
            />
          </>
        }
      >
        <Spin spinning={formPageLoading}>
          <SalesReviewFormModal
            active
            editing={formEditing}
            createSeed={formCreateSeed}
            documentFlowSubmitExtrasRef={documentFlowSubmitExtrasRef}
            registerSubmit={(fn) => {
              formSubmitRef.current = fn;
            }}
            onSuccess={(row) => {
              const hadFlowHandoff = Boolean(
                documentFlowSubmitExtrasRef.current?.documentFlowSourceType,
              );
              const wasCreate = isCreatePage;
              documentFlowSubmitExtrasRef.current = null;
              if (wasCreate && hadFlowHandoff) {
                continuePoHandoffQueueIfAny(navigate);
              }
              leaveSalesReviewFormPage();
              reloadTable();
              if (detailOpen && detailIdRef.current === row.id) {
                setDetail(row);
              }
            }}
          />
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate style={{ padding: 0 }}>
        <UniTable<SalesReviewListItem>
          columnPersistenceId={COLUMN_PERSISTENCE_ID}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.salesReview)}
          permissionResource={SALES_REVIEW_RESOURCE}
          headerTitle={t('app.kuaizhizao.menu.sales-management.sales-reviews')}
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          options={{ reload: true, density: true, setting: true }}
          pagination={{ defaultPageSize: 20, showSizeChanger: true }}
          showAdvancedSearch
          skipFuzzyPinyinClientFilter
          enableRowSelection
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          onTableDataChange={(rows) => {
            tableRowsRef.current = rows;
          }}
          beforeSearchButtons={
            <ThemedSegmented
              key="status-scope"
              surfaceBackground
              size="medium"
              value={statusFilter}
              onChange={(v) => setStatusFilter(String(v))}
              options={[
                { label: t('app.kuaizhizao.salesReview.filterAll'), value: 'all' },
                { label: translateSalesReviewStatus(t, 'draft'), value: 'draft' },
                { label: translateSalesReviewStatus(t, 'reviewing'), value: 'reviewing' },
                { label: translateSalesReviewStatus(t, 'passed'), value: 'passed' },
                { label: translateSalesReviewStatus(t, 'rejected'), value: 'rejected' },
                { label: translateSalesReviewStatus(t, 'converted'), value: 'converted' },
                { label: translateSalesReviewStatus(t, 'cancelled'), value: 'cancelled' },
              ]}
            />
          }
          toolBarButtonSize="medium"
          toolBarRender={() => {
            const items: React.ReactNode[] = [];
            if (perms.canCreate) {
              items.push(
                <UniPullCreateToolbar
                  key="create-sales-review-with-pull"
                  compactKey="create-sales-review-with-pull"
                  createIcon={<PlusOutlined />}
                  createLabel={t('app.kuaizhizao.salesReview.createButton') + NEW_SHORTCUT_HINT}
                  onCreate={openCreate}
                  menuItems={buildKuaizhizaoPullCreateMenuItems(t, [
                    {
                      key: 'pull-from-quotation',
                      actionKey: 'sales_review.pull_from_quotation',
                      onClick: handlePullFromQuotation,
                    },
                  ])}
                />,
              );
            }
            items.push(
              <UniPushToolbarButton
                key={`sales-review-push-${selectedRowKeys.join('-') || 'none'}`}
                disabled={selectedRowKeys.length !== 1 || !canToolbarPush}
                disabledReason={pushDisabledReason}
                sourceDocument={
                  selectedSingleReview?.id
                    ? { type: 'sales_review', id: Number(selectedSingleReview.id) }
                    : null
                }
                pushTargets={{ 'push-to-sales-order': 'sales_order' }}
                menuItems={buildUniPushMenuItems([
                  {
                    key: 'push-to-sales-order',
                    label: pushToSalesOrderAction.label,
                    disabled: !canToolbarPush,
                    title: canToolbarPush ? undefined : t('app.kuaizhizao.salesReview.push.notAllowed'),
                    onClick: () => {
                      if (!selectedSingleReview || !canToolbarPush) return;
                      void openPushPreview(selectedSingleReview.id);
                    },
                  },
                ])}
              />,
            );
            return items;
          }}
          showDeleteButton={perms.canDelete}
          deleteButtonText={t('common.delete')}
          onDelete={handleBatchDelete}
          deleteButtonDisabled={!canToolbarBatchDelete}
          deleteConfirmTitle={(count) => t('app.kuaizhizao.salesReview.confirmBatchDelete', { count })}
          toolBarActionsAfterDelete={[
            <UniAuditBatchMenuButton
              key="sales-review-batch-menu"
              selectedRowKeys={selectedRowKeys}
              selectedRecords={selectedRecordsForBatch}
              permGates={perms}
              handlers={salesReviewAuditBatchHandlers}
              onSuccess={handleAuditBatchSuccess}
              toolBarButtonSize="medium"
            />,
          ]}
          toolBarActionsAfterBatch={[
            <UniBatchButton
              key="sales-review-batch-reject"
              selectedRowKeys={selectedRowKeys}
              onAction={handleBatchReject}
              disabled={!canToolbarBatchReject}
              danger
              size="medium"
              requireConfirm
              confirmTitle={(count) => t('app.kuaizhizao.salesReview.batchRejectConfirm', { count })}
            >
              {t('app.kuaizhizao.salesReview.batchReject')}
            </UniBatchButton>,
          ]}
          rightToolBarActionsBeforeExport={
            perms.canPrint
              ? [
                  <Button
                    key="toolbar-print"
                    icon={<PrinterOutlined />}
                    disabled={!canToolbarPrint}
                    size="medium"
                    onClick={() => {
                      if (!selectedSingleReview) return;
                      openPrintForReview(selectedSingleReview);
                    }}
                  >
                    {t('components.uniAction.print')}
                  </Button>,
                ]
              : undefined
          }
          showExportButton={perms.canExport}
          onExport={async (type, keys, pageData) => {
            try {
              let items =
                type === 'currentPage' && pageData?.length
                  ? (pageData as SalesReviewListItem[])
                  : await fetchAllListItems((p) =>
                      salesReviewApi.list({
                        ...p,
                        status: statusFilter === 'all' ? undefined : statusFilter,
                      }),
                    );
              if (type === 'selected' && keys?.length) {
                items = items.filter((d) => d.id != null && keys.includes(d.id));
              }
              if (items.length === 0) {
                message.warning(t('app.kuaizhizao.salesReview.noExportData'));
                return;
              }
              await downloadRecordsAsXlsx(
                items as Array<Record<string, unknown>>,
                `sales-reviews-${todaySiteDateString()}.xlsx`,
              );
              message.success(t('app.kuaizhizao.salesReview.exportSuccess', { count: items.length }));
            } catch (err) {
              message.error(getApiErrorMessage(err, t('common.exportFailed')));
            }
          }}
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const res = await salesReviewApi.list(
                resolveSalesReviewListApiParams(params, sort, searchFormValues, {
                  statusFilter,
                }),
              );
              return {
                data: res.items || [],
                success: true,
                total: res.total ?? 0,
              };
            } catch (err) {
              message.error(getApiErrorMessage(err, t('app.kuaizhizao.salesReview.loadFailed')));
              return { data: [], success: false, total: 0 };
            }
          }}
        />
      </ListPageTemplate>

      <DetailDrawerTemplate
        title={t('app.kuaizhizao.salesReview.detailTitle', {
          suffix: detail?.review_code ? ` - ${detail.review_code}` : '',
        })}
        open={detailOpen}
        onClose={closeDetail}
        size={DRAWER_CONFIG.HALF_WIDTH}
        loading={showLoading}
        extra={contentReady ? detailExtra : undefined}
        basic={
          showError ? (
            <Result
              status="error"
              title={t('app.kuaizhizao.salesReview.loadFailed')}
              subTitle={detailError || undefined}
              extra={
                detailIdRef.current != null ? (
                  <Button type="primary" onClick={() => void loadDetail(detailIdRef.current!)}>
                    {t('app.kuaizhizao.salesReview.retry')}
                  </Button>
                ) : undefined
              }
            />
          ) : contentReady ? (
            <Descriptions
              column={3}
              size="small"
              items={timeconfigBasicItems}
            />
          ) : undefined
        }
        linesTitle={t('app.kuaizhizao.salesReview.itemsTitle')}
        lines={
          contentReady ? (
            (detail!.items || []).length ? (
              <Table
                size="small"
                rowKey={(r) => String(r.id ?? `${r.material_code}-${r.line_no}`)}
                pagination={false}
                columns={lineColumns}
                dataSource={detail!.items || []}
              />
            ) : (
              <Empty description={t('app.kuaizhizao.salesReview.itemsEmpty')} />
            )
          ) : undefined
        }
        collaborationTitle={t('app.kuaizhizao.salesReview.deptOpinionsTitle')}
        collaboration={
          contentReady ? (
            <SalesReviewDeptOpinionsPanel
              review={detail!}
              canApprove={canApprove}
              opinionForms={opinionForms}
              setOpinionForms={setOpinionForms}
              actionLoading={actionLoading}
              onSubmitDept={submitDeptOpinion}
            />
          ) : showLoading ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <Spin />
            </div>
          ) : undefined
        }
      />

      <SalesReviewReviewModal
        open={reviewModalOpen}
        reviewId={reviewModalId}
        canApprove={canApprove}
        onClose={() => {
          setReviewModalOpen(false);
          setReviewModalId(null);
        }}
        onSuccess={(row) => {
          reloadTable();
          if (detailOpen && detailIdRef.current === row.id) {
            setDetail(row);
          }
        }}
      />

      <UniPullQueryModal<QuotationSalesOrderPullLine>
        title={pullFromQuotationAction.label}
        open={pullFromQuotationQuery.open}
        onCancel={pullFromQuotationQuery.closeModal}
        onOk={pullFromQuotationQuery.handleConfirm}
        okText={t('app.kuaizhizao.salesReview.createButton')}
        rowKey="id"
        columns={pullQuotationColumns}
        dataSource={pullFromQuotationQuery.dataSource}
        loading={pullFromQuotationQuery.loading}
        confirmLoading={pullFromQuotationQuery.confirmLoading}
        selectionType={pullFromQuotationQuery.selectionType}
        selectedRowKeys={pullFromQuotationQuery.selectedRowKeys}
        selectedRows={pullFromQuotationQuery.selectedRows}
        onSelectedRowKeysChange={pullFromQuotationQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromQuotationQuery.isRowDisabled}
        searchDraft={pullFromQuotationQuery.searchDraft}
        onSearchDraftChange={pullFromQuotationQuery.setSearchDraft}
        onSearchApply={pullFromQuotationQuery.handleSearchApply}
        onSearchClear={pullFromQuotationQuery.handleSearchClear}
        appliedKeyword={pullFromQuotationQuery.appliedKeyword}
        page={pullFromQuotationQuery.page}
        pageSize={pullFromQuotationQuery.pageSize}
        total={pullFromQuotationQuery.total}
        onPageChange={pullFromQuotationQuery.handlePageChange}
        scopeOptions={pullFromQuotationQuery.scopeOptions}
        scope={pullFromQuotationQuery.scope}
        onScopeChange={pullFromQuotationQuery.handleScopeChange}
        searchPlaceholder={t('app.kuaizhizao.purchaseOrder.pull.searchPlaceholder')}
        getRowLabel={(row) => [row.quotation_code, row.material_code].filter(Boolean).join(' ')}
        filterExtra={(
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t('app.kuaizhizao.quotation.import.code')}
            style={{ width: 220, flexShrink: 0 }}
            value={pullSourceQuotationId}
            options={pullSourceQuotationOptions}
            onChange={(value) => {
              const nextId = Number(value);
              const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
              pullSourceQuotationIdRef.current = next;
              setPullSourceQuotationId(next);
              pullFromQuotationQuery.handleSearchApply(pullFromQuotationQuery.appliedKeyword);
            }}
          />
        )}
        emptyText={t('app.kuaizhizao.salesOrder.noQuotationAvailable')}
        emptySearchText={t('app.kuaizhizao.salesOrder.quotationNotFound')}
      />

      {PrintModal}
    </>
  );
};

export default SalesReviewsPage;
