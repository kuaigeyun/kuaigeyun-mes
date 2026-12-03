/**
 * 销售明细开票取单套件：与列表 UniTable 隔离，点登记后才挂载。
 */
import React, { useRef, useState, useEffect, useMemo, useCallback, forwardRef, useImperativeHandle, memo } from 'react';
import { ActionType } from '@ant-design/pro-components';
import { App, Empty, Form, Input, Modal, Table, theme, Typography } from 'antd';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ProForm,
  ProFormDatePicker,
  ProFormDigit,
  ProFormField,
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
  FormModalGridBlock,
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
  buildPullQueryMaterialIdentityColumn,
  composePullRowDisabled,
  isPullRowBlockedByPartnerLock,
  resolvePullConfirmNumericIds,
  resolvePullQueryAnchorPartnerKey,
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
  type SalesInvoiceDeliveryDetailPullLine,
} from '../../../services/finance/sales-invoice';
import { salesInvoiceCapabilityReasonMessage } from '../../../utils/salesInvoiceCapabilityMessages';
import {
  convertInvoiceAmountBetweenModes,
  resolveInvoiceFormTaxRatePercent,
  moneyExceedsMax,
  recalcEnteredAmountOnTaxRateChange,
  resolveInvoiceAmountsForSubmit,
  type InvoiceAmountInputMode,
} from '../../../utils/invoiceAmountInput';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { getStatusDisplay } from '../../../constants/documentStatus';
import { formatDateTime, formatCurrencyAmount, formatAmount, formatQuantity } from '../../../../../utils/format';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import {
  buildPurchaseDetailItemsFromPullLines,
  initPullReceiptLineSelection,
  mergePullReceiptLineSelectionState,
  pullReceiptDetailLineRowKey,
  pullReceiptSelectedIdsAsRowKeys,
  resolvePullInvoiceHeaderInclForStatement,
  seedPartnerStatementPullLineAmounts,
  reconcilePullReceiptLinesForHeaderAmount,
  resolveDefaultInvoiceLineQty,
  sumPullReceiptLineAmounts,
  seedPullReceiptLineQuantitiesFromPullPreview,
  seedPullReceiptLineInvoiceNumbers,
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
import { buildSalesDetailInvoicePullLineColumns } from '../shared/salesDetailInvoicePullLineColumns';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import {
  PurchaseDepartmentFormField,
  resolvePurchaseDepartmentFromApplicant,
  resolvePurchaseDepartmentPayload,
  usePurchaseDepartmentOptions,
} from '../../purchase-management/shared/PurchaseDepartmentFormField';
import {
  fetchSalesInvoicePullPreview,
  resolveSalesInvoicePullPreviewCap,
  type SalesInvoicePullPreviewKind,
} from '../shared/salesInvoicePullPreviewKernel';

type PullPreviewKind = SalesInvoicePullPreviewKind;

const formatPullMoney = (value: number) => formatCurrencyAmount(value || 0);

const TAX_RATE_OPTIONS = [
  { label: '13%', value: 13 },
  { label: '9%', value: 9 },
  { label: '6%', value: 6 },
  { label: '1%', value: 1 },
  { label: '0%', value: 0 },
];

const P = 'app.kuaicaiwu.salesInvoice';
const PAGE = 'app.kuaicaiwu.salesDetailInvoice';

function resolveApiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { detail?: unknown } }; message?: string };
  return (
    formatApiErrorDetail(err?.response?.data?.detail)
    || err?.message
    || fallback
  );
}

export type SalesDetailInvoicePullHandle = {
  openFromSalesOrder: () => void;
  openFromSalesDelivery: () => void;
  openFromReceivable: () => void;
  openFromPartnerStatement: () => void;
};

export type SalesDetailInvoicePullSuiteProps = {
  listActionRef: React.RefObject<ActionType | undefined>;
};

const SalesDetailInvoicePullSuiteInner = forwardRef<SalesDetailInvoicePullHandle, SalesDetailInvoicePullSuiteProps>(
function SalesDetailInvoicePullSuite({ listActionRef }, ref) {
  const actionRef = listActionRef;
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const invoiceTypeOptions = useMemo(() => getChineseInvoiceTypeOptions(t), [t]);
  const [pullSubmitting, setPullSubmitting] = useState(false);
  const [pullPreviewOpen, setPullPreviewOpen] = useState(false);
  const [pullPreviewLoading, setPullPreviewLoading] = useState(false);
  const [pullPreviewData, setPullPreviewData] = useState<SalesInvoicePullPreview | null>(null);
  const [pullPreviewSourceId, setPullPreviewSourceId] = useState<number | null>(null);
  const [pullPreviewSourceIds, setPullPreviewSourceIds] = useState<number[]>([]);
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
  const pullBroughtAmountRef = useRef(0);
  const pullHeaderInvoiceNumberRef = useRef('');
  const pullPreselectedDeliveryItemIdsRef = useRef<number[] | null>(null);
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
  const [pullReceiptSelectedIds, setPullReceiptSelectedIds] = useState<number[]>([]);
  const [pullReceiptLineAmounts, setPullReceiptLineAmounts] = useState<Record<number, number>>({});
  const [pullReceiptLineQuantities, setPullReceiptLineQuantities] = useState<Record<number, number>>({});
  const [pullReceiptLineInvoiceNumbers, setPullReceiptLineInvoiceNumbers] = useState<Record<number, string>>({});
  const pullReceiptLineSelectEnabled = useMemo(
    () =>
      (
        pullPreviewKind === 'sales_delivery'
        || pullPreviewKind === 'receivable'
        || pullPreviewKind === 'sales_order'
      )
      && (pullPreviewData?.detail_lines?.length ?? 0) > 0,
    [pullPreviewKind, pullPreviewData],
  );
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
  const receiptPerms = useResourcePermissions('kuaicaiwu:receipt');
  const paymentMethodOptions = useMemo(() => getPaymentMethodOptions(t), [t]);
  const concurrentReceiptEnabled = Form.useWatch('concurrent_receipt_enabled', pullForm);
  const canConcurrentReceipt =
    pullPreviewKind === 'receivable' && receiptPerms.canCreate && Number(pullPreviewData?.remaining_settle_amount ?? 0) > 0;

  useEffect(() => {
    if (!pullPreviewOpen || bankAccountsLoadedRef.current) return;
    bankAccountsLoadedRef.current = true;
    bankAccountService
      .list({ limit: 200, is_active: true })
      .then((res) => setBankAccounts(res.data))
      .catch(() => setBankAccounts([]));
  }, [pullPreviewOpen]);

  const pullLineDrivesHeaderRef = useRef(false);

  const syncPullReceiptSumToInvoiceForm = useCallback(
    (sumIncl: number) => {
      if (sumIncl <= 0) return;
      pullLineDrivesHeaderRef.current = true;
      pullForm.setFieldValue('invoice_amount', sumIncl);
      pullBroughtAmountRef.current = sumIncl;
    },
    [pullForm],
  );

  const resetPullPreview = () => {
    setPullPreviewOpen(false);
    setPullPreviewSourceId(null);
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
    setPullPreviewSourceIds(sourceIds);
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
    (record: SalesInvoicePullCandidate | SalesInvoiceDeliveryDetailPullLine) =>
      record.capabilities?.pull_sales_invoice?.allowed === true,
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

  const pullFromSalesDeliveryQuery = useUniPullQuery<SalesInvoiceDeliveryDetailPullLine>({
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
          (api) => salesInvoiceService.listSalesDeliveryDetailInvoicePullLines(api),
          { serverPaginate: true },
        );
      } catch (e: unknown) {
        messageApi.error(resolveApiErrorMessage(e, t(`${P}.loadSourceFailed`)));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (keys, rows) => {
      const selectedItemIds = resolvePullConfirmNumericIds(keys, rows, 'id');
      if (!selectedItemIds.length) {
        showPullFlowNotice('warning', t(`${PAGE}.pull.selectAtLeastOneLine`));
        return;
      }
      const selectedIdSet = new Set(selectedItemIds);
      const selected = rows.filter((x) => selectedIdSet.has(Number(x.id)));
      const partnerKeys = new Set(
        selected.map((x) => resolvePullQueryPartnerKey(x)).filter(Boolean),
      );
      if (partnerKeys.size > 1) {
        showPullFlowNotice('warning', t(`${P}.pull.sameCustomerRequired`));
        return;
      }
      const deliveryIds = Array.from(
        new Set(
          selected
            .map((x) => Number(x.sales_delivery_id))
            .filter((id) => Number.isFinite(id) && id > 0),
        ),
      );
      if (!deliveryIds.length) {
        showPullFlowNotice('error', resolveApiErrorMessage(null, t(`${P}.loadSourceFailed`)));
        return;
      }
      pullPreselectedDeliveryItemIdsRef.current = selectedItemIds;
      await openPullPreview('sales_delivery', deliveryIds, {
        closeSourceModal: () => pullFromSalesDeliveryCloseRef.current?.(),
        reopenSourceModal: () => pullFromSalesDeliveryOpenRef.current?.(),
      });
    },
    onConfirmFailed: pullConfirmFailed,
  });
  pullFromSalesDeliveryCloseRef.current = pullFromSalesDeliveryQuery.closeModal;
  pullFromSalesDeliveryOpenRef.current = pullFromSalesDeliveryQuery.openModal;

  const deliveryPullRowDisabled = useCallback(
    (record: SalesInvoiceDeliveryDetailPullLine) =>
      composePullRowDisabled(record, {
        baseDisabled: basePullSalesInvoiceRowDisabled,
        selectedRows: pullFromSalesDeliveryQuery.selectedRows,
      }),
    [basePullSalesInvoiceRowDisabled, pullFromSalesDeliveryQuery.selectedRows],
  );

  const warnDeliveryPullDisabledRow = useCallback(
    (record: SalesInvoiceDeliveryDetailPullLine) => {
      const anchor = resolvePullQueryAnchorPartnerKey(pullFromSalesDeliveryQuery.selectedRows);
      if (
        !basePullSalesInvoiceRowDisabled(record)
        && anchor
        && isPullRowBlockedByPartnerLock(record, anchor)
      ) {
        messageApi.warning(t(`${P}.pull.sameCustomerRequired`));
        return;
      }
      messageApi.warning(
        salesInvoiceCapabilityReasonMessage(
          record.capabilities?.pull_sales_invoice?.reason,
          t,
        ) || t(`${P}.pullPreviewBlocked`),
      );
    },
    [
      basePullSalesInvoiceRowDisabled,
      messageApi,
      pullFromSalesDeliveryQuery.selectedRows,
      t,
    ],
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
      const selected = rows.filter((x) => selectedIdSet.has(Number(x.id)));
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
        await openPullPreview('sales_delivery', deliveryIds, {
          closeSourceModal: () => pullFromPartnerStatementCloseRef.current?.(),
          reopenSourceModal: () => pullFromPartnerStatementOpenRef.current?.(),
          partnerStatementIds: sourceIds,
          partnerStatementCodes: selected.map((row) =>
            String(row.statement_code || row.doc_code || '').trim(),
          ).filter(Boolean),
        });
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
      await openPullPreview('receivable', receivableIds, {
        closeSourceModal: () => pullFromPartnerStatementCloseRef.current?.(),
        reopenSourceModal: () => pullFromPartnerStatementOpenRef.current?.(),
        partnerStatementIds: sourceIds,
        partnerStatementCodes: selected.map((row) =>
          String(row.statement_code || row.doc_code || '').trim(),
        ).filter(Boolean),
      });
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
    let detailItems: Record<string, unknown>[] | undefined;
    if (pullReceiptLineSelectEnabled) {
      if (pullReceiptSelectedIds.length === 0) {
        messageApi.warning(t(`${P}.pull.selectAtLeastOneLine`));
        return false;
      }
      const detailLines = (pullPreviewData.detail_lines ?? []) as PullReceiptFinanceDetailLine[];
      const reconciled = reconcilePullReceiptLinesForHeaderAmount(
        pullReceiptSelectedIds,
        detailLines,
        estimatedTotal,
        pullReceiptLineAmounts,
      );
      if (reconciled.selectedItemIds.length === 0) {
        messageApi.warning(t(`${P}.pull.selectAtLeastOneLine`));
        return false;
      }
      if (Math.abs(reconciled.lineSum - estimatedTotal) > 0.009) {
        messageApi.warning(t(`${P}.pull.lineAmountMismatch`));
        return false;
      }
      if (!pullPartnerStatementIdsRef.current.length) {
        const detailById = new Map(detailLines.map((row) => [row.purchase_receipt_item_id, row]));
        for (const id of reconciled.selectedItemIds) {
          const cap = Number(detailById.get(id)?.max_push_amount ?? 0);
          const amt = Number(reconciled.amounts[id] ?? 0);
          if (amt <= 0 || amt > cap + 0.009) {
            messageApi.warning(t(`${P}.pull.lineExceedMax`));
            return false;
          }
        }
      }
      const fallbackDocId = pullPreviewSourceId ?? pullPreviewSourceIds[0];
      const qtyMap = seedPullReceiptLineQuantitiesFromPullPreview(
        reconciled.selectedItemIds,
        detailLines,
      );
      const detailByIdForQty = new Map(detailLines.map((row) => [row.purchase_receipt_item_id, row]));
      for (const id of reconciled.selectedItemIds) {
        const line = detailByIdForQty.get(id);
        const explicitQty = pullReceiptLineQuantities[id];
        if (explicitQty != null && Number(explicitQty) > 0) {
          qtyMap[id] = Number(explicitQty);
        }
        const maxQty = Number(line?.max_push_quantity ?? 0);
        const qty = Number(qtyMap[id] ?? 0);
        if (!(qty > 0)) {
          messageApi.warning(t(`${PAGE}.pull.lineQtyRequired`));
          return false;
        }
        if (maxQty > 0 && qty > maxQty + 0.00009) {
          messageApi.warning(t(`${PAGE}.pull.lineQtyExceedMax`));
          return false;
        }
      }
      const headerInvoiceNumber = String(values.invoice_number ?? '').trim();
      for (const id of reconciled.selectedItemIds) {
        const lineNum = String(pullReceiptLineInvoiceNumbers[id] ?? headerInvoiceNumber).trim();
        if (!lineNum) {
          messageApi.warning(t(`${PAGE}.pull.lineInvoiceNumberRequired`));
          return false;
        }
      }
      const fallbackType =
        pullPreviewKind === 'receivable'
          ? 'receivable'
          : pullPreviewKind === 'sales_order'
            ? 'sales_order'
            : 'sales_delivery';
      detailItems = buildPurchaseDetailItemsFromPullLines(
        reconciled.selectedItemIds,
        reconciled.amounts,
        detailLines,
        taxRate,
        fallbackType,
        Number(fallbackDocId || 0),
        qtyMap,
        pullReceiptLineInvoiceNumbers,
        headerInvoiceNumber,
      ) as Record<string, unknown>[];
      if (!detailItems.length) {
        messageApi.warning(t(`${P}.pull.selectAtLeastOneLine`));
        return false;
      }
    }
    if (
      pullPreviewKind
      && (pullPreviewKind === 'sales_delivery'
        || pullPreviewKind === 'receivable'
        || pullPreviewKind === 'sales_order')
      && !(detailItems?.length)
    ) {
      messageApi.warning(t(`${P}.detailPullRequiresDetailLines`));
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
          settlement_mode: 'detail',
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
          detail_items: detailItems,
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

  const pullDeliveryDetailPullColumns = useMemo(
    () => [
      {
        title: t(`${P}.pull.col.deliveryDate`),
        dataIndex: 'source_date',
        width: 108,
        render: (v: string) => (v ? formatDateTime(v, 'YYYY-MM-DD') : '—'),
      },
      {
        title: t(`${P}.pull.col.deliveryCode`),
        dataIndex: 'delivery_code',
        width: 156,
        ellipsis: true,
      },
      {
        title: t('app.kuaicaiwu.common.customer'),
        dataIndex: 'customer_name',
        width: 140,
        ellipsis: true,
      },
      buildPullQueryMaterialIdentityColumn<SalesInvoiceDeliveryDetailPullLine>(t, {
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
        render: (v: unknown, row: SalesInvoiceDeliveryDetailPullLine) => {
          const qty = Number(v ?? row.max_push_quantity ?? 0);
          return qty > 0 ? formatQuantity(qty) : '—';
        },
      },
      {
        title: t(`${P}.pull.col.invoiceableAmount`),
        dataIndex: 'invoiceable_amount',
        width: 108,
        align: 'right' as const,
        render: (_: unknown, row: SalesInvoiceDeliveryDetailPullLine) =>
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
    const taxRate = 13;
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

  useEffect(() => {
    const state = (location.state ?? null) as {
      pullReceivableId?: number;
      openSalesInvoicePullFromPartnerStatement?: boolean;
    } | null;
    if (state?.openSalesInvoicePullFromPartnerStatement) {
      pullFromPartnerStatementQuery.openModal();
      navigate(location.pathname, { replace: true, state: null });
      return;
    }
    const pullReceivableId = state?.pullReceivableId;
    if (!pullReceivableId) return;
    void openPullPreview('receivable', pullReceivableId);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    if (!pullPreviewOpen || pullPreviewLoading || !pullFormInitialValues) return;
    pullAmountModeRef.current = 'tax_inclusive';
    pullTaxRateRef.current = resolveInvoiceFormTaxRatePercent(pullFormInitialValues.tax_rate);
    pullForm.setFieldsValue(pullFormInitialValues);
  }, [pullPreviewOpen, pullPreviewLoading, pullFormInitialValues, pullForm]);

  useEffect(() => {
    if (!pullPreviewOpen || !pullPreviewData) return;
    if (
      pullPreviewKind !== 'sales_delivery'
      && pullPreviewKind !== 'receivable'
      && pullPreviewKind !== 'sales_order'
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
    const preselectedIds = pullPreselectedDeliveryItemIdsRef.current;
    let selectedItemIds: number[];
    let amounts: Record<number, number>;
    let quantities: Record<number, number>;
    if (preselectedIds?.length) {
      pullPreselectedDeliveryItemIdsRef.current = null;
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
    const headerCap = resolveSalesInvoicePullPreviewCap(pullPreviewData);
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
    if (!fromStatement && headerCap > 0 && headerCap > sum + 0.009) {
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
    setPullReceiptSelectedIds(effectiveIds);
    setPullReceiptLineAmounts(effectiveAmounts);
    setPullReceiptLineQuantities((prev) =>
      preselectedIds?.length
        ? quantities
        : seedPullReceiptLineQuantitiesFromPullPreview(effectiveIds, lines, prev),
    );
    const headerIncl = resolvePullInvoiceHeaderInclForStatement(sum, headerCap, fromStatement);
    syncPullReceiptSumToInvoiceForm(headerIncl > 0 ? headerIncl : headerCap);
  }, [pullPreviewOpen, pullPreviewKind, pullPreviewData, syncPullReceiptSumToInvoiceForm]);

  const pullAmountInputMode = Form.useWatch('amount_input_mode', pullForm) as InvoiceAmountInputMode | undefined;
  const pullTaxRateWatch = Form.useWatch('tax_rate', pullForm);
  const pullInvoiceAmountWatch = Form.useWatch('invoice_amount', pullForm);
  const pullInvoiceNumberWatch = Form.useWatch('invoice_number', pullForm);

  useEffect(() => {
    if (!pullPreviewOpen || pullReceiptSelectedIds.length === 0) return;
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
  }, [pullPreviewOpen, pullReceiptSelectedIds, pullInvoiceNumberWatch]);

  const salesDetailPullLineColumns = useMemo(
    () =>
      buildSalesDetailInvoicePullLineColumns({
        t,
        pullReceiptSelectedIds,
        pullReceiptLineAmounts,
        setPullReceiptLineAmounts,
        pullReceiptLineQuantities,
        setPullReceiptLineQuantities,
        pullReceiptLineInvoiceNumbers,
        setPullReceiptLineInvoiceNumbers,
        headerInvoiceNumber: String(pullInvoiceNumberWatch ?? '').trim(),
        syncPullReceiptSumToInvoiceForm,
        formatMoney: formatPullMoney,
        formatPercent: (rate) =>
          rate != null && Number.isFinite(Number(rate)) ? `${Number(rate)}%` : '-',
        formatQty: (qty) => (qty != null && Number(qty) > 0 ? formatQuantity(qty) : '-'),
      }),
    [
      t,
      pullReceiptSelectedIds,
      pullReceiptLineAmounts,
      pullReceiptLineQuantities,
      pullReceiptLineInvoiceNumbers,
      pullInvoiceNumberWatch,
      syncPullReceiptSumToInvoiceForm,
    ],
  );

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
    const detailLines = (pullPreviewData.detail_lines ?? []) as PullReceiptFinanceDetailLine[];
    const currentSum = sumPullReceiptLineAmounts(pullReceiptSelectedIds, pullReceiptLineAmounts);
    if (Math.abs(currentSum - totalIncl) <= 0.009) return;
    if (currentSum > totalIncl + 0.009) {
      return;
    }
    const reconciled = reconcilePullReceiptLinesForHeaderAmount(
      pullReceiptSelectedIds,
      detailLines,
      totalIncl,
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
    pullPreviewMaxPush,
  ]);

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
      <UniPullQueryModal<SalesInvoiceDeliveryDetailPullLine>
        open={pullFromSalesDeliveryQuery.open}
        title={pullFromSalesDeliveryAction.label}
        onCancel={pullFromSalesDeliveryQuery.closeModal}
        onOk={pullFromSalesDeliveryQuery.handleConfirm}
        zIndex={pullQueryModalZIndex}
        rowKey="id"
        columns={pullDeliveryDetailPullColumns}
        dataSource={pullFromSalesDeliveryQuery.dataSource}
        loading={pullFromSalesDeliveryQuery.loading}
        confirmLoading={pullFromSalesDeliveryQuery.confirmLoading}
        selectionType={pullFromSalesDeliveryQuery.selectionType}
        selectedRowKeys={pullFromSalesDeliveryQuery.selectedRowKeys}
        selectedRows={pullFromSalesDeliveryQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesDeliveryQuery.handleSelectedRowKeysChange}
        isRowDisabled={deliveryPullRowDisabled}
        onDisabledRowClick={warnDeliveryPullDisabledRow}
        searchDraft={pullFromSalesDeliveryQuery.searchDraft}
        onSearchDraftChange={pullFromSalesDeliveryQuery.setSearchDraft}
        onSearchApply={pullFromSalesDeliveryQuery.handleSearchApply}
        onSearchClear={pullFromSalesDeliveryQuery.handleSearchClear}
        appliedKeyword={pullFromSalesDeliveryQuery.appliedKeyword}
        searchPlaceholder={t(`${PAGE}.pull.searchPlaceholderLines`)}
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
                key={`pull-sales-invoice-${pullPreviewKind}-${pullPreviewSourceId}`}
                className={FINANCE_PULL_PREVIEW_FORM_CLASS}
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
                            scroll={{ x: 2208, y: 260 }}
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
                            columns={salesDetailPullLineColumns}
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
          </div>
        ) : null}
      </Modal>
    </>
  );
});

export const SalesDetailInvoicePullSuite = memo(SalesDetailInvoicePullSuiteInner);
