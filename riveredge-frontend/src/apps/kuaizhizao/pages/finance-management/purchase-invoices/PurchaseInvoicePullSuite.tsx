/**
 * 采购发票（汇总）取单套件：与列表 UniTable 隔离，点登记后才挂载。
 */
import React, { useRef, useState, useEffect, useMemo, useCallback, forwardRef, useImperativeHandle, memo } from 'react';
import { ActionType } from '@ant-design/pro-components';
import { App, Modal, Form, Row, Col, Input, InputNumber, theme } from 'antd';
import { useTranslation } from 'react-i18next';
import { formatApiErrorDetail } from '../../../../../services/api';
import {
  makeFinanceSupplierSelectRequest,
  resolveFinanceSupplierDisplayName,
} from '../shared/financePartnerReferenceSearch';
import {
  purchaseInvoiceService,
  type PurchaseInvoicePullCandidate,
  type PurchaseInvoicePullPreview,
} from '../../../services/finance/purchase-invoice';
import { type PurchaseInvoiceCreateData } from '../../../types/finance/purchase-invoice';
import { useNavigate, useLocation } from 'react-router-dom';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import {
  MODAL_CONFIG,
  MODAL_NESTED_ABOVE_PARENT_OFFSET,
  FormModalGridBlock,
  FORM_LAYOUT,
} from '../../../../../components/layout-templates';
import { financeColFull, financeColHalf, financeFormGridProps } from '../../../utils/financeFormLayout';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import {
  UniPullQueryModal,
  composePullRowDisabled,
  isPullRowBlockedByPartnerLock,
  resolvePullConfirmNumericIds,
  resolvePullQueryAnchorPartnerKey,
  resolvePullQueryPartnerKey,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import { loadFinancePullCandidatePage } from '../shared/loadFinancePullCandidatePage';
import {
  ModalForm,
  ProForm,
  ProFormDatePicker,
  ProFormDigit,
  ProFormField,
  ProFormMoney,
  ProFormSelect,
  ProFormSwitch,
  ProFormItem,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import {
  convertInvoiceAmountBetweenModes,
  moneyExceedsMax,
  quantizeMoney,
  recalcEnteredAmountOnTaxRateChange,
  resolveInvoiceAmountsForSubmit,
  resolveInvoiceFormTaxRatePercent,
  type InvoiceAmountInputMode,
} from '../../../utils/invoiceAmountInput';
import { TaxRatePercentInput } from '../../../components/document-detail-table/documentDetailTable';
import dayjs from 'dayjs';
import { getKuaicaiwuDocumentAction } from '../../../constants/financeDocumentActionRegistry';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { getStatusDisplay } from '../../../constants/documentStatus';
import {
  assertBankAccountForPaymentMethod,
  BANK_TRANSFER_PAYMENT_METHOD,
  getChineseInvoiceTypeOptions,
  getPaymentMethodOptions,
} from '../../../utils/financeSharedOptions';
import {
  LedgerAccountFormFields,
  resolveLedgerAccountNote,
} from '../../../components/LedgerAccountFormFields';
import { bankAccountService, type BankAccount } from '../../../services/finance/bank-account';
import { purchaseInvoiceCapabilityReasonMessage } from '../../../utils/purchaseInvoiceCapabilityMessages';
import { collectPurchaseStatementPullSourceIds } from '../../../utils/partnerStatementInvoicePull';
import { formatDateTime, formatCurrencyAmount, formatAmount } from '../../../../../utils/format';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import {
  PurchaseDepartmentFormField,
  resolvePurchaseDepartmentFromApplicant,
  resolvePurchaseDepartmentPayload,
  usePurchaseDepartmentOptions,
} from '../../purchase-management/shared/PurchaseDepartmentFormField';
import {
  fetchPurchaseInvoicePartnerStatementPullPreview,
  fetchPurchaseInvoicePullPreview,
  resolvePurchaseInvoicePullPreviewCap,
  type PurchaseInvoicePullPreviewKind,
} from '../shared/purchaseInvoicePullPreviewKernel';

const P = 'app.kuaicaiwu.purchaseInvoice';

function resolveApiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { detail?: unknown } }; message?: string };
  return (
    formatApiErrorDetail(err?.response?.data?.detail)
    || err?.message
    || fallback
  );
}
const PURCHASE_INVOICE_RESOURCE = 'kuaicaiwu:purchase-invoice';

const TAX_RATE_OPTIONS = [
  { label: '13%', value: 13 },
  { label: '9%', value: 9 },
  { label: '6%', value: 6 },
  { label: '1%', value: 1 },
  { label: '0%', value: 0 },
];

type PullPreviewKind = PurchaseInvoicePullPreviewKind;

export type PurchaseInvoicePullHandle = {
  openFromPurchaseOrder: () => void;
  openFromPurchaseReceipt: () => void;
  openFromPayable: () => void;
  openFromPartnerStatement: () => void;
  openCreate: () => void;
};

export type PurchaseInvoiceInboundNavState = {
  pushPartnerStatementId?: number;
  pullPayableId?: number;
  openPurchaseInvoicePullFromPartnerStatement?: boolean;
};

export type PurchaseInvoicePullSuiteProps = {
  listActionRef: React.RefObject<ActionType | undefined>;
  inboundNavState?: PurchaseInvoiceInboundNavState | null;
};

const PurchaseInvoicePullSuiteInner = forwardRef<PurchaseInvoicePullHandle, PurchaseInvoicePullSuiteProps>(
function PurchaseInvoicePullSuite({ listActionRef, inboundNavState }, ref) {
  const actionRef = listActionRef;
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [pullSubmitting, setPullSubmitting] = useState(false);
  const [pullPreviewOpen, setPullPreviewOpen] = useState(false);
  const [pullPreviewLoading, setPullPreviewLoading] = useState(false);
  const [pullPreviewData, setPullPreviewData] = useState<PurchaseInvoicePullPreview | null>(null);
  const [pullPreviewSourceIds, setPullPreviewSourceIds] = useState<number[]>([]);
  const [pullPreviewKind, setPullPreviewKind] = useState<PullPreviewKind | null>(null);
  const [pullForm] = Form.useForm();
  const [createForm] = Form.useForm();
  const pullAmountModeRef = useRef<InvoiceAmountInputMode>('tax_inclusive');
  const pullTaxRateRef = useRef<number>(13);
  const createAmountModeRef = useRef<InvoiceAmountInputMode>('tax_inclusive');
  const createTaxRateRef = useRef<number>(13);
  /** 拉单带入含税金额 A（优惠前），用于 I=A-D */
  const pullBroughtAmountRef = useRef<number>(0);
  const pullFromPurchaseOrderCloseRef = useRef<(() => void) | null>(null);
  const pullFromPurchaseOrderOpenRef = useRef<(() => void) | null>(null);
  const pullFromPurchaseReceiptCloseRef = useRef<(() => void) | null>(null);
  const pullFromPurchaseReceiptOpenRef = useRef<(() => void) | null>(null);
  const pullFromPayableCloseRef = useRef<(() => void) | null>(null);
  const pullFromPayableOpenRef = useRef<(() => void) | null>(null);
  const pullFromPartnerStatementCloseRef = useRef<(() => void) | null>(null);
  const pullFromPartnerStatementOpenRef = useRef<(() => void) | null>(null);
  const pullPartnerStatementIdsRef = useRef<number[]>([]);
  const pullPartnerStatementCodesRef = useRef<string[]>([]);
  const pullApplicantDepartmentUuidRef = useRef<string | undefined>(undefined);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const bankAccountsLoadedRef = useRef(false);
  const { message: messageApi } = App.useApp();
  const { token } = theme.useToken();
  const { t } = useTranslation();
  const pullQueryModalZIndex = token.zIndexPopupBase + MODAL_NESTED_ABOVE_PARENT_OFFSET;
  const pullPreviewZIndex = pullQueryModalZIndex + MODAL_NESTED_ABOVE_PARENT_OFFSET;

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
  const navigate = useNavigate();
  const location = useLocation();
  const invoiceTypeOptions = useMemo(
    () => getChineseInvoiceTypeOptions(t, { includeOther: true, includeReceipt: false }),
    [t],
  );
  const paymentMethodOptions = useMemo(() => getPaymentMethodOptions(t), [t]);
  const currentUser = useCurrentUser();
  const {
    options: departmentOptions,
    loading: departmentOptionsLoading,
    resolveName: resolveDepartmentName,
  } = usePurchaseDepartmentOptions(pullPreviewOpen);
  const ledgerPostingModeFromOrder = pullPreviewKind === 'purchase_order';
  const ledgerPostingModeOptions = useMemo(
    () => [
      {
        label: t(
          ledgerPostingModeFromOrder
            ? `${P}.form.ledgerPostingMode.posted`
            : 'app.kuaicaiwu.partnerStatement.ledgerPostingMode.immediate',
        ),
        value: 'immediate',
      },
      {
        label: t(
          ledgerPostingModeFromOrder
            ? `${P}.form.ledgerPostingMode.pending`
            : 'app.kuaicaiwu.partnerStatement.ledgerPostingMode.byInvoice',
        ),
        value: 'by_invoice',
      },
    ],
    [ledgerPostingModeFromOrder, t],
  );
  const pullFromPurchaseOrderAction = getKuaicaiwuDocumentAction('purchase_invoice.pull_from_purchase_order');
  const pullFromPurchaseReceiptAction = getKuaicaiwuDocumentAction('purchase_invoice.pull_from_purchase_receipt');
  const pullFromPayableAction = getKuaicaiwuDocumentAction('purchase_invoice.pull_from_payable');
  const pullFromPartnerStatementAction = getKuaicaiwuDocumentAction('purchase_invoice.pull_from_partner_statement');
  const paymentPerms = useResourcePermissions('kuaicaiwu:payment');
  const concurrentPaymentEnabled = Form.useWatch('concurrent_payment_enabled', pullForm);
  const canConcurrentPayment =
    pullPreviewKind === 'payable'
    && pullPreviewSourceIds.length === 1
    && paymentPerms.canCreate
    && Number(pullPreviewData?.remaining_settle_amount ?? 0) > 0;

  const searchSuppliers = useCallback(
    makeFinanceSupplierSelectRequest(PURCHASE_INVOICE_RESOURCE),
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

  const handleRegister = async (values: any) => {
    try {
      const enteredAmount = Number(values.invoice_amount) || 0;
      const taxRate = resolveInvoiceFormTaxRatePercent(values.tax_rate);
      const discountAmount = Number(values.discount_amount) || 0;
      if (enteredAmount <= 0) {
        messageApi.warning(t(`${P}.amountRequired`));
        return false;
      }
      const amountMode = (values.amount_input_mode || 'tax_inclusive') as InvoiceAmountInputMode;
      // 录入金额 A（按口径折合含税）− 优惠 D（含税）= 票面开票金额 I
      const { totalIncl: baseIncl } = resolveInvoiceAmountsForSubmit(
        enteredAmount,
        taxRate,
        amountMode,
      );
      const faceIncl = quantizeMoney(baseIncl - discountAmount);
      if (!(faceIncl > 0)) {
        messageApi.warning(t(`${P}.form.billingAmountInvalid`));
        return false;
      }
      const { invoiceAmountExcl, totalIncl, taxAmount } = resolveInvoiceAmountsForSubmit(
        faceIncl,
        taxRate,
        'tax_inclusive',
      );

      const supplierName = await resolveFinanceSupplierDisplayName(
        PURCHASE_INVOICE_RESOURCE,
        Number(values.supplier_id),
      );

      const data: PurchaseInvoiceCreateData = {
        settlement_mode: 'summary',
        supplier_id: values.supplier_id,
        supplier_name: supplierName,
        invoice_number: values.invoice_number,
        invoice_date: formatDateTime(values.invoice_date || dayjs(), 'YYYY-MM-DD'),
        invoice_type: values.invoice_type || '增值税专用发票',
        tax_rate: taxRate,
        invoice_amount: invoiceAmountExcl,
        tax_amount: taxAmount,
        total_amount: totalIncl,
        discount_amount: discountAmount,
        notes: values.notes,
        status: '未审核',
        review_status: '草稿',
        attachments: normalizeDocumentAttachments(values.attachments),
      };

      await purchaseInvoiceService.create(data);
      messageApi.success(t(`${P}.createSuccess`));
      setCreateModalVisible(false);
      actionRef.current?.reload();
      return true;
    } catch (error: unknown) {
      messageApi.error(resolveApiErrorMessage(error, t(`${P}.registerFailed`)));
      return false;
    }
  };

  const resetPullPreview = () => {
    setPullPreviewOpen(false);
    setPullPreviewSourceIds([]);
    setPullPreviewData(null);
    setPullPreviewKind(null);
    pullFormSyncedPreviewKeyRef.current = null;
    pullForm.resetFields();
  };

  const openPullPreview = async (
    kind: PullPreviewKind,
    sourceIdsInput: number | number[],
    options?: {
      closeSourceModal?: () => void;
      reopenSourceModal?: () => void;
      /** 从往来对账单加载时传入，用于放行月结入库阻断 */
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
        kind === 'purchase_order'
          ? pullFromPurchaseOrderAction.sourceLabel
          : kind === 'purchase_receipt' || kind === 'outsource_order_receipt'
            ? pullFromPurchaseReceiptAction.sourceLabel
            : pullFromPayableAction.sourceLabel;
      showPullFlowNotice('warning', t(`${P}.selectSource`, { label: sourceLabel }));
      return;
    }
    // 预览成功后再关取单窗；失败时保留取单窗并提示，避免关窗后又重开像「按钮无反应」
    setPullPreviewKind(kind);
    setPullPreviewOpen(false);
    setPullPreviewLoading(true);
    setPullPreviewData(null);
    setPullPreviewSourceIds(sourceIds);
    const hideLoading = messageApi.loading(t(`${P}.pullPreviewLoading`), 0);
    try {
      const data = await fetchPurchaseInvoicePullPreview(
        kind,
        sourceIds,
        pullPartnerStatementIdsRef.current,
      );
      if (data.has_blocking_issues) {
        const blockedText =
          purchaseInvoiceCapabilityReasonMessage(data.blocking_reason, t)
          || (data.summary ? String(data.summary) : '')
          || t(`${P}.pullPreviewBlocked`);
        showPullFlowNotice('warning', blockedText, t(`${P}.pullPreviewBlocked`));
        resetPullPreview();
        return;
      }
      const maxPush = resolvePurchaseInvoicePullPreviewCap(data);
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

  const isPullPurchaseInvoiceSelectable = useCallback(
    (record: PurchaseInvoicePullCandidate) =>
      record.capabilities?.pull_purchase_invoice?.allowed === true,
    [],
  );

  const basePullPurchaseInvoiceRowDisabled = useCallback(
    (record: PurchaseInvoicePullCandidate) => !isPullPurchaseInvoiceSelectable(record),
    [isPullPurchaseInvoiceSelectable],
  );

  const pullQueryScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromPurchaseOrderQuery = useUniPullQuery<PurchaseInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: basePullPurchaseInvoiceRowDisabled,
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullPurchaseInvoiceSelectable,
          (api) => purchaseInvoiceService.listPurchaseOrderPullCandidates(api),
          { serverPaginate: true },
        );
      } catch (e: any) {
        messageApi.error(
          e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
        );
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const selectedIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!selectedIds.length) {
        showPullFlowNotice(
          'warning',
          t(`${P}.selectSource`, { label: pullFromPurchaseOrderAction.sourceLabel }),
        );
        return;
      }
      const selectedIdSet = new Set(selectedIds);
      const partnerKeys = new Set(
        rows
          .filter((x) => selectedIdSet.has(Number(x.id)))
          .map((x) => resolvePullQueryPartnerKey(x))
          .filter(Boolean),
      );
      if (partnerKeys.size > 1) {
        showPullFlowNotice('warning', t(`${P}.pull.sameSupplierRequired`));
        return;
      }
      await openPullPreview('purchase_order', selectedIds, {
        closeSourceModal: () => pullFromPurchaseOrderCloseRef.current?.(),
        reopenSourceModal: () => pullFromPurchaseOrderOpenRef.current?.(),
      });
    },
    onConfirmFailed: (error) => {
      showPullFlowNotice('error', resolveApiErrorMessage(error, t(`${P}.loadSourceFailed`)));
    },
  });
  pullFromPurchaseOrderCloseRef.current = pullFromPurchaseOrderQuery.closeModal;
  pullFromPurchaseOrderOpenRef.current = pullFromPurchaseOrderQuery.openModal;

  const orderPullRowDisabled = useCallback(
    (record: PurchaseInvoicePullCandidate) =>
      composePullRowDisabled(record, {
        baseDisabled: basePullPurchaseInvoiceRowDisabled,
        selectedRows: pullFromPurchaseOrderQuery.selectedRows,
      }),
    [basePullPurchaseInvoiceRowDisabled, pullFromPurchaseOrderQuery.selectedRows],
  );

  const warnOrderPullDisabledRow = useCallback(
    (record: PurchaseInvoicePullCandidate) => {
      const anchor = resolvePullQueryAnchorPartnerKey(pullFromPurchaseOrderQuery.selectedRows);
      if (
        !basePullPurchaseInvoiceRowDisabled(record)
        && anchor
        && isPullRowBlockedByPartnerLock(record, anchor)
      ) {
        messageApi.warning(t(`${P}.pull.sameSupplierRequired`));
        return;
      }
      messageApi.warning(
        purchaseInvoiceCapabilityReasonMessage(
          record.capabilities?.pull_purchase_invoice?.reason,
          t,
        ) || t(`${P}.pullPreviewBlocked`),
      );
    },
    [
      basePullPurchaseInvoiceRowDisabled,
      messageApi,
      pullFromPurchaseOrderQuery.selectedRows,
      t,
    ],
  );

  const pullFromPurchaseReceiptQuery = useUniPullQuery<PurchaseInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: basePullPurchaseInvoiceRowDisabled,
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullPurchaseInvoiceSelectable,
          (api) => purchaseInvoiceService.listPurchaseReceiptPullCandidates(api),
          { serverPaginate: true },
        );
      } catch (e: any) {
        messageApi.error(
          e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
        );
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const selectedIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!selectedIds.length) {
        messageApi.warning(t(`${P}.selectSource`, { label: pullFromPurchaseReceiptAction.sourceLabel }));
        return;
      }
      const selectedIdSet = new Set(selectedIds);
      const partnerKeys = new Set(
        rows
          .filter((x) => selectedIdSet.has(Number(x.id)))
          .map((x) => resolvePullQueryPartnerKey(x))
          .filter(Boolean),
      );
      if (partnerKeys.size > 1) {
        messageApi.warning(t(`${P}.pull.sameSupplierRequired`));
        return;
      }
      await openPullPreview('purchase_receipt', selectedIds, {
        closeSourceModal: () => pullFromPurchaseReceiptCloseRef.current?.(),
        reopenSourceModal: () => pullFromPurchaseReceiptOpenRef.current?.(),
      });
    },
  });
  pullFromPurchaseReceiptCloseRef.current = pullFromPurchaseReceiptQuery.closeModal;
  pullFromPurchaseReceiptOpenRef.current = pullFromPurchaseReceiptQuery.openModal;

  const receiptPullRowDisabled = useCallback(
    (record: PurchaseInvoicePullCandidate) =>
      composePullRowDisabled(record, {
        baseDisabled: basePullPurchaseInvoiceRowDisabled,
        selectedRows: pullFromPurchaseReceiptQuery.selectedRows,
      }),
    [basePullPurchaseInvoiceRowDisabled, pullFromPurchaseReceiptQuery.selectedRows],
  );

  const warnReceiptPullDisabledRow = useCallback(
    (record: PurchaseInvoicePullCandidate) => {
      const anchor = resolvePullQueryAnchorPartnerKey(pullFromPurchaseReceiptQuery.selectedRows);
      if (
        !basePullPurchaseInvoiceRowDisabled(record)
        && anchor
        && isPullRowBlockedByPartnerLock(record, anchor)
      ) {
        messageApi.warning(t(`${P}.pull.sameSupplierRequired`));
        return;
      }
      messageApi.warning(
        purchaseInvoiceCapabilityReasonMessage(
          record.capabilities?.pull_purchase_invoice?.reason,
          t,
        ) || t(`${P}.pullPreviewBlocked`),
      );
    },
    [
      basePullPurchaseInvoiceRowDisabled,
      messageApi,
      pullFromPurchaseReceiptQuery.selectedRows,
      t,
    ],
  );

  const pullFromPayableQuery = useUniPullQuery<PurchaseInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: (record) => !isPullPurchaseInvoiceSelectable(record),
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullPurchaseInvoiceSelectable,
          (api) => purchaseInvoiceService.listPayablePullCandidates(api),
          { serverPaginate: true },
        );
      } catch (e: any) {
        messageApi.error(
          e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
        );
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const selectedIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!selectedIds.length) {
        messageApi.warning(t(`${P}.selectSource`, { label: pullFromPayableAction.sourceLabel }));
        return;
      }
      const selectedIdSet = new Set(selectedIds);
      const partnerKeys = new Set(
        rows
          .filter((x) => selectedIdSet.has(Number(x.id)))
          .map((x) => resolvePullQueryPartnerKey(x))
          .filter(Boolean),
      );
      if (partnerKeys.size > 1) {
        messageApi.warning(t('app.kuaicaiwu.mergeFinance.sameSupplierRequired'));
        return;
      }
      await openPullPreview('payable', selectedIds, {
        closeSourceModal: () => pullFromPayableCloseRef.current?.(),
        reopenSourceModal: () => pullFromPayableOpenRef.current?.(),
      });
    },
  });
  pullFromPayableCloseRef.current = pullFromPayableQuery.closeModal;
  pullFromPayableOpenRef.current = pullFromPayableQuery.openModal;

  const openPreviewFromPartnerStatementRows = async (
    selected: PurchaseInvoicePullCandidate[],
  ) => {
    const selectedIds = selected
      .map((row) => Number(row.id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!selectedIds.length) {
      messageApi.warning(t(`${P}.selectSource`, { label: pullFromPartnerStatementAction.sourceLabel }));
      return;
    }
    const partnerKeys = new Set(
      selected.map((x) => resolvePullQueryPartnerKey(x)).filter(Boolean),
    );
    if (partnerKeys.size > 1) {
      messageApi.warning(t(`${P}.pull.sameSupplierRequired`));
      return;
    }
    const ledgerModes = new Set(
      selected.map((x) => (x.ledger_posting_mode === 'by_invoice' ? 'by_invoice' : 'immediate')),
    );
    if (ledgerModes.size > 1) {
      messageApi.warning(t(`${P}.pull.partnerStatementSameLedgerModeRequired`));
      return;
    }
    const { receiptIds, outsourceReceiptIds, payableIds } =
      collectPurchaseStatementPullSourceIds(selected);
    const partnerStatementCodes = selected
      .map((row) => String(row.statement_code || row.doc_code || '').trim())
      .filter(Boolean);
    const openOpts = {
      closeSourceModal: () => pullFromPartnerStatementCloseRef.current?.(),
      reopenSourceModal: () => pullFromPartnerStatementOpenRef.current?.(),
      partnerStatementIds: selectedIds,
      partnerStatementCodes,
    };
    if (receiptIds.length || outsourceReceiptIds.length) {
      if (receiptIds.length && outsourceReceiptIds.length) {
        setPullPreviewKind('purchase_receipt');
        setPullPreviewOpen(false);
        setPullPreviewLoading(true);
        setPullPreviewData(null);
        const allIds = [...receiptIds, ...outsourceReceiptIds];
        setPullPreviewSourceIds(allIds);
        pullPartnerStatementIdsRef.current = [...selectedIds];
        pullPartnerStatementCodesRef.current = partnerStatementCodes;
        const hideLoading = messageApi.loading(t(`${P}.pullPreviewLoading`), 0);
        try {
          const data = await fetchPurchaseInvoicePartnerStatementPullPreview({
            receiptIds,
            outsourceOrderReceiptIds: outsourceReceiptIds,
            partnerStatementIds: selectedIds,
          });
          if (data.has_blocking_issues) {
            const blockedText =
              purchaseInvoiceCapabilityReasonMessage(data.blocking_reason, t)
              || (data.summary ? String(data.summary) : '')
              || t(`${P}.pullPreviewBlocked`);
            showPullFlowNotice('warning', blockedText, t(`${P}.pullPreviewBlocked`));
            resetPullPreview();
            return;
          }
          const maxPush = resolvePurchaseInvoicePullPreviewCap(data);
          if (maxPush <= 0) {
            showPullFlowNotice('warning', t(`${P}.pullNoInvoiceableAmount`));
            resetPullPreview();
            return;
          }
          openOpts.closeSourceModal?.();
          setPullPreviewData(data);
          setPullPreviewOpen(true);
        } catch (e: unknown) {
          showPullFlowNotice('error', resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
          resetPullPreview();
        } finally {
          hideLoading();
          setPullPreviewLoading(false);
        }
        return;
      }
      if (outsourceReceiptIds.length) {
        await openPullPreview('outsource_order_receipt', outsourceReceiptIds, openOpts);
        return;
      }
      await openPullPreview('purchase_receipt', receiptIds, openOpts);
      return;
    }
    if (!payableIds.length) {
      messageApi.warning(
        purchaseInvoiceCapabilityReasonMessage(
          'purchase_invoice.pull_from_partner_statement.no_lines',
          t,
        ),
      );
      return;
    }
    await openPullPreview('payable', payableIds, openOpts);
  };

  const openFromPushedPartnerStatement = async (statementId: number) => {
    try {
      const res = await purchaseInvoiceService.listPartnerStatementPullCandidates({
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
      if (row.capabilities?.pull_purchase_invoice?.allowed !== true) {
        const blockedText =
          purchaseInvoiceCapabilityReasonMessage(row.capabilities?.pull_purchase_invoice?.reason, t)
          || t(`${P}.pullPreviewBlocked`);
        showPullFlowNotice('warning', blockedText, t(`${P}.pullPreviewBlocked`));
        return;
      }
      await openPreviewFromPartnerStatementRows([row]);
    } catch (e: unknown) {
      showPullFlowNotice('error', resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
    }
  };

  const pullFromPartnerStatementQuery = useUniPullQuery<PurchaseInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: (record) => !isPullPurchaseInvoiceSelectable(record),
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullPurchaseInvoiceSelectable,
          (api) => purchaseInvoiceService.listPartnerStatementPullCandidates(api),
          { serverPaginate: true },
        );
      } catch (e: any) {
        messageApi.error(
          e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
        );
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const selectedIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!selectedIds.length) {
        messageApi.warning(t(`${P}.selectSource`, { label: pullFromPartnerStatementAction.sourceLabel }));
        return;
      }
      const selectedIdSet = new Set(selectedIds);
      await openPreviewFromPartnerStatementRows(
        rows.filter((x) => selectedIdSet.has(Number(x.id))),
      );
    },
  });
  pullFromPartnerStatementCloseRef.current = pullFromPartnerStatementQuery.closeModal;
  pullFromPartnerStatementOpenRef.current = pullFromPartnerStatementQuery.openModal;

  const handlePullCreateSubmit = async (values: any) => {
    if (!pullPreviewData || !pullPreviewSourceIds.length || !pullPreviewKind) {
      messageApi.warning(t(`${P}.pullPreviewIncomplete`));
      return false;
    }
    if (pullPreviewData.has_blocking_issues) {
      messageApi.warning(
        purchaseInvoiceCapabilityReasonMessage(pullPreviewData.blocking_reason, t)
          || t(`${P}.pullPreviewBlocked`),
      );
      return false;
    }
    const maxPush = resolvePurchaseInvoicePullPreviewCap(pullPreviewData);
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
    const discountAmount = Number(values.discount_amount) || 0;
    const occupancyTotal = estimatedTotal + discountAmount;
    if (moneyExceedsMax(occupancyTotal, maxPush)) {
      messageApi.warning(t(`${P}.pullExceedMax`, { max: formatCurrencyAmount(maxPush) }));
      return false;
    }
    const sourceLabel =
      pullPreviewKind === 'purchase_order'
        ? pullFromPurchaseOrderAction.sourceLabel
        : pullPreviewKind === 'purchase_receipt' || pullPreviewKind === 'outsource_order_receipt'
          ? pullFromPurchaseReceiptAction.sourceLabel
          : pullFromPayableAction.sourceLabel;
    const targetLabel =
      pullPreviewKind === 'purchase_order'
        ? pullFromPurchaseOrderAction.targetLabel
        : pullPreviewKind === 'purchase_receipt' || pullPreviewKind === 'outsource_order_receipt'
          ? pullFromPurchaseReceiptAction.targetLabel
          : pullFromPayableAction.targetLabel;
    const wantPayment =
      Boolean(values.concurrent_payment_enabled)
      && pullPreviewKind === 'payable'
      && pullPreviewSourceIds.length === 1;
    if (wantPayment) {
      if (!paymentPerms.canCreate) {
        messageApi.warning(t(`${P}.concurrentPaymentNoPermission`));
        return false;
      }
      const settleAmt = Number(values.settle_amount) || 0;
      const maxSettle = Number(pullPreviewData.remaining_settle_amount ?? 0);
      if (settleAmt <= 0) {
        messageApi.warning(t(`${P}.concurrentPaymentAmountRequired`));
        return false;
      }
      if (settleAmt > maxSettle) {
        messageApi.warning(t(`${P}.concurrentPaymentExceedMax`, { max: formatCurrencyAmount(maxSettle) }));
        return false;
      }
      try {
        assertBankAccountForPaymentMethod(values.payment_method, values.bank_account_id, t);
      } catch (e: unknown) {
        messageApi.warning(e instanceof Error ? e.message : t(`${P}.concurrentPaymentAccountRequired`));
        return false;
      }
    }
    const departmentPayload = resolvePurchaseDepartmentPayload(
      values.department_id,
      resolveDepartmentName,
      values.department_name,
    );
    const pullLedgerMode =
      pullPreviewData.ledger_posting_mode === 'by_invoice' ? 'by_invoice' : 'immediate';
    setPullSubmitting(true);
    try {
      await purchaseInvoiceService.create({
        settlement_mode: 'summary',
        purchase_order_id: pullPreviewData.purchase_order_id ?? undefined,
        purchase_order_code: pullPreviewData.purchase_order_code ?? undefined,
        payable_id:
          pullPreviewKind === 'payable' ? pullPreviewSourceIds[0] : pullPreviewData.payable_id,
        payable_code: pullPreviewKind === 'payable' ? pullPreviewData.source_code : pullPreviewData.payable_code,
        supplier_id: Number(pullPreviewData.supplier_id || 0),
        supplier_name: pullPreviewData.supplier_name || '',
        settlement_closing_date: formatDateTime(
          values.settlement_closing_date || values.invoice_date || dayjs(),
          'YYYY-MM-DD',
        ),
        department_id: departmentPayload.department_id,
        department_name: departmentPayload.department_name,
        ledger_posting_mode: pullLedgerMode,
        source_type: pullPreviewKind,
        source_id: pullPreviewSourceIds[0],
        source_ids:
          (pullPreviewKind === 'payable'
            || pullPreviewKind === 'purchase_receipt'
            || pullPreviewKind === 'purchase_order'
            || pullPreviewKind === 'outsource_order_receipt')
          && pullPreviewSourceIds.length > 1
            ? pullPreviewSourceIds
            : undefined,
        invoice_number: String(values.invoice_number ?? '').trim(),
        invoice_date: formatDateTime(values.invoice_date || dayjs(), 'YYYY-MM-DD'),
        invoice_type: values.invoice_type || '增值税专用发票',
        tax_rate: taxRate,
        invoice_amount: invoiceAmount,
        // 始终传价税合计，与后端含税真源一致；不含税录入在分位钳制后也须走合计反算
        total_amount: estimatedTotal,
        discount_amount: discountAmount,
        adjust_payable:
          pullPreviewKind === 'payable'
          && discountAmount !== 0
          && Boolean(values.adjust_payable),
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
            : t('app.kuaicaiwu.common.createdFromSourceNote', {
                source: sourceLabel,
                code: pullPreviewData.source_code,
              })),
        status: '未审核',
        review_status: '草稿',
        attachments: normalizeDocumentAttachments(values.attachments),
        ...(pullPartnerStatementIdsRef.current.length
          ? { partner_statement_ids: pullPartnerStatementIdsRef.current }
          : {}),
        ...(wantPayment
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
      });
      messageApi.success(
        wantPayment
          ? t(`${P}.pullCreateWithPaymentSuccess`, { target: targetLabel })
          : t(`${P}.pullCreateSuccess`, { target: targetLabel }),
      );
      resetPullPreview();
      actionRef.current?.reload();
      return true;
    } catch (e: unknown) {
      const raw = resolveApiErrorMessage(e, t('common.createFailed'));
      messageApi.error(purchaseInvoiceCapabilityReasonMessage(raw, t) || raw);
      return false;
    } finally {
      setPullSubmitting(false);
    }
  };

  const pullReceiptColumns = useMemo(
    () => [
      {
        title: t(`${P}.pull.col.receiptDate`),
        dataIndex: 'source_date',
        width: 120,
        render: (v: unknown) => (v ? formatDateTime(String(v), 'YYYY-MM-DD') : '-'),
      },
      {
        title: t(`${P}.pull.col.receiptCode`),
        dataIndex: 'receipt_code',
        width: 168,
        ellipsis: true,
        render: (_: unknown, row: PurchaseInvoicePullCandidate) =>
          row.receipt_code || row.doc_code || row.code,
      },
      {
        title: t('app.kuaicaiwu.payable.col.supplierName'),
        dataIndex: 'supplier_name',
        width: 160,
        ellipsis: true,
      },
      {
        title: t(`${P}.pull.col.invoiceableAmount`),
        dataIndex: 'invoiceable_amount',
        width: 120,
        align: 'right' as const,
        render: (_: unknown, row: PurchaseInvoicePullCandidate) =>
          row.invoiceable_amount != null
            ? formatCurrencyAmount(row.invoiceable_amount)
            : '—',
      },
      {
        title: t(`${P}.pull.col.invoicedAmount`),
        dataIndex: 'invoiced_amount',
        width: 120,
        align: 'right' as const,
        render: (v: unknown) => formatCurrencyAmount(v || 0),
      },
    ],
    [t],
  );

  const pullPayableColumns = useMemo(
    () => [
      {
        title: t('components.uniPullQuery.documentDateColumn'),
        dataIndex: 'source_date',
        width: 120,
        render: (v: unknown) => (v ? formatDateTime(String(v), 'YYYY-MM-DD') : '-'),
      },
      {
        title: t(`${P}.pull.col.payableCode`),
        dataIndex: 'payable_code',
        width: 168,
        ellipsis: true,
        render: (_: unknown, row: PurchaseInvoicePullCandidate) =>
          row.payable_code || row.doc_code || row.code,
      },
      {
        title: t('app.kuaicaiwu.payable.col.supplierName'),
        dataIndex: 'supplier_name',
        width: 160,
        ellipsis: true,
      },
      {
        title: t(`${P}.pull.col.invoiceableAmount`),
        dataIndex: 'invoiceable_amount',
        width: 120,
        align: 'right' as const,
        render: (_: unknown, row: PurchaseInvoicePullCandidate) =>
          row.invoiceable_amount != null
            ? formatCurrencyAmount(row.invoiceable_amount)
            : '—',
      },
      {
        title: t(`${P}.pull.col.invoicedAmount`),
        dataIndex: 'invoiced_amount',
        width: 120,
        align: 'right' as const,
        render: (v: unknown) => formatCurrencyAmount(v || 0),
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
        render: (v: unknown) => (v ? formatDateTime(String(v), 'YYYY-MM-DD') : '-'),
      },
      {
        title: t('app.kuaicaiwu.partnerStatement.col.code'),
        dataIndex: 'statement_code',
        width: 168,
        ellipsis: true,
        render: (_: unknown, row: PurchaseInvoicePullCandidate) =>
          row.statement_code || row.doc_code || row.code,
      },
      {
        title: t('app.kuaicaiwu.partnerStatement.col.supplierName'),
        dataIndex: 'supplier_name',
        width: 160,
        ellipsis: true,
      },
      {
        title: t('app.kuaicaiwu.partnerStatement.col.statementAmount'),
        dataIndex: 'period_amount',
        width: 128,
        align: 'right' as const,
        render: (_: unknown, row: PurchaseInvoicePullCandidate) =>
          row.period_amount != null ? formatCurrencyAmount(row.period_amount) : '—',
      },
      {
        title: t(`${P}.pull.col.invoiceableAmount`),
        dataIndex: 'invoiceable_amount',
        width: 120,
        align: 'right' as const,
        render: (v: unknown) => formatCurrencyAmount(v || 0),
      },
      {
        title: t(`${P}.pull.col.invoicedAmount`),
        dataIndex: 'invoiced_amount',
        width: 120,
        align: 'right' as const,
        render: (v: unknown) => formatCurrencyAmount(v || 0),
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
      { title: t('app.kuaicaiwu.common.supplier'), dataIndex: 'supplier_name', width: 220, ellipsis: true },
      {
        title: t(`${P}.pull.col.docStatus`),
        dataIndex: 'source_status',
        width: 130,
        align: 'center' as const,
        render: (v: unknown) => {
          const { text, color } = getStatusDisplay(v);
          return text === '-' ? '-' : <MarkerTag color={color}>{text}</MarkerTag>;
        },
      },
      {
        title: t('app.kuaicaiwu.common.businessDate'),
        dataIndex: 'source_date',
        width: 130,
        render: (v: unknown) => (v ? formatDateTime(String(v), 'YYYY-MM-DD') : '-'),
      },
      {
        title: t(`${P}.col.amount`),
        dataIndex: 'amount',
        width: 140,
        align: 'right' as const,
        render: (v: unknown) => formatCurrencyAmount(v || 0),
      },
    ],
    [t],
  );

  const pullPreviewMaxPush = resolvePurchaseInvoicePullPreviewCap(pullPreviewData);
  const pullPreviewTargetLabel =
    pullPreviewKind === 'purchase_receipt'
      ? pullFromPurchaseReceiptAction.targetLabel
      : pullPreviewKind === 'payable'
        ? pullFromPayableAction.targetLabel
        : pullFromPurchaseOrderAction.targetLabel;

  const pullFormInitialValues = useMemo(() => {
    if (!pullPreviewData || !pullPreviewKind) return undefined;
    const maxPush = resolvePurchaseInvoicePullPreviewCap(pullPreviewData);
    const taxRate = resolveInvoiceFormTaxRatePercent(pullPreviewData.tax_rate);
    // 默认含税：录入金额取可开票价税合计上限
    const defaultIncl = maxPush > 0 ? maxPush : undefined;
    const sourceLabel =
      pullPreviewKind === 'purchase_order'
        ? pullFromPurchaseOrderAction.sourceLabel
        : pullPreviewKind === 'purchase_receipt'
          ? pullFromPurchaseReceiptAction.sourceLabel
          : pullFromPayableAction.sourceLabel;
    const defaultNote =
      pullPartnerStatementIdsRef.current.length
        ? t('app.kuaicaiwu.common.createdFromSourceNote', {
            source: pullFromPartnerStatementAction.sourceLabel,
            code: (pullPartnerStatementCodesRef.current.length
              ? pullPartnerStatementCodesRef.current
              : pullPartnerStatementIdsRef.current.map(String)
            ).join('、'),
          })
        : t('app.kuaicaiwu.common.createdFromSourceNote', {
            source: sourceLabel,
            code: pullPreviewData.source_code,
          });
    const remainingSettle = Number(pullPreviewData.remaining_settle_amount ?? 0);
    const ledgerMode =
      pullPreviewData.ledger_posting_mode === 'by_invoice' ? 'by_invoice' : 'immediate';
    const deptUuid = currentUser?.department?.uuid;
    if (deptUuid) {
      pullApplicantDepartmentUuidRef.current = deptUuid;
    }
    const deptDefaults = resolvePurchaseDepartmentFromApplicant(deptUuid, departmentOptions);
    const invoiceDay = dayjs();
    return {
      invoice_date: invoiceDay,
      settlement_closing_date: invoiceDay,
      ledger_posting_mode: ledgerMode,
      ...deptDefaults,
      invoice_type: '增值税专用发票',
      tax_rate: taxRate,
      amount_input_mode: 'tax_inclusive' as InvoiceAmountInputMode,
      invoice_amount: defaultIncl,
      notes: defaultNote,
      discount_amount: 0,
      adjust_payable: false,
      concurrent_payment_enabled: false,
      settle_amount: remainingSettle > 0 ? remainingSettle : undefined,
      settle_date: dayjs(),
      payment_method: BANK_TRANSFER_PAYMENT_METHOD,
      bank_account_id: undefined,
      bank_account: undefined,
      settle_notes: undefined,
    };
  }, [
    pullPreviewData,
    pullPreviewKind,
    pullFromPurchaseOrderAction.sourceLabel,
    pullFromPurchaseReceiptAction.sourceLabel,
    pullFromPayableAction.sourceLabel,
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
    const state = inboundNavState ?? ((location.state ?? null) as PurchaseInvoiceInboundNavState | null);
    if (
      !state?.pushPartnerStatementId
      && !state?.openPurchaseInvoicePullFromPartnerStatement
      && !state?.pullPayableId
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
    if (state.openPurchaseInvoicePullFromPartnerStatement) {
      pullFromPartnerStatementQuery.openModal();
      return;
    }
    const pullPayableId = state.pullPayableId;
    if (!pullPayableId) return;
    void openPullPreview('payable', pullPayableId);
  }, [inboundNavState, location.state, location.pathname, navigate]);

  // 初值只在每次预览会话首次打开时灌入一次：pullFormInitialValues 依赖
  // departmentOptions/currentUser 等异步数据，加载完成后 useMemo 会产出新对象并触发
  // 本 effect；若此时再 setFieldsValue，会把用户已改的税率（如 0%）冲回预览默认 13%
  // （生产缺陷：采购发票下推税率填 0% 提交后变 13%）。
  const pullFormSyncedPreviewKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pullPreviewOpen || pullPreviewLoading || !pullFormInitialValues) return;
    const previewKey = `${pullPreviewKind ?? ''}:${pullPreviewSourceIds.join(',')}`;
    if (pullFormSyncedPreviewKeyRef.current === previewKey) return;
    pullFormSyncedPreviewKeyRef.current = previewKey;
    pullAmountModeRef.current = 'tax_inclusive';
    pullTaxRateRef.current = resolveInvoiceFormTaxRatePercent(pullFormInitialValues.tax_rate);
    pullBroughtAmountRef.current = Number(pullFormInitialValues.invoice_amount) || 0;
    pullForm.setFieldsValue(pullFormInitialValues);
  }, [pullPreviewOpen, pullPreviewLoading, pullFormInitialValues, pullForm, pullPreviewKind, pullPreviewSourceIds]);

  const pullAmountInputMode = Form.useWatch('amount_input_mode', pullForm) as InvoiceAmountInputMode | undefined;
  const pullTaxRateWatch = Form.useWatch('tax_rate', pullForm);
  const pullInvoiceAmountWatch = Form.useWatch('invoice_amount', pullForm);
  const pullDiscountWatch = Form.useWatch('discount_amount', pullForm);

  const createAmountInputMode = Form.useWatch('amount_input_mode', createForm) as
    | InvoiceAmountInputMode
    | undefined;
  const createTaxRateWatch = Form.useWatch('tax_rate', createForm);
  const createInvoiceAmountWatch = Form.useWatch('invoice_amount', createForm);
  const createDiscountWatch = Form.useWatch('discount_amount', createForm);
  const pullInvoiceTypeWatch = Form.useWatch('invoice_type', pullForm);
  const createInvoiceTypeWatch = Form.useWatch('invoice_type', createForm);

  // 增值税普通发票 → 税率自动 0%（含税金额按 0% 重算，与手工改税率同路径）
  useEffect(() => {
    if (pullInvoiceTypeWatch !== '增值税普通发票') return;
    if (Number(pullForm.getFieldValue('tax_rate') ?? NaN) === 0) return;
    const prevRate = pullTaxRateRef.current;
    const mode = (pullForm.getFieldValue('amount_input_mode')
      || 'tax_inclusive') as InvoiceAmountInputMode;
    const current = Number(pullForm.getFieldValue('invoice_amount')) || 0;
    pullForm.setFieldValue('tax_rate', 0);
    if (current > 0) {
      pullForm.setFieldValue(
        'invoice_amount',
        recalcEnteredAmountOnTaxRateChange(current, prevRate, 0, mode),
      );
    }
    pullTaxRateRef.current = 0;
  }, [pullForm, pullInvoiceTypeWatch]);

  useEffect(() => {
    if (createInvoiceTypeWatch !== '增值税普通发票') return;
    if (Number(createForm.getFieldValue('tax_rate') ?? NaN) === 0) return;
    const prevRate = createTaxRateRef.current;
    const mode = (createForm.getFieldValue('amount_input_mode')
      || 'tax_inclusive') as InvoiceAmountInputMode;
    const current = Number(createForm.getFieldValue('invoice_amount')) || 0;
    createForm.setFieldValue('tax_rate', 0);
    if (current > 0) {
      createForm.setFieldValue(
        'invoice_amount',
        recalcEnteredAmountOnTaxRateChange(current, prevRate, 0, mode),
      );
    }
    createTaxRateRef.current = 0;
  }, [createForm, createInvoiceTypeWatch]);

  const createResolvedAmounts = useMemo(() => {
    const entered = Number(createInvoiceAmountWatch || 0);
    const taxRate = resolveInvoiceFormTaxRatePercent(createTaxRateWatch);
    const discount = Number(createDiscountWatch) || 0;
    const mode = (createAmountInputMode || 'tax_inclusive') as InvoiceAmountInputMode;
    if (!(entered > 0)) {
      return { mode, counterpartHint: '', billingAmount: null as number | null };
    }
    const base = resolveInvoiceAmountsForSubmit(entered, taxRate, mode);
    const counterpartHint =
      mode === 'tax_inclusive'
        ? t(`${P}.form.amountHintExcl`, { amount: formatAmount(base.invoiceAmountExcl) })
        : t(`${P}.form.amountHintIncl`, { amount: formatAmount(base.totalIncl) });
    // 开票金额始终为含税票面 I = A_incl − D（与录入口径无关）
    const faceIncl = quantizeMoney(base.totalIncl - discount);
    if (!(faceIncl > 0)) {
      return { mode, counterpartHint, billingAmount: null as number | null };
    }
    return { mode, counterpartHint, billingAmount: faceIncl };
  }, [
    createAmountInputMode,
    createInvoiceAmountWatch,
    createTaxRateWatch,
    createDiscountWatch,
    t,
  ]);

  useEffect(() => {
    if (!pullPreviewOpen) return;
    const mode = (pullForm.getFieldValue('amount_input_mode') || 'tax_inclusive') as InvoiceAmountInputMode;
    if (mode !== 'tax_inclusive') return;
    const brought = pullBroughtAmountRef.current;
    if (!(brought > 0)) return;
    const discount = Number(pullDiscountWatch) || 0;
    const faceIncl = brought - discount;
    if (faceIncl <= 0) return;
    const current = Number(pullForm.getFieldValue('invoice_amount')) || 0;
    if (Math.abs(current - faceIncl) <= 0.009) return;
    pullForm.setFieldValue('invoice_amount', faceIncl);
  }, [pullDiscountWatch, pullPreviewOpen, pullForm]);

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
        purchaseInvoiceCapabilityReasonMessage(pullPreviewData.blocking_reason, t)
          || t(`${P}.pullPreviewBlocked`),
      );
      return;
    }
    if (pullPreviewMaxPush <= 0) {
      messageApi.warning(t(`${P}.pullNoInvoiceableAmount`));
      return;
    }
    let values: Record<string, unknown>;
    try {
      values = await pullForm.validateFields();
    } catch {
      messageApi.warning(t(`${P}.pullFormValidationFailed`));
      return;
    }
    await handlePullCreateSubmit(values);
  };

  useImperativeHandle(ref, () => ({
    openFromPurchaseOrder: () => pullFromPurchaseOrderQuery.openModal(),
    openFromPurchaseReceipt: () => pullFromPurchaseReceiptQuery.openModal(),
    openFromPayable: () => pullFromPayableQuery.openModal(),
    openFromPartnerStatement: () => pullFromPartnerStatementQuery.openModal(),
    openCreate: () => setCreateModalVisible(true),
  }));

  return (
    <>
      {pullFromPurchaseOrderQuery.open ? (
      <UniPullQueryModal<PurchaseInvoicePullCandidate>
        open={pullFromPurchaseOrderQuery.open}
        title={pullFromPurchaseOrderAction.label}
        onCancel={pullFromPurchaseOrderQuery.closeModal}
        onOk={pullFromPurchaseOrderQuery.handleConfirm}
        zIndex={pullQueryModalZIndex}
        rowKey="id"
        columns={pullTableColumns}
        dataSource={pullFromPurchaseOrderQuery.dataSource}
        loading={pullFromPurchaseOrderQuery.loading}
        confirmLoading={pullFromPurchaseOrderQuery.confirmLoading}
        selectionType={pullFromPurchaseOrderQuery.selectionType}
        selectedRowKeys={pullFromPurchaseOrderQuery.selectedRowKeys}
        selectedRows={pullFromPurchaseOrderQuery.selectedRows}
        onSelectedRowKeysChange={pullFromPurchaseOrderQuery.handleSelectedRowKeysChange}
        isRowDisabled={orderPullRowDisabled}
        onDisabledRowClick={warnOrderPullDisabledRow}
        searchDraft={pullFromPurchaseOrderQuery.searchDraft}
        onSearchDraftChange={pullFromPurchaseOrderQuery.setSearchDraft}
        onSearchApply={pullFromPurchaseOrderQuery.handleSearchApply}
        onSearchClear={pullFromPurchaseOrderQuery.handleSearchClear}
        appliedKeyword={pullFromPurchaseOrderQuery.appliedKeyword}
        searchPlaceholder={t(`${P}.pull.searchPlaceholder`)}
        page={pullFromPurchaseOrderQuery.page}
        pageSize={pullFromPurchaseOrderQuery.pageSize}
        total={pullFromPurchaseOrderQuery.total}
        onPageChange={pullFromPurchaseOrderQuery.handlePageChange}
        scopeOptions={pullFromPurchaseOrderQuery.scopeOptions}
        scope={pullFromPurchaseOrderQuery.scope}
        onScopeChange={pullFromPurchaseOrderQuery.handleScopeChange}
        pullQuery={pullFromPurchaseOrderQuery.pullQuery}
        okText={pullFromPurchaseOrderAction.targetLabel}
      />
      ) : null}

      {pullFromPurchaseReceiptQuery.open ? (
      <UniPullQueryModal<PurchaseInvoicePullCandidate>
        open={pullFromPurchaseReceiptQuery.open}
        title={pullFromPurchaseReceiptAction.label}
        onCancel={pullFromPurchaseReceiptQuery.closeModal}
        onOk={() => {
          void pullFromPurchaseReceiptQuery.handleConfirm();
        }}
        rowKey="id"
        columns={pullReceiptColumns}
        dataSource={pullFromPurchaseReceiptQuery.dataSource}
        loading={pullFromPurchaseReceiptQuery.loading}
        confirmLoading={pullFromPurchaseReceiptQuery.confirmLoading}
        selectionType={pullFromPurchaseReceiptQuery.selectionType}
        selectedRowKeys={pullFromPurchaseReceiptQuery.selectedRowKeys}
        selectedRows={pullFromPurchaseReceiptQuery.selectedRows}
        onSelectedRowKeysChange={pullFromPurchaseReceiptQuery.handleSelectedRowKeysChange}
        isRowDisabled={receiptPullRowDisabled}
        onDisabledRowClick={warnReceiptPullDisabledRow}
        searchDraft={pullFromPurchaseReceiptQuery.searchDraft}
        onSearchDraftChange={pullFromPurchaseReceiptQuery.setSearchDraft}
        onSearchApply={pullFromPurchaseReceiptQuery.handleSearchApply}
        onSearchClear={pullFromPurchaseReceiptQuery.handleSearchClear}
        appliedKeyword={pullFromPurchaseReceiptQuery.appliedKeyword}
        searchPlaceholder={t(`${P}.pull.searchPlaceholder`)}
        page={pullFromPurchaseReceiptQuery.page}
        pageSize={pullFromPurchaseReceiptQuery.pageSize}
        total={pullFromPurchaseReceiptQuery.total}
        onPageChange={pullFromPurchaseReceiptQuery.handlePageChange}
        scopeOptions={pullFromPurchaseReceiptQuery.scopeOptions}
        scope={pullFromPurchaseReceiptQuery.scope}
        onScopeChange={pullFromPurchaseReceiptQuery.handleScopeChange}
        pullQuery={pullFromPurchaseReceiptQuery.pullQuery}
        okText={pullFromPurchaseReceiptAction.targetLabel}
      />
      ) : null}

      {pullFromPayableQuery.open ? (
      <UniPullQueryModal<PurchaseInvoicePullCandidate>
        open={pullFromPayableQuery.open}
        title={pullFromPayableAction.label}
        onCancel={pullFromPayableQuery.closeModal}
        onOk={() => {
          void pullFromPayableQuery.handleConfirm();
        }}
        rowKey="id"
        columns={pullPayableColumns}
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
        searchPlaceholder={t(`${P}.pull.searchPlaceholder`)}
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
      ) : null}

      {pullFromPartnerStatementQuery.open ? (
      <UniPullQueryModal<PurchaseInvoicePullCandidate>
        open={pullFromPartnerStatementQuery.open}
        title={pullFromPartnerStatementAction.label}
        onCancel={pullFromPartnerStatementQuery.closeModal}
        onOk={() => {
          void pullFromPartnerStatementQuery.handleConfirm();
        }}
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
        width={MODAL_CONFIG.STANDARD_WIDTH}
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
          <div>
            <ProForm
            key={`pull-purchase-invoice-${pullPreviewKind}-${pullPreviewSourceIds.join('-')}`}
            form={pullForm}
            initialValues={pullFormInitialValues}
            submitter={false}
            onFinish={handlePullCreateSubmit}
            layout="vertical"
            grid={false}
          >
            <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
              <Col span={12}>
                <ProFormText
                  name="invoice_number"
                  label={t(`${P}.col.invoiceNumber`)}
                  rules={[{ required: true, message: t(`${P}.form.invoiceNumberRequired`) }]}
                  placeholder={t(`${P}.form.invoiceNumberPlaceholder`)}
                />
              </Col>
              <Col span={12}>
                <ProFormSelect
                  name="invoice_type"
                  label={t(`${P}.col.invoiceType`)}
                  options={invoiceTypeOptions}
                  rules={[{ required: true, message: t(`${P}.form.invoiceTypeRequired`) }]}
                />
              </Col>
            </Row>
            <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
              <Col span={12}>
                <ProFormDatePicker
                  name="invoice_date"
                  label={t('app.kuaicaiwu.common.invoiceDate')}
                  tooltip={t('app.kuaicaiwu.common.invoiceDateTip')}
                  rules={[{ required: true, message: t(`${P}.form.invoiceDateRequired`) }]}
                  fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
                />
              </Col>
              <Col span={12}>
                <ProFormDatePicker
                  name="settlement_closing_date"
                  label={t(`${P}.col.settlementClosingDate`)}
                  tooltip={t(`${P}.form.settlementClosingDateTip`)}
                  rules={[{ required: true, message: t(`${P}.form.settlementClosingDateRequired`) }]}
                  fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
                />
              </Col>
            </Row>
            <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
              <Col span={12}>
                <ProFormItem label={t('app.kuaicaiwu.common.supplier')}>
                  <Input
                    disabled
                    value={pullPreviewData.supplier_name || ''}
                    placeholder="—"
                  />
                </ProFormItem>
              </Col>
              <Col span={12}>
                <ProFormSelect
                  name="ledger_posting_mode"
                  label={t('app.kuaicaiwu.partnerStatement.ledgerPostingMode')}
                  tooltip={t(
                    ledgerPostingModeFromOrder
                      ? `${P}.form.ledgerPostingModeFromOrderHint`
                      : `${P}.form.ledgerPostingModePullHint`,
                  )}
                  options={ledgerPostingModeOptions}
                  disabled
                  rules={[{ required: true }]}
                />
              </Col>
            </Row>
            <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
              <Col span={12}>
                <PurchaseDepartmentFormField
                  options={departmentOptions}
                  loading={departmentOptionsLoading}
                />
              </Col>
              <Col span={12}>
                <ProFormSelect
                  name="tax_rate"
                  label={t(`${P}.col.taxRate`)}
                  options={TAX_RATE_OPTIONS}
                  rules={[{ required: true, message: t(`${P}.form.taxRateRequired`) }]}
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
              </Col>
            </Row>
            <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
              <Col span={12}>
                <ProFormItem name="amount_input_mode" label={t(`${P}.form.amountInputMode`)}>
                  <ThemedSegmented
                    className="form-field-segmented"
                    style={{ width: 'fit-content', maxWidth: '100%' }}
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
              </Col>
              <Col span={12}>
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
                  fieldProps={{ precision: 2, style: { width: '100%' } }}
                />
              </Col>
            </Row>
            <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
              <Col span={12}>
                <ProFormDigit
                  name="discount_amount"
                  label={t(`${P}.form.discountAmount`)}
                  tooltip={t(`${P}.form.discountAmountTip`)}
                  fieldProps={{
                    precision: 2,
                    style: { width: '100%' },
                    // 优惠可正可负（与后端 discount_amount 含税口径一致）
                    min: Number.NEGATIVE_INFINITY,
                  }}
                />
              </Col>
              {pullPreviewKind === 'payable' && Math.abs(Number(pullDiscountWatch) || 0) > 0.0009 ? (
                <Col span={12}>
                  <ProFormSwitch
                    name="adjust_payable"
                    label={t(`${P}.form.adjustPayable`)}
                    tooltip={t(`${P}.form.adjustPayableTip`)}
                  />
                </Col>
              ) : null}
            </Row>
            <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
              <Col span={24}>
                <ProFormTextArea name="notes" label={t('common.remark')} fieldProps={{ rows: 2 }} />
              </Col>
            </Row>
            {canConcurrentPayment ? (
              <>
                <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
                  <Col span={24}>
                    <ProFormSwitch
                      name="concurrent_payment_enabled"
                      label={t(`${P}.concurrentPayment`)}
                      extra={t(`${P}.concurrentPaymentHint`, {
                        max: formatAmount(pullPreviewData.remaining_settle_amount || 0),
                      })}
                    />
                  </Col>
                </Row>
                {concurrentPaymentEnabled ? (
                  <>
                    <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
                      <Col span={12}>
                        <ProFormMoney
                          name="settle_amount"
                          label={t(`${P}.concurrentPaymentAmount`)}
                          min={0.01}
                          rules={[
                            { required: true, message: t(`${P}.concurrentPaymentAmountRequired`) },
                          ]}
                        />
                      </Col>
                      <Col span={12}>
                        <ProFormDatePicker
                          name="settle_date"
                          label={t('app.kuaicaiwu.payment.col.paymentDate')}
                          rules={[{ required: true }]}
                          fieldProps={{ style: { width: '100%' } }}
                        />
                      </Col>
                    </Row>
                    <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
                      <Col span={12}>
                        <ProFormSelect
                          name="payment_method"
                          label={t('app.kuaicaiwu.payment.col.paymentMethod')}
                          options={paymentMethodOptions}
                          rules={[
                            {
                              required: true,
                              message: t('app.kuaicaiwu.payment.selectPaymentMethod'),
                            },
                          ]}
                        />
                      </Col>
                    </Row>
                    <LedgerAccountFormFields
                      accounts={bankAccounts}
                      accountLabel={t('app.kuaicaiwu.payment.outBankAccount')}
                      noteLabel={t('app.kuaicaiwu.payment.outAccountNote')}
                      omitColProps
                      rowNestedSpans={{ account: 12, note: 12 }}
                    />
                    <Row gutter={FORM_LAYOUT.GRID_GUTTER}>
                      <Col span={24}>
                        <ProFormTextArea
                          name="settle_notes"
                          label={t(`${P}.concurrentPaymentNotes`)}
                          fieldProps={{ rows: 2 }}
                        />
                      </Col>
                    </Row>
                  </>
                ) : null}
              </>
            ) : null}
            <DocumentAttachmentsField category="purchase_invoice_attachments" />
          </ProForm>
          </div>
        ) : null}
      </Modal>

      <ModalForm
        title={t(`${P}.createTitle`)}
        open={createModalVisible}
        form={createForm}
        onOpenChange={(open) => {
          setCreateModalVisible(open);
          if (open) {
            createAmountModeRef.current = 'tax_inclusive';
            createTaxRateRef.current = 13;
          }
        }}
        onFinish={handleRegister}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        modalProps={{ destroyOnHidden: true }}
        initialValues={{
          invoice_type: '增值税专用发票',
          invoice_date: dayjs(),
          tax_rate: 13,
          amount_input_mode: 'tax_inclusive' as InvoiceAmountInputMode,
          discount_amount: 0,
        }}
        {...financeFormGridProps}
      >
        <FormModalGridBlock>
          <p style={{ color: '#8c8c8c', fontSize: 13, marginBottom: 0 }}>{t(`${P}.createHint`)}</p>
        </FormModalGridBlock>
        <ProFormSelect
          name="supplier_id"
          label={t('app.kuaicaiwu.common.supplier')}
          request={searchSuppliers}
          debounceTime={300}
          rules={[{ required: true, message: t('app.kuaicaiwu.common.selectSupplier') }]}
          placeholder={t('app.kuaicaiwu.common.selectSupplier')}
          showSearch
          colProps={financeColHalf}
        />
        <ProFormText
          name="invoice_number"
          label={t(`${P}.col.invoiceNumber`)}
          rules={[{ required: true, message: t(`${P}.form.invoiceNumberRequired`) }]}
          placeholder={t(`${P}.form.invoiceNumberPlaceholder`)}
          colProps={financeColHalf}
        />
        <ProFormSelect
          name="invoice_type"
          label={t(`${P}.col.invoiceType`)}
          options={invoiceTypeOptions}
          rules={[{ required: true, message: t(`${P}.form.invoiceTypeRequired`) }]}
          colProps={financeColHalf}
        />
        <ProFormDatePicker
          name="invoice_date"
          label={t('app.kuaicaiwu.common.invoiceDate')}
          tooltip={t('app.kuaicaiwu.common.invoiceDateTip')}
          rules={[{ required: true, message: t(`${P}.form.invoiceDateRequired`) }]}
          fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
          colProps={financeColHalf}
        />
        <ProFormField
          name="tax_rate"
          label={t(`${P}.col.taxRate`)}
          rules={[{ required: true, message: t(`${P}.form.taxRateRequired`) }]}
          colProps={financeColHalf}
          renderFormItem={(_, { value, onChange }) => (
            <TaxRatePercentInput
              value={value}
              onChange={(next) => {
                const prevRate = createTaxRateRef.current;
                const mode = (createForm.getFieldValue('amount_input_mode')
                  || 'tax_inclusive') as InvoiceAmountInputMode;
                const current = Number(createForm.getFieldValue('invoice_amount')) || 0;
                const nextRate = Number(next) || 0;
                if (current > 0) {
                  createForm.setFieldValue(
                    'invoice_amount',
                    recalcEnteredAmountOnTaxRateChange(current, prevRate, nextRate, mode),
                  );
                }
                createTaxRateRef.current = nextRate;
                onChange?.(next);
              }}
            />
          )}
        />
        <ProFormField
          name="amount_input_mode"
          label={t(`${P}.form.amountInputMode`)}
          colProps={financeColHalf}
          renderFormItem={(_, { value, onChange }) => (
            <ThemedSegmented
              className="form-field-segmented"
              style={{ width: 'fit-content', maxWidth: '100%' }}
              value={value}
              options={[
                { label: t(`${P}.form.amountModeExcl`), value: 'tax_exclusive' },
                { label: t(`${P}.form.amountModeIncl`), value: 'tax_inclusive' },
              ]}
              onChange={(next) => {
                const nextMode = next as InvoiceAmountInputMode;
                const prevMode = createAmountModeRef.current;
                const taxRate = resolveInvoiceFormTaxRatePercent(createForm.getFieldValue('tax_rate'));
                const current = Number(createForm.getFieldValue('invoice_amount')) || 0;
                if (current > 0 && prevMode && prevMode !== nextMode) {
                  createForm.setFieldValue(
                    'invoice_amount',
                    convertInvoiceAmountBetweenModes(current, taxRate, prevMode, nextMode),
                  );
                }
                createAmountModeRef.current = nextMode;
                onChange?.(nextMode);
              }}
            />
          )}
        />
        <ProFormDigit
          name="invoice_amount"
          label={
            (createAmountInputMode || 'tax_inclusive') === 'tax_inclusive'
              ? t(`${P}.form.amountModeIncl`)
              : t(`${P}.form.amountModeExcl`)
          }
          min={0}
          rules={[{ required: true, message: t(`${P}.amountRequired`) }]}
          extra={createResolvedAmounts.counterpartHint || undefined}
          fieldProps={{ precision: 2, style: { width: '100%' } }}
          colProps={financeColHalf}
        />
        <ProFormDigit
          name="discount_amount"
          label={t(`${P}.form.discountAmount`)}
          tooltip={t(`${P}.form.discountAmountTip`)}
          fieldProps={{
            precision: 2,
            style: { width: '100%' },
            // 优惠可正可负（与后端 discount_amount 含税口径一致）
            min: Number.NEGATIVE_INFINITY,
          }}
          colProps={financeColHalf}
        />
        <ProFormField
          label={t(`${P}.form.billingAmount`)}
          tooltip={t(`${P}.form.billingAmountTip`)}
          colProps={financeColHalf}
          renderFormItem={() => (
            <InputNumber
              value={createResolvedAmounts.billingAmount}
              precision={2}
              disabled
              style={{ width: '100%' }}
              placeholder="—"
            />
          )}
        />
        <ProFormTextArea name="notes" label={t('common.remark')} colProps={financeColFull} />
        <DocumentAttachmentsField category="purchase_invoice_attachments" />
      </ModalForm>
  </>
  );
});

export const PurchaseInvoicePullSuite = memo(PurchaseInvoicePullSuiteInner);
