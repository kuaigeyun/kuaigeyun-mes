/**
 * 销售发票（汇总）列表页。取单套件懒加载，避免 4 套 UniPullQuery 与预览表单拖垮 UniTable。
 */
import React, { useRef, useState, useMemo, useCallback, lazy, Suspense } from 'react';
import type {
  SalesInvoiceInboundNavState,
  SalesInvoicePullHandle,
} from './SalesInvoicePullSuite';
import { rowActionKind, rowActionFillInvoiceNumber } from '../../../../../components/uni-action';
import { ActionType, ProColumns, ModalForm, ProFormDatePicker, ProFormText } from '@ant-design/pro-components';
import { App, Button, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { apiRequest, formatApiErrorDetail } from '../../../../../services/api';
import { useNavigate, useLocation } from 'react-router-dom';
import { UniTable } from '../../../../../components/uni-table';
import {
  UniBatchMenuButton,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
import { ListPageTemplate } from '../../../../../components/layout-templates';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import { getChineseInvoiceLifecycle } from '../../../utils/financeLifecycle';
import {
  buildReviewStatusEnum,
  formatChineseInvoiceType,
} from '../../../utils/financeSharedOptions';
import {
  displaySalesInvoiceListCode,
  canFillSalesInvoiceNumber,
  faceInvoiceNumberForEdit,
  salesInvoiceReviewRaw,
} from '../../../utils/salesInvoiceUi';
import dayjs from 'dayjs';
import { buildKuaicaiwuPullCreateMenuItems } from '../../../constants/financeDocumentActionRegistry';
import {
  salesInvoiceService,
  type SalesInvoice,
  type SalesInvoiceListParams,
} from '../../../services/finance/sales-invoice';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { formatDateTime } from '../../../../../utils/format';
import {
  resolveDocumentStackedPartyPrimary,
  renderDocumentAmountDisplay,
} from '../../../utils/documentFieldDisplay';
import {
  FINANCE_INVOICE_PINNED_REVIEW_FIELD,
  financeDocCodePartnerSearchColumns,
  financeDocCreatedUpdatedColumns,
  financeInvoiceNumberSearchColumn,
  resolveSalesInvoiceListParams,
} from '../../../utils/financeListCore';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { renderFinanceTypeMarker } from '../../../utils/financeListPresentation';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { FinanceInvoiceSettlementModeAlert } from '../shared/FinanceInvoiceSettlementModeAlert';
import { makeFinanceCustomerSelectRequest } from '../shared/financePartnerReferenceSearch';

const P = 'app.kuaicaiwu.salesInvoice';
const LIST_BASE = '/apps/kuaicaiwu/finance-management/sales-invoices';
const SALES_INVOICE_RESOURCE = 'kuaicaiwu:sales-invoice';

function resolveApiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { detail?: unknown } }; message?: string };
  return (
    formatApiErrorDetail(err?.response?.data?.detail)
    || err?.message
    || fallback
  );
}

const LazySalesInvoicePullSuite = lazy(() =>
  import('./SalesInvoicePullSuite').then((m) => ({ default: m.SalesInvoicePullSuite })),
);

const SalesInvoicesPage: React.FC = () => {
  const actionRef = useRef<ActionType>();
  const pullHandleRef = useRef<SalesInvoicePullHandle>(null);
  const [pullSuiteMounted, setPullSuiteMounted] = useState(false);
  const ensurePullSuite = useCallback(() => {
    if (!pullSuiteMounted) setPullSuiteMounted(true);
  }, [pullSuiteMounted]);
  const openPull = useCallback((method: keyof SalesInvoicePullHandle, seed?: Record<string, unknown>) => {
    ensurePullSuite();
    queueMicrotask(() => {
      const handle = pullHandleRef.current;
      if (!handle) return;
      if (method === 'openCreate') handle.openCreate(seed);
      else handle[method]();
    });
  }, [ensurePullSuite]);
  const lastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const [tableRows, setTableRows] = useState<SalesInvoice[]>([]);
  const [editVisible, setEditVisible] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SalesInvoice | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const { message: messageApi } = App.useApp();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const reviewStatusEnum = useMemo(
    () => ({
      草稿: { text: t('app.kuaicaiwu.financeLifecycle.voucherDraft') },
      SUBMITTED: { text: t('common.submitted') },
      ...buildReviewStatusEnum(t),
      已作废: { text: t('app.kuaicaiwu.financeLifecycle.voided') },
      已红冲: { text: t('app.kuaicaiwu.financeLifecycle.redFlushed') },
    }),
    [t],
  );

  const locationState = (location.state ?? null) as SalesInvoiceInboundNavState | null;
  const inboundNavStateRef = useRef<SalesInvoiceInboundNavState | null>(
    locationState?.pushPartnerStatementId
    || locationState?.openSalesInvoicePullFromPartnerStatement
    || locationState?.pullReceivableId
      ? {
          pushPartnerStatementId: locationState.pushPartnerStatementId,
          pullReceivableId: locationState.pullReceivableId,
          openSalesInvoicePullFromPartnerStatement:
            locationState.openSalesInvoicePullFromPartnerStatement,
        }
      : null,
  );
  if (!pullSuiteMounted && inboundNavStateRef.current) {
    setPullSuiteMounted(true);
  }

  const salesInvoicePerms = useResourcePermissions(SALES_INVOICE_RESOURCE);
  const salesInvoiceAuditEnabled = useAuditRequired('sales_invoice', false);
  const handleSalesInvoiceAuditBatchSuccess = () => {
    setSelectedRowKeys([]);
    actionRef.current?.reload();
  };
  const {
    runAction: runSalesInvoiceAuditBatch,
    auditModal: salesInvoiceAuditModal,
  } = useAuditBatchRunner<SalesInvoice>({
    permGates: salesInvoicePerms,
    handlers: {
      approve: (id) => salesInvoiceService.approveSalesInvoice(id),
      revoke: (id) => salesInvoiceService.revokeSalesInvoice(id),
      withdraw: (id) => salesInvoiceService.withdrawSalesInvoice(id),
    },
    onBatchComplete: handleSalesInvoiceAuditBatchSuccess,
    auditEntity: {
      entityType: 'sales_invoice',
      entityName: t(`${P}.entityName`),
    },
  });
  const searchCustomers = useMemo(
    () => makeFinanceCustomerSelectRequest(SALES_INVOICE_RESOURCE),
    [],
  );

  const handleBatchDelete = async (keys: React.Key[]) => {
    try {
      for (const id of keys) {
        await apiRequest(`/apps/kuaizhizao/sales-invoices/${id}`, { method: 'DELETE' });
      }
      messageApi.success(t(`${P}.batchDeleteSuccess`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: unknown) {
      messageApi.error(resolveApiErrorMessage(error, t('common.batchDeleteFailed')));
    }
  };

  const salesInvoiceToolbarAuditMenus = useMemo(() => {
    const selected = tableRows.filter((row) => selectedRowKeys.includes(row.id));
    const reviewOf = (row: SalesInvoice) => salesInvoiceReviewRaw(row);
    const allowed = (row: SalesInvoice, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      records: SalesInvoice[],
      capabilityKey: string,
      permAllowed: boolean,
      onRun: (id: number) => Promise<unknown>,
      notAllowedMessage?: string,
    ) =>
      runCapabilityBatchLoop({
        keys: records.map((row) => Number(row.id)),
        records,
        capabilityKey,
        permAllowed,
        notAllowedMessage,
        onRun,
        onSuccess: () => {
          setSelectedRowKeys([]);
          actionRef.current?.reload();
        },
        message: messageApi,
        t,
      });
    const submitRows = selected.filter((row) => allowed(row, 'submit'));
    const canSubmit = Boolean(salesInvoicePerms.canAction?.('submit'));
    const submitDisabled = !selected.some((row) => allowed(row, 'submit'));
    const onBatchSuccess = () => {
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    };
    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: () =>
            run(submitRows, 'submit', canSubmit, (id) => salesInvoiceService.commitSalesInvoice(id)),
        },
        {
          key: 'withdraw-submit',
          label: t(`${P}.toolbar.withdrawSubmit`),
          disabled: !selected.some((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit')),
          onClick: () =>
            run(
              selected.filter((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit')),
              'withdraw_submit',
              canSubmit,
              (id) => salesInvoiceService.withdrawSalesInvoice(id),
            ),
        },
        {
          key: 'submit-review',
          label: t(`${P}.toolbar.submitReview`),
          disabled: !selected.some((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'submit_review')),
          onClick: () =>
            run(
              selected.filter((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'submit_review')),
              'submit_review',
              canSubmit,
              (id) => salesInvoiceService.submitSalesInvoiceForReview(id),
              t(`${P}.toolbar.submitReviewNotAllowed`),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        commit: (id) => salesInvoiceService.commitSalesInvoice(id),
        submitReview: (id) => salesInvoiceService.submitSalesInvoiceForReview(id),
        onSuccess: onBatchSuccess,
      },
    );
    const approveRows = selected.filter(
      (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'approve'),
    );
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('components.uniAction.audit'),
        disabled: !selected.some(
          (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'approve'),
        ),
        onClick: () =>
          void runSalesInvoiceAuditBatch(
            'approve',
            approveRows.map((row) => Number(row.id)),
            approveRows,
            salesInvoiceAuditEnabled,
          ),
      },
      {
        key: 'withdraw-review',
        label: t(`${P}.toolbar.withdrawReview`),
        disabled: !selected.some(
          (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'withdraw_submit'),
        ),
        onClick: () =>
          run(
            selected.filter(
              (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'withdraw_submit'),
            ),
            'withdraw_submit',
            Boolean(salesInvoicePerms.canAction?.('submit')),
            (id) => salesInvoiceService.withdrawSalesInvoice(id),
          ),
      },
      {
        key: 'revoke',
        label: t(`${P}.toolbar.revoke`),
        disabled: !selected.some((row) => allowed(row, 'revoke_approval')),
        onClick: () =>
          run(
            selected.filter((row) => allowed(row, 'revoke_approval')),
            'revoke_approval',
            Boolean(salesInvoicePerms.canAction?.('revoke')),
            (id) => salesInvoiceService.revokeSalesInvoice(id),
          ),
      },
    ];
    return { submitItems, auditItems };
  }, [
    tableRows,
    selectedRowKeys,
    salesInvoicePerms,
    salesInvoiceAuditEnabled,
    runSalesInvoiceAuditBatch,
    messageApi,
    t,
  ]);

  const salesInvoiceToolbarBatchMenuItems: UniBatchMenuItem[] = [
    ...salesInvoiceToolbarAuditMenus.submitItems,
    { key: 'sales-invoice-batch-div', label: '—', disabled: true, onClick: () => {} },
    ...salesInvoiceToolbarAuditMenus.auditItems,
  ];

  const openEditModal = (record: SalesInvoice) => {
    setEditingRecord(record);
    setEditVisible(true);
  };

  const handleEditSubmit = async (values: { invoice_number?: string; invoice_date?: unknown; attachments?: unknown }) => {
    if (!editingRecord) return false;
    setEditSubmitting(true);
    try {
      await apiRequest(`/apps/kuaizhizao/sales-invoices/${editingRecord.id}`, {
        method: 'PUT',
        data: {
          invoice_number: String(values.invoice_number ?? '').trim(),
          invoice_date: formatDateTime(
            values.invoice_date || editingRecord.invoice_date || dayjs(),
            'YYYY-MM-DD',
          ),
          attachments: normalizeDocumentAttachments(values.attachments),
        },
      });
      messageApi.success(t(`${P}.editNumberSuccess`));
      setEditVisible(false);
      setEditingRecord(null);
      actionRef.current?.reload();
      return true;
    } catch (e: unknown) {
      messageApi.error(resolveApiErrorMessage(e, t('common.saveFailed')));
      return false;
    } finally {
      setEditSubmitting(false);
    }
  };

  const columns: ProColumns<SalesInvoice>[] = useMemo(
    () => [
      ...financeDocCodePartnerSearchColumns({
        docCodeLabel: t(`${P}.col.internalCode`),
        docCodeField: 'invoice_code',
        partnerLabel: t('app.kuaicaiwu.common.customer'),
        partnerIdField: 'customer_id',
        partnerNameField: 'customer_name',
        partnerRequest: searchCustomers,
      }),
      financeInvoiceNumberSearchColumn(t('app.kuaicaiwu.invoice.col.invoiceNumber')),
      {
        title: t(`${P}.col.internalCode`),
        key: 'finance_doc_partner_stacked',
        dataIndex: 'invoice_code',
        width: 240,
        minWidth: 240,
        uniTableKeepWidth: true,
        uniTablePrimaryFlex: false,
        resizable: false,
        fixed: 'left',
        hideInSearch: true,
        sorter: true,
        ellipsis: false,
        render: (_, r) => {
          const party = resolveDocumentStackedPartyPrimary(SALES_INVOICE_RESOURCE, r);
          return (
            <UniTableStackedPrimaryCell
              primary={party?.primary ?? String(r.customer_name ?? '')}
              primaryContent={party?.primaryContent}
              secondary={String(r.invoice_code ?? displaySalesInvoiceListCode(r))}
              onSecondaryClick={() => navigate(`${LIST_BASE}/${r.id}`)}
            />
          );
        },
      },
      {
        title: t('app.kuaicaiwu.common.customer'),
        dataIndex: 'customer_name',
        hideInTable: true,
      },
      {
        title: t('app.kuaicaiwu.invoice.col.invoiceNumber'),
        dataIndex: 'invoice_number',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
      },
      {
        title: t(`${P}.col.invoiceType`),
        dataIndex: 'invoice_type',
        width: 140,
        minWidth: 140,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, r) => renderFinanceTypeMarker(formatChineseInvoiceType(r.invoice_type, t)),
      },
      {
        title: t(`${P}.col.partnerTaxNo`),
        dataIndex: 'partner_tax_no',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        ellipsis: true,
        render: (_, r) => r.partner_tax_no || '—',
      },
      {
        title: t('app.kuaicaiwu.common.invoiceDate'),
        key: 'finance_invoice_date',
        dataIndex: 'invoice_date',
        valueType: 'date',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
      },
      {
        title: t('app.kuaicaiwu.common.invoiceDate'),
        dataIndex: 'invoice_date_range',
        valueType: 'dateRange',
        hideInTable: true,
        order: 20,
        formItemProps: formDateRangeFormItemProps,
      },
      {
        title: t(`${P}.col.taxRate`),
        dataIndex: 'tax_rate',
        width: 88,
        minWidth: 88,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, r) => `${r.tax_rate}%`,
      },
      {
        title: t(`${P}.col.exclTax`),
        dataIndex: 'invoice_amount',
        align: 'right',
        width: 130,
        minWidth: 130,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, r) =>
          renderDocumentAmountDisplay(r.invoice_amount, SALES_INVOICE_RESOURCE, 'invoice_amount'),
      },
      {
        title: t(`${P}.col.taxAmount`),
        dataIndex: 'tax_amount',
        align: 'right',
        width: 110,
        minWidth: 110,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, r) =>
          renderDocumentAmountDisplay(r.tax_amount, SALES_INVOICE_RESOURCE, 'tax_amount'),
      },
      {
        title: t('app.kuaicaiwu.invoice.col.totalAmount'),
        dataIndex: 'total_amount',
        align: 'right',
        width: 130,
        minWidth: 130,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, record) => (
          <span style={{ fontWeight: 'bold', color: '#1677ff' }}>
            {renderDocumentAmountDisplay(record.total_amount, SALES_INVOICE_RESOURCE, 'total_amount')}
          </span>
        ),
      },
      {
        title: t(`${P}.col.linkedReceivable`),
        key: 'finance_linked_receivable',
        dataIndex: 'receivable_code',
        width: 140,
        minWidth: 140,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) =>
          r.receivable_id != null && r.receivable_id !== undefined ? (
            <Typography.Link onClick={() => navigate(`/apps/kuaicaiwu/finance-management/receivables/${r.receivable_id}`)}>
              {r.receivable_code || `#${r.receivable_id}`}
            </Typography.Link>
          ) : (
            '—'
          ),
      },
      {
        title: t('common.remark'),
        dataIndex: 'notes',
        minWidth: 160,
        uniTableRemainderFlex: true,
        uniTablePrimaryFlex: true,
        resizable: false,
        hideInSearch: true,
        ellipsis: true,
        render: (_, r) => r.notes || '—',
      },
      {
        title: t('common.status'),
        dataIndex: 'status',
        hideInTable: true,
        order: 21,
      },
      {
        title: t('app.kuaicaiwu.common.reviewStatus'),
        dataIndex: 'review_status',
        hideInTable: true,
        order: 22,
        valueEnum: reviewStatusEnum,
      },
      ...financeDocCreatedUpdatedColumns<SalesInvoice>(t),
      {
        title: t('app.kuaicaiwu.common.lifecycle'),
        key: 'lifecycle',
        dataIndex: 'lifecycle_stage',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => {
          const lc = getChineseInvoiceLifecycle(record as unknown as Record<string, unknown>, t);
          return (
            <UniLifecycle
              percent={lc.percent}
              stageName={lc.stageName}
              status={lc.status}
              subStages={lc.subStages}
              showLabel
              size="small"
              showCircleTooltip={false}
            />
          );
        },
      },
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => {
          const acts: React.ReactNode[] = [];
          if (canFillSalesInvoiceNumber(record) && salesInvoicePerms.canUpdate) {
            acts.push(
              <Button key="edit" {...rowActionFillInvoiceNumber('update')} onClick={() => openEditModal(record)} />,
            );
          }
          acts.push(
            <Button
              key="det"
              {...rowActionKind('read')}
              onClick={() => navigate(`${LIST_BASE}/${record.id}`)}
            />,
          );
          return acts;
        },
      },
    ],
    [t, navigate, reviewStatusEnum, searchCustomers, salesInvoicePerms],
  );

  const listColumns = useMemo(
    () => alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK),
    [columns],
  );

  const listRequest = useCallback(
    async (params: Record<string, any>, sort: Record<string, any> | undefined, _filter: unknown, searchFormValues: Record<string, unknown>) => {
      const listParams = resolveSalesInvoiceListParams(searchFormValues, sort);
      lastListParamsRef.current = listParams;
      const apiParams: SalesInvoiceListParams = {
        skip: ((params.current || 1) - 1) * (params.pageSize || 20),
        limit: params.pageSize || 20,
        settlement_mode: 'summary',
        ...listParams,
      };
      try {
        const res = await salesInvoiceService.list(apiParams);
        return {
          data: res?.items || [],
          total: res?.total || 0,
          success: true,
        };
      } catch (error: unknown) {
        messageApi.error(resolveApiErrorMessage(error, t('app.kuaicaiwu.common.loadListFailed')));
        return { data: [], total: 0, success: false };
      }
    },
    [messageApi, t],
  );

  return (
    <>
    <FinanceInvoiceSettlementModeAlert pageMode="summary" kind="sales">
    <ListPageTemplate>
      <UniTable<SalesInvoice>
        headerTitle={t(`${P}.pageTitle`)}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.salesInvoice)}
        actionRef={actionRef}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        onTableDataChange={setTableRows}
        rowKey="id"
        columnPersistenceId="apps.kuaicaiwu.pages.finance-management.sales-invoices.list-v10-summary-only"
        showAdvancedSearch
        showCreateButton={false}
        createButtonText={t(`${P}.createTitle`)}
        showDeleteButton
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        toolBarActions={[
          <UniBatchMenuButton
            key="sales-invoice-submit"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('common.submit')}
            menuItems={salesInvoiceToolbarAuditMenus.submitItems}
          />,
          <UniBatchMenuButton
            key="sales-invoice-audit"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('components.uniAction.audit')}
            menuItems={salesInvoiceToolbarAuditMenus.auditItems}
          />,
        ]}
        deleteConfirmTitle={t('app.kuaicaiwu.common.confirmBatchDelete')}
        deleteConfirmDescription={(count) => t(`${P}.batchDeleteConfirm`, { count })}
        toolBarActionsAfterBatch={[
          <UniBatchMenuButton
            key="sales-invoice-batch-actions"
            selectedRowKeys={selectedRowKeys}
            menuItems={salesInvoiceToolbarBatchMenuItems}
            buttonText={t('components.uniBatch.batchActions')}
            appendAuditDetail={false}
          />,
        ]}
        toolBarRender={() => [
          <UniPullCreateToolbar
            key="create-sales-invoice-with-pull"
            compactKey="create-sales-invoice-with-pull"
            createIcon={<PlusOutlined />}
            createLabel={t(`${P}.createTitle`)}
            onCreate={() => openPull('openCreate')}
            menuItems={[
              ...buildKuaicaiwuPullCreateMenuItems([
                {
                  key: 'pull-from-sales-order',
                  actionKey: 'sales_invoice.pull_from_sales_order',
                  onClick: () => openPull('openFromSalesOrder'),
                },
                {
                  key: 'pull-from-sales-delivery',
                  actionKey: 'sales_invoice.pull_from_sales_delivery',
                  onClick: () => openPull('openFromSalesDelivery'),
                },
                {
                  key: 'pull-from-receivable',
                  actionKey: 'sales_invoice.pull_from_receivable',
                  onClick: () => openPull('openFromReceivable'),
                },
                {
                  key: 'pull-from-statement',
                  actionKey: 'sales_invoice.pull_from_partner_statement',
                  onClick: () => openPull('openFromPartnerStatement'),
                },
              ]),
              { key: 'copy-divider', type: 'divider' },
              {
                key: 'copy-selected',
                label: t(`${P}.copySelectedCreate`),
                disabled: selectedRowKeys.length !== 1,
                onClick: () => {
                  const row = tableRows.find((item) => selectedRowKeys.includes(item.id));
                  if (!row) return;
                  openPull('openCreate', {
                    customer_id: row.customer_id,
                    invoice_type: row.invoice_type,
                    tax_rate: row.tax_rate,
                    invoice_amount: row.invoice_amount,
                    invoice_date: dayjs(),
                    notes: row.notes,
                    partner_tax_no: row.partner_tax_no,
                    partner_bank_info: row.partner_bank_info,
                    partner_address_phone: row.partner_address_phone,
                  });
                },
              },
            ]}
          />,
        ]}
        request={listRequest}
        skipFuzzyPinyinClientFilter
        pinnedTabsField={FINANCE_INVOICE_PINNED_REVIEW_FIELD}
        columns={listColumns}
      />

      <ModalForm
        title={
          editingRecord?.invoice_code
            ? t(`${P}.editNumberTitleWithCode`, { code: displaySalesInvoiceListCode(editingRecord) })
            : t(`${P}.editNumberTitle`)
        }
        open={editVisible}
        onOpenChange={(open) => {
          if (editSubmitting) return;
          setEditVisible(open);
          if (!open) setEditingRecord(null);
        }}
        onFinish={handleEditSubmit}
        width={480}
        modalProps={{ destroyOnHidden: true }}
        submitter={{ submitButtonProps: { loading: editSubmitting } }}
        initialValues={{
          invoice_number: faceInvoiceNumberForEdit(editingRecord?.invoice_number),
          invoice_date: editingRecord?.invoice_date ? dayjs(editingRecord.invoice_date) : dayjs(),
          attachments: mapAttachmentsToUploadList((editingRecord as { attachments?: unknown })?.attachments),
        }}
      >
        <ProFormText
          name="invoice_number"
          label={t('app.kuaicaiwu.invoice.col.invoiceNumber')}
          rules={[{ required: true, message: t(`${P}.form.invoiceNumberRequired`) }]}
          placeholder={t(`${P}.form.invoiceNumberRequired`)}
        />
        <ProFormDatePicker
          name="invoice_date"
          label={t('app.kuaicaiwu.common.invoiceDate')}
          tooltip={t('app.kuaicaiwu.common.invoiceDateTip')}
          rules={[{ required: true, message: t(`${P}.form.selectInvoiceDate`) }]}
          fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
        />
        <DocumentAttachmentsField category="sales_invoice_attachments" />
      </ModalForm>
    </ListPageTemplate>
    </FinanceInvoiceSettlementModeAlert>
    {pullSuiteMounted ? (
      <Suspense fallback={null}>
        <LazySalesInvoicePullSuite
          ref={pullHandleRef}
          listActionRef={actionRef}
          inboundNavState={inboundNavStateRef.current}
        />
      </Suspense>
    ) : null}
    {salesInvoiceAuditModal}
    </>
  );
};

export default SalesInvoicesPage;
