/**
 * 生产入库通知单列表（对齐收货通知 / 发货通知列表骨架）
 */

import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import type { ActionType, ProColumns, ProFormInstance } from '@ant-design/pro-components';
import { ProForm } from '@ant-design/pro-components';
import { App, Button, Modal, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined, PlusOutlined, SendOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { UniTable } from '../../../../../components/uni-table';
import {
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  ListPageTemplate,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { UniPullQueryModal, useUniPullQuery } from '../../../../../components/uni-pull-query';
import { workOrderApi } from '../../../services/work-order';
import {
  defaultProductionInboundNoticeItem,
  ProductionInboundNoticeFormFields,
} from './ProductionInboundNoticeFormFields';
import {
  ProductionInboundNoticeDetailDrawer,
  type ProductionInboundNoticeDetailRecord,
} from './components/ProductionInboundNoticeDetailDrawer';
import { rowActionKind } from '../../../../../components/uni-action';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import {
  productionInboundNoticeApi,
  type ProductionInboundNotice,
} from '../../../services/production-inbound-notice';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { buildKuaizhizaoPullCreateMenuItems, resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniBatchMenuButton,
  UniCapabilityBatchButton,
  pickCapability,
  runCapabilityBatchLoop,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import { LinkedDocumentCode } from '../../../../../components/linked-document-code';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { LIST_LIFECYCLE_STAGE_FIELD } from '../../../../../utils/listLifecycleStage';
import { ListUniLifecycleCell } from '../../sales-management/shared/ListUniLifecycleCell';
import {
  buildProductionInboundNoticeLifecycleValueEnum,
  getProductionInboundNoticeLifecycle,
  resolveProductionInboundNoticeListApiParams,
} from '../../../utils/productionInboundNoticeLifecycle';
import {
  createListAuditPhaseColumn,
  insertAuditPhaseColumnBeforeLifecycle,
} from '../../sales-management/shared/listAuditPhaseColumn';
import type { AuditPhaseRecord } from '../../../../../components/uni-audit/AuditPhaseBadge';
import { formatDateTime, formatQuantity } from '../../../../../utils/format';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';

const COLUMN_PERSISTENCE_ID = 'kuaizhizao-production-inbound-notice-v3';
const PRODUCTION_INBOUND_NOTICE_RESOURCE = 'kuaizhizao:production-inbound-notice';
const LIST_PATH = '/apps/kuaizhizao/production-execution/production-inbound-notices';
const CREATE_PATH = `${LIST_PATH}/new`;
const editPath = (id: number) => `${LIST_PATH}/${Number(id)}/edit`;

type ProductionInboundNoticeRow = ProductionInboundNotice & AuditPhaseRecord;

type WorkOrderPullRow = { id: number; order_code?: string; product_name?: string; status?: string };

export default function ProductionInboundNoticesPage() {
  const { t } = useTranslation();
  const { message: messageApi, modal: modalApi } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const isCreatePage = location.pathname.endsWith('/production-inbound-notices/new');
  const editRouteMatch = location.pathname.match(/\/production-inbound-notices\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage = editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isFormPage = isCreatePage || isEditPage;
  const leaveFormPage = useLeaveFormTab(LIST_PATH);
  const createFormRef = useRef<ProFormInstance>();
  const editFormRef = useRef<ProFormInstance>();
  const formPageInitRef = useRef<string | null>(null);
  const editLoadGenRef = useRef(0);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [noticeDetail, setNoticeDetail] = useState<ProductionInboundNoticeDetailRecord | null>(null);
  const actionRef = useRef<ActionType>();
  const tableRowsRef = useRef<ProductionInboundNoticeRow[]>([]);
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();

  const perms = useResourcePermissions(PRODUCTION_INBOUND_NOTICE_RESOURCE);
  const auditEnabled = useAuditRequired('production_inbound_notice', false);
  const pullFromWorkOrderAction = resolveKuaizhizaoDocumentAction(
    t,
    'production_inbound_notice.pull_from_work_order',
  );
  const lifecycleValueEnum = useMemo(
    () => buildProductionInboundNoticeLifecycleValueEnum(t),
    [t],
  );
  const auditColumn = useMemo(
    () => createListAuditPhaseColumn<ProductionInboundNoticeRow>({ t, auditEnabled }),
    [auditEnabled, t],
  );

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [notifyLoadingId, setNotifyLoadingId] = useState<number | null>(null);

  const selectedForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is ProductionInboundNoticeRow => row != null),
    [selectedRowKeys],
  );

  const reload = useCallback(() => {
    actionRef.current?.reload?.();
  }, []);

  const resetAfterBatch = useCallback(() => {
    setSelectedRowKeys([]);
    invalidateMenuBadgeCounts();
    reload();
  }, [invalidateMenuBadgeCounts, reload]);

  const handleCreate = useCallback(() => {
    navigate(CREATE_PATH);
  }, [navigate]);

  const openDetail = useCallback(
    async (record: ProductionInboundNoticeRow) => {
      if (!record.id) return;
      setDetailDrawerOpen(true);
      setDetailLoading(true);
      setDetailError(null);
      setNoticeDetail(null);
      try {
        const detail = (await productionInboundNoticeApi.get(record.id)) as ProductionInboundNoticeDetailRecord;
        setNoticeDetail(detail);
      } catch (e: unknown) {
        setDetailError(getApiErrorMessage(e, t('common.loadFailed')));
      } finally {
        setDetailLoading(false);
      }
    },
    [t],
  );

  const handleEdit = useCallback(
    (record: ProductionInboundNoticeRow) => {
      if (!record.id) return;
      navigate(editPath(record.id));
    },
    [navigate],
  );

  const loadEditForm = useCallback(
    async (id: number) => {
      setFormPageLoading(true);
      try {
        const detail = (await productionInboundNoticeApi.get(id)) as ProductionInboundNoticeDetailRecord;
        editFormRef.current?.setFieldsValue({
          notice_code: detail.notice_code,
          work_order_id: detail.work_order_id,
          work_order_code: detail.work_order_code,
          product_name: detail.product_name,
          warehouse_id: detail.warehouse_id,
          warehouse_name: detail.warehouse_name,
          planned_inbound_date: detail.planned_inbound_date ? dayjs(detail.planned_inbound_date) : undefined,
          notes: detail.notes,
          items: (detail.items ?? []).length
            ? detail.items
            : [defaultProductionInboundNoticeItem],
        });
      } catch (e: unknown) {
        messageApi.error(getApiErrorMessage(e, t('common.loadFailed')));
        leaveFormPage();
      } finally {
        setFormPageLoading(false);
      }
    },
    [leaveFormPage, messageApi, t],
  );

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      return;
    }
    if (isCreatePage) {
      const initKey = 'create';
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      createFormRef.current?.resetFields();
      createFormRef.current?.setFieldsValue({ items: [defaultProductionInboundNoticeItem] });
      return;
    }
    if (!isEditPage || !editRouteId) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    const gen = ++editLoadGenRef.current;
    void (async () => {
      await loadEditForm(editRouteId);
      if (editLoadGenRef.current !== gen) return;
    })();
  }, [editRouteId, isCreatePage, isEditPage, isFormPage, loadEditForm]);

  const mapFormItems = (items: unknown[]) =>
    items
      .filter((it) => {
        const row = it as { material_id?: number; notice_quantity?: number };
        return Number(row.material_id) > 0 && Number(row.notice_quantity) > 0;
      })
      .map((it) => {
        const row = it as Record<string, unknown>;
        return {
          material_id: Number(row.material_id),
          material_code: String(row.material_code ?? ''),
          material_name: String(row.material_name ?? ''),
          material_unit: String(row.material_unit ?? '件'),
          notice_quantity: Number(row.notice_quantity),
          receipt_kind: String(row.receipt_kind ?? 'finished_goods'),
          warehouse_id: row.warehouse_id != null ? Number(row.warehouse_id) : undefined,
          warehouse_name: row.warehouse_name != null ? String(row.warehouse_name) : undefined,
        };
      });

  const handleCreateSubmit = useCallback(
    async (values: Record<string, unknown>) => {
      const items = mapFormItems((values.items as unknown[]) ?? []);
      if (!items.length) {
        messageApi.error(t('app.kuaizhizao.productionInboundNotice.form.needValidLines'));
        throw new Error('needValidLines');
      }
      setFormSubmitting(true);
      try {
        const workOrderId = Number(values.work_order_id);
        let workOrderCode = String(values.work_order_code ?? '').trim();
        if (!workOrderCode && Number.isFinite(workOrderId) && workOrderId > 0) {
          const wo = (await workOrderApi.get(String(workOrderId))) as { order_code?: string };
          workOrderCode = String(wo.order_code ?? '');
        }
        await productionInboundNoticeApi.create({
          work_order_id: workOrderId,
          work_order_code: workOrderCode,
          notice_code: values.notice_code ? String(values.notice_code) : undefined,
          warehouse_id: values.warehouse_id != null ? Number(values.warehouse_id) : undefined,
          warehouse_name: values.warehouse_name ? String(values.warehouse_name) : undefined,
          planned_inbound_date: values.planned_inbound_date
            ? dayjs(values.planned_inbound_date as string).format('YYYY-MM-DD')
            : undefined,
          notes: values.notes ? String(values.notes) : undefined,
          items,
        });
        messageApi.success(t('common.createSuccess'));
        invalidateMenuBadgeCounts();
        leaveFormPage();
        actionRef.current?.reload();
      } catch (e: unknown) {
        messageApi.error(getApiErrorMessage(e, t('common.createFailed')));
        throw e;
      } finally {
        setFormSubmitting(false);
      }
    },
    [invalidateMenuBadgeCounts, leaveFormPage, messageApi, t],
  );

  const handleEditSubmit = useCallback(
    async (values: Record<string, unknown>) => {
      if (!editRouteId) return;
      const items = mapFormItems((values.items as unknown[]) ?? []);
      if (!items.length) {
        messageApi.error(t('app.kuaizhizao.productionInboundNotice.form.needValidLines'));
        throw new Error('needValidLines');
      }
      setFormSubmitting(true);
      try {
        await productionInboundNoticeApi.update(editRouteId, {
          warehouse_id: values.warehouse_id != null ? Number(values.warehouse_id) : undefined,
          warehouse_name: values.warehouse_name ? String(values.warehouse_name) : undefined,
          planned_inbound_date: values.planned_inbound_date
            ? dayjs(values.planned_inbound_date as string).format('YYYY-MM-DD')
            : undefined,
          notes: values.notes ? String(values.notes) : undefined,
          items,
        });
        messageApi.success(t('common.updateSuccess'));
        invalidateMenuBadgeCounts();
        leaveFormPage();
        actionRef.current?.reload();
      } catch (e: unknown) {
        messageApi.error(getApiErrorMessage(e, t('common.updateFailed')));
        throw e;
      } finally {
        setFormSubmitting(false);
      }
    },
    [editRouteId, invalidateMenuBadgeCounts, leaveFormPage, messageApi, t],
  );

  const submitFormPage = useCallback(() => {
    if (isCreatePage) void createFormRef.current?.submit?.();
    else void editFormRef.current?.submit?.();
  }, [isCreatePage]);

  useSubmitShortcut(submitFormPage, isFormPage);

  const pullFromWorkOrderQuery = useUniPullQuery<WorkOrderPullRow>({
    rowKey: 'id',
    selectionType: 'checkbox',
    enableDateFilter: false,
    loadData: async ({ keyword, page, pageSize }) => {
      try {
        const res = (await workOrderApi.list({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          keyword: keyword.trim() || undefined,
        })) as { data?: WorkOrderPullRow[]; total?: number };
        return { data: res.data ?? [], total: res.total ?? 0 };
      } catch (e: unknown) {
        messageApi.error(getApiErrorMessage(e, t('app.kuaizhizao.productionInboundNotice.loadListFailed')));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (_keys, rows) => {
      const ids = rows.map((r) => Number(r.id)).filter((id) => id > 0);
      if (!ids.length) {
        messageApi.warning(t('app.kuaizhizao.productionInboundNotice.form.selectWorkOrder'));
        return;
      }
      try {
        for (const id of ids) {
          await productionInboundNoticeApi.createFromWorkOrder({ work_order_id: id });
        }
        messageApi.success(
          t('app.kuaizhizao.productionInboundNotice.createFromWorkOrderSuccess', { count: ids.length }),
        );
        pullFromWorkOrderQuery.closeModal();
        resetAfterBatch();
      } catch (e: unknown) {
        messageApi.error(
          getApiErrorMessage(e, t('app.kuaizhizao.productionInboundNotice.createFromWorkOrderFailed')),
        );
      }
    },
  });

  const pullModalColumns: ProColumns<WorkOrderPullRow>[] = useMemo(
    () => [
      { title: t('app.kuaizhizao.productionInboundNotice.columns.workOrder'), dataIndex: 'order_code', width: 160 },
      { title: t('app.kuaizhizao.productionInboundNotice.columns.product'), dataIndex: 'product_name', ellipsis: false },
      { title: t('common.status'), dataIndex: 'status', width: 100 },
    ],
    [t],
  );

  const handleNotify = useCallback(
    async (record: ProductionInboundNoticeRow) => {
      if (!record.id) return;
      setNotifyLoadingId(record.id);
      try {
        const preview = await productionInboundNoticeApi.previewNotify(record.id);
        modalApi.confirm({
          title: t('app.kuaizhizao.productionInboundNotice.notify.title'),
          content: String(
            preview?.summary ?? t('app.kuaizhizao.productionInboundNotice.notify.confirm'),
          ),
          okText: t('common.confirm'),
          cancelText: t('common.cancel'),
          onOk: async () => {
            await productionInboundNoticeApi.notify(record.id!);
            messageApi.success(t('app.kuaizhizao.productionInboundNotice.notify.success'));
            resetAfterBatch();
          },
        });
      } catch (e: unknown) {
        messageApi.error(getApiErrorMessage(e, t('common.operationFailed')));
      } finally {
        setNotifyLoadingId(null);
      }
    },
    [messageApi, modalApi, resetAfterBatch, t],
  );

  const handleBatchDelete = useCallback(
    async (keys: React.Key[]) => {
      if (keys.length === 0) return;
      try {
        for (const key of keys) {
          await productionInboundNoticeApi.delete(Number(key));
        }
        messageApi.success(
          t('app.kuaizhizao.productionInboundNotice.batchDeleteSuccess', { count: keys.length }),
        );
        resetAfterBatch();
      } catch (e: unknown) {
        messageApi.error(getApiErrorMessage(e, t('common.batchDeleteFailed')));
      }
    },
    [messageApi, resetAfterBatch, t],
  );

  const toolbarAuditMenus = useMemo(() => {
    const rows = selectedForBatch;
    const reviewOf = (row: ProductionInboundNoticeRow) => String(row.review_status || '').trim();
    const allowed = (row: ProductionInboundNoticeRow, key: string) =>
      pickCapability(row, key)?.allowed === true;
    const run = (
      keys: React.Key[],
      records: ProductionInboundNoticeRow[],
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
        onSuccess: resetAfterBatch,
        message: messageApi,
        t,
      });

    const submitRows = rows.filter((row) => allowed(row, 'submit'));
    const committedRows = rows.filter(
      (row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit'),
    );
    const approveRows = rows.filter(
      (row) =>
        reviewOf(row) !== 'SUBMITTED' &&
        isPendingReviewStatus(reviewOf(row)) &&
        allowed(row, 'approve'),
    );
    const revokeRows = rows.filter((row) => allowed(row, 'revoke_approval'));
    const canSubmit = perms.canAction?.('submit') ?? false;
    const canApprove = perms.canAction?.('approve') ?? false;
    const canRevoke = perms.canAction?.('revoke') ?? false;
    const hasSelection = rows.length > 0;
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);

    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: (keys) =>
            run(keys, submitRows, 'submit', canSubmit, (id) => productionInboundNoticeApi.submit(id)),
        },
        {
          key: 'withdraw-submit',
          label: t('app.kuaizhizao.productionInboundNotice.toolbar.withdrawSubmit'),
          disabled: hasSelection && committedRows.length === 0,
          onClick: (keys) =>
            run(
              keys,
              committedRows,
              'withdraw_submit',
              canSubmit,
              (id) => productionInboundNoticeApi.withdrawSubmit(id),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        commit: (id) => productionInboundNoticeApi.submit(id),
        onSuccess: resetAfterBatch,
      },
    );

    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('common.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: (keys) =>
          run(keys, approveRows, 'approve', canApprove, (id) => productionInboundNoticeApi.approve(id)),
      },
      {
        key: 'revoke',
        label: t('app.kuaizhizao.productionInboundNotice.toolbar.revoke'),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: (keys) =>
          run(
            keys,
            revokeRows,
            'revoke_approval',
            canRevoke,
            (id) => productionInboundNoticeApi.revokeApproval(id),
          ),
      },
    ];

    return { submitItems, auditItems };
  }, [messageApi, perms, resetAfterBatch, selectedForBatch, t]);

  const toolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...toolbarAuditMenus.submitItems,
      { key: 'pin-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...toolbarAuditMenus.auditItems,
    ],
    [toolbarAuditMenus.auditItems, toolbarAuditMenus.submitItems],
  );

  const columns: ProColumns<ProductionInboundNoticeRow>[] = useMemo(() => {
    const base = alignProColumns<ProductionInboundNoticeRow>(
      [
        {
          // 列稀疏：通知单号与产品分列；审计叠列仍走 buildDocumentAuditColumns
          title: t('app.kuaizhizao.productionInboundNotice.columns.noticeCode'),
          key: 'notice_code',
          dataIndex: 'notice_code',
          width: 180,
          minWidth: 180,
          uniTableKeepWidth: true,
          resizable: false,
          fixed: 'left',
          ellipsis: false,
          sorter: true,
        },
        {
          title: t('app.kuaizhizao.productionInboundNotice.columns.noticeCode'),
          dataIndex: 'notice_code',
          hideInTable: true,
        },
        {
          title: t('app.kuaizhizao.productionInboundNotice.columns.product'),
          key: 'production_inbound_product_name',
          dataIndex: 'product_name',
          minWidth: 160,
          uniTableRemainderFlex: true,
          uniTablePrimaryFlex: true,
          resizable: false,
          ellipsis: true,
          hideInSearch: true,
        },
        {
          title: t('app.kuaizhizao.productionInboundNotice.columns.workOrder'),
          key: 'production_inbound_work_order_code',
          dataIndex: 'work_order_code',
          width: 180,
          minWidth: 180,
          uniTableKeepWidth: true,
          resizable: false,
          ellipsis: false,
          hideInSearch: true,
          render: (_, row) => (
            <LinkedDocumentCode
              documentType="work_order"
              documentId={row.work_order_id}
              code={row.work_order_code}
            />
          ),
        },
        {
          title: t('app.kuaizhizao.productionInboundNotice.columns.warehouse'),
          key: 'inbound_warehouse',
          dataIndex: 'warehouse_name',
          width: 140,
          minWidth: 140,
          uniTableKeepWidth: true,
          resizable: false,
          ellipsis: true,
          hideInSearch: true,
        },
        {
          title: t('app.kuaizhizao.productionInboundNotice.columns.quantity'),
          dataIndex: 'total_quantity',
          width: 104,
          minWidth: 104,
          uniTableKeepWidth: true,
          resizable: false,
          ellipsis: false,
          align: 'right',
          hideInSearch: true,
          render: (_, row) => formatQuantity(row.total_quantity),
        },
        {
          title: t('app.kuaizhizao.productionInboundNotice.columns.plannedInboundDate'),
          dataIndex: 'planned_inbound_date',
          valueType: 'date',
          width: 132,
          minWidth: 132,
          uniTableKeepWidth: true,
          resizable: false,
          ellipsis: false,
          hideInSearch: true,
        },
        {
          title: t('app.kuaizhizao.productionInboundNotice.columns.notifiedAt'),
          dataIndex: 'notified_at',
          width: 160,
          minWidth: 160,
          uniTableKeepWidth: true,
          resizable: false,
          ellipsis: false,
          hideInSearch: true,
          render: (_, row) =>
            row.notified_at ? formatDateTime(row.notified_at, 'YYYY-MM-DD HH:mm') : '-',
        },
        ...buildDocumentAuditColumns<ProductionInboundNoticeRow>(t),
        {
          title: t('common.updatedAt'),
          dataIndex: 'updated_at_range',
          valueType: 'dateRange',
          hideInTable: true,
          formItemProps: formDateRangeFormItemProps,
        },
        {
          title: t('app.kuaizhizao.salesOrder.lifecycle'),
          key: 'lifecycle',
          dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
          fixed: 'right',
          valueType: 'select',
          valueEnum: lifecycleValueEnum,
          hideInSearch: true,
          render: (_, record) => (
            <ListUniLifecycleCell
              lifecycle={getProductionInboundNoticeLifecycle(
                record as unknown as Record<string, unknown>,
                t,
              )}
            />
          ),
        },
        {
          title: t('common.actions'),
          key: 'action',
          fixed: 'right',
          hideInSearch: true,
          render: (_, record) => {
            const parts: React.ReactNode[] = [
              <Button
                key="detail"
                {...rowActionKind('read')}
                type="link"
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  void openDetail(record);
                }}
              />,
            ];
            if (record.capabilities?.update?.allowed) {
              parts.push(
                <Button
                  key="edit"
                  {...rowActionKind('update')}
                  type="link"
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleEdit(record);
                  }}
                />,
              );
            }
            parts.push(
              <UniWorkflowActions
                key="workflow"
                {...rowActionKind('skip')}
                record={record}
                entityName={t('app.kuaizhizao.productionInboundNotice.entityName')}
                entityType="production_inbound_notice"
                auditNodeKey="production_inbound_notice"
                unifiedAudit
                resourcePrefix={PRODUCTION_INBOUND_NOTICE_RESOURCE}
                statusField="status"
                reviewStatusField="review_status"
                draftStatuses={['待入库']}
                pendingStatuses={['待审核']}
                approvedStatuses={['审核通过', '已通过', '已审核']}
                rejectedStatuses={['审核驳回', '已驳回']}
                onSuccess={reload}
              />,
            );
            if (record.capabilities?.notify?.allowed) {
              parts.push(
                <Button
                  key="notify"
                  {...rowActionKind('dispatch')}
                  type="link"
                  size="small"
                  loading={notifyLoadingId === record.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleNotify(record);
                  }}
                >
                  {t('app.kuaizhizao.productionInboundNotice.actions.notify')}
                </Button>,
              );
            }
            return parts;
          },
        },
      ],
      SALES_DOC_LIST_FIELD_RANK,
    );
    return insertAuditPhaseColumnBeforeLifecycle(base, auditColumn);
  }, [auditColumn, handleEdit, handleNotify, lifecycleValueEnum, notifyLoadingId, openDetail, reload, t]);

  const createButtonLabel = t('app.kuaizhizao.productionInboundNotice.create');

  if (isFormPage) {
    return (
      <DocumentFormPageLayout
        header={
          <>
            <Space align="center" size={8}>
              <Button type="text" icon={<ArrowLeftOutlined />} aria-label={t('common.back')} onClick={leaveFormPage} />
              <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
                {isCreatePage
                  ? t('app.kuaizhizao.productionInboundNotice.create')
                  : t('app.kuaizhizao.productionInboundNotice.edit')}
              </Typography.Title>
            </Space>
            <DocumentFormPageHeaderActions
              onCancel={leaveFormPage}
              onSaveDraft={submitFormPage}
              onPrimarySubmit={submitFormPage}
              isCreatePage={isCreatePage}
              showSaveDraft={false}
              primaryLoading={formSubmitting}
              primaryCreateLabel={t('app.kuaizhizao.productionInboundNotice.create')}
              primarySaveLabel={t('components.layoutTemplates.formModal.submitUpdate')}
            />
          </>
        }
      >
        <Spin spinning={formPageLoading || formSubmitting}>
          <div className="form-modal-content-inner">
            <ProForm
              formRef={isCreatePage ? createFormRef : editFormRef}
              layout="vertical"
              grid={false}
              submitter={false}
              onFinish={isCreatePage ? handleCreateSubmit : handleEditSubmit}
            >
              <ProductionInboundNoticeFormFields
                formRef={isCreatePage ? createFormRef : editFormRef}
                isCreatePage={isCreatePage}
              />
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
    <ListPageTemplate>
      <UniTable<ProductionInboundNoticeRow>
        actionRef={actionRef}
        columnPersistenceId={COLUMN_PERSISTENCE_ID}
        resource="production-inbound-notice"
        headerTitle={t('app.kuaizhizao.productionInboundNotice.title')}
        rowKey="id"
        columns={columns}
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        pinnedTabsField={LIST_LIFECYCLE_STAGE_FIELD}
        pinnedTabsValueEnum={lifecycleValueEnum}
        showCreateButton={false}
        createButtonText={createButtonLabel}
        onCreate={handleCreate}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        toolBarRender={() => [
          perms.canCreate ? (
            <UniPullCreateToolbar
              key="create-production-inbound-notice"
              compactKey="create-production-inbound-notice-with-pull"
              createIcon={<PlusOutlined />}
              createLabel={createButtonLabel}
              onCreate={handleCreate}
              menuItems={buildKuaizhizaoPullCreateMenuItems(t, [
                {
                  key: 'pull-from-work-order',
                  actionKey: 'production_inbound_notice.pull_from_work_order',
                  onClick: () => pullFromWorkOrderQuery.openModal(),
                },
              ])}
            />
          ) : null,
          <UniBatchMenuButton
            key="pin-submit"
            selectedRowKeys={selectedRowKeys}
            menuItems={toolbarAuditMenus.submitItems}
            buttonText={t('common.submit')}
          />,
          <UniBatchMenuButton
            key="pin-audit"
            selectedRowKeys={selectedRowKeys}
            menuItems={toolbarAuditMenus.auditItems}
            buttonText={t('components.uniAction.audit')}
          />,
        ]}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        showDeleteButton
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={(count) =>
          t('app.kuaizhizao.productionInboundNotice.confirmBatchDelete', { count })
        }
        toolBarActionsAfterBatch={[
          <UniBatchMenuButton
            key="pin-batch-actions"
            selectedRowKeys={selectedRowKeys}
            menuItems={toolbarBatchMenuItems}
            buttonText={t('components.uniBatch.batchActions')}
            appendAuditDetail={false}
          />,
          <UniCapabilityBatchButton
            key="pin-notify-warehouse"
            selectedRowKeys={selectedRowKeys}
            selectedRecords={selectedForBatch}
            capabilityKey="notify"
            permAllowed={perms.canAction?.('submit') ?? false}
            onRun={(id) => productionInboundNoticeApi.notify(Number(id))}
            notAllowedMessage={t('app.kuaizhizao.productionInboundNotice.batchNotifyNotAllowed')}
            onSuccess={resetAfterBatch}
            requireConfirm
            labels={{
              single: t('app.kuaizhizao.productionInboundNotice.actions.notify'),
              batch: t('app.kuaizhizao.productionInboundNotice.batchNotifyWarehouse'),
            }}
            icon={<SendOutlined />}
            size="medium"
            color="green"
            variant="solid"
          />,
        ]}
        request={async (params, sort, _filter, searchFormValues) => {
          try {
            const listParams = resolveProductionInboundNoticeListApiParams(
              params,
              sort,
              searchFormValues,
            );
            const res = await productionInboundNoticeApi.list(listParams);
            return {
              data: (res?.data ?? []) as ProductionInboundNoticeRow[],
              total: res?.total ?? 0,
              success: true,
            };
          } catch (e: unknown) {
            messageApi.error(getApiErrorMessage(e, t('app.kuaizhizao.productionInboundNotice.loadListFailed')));
            return { data: [], total: 0, success: false };
          }
        }}
      />
    </ListPageTemplate>

      <ProductionInboundNoticeDetailDrawer
        open={detailDrawerOpen}
        onClose={() => {
          setDetailDrawerOpen(false);
          setNoticeDetail(null);
          setDetailError(null);
        }}
        notice={noticeDetail}
        loading={detailLoading}
        error={detailError}
        onRetry={() => {
          if (noticeDetail?.id) {
            void openDetail({ id: noticeDetail.id } as ProductionInboundNoticeRow);
          }
        }}
      />

      <UniPullQueryModal<WorkOrderPullRow>
        open={pullFromWorkOrderQuery.open}
        title={pullFromWorkOrderAction.label}
        onCancel={pullFromWorkOrderQuery.closeModal}
        onOk={pullFromWorkOrderQuery.handleConfirm}
        rowKey="id"
        columns={pullModalColumns}
        dataSource={pullFromWorkOrderQuery.dataSource}
        loading={pullFromWorkOrderQuery.loading}
        confirmLoading={pullFromWorkOrderQuery.confirmLoading}
        selectionType={pullFromWorkOrderQuery.selectionType}
        selectedRowKeys={pullFromWorkOrderQuery.selectedRowKeys}
        selectedRows={pullFromWorkOrderQuery.selectedRows}
        onSelectedRowKeysChange={pullFromWorkOrderQuery.handleSelectedRowKeysChange}
        pullQuery={pullFromWorkOrderQuery.pullQuery}
        searchPlaceholder={t('app.kuaizhizao.productionInboundNotice.pull.searchPlaceholder')}
      />
    </>
  );
}