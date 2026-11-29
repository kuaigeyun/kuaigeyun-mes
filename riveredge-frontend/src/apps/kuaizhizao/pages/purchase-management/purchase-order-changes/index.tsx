/**
 * 采购变更单
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { rowActionKind, rowActionLabelKeep } from '../../../../../components/uni-action';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ActionType, ProColumns, ProDescriptionsItemProps, ProForm, ProFormTextArea } from '@ant-design/pro-components';
import { App, Alert, Button, Descriptions, Form, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined, EditOutlined, PlusOutlined, ThunderboltOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { UniTable } from '../../../../../components/uni-table';
import { LinkedDocumentCode } from '../../../../../components/linked-document-code';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniBatchMenuButton,
  defaultAuditBatchAllowed,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  withDocumentSubmitCombinedItem,
  type AuditBatchAction,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import {
  UniPullQueryModal,
  UNI_PULL_QUERY_MAX_FETCH_LIMIT,
  isPullableScope,
  pagePullCandidates,
  renderPullQueryDocStatus,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import {
  UniTableStackedPrimaryCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../../sales-management/shared/documentLineMaterialsPreview';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  ListPageTemplate,
  DetailDrawerTemplate,
  FormModalGridBlock,
  DRAWER_CONFIG,
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  DetailDrawerSection,
  useDetailDrawerDescriptionItems,
} from '../../../../../components/layout-templates';
import { DocumentDetailTableStyles } from '../../../components/document-detail-table/documentDetailTable';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { useDocumentFormCommitAndSubmitReview } from '../../../../../hooks/useDocumentFormCommitAndSubmitReview';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { UniLifecycleStepper } from '../../../../../components/uni-lifecycle';
import { DocumentTrackingTimelineBody, useDocumentTracking } from '../../../../../components/document-tracking-panel';
import { LIST_LIFECYCLE_STAGE_FIELD } from '../../../../../utils/listLifecycleStage';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
import { ListUniLifecycleCell } from '../../sales-management/shared/ListUniLifecycleCell';
import { alignProColumns, alignDescriptionColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { isDraftStatus, isPendingReviewStatus, isRejectedStatus } from '../../../constants/documentStatus';
import {
  applyPurchaseOrderChange,
  approvePurchaseOrderChange,
  createPurchaseOrderChangeFromOrder,
  deletePurchaseOrderChange,
  getPurchaseOrderChange,
  listPurchaseOrderChanges,
  previewPurchaseOrderChangeImpact,
  revokePurchaseOrderChange,
  submitPurchaseOrderChange,
  submitPurchaseOrderChangeForReview,
  unapplyPurchaseOrderChange,
  updatePurchaseOrderChange,
  withdrawPurchaseOrderChange,
  type PurchaseOrderChange,
} from '../../../services/purchase-order-change';
import { getPurchaseOrder, listPurchaseOrders, type PurchaseOrder } from '../../../services/purchase';
import {
  buildOrderChangeLifecycleValueEnum,
  getOrderChangeLifecycle,
  resolveOrderChangeListApiParams,
} from '../../../utils/orderChangeLifecycle';
import { formatOrderChangeCategory, ORDER_CHANGE_CATEGORY_LABELS } from '../../../utils/orderChangeCategory';
import { formatAmount, formatBusinessDateOnly, formatDateTime, formatNumber } from '../../../../../utils/format';
import { extractProTableSort } from '../../../../../utils/tableQueryKey';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import {
  KUAIZHIZAO_DOC_HOST,
  loadSupplierFormReferenceList,
} from '../../../../../utils/documentFormReferenceLoad';
import {
  OrderChangeItemsTable,
  type OrderChangeItemsTablePricing,
} from '../../../components/order-change';
import { PurchaseOrderSourceOrderHeaderPanel } from '../../../components/order-change/PurchaseOrderSourceOrderHeaderPanel';
import { OrderChangeImpactModal } from '../../../components/order-change/OrderChangeImpactModal';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import {
  DocumentAttachmentsReadonly,
  documentAttachmentsFromRecord,
  hasDocumentAttachments,
} from '../../../components/DocumentAttachmentsReadonly';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';

const PURCHASE_ORDER_CHANGE_RESOURCE = 'kuaizhizao:purchase-order-change';
const PURCHASE_ORDER_CHANGE_LIST_PATH = '/apps/kuaizhizao/purchase-management/purchase-order-changes';
const purchaseOrderChangeEditPath = (id: number) => `${PURCHASE_ORDER_CHANGE_LIST_PATH}/${id}/edit`;

type PullPurchaseOrderCandidate = PurchaseOrder & {
  id: number;
  order_code: string;
};

type OrderChangeLineItem = NonNullable<PurchaseOrderChange['items']>[number];

function normalizePurchaseOrderChangeLineAux<T extends OrderChangeLineItem>(item: T): T {
  const beforeAux = item.before_aux_quantity;
  if (beforeAux == null || beforeAux === '' || Number.isNaN(Number(beforeAux))) {
    return { ...item, after_aux_quantity: null };
  }
  return item;
}

function orderChangeItemHasContent(item: OrderChangeLineItem): boolean {
  const changeType = String(item.change_type ?? '').toUpperCase();
  if (changeType === 'LINE_ADD' || changeType === 'LINE_CANCEL') return true;
  const delta = Number(item.delta_amount ?? 0);
  if (Number.isFinite(delta) && delta !== 0) return true;
  if (Number(item.after_quantity ?? 0) !== Number(item.before_quantity ?? 0)) return true;
  const normAux = (v: unknown) =>
    v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
  const beforeAux = normAux(item.before_aux_quantity);
  const afterAux = normAux(item.after_aux_quantity);
  if (beforeAux != null && beforeAux !== afterAux) return true;
  if (Number(item.after_unit_price ?? 0) !== Number(item.before_unit_price ?? 0)) return true;
  const beforeDate = item.before_delivery_date ? String(item.before_delivery_date).slice(0, 10) : '';
  const afterDate = item.after_delivery_date ? String(item.after_delivery_date).slice(0, 10) : '';
  if (afterDate !== beforeDate) return true;
  return false;
}

function filterOrderChangeItemsWithContent(items: OrderChangeLineItem[] | undefined): OrderChangeLineItem[] {
  return (items ?? []).filter(orderChangeItemHasContent);
}

function orderChangeItemsHaveContent(items: OrderChangeLineItem[] | undefined): boolean {
  return filterOrderChangeItemsWithContent(items).length > 0;
}

const PurchaseOrderChangesPage: React.FC = () => {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/purchase-order-changes\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage = editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isFormPage = isEditPage;
  const leavePurchaseOrderChangeFormPage = useLeaveFormTab(PURCHASE_ORDER_CHANGE_LIST_PATH);

  const {
    runAfterPersist: runPurchaseOrderChangeSaveAndAudit,
    initiatorModal: purchaseOrderChangeInitiatorModal,
  } = useDocumentFormCommitAndSubmitReview({
    entityType: 'purchase_order_change',
    entityLabel: t('app.kuaizhizao.purchaseOrderChange.entityName'),
    commit: submitPurchaseOrderChange,
    submitReview: submitPurchaseOrderChangeForReview,
  });
  const formPageInitKeyRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const pullFromPurchaseOrderAction = resolveKuaizhizaoDocumentAction(t, 'purchase_order_change.pull_from_purchase_order');
  const [searchParams, setSearchParams] = useSearchParams();
  const actionRef = useRef<ActionType>();
  const invalidateMenuBadge = useInvalidateMenuBadgeCounts();
  const reloadTable = useCallback(() => {
    invalidateMenuBadge();
    actionRef.current?.reload();
  }, [invalidateMenuBadge]);
  const tableRowsRef = useRef<PurchaseOrderChange[]>([]);
  const pullQueryCloseRef = useRef<(() => void) | null>(null);
  const auditEnabled = useAuditRequired('kuaizhizao', 'purchase-order-change');
  const purchaseOrderChangePerms = useResourcePermissions(PURCHASE_ORDER_CHANGE_RESOURCE);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<PurchaseOrderChange | null>(null);
  const [changeTrackingRefreshKey, setChangeTrackingRefreshKey] = useState(0);
  const [editForm] = Form.useForm();
  const [formSaving, setFormSaving] = useState(false);
  const [editItems, setEditItems] = useState<PurchaseOrderChange['items']>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingStatus, setEditingStatus] = useState<string | null>(null);
  const [sourcePurchaseOrder, setSourcePurchaseOrder] = useState<PurchaseOrder | null>(null);
  const [sourcePurchaseOrderLoading, setSourcePurchaseOrderLoading] = useState(false);
  const commitAfterSaveRef = useRef(false);
  const [changePricing, setChangePricing] = useState<OrderChangeItemsTablePricing | undefined>();
  const [impactOpen, setImpactOpen] = useState(false);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactData, setImpactData] = useState<Awaited<ReturnType<typeof previewPurchaseOrderChangeImpact>> | null>(null);
  const [pendingSubmitId, setPendingSubmitId] = useState<number | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const editItemsHaveChangeContent = useMemo(
    () => orderChangeItemsHaveContent(editItems),
    [editItems],
  );

  const selectedChangesForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is PurchaseOrderChange => row != null),
    [selectedRowKeys],
  );

  const purchaseOrderChangeAuditBatchHandlers = useMemo(
    () => ({
      submit: (id: number) => submitPurchaseOrderChange(id),
      withdraw: (id: number) => withdrawPurchaseOrderChange(id),
      approve: (id: number) => approvePurchaseOrderChange(id, true),
      revoke: (id: number) => revokePurchaseOrderChange(id),
    }),
    [],
  );

  const handlePurchaseOrderChangeAuditBatchSuccess = useCallback(() => {
    setSelectedRowKeys([]);
    reloadTable();
  }, [reloadTable]);

  const selectedChangeForToolbar = useMemo(() => {
    if (selectedChangesForBatch.length !== 1) return null;
    return selectedChangesForBatch[0] ?? null;
  }, [selectedChangesForBatch]);

  const {
    runAction: runPurchaseOrderChangeAuditBatch,
    auditModal: purchaseOrderChangeAuditModal,
  } = useAuditBatchRunner<PurchaseOrderChange>({
    permGates: purchaseOrderChangePerms,
    handlers: purchaseOrderChangeAuditBatchHandlers,
    onBatchComplete: handlePurchaseOrderChangeAuditBatchSuccess,
    auditEntity: {
      entityType: 'purchase_order_change',
      entityName: t('app.kuaizhizao.purchaseOrderChange.entityName'),
    },
  });

  const openDetail = async (record: PurchaseOrderChange) => {
    const full = await getPurchaseOrderChange(record.id!);
    setDetail(full);
    setDetailOpen(true);
  };

  const hydratePurchaseOrderChangeEditForm = useCallback(async (full: PurchaseOrderChange) => {
    setEditingId(full.id!);
    setEditingStatus(full.status ?? null);
    setSourcePurchaseOrder(null);
    setSourcePurchaseOrderLoading(
      full.source_order_id != null && Number(full.source_order_id) > 0,
    );
    let pricingAsOf = full.created_at ? dayjs(full.created_at) : dayjs();
    if (full.source_order_id != null && Number(full.source_order_id) > 0) {
      try {
        const sourceOrder = await getPurchaseOrder(full.source_order_id);
        setSourcePurchaseOrder(sourceOrder);
        if (sourceOrder.order_date) {
          pricingAsOf = dayjs(sourceOrder.order_date);
        }
      } catch {
        setSourcePurchaseOrder(null);
      } finally {
        setSourcePurchaseOrderLoading(false);
      }
    } else {
      setSourcePurchaseOrderLoading(false);
    }
    setChangePricing({
      side: 'purchase',
      partnerId:
        full.supplier_id != null && Number.isFinite(Number(full.supplier_id))
          ? Number(full.supplier_id)
          : undefined,
      asOf: pricingAsOf,
    });
    setEditItems((full.items ?? []).map((row) => normalizePurchaseOrderChangeLineAux(row)));
    editForm.setFieldsValue({
      change_reason: full.change_reason,
      notes: full.notes,
      attachments: mapAttachmentsToUploadList(full.attachments),
    });
  }, [editForm]);

  const openEdit = (record: PurchaseOrderChange) => {
    if (record.id) navigate(purchaseOrderChangeEditPath(record.id));
  };

  const handleSaveEdit = async () => {
    setFormSaving(true);
    let values: Record<string, unknown>;
    try {
      values = await editForm.validateFields();
    } catch {
      setFormSaving(false);
      return;
    }
    const payload = {
      change_reason: values.change_reason,
      notes: values.notes,
      attachments: normalizeDocumentAttachments(values.attachments),
      items: (editItems ?? []).map((item, idx) => normalizePurchaseOrderChangeLineAux({
        id: item.id,
        line_no: item.line_no ?? idx + 1,
        source_item_id: item.source_item_id,
        change_type: item.change_type ?? 'QUANTITY',
        material_id: item.material_id,
        material_code: item.material_code,
        material_name: item.material_name,
        material_spec: item.material_spec,
        material_unit: item.material_unit,
        before_quantity: item.before_quantity,
        after_quantity: item.after_quantity,
        before_aux_quantity: item.before_aux_quantity,
        after_aux_quantity: item.after_aux_quantity,
        before_unit_price: item.before_unit_price,
        after_unit_price: item.after_unit_price,
        before_delivery_date: item.before_delivery_date,
        after_delivery_date: item.after_delivery_date,
        notes: item.notes,
      })),
    };
    if (!editingId) {
      message.error(t('app.kuaizhizao.purchaseOrderChange.selectPurchaseOrder'));
      setFormSaving(false);
      return;
    }
    const shouldCommit = commitAfterSaveRef.current;
    commitAfterSaveRef.current = false;
    try {
      await updatePurchaseOrderChange(editingId, payload);
      reloadTable();
      if (shouldCommit) {
        setFormSaving(false);
        await runSubmitWithPreview(editingId);
        return;
      }
      message.success(t('common.updateSuccess'));
      leavePurchaseOrderChangeFormPage();
    } catch (error: unknown) {
      message.error(getApiErrorMessage(error, t('common.operationFailed')));
    } finally {
      setFormSaving(false);
    }
  };

  const createChangeFromPurchaseOrder = useCallback(
    async (orderId: number) => {
      try {
        const created = await createPurchaseOrderChangeFromOrder(
          orderId,
          t('app.kuaizhizao.purchaseOrderChange.defaultReason'),
        );
        message.success(t('app.kuaizhizao.purchaseOrderChange.created', { code: created.change_code }));
        reloadTable();
        navigate(purchaseOrderChangeEditPath(created.id!));
      } catch (error: unknown) {
        message.error(getApiErrorMessage(error, t('app.kuaizhizao.purchaseOrderChange.pull.createFailed')));
      }
    },
    [message, navigate, reloadTable, t],
  );

  const isPullChangeOrderSourceSelectable = useCallback(
    (record: { capabilities?: { create_change_order?: { allowed?: boolean } } }) =>
      record.capabilities?.create_change_order?.allowed === true,
    [],
  );

  const pullDocumentScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromPurchaseOrderQuery = useUniPullQuery<PullPurchaseOrderCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullDocumentScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: (record) => !isPullChangeOrderSourceSelectable(record),
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const result = await listPurchaseOrders({
          skip: 0,
          limit: UNI_PULL_QUERY_MAX_FETCH_LIMIT,
          keyword: keyword.trim() || undefined,
          pullable_only: isPullableScope(scope),
          pull_target: 'purchase_order_change',
          include_items: true,
          view: 'options',
        });
        const rows = (result.data || []).filter(
          (order): order is PullPurchaseOrderCandidate => order.id != null && !!order.order_code,
        );
        return pagePullCandidates(rows, scope, page, pageSize, isPullChangeOrderSourceSelectable);
      } catch (error: unknown) {
        message.error(getApiErrorMessage(error, t('app.kuaizhizao.orderChange.loadPurchaseOrdersFailed')));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (_keys, rows) => {
      const orderIds = rows
        .filter((row) => isPullChangeOrderSourceSelectable(row))
        .map((row) => Number(row.id))
        .filter((id) => id > 0);
      if (!orderIds.length) {
        message.warning(t('app.kuaizhizao.purchaseOrderChange.selectPurchaseOrder'));
        return;
      }
      pullQueryCloseRef.current?.();
      for (const orderId of orderIds) {
        await createChangeFromPurchaseOrder(orderId);
      }
    },
  });

  pullQueryCloseRef.current = pullFromPurchaseOrderQuery.closeModal;

  const pullPurchaseOrderColumns: ProColumns<PullPurchaseOrderCandidate>[] = useMemo(
    () => [
      { title: t('app.kuaizhizao.orderChange.colOrderCode'), dataIndex: 'order_code', width: 160 },
      {
        title: t('path.suppliers'),
        dataIndex: 'supplier_name',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: t('app.kuaizhizao.common.colLineMaterials'),
        ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
        render: (_, record) => renderDocumentLineMaterialsPreview(record.items, t),
      },
      {
        title: t('components.uniPullQuery.documentDateColumn'),
        dataIndex: 'order_date',
        width: 112,
        sorter: (a: PullPurchaseOrderCandidate, b: PullPurchaseOrderCandidate) =>
          String(a.order_date || '').localeCompare(String(b.order_date || '')),
        defaultSortOrder: 'descend',
        render: (value: string) => (value ? formatBusinessDateOnly(String(value)) : '-'),
      },
      {
        title: t('app.kuaizhizao.purchaseOrder.col.deliveryDate'),
        dataIndex: 'delivery_date',
        width: 120,
        render: (value: string) => (value ? formatDateTime(value, 'YYYY-MM-DD') : '-'),
      },
      {
        title: t('app.kuaizhizao.orderChange.colAmount'),
        dataIndex: 'total_amount',
        width: 120,
        align: 'right',
        render: (value: number | undefined) =>
          value != null
            ? formatAmount(value)
            : '-',
      },
      {
        title: t('common.status'),
        dataIndex: 'status',
        width: 100,
        align: 'center' as const,
        render: (v) => renderPullQueryDocStatus(t, v),
      },
    ],
    [t],
  );

  const openCreate = useCallback(() => {
    pullFromPurchaseOrderQuery.openModal();
  }, [pullFromPurchaseOrderQuery]);
  useNewShortcut(openCreate);

  useEffect(() => {
    if (!isFormPage || !editRouteId) {
      formPageInitKeyRef.current = null;
      return;
    }
    const initKey = `edit:${editRouteId}`;
    if (formPageInitKeyRef.current === initKey) return;
    formPageInitKeyRef.current = initKey;
    setFormPageLoading(true);
    void getPurchaseOrderChange(editRouteId)
      .then((full) => hydratePurchaseOrderChangeEditForm(full))
      .catch((error: unknown) => {
        message.error(getApiErrorMessage(error, t('common.loadFailed')));
        leavePurchaseOrderChangeFormPage();
      })
      .finally(() => setFormPageLoading(false));
  }, [
    editRouteId,
    hydratePurchaseOrderChangeEditForm,
    isFormPage,
    leavePurchaseOrderChangeFormPage,
    message,
    t,
  ]);

  useEffect(() => {
    if (isFormPage) return;
    const sourceId = searchParams.get('source_order_id');
    if (sourceId) {
      void createChangeFromPurchaseOrder(Number(sourceId));
      searchParams.delete('source_order_id');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runSubmitWithPreview = async (id: number) => {
    setPendingSubmitId(id);
    setImpactData(null);
    setImpactLoading(true);
    setImpactOpen(true);
    try {
      setImpactData(await previewPurchaseOrderChangeImpact(id));
    } catch (e: unknown) {
      message.error(
        getApiErrorMessage(e, t('app.kuaizhizao.purchaseOrderChange.impactPreviewFailed')),
      );
      setImpactOpen(false);
      setPendingSubmitId(null);
    } finally {
      setImpactLoading(false);
    }
  };

  const confirmSubmit = async () => {
    const id = pendingSubmitId;
    if (!id) return;
    try {
      const { completed } = await runPurchaseOrderChangeSaveAndAudit(id);
      if (!completed) {
        return;
      }
    } catch (error: unknown) {
      message.error(getApiErrorMessage(error, t('common.operationFailed')));
      return;
    }
    setImpactOpen(false);
    setPendingSubmitId(null);
    reloadTable();
    leavePurchaseOrderChangeFormPage();
    if (detail?.id === id) setDetail(await getPurchaseOrderChange(id));
  };

  const purchaseOrderChangeToolbarAuditMenus = useMemo(() => {
    const canPerm = (action: AuditBatchAction) => {
      const perm = action === 'approve' ? 'audit' : action === 'submit' ? 'submit' : 'revoke';
      return purchaseOrderChangePerms.canAction?.(perm) ?? false;
    };
    const item = (
      key: string,
      action: AuditBatchAction,
      label: string,
      capKey: string,
      rows: PurchaseOrderChange[],
    ): UniBatchMenuItem => ({
      key,
      label,
      disabled:
        selectedChangesForBatch.length > 0
        && !defaultAuditBatchAllowed(rows, canPerm(action), capKey, (row) => row),
      onClick: (keys) => {
        const idSet = new Set(rows.map((row) => String(row.id)));
        return runPurchaseOrderChangeAuditBatch(
          action,
          keys.filter((rowKey) => idSet.has(String(rowKey))),
          rows,
          auditEnabled,
        );
      },
    });
    const capOn = (row: PurchaseOrderChange, capKey: string) => pickCapability(row, capKey)?.allowed === true;
    const submittedRows = selectedChangesForBatch.filter(
      (row) => String(row.status || '').trim() === 'SUBMITTED' && capOn(row, 'withdraw_submit'),
    );
    const pendingRows = selectedChangesForBatch.filter((row) => {
      const status = String(row.status || '').trim();
      return status !== 'SUBMITTED' && isPendingReviewStatus(status) && capOn(row, 'withdraw_submit');
    });
    const submitReviewRows = selectedChangesForBatch.filter((row) =>
      (row.audit?.allowed_actions ?? []).includes('submit_review'),
    );
    const canSubmitReview = purchaseOrderChangePerms.canAction?.('submit') ?? false;
    const canExecute = purchaseOrderChangePerms.canAction?.('execute') ?? false;
    const submitRows = selectedChangesForBatch.filter((row) => capOn(row, 'submit'));
    const withdrawApplyRows = selectedChangesForBatch.filter((row) => capOn(row, 'withdraw_apply'));
    const submitDisabled =
      selectedChangesForBatch.length > 0 && (!canPerm('submit') || submitRows.length === 0);
    return {
      submit: withDocumentSubmitCombinedItem(
        [
          {
            key: 'submit',
            label: t('common.submit'),
            disabled: submitDisabled,
            onClick: (keys: React.Key[]) => {
              if (keys.length === 1) {
                void runSubmitWithPreview(Number(keys[0]));
                return Promise.resolve();
              }
              return runPurchaseOrderChangeAuditBatch('submit', keys, submitRows, auditEnabled);
            },
          },
          item('withdraw-submit', 'withdraw', t('app.kuaizhizao.purchaseOrderChange.toolbar.withdrawSubmit'), 'withdraw_submit', submittedRows),
          {
            key: 'submit-review',
            label: t('app.kuaizhizao.purchaseOrderChange.toolbar.submitReview'),
            disabled: selectedChangesForBatch.length > 0 && !(canSubmitReview && submitReviewRows.length > 0),
            onClick: (keys: React.Key[]) => runCapabilityBatchLoop({
              keys,
              records: submitReviewRows,
              capabilityKey: 'submit_review',
              permAllowed: canSubmitReview,
              notAllowedMessage: t('app.kuaizhizao.purchaseOrderChange.toolbar.submitReviewNotAllowed'),
              onRun: (id) => submitPurchaseOrderChangeForReview(id),
              message,
              t,
              onSuccess: handlePurchaseOrderChangeAuditBatchSuccess,
            }),
          },
        ],
        {
          t,
          message,
          disabled: submitDisabled,
          commitRecords: submitRows,
          permAllowed: canSubmitReview,
          commit: (id) => submitPurchaseOrderChange(id),
          submitReview: (id) => submitPurchaseOrderChangeForReview(id),
          onSuccess: handlePurchaseOrderChangeAuditBatchSuccess,
        },
      ),
      audit: [
        item('approve', 'approve', t('components.uniAction.audit'), 'approve', selectedChangesForBatch.filter((row) => capOn(row, 'approve'))),
        item('withdraw-review', 'withdraw', t('app.kuaizhizao.purchaseOrderChange.toolbar.withdrawReview'), 'withdraw_submit', pendingRows),
        {
          key: 'withdraw-apply',
          label: t('app.kuaizhizao.purchaseOrderChange.toolbar.withdrawApply'),
          disabled:
            selectedChangesForBatch.length > 0 && !(canExecute && withdrawApplyRows.length > 0),
          onClick: (keys: React.Key[]) =>
            runCapabilityBatchLoop({
              keys,
              records: withdrawApplyRows,
              capabilityKey: 'withdraw_apply',
              permAllowed: canExecute,
              notAllowedMessage: t(
                'app.kuaizhizao.purchaseOrderChange.capability.purchase_order_change.withdraw_apply.not_applied',
              ),
              onRun: (id) => unapplyPurchaseOrderChange(id),
              message,
              t,
              onSuccess: handlePurchaseOrderChangeAuditBatchSuccess,
            }),
        },
        item('revoke', 'revoke', t('app.kuaizhizao.purchaseOrderChange.toolbar.revoke'), 'revoke_approval', selectedChangesForBatch.filter((row) => capOn(row, 'revoke_approval'))),
      ] satisfies UniBatchMenuItem[],
    };
  }, [
    auditEnabled,
    handlePurchaseOrderChangeAuditBatchSuccess,
    message,
    purchaseOrderChangePerms,
    runPurchaseOrderChangeAuditBatch,
    runSubmitWithPreview,
    selectedChangesForBatch,
    t,
  ]);

  const purchaseOrderChangeToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...purchaseOrderChangeToolbarAuditMenus.submit,
      { key: 'purchase-order-change-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...purchaseOrderChangeToolbarAuditMenus.audit,
    ],
    [purchaseOrderChangeToolbarAuditMenus.audit, purchaseOrderChangeToolbarAuditMenus.submit],
  );

  const orderChangeLifecycleValueEnum = useMemo(
    () => buildOrderChangeLifecycleValueEnum(t),
    [t],
  );
  const [suppliers, setSuppliers] = useState<Array<{ id: number; name?: string; code?: string }>>([]);
  const [suppliersLoading, setSuppliersLoading] = useState(true);

  useEffect(() => {
    setSuppliersLoading(true);
    void loadSupplierFormReferenceList(KUAIZHIZAO_DOC_HOST.purchaseOrderChange)
      .then((list) => setSuppliers(list as Array<{ id: number; name?: string; code?: string }>))
      .finally(() => setSuppliersLoading(false));
  }, []);

  const changeSupplierSearchOptions = useMemo(
    () =>
      suppliers.map((s) => ({
        value: Number(s.id),
        label: [s.name, s.code].filter(Boolean).join(' - ') || String(s.id),
      })),
    [suppliers],
  );

  const changeCategoryValueEnum = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(ORDER_CHANGE_CATEGORY_LABELS).map(([key, label]) => [key, { text: label }]),
      ),
    [],
  );

  const purchaseOrderChangeAuditColumn = useMemo(
    () => createListAuditPhaseColumn<PurchaseOrderChange>({ t, auditEnabled }),
    [t, auditEnabled],
  );
  const renderDeltaAmount = useCallback((value: unknown) => {
    if (value == null) return '-';
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '-';
    const text = `${amount > 0 ? '+' : ''}${formatNumber(amount, 2)}`;
    const color = amount > 0 ? '#52c41a' : amount < 0 ? '#ff4d4f' : undefined;
    return <span style={{ color }}>{text}</span>;
  }, []);

  const detailBasicColumns = useMemo<ProDescriptionsItemProps<PurchaseOrderChange>[]>(
    () =>
      alignDescriptionColumns([
        { title: t('app.kuaizhizao.purchaseOrderChange.colChangeCode'), dataIndex: 'change_code' },
        {
          title: t('app.kuaizhizao.purchaseOrderChange.colSourceOrderCode'),
          dataIndex: 'source_order_code',
          render: (_, record) => (
            <LinkedDocumentCode
              documentType="purchase_order"
              documentId={record.source_order_id}
              code={record.source_order_code}
            />
          ),
        },
        {
          title: t('app.kuaizhizao.purchaseOrderChange.colVersion'),
          dataIndex: 'change_version',
          render: (_, record) => (record.change_version != null ? `V${record.change_version}` : '-'),
        },
        {
          title: t('app.kuaizhizao.purchaseOrderChange.supplier'),
          dataIndex: 'supplier_name',
        },
        {
          title: t('app.kuaizhizao.purchaseOrderChange.colCategory'),
          dataIndex: 'change_category',
          render: (_, record) => formatOrderChangeCategory(record.change_category),
        },
        {
          title: t('app.kuaizhizao.purchaseOrderChange.colBeforeAmount'),
          dataIndex: 'before_total_amount',
          render: (_, record) => formatNumber(record.before_total_amount, 2),
        },
        {
          title: t('app.kuaizhizao.purchaseOrderChange.colAfterAmount'),
          dataIndex: 'after_total_amount',
          render: (_, record) => formatNumber(record.after_total_amount, 2),
        },
        {
          title: t('app.kuaizhizao.purchaseOrderChange.colDeltaAmount'),
          dataIndex: 'delta_amount',
          render: (_, record) => renderDeltaAmount(record.delta_amount),
        },
        {
          title: t('app.kuaizhizao.purchaseOrderChange.colAppliedAt'),
          dataIndex: 'applied_at',
          valueType: 'dateTime',
        },
        {
          title: t('app.kuaizhizao.purchaseOrderChange.colChangeReason'),
          dataIndex: 'change_reason',
          span: 3,
        },
        {
          title: t('common.remark'),
          dataIndex: 'notes',
          span: 3,
        },
      ] as ProDescriptionsItemProps<PurchaseOrderChange>[]),
    [renderDeltaAmount, t],
  );

  const changeLifecycle = useMemo(
    () => (detail ? getOrderChangeLifecycle(detail as Record<string, unknown>, t) : null),
    [detail, t],
  );
  const changeNextSteps = changeLifecycle?.nextStepSuggestions;
  const changeShowNextInTitle = Boolean(changeNextSteps?.length);
  const changeTracking = useDocumentTracking(
    detailOpen && detail?.id ? 'purchase_order_change' : undefined,
    detail?.id,
    changeTrackingRefreshKey,
  );

  const detailCollaboration = useMemo(() => {
    if (!detail || !changeLifecycle) return undefined;
    const mainStages = changeLifecycle.mainStages ?? [];
    if (!mainStages.length) return undefined;
    return (
      <UniLifecycleStepper
        steps={mainStages}
        status={changeLifecycle.status}
        showLabels
        nextStepSuggestions={changeLifecycle.nextStepSuggestions}
        hideNextStepSuggestions={changeShowNextInTitle}
      />
    );
  }, [detail, changeLifecycle, changeShowNextInTitle]);

  const columns: ProColumns<PurchaseOrderChange>[] = useMemo(
    () => alignProColumns<PurchaseOrderChange>([
      {
        title: t('app.kuaizhizao.purchaseOrderChange.colSupplierChangeCode'),
        key: 'change_code',
        dataIndex: 'change_code',
        width: 240,
        minWidth: 240,
        uniTableKeepWidth: true,
        uniTablePrimaryFlex: false,
        resizable: false,
        fixed: 'left',
        sorter: true,
        render: (_, record) => (
          <UniTableStackedPrimaryCell
            primary={String(record.supplier_name ?? '')}
            secondary={String(record.change_code ?? '')}
          />
        ),
      },
      { title: t('app.kuaizhizao.purchaseOrderChange.colChangeCode'), dataIndex: 'change_code', hideInTable: true, hideInSearch: false },
      {
        title: t('app.kuaizhizao.purchaseOrderChange.supplier'),
        dataIndex: 'supplier_id',
        hideInTable: true,
        valueType: 'select',
        fieldProps: {
          showSearch: true,
          optionFilterProp: 'label',
          loading: suppliersLoading,
          options: changeSupplierSearchOptions,
          placeholder: t('app.kuaizhizao.purchaseOrderChange.supplier'),
        },
      },
      { title: t('app.kuaizhizao.purchaseOrderChange.supplier'), dataIndex: 'supplier_name', hideInTable: true, hideInSearch: true, ellipsis: true },
      {
        title: t('app.kuaizhizao.purchaseOrderChange.colSourceOrder'),
        dataIndex: 'source_order_code',
        width: 180,
        minWidth: 180,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: false,
        sorter: true,
        hideInSearch: false,
        render: (_, record) => (
          <LinkedDocumentCode
            documentType="purchase_order"
            documentId={record.source_order_id}
            code={record.source_order_code}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.purchaseOrderChange.colCategory'),
        dataIndex: 'change_category',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        sorter: true,
        valueType: 'select',
        valueEnum: changeCategoryValueEnum,
        render: (_, r) => (
          <MarkerTag color="processing">
            {formatOrderChangeCategory(r.change_category)}
          </MarkerTag>
        ),
      },
      {
        title: t('app.kuaizhizao.common.colLineMaterials'),
        ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
        render: (_, record) => renderDocumentLineMaterialsPreview(record.items, t),
      },
      {
        title: t('app.kuaizhizao.purchaseOrderChange.colChangeReason'),
        dataIndex: 'change_reason',
        width: 180,
        minWidth: 180,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
      },
      {
        title: t('app.kuaizhizao.purchaseOrderChange.colDeltaAmount'),
        dataIndex: 'delta_amount',
        width: 128,
        minWidth: 128,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        align: 'right',
        render: (_, r) => renderDeltaAmount(r.delta_amount),
      },
      ...buildDocumentAuditColumns<PurchaseOrderChange>(t),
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
        title: t('app.kuaizhizao.purchaseOrderChange.colAppliedAt'),
        dataIndex: 'applied_at',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => (r.applied_at ? formatDateTime(r.applied_at, 'YYYY-MM-DD HH:mm') : '-'),
      },
      ...(purchaseOrderChangeAuditColumn ? [purchaseOrderChangeAuditColumn] : []),
      {
        title: t('app.kuaizhizao.purchaseOrderChange.colLifecycle'),
        key: 'lifecycle',
        dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
        fixed: 'right',
        valueType: 'select',
        valueEnum: orderChangeLifecycleValueEnum,
        render: (_, record) => (
          <ListUniLifecycleCell
            lifecycle={getOrderChangeLifecycle(record as Record<string, unknown>, t)}
          />
        ),
      },
      {
        title: t('common.actions'),
        key: 'option',
        valueType: 'option',
        fixed: 'right',
        render: (_, record) => {
          const canEdit = record.capabilities?.update?.allowed === true && purchaseOrderChangePerms.canUpdate;
          const canApply =
            record.capabilities?.apply?.allowed === true &&
            (purchaseOrderChangePerms.canAction?.('execute') ?? false);
          const canWithdrawApply =
            record.capabilities?.withdraw_apply?.allowed === true &&
            (purchaseOrderChangePerms.canAction?.('execute') ?? false);
          return [
            <Button {...rowActionKind('read')} key="view" onClick={() => openDetail(record)}>
              {t('common.detail')}
            </Button>,
            canEdit ? (
              <Button {...rowActionKind('update')} key="edit" onClick={() => openEdit(record)}>
                {t('common.edit')}
              </Button>
            ) : null,
            canApply ? (
              <Button
                {...rowActionKind('execute')}
                key="apply"
                type="link"
                size="small"
                onClick={async () => {
                  try {
                    await applyPurchaseOrderChange(record.id!);
                    message.success(t('app.kuaizhizao.purchaseOrderChange.applySuccess'));
                    reloadTable();
                  } catch (e: unknown) {
                    message.error(getApiErrorMessage(e) || t('common.operationFailed'));
                  }
                }}
              >
                {t('app.kuaizhizao.purchaseOrderChange.applyConfirm')}
              </Button>
            ) : null,
            canWithdrawApply ? (
              <Button
                {...rowActionKind('revoke')}
                {...rowActionLabelKeep()}
                key="withdraw-apply"
                type="link"
                size="small"
                onClick={async () => {
                  try {
                    await unapplyPurchaseOrderChange(record.id!);
                    message.success(t('app.kuaizhizao.purchaseOrderChange.unapplySuccess'));
                    reloadTable();
                  } catch (e: unknown) {
                    message.error(getApiErrorMessage(e) || t('common.operationFailed'));
                  }
                }}
              >
                {t('app.kuaizhizao.purchaseOrderChange.toolbar.withdrawApply')}
              </Button>
            ) : null,
          ];
        },
      },
    ], SALES_DOC_LIST_FIELD_RANK),
    [message, orderChangeLifecycleValueEnum, purchaseOrderChangeAuditColumn, purchaseOrderChangePerms.canDelete, purchaseOrderChangePerms.canUpdate, purchaseOrderChangePerms.canAction, changeCategoryValueEnum, changeSupplierSearchOptions, suppliersLoading, t, renderDeltaAmount, reloadTable, runSubmitWithPreview],
  );

  const request = useCallback(
    async (
      params: Record<string, unknown>,
      sort?: Record<string, 'ascend' | 'descend' | null>,
      _filter?: unknown,
      searchFormValues?: Record<string, unknown>,
    ) => {
      const apiParams = resolveOrderChangeListApiParams(params, sort, searchFormValues, {
        partyIdField: 'supplier_id',
        sourceOrderId: params.source_order_id as number | undefined,
      }) as import('../../../services/purchase-order-change').PurchaseOrderChangeListParams;
      const res = await listPurchaseOrderChanges(apiParams);
      return { data: res.items ?? [], success: true, total: res.total ?? 0 };
    },
    [],
  );

  const handleBatchDelete = useCallback(async (keys: React.Key[]) => {
    if (!keys || keys.length === 0) {
      message.warning(t('app.kuaizhizao.purchaseOrderChange.selectToDelete'));
      return;
    }
    let success = 0;
    let failed = 0;
    for (const key of keys) {
      const id = Number(key);
      if (!Number.isFinite(id) || id <= 0) {
        failed += 1;
        continue;
      }
      try {
        await deletePurchaseOrderChange(id);
        success += 1;
      } catch {
        failed += 1;
      }
    }
    if (success > 0) message.success(t('app.kuaizhizao.purchaseOrderChange.batchDeleteSuccess', { count: success }));
    if (failed > 0) message.warning(t('app.kuaizhizao.purchaseOrderChange.batchDeletePartial', { count: failed }));
    setSelectedRowKeys([]);
    reloadTable();
  }, [message, t]);

  const purchaseOrderChangeCanCommit =
    isDraftStatus(editingStatus ?? undefined) || isRejectedStatus(editingStatus ?? undefined);

  async function handleCopySelectedPurchaseOrderChange() {
    const row = selectedChangeForToolbar;
    if (!row?.id) {
      message.warning(t('app.kuaizhizao.purchaseOrderChange.selectToCopy'));
      return;
    }
    try {
      const full = await getPurchaseOrderChange(row.id);
      if (!full.source_order_id) {
        message.warning(t('app.kuaizhizao.purchaseOrderChange.selectToCopy'));
        return;
      }
      const created = await createPurchaseOrderChangeFromOrder(
        full.source_order_id,
        full.change_reason || t('app.kuaizhizao.purchaseOrderChange.defaultReason'),
      );
      await updatePurchaseOrderChange(created.id!, {
        change_reason: full.change_reason,
        notes: full.notes,
        attachments: full.attachments,
        items: (full.items ?? []).map((item, idx) => normalizePurchaseOrderChangeLineAux({
          line_no: item.line_no ?? idx + 1,
          source_item_id: item.source_item_id,
          change_type: item.change_type ?? 'QUANTITY',
          material_id: item.material_id,
          material_code: item.material_code,
          material_name: item.material_name,
          material_spec: item.material_spec,
          material_unit: item.material_unit,
          before_quantity: item.before_quantity,
          after_quantity: item.after_quantity,
          before_aux_quantity: item.before_aux_quantity,
          after_aux_quantity: item.after_aux_quantity,
          before_unit_price: item.before_unit_price,
          after_unit_price: item.after_unit_price,
          before_delivery_date: item.before_delivery_date,
          after_delivery_date: item.after_delivery_date,
          notes: item.notes,
        })),
      });
      await openEdit(created);
      reloadTable();
    } catch (error: unknown) {
      message.error(getApiErrorMessage(error, t('common.loadFailed')));
    }
  }

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    detailBasicColumns.filter((col) => {
                  if (col.dataIndex !== 'notes') return true;
                  return String(detail?.notes ?? '').trim().length > 0;
                }),
                detail,
    'purchase_order_change',
  );

  const purchaseOrderChangeAttachments = documentAttachmentsFromRecord(detail);
  const showPurchaseOrderChangeAttachments =
    Boolean(detail) && hasDocumentAttachments(purchaseOrderChangeAttachments);

  const triggerCommitAfterSave = useCallback(() => {
    commitAfterSaveRef.current = true;
    void editForm
      .validateFields()
      .then(() => handleSaveEdit())
      .catch(() => {
        commitAfterSaveRef.current = false;
        setFormSaving(false);
      });
  }, [editForm, handleSaveEdit]);

  useSubmitShortcut(() => void handleSaveEdit(), isFormPage);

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
                  onClick={leavePurchaseOrderChangeFormPage}
                />
                <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
                  {t('app.kuaizhizao.purchaseOrderChange.editTitle')}
                </Typography.Title>
              </Space>
              <DocumentFormPageHeaderActions
                onCancel={leavePurchaseOrderChangeFormPage}
                onSaveDraft={() => void handleSaveEdit()}
                onPrimarySubmit={() => void handleSaveEdit()}
                isCreatePage={false}
                showSaveDraft={false}
                canSubmitAfterSave={false}
                showCommitSubmit={purchaseOrderChangeCanCommit}
                saveDraftLoading={formSaving}
                commitSubmitLoading={formSaving}
                onCommitSubmit={triggerCommitAfterSave}
              />
            </>
          }
        >
          <Spin spinning={formPageLoading}>
            <div className="form-modal-content-inner">
              <ProForm
                form={editForm}
                layout="vertical"
                submitter={false}
                scrollToFirstError
                onFinish={() => void handleSaveEdit()}
              >
                <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionBasic')}>
                  <PurchaseOrderSourceOrderHeaderPanel
                    order={sourcePurchaseOrder}
                    loading={sourcePurchaseOrderLoading || formPageLoading}
                  />
                  {!editItemsHaveChangeContent ? (
                    <FormModalGridBlock style={{ marginBottom: 0 }}>
                      <Alert type="info" title={t('app.kuaizhizao.purchaseOrderChange.submitNoChangesHint')} />
                    </FormModalGridBlock>
                  ) : null}
                  <ProFormTextArea
                    name="change_reason"
                    label={t('app.kuaizhizao.purchaseOrderChange.colChangeReason')}
                    rules={[{ required: true }]}
                    fieldProps={{ rows: 3 }}
                  />
                </DetailDrawerSection>

                <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionLines')}>
                  <DocumentDetailTableStyles />
                  <OrderChangeItemsTable
                    items={editItems ?? []}
                    editable
                    onChange={setEditItems}
                    pricing={changePricing}
                  />
                  <ProFormTextArea name="notes" label={t('common.remark')} fieldProps={{ rows: 3 }} />
                </DetailDrawerSection>

                <DetailDrawerSection
                  titleAccent
                  title={t('app.uniDetail.sectionAttachments')}
                  marginBottom={0}
                >
                  <DocumentAttachmentsField category="purchase_order_change_attachments" label={false} />
                </DetailDrawerSection>
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
        {purchaseOrderChangeInitiatorModal}
        <OrderChangeImpactModal
          open={impactOpen}
          loading={impactLoading}
          impact={impactData}
          onClose={() => {
            setImpactOpen(false);
            setPendingSubmitId(null);
          }}
          onConfirm={confirmSubmit}
        />
      </>
    );
  }

  return (
    <>
      {purchaseOrderChangeAuditModal}
    <ListPageTemplate>
      <UniTable<PurchaseOrderChange>
        actionRef={actionRef}
        rowKey="id"
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.purchaseOrderChange)}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        columns={columns}
        request={request}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        columnPersistenceId="apps.kuaizhizao.pages.purchase-management.purchase-order-changes-width-v1"
        pinnedTabsField={LIST_LIFECYCLE_STAGE_FIELD}
        pinnedTabsValueEnum={orderChangeLifecycleValueEnum}
        showAdvancedSearch={true}
        skipFuzzyPinyinClientFilter
        toolBarRender={() => [
          <UniPullCreateToolbar
            key="create-purchase-order-change"
            compactKey="create-purchase-order-change"
            createIcon={<PlusOutlined />}
            createLabel={t('app.kuaizhizao.purchaseOrderChange.create')}
            onCreate={openCreate}
            menuItems={[
              {
                key: 'pull-from-purchase-order',
                label: pullFromPurchaseOrderAction.label,
                onClick: openCreate,
              },
              { type: 'divider', key: 'copy-selected-divider' },
              {
                key: 'copy-selected',
                label: t('app.kuaizhizao.purchaseOrderChange.copySelectedCreate'),
                disabled: !selectedChangeForToolbar,
                onClick: () => void handleCopySelectedPurchaseOrderChange(),
              },
            ]}
          />,
          <UniBatchMenuButton
            key="purchase-order-change-submit"
            selectedRowKeys={selectedRowKeys}
            menuItems={purchaseOrderChangeToolbarAuditMenus.submit}
            buttonText={t('common.submit')}
          />,
          <UniBatchMenuButton
            key="purchase-order-change-audit"
            selectedRowKeys={selectedRowKeys}
            menuItems={purchaseOrderChangeToolbarAuditMenus.audit}
            buttonText={t('components.uniAction.audit')}
          />,
        ]}
        showDeleteButton
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={(count) => t('app.kuaizhizao.purchaseOrderChange.confirmBatchDelete', { count })}
        toolBarActionsAfterDelete={[]}
        toolBarActionsAfterBatch={[
          <UniBatchMenuButton
            key="purchase-order-change-batch-actions"
            selectedRowKeys={selectedRowKeys}
            menuItems={purchaseOrderChangeToolbarBatchMenuItems}
            buttonText={t('components.uniBatch.batchActions')}
            appendAuditDetail={false}
          />,
        ]}
      />

      <UniPullQueryModal<PullPurchaseOrderCandidate>
        title={pullFromPurchaseOrderAction.label}
        open={pullFromPurchaseOrderQuery.open}
        onCancel={pullFromPurchaseOrderQuery.closeModal}
        onOk={pullFromPurchaseOrderQuery.handleConfirm}
        okText={t('common.next')}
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
        page={pullFromPurchaseOrderQuery.page}
        pageSize={pullFromPurchaseOrderQuery.pageSize}
        total={pullFromPurchaseOrderQuery.total}
        onPageChange={pullFromPurchaseOrderQuery.handlePageChange}
        scopeOptions={pullFromPurchaseOrderQuery.scopeOptions}
        scope={pullFromPurchaseOrderQuery.scope}
        onScopeChange={pullFromPurchaseOrderQuery.handleScopeChange}
        searchPlaceholder={t('app.kuaizhizao.orderChange.searchOrderPlaceholder', {
          orderLabel: t('app.kuaizhizao.purchaseOrderChange.purchaseOrderLabel'),
          partnerLabel: t('path.suppliers'),
        })}
        emptyText={t('app.kuaizhizao.orderChange.emptyNoEligibleOrders', {
          orderLabel: t('app.kuaizhizao.purchaseOrderChange.purchaseOrderLabel'),
        })}
        emptySearchText={t('app.kuaizhizao.orderChange.emptyNoSearchResults', {
          orderLabel: t('app.kuaizhizao.purchaseOrderChange.purchaseOrderLabel'),
        })}
        okButtonProps={{
          disabled:
            pullFromPurchaseOrderQuery.selectedRowKeys.length === 0 ||
            pullFromPurchaseOrderQuery.hasDisabledSelection ||
            pullFromPurchaseOrderQuery.loading,
        }}
      />

      <DetailDrawerTemplate
        title={t('app.kuaizhizao.purchaseOrderChange.detailTitle', { code: detail?.change_code ?? '' })}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        size={DRAWER_CONFIG.HALF_WIDTH}
        extra={
          detail ? (
            <Space size="small">
              {detail.capabilities?.submit?.allowed &&
              detail.capabilities?.preview_impact?.allowed &&
              purchaseOrderChangePerms.canAction?.('submit') ? (
                <Button icon={<ThunderboltOutlined />} onClick={() => runSubmitWithPreview(detail.id!)}>
                  {t('common.submit')}
                </Button>
              ) : null}
              {detail.capabilities?.update?.allowed && purchaseOrderChangePerms.canUpdate ? (
                <Button icon={<EditOutlined />} onClick={() => { setDetailOpen(false); openEdit(detail); }}>
                  {t('common.edit')}
                </Button>
              ) : null}
              {detail.capabilities?.apply?.allowed &&
              purchaseOrderChangePerms.canAction?.('execute') ? (
                <Button
                  type="primary"
                  onClick={async () => {
                    try {
                      await applyPurchaseOrderChange(detail.id!);
                      messageApi.success(t('app.kuaizhizao.purchaseOrderChange.applySuccess'));
                      reloadTable();
                      setChangeTrackingRefreshKey((k) => k + 1);
                      setDetail(await getPurchaseOrderChange(detail.id!));
                    } catch (e: any) {
                      messageApi.error(e?.message || t('common.operationFailed'));
                    }
                  }}
                >
                  {t('app.kuaizhizao.purchaseOrderChange.applyConfirm')}
                </Button>
              ) : null}
              {detail.capabilities?.withdraw_apply?.allowed &&
              purchaseOrderChangePerms.canAction?.('execute') ? (
                <Button
                  onClick={async () => {
                    try {
                      await unapplyPurchaseOrderChange(detail.id!);
                      messageApi.success(t('app.kuaizhizao.purchaseOrderChange.unapplySuccess'));
                      reloadTable();
                      setChangeTrackingRefreshKey((k) => k + 1);
                      setDetail(await getPurchaseOrderChange(detail.id!));
                    } catch (e: any) {
                      messageApi.error(e?.message || t('common.operationFailed'));
                    }
                  }}
                >
                  {t('app.kuaizhizao.purchaseOrderChange.toolbar.withdrawApply')}
                </Button>
              ) : null}
              <UniWorkflowActions {...rowActionKind('skip')}
                record={detail}
                entityType="purchase_order_change"
                entityName={t('app.kuaizhizao.purchaseOrderChange.entityName')}
                resourcePrefix={PURCHASE_ORDER_CHANGE_RESOURCE}
                unifiedAudit
                statusField="status"
                reviewStatusField="review_status"
                draftStatuses={['DRAFT', '草稿']}
                pendingStatuses={['PENDING_REVIEW', '待审核']}
                approvedStatuses={['AUDITED', '已审核', 'APPLIED', '已生效']}
                rejectedStatuses={['REJECTED', '已驳回']}
                theme="default"
                onSuccess={async () => {
                  reloadTable();
                  setChangeTrackingRefreshKey((k) => k + 1);
                  if (detail.id) setDetail(await getPurchaseOrderChange(detail.id));
                }}
              />
            </Space>
          ) : null
        }
        collaborationTitleSuffix={
          changeShowNextInTitle ? (
            <Typography.Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>
              {t('common.next')}：
              {changeNextSteps!.join(t('components.uniLifecycle.nextStepSeparator'))}
            </Typography.Text>
          ) : undefined
        }
        collaborationAuditRecord={detail}
        collaboration={detailCollaboration}
        basic={
          detail ? (
            <Descriptions
              column={3}
              size="small"
              items={timeconfigBasicItems}
            />
          ) : undefined
        }
        supplementary={
          showPurchaseOrderChangeAttachments ? (
            <DocumentAttachmentsReadonly attachments={purchaseOrderChangeAttachments} />
          ) : undefined
        }
        supplementaryTitle={
          showPurchaseOrderChangeAttachments ? t('app.uniDetail.sectionAttachments') : undefined
        }
        supplementaryVisible={showPurchaseOrderChangeAttachments}
        lines={
          detail ? (
            <>
              {!orderChangeItemsHaveContent(detail.items) &&
              detail.capabilities?.update?.allowed &&
              !detail.capabilities?.submit?.allowed ? (
                <Alert
                  type="info"
                  title={t('app.kuaizhizao.purchaseOrderChange.submitNoChangesHint')}
                  style={{ marginBottom: 12 }}
                />
              ) : null}
              <OrderChangeItemsTable items={filterOrderChangeItemsWithContent(detail.items)} />
            </>
          ) : undefined
        }
        timeline={
          detail ? (
            changeTracking.data && !changeTracking.loading ? (
              <DocumentTrackingTimelineBody data={changeTracking.data} />
            ) : changeTracking.error ? (
              <Typography.Text type="danger">{changeTracking.error}</Typography.Text>
            ) : null
          ) : null
        }
        traceDocument={
          detail?.id != null
            ? {
                documentType: 'purchase_order_change',
                documentId: detail.id,
                selfDocumentId: detail.id,
              }
            : undefined
        }
      />

      <OrderChangeImpactModal
        open={impactOpen}
        loading={impactLoading}
        impact={impactData}
        onClose={() => {
          setImpactOpen(false);
          setPendingSubmitId(null);
        }}
        onConfirm={confirmSubmit}
      />
    </ListPageTemplate>
    </>
  );
};

export default PurchaseOrderChangesPage;
