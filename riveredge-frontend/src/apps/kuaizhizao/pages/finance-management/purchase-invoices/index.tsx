/**
 * 采购发票（汇总）列表页。取单套件懒加载，避免 4 套 UniPullQuery 与预览表单拖垮 UniTable。
 */
import React, { useRef, useState, useMemo, useCallback, lazy, Suspense } from 'react';
import type {
  PurchaseInvoiceInboundNavState,
  PurchaseInvoicePullHandle,
} from './PurchaseInvoicePullSuite';
import { rowActionKind, rowActionFillInvoiceNumber } from '../../../../../components/uni-action';
import { ActionType, ProColumns, ModalForm, ProFormDatePicker, ProFormText } from '@ant-design/pro-components';
import { App, Button } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { formatApiErrorDetail } from '../../../../../services/api';
import { purchaseInvoiceService } from '../../../services/finance/purchase-invoice';
import { PurchaseInvoice } from '../../../types/finance/purchase-invoice';
import { useNavigate, useLocation } from 'react-router-dom';
import { UniTable } from '../../../../../components/uni-table';
import {
  UniBatchMenuButton,
  type UniBatchMenuItem,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
} from '../../../../../components/uni-batch';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
import { ListPageTemplate } from '../../../../../components/layout-templates';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import { makeFinanceSupplierSelectRequest } from '../shared/financePartnerReferenceSearch';
import { getChineseInvoiceLifecycle } from '../../../utils/financeLifecycle';
import {
  canFillPurchaseInvoiceNumber,
  faceInvoiceNumberForEdit,
  purchaseInvoiceReviewRaw,
} from '../../../utils/purchaseInvoiceUi';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import { FinanceInvoiceSettlementModeAlert } from '../shared/FinanceInvoiceSettlementModeAlert';
import dayjs from 'dayjs';
import { buildKuaicaiwuPullCreateMenuItems } from '../../../constants/financeDocumentActionRegistry';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { buildReviewStatusEnum } from '../../../utils/financeSharedOptions';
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
  resolvePurchaseInvoiceListParams,
} from '../../../utils/financeListCore';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import type { PurchaseInvoiceListParams } from '../../../types/finance/purchase-invoice';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';

const P = 'app.kuaicaiwu.purchaseInvoice';
const LIST_BASE = '/apps/kuaicaiwu/finance-management/purchase-invoices';
const PURCHASE_INVOICE_RESOURCE = 'kuaicaiwu:purchase-invoice';

function resolveApiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { detail?: unknown } }; message?: string };
  return (
    formatApiErrorDetail(err?.response?.data?.detail)
    || err?.message
    || fallback
  );
}

const LazyPurchaseInvoicePullSuite = lazy(() =>
  import('./PurchaseInvoicePullSuite').then((m) => ({ default: m.PurchaseInvoicePullSuite })),
);

const PurchaseInvoiceList: React.FC = () => {
  const actionRef = useRef<ActionType>();
  const pullHandleRef = useRef<PurchaseInvoicePullHandle>(null);
  const [pullSuiteMounted, setPullSuiteMounted] = useState(false);
  const ensurePullSuite = useCallback(() => {
    if (!pullSuiteMounted) setPullSuiteMounted(true);
  }, [pullSuiteMounted]);
  const lastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const [editVisible, setEditVisible] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PurchaseInvoice | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [tableRows, setTableRows] = useState<PurchaseInvoice[]>([]);
  const { message: messageApi } = App.useApp();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const reviewStatusEnum = useMemo(() => buildReviewStatusEnum(t), [t]);

  const locationState = (location.state ?? null) as PurchaseInvoiceInboundNavState | null;
  const inboundNavStateRef = useRef<PurchaseInvoiceInboundNavState | null>(
    locationState?.openPurchaseInvoicePullFromPartnerStatement
    || locationState?.pushPartnerStatementId
    || locationState?.pullPayableId
      ? {
          pushPartnerStatementId: locationState.pushPartnerStatementId,
          pullPayableId: locationState.pullPayableId,
          openPurchaseInvoicePullFromPartnerStatement:
            locationState.openPurchaseInvoicePullFromPartnerStatement,
        }
      : null,
  );
  if (!pullSuiteMounted && inboundNavStateRef.current) {
    setPullSuiteMounted(true);
  }

  const purchaseInvoiceAuditEnabled = useAuditRequired('purchase_invoice', false);
  const purchaseInvoiceAuditColumn = useMemo(
    () => createListAuditPhaseColumn<PurchaseInvoice>({ t, auditEnabled: purchaseInvoiceAuditEnabled }),
    [t, purchaseInvoiceAuditEnabled],
  );
  const purchaseInvoicePerms = useResourcePermissions(PURCHASE_INVOICE_RESOURCE);
  const searchSuppliers = useMemo(
    () => makeFinanceSupplierSelectRequest(PURCHASE_INVOICE_RESOURCE),
    [],
  );

  const selectedRecordsForBatch = useMemo(
    () => tableRows.filter((row) => row.id != null && selectedRowKeys.includes(row.id)),
    [tableRows, selectedRowKeys],
  );
  const handlePurchaseInvoiceAuditBatchSuccess = () => {
    setSelectedRowKeys([]);
    actionRef.current?.reload();
  };
  const {
    runAction: runPurchaseInvoiceAuditBatch,
    auditModal: purchaseInvoiceAuditModal,
  } = useAuditBatchRunner<PurchaseInvoice>({
    permGates: purchaseInvoicePerms,
    handlers: {
      approve: (id) => purchaseInvoiceService.approvePurchaseInvoice(id),
      revoke: (id) => purchaseInvoiceService.revokePurchaseInvoice(id),
      withdraw: (id) => purchaseInvoiceService.withdrawPurchaseInvoice(id),
    },
    onBatchComplete: handlePurchaseInvoiceAuditBatchSuccess,
    auditEntity: {
      entityType: 'purchase_invoice',
      entityName: t(`${P}.entityName`),
    },
  });
  const purchaseInvoiceToolbarAuditMenus = useMemo(() => {
    const reviewOf = (row: PurchaseInvoice) => purchaseInvoiceReviewRaw(row);
    const allowed = (row: PurchaseInvoice, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      records: PurchaseInvoice[],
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
        onSuccess: handlePurchaseInvoiceAuditBatchSuccess,
        message: messageApi,
        t,
      });
    const submitRows = selectedRecordsForBatch.filter((row) => allowed(row, 'submit'));
    const committedRows = selectedRecordsForBatch.filter(
      (row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit'),
    );
    const pendingRows = selectedRecordsForBatch.filter((row) => {
      const review = reviewOf(row);
      return review !== 'SUBMITTED' && isPendingReviewStatus(review) && allowed(row, 'withdraw_submit');
    });
    const reviewRows = selectedRecordsForBatch.filter((row) => allowed(row, 'submit_review'));
    const approveRows = selectedRecordsForBatch.filter(
      (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'approve'),
    );
    const revokeRows = selectedRecordsForBatch.filter((row) => allowed(row, 'revoke_approval'));
    const canSubmit = purchaseInvoicePerms.canAction?.('submit') ?? false;
    const canApprove =
      (purchaseInvoicePerms.canAction?.('approve') ?? false)
      || (purchaseInvoicePerms.canAction?.('audit') ?? false);
    const canRevoke = purchaseInvoicePerms.canAction?.('revoke') ?? false;
    const hasSelection = selectedRecordsForBatch.length > 0;
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);
    const submitItems: UniBatchMenuItem[] = [
      {
        key: 'submit',
        label: t('common.submit'),
        disabled: submitDisabled,
        onClick: () =>
          run(submitRows, 'submit', canSubmit, (id) => purchaseInvoiceService.commitPurchaseInvoice(id)),
      },
      {
        key: 'withdraw-submit',
        label: t(`${P}.toolbar.withdrawSubmit`),
        disabled: hasSelection && committedRows.length === 0,
        onClick: () =>
          run(
            committedRows,
            'withdraw_submit',
            canSubmit,
            (id) => purchaseInvoiceService.withdrawPurchaseInvoice(id),
          ),
      },
      {
        key: 'submit-review',
        label: t(`${P}.toolbar.submitReview`),
        disabled: hasSelection && !(canSubmit && reviewRows.length > 0),
        onClick: () =>
          run(
            reviewRows,
            'submit_review',
            canSubmit,
            (id) => purchaseInvoiceService.submitPurchaseInvoiceForReview(id),
            t(`${P}.toolbar.submitReviewNotAllowed`),
          ),
      },
    ];
    const documentCommitAndSubmitReview = {
      disabled: submitDisabled,
      commitRecords: submitRows,
      permAllowed: canSubmit,
      commit: (id: number) => purchaseInvoiceService.commitPurchaseInvoice(id),
      submitReview: (id: number) => purchaseInvoiceService.submitPurchaseInvoiceForReview(id),
      onSuccess: handlePurchaseInvoiceAuditBatchSuccess,
    };
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('components.uniAction.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: () =>
          void runPurchaseInvoiceAuditBatch(
            'approve',
            approveRows.map((row) => Number(row.id)),
            approveRows,
            purchaseInvoiceAuditEnabled,
          ),
      },
      {
        key: 'withdraw-review',
        label: t(`${P}.toolbar.withdrawReview`),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: () =>
          run(
            pendingRows,
            'withdraw_submit',
            canSubmit,
            (id) => purchaseInvoiceService.withdrawPurchaseInvoice(id),
          ),
      },
      {
        key: 'revoke',
        label: t(`${P}.toolbar.revoke`),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: () =>
          run(
            revokeRows,
            'revoke_approval',
            canRevoke,
            (id) => purchaseInvoiceService.revokePurchaseInvoice(id),
          ),
      },
    ];
    return { submitItems, auditItems, documentCommitAndSubmitReview };
  }, [
    messageApi,
    purchaseInvoicePerms,
    purchaseInvoiceAuditEnabled,
    runPurchaseInvoiceAuditBatch,
    selectedRecordsForBatch,
    t,
  ]);

  const purchaseInvoiceToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...purchaseInvoiceToolbarAuditMenus.submitItems,
      { key: 'purchase-detail-invoice-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...purchaseInvoiceToolbarAuditMenus.auditItems,
    ],
    [purchaseInvoiceToolbarAuditMenus.auditItems, purchaseInvoiceToolbarAuditMenus.submitItems],
  );

  const openEditModal = (record: PurchaseInvoice) => {
    setEditingRecord(record);
    setEditVisible(true);
  };

  const handleEditSubmit = async (values: {
    invoice_number?: string;
    invoice_date?: unknown;
    attachments?: unknown;
  }) => {
    if (!editingRecord?.id) return false;
    setEditSubmitting(true);
    try {
      const updateData: {
        invoice_number: string;
        invoice_date?: string;
        attachments: ReturnType<typeof normalizeDocumentAttachments>;
      } = {
        invoice_number: String(values.invoice_number ?? '').trim(),
        attachments: normalizeDocumentAttachments(values.attachments),
      };
      if (!['已审核', '已开票'].includes(String(editingRecord.status ?? '').trim())) {
        updateData.invoice_date = formatDateTime(
          values.invoice_date || editingRecord.invoice_date || dayjs(),
          'YYYY-MM-DD',
        );
      }
      await purchaseInvoiceService.update(Number(editingRecord.id), updateData);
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

  const handleBatchDelete = async (keys: React.Key[]) => {
    try {
      for (const id of keys) {
        await purchaseInvoiceService.delete(Number(id));
      }
      messageApi.success(t(`${P}.batchDeleteSuccess`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: unknown) {
      messageApi.error(resolveApiErrorMessage(error, t('common.batchDeleteFailed')));
    }
  };

  const columns: ProColumns<PurchaseInvoice>[] = useMemo(
    () => [
      ...financeDocCodePartnerSearchColumns({
        docCodeLabel: t(`${P}.col.code`),
        docCodeField: 'invoice_code',
        partnerLabel: t('app.kuaicaiwu.common.supplier'),
        partnerIdField: 'supplier_id',
        partnerNameField: 'supplier_name',
        partnerRequest: searchSuppliers,
      }),
      financeInvoiceNumberSearchColumn(t(`${P}.col.invoiceNumber`)),
      {
        title: t(`${P}.col.code`),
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
        render: (_, entity) => {
          const party = resolveDocumentStackedPartyPrimary(PURCHASE_INVOICE_RESOURCE, entity);
          return (
            <UniTableStackedPrimaryCell
              primary={party?.primary ?? String(entity.supplier_name ?? '')}
              primaryContent={party?.primaryContent}
              secondary={String(entity.invoice_code ?? '')}
              onSecondaryClick={() => navigate(`${LIST_BASE}/${entity.id}`)}
            />
          );
        },
      },
      {
        title: t('app.kuaicaiwu.common.supplier'),
        dataIndex: 'supplier_name',
        hideInTable: true,
      },
      {
        title: t(`${P}.col.purchaseOrder`),
        dataIndex: 'purchase_order_code',
        width: 150,
        minWidth: 150,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
      },
      {
        title: t(`${P}.col.invoiceNumber`),
        dataIndex: 'invoice_number',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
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
          renderDocumentAmountDisplay(r.invoice_amount, PURCHASE_INVOICE_RESOURCE, 'invoice_amount'),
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
          renderDocumentAmountDisplay(r.tax_amount, PURCHASE_INVOICE_RESOURCE, 'tax_amount'),
      },
      {
        title: t(`${P}.col.discountAmount`),
        dataIndex: 'discount_amount',
        align: 'right',
        width: 110,
        minWidth: 110,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, r) =>
          renderDocumentAmountDisplay(r.discount_amount, PURCHASE_INVOICE_RESOURCE, 'discount_amount'),
      },
      {
        title: t(`${P}.form.billingAmount`),
        dataIndex: 'total_amount',
        align: 'right',
        width: 130,
        minWidth: 130,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, r) =>
          renderDocumentAmountDisplay(r.total_amount, PURCHASE_INVOICE_RESOURCE, 'total_amount'),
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
        valueEnum: {
          未审核: { text: t('app.kuaicaiwu.financeLifecycle.voucherDraft') },
          已开票: { text: t('app.kuaicaiwu.receivable.invoiceStatus.issuedFull') },
          已驳回: { text: t('app.kuaicaiwu.financeStatus.review.rejected') },
          已作废: { text: t('app.kuaicaiwu.financeStatus.voucher.cancelled') },
        },
      },
      {
        title: t('app.kuaicaiwu.common.reviewStatus'),
        dataIndex: 'review_status',
        hideInTable: true,
        order: 22,
        valueEnum: reviewStatusEnum,
      },
      ...financeDocCreatedUpdatedColumns<PurchaseInvoice>(t),
      ...(purchaseInvoiceAuditColumn ? [purchaseInvoiceAuditColumn] : []),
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
          if (canFillPurchaseInvoiceNumber(record) && purchaseInvoicePerms.canUpdate) {
            acts.push(
              <Button
                key="edit"
                {...rowActionFillInvoiceNumber('update')}
                onClick={() => openEditModal(record)}
              />,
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
    [
      t,
      navigate,
      searchSuppliers,
      reviewStatusEnum,
      purchaseInvoicePerms.canUpdate,
      purchaseInvoiceAuditColumn,
    ],
  );

  const listColumns = useMemo(
    () => alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK),
    [columns],
  );

  const listRequest = useCallback(
    async (params: Record<string, any>, sort: Record<string, any> | undefined, _filter: unknown, searchFormValues: Record<string, unknown>) => {
      const listParams = resolvePurchaseInvoiceListParams(searchFormValues, sort);
      lastListParamsRef.current = listParams;
      const apiParams: PurchaseInvoiceListParams = {
        skip: ((params.current || 1) - 1) * (params.pageSize || 20),
        limit: params.pageSize || 20,
        settlement_mode: 'summary',
        ...listParams,
      };
      try {
        const res = await purchaseInvoiceService.list(apiParams);
        return {
          data: res.items || [],
          total: res.total || 0,
          success: true,
        };
      } catch (error: any) {
        messageApi.error(error?.message || t('app.kuaicaiwu.common.loadListFailed'));
        return { data: [], total: 0, success: false };
      }
    },
    [messageApi, t],
  );

  const openPull = useCallback((method: keyof PurchaseInvoicePullHandle) => {
    ensurePullSuite();
    queueMicrotask(() => pullHandleRef.current?.[method]?.());
  }, [ensurePullSuite]);

  return (
    <>
    <FinanceInvoiceSettlementModeAlert pageMode="summary" kind="purchase">
    <ListPageTemplate>
      <UniTable<PurchaseInvoice>
        headerTitle={t(`${P}.pageTitle`)}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.purchaseInvoice)}
        actionRef={actionRef}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        onTableDataChange={setTableRows}
        columns={listColumns}
        columnPersistenceId="apps.kuaicaiwu.pages.finance-management.purchase-invoices.list-v9-summary-only"
        showAdvancedSearch
        request={listRequest}
        skipFuzzyPinyinClientFilter
        pinnedTabsField={FINANCE_INVOICE_PINNED_REVIEW_FIELD}
        rowKey="id"
        showCreateButton={false}
        createButtonText={t(`${P}.createButton`)}
        showDeleteButton
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={t('app.kuaicaiwu.common.confirmBatchDelete')}
        deleteConfirmDescription={(count) => t(`${P}.batchDeleteConfirm`, { count })}
        toolBarActions={[
          <UniBatchMenuButton
            key="purchase-invoice-submit"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('common.submit')}
            menuItems={purchaseInvoiceToolbarAuditMenus.submitItems}
            documentCommitAndSubmitReview={
              purchaseInvoiceToolbarAuditMenus.documentCommitAndSubmitReview
            }
          />,
          <UniBatchMenuButton
            key="purchase-invoice-audit"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('components.uniAction.audit')}
            menuItems={purchaseInvoiceToolbarAuditMenus.auditItems}
          />,
        ]}
        toolBarActionsAfterBatch={[
          <UniBatchMenuButton
            key="purchase-detail-invoice-batch-actions"
            selectedRowKeys={selectedRowKeys}
            menuItems={purchaseInvoiceToolbarBatchMenuItems}
            buttonText={t('components.uniBatch.batchActions')}
            appendAuditDetail={false}
          />,
        ]}
        toolBarRender={() => [
          <UniPullCreateToolbar
            key="create-purchase-invoice-with-pull"
            compactKey="create-purchase-invoice-with-pull"
            createIcon={<PlusOutlined />}
            createLabel={t(`${P}.createButton`)}
            onCreate={() => openPull('openCreate')}
            menuItems={buildKuaicaiwuPullCreateMenuItems([
              {
                key: 'pull-from-po',
                actionKey: 'purchase_invoice.pull_from_purchase_order',
                onClick: () => openPull('openFromPurchaseOrder'),
              },
              {
                key: 'pull-from-pr',
                actionKey: 'purchase_invoice.pull_from_purchase_receipt',
                onClick: () => openPull('openFromPurchaseReceipt'),
              },
              {
                key: 'pull-from-payable',
                actionKey: 'purchase_invoice.pull_from_payable',
                onClick: () => openPull('openFromPayable'),
              },
              {
                key: 'pull-from-statement',
                actionKey: 'purchase_invoice.pull_from_partner_statement',
                onClick: () => openPull('openFromPartnerStatement'),
              },
            ])}
          />,
        ]}
      />

      <ModalForm
        title={
          editingRecord?.invoice_code
            ? t(`${P}.editNumberTitleWithCode`, { code: editingRecord.invoice_code })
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
          label={t(`${P}.col.invoiceNumber`)}
          rules={[{ required: true, message: t(`${P}.form.invoiceNumberRequired`) }]}
          placeholder={t(`${P}.form.invoiceNumberPlaceholder`)}
        />
        <ProFormDatePicker
          name="invoice_date"
          label={t('app.kuaicaiwu.common.invoiceDate')}
          tooltip={t('app.kuaicaiwu.common.invoiceDateTip')}
          rules={[{ required: true, message: t(`${P}.form.invoiceDateRequired`) }]}
          fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
        />
        <DocumentAttachmentsField category="purchase_invoice_attachments" />
      </ModalForm>
    </ListPageTemplate>
    </FinanceInvoiceSettlementModeAlert>
    {pullSuiteMounted ? (
      <Suspense fallback={null}>
        <LazyPurchaseInvoicePullSuite
          ref={pullHandleRef}
          listActionRef={actionRef}
          inboundNavState={inboundNavStateRef.current}
        />
      </Suspense>
    ) : null}
    {purchaseInvoiceAuditModal}
  </>
  );
};

export default PurchaseInvoiceList;
