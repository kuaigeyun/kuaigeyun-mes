/**
 * 采购明细收票取单套件：与列表 UniTable 隔离，点登记后才挂载。
 */
import React, { useRef, useState, useEffect, useMemo, useCallback, forwardRef, useImperativeHandle, memo } from 'react';
import type { ActionType } from '@ant-design/pro-components';
import { App, Empty, Modal, Form, Row, Col, Input, Table, theme, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { formatApiErrorDetail } from '../../../../../services/api';
import {
  purchaseInvoiceService,
  type PurchaseInvoicePullCandidate,
  type PurchaseInvoicePullPreview,
  type PurchaseInvoiceReceiptDetailPullLine,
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
import {
  financeColFifth,
  financeColFull,
  financeFormGridProps,
} from '../../../utils/financeFormLayout';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import {
  UniPullQueryModal,
  buildPullQueryMaterialIdentityColumn,
  useComposePullRowDisabled,
  isPullRowBlockedByPartnerLock,
  isPullableScope,
  resolvePullConfirmNumericIds,
  resolvePullQueryAnchorPartnerKey,
  resolvePullQueryPartnerKey,
  toUniPullQueryHttpParams,
  useUniPullQuery,
  type UniPullQueryLoadParams,
} from '../../../../../components/uni-pull-query';
import type { FinancePullCandidateListParams } from '../../../services/finance/financePullListParams';
import {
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
  resolveInvoiceFormTaxRatePercent,
  invoiceExclFromIncl,
  moneyExceedsMax,
  quantizeMoney,
  recalcEnteredAmountOnTaxRateChange,
  resolveInvoiceAmountsForSubmit,
  type InvoiceAmountInputMode,
} from '../../../utils/invoiceAmountInput';
import {
  buildPurchaseDetailItemsFromPullLines,
  buildPullReceiptLinesFromDetailItems,
  initPullReceiptLineSelection,
  mergePullReceiptLineSelectionState,
  pullReceiptDetailLineRowKey,
  pullReceiptSelectedIdsAsRowKeys,
  sumPullReceiptLineAmounts,
  resolvePullInvoiceHeaderInclForStatement,
  seedPartnerStatementPullLineAmounts,
  reconcilePullReceiptLinesForHeaderAmount,
  resolveDefaultInvoiceLineQty,
  narrowPullPreviewToSelectedReceiptLines,
  seedPullReceiptLineQuantitiesFromPullPreview,
  seedPullReceiptLineInvoiceNumbers,
  planPurchaseInvoicesByInvoiceNumber,
  applyHeaderInvoiceNumberToPullLines,
  type PullReceiptFinanceDetailLine,
} from '../../../utils/pullReceiptFinanceLines';
import {
  FINANCE_PULL_PREVIEW_DETAIL_BETWEEN_FORM_CLASS,
  FINANCE_PULL_PREVIEW_DETAIL_TABLE_CLASS,
  FINANCE_PULL_PREVIEW_DETAIL_TITLE_CLASS,
  FINANCE_PULL_PREVIEW_FORM_CLASS,
} from '../shared/financePullPreviewLayout';
import '../shared/financePullPreview.less';
import { buildPurchaseDetailInvoicePullLineColumns } from '../shared/purchaseDetailInvoicePullLineColumns';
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
import { formatDateTime, formatCurrencyAmount, formatAmount, formatQuantity } from '../../../../../utils/format';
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
import { loadFinancePullCandidatePage } from '../shared/loadFinancePullCandidatePage';

const P = 'app.kuaicaiwu.purchaseInvoice';
const PAGE = 'app.kuaicaiwu.purchaseDetailInvoice';

const formatPullMoney = (value: number) => formatCurrencyAmount(value || 0);

function resolveApiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { detail?: unknown } }; message?: string };
  return (
    formatApiErrorDetail(err?.response?.data?.detail)
    || err?.message
    || fallback
  );
}
const TAX_RATE_OPTIONS = [
  { label: '13%', value: 13 },
  { label: '9%', value: 9 },
  { label: '6%', value: 6 },
  { label: '1%', value: 1 },
  { label: '0%', value: 0 },
];

type PullPreviewKind = PurchaseInvoicePullPreviewKind;


export type PurchaseDetailInvoicePullHandle = {
  openFromPurchaseReceipt: () => void;
  openFromPartnerStatement: () => void;
  openFromPayable: () => void;
};

export type PurchaseDetailInvoicePullSuiteProps = { listActionRef: React.RefObject<ActionType | undefined> };

const PurchaseDetailInvoicePullSuiteInner = forwardRef<PurchaseDetailInvoicePullHandle, PurchaseDetailInvoicePullSuiteProps>(
function PurchaseDetailInvoicePullSuite({ listActionRef }, ref) {
  const [pullPreviewOpen, setPullPreviewOpen] = useState(false);
  const [pullPreviewLoading, setPullPreviewLoading] = useState(false);
  const [pullPreviewData, setPullPreviewData] = useState<PurchaseInvoicePullPreview | null>(null);
  const [pullPreviewSourceIds, setPullPreviewSourceIds] = useState<number[]>([]);
  const [pullPreviewKind, setPullPreviewKind] = useState<PullPreviewKind | null>(null);
  const [pullReceiptSelectedIds, setPullReceiptSelectedIds] = useState<number[]>([]);
  const [pullReceiptLineAmounts, setPullReceiptLineAmounts] = useState<Record<number, number>>({});
  const [pullReceiptLineQuantities, setPullReceiptLineQuantities] = useState<Record<number, number>>({});
  const [pullReceiptLineInvoiceNumbers, setPullReceiptLineInvoiceNumbers] = useState<Record<number, string>>({});
  const [pullForm] = Form.useForm();
  const [pullSubmitting, setPullSubmitting] = useState(false);
  const pullAmountModeRef = useRef<InvoiceAmountInputMode>('tax_inclusive');
  const pullTaxRateRef = useRef<number>(13);
  /** 拉单带入含税金额 A（优惠前），用于 I=A-D */
  const pullBroughtAmountRef = useRef<number>(0);
  /** 明细行改金额同步表头时跳过一次「表头压行」分摊 */
  const pullLineDrivesHeaderRef = useRef(false);
  const pullHeaderInvoiceNumberRef = useRef<string>('');
  const pullPreselectedReceiptItemIdsRef = useRef<number[] | null>(null);
  const pullFromPurchaseOrderCloseRef = useRef<(() => void) | null>(null);
  const pullFromPurchaseOrderOpenRef = useRef<(() => void) | null>(null);
  const pullFromPurchaseReceiptCloseRef = useRef<(() => void) | null>(null);
  const pullFromPurchaseReceiptOpenRef = useRef<(() => void) | null>(null);
  const pullFromPartnerStatementCloseRef = useRef<(() => void) | null>(null);
  const pullFromPartnerStatementOpenRef = useRef<(() => void) | null>(null);
  const pullFromPayableCloseRef = useRef<(() => void) | null>(null);
  const pullFromPayableOpenRef = useRef<(() => void) | null>(null);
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
  const pullReceiptLineSelectEnabled = useMemo(
    () =>
      (
        pullPreviewKind === 'purchase_receipt'
        || pullPreviewKind === 'payable'
        || pullPreviewKind === 'purchase_order'
        || pullPreviewKind === 'outsource_order_receipt'
      )
      && (pullPreviewData?.detail_lines?.length ?? 0) > 0,
    [pullPreviewKind, pullPreviewData],
  );

  const loadPurchaseDetailPullPage = useCallback(
    async <T,>(
      params: UniPullQueryLoadParams,
      fetch: (api: FinancePullCandidateListParams) => Promise<{ data?: T[]; total?: number }>,
      extra?: Partial<FinancePullCandidateListParams>,
    ) => {
      try {
        const http = toUniPullQueryHttpParams(params);
        const res = await fetch({ ...http, ...extra });
        return { data: res.data ?? [], total: res.total ?? 0 };
      } catch (e: any) {
        messageApi.error(
          e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
        );
        return { data: [] as T[], total: 0 };
      }
    },
    [messageApi, t],
  );

  useEffect(() => {
    if (!pullPreviewOpen || bankAccountsLoadedRef.current) return;
    bankAccountsLoadedRef.current = true;
    bankAccountService
      .list({ limit: 200, is_active: true })
      .then((res) => setBankAccounts(res.data))
      .catch(() => setBankAccounts([]));
  }, [pullPreviewOpen]);

  const resetPullPreview = () => {
    setPullPreviewOpen(false);
    setPullPreviewSourceIds([]);
    setPullPreviewData(null);
    setPullPreviewKind(null);
    setPullReceiptSelectedIds([]);
    setPullReceiptLineAmounts({});
    setPullReceiptLineQuantities({});
    setPullReceiptLineInvoiceNumbers({});
    pullHeaderInvoiceNumberRef.current = '';
    pullForm.resetFields();
  };

  const syncPullReceiptSumToInvoiceForm = useCallback(
    (sumIncl: number) => {
      if (sumIncl <= 0) return;
      pullLineDrivesHeaderRef.current = true;
      const taxRate = Number(pullForm.getFieldValue('tax_rate') ?? pullTaxRateRef.current ?? 13);
      const mode = (pullForm.getFieldValue('amount_input_mode') || pullAmountModeRef.current) as InvoiceAmountInputMode;
      const discount = Number(pullForm.getFieldValue('discount_amount')) || 0;
      pullBroughtAmountRef.current = sumIncl + discount;
    if (mode === 'tax_inclusive') {
        pullForm.setFieldsValue({ invoice_amount: sumIncl });
      } else {
        pullForm.setFieldsValue({ invoice_amount: invoiceExclFromIncl(sumIncl, taxRate) });
      }
    },
    [pullForm],
  );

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
    const preselectedItemIds = pullPreselectedReceiptItemIdsRef.current;
    pullPreselectedReceiptItemIdsRef.current = null;
    try {
      const fetched = await fetchPurchaseInvoicePullPreview(
        kind,
        sourceIds,
        pullPartnerStatementIdsRef.current,
      );
      const data = narrowPullPreviewToSelectedReceiptLines(fetched, preselectedItemIds);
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

  const loadPurchaseOrderPullCandidates = useCallback(
    (params: UniPullQueryLoadParams) =>
      loadPurchaseDetailPullPage(params, (api) =>
        purchaseInvoiceService.listPurchaseOrderPullCandidates(api),
      ),
    [loadPurchaseDetailPullPage],
  );

  const pullFromPurchaseOrderQuery = useUniPullQuery<PurchaseInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: basePullPurchaseInvoiceRowDisabled,
    loadData: loadPurchaseOrderPullCandidates,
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

  const orderPullRowDisabled = useComposePullRowDisabled(
    basePullPurchaseInvoiceRowDisabled,
    pullFromPurchaseOrderQuery.selectedRows,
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

  const loadPurchaseReceiptPullLines = useCallback(
    (params: UniPullQueryLoadParams) =>
      loadPurchaseDetailPullPage(
        params,
        (api) => purchaseInvoiceService.listPurchaseReceiptDetailInvoicePullLines(api),
        {
          pullable_only: isPullableScope(params.scope),
          include_total: false,
        },
      ),
    [loadPurchaseDetailPullPage],
  );

  const pullFromPurchaseReceiptQuery = useUniPullQuery<PurchaseInvoiceReceiptDetailPullLine>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: basePullPurchaseInvoiceRowDisabled,
    loadData: loadPurchaseReceiptPullLines,
    onConfirm: async (keys, rows) => {
      const selectedItemIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!selectedItemIds.length) {
        messageApi.warning(t(`${PAGE}.pull.selectAtLeastOneLine`));
        return;
      }
      const selectedIdSet = new Set(selectedItemIds);
      const selected = rows.filter((x) => selectedIdSet.has(Number(x.id)));
      const partnerKeys = new Set(
        selected.map((x) => resolvePullQueryPartnerKey(x)).filter(Boolean),
      );
      if (partnerKeys.size > 1) {
        messageApi.warning(t(`${P}.pull.sameSupplierRequired`));
        return;
      }
      const receiptIds = Array.from(
        new Set(
          selected
            .map((x) => Number(x.purchase_receipt_id))
            .filter((id) => Number.isFinite(id) && id > 0),
        ),
      );
      if (!receiptIds.length) {
        messageApi.warning(t(`${P}.loadSourceFailed`));
        return;
      }
      pullPreselectedReceiptItemIdsRef.current = selectedItemIds;
      await openPullPreview('purchase_receipt', receiptIds, {
        closeSourceModal: () => pullFromPurchaseReceiptCloseRef.current?.(),
        reopenSourceModal: () => pullFromPurchaseReceiptOpenRef.current?.(),
      });
    },
  });
  pullFromPurchaseReceiptCloseRef.current = pullFromPurchaseReceiptQuery.closeModal;
  pullFromPurchaseReceiptOpenRef.current = pullFromPurchaseReceiptQuery.openModal;

  const receiptPullRowDisabled = useComposePullRowDisabled(
    basePullPurchaseInvoiceRowDisabled,
    pullFromPurchaseReceiptQuery.selectedRows,
  );

  const warnReceiptPullDisabledRow = useCallback(
    (record: PurchaseInvoiceReceiptDetailPullLine) => {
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

  const partnerStatementPullRowDisabled = useCallback(
    (record: PurchaseInvoicePullCandidate) => !isPullPurchaseInvoiceSelectable(record),
    [isPullPurchaseInvoiceSelectable],
  );

  const loadPartnerStatementPullCandidates = useCallback(
    (params: UniPullQueryLoadParams) =>
      loadPurchaseDetailPullPage(params, (api) =>
        purchaseInvoiceService.listPartnerStatementPullCandidates(api),
      ),
    [loadPurchaseDetailPullPage],
  );

  const pullFromPartnerStatementQuery = useUniPullQuery<PurchaseInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: partnerStatementPullRowDisabled,
    loadData: loadPartnerStatementPullCandidates,
    onConfirm: async (keys, rows) => {
      const selectedIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!selectedIds.length) {
        messageApi.warning(t(`${P}.selectSource`, { label: pullFromPartnerStatementAction.sourceLabel }));
        return;
      }
      const selectedIdSet = new Set(selectedIds);
      const selected = rows.filter((x) => selectedIdSet.has(Number(x.id)));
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
    },
  });
  pullFromPartnerStatementCloseRef.current = pullFromPartnerStatementQuery.closeModal;
  pullFromPartnerStatementOpenRef.current = pullFromPartnerStatementQuery.openModal;

  const payablePullRowDisabled = useCallback(
    (record: PurchaseInvoicePullCandidate) => !isPullPurchaseInvoiceSelectable(record),
    [isPullPurchaseInvoiceSelectable],
  );

  const pullFromPayableQuery = useUniPullQuery<PurchaseInvoicePullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    isRowDisabled: payablePullRowDisabled,
    loadData: async (params) => {
      try {
        return await loadFinancePullCandidatePage(
          params,
          params.scope,
          isPullPurchaseInvoiceSelectable,
          (api) => purchaseInvoiceService.listPayablePullCandidates(api),
          { serverPaginate: true },
        );
      } catch (e: unknown) {
        messageApi.error(resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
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
        messageApi.warning(t(`${P}.pull.sameSupplierRequired`));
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
    let detailItems: PurchaseInvoiceCreateData['detail_items'];
    const documentInvoiceNumber = String(values.invoice_number ?? '').trim();
    if (pullReceiptLineSelectEnabled) {
      if (pullReceiptSelectedIds.length === 0) {
        messageApi.warning(t(`${P}.pull.selectAtLeastOneLine`));
        return false;
      }
      const detailLines = (pullPreviewData.detail_lines ?? []) as PullReceiptFinanceDetailLine[];
      const fromStatement = pullPartnerStatementIdsRef.current.length > 0;
      let selectedIds = pullReceiptSelectedIds;
      let amounts = pullReceiptLineAmounts;
      if (!fromStatement) {
        const reconciled = reconcilePullReceiptLinesForHeaderAmount(
          pullReceiptSelectedIds,
          detailLines,
          occupancyTotal,
          pullReceiptLineAmounts,
        );
        selectedIds = reconciled.selectedItemIds;
        amounts = reconciled.amounts;
      } else {
        selectedIds = pullReceiptSelectedIds.filter((id) => Number(amounts[id] ?? 0) > 0);
      }
      if (selectedIds.length === 0) {
        messageApi.warning(t(`${P}.pull.selectAtLeastOneLine`));
        return false;
      }
      const lineSum = sumPullReceiptLineAmounts(selectedIds, amounts);
      if (Math.abs(lineSum - occupancyTotal) > 0.009) {
        messageApi.warning(t(`${P}.pull.lineAmountMismatch`));
        return false;
      }
      const detailById = new Map(detailLines.map((row) => [row.purchase_receipt_item_id, row]));
      for (const id of selectedIds) {
        const cap = Number(detailById.get(id)?.max_push_amount ?? 0);
        const amt = Number(amounts[id] ?? 0);
        if (amt <= 0 || amt > cap + 0.009) {
          messageApi.warning(t(`${P}.pull.lineExceedMax`));
          return false;
        }
      }
      for (const id of selectedIds) {
        const line = detailById.get(id);
        const maxQty = Number(line?.max_push_quantity ?? 0);
        const qty = Number(pullReceiptLineQuantities[id] ?? 0);
        if (!(qty > 0)) {
          messageApi.warning(t(`${PAGE}.pull.lineQtyRequired`));
          return false;
        }
        if (maxQty > 0 && qty > maxQty + 0.00009) {
          messageApi.warning(t(`${PAGE}.pull.lineQtyExceedMax`));
          return false;
        }
      }
      for (const id of selectedIds) {
        const lineNum = String(pullReceiptLineInvoiceNumbers[id] ?? '').trim();
        if (!lineNum) {
          messageApi.warning(t(`${PAGE}.pull.lineInvoiceNumberRequired`));
          return false;
        }
      }
      const fallbackDocId = pullPreviewSourceIds[0];
      const fallbackType =
        pullPreviewKind === 'outsource_order_receipt'
          ? 'outsource_order_receipt'
          : pullPreviewKind === 'purchase_order'
            ? 'purchase_order'
            : pullPreviewKind === 'payable'
              ? 'payable'
              : 'purchase_receipt';
      detailItems = buildPurchaseDetailItemsFromPullLines(
        selectedIds,
        amounts,
        detailLines,
        taxRate,
        fallbackType,
        Number(fallbackDocId || 0),
        pullReceiptLineQuantities,
        pullReceiptLineInvoiceNumbers,
      );
      if (!detailItems.length) {
        messageApi.warning(t(`${P}.pull.selectAtLeastOneLine`));
        return false;
      }
    }
    if (
      pullPreviewKind
      && (pullPreviewKind === 'purchase_receipt'
        || pullPreviewKind === 'payable'
        || pullPreviewKind === 'purchase_order'
        || pullPreviewKind === 'outsource_order_receipt')
      && !(detailItems?.length)
    ) {
      messageApi.warning(t(`${P}.detailPullRequiresDetailLines`));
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
    const invoiceGroups = detailItems?.length
      ? planPurchaseInvoicesByInvoiceNumber(detailItems, discountAmount)
      : null;
    if (invoiceGroups) {
      if (invoiceGroups.some((group) => !group.invoiceNumber)) {
        messageApi.warning(t(`${PAGE}.pull.lineInvoiceNumberRequired`));
        return false;
      }
      if (invoiceGroups.some((group) => !(group.totalIncl > 0))) {
        messageApi.warning(t(`${P}.pullSplitInvoiceFaceRequired`));
        return false;
      }
      if (wantPayment && invoiceGroups.length > 1) {
        messageApi.warning(t(`${P}.pullSplitInvoiceNumberNoConcurrentPayment`));
        return false;
      }
    }
    const creates = invoiceGroups ?? [
      {
        invoiceNumber: documentInvoiceNumber,
        items: detailItems,
        totalIncl: estimatedTotal,
        discountAmount,
      },
    ];
    const pullLedgerMode =
      pullPreviewData.ledger_posting_mode === 'by_invoice' ? 'by_invoice' : 'immediate';
    const createdNote =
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
          }));
    setPullSubmitting(true);
    let createdCount = 0;
    try {
      for (const group of creates) {
        const groupSourceIds = Array.from(
          new Set(
            (group.items ?? [])
              .map((row) => Number(row.source_doc_id))
              .filter((id) => Number.isFinite(id) && id > 0),
          ),
        );
        const canScopeToGroupDocs =
          pullPreviewKind === 'purchase_receipt' || pullPreviewKind === 'outsource_order_receipt';
        const createSourceIds =
          canScopeToGroupDocs && groupSourceIds.length ? groupSourceIds : pullPreviewSourceIds;
        await purchaseInvoiceService.create({
          settlement_mode: 'detail',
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
          source_id: createSourceIds[0],
          source_ids:
            (pullPreviewKind === 'payable'
              || pullPreviewKind === 'purchase_receipt'
              || pullPreviewKind === 'purchase_order'
              || pullPreviewKind === 'outsource_order_receipt')
            && createSourceIds.length > 1
              ? createSourceIds
              : undefined,
          invoice_number: group.invoiceNumber,
          invoice_date: formatDateTime(values.invoice_date || dayjs(), 'YYYY-MM-DD'),
          invoice_type: values.invoice_type || '增值税专用发票',
          tax_rate: taxRate,
          invoice_amount: invoiceGroups ? group.totalIncl : invoiceAmount,
          // 始终传价税合计，与后端含税真源一致；不含税录入在分位钳制后也须走合计反算
          total_amount: group.totalIncl,
          discount_amount: group.discountAmount,
          adjust_payable:
            pullPreviewKind === 'payable'
            && group.discountAmount !== 0
            && Boolean(values.adjust_payable),
          notes: createdNote,
          status: '未审核',
          review_status: '草稿',
          attachments: normalizeDocumentAttachments(values.attachments),
          detail_items: group.items,
          ...(pullPreviewKind === 'payable' || pullPreviewKind === 'purchase_receipt'
            ? {
                pull_receipt_lines: buildPullReceiptLinesFromDetailItems(group.items),
              }
            : {}),
          ...(pullPartnerStatementIdsRef.current.length
            ? { partner_statement_ids: pullPartnerStatementIdsRef.current }
            : {}),
          ...(wantPayment && creates.length === 1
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
        createdCount += 1;
      }
      messageApi.success(
        creates.length > 1
          ? t(`${P}.pullCreateSplitByInvoiceNumberSuccess`, {
              count: creates.length,
              target: targetLabel,
            })
          : wantPayment
            ? t(`${P}.pullCreateWithPaymentSuccess`, { target: targetLabel })
            : t(`${P}.pullCreateSuccess`, { target: targetLabel }),
      );
      resetPullPreview();
      listActionRef.current?.reload();
      return true;
    } catch (e: unknown) {
      const raw = resolveApiErrorMessage(e, t('common.createFailed'));
      const reason = purchaseInvoiceCapabilityReasonMessage(raw, t) || raw;
      if (createdCount > 0) {
        listActionRef.current?.reload();
        messageApi.error(
          t(`${P}.pullCreateSplitPartialFailed`, { count: createdCount, reason }),
        );
      } else {
        messageApi.error(reason);
      }
      return false;
    } finally {
      setPullSubmitting(false);
    }
  };

  const pullReceiptDetailPullColumns = useMemo(
    () => [
      {
        title: t(`${P}.pull.col.receiptDate`),
        dataIndex: 'source_date',
        width: 108,
        render: (v: unknown) => (v ? formatDateTime(String(v), 'YYYY-MM-DD') : '—'),
      },
      {
        title: t(`${P}.pull.col.receiptCode`),
        dataIndex: 'receipt_code',
        width: 156,
        ellipsis: true,
      },
      {
        title: t('app.kuaicaiwu.payable.col.supplierName'),
        dataIndex: 'supplier_name',
        width: 140,
        ellipsis: true,
      },
      buildPullQueryMaterialIdentityColumn<PurchaseInvoiceReceiptDetailPullLine>(t, {
        titleKey: `${P}.pull.col.materialName`,
        width: 200,
      }),
      {
        title: t(`${PAGE}.pull.col.sourceQuantity`),
        dataIndex: 'quantity',
        width: 88,
        align: 'right' as const,
        render: (v: unknown) =>
          v != null && Number(v) > 0 ? formatQuantity(Number(v)) : '—',
      },
      {
        title: t(`${PAGE}.pull.col.receivableQuantity`),
        dataIndex: 'max_push_quantity',
        width: 88,
        align: 'right' as const,
        render: (v: unknown, row: PurchaseInvoiceReceiptDetailPullLine) => {
          const qty = Number(v ?? row.max_push_quantity ?? 0);
          return qty > 0 ? formatQuantity(qty) : '—';
        },
      },
      {
        title: t(`${P}.pull.col.invoiceableAmount`),
        dataIndex: 'invoiceable_amount',
        width: 108,
        align: 'right' as const,
        render: (_: unknown, row: PurchaseInvoiceReceiptDetailPullLine) =>
          row.invoiceable_amount != null
            ? formatCurrencyAmount(row.invoiceable_amount)
            : '—',
      },
      {
        title: t(`${P}.pull.col.invoicedAmount`),
        dataIndex: 'invoiced_amount',
        width: 108,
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
        title: t(`${P}.pull.col.detailLineCount`),
        dataIndex: 'detail_line_count',
        width: 88,
        align: 'center' as const,
        render: (v: unknown) => (v != null && Number(v) >= 0 ? Number(v) : '-'),
      },
      {
        title: t(`${P}.pull.col.invoicedLineCount`),
        dataIndex: 'invoiced_line_count',
        width: 88,
        align: 'center' as const,
        render: (v: unknown) => (v != null && Number(v) >= 0 ? Number(v) : '-'),
      },
      {
        title: t('app.kuaicaiwu.partnerStatement.col.statementAmount'),
        dataIndex: 'period_amount',
        width: 128,
        align: 'right' as const,
        render: (_: unknown, row: PurchaseInvoicePullCandidate) =>
          row.period_amount != null
            ? formatCurrencyAmount(row.period_amount)
            : '—',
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

  const pullTableColumns = useMemo(
    () => [
      { title: t(`${P}.pull.col.sourceCode`), dataIndex: 'code', width: 220, ellipsis: true },
      { title: t('app.kuaicaiwu.common.supplier'), dataIndex: 'supplier_name', width: 220, ellipsis: true },
      {
        title: t(`${P}.pull.col.detailLineCount`),
        dataIndex: 'detail_line_count',
        width: 88,
        align: 'center' as const,
        render: (v: unknown) => (v != null && Number(v) >= 0 ? Number(v) : '-'),
      },
      {
        title: t(`${P}.pull.col.invoicedLineCount`),
        dataIndex: 'invoiced_line_count',
        width: 88,
        align: 'center' as const,
        render: (v: unknown) => (v != null && Number(v) >= 0 ? Number(v) : '-'),
      },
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
    const taxRate = 13;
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

  useEffect(() => {
    const state = (location.state ?? null) as {
      openPurchaseInvoicePullFromPartnerStatement?: boolean;
    } | null;
    if (!state?.openPurchaseInvoicePullFromPartnerStatement) return;
    pullFromPartnerStatementOpenRef.current?.();
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    if (!pullPreviewOpen || pullPreviewLoading || !pullFormInitialValues) return;
    pullAmountModeRef.current = 'tax_inclusive';
    pullTaxRateRef.current = resolveInvoiceFormTaxRatePercent(pullFormInitialValues.tax_rate);
    pullBroughtAmountRef.current = Number(pullFormInitialValues.invoice_amount) || 0;
    pullForm.setFieldsValue(pullFormInitialValues);
  }, [pullPreviewOpen, pullPreviewLoading, pullFormInitialValues, pullForm]);

  useEffect(() => {
    if (!pullPreviewOpen || !pullPreviewData) return;
    if (
      pullPreviewKind !== 'purchase_receipt'
      && pullPreviewKind !== 'payable'
      && pullPreviewKind !== 'purchase_order'
      && pullPreviewKind !== 'outsource_order_receipt'
    ) {
      return;
    }
    const lines = (pullPreviewData.detail_lines ?? []) as PullReceiptFinanceDetailLine[];
    if (!lines.length) {
      setPullReceiptSelectedIds([]);
      setPullReceiptLineAmounts({});
      setPullReceiptLineQuantities({});
      setPullReceiptLineInvoiceNumbers({});
      return;
    }
    const preselectedIds = pullPreselectedReceiptItemIdsRef.current;
    let selectedItemIds: number[];
    let amounts: Record<number, number>;
    let quantities: Record<number, number>;
    if (preselectedIds?.length) {
      pullPreselectedReceiptItemIdsRef.current = null;
      const picked = lines.filter((row) => preselectedIds.includes(row.purchase_receipt_item_id));
      const seeded = initPullReceiptLineSelection(picked.length ? picked : lines);
      selectedItemIds = preselectedIds.filter((id) =>
        picked.some((row) => row.purchase_receipt_item_id === id),
      );
      amounts = { ...seeded.amounts };
      quantities = { ...seeded.quantities };
      for (const id of selectedItemIds) {
        if (amounts[id] == null) {
          const line = picked.find((row) => row.purchase_receipt_item_id === id);
          if (line) {
            const cap = Number(line.max_push_amount ?? 0);
            amounts[id] = cap;
            quantities[id] = resolveDefaultInvoiceLineQty(line);
          }
        }
      }
    } else {
      const seeded = initPullReceiptLineSelection(lines);
      selectedItemIds = seeded.selectedItemIds;
      amounts = seeded.amounts;
      quantities = seeded.quantities;
    }
    let effectiveIds = selectedItemIds;
    let effectiveAmounts = amounts;
    const headerCap = resolvePurchaseInvoicePullPreviewCap(pullPreviewData);
    const fromStatement = pullPartnerStatementIdsRef.current.length > 0;
    let sum = 0;
    if (fromStatement) {
      const seeded = seedPartnerStatementPullLineAmounts(selectedItemIds, lines, headerCap);
      effectiveAmounts = seeded.amounts;
      sum = seeded.lineSum;
      effectiveIds = selectedItemIds.filter((id) => Number(effectiveAmounts[id] ?? 0) > 0);
    } else {
      sum = sumPullReceiptLineAmounts(effectiveIds, effectiveAmounts);
    }
    if (!fromStatement && headerCap > 0) {
      if (headerCap > sum + 0.009) {
        const reconciled = reconcilePullReceiptLinesForHeaderAmount(
          selectedItemIds,
          lines,
          headerCap,
          amounts,
        );
        effectiveIds = reconciled.selectedItemIds;
        effectiveAmounts = reconciled.amounts;
        sum = reconciled.lineSum;
      } else if (sum > headerCap + 0.009) {
        const reconciled = reconcilePullReceiptLinesForHeaderAmount(
          selectedItemIds,
          lines,
          headerCap,
          amounts,
        );
        effectiveIds = reconciled.selectedItemIds;
        effectiveAmounts = reconciled.amounts;
        sum = reconciled.lineSum;
      }
    }
    setPullReceiptSelectedIds(effectiveIds);
    setPullReceiptLineAmounts(effectiveAmounts);
    setPullReceiptLineQuantities((prev) =>
      seedPullReceiptLineQuantitiesFromPullPreview(effectiveIds, lines, prev),
    );
    const headerIncl = resolvePullInvoiceHeaderInclForStatement(sum, headerCap, fromStatement);
    syncPullReceiptSumToInvoiceForm(headerIncl > 0 ? headerIncl : headerCap);
  }, [pullPreviewOpen, pullPreviewKind, pullPreviewData, syncPullReceiptSumToInvoiceForm]);

  const pullAmountInputMode = Form.useWatch('amount_input_mode', pullForm) as InvoiceAmountInputMode | undefined;
  const pullTaxRateWatch = Form.useWatch('tax_rate', pullForm);
  const pullInvoiceAmountWatch = Form.useWatch('invoice_amount', pullForm);
  const pullInvoiceNumberWatch = Form.useWatch('invoice_number', pullForm);
  const pullDiscountWatch = Form.useWatch('discount_amount', pullForm);
  const pullInvoiceTypeWatch = Form.useWatch('invoice_type', pullForm);

  // 增值税普通发票 → 税率自动 0%（含税金额按 0% 重算，与手工选 0% 同路径）
  useEffect(() => {
    if (pullInvoiceTypeWatch !== '增值税普通发票') return;
    if (Number(pullForm.getFieldValue('tax_rate') ?? NaN) === 0) return;
    const prevRate = pullTaxRateRef.current;
    const mode = (pullForm.getFieldValue('amount_input_mode') || 'tax_inclusive') as InvoiceAmountInputMode;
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
    if (!pullPreviewOpen || pullReceiptLineSelectEnabled || pullReceiptSelectedIds.length === 0) return;
    const header = String(pullInvoiceNumberWatch ?? '').trim();
    const prevHeader = pullHeaderInvoiceNumberRef.current;
    setPullReceiptLineInvoiceNumbers((prev) => {
      let next = prev;
      if (prevHeader !== header) {
        next = applyHeaderInvoiceNumberToPullLines(
          pullReceiptSelectedIds,
          header,
          next,
          prevHeader,
        );
        pullHeaderInvoiceNumberRef.current = header;
      }
      return seedPullReceiptLineInvoiceNumbers(pullReceiptSelectedIds, header, next);
    });
  }, [pullPreviewOpen, pullReceiptLineSelectEnabled, pullReceiptSelectedIds, pullInvoiceNumberWatch]);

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

  useEffect(() => {
    if (!pullPreviewOpen || !pullReceiptLineSelectEnabled || !pullPreviewData) return;
    if (pullReceiptSelectedIds.length === 0) return;
    if (pullLineDrivesHeaderRef.current) {
      pullLineDrivesHeaderRef.current = false;
      return;
    }
    const entered = Number(pullInvoiceAmountWatch || 0);
    if (!(entered > 0)) return;
    const taxRate = resolveInvoiceFormTaxRatePercent(pullTaxRateWatch);
    const mode = (pullAmountInputMode || 'tax_inclusive') as InvoiceAmountInputMode;
    const { totalIncl } = resolveInvoiceAmountsForSubmit(entered, taxRate, mode, {
      maxTotalIncl: pullPreviewMaxPush,
    });
    const discount = Number(pullDiscountWatch) || 0;
    const occupancyIncl = totalIncl + discount;
    const detailLines = (pullPreviewData.detail_lines ?? []) as PullReceiptFinanceDetailLine[];
    const currentSum = sumPullReceiptLineAmounts(pullReceiptSelectedIds, pullReceiptLineAmounts);
    if (Math.abs(currentSum - occupancyIncl) <= 0.009) return;
    if (currentSum > occupancyIncl + 0.009) {
      return;
    }
    if (pullPartnerStatementIdsRef.current.length > 0) {
      return;
    }
    const reconciled = reconcilePullReceiptLinesForHeaderAmount(
      pullReceiptSelectedIds,
      detailLines,
      occupancyIncl,
      pullReceiptLineAmounts,
    );
    setPullReceiptLineAmounts(reconciled.amounts);
    if (reconciled.selectedItemIds.join(',') !== pullReceiptSelectedIds.join(',')) {
      setPullReceiptSelectedIds(reconciled.selectedItemIds);
    }
  }, [
    pullPreviewOpen,
    pullReceiptLineSelectEnabled,
    pullPreviewData,
    pullReceiptSelectedIds,
    pullReceiptLineAmounts,
    pullInvoiceAmountWatch,
    pullAmountInputMode,
    pullTaxRateWatch,
    pullDiscountWatch,
    pullPreviewMaxPush,
  ]);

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

  const purchaseDetailPullLineColumns = useMemo(
    () =>
      buildPurchaseDetailInvoicePullLineColumns({
        t,
        pullReceiptSelectedIds,
        pullReceiptLineAmounts,
        setPullReceiptLineAmounts,
        pullReceiptLineQuantities,
        setPullReceiptLineQuantities,
        pullReceiptLineInvoiceNumbers,
        setPullReceiptLineInvoiceNumbers,
        invoiceNumberLineIds: (
          (pullPreviewData?.detail_lines ?? []) as PullReceiptFinanceDetailLine[]
        ).map((row) => Number(row.purchase_receipt_item_id)).filter((id) => id > 0),
        headerInvoiceNumber: String(pullInvoiceNumberWatch ?? '').trim(),
        syncPullReceiptSumToInvoiceForm,
        formatMoney: formatPullMoney,
        formatPercent: (rate) => (rate != null && Number.isFinite(Number(rate)) ? `${Number(rate)}%` : '-'),
        formatQty: (qty) => (qty != null && Number(qty) > 0 ? formatQuantity(qty) : '-'),
      }),
    [
      t,
      pullReceiptSelectedIds,
      pullReceiptLineAmounts,
      pullReceiptLineQuantities,
      pullReceiptLineInvoiceNumbers,
      pullPreviewData?.detail_lines,
      pullInvoiceNumberWatch,
      syncPullReceiptSumToInvoiceForm,
    ],
  );

  const pullDetailLineSumIncl = useMemo(
    () => sumPullReceiptLineAmounts(pullReceiptSelectedIds, pullReceiptLineAmounts),
    [pullReceiptSelectedIds, pullReceiptLineAmounts],
  );

  const pullDetailTotalInclHint = useMemo(() => {
    if (!pullReceiptLineSelectEnabled || !(pullDetailLineSumIncl > 0)) {
      return '';
    }
    const discount = Number(pullDiscountWatch) || 0;
    const total = quantizeMoney(pullDetailLineSumIncl - discount);
    if (!(total > 0)) {
      return t(`${PAGE}.form.totalInclNonPositive`);
    }
    return t(`${PAGE}.form.totalInclFromLines`, { total: formatAmount(total) });
  }, [pullReceiptLineSelectEnabled, pullDetailLineSumIncl, pullDiscountWatch, t]);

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
    openFromPurchaseReceipt: () => pullFromPurchaseReceiptQuery.openModal(),
    openFromPartnerStatement: () => pullFromPartnerStatementQuery.openModal(),
    openFromPayable: () => pullFromPayableQuery.openModal(),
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
      <UniPullQueryModal<PurchaseInvoiceReceiptDetailPullLine>
        open={pullFromPurchaseReceiptQuery.open}
        title={pullFromPurchaseReceiptAction.label}
        onCancel={pullFromPurchaseReceiptQuery.closeModal}
        onOk={() => {
          void pullFromPurchaseReceiptQuery.handleConfirm();
        }}
        rowKey="id"
        columns={pullReceiptDetailPullColumns}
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
        searchPlaceholder={t(`${PAGE}.pull.searchPlaceholderLines`)}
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
        zIndex={pullQueryModalZIndex}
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
        width={
          pullReceiptLineSelectEnabled
            ? MODAL_CONFIG.EXTRA_LARGE_WIDTH
            : MODAL_CONFIG.STANDARD_WIDTH
        }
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
            className={FINANCE_PULL_PREVIEW_FORM_CLASS}
            form={pullForm}
            initialValues={pullFormInitialValues}
            submitter={false}
            onFinish={handlePullCreateSubmit}
            layout="vertical"
            {...financeFormGridProps}
          >
                {pullReceiptLineSelectEnabled ? null : (
                <ProFormText
                  name="invoice_number"
                  label={t(`${P}.col.invoiceNumber`)}
                  rules={[{ required: true, message: t(`${P}.form.invoiceNumberRequired`) }]}
                  placeholder={t(`${P}.form.invoiceNumberPlaceholder`)}
                  colProps={financeColFifth}
                />
                )}
                <ProFormSelect
                  name="invoice_type"
                  label={t(`${P}.col.invoiceType`)}
                  options={invoiceTypeOptions}
                  rules={[{ required: true, message: t(`${P}.form.invoiceTypeRequired`) }]}
                  colProps={financeColFifth}
                />
                <ProFormDatePicker
                  name="invoice_date"
                  label={t('app.kuaicaiwu.common.invoiceDate')}
                  tooltip={t('app.kuaicaiwu.common.invoiceDateTip')}
                  rules={[{ required: true, message: t(`${P}.form.invoiceDateRequired`) }]}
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
                <ProFormItem label={t('app.kuaicaiwu.common.supplier')} colProps={financeColFifth}>
                  <Input disabled value={pullPreviewData.supplier_name || ''} placeholder="—" />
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
                  label={t(`${P}.col.taxRate`)}
                  options={TAX_RATE_OPTIONS}
                  rules={[{ required: true, message: t(`${P}.form.taxRateRequired`) }]}
                  colProps={financeColFifth}
                  fieldProps={{
                    onChange: (nextRate: number) => {
                      const prevRate = pullTaxRateRef.current;
                      const mode = (pullForm.getFieldValue('amount_input_mode')
                        || 'tax_inclusive') as InvoiceAmountInputMode;
                      const current = Number(pullForm.getFieldValue('invoice_amount')) || 0;
                      const next = Number(nextRate) || 0;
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
                <ProFormField
                  name="amount_input_mode"
                  label={t(`${P}.form.amountInputMode`)}
                  colProps={financeColFifth}
                  renderFormItem={(_, { value, onChange }) => (
                    <ThemedSegmented
                      className="form-field-segmented"
                      style={{ width: 'fit-content', maxWidth: '100%' }}
                      value={(value ?? 'tax_inclusive') as InvoiceAmountInputMode}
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
                        onChange?.(nextMode);
                      }}
                    />
                  )}
                />
                {pullReceiptLineSelectEnabled ? (
                  <FormModalGridBlock span={24}>
                    <div className={FINANCE_PULL_PREVIEW_DETAIL_BETWEEN_FORM_CLASS}>
                      <Typography.Paragraph strong className={FINANCE_PULL_PREVIEW_DETAIL_TITLE_CLASS}>
                        {t(`${P}.pull.detailTitle`)}
                      </Typography.Paragraph>
                      {(pullPreviewData.detail_lines?.length ?? 0) > 0 ? (
                        <div className={FINANCE_PULL_PREVIEW_DETAIL_TABLE_CLASS}>
                          <Table<PullReceiptFinanceDetailLine>
                            size="small"
                            dataSource={pullPreviewData.detail_lines as PullReceiptFinanceDetailLine[]}
                            rowKey={pullReceiptDetailLineRowKey}
                            pagination={false}
                            scroll={{ x: 2256, y: 260 }}
                            rowSelection={{
                              selectedRowKeys: pullReceiptSelectedIdsAsRowKeys(pullReceiptSelectedIds),
                              onChange: (keys) => {
                                const ids = keys.map((k) => Number(k)).filter((id) => id > 0);
                                const detailLines = (pullPreviewData.detail_lines
                                  ?? []) as PullReceiptFinanceDetailLine[];
                                const merged = mergePullReceiptLineSelectionState(
                                  ids,
                                  detailLines,
                                  pullReceiptLineAmounts,
                                  pullReceiptLineQuantities,
                                );
                                setPullReceiptSelectedIds(ids);
                                setPullReceiptLineAmounts(merged.amounts);
                                setPullReceiptLineQuantities(merged.quantities);
                                const header = String(pullForm.getFieldValue('invoice_number') ?? '').trim();
                                setPullReceiptLineInvoiceNumbers((prev) =>
                                  seedPullReceiptLineInvoiceNumbers(ids, header, prev),
                                );
                                const sum = sumPullReceiptLineAmounts(ids, merged.amounts);
                                if (sum > 0) {
                                  syncPullReceiptSumToInvoiceForm(sum);
                                }
                              },
                              getCheckboxProps: (row) => ({
                                disabled: Number(row.max_push_amount ?? 0) <= 0,
                              }),
                            }}
                            columns={purchaseDetailPullLineColumns}
                          />
                        </div>
                      ) : (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description={t(`${P}.pull.detailEmpty`)}
                        />
                      )}
                    </div>
                  </FormModalGridBlock>
                ) : null}
                <ProFormDigit
                  name="discount_amount"
                  label={t(`${P}.form.discountAmount`)}
                  tooltip={t(`${P}.form.discountAmountTip`)}
                  extra={pullDetailTotalInclHint || undefined}
                  colProps={financeColFifth}
                  fieldProps={{
                    precision: 2,
                    style: { width: '100%' },
                    min: Number.NEGATIVE_INFINITY,
                  }}
                />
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
                {pullPreviewKind === 'payable' && Math.abs(Number(pullDiscountWatch) || 0) > 0.0009 ? (
                  <ProFormSwitch
                    name="adjust_payable"
                    label={t(`${P}.form.adjustPayable`)}
                    tooltip={t(`${P}.form.adjustPayableTip`)}
                    colProps={financeColFifth}
                  />
                ) : null}
                <ProFormTextArea
                  name="notes"
                  label={t('common.remark')}
                  fieldProps={{ rows: 2 }}
                  colProps={financeColFull}
                />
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

    </>
  );
});

export const PurchaseDetailInvoicePullSuite = memo(PurchaseDetailInvoicePullSuiteInner);
