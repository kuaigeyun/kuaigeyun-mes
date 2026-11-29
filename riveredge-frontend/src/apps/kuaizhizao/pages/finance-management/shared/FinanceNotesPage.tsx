import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import {
  ProForm,
  ProFormDatePicker,
  ProFormDependency,
  ProFormDigit,
  ProFormMoney,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, App, Button, Descriptions, Modal, Popconfirm } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { useSearchParams } from 'react-router-dom';
import {
  UniBatchMenuButton,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import {
  DetailDrawerTemplate,
  DRAWER_CONFIG,
  FormModalTemplate,
  ListPageTemplate,
  MODAL_CONFIG,
  detailDrawerDescriptionItems,
} from '../../../../../components/layout-templates';
import { UniTable } from '../../../../../components/uni-table';
import {
  UniTableStackedPrimaryCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { renderDocumentStatusTag } from '../../../../../utils/documentLifecycleStatusTag';
import { apiRequest } from '../../../../../services/api';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { formatCurrencyAmount } from '../../../../../utils/format';
import { formDateFormItemProps, formDateRangeFormItemProps, toApiDateString } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import {
  financeNoteService,
  type FinanceNote,
  type FinanceNoteDirection,
} from '../../../services/finance/note';
import {
  formatNoteBillType,
  formatNoteStatus,
  getNoteBillTypeSelectOptions,
  getNoteStatusSelectOptions,
} from '../../../utils/financeUiLabels';
import { renderFinanceTypeMarker } from '../../../utils/financeListPresentation';
import {
  FINANCE_DOC_PINNED_STATUS_FIELD,
  FINANCE_INVOICE_PINNED_REVIEW_FIELD,
  financeDocCreatedUpdatedColumns,
} from '../../../utils/financeListCore';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  rowActionKind,
  rowActionNoteCollect,
  rowActionNoteDiscount,
  rowActionNoteEndorse,
  rowActionNoteHonor,
} from '../../../../../components/uni-action';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  extractProTableSort,
  pickListSearchKeywordOrFields,
  pickSearchString,
} from '../../../../../utils/tableQueryKey';
import { parseSalesReportDateRange } from '../../../services/reports';

type Props = {
  direction: FinanceNoteDirection;
  resource: string;
  columnPersistenceId: string;
};

const NS = 'app.kuaicaiwu.notes';

const EDITABLE_NOTE_REVIEW = new Set(['', '草稿', 'draft', '驳回', 'rejected', '已驳回']);
const APPROVED_NOTE_REVIEW = new Set(['approved', '已审核', '审核通过', '已通过', '通过']);

function noteReviewRaw(row: FinanceNote): string {
  return String(row.review_status || '').trim();
}

function noteReviewEditable(row: FinanceNote): boolean {
  return EDITABLE_NOTE_REVIEW.has(noteReviewRaw(row));
}

function noteReviewApproved(row: FinanceNote): boolean {
  return APPROVED_NOTE_REVIEW.has(noteReviewRaw(row));
}

function serializeNoteFormPayload(values: Record<string, unknown>) {
  const issueDate = toApiDateString(values.issue_date);
  const dueDate = toApiDateString(values.due_date);
  return {
    ...values,
    ...(issueDate ? { issue_date: issueDate } : {}),
    ...(dueDate ? { due_date: dueDate } : {}),
  };
}

function serializeNoteActionPayload(values: Record<string, unknown>) {
  const discountDate = toApiDateString(values.discount_date);
  const settleDate = toApiDateString(values.settle_date);
  return {
    ...values,
    ...(discountDate ? { discount_date: discountDate } : {}),
    ...(settleDate ? { settle_date: settleDate } : {}),
  };
}

const FinanceNotesPage: React.FC<Props> = ({ direction, resource, columnPersistenceId }) => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const [searchParams] = useSearchParams();
  const actionRef = useRef<ActionType>();
  const tableRowsRef = useRef<FinanceNote[]>([]);
  const perms = useResourcePermissions(resource);
  const expiringDays = searchParams.get('expiring_within_days');
  const urlKeyword = searchParams.get('keyword') ?? undefined;
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceNote | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<FinanceNote | null>(null);
  const [actionModal, setActionModal] = useState<{ note: FinanceNote; action: string } | null>(null);
  const [partnerOptions, setPartnerOptions] = useState<{ label: string; value: number }[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const openCreate = useCallback(() => {
    setEditing(null);
    setModalOpen(true);
  }, []);
  useNewShortcut(perms.canCreate ? openCreate : undefined);

  const isReceivable = direction === 'receivable';
  const partnerLabel = isReceivable
    ? t('app.kuaicaiwu.common.customer')
    : t('app.kuaicaiwu.common.supplier');
  const notesEntityType = isReceivable ? 'notes_receivable' : 'notes_payable';
  const notesEntityName = isReceivable
    ? t(`${NS}.titleReceivable`)
    : t(`${NS}.titlePayable`);
  const notesAuditEnabled = useAuditRequired(notesEntityType, false);
  const {
    runAction: runNotesAuditBatch,
    auditModal: notesAuditModal,
  } = useAuditBatchRunner<FinanceNote>({
    permGates: perms,
    handlers: {
      approve: (id) => financeNoteService.approve(direction, id),
      revoke: (id) => financeNoteService.revoke(direction, id),
      withdraw: (id) => financeNoteService.withdraw(direction, id),
    },
    onBatchComplete: () => {
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    },
    auditEntity: {
      entityType: notesEntityType,
      entityName: notesEntityName,
    },
  });

  const notesSaveSubmitSplit = true;

  const reviewStatusEnum = useMemo(
    () => ({
      草稿: { text: t('app.kuaicaiwu.financeLifecycle.voucherDraft') },
      SUBMITTED: { text: t('common.submitted') },
      待审核: { text: t('app.kuaicaiwu.financeStatus.review.pending') },
      已审核: { text: t('app.kuaicaiwu.financeStatus.review.approved') },
      已驳回: { text: t('app.kuaicaiwu.financeStatus.review.rejected') },
    }),
    [t],
  );

  const notesToolbarAuditMenus = useMemo(() => {
    if (!notesSaveSubmitSplit) {
      return { submitItems: [] as UniBatchMenuItem[], auditItems: [] as UniBatchMenuItem[] };
    }
    const selected = tableRowsRef.current.filter((row) => selectedRowKeys.includes(row.id));
    const reviewOf = (row: FinanceNote) => noteReviewRaw(row);
    const allowed = (row: FinanceNote, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      records: FinanceNote[],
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
    const canSubmit = Boolean(perms.canAction?.('submit'));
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
            run(submitRows, 'submit', canSubmit, (id) => financeNoteService.commit(direction, id)),
        },
        {
          key: 'withdraw-submit',
          label: t(`${NS}.toolbar.withdrawSubmit`),
          disabled: !selected.some((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit')),
          onClick: () =>
            run(
              selected.filter((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit')),
              'withdraw_submit',
              canSubmit,
              (id) => financeNoteService.withdraw(direction, id),
            ),
        },
        {
          key: 'submit-review',
          label: t(`${NS}.toolbar.submitReview`),
          disabled: !selected.some((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'submit_review')),
          onClick: () =>
            run(
              selected.filter((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'submit_review')),
              'submit_review',
              canSubmit,
              (id) => financeNoteService.submitForReview(direction, id),
              t(`${NS}.toolbar.submitReviewNotAllowed`),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        commit: (id) => financeNoteService.commit(direction, id),
        submitReview: (id) => financeNoteService.submitForReview(direction, id),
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
          void runNotesAuditBatch(
            'approve',
            approveRows.map((row) => Number(row.id)),
            approveRows,
            notesAuditEnabled,
          ),
      },
      {
        key: 'withdraw-review',
        label: t(`${NS}.toolbar.withdrawReview`),
        disabled: !selected.some(
          (row) =>
            reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'withdraw_submit'),
        ),
        onClick: () =>
          run(
            selected.filter(
              (row) =>
                reviewOf(row) !== 'SUBMITTED'
                && isPendingReviewStatus(reviewOf(row))
                && allowed(row, 'withdraw_submit'),
            ),
            'withdraw_submit',
            Boolean(perms.canAction?.('submit')),
            (id) => financeNoteService.withdraw(direction, id),
          ),
      },
      {
        key: 'revoke',
        label: t(`${NS}.toolbar.revoke`),
        disabled: !selected.some((row) => allowed(row, 'revoke_approval')),
        onClick: () =>
          run(
            selected.filter((row) => allowed(row, 'revoke_approval')),
            'revoke_approval',
            Boolean(perms.canAction?.('revoke')),
            (id) => financeNoteService.revoke(direction, id),
          ),
      },
    ];
    return { submitItems, auditItems };
  }, [
    notesSaveSubmitSplit,
    direction,
    selectedRowKeys,
    perms,
    messageApi,
    t,
    runNotesAuditBatch,
    notesAuditEnabled,
  ]);

  const notesToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...notesToolbarAuditMenus.submitItems,
      { key: 'finance-notes-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...notesToolbarAuditMenus.auditItems,
    ],
    [notesToolbarAuditMenus.auditItems, notesToolbarAuditMenus.submitItems],
  );

  const handleBatchDelete = useCallback(
    async (keys: React.Key[]) => {
      if (!keys.length) return;
      const rows = keys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is FinanceNote => row != null);
      const deletable = rows.filter((row) => {
        if (isReceivable) return row.status === 'held' && noteReviewEditable(row);
        return row.status === 'issued' && noteReviewEditable(row);
      });
      if (!deletable.length) {
        messageApi.warning(t(`${NS}.batchDeleteNoneDeletable`));
        return;
      }
      try {
        for (const row of deletable) {
          await financeNoteService.delete(direction, row.id);
        }
        messageApi.success(t(`${NS}.batchDeleted`, { count: deletable.length }));
        setSelectedRowKeys([]);
        actionRef.current?.reload();
      } catch (error) {
        messageApi.error(getApiErrorMessage(error, t('common.deleteFailed')));
      }
    },
    [direction, isReceivable, messageApi, t],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const path = isReceivable
          ? '/apps/master-data/supply-chain/customers'
          : '/apps/master-data/supply-chain/suppliers';
        const res = await apiRequest<unknown>(path, { params: { limit: 1000, is_active: true } });
        if (cancelled) return;
        const list = Array.isArray(res)
          ? res
          : (res as { data?: unknown[]; items?: unknown[] })?.data
            ?? (res as { items?: unknown[] })?.items
            ?? [];
        setPartnerOptions(
          (Array.isArray(list) ? list : []).map((row: Record<string, unknown>) => ({
            label: String(row.name || row.customer_name || row.supplier_name || row.code || row.id),
            value: Number(row.id),
          })),
        );
      } catch {
        if (!cancelled) setPartnerOptions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isReceivable]);

  const statusTag = useCallback(
    (status: string) => {
      const color =
        status === 'held' || status === 'issued'
          ? 'processing'
          : status === 'dishonored'
            ? 'error'
            : status === 'collected' || status === 'honored'
              ? 'success'
              : 'default';
      return <MarkerTag color={color}>{formatNoteStatus(status, t)}</MarkerTag>;
    },
    [t],
  );

  const columns: ProColumns<FinanceNote>[] = useMemo(
    () =>
      alignProColumns<FinanceNote>(
        [
          {
            title: t(`${NS}.col.billNo`),
            dataIndex: 'bill_no',
            hideInTable: true,
          },
          {
            // 有 RemainderFlex：主标识叠列 KeepWidth
            title: t(`${NS}.col.billNo`),
            key: 'finance_note_stacked',
            dataIndex: 'bill_no',
            width: 240,
            minWidth: 240,
            uniTableKeepWidth: true,
            uniTablePrimaryFlex: false,
            resizable: false,
            fixed: 'left',
            hideInSearch: true,
            sorter: true,
            render: (_, r) => (
              <UniTableStackedPrimaryCell
                primary={String(r.bill_no ?? '')}
                secondary={String(r.note_code ?? '')}
              />
            ),
          },
          {
            title: partnerLabel,
            key: 'finance_note_partner',
            dataIndex: isReceivable ? 'customer_name' : 'supplier_name',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${NS}.col.billType`),
            key: 'finance_note_bill_type',
            dataIndex: 'bill_type',
            ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
            hideInSearch: true,
            sorter: true,
            render: (_, r) =>
              renderFinanceTypeMarker(formatNoteBillType(r.bill_type, t), 'processing'),
          },
          {
            title: t(`${NS}.col.amount`),
            key: 'finance_note_amount',
            dataIndex: 'amount',
            valueType: 'money',
            align: 'right',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${NS}.col.issueDate`),
            dataIndex: 'issue_date',
            valueType: 'date',
            width: 132,
            minWidth: 132,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${NS}.col.dueDate`),
            dataIndex: 'due_date',
            valueType: 'date',
            width: 132,
            minWidth: 132,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${NS}.col.dueDate`),
            dataIndex: 'due_date_range',
            valueType: 'dateRange',
            hideInTable: true,
            formItemProps: formDateRangeFormItemProps,
          },
          {
            // 备注长短不一：唯一 RemainderFlex
            title: t('common.remark'),
            key: 'finance_note_notes',
            dataIndex: 'notes',
            minWidth: 160,
            uniTableRemainderFlex: true,
            uniTablePrimaryFlex: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
            render: (_, r) => r.notes || '—',
          },
          {
            title: t('common.status'),
            dataIndex: notesSaveSubmitSplit ? 'review_status' : 'status',
            valueType: 'select',
            valueEnum: notesSaveSubmitSplit
              ? reviewStatusEnum
              : Object.fromEntries(
                  getNoteStatusSelectOptions(direction, t).map((o) => [o.value, { text: o.label }]),
                ),
            hideInTable: true,
          },
          {
            title: t('common.status'),
            key: 'lifecycle',
            dataIndex: notesSaveSubmitSplit ? 'review_status' : 'status',
            ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
            fixed: 'right',
            hideInSearch: true,
            render: (_, r) => {
              if (!notesSaveSubmitSplit) {
                return statusTag(String(r.status));
              }
              const review = noteReviewRaw(r) || '草稿';
              const label =
                reviewStatusEnum[review as keyof typeof reviewStatusEnum]?.text ?? review;
              return renderDocumentStatusTag(label, review);
            },
          },
          ...(notesSaveSubmitSplit
            ? [
                {
                  title: t(`${NS}.col.bizStatus`),
                  key: 'finance_note_biz_status',
                  dataIndex: 'status',
                  ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
                  hideInSearch: true,
                  render: (_: unknown, r: FinanceNote) => statusTag(String(r.status)),
                } as ProColumns<FinanceNote>,
              ]
            : []),
          ...financeDocCreatedUpdatedColumns(t),
          {
            title: t('common.actions'),
            key: 'action',
            fixed: 'right',
            hideInSearch: true,
            render: (_, r) => {
              const actions: React.ReactNode[] = [];
              if (perms.canRead) {
                actions.push(
                  <Button
                    key="view"
                    type="link"
                    size="small"
                    {...rowActionKind('read')}
                    onClick={() => {
                      setDetail(r);
                      setDetailOpen(true);
                    }}
                  />,
                );
              }
              const active = isReceivable ? r.status === 'held' : r.status === 'issued';
              const canExecute = active && noteReviewApproved(r);
              const canEditDelete = active && noteReviewEditable(r);
              if (canExecute && perms.canUpdate) {
                if (isReceivable) {
                  actions.push(
                    <Button
                      key="endorse"
                      type="link"
                      size="small"
                      {...rowActionNoteEndorse('update')}
                      onClick={() => setActionModal({ note: r, action: 'endorse' })}
                    />,
                    <Button
                      key="discount"
                      type="link"
                      size="small"
                      {...rowActionNoteDiscount('update')}
                      onClick={() => setActionModal({ note: r, action: 'discount' })}
                    />,
                    <Button
                      key="collect"
                      type="link"
                      size="small"
                      {...rowActionNoteCollect('update')}
                      onClick={() => setActionModal({ note: r, action: 'collect' })}
                    />,
                  );
                } else {
                  actions.push(
                    <Button
                      key="honor"
                      type="link"
                      size="small"
                      {...rowActionNoteHonor('update')}
                      onClick={() => setActionModal({ note: r, action: 'honor' })}
                    />,
                  );
                }
              }
              if (canEditDelete && perms.canUpdate) {
                actions.push(
                  <Button
                    key="edit"
                    type="link"
                    size="small"
                    {...rowActionKind('update')}
                    onClick={() => {
                      setEditing(r);
                      setModalOpen(true);
                    }}
                  />,
                );
              }
              return actions;
            },
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      ),
    [direction, isReceivable, messageApi, partnerLabel, perms, notesSaveSubmitSplit, reviewStatusEnum, statusTag, t],
  );

  const filterAlert = expiringDays ? (
    <Alert
      type="info"
      showIcon
      title={t(`${NS}.filterExpiring`, { days: expiringDays })}
      style={{ marginBottom: 12 }}
    />
  ) : urlKeyword ? (
    <Alert
      type="info"
      showIcon
      title={t(`${NS}.filterKeyword`, { keyword: urlKeyword })}
      style={{ marginBottom: 12 }}
    />
  ) : null;

  return (
    <>
    <ListPageTemplate>
      {filterAlert}
      <UniTable<FinanceNote>
        actionRef={actionRef}
        rowKey="id"
        columnPersistenceId={columnPersistenceId}
        viewTypes={['table', 'help']}
        helpViewConfig={buildDocumentListHelpViewConfig(
          isReceivable ? DOCUMENT_LIST_HELP_KEYS.notesReceivable : DOCUMENT_LIST_HELP_KEYS.notesPayable,
        )}
        columns={columns}
        pinnedTabsField={
          notesSaveSubmitSplit ? FINANCE_INVOICE_PINNED_REVIEW_FIELD : FINANCE_DOC_PINNED_STATUS_FIELD
        }
        headerTitle={isReceivable ? t(`${NS}.titleReceivable`) : t(`${NS}.titlePayable`)}
        showCreateButton={notesSaveSubmitSplit && Boolean(perms.canCreate)}
        createButtonText={withSingleNewShortcutHint(t(isReceivable ? `${NS}.createReceivable` : `${NS}.createPayable`))}
        onCreate={openCreate}
        enableRowSelection={notesSaveSubmitSplit}
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        showDeleteButton={notesSaveSubmitSplit && Boolean(perms.canDelete)}
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={(count) => t(`${NS}.batchDeleteConfirm`, { count })}
        toolBarActionsAfterBatch={
          notesSaveSubmitSplit
            ? [
                <UniBatchMenuButton
                  key="finance-notes-batch-actions"
                  selectedRowKeys={selectedRowKeys}
                  menuItems={notesToolbarBatchMenuItems}
                  buttonText={t('components.uniBatch.batchActions')}
                  appendAuditDetail={false}
                />,
              ]
            : undefined
        }
        toolBarActions={
          notesSaveSubmitSplit
            ? [
                <UniBatchMenuButton
                  key="notes-submit"
                  selectedRowKeys={selectedRowKeys}
                  buttonText={t('common.submit')}
                  menuItems={notesToolbarAuditMenus.submitItems}
                />,
                <UniBatchMenuButton
                  key="notes-audit"
                  selectedRowKeys={selectedRowKeys}
                  buttonText={t('components.uniAction.audit')}
                  menuItems={notesToolbarAuditMenus.auditItems}
                />,
              ]
            : undefined
        }
        toolBarRender={
          notesSaveSubmitSplit
            ? undefined
            : () =>
                perms.canCreate
                  ? [
                      <Button
                        key="create"
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={openCreate}
                      >
                        {withSingleNewShortcutHint(t(`${NS}.create`))}
                      </Button>,
                    ]
                  : []
        }
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        request={async (params, sort, _filter, searchFormValues) => {
          const { sortBy, sortOrder } = extractProTableSort(sort ?? {});
          const { date_start: due_date_start, date_end: due_date_end } = parseSalesReportDateRange(
            searchFormValues ?? {},
            ['due_date_range', 'dueDateRange'],
          );
          const keyword =
            pickListSearchKeywordOrFields(searchFormValues, 'bill_no') ?? urlKeyword;
          const reviewFilter = pickSearchString(searchFormValues, 'review_status');
          const statusFilter = pickSearchString(searchFormValues, 'status');
          return financeNoteService.list(direction, {
            skip: ((params.current || 1) - 1) * (params.pageSize || 20),
            limit: params.pageSize || 20,
            keyword,
            ...(notesSaveSubmitSplit
              ? { review_status: reviewFilter }
              : { status: statusFilter }),
            bill_type: pickSearchString(searchFormValues, 'bill_type') as
              | FinanceNote['bill_type']
              | undefined,
            expiring_within_days: expiringDays ? Number(expiringDays) : undefined,
            due_date_start,
            due_date_end,
            sort_field: sortBy,
            sort_order: sortOrder,
          });
        }}
        showAdvancedSearch
      />

      <FormModalTemplate
        title={editing ? t(`${NS}.edit`) : t(`${NS}.create`)}
        open={modalOpen}
        onOpenChange={setModalOpen}
        initialValues={editing ?? { bill_type: 'bank_acceptance' }}
        modalProps={{ width: MODAL_CONFIG.LARGE_WIDTH, destroyOnHidden: true }}
        onFinish={async (values) => {
          const partnerId = isReceivable ? values.customer_id : values.supplier_id;
          const partner = partnerOptions.find((o) => o.value === partnerId);
          const payload = {
            ...serializeNoteFormPayload(values as Record<string, unknown>),
            customer_name: isReceivable ? partner?.label : undefined,
            supplier_name: isReceivable ? undefined : partner?.label,
          };
          try {
            if (editing) {
              await financeNoteService.update(direction, editing.id, payload);
              messageApi.success(t('common.updateSuccess'));
            } else {
              await financeNoteService.create(direction, payload);
              messageApi.success(t('common.createSuccess'));
            }
            setModalOpen(false);
            setEditing(null);
    actionRef.current?.reload();
            return true;
          } catch (error) {
            messageApi.error(getApiErrorMessage(error, t('common.saveFailed')));
            return false;
          }
        }}
      >
        <ProFormSelect
          name={isReceivable ? 'customer_id' : 'supplier_id'}
          label={partnerLabel}
          options={partnerOptions}
          rules={[{ required: true }]}
          showSearch
          fieldProps={{ optionFilterProp: 'label' }}
        />
        <ProFormSelect
          name="bill_type"
          label={t(`${NS}.col.billType`)}
          options={getNoteBillTypeSelectOptions(t)}
          rules={[{ required: true }]}
        />
        <ProFormText name="bill_no" label={t(`${NS}.col.billNo`)} rules={[{ required: true }]} />
        <ProFormMoney name="amount" label={t(`${NS}.col.amount`)} rules={[{ required: true }]} />
        <ProFormDatePicker
          name="issue_date"
          label={t(`${NS}.col.issueDate`)}
          rules={[{ required: true }]}
          formItemProps={formDateFormItemProps}
        />
        <ProFormDatePicker
          name="due_date"
          label={t(`${NS}.col.dueDate`)}
          rules={[{ required: true }]}
          formItemProps={formDateFormItemProps}
        />
        <ProFormDependency name={['bill_type']}>
          {({ bill_type }) =>
            bill_type === 'bank_acceptance' ? (
              <ProFormText
                name="accepting_bank"
                label={t(`${NS}.field.acceptingBank`)}
                rules={[{ required: true }]}
              />
            ) : null
          }
        </ProFormDependency>
        <ProFormText name="drawer_name" label={t(`${NS}.field.drawer`)} />
        <ProFormText name="acceptor_name" label={t(`${NS}.field.acceptor`)} />
        <ProFormText name="payee_name" label={t(`${NS}.field.payee`)} />
        {editing && isReceivable ? (
          <ProFormDigit name="receipt_id" label={t(`${NS}.field.receiptId`)} min={1} />
        ) : null}
        {editing && !isReceivable ? (
          <ProFormDigit name="payment_id" label={t(`${NS}.field.paymentId`)} min={1} />
        ) : null}
        <ProFormTextArea name="notes" label={t('common.remark')} />
      </FormModalTemplate>

      <DetailDrawerTemplate
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setDetail(null);
        }}
        size={DRAWER_CONFIG.STANDARD_WIDTH}
        title={detail?.note_code}
        loading={false}
        plainBody={
          detail ? (
            <Descriptions {...detailDrawerDescriptionItems} column={2} bordered size="small">
              <Descriptions.Item label={t(`${NS}.col.billNo`)}>{detail.bill_no}</Descriptions.Item>
              <Descriptions.Item label={t(`${NS}.col.billType`)}>
                {formatNoteBillType(detail.bill_type, t)}
              </Descriptions.Item>
              <Descriptions.Item label={partnerLabel}>
                {detail.customer_name || detail.supplier_name || '—'}
              </Descriptions.Item>
              <Descriptions.Item label={t(`${NS}.col.amount`)}>
                {formatCurrencyAmount(detail.amount)}
              </Descriptions.Item>
              <Descriptions.Item label={t(`${NS}.col.issueDate`)}>{detail.issue_date}</Descriptions.Item>
              <Descriptions.Item label={t(`${NS}.col.dueDate`)}>{detail.due_date}</Descriptions.Item>
              <Descriptions.Item label={t('common.status')}>
                {notesSaveSubmitSplit
                  ? renderDocumentStatusTag(
                      reviewStatusEnum[(noteReviewRaw(detail) || '草稿') as keyof typeof reviewStatusEnum]?.text
                        ?? (noteReviewRaw(detail) || '草稿'),
                      noteReviewRaw(detail) || '草稿',
                    )
                  : statusTag(detail.status)}
              </Descriptions.Item>
              <Descriptions.Item label={t(`${NS}.field.acceptingBank`)}>
                {detail.accepting_bank || '—'}
              </Descriptions.Item>
              <Descriptions.Item label={t(`${NS}.field.drawer`)}>{detail.drawer_name || '—'}</Descriptions.Item>
              <Descriptions.Item label={t(`${NS}.field.acceptor`)}>{detail.acceptor_name || '—'}</Descriptions.Item>
              <Descriptions.Item label={t(`${NS}.field.payee`)}>{detail.payee_name || '—'}</Descriptions.Item>
              {detail.endorse_to_name ? (
                <Descriptions.Item label={t(`${NS}.field.endorseTo`)}>{detail.endorse_to_name}</Descriptions.Item>
              ) : null}
              {detail.discount_bank ? (
                <Descriptions.Item label={t(`${NS}.field.discountBank`)}>{detail.discount_bank}</Descriptions.Item>
              ) : null}
              <Descriptions.Item label={t('common.remark')} span={2}>
                {detail.notes || '—'}
              </Descriptions.Item>
            </Descriptions>
          ) : null
        }
      />

      <Modal
        title={
          actionModal?.action === 'endorse'
            ? t(`${NS}.action.endorse`)
            : actionModal?.action === 'discount'
              ? t(`${NS}.action.discount`)
              : actionModal?.action === 'collect'
                ? t(`${NS}.action.collect`)
                : actionModal?.action === 'honor'
                  ? t(`${NS}.action.honor`)
                  : t('common.confirm')
        }
        open={Boolean(actionModal)}
        onCancel={() => setActionModal(null)}
        footer={null}
        destroyOnHidden
        width={MODAL_CONFIG.STANDARD_WIDTH}
      >
        {actionModal ? (
          <ProForm
            layout="vertical"
            submitter={{
              searchConfig: { submitText: t('common.confirm') },
              resetButtonProps: { style: { display: 'none' } },
            }}
            onFinish={async (values) => {
              try {
                await financeNoteService.applyAction(direction, actionModal.note.id, {
                  action: actionModal.action,
                  ...serializeNoteActionPayload(values as Record<string, unknown>),
                });
                messageApi.success(t('common.operationSuccess'));
                setActionModal(null);
    actionRef.current?.reload();
                return true;
              } catch (error) {
                messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
                return false;
              }
            }}
          >
            {actionModal.action === 'endorse' ? (
              <ProFormText
                name="endorse_to_name"
                label={t(`${NS}.field.endorseTo`)}
                rules={[{ required: true }]}
              />
            ) : null}
            {actionModal.action === 'discount' ? (
              <>
                <ProFormText
                  name="discount_bank"
                  label={t(`${NS}.field.discountBank`)}
                  rules={[{ required: true }]}
                />
                <ProFormDatePicker
                  name="discount_date"
                  label={t(`${NS}.field.discountDate`)}
                  formItemProps={formDateFormItemProps}
                />
                <ProFormMoney name="discount_interest" label={t(`${NS}.field.discountInterest`)} />
              </>
            ) : null}
            {actionModal.action === 'collect' || actionModal.action === 'honor' ? (
              <ProFormDatePicker
                name="settle_date"
                label={t(`${NS}.field.settleDate`)}
                formItemProps={formDateFormItemProps}
              />
            ) : null}
          </ProForm>
        ) : null}
      </Modal>
    </ListPageTemplate>
    {notesAuditModal}
    </>
  );
};

export default FinanceNotesPage;
