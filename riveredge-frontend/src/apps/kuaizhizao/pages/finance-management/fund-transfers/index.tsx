import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActionType, ProColumns, ProFormInstance } from '@ant-design/pro-components';
import {
  ProForm,
  ProFormDatePicker,
  ProFormDependency,
  ProFormDigit,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Col, Descriptions, Row, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined, PlusOutlined, PrinterOutlined } from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DetailDrawerActions,
  DetailDrawerTemplate,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  DRAWER_CONFIG,
  ListPageTemplate,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  FUND_TRANSFER_LIST_PATH,
  fundTransferCreatePath,
  fundTransferEditPath,
  type FundTransferCopySeedState,
} from './fundTransferPaths';
import { UniTable } from '../../../../../components/uni-table';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import {
  UniBatchMenuButton,
  UniCapabilityBatchButton,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import { rowActionKind } from '../../../../../components/uni-action';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import { formatDateTime } from '../../../../../utils/format';
import { formDateRangeFormItemProps, toApiDateString } from '../../../../../utils/formDate';
import { renderDocumentStatusTag } from '../../../../../utils/documentLifecycleStatusTag';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  FINANCE_DOC_PINNED_STATUS_FIELD,
  financeDocCreatedUpdatedColumns,
} from '../../../utils/financeListCore';
import { buildVoucherStatusEnum, formatBankAccountOptionLabel } from '../../../utils/financeSharedOptions';
import { bankAccountService, type BankAccount } from '../../../services/finance/bank-account';
import {
  FUND_TRANSFER_RESOURCE,
  fundTransferService,
  FUND_TRANSFER_PAYMENT_METHODS,
  type FundTransfer,
  type FundTransferCreateData,
  type FundTransferPaymentMethod,
  type FundTransferType,
} from '../../../services/finance/fund-transfer';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { formatCurrencyAmount } from '../../../../../utils/format';
import { pickSearchString } from '../../../../../utils/tableQueryKey';
import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import {
  buildFactoryImportTemplate,
  resolveFactoryImportHeaderIndexMap,
} from '../../../../../utils/spreadsheetImportTemplate';
import { getFinanceVoucherLifecycle } from '../../../utils/financeLifecycle';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';

const P = 'app.kuaicaiwu.fundTransfer';
const FUND_TRANSFER_ENTITY = 'fund_transfer';

const FUND_TRANSFER_TYPE_BY_LABEL: Record<string, FundTransferType> = {
  内部互转: 'internal',
  调出至外部: 'external_out',
  自外部调入: 'external_in',
};

const isReviewApproved = (row: FundTransfer) => {
  const raw = String(row.review_status || '').trim();
  return ['已审核', 'approved', '审核通过', '已通过', '通过'].includes(raw);
};

const transferTypeLabel = (type: string, t: (k: string) => string) => {
  const key = `${P}.transferType.${type}`;
  const text = t(key);
  return text === key ? type : text;
};

const FundTransfersPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/fund-transfers\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/fund-transfers/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveFundTransferFormPage = useLeaveFormTab(FUND_TRANSFER_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const fundTransferFormRef = useRef<ProFormInstance>();
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [editingForForm, setEditingForForm] = useState<FundTransfer | null>(null);
  const { message: messageApi } = App.useApp();
  const perms = useResourcePermissions(FUND_TRANSFER_RESOURCE);
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const fundTransferAuditEnabled = useAuditRequired(FUND_TRANSFER_ENTITY, false);
  const fundTransferAuditColumn = useMemo(
    () =>
      createListAuditPhaseColumn<FundTransfer>({
        t,
        auditEnabled: fundTransferAuditEnabled,
      }),
    [t, fundTransferAuditEnabled],
  );
  const actionRef = useRef<ActionType>();
  const tableRowsRef = useRef<FundTransfer[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [tableRows, setTableRows] = useState<FundTransfer[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRecord, setDetailRecord] = useState<FundTransfer | null>(null);

  const selectedRecordsForBatch = useMemo(
    () => tableRows.filter((row) => row.id != null && selectedRowKeys.includes(row.id)),
    [tableRows, selectedRowKeys],
  );

  const handleFundTransferAuditBatchSuccess = useCallback(() => {
    setSelectedRowKeys([]);
    actionRef.current?.reload();
  }, []);
  const {
    runAction: runFundTransferAuditBatch,
    auditModal: fundTransferAuditModal,
  } = useAuditBatchRunner<FundTransfer>({
    permGates: perms,
    handlers: {
      approve: (id) => fundTransferService.approveTransfer(id),
      revoke: (id) => fundTransferService.revokeTransfer(id),
      withdraw: (id) => fundTransferService.withdrawTransfer(id),
    },
    onBatchComplete: handleFundTransferAuditBatchSuccess,
    auditEntity: {
      entityType: FUND_TRANSFER_ENTITY,
      entityName: t(`${P}.entityName`),
    },
  });

  const fundTransferToolbarAuditMenus = useMemo(() => {
    const reviewOf = (row: FundTransfer) => String(row.review_status || '').trim();
    const allowed = (row: FundTransfer, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      records: FundTransfer[],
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
      (row) =>
        reviewOf(row) !== 'SUBMITTED' &&
        isPendingReviewStatus(reviewOf(row)) &&
        allowed(row, 'approve'),
    );
    const revokeRows = selectedRecordsForBatch.filter((row) => allowed(row, 'revoke_approval'));
    const canSubmit = perms.canAction?.('submit') ?? false;
    const canApprove = perms.canAction?.('approve') ?? false;
    const canRevoke = perms.canAction?.('revoke') ?? false;
    const hasSelection = selectedRecordsForBatch.length > 0;
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);
    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: () =>
            run(submitRows, 'submit', canSubmit, (id) => fundTransferService.commitTransfer(id)),
        },
        {
          key: 'withdraw-submit',
          label: t(`${P}.toolbar.withdrawSubmit`),
          disabled: hasSelection && committedRows.length === 0,
          onClick: () =>
            run(committedRows, 'withdraw_submit', canSubmit, (id) =>
              fundTransferService.withdrawTransfer(id),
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
              (id) => fundTransferService.submitTransferForReview(id),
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
        commit: (id) => fundTransferService.commitTransfer(id),
        submitReview: (id) => fundTransferService.submitTransferForReview(id),
        onSuccess: () => {
          setSelectedRowKeys([]);
          actionRef.current?.reload();
        },
      },
    );
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('components.uniAction.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: () =>
          void runFundTransferAuditBatch(
            'approve',
            approveRows.map((row) => Number(row.id)),
            approveRows,
            fundTransferAuditEnabled,
          ),
      },
      {
        key: 'withdraw-review',
        label: t(`${P}.toolbar.withdrawReview`),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: () =>
          run(pendingRows, 'withdraw_submit', canSubmit, (id) =>
            fundTransferService.withdrawTransfer(id),
          ),
      },
      {
        key: 'revoke',
        label: t(`${P}.toolbar.revoke`),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: () =>
          run(revokeRows, 'revoke_approval', canRevoke, (id) =>
            fundTransferService.revokeTransfer(id),
          ),
      },
    ];
    return { submitItems, auditItems };
  }, [
    messageApi,
    perms,
    selectedRecordsForBatch,
    t,
    runFundTransferAuditBatch,
    fundTransferAuditEnabled,
  ]);

  useEffect(() => {
    void bankAccountService.list({ limit: 500, is_active: true }).then((res) => {
      setBankAccounts(res.data || []);
    });
  }, []);

  const accountOptions = useMemo(
    () =>
      bankAccounts.map((a) => ({
        label: formatBankAccountOptionLabel(a),
        value: a.id,
      })),
    [bankAccounts],
  );

  const transferTypeOptions = useMemo(
    () =>
      (['internal', 'external_out', 'external_in'] as FundTransferType[]).map((value) => ({
        value,
        label: transferTypeLabel(value, t),
      })),
    [t],
  );

  const paymentMethodOptions = useMemo(
    () =>
      FUND_TRANSFER_PAYMENT_METHODS.map((value) => ({
        value,
        label: t(
          value === '转账'
            ? `${P}.paymentMethod.transfer`
            : value === '承兑'
              ? `${P}.paymentMethod.acceptance`
              : `${P}.paymentMethod.cash`,
        ),
      })),
    [t],
  );

  const fundTransferImportTemplate = useMemo(
    () =>
      buildFactoryImportTemplate(
        t,
        [
          {
            field: 'transferDate',
            required: true,
            labelKey: `${P}.field.date`,
            aliases: ['调拨日期', '日期'],
          },
          {
            field: 'transferType',
            required: true,
            labelKey: `${P}.field.transferType`,
            aliases: ['调拨类型', '类型'],
          },
          {
            field: 'paymentMethod',
            required: true,
            labelKey: `${P}.field.paymentMethod`,
            aliases: ['付款方式', '支付方式'],
          },
          {
            field: 'amount',
            required: true,
            labelKey: `${P}.field.amount`,
            aliases: ['调拨金额', '金额'],
          },
          {
            field: 'fromAccount',
            labelKey: `${P}.field.fromAccount`,
            aliases: ['调出账户', '调出账户编码'],
          },
          {
            field: 'toAccount',
            labelKey: `${P}.field.toAccount`,
            aliases: ['调入账户', '调入账户编码'],
          },
          {
            field: 'externalAccountName',
            labelKey: `${P}.field.externalAccountName`,
            aliases: ['外部户名'],
          },
          {
            field: 'externalBankName',
            labelKey: `${P}.field.externalBankName`,
            aliases: ['外部开户行', '开户行'],
          },
          {
            field: 'externalAccountNumber',
            labelKey: `${P}.field.externalAccountNumber`,
            aliases: ['外部账号', '账号'],
          },
          { field: 'notes', labelKey: 'common.remark', aliases: ['备注'] },
        ],
        [
          t(`${P}.importExample.transferDate`),
          t(`${P}.importExample.transferType`),
          t(`${P}.importExample.paymentMethod`),
          t(`${P}.importExample.amount`),
          '',
          '',
          '',
          '',
          '',
          '',
        ],
      ),
    [t],
  );

  const openCreate = useCallback(() => {
    navigate(fundTransferCreatePath());
  }, [navigate]);

  const openEdit = useCallback(
    (row: FundTransfer) => {
      if (row?.id == null) return;
      navigate(fundTransferEditPath(row.id));
    },
    [navigate],
  );

  const openCopySelected = useCallback(() => {
    const row = selectedRecordsForBatch.length === 1 ? selectedRecordsForBatch[0] : null;
    if (!row) {
      messageApi.warning(t(`${P}.selectToCopy`));
      return;
    }
    navigate(fundTransferCreatePath(), {
      state: {
        fundTransferCopySeed: {
          transfer_type: row.transfer_type || 'internal',
          amount: row.amount,
          from_bank_account_id: row.from_bank_account_id,
          to_bank_account_id: row.to_bank_account_id,
          external_account_name: row.external_account_name,
          external_bank_name: row.external_bank_name,
          external_account_number: row.external_account_number,
          payment_method: (row.payment_method as FundTransferPaymentMethod) || '转账',
          notes: row.notes,
          transfer_date: dayjs(),
        },
      } satisfies FundTransferCopySeedState,
    });
  }, [messageApi, navigate, selectedRecordsForBatch, t]);

  const loadDetail = useCallback(async (id: number) => {
    setDetailLoading(true);
    try {
      const row = await fundTransferService.get(id);
      setDetailRecord(row);
    } catch (e: unknown) {
      const err = e as { message?: string };
      messageApi.error(err?.message || t('common.loadFailed'));
      setDetailRecord(null);
    } finally {
      setDetailLoading(false);
    }
  }, [messageApi, t]);

  const openDetail = useCallback(
    (row: FundTransfer) => {
      setDetailOpen(true);
      void loadDetail(row.id);
    },
    [loadDetail],
  );

  const refreshDetail = useCallback(() => {
    if (detailRecord?.id) void loadDetail(detailRecord.id);
    actionRef.current?.reload();
  }, [detailRecord?.id, loadDetail]);

  const executeConfirm = async (row: FundTransfer) => {
    await fundTransferService.confirm(row.id);
    messageApi.success(t(`${P}.confirmSuccess`));
    refreshDetail();
  };

  const executeUnconfirm = async (row: FundTransfer) => {
    await fundTransferService.unconfirm(row.id);
    messageApi.success(t(`${P}.unconfirmSuccess`));
    refreshDetail();
  };

  const executeCancel = async (row: FundTransfer) => {
    await fundTransferService.cancel(row.id);
    messageApi.success(t(`${P}.voidSuccess`));
    refreshDetail();
  };

  const executeDelete = async (row: FundTransfer) => {
    await fundTransferService.delete(row.id);
    messageApi.success(t('common.deleteSuccess'));
    setDetailOpen(false);
    actionRef.current?.reload();
  };

  const handleBatchConfirm = async (keys: React.Key[]) => {
    try {
      for (const key of keys) {
        await fundTransferService.confirm(Number(key));
      }
      messageApi.success(t(`${P}.batchConfirmed`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: unknown) {
      const err = error as { message?: string };
      messageApi.error(err?.message || t('app.kuaicaiwu.common.batchConfirmFailed'));
    }
  };

  const handleBatchVoid = async (keys: React.Key[]) => {
    try {
      for (const key of keys) {
        await fundTransferService.cancel(Number(key));
      }
      messageApi.success(t(`${P}.batchVoided`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: unknown) {
      const err = error as { message?: string };
      messageApi.error(err?.message || t('app.kuaicaiwu.common.batchVoidFailed'));
    }
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    try {
      for (const key of keys) {
        await fundTransferService.delete(Number(key));
      }
      messageApi.success(t(`${P}.batchDeleted`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: unknown) {
      const err = error as { message?: string };
      messageApi.error(err?.message || t('common.deleteFailed'));
    }
  };

  const batchMenuItems = useMemo(() => {
    const items = [];
    if (perms.canAction?.('audit')) {
      items.push({
        key: 'batch-confirm',
        label: t('app.kuaicaiwu.common.batchConfirm'),
        requireConfirm: true,
        confirmTitle: (count: number) => t(`${P}.batchConfirmTitle`, { count }),
        confirmDescription: t(`${P}.batchConfirmDesc`),
        onClick: handleBatchConfirm,
      });
    }
    if (perms.canAction?.('revoke')) {
      items.push({
        key: 'batch-void',
        label: t('app.kuaicaiwu.common.batchVoid'),
        requireConfirm: true,
        confirmTitle: (count: number) => t(`${P}.batchVoidTitle`, { count }),
        confirmDescription: t(`${P}.batchVoidDesc`),
        onClick: handleBatchVoid,
      });
    }
    return items;
  }, [perms, t]);

  const fundTransferToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...fundTransferToolbarAuditMenus.submitItems,
      { key: 'fund-transfer-batch-div-audit', label: '—', disabled: true, onClick: () => {} },
      ...fundTransferToolbarAuditMenus.auditItems,
      { key: 'fund-transfer-batch-div-ops', label: '—', disabled: true, onClick: () => {} },
      ...batchMenuItems,
    ],
    [batchMenuItems, fundTransferToolbarAuditMenus.auditItems, fundTransferToolbarAuditMenus.submitItems],
  );

  const columns: ProColumns<FundTransfer>[] = useMemo(
    () =>
      alignProColumns(
        [
          {
            title: t(`${P}.col.code`),
            dataIndex: 'transfer_code',
            hideInTable: true,
            order: 10,
          },
          {
            title: t(`${P}.col.code`),
            key: 'fund_transfer_code_stacked',
            dataIndex: 'transfer_code',
            width: 240,
            minWidth: 240,
            uniTableKeepWidth: true,
            fixed: 'left',
            hideInSearch: true,
            sorter: true,
            render: (_, r) => (
              <UniTableStackedPrimaryCell
                primary={transferTypeLabel(String(r.transfer_type), t)}
                secondary={String(r.transfer_code ?? '')}
              />
            ),
          },
          {
            title: t(`${P}.col.transferType`),
            dataIndex: 'transfer_type',
            valueType: 'select',
            fieldProps: { options: transferTypeOptions },
            hideInTable: true,
          },
          {
            title: t(`${P}.col.date`),
            dataIndex: 'transfer_date',
            valueType: 'date',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${P}.col.date`),
            dataIndex: 'transfer_date_range',
            valueType: 'dateRange',
            hideInTable: true,
            formItemProps: formDateRangeFormItemProps,
          },
          {
            title: t(`${P}.col.fromAccount`),
            dataIndex: 'from_account_name',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            hideInSearch: true,
            ellipsis: true,
            render: (_, r) => r.from_account_name || '—',
          },
          {
            title: t(`${P}.col.toAccount`),
            dataIndex: 'to_account_name',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            hideInSearch: true,
            ellipsis: true,
            render: (_, r) => r.to_account_name || r.external_account_name || '—',
          },
          {
            title: t(`${P}.col.paymentMethod`),
            dataIndex: 'payment_method',
            width: 100,
            minWidth: 100,
            uniTableKeepWidth: true,
            hideInSearch: true,
            render: (_, r) => r.payment_method || '—',
          },
          {
            title: t(`${P}.col.amount`),
            dataIndex: 'amount',
            valueType: 'money',
            align: 'right',
            width: 130,
            minWidth: 130,
            uniTableKeepWidth: true,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${P}.col.transferType`),
            dataIndex: 'transfer_type',
            ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
            hideInSearch: true,
            render: (_, r) => (
              <MarkerTag>{transferTypeLabel(String(r.transfer_type), t)}</MarkerTag>
            ),
          },
          {
            title: t('common.remark'),
            dataIndex: 'notes',
            minWidth: 120,
            uniTableRemainderFlex: true,
            hideInSearch: true,
            ellipsis: true,
          },
          ...financeDocCreatedUpdatedColumns<FundTransfer>(t),
          ...(fundTransferAuditColumn ? [fundTransferAuditColumn] : []),
          {
            title: t('common.status'),
            dataIndex: FINANCE_DOC_PINNED_STATUS_FIELD,
            key: 'lifecycle',
            fixed: 'right',
            hideInSearch: true,
            sorter: true,
            valueType: 'select',
            valueEnum: buildVoucherStatusEnum(t),
            render: (_, record) => {
              const lc = getFinanceVoucherLifecycle(record as Record<string, unknown>, t);
              return (
                <UniLifecycle
                  percent={lc.percent}
                  stageName={lc.stageName}
                  status={lc.status}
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
              const acts: React.ReactNode[] = [
                <Button key="det" {...rowActionKind('read')} onClick={() => openDetail(record)} />,
                <UniWorkflowActions
                  {...rowActionKind('skip')}
                  key="wf"
                  record={record}
                  entityType={FUND_TRANSFER_ENTITY}
                  auditNodeKey={FUND_TRANSFER_ENTITY}
                  workflowAuditEnabled={fundTransferAuditEnabled}
                  resourcePrefix={FUND_TRANSFER_RESOURCE}
                  entityName={t(`${P}.entityName`)}
                  statusField="status"
                  reviewStatusField="review_status"
                  draftStatuses={['草稿', 'draft']}
                  pendingStatuses={['待审核']}
                  approvedStatuses={['已审核']}
                  rejectedStatuses={['已驳回', '驳回']}
                  theme="link"
                  size="small"
                  onSuccess={() => actionRef.current?.reload()}
                />,
              ];
              if (
                record.status === 'Draft' &&
                isReviewApproved(record) &&
                perms.canAction?.('audit')
              ) {
                acts.push(
                  <ActionConfirmPopconfirm
                    key="cf"
                    title={t(`${P}.confirmTitle`)}
                    description={t(`${P}.confirmContent`, { code: record.transfer_code })}
                    onConfirm={() => executeConfirm(record)}
                  >
                    <Button {...rowActionKind('audit')} onClick={(e) => e.stopPropagation()} />
                  </ActionConfirmPopconfirm>,
                );
              }
              if (record.status === 'Draft' && perms.canAction?.('revoke')) {
                acts.push(
                  <ActionConfirmPopconfirm
                    key="void"
                    title={t(`${P}.voidTitle`)}
                    description={t(`${P}.voidContent`, { code: record.transfer_code })}
                    onConfirm={() => executeCancel(record)}
                  >
                    <Button {...rowActionKind('obsolete')} onClick={(e) => e.stopPropagation()} />
                  </ActionConfirmPopconfirm>,
                );
              }
              if (record.status === 'Confirmed' && perms.canAction?.('revoke')) {
                acts.push(
                  <ActionConfirmPopconfirm
                    key="uc"
                    title={t(`${P}.unconfirmTitle`)}
                    description={t(`${P}.unconfirmContent`, { code: record.transfer_code })}
                    onConfirm={() => executeUnconfirm(record)}
                  >
                    <Button {...rowActionKind('revoke')} onClick={(e) => e.stopPropagation()} />
                  </ActionConfirmPopconfirm>,
                );
              }
              return acts;
            },
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      ),
    [
      fundTransferAuditColumn,
      fundTransferAuditEnabled,
      openDetail,
      perms,
      t,
      transferTypeOptions,
    ],
  );

  const handleSubmit = async (values: Record<string, unknown>) => {
    const payload = {
      transfer_date: toApiDateString(values.transfer_date as dayjs.Dayjs | string),
      transfer_type: values.transfer_type as FundTransferType,
      amount: Number(values.amount),
      from_bank_account_id: values.from_bank_account_id
        ? Number(values.from_bank_account_id)
        : undefined,
      to_bank_account_id: values.to_bank_account_id
        ? Number(values.to_bank_account_id)
        : undefined,
      external_account_name: pickSearchString(values.external_account_name),
      external_bank_name: pickSearchString(values.external_bank_name),
      external_account_number: pickSearchString(values.external_account_number),
      payment_method: String(values.payment_method || '转账') as FundTransferPaymentMethod,
      notes: pickSearchString(values.notes),
      attachments: normalizeDocumentAttachments(values.attachments),
    };
    try {
      setFormSubmitting(true);
      if (isEditPage && editingForForm?.id) {
        await fundTransferService.update(editingForForm.id, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await fundTransferService.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      leaveFundTransferFormPage();
      actionRef.current?.reload();
    } catch (e: unknown) {
      const err = e as { message?: string };
      messageApi.error(err?.message || t('common.saveFailed'));
    } finally {
      setFormSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      setEditingForForm(null);
      return;
    }
    if (isCreatePage) {
      const initKey = `create-${location.key}`;
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      setEditingForForm(null);
      const copyState = location.state as FundTransferCopySeedState | null;
      const seed = copyState?.fundTransferCopySeed;
      const base = {
        transfer_date: dayjs(),
        transfer_type: 'internal' as FundTransferType,
        payment_method: '转账' as FundTransferPaymentMethod,
      };
      fundTransferFormRef.current?.resetFields();
      fundTransferFormRef.current?.setFieldsValue(seed ? { ...base, ...seed } : base);
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void fundTransferService
      .get(editRouteId)
      .then((detail) => {
        setEditingForForm(detail);
        fundTransferFormRef.current?.setFieldsValue({
          ...detail,
          transfer_date: detail.transfer_date ? dayjs(detail.transfer_date) : dayjs(),
          attachments: detail.attachments,
        });
      })
      .catch((e: unknown) => {
        const err = e as { message?: string };
        messageApi.error(err?.message || t('common.loadFailed'));
        leaveFundTransferFormPage();
      })
      .finally(() => setFormPageLoading(false));
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveFundTransferFormPage,
    location.key,
    location.state,
    messageApi,
    t,
  ]);

  useSubmitShortcut(() => void fundTransferFormRef.current?.submit?.(), isFormPage);

  const fundTransferFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveFundTransferFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {isCreatePage
            ? t('app.kuaizhizao.menu.finance-management.fund-transfers.new')
            : t('app.kuaizhizao.menu.finance-management.fund-transfers.edit')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveFundTransferFormPage}
        onSaveDraft={() => void fundTransferFormRef.current?.submit?.()}
        onPrimarySubmit={() => void fundTransferFormRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const fundTransferFormFields = (
    <Row gutter={16}>
      <Col span={12}>
        <ProFormDatePicker
          name="transfer_date"
          label={t(`${P}.field.date`)}
          rules={[{ required: true }]}
          fieldProps={{ style: { width: '100%' } }}
        />
      </Col>
      <Col span={12}>
        <ProFormSelect
          name="transfer_type"
          label={t(`${P}.field.transferType`)}
          rules={[{ required: true }]}
          options={transferTypeOptions}
        />
      </Col>
      <Col span={12}>
        <ProFormDigit
          name="amount"
          label={t(`${P}.field.amount`)}
          min={0.01}
          rules={[{ required: true }]}
          fieldProps={{ precision: 2, style: { width: '100%' } }}
        />
      </Col>
      <Col span={12}>
        <ProFormSelect
          name="payment_method"
          label={t(`${P}.field.paymentMethod`)}
          rules={[{ required: true }]}
          options={paymentMethodOptions}
        />
      </Col>
      <ProFormDependency name={['transfer_type']}>
        {({ transfer_type }) => {
          const type = String(transfer_type || 'internal');
          const showFrom = type === 'internal' || type === 'external_out';
          const showTo = type === 'internal' || type === 'external_in';
          const showExternal = type === 'external_out' || type === 'external_in';
          return (
            <>
              {showFrom ? (
                <Col span={12}>
                  <ProFormSelect
                    name="from_bank_account_id"
                    label={t(`${P}.field.fromAccount`)}
                    rules={[{ required: true }]}
                    options={accountOptions}
                    showSearch
                  />
                </Col>
              ) : null}
              {showTo ? (
                <Col span={12}>
                  <ProFormSelect
                    name="to_bank_account_id"
                    label={t(`${P}.field.toAccount`)}
                    rules={[{ required: true }]}
                    options={accountOptions}
                    showSearch
                  />
                </Col>
              ) : null}
              {showExternal ? (
                <>
                  <Col span={12}>
                    <ProFormText
                      name="external_account_name"
                      label={t(`${P}.field.externalAccountName`)}
                      rules={[{ required: true }]}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormText
                      name="external_bank_name"
                      label={t(`${P}.field.externalBankName`)}
                      rules={[{ required: true }]}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormText
                      name="external_account_number"
                      label={t(`${P}.field.externalAccountNumber`)}
                      rules={[{ required: true }]}
                    />
                  </Col>
                </>
              ) : null}
            </>
          );
        }}
      </ProFormDependency>
      <Col span={24}>
        <DocumentAttachmentsField name="attachments" />
      </Col>
      <Col span={24}>
        <ProFormTextArea name="notes" label={t(`${P}.field.notes`)} fieldProps={{ rows: 2 }} />
      </Col>
    </Row>
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={fundTransferFormPageHeader}>
        <Spin spinning={formPageLoading || formSubmitting}>
          <div className="form-modal-content-inner">
            <ProForm
              formRef={fundTransferFormRef}
              grid={false}
              layout="vertical"
              submitter={false}
              onFinish={handleSubmit}
              onFinishFailed={({ errorFields }) => {
                const first = errorFields?.[0];
                const errText = first?.errors?.filter(Boolean)[0];
                messageApi.error(
                  errText || t('components.layoutTemplates.formModal.checkFormHint'),
                );
              }}
              scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
            >
              {fundTransferFormFields}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
    <ListPageTemplate>
      <UniTable<FundTransfer>
        headerTitle={t(`${P}.pageTitle`)}
        actionRef={actionRef}
        rowKey="id"
        columnPersistenceId="apps.kuaizhizao.pages.finance-management.fund-transfers.list-v3"
        columns={columns}
        showAdvancedSearch
        pinnedTabsField={FINANCE_DOC_PINNED_STATUS_FIELD}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
          setTableRows(rows);
        }}
        createButtonText={t(`${P}.createTitle`)}
        showCreateButton={false}
        onCreate={openCreate}
        permissionResource={FUND_TRANSFER_RESOURCE}
        toolBarActionsBeforeCreate={[
          <UniPullCreateToolbar
            key="create-fund-transfer"
            compactKey="create-fund-transfer"
            createIcon={<PlusOutlined />}
            createLabel={t(`${P}.createTitle`)}
            onCreate={openCreate}
            menuItems={[
              {
                key: 'copy-selected',
                label: t(`${P}.copySelectedCreate`),
                disabled: selectedRecordsForBatch.length !== 1,
                onClick: openCopySelected,
              },
            ]}
          />,
        ]}
        showDeleteButton={perms.canDelete}
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={t('app.kuaicaiwu.common.confirmBatchDelete')}
        deleteConfirmDescription={(count) => t(`${P}.batchDeleteConfirm`, { count })}
        showImportButton={perms.canAction?.('import') ?? false}
        importHeaders={fundTransferImportTemplate.importHeaders}
        importExampleRow={fundTransferImportTemplate.importExampleRow}
        importColumnOptions={fundTransferImportTemplate.importColumnOptions}
        importFieldMap={fundTransferImportTemplate.importHeaderMap}
        onImport={async (data) => {
          if (!data || data.length < 2) {
            messageApi.warning(t('app.kuaicaiwu.common.importEmpty'));
            return;
          }
          const headers = (data[0] || []).map((h: unknown) => String(h || '').trim());
          const headerIndexMap = resolveFactoryImportHeaderIndexMap(
            headers,
            fundTransferImportTemplate.importHeaderMap,
          );
          if (
            headerIndexMap.transferDate === undefined
            || headerIndexMap.transferType === undefined
            || headerIndexMap.paymentMethod === undefined
            || headerIndexMap.amount === undefined
          ) {
            messageApi.error(t(`${P}.importHeaderError`));
            return;
          }
          const resolveAccountId = (codeOrName: string | undefined) => {
            const key = String(codeOrName || '').trim();
            if (!key) return undefined;
            const acc = bankAccounts.find(
              (a) => a.account_code === key || a.account_name === key,
            );
            return acc?.id;
          };
          const importRows = data.slice(2).filter((row: unknown[]) =>
            row?.some((c) => c != null && String(c).trim() !== ''),
          );
          const items: FundTransferCreateData[] = [];
          for (const row of importRows) {
            const transferDate = formatDateTime(
              row[headerIndexMap.transferDate],
              'YYYY-MM-DD',
            );
            const typeLabel = String(row[headerIndexMap.transferType] ?? '').trim();
            const transferType =
              FUND_TRANSFER_TYPE_BY_LABEL[typeLabel]
              || (['internal', 'external_out', 'external_in'].includes(typeLabel)
                ? (typeLabel as FundTransferType)
                : undefined);
            const paymentMethod = String(row[headerIndexMap.paymentMethod] ?? '').trim() as FundTransferPaymentMethod;
            const amount = Number(row[headerIndexMap.amount]);
            if (!transferDate || !transferType || !paymentMethod || !(amount > 0)) continue;
            if (!FUND_TRANSFER_PAYMENT_METHODS.includes(paymentMethod)) continue;
            const fromId = resolveAccountId(
              headerIndexMap.fromAccount !== undefined
                ? String(row[headerIndexMap.fromAccount] ?? '')
                : '',
            );
            const toId = resolveAccountId(
              headerIndexMap.toAccount !== undefined
                ? String(row[headerIndexMap.toAccount] ?? '')
                : '',
            );
            items.push({
              transfer_date: transferDate,
              transfer_type: transferType,
              payment_method: paymentMethod,
              amount,
              from_bank_account_id: fromId,
              to_bank_account_id: toId,
              external_account_name:
                headerIndexMap.externalAccountName !== undefined
                  ? pickSearchString(row[headerIndexMap.externalAccountName])
                  : undefined,
              external_bank_name:
                headerIndexMap.externalBankName !== undefined
                  ? pickSearchString(row[headerIndexMap.externalBankName])
                  : undefined,
              external_account_number:
                headerIndexMap.externalAccountNumber !== undefined
                  ? pickSearchString(row[headerIndexMap.externalAccountNumber])
                  : undefined,
              notes:
                headerIndexMap.notes !== undefined && row[headerIndexMap.notes]
                  ? String(row[headerIndexMap.notes]).trim() || undefined
                  : undefined,
            });
          }
          if (items.length === 0) {
            messageApi.warning(t('app.kuaicaiwu.common.importNoValidRows'));
            return;
          }
          const result = await importInChunksViaPerItemCreate({
            items,
            createOne: (item) => fundTransferService.create(item),
            title: t(`${P}.importTitle`),
            chunkSize: 50,
            concurrency: 4,
          });
          if (result.successCount > 0) {
            messageApi.success(t(`${P}.importSuccess`, { count: result.successCount }));
            actionRef.current?.reload();
          }
          if (result.failureCount > 0) {
            messageApi.warning(
              t('app.kuaicaiwu.common.importPartialFail', { count: result.failureCount }),
            );
          }
        }}
        toolBarActions={[
          <UniBatchMenuButton
            key="fund-transfer-submit"
            selectedRowKeys={selectedRowKeys}
            menuItems={fundTransferToolbarAuditMenus.submitItems}
            buttonText={t('common.submit')}
          />,
          <UniBatchMenuButton
            key="fund-transfer-audit"
            selectedRowKeys={selectedRowKeys}
            menuItems={fundTransferToolbarAuditMenus.auditItems}
            buttonText={t('components.uniAction.audit')}
          />,
        ]}
        toolBarActionsAfterDelete={[
          <UniBatchMenuButton
            key="fund-transfer-batch"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('components.uniBatch.batchActions')}
            menuItems={fundTransferToolbarBatchMenuItems}
            appendAuditDetail={false}
          />,
        ]}
        rightToolBarActionsBeforeExport={[
          <UniCapabilityBatchButton
            key="fund-transfer-print"
            selectedRowKeys={selectedRowKeys}
            selectedRecords={selectedRecordsForBatch}
            capabilityKey="print"
            permAllowed={Boolean(perms.canPrint)}
            batchAllowed={(records, perm) =>
              Boolean(perm) && records.some((record) => record.capabilities?.print?.allowed === true)
            }
            onRunSelected={(ids) => {
              openPrint({
                documentType: 'fund_transfer',
                documentId: ids[0],
                documentIds: ids,
              });
            }}
            labels={{
              single: t('components.uniAction.print'),
              batch: t('components.uniAction.print'),
            }}
            icon={<PrinterOutlined />}
            size="medium"
          />,
        ]}
        request={async (params, sort, _filter, searchFormValues) => {
          const { current, pageSize } = params;
          const range = searchFormValues?.transfer_date_range as [string, string] | undefined;
          const sortField = sort && Object.keys(sort)[0];
          const sortOrder = sortField ? sort[sortField] : undefined;
          try {
            const res = await fundTransferService.list({
              skip: ((current || 1) - 1) * (pageSize || 20),
              limit: pageSize || 20,
              keyword: pickSearchString(searchFormValues?.keyword),
              transfer_code: pickSearchString(searchFormValues?.transfer_code),
              transfer_type: searchFormValues?.transfer_type as FundTransferType | undefined,
              status: pickSearchString(searchFormValues?.status),
              transfer_date_start: range?.[0],
              transfer_date_end: range?.[1],
              sort_field: sortField,
              sort_order: sortOrder === 'ascend' ? 'ascend' : sortOrder === 'descend' ? 'descend' : undefined,
            });
            return { data: res.items || [], success: true, total: res.total || 0 };
          } catch (error: unknown) {
            const err = error as { message?: string };
            messageApi.error(err?.message || t('app.kuaicaiwu.common.loadListFailed'));
            return { data: [], success: false, total: 0 };
          }
        }}
      />

      <DetailDrawerTemplate
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        width={DRAWER_CONFIG.STANDARD_WIDTH}
        title={detailRecord?.transfer_code || t(`${P}.detailTitle`)}
        loading={detailLoading}
        extra={
          detailRecord ? (
            <DetailDrawerActions
              actions={[
                {
                  key: 'print',
                  visible: Boolean(perms.canPrint) && detailRecord.id != null,
                  render: (
                    <Button
                      {...rowActionKind('print')}
                      icon={<PrinterOutlined />}
                      onClick={() =>
                        openPrint({
                          documentType: 'fund_transfer',
                          documentId: detailRecord.id,
                        })
                      }
                    >
                      {t('components.uniAction.print')}
                    </Button>
                  ),
                },
                {
                  key: 'workflow',
                  visible: true,
                  render: (
                    <UniWorkflowActions
                      record={detailRecord}
                      entityType={FUND_TRANSFER_ENTITY}
                      auditNodeKey={FUND_TRANSFER_ENTITY}
                      workflowAuditEnabled={fundTransferAuditEnabled}
                      resourcePrefix={FUND_TRANSFER_RESOURCE}
                      entityName={t(`${P}.entityName`)}
                      statusField="status"
                      reviewStatusField="review_status"
                      draftStatuses={['草稿', 'draft']}
                      pendingStatuses={['待审核']}
                      approvedStatuses={['已审核']}
                      rejectedStatuses={['已驳回', '驳回']}
                      theme="default"
                      size="middle"
                      onSuccess={() => void loadDetail(detailRecord.id)}
                    />
                  ),
                },
                {
                  key: 'confirm',
                  visible:
                    detailRecord.status === 'Draft' &&
                    isReviewApproved(detailRecord) &&
                    Boolean(perms.canAction?.('audit')),
                  render: (
                    <ActionConfirmPopconfirm
                      title={t(`${P}.confirmTitle`)}
                      description={t(`${P}.confirmContent`, { code: detailRecord.transfer_code })}
                      onConfirm={() => executeConfirm(detailRecord)}
                    >
                      <Button {...rowActionKind('audit')} onClick={(e) => e.stopPropagation()}>
                        {t('common.confirm')}
                      </Button>
                    </ActionConfirmPopconfirm>
                  ),
                },
                {
                  key: 'edit',
                  visible:
                    detailRecord.status === 'Draft' &&
                    !isReviewApproved(detailRecord) &&
                    String(detailRecord.review_status || '').trim() !== 'SUBMITTED' &&
                    !isPendingReviewStatus(String(detailRecord.review_status || '')) &&
                    perms.canUpdate,
                  render: (
                    <Button {...rowActionKind('update')} onClick={() => openEdit(detailRecord)}>
                      {t('common.edit')}
                    </Button>
                  ),
                },
                {
                  key: 'unconfirm',
                  visible:
                    detailRecord.status === 'Confirmed' && Boolean(perms.canAction?.('revoke')),
                  render: (
                    <Button {...rowActionKind('revoke')} onClick={() => void executeUnconfirm(detailRecord)}>
                      {t(`${P}.unconfirm`)}
                    </Button>
                  ),
                },
                {
                  key: 'void',
                  visible: detailRecord.status === 'Draft' && Boolean(perms.canAction?.('revoke')),
                  render: (
                    <ActionConfirmPopconfirm
                      title={t(`${P}.voidTitle`)}
                      description={t(`${P}.voidContent`, { code: detailRecord.transfer_code })}
                      onConfirm={() => executeCancel(detailRecord)}
                    >
                      <Button {...rowActionKind('revoke')} onClick={(e) => e.stopPropagation()}>
                        {t('app.kuaicaiwu.common.void')}
                      </Button>
                    </ActionConfirmPopconfirm>
                  ),
                },
                {
                  key: 'delete',
                  visible:
                    perms.canDelete &&
                    (detailRecord.status === 'Draft' || detailRecord.status === 'Cancelled'),
                  render: (
                    <ActionConfirmPopconfirm
                      title={t(`${P}.deleteTitle`)}
                      description={t(`${P}.deleteContent`, { code: detailRecord.transfer_code })}
                      okType="danger"
                      onConfirm={() => executeDelete(detailRecord)}
                    >
                      <Button danger {...rowActionKind('delete')} onClick={(e) => e.stopPropagation()}>
                        {t('common.delete')}
                      </Button>
                    </ActionConfirmPopconfirm>
                  ),
                },
              ]}
            />
          ) : null
        }
      >
        {detailRecord ? (
          <Descriptions column={2} size="small">
            <Descriptions.Item label={t(`${P}.col.date`)}>
              {detailRecord.transfer_date
                ? formatDateTime(detailRecord.transfer_date, 'YYYY-MM-DD')
                : '—'}
            </Descriptions.Item>
            <Descriptions.Item label={t('common.status')}>
              {renderDocumentStatusTag(detailRecord.status, detailRecord.status)}
            </Descriptions.Item>
            <Descriptions.Item label={t(`${P}.col.transferType`)}>
              {transferTypeLabel(detailRecord.transfer_type, t)}
            </Descriptions.Item>
            <Descriptions.Item label={t(`${P}.col.paymentMethod`)}>
              {detailRecord.payment_method || '—'}
            </Descriptions.Item>
            <Descriptions.Item label={t(`${P}.col.amount`)}>
              {formatCurrencyAmount(detailRecord.amount)} {detailRecord.currency}
            </Descriptions.Item>
            <Descriptions.Item label={t(`${P}.col.fromAccount`)}>
              {detailRecord.from_account_name || '—'}
            </Descriptions.Item>
            <Descriptions.Item label={t(`${P}.col.toAccount`)}>
              {detailRecord.to_account_name || '—'}
            </Descriptions.Item>
            {detailRecord.external_account_name ? (
              <>
                <Descriptions.Item label={t(`${P}.field.externalAccountName`)}>
                  {detailRecord.external_account_name}
                </Descriptions.Item>
                <Descriptions.Item label={t(`${P}.field.externalBankName`)}>
                  {detailRecord.external_bank_name || '—'}
                </Descriptions.Item>
                <Descriptions.Item label={t(`${P}.field.externalAccountNumber`)} span={2}>
                  {detailRecord.external_account_number || '—'}
                </Descriptions.Item>
              </>
            ) : null}
            <Descriptions.Item label={t(`${P}.field.notes`)} span={2}>
              {detailRecord.notes || '—'}
            </Descriptions.Item>
          </Descriptions>
        ) : null}
      </DetailDrawerTemplate>
    </ListPageTemplate>
    {fundTransferAuditModal}
    {PrintModal}
    </>
  );
};

export default FundTransfersPage;
