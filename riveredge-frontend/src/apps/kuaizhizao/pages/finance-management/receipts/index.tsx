/**
 * 收款单列表页
 *
 * 记录从客户收取的款项，可用于核销应收单。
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
import type { ProFormInstance } from '@ant-design/pro-components';
import { App, Button, Modal, Form, Space, Spin, Typography, theme } from 'antd';
import { ModalForm, ProForm, ProFormDatePicker, ProFormDigit, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { ArrowLeftOutlined, PlusOutlined } from '@ant-design/icons';
import { apiRequest } from '../../../../../services/api';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UniTable } from '../../../../../components/uni-table';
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
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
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
  RECEIPT_LIST_PATH,
  receiptCreatePath,
  receiptEditPath,
  type ReceiptCopySeedState,
} from './receiptPaths';
import { resolveFormListFieldForSubmit } from '../../../../../utils/formListItems';
import { ReceiptVoucherFormBody } from '../shared/ReceiptVoucherFormBody';
import {
  applyReceiptHeaderAmountToPullLines,
  handleReceiptVoucherFormValuesChange,
  mapFormPullLinesToApi,
  requireReceiptPullLinesForNormalSettlement,
  useReceiptVoucherFormLinePull,
} from '../shared/useReceiptVoucherFormLinePull';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { getAntdModal } from '../../../../../utils/antdAppApis';
import { FinanceVoucherDetailDrawer } from '../shared/FinanceVoucherDetailDrawer';
import {
  toReceiptRemediationSnapshot,
  VoucherRemediationSettleModal,
  type RemediationVoucherSnapshot,
} from '../shared/VoucherRemediationSettleModal';
import { shouldOpenManualRemediationAfterRepairFailure } from '../shared/financeRemediationSettle';
import {
  financeAmountDigitFieldProps,
  financeColFull,
  financeColHalf,
  financeFormGridProps,
} from '../../../utils/financeFormLayout';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniPullQueryModal,
  renderPullQueryReviewStatus,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import dayjs from 'dayjs';
import { getFinanceVoucherLifecycle } from '../../../utils/financeLifecycle';
import {
  receiptService,
  type ReceiptPullCandidate,
  type ReceiptPullPreview,
  type ReceiptVoucher,
  type ReceiptListParams,
} from '../../../services/finance/receipt';
import { bankAccountService, type BankAccount } from '../../../services/finance/bank-account';
import { buildKuaicaiwuPullCreateMenuItems, getKuaicaiwuDocumentAction } from '../../../constants/financeDocumentActionRegistry';
import {
  buildVoucherStatusEnum,
  formatPaymentMethod,
  getPaymentMethodOptions,
  getReceiptSettlementTypeOptions,
  assertBankAccountForPaymentMethod,
  formatBankAccountOptionLabel,
  BANK_TRANSFER_PAYMENT_METHOD,
  hidesSupplierPayeeAccount,
  isNotePaymentMethod,
} from '../../../utils/financeSharedOptions';
import {
  LedgerAccountFormFields,
  resolveFinanceVoucherReferenceNote,
} from '../../../components/LedgerAccountFormFields';
import { ReceiptCounterpartyPayerFormSection } from '../shared/ReceiptCounterpartyPayerFormSection';
import { linkAcceptanceNoteAfterVoucherCreate } from '../../../components/AcceptanceBillLinkFields';
import { financeNoteService, type FinanceNote } from '../../../services/finance/note';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { getStatusDisplay } from '../../../constants/documentStatus';
import { receiptCapabilityReasonMessage } from '../../../utils/receiptCapabilityMessages';
import { formatDateTime, formatCurrencyAmount } from '../../../../../utils/format';
import { KUAICAIWU_RECEIPT_FIELD_RESOURCE as RECEIPT_FIELD } from '../../../../../constants/fieldPermissionResources';
import {
  resolveDocumentStackedPartyPrimary,
  renderDocumentAmountDisplay,
} from '../../../utils/documentFieldDisplay';
import {
  FINANCE_DOC_PINNED_STATUS_FIELD,
  financeDocCodePartnerSearchColumns,
  financeDocCreatedUpdatedColumns,
  resolveReceiptListParams,
} from '../../../utils/financeListCore';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { renderRefundExecutionMarker } from '../../../utils/financeUiLabels';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  buildFinanceVoucherLinkHandlers,
  useFinanceVoucherDetail,
} from '../../../components/FinanceVoucherDetailProvider';
import { canCorrectFinanceVoucher, canCreateRefundFromVoucher, isFinanceVoucherCorrectionBlockedByRefund } from '../../../utils/financeVoucherDocType';
import { RECEIPT_REFUND_RESOURCE } from '../../../services/finance/receipt-refund';
type PullReceivableCandidate = ReceiptPullCandidate;

import { loadFinancePullCandidatePage } from '../shared/loadFinancePullCandidatePage';

const R = 'app.kuaicaiwu.receipt';
const RECEIPT_RESOURCE = 'kuaicaiwu:receipt';

function receiptReviewRaw(record: ReceiptVoucher): string {
  return String(record.review_status || '').trim();
}

function receiptReviewEditable(record: ReceiptVoucher): boolean {
  const raw = receiptReviewRaw(record);
  return raw === '' || raw === '草稿' || raw === 'draft' || raw === '驳回' || raw === 'rejected' || raw === '已驳回';
}

function receiptReviewApproved(record: ReceiptVoucher): boolean {
  return record.audit?.phase === 'approved';
}

const ReceiptsPage: React.FC = () => {
  const { message: messageApi } = App.useApp();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const actionRef = useRef<ActionType>();
  const lastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const editRouteMatch = location.pathname.match(/\/receipts\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/receipts/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveReceiptFormPage = useLeaveFormTab(RECEIPT_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [editingForForm, setEditingForForm] = useState<ReceiptVoucher | null>(null);
  const commitAfterSaveRef = useRef(false);
  const receiptFormRef = useRef<ProFormInstance>();

  const receiptFormLinePull = useReceiptVoucherFormLinePull({ formRef: receiptFormRef });
  useSubmitShortcut(() => {
    commitAfterSaveRef.current = false;
    receiptFormRef.current?.submit();
  }, isFormPage);
  const [pullPreviewOpen, setPullPreviewOpen] = useState(false);
  const [pullPreviewLoading, setPullPreviewLoading] = useState(false);
  const [pullPreviewData, setPullPreviewData] = useState<ReceiptPullPreview | null>(null);
  const [pullPreviewSourceIds, setPullPreviewSourceIds] = useState<number[]>([]);
  const [pullForm] = Form.useForm();
  const pullFromReceivableCloseRef = useRef<(() => void) | null>(null);
  const pullFromReceivableOpenRef = useRef<(() => void) | null>(null);
  const { token } = theme.useToken();
  const pullPreviewZIndex = token.zIndexPopupBase + MODAL_NESTED_ABOVE_PARENT_OFFSET * 2;
  const [pullSubmitting, setPullSubmitting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [customerOptions, setCustomerOptions] = useState<{ label: string; value: number }[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailRecord, setDetailRecord] = useState<ReceiptVoucher | null>(null);
  const [remediationVoucher, setRemediationVoucher] = useState<RemediationVoucherSnapshot | null>(null);
  const [linkedNote, setLinkedNote] = useState<FinanceNote | null>(null);
  const detailRetryIdRef = useRef<number | null>(null);
  const pullFromReceivableAction = getKuaicaiwuDocumentAction('receipt.pull_from_receivable');
  const receiptPerms = useResourcePermissions(RECEIPT_RESOURCE);
  const receiptAuditEnabled = useAuditRequired('receipt', false);
  const handleReceiptAuditBatchSuccess = useCallback(() => {
    setSelectedRowKeys([]);
    actionRef.current?.reload();
  }, []);
  const {
    runAction: runReceiptAuditBatch,
    auditModal: receiptAuditModal,
  } = useAuditBatchRunner<ReceiptVoucher>({
    permGates: receiptPerms,
    handlers: {
      approve: (id) => receiptService.approveReceipt(id),
      revoke: (id) => receiptService.revokeReceipt(id),
      withdraw: (id) => receiptService.withdrawReceipt(id),
    },
    onBatchComplete: handleReceiptAuditBatchSuccess,
    auditEntity: {
      entityType: 'receipt',
      entityName: t(`${R}.entityName`),
    },
  });
  const receiptRefundPerms = useResourcePermissions(RECEIPT_REFUND_RESOURCE);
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
  const receiptSettlementTypeOptions = useMemo(() => getReceiptSettlementTypeOptions(t), [t]);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiRequest<unknown>('/apps/master-data/supply-chain/customers', { params: { limit: 1000, is_active: true } });
        const list = Array.isArray(res) ? res : (res as any)?.data ?? (res as any)?.items ?? [];
        setCustomerOptions((Array.isArray(list) ? list : []).map((c: any) => ({
          label: c.name || c.customer_name || c.code || String(c.id),
          value: c.id,
        })));
      } catch {
        setCustomerOptions([]);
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
      const record = await receiptService.getReceipt(id);
      setDetailRecord(record);
      if (isNotePaymentMethod(record.payment_method)) {
        const noteRes = await financeNoteService.list('receivable', { receipt_id: id, limit: 1 });
        setLinkedNote(noteRes.data?.[0] ?? null);
      }
    } catch (error) {
      setDetailRecord(null);
      setLinkedNote(null);
      setDetailError(getApiErrorMessage(error, t(`${R}.loadDetailFailed`)));
    } finally {
      setDetailLoading(false);
    }
  }, [t]);

  const openDetail = useCallback((record: ReceiptVoucher) => {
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

  const syncReceiptFormPullLinesFromHeader = (values: Record<string, unknown>) => {
    const total = Number(values.total_amount);
    const rows = values.pull_lines;
    if (!Array.isArray(rows) || !rows.length || !Number.isFinite(total) || total <= 0) {
      return values;
    }
    return {
      ...values,
      pull_lines: applyReceiptHeaderAmountToPullLines(total, rows as Record<string, unknown>[]),
    };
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

  const handleCreate = async (values: any) => {
    let formValues = {
      ...(values as Record<string, unknown>),
      pull_lines: resolveFormListFieldForSubmit(
        receiptFormRef,
        values as Record<string, unknown>,
        'pull_lines',
      ),
    };
    formValues = syncReceiptFormPullLinesFromHeader(formValues);
    try {
      assertBankAccountForPaymentMethod(
        formValues.payment_method as string,
        formValues.bank_account_id as number,
        t,
      );
    } catch (e: unknown) {
      messageApi.warning((e as Error).message);
      return false;
    }
    const pullLineError = requireReceiptPullLinesForNormalSettlement(
      formValues.settlement_type,
      formValues.pull_lines,
      Number(formValues.total_amount),
      t,
    );
    if (pullLineError) {
      messageApi.warning(pullLineError);
      return false;
    }
    const pull_lines = mapFormPullLinesToApi(formValues.pull_lines);
    const data = {
      customer_id: formValues.customer_id,
      customer_name: customerOptions.find(o => o.value === formValues.customer_id)?.label || '',
      total_amount: formValues.total_amount,
      pull_lines,
      receipt_date: formatDateTime(formValues.receipt_date || dayjs(), 'YYYY-MM-DD'),
      payment_method: formValues.payment_method,
      bank_account_id: formValues.bank_account_id,
      bank_account: resolveFinanceVoucherReferenceNote(
        bankAccounts,
        formValues.payment_method as string,
        formValues.bank_account_id as number,
        formValues.bank_account as string,
      ),
      ...counterpartyFieldsFromForm(formValues),
      settlement_type: formValues.settlement_type || 'normal',
      notes: formValues.notes,
      attachments: normalizeDocumentAttachments(formValues.attachments),
    };
    try {
      const created = await receiptService.create(data);
      try {
        await linkAcceptanceNoteAfterVoucherCreate(
          'receivable',
          values.note_id,
          created.id,
          'receipt',
        );
      } catch (linkError) {
        messageApi.warning(
          getApiErrorMessage(linkError, t('app.kuaicaiwu.notes.linkFailed')),
        );
      }
      if (commitAfterSaveRef.current) {
        try {
          await receiptService.commitReceipt(created.id);
          messageApi.success(t(`${R}.toolbar.submitted`));
        } catch (commitError) {
          messageApi.error(getApiErrorMessage(commitError, t('common.operationFailed')));
          leaveReceiptFormPage();
          actionRef.current?.reload();
          return false;
        }
      } else {
        messageApi.success(t(`${R}.createSuccess`));
      }
      leaveReceiptFormPage();
      actionRef.current?.reload();
    } catch (error) {
      messageApi.error(getApiErrorMessage(error, t('common.createFailed')));
      return false;
    }
    return true;
  };

  const resetPullPreview = () => {
    setPullPreviewOpen(false);
    setPullPreviewSourceIds([]);
    setPullPreviewData(null);
    pullForm.resetFields();
  };

  const openPullPreview = async (
    sourceIdsInput: number | number[],
    options?: { closeSourceModal?: () => void; reopenSourceModal?: () => void },
  ) => {
    const sourceIds = (Array.isArray(sourceIdsInput) ? sourceIdsInput : [sourceIdsInput])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!sourceIds.length) return;

    options?.closeSourceModal?.();
    setPullPreviewOpen(false);
    setPullPreviewLoading(true);
    setPullPreviewData(null);
    setPullPreviewSourceIds(sourceIds);
    const hideLoading = messageApi.loading(t(`${R}.pullPreviewLoading`), 0);
    try {
      const data =
        sourceIds.length === 1
          ? await receiptService.previewPullFromReceivable(sourceIds[0])
          : await receiptService.previewPullFromReceivables(sourceIds);
      if (data.has_blocking_issues) {
        messageApi.warning(
          receiptCapabilityReasonMessage(data.blocking_reason, t) || t(`${R}.pullPreviewBlocked`),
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
        messageApi.warning(t(`${R}.pullNoReceivableAmount`));
        resetPullPreview();
        options?.reopenSourceModal?.();
        return;
      }
      setPullPreviewData(data);
      pullForm.setFieldsValue({
        source_code: data.source_code,
        customer_id: data.customer_id,
        customer_name: data.customer_name,
        total_amount: maxPush > 0 ? maxPush : undefined,
        receipt_date: dayjs(),
        payment_method: BANK_TRANSFER_PAYMENT_METHOD,
        settlement_type: 'normal',
        notes: t('app.kuaicaiwu.common.createdFromSourceNote', {
          source: pullFromReceivableAction.sourceLabel,
          code: data.source_code,
        }),
      });
      setPullPreviewOpen(true);
    } catch (e: any) {
      messageApi.error(
        e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${R}.loadSourceFailed`),
      );
      resetPullPreview();
      options?.reopenSourceModal?.();
    } finally {
      hideLoading();
      setPullPreviewLoading(false);
    }
  };

  const isPullReceiptSelectable = useCallback(
    (record: PullReceivableCandidate) => record.capabilities?.pull_receipt?.allowed !== false,
    [],
  );

  const pullQueryScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromReceivableQuery = useUniPullQuery<PullReceivableCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: (record) => !isPullReceiptSelectable(record),
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullReceiptSelectable,
          (api) => receiptService.listReceivablePullCandidates(api),
        );
      } catch (e: any) {
        messageApi.error(
          e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${R}.loadSourceFailed`),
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
        messageApi.warning(t(`${R}.selectSource`, { label: pullFromReceivableAction.sourceLabel }));
        return;
      }
      const customerIds = new Set(
        rows
          .filter((x) => selectedIds.includes(Number(x.id)))
          .map((x) => Number(x.customer_id ?? 0))
          .filter((id) => id > 0),
      );
      if (customerIds.size > 1) {
        messageApi.warning(t(`${R}.sameCustomerRequired`));
        return;
      }
      await openPullPreview(selectedIds, {
        closeSourceModal: () => pullFromReceivableCloseRef.current?.(),
        reopenSourceModal: () => pullFromReceivableOpenRef.current?.(),
      });
    },
  });
  pullFromReceivableCloseRef.current = pullFromReceivableQuery.closeModal;
  pullFromReceivableOpenRef.current = pullFromReceivableQuery.openModal;

  useEffect(() => {
    const pullReceivableId = (location.state as { pullReceivableId?: number } | null)?.pullReceivableId;
    if (!pullReceivableId) return;
    void openPullPreview(pullReceivableId);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  const handlePullCreateSubmit = async (values: any) => {
    if (!pullPreviewData || !pullPreviewSourceIds.length) return false;
    if (pullPreviewData.has_blocking_issues) return false;
    try {
      assertBankAccountForPaymentMethod(values.payment_method, values.bank_account_id, t);
    } catch (e: unknown) {
      messageApi.warning((e as Error).message);
      return false;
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
      messageApi.warning(t(`${R}.amountRequired`));
      return false;
    }
    if (totalAmount > maxPush) {
      messageApi.warning(t(`${R}.pullExceedMax`, { max: formatCurrencyAmount(maxPush) }));
      return false;
    }
    setPullSubmitting(true);
    try {
      const created = await receiptService.create({
        customer_id: Number(pullPreviewData.customer_id || 0),
        customer_name: pullPreviewData.customer_name || '',
        source_type: 'receivable',
        source_id: pullPreviewSourceIds[0],
        source_ids: pullPreviewSourceIds,
        total_amount: totalAmount,
        receipt_date: formatDateTime(values.receipt_date || dayjs(), 'YYYY-MM-DD'),
        payment_method: values.payment_method,
        bank_account_id: values.bank_account_id,
        bank_account: resolveFinanceVoucherReferenceNote(
          bankAccounts,
          values.payment_method,
          values.bank_account_id,
          values.bank_account,
        ),
        ...counterpartyFieldsFromForm(values as Record<string, unknown>),
        settlement_type: values.settlement_type || 'normal',
        notes:
          String(values.notes ?? '').trim() ||
          t('app.kuaicaiwu.common.createdFromSourceNote', {
            source: pullFromReceivableAction.sourceLabel,
            code: pullPreviewData.source_code,
          }),
        attachments: normalizeDocumentAttachments(values.attachments),
      });
      try {
        await linkAcceptanceNoteAfterVoucherCreate(
          'receivable',
          values.note_id,
          created.id,
          'receipt',
        );
      } catch (linkError) {
        messageApi.warning(getApiErrorMessage(linkError, t('app.kuaicaiwu.notes.linkFailed')));
      }
      messageApi.success(t(`${R}.pullCreateSuccess`, { target: pullFromReceivableAction.targetLabel }));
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

  const executeConfirm = async (record: ReceiptVoucher) => {
    try {
          await receiptService.confirmReceipt(record.id);
          messageApi.success(t(`${R}.confirmSuccess`));
    actionRef.current?.reload();
          refreshOpenDetail();
        } catch (e: any) {
          messageApi.error(
            e?.response?.data?.detail?.message ||
              e?.response?.data?.detail ||
              e?.message ||
              t('common.operationFailed'),
          );
          actionRef.current?.reload();
          refreshOpenDetail();
        }
  };

  const executeCancel = async (record: ReceiptVoucher) => {
    try {
          await receiptService.cancelReceipt(record.id);
          messageApi.success(t(`${R}.voidSuccess`));
    actionRef.current?.reload();
          refreshOpenDetail();
        } catch (e: any) {
          messageApi.error(e?.message || t('common.operationFailed'));
        }
  };

  const executeRepairSettle = async (record: ReceiptVoucher) => {
    try {
      await receiptService.repairSettlement(record.id);
      messageApi.success(t(`${R}.repairSettleSuccess`));
      actionRef.current?.reload();
      refreshOpenDetail();
    } catch (e: unknown) {
      const msg = getApiErrorMessage(e, t('common.operationFailed'));
      if (shouldOpenManualRemediationAfterRepairFailure(msg, 'receipt')) {
        try {
          const detail = await receiptService.getReceipt(record.id);
          const snap = toReceiptRemediationSnapshot(detail);
          if (snap) {
            setRemediationVoucher(snap);
            messageApi.info(t(`${R}.repairSettleManualFallback`));
            return;
          }
        } catch {
          // fall through
        }
      }
      messageApi.error(msg);
    }
  };

  const executeUnconfirm = async (record: ReceiptVoucher) => {
    try {
      await receiptService.unconfirmReceipt(record.id);
      messageApi.success(t(`${R}.unconfirmSuccess`));
      actionRef.current?.reload();
      refreshOpenDetail();
    } catch (e: any) {
      messageApi.error(e?.message || t('common.operationFailed'));
    }
  };

  const executeDelete = async (record: ReceiptVoucher) => {
    try {
          await receiptService.deleteReceipt(record.id);
          messageApi.success(t('common.deleteSuccess'));
    actionRef.current?.reload();
          if (detailRetryIdRef.current === record.id) closeDetail();
        } catch (e: any) {
          messageApi.error(e?.message || t('common.operationFailed'));
        }
  };

  const openEdit = (record: ReceiptVoucher) => {
    const id = Number(record.id);
    if (!(id > 0)) return;
    navigate(receiptEditPath(id));
  };

  const handleUpdate = async (values: any) => {
    if (!editingForForm) return false;
    let formValues = {
      ...(values as Record<string, unknown>),
      pull_lines: resolveFormListFieldForSubmit(
        receiptFormRef,
        values as Record<string, unknown>,
        'pull_lines',
      ),
    };
    formValues = syncReceiptFormPullLinesFromHeader(formValues);
    try {
      assertBankAccountForPaymentMethod(
        formValues.payment_method as string,
        formValues.bank_account_id as number,
        t,
      );
    } catch (e: unknown) {
      messageApi.warning((e as Error).message);
      return false;
    }
    if (editingForForm.status === 'Draft') {
      const pullLineError = requireReceiptPullLinesForNormalSettlement(
        formValues.settlement_type,
        formValues.pull_lines,
        Number(formValues.total_amount),
        t,
      );
      if (pullLineError) {
        messageApi.warning(pullLineError);
        return false;
      }
    }
  const pull_lines =
      editingForForm.status === 'Draft'
        ? mapFormPullLinesToApi(formValues.pull_lines)
        : undefined;
    try {
      await receiptService.updateReceipt(editingForForm.id, {
        customer_id: formValues.customer_id,
        customer_name: customerOptions.find((o) => o.value === formValues.customer_id)?.label || '',
        total_amount: formValues.total_amount,
        ...(pull_lines !== undefined ? { pull_lines } : {}),
        receipt_date: formatDateTime(formValues.receipt_date || dayjs(), 'YYYY-MM-DD'),
        payment_method: formValues.payment_method,
        bank_account_id: formValues.bank_account_id,
        bank_account: resolveFinanceVoucherReferenceNote(
          bankAccounts,
          formValues.payment_method as string,
          formValues.bank_account_id as number,
          formValues.bank_account as string,
        ),
        ...counterpartyFieldsFromForm(formValues),
        settlement_type: formValues.settlement_type || 'normal',
        notes: formValues.notes,
        attachments: normalizeDocumentAttachments(formValues.attachments),
      });
      if (commitAfterSaveRef.current) {
        await receiptService.commitReceipt(editingForForm.id);
        messageApi.success(t(`${R}.toolbar.submitted`));
      } else {
        messageApi.success(t('common.updateSuccess'));
      }
      leaveReceiptFormPage();
      actionRef.current?.reload();
      refreshOpenDetail();
      return true;
    } catch (e: any) {
      messageApi.error(e?.message || t('common.updateFailed'));
      return false;
    }
  };

  const handleConfirm = async (record: ReceiptVoucher) => {
    getAntdModal().confirm({
      title: t(`${R}.confirmTitle`),
      content: t(`${R}.confirmContent`, { code: record.receipt_code }),
      onOk: () => executeConfirm(record),
    });
  };

  const handleCancel = async (record: ReceiptVoucher) => {
    getAntdModal().confirm({
      title: t(`${R}.voidTitle`),
      content: t(`${R}.voidContent`, { code: record.receipt_code }),
      onOk: () => executeCancel(record),
    });
  };

  const handleDelete = async (record: ReceiptVoucher) => {
    getAntdModal().confirm({
      title: t(`${R}.deleteTitle`),
      content: t(`${R}.deleteContent`, { code: record.receipt_code }),
      okType: 'danger',
      onOk: () => executeDelete(record),
    });
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    try {
      for (const key of keys) {
      await receiptService.deleteReceipt(Number(key));
      }
      messageApi.success(t(`${R}.batchDeleted`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('common.deleteFailed'));
    }
  };

  const handleBatchConfirm = async (keys: React.Key[]) => {
    try {
      for (const key of keys) {
      await receiptService.confirmReceipt(Number(key));
      }
      messageApi.success(t(`${R}.batchConfirmed`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaicaiwu.common.batchConfirmFailed'));
    }
  };

  const handleBatchCancel = async (keys: React.Key[]) => {
    try {
      for (const key of keys) {
      await receiptService.cancelReceipt(Number(key));
      }
      messageApi.success(t(`${R}.batchVoided`, { count: keys.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaicaiwu.common.batchVoidFailed'));
    }
  };

  const pullTableColumns = useMemo(
    () => [
      { title: t(`${R}.pullCol.receivableCode`), dataIndex: 'code', width: 220, ellipsis: true },
      { title: t('app.kuaicaiwu.common.customer'), dataIndex: 'customer_name', width: 200, ellipsis: true },
      {
        title: t('app.kuaicaiwu.common.businessStatus'),
        dataIndex: 'source_status',
        width: 120,
        align: 'center' as const,
        render: (v: unknown) => {
          const { text, color } = getStatusDisplay(v);
          return text === '-' ? '-' : <MarkerTag color={color}>{text}</MarkerTag>;
        },
      },
      {
        title: t('app.kuaicaiwu.common.reviewStatus'),
        dataIndex: 'review_status',
        width: 120,
        align: 'center' as const,
        render: (v) => renderPullQueryReviewStatus(t, v),
      },
      {
        title: t('app.kuaicaiwu.common.dueDate'),
        dataIndex: 'source_date',
        width: 120,
        render: (v: unknown) => (v ? formatDateTime(String(v), 'YYYY-MM-DD') : '-'),
      },
      {
        title: t('app.kuaicaiwu.receivable.col.remainingAmount'),
        dataIndex: 'remaining_amount',
        width: 140,
        align: 'right' as const,
        render: (v: unknown) => formatCurrencyAmount(v || 0),
      },
    ],
    [t],
  );

  const pullPreviewMaxPush =
    Number(
      pullPreviewData?.max_push_total
        ?? (pullPreviewData?.items || []).reduce(
          (sum, row) => sum + Number(row.max_push_quantity ?? 0),
          0,
        ),
    ) || 0;
  const formatPullMoney = (v: number) =>
    formatCurrencyAmount(v || 0);

  const tableRowsRef = useRef<ReceiptVoucher[]>([]);

  const handleBatchCreateRefund = async (keys: React.Key[]) => {
    if (!receiptRefundPerms.canCreate) {
      messageApi.warning(t('app.kuaicaiwu.receipt.batchRefundNoPermission'));
      return;
    }
    const ids = keys.map((k) => Number(k)).filter((id) => Number.isFinite(id) && id > 0);
    if (ids.length < 1) {
      messageApi.warning(t('app.kuaicaiwu.receipt.batchRefundSelectRequired'));
      return;
    }
    const rows = tableRowsRef.current.filter((r) => ids.includes(Number(r.id)));
    if (!rows.length) {
      messageApi.warning(t('app.kuaicaiwu.receipt.batchRefundRowsMissing'));
      return;
    }
    const customerIds = new Set(rows.map((r) => Number(r.customer_id || 0)).filter((id) => id > 0));
    if (customerIds.size > 1) {
      messageApi.warning(t('app.kuaicaiwu.receipt.batchRefundSameCustomer'));
      return;
    }
    const ineligible = rows.filter((r) => !canCreateRefundFromVoucher(r, 'receipt'));
    if (ineligible.length) {
      messageApi.warning(t('app.kuaicaiwu.receipt.batchRefundIneligible'));
      return;
    }
    navigate('/apps/kuaicaiwu/finance-management/receipt-refunds', {
      state: { pullSourceIds: ids },
    });
    setSelectedRowKeys([]);
  };

  const receiptToolbarAuditMenus = useMemo(() => {
    const selected = tableRowsRef.current.filter((row) => selectedRowKeys.includes(row.id));
    const reviewOf = (row: ReceiptVoucher) => receiptReviewRaw(row);
    const allowed = (row: ReceiptVoucher, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      records: ReceiptVoucher[],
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
    const canSubmit = Boolean(receiptPerms.canAction?.('submit'));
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
            run(submitRows, 'submit', canSubmit, (id) => receiptService.commitReceipt(id)),
        },
        {
          key: 'withdraw-submit',
          label: t(`${R}.toolbar.withdrawSubmit`),
          disabled: !selected.some((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit')),
          onClick: () =>
            run(
              selected.filter((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit')),
              'withdraw_submit',
              canSubmit,
              (id) => receiptService.withdrawReceipt(id),
            ),
        },
        {
          key: 'submit-review',
          label: t(`${R}.toolbar.submitReview`),
          disabled: !selected.some((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'submit_review')),
          onClick: () =>
            run(
              selected.filter((row) => reviewOf(row) === 'SUBMITTED' && allowed(row, 'submit_review')),
              'submit_review',
              canSubmit,
              (id) => receiptService.submitReceiptForReview(id),
              t(`${R}.toolbar.submitReviewNotAllowed`),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        commit: (id) => receiptService.commitReceipt(id),
        submitReview: (id) => receiptService.submitReceiptForReview(id),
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
          void runReceiptAuditBatch(
            'approve',
            approveRows.map((row) => Number(row.id)),
            approveRows,
            receiptAuditEnabled,
          ),
      },
      {
        key: 'withdraw-review',
        label: t(`${R}.toolbar.withdrawReview`),
        disabled: !selected.some(
          (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'withdraw_submit'),
        ),
        onClick: () =>
          run(
            selected.filter(
              (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'withdraw_submit'),
            ),
            'withdraw_submit',
            Boolean(receiptPerms.canAction?.('submit')),
            (id) => receiptService.withdrawReceipt(id),
          ),
      },
      {
        key: 'revoke',
        label: t(`${R}.toolbar.revoke`),
        disabled: !selected.some((row) => allowed(row, 'revoke_approval')),
        onClick: () =>
          run(
            selected.filter((row) => allowed(row, 'revoke_approval')),
            'revoke_approval',
            Boolean(receiptPerms.canAction?.('revoke')),
            (id) => receiptService.revokeReceipt(id),
          ),
      },
    ];
    return { submitItems, auditItems };
  }, [selectedRowKeys, t, messageApi, receiptPerms, receiptAuditEnabled, runReceiptAuditBatch]);

  const batchMenuItems = useMemo(() => [
    {
      key: 'batch-confirm',
      label: t('app.kuaicaiwu.common.batchConfirm'),
      requireConfirm: true,
      confirmTitle: (count: number) => t(`${R}.batchConfirmTitle`, { count }),
      confirmDescription: t(`${R}.batchConfirmDesc`),
      onClick: handleBatchConfirm,
    },
    {
      key: 'batch-create-refund',
      label: t('app.kuaicaiwu.receipt.batchCreateRefund'),
      onClick: handleBatchCreateRefund,
    },
    {
      key: 'batch-cancel',
      label: t('app.kuaicaiwu.common.batchVoid'),
      requireConfirm: true,
      confirmTitle: (count: number) => t(`${R}.batchVoidTitle`, { count }),
      confirmDescription: t(`${R}.batchVoidDesc`),
      onClick: handleBatchCancel,
    },
  ], [t, receiptRefundPerms.canCreate]);

  const receiptToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...receiptToolbarAuditMenus.submitItems,
      { key: 'receipt-batch-div-audit', label: '—', disabled: true, onClick: () => {} },
      ...receiptToolbarAuditMenus.auditItems,
      { key: 'receipt-batch-div-ops', label: '—', disabled: true, onClick: () => {} },
      ...batchMenuItems,
    ],
    [batchMenuItems, receiptToolbarAuditMenus.auditItems, receiptToolbarAuditMenus.submitItems],
  );

  const columns: ProColumns<ReceiptVoucher>[] = useMemo(() => [
    ...financeDocCodePartnerSearchColumns({
      docCodeLabel: t(`${R}.col.code`),
      docCodeField: 'receipt_code',
      partnerLabel: t('app.kuaicaiwu.common.customer'),
      partnerIdField: 'customer_id',
      partnerNameField: 'customer_name',
      partnerOptions: customerOptions,
    }),
    {
      // 有 RemainderFlex：主标识叠列 KeepWidth
      title: t(`${R}.col.code`),
      key: 'finance_doc_partner_stacked',
      dataIndex: 'receipt_code',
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
        const party = resolveDocumentStackedPartyPrimary(RECEIPT_FIELD, r);
        return (
          <UniTableStackedPrimaryCell
            primary={party?.primary ?? ''}
            primaryContent={party?.primaryContent}
            secondary={String(r.receipt_code ?? '')}
            onSecondaryClick={() => openDetail(r)}
          />
        );
      },
    },
    {
      title: t(`${R}.col.totalAmount`),
      dataIndex: 'total_amount',
      align: 'right',
      width: 130,
      minWidth: 130,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
      render: (_, r) => renderDocumentAmountDisplay(r.total_amount, RECEIPT_FIELD, 'total_amount'),
    },
    {
      title: t(`${R}.col.settledAmount`),
      dataIndex: 'settled_amount',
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
      title: t(`${R}.col.unsettledAmount`),
      dataIndex: 'unsettled_amount',
      align: 'right',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => (
        <span style={{ color: record.unsettled_amount > 0 ? '#1677ff' : 'inherit', fontWeight: 'bold' }}>
          {formatCurrencyAmount(record.unsettled_amount)}
        </span>
      ),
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
      title: t(`${R}.col.receiptDate`),
      key: 'finance_receipt_date',
      dataIndex: 'receipt_date',
      valueType: 'date',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
    },
    {
      title: t(`${R}.col.receiptDate`),
      dataIndex: 'receipt_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      order: 20,
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t(`${R}.col.paymentMethod`),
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
      title: t('app.kuaicaiwu.common.referenceNumber'),
      key: 'finance_voucher_reference',
      dataIndex: 'bank_account',
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      ellipsis: true,
      render: (_, record) => record.bank_account || '—',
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
      title: t(`${R}.settlementType.label`),
      dataIndex: 'settlement_type',
      hideInTable: true,
      order: 15,
      valueType: 'select',
      fieldProps: {
        options: receiptSettlementTypeOptions,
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
    ...financeDocCreatedUpdatedColumns<ReceiptVoucher>(t),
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
        const acts: React.ReactNode[] = [
          <Button key="det" {...rowActionKind('read')} onClick={() => openDetail(record)} />,
        ];
        if (record.status === 'Draft' && receiptReviewApproved(record) && receiptPerms.canAction?.('audit')) {
          acts.push(
            <ActionConfirmPopconfirm title={t(`${R}.confirmTitle`)} description={t(`${R}.confirmContent`, { code: record.receipt_code })} onConfirm={() => executeConfirm(record)}>
              <Button key="cf" {...rowActionKind('audit')} {...rowActionLabelKeep()} onClick={(e) => e.stopPropagation()}>
                {t(`${R}.confirmAction`)}
              </Button>
            </ActionConfirmPopconfirm>,
          );
        }
        if (record.status === 'Confirmed' && Number(record.unsettled_amount ?? 0) > 0) {
          acts.push(
            <ActionConfirmPopconfirm
              key="st"
              title={t(`${R}.repairSettleTitle`)}
              description={t(`${R}.repairSettleContent`, { code: record.receipt_code })}
              onConfirm={() => executeRepairSettle(record)}
            >
              <Button
                {...rowActionSettleVoucher('submit')}
                title={t(`${R}.repairSettleHint`)}
                onClick={(e) => e.stopPropagation()}
              />
            </ActionConfirmPopconfirm>,
          );
        }
        if (
          record.status === 'Confirmed' &&
          canCreateRefundFromVoucher(record, 'receipt') &&
          receiptRefundPerms.canCreate
        ) {
          acts.push(
            <Button
              key="refund"
              {...rowActionCreateRefund('create')}
              onClick={() =>
                navigate('/apps/kuaicaiwu/finance-management/receipt-refunds', {
                  state: { pullSourceIds: [record.id] },
                })
              }
            />,
          );
        }
        if (
          record.status === 'Confirmed' &&
          isFinanceVoucherCorrectionBlockedByRefund(record) &&
          receiptRefundPerms.canRead
        ) {
          acts.push(
            <Button
              key="view-refunds"
              {...rowActionKind('read')}
              {...rowActionLabelKeep()}
              onClick={(e) => {
                e.stopPropagation();
                navigate('/apps/kuaicaiwu/finance-management/receipt-refunds', {
                  state: { filterSourceId: record.id },
                });
              }}
            >
              {t(`${R}.viewRefunds`)}
            </Button>,
          );
        }
        if (record.status === 'Draft' && receiptReviewEditable(record) && receiptPerms.canUpdate) {
          acts.push(
            <Button key="ed" {...rowActionKind('update')} onClick={() => openEdit(record)} />,
          );
        }
        if (
          record.status === 'Confirmed' &&
          canCorrectFinanceVoucher(record) &&
          receiptPerms.canAction?.('revoke')
        ) {
          acts.push(
            <ActionConfirmPopconfirm
              title={t(`${R}.unconfirmTitle`)}
              description={t(`${R}.unconfirmContent`, { code: record.receipt_code })}
              onConfirm={() => executeUnconfirm(record)}
            >
              <Button key="uc" {...rowActionKind('revoke')} {...rowActionLabelKeep()} onClick={(e) => e.stopPropagation()}>
                {t(`${R}.unconfirm`)}
              </Button>
            </ActionConfirmPopconfirm>,
          );
        }
        if (
          record.status !== 'Cancelled' &&
          canCorrectFinanceVoucher(record) &&
          receiptPerms.canAction?.('revoke') &&
          record.status !== 'Confirmed'
        ) {
          acts.push(
            <ActionConfirmPopconfirm title={t(`${R}.voidTitle`)} description={t(`${R}.voidContent`, { code: record.receipt_code })} onConfirm={() => executeCancel(record)}>
              <Button key="ca" {...rowActionKind('revoke')} {...rowActionLabelKeep()} onClick={(e) => e.stopPropagation()}>
                {t(`${R}.voidAction`)}
              </Button>
            </ActionConfirmPopconfirm>,
          );
        }
        return acts;
      },
    },
  ], [t, customerOptions, receiptPerms, receiptRefundPerms, navigate, openDetail, handleConfirm, handleCancel, handleDelete, receiptSettlementTypeOptions]);



  const buildReceiptFormInitialValues = (detail: ReceiptVoucher) => ({
    customer_id: detail.customer_id,
    total_amount: detail.total_amount,
    receipt_date: detail.receipt_date ? dayjs(detail.receipt_date) : dayjs(),
    payment_method: detail.payment_method,
    settlement_type: detail.settlement_type || 'normal',
    bank_account_id: detail.bank_account_id,
    bank_account: detail.bank_account,
    counterparty_account_name: detail.counterparty_account_name,
    counterparty_bank_name: detail.counterparty_bank_name,
    counterparty_bank_account: detail.counterparty_bank_account,
    notes: detail.notes,
    attachments: mapAttachmentsToUploadList(
      detail.attachments as Parameters<typeof mapAttachmentsToUploadList>[0],
    ),
    pull_lines: (detail.pull_lines ?? []).map((line) => ({
      sourceType: line.source_type,
      sourceId: line.source_id,
      sourceCode: line.source_code,
      receiptAmount: line.amount,
      maxAmount: line.max_amount,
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
      const copyState = location.state as ReceiptCopySeedState | null;
      const seed = copyState?.receiptCopySeed;
      const base = {
        receipt_date: dayjs(),
        payment_method: BANK_TRANSFER_PAYMENT_METHOD,
        settlement_type: 'normal',
      };
      receiptFormRef.current?.resetFields();
      receiptFormRef.current?.setFieldsValue(seed ? { ...base, ...seed } : base);
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void receiptService
      .getReceipt(editRouteId)
      .then((detail) => {
        if (detail.status !== 'Draft' || !receiptReviewEditable(detail)) {
          messageApi.error(t(`${R}.editDraftOnly`));
          leaveReceiptFormPage();
          return;
        }
        setEditingForForm(detail);
        receiptFormRef.current?.resetFields();
        receiptFormRef.current?.setFieldsValue(buildReceiptFormInitialValues(detail));
      })
      .catch((e) => {
        messageApi.error(getApiErrorMessage(e, t('common.operationFailed')));
        leaveReceiptFormPage();
      })
      .finally(() => setFormPageLoading(false));
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveReceiptFormPage,
    location.key,
    location.state,
    messageApi,
    t,
  ]);

  const receiptFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveReceiptFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {isCreatePage
            ? t('app.kuaizhizao.menu.finance-management.receipts.new')
            : t('app.kuaizhizao.menu.finance-management.receipts.edit')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveReceiptFormPage}
        onSaveDraft={() => {
          commitAfterSaveRef.current = false;
          void receiptFormRef.current?.submit?.();
        }}
        onPrimarySubmit={() => {
          commitAfterSaveRef.current = true;
          void receiptFormRef.current?.submit?.();
        }}
        isCreatePage={isCreatePage}
        showSaveDraft
        saveDraftLabel={t('common.save')}
        primaryCreateLabel={t('common.submit')}
        primarySaveLabel={t('common.submit')}
        primaryLoading={formSubmitting}
        saveDraftLoading={formSubmitting}
      />
    </>
  );

  const handleReceiptFormFinish = async (values: Record<string, unknown>) => {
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
        <DocumentFormPageLayout header={receiptFormPageHeader}>
          <Spin spinning={formPageLoading || formSubmitting}>
            <div className="form-modal-content-inner">
              <ProForm
                formRef={receiptFormRef}
                grid={false}
                layout="vertical"
                submitter={false}
                onFinish={handleReceiptFormFinish}
                onValuesChange={(changedValues, allValues) => {
                  handleReceiptVoucherFormValuesChange(
                    receiptFormRef,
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
                <ReceiptVoucherFormBody
                  mode={isCreatePage ? 'create' : 'edit'}
                  bankAccounts={bankAccounts}
                  customerOptions={customerOptions}
                  paymentMethodOptions={paymentMethodOptions}
                  settlementTypeOptions={receiptSettlementTypeOptions}
                  showPullLines={showPullLines}
                  pullLineColumns={receiptFormLinePull.pullLineColumns}
                  pullLineHeaderExtra={receiptFormLinePull.renderPullLineHeaderActions()}
                />
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
        {showPullLines ? receiptFormLinePull.renderPullModals() : null}
      </>
    );
  }

  return (
    <>
    <ListPageTemplate>
      <UniTable<ReceiptVoucher>
        headerTitle={t(`${R}.pageTitle`)}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.receipt)}
        actionRef={actionRef}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        rowKey="id"
        columnPersistenceId="apps.kuaicaiwu.pages.finance-management.receipts.list-v6"
        showAdvancedSearch
        showCreateButton={false}
        createButtonText={t(`${R}.createTitle`)}
        onCreate={() => navigate(receiptCreatePath())}
        showDeleteButton
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        toolBarActions={[
          <UniBatchMenuButton
            key="receipt-submit"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('common.submit')}
            menuItems={receiptToolbarAuditMenus.submitItems}
          />,
          <UniBatchMenuButton
            key="receipt-audit"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('components.uniAction.audit')}
            menuItems={receiptToolbarAuditMenus.auditItems}
          />,
        ]}
        deleteConfirmTitle={t('app.kuaicaiwu.common.confirmBatchDelete')}
        deleteConfirmDescription={(count) => t(`${R}.deleteConfirm`, { count })}
        toolBarActionsAfterDelete={[
          <UniBatchMenuButton
            key="receipt-batch-actions"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('components.uniBatch.batchActions')}
            menuItems={receiptToolbarBatchMenuItems}
            appendAuditDetail={false}
          />,
        ]}
        toolBarRender={() => [
          <UniPullCreateToolbar
            compactKey="create-receipt-with-pull"
            createIcon={<PlusOutlined />}
            createLabel={t(`${R}.createTitle`)}
onCreate={() => navigate(receiptCreatePath())}
            menuItems={[
              ...buildKuaicaiwuPullCreateMenuItems([
                {
                  key: 'pull-from-receivable',
                  actionKey: 'receipt.pull_from_receivable',
                  onClick: pullFromReceivableQuery.openModal,
                },
              ]),
              { key: 'copy-divider', type: 'divider' },
              {
                key: 'copy-selected',
                label: t(`${R}.copySelectedCreate`),
                disabled: selectedRowKeys.length !== 1,
                onClick: () => {
                  const row = tableRowsRef.current.find((item) => selectedRowKeys.includes(item.id));
                  if (!row) return;
                  navigate(receiptCreatePath(), {
                    state: {
                      receiptCopySeed: {
                        customer_id: row.customer_id,
                        total_amount: row.total_amount,
                        receipt_date: dayjs(),
                        payment_method: row.payment_method,
                        settlement_type: row.settlement_type || 'normal',
                        bank_account_id: row.bank_account_id,
                        bank_account: row.bank_account,
                        counterparty_account_name: row.counterparty_account_name,
                        counterparty_bank_name: row.counterparty_bank_name,
                        counterparty_bank_account: row.counterparty_bank_account,
                        notes: row.notes,
                      },
                    } satisfies ReceiptCopySeedState,
                  });
                },
              },
            ]}
          />,
        ]}
        request={async (params, sort, _filter, searchFormValues) => {
          const listParams = resolveReceiptListParams(searchFormValues, sort);
          lastListParamsRef.current = listParams;
          const apiParams: ReceiptListParams = {
            skip: ((params.current || 1) - 1) * (params.pageSize || 20),
            limit: params.pageSize || 20,
            ...listParams,
          };
          const res = await receiptService.listReceipts(apiParams);
          return {
            data: res?.items || [],
            total: res?.total || 0,
            success: true,
          };
        }}
        skipFuzzyPinyinClientFilter
        pinnedTabsField={FINANCE_DOC_PINNED_STATUS_FIELD}
        columns={alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK)}
      />

      <UniPullQueryModal<PullReceivableCandidate>
        open={pullFromReceivableQuery.open}
        title={pullFromReceivableAction.label}
        onCancel={pullFromReceivableQuery.closeModal}
        onOk={() => {
          void pullFromReceivableQuery.handleConfirm();
        }}
        rowKey="id"
        columns={pullTableColumns}
        dataSource={pullFromReceivableQuery.dataSource}
        loading={pullFromReceivableQuery.loading}
        confirmLoading={pullFromReceivableQuery.confirmLoading}
        selectionType={pullFromReceivableQuery.selectionType}
        selectedRowKeys={pullFromReceivableQuery.selectedRowKeys}
        selectedRows={pullFromReceivableQuery.selectedRows}
        onSelectedRowKeysChange={pullFromReceivableQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromReceivableQuery.isRowDisabled}
        searchDraft={pullFromReceivableQuery.searchDraft}
        onSearchDraftChange={pullFromReceivableQuery.setSearchDraft}
        onSearchApply={pullFromReceivableQuery.handleSearchApply}
        onSearchClear={pullFromReceivableQuery.handleSearchClear}
        appliedKeyword={pullFromReceivableQuery.appliedKeyword}
        searchPlaceholder={t(`${R}.pullSearchPlaceholder`)}
        page={pullFromReceivableQuery.page}
        pageSize={pullFromReceivableQuery.pageSize}
        total={pullFromReceivableQuery.total}
        onPageChange={pullFromReceivableQuery.handlePageChange}
        scopeOptions={pullFromReceivableQuery.scopeOptions}
        scope={pullFromReceivableQuery.scope}
        onScopeChange={pullFromReceivableQuery.handleScopeChange}
        pullQuery={pullFromReceivableQuery.pullQuery}
        okText={pullFromReceivableAction.targetLabel}
      />

      <Modal
        title={t(`${R}.pullFormTitle`)}
        open={pullPreviewOpen}
        destroyOnHidden
        width={MODAL_CONFIG.STANDARD_WIDTH}
        zIndex={pullPreviewZIndex}
        onCancel={resetPullPreview}
        okText={pullFromReceivableAction.targetLabel}
        cancelText={t('common.cancel')}
        confirmLoading={pullSubmitting}
        onOk={() => void pullForm.submit()}
        okButtonProps={{
          disabled: !pullPreviewData || pullPreviewMaxPush <= 0,
        }}
      >
        {pullPreviewData ? (
              <ProForm
                key={`pull-receipt-${pullPreviewSourceIds.join('-')}`}
                form={pullForm}
                submitter={false}
                onFinish={handlePullCreateSubmit}
                layout="vertical"
                {...financeFormGridProps}
              >
                <ProFormText name="source_code" label={t(`${R}.pullCol.receivableCode`)} readonly colProps={financeColHalf} />
                <ProFormText name="customer_id" hidden />
                <ProFormText name="customer_name" label={t('app.kuaicaiwu.common.customer')} readonly colProps={financeColHalf} />
                <ProFormDigit
                  name="total_amount"
                  label={t(`${R}.col.amount`)}
                  min={0.01}
                  rules={[{ required: true, message: t(`${R}.col.amount`) }]}
                  fieldProps={financeAmountDigitFieldProps}
                  colProps={financeColHalf}
                />
                <ProFormDatePicker
                  name="receipt_date"
                  label={t(`${R}.col.receiptDate`)}
                  rules={[{ required: true }]}
                  fieldProps={{ style: { width: '100%' } }}
                  colProps={financeColHalf}
                />
                <ProFormSelect
                  name="payment_method"
                  label={t(`${R}.col.paymentMethod`)}
                  options={paymentMethodOptions}
                  rules={[{ required: true, message: t(`${R}.selectPaymentMethod`) }]}
                  colProps={financeColHalf}
                />
                <ProFormSelect
                  name="settlement_type"
                  label={t(`${R}.settlementType.label`)}
                  options={receiptSettlementTypeOptions}
                  initialValue="normal"
                  colProps={financeColHalf}
                />
                <LedgerAccountFormFields
                  accounts={bankAccounts}
                  accountLabel={t(`${R}.bankAccount`)}
                  noteLabel={t(`${R}.bankAccountNote`)}
                  acceptanceNoteDirection="receivable"
                  partnerFieldName="customer_id"
                />
                <ReceiptCounterpartyPayerFormSection />
                <ProFormTextArea name="notes" label={t('common.remark')} fieldProps={{ rows: 3 }} colProps={financeColFull} />
                <DocumentAttachmentsField category="receipt_attachments" />
              </ProForm>
        ) : null}
      </Modal>

      <FinanceVoucherDetailDrawer
        kind="receipt"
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
        linkedNotePath="/apps/kuaicaiwu/finance-management/notes-receivable"
        linkHandlers={voucherLinkHandlers}
        isRefund={false}
        extra={
          detailRecord ? (
            <DetailDrawerActions
              items={[
                {
                  key: 'create-refund',
                  visible:
                    detailRecord.status === 'Confirmed'
                    && canCreateRefundFromVoucher(detailRecord, 'receipt')
                    && Boolean(receiptRefundPerms.canCreate),
                  render: (
                    <Button
                      {...rowActionKind('submit')}
                      onClick={() =>
                        navigate('/apps/kuaicaiwu/finance-management/receipt-refunds', {
                          state: { pullSourceIds: [detailRecord.id] },
                        })
                      }
                    >
                      {t('app.kuaicaiwu.receiptRefund.pullCreate')}
                    </Button>
                  ),
                },
                {
                  key: 'view-refunds',
                  visible:
                    detailRecord.status === 'Confirmed'
                    && isFinanceVoucherCorrectionBlockedByRefund(detailRecord)
                    && Boolean(receiptRefundPerms.canRead),
                  render: (
                    <Button
                      {...rowActionKind('read')}
                      {...rowActionLabelKeep()}
                      onClick={() =>
                        navigate('/apps/kuaicaiwu/finance-management/receipt-refunds', {
                          state: { filterSourceId: detailRecord.id },
                        })
                      }
                    >
                      {t(`${R}.viewRefunds`)}
                    </Button>
                  ),
                },
                {
                  key: 'confirm',
                  visible:
                    detailRecord.status === 'Draft'
                    && receiptReviewApproved(detailRecord)
                    && Boolean(receiptPerms.canAction?.('audit')),
                  render: (
                    <Button {...rowActionKind('audit')} {...rowActionLabelKeep()} onClick={() => void handleConfirm(detailRecord)}>
                      {t(`${R}.confirmAction`)}
                    </Button>
                  ),
                },
                {
                  key: 'edit',
                  visible:
                    detailRecord.status === 'Draft'
                    && receiptReviewEditable(detailRecord)
                    && Boolean(receiptPerms.canUpdate),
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
                      title={t(`${R}.repairSettleTitle`)}
                      description={t(`${R}.repairSettleContent`, { code: detailRecord.receipt_code })}
                      onConfirm={() => executeRepairSettle(detailRecord)}
                    >
                      <Button {...rowActionSettleVoucher('submit')} title={t(`${R}.repairSettleHint`)}>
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
                    && Boolean(receiptPerms.canAction?.('revoke')),
                  render: (
                    <Button {...rowActionKind('revoke')} {...rowActionLabelKeep()} onClick={() => void executeUnconfirm(detailRecord)}>
                      {t(`${R}.unconfirm`)}
                    </Button>
                  ),
                },
                {
                  key: 'void',
                  visible:
                    detailRecord.status === 'Draft'
                    && canCorrectFinanceVoucher(detailRecord)
                    && Boolean(receiptPerms.canAction?.('revoke')),
                  render: (
                    <Button {...rowActionKind('revoke')} {...rowActionLabelKeep()} onClick={() => void handleCancel(detailRecord)}>
                      {t(`${R}.voidAction`)}
                    </Button>
                  ),
                },
                {
                  key: 'delete',
                  visible:
                    canCorrectFinanceVoucher(detailRecord)
                    && Boolean(receiptPerms.canDelete)
                    && ((detailRecord.status === 'Draft' && receiptReviewEditable(detailRecord))
                      || detailRecord.status === 'Cancelled'
                      || detailRecord.status === 'Confirmed'),
                  render: (
                    <Button danger {...rowActionKind('delete')} onClick={() => void handleDelete(detailRecord)}>
                      {t('common.delete')}
                    </Button>
                  ),
                },
              ]}
            />
          ) : null
        }
      />
      <VoucherRemediationSettleModal
        open={remediationVoucher != null}
        side="receipt"
        voucher={remediationVoucher}
        onClose={() => setRemediationVoucher(null)}
        onSuccess={() => {
          actionRef.current?.reload();
          refreshOpenDetail();
        }}
      />
    </ListPageTemplate>
    {receiptAuditModal}
    </>
  );
};

export default ReceiptsPage;
