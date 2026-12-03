/**
 * 付款单列表页
 *
 * 记录向供应商支付的款项，可用于核销应付单。
 */
import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import {
  rowActionKind,
  rowActionSettleVoucher,
  rowActionCreateRefund,
  rowActionLabelKeep,
} from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { ActionType, ProColumns } from '@ant-design/pro-components';
import { App, Button, Form, Modal, Space, Spin, theme, Typography } from 'antd';
import { ProForm, ProFormInstance } from '@ant-design/pro-components';
import { ArrowLeftOutlined, CheckCircleOutlined, PlusOutlined, PrinterOutlined, RollbackOutlined } from '@ant-design/icons';
import { apiRequest } from '../../../../../services/api';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UniTable } from '../../../../../components/uni-table';
import {
  UniBatchMenuButton,
  UniCapabilityBatchButton,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DetailDrawerActions,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
  MODAL_CONFIG,
  MODAL_NESTED_ABOVE_PARENT_OFFSET,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import {
  PAYMENT_LIST_PATH,
  paymentCreatePath,
  paymentEditPath,
  type PaymentCopySeedState,
} from './paymentPaths';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { FinanceVoucherDetailDrawer } from '../shared/FinanceVoucherDetailDrawer';
import { resolveAdvancePayeeName } from '../shared/PaymentAdvancePayeeField';
import { PaymentVoucherFormBody } from '../shared/PaymentVoucherFormBody';
import {
  toPaymentRemediationSnapshot,
  VoucherRemediationSettleModal,
  type RemediationVoucherSnapshot,
} from '../shared/VoucherRemediationSettleModal';
import { shouldOpenManualRemediationAfterRepairFailure } from '../shared/financeRemediationSettle';
import { buildPaymentPayablePullQueryColumns } from '../shared/paymentPayablePullQueryColumns';
import {
  mapFormPullLinesToApi,
  mapFormOffsetPrepaymentLinesToApi,
  usePaymentVoucherFormLinePull,
  requirePaymentPullLinesForNormalSettlement,
  validatePaymentPullLinesBeforeSubmit,
  handlePaymentVoucherFormValuesChange,
  applyPaymentHeaderAmountToPullLines,
} from '../shared/usePaymentVoucherFormLinePull';
import { usePaymentVoucherFormPrepaymentOffsetLines } from '../shared/usePaymentVoucherFormPrepaymentOffsetLines';
import { loadUserFormReferenceOptions } from '../../../../../utils/documentFormReferenceLoad';
import { useQuery } from '@tanstack/react-query';
import {
  EMPLOYEE_ADVANCE_PAYMENT_METHOD,
  isEmployeeAdvancePaymentMethod,
  hidesSupplierPayeeAccount,
} from '../../../utils/financeSharedOptions';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import { downloadRecordsAsXlsx } from '../../../../../utils/exportRecordsXlsx';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniPullQueryModal,
  renderPullQueryReviewStatus,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import { loadFinancePullCandidatePage } from '../shared/loadFinancePullCandidatePage';
import dayjs from 'dayjs';
import { getFinanceVoucherLifecycle } from '../../../utils/financeLifecycle';
import {
  PAYMENT_LIST_MAX_LIMIT,
  paymentService,
  type PaymentPullCandidate,
  type PaymentPullPreview,
  type PaymentVoucher,
  type PaymentListParams,
} from '../../../services/finance/payment';
import { buildKuaicaiwuPullCreateMenuItems, getKuaicaiwuDocumentAction } from '../../../constants/financeDocumentActionRegistry';
import {
  buildVoucherStatusEnum,
  formatPaymentMethod,
  getPaymentMethodOptions,
  getPaymentSettlementTypeOptions,
  formatPaymentSettlementType,
  assertBankAccountForPaymentMethod,
  formatBankAccountOptionLabel,
  BANK_TRANSFER_PAYMENT_METHOD,
  isNotePaymentMethod,
  isPrepaymentOffsetPaymentMethod,
  resolvePaymentListDisplayAmounts,
} from '../../../utils/financeSharedOptions';
import { resolveFinanceVoucherReferenceNote } from '../../../components/LedgerAccountFormFields';
import { linkAcceptanceNoteAfterVoucherCreate } from '../../../components/AcceptanceBillLinkFields';
import { financeNoteService, type FinanceNote } from '../../../services/finance/note';
import {
  mapAttachmentsToUploadList,
  normalizeDocumentAttachments,
} from '../../../utils/documentAttachments';
import { bankAccountService, type BankAccount } from '../../../services/finance/bank-account';
import { getStatusDisplay } from '../../../constants/documentStatus';
import { paymentCapabilityReasonMessage } from '../../../utils/paymentCapabilityMessages';
import { formatDateTime, todaySiteDateString } from '../../../../../utils/format';
import {
  resolveDocumentStackedPartyPrimary,
  renderDocumentAmountDisplay,
} from '../../../utils/documentFieldDisplay';
import {
  FINANCE_DOC_PINNED_STATUS_FIELD,
  financeDocCodePartnerSearchColumns,
  financeDocCreatedUpdatedColumns,
  PAYMENT_LIST_AMOUNT_SUMMARY_FIELDS,
  resolvePaymentListParams,
} from '../../../utils/financeListCore';
import { buildUniReportSummaryFooter } from '../../../../../components/uni-report/UniReportSummaryFooter';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { resolveFormListFieldForSubmit } from '../../../../../utils/formListItems';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { renderRefundExecutionMarker } from '../../../utils/financeUiLabels';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { useDocumentFormCommitAndSubmitReview } from '../../../../../hooks/useDocumentFormCommitAndSubmitReview';
import { postSubmitReview } from '../../../../../services/uniAudit';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  buildFinanceVoucherLinkHandlers,
  FinanceVoucherDetailProvider,
  useFinanceVoucherDetail,
} from '../../../components/FinanceVoucherDetailProvider';
import { canCorrectFinanceVoucher, canCreateRefundFromVoucher, isFinanceVoucherCorrectionBlockedByRefund } from '../../../utils/financeVoucherDocType';
import { PAYMENT_REFUND_RESOURCE } from '../../../services/finance/payment-refund';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
type PullPayableCandidate = PaymentPullCandidate;

const P = 'app.kuaicaiwu.payment';
const PAYMENT_RESOURCE = 'kuaicaiwu:payment';
const PAYMENT_ENTITY = 'payment';

function paymentReviewRaw(record: PaymentVoucher): string {
  return String(record.review_status || '').trim();
}

function paymentReviewEditable(record: PaymentVoucher): boolean {
  const raw = paymentReviewRaw(record);
  return raw === '' || raw === '草稿' || raw === 'draft' || raw === '驳回' || raw === 'rejected' || raw === '已驳回';
}

function paymentReviewApproved(record: PaymentVoucher): boolean {
  return record.audit?.phase === 'approved';
}

/** 列表功能区确认/撤回：合成 capabilities（对齐出入库 UniCapabilityBatchButton） */
function withPaymentExecutionCapabilities(row: PaymentVoucher): PaymentVoucher {
  const confirmAllowed = row.status === 'Draft' && paymentReviewApproved(row);
  const unconfirmAllowed = row.status === 'Confirmed' && canCorrectFinanceVoucher(row);
  return {
    ...row,
    capabilities: {
      ...row.capabilities,
      confirm: {
        allowed: confirmAllowed,
        reason: confirmAllowed
          ? undefined
          : row.status === 'Confirmed'
            ? 'payment.confirm.already_confirmed'
            : 'payment.confirm.not_approved',
      },
      unconfirm: {
        allowed: unconfirmAllowed,
        reason: unconfirmAllowed
          ? undefined
          : row.status !== 'Confirmed'
            ? 'payment.unconfirm.not_confirmed'
            : 'payment.unconfirm.blocked_by_refund',
      },
    },
  };
}

const PaymentsPage: React.FC = () => {
  const { message: messageApi } = App.useApp();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const actionRef = useRef<ActionType>();
  const editRouteMatch = location.pathname.match(/\/payments\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/payments/new');
  const isFormPage = isCreatePage || isEditPage;
  const leavePaymentFormPage = useLeaveFormTab(PAYMENT_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [saveAndAuditLoading, setSaveAndAuditLoading] = useState(false);
  const [editingForForm, setEditingForForm] = useState<PaymentVoucher | null>(null);
  const paymentFormRef = useRef<ProFormInstance>();
  const paymentFormLinePull = usePaymentVoucherFormLinePull({ formRef: paymentFormRef });
  const paymentFormOffsetLines = usePaymentVoucherFormPrepaymentOffsetLines({
    formRef: paymentFormRef,
  });
  const commitAfterSaveRef = useRef(false);

  useSubmitShortcut(() => {
    commitAfterSaveRef.current = false;
    paymentFormRef.current?.submit();
  }, isFormPage);
  const lastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const [pullPreviewOpen, setPullPreviewOpen] = useState(false);
  const [pullPreviewLoading, setPullPreviewLoading] = useState(false);
  const [pullPreviewData, setPullPreviewData] = useState<PaymentPullPreview | null>(null);
  const [pullPreviewSourceIds, setPullPreviewSourceIds] = useState<number[]>([]);
  const [pullForm] = Form.useForm();
  const pullFormOffsetLines = usePaymentVoucherFormPrepaymentOffsetLines({
    formRef: { current: pullForm },
  });
  const pullFromPayableCloseRef = useRef<(() => void) | null>(null);
  const pullFromPayableOpenRef = useRef<(() => void) | null>(null);
  const pullFromPaymentApplicationOpenRef = useRef<(() => void) | null>(null);
  const { token } = theme.useToken();
  const pullPreviewZIndex = token.zIndexPopupBase + MODAL_NESTED_ABOVE_PARENT_OFFSET * 2;
  const [pullSubmitting, setPullSubmitting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [supplierOptions, setSupplierOptions] = useState<{ label: string; value: number }[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailRecord, setDetailRecord] = useState<PaymentVoucher | null>(null);
  const [remediationVoucher, setRemediationVoucher] = useState<RemediationVoucherSnapshot | null>(null);
  const [linkedNote, setLinkedNote] = useState<FinanceNote | null>(null);
  const detailRetryIdRef = useRef<number | null>(null);
  const pullFromPayableAction = getKuaicaiwuDocumentAction('payment.pull_from_payable');
  const pullFromPaymentApplicationAction = getKuaicaiwuDocumentAction(
    'payment.pull_from_payment_application',
  );
  const [pullSourceKind, setPullSourceKind] = useState<'payable' | 'payment_application'>('payable');
  const paymentPerms = useResourcePermissions(PAYMENT_RESOURCE);
  const paymentRefundPerms = useResourcePermissions(PAYMENT_REFUND_RESOURCE);
  const paymentAuditEnabled = useAuditRequired(PAYMENT_ENTITY, false);
  const paymentAuditColumn = useMemo(
    () =>
      createListAuditPhaseColumn<PaymentVoucher>({
        t,
        auditEnabled: paymentAuditEnabled,
      }),
    [t, paymentAuditEnabled],
  );
  const handlePaymentAuditBatchSuccess = useCallback(() => {
    setSelectedRowKeys([]);
    actionRef.current?.reload();
  }, []);
  const {
    runAction: runPaymentAuditBatch,
    auditModal: paymentAuditModal,
  } = useAuditBatchRunner<PaymentVoucher>({
    permGates: paymentPerms,
    handlers: {
      approve: (id) => paymentService.approvePayment(id),
      revoke: (id) => paymentService.revokePayment(id),
      withdraw: (id) => paymentService.withdrawPayment(id),
    },
    onBatchComplete: handlePaymentAuditBatchSuccess,
    auditEntity: {
      entityType: PAYMENT_ENTITY,
      entityName: t(`${P}.entityName`),
    },
  });
  const {
    runAfterPersist: runPaymentSaveAndAudit,
    initiatorModal: paymentSaveAndAuditInitiatorModal,
  } = useDocumentFormCommitAndSubmitReview({
    entityType: PAYMENT_ENTITY,
    entityLabel: t(`${P}.entityName`),
    commit: (id) => paymentService.commitPayment(id),
    submitReview: (id, payload) => postSubmitReview(PAYMENT_ENTITY, id, payload),
    onSuccess: () => {
      actionRef.current?.reload();
    },
  });
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const { openFinanceVoucherDetail } = useFinanceVoucherDetail();
  const voucherLinkHandlers = useMemo(
    () =>
      buildFinanceVoucherLinkHandlers({
        openVoucher: openFinanceVoucherDetail,
        navigate,
      }),
    [navigate, openFinanceVoucherDetail],
  );

  const paymentMethodOptions = useMemo(() => getPaymentMethodOptions(t), [t]);
  const paymentSettlementTypeOptions = useMemo(() => getPaymentSettlementTypeOptions(t), [t]);
  const { data: advancePayeeUserOptions = [] } = useQuery({
    queryKey: ['payment-advance-payee-users'],
    queryFn: () => loadUserFormReferenceOptions(),
    staleTime: 60_000,
  });

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiRequest<unknown>('/apps/master-data/supply-chain/suppliers', { params: { limit: 1000, is_active: true } });
        const list = Array.isArray(res) ? res : (res as any)?.data ?? (res as any)?.items ?? [];
        setSupplierOptions((Array.isArray(list) ? list : []).map((s: any) => ({
          label: s.name || s.supplier_name || s.code || String(s.id),
          value: s.id,
        })));
      } catch {
        setSupplierOptions([]);
      }
    };
    load();
    bankAccountService.list({ limit: 200, is_active: true }).then((res) => setBankAccounts(res.data)).catch(() => setBankAccounts([]));
  }, []);

  const resolveBankLabel = (id?: number) => {
    if (!id) return '—';
    const acc = bankAccounts.find((a) => a.id === id);
    return acc ? formatBankAccountOptionLabel(acc) : `#${id}`;
  };

  const loadDetail = useCallback(async (id: number) => {
    setDetailLoading(true);
    setDetailError(null);
    setLinkedNote(null);
    try {
      const record = await paymentService.getPayment(id);
      setDetailRecord(record);
      if (isNotePaymentMethod(record.payment_method)) {
        const noteRes = await financeNoteService.list('payable', { payment_id: id, limit: 1 });
        setLinkedNote(noteRes.data?.[0] ?? null);
      }
    } catch (error) {
      setDetailRecord(null);
      setLinkedNote(null);
      setDetailError(getApiErrorMessage(error, t(`${P}.loadDetailFailed`)));
    } finally {
      setDetailLoading(false);
    }
  }, [t]);

  const openDetail = useCallback((record: PaymentVoucher) => {
    detailRetryIdRef.current = record.id;
    setDetailOpen(true);
    setDetailRecord(null);
    setDetailError(null);
    void loadDetail(record.id);
  }, [loadDetail]);

  const closeDetail = () => {
    setDetailOpen(false);
    setDetailRecord(null);
    setLinkedNote(null);
    setDetailError(null);
  };

  const refreshOpenDetail = () => {
    const id = detailRetryIdRef.current;
    if (detailOpen && id != null) void loadDetail(id);
  };

  const counterpartyFieldsFromForm = (values: Record<string, unknown>) => {
    if (hidesSupplierPayeeAccount(String(values.payment_method ?? ''))) {
      return {
        counterparty_account_name: undefined,
        counterparty_bank_name: undefined,
        counterparty_bank_account: undefined,
      };
    }
    const trimOptional = (key: string) => {
      const text = String(values[key] ?? '').trim();
      return text || undefined;
    };
    return {
      counterparty_account_name: trimOptional('counterparty_account_name'),
      counterparty_bank_name: trimOptional('counterparty_bank_name'),
      counterparty_bank_account: trimOptional('counterparty_bank_account'),
    };
  };

  const advancePayeeFieldsFromForm = (values: Record<string, unknown>) => {
    if (!isEmployeeAdvancePaymentMethod(String(values.payment_method ?? ''))) {
      return { advance_payee_id: undefined, advance_payee_name: undefined };
    }
    const payeeId = Number(values.advance_payee_id);
    return {
      advance_payee_id: Number.isFinite(payeeId) && payeeId > 0 ? payeeId : undefined,
      advance_payee_name: resolveAdvancePayeeName(values.advance_payee_id, advancePayeeUserOptions),
    };
  };

  const buildPullLinesFromToolbarPreview = (
    preview: PaymentPullPreview,
    sourceIds: number[],
    kind: 'payable' | 'payment_application',
    totalAmount: number,
  ) => {
    if (kind === 'payment_application') {
      return [
        {
          source_type: 'payment_application' as const,
          source_id: sourceIds[0],
          source_code: String(preview.source_code ?? sourceIds[0]),
          amount: totalAmount,
        },
      ];
    }
    let left = totalAmount;
    const lines: Array<{
      source_type: 'payable';
      source_id: number;
      source_code?: string;
      amount: number;
    }> = [];
    for (const item of preview.items ?? []) {
      if (left <= 0) break;
      const sourceId = Number(item.item_id ?? 0);
      if (!sourceId) continue;
      const maxPush = Number(item.max_push_quantity ?? 0);
      if (!(maxPush > 0)) continue;
      const amount = Math.min(maxPush, left);
      left -= amount;
      lines.push({
        source_type: 'payable',
        source_id: sourceId,
        source_code: String(item.source_code ?? sourceId),
        amount,
      });
    }
    return lines;
  };

  const syncPaymentFormPullLinesFromHeader = (values: Record<string, unknown>) => {
    const total = Number(values.total_amount);
    const rows = values.pull_lines;
    if (!Array.isArray(rows) || !rows.length || !Number.isFinite(total) || total <= 0) {
      return values;
    }
    return {
      ...values,
      pull_lines: applyPaymentHeaderAmountToPullLines(
        total,
        rows as Record<string, unknown>[],
      ),
    };
  };

  const handleCreate = async (values: any) => {
    values = {
      ...(values as Record<string, unknown>),
      pull_lines: resolveFormListFieldForSubmit(
        paymentFormRef,
        values as Record<string, unknown>,
        'pull_lines',
      ),
    };
    values = syncPaymentFormPullLinesFromHeader(values as Record<string, unknown>);
    const prepayOffset = isPrepaymentOffsetPaymentMethod(values.payment_method);
    if (!prepayOffset) {
      try {
        assertBankAccountForPaymentMethod(values.payment_method, values.bank_account_id, t);
      } catch (e: unknown) {
        messageApi.warning((e as Error).message);
        return false;
      }
    }
    const pullLineError = requirePaymentPullLinesForNormalSettlement(
      values.settlement_type,
      values.pull_lines,
      values.total_amount,
      t,
      values.payment_method,
      values.offset_prepayment_lines,
    );
    if (pullLineError) {
      messageApi.warning(pullLineError);
      return false;
    }
    const pull_lines = mapFormPullLinesToApi(values.pull_lines);
    const offset_prepayment_lines = prepayOffset
      ? mapFormOffsetPrepaymentLinesToApi(values.offset_prepayment_lines)
      : undefined;
    const data = {
      supplier_id: values.supplier_id,
      supplier_name: supplierOptions.find(o => o.value === values.supplier_id)?.label || '',
      total_amount: values.total_amount,
      pull_lines,
      ...(offset_prepayment_lines ? { offset_prepayment_lines } : {}),
      payment_date: formatDateTime(values.payment_date || dayjs(), 'YYYY-MM-DD'),
      payment_method: values.payment_method,
      bank_account_id: prepayOffset ? undefined : values.bank_account_id,
      bank_account: prepayOffset
        ? undefined
        : resolveFinanceVoucherReferenceNote(
            bankAccounts,
            values.payment_method,
            values.bank_account_id,
            values.bank_account,
          ),
      settlement_type: prepayOffset ? 'normal' : values.settlement_type || 'normal',
      notes: values.notes,
      attachments: normalizeDocumentAttachments(values.attachments),
      ...counterpartyFieldsFromForm(values),
      ...advancePayeeFieldsFromForm(values),
    };
    try {
      const created = await paymentService.create(data);
      try {
        await linkAcceptanceNoteAfterVoucherCreate(
          'payable',
          values.note_id,
          created.id,
          'payment',
        );
      } catch (linkError) {
        messageApi.warning(getApiErrorMessage(linkError, t('app.kuaicaiwu.notes.linkFailed')));
      }
      if (commitAfterSaveRef.current) {
        leavePaymentFormPage();
        actionRef.current?.reload();
        try {
          await runPaymentSaveAndAudit(created.id);
        } catch {
          return false;
        }
      } else {
        messageApi.success(t(`${P}.createSuccess`));
        leavePaymentFormPage();
        actionRef.current?.reload();
      }
    } catch (error) {
      messageApi.error(getApiErrorMessage(error, t('common.createFailed')));
      return false;
    } finally {
      commitAfterSaveRef.current = false;
    }
    return true;
  };



  const submitPaymentSaveAndAudit = async () => {
    const inst = paymentFormRef.current;
    if (!inst) return;
    if (isEditPage && !editingForForm) return;
    setSaveAndAuditLoading(true);
    try {
      commitAfterSaveRef.current = true;
      const values = await inst.validateFields();
      const merged = {
        ...(inst.getFieldsValue(true) as Record<string, unknown>),
        ...values,
      };
      if (isCreatePage) {
        await handleCreate(merged);
      } else {
        await handleUpdate(merged);
      }
    } catch {
      commitAfterSaveRef.current = false;
    } finally {
      setSaveAndAuditLoading(false);
    }
  };
  const resetPullPreview = () => {
    setPullPreviewOpen(false);
    setPullPreviewSourceIds([]);
    setPullPreviewData(null);
    pullForm.resetFields();
  };

  const openPullPreview = async (
    sourceIdsInput: number | number[],
    kind: 'payable' | 'payment_application' = 'payable',
    options?: { closeSourceModal?: () => void; reopenSourceModal?: () => void },
  ) => {
    const sourceIds = (Array.isArray(sourceIdsInput) ? sourceIdsInput : [sourceIdsInput])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!sourceIds.length) return;

    options?.closeSourceModal?.();
    setPullSourceKind(kind);
    setPullPreviewOpen(false);
    setPullPreviewLoading(true);
    setPullPreviewData(null);
    setPullPreviewSourceIds(sourceIds);
    const sourceAction =
      kind === 'payment_application' ? pullFromPaymentApplicationAction : pullFromPayableAction;
    const hideLoading = messageApi.loading(t(`${P}.pullPreviewLoading`), 0);
    try {
      const data =
        kind === 'payment_application'
          ? await paymentService.previewPullFromPaymentApplication(sourceIds[0])
          : sourceIds.length === 1
            ? await paymentService.previewPullFromPayable(sourceIds[0])
            : await paymentService.previewPullFromPayables(sourceIds);
      if (data.has_blocking_issues) {
        messageApi.warning(
          paymentCapabilityReasonMessage(data.blocking_reason, t) || t(`${P}.pullPreviewBlocked`),
        );
        resetPullPreview();
        options?.reopenSourceModal?.();
        return;
      }
      const maxPush =
        Number(
          data.max_push_total ??
            (data.items || []).reduce(
              (sum, row) => sum + Number(row.max_push_quantity ?? 0),
              0,
            ),
        ) || 0;
      if (maxPush <= 0) {
        messageApi.warning(t(`${P}.pullNoPayableAmount`));
        resetPullPreview();
        options?.reopenSourceModal?.();
        return;
      }
      setPullPreviewData(data);
      pullForm.setFieldsValue({
        source_code: data.source_code,
        supplier_id: data.supplier_id,
        supplier_name: data.supplier_name,
        total_amount: maxPush > 0 ? maxPush : undefined,
        payment_date: dayjs(),
        payment_method: BANK_TRANSFER_PAYMENT_METHOD,
        settlement_type: 'normal',
        notes: t('app.kuaicaiwu.common.createdFromSourceNote', {
          source: sourceAction.sourceLabel,
          code: data.source_code,
        }),
        counterparty_account_name: data.counterparty_account_name ?? undefined,
        counterparty_bank_name: data.counterparty_bank_name ?? undefined,
        counterparty_bank_account: data.counterparty_bank_account ?? undefined,
        payment_method: data.payment_method ?? BANK_TRANSFER_PAYMENT_METHOD,
        advance_payee_id: data.advance_payee_id ?? undefined,
        advance_payee_name: data.advance_payee_name ?? undefined,
      });
      setPullPreviewOpen(true);
    } catch (e: any) {
      messageApi.error(
        e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
      );
      resetPullPreview();
      options?.reopenSourceModal?.();
    } finally {
      hideLoading();
      setPullPreviewLoading(false);
    }
  };

  const isPullPaymentSelectable = useCallback(
    (record: PullPayableCandidate) => record.capabilities?.pull_payment?.allowed !== false,
    [],
  );

  const pullQueryScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromPayableQuery = useUniPullQuery<PullPayableCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: (record) => !isPullPaymentSelectable(record),
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullPaymentSelectable,
          (api) => paymentService.listPayablePullCandidates(api),
        );
      } catch (e: any) {
        messageApi.error(
          e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
        );
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const selectedIds = rows
        .filter((x) => keys.some((k) => String(k) === String(x.id)))
        .map((x) => Number(x.id))
        .filter((id) => Number.isFinite(id) && id > 0);
      if (!selectedIds.length) {
        messageApi.warning(t(`${P}.selectSource`, { label: pullFromPayableAction.sourceLabel }));
        return;
      }
      const supplierIds = new Set(
        rows
          .filter((x) => selectedIds.includes(Number(x.id)))
          .map((x) => Number(x.supplier_id ?? 0))
          .filter((id) => id > 0),
      );
      if (supplierIds.size > 1) {
        messageApi.warning(t(`${P}.sameSupplierRequired`));
        return;
      }
      await openPullPreview(selectedIds, 'payable', {
        closeSourceModal: () => pullFromPayableCloseRef.current?.(),
        reopenSourceModal: () => pullFromPayableOpenRef.current?.(),
      });
    },
  });
  pullFromPayableCloseRef.current = pullFromPayableQuery.closeModal;
  pullFromPayableOpenRef.current = pullFromPayableQuery.openModal;

  const pullFromPaymentApplicationQuery = useUniPullQuery<PaymentPullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: (record) => record.capabilities?.pull_payment?.allowed === false,
    loadData: async (params) => {
      try {
        const isSelectable = (record: PaymentPullCandidate) =>
          record.capabilities?.pull_payment?.allowed !== false;
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isSelectable,
          (api) => paymentService.listPaymentApplicationPullCandidates(api),
        );
      } catch (e: any) {
        messageApi.error(
          e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
        );
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const selectedIds = rows
        .filter((x) => keys.some((k) => String(k) === String(x.id)))
        .map((x) => Number(x.id))
        .filter((id) => Number.isFinite(id) && id > 0);
      if (!selectedIds.length) {
        messageApi.warning(
          t(`${P}.selectSource`, { label: pullFromPaymentApplicationAction.sourceLabel }),
        );
        return;
      }
      await openPullPreview(selectedIds, 'payment_application', {
        closeSourceModal: () => pullFromPaymentApplicationCloseRef.current?.(),
        reopenSourceModal: () => pullFromPaymentApplicationOpenRef.current?.(),
      });
    },
  });
  const pullFromPaymentApplicationCloseRef = useRef<(() => void) | null>(null);
  pullFromPaymentApplicationCloseRef.current = pullFromPaymentApplicationQuery.closeModal;
  pullFromPaymentApplicationOpenRef.current = pullFromPaymentApplicationQuery.openModal;

  useEffect(() => {
    const pullPayableId = (location.state as { pullPayableId?: number } | null)?.pullPayableId;
    if (!pullPayableId) return;
    void openPullPreview(pullPayableId);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  const handlePullCreateSubmit = async (values: any) => {
    if (!pullPreviewData || !pullPreviewSourceIds.length) return false;
    if (pullPreviewData.has_blocking_issues) return false;
    const prepayOffset = isPrepaymentOffsetPaymentMethod(values.payment_method);
    try {
      assertBankAccountForPaymentMethod(values.payment_method, values.bank_account_id, t);
    } catch (e: unknown) {
      if (!prepayOffset) {
        messageApi.warning((e as Error).message);
        return false;
      }
    }
    const maxPush =
      Number(
        pullPreviewData.max_push_total ??
          (pullPreviewData.items || []).reduce(
            (sum, row) => sum + Number(row.max_push_quantity ?? 0),
            0,
          ),
      ) || 0;
    const totalAmount = Number(values.total_amount) || 0;
    if (totalAmount <= 0) {
      messageApi.warning(t(`${P}.amountMustPositive`));
      return false;
    }
    if (totalAmount > maxPush) {
      messageApi.warning(t(`${P}.pullExceedMax`, { max: formatCurrencyAmount(maxPush) }));
      return false;
    }
    setPullSubmitting(true);
    try {
      const pullAction =
        pullSourceKind === 'payment_application'
          ? pullFromPaymentApplicationAction
          : pullFromPayableAction;
      const pull_lines = buildPullLinesFromToolbarPreview(
        pullPreviewData,
        pullPreviewSourceIds,
        pullSourceKind,
        totalAmount,
      );
      if (!pull_lines.length) {
        messageApi.warning(t(`${P}.pullLines.noNewLines`));
        return false;
      }
      const created = await paymentService.create({
        supplier_id: Number(pullPreviewData.supplier_id || 0),
        supplier_name: pullPreviewData.supplier_name || '',
        pull_lines,
        total_amount: totalAmount,
        payment_date: formatDateTime(values.payment_date || dayjs(), 'YYYY-MM-DD'),
        payment_method: values.payment_method || '银行转账',
        bank_account_id: prepayOffset ? undefined : values.bank_account_id,
        bank_account: prepayOffset
          ? undefined
          : resolveFinanceVoucherReferenceNote(
              bankAccounts,
              values.payment_method,
              values.bank_account_id,
              values.bank_account,
            ),
        settlement_type: prepayOffset ? 'normal' : values.settlement_type || 'normal',
        ...(prepayOffset
          ? {
              offset_prepayment_lines:
                mapFormOffsetPrepaymentLinesToApi(values.offset_prepayment_lines) ?? [],
            }
          : {}),
        notes:
          String(values.notes ?? '').trim() ||
          t('app.kuaicaiwu.common.createdFromSourceNote', {
            source: pullAction.sourceLabel,
            code: pullPreviewData.source_code,
          }),
        require_payment_voucher: Boolean(pullPreviewData.require_payment_voucher),
        attachments: normalizeDocumentAttachments(values.attachments),
        ...counterpartyFieldsFromForm(values),
        ...advancePayeeFieldsFromForm(values),
      });
      if (pullSourceKind === 'payable') {
        try {
          await linkAcceptanceNoteAfterVoucherCreate(
            'payable',
            values.note_id,
            created.id,
            'payment',
          );
        } catch (linkError) {
          messageApi.warning(getApiErrorMessage(linkError, t('app.kuaicaiwu.notes.linkFailed')));
        }
      }
      messageApi.success(t(`${P}.pullCreateSuccess`, { target: pullAction.targetLabel }));
      resetPullPreview();
      actionRef.current?.reload();
      return true;
    } catch (e: any) {
      messageApi.error(
        e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t('common.createFailed'),
      );
      return false;
    } finally {
      setPullSubmitting(false);
    }
  };

  const paymentHasAttachments = (record: PaymentVoucher) => {
    const list = Array.isArray(record.attachments) ? record.attachments : [];
    return list.length > 0;
  };

  const executeConfirm = async (record: PaymentVoucher) => {
    if (record.require_payment_voucher && !paymentHasAttachments(record)) {
      messageApi.warning(t(`${P}.requirePaymentVoucherMissing`));
      return;
    }
    try {
      let pullLines = record.pull_lines;
      let offsetPrepaymentLines = record.offset_prepayment_lines;
      if (
        String(record.settlement_type || 'normal') === 'normal' &&
        ((!pullLines || pullLines.length === 0) ||
          (isPrepaymentOffsetPaymentMethod(record.payment_method) &&
            (!offsetPrepaymentLines || offsetPrepaymentLines.length === 0)))
      ) {
        const detail = await paymentService.getPayment(record.id);
        pullLines = detail.pull_lines;
        offsetPrepaymentLines = detail.offset_prepayment_lines;
      }
      const pullGateError = requirePaymentPullLinesForNormalSettlement(
        record.settlement_type,
        pullLines?.map((line) => ({
          sourceType: line.source_type,
          paymentAmount: line.amount,
          maxAmount: line.max_amount,
        })),
        Number(record.total_amount ?? 0),
        t,
        record.payment_method,
        offsetPrepaymentLines?.map((line) => ({
          prepaymentPaymentId: line.prepayment_payment_id,
          offsetAmount: line.amount,
        })),
      );
      if (pullGateError) {
        messageApi.warning(pullGateError);
        return;
      }
      await paymentService.confirmPayment(record.id);
      messageApi.success(t(`${P}.confirmSuccess`));
      actionRef.current?.reload();
      refreshOpenDetail();
    } catch (e: any) {
      messageApi.error(
        e?.response?.data?.detail?.message ||
          e?.response?.data?.detail ||
          e?.message ||
          t('common.operationFailed'),
      );
      // 过账中途失败时库内状态可能已变，刷新避免界面仍显示草稿
      actionRef.current?.reload();
      refreshOpenDetail();
    }
  };

  const executeCancelVoucher = async (record: PaymentVoucher) => {
    try {
          await paymentService.cancelPayment(record.id);
          messageApi.success(t(`${P}.voidSuccess`));
    actionRef.current?.reload();
          refreshOpenDetail();
        } catch (e: any) {
          messageApi.error(e?.message || t('common.operationFailed'));
        }
  };

  const executeRepairSettle = async (record: PaymentVoucher) => {
    try {
      await paymentService.repairSettlement(record.id);
      messageApi.success(t(`${P}.repairSettleSuccess`));
      actionRef.current?.reload();
      refreshOpenDetail();
    } catch (e: unknown) {
      const msg = getApiErrorMessage(e, t('common.operationFailed'));
      if (shouldOpenManualRemediationAfterRepairFailure(msg, 'payment')) {
        try {
          const detail = await paymentService.getPayment(record.id);
          const snap = toPaymentRemediationSnapshot(detail);
          if (snap) {
            setRemediationVoucher(snap);
            messageApi.info(t(`${P}.repairSettleManualFallback`));
            return;
          }
        } catch {
          // fall through
        }
      }
      messageApi.error(msg);
    }
  };

  const executeUnconfirm = async (record: PaymentVoucher) => {
    try {
      await paymentService.unconfirmPayment(record.id);
      messageApi.success(t(`${P}.unconfirmSuccess`));
      actionRef.current?.reload();
      refreshOpenDetail();
    } catch (e: any) {
      messageApi.error(e?.message || t('common.operationFailed'));
    }
  };

  const executeDelete = async (record: PaymentVoucher) => {
    try {
      await paymentService.deletePayment(record.id);
      messageApi.success(t('common.deleteSuccess'));
      actionRef.current?.reload();
      if (detailRetryIdRef.current === record.id) closeDetail();
    } catch (e: any) {
      messageApi.error(e?.message || t('common.operationFailed'));
    }
  };

  const openEdit = (record: PaymentVoucher) => {
    navigate(paymentEditPath(record.id));
  };

  const handleUpdate = async (values: any) => {
    if (!editingForForm) return false;
    values = {
      ...(values as Record<string, unknown>),
      pull_lines: resolveFormListFieldForSubmit(
        paymentFormRef,
        values as Record<string, unknown>,
        'pull_lines',
      ),
    };
    values = syncPaymentFormPullLinesFromHeader(values as Record<string, unknown>);
    const prepayOffset = isPrepaymentOffsetPaymentMethod(values.payment_method);
    if (!prepayOffset) {
      try {
        assertBankAccountForPaymentMethod(values.payment_method, values.bank_account_id, t);
      } catch (e: unknown) {
        messageApi.warning((e as Error).message);
        return false;
      }
    }
    if (editingForForm.status === 'Draft') {
      const pullLineError = requirePaymentPullLinesForNormalSettlement(
        values.settlement_type,
        values.pull_lines,
        values.total_amount,
        t,
        values.payment_method,
        values.offset_prepayment_lines,
      );
      if (pullLineError) {
        messageApi.warning(pullLineError);
        return false;
      }
    } else {
      const pullLineError = validatePaymentPullLinesBeforeSubmit(values.pull_lines, values.total_amount, t);
      if (pullLineError) {
        messageApi.warning(pullLineError);
        return false;
      }
    }
    try {
      await paymentService.updatePayment(editingForForm.id, {
        supplier_id: values.supplier_id,
        supplier_name: supplierOptions.find((o) => o.value === values.supplier_id)?.label || '',
        total_amount: values.total_amount,
        ...(editingForForm.status === 'Draft'
          ? {
              pull_lines: mapFormPullLinesToApi(values.pull_lines) ?? [],
              ...(prepayOffset
                ? {
                    offset_prepayment_lines:
                      mapFormOffsetPrepaymentLinesToApi(values.offset_prepayment_lines) ?? [],
                  }
                : {}),
            }
          : {}),
        payment_date: formatDateTime(values.payment_date || dayjs(), 'YYYY-MM-DD'),
        payment_method: values.payment_method,
        bank_account_id: prepayOffset ? undefined : values.bank_account_id,
        bank_account: prepayOffset
          ? undefined
          : resolveFinanceVoucherReferenceNote(
              bankAccounts,
              values.payment_method,
              values.bank_account_id,
              values.bank_account,
            ),
        settlement_type: prepayOffset ? 'normal' : values.settlement_type || 'normal',
        notes: values.notes,
        attachments: normalizeDocumentAttachments(values.attachments),
        ...counterpartyFieldsFromForm(values),
        ...advancePayeeFieldsFromForm(values),
      });
      if (commitAfterSaveRef.current) {
        leavePaymentFormPage();
        actionRef.current?.reload();
        refreshOpenDetail();
        try {
          await runPaymentSaveAndAudit(editingForForm.id);
        } catch {
          return false;
        }
      } else {
        messageApi.success(t('common.updateSuccess'));
        leavePaymentFormPage();
        actionRef.current?.reload();
        refreshOpenDetail();
      }
      return true;
    } catch (e: any) {
      messageApi.error(getApiErrorMessage(e, t('common.updateFailed')));
      return false;
    } finally {
      commitAfterSaveRef.current = false;
    }
  };



  const handleBatchDelete = async (keys: React.Key[]) => {
    try {
      for (const key of keys) {
        await paymentService.deletePayment(Number(key));
      }
      messageApi.success(t(`${P}.batchDeleted`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('common.deleteFailed'));
    }
  };

  const handleBatchCancel = async (keys: React.Key[]) => {
    try {
      for (const key of keys) {
      await paymentService.cancelPayment(Number(key));
      }
      messageApi.success(t(`${P}.batchVoided`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaicaiwu.common.batchVoidFailed'));
    }
  };

  const pullTableColumns = useMemo(() => buildPaymentPayablePullQueryColumns(t), [t]);
  const paymentApplicationPullTableColumns = useMemo(
    () => buildPaymentPayablePullQueryColumns(t, { includeExpectedPaymentDate: true }),
    [t],
  );

  const pullPreviewMaxPush =
    Number(
      pullPreviewData?.max_push_total ??
        (pullPreviewData?.items || []).reduce(
          (sum, row) => sum + Number(row.max_push_quantity ?? 0),
          0,
        ),
    ) || 0;
  const formatPullMoney = (v: number) =>
    formatCurrencyAmount(v || 0);

  const tableRowsRef = useRef<PaymentVoucher[]>([]);
  const [paymentTableRows, setPaymentTableRows] = useState<PaymentVoucher[]>([]);
  const [paymentFilterAmountTotals, setPaymentFilterAmountTotals] = useState<
    Record<string, number> | undefined
  >(undefined);
  const paymentAmountTotalsRequestRef = useRef(0);
  const selectedPaymentsForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is PaymentVoucher => row != null),
    [selectedRowKeys],
  );

  const handleBatchCreateRefund = async (keys: React.Key[]) => {
    if (!paymentRefundPerms.canCreate) {
      messageApi.warning(t('app.kuaicaiwu.payment.batchRefundNoPermission'));
      return;
    }
    const ids = keys.map((k) => Number(k)).filter((id) => Number.isFinite(id) && id > 0);
    if (ids.length < 1) {
      messageApi.warning(t('app.kuaicaiwu.payment.batchRefundSelectRequired'));
      return;
    }
    const rows = tableRowsRef.current.filter((r) => ids.includes(Number(r.id)));
    if (!rows.length) {
      messageApi.warning(t('app.kuaicaiwu.payment.batchRefundRowsMissing'));
      return;
    }
    const supplierIds = new Set(rows.map((r) => Number(r.supplier_id || 0)).filter((id) => id > 0));
    if (supplierIds.size > 1) {
      messageApi.warning(t('app.kuaicaiwu.payment.batchRefundSameSupplier'));
      return;
    }
    const ineligible = rows.filter((r) => !canCreateRefundFromVoucher(r, 'payment'));
    if (ineligible.length) {
      messageApi.warning(t('app.kuaicaiwu.payment.batchRefundIneligible'));
      return;
    }
    navigate('/apps/kuaicaiwu/finance-management/payment-refunds', {
      state: { pullSourceIds: ids },
    });
    setSelectedRowKeys([]);
  };

  const paymentToolbarAuditMenus = useMemo(() => {
    const selected = tableRowsRef.current.filter((row) => selectedRowKeys.includes(row.id));
    const reviewOf = (row: PaymentVoucher) => paymentReviewRaw(row);
    const allowed = (row: PaymentVoucher, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      records: PaymentVoucher[],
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
    const canSubmit = Boolean(paymentPerms.canAction?.('submit'));
    const submitRows = selected.filter((row) => allowed(row, 'submit'));
    const submitDisabled = selected.length > 0 && !(canSubmit && submitRows.length > 0);
    const reloadAfterSubmit = () => {
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    };
    const submitItems: UniBatchMenuItem[] = [
      {
        key: 'submit',
        label: t('common.submit'),
        disabled: submitDisabled,
        onClick: () => run(submitRows, 'submit', canSubmit, (id) => paymentService.commitPayment(id)),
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
            (id) => paymentService.withdrawPayment(id),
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
            (id) => paymentService.submitPaymentForReview(id),
            t(`${P}.toolbar.submitReviewNotAllowed`),
          ),
      },
    ];
    const documentCommitAndSubmitReview = {
      disabled: submitDisabled,
      commitRecords: submitRows,
      permAllowed: canSubmit,
      commit: (id: number) => paymentService.commitPayment(id),
      submitReview: (id: number) => paymentService.submitPaymentForReview(id),
      onSuccess: reloadAfterSubmit,
    };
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
          void runPaymentAuditBatch(
            'approve',
            approveRows.map((row) => Number(row.id)),
            approveRows,
            paymentAuditEnabled,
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
            Boolean(paymentPerms.canAction?.('submit')),
            (id) => paymentService.withdrawPayment(id),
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
            Boolean(paymentPerms.canAction?.('revoke')),
            (id) => paymentService.revokePayment(id),
          ),
      },
    ];
    return { submitItems, auditItems, documentCommitAndSubmitReview };
  }, [selectedRowKeys, t, messageApi, paymentPerms, paymentAuditEnabled, runPaymentAuditBatch]);

  const batchMenuItems = useMemo(() => [
    {
      key: 'batch-create-refund',
      label: t('app.kuaicaiwu.payment.batchCreateRefund'),
      onClick: handleBatchCreateRefund,
    },
    {
      key: 'batch-cancel',
      label: t('app.kuaicaiwu.common.batchVoid'),
      requireConfirm: true,
      confirmTitle: (count: number) => t(`${P}.batchVoidTitle`, { count }),
      confirmDescription: t(`${P}.batchVoidDesc`),
      onClick: handleBatchCancel,
    },
  ], [t, paymentRefundPerms.canCreate, paymentPerms.canAction]);

  const paymentToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...paymentToolbarAuditMenus.submitItems,
      { key: 'payment-batch-div-audit', label: '—', disabled: true, onClick: () => {} },
      ...paymentToolbarAuditMenus.auditItems,
      { key: 'payment-batch-div-ops', label: '—', disabled: true, onClick: () => {} },
      ...batchMenuItems,
    ],
    [batchMenuItems, paymentToolbarAuditMenus.auditItems, paymentToolbarAuditMenus.submitItems],
  );

  const reloadPaymentListAfterCapability = useCallback(() => {
    setSelectedRowKeys([]);
    actionRef.current?.reload();
  }, []);

  const columns: ProColumns<PaymentVoucher>[] = useMemo(() => [
    ...financeDocCodePartnerSearchColumns({
      docCodeLabel: t(`${P}.col.code`),
      docCodeField: 'payment_code',
      partnerLabel: t('app.kuaicaiwu.common.supplier'),
      partnerIdField: 'supplier_id',
      partnerNameField: 'supplier_name',
      partnerOptions: supplierOptions,
    }),
    {
      // 有 RemainderFlex：主标识叠列 KeepWidth
      title: t(`${P}.col.code`),
      key: 'finance_doc_partner_stacked',
      dataIndex: 'payment_code',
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
        const party = resolveDocumentStackedPartyPrimary(PAYMENT_RESOURCE, r);
        return (
          <UniTableStackedPrimaryCell
            primary={party?.primary ?? String(r.supplier_name ?? '')}
            primaryContent={party?.primaryContent}
            secondary={String(r.payment_code ?? '')}
            onSecondaryClick={() => openDetail(r)}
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
      title: t(`${P}.settlementType.label`),
      key: 'finance_payment_settlement_type',
      dataIndex: 'settlement_type',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      hideInSearch: true,
      render: (_, record) => {
        const raw = String(record.settlement_type || 'normal');
        const color =
          raw === 'prepayment' ? 'blue' : raw === 'refund' ? 'orange' : ('default' as const);
        return (
          <MarkerTag color={color}>
            {formatPaymentSettlementType(record.settlement_type, t)}
          </MarkerTag>
        );
      },
    },
    {
      title: t(`${P}.col.linkedPayableTotal`),
      key: 'linked_payable_total_amount',
      dataIndex: 'linked_payable_total_amount',
      align: 'right',
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_, record) => {
        const total = record.linked_payable_total_amount;
        if (total == null || !(Number(total) > 0)) {
          return '—';
        }
        const remaining = record.linked_payable_remaining_amount;
        const remainingMasked =
          remaining != null && Number.isFinite(Number(remaining))
            ? renderDocumentAmountDisplay(remaining, PAYMENT_RESOURCE, 'remaining_amount')
            : null;
        // 金额脱敏时 renderDocumentAmountDisplay 返回 React 元素，不能用 t() 插值（会变 [object Object]）
        const remainingNode: React.ReactNode =
          remainingMasked == null
            ? null
            : typeof remainingMasked === 'string'
              ? t(`${P}.col.linkedPayableRemainingLine`, { amount: remainingMasked })
              : (<>{t(`${P}.col.linkedPayableRemainingLine`, { amount: '' })}{remainingMasked}</>);
        return (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              width: '100%',
              gap: 2,
            }}
          >
            <span style={{ fontWeight: 500, lineHeight: 1.25, whiteSpace: 'nowrap' }}>
              {renderDocumentAmountDisplay(total, PAYMENT_RESOURCE, 'total_amount')}
            </span>
            {remainingNode ? (
              <Typography.Text
                type="secondary"
                style={{ fontSize: 12, lineHeight: 1.2, whiteSpace: 'nowrap' }}
              >
                {remainingNode}
              </Typography.Text>
            ) : null}
          </div>
        );
      },
    },
    {
      title: t(`${P}.col.totalAmount`),
      key: 'total_amount',
      dataIndex: 'total_amount',
      align: 'right',
      width: 130,
      minWidth: 130,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => {
        const amount = resolvePaymentListDisplayAmounts(record).total_amount;
        return amount == null
          ? '—'
          : renderDocumentAmountDisplay(amount, PAYMENT_RESOURCE, 'total_amount');
      },
    },
    {
      title: t(`${P}.col.settledAmount`),
      key: 'settled_amount',
      dataIndex: 'settled_amount',
      align: 'right',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => {
        const amount = resolvePaymentListDisplayAmounts(record).settled_amount;
        return amount == null
          ? '—'
          : renderDocumentAmountDisplay(amount, PAYMENT_RESOURCE, 'settled_amount');
      },
    },
    {
      title: t(`${P}.col.prepaymentDeductionAmount`),
      key: 'prepayment_deduction_amount',
      dataIndex: 'prepayment_deduction_amount',
      align: 'right',
      width: 130,
      minWidth: 130,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_, record) => {
        const amount = resolvePaymentListDisplayAmounts(record).prepayment_deduction_amount;
        return amount == null
          ? '—'
          : renderDocumentAmountDisplay(amount, PAYMENT_RESOURCE, 'amount');
      },
    },
    {
      title: t(`${P}.col.unsettledAmount`),
      key: 'unsettled_amount',
      dataIndex: 'unsettled_amount',
      align: 'right',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => {
        const amount = resolvePaymentListDisplayAmounts(record).unsettled_amount;
        const value = amount == null ? 0 : amount;
        return (
          <span style={{ color: value > 0 ? '#1677ff' : 'inherit', fontWeight: 'bold' }}>
            {renderDocumentAmountDisplay(value, PAYMENT_RESOURCE, 'unsettled_amount')}
          </span>
        );
      },
    },
    {
      title: t('app.kuaicaiwu.financeUi.refundExecution.label'),
      dataIndex: 'refund_execution_status',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      hideInSearch: true,
      render: (_, record) => {
        const { label, color } = renderRefundExecutionMarker(record.refund_execution_status, t);
        return <MarkerTag color={color}>{label}</MarkerTag>;
      },
    },
    {
      title: t(`${P}.col.paymentDate`),
      key: 'finance_payment_date',
      dataIndex: 'payment_date',
      valueType: 'date',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
    },
    {
      title: t(`${P}.col.paymentDate`),
      dataIndex: 'payment_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      order: 20,
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t(`${P}.col.paymentMethod`),
      dataIndex: 'payment_method',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => formatPaymentMethod(record.payment_method, t),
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
      render: (_, record) => record.notes || '—',
    },
    {
      title: t(`${P}.settlementType.label`),
      key: 'settlement_type_search',
      dataIndex: 'settlement_type',
      hideInTable: true,
      order: 15,
      valueType: 'select',
      fieldProps: {
        options: paymentSettlementTypeOptions,
        allowClear: true,
      },
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      hideInTable: true,
      order: 22,
      valueEnum: buildVoucherStatusEnum(t),
    },
    ...financeDocCreatedUpdatedColumns<PaymentVoucher>(t),
    ...(paymentAuditColumn ? [paymentAuditColumn] : []),
    {
      title: t('app.kuaicaiwu.common.lifecycle'),
      key: 'lifecycle',
      dataIndex: 'lifecycle_stage',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const lc = getFinanceVoucherLifecycle(record as unknown as Record<string, unknown>, t);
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
        // 确认/撤回确认/作废/删除走功能区；行上只留详情、编辑与核销/退款专属入口
        const acts: React.ReactNode[] = [
          <Button key="det" {...rowActionKind('read')} onClick={() => openDetail(record)} />,
        ];
        if (record.status === 'Draft' && paymentReviewEditable(record) && paymentPerms.canUpdate) {
          acts.push(
            <Button key="ed" {...rowActionKind('update')} onClick={() => openEdit(record)} />,
          );
        }
        if (record.status === 'Confirmed' && Number(record.unsettled_amount ?? 0) > 0) {
          acts.push(
            <ActionConfirmPopconfirm
              key="st"
              title={t(`${P}.repairSettleTitle`)}
              description={t(`${P}.repairSettleContent`, { code: record.payment_code })}
              onConfirm={() => executeRepairSettle(record)}
            >
              <Button
                {...rowActionSettleVoucher('submit')}
                title={t(`${P}.repairSettleHint`)}
                onClick={(e) => e.stopPropagation()}
              />
            </ActionConfirmPopconfirm>,
          );
        }
        if (
          record.status === 'Confirmed' &&
          canCreateRefundFromVoucher(record, 'payment') &&
          paymentRefundPerms.canCreate
        ) {
          acts.push(
            <Button
              key="refund"
              {...rowActionCreateRefund('create')}
              onClick={() =>
                navigate('/apps/kuaicaiwu/finance-management/payment-refunds', {
                  state: { pullSourceIds: [record.id] },
                })
              }
            />,
          );
        }
        if (
          record.status === 'Confirmed' &&
          isFinanceVoucherCorrectionBlockedByRefund(record) &&
          paymentRefundPerms.canRead
        ) {
          acts.push(
            <Button
              key="view-refunds"
              {...rowActionKind('read')}
              {...rowActionLabelKeep()}
              onClick={(e) => {
                e.stopPropagation();
                navigate('/apps/kuaicaiwu/finance-management/payment-refunds', {
                  state: { filterSourceId: record.id },
                });
              }}
            >
              {t(`${P}.viewRefunds`)}
            </Button>,
          );
        }
        return acts;
      },
    },
  ], [
    t,
    supplierOptions,
    paymentPerms,
    paymentRefundPerms,
    paymentAuditColumn,
    navigate,
    openDetail,
    executeRepairSettle,
    paymentSettlementTypeOptions,
  ]);

  const alignedPaymentColumns = useMemo(
    () => alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK),
    [columns],
  );

  const refreshPaymentFilterAmountTotals = useCallback(
    async (listParams: Record<string, string | number | boolean | undefined>) => {
      const requestId = ++paymentAmountTotalsRequestRef.current;
      try {
        const summary = await paymentService.summarizePayments(listParams);
        if (requestId !== paymentAmountTotalsRequestRef.current) return;
        // 后端 Decimal 以字符串返回；footer 需要 number，显式转换不依赖隐式 coercion
        setPaymentFilterAmountTotals({
          total_amount: Number(summary.total_amount ?? 0),
          settled_amount: Number(summary.settled_amount ?? 0),
          prepayment_deduction_amount: Number(summary.prepayment_deduction_amount ?? 0),
          unsettled_amount: Number(summary.unsettled_amount ?? 0),
        });
      } catch {
        if (requestId !== paymentAmountTotalsRequestRef.current) return;
        setPaymentFilterAmountTotals(undefined);
      }
    },
    [],
  );

  const paymentTableSummary = useMemo(() => {
    const pageData = paymentTableRows.map((row) => {
      const display = resolvePaymentListDisplayAmounts(row);
      return {
        ...row,
        total_amount: display.total_amount ?? 0,
        settled_amount: display.settled_amount ?? 0,
        prepayment_deduction_amount: display.prepayment_deduction_amount ?? 0,
        unsettled_amount: display.unsettled_amount ?? 0,
      };
    });
    return buildUniReportSummaryFooter({
      columns: alignedPaymentColumns,
      summaryFields: [...PAYMENT_LIST_AMOUNT_SUMMARY_FIELDS],
      pageData: pageData as Record<string, unknown>[],
      globalSummary: paymentFilterAmountTotals,
    });
  }, [alignedPaymentColumns, paymentTableRows, paymentFilterAmountTotals]);

  const buildPaymentFormInitialValues = (detail: PaymentVoucher) => ({
    supplier_id: detail.supplier_id,
    total_amount: detail.total_amount,
    payment_date: detail.payment_date ? dayjs(detail.payment_date) : dayjs(),
    payment_method: detail.payment_method,
    settlement_type: detail.settlement_type || 'normal',
    bank_account_id: detail.bank_account_id,
    bank_account: detail.bank_account,
    counterparty_account_name: detail.counterparty_account_name,
    counterparty_bank_name: detail.counterparty_bank_name,
    counterparty_bank_account: detail.counterparty_bank_account,
    advance_payee_id: detail.advance_payee_id,
    notes: detail.notes,
    attachments: mapAttachmentsToUploadList(
      detail.attachments as Parameters<typeof mapAttachmentsToUploadList>[0],
    ),
    pull_lines: (detail.pull_lines ?? []).map((line) => ({
      sourceType: line.source_type,
      sourceId: line.source_id,
      sourceCode: line.source_code,
      paymentAmount: line.amount,
      maxAmount: line.max_amount,
    })),
    offset_prepayment_lines: (detail.offset_prepayment_lines ?? []).map((line) => ({
      prepaymentPaymentId: line.prepayment_payment_id,
      sourceCode: line.source_code,
      purchaseOrderCode: line.purchase_order_code,
      maxUnsettled: line.unsettled_amount ?? line.amount,
      offsetAmount: line.amount,
    })),
  });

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
      const copyState = location.state as PaymentCopySeedState | null;
      const seed = copyState?.paymentCopySeed;
      const base = {
        payment_date: dayjs(),
        payment_method: BANK_TRANSFER_PAYMENT_METHOD,
        settlement_type: 'normal',
      };
      paymentFormRef.current?.resetFields();
      paymentFormRef.current?.setFieldsValue(seed ? { ...base, ...seed } : base);
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void paymentService
      .getPayment(editRouteId)
      .then((detail) => {
        if (detail.status !== 'Draft' || !paymentReviewEditable(detail)) {
          messageApi.error(t(`${P}.editDraftOnly`));
          leavePaymentFormPage();
          return;
        }
        setEditingForForm(detail);
        paymentFormRef.current?.resetFields();
        paymentFormRef.current?.setFieldsValue(buildPaymentFormInitialValues(detail));
      })
      .catch((e) => {
        messageApi.error(getApiErrorMessage(e, t('common.operationFailed')));
        leavePaymentFormPage();
      })
      .finally(() => setFormPageLoading(false));
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leavePaymentFormPage,
    location.key,
    location.state,
    messageApi,
    t,
  ]);

  const paymentFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leavePaymentFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {isCreatePage
            ? t('app.kuaizhizao.menu.finance-management.payments.new')
            : t('app.kuaizhizao.menu.finance-management.payments.edit')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leavePaymentFormPage}
        onSaveDraft={() => {
          commitAfterSaveRef.current = false;
          void paymentFormRef.current?.submit?.();
        }}
        onPrimarySubmit={() => {
          commitAfterSaveRef.current = false;
          void paymentFormRef.current?.submit?.();
        }}
        onSaveAndAudit={() => void submitPaymentSaveAndAudit()}
        isCreatePage={isCreatePage}
        showCommitSubmit
        showSaveDraft
        saveDraftLoading={formSubmitting}
        saveAndAuditLoading={saveAndAuditLoading}
      />
    </>
  );

  const handlePaymentFormFinish = async (values: Record<string, unknown>) => {
    setFormSubmitting(true);
    try {
      if (isCreatePage) {
        await handleCreate(values);
      } else {
        await handleUpdate(values);
      }
    } finally {
      setFormSubmitting(false);
    }
  };

  if (isFormPage) {
    const showPullLines = isCreatePage || editingForForm?.status === 'Draft';
    return (
      <>
        <DocumentFormPageLayout header={paymentFormPageHeader}>
          <Spin spinning={formPageLoading || formSubmitting}>
            <div className="form-modal-content-inner">
              <ProForm
                formRef={paymentFormRef}
                grid={false}
                layout="vertical"
                submitter={false}
                onFinish={handlePaymentFormFinish}
                onValuesChange={(changedValues, allValues) => {
                  handlePaymentVoucherFormValuesChange(
                    paymentFormRef,
                    changedValues as Record<string, unknown>,
                    allValues as Record<string, unknown>,
                  );
                }}
                onFinishFailed={({ errorFields }) => {
                  const first = errorFields?.[0];
                  const errText = first?.errors?.filter(Boolean)[0];
                  messageApi.error(
                    errText || t('components.layoutTemplates.formModal.checkFormHint'),
                  );
                }}
                scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
              >
                <PaymentVoucherFormBody
                  mode={isCreatePage ? 'create' : 'edit'}
                  bankAccounts={bankAccounts}
                  supplierOptions={supplierOptions}
                  paymentMethodOptions={paymentMethodOptions}
                  settlementTypeOptions={paymentSettlementTypeOptions}
                  attachmentsRequired={Boolean(
                    isCreatePage ? false : editingForForm?.require_payment_voucher,
                  )}
                  attachmentsRequiredMessage={t(`${P}.requirePaymentVoucherMissing`)}
                  showPullLines={showPullLines}
                  pullLineColumns={paymentFormLinePull.pullLineColumns}
                  pullLineHeaderExtra={paymentFormLinePull.renderPullLineHeaderActions()}
                  offsetPrepaymentLineColumns={paymentFormOffsetLines.offsetPrepaymentLineColumns}
                  offsetPrepaymentHeaderExtra={paymentFormOffsetLines.renderOffsetPrepaymentHeaderActions()}
                />
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
        {showPullLines ? paymentFormLinePull.renderPullModals() : null}
        {showPullLines ? paymentFormOffsetLines.renderOffsetPullModals() : null}
        {paymentSaveAndAuditInitiatorModal}
      </>
    );
  }


  return (
    <>
    <ListPageTemplate>
      <UniTable<PaymentVoucher>
        headerTitle={t(`${P}.pageTitle`)}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.payment)}
        actionRef={actionRef}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
          setPaymentTableRows(rows);
        }}
        rowKey="id"
        columnPersistenceId="apps.kuaicaiwu.pages.finance-management.payments.list-v12"
        showAdvancedSearch
        showCreateButton={false}
        createButtonText={t(`${P}.createTitle`)}
        onCreate={() => navigate(paymentCreatePath())}
        showDeleteButton
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        toolBarActions={[
          <UniBatchMenuButton
            key="payment-submit"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('common.submit')}
            menuItems={paymentToolbarAuditMenus.submitItems}
            documentCommitAndSubmitReview={paymentToolbarAuditMenus.documentCommitAndSubmitReview}
          />,
          <UniBatchMenuButton
            key="payment-audit"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('components.uniAction.audit')}
            menuItems={paymentToolbarAuditMenus.auditItems}
          />,
        ]}
        deleteConfirmTitle={t('app.kuaicaiwu.common.confirmBatchDelete')}
        deleteConfirmDescription={(count) => t(`${P}.deleteConfirm`, { count })}
        toolBarActionsAfterBatch={[
          <UniCapabilityBatchButton
            key="payment-confirm"
            selectedRowKeys={selectedRowKeys}
            selectedRecords={selectedPaymentsForBatch}
            capabilityKey="confirm"
            permAllowed={paymentPerms.canAction?.('audit') ?? false}
            notAllowedMessage={t(`${P}.confirmRequiresApproved`)}
            onRun={async (id) => {
              const row = selectedPaymentsForBatch.find((r) => Number(r.id) === id);
              if (!row) {
                throw new Error(t(`${P}.confirmRequiresApproved`));
              }
              if (!paymentReviewApproved(row)) {
                throw new Error(t(`${P}.confirmRequiresApproved`));
              }
              await paymentService.confirmPayment(id);
            }}
            onSuccess={reloadPaymentListAfterCapability}
            requireConfirm
            labels={{
              single: t(`${P}.confirmAction`),
              batch: t(`${P}.confirmAction`),
              singleConfirmTitle: t(`${P}.confirmTitle`),
              singleConfirmDescription: t(`${P}.batchConfirmDesc`),
              batchConfirmTitle: (count) => t(`${P}.batchConfirmTitle`, { count }),
              batchConfirmDescription: t(`${P}.batchConfirmDesc`),
            }}
            icon={<CheckCircleOutlined />}
            size="medium"
            color="green"
            variant="solid"
          />,
          <UniCapabilityBatchButton
            key="payment-unconfirm"
            selectedRowKeys={selectedRowKeys}
            selectedRecords={selectedPaymentsForBatch}
            capabilityKey="unconfirm"
            permAllowed={paymentPerms.canAction?.('revoke') ?? false}
            notAllowedMessage={t(`${P}.batchUnconfirmNoneEligible`)}
            onRun={async (id) => {
              const row = selectedPaymentsForBatch.find((r) => Number(r.id) === id);
              if (!row || row.status !== 'Confirmed' || !canCorrectFinanceVoucher(row)) {
                throw new Error(t(`${P}.batchUnconfirmNoneEligible`));
              }
              await paymentService.unconfirmPayment(id);
            }}
            onSuccess={reloadPaymentListAfterCapability}
            requireConfirm
            labels={{
              single: t(`${P}.unconfirm`),
              batch: t(`${P}.unconfirm`),
              singleConfirmTitle: t(`${P}.unconfirmTitle`),
              singleConfirmDescription: t(`${P}.batchUnconfirmDesc`),
              batchConfirmTitle: (count) => t(`${P}.batchUnconfirmTitle`, { count }),
              batchConfirmDescription: t(`${P}.batchUnconfirmDesc`),
            }}
            icon={<RollbackOutlined />}
            size="medium"
            color="orange"
            variant="solid"
          />,
        ]}
        toolBarActionsAfterDelete={[
          <UniBatchMenuButton
            key="payment-batch-actions"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('components.uniBatch.batchActions')}
            menuItems={paymentToolbarBatchMenuItems}
            appendAuditDetail={false}
          />,
        ]}
        rightToolBarActionsBeforeExport={[
          <UniCapabilityBatchButton
            key="payment-print"
            selectedRowKeys={selectedRowKeys}
            selectedRecords={selectedPaymentsForBatch}
            capabilityKey="print"
            permAllowed={paymentPerms.canPrint}
            batchAllowed={(records, perm) =>
              Boolean(perm) && records.some((record) => record.capabilities?.print?.allowed === true)
            }
            onRunSelected={(ids) => {
              openPrint({
                documentType: 'finance_payment',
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
        showExportButton
        onExport={async (type, keys, pageData) => {
          try {
            let items =
              type === 'currentPage'
                ? (pageData ?? [])
                : await fetchAllListItems(
                    (p) =>
                      paymentService.listPayments({
                        ...lastListParamsRef.current,
                        skip: p.skip,
                        limit: p.limit,
                      }),
                    // 列表接口单页上限 200：按上限分批拉取，仍导出筛选结果全集
                    { pageSize: PAYMENT_LIST_MAX_LIMIT },
                  );
            if (type === 'currentPage' && pageData?.length) {
              items = pageData;
            } else if (type === 'selected' && keys?.length) {
              items = items.filter(
                (d: PaymentVoucher) => d.id != null && keys.includes(d.id),
              );
            }
            if (items.length === 0) {
              messageApi.warning(t('common.noDataToExport'));
              return;
            }
            await downloadRecordsAsXlsx(
              items as Array<Record<string, unknown>>,
              `payments-${todaySiteDateString()}.xlsx`,
            );
            messageApi.success(t('common.exportSuccess', { count: items.length }));
          } catch (error: any) {
            messageApi.error(error?.message || t('common.exportFailed'));
          }
        }}
        toolBarRender={() => [
          <UniPullCreateToolbar
            compactKey="create-payment-with-pull"
            createIcon={<PlusOutlined />}
            createLabel={t(`${P}.createTitle`)}
            onCreate={() => navigate(paymentCreatePath())}
            menuItems={[
              ...buildKuaicaiwuPullCreateMenuItems([
                {
                  key: 'pull-from-payable',
                  actionKey: 'payment.pull_from_payable',
                  onClick: pullFromPayableQuery.openModal,
                },
                {
                  key: 'pull-from-payment-application',
                  actionKey: 'payment.pull_from_payment_application',
                  onClick: pullFromPaymentApplicationQuery.openModal,
                },
              ]),
              { type: 'divider', key: 'copy-selected-divider' },
              {
                key: 'copy-selected',
                label: t(`${P}.copySelectedCreate`),
                disabled: selectedPaymentsForBatch.length !== 1,
                onClick: () => {
                  const row = selectedPaymentsForBatch[0];
                  if (!row) return;
                  navigate(paymentCreatePath(), {
                    state: {
                      paymentCopySeed: {
                        supplier_id: row.supplier_id,
                        total_amount: row.total_amount,
                        payment_date: dayjs(),
                        payment_method: row.payment_method || BANK_TRANSFER_PAYMENT_METHOD,
                        settlement_type: row.settlement_type || 'normal',
                        bank_account_id: row.bank_account_id,
                        bank_account: row.bank_account,
                        notes: row.notes,
                      },
                    } satisfies PaymentCopySeedState,
                  });
                },
              },
            ]}
          />,
        ]}
        request={async (params, sort, _filter, searchFormValues, meta) => {
          const listParams = resolvePaymentListParams(searchFormValues, sort);
          lastListParamsRef.current = listParams;
          const apiParams: PaymentListParams = {
            skip: ((params.current || 1) - 1) * (params.pageSize || 20),
            limit: params.pageSize || 20,
            ...listParams,
          };
          const res = await paymentService.listPayments(apiParams);
          // 预取下一页与首屏同筛选条件，合计不变：只在真正展示时刷新，避免重复请求
          if (meta?.purpose !== 'prefetch') {
            void refreshPaymentFilterAmountTotals(listParams);
          }
          const items = (res?.items || []).map(withPaymentExecutionCapabilities);
          return {
            data: items,
            total: res?.total || 0,
            success: true,
          };
        }}
        skipFuzzyPinyinClientFilter
        pinnedTabsField={FINANCE_DOC_PINNED_STATUS_FIELD}
        columns={alignedPaymentColumns}
        summary={paymentTableSummary}
      />

      <UniPullQueryModal<PullPayableCandidate>
        open={pullFromPayableQuery.open}
        title={pullFromPayableAction.label}
        onCancel={pullFromPayableQuery.closeModal}
        onOk={() => {
          void pullFromPayableQuery.handleConfirm();
        }}
        rowKey="id"
        columns={pullTableColumns}
        dataSource={pullFromPayableQuery.dataSource}
        loading={pullFromPayableQuery.loading}
        confirmLoading={pullFromPayableQuery.confirmLoading}
        selectionType={pullFromPayableQuery.selectionType}
        selectedRowKeys={pullFromPayableQuery.selectedRowKeys}
        selectedRows={pullFromPayableQuery.selectedRows}
        onSelectedRowKeysChange={pullFromPayableQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromPayableQuery.isRowDisabled}
        searchDraft={pullFromPayableQuery.searchDraft}
        onSearchDraftChange={pullFromPayableQuery.setSearchDraft}
        onSearchApply={pullFromPayableQuery.handleSearchApply}
        onSearchClear={pullFromPayableQuery.handleSearchClear}
        appliedKeyword={pullFromPayableQuery.appliedKeyword}
        searchPlaceholder={t(`${P}.pullSearchPlaceholder`)}
        page={pullFromPayableQuery.page}
        pageSize={pullFromPayableQuery.pageSize}
        total={pullFromPayableQuery.total}
        onPageChange={pullFromPayableQuery.handlePageChange}
        scopeOptions={pullFromPayableQuery.scopeOptions}
        scope={pullFromPayableQuery.scope}
        onScopeChange={pullFromPayableQuery.handleScopeChange}
        pullQuery={pullFromPayableQuery.pullQuery}
        okText={pullFromPayableAction.targetLabel}
      />

      <UniPullQueryModal<PaymentPullCandidate>
        open={pullFromPaymentApplicationQuery.open}
        title={pullFromPaymentApplicationAction.label}
        onCancel={pullFromPaymentApplicationQuery.closeModal}
        onOk={() => {
          void pullFromPaymentApplicationQuery.handleConfirm();
        }}
        rowKey="id"
        columns={paymentApplicationPullTableColumns}
        dataSource={pullFromPaymentApplicationQuery.dataSource}
        loading={pullFromPaymentApplicationQuery.loading}
        confirmLoading={pullFromPaymentApplicationQuery.confirmLoading}
        selectionType={pullFromPaymentApplicationQuery.selectionType}
        selectedRowKeys={pullFromPaymentApplicationQuery.selectedRowKeys}
        selectedRows={pullFromPaymentApplicationQuery.selectedRows}
        onSelectedRowKeysChange={pullFromPaymentApplicationQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromPaymentApplicationQuery.isRowDisabled}
        searchDraft={pullFromPaymentApplicationQuery.searchDraft}
        onSearchDraftChange={pullFromPaymentApplicationQuery.setSearchDraft}
        onSearchApply={pullFromPaymentApplicationQuery.handleSearchApply}
        onSearchClear={pullFromPaymentApplicationQuery.handleSearchClear}
        appliedKeyword={pullFromPaymentApplicationQuery.appliedKeyword}
        searchPlaceholder={t(`${P}.pullSearchPlaceholder`)}
        page={pullFromPaymentApplicationQuery.page}
        pageSize={pullFromPaymentApplicationQuery.pageSize}
        total={pullFromPaymentApplicationQuery.total}
        onPageChange={pullFromPaymentApplicationQuery.handlePageChange}
        scopeOptions={pullFromPaymentApplicationQuery.scopeOptions}
        scope={pullFromPaymentApplicationQuery.scope}
        onScopeChange={pullFromPaymentApplicationQuery.handleScopeChange}
        pullQuery={pullFromPaymentApplicationQuery.pullQuery}
        okText={pullFromPaymentApplicationAction.targetLabel}
      />

      <Modal
        title={t(`${P}.pullFormTitle`)}
        open={pullPreviewOpen}
        destroyOnHidden
        width={MODAL_CONFIG.LARGE_WIDTH}
        zIndex={pullPreviewZIndex}
        onCancel={resetPullPreview}
        okText={
          pullSourceKind === 'payment_application'
            ? pullFromPaymentApplicationAction.targetLabel
            : pullFromPayableAction.targetLabel
        }
        cancelText={t('common.cancel')}
        confirmLoading={pullSubmitting}
        onOk={() => void pullForm.submit()}
        okButtonProps={{
          disabled: !pullPreviewData || pullPreviewMaxPush <= 0,
        }}
      >
        {pullPreviewData ? (
              <ProForm
                key={`pull-payment-${pullPreviewSourceIds.join('-')}`}
                form={pullForm}
                submitter={false}
                onFinish={handlePullCreateSubmit}
                layout="vertical"
              >
                <PaymentVoucherFormBody
                  mode="pull"
                  bankAccounts={bankAccounts}
                  supplierOptions={supplierOptions}
                  paymentMethodOptions={paymentMethodOptions}
                  settlementTypeOptions={paymentSettlementTypeOptions}
                  attachmentsRequired={Boolean(pullPreviewData?.require_payment_voucher)}
                  attachmentsRequiredMessage={t(`${P}.requirePaymentVoucherMissing`)}
                  offsetPrepaymentLineColumns={pullFormOffsetLines.offsetPrepaymentLineColumns}
                  offsetPrepaymentHeaderExtra={pullFormOffsetLines.renderOffsetPrepaymentHeaderActions()}
                />
              </ProForm>
        ) : null}
      </Modal>

      {pullFormOffsetLines.renderOffsetPullModals()}

      <FinanceVoucherDetailDrawer
        kind="payment"
        open={detailOpen}
        onClose={closeDetail}
        record={detailRecord}
        loading={detailLoading}
        error={detailError}
        onRetry={() => {
          const id = detailRetryIdRef.current;
          if (id != null) void loadDetail(id);
        }}
        bankAccountLabel={resolveBankLabel(detailRecord?.bank_account_id)}
        linkedNote={linkedNote}
        linkedNotePath="/apps/kuaicaiwu/finance-management/notes-payable"
        linkHandlers={voucherLinkHandlers}
        isRefund={false}
        extra={
          detailRecord ? (
            <DetailDrawerActions
              items={[
                {
                  key: 'print',
                  visible: Boolean(paymentPerms.canPrint) && detailRecord.id != null,
                  render: (
                    <Button
                      {...rowActionKind('print')}
                      icon={<PrinterOutlined />}
                      onClick={() =>
                        openPrint({
                          documentType: 'finance_payment',
                          documentId: detailRecord.id,
                        })
                      }
                    >
                      {t('components.uniAction.print')}
                    </Button>
                  ),
                },
                {
                  key: 'create-refund',
                  visible:
                    detailRecord.status === 'Confirmed'
                    && canCreateRefundFromVoucher(detailRecord, 'payment')
                    && Boolean(paymentRefundPerms.canCreate),
                  render: (
                    <Button
                      {...rowActionKind('submit')}
                      onClick={() =>
                        navigate('/apps/kuaicaiwu/finance-management/payment-refunds', {
                          state: { pullSourceIds: [detailRecord.id] },
                        })
                      }
                    >
                      {t('app.kuaicaiwu.paymentRefund.pullCreate')}
                    </Button>
                  ),
                },
                {
                  key: 'view-refunds',
                  visible:
                    detailRecord.status === 'Confirmed'
                    && isFinanceVoucherCorrectionBlockedByRefund(detailRecord)
                    && Boolean(paymentRefundPerms.canRead),
                  render: (
                    <Button
                      {...rowActionKind('read')}
                      {...rowActionLabelKeep()}
                      onClick={() =>
                        navigate('/apps/kuaicaiwu/finance-management/payment-refunds', {
                          state: { filterSourceId: detailRecord.id },
                        })
                      }
                    >
                      {t(`${P}.viewRefunds`)}
                    </Button>
                  ),
                },
                {
                  key: 'confirm',
                  visible:
                    detailRecord.status === 'Draft'
                    && paymentReviewApproved(detailRecord)
                    && Boolean(paymentPerms.canAction?.('audit')),
                  render: (
                    <ActionConfirmPopconfirm
                      title={t(`${P}.confirmTitle`)}
                      description={t(`${P}.confirmContent`, { code: detailRecord.payment_code })}
                      onConfirm={() => executeConfirm(detailRecord)}
                    >
                      <Button {...rowActionKind('audit')} {...rowActionLabelKeep()} onClick={(e) => e.stopPropagation()}>
                        {t(`${P}.confirmAction`)}
                      </Button>
                    </ActionConfirmPopconfirm>
                  ),
                },
                {
                  key: 'edit',
                  visible:
                    detailRecord.status === 'Draft'
                    && paymentReviewEditable(detailRecord)
                    && Boolean(paymentPerms.canUpdate),
                  render: (
                    <Button {...rowActionKind('update')} onClick={() => openEdit(detailRecord)}>
                      {t('common.edit')}
                    </Button>
                  ),
                },
                {
                  key: 'settle',
                  visible: detailRecord.status === 'Confirmed' && Number(detailRecord.unsettled_amount ?? 0) > 0,
                  render: (
                    <ActionConfirmPopconfirm
                      title={t(`${P}.repairSettleTitle`)}
                      description={t(`${P}.repairSettleContent`, { code: detailRecord.payment_code })}
                      onConfirm={() => executeRepairSettle(detailRecord)}
                    >
                      <Button
                        {...rowActionSettleVoucher('submit')}
                        title={t(`${P}.repairSettleHint`)}
                      >
                        {t('app.kuaicaiwu.common.settle')}
                      </Button>
                    </ActionConfirmPopconfirm>
                  ),
                },
                {
                  key: 'unconfirm',
                  visible:
                    detailRecord.status === 'Confirmed'
                    && canCorrectFinanceVoucher(detailRecord)
                    && Boolean(paymentPerms.canAction?.('revoke')),
                  render: (
                    <Button {...rowActionKind('revoke')} onClick={() => void executeUnconfirm(detailRecord)}>
                      {t(`${P}.unconfirm`)}
                    </Button>
                  ),
                },
                {
                  key: 'void',
                  visible:
                    detailRecord.status === 'Draft'
                    && paymentReviewEditable(detailRecord)
                    && canCorrectFinanceVoucher(detailRecord)
                    && Boolean(paymentPerms.canAction?.('revoke')),
                  render: (
                    <ActionConfirmPopconfirm
                      title={t(`${P}.voidTitle`)}
                      description={t(`${P}.voidContent`, { code: detailRecord.payment_code })}
                      onConfirm={() => executeCancelVoucher(detailRecord)}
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
                    canCorrectFinanceVoucher(detailRecord)
                    && Boolean(paymentPerms.canDelete)
                    && ((detailRecord.status === 'Draft' && paymentReviewEditable(detailRecord))
                      || detailRecord.status === 'Cancelled'
                      || detailRecord.status === 'Confirmed'),
                  render: (
                    <ActionConfirmPopconfirm
                      title={t(`${P}.deleteTitle`)}
                      description={t(`${P}.deleteContent`, { code: detailRecord.payment_code })}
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
      />
      {PrintModal}
      <VoucherRemediationSettleModal
        open={remediationVoucher != null}
        side="payment"
        voucher={remediationVoucher}
        onClose={() => setRemediationVoucher(null)}
        onSuccess={() => {
          actionRef.current?.reload();
          refreshOpenDetail();
        }}
      />
    </ListPageTemplate>
    {paymentAuditModal}
    {paymentSaveAndAuditInitiatorModal}
    </>
  );
};

/** 页级 Provider：与 hook 同模块实例，避免 HMR 后应用壳 Context 错位 */
const PaymentsPageRoute: React.FC = () => (
  <FinanceVoucherDetailProvider>
    <PaymentsPage />
  </FinanceVoucherDetailProvider>
);

export default PaymentsPageRoute;
