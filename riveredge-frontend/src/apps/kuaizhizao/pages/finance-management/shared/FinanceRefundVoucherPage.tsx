/**
 * 收款退款 / 付款退款共享列表页
 */
import React, { useCallback, useEffect, useMemo, useRef, useState, type Key } from 'react';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import {
  ProForm,
  ProFormDatePicker,
  ProFormDigit,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Modal, Spin, Alert, Table, Empty, Form } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { UniTable } from '../../../../../components/uni-table';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
import { ListPageTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { getAntdModal } from '../../../../../utils/antdAppApis';
import { FinanceVoucherDetailDrawer } from '../shared/FinanceVoucherDetailDrawer';
import {
  financeAmountDigitFieldProps,
  financeColFull,
  financeColHalf,
  financeFormGridProps,
} from '../../../utils/financeFormLayout';
import {
  UniPullQueryModal,
  renderPullQueryReviewStatus,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import { loadFinancePullCandidatePage } from './loadFinancePullCandidatePage';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniBatchMenuButton,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { buildKuaicaiwuPullCreateMenuItems, getKuaicaiwuDocumentAction } from '../../../constants/financeDocumentActionRegistry';
import { getStatusDisplay, isPendingReviewStatus } from '../../../constants/documentStatus';
import { financeRefundCapabilityReasonMessage } from '../../../utils/financeRefundCapabilityMessages';
import { getFinanceVoucherLifecycle } from '../../../utils/financeLifecycle';
import {
  buildVoucherStatusEnum,
  formatPaymentMethod,
  getPaymentMethodOptions,
  assertBankAccountForPaymentMethod,
  BANK_TRANSFER_PAYMENT_METHOD,
} from '../../../utils/financeSharedOptions';
import {
  LedgerAccountFormFields,
  resolveFinanceVoucherReferenceNote,
} from '../../../components/LedgerAccountFormFields';
import { formatSettlementType } from '../../../utils/financeUiLabels';
import { formatDateTime, formatCurrencyAmount } from '../../../../../utils/format';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import {
  financeDocCodePartnerSearchColumns,
  financeDocCreatedUpdatedColumns,
  FINANCE_DOC_PINNED_STATUS_FIELD,
  resolveReceiptListParams,
  resolvePaymentListParams,
} from '../../../utils/financeListCore';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { rowActionKind, rowActionLabelKeep } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { bankAccountService, type BankAccount } from '../../../services/finance/bank-account';
import { apiRequest } from '../../../../../services/api';
import {
  receiptRefundService,
  type ReceiptRefundPullCandidate,
  type ReceiptRefundPullPreview,
  RECEIPT_REFUND_RESOURCE,
} from '../../../services/finance/receipt-refund';
import {
  paymentRefundService,
  type PaymentRefundPullCandidate,
  type PaymentRefundPullPreview,
  PAYMENT_REFUND_RESOURCE,
} from '../../../services/finance/payment-refund';
import type { ReceiptVoucher } from '../../../services/finance/receipt';
import type { PaymentVoucher } from '../../../services/finance/payment';
import {
  buildFinanceVoucherLinkHandlers,
  useFinanceVoucherDetail,
} from '../../../components/FinanceVoucherDetailProvider';

type RefundMode = 'receipt-refund' | 'payment-refund';
type RefundVoucher = ReceiptVoucher | PaymentVoucher;
type PullCandidate = ReceiptRefundPullCandidate | PaymentRefundPullCandidate;

function refundReviewRaw(record: RefundVoucher): string {
  return String((record as ReceiptVoucher).review_status || '').trim();
}

function refundReviewEditable(record: RefundVoucher): boolean {
  const raw = refundReviewRaw(record);
  return raw === '' || raw === '草稿' || raw === 'draft' || raw === '驳回' || raw === 'rejected' || raw === '已驳回';
}

function refundReviewApproved(record: RefundVoucher): boolean {
  return (record as ReceiptVoucher).audit?.phase === 'approved';
}

type Props = {
  mode: RefundMode;
  columnPersistenceId: string;
};

const CONFIG = {
  'receipt-refund': {
    ns: 'app.kuaicaiwu.receiptRefund',
    resource: RECEIPT_REFUND_RESOURCE,
    partnerLabelKey: 'app.kuaicaiwu.common.customer',
    partnerIdField: 'customer_id' as const,
    partnerNameField: 'customer_name' as const,
    codeField: 'receipt_code',
    sourceCodeField: 'receipt_code' as const,
    dateField: 'receipt_date',
    pullCapabilityKey: 'pull_receipt_refund',
    pullActionKey: 'receipt_refund.pull_from_receipt' as const,
    noteDirection: 'receivable' as const,
    resolveListParams: resolveReceiptListParams,
    list: receiptRefundService.list,
    get: receiptRefundService.get,
    create: receiptRefundService.create,
    confirm: receiptRefundService.confirm,
    unconfirm: receiptRefundService.unconfirm,
    syncBank: receiptRefundService.syncBank,
    cancel: receiptRefundService.cancel,
    listPullCandidates: receiptRefundService.listPullCandidates,
    previewPull: receiptRefundService.previewPull,
    previewPullMulti: receiptRefundService.previewPullMulti,
    voucherKind: 'receipt' as const,
  },
  'payment-refund': {
    ns: 'app.kuaicaiwu.paymentRefund',
    resource: PAYMENT_REFUND_RESOURCE,
    partnerLabelKey: 'app.kuaicaiwu.common.supplier',
    partnerIdField: 'supplier_id' as const,
    partnerNameField: 'supplier_name' as const,
    codeField: 'payment_code',
    sourceCodeField: 'payment_code' as const,
    dateField: 'payment_date',
    pullCapabilityKey: 'pull_payment_refund',
    pullActionKey: 'payment_refund.pull_from_payment' as const,
    noteDirection: 'payable' as const,
    resolveListParams: resolvePaymentListParams,
    list: paymentRefundService.list,
    get: paymentRefundService.get,
    create: paymentRefundService.create,
    confirm: paymentRefundService.confirm,
    unconfirm: paymentRefundService.unconfirm,
    syncBank: paymentRefundService.syncBank,
    cancel: paymentRefundService.cancel,
    listPullCandidates: paymentRefundService.listPullCandidates,
    previewPull: paymentRefundService.previewPull,
    previewPullMulti: paymentRefundService.previewPullMulti,
    voucherKind: 'payment' as const,
  },
};

const FinanceRefundVoucherPage: React.FC<Props> = ({ mode, columnPersistenceId }) => {
  const cfg = CONFIG[mode];
  const NS = cfg.ns;
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { openFinanceVoucherDetail } = useFinanceVoucherDetail();
  const voucherLinkHandlers = useMemo(
    () =>
      buildFinanceVoucherLinkHandlers({
        openVoucher: openFinanceVoucherDetail,
        navigate,
      }),
    [navigate, openFinanceVoucherDetail],
  );
  const actionRef = useRef<ActionType>();
  const tableRowsRef = useRef<RefundVoucher[]>([]);
  const lastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const filterSourceIdRef = useRef<number | null>(null);
  const [filterSourceId, setFilterSourceId] = useState<number | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const perms = useResourcePermissions(cfg.resource);
  const refundEntityType = mode === 'receipt-refund' ? 'receipt_refund' : 'payment_refund';
  const refundEntityName =
    mode === 'receipt-refund'
      ? t('app.kuaicaiwu.menu.finance-management.receipt-refunds')
      : t('app.kuaicaiwu.menu.finance-management.payment-refunds');
  const refundAuditEnabled = useAuditRequired(refundEntityType, false);
  const paymentMethodOptions = useMemo(() => getPaymentMethodOptions(t), [t]);

  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [partnerOptions, setPartnerOptions] = useState<{ label: string; value: number }[]>([]);
  const [pullPreviewOpen, setPullPreviewOpen] = useState(false);
  const [pullPreviewLoading, setPullPreviewLoading] = useState(false);
  const [pullPreviewData, setPullPreviewData] = useState<
    ReceiptRefundPullPreview | PaymentRefundPullPreview | null
  >(null);
  const [pullPreviewSourceIds, setPullPreviewSourceIds] = useState<number[]>([]);
  const [pullSubmitting, setPullSubmitting] = useState(false);
  const [pullForm] = Form.useForm();
  const pullCloseRef = useRef<(() => void) | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailRecord, setDetailRecord] = useState<RefundVoucher | null>(null);

  useEffect(() => {
    const partnerPath =
      mode === 'receipt-refund'
        ? '/apps/master-data/supply-chain/customers'
        : '/apps/master-data/supply-chain/suppliers';
    void apiRequest<unknown>(partnerPath, { params: { limit: 1000, is_active: true } }).then((res) => {
      const list = Array.isArray(res) ? res : (res as { data?: unknown[]; items?: unknown[] })?.data ?? (res as { items?: unknown[] })?.items ?? [];
      setPartnerOptions(
        (Array.isArray(list) ? list : []).map((p: Record<string, unknown>) => ({
          label: String(p.name || p.customer_name || p.supplier_name || p.code || p.id),
          value: Number(p.id),
        })),
      );
    });
    void bankAccountService.list({ limit: 200, is_active: true }).then((res) => setBankAccounts(res.data || []));
  }, [mode]);

  const resetPull = () => {
    setPullPreviewOpen(false);
    setPullPreviewData(null);
    setPullPreviewSourceIds([]);
    pullForm.resetFields();
  };

  const openPullPreview = async (sourceIdsInput: number | number[]) => {
    const sourceIds = (Array.isArray(sourceIdsInput) ? sourceIdsInput : [sourceIdsInput])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!sourceIds.length) return;

    setPullPreviewOpen(true);
    setPullPreviewLoading(true);
    setPullPreviewData(null);
    setPullPreviewSourceIds(sourceIds);
    try {
      const data =
        sourceIds.length === 1
          ? await cfg.previewPull(sourceIds[0])
          : await cfg.previewPullMulti(sourceIds);
      setPullPreviewData(data);
      const maxPush =
        Number(
          (data as { max_push_total?: number }).max_push_total ??
            (data.items || []).reduce(
              (sum, row) => sum + Number(row.max_push_quantity ?? 0),
              0,
            ),
        ) || 0;
      const dateKey = cfg.dateField;
      pullForm.setFieldsValue({
        source_code: data.source_code,
        [cfg.partnerIdField]: data[cfg.partnerIdField as keyof typeof data],
        [cfg.partnerNameField]: data[cfg.partnerNameField as keyof typeof data],
        total_amount: maxPush > 0 ? maxPush : undefined,
        [dateKey]: dayjs(),
        payment_method: BANK_TRANSFER_PAYMENT_METHOD,
        notes: t(`${NS}.defaultNote`, { code: data.source_code }),
      });
    } catch (e) {
      messageApi.error(getApiErrorMessage(e, t(`${NS}.loadSourceFailed`)));
      resetPull();
    } finally {
      setPullPreviewLoading(false);
    }
  };

  useEffect(() => {
    const state = location.state as {
      pullSourceId?: number;
      pullSourceIds?: number[];
      filterSourceId?: number;
    } | null;
    const filterId = Number(state?.filterSourceId);
    if (Number.isFinite(filterId) && filterId > 0) {
      filterSourceIdRef.current = filterId;
      setFilterSourceId(filterId);
      navigate(location.pathname, { replace: true, state: null });
      messageApi.info(t(`${NS}.filterBySourceHint`));
      actionRef.current?.reload();
      return;
    }
    const idsFromState = Array.isArray(state?.pullSourceIds)
      ? state!.pullSourceIds!
      : state?.pullSourceId
        ? [Number(state.pullSourceId)]
        : [];
    const sourceIds = idsFromState
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!sourceIds.length) return;
    void openPullPreview(sourceIds);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate, messageApi, t, NS]);

  const isPullSelectable = useCallback(
    (record: PullCandidate) => {
      const cap = record.capabilities as Record<string, { allowed?: boolean }> | undefined;
      return cap?.[cfg.pullCapabilityKey]?.allowed !== false;
    },
    [cfg.pullCapabilityKey],
  );

  const pullAction = getKuaicaiwuDocumentAction(cfg.pullActionKey);
  const capabilityNs =
    mode === 'receipt-refund' ? 'app.kuaicaiwu.receiptRefund' : 'app.kuaicaiwu.paymentRefund';

  const pullQueryScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullQuery = useUniPullQuery<PullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: (record) => !isPullSelectable(record),
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullSelectable,
          (api) => cfg.listPullCandidates(api),
        );
      } catch (e) {
        messageApi.error(getApiErrorMessage(e, t(`${NS}.loadSourceFailed`)));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const selectedIds = rows
        .filter((x) => keys.some((k) => String(k) === String(x.id)))
        .map((x) => Number(x.id))
        .filter((id) => Number.isFinite(id) && id > 0);
      if (!selectedIds.length) {
        messageApi.warning(t(`${NS}.selectSource`));
        return;
      }
      const partnerField = cfg.partnerIdField;
      const partnerIds = new Set(
        rows
          .filter((x) => selectedIds.includes(Number(x.id)))
          .map((x) => Number((x as Record<string, unknown>)[partnerField] ?? 0))
          .filter((id) => id > 0),
      );
      if (partnerIds.size > 1) {
        messageApi.warning(t(`${NS}.samePartnerRequired`));
        return;
      }
      pullCloseRef.current?.();
      await openPullPreview(selectedIds);
    },
  });
  pullCloseRef.current = pullQuery.closeModal;

  const handlePullSubmit = async (values: Record<string, unknown>) => {
    if (!pullPreviewData || !pullPreviewSourceIds.length) return false;
    if (pullPreviewData.has_blocking_issues) return false;
    try {
      assertBankAccountForPaymentMethod(values.payment_method as string, values.bank_account_id, t);
    } catch (e: unknown) {
      messageApi.warning((e as Error).message);
      return false;
    }
    const maxPush =
      Number(
        (pullPreviewData as { max_push_total?: number }).max_push_total ??
          (pullPreviewData.items || []).reduce(
            (sum, row) => sum + Number(row.max_push_quantity ?? 0),
            0,
          ),
      ) || 0;
    const totalAmount = Number(values.total_amount) || 0;
    if (totalAmount <= 0 || totalAmount > maxPush) {
      messageApi.warning(t(`${NS}.amountExceedMax`, { max: formatCurrencyAmount(maxPush) }));
      return false;
    }
    setPullSubmitting(true);
    try {
      const dateKey = cfg.dateField;
      const payload = {
        [cfg.partnerIdField]: Number(
          pullPreviewData[cfg.partnerIdField as keyof typeof pullPreviewData] ||
            values[cfg.partnerIdField],
        ),
        [cfg.partnerNameField]: String(
          pullPreviewData[cfg.partnerNameField as keyof typeof pullPreviewData] ||
            values[cfg.partnerNameField] ||
            '',
        ),
        total_amount: totalAmount,
        [dateKey]: formatDateTime(values[dateKey] || dayjs(), 'YYYY-MM-DD'),
        payment_method: values.payment_method,
        bank_account_id: values.bank_account_id,
        bank_account: resolveFinanceVoucherReferenceNote(
          bankAccounts,
          values.payment_method as string,
          values.bank_account_id,
          values.bank_account as string,
        ),
        notes: String(values.notes ?? '').trim(),
        attachments: normalizeDocumentAttachments(values.attachments),
        source_type: mode === 'receipt-refund' ? 'receipt' : 'payment',
        source_id: pullPreviewSourceIds[0],
        source_ids: pullPreviewSourceIds,
      };
      await cfg.create(payload as never);
      messageApi.success(t(`${NS}.createSuccess`));
      resetPull();
      actionRef.current?.reload();
      return true;
    } catch (e) {
      messageApi.error(getApiErrorMessage(e, t('common.createFailed')));
      return false;
    } finally {
      setPullSubmitting(false);
    }
  };

  const openDetail = async (record: RefundVoucher) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setDetailRecord(null);
    try {
      const detail = await cfg.get(record.id);
      setDetailRecord(detail);
    } catch (e) {
      setDetailError(getApiErrorMessage(e, t(`${NS}.loadDetailFailed`)));
    } finally {
      setDetailLoading(false);
    }
  };

  const executeConfirm = async (record: RefundVoucher) => {
    try {
          await cfg.confirm(record.id);
          messageApi.success(t(`${NS}.confirmSuccess`));
    actionRef.current?.reload();
          if (detailRecord?.id === record.id) void openDetail(record);
        } catch (e) {
          messageApi.error(getApiErrorMessage(e, t(`${NS}.confirmFailed`)));
        }
  };

  const executeCancel = async (record: RefundVoucher) => {
    try {
          await cfg.cancel(record.id);
          messageApi.success(t(`${NS}.cancelSuccess`));
    actionRef.current?.reload();
        } catch (e) {
          messageApi.error(getApiErrorMessage(e, t(`${NS}.cancelFailed`)));
        }
  };

  const executeUnconfirm = async (record: RefundVoucher) => {
    try {
      await cfg.unconfirm(record.id);
      messageApi.success(t(`${NS}.unconfirmSuccess`));
      actionRef.current?.reload();
      if (detailRecord?.id === record.id) void openDetail(record);
    } catch (e) {
      messageApi.error(getApiErrorMessage(e, t(`${NS}.unconfirmFailed`)));
    }
  };

  const executeSyncBank = async (record: RefundVoucher) => {
    try {
      await cfg.syncBank(record.id);
      messageApi.success(t(`${NS}.syncBankSuccess`));
      actionRef.current?.reload();
      if (detailRecord?.id === record.id) void openDetail(record);
    } catch (e) {
      messageApi.error(getApiErrorMessage(e, t(`${NS}.syncBankFailed`)));
    }
  };

  const handleBatchConfirm = async (keys: Key[]) => {
    try {
      let done = 0;
      for (const key of keys) {
        const row = tableRowsRef.current.find((item) => Number(item.id) === Number(key));
        if (row && !refundReviewApproved(row)) {
          messageApi.warning(t(`${NS}.confirmRequiresApproved`));
          continue;
        }
        await cfg.confirm(Number(key));
        done += 1;
      }
      if (done > 0) {
        messageApi.success(t(`${NS}.batchConfirmed`, { count: done }));
      }
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (e) {
      messageApi.error(getApiErrorMessage(e, t('app.kuaicaiwu.common.batchConfirmFailed')));
    }
  };

  const handleBatchCancel = async (keys: Key[]) => {
    try {
      for (const key of keys) {
        await cfg.cancel(Number(key));
      }
      messageApi.success(t(`${NS}.batchVoided`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (e) {
      messageApi.error(getApiErrorMessage(e, t('app.kuaicaiwu.common.batchVoidFailed')));
    }
  };

  const openPullCreate = useCallback(() => {
    if (!perms.canCreate) return;
    pullQuery.openModal();
  }, [perms.canCreate, pullQuery]);

  const refundAuditApi = mode === 'receipt-refund' ? receiptRefundService : paymentRefundService;
  const {
    runAction: runRefundAuditBatch,
    auditModal: refundAuditModal,
  } = useAuditBatchRunner<RefundVoucher>({
    permGates: perms,
    handlers: {
      approve: (id) => refundAuditApi.approve(id),
      revoke: (id) => refundAuditApi.revoke(id),
      withdraw: (id) => refundAuditApi.withdraw(id),
    },
    onBatchComplete: () => {
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    },
    auditEntity: {
      entityType: refundEntityType,
      entityName: refundEntityName,
    },
  });

  const refundToolbarAuditMenus = useMemo(() => {
    const selected = tableRowsRef.current.filter((row) => selectedRowKeys.includes(row.id));
    const reviewOf = (row: RefundVoucher) => refundReviewRaw(row);
    const allowed = (row: RefundVoucher, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      records: RefundVoucher[],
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
          onClick: () => run(submitRows, 'submit', canSubmit, (id) => refundAuditApi.commit(id)),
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
              (id) => refundAuditApi.withdraw(id),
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
              (id) => refundAuditApi.submitForReview(id),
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
        commit: (id) => refundAuditApi.commit(id),
        submitReview: (id) => refundAuditApi.submitForReview(id),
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
          void runRefundAuditBatch(
            'approve',
            approveRows.map((row) => Number(row.id)),
            approveRows,
            refundAuditEnabled,
          ),
      },
      {
        key: 'withdraw-review',
        label: t(`${NS}.toolbar.withdrawReview`),
        disabled: !selected.some(
          (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'withdraw_submit'),
        ),
        onClick: () =>
          run(
            selected.filter(
              (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'withdraw_submit'),
            ),
            'withdraw_submit',
            Boolean(perms.canAction?.('submit')),
            (id) => refundAuditApi.withdraw(id),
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
            (id) => refundAuditApi.revoke(id),
          ),
      },
    ];
    return { submitItems, auditItems };
  }, [
    selectedRowKeys,
    t,
    messageApi,
    perms,
    NS,
    refundAuditApi,
    runRefundAuditBatch,
    refundAuditEnabled,
  ]);

  const batchMenuItems = useMemo(
    () => [
      ...(perms.canAction?.('audit')
        ? [
            {
              key: 'batch-confirm',
              label: t(`${NS}.confirmAction`),
              requireConfirm: true,
              confirmTitle: (count: number) => t(`${NS}.batchConfirmTitle`, { count }),
              confirmDescription: t(`${NS}.batchConfirmDesc`),
              onClick: handleBatchConfirm,
            },
          ]
        : []),
      ...(perms.canAction?.('revoke')
        ? [
            {
              key: 'batch-cancel',
              label: t('app.kuaicaiwu.common.batchVoid'),
              requireConfirm: true,
              confirmTitle: (count: number) => t(`${NS}.batchVoidTitle`, { count }),
              confirmDescription: t(`${NS}.batchVoidDesc`),
              onClick: handleBatchCancel,
            },
          ]
        : []),
    ],
    [NS, perms, t, mode],
  );

  const handleConfirm = (record: RefundVoucher) => {
    getAntdModal().confirm({
      title: t(`${NS}.confirmTitle`),
      content: t(`${NS}.confirmContent`, {
        code: (record as Record<string, string>)[cfg.codeField],
      }),
      onOk: () => executeConfirm(record),
    });
  };

  const handleCancel = (record: RefundVoucher) => {
    getAntdModal().confirm({
      title: t(`${NS}.cancelTitle`),
      content: t(`${NS}.cancelContent`, {
        code: (record as Record<string, string>)[cfg.codeField],
      }),
      onOk: () => executeCancel(record),
    });
  };

  const canRepairBankFlow = useCallback(
    (record: RefundVoucher) =>
      Boolean(record.capabilities?.repair_bank_flow?.allowed) &&
      Boolean(perms.canAction?.('audit')),
    [perms],
  );

  const pullPreviewMaxPush =
    Number(
      (pullPreviewData as { max_push_total?: number } | null)?.max_push_total ??
        (pullPreviewData?.items || []).reduce(
          (sum, row) => sum + Number(row.max_push_quantity ?? 0),
          0,
        ),
    ) || 0;
  const formatPullMoney = (v: number) =>
    formatCurrencyAmount(v || 0);

  const pullTableColumns = useMemo(
    () => [
      {
        title: t(`${NS}.pullCol.sourceCode`),
        dataIndex: cfg.sourceCodeField,
        width: 168,
        ellipsis: true,
        render: (_: unknown, row: PullCandidate) =>
          String((row as Record<string, unknown>)[cfg.sourceCodeField] || row.code || '').trim() ||
          '-',
      },
      {
        title: t(cfg.partnerLabelKey),
        dataIndex: cfg.partnerNameField,
        ellipsis: true,
        render: (_: unknown, row: PullCandidate) =>
          String((row as Record<string, unknown>)[cfg.partnerNameField] ?? '').trim() || '-',
      },
      {
        title: t('app.kuaicaiwu.common.businessStatus'),
        dataIndex: 'source_status',
        width: 112,
        align: 'center' as const,
        render: (v: unknown) => {
          const { text, color } = getStatusDisplay(v);
          return text === '-' ? '-' : <MarkerTag color={color}>{text}</MarkerTag>;
        },
      },
      {
        title: t('app.kuaicaiwu.common.reviewStatus'),
        dataIndex: 'review_status',
        width: 112,
        align: 'center' as const,
        render: (v: unknown) => renderPullQueryReviewStatus(t, v),
      },
      {
        title: t(`${NS}.col.date`),
        dataIndex: 'source_date',
        width: 112,
        render: (v: unknown) => (v ? formatDateTime(String(v), 'YYYY-MM-DD') : '-'),
      },
      {
        title: t(`${NS}.pullCol.docAmount`),
        dataIndex: 'amount',
        width: 120,
        align: 'right' as const,
        render: (v: unknown) => formatPullMoney(Number(v || 0)),
      },
      {
        title: t(`${NS}.pullCol.refundedAmount`),
        dataIndex: 'refunded_amount',
        width: 120,
        align: 'right' as const,
        render: (v: unknown) => formatPullMoney(Number(v || 0)),
      },
      {
        title: t(`${NS}.pullCol.refundableAmount`),
        dataIndex: 'remaining_amount',
        width: 120,
        align: 'right' as const,
        render: (v: unknown) => formatPullMoney(Number(v || 0)),
      },
    ],
    [NS, cfg.partnerLabelKey, cfg.partnerNameField, cfg.sourceCodeField, t],
  );

  const columns: ProColumns<RefundVoucher>[] = useMemo(
    () =>
      alignProColumns(
        [
          ...financeDocCodePartnerSearchColumns({
            docCodeLabel: t(`${NS}.col.code`),
            docCodeField: cfg.codeField,
            partnerLabel: t(cfg.partnerLabelKey),
            partnerIdField: cfg.partnerIdField,
            partnerNameField: cfg.partnerNameField,
            partnerOptions,
          }),
          {
            // 有 RemainderFlex：主标识叠列 KeepWidth
            title: t(`${NS}.col.code`),
            key: 'finance_doc_partner_stacked',
            dataIndex: cfg.codeField,
            width: 240,
            minWidth: 240,
            uniTableKeepWidth: true,
            uniTablePrimaryFlex: false,
            resizable: false,
            fixed: 'left',
            hideInSearch: true,
            sorter: true,
            ellipsis: false,
            render: (_, r) => (
              <UniTableStackedPrimaryCell
                primary={String((r as Record<string, string>)[cfg.partnerNameField] ?? '')}
                secondary={String((r as Record<string, string>)[cfg.codeField] ?? '')}
                onSecondaryClick={() => openDetail(r)}
              />
            ),
          },
          {
            title: t(`${NS}.col.amount`),
            dataIndex: 'total_amount',
            valueType: 'money',
            align: 'right',
            width: 130,
            minWidth: 130,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${NS}.col.date`),
            key: cfg.dateField === 'receipt_date' ? 'finance_receipt_date' : 'finance_payment_date',
            dataIndex: cfg.dateField,
            valueType: 'date',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${NS}.col.date`),
            dataIndex: `${cfg.dateField}_range`,
            valueType: 'dateRange',
            hideInTable: true,
            formItemProps: formDateRangeFormItemProps,
          },
          {
            title: t(`${NS}.col.paymentMethod`),
            dataIndex: 'payment_method',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, record) => formatPaymentMethod(record.payment_method, t),
          },
          {
            title: t(`${NS}.col.settlementType`),
            dataIndex: 'settlement_type',
            ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
            hideInSearch: true,
            render: (_, record) => (
              <MarkerTag color="orange">{formatSettlementType(record.settlement_type, t)}</MarkerTag>
            ),
          },
          {
            // 备注长短不一：唯一 RemainderFlex
            title: t('common.remark'),
            dataIndex: 'notes',
            minWidth: 160,
            uniTableRemainderFlex: true,
            uniTablePrimaryFlex: true,
            resizable: false,
            hideInSearch: true,
            ellipsis: true,
            render: (_, record) => (record as { notes?: string }).notes || '—',
          },
          {
            title: t('common.status'),
            dataIndex: 'status',
            hideInTable: true,
            valueEnum: buildVoucherStatusEnum(t),
          },
          ...financeDocCreatedUpdatedColumns<RefundVoucher>(t),
          {
            title: t('app.kuaicaiwu.common.lifecycle'),
            key: 'lifecycle',
            fixed: 'right',
            hideInSearch: true,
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
              ];
              if (
                record.status === 'Draft'
                && refundReviewApproved(record)
                && perms.canAction?.('audit')
              ) {
                acts.push(
                  <ActionConfirmPopconfirm title={t(`${NS}.confirmTitle`)} description={t(`${NS}.confirmContent`, { code: (record as Record<string, string>)[cfg.codeField] })} onConfirm={() => executeConfirm(record)}>
              <Button
                key="cf"
                {...rowActionKind('audit')}
                {...rowActionLabelKeep()}
                onClick={(e) => e.stopPropagation()}
              >
                {t(`${NS}.confirmAction`)}
              </Button>
            </ActionConfirmPopconfirm>,
                );
              }
              if (
                record.status === 'Draft'
                && refundReviewEditable(record)
                && perms.canAction?.('revoke')
              ) {
                acts.push(
                  <ActionConfirmPopconfirm title={t(`${NS}.cancelTitle`)} description={t(`${NS}.cancelContent`, { code: (record as Record<string, string>)[cfg.codeField] })} onConfirm={() => executeCancel(record)}>
              <Button
                key="ca"
                {...rowActionKind('obsolete')}
                {...rowActionLabelKeep()}
                onClick={(e) => e.stopPropagation()}
              >
                {t(`${NS}.voidAction`)}
              </Button>
            </ActionConfirmPopconfirm>,
                );
              }
              if (record.status === 'Confirmed' && perms.canAction?.('revoke')) {
                acts.push(
                  <ActionConfirmPopconfirm
                    key="unconfirm"
                    title={t(`${NS}.unconfirmTitle`)}
                    description={t(`${NS}.unconfirmContent`, {
                      code: (record as Record<string, string>)[cfg.codeField],
                    })}
                    onConfirm={() => executeUnconfirm(record)}
                  >
                    <Button
                      key="uc"
                      {...rowActionKind('revoke')}
                      {...rowActionLabelKeep()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {t(`${NS}.unconfirm`)}
                    </Button>
                  </ActionConfirmPopconfirm>,
                );
              }
              if (canRepairBankFlow(record)) {
                acts.push(
                  <ActionConfirmPopconfirm
                    key="sync-bank"
                    title={t(`${NS}.syncBankTitle`)}
                    description={t(`${NS}.syncBankContent`, {
                      code: (record as Record<string, string>)[cfg.codeField],
                    })}
                    onConfirm={() => executeSyncBank(record)}
                  >
                    <Button
                      {...rowActionKind('audit')}
                      {...rowActionLabelKeep()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {t(`${NS}.syncBank`)}
                    </Button>
                  </ActionConfirmPopconfirm>,
                );
              }
              return acts;
            },
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      ),
    [t, cfg, partnerOptions, perms, openDetail, executeConfirm, executeCancel, executeUnconfirm, executeSyncBank, canRepairBankFlow, NS, mode],
  );


  return (
    <>
    <ListPageTemplate helpViewConfig={undefined}>
      {filterSourceId != null ? (
        <Alert
          style={{ marginBottom: 12 }}
          type="info"
          showIcon
          title={t(`${NS}.filterBySourceAlert`)}
          action={
            <Button
              size="small"
              type="link"
              onClick={() => {
                filterSourceIdRef.current = null;
                setFilterSourceId(null);
                actionRef.current?.reload();
              }}
            >
              {t(`${NS}.clearSourceFilter`)}
            </Button>
          }
        />
      ) : null}
      <UniTable<RefundVoucher>
        actionRef={actionRef}
        columnPersistenceId={columnPersistenceId}
        columns={columns}
        rowKey="id"
        showAdvancedSearch
        pinnedTabsField={FINANCE_DOC_PINNED_STATUS_FIELD}
        enableRowSelection={
          Boolean(perms.canAction?.('audit'))
          || Boolean(perms.canAction?.('revoke'))
          || Boolean(perms.canAction?.('submit'))
        }
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        showCreateButton={false}
        createButtonText={t(`${NS}.createTitle`)}
        onCreate={perms.canCreate ? openPullCreate : undefined}
        toolBarActions={[
          <UniBatchMenuButton
            key={`${mode}-submit`}
            selectedRowKeys={selectedRowKeys}
            buttonText={t('common.submit')}
            menuItems={refundToolbarAuditMenus.submitItems}
          />,
          <UniBatchMenuButton
            key={`${mode}-audit`}
            selectedRowKeys={selectedRowKeys}
            buttonText={t('components.uniAction.audit')}
            menuItems={refundToolbarAuditMenus.auditItems}
          />,
        ]}
        toolBarActionsAfterDelete={
          batchMenuItems.length
            ? [
                <UniBatchMenuButton
                  key="refund-batch-actions"
                  selectedRowKeys={selectedRowKeys}
                  buttonText={t('components.uniBatch.batchActions')}
                  menuItems={batchMenuItems}
                />,
              ]
            : undefined
        }
        toolBarRender={() =>
          perms.canCreate
            ? [
                <UniPullCreateToolbar
                  key="create-refund-with-pull"
                  compactKey="create-refund-with-pull"
                  createIcon={<PlusOutlined />}
                  createLabel={t(`${NS}.createTitle`)}
                  onCreate={openPullCreate}
                  menuItems={[
                    ...buildKuaicaiwuPullCreateMenuItems([
                      {
                        key: cfg.pullActionKey,
                        actionKey: cfg.pullActionKey,
                        onClick: () => pullQuery.openModal(),
                      },
                    ]),
                    ...(mode === 'receipt-refund'
                      ? [
                          { key: 'copy-divider', type: 'divider' as const },
                          {
                            key: 'copy-selected',
                            label: t(`${NS}.copySelectedCreate`),
                            disabled: selectedRowKeys.length !== 1,
                            onClick: () => {
                              void (async () => {
                                const row = tableRowsRef.current.find((item) =>
                                  selectedRowKeys.includes(item.id),
                                );
                                if (!row) return;
                                try {
                                  const detail = await receiptRefundService.get(row.id);
                                  const fromLinks = (detail.source_vouchers || [])
                                    .map((item) => Number(item.id))
                                    .filter((id) => id > 0);
                                  const sourceIds = fromLinks.length
                                    ? fromLinks
                                    : detail.source_voucher_id
                                      ? [Number(detail.source_voucher_id)]
                                      : [];
                                  if (!sourceIds.length) {
                                    messageApi.warning(t(`${NS}.selectSource`));
                                    return;
                                  }
                                  await openPullPreview(sourceIds);
                                } catch (e) {
                                  messageApi.error(
                                    getApiErrorMessage(e, t(`${NS}.loadSourceFailed`)),
                                  );
                                }
                              })();
                            },
                          },
                        ]
                      : []),
                  ]}
                />,
              ]
            : []
        }
        request={async (params, sort, _filter, searchFormValues) => {
          const sourceId = filterSourceIdRef.current;
          const listParams = {
            ...cfg.resolveListParams(searchFormValues, sort),
            ...(sourceId != null ? { source_id: sourceId } : {}),
          };
          lastListParamsRef.current = listParams;
          const res = await cfg.list(listParams as never);
          return { data: res.items || [], success: true, total: res.total || 0 };
        }}
      />

      <UniPullQueryModal<PullCandidate>
        open={pullQuery.open}
        title={pullAction.label}
        onCancel={pullQuery.closeModal}
        onOk={() => {
          void pullQuery.handleConfirm();
        }}
        rowKey="id"
        columns={pullTableColumns}
        dataSource={pullQuery.dataSource}
        loading={pullQuery.loading}
        confirmLoading={pullQuery.confirmLoading}
        selectionType={pullQuery.selectionType}
        selectedRowKeys={pullQuery.selectedRowKeys}
        selectedRows={pullQuery.selectedRows}
        onSelectedRowKeysChange={pullQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullQuery.isRowDisabled}
        getRowLabel={(row) =>
          String((row as Record<string, unknown>)[cfg.sourceCodeField] || row.code || row.id)
        }
        searchDraft={pullQuery.searchDraft}
        onSearchDraftChange={pullQuery.setSearchDraft}
        onSearchApply={pullQuery.handleSearchApply}
        onSearchClear={pullQuery.handleSearchClear}
        appliedKeyword={pullQuery.appliedKeyword}
        searchPlaceholder={t(`${NS}.pullSearchPlaceholder`)}
        page={pullQuery.page}
        pageSize={pullQuery.pageSize}
        total={pullQuery.total}
        onPageChange={pullQuery.handlePageChange}
        scopeOptions={pullQuery.scopeOptions}
        scope={pullQuery.scope}
        onScopeChange={pullQuery.handleScopeChange}
        pullQuery={pullQuery.pullQuery}
        okText={t('common.next')}
      />

      <Modal
        title={pullAction.label}
        open={pullPreviewOpen}
        onCancel={resetPull}
        destroyOnHidden
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        okText={pullAction.targetLabel}
        cancelText={t('common.cancel')}
        confirmLoading={pullSubmitting}
        okButtonProps={{
          disabled:
            pullPreviewLoading ||
            !pullPreviewData ||
            !!pullPreviewData?.has_blocking_issues ||
            pullPreviewMaxPush <= 0,
        }}
        onOk={() => pullForm.submit()}
      >
        {pullPreviewLoading ? (
          <div
            style={{
              minHeight: 120,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
            }}
          >
            <Spin />
            <div style={{ color: 'var(--ant-color-primary)' }}>
              {t('app.kuaizhizao.salesOrder.loadingPreview')}
            </div>
          </div>
        ) : pullPreviewData ? (
          <div>
            <p style={{ marginBottom: 12, fontWeight: 500 }}>{pullPreviewData.summary}</p>
            {pullPreviewData.has_blocking_issues && pullPreviewData.blocking_reason ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                title={financeRefundCapabilityReasonMessage(
                  capabilityNs,
                  pullPreviewData.blocking_reason,
                  t,
                )}
              />
            ) : null}
            {pullPreviewData.items?.length ? (
              <Table
                size="small"
                dataSource={pullPreviewData.items}
                rowKey={(row) => String(row.item_id)}
                pagination={false}
                scroll={{ x: 720 }}
                columns={[
                  { title: t(`${NS}.pullCol.sourceCode`), dataIndex: 'source_code', width: 140, ellipsis: true },
                  {
                    title: t(cfg.partnerLabelKey),
                    dataIndex: mode === 'receipt-refund' ? 'customer_name' : 'supplier_name',
                    width: 160,
                    ellipsis: true,
                  },
                  {
                    title: t(`${NS}.pullCol.docAmount`),
                    dataIndex: 'quantity',
                    align: 'right',
                    width: 120,
                    render: (v: number) => formatPullMoney(v),
                  },
                  {
                    title: t(`${NS}.pullCol.refundedAmount`),
                    dataIndex: 'pushed_quantity',
                    align: 'right',
                    width: 120,
                    render: (v: number) => formatPullMoney(v),
                  },
                  {
                    title: t(`${NS}.pullCol.refundableAmount`),
                    dataIndex: 'max_push_quantity',
                    align: 'right',
                    width: 120,
                    render: (v: number) => formatPullMoney(v),
                  },
                ]}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
            {!pullPreviewData.has_blocking_issues && pullPreviewMaxPush > 0 ? (
              <ProForm
                key={`pull-refund-${pullPreviewSourceIds.join('-')}`}
                form={pullForm}
                submitter={false}
                onFinish={handlePullSubmit}
                layout="vertical"
                {...financeFormGridProps}
              >
                <ProFormText name="source_code" label={t(`${NS}.pullCol.sourceCode`)} readonly colProps={financeColHalf} />
                <ProFormText name={cfg.partnerIdField} hidden />
                <ProFormText name={cfg.partnerNameField} label={t(cfg.partnerLabelKey)} readonly colProps={financeColHalf} />
                <ProFormDigit
                  name="total_amount"
                  label={t(`${NS}.col.amount`)}
                  min={0.01}
                  rules={[{ required: true }]}
                  fieldProps={financeAmountDigitFieldProps}
                  colProps={financeColHalf}
                />
                <ProFormDatePicker
                  name={cfg.dateField}
                  label={t(`${NS}.col.date`)}
                  rules={[{ required: true }]}
                  fieldProps={{ style: { width: '100%' } }}
                  colProps={financeColHalf}
                />
                <ProFormSelect
                  name="payment_method"
                  label={t(`${NS}.col.paymentMethod`)}
                  options={paymentMethodOptions}
                  rules={[{ required: true }]}
                  colProps={financeColHalf}
                />
                <LedgerAccountFormFields
                  accounts={bankAccounts}
                  accountLabel={t(`${NS}.bankAccount`)}
                  noteLabel={t(`${NS}.bankAccountNote`)}
                  acceptanceNoteDirection={cfg.noteDirection}
                  partnerFieldName={cfg.partnerIdField}
                />
                <ProFormTextArea name="notes" label={t('common.remark')} fieldProps={{ rows: 3 }} colProps={financeColFull} />
                <DocumentAttachmentsField
                  category={mode === 'receipt-refund' ? 'receipt_attachments' : 'payment_attachments'}
                />
              </ProForm>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <FinanceVoucherDetailDrawer
        kind={cfg.voucherKind}
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setDetailRecord(null);
        }}
        loading={detailLoading}
        error={detailError}
        record={detailRecord}
        onRetry={detailRecord ? () => openDetail(detailRecord) : undefined}
        bankAccountLabel={t(`${NS}.bankAccount`)}
        linkHandlers={voucherLinkHandlers}
        isRefund
        extra={
          detailRecord ? (
            <>
              {detailRecord.status === 'Draft'
              && refundReviewApproved(detailRecord)
              && perms.canAction?.('audit') ? (
                <Button
                  {...rowActionKind('audit')}
                  {...rowActionLabelKeep()}
                  onClick={() => handleConfirm(detailRecord)}
                >
                  {t(`${NS}.confirmAction`)}
                </Button>
              ) : null}
              {detailRecord.status === 'Confirmed' && perms.canAction?.('revoke') ? (
                <ActionConfirmPopconfirm
                  title={t(`${NS}.unconfirmTitle`)}
                  description={t(`${NS}.unconfirmContent`, {
                    code: (detailRecord as Record<string, string>)[cfg.codeField],
                  })}
                  onConfirm={() => executeUnconfirm(detailRecord)}
                >
                  <Button
                    {...rowActionKind('revoke')}
                    {...rowActionLabelKeep()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {t(`${NS}.unconfirm`)}
                  </Button>
                </ActionConfirmPopconfirm>
              ) : null}
              {canRepairBankFlow(detailRecord) ? (
                <Button
                  {...rowActionKind('audit')}
                  {...rowActionLabelKeep()}
                  onClick={() => void executeSyncBank(detailRecord)}
                >
                  {t(`${NS}.syncBank`)}
                </Button>
              ) : null}
            </>
          ) : undefined
        }
      />
    </ListPageTemplate>
    {refundAuditModal}
    </>
  );
};

export default FinanceRefundVoucherPage;
