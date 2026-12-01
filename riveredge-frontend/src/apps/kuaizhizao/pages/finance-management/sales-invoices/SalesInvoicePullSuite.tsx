/**
 * 销售发票（汇总）取单套件：与列表 UniTable 隔离，点登记后才挂载。
 */
import React, { useRef, useState, useEffect, useMemo, useCallback, forwardRef, useImperativeHandle, memo } from 'react';
import { ActionType, type ProFormInstance } from '@ant-design/pro-components';
import { App, Form, Input, Modal, theme } from 'antd';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ModalForm,
  ProForm,
  ProFormDatePicker,
  ProFormDigit,
  ProFormItem,
  ProFormMoney,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { apiRequest, formatApiErrorDetail } from '../../../../../services/api';
import {
  LedgerAccountFormFields,
  resolveLedgerAccountNote,
} from '../../../components/LedgerAccountFormFields';
import { bankAccountService, type BankAccount } from '../../../services/finance/bank-account';
import {
  assertBankAccountForPaymentMethod,
  BANK_TRANSFER_PAYMENT_METHOD,
  getPaymentMethodOptions,
  getChineseInvoiceTypeOptions,
} from '../../../utils/financeSharedOptions';
import {
  MODAL_CONFIG,
  MODAL_NESTED_ABOVE_PARENT_OFFSET,
} from '../../../../../components/layout-templates';
import {
  financeColFifth,
  financeColFull,
  financeColHalf,
  financeFormGridProps,
} from '../../../utils/financeFormLayout';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import {
  UniPullQueryModal,
  composePullRowDisabled,
  resolvePullConfirmNumericIds,
  resolvePullQueryPartnerKey,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import { loadFinancePullCandidatePage } from '../shared/loadFinancePullCandidatePage';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { getKuaicaiwuDocumentAction } from '../../../constants/financeDocumentActionRegistry';
import {
  salesInvoiceService,
  type SalesInvoicePullCandidate,
  type SalesInvoicePullPreview,
} from '../../../services/finance/sales-invoice';
import { salesInvoiceCapabilityReasonMessage } from '../../../utils/salesInvoiceCapabilityMessages';
import {
  convertInvoiceAmountBetweenModes,
  moneyExceedsMax,
  recalcEnteredAmountOnTaxRateChange,
  resolveInvoiceAmountsForSubmit,
  resolveInvoiceFormTaxRatePercent,
  type InvoiceAmountInputMode,
} from '../../../utils/invoiceAmountInput';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { getStatusDisplay } from '../../../constants/documentStatus';
import { formatDateTime, formatCurrencyAmount, formatAmount } from '../../../../../utils/format';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { SalesInvoicePartnerBankInfoField } from '../shared/SalesInvoicePartnerBankInfoField';
import {
  makeFinanceCustomerSelectRequest,
  resolveFinanceCustomerDisplayName,
} from '../shared/financePartnerReferenceSearch';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import {
  PurchaseDepartmentFormField,
  resolvePurchaseDepartmentFromApplicant,
  resolvePurchaseDepartmentPayload,
  usePurchaseDepartmentOptions,
} from '../../purchase-management/shared/PurchaseDepartmentFormField';
import {
  fetchSalesInvoicePullPreview,
  type SalesInvoicePullPreviewKind,
} from '../shared/salesInvoicePullPreviewKernel';

type PullPreviewKind = SalesInvoicePullPreviewKind;

const TAX_RATE_OPTIONS = [
  { label: '13%', value: 13 },
  { label: '9%', value: 9 },
  { label: '6%', value: 6 },
  { label: '1%', value: 1 },
  { label: '0%', value: 0 },
];

const P = 'app.kuaicaiwu.salesInvoice';
const SALES_INVOICE_RESOURCE = 'kuaicaiwu:sales-invoice';

function resolveApiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { detail?: unknown } }; message?: string };
  return (
    formatApiErrorDetail(err?.response?.data?.detail)
    || err?.message
    || fallback
  );
}

export type SalesInvoicePullHandle = {
  openFromSalesOrder: () => void;
  openFromSalesDelivery: () => void;
  openFromReceivable: () => void;
  openFromPartnerStatement: () => void;
  openCreate: (seed?: Record<string, unknown>) => void;
};

export type SalesInvoiceInboundNavState = {
  pushPartnerStatementId?: number;
  pullReceivableId?: number;
  openSalesInvoicePullFromPartnerStatement?: boolean;
};

export type SalesInvoicePullSuiteProps = {
  listActionRef: React.RefObject<ActionType | undefined>;
  inboundNavState?: SalesInvoiceInboundNavState | null;
};

const SalesInvoicePullSuiteInner = forwardRef<SalesInvoicePullHandle, SalesInvoicePullSuiteProps>(
function SalesInvoicePullSuite({ listActionRef, inboundNavState }, ref) {
  const actionRef = listActionRef;
  const createFormRef = useRef<ProFormInstance>();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const invoiceTypeOptions = useMemo(() => getChineseInvoiceTypeOptions(t), [t]);
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [createSeed, setCreateSeed] = useState<Record<string, unknown> | undefined>();
  const [pullSubmitting, setPullSubmitting] = useState(false);
  const [pullPreviewOpen, setPullPreviewOpen] = useState(false);
  const [pullPreviewLoading, setPullPreviewLoading] = useState(false);
  const [pullPreviewData, setPullPreviewData] = useState<SalesInvoicePullPreview | null>(null);
  const [pullPreviewSourceId, setPullPreviewSourceId] = useState<number | null>(null);
  const [pullPreviewKind, setPullPreviewKind] = useState<PullPreviewKind | null>(null);
  const [pullForm] = Form.useForm();
  const pullAmountModeRef = useRef<InvoiceAmountInputMode>('tax_inclusive');
  const pullTaxRateRef = useRef<number>(13);
  const pullFromSalesOrderCloseRef = useRef<(() => void) | null>(null);
  const pullFromSalesOrderOpenRef = useRef<(() => void) | null>(null);
  const pullFromSalesDeliveryCloseRef = useRef<(() => void) | null>(null);
  const pullFromSalesDeliveryOpenRef = useRef<(() => void) | null>(null);
  const pullFromReceivableCloseRef = useRef<(() => void) | null>(null);
  const pullFromReceivableOpenRef = useRef<(() => void) | null>(null);
  const pullFromPartnerStatementCloseRef = useRef<(() => void) | null>(null);
  const pullFromPartnerStatementOpenRef = useRef<(() => void) | null>(null);
  const pullPartnerStatementIdsRef = useRef<number[]>([]);
  const pullPartnerStatementCodesRef = useRef<string[]>([]);
  const pullApplicantDepartmentUuidRef = useRef<string | undefined>(undefined);
  const { token } = theme.useToken();
  const pullQueryModalZIndex = token.zIndexPopupBase + MODAL_NESTED_ABOVE_PARENT_OFFSET;
  const pullPreviewZIndex = pullQueryModalZIndex + MODAL_NESTED_ABOVE_PARENT_OFFSET;
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const bankAccountsLoadedRef = useRef(false);
  const { message: messageApi } = App.useApp();

  const showPullFlowNotice = useCallback(
    (kind: 'warning' | 'error', content: string, title?: string) => {
      const resolvedTitle =
        title ?? (kind === 'error' ? t('common.operationFailed') : t('common.hint'));
      const modalProps = {
        title: resolvedTitle,
        content,
        centered: true,
        zIndex: pullQueryModalZIndex + 100,
      };
      if (kind === 'error') {
        Modal.error(modalProps);
      } else {
        Modal.warning(modalProps);
      }
      messageApi.open({ type: kind, content, duration: 6 });
    },
    [messageApi, pullQueryModalZIndex, t],
  );
  const pullFromSalesOrderAction = getKuaicaiwuDocumentAction('sales_invoice.pull_from_sales_order');
  const pullFromSalesDeliveryAction = getKuaicaiwuDocumentAction('sales_invoice.pull_from_sales_delivery');
  const pullFromReceivableAction = getKuaicaiwuDocumentAction('sales_invoice.pull_from_receivable');
  const pullFromPartnerStatementAction = getKuaicaiwuDocumentAction('sales_invoice.pull_from_partner_statement');
  const currentUser = useCurrentUser();
  const {
    options: departmentOptions,
    loading: departmentOptionsLoading,
    resolveName: resolveDepartmentName,
  } = usePurchaseDepartmentOptions(pullPreviewOpen || createModalVisible);
  const ledgerPostingModeOptions = useMemo(
    () => [
      {
        label: t('app.kuaicaiwu.partnerStatement.ledgerPostingMode.immediate'),
        value: 'immediate',
      },
      {
        label: t('app.kuaicaiwu.partnerStatement.ledgerPostingMode.byInvoice'),
        value: 'by_invoice',
      },
    ],
    [t],
  );
  const receiptPerms = useResourcePermissions('kuaicaiwu:receipt');
  const paymentMethodOptions = useMemo(() => getPaymentMethodOptions(t), [t]);
  const concurrentReceiptEnabled = Form.useWatch('concurrent_receipt_enabled', pullForm);
  const canConcurrentReceipt =
    pullPreviewKind === 'receivable' && receiptPerms.canCreate && Number(pullPreviewData?.remaining_settle_amount ?? 0) > 0;

  const searchCustomers = useCallback(
    makeFinanceCustomerSelectRequest(SALES_INVOICE_RESOURCE),
    [],
  );

  useEffect(() => {
    if (!pullPreviewOpen || bankAccountsLoadedRef.current) return;
    bankAccountsLoadedRef.current = true;
    bankAccountService
      .list({ limit: 200, is_active: true })
      .then((res) => setBankAccounts(res.data))
      .catch(() => setBankAccounts([]));
  }, [pullPreviewOpen]);

  const handleCreate = async (values: any) => {
    const invoiceAmount = Number(values.invoice_amount) || 0;
    const taxRate = resolveInvoiceFormTaxRatePercent(values.tax_rate);
    const customerName = await resolveFinanceCustomerDisplayName(
      SALES_INVOICE_RESOURCE,
      Number(values.customer_id),
    );
    const data = {
      customer_id: values.customer_id,
      customer_name: customerName,
      invoice_number: String(values.invoice_number ?? '').trim(),
      invoice_date: formatDateTime(values.invoice_date || dayjs(), 'YYYY-MM-DD'),
      invoice_type: values.invoice_type || '增值税专用发票',
      tax_rate: taxRate,
      invoice_amount: invoiceAmount,
      notes: values.notes,
      partner_tax_no: values.partner_tax_no,
      partner_bank_info: values.partner_bank_info,
      partner_address_phone: values.partner_address_phone,
      attachments: normalizeDocumentAttachments(values.attachments),
    };
    try {
      await apiRequest('/apps/kuaizhizao/sales-invoices', {
        method: 'POST',
        data: { ...data, settlement_mode: 'summary' },
      });
      messageApi.success(t(`${P}.createSuccess`));
      setCreateModalVisible(false);
      setCreateSeed(undefined);
      actionRef.current?.reload();
      return true;
    } catch (e: unknown) {
      messageApi.error(resolveApiErrorMessage(e, t('common.createFailed')));
      return false;
    }
  };

  const resetPullPreview = () => {
    setPullPreviewOpen(false);
    setPullPreviewSourceId(null);
    setPullPreviewData(null);
    setPullPreviewKind(null);
    pullForm.resetFields();
  };

  const openPullPreview = async (
    kind: PullPreviewKind,
    sourceIdsInput: number | number[],
    options?: {
      closeSourceModal?: () => void;
      reopenSourceModal?: () => void;
      partnerStatementIds?: number[];
      partnerStatementCodes?: string[];
    },
  ) => {
    pullPartnerStatementIdsRef.current = options?.partnerStatementIds?.length
      ? [...options.partnerStatementIds]
      : [];
    pullPartnerStatementCodesRef.current = options?.partnerStatementCodes?.length
      ? [...options.partnerStatementCodes]
      : [];
    const sourceIds = (Array.isArray(sourceIdsInput) ? sourceIdsInput : [sourceIdsInput])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!sourceIds.length) {
      const sourceLabel =
        kind === 'sales_order'
          ? pullFromSalesOrderAction.sourceLabel
          : kind === 'sales_delivery'
            ? pullFromSalesDeliveryAction.sourceLabel
            : pullFromReceivableAction.sourceLabel;
      showPullFlowNotice('warning', t(`${P}.selectSource`, { label: sourceLabel }));
      return;
    }
    const sourceId = sourceIds[0];
    setPullPreviewKind(kind);
    setPullPreviewOpen(false);
    setPullPreviewLoading(true);
    setPullPreviewData(null);
    setPullPreviewSourceId(sourceId);
    const hideLoading = messageApi.loading(t(`${P}.pullPreviewLoading`), 0);
    try {
      if (kind === 'sales_order' && sourceIds.length > 1) {
        showPullFlowNotice('warning', t(`${P}.pull.sameCustomerRequired`));
        resetPullPreview();
        return;
      }
      const data = await fetchSalesInvoicePullPreview(
        kind,
        sourceIds,
        pullPartnerStatementIdsRef.current,
      );
      if (data.has_blocking_issues) {
        const blockedText =
          salesInvoiceCapabilityReasonMessage(data.blocking_reason, t)
          || (data.summary ? String(data.summary) : '')
          || t(`${P}.pullPreviewBlocked`);
        showPullFlowNotice('warning', blockedText, t(`${P}.pullPreviewBlocked`));
        resetPullPreview();
        return;
      }
      const maxPush =
        Number(
          data.max_push_total
            ?? (data.items || []).reduce(
              (sum, row) => sum + Number(row.max_push_quantity ?? 0),
              0,
            ),
        ) || 0;
      if (maxPush <= 0) {
        const noAmtText = (data.summary ? String(data.summary) : '') || t(`${P}.pullNoInvoiceableAmount`);
        showPullFlowNotice('warning', noAmtText, t(`${P}.pullNoInvoiceableAmount`));
        resetPullPreview();
        return;
      }
      options?.closeSourceModal?.();
      setPullPreviewData(data);
      setPullPreviewOpen(true);
    } catch (e: unknown) {
      showPullFlowNotice('error', resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
      resetPullPreview();
    } finally {
      hideLoading();
      setPullPreviewLoading(false);
    }
  };

  const isPullSalesInvoiceSelectable = useCallback(
    (record: SalesInvoicePullCandidate) => record.capabilities?.pull_sales_invoice?.allowed === true,
    [],
  );

  const pullConfirmFailed = useCallback(
    (error: unknown) => {
      showPullFlowNotice('error', resolveApiErrorMessage(error, t(`${P}.loadSourceFailed`)));
    },
    [showPullFlowNotice, t],
  );

  const pullQueryScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const basePullSalesInvoiceRowDisabled = useCallback(
    (record: SalesInvoicePullCandidate) => !isPullSalesInvoiceSelectable(record),
    [isPullSalesInvoiceSelectable],
  );

  const pullFromSalesOrderQuery = useUniPullQuery<SalesInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: basePullSalesInvoiceRowDisabled,
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullSalesInvoiceSelectable,
          (api) => salesInvoiceService.listSalesOrderPullCandidates(api),
          { serverPaginate: true },
        );
      } catch (e: unknown) {
        messageApi.error(resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const sourceIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!sourceIds.length) {
        showPullFlowNotice(
          'warning',
          t(`${P}.selectSource`, { label: pullFromSalesOrderAction.sourceLabel }),
        );
        return;
      }
      const selectedIdSet = new Set(sourceIds);
      const partnerKeys = new Set(
        rows
          .filter((x) => selectedIdSet.has(Number(x.id)))
          .map((x) => resolvePullQueryPartnerKey(x))
          .filter(Boolean),
      );
      if (partnerKeys.size > 1) {
        showPullFlowNotice('warning', t(`${P}.pull.sameCustomerRequired`));
        return;
      }
      await openPullPreview('sales_order', sourceIds, {
        closeSourceModal: () => pullFromSalesOrderCloseRef.current?.(),
        reopenSourceModal: () => pullFromSalesOrderOpenRef.current?.(),
      });
    },
    onConfirmFailed: pullConfirmFailed,
  });
  pullFromSalesOrderCloseRef.current = pullFromSalesOrderQuery.closeModal;
  pullFromSalesOrderOpenRef.current = pullFromSalesOrderQuery.openModal;

  const orderPullRowDisabled = useCallback(
    (record: SalesInvoicePullCandidate) =>
      composePullRowDisabled(record, {
        baseDisabled: basePullSalesInvoiceRowDisabled,
        selectedRows: pullFromSalesOrderQuery.selectedRows,
      }),
    [basePullSalesInvoiceRowDisabled, pullFromSalesOrderQuery.selectedRows],
  );

  const pullFromSalesDeliveryQuery = useUniPullQuery<SalesInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: basePullSalesInvoiceRowDisabled,
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullSalesInvoiceSelectable,
          (api) => salesInvoiceService.listSalesDeliveryPullCandidates(api),
          { serverPaginate: true },
        );
      } catch (e: unknown) {
        messageApi.error(resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const sourceIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!sourceIds.length) {
        showPullFlowNotice(
          'warning',
          t(`${P}.selectSource`, { label: pullFromSalesDeliveryAction.sourceLabel }),
        );
        return;
      }
      const selectedIdSet = new Set(sourceIds);
      const partnerKeys = new Set(
        rows
          .filter((x) => selectedIdSet.has(Number(x.id)))
          .map((x) => resolvePullQueryPartnerKey(x))
          .filter(Boolean),
      );
      if (partnerKeys.size > 1) {
        showPullFlowNotice('warning', t(`${P}.pull.sameCustomerRequired`));
        return;
      }
      await openPullPreview('sales_delivery', sourceIds, {
        closeSourceModal: () => pullFromSalesDeliveryCloseRef.current?.(),
        reopenSourceModal: () => pullFromSalesDeliveryOpenRef.current?.(),
      });
    },
    onConfirmFailed: pullConfirmFailed,
  });
  pullFromSalesDeliveryCloseRef.current = pullFromSalesDeliveryQuery.closeModal;
  pullFromSalesDeliveryOpenRef.current = pullFromSalesDeliveryQuery.openModal;

  const deliveryPullRowDisabled = useCallback(
    (record: SalesInvoicePullCandidate) =>
      composePullRowDisabled(record, {
        baseDisabled: basePullSalesInvoiceRowDisabled,
        selectedRows: pullFromSalesDeliveryQuery.selectedRows,
      }),
    [basePullSalesInvoiceRowDisabled, pullFromSalesDeliveryQuery.selectedRows],
  );

  const pullFromReceivableQuery = useUniPullQuery<SalesInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: basePullSalesInvoiceRowDisabled,
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullSalesInvoiceSelectable,
          (api) => salesInvoiceService.listReceivablePullCandidates(api),
          { serverPaginate: true },
        );
      } catch (e: unknown) {
        messageApi.error(resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const sourceIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!sourceIds.length) {
        showPullFlowNotice(
          'warning',
          t(`${P}.selectSource`, { label: pullFromReceivableAction.sourceLabel }),
        );
        return;
      }
      const selectedIdSet = new Set(sourceIds);
      const partnerKeys = new Set(
        rows
          .filter((x) => selectedIdSet.has(Number(x.id)))
          .map((x) => resolvePullQueryPartnerKey(x))
          .filter(Boolean),
      );
      if (partnerKeys.size > 1) {
        showPullFlowNotice('warning', t(`${P}.pull.sameCustomerRequired`));
        return;
      }
      await openPullPreview('receivable', sourceIds, {
        closeSourceModal: () => pullFromReceivableCloseRef.current?.(),
        reopenSourceModal: () => pullFromReceivableOpenRef.current?.(),
      });
    },
    onConfirmFailed: pullConfirmFailed,
  });
  pullFromReceivableCloseRef.current = pullFromReceivableQuery.closeModal;
  pullFromReceivableOpenRef.current = pullFromReceivableQuery.openModal;

  const openPreviewFromPartnerStatementRows = async (
    selected: SalesInvoicePullCandidate[],
  ) => {
    const sourceIds = selected
      .map((row) => Number(row.id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!sourceIds.length) {
      showPullFlowNotice(
        'warning',
        t(`${P}.selectSource`, { label: pullFromPartnerStatementAction.sourceLabel }),
      );
      return;
    }
    const partnerKeys = new Set(
      selected.map((x) => resolvePullQueryPartnerKey(x)).filter(Boolean),
    );
    if (partnerKeys.size > 1) {
      showPullFlowNotice('warning', t(`${P}.pull.sameCustomerRequired`));
      return;
    }
    const ledgerModes = new Set(
      selected.map((x) => (x.ledger_posting_mode === 'by_invoice' ? 'by_invoice' : 'immediate')),
    );
    if (ledgerModes.size > 1) {
      showPullFlowNotice('warning', t(`${P}.pull.partnerStatementSameLedgerModeRequired`));
      return;
    }
    const mode = ledgerModes.values().next().value as 'by_invoice' | 'immediate';
    const partnerStatementCodes = selected
      .map((row) => String(row.statement_code || row.doc_code || '').trim())
      .filter(Boolean);
    const openOpts = {
      closeSourceModal: () => pullFromPartnerStatementCloseRef.current?.(),
      reopenSourceModal: () => pullFromPartnerStatementOpenRef.current?.(),
      partnerStatementIds: sourceIds,
      partnerStatementCodes,
    };
    if (mode === 'by_invoice') {
      const deliveryIds = Array.from(
        new Set(
          selected.flatMap((row) =>
            (row.delivery_ids || []).map((id) => Number(id)).filter((id) => id > 0),
          ),
        ),
      );
      if (!deliveryIds.length) {
        showPullFlowNotice('warning', t('app.kuaicaiwu.partnerStatement.detail.pushSelectDelivery'));
        return;
      }
      await openPullPreview('sales_delivery', deliveryIds, openOpts);
      return;
    }
    const receivableIds = Array.from(
      new Set(
        selected.flatMap((row) =>
          (row.receivable_ids || []).map((id) => Number(id)).filter((id) => id > 0),
        ),
      ),
    );
    if (!receivableIds.length) {
      showPullFlowNotice('warning', t('app.kuaicaiwu.partnerStatement.detail.pushSelectReceivable'));
      return;
    }
    await openPullPreview('receivable', receivableIds, openOpts);
  };

  const openFromPushedPartnerStatement = async (statementId: number) => {
    try {
      const res = await salesInvoiceService.listPartnerStatementPullCandidates({
        skip: 0,
        limit: 1,
        ids: [statementId],
      });
      const row = (res.data ?? []).find((item) => Number(item.id) === statementId);
      if (!row) {
        showPullFlowNotice(
          'warning',
          t(`${P}.selectSource`, { label: pullFromPartnerStatementAction.sourceLabel }),
        );
        return;
      }
      if (row.capabilities?.pull_sales_invoice?.allowed !== true) {
        const blockedText =
          salesInvoiceCapabilityReasonMessage(row.capabilities?.pull_sales_invoice?.reason, t)
          || t(`${P}.pullPreviewBlocked`);
        showPullFlowNotice('warning', blockedText, t(`${P}.pullPreviewBlocked`));
        return;
      }
      await openPreviewFromPartnerStatementRows([row]);
    } catch (e: unknown) {
      showPullFlowNotice('error', resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
    }
  };

  const receivablePullRowDisabled = useCallback(
    (record: SalesInvoicePullCandidate) =>
      composePullRowDisabled(record, {
        baseDisabled: basePullSalesInvoiceRowDisabled,
        selectedRows: pullFromReceivableQuery.selectedRows,
      }),
    [basePullSalesInvoiceRowDisabled, pullFromReceivableQuery.selectedRows],
  );

  const pullFromPartnerStatementQuery = useUniPullQuery<SalesInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: basePullSalesInvoiceRowDisabled,
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullSalesInvoiceSelectable,
          (api) => salesInvoiceService.listPartnerStatementPullCandidates(api),
          { serverPaginate: true },
        );
      } catch (e: unknown) {
        messageApi.error(resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const sourceIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!sourceIds.length) {
        showPullFlowNotice(
          'warning',
          t(`${P}.selectSource`, { label: pullFromPartnerStatementAction.sourceLabel }),
        );
        return;
      }
      const selectedIdSet = new Set(sourceIds);
      await openPreviewFromPartnerStatementRows(
        rows.filter((x) => selectedIdSet.has(Number(x.id))),
      );
    },
    onConfirmFailed: pullConfirmFailed,
  });
  pullFromPartnerStatementCloseRef.current = pullFromPartnerStatementQuery.closeModal;
  pullFromPartnerStatementOpenRef.current = pullFromPartnerStatementQuery.openModal;

  const handlePullCreateSubmit = async (values: any) => {
    if (!pullPreviewData || !pullPreviewSourceId || !pullPreviewKind) {
      messageApi.warning(t(`${P}.pullPreviewIncomplete`));
      return false;
    }
    if (pullPreviewData.has_blocking_issues) {
      messageApi.warning(
        salesInvoiceCapabilityReasonMessage(pullPreviewData.blocking_reason, t)
          || t(`${P}.pullPreviewBlocked`),
      );
      return false;
    }
    const maxPush =
      Number(
        pullPreviewData.max_push_total
          ?? (pullPreviewData.items || []).reduce(
            (sum, row) => sum + Number(row.max_push_quantity ?? 0),
            0,
          ),
      ) || 0;
    const enteredAmount = Number(values.invoice_amount) || 0;
    if (enteredAmount <= 0) {
      messageApi.warning(t(`${P}.amountRequired`));
      return false;
    }
    const taxRate = resolveInvoiceFormTaxRatePercent(values.tax_rate);
    const amountMode = (values.amount_input_mode || 'tax_inclusive') as InvoiceAmountInputMode;
    const { invoiceAmountExcl: invoiceAmount, totalIncl: estimatedTotal } = resolveInvoiceAmountsForSubmit(
      enteredAmount,
      taxRate,
      amountMode,
      { maxTotalIncl: maxPush },
    );
    if (moneyExceedsMax(estimatedTotal, maxPush)) {
      messageApi.warning(t(`${P}.pullExceedMax`, { max: formatCurrencyAmount(maxPush) }));
      return false;
    }
    const wantReceipt = Boolean(values.concurrent_receipt_enabled) && pullPreviewKind === 'receivable';
    if (wantReceipt) {
      const settleAmt = Number(values.settle_amount) || 0;
      const maxSettle = Number(pullPreviewData.remaining_settle_amount ?? 0);
      if (settleAmt <= 0) {
        messageApi.warning(t(`${P}.concurrentReceiptAmountRequired`));
        return false;
      }
      if (settleAmt > maxSettle) {
        messageApi.warning(t(`${P}.concurrentReceiptExceedMax`, { max: formatCurrencyAmount(maxSettle) }));
        return false;
      }
      try {
        assertBankAccountForPaymentMethod(values.payment_method, values.bank_account_id, t);
      } catch (e: unknown) {
        messageApi.warning(e instanceof Error ? e.message : t(`${P}.concurrentReceiptAccountRequired`));
        return false;
      }
    }
    const sourceLabel =
      pullPreviewKind === 'sales_order'
        ? pullFromSalesOrderAction.sourceLabel
        : pullPreviewKind === 'sales_delivery'
          ? pullFromSalesDeliveryAction.sourceLabel
          : pullFromReceivableAction.sourceLabel;
    const departmentPayload = resolvePurchaseDepartmentPayload(
      values.department_id,
      resolveDepartmentName,
      values.department_name,
    );
    const pullLedgerMode =
      pullPreviewData.ledger_posting_mode === 'by_invoice' ? 'by_invoice' : 'immediate';
    setPullSubmitting(true);
    try {
      await apiRequest('/apps/kuaizhizao/sales-invoices', {
        method: 'POST',
        data: {
          settlement_mode: 'summary',
          customer_id: pullPreviewData.customer_id,
          customer_name: pullPreviewData.customer_name || '',
          settlement_closing_date: formatDateTime(
            values.settlement_closing_date || values.invoice_date || dayjs(),
            'YYYY-MM-DD',
          ),
          department_id: departmentPayload.department_id,
          department_name: departmentPayload.department_name,
          ledger_posting_mode: pullLedgerMode,
          sales_order_id: pullPreviewData.sales_order_id ?? undefined,
          sales_order_code: pullPreviewData.sales_order_code ?? pullPreviewData.source_code,
          receivable_id: pullPreviewKind === 'receivable' ? pullPreviewSourceId : pullPreviewData.receivable_id,
          receivable_code: pullPreviewKind === 'receivable' ? pullPreviewData.source_code : pullPreviewData.receivable_code,
          source_type: pullPreviewKind,
          source_id: pullPreviewSourceId,
          invoice_number: String(values.invoice_number ?? '').trim(),
          invoice_date: formatDateTime(values.invoice_date || dayjs(), 'YYYY-MM-DD'),
          invoice_type: values.invoice_type || '增值税专用发票',
          tax_rate: taxRate,
          invoice_amount: invoiceAmount,
          total_amount: estimatedTotal,
          notes:
            String(values.notes ?? '').trim() ||
            (pullPartnerStatementIdsRef.current.length
              ? t('app.kuaicaiwu.common.createdFromSourceNote', {
                  source: pullFromPartnerStatementAction.sourceLabel,
                  code: (pullPartnerStatementCodesRef.current.length
                    ? pullPartnerStatementCodesRef.current
                    : pullPartnerStatementIdsRef.current.map(String)
                  ).join('、'),
                })
              : t(`${P}.pullNotes`, { source: sourceLabel, code: pullPreviewData.source_code })),
          attachments: normalizeDocumentAttachments(values.attachments),
          ...(pullPartnerStatementIdsRef.current.length
            ? { partner_statement_ids: pullPartnerStatementIdsRef.current }
            : {}),
          ...(wantReceipt
            ? {
                concurrent_settlement: {
                  enabled: true,
                  total_amount: Number(values.settle_amount),
                  payment_method: values.payment_method,
                  bank_account_id: values.bank_account_id,
                  bank_account: resolveLedgerAccountNote(
                    bankAccounts,
                    values.bank_account_id,
                    values.bank_account,
                  ),
                  voucher_date: formatDateTime(values.settle_date || dayjs(), 'YYYY-MM-DD'),
                  notes: String(values.settle_notes ?? '').trim() || undefined,
                },
              }
            : {}),
        },
      });
      messageApi.success(
        wantReceipt
          ? t(`${P}.pullCreateWithReceiptSuccess`, { target: pullFromReceivableAction.targetLabel })
          : t(`${P}.pullCreateSuccess`, { target: pullFromSalesOrderAction.targetLabel }),
      );
      resetPullPreview();
      actionRef.current?.reload();
      return true;
    } catch (e: unknown) {
      messageApi.error(resolveApiErrorMessage(e, t('common.createFailed')));
      return false;
    } finally {
      setPullSubmitting(false);
    }
  };

  const pullDeliveryColumns = useMemo(
    () => [
      {
        title: t(`${P}.pull.col.deliveryDate`),
        dataIndex: 'source_date',
        width: 120,
        render: (v: string) => (v ? formatDateTime(v, 'YYYY-MM-DD') : '-'),
      },
      {
        title: t(`${P}.pull.col.deliveryCode`),
        dataIndex: 'delivery_code',
        width: 168,
        ellipsis: true,
        render: (_: unknown, row: SalesInvoicePullCandidate) =>
          row.delivery_code || row.doc_code || row.code,
      },
      {
        title: t('app.kuaicaiwu.common.customer'),
        dataIndex: 'customer_name',
        width: 160,
        ellipsis: true,
      },
      {
        title: t(`${P}.pull.col.invoiceableAmount`),
        dataIndex: 'invoiceable_amount',
        width: 120,
        align: 'right' as const,
        render: (_: unknown, row: SalesInvoicePullCandidate) =>
          row.invoiceable_amount != null
            ? formatCurrencyAmount(row.invoiceable_amount)
            : '—',
      },
      {
        title: t(`${P}.pull.col.invoicedAmount`),
        dataIndex: 'invoiced_amount',
        width: 120,
        align: 'right' as const,
        render: (v: number) => formatCurrencyAmount(v || 0),
      },
    ],
    [t],
  );

  const pullReceivableColumns = useMemo(
    () => [
      {
        title: t('components.uniPullQuery.documentDateColumn'),
        dataIndex: 'source_date',
        width: 120,
        render: (v: string) => (v ? formatDateTime(v, 'YYYY-MM-DD') : '-'),
      },
      {
        title: t(`${P}.pull.col.receivableCode`),
        dataIndex: 'receivable_code',
        width: 168,
        ellipsis: true,
        render: (_: unknown, row: SalesInvoicePullCandidate) =>
          row.receivable_code || row.doc_code || row.code,
      },
      {
        title: t('app.kuaicaiwu.common.customer'),
        dataIndex: 'customer_name',
        width: 160,
        ellipsis: true,
      },
      {
        title: t(`${P}.pull.col.invoiceableAmount`),
        dataIndex: 'invoiceable_amount',
        width: 120,
        align: 'right' as const,
        render: (_: unknown, row: SalesInvoicePullCandidate) =>
          row.invoiceable_amount != null
            ? formatCurrencyAmount(row.invoiceable_amount)
            : '—',
      },
      {
        title: t(`${P}.pull.col.invoicedAmount`),
        dataIndex: 'invoiced_amount',
        width: 120,
        align: 'right' as const,
        render: (v: number) => formatCurrencyAmount(v || 0),
      },
    ],
    [t],
  );

  const pullStatementColumns = useMemo(
    () => [
      {
        title: t('components.uniPullQuery.documentDateColumn'),
        dataIndex: 'source_date',
        width: 120,
        render: (v: string) => (v ? formatDateTime(v, 'YYYY-MM-DD') : '-'),
      },
      {
        title: t('app.kuaicaiwu.partnerStatement.col.code'),
        dataIndex: 'statement_code',
        width: 168,
        ellipsis: true,
        render: (_: unknown, row: SalesInvoicePullCandidate) =>
          row.statement_code || row.doc_code || row.code,
      },
      {
        title: t('app.kuaicaiwu.partnerStatement.col.customerName'),
        dataIndex: 'customer_name',
        width: 160,
        ellipsis: true,
      },
      {
        title: t('app.kuaicaiwu.partnerStatement.col.statementAmount'),
        dataIndex: 'period_amount',
        width: 128,
        align: 'right' as const,
        render: (_: unknown, row: SalesInvoicePullCandidate) =>
          row.period_amount != null ? formatCurrencyAmount(row.period_amount) : '—',
      },
      {
        title: t(`${P}.pull.col.invoiceableAmount`),
        dataIndex: 'invoiceable_amount',
        width: 120,
        align: 'right' as const,
        render: (v: number) => formatCurrencyAmount(v || 0),
      },
      {
        title: t(`${P}.pull.col.invoicedAmount`),
        dataIndex: 'invoiced_amount',
        width: 120,
        align: 'right' as const,
        render: (v: number) => formatCurrencyAmount(v || 0),
      },
      {
        title: t('app.kuaicaiwu.partnerStatement.col.amountBasis'),
        dataIndex: 'amount_basis',
        width: 88,
        render: (v: unknown) =>
          v === 'tax_exclusive'
            ? t('app.kuaicaiwu.partnerStatement.amountBasis.taxExclusive')
            : t('app.kuaicaiwu.partnerStatement.amountBasis.taxInclusive'),
      },
    ],
    [t],
  );

  const pullTableColumns = useMemo(
    () => [
      { title: t(`${P}.pull.col.sourceCode`), dataIndex: 'code', width: 220, ellipsis: true },
      { title: t('app.kuaicaiwu.common.customer'), dataIndex: 'customer_name', width: 220, ellipsis: true },
      {
        title: t(`${P}.pull.col.docStatus`),
        dataIndex: 'source_status',
        width: 130,
        align: 'center' as const,
        render: (v: string) => {
          const { text, color } = getStatusDisplay(v);
          return text === '-' ? '-' : <MarkerTag color={color}>{text}</MarkerTag>;
        },
      },
      {
        title: t('app.kuaicaiwu.common.businessDate'),
        dataIndex: 'source_date',
        width: 130,
        render: (v: string) => (v ? formatDateTime(v, 'YYYY-MM-DD') : '-'),
      },
      {
        title: t('app.kuaicaiwu.invoice.col.totalAmount'),
        dataIndex: 'amount',
        width: 140,
        align: 'right' as const,
        render: (v: number) => formatCurrencyAmount(v || 0),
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
  const pullPreviewTargetLabel =
    pullPreviewKind === 'sales_delivery'
      ? pullFromSalesDeliveryAction.targetLabel
      : pullPreviewKind === 'receivable'
        ? pullFromReceivableAction.targetLabel
        : pullFromSalesOrderAction.targetLabel;

  const pullFormInitialValues = useMemo(() => {
    if (!pullPreviewData || !pullPreviewKind) return undefined;
    const maxPush =
      Number(
        pullPreviewData.max_push_total
          ?? (pullPreviewData.items || []).reduce(
            (sum, row) => sum + Number(row.max_push_quantity ?? 0),
            0,
          ),
      ) || 0;
    const taxRate = resolveInvoiceFormTaxRatePercent(pullPreviewData.tax_rate);
    const defaultIncl = maxPush > 0 ? maxPush : undefined;
    const sourceLabel =
      pullPreviewKind === 'sales_order'
        ? pullFromSalesOrderAction.sourceLabel
        : pullPreviewKind === 'sales_delivery'
          ? pullFromSalesDeliveryAction.sourceLabel
          : pullFromReceivableAction.sourceLabel;
    const maxSettle = Number(pullPreviewData.remaining_settle_amount ?? 0);
    const ledgerMode =
      pullPreviewData.ledger_posting_mode === 'by_invoice' ? 'by_invoice' : 'immediate';
    const deptUuid = currentUser?.department?.uuid;
    if (deptUuid) {
      pullApplicantDepartmentUuidRef.current = deptUuid;
    }
    const deptDefaults = resolvePurchaseDepartmentFromApplicant(deptUuid, departmentOptions);
    const invoiceDay = dayjs();
    return {
      source_code: pullPreviewData.source_code,
      customer_name: pullPreviewData.customer_name,
      invoice_date: invoiceDay,
      settlement_closing_date: invoiceDay,
      ledger_posting_mode: ledgerMode,
      ...deptDefaults,
      invoice_type: '增值税专用发票',
      tax_rate: taxRate,
      amount_input_mode: 'tax_inclusive' as InvoiceAmountInputMode,
      invoice_amount: defaultIncl,
      notes:
        pullPartnerStatementIdsRef.current.length
          ? t('app.kuaicaiwu.common.createdFromSourceNote', {
              source: pullFromPartnerStatementAction.sourceLabel,
              code: (pullPartnerStatementCodesRef.current.length
                ? pullPartnerStatementCodesRef.current
                : pullPartnerStatementIdsRef.current.map(String)
              ).join('、'),
            })
          : t(`${P}.pullNotes`, { source: sourceLabel, code: pullPreviewData.source_code }),
      concurrent_receipt_enabled: false,
      settle_amount: maxSettle > 0 ? maxSettle : undefined,
      settle_date: dayjs(),
      payment_method: BANK_TRANSFER_PAYMENT_METHOD,
    };
  }, [
    pullPreviewData,
    pullPreviewKind,
    pullFromSalesOrderAction.sourceLabel,
    pullFromSalesDeliveryAction.sourceLabel,
    pullFromReceivableAction.sourceLabel,
    pullFromPartnerStatementAction.sourceLabel,
    t,
    currentUser?.department?.uuid,
    departmentOptions,
  ]);

  useEffect(() => {
    if (!departmentOptions.length) return;
    const pendingUuid = String(pullApplicantDepartmentUuidRef.current ?? '').trim();
    if (!pendingUuid) return;
    if (!pullPreviewOpen) return;
    const existing = pullForm.getFieldValue('department_id');
    if (existing != null && existing !== '') return;
    const payload = resolvePurchaseDepartmentFromApplicant(pendingUuid, departmentOptions);
    if (payload.department_id == null) return;
    pullForm.setFieldsValue(payload);
  }, [departmentOptions, pullPreviewOpen, pullForm]);

  const inboundHandledRef = useRef(false);
  useEffect(() => {
    if (inboundHandledRef.current) return;
    const state = inboundNavState ?? ((location.state ?? null) as SalesInvoiceInboundNavState | null);
    if (
      !state?.pushPartnerStatementId
      && !state?.openSalesInvoicePullFromPartnerStatement
      && !state?.pullReceivableId
    ) {
      return;
    }
    inboundHandledRef.current = true;
    if (location.state) {
      navigate(location.pathname, { replace: true, state: null });
    }
    if (state.pushPartnerStatementId) {
      const statementId = Number(state.pushPartnerStatementId);
      if (!Number.isFinite(statementId) || statementId <= 0) return;
      void openFromPushedPartnerStatement(statementId);
      return;
    }
    if (state.openSalesInvoicePullFromPartnerStatement) {
      pullFromPartnerStatementQuery.openModal();
      return;
    }
    const pullReceivableId = state.pullReceivableId;
    if (!pullReceivableId) return;
    void openPullPreview('receivable', pullReceivableId);
  }, [inboundNavState, location.state, location.pathname, navigate]);

  useEffect(() => {
    if (!pullPreviewOpen || pullPreviewLoading || !pullFormInitialValues) return;
    pullAmountModeRef.current = 'tax_inclusive';
    pullTaxRateRef.current = resolveInvoiceFormTaxRatePercent(pullFormInitialValues.tax_rate);
    pullForm.setFieldsValue(pullFormInitialValues);
  }, [pullPreviewOpen, pullPreviewLoading, pullFormInitialValues, pullForm]);

  const pullAmountInputMode = Form.useWatch('amount_input_mode', pullForm) as InvoiceAmountInputMode | undefined;
  const pullTaxRateWatch = Form.useWatch('tax_rate', pullForm);
  const pullInvoiceAmountWatch = Form.useWatch('invoice_amount', pullForm);
  const pullAmountCounterpartHint = useMemo(() => {
    const entered = Number(pullInvoiceAmountWatch || 0);
    const taxRate = resolveInvoiceFormTaxRatePercent(pullTaxRateWatch);
    if (!(entered > 0)) return '';
    const mode = (pullAmountInputMode || 'tax_inclusive') as InvoiceAmountInputMode;
    const resolved = resolveInvoiceAmountsForSubmit(entered, taxRate, mode, {
      maxTotalIncl: pullPreviewMaxPush,
    });
    if (mode === 'tax_inclusive') {
      return t(`${P}.form.amountHintExcl`, { amount: formatAmount(resolved.invoiceAmountExcl) });
    }
    return t(`${P}.form.amountHintIncl`, {
      amount: formatAmount(resolved.totalIncl),
    });
  }, [pullAmountInputMode, pullInvoiceAmountWatch, pullTaxRateWatch, pullPreviewMaxPush, t]);

  const handlePullPreviewOk = async () => {
    if (pullPreviewLoading || !pullPreviewData) {
      messageApi.warning(t(`${P}.pullPreviewIncomplete`));
      return;
    }
    if (pullPreviewData.has_blocking_issues) {
      messageApi.warning(
        salesInvoiceCapabilityReasonMessage(pullPreviewData.blocking_reason, t)
          || t(`${P}.pullPreviewBlocked`),
      );
      return;
    }
    if (pullPreviewMaxPush <= 0) {
      messageApi.warning(t(`${P}.pullNoInvoiceableAmount`));
      return;
    }
    try {
      const values = await pullForm.validateFields();
      await handlePullCreateSubmit(values);
    } catch {
      messageApi.warning(t(`${P}.pullFormValidationFailed`));
    }
  };

  useImperativeHandle(ref, () => ({
    openFromSalesOrder: () => pullFromSalesOrderQuery.openModal(),
    openFromSalesDelivery: () => pullFromSalesDeliveryQuery.openModal(),
    openFromReceivable: () => pullFromReceivableQuery.openModal(),
    openFromPartnerStatement: () => pullFromPartnerStatementQuery.openModal(),
    openCreate: (seed) => {
      setCreateSeed(seed);
      setCreateModalVisible(true);
    },
  }));

  return (
    <>
      {pullFromSalesOrderQuery.open ? (
      <UniPullQueryModal<SalesInvoicePullCandidate>
        open={pullFromSalesOrderQuery.open}
        title={pullFromSalesOrderAction.label}
        onCancel={pullFromSalesOrderQuery.closeModal}
        onOk={pullFromSalesOrderQuery.handleConfirm}
        zIndex={pullQueryModalZIndex}
        rowKey="id"
        columns={pullTableColumns}
        dataSource={pullFromSalesOrderQuery.dataSource}
        loading={pullFromSalesOrderQuery.loading}
        confirmLoading={pullFromSalesOrderQuery.confirmLoading}
        selectionType={pullFromSalesOrderQuery.selectionType}
        selectedRowKeys={pullFromSalesOrderQuery.selectedRowKeys}
        selectedRows={pullFromSalesOrderQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesOrderQuery.handleSelectedRowKeysChange}
        isRowDisabled={orderPullRowDisabled}
        searchDraft={pullFromSalesOrderQuery.searchDraft}
        onSearchDraftChange={pullFromSalesOrderQuery.setSearchDraft}
        onSearchApply={pullFromSalesOrderQuery.handleSearchApply}
        onSearchClear={pullFromSalesOrderQuery.handleSearchClear}
        appliedKeyword={pullFromSalesOrderQuery.appliedKeyword}
        searchPlaceholder={t(`${P}.pull.searchPlaceholder`)}
        page={pullFromSalesOrderQuery.page}
        pageSize={pullFromSalesOrderQuery.pageSize}
        total={pullFromSalesOrderQuery.total}
        onPageChange={pullFromSalesOrderQuery.handlePageChange}
        scopeOptions={pullFromSalesOrderQuery.scopeOptions}
        scope={pullFromSalesOrderQuery.scope}
        onScopeChange={pullFromSalesOrderQuery.handleScopeChange}
        pullQuery={pullFromSalesOrderQuery.pullQuery}
        okText={pullFromSalesOrderAction.targetLabel}
      />
      ) : null}

      {pullFromSalesDeliveryQuery.open ? (
      <UniPullQueryModal<SalesInvoicePullCandidate>
        open={pullFromSalesDeliveryQuery.open}
        title={pullFromSalesDeliveryAction.label}
        onCancel={pullFromSalesDeliveryQuery.closeModal}
        onOk={pullFromSalesDeliveryQuery.handleConfirm}
        zIndex={pullQueryModalZIndex}
        rowKey="id"
        columns={pullDeliveryColumns}
        dataSource={pullFromSalesDeliveryQuery.dataSource}
        loading={pullFromSalesDeliveryQuery.loading}
        confirmLoading={pullFromSalesDeliveryQuery.confirmLoading}
        selectionType={pullFromSalesDeliveryQuery.selectionType}
        selectedRowKeys={pullFromSalesDeliveryQuery.selectedRowKeys}
        selectedRows={pullFromSalesDeliveryQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesDeliveryQuery.handleSelectedRowKeysChange}
        isRowDisabled={deliveryPullRowDisabled}
        searchDraft={pullFromSalesDeliveryQuery.searchDraft}
        onSearchDraftChange={pullFromSalesDeliveryQuery.setSearchDraft}
        onSearchApply={pullFromSalesDeliveryQuery.handleSearchApply}
        onSearchClear={pullFromSalesDeliveryQuery.handleSearchClear}
        appliedKeyword={pullFromSalesDeliveryQuery.appliedKeyword}
        searchPlaceholder={t(`${P}.pull.searchPlaceholder`)}
        page={pullFromSalesDeliveryQuery.page}
        pageSize={pullFromSalesDeliveryQuery.pageSize}
        total={pullFromSalesDeliveryQuery.total}
        onPageChange={pullFromSalesDeliveryQuery.handlePageChange}
        scopeOptions={pullFromSalesDeliveryQuery.scopeOptions}
        scope={pullFromSalesDeliveryQuery.scope}
        onScopeChange={pullFromSalesDeliveryQuery.handleScopeChange}
        pullQuery={pullFromSalesDeliveryQuery.pullQuery}
        okText={pullFromSalesDeliveryAction.targetLabel}
      />
      ) : null}

      {pullFromReceivableQuery.open ? (
      <UniPullQueryModal<SalesInvoicePullCandidate>
        open={pullFromReceivableQuery.open}
        title={pullFromReceivableAction.label}
        onCancel={pullFromReceivableQuery.closeModal}
        onOk={pullFromReceivableQuery.handleConfirm}
        zIndex={pullQueryModalZIndex}
        rowKey="id"
        columns={pullReceivableColumns}
        dataSource={pullFromReceivableQuery.dataSource}
        loading={pullFromReceivableQuery.loading}
        confirmLoading={pullFromReceivableQuery.confirmLoading}
        selectionType={pullFromReceivableQuery.selectionType}
        selectedRowKeys={pullFromReceivableQuery.selectedRowKeys}
        selectedRows={pullFromReceivableQuery.selectedRows}
        onSelectedRowKeysChange={pullFromReceivableQuery.handleSelectedRowKeysChange}
        isRowDisabled={receivablePullRowDisabled}
        searchDraft={pullFromReceivableQuery.searchDraft}
        onSearchDraftChange={pullFromReceivableQuery.setSearchDraft}
        onSearchApply={pullFromReceivableQuery.handleSearchApply}
        onSearchClear={pullFromReceivableQuery.handleSearchClear}
        appliedKeyword={pullFromReceivableQuery.appliedKeyword}
        searchPlaceholder={t(`${P}.pull.searchPlaceholder`)}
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
      ) : null}

      {pullFromPartnerStatementQuery.open ? (
      <UniPullQueryModal<SalesInvoicePullCandidate>
        open={pullFromPartnerStatementQuery.open}
        title={pullFromPartnerStatementAction.label}
        onCancel={pullFromPartnerStatementQuery.closeModal}
        onOk={pullFromPartnerStatementQuery.handleConfirm}
        zIndex={pullQueryModalZIndex}
        rowKey="id"
        columns={pullStatementColumns}
        dataSource={pullFromPartnerStatementQuery.dataSource}
        loading={pullFromPartnerStatementQuery.loading}
        confirmLoading={pullFromPartnerStatementQuery.confirmLoading}
        selectionType={pullFromPartnerStatementQuery.selectionType}
        selectedRowKeys={pullFromPartnerStatementQuery.selectedRowKeys}
        selectedRows={pullFromPartnerStatementQuery.selectedRows}
        onSelectedRowKeysChange={pullFromPartnerStatementQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromPartnerStatementQuery.isRowDisabled}
        searchDraft={pullFromPartnerStatementQuery.searchDraft}
        onSearchDraftChange={pullFromPartnerStatementQuery.setSearchDraft}
        onSearchApply={pullFromPartnerStatementQuery.handleSearchApply}
        onSearchClear={pullFromPartnerStatementQuery.handleSearchClear}
        appliedKeyword={pullFromPartnerStatementQuery.appliedKeyword}
        searchPlaceholder={t(`${P}.pull.searchPlaceholder`)}
        page={pullFromPartnerStatementQuery.page}
        pageSize={pullFromPartnerStatementQuery.pageSize}
        total={pullFromPartnerStatementQuery.total}
        onPageChange={pullFromPartnerStatementQuery.handlePageChange}
        scopeOptions={pullFromPartnerStatementQuery.scopeOptions}
        scope={pullFromPartnerStatementQuery.scope}
        onScopeChange={pullFromPartnerStatementQuery.handleScopeChange}
        pullQuery={pullFromPartnerStatementQuery.pullQuery}
        okText={pullFromPartnerStatementAction.targetLabel}
      />
      ) : null}

      <Modal
        title={t(`${P}.pullFormTitle`)}
        open={pullPreviewOpen}
        destroyOnHidden
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        zIndex={pullPreviewZIndex}
        onCancel={resetPullPreview}
        okText={pullPreviewTargetLabel}
        cancelText={t('common.cancel')}
        confirmLoading={pullSubmitting}
        onOk={() => {
          void handlePullPreviewOk();
        }}
        okButtonProps={{
          disabled: !pullPreviewData || pullPreviewMaxPush <= 0,
        }}
      >
        {pullPreviewData ? (
              <ProForm
                key={`pull-sales-invoice-${pullPreviewKind}-${pullPreviewSourceId}`}
                form={pullForm}
                initialValues={pullFormInitialValues}
                submitter={false}
                onFinish={handlePullCreateSubmit}
                layout="vertical"
                {...financeFormGridProps}
              >
                <ProFormText
                  name="source_code"
                  label={t(`${P}.form.sourceCode`)}
                  readonly
                  colProps={financeColFifth}
                />
                <ProFormText
                  name="invoice_number"
                  label={t('app.kuaicaiwu.invoice.col.invoiceNumber')}
                  placeholder={t(`${P}.form.invoiceNumberOptional`)}
                  colProps={financeColFifth}
                />
                <ProFormSelect
                  name="invoice_type"
                  label={t(`${P}.col.invoiceType`)}
                  options={invoiceTypeOptions}
                  rules={[{ required: true, message: t(`${P}.form.selectInvoiceType`) }]}
                  colProps={financeColFifth}
                />
                <ProFormDatePicker
                  name="invoice_date"
                  label={t('app.kuaicaiwu.common.invoiceDate')}
                  tooltip={t('app.kuaicaiwu.common.invoiceDateTip')}
                  rules={[{ required: true, message: t(`${P}.form.selectInvoiceDate`) }]}
                  fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
                  colProps={financeColFifth}
                />
                <ProFormDatePicker
                  name="settlement_closing_date"
                  label={t(`${P}.col.settlementClosingDate`)}
                  tooltip={t(`${P}.form.settlementClosingDateTip`)}
                  rules={[{ required: true, message: t(`${P}.form.settlementClosingDateRequired`) }]}
                  fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
                  colProps={financeColFifth}
                />
                <ProFormItem label={t('app.kuaicaiwu.common.customer')} colProps={financeColFifth}>
                  <Input disabled value={pullPreviewData.customer_name || ''} placeholder="—" />
                </ProFormItem>
                <ProFormSelect
                  name="ledger_posting_mode"
                  label={t('app.kuaicaiwu.partnerStatement.ledgerPostingMode')}
                  tooltip={t(`${P}.form.ledgerPostingModePullHint`)}
                  options={ledgerPostingModeOptions}
                  disabled
                  rules={[{ required: true }]}
                  colProps={financeColFifth}
                />
                <PurchaseDepartmentFormField
                  options={departmentOptions}
                  loading={departmentOptionsLoading}
                  colProps={financeColFifth}
                />
                <ProFormSelect
                  name="tax_rate"
                  label={t(`${P}.form.taxRate`)}
                  options={TAX_RATE_OPTIONS}
                  rules={[{ required: true, message: t(`${P}.form.selectTaxRate`) }]}
                  colProps={financeColFifth}
                  fieldProps={{
                    onChange: (nextRate: number) => {
                      const prevRate = pullTaxRateRef.current;
                      const mode = (pullForm.getFieldValue('amount_input_mode')
                        || 'tax_inclusive') as InvoiceAmountInputMode;
                      const current = Number(pullForm.getFieldValue('invoice_amount')) || 0;
                      const next = resolveInvoiceFormTaxRatePercent(nextRate, prevRate);
                      if (current > 0) {
                        pullForm.setFieldValue(
                          'invoice_amount',
                          recalcEnteredAmountOnTaxRateChange(current, prevRate, next, mode),
                        );
                      }
                      pullTaxRateRef.current = next;
                    },
                  }}
                />
                <ProFormItem name="amount_input_mode" label={t(`${P}.form.amountInputMode`)} colProps={financeColFifth}>
                  <ThemedSegmented
                    className="form-field-segmented"
                    block
                    options={[
                      { label: t(`${P}.form.amountModeExcl`), value: 'tax_exclusive' },
                      { label: t(`${P}.form.amountModeIncl`), value: 'tax_inclusive' },
                    ]}
                    onChange={(next) => {
                      const nextMode = next as InvoiceAmountInputMode;
                      const prevMode = pullAmountModeRef.current;
                      const taxRate = resolveInvoiceFormTaxRatePercent(pullForm.getFieldValue('tax_rate'));
                      const current = Number(pullForm.getFieldValue('invoice_amount')) || 0;
                      if (current > 0 && prevMode && prevMode !== nextMode) {
                        pullForm.setFieldValue(
                          'invoice_amount',
                          convertInvoiceAmountBetweenModes(current, taxRate, prevMode, nextMode),
                        );
                      }
                      pullAmountModeRef.current = nextMode;
                    }}
                  />
                </ProFormItem>
                <ProFormDigit
                  name="invoice_amount"
                  label={
                    (pullAmountInputMode || 'tax_inclusive') === 'tax_inclusive'
                      ? t(`${P}.form.amountModeIncl`)
                      : t(`${P}.form.amountModeExcl`)
                  }
                  min={0}
                  rules={[{ required: true, message: t(`${P}.amountRequired`) }]}
                  extra={pullAmountCounterpartHint || undefined}
                  colProps={financeColFifth}
                  fieldProps={{ precision: 2, style: { width: '100%' } }}
                />
                <ProFormTextArea name="notes" label={t('common.remark')} fieldProps={{ rows: 2 }} colProps={financeColFull} />
                {canConcurrentReceipt ? (
                  <>
                    <ProFormSwitch
                      name="concurrent_receipt_enabled"
                      label={t(`${P}.concurrentReceipt`)}
                      extra={t(`${P}.concurrentReceiptHint`, {
                        max: formatAmount(pullPreviewData.remaining_settle_amount || 0),
                      })}
                      colProps={financeColFull}
                    />
                    {concurrentReceiptEnabled ? (
                      <>
                        <ProFormMoney
                          name="settle_amount"
                          label={t(`${P}.concurrentReceiptAmount`)}
                          min={0.01}
                          rules={[{ required: true, message: t(`${P}.concurrentReceiptAmountRequired`) }]}
                          colProps={financeColHalf}
                        />
                        <ProFormDatePicker
                          name="settle_date"
                          label={t('app.kuaicaiwu.receipt.col.receiptDate')}
                          rules={[{ required: true }]}
                          fieldProps={{ style: { width: '100%' } }}
                          colProps={financeColHalf}
                        />
                        <ProFormSelect
                          name="payment_method"
                          label={t('app.kuaicaiwu.receipt.col.paymentMethod')}
                          options={paymentMethodOptions}
                          rules={[{ required: true, message: t('app.kuaicaiwu.receipt.selectPaymentMethod') }]}
                          colProps={financeColHalf}
                        />
                        <LedgerAccountFormFields
                          accounts={bankAccounts}
                          accountLabel={t('app.kuaicaiwu.receipt.bankAccount')}
                          noteLabel={t('app.kuaicaiwu.receipt.bankAccountNote')}
                        />
                        <ProFormTextArea
                          name="settle_notes"
                          label={t(`${P}.concurrentReceiptNotes`)}
                          fieldProps={{ rows: 2 }}
                          colProps={financeColFull}
                        />
                      </>
                    ) : null}
                  </>
                ) : null}
                <DocumentAttachmentsField category="sales_invoice_attachments" />
              </ProForm>
        ) : null}
      </Modal>

      <ModalForm
        key={createSeed ? 'create-sales-invoice-copy' : 'create-sales-invoice'}
        title={t(`${P}.createTitle`)}
        open={createModalVisible}
        onOpenChange={(open) => {
          setCreateModalVisible(open);
          if (!open) setCreateSeed(undefined);
        }}
        onFinish={handleCreate}
        formRef={createFormRef}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        modalProps={{ destroyOnHidden: true }}
        initialValues={createSeed}
        {...financeFormGridProps}
      >
        <ProFormSelect
          name="customer_id"
          label={t('app.kuaicaiwu.common.customer')}
          request={searchCustomers}
          debounceTime={300}
          rules={[{ required: true, message: t('app.kuaicaiwu.common.selectCustomer') }]}
          placeholder={t('app.kuaicaiwu.common.selectCustomer')}
          showSearch
          colProps={financeColHalf}
          fieldProps={{
            onChange: async (customerId: number) => {
              if (!customerId) return;
              try {
                const customer = await apiRequest<Record<string, unknown>>(
                  `/apps/master-data/supply-chain/customers/${customerId}`,
                  { method: 'GET' },
                );
                const tax =
                  String(customer.taxRegistrationNo ?? customer.tax_registration_no ?? '').trim();
                const addressPhone = [customer.invoiceAddress ?? customer.invoice_address, customer.invoicePhone ?? customer.invoice_phone]
                  .map((v) => String(v ?? '').trim())
                  .filter(Boolean)
                  .join(' ');
                createFormRef.current?.setFieldsValue({
                  partner_tax_no: tax || undefined,
                  partner_address_phone: addressPhone || undefined,
                });
              } catch {
                /* 客户开票资料不可用时保留手工录入 */
              }
            },
          }}
        />
        <ProFormText
          name="invoice_number"
          label={t('app.kuaicaiwu.invoice.col.invoiceNumber')}
          placeholder={t(`${P}.form.invoiceNumberOptional`)}
          colProps={financeColHalf}
        />
        <ProFormSelect
          name="invoice_type"
          label={t(`${P}.col.invoiceType`)}
          options={invoiceTypeOptions}
          initialValue="增值税专用发票"
          rules={[{ required: true, message: t(`${P}.form.selectInvoiceType`) }]}
          colProps={financeColHalf}
        />
        <ProFormDatePicker
          name="invoice_date"
          label={t('app.kuaicaiwu.common.invoiceDate')}
          tooltip={t('app.kuaicaiwu.common.invoiceDateTip')}
          rules={[{ required: true, message: t(`${P}.form.selectInvoiceDate`) }]}
          initialValue={dayjs()}
          fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
          colProps={financeColHalf}
        />
        <ProFormSelect
          name="tax_rate"
          label={t(`${P}.form.taxRate`)}
          options={TAX_RATE_OPTIONS}
          initialValue={13}
          rules={[{ required: true, message: t(`${P}.form.selectTaxRate`) }]}
          colProps={financeColHalf}
        />
        <ProFormDigit
          name="invoice_amount"
          label={t(`${P}.col.exclTax`)}
          min={0}
          rules={[{ required: true, message: t(`${P}.amountRequired`) }]}
          fieldProps={{ precision: 2, style: { width: '100%' } }}
          colProps={financeColHalf}
        />
        <ProFormText
          name="partner_tax_no"
          label={t(`${P}.col.partnerTaxNo`)}
          colProps={financeColHalf}
        />
        <SalesInvoicePartnerBankInfoField />
        <ProFormText
          name="partner_address_phone"
          label={t(`${P}.col.partnerAddressPhone`)}
          colProps={financeColFull}
        />
        <ProFormTextArea name="notes" label={t('common.remark')} colProps={financeColFull} />
        <DocumentAttachmentsField category="sales_invoice_attachments" />
      </ModalForm>
    </>
  );
});

export const SalesInvoicePullSuite = memo(SalesInvoicePullSuiteInner);
