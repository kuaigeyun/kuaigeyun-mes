/**
 * 往来对账列表页
 */
import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { rowActionKind } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { ActionType, ProColumns } from '@ant-design/pro-components';
import {
  App,
  Alert,
  Button,
  Modal,
  Typography,
  Space,
  Table,
  DatePicker,
  Divider,
  Input,
} from 'antd';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Dayjs } from 'dayjs';
import { UniTable } from '../../../../../components/uni-table';
import './partner-statement-scroll.less';
import {
  UniBatchMenuButton,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import {
  DetailDrawerSection,
  MultiTabListPageTemplate,
} from '../../../../../components/layout-templates';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import {
  partnerStatementService,
  PartnerStatement,
  PartnerStatementPreview,
  type PartnerStatementAmountBasis,
} from '../../../services/finance/partnerStatement';
import {
  priceSettlementService,
  type ProvisionalSummary,
} from '../../../services/finance/priceSettlement';
import { buildPartnerStatementStatusEnum } from '../../../utils/financeSharedOptions';
import {
  buildLineAmountPayload,
  filterLinesBySelectedKeys,
  isPartnerStatementMaterialTableLine,
  partnerStatementDocumentRowKey,
  previewLineKey,
  recalcPartnerStatementLines,
} from '../../../utils/partnerStatementAmountUtils';
import {
  makeFinanceCustomerSelectRequest,
  makeFinanceSupplierSelectRequest,
} from '../shared/financePartnerReferenceSearch';
import { formatDateTime, formatCurrencyAmount, formatBusinessDateOnly } from '../../../../../utils/format';
import { renderFinanceHierarchyDocType } from '../../../utils/partnerStatementLineDisplay';
import type { PartnerStatementLine } from '../../../services/finance/partnerStatement';
import { matchPinyinInitials } from '../../../../../utils/pinyin';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import {
  FINANCE_DOC_PINNED_STATUS_FIELD,
  financeDocCreatedUpdatedColumns,
  partnerStatementSearchColumns,
  resolvePartnerStatementListParams,
} from '../../../utils/financeListCore';
import type { PartnerStatementListParams } from '../../../services/finance/partnerStatement';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { buildReportHelpViewConfig } from '../../../../../components/page-help-wiki';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import {
  createListAuditPhaseColumn,
  insertAuditPhaseColumnBeforeLifecycle,
} from '../../sales-management/shared/listAuditPhaseColumn';
import { PartnerStatementPeriodQuickSelect } from './PartnerStatementPeriodQuickSelect';
import { defaultPartnerStatementPeriodRange } from '../../../utils/partnerStatementPeriodQuick';
import { getKuaicaiwuDocumentAction } from '../../../constants/financeDocumentActionRegistry';
import {
  buildUniPushMenuItem,
  buildUniPushMenuItems,
  buildUniPushToolbarDisabledReason,
  UniPushToolbarButton,
} from '../../../../../components/uni-push';
import type { TFunction } from 'i18next';
const money = (v: number | string | undefined) =>
  formatCurrencyAmount(v ?? 0);

const PS = 'app.kuaicaiwu.partnerStatement';
const PARTNER_STATEMENT_RESOURCE = 'kuaicaiwu:partner-statement';
const PARTNER_STATEMENT_ENTITY = 'partner_statement';

const PARTNER_STATEMENT_INVOICE_PUSH_STATUSES = new Set(['Confirmed', 'Sent', 'LedgerPosted']);
const PARTNER_STATEMENT_INVOICE_PUSH_REVIEWS = new Set(['已审核', 'approved', 'APPROVED']);

function resolvePartnerStatementInvoicePushDisabledReason(
  row: PartnerStatement | undefined,
  canCreate: boolean,
  targetLabel: string,
  t: TFunction,
): string | undefined {
  if (!canCreate) {
    return t('app.kuaicaiwu.financePush.noCreatePermission', { target: targetLabel });
  }
  if (!row) return undefined;
  const status = String(row.status || '').trim();
  if (!PARTNER_STATEMENT_INVOICE_PUSH_STATUSES.has(status)) {
    return t('app.kuaicaiwu.partnerStatement.detail.pushNeedConfirmed');
  }
  const review = String(row.review_status || '').trim();
  if (!PARTNER_STATEMENT_INVOICE_PUSH_REVIEWS.has(review)) {
    return t('app.kuaicaiwu.partnerStatement.detail.pushNeedReviewApproved');
  }
  return undefined;
}

const PartnerStatementsPage: React.FC = () => {
  const customerActionRef = useRef<ActionType>();
  const supplierActionRef = useRef<ActionType>();
  const customerLastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const supplierLastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const customerTableRowsRef = useRef<PartnerStatement[]>([]);
  const supplierTableRowsRef = useRef<PartnerStatement[]>([]);
  const [activeTab, setActiveTab] = useState<'Customer' | 'Supplier' | 'Outsource'>('Customer');
  const [customerSelectedRowKeys, setCustomerSelectedRowKeys] = useState<React.Key[]>([]);
  const [supplierSelectedRowKeys, setSupplierSelectedRowKeys] = useState<React.Key[]>([]);
  const [customerTableRows, setCustomerTableRows] = useState<PartnerStatement[]>([]);
  const [supplierTableRows, setSupplierTableRows] = useState<PartnerStatement[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createPartnerContext, setCreatePartnerContext] = useState<PartnerStatementPreview | null>(null);
  const [createPartnerContextLoading, setCreatePartnerContextLoading] = useState(false);
  const [provisionalSummary, setProvisionalSummary] = useState<ProvisionalSummary | null>(null);
  const [partnerId, setPartnerId] = useState<number | null>(null);
  const [createPartnerRowKeys, setCreatePartnerRowKeys] = useState<React.Key[]>([]);
  const [createPendingDocRowKeys, setCreatePendingDocRowKeys] = useState<React.Key[]>([]);
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs]>(() => defaultPartnerStatementPeriodRange());
  /** 新建时固定默认；立账方式与金额口径在详情中单据内调整 */
  const createAmountBasis: PartnerStatementAmountBasis = 'tax_inclusive';
  const createLedgerMode = 'by_invoice' as const;
  const [eligiblePartnerRows, setEligiblePartnerRows] = useState<
    Array<{
      partner_id: number;
      partner_name: string;
      partner_code: string;
      pending_line_count: number;
      reconciled_line_count: number;
      pending_statement_amount: number;
      reconciled_statement_amount: number;
      period_statement_count?: number;
      existing_period_statement_code?: string | null;
    }>
  >([]);
  const [eligiblePartnersLoading, setEligiblePartnersLoading] = useState(false);
  const [eligiblePartnerKeyword, setEligiblePartnerKeyword] = useState('');
  const { message: messageApi } = App.useApp();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const statementPerms = useResourcePermissions(PARTNER_STATEMENT_RESOURCE);
  const purchaseInvoicePerms = useResourcePermissions('kuaicaiwu:purchase-invoice');
  const salesInvoicePerms = useResourcePermissions('kuaicaiwu:sales-invoice');
  const pullPurchaseInvoiceFromStatementAction = useMemo(
    () => getKuaicaiwuDocumentAction('purchase_invoice.pull_from_partner_statement'),
    [],
  );
  const pullSalesInvoiceFromStatementAction = useMemo(
    () => getKuaicaiwuDocumentAction('sales_invoice.pull_from_partner_statement'),
    [],
  );
  const partnerStatementAuditEnabled = useAuditRequired(PARTNER_STATEMENT_ENTITY, false);
  const partnerStatementAuditColumn = useMemo(
    () =>
      createListAuditPhaseColumn<PartnerStatement>({
        t,
        auditEnabled: partnerStatementAuditEnabled,
      }),
    [t, partnerStatementAuditEnabled],
  );
  const {
    runAction: runPartnerStatementAuditBatch,
    auditModal: partnerStatementAuditModal,
  } = useAuditBatchRunner<PartnerStatement>({
    permGates: statementPerms,
    handlers: {
      approve: (id) => partnerStatementService.approveStatement(id),
      revoke: (id) => partnerStatementService.revokeStatement(id),
      withdraw: (id) => partnerStatementService.withdrawStatement(id),
    },
    onBatchComplete: () => {
      setCustomerSelectedRowKeys([]);
      setSupplierSelectedRowKeys([]);
      customerActionRef.current?.reload();
      supplierActionRef.current?.reload();
    },
    auditEntity: {
      entityType: PARTNER_STATEMENT_ENTITY,
      entityName: t(`${PS}.entityName`),
    },
  });
  const customerSelectedRecordsForBatch = useMemo(
    () => customerTableRows.filter((row) => row.id != null && customerSelectedRowKeys.includes(row.id)),
    [customerTableRows, customerSelectedRowKeys],
  );
  const supplierSelectedRecordsForBatch = useMemo(
    () => supplierTableRows.filter((row) => row.id != null && supplierSelectedRowKeys.includes(row.id)),
    [supplierTableRows, supplierSelectedRowKeys],
  );
  const customerSelectedForPush = useMemo(() => {
    if (customerSelectedRowKeys.length !== 1) return undefined;
    return customerTableRows.find((row) => row.id === customerSelectedRowKeys[0]);
  }, [customerSelectedRowKeys, customerTableRows]);
  const supplierSelectedForPush = useMemo(() => {
    if (supplierSelectedRowKeys.length !== 1) return undefined;
    return supplierTableRows.find((row) => row.id === supplierSelectedRowKeys[0]);
  }, [supplierSelectedRowKeys, supplierTableRows]);

  const customerPushSalesInvoiceMenuItems = useMemo(
    () =>
      buildUniPushMenuItems([
        buildUniPushMenuItem({
          key: 'push-sales-invoice',
          label: t('app.kuaicaiwu.financePush.pushSalesInvoice'),
          targetDocumentType: 'sales_invoice',
          disabledReason: resolvePartnerStatementInvoicePushDisabledReason(
            customerSelectedForPush,
            salesInvoicePerms.canCreate === true,
            pullSalesInvoiceFromStatementAction.targetLabel,
            t,
          ),
          onClick: () => {
            const row = customerSelectedForPush;
            if (!row?.id) return;
            navigate('/apps/kuaicaiwu/finance-management/sales-invoices', {
              state: { pushPartnerStatementId: row.id },
            });
          },
        }),
      ]),
    [
      customerSelectedForPush,
      navigate,
      pullSalesInvoiceFromStatementAction.targetLabel,
      salesInvoicePerms.canCreate,
      t,
    ],
  );
  const customerPushToolbarDisabledReason = buildUniPushToolbarDisabledReason(t, {
    selectedCount: customerSelectedRowKeys.length,
    hasSelectedRecord: Boolean(customerSelectedForPush),
  });
  const supplierPushPurchaseInvoiceMenuItems = useMemo(
    () =>
      buildUniPushMenuItems([
        buildUniPushMenuItem({
          key: 'push-purchase-invoice',
          label: t('app.kuaicaiwu.financePush.pushPurchaseInvoice'),
          targetDocumentType: 'purchase_invoice',
          disabledReason: resolvePartnerStatementInvoicePushDisabledReason(
            supplierSelectedForPush,
            purchaseInvoicePerms.canCreate === true,
            pullPurchaseInvoiceFromStatementAction.targetLabel,
            t,
          ),
          onClick: () => {
            const row = supplierSelectedForPush;
            if (!row?.id) return;
            navigate('/apps/kuaicaiwu/finance-management/purchase-invoices', {
              state: { pushPartnerStatementId: row.id },
            });
          },
        }),
      ]),
    [
      navigate,
      purchaseInvoicePerms.canCreate,
      pullPurchaseInvoiceFromStatementAction.targetLabel,
      supplierSelectedForPush,
      t,
    ],
  );
  const supplierPushToolbarDisabledReason = buildUniPushToolbarDisabledReason(t, {
    selectedCount: supplierSelectedRowKeys.length,
    hasSelectedRecord: Boolean(supplierSelectedForPush),
  });

  const buildPartnerStatementToolbarAuditMenus = useCallback(
    (
      selectedRecords: PartnerStatement[],
      onSuccess: () => void,
    ): { submitItems: UniBatchMenuItem[]; auditItems: UniBatchMenuItem[] } => {
      const reviewOf = (row: PartnerStatement) => String(row.review_status || '').trim();
      const allowed = (row: PartnerStatement, key: string) =>
        pickCapability(row, key)?.allowed === true;
      const run = (
        records: PartnerStatement[],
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
          onSuccess,
          message: messageApi,
          t,
        });
      const committedRows = selectedRecords.filter((row) => {
        const st = String(row.status || '').trim();
        const review = reviewOf(row);
        if (allowed(row, 'withdraw_submit') && st === 'Confirmed' && (review === '草稿' || review === 'draft' || !review)) {
          return true;
        }
        return review === 'SUBMITTED' && st === 'Draft' && allowed(row, 'withdraw_submit');
      });
      const pendingRows = selectedRecords.filter((row) => {
        const review = reviewOf(row);
        return (
          review !== 'SUBMITTED' &&
          isPendingReviewStatus(review) &&
          allowed(row, 'withdraw_submit')
        );
      });
      const reviewRows = selectedRecords.filter((row) => allowed(row, 'submit_review'));
      const approveRows = selectedRecords.filter(
        (row) =>
          reviewOf(row) !== 'SUBMITTED' &&
          isPendingReviewStatus(reviewOf(row)) &&
          allowed(row, 'approve'),
      );
      const revokeRows = selectedRecords.filter((row) => allowed(row, 'revoke_approval'));
      const canSubmit = statementPerms.canAction?.('submit') ?? false;
      const canApprove = statementPerms.canAction?.('approve') ?? false;
      const canRevoke = statementPerms.canAction?.('revoke') ?? false;
      const hasSelection = selectedRecords.length > 0;
      const submitItems: UniBatchMenuItem[] = [
        {
          key: 'submit-review',
          label: t(`${PS}.toolbar.submitReview`),
          disabled: hasSelection && !(canSubmit && reviewRows.length > 0),
          onClick: () =>
            run(
              reviewRows,
              'submit_review',
              canSubmit,
              (id) => partnerStatementService.submitStatementForReview(id),
              t(`${PS}.toolbar.submitReviewNotAllowed`),
            ),
        },
        {
          key: 'withdraw-submit',
          label: t(`${PS}.toolbar.withdrawSubmit`),
          disabled: hasSelection && committedRows.length === 0,
          onClick: () =>
            run(committedRows, 'withdraw_submit', canSubmit, (id) =>
              partnerStatementService.withdrawStatement(id),
            ),
        },
      ];
      const auditItems: UniBatchMenuItem[] = [
        {
          key: 'approve',
          label: t('components.uniAction.audit'),
          disabled: hasSelection && !(canApprove && approveRows.length > 0),
          onClick: () =>
            void runPartnerStatementAuditBatch(
              'approve',
              approveRows.map((row) => Number(row.id)),
              approveRows,
              partnerStatementAuditEnabled,
            ),
        },
        {
          key: 'withdraw-review',
          label: t(`${PS}.toolbar.withdrawReview`),
          disabled: hasSelection && pendingRows.length === 0,
          onClick: () =>
            run(pendingRows, 'withdraw_submit', canSubmit, (id) =>
              partnerStatementService.withdrawStatement(id),
            ),
        },
        {
          key: 'revoke',
          label: t(`${PS}.toolbar.revoke`),
          disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
          onClick: () =>
            run(revokeRows, 'revoke_approval', canRevoke, (id) =>
              partnerStatementService.revokeStatement(id),
            ),
        },
      ];
      return { submitItems, auditItems };
    },
    [messageApi, statementPerms, t, runPartnerStatementAuditBatch, partnerStatementAuditEnabled],
  );

  const customerToolbarAuditMenus = useMemo(
    () =>
      buildPartnerStatementToolbarAuditMenus(customerSelectedRecordsForBatch, () => {
        setCustomerSelectedRowKeys([]);
        customerActionRef.current?.reload();
      }),
    [buildPartnerStatementToolbarAuditMenus, customerSelectedRecordsForBatch],
  );
  const supplierToolbarAuditMenus = useMemo(
    () =>
      buildPartnerStatementToolbarAuditMenus(supplierSelectedRecordsForBatch, () => {
        setSupplierSelectedRowKeys([]);
        supplierActionRef.current?.reload();
      }),
    [buildPartnerStatementToolbarAuditMenus, supplierSelectedRecordsForBatch],
  );

  const customerToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...customerToolbarAuditMenus.submitItems,
      { key: 'customer-partner-statement-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...customerToolbarAuditMenus.auditItems,
    ],
    [customerToolbarAuditMenus.auditItems, customerToolbarAuditMenus.submitItems],
  );

  const supplierToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...supplierToolbarAuditMenus.submitItems,
      { key: 'supplier-partner-statement-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...supplierToolbarAuditMenus.auditItems,
    ],
    [supplierToolbarAuditMenus.auditItems, supplierToolbarAuditMenus.submitItems],
  );

  const partnerType = activeTab;

  const clearCreatePartnerSelection = useCallback(() => {
    setCreatePartnerContext(null);
    setCreatePartnerRowKeys([]);
    setCreatePendingDocRowKeys([]);
    setPartnerId(null);
    setProvisionalSummary(null);
  }, []);

  const loadCreatePartnerContext = useCallback(
    async (targetPartnerId: number) => {
      const [start, end] = dateRange;
      if (!start?.isValid() || !end?.isValid()) return;
      setCreatePartnerContextLoading(true);
      try {
        const data = await partnerStatementService.preview({
          partner_id: targetPartnerId,
          partner_type: partnerType,
          start_date: start.format('YYYY-MM-DD'),
          end_date: end.format('YYYY-MM-DD'),
          amount_basis: createAmountBasis,
        });
        setCreatePartnerContext(data);
        try {
          const summary = await priceSettlementService.getProvisionalSummary({
            period: start.format('YYYY-MM'),
            side: partnerType === 'Customer' ? 'sales' : 'purchase',
            partner_id: targetPartnerId,
          });
          setProvisionalSummary(summary);
        } catch {
          setProvisionalSummary(null);
        }
      } catch (e: unknown) {
        setCreatePartnerContext(null);
        setProvisionalSummary(null);
        messageApi.error((e as { message?: string })?.message || t(`${PS}.previewFailed`));
      } finally {
        setCreatePartnerContextLoading(false);
      }
    },
    [dateRange, messageApi, partnerType, t],
  );

  useEffect(() => {
    if (!createOpen) return;
    const [start, end] = dateRange;
    if (!start?.isValid() || !end?.isValid() || end.isBefore(start, 'day')) {
      setEligiblePartnerRows([]);
      clearCreatePartnerSelection();
      return;
    }
    let cancelled = false;
    const load = async () => {
      setEligiblePartnersLoading(true);
      try {
        const res = await partnerStatementService.listPreviewEligiblePartners({
          partner_type: partnerType,
          start_date: start.format('YYYY-MM-DD'),
          end_date: end.format('YYYY-MM-DD'),
          amount_basis: createAmountBasis,
        });
        if (cancelled) return;
        const rows = (res.items || []).map((row) => ({
          partner_id: row.partner_id,
          partner_name: String(row.partner_name || '').trim(),
          partner_code: String(row.partner_code || '').trim(),
          pending_line_count: Number(row.pending_line_count) || 0,
          reconciled_line_count: Number(row.reconciled_line_count) || 0,
          pending_statement_amount: Number(row.pending_statement_amount) || 0,
          reconciled_statement_amount: Number(row.reconciled_statement_amount) || 0,
          period_statement_count: Number(row.period_statement_count) || 0,
          existing_period_statement_code: row.existing_period_statement_code ?? null,
        }));
        if (cancelled) return;
        setEligiblePartnerRows(rows);
        setPartnerId((current) => {
          if (current == null) return null;
          return rows.some((r) => r.partner_id === current) ? current : null;
        });
        setCreatePartnerRowKeys((keys) => {
          const id = keys[0];
          if (id == null) return [];
          return rows.some((r) => r.partner_id === Number(id)) ? keys : [];
        });
      } catch {
        if (!cancelled) setEligiblePartnerRows([]);
      } finally {
        if (!cancelled) setEligiblePartnersLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [createOpen, dateRange, partnerType]);

  useEffect(() => {
    if (!createOpen || partnerId == null) return;
    void loadCreatePartnerContext(partnerId);
  }, [createOpen, loadCreatePartnerContext, partnerId]);

  const periodRange = useMemo(() => {
    const [start, end] = dateRange;
    return { start, end, label: start.format('YYYY-MM') };
  }, [dateRange]);

  const filteredEligiblePartnerRows = useMemo(() => {
    const kw = eligiblePartnerKeyword.trim();
    if (!kw) return eligiblePartnerRows;
    const lower = kw.toLowerCase();
    const upper = kw.toUpperCase();
    return eligiblePartnerRows.filter((row) => {
      const code = row.partner_code.toLowerCase();
      const name = row.partner_name.toLowerCase();
      if (code.includes(lower) || name.includes(lower)) return true;
      return matchPinyinInitials(row.partner_name, upper) || matchPinyinInitials(row.partner_code, upper);
    });
  }, [eligiblePartnerRows, eligiblePartnerKeyword]);

  const createPendingDocumentRows = useMemo(() => {
    const openLines = (createPartnerContext?.lines ?? []).map((ln) => ({
      ...ln,
      rowKey: previewLineKey(ln),
    }));
    const excluded = (createPartnerContext?.excluded_document_lines ?? []).map((ln) => ({
      ...ln,
      rowKey: partnerStatementDocumentRowKey(ln),
      selection_excluded: true,
    }));
    const merged = [...openLines, ...excluded];
    if (!merged.length) return [];
    return merged;
  }, [createPartnerContext]);

  useEffect(() => {
    if (!createPartnerContext || !createPendingDocumentRows.length) {
      setCreatePendingDocRowKeys([]);
      return;
    }
    setCreatePendingDocRowKeys(
      createPendingDocumentRows
        .filter((row) => !row.selection_excluded)
        .map((row) => row.rowKey),
    );
  }, [createPartnerContext, createPendingDocumentRows]);

  const createPendingDocRowSelection = useMemo(
    () => ({
      type: 'checkbox' as const,
      selectedRowKeys: createPendingDocRowKeys,
      onChange: (keys: React.Key[]) => setCreatePendingDocRowKeys(keys),
      getCheckboxProps: (record: PartnerStatementLine & { rowKey: string }) => ({
        disabled: Boolean(record.selection_excluded),
      }),
    }),
    [createPendingDocRowKeys],
  );

  const createPendingDocumentColumns = useMemo(
    () => [
      {
        title: t(`${PS}.createPendingDocType`),
        dataIndex: 'doc_type',
        key: 'doc_type',
        width: 120,
        render: (v: string, record: PartnerStatementLine) =>
          renderFinanceHierarchyDocType(v, record),
      },
      {
        title: t(`${PS}.createPendingDocCode`),
        dataIndex: 'doc_code',
        key: 'doc_code',
        width: 160,
        ellipsis: true,
        render: (v: string, record: PartnerStatementLine) => {
          const code = String(v || record.doc_id || '—').trim() || '—';
          if (record.selection_excluded) {
            return (
              <Typography.Text type="secondary">
                {code}（{t(`${PS}.createPendingDocFullyReconciledTag`)}）
              </Typography.Text>
            );
          }
          return code;
        },
      },
      {
        title: t(`${PS}.createPendingDocDate`),
        dataIndex: 'date',
        key: 'date',
        width: 108,
        render: (_: unknown, record: PartnerStatementLine) =>
          formatBusinessDateOnly(record.date) || '—',
      },
      {
        title: t(`${PS}.lineDetail.materialCode`),
        dataIndex: 'material_code',
        key: 'material_code',
        width: 120,
        ellipsis: true,
        render: (v: string, record: PartnerStatementLine) =>
          isPartnerStatementMaterialTableLine(record) ? v || '—' : '—',
      },
      {
        title: t(`${PS}.lineDetail.materialName`),
        dataIndex: 'material_name',
        key: 'material_name',
        width: 140,
        ellipsis: true,
        render: (v: string, record: PartnerStatementLine) =>
          isPartnerStatementMaterialTableLine(record) ? v || '—' : '—',
      },
      {
        title: t(`${PS}.createPendingPriorStated`),
        key: 'prior_stated_amount',
        width: 112,
        align: 'right' as const,
        render: (_: unknown, record: PartnerStatementLine) =>
          money(record.prior_stated_amount ?? 0),
      },
      {
        title: t(`${PS}.createPendingRemaining`),
        key: 'remaining_amount',
        width: 112,
        align: 'right' as const,
        render: (_: unknown, record: PartnerStatementLine) =>
          money(
            record.remaining_amount ??
              record.statement_amount ??
              (Number(record.debit) || Number(record.credit) || 0),
          ),
      },
    ],
    [t],
  );

  const resetCreate = () => {
    clearCreatePartnerSelection();
    setEligiblePartnerRows([]);
    setEligiblePartnerKeyword('');
    setDateRange(defaultPartnerStatementPeriodRange());
  };

  const handleCreate = async () => {
    if (!partnerId) {
      messageApi.warning(t(`${PS}.selectPartner`));
      return;
    }
    if (!createPendingDocRowKeys.length) {
      messageApi.warning(t(`${PS}.selectPendingDocumentsRequired`));
      return;
    }
    setSubmitting(true);
    try {
      const previewData = await partnerStatementService.preview({
        partner_id: partnerId,
        partner_type: partnerType,
        start_date: periodRange.start.format('YYYY-MM-DD'),
        end_date: periodRange.end.format('YYYY-MM-DD'),
        amount_basis: createAmountBasis,
      });
      const previewLines =
        previewData.lines && previewData.lines.length
          ? previewData.lines
          : previewData.document_lines || [];
      const selectedLines = filterLinesBySelectedKeys(previewLines, createPendingDocRowKeys);
      const recalc = recalcPartnerStatementLines(
        previewData.summary.opening_balance,
        selectedLines,
      );
      if (!recalc.lines.length) {
        messageApi.warning(t(`${PS}.selectLinesRequired`));
        return;
      }
      const created = await partnerStatementService.create({
        partner_id: partnerId,
        partner_type: partnerType,
        statement_period: periodRange.label,
        start_date: periodRange.start.format('YYYY-MM-DD'),
        end_date: periodRange.end.format('YYYY-MM-DD'),
        line_amounts: buildLineAmountPayload(recalc.lines),
        ledger_posting_mode: createLedgerMode,
        amount_basis: createAmountBasis,
      });
      messageApi.success(t(`${PS}.generateSuccess`));
      setCreateOpen(false);
      resetCreate();
      if (partnerType === 'Customer') customerActionRef.current?.reload();
      else supplierActionRef.current?.reload();
      navigate(`/apps/kuaicaiwu/finance-management/partner-statements/${created.id}`);
    } catch (e: any) {
      messageApi.error(e?.message || t(`${PS}.generateFailed`));
    } finally {
      setSubmitting(false);
    }
  };

  const executeDelete = async (record: PartnerStatement) => {
    await partnerStatementService.delete(record.id);
        messageApi.success(t(`${PS}.deleted`));
        if (record.partner_type === 'Customer') customerActionRef.current?.reload();
        else supplierActionRef.current?.reload();
  };

  const handleBatchDelete = async (keys: React.Key[], type: 'Customer' | 'Supplier') => {
    try {
      for (const id of keys) {
        await partnerStatementService.delete(Number(id));
      }
      messageApi.success(t(`${PS}.batchDeleted`, { count: keys.length }));
      if (type === 'Customer') {
        setCustomerSelectedRowKeys([]);
        customerActionRef.current?.reload();
      } else {
        setSupplierSelectedRowKeys([]);
        supplierActionRef.current?.reload();
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('common.batchDeleteFailed'));
    }
  };

  const statusEnum = useMemo(() => buildPartnerStatementStatusEnum(t), [t]);

  const buildColumns = useMemo(
    () => (type: 'Customer' | 'Supplier'): ProColumns<PartnerStatement>[] => {
      const cols: ProColumns<PartnerStatement>[] = [
      ...partnerStatementSearchColumns({
        statementCodeLabel: t(`${PS}.col.code`),
        partnerLabel: type === 'Customer' ? t(`${PS}.col.customerName`) : t(`${PS}.col.supplierName`),
        partnerRequest:
          type === 'Customer'
            ? makeFinanceCustomerSelectRequest(PARTNER_STATEMENT_RESOURCE)
            : makeFinanceSupplierSelectRequest(PARTNER_STATEMENT_RESOURCE),
        periodLabel: t(`${PS}.col.period`),
      }),
      {
        // 有 RemainderFlex：主标识叠列 KeepWidth
        title: t(`${PS}.col.code`),
        key: 'finance_doc_partner_stacked',
        dataIndex: 'statement_code',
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
            primary={String(r.partner_name ?? '')}
            secondary={String(r.statement_code ?? '')}
            onSecondaryClick={() =>
              navigate(`/apps/kuaicaiwu/finance-management/partner-statements/${r.id}`)
            }
          />
        ),
      },
      {
        title: type === 'Customer' ? t(`${PS}.col.customerName`) : t(`${PS}.col.supplierName`),
        dataIndex: 'partner_name',
        hideInTable: true,
      },
      {
        title: t(`${PS}.col.period`),
        key: 'finance_statement_period',
        dataIndex: 'statement_period',
        width: 200,
        minWidth: 200,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, r) => {
          const start = r.start_date ? String(r.start_date).slice(0, 10) : '';
          const end = r.end_date ? String(r.end_date).slice(0, 10) : '';
          if (start && end) return `${start} ~ ${end}`;
          return r.statement_period || '—';
        },
      },
      {
        title: t(`${PS}.col.openingBalance`),
        dataIndex: 'opening_balance',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        sorter: true,
        render: (_, r) => money(r.opening_balance),
      },
      {
        title: t(`${PS}.col.closingBalance`),
        dataIndex: 'closing_balance',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        sorter: true,
        render: (_, r) => (
          <Typography.Text strong type={Number(r.closing_balance) > 0 ? 'danger' : undefined}>
            {money(r.closing_balance)}
          </Typography.Text>
        ),
      },
      {
        title: t('common.status'),
        dataIndex: 'status',
        hideInTable: true,
        order: 22,
        valueEnum: statusEnum,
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
        render: (_, r) => r.notes || '—',
      },
      ...financeDocCreatedUpdatedColumns<PartnerStatement>(t),
      {
        title: t('common.status'),
        key: 'lifecycle',
        dataIndex: 'status',
        fixed: 'right',
        hideInSearch: true,
        sorter: true,
        valueEnum: statusEnum,
        render: (_, r) => {
          const m = statusEnum[r.status as keyof typeof statusEnum] || { text: r.status };
          const colorMap: Record<string, string> = {
            Draft: 'default',
            Confirmed: 'processing',
            Sent: 'success',
            Disputed: 'warning',
          };
          return <MarkerTag color={colorMap[r.status] || 'default'}>{m.text}</MarkerTag>;
        },
      },
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        uniActionRenderOptions: { directMax: 1 },
        render: (_, record) => (
          <Button
            {...rowActionKind('read')}
            onClick={() =>
              navigate(`/apps/kuaicaiwu/finance-management/partner-statements/${record.id}`)
            }
          />
        ),
      },
    ];
      return insertAuditPhaseColumnBeforeLifecycle(cols, partnerStatementAuditColumn);
    },
    [
      t,
      navigate,
      statusEnum,
      statementPerms.canDelete,
      partnerStatementAuditColumn,
    ],
  );

  const eligiblePartnerColumns = useMemo(
    () => [
      {
        title: t(`${PS}.col.partnerCode`),
        dataIndex: 'partner_code',
        key: 'partner_code',
        width: 120,
        ellipsis: true,
        render: (v: string) => v?.trim() || '—',
      },
      {
        title:
          partnerType === 'Customer' ? t(`${PS}.col.customerName`) : t(`${PS}.col.supplierName`),
        dataIndex: 'partner_name',
        key: 'partner_name',
        width: 200,
        ellipsis: true,
      },
      {
        title: t(`${PS}.createEligiblePendingLines`),
        dataIndex: 'pending_line_count',
        key: 'pending_line_count',
        width: 96,
        align: 'right' as const,
      },
      {
        title: t(`${PS}.createEligibleReconciledLines`),
        dataIndex: 'reconciled_line_count',
        key: 'reconciled_line_count',
        width: 96,
        align: 'right' as const,
      },
      {
        title: t(`${PS}.createEligiblePendingAmount`),
        dataIndex: 'pending_statement_amount',
        key: 'pending_statement_amount',
        width: 112,
        align: 'right' as const,
        render: (v: number) => formatCurrencyAmount(v ?? 0),
      },
      {
        title: t(`${PS}.createEligibleReconciledAmount`),
        dataIndex: 'reconciled_statement_amount',
        key: 'reconciled_statement_amount',
        width: 112,
        align: 'right' as const,
        render: (v: number) => formatCurrencyAmount(v ?? 0),
      },
      {
        title: t(`${PS}.createEligiblePeriodStatementCount`),
        dataIndex: 'period_statement_count',
        key: 'period_statement_count',
        width: 96,
        align: 'right' as const,
        render: (n: number) => (Number(n) > 0 ? String(n) : '—'),
      },
      {
        title: t(`${PS}.createEligibleExistingStatement`),
        dataIndex: 'existing_period_statement_code',
        key: 'existing_period_statement_code',
        width: 140,
        ellipsis: true,
        render: (code: string | null | undefined) =>
          code?.trim() ? code.trim() : '—',
      },
    ],
    [partnerType, t],
  );

  const createPartnerRowSelection = useMemo(
    () => ({
      type: 'radio' as const,
      selectedRowKeys: createPartnerRowKeys,
      onChange: (keys: React.Key[]) => {
        setCreatePartnerRowKeys(keys);
        const nextId = keys.length ? Number(keys[0]) : null;
        setPartnerId(Number.isFinite(nextId) && nextId! > 0 ? nextId : null);
        if (!nextId || !Number.isFinite(nextId) || nextId <= 0) {
          setCreatePartnerContext(null);
          setProvisionalSummary(null);
        }
      },
    }),
    [createPartnerRowKeys],
  );

  const sharedPartnerStatementListTableProps = useMemo(
    () => ({
      showAdvancedSearch: true as const,
      viewTypes: ['table', 'help'] as const,
      helpViewConfig: buildReportHelpViewConfig(),
      showCreateButton: true as const,
      createButtonText: t(`${PS}.createButton`),
      showDeleteButton: true as const,
      deleteButtonText: t('common.delete'),
      deleteConfirmTitle: t('app.kuaicaiwu.common.confirmBatchDelete'),
      skipFuzzyPinyinClientFilter: true as const,
      pinnedTabsField: FINANCE_DOC_PINNED_STATUS_FIELD,
    }),
    [t],
  );

  const tableRequest = (type: 'Customer' | 'Supplier' | 'Outsource') => async (
    params: { current?: number; pageSize?: number },
    sort?: Record<string, unknown>,
    _filter?: unknown,
    searchFormValues?: Record<string, unknown>,
  ) => {
    const listParams = resolvePartnerStatementListParams(searchFormValues, sort, type);
    if (type === 'Customer') {
      customerLastListParamsRef.current = listParams;
    } else {
      supplierLastListParamsRef.current = listParams;
    }
    const apiParams: PartnerStatementListParams = {
      skip: ((params.current || 1) - 1) * (params.pageSize || 20),
      limit: params.pageSize || 20,
      ...listParams,
    };
    const res = await partnerStatementService.list(apiParams);
    return { data: res?.items || [], total: res?.total || 0, success: true };
  };

  const customerTable = (
    <UniTable<PartnerStatement>
      {...sharedPartnerStatementListTableProps}
      headerTitle={t(`${PS}.tabCustomer`)}
      actionRef={customerActionRef}
      enableRowSelection
      selectedRowKeys={customerSelectedRowKeys}
      onRowSelectionChange={setCustomerSelectedRowKeys}
      rowKey="id"
      columnPersistenceId="apps.kuaicaiwu.pages.finance-management.partner-statements.Customer.list-v8"
      onCreate={() => {
        setActiveTab('Customer');
        resetCreate();
        setCreateOpen(true);
      }}
      onDelete={(keys) => handleBatchDelete(keys, 'Customer')}
      deleteConfirmDescription={(count) => t(`${PS}.batchDeleteCustomerConfirm`, { count })}
      onTableDataChange={(rows) => {
        customerTableRowsRef.current = rows;
        setCustomerTableRows(rows);
      }}
      toolBarActionsAfterCreate={
        salesInvoicePerms.canCreate
          ? [
              <UniPushToolbarButton
                key="customer-partner-statement-push"
                menuItems={customerPushSalesInvoiceMenuItems}
                disabled={customerSelectedRowKeys.length !== 1 || !customerSelectedForPush}
                disabledReason={customerPushToolbarDisabledReason}
                sourceDocument={
                  customerSelectedForPush?.id
                    ? { type: 'partner_statement', id: customerSelectedForPush.id }
                    : null
                }
                pushTargets={{ 'push-sales-invoice': 'sales_invoice' }}
              />,
            ]
          : undefined
      }
      toolBarActions={[
        <UniBatchMenuButton
          key="customer-partner-statement-submit"
          selectedRowKeys={customerSelectedRowKeys}
          menuItems={customerToolbarAuditMenus.submitItems}
          buttonText={t('common.submit')}
        />,
        <UniBatchMenuButton
          key="customer-partner-statement-audit"
          selectedRowKeys={customerSelectedRowKeys}
          menuItems={customerToolbarAuditMenus.auditItems}
          buttonText={t('components.uniAction.audit')}
        />,
      ]}
      toolBarActionsAfterBatch={[
        <UniBatchMenuButton
          key="customer-partner-statement-batch-actions"
          selectedRowKeys={customerSelectedRowKeys}
          menuItems={customerToolbarBatchMenuItems}
          buttonText={t('components.uniBatch.batchActions')}
          appendAuditDetail={false}
        />,
      ]}
      request={tableRequest('Customer')}
      columns={alignProColumns(buildColumns('Customer'), SALES_DOC_LIST_FIELD_RANK)}
    />
  );

  const supplierTable = (
    <UniTable<PartnerStatement>
      {...sharedPartnerStatementListTableProps}
      headerTitle={t(`${PS}.tabSupplier`)}
      actionRef={supplierActionRef}
      enableRowSelection
      selectedRowKeys={supplierSelectedRowKeys}
      onRowSelectionChange={setSupplierSelectedRowKeys}
      rowKey="id"
      columnPersistenceId="apps.kuaicaiwu.pages.finance-management.partner-statements.Supplier.list-v9"
      onCreate={() => {
        setActiveTab('Supplier');
        resetCreate();
        setCreateOpen(true);
      }}
      onDelete={(keys) => handleBatchDelete(keys, 'Supplier')}
      deleteConfirmDescription={(count) => t(`${PS}.batchDeleteSupplierConfirm`, { count })}
      onTableDataChange={(rows) => {
        supplierTableRowsRef.current = rows;
        setSupplierTableRows(rows);
      }}
      toolBarActionsAfterCreate={
        purchaseInvoicePerms.canCreate
          ? [
              <UniPushToolbarButton
                key="supplier-partner-statement-push"
                menuItems={supplierPushPurchaseInvoiceMenuItems}
                disabled={supplierSelectedRowKeys.length !== 1 || !supplierSelectedForPush}
                disabledReason={supplierPushToolbarDisabledReason}
                sourceDocument={
                  supplierSelectedForPush?.id
                    ? { type: 'partner_statement', id: supplierSelectedForPush.id }
                    : null
                }
                pushTargets={{ 'push-purchase-invoice': 'purchase_invoice' }}
              />,
            ]
          : undefined
      }
      toolBarActions={[
        <UniBatchMenuButton
          key="supplier-partner-statement-submit"
          selectedRowKeys={supplierSelectedRowKeys}
          menuItems={supplierToolbarAuditMenus.submitItems}
          buttonText={t('common.submit')}
        />,
        <UniBatchMenuButton
          key="supplier-partner-statement-audit"
          selectedRowKeys={supplierSelectedRowKeys}
          menuItems={supplierToolbarAuditMenus.auditItems}
          buttonText={t('components.uniAction.audit')}
        />,
      ]}
      toolBarActionsAfterBatch={[
        <UniBatchMenuButton
          key="supplier-partner-statement-batch-actions"
          selectedRowKeys={supplierSelectedRowKeys}
          menuItems={supplierToolbarBatchMenuItems}
          buttonText={t('components.uniBatch.batchActions')}
          appendAuditDetail={false}
        />,
      ]}
      request={tableRequest('Supplier')}
      columns={alignProColumns(buildColumns('Supplier'), SALES_DOC_LIST_FIELD_RANK)}
    />
  );

  return (
    <>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title={t(`${PS}.dataSourceNote`)}
      />
      <MultiTabListPageTemplate
        activeTabKey={activeTab}
        onTabChange={(k) => setActiveTab(k as 'Customer' | 'Supplier' | 'Outsource')}
        tabs={[
          { key: 'Customer', label: t(`${PS}.tabCustomer`), children: customerTable },
          { key: 'Supplier', label: t(`${PS}.tabSupplier`), children: supplierTable },
          {
            key: 'Outsource',
            label: t(`${PS}.tabOutsource`),
            children: (
              <UniTable<PartnerStatement>
                headerTitle={t(`${PS}.tabOutsource`)}
                actionRef={supplierActionRef}
                rowKey="id"
                columnPersistenceId="apps.kuaicaiwu.pages.finance-management.partner-statements.Outsource.list-v3"
                request={tableRequest('Outsource')}
                columns={alignProColumns(buildColumns('Supplier'), SALES_DOC_LIST_FIELD_RANK)}
                skipFuzzyPinyinClientFilter
                pinnedTabsField={FINANCE_DOC_PINNED_STATUS_FIELD}
              />
            ),
          },
        ]}
      />

      <Modal
        title={
          partnerType === 'Customer'
            ? t(`${PS}.createCustomer`)
            : partnerType === 'Outsource'
              ? t(`${PS}.tabOutsource`)
              : t(`${PS}.createSupplier`)
        }
        open={createOpen}
        width={960}
        onCancel={() => {
          if (submitting) return;
          setCreateOpen(false);
          resetCreate();
        }}
        footer={[
          <Button {...rowActionKind('revoke')} key="cancel" onClick={() => { setCreateOpen(false); resetCreate(); }}>
            {t('common.cancel')}
          </Button>,
          <Button
            {...rowActionKind('skip')}
            key="ok"
            type="primary"
            loading={submitting || createPartnerContextLoading}
            disabled={!partnerId || !createPartnerContext || submitting}
            onClick={() => void handleCreate()}
          >
            {t(`${PS}.generate`)}
          </Button>,
        ]}
        classNames={{ body: 'scrollbar-like-modal' }}
        destroyOnHidden
      >
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          <Typography.Text type="secondary">{t(`${PS}.previewHint`)}</Typography.Text>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              width: '100%',
            }}
          >
            <PartnerStatementPeriodQuickSelect
              value={dateRange}
              startPlaceholder={t(`${PS}.startDate`)}
              endPlaceholder={t(`${PS}.endDate`)}
              onPeriodCleared={() => {
                clearCreatePartnerSelection();
              }}
              onChange={(next) => {
                setDateRange(next);
                clearCreatePartnerSelection();
              }}
            />
            <Input
              allowClear
              size="middle"
              style={{ width: 220, flex: '1 1 200px', maxWidth: 280, marginLeft: 'auto' }}
              placeholder={t('components.uniSearch.fuzzySearch')}
              value={eligiblePartnerKeyword}
              onChange={(e) => setEligiblePartnerKeyword(e.target.value)}
            />
          </div>
          <DetailDrawerSection title={t(`${PS}.createEligibleSection`)} embedTable>
            <Table
              size="small"
              rowKey="partner_id"
              loading={eligiblePartnersLoading}
              pagination={{ pageSize: 8, hideOnSinglePage: true }}
              scroll={{ x: 880, y: 280 }}
              locale={{
                emptyText: eligiblePartnerKeyword.trim()
                  ? t(`${PS}.noEligiblePartnersMatchSearch`)
                  : t(`${PS}.noEligiblePartnersInPeriod`),
              }}
              dataSource={filteredEligiblePartnerRows}
              rowSelection={createPartnerRowSelection}
              columns={eligiblePartnerColumns}
            />
          </DetailDrawerSection>
          {createPartnerContext && partnerId != null && createPendingDocumentRows.length > 0 ? (
            <DetailDrawerSection title={t(`${PS}.createPendingDocumentsSection`)} embedTable>
              <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
                {t(`${PS}.createPendingDocumentsHint`)}
              </Typography.Text>
              <div className="partner-statement-pending-lines">
                <Table
                  size="small"
                  rowKey="rowKey"
                  pagination={false}
                  scroll={{ x: 920 }}
                  dataSource={createPendingDocumentRows}
                  rowSelection={createPendingDocRowSelection}
                  columns={createPendingDocumentColumns}
                />
              </div>
            </DetailDrawerSection>
          ) : null}
          {createPartnerContext ? (
            <>
              {provisionalSummary && provisionalSummary.provisional_line_count > 0 ? (
                <Alert
                  type="warning"
                  showIcon
                  title={t(`${PS}.provisionalPricingHint`, {
                    count: provisionalSummary.provisional_line_count,
                  })}
                  action={
                    <Button
                      size="small"
                      type="link"
                      onClick={() =>
                        navigate(
                          `/apps/kuaicaiwu/finance-management/price-settlement?side=${
                            partnerType === 'Customer' ? 'sales' : 'purchase'
                          }&partnerId=${partnerId}&period=${periodRange.label}`,
                        )
                      }
                    >
                      {t(`${PS}.goPriceSettlement`)}
                    </Button>
                  }
                />
              ) : null}
              {createPartnerContext.period_approved_statement_code &&
              (createPartnerContext.lines?.length ?? 0) > 0 ? (
                <Alert
                  type="warning"
                  showIcon
                  title={t(`${PS}.periodHasApprovedContinuation`, {
                    period: createPartnerContext.existing_period,
                    code: createPartnerContext.period_approved_statement_code,
                  })}
                />
              ) : null}
              {createPartnerContext.existing_period_statement_code &&
              (createPartnerContext.lines?.length ?? 0) > 0 &&
              !createPartnerContext.period_approved_statement_code ? (
                <Alert
                  type="info"
                  showIcon
                  title={t(`${PS}.periodHasPriorStatement`, {
                    period: createPartnerContext.existing_period,
                    code: createPartnerContext.existing_period_statement_code,
                  })}
                />
              ) : null}
              {Number(createPartnerContext.excluded_from_period || 0) > 0 ? (
                <Alert
                  type="info"
                  showIcon
                  title={t(`${PS}.excludedStatedHint`, {
                    count: createPartnerContext.excluded_from_period,
                  })}
                />
              ) : null}
              <Typography.Text type="secondary">{t(`${PS}.createGenerateDirectHint`)}</Typography.Text>
            </>
          ) : null}
          <Divider style={{ margin: 0 }} />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t(`${PS}.previewFooter`)}
          </Typography.Text>
        </Space>
      </Modal>
      {partnerStatementAuditModal}
    </>
  );
};

export default PartnerStatementsPage;
