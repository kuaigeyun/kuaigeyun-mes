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
  Select,
  Descriptions,
  Divider,
} from 'antd';
import { ProForm } from '@ant-design/pro-components';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Dayjs } from 'dayjs';
import { UniTable } from '../../../../../components/uni-table';
import {
  UniBatchMenuButton,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { MultiTabListPageTemplate } from '../../../../../components/layout-templates';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import {
  partnerStatementService,
  PartnerStatement,
  PartnerStatementLine,
  PartnerStatementPreview,
  type PartnerStatementAmountBasis,
} from '../../../services/finance/partnerStatement';
import {
  priceSettlementService,
  type ProvisionalSummary,
} from '../../../services/finance/priceSettlement';
import {
  partnerStatementExpandableProps,
  usePartnerStatementInboundDetail,
} from '../../../components/PartnerStatementInboundDetail';
import { buildPartnerStatementStatusEnum } from '../../../utils/financeSharedOptions';
import {
  allPreviewLineKeys,
  buildLineAmountPayload,
  filterLinesBySelectedKeys,
  patchLineStatementAmount,
  previewLineKey,
  recalcPartnerStatementLines,
  resolvePartnerStatementTableLines,
} from '../../../utils/partnerStatementAmountUtils';
import { usePartnerStatementLineColumns } from '../../../utils/partnerStatementLineColumns';
import { useFinanceVoucherDetail } from '../../../components/FinanceVoucherDetailProvider';
import { resolvePartnerStatementVoucherTarget } from '../../../utils/financeVoucherDocType';
import { apiRequest } from '../../../../../services/api';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { formatDateTime, formatCurrencyAmount } from '../../../../../utils/format';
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
import { PartnerStatementSettingsBar } from './PartnerStatementSettingsBar';
import { getKuaicaiwuDocumentAction } from '../../../constants/financeDocumentActionRegistry';
const money = (v: number | string | undefined) =>
  formatCurrencyAmount(v ?? 0);

const PS = 'app.kuaicaiwu.partnerStatement';
const PARTNER_STATEMENT_RESOURCE = 'kuaicaiwu:partner-statement';
const PARTNER_STATEMENT_ENTITY = 'partner_statement';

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
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState<PartnerStatementPreview | null>(null);
  const [previewEditableLines, setPreviewEditableLines] = useState<PartnerStatementLine[]>([]);
  const [previewSelectedRowKeys, setPreviewSelectedRowKeys] = useState<React.Key[]>([]);
  const [provisionalSummary, setProvisionalSummary] = useState<ProvisionalSummary | null>(null);
  const { cache: previewLineDetailCache, loadLineDetail: loadPreviewLineDetail, clearCache: clearPreviewLineDetailCache } =
    usePartnerStatementInboundDetail();
  const [partnerId, setPartnerId] = useState<number | null>(null);
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs]>(() => defaultPartnerStatementPeriodRange());
  const [createAmountBasis, setCreateAmountBasis] =
    useState<PartnerStatementAmountBasis>('tax_inclusive');
  const [createLedgerMode, setCreateLedgerMode] = useState<'immediate' | 'by_invoice'>('immediate');
  const [partnerOptions, setPartnerOptions] = useState<{ label: string; value: number }[]>([]);
  const [createForm] = ProForm.useForm();
  const { message: messageApi } = App.useApp();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { openFinanceVoucherDetail } = useFinanceVoucherDetail();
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
  const goCreatePurchaseInvoiceFromStatement = useCallback(() => {
    navigate('/apps/kuaizhizao/finance-management/purchase-invoices', {
      state: { openPurchaseInvoicePullFromPartnerStatement: true },
    });
  }, [navigate]);
  const goCreateSalesInvoiceFromStatement = useCallback(() => {
    navigate('/apps/kuaizhizao/finance-management/sales-invoices', {
      state: { openSalesInvoicePullFromPartnerStatement: true },
    });
  }, [navigate]);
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

  const handleDocCodeClick = useCallback(
    (line: PartnerStatementLine) => {
      const target = resolvePartnerStatementVoucherTarget(line);
      if (target) openFinanceVoucherDetail(target);
    },
    [openFinanceVoucherDetail],
  );

  const partnerType = activeTab;

  useEffect(() => {
    const load = async () => {
      try {
        const path =
          partnerType === 'Customer'
            ? '/apps/master-data/supply-chain/customers'
            : '/apps/master-data/supply-chain/suppliers';
        const res = await apiRequest<unknown>(path, { params: { limit: 1000, is_active: true } });
        const list = Array.isArray(res) ? res : (res as any)?.data ?? (res as any)?.items ?? [];
        setPartnerOptions(
          (Array.isArray(list) ? list : []).map((c: any) => ({
            label: c.name || c.code || String(c.id),
            value: c.id,
          })),
        );
      } catch {
        setPartnerOptions([]);
      }
    };
    load();
  }, [partnerType]);

  const periodRange = useMemo(() => {
    const [start, end] = dateRange;
    return { start, end, label: start.format('YYYY-MM') };
  }, [dateRange]);

  const resetCreate = () => {
    clearPreviewLineDetailCache();
    setPreview(null);
    setPreviewEditableLines([]);
    setPreviewSelectedRowKeys([]);
    setProvisionalSummary(null);
    setPartnerId(null);
    setDateRange(defaultPartnerStatementPeriodRange());
    setCreateAmountBasis('tax_inclusive');
    setCreateLedgerMode('immediate');
    createForm.resetFields();
  };

  const handlePreview = async (basis: PartnerStatementAmountBasis = createAmountBasis) => {
    if (!partnerId) {
      messageApi.warning(t(`${PS}.selectPartner`));
      return;
    }
    setPreviewLoading(true);
    clearPreviewLineDetailCache();
    try {
      const data = await partnerStatementService.preview({
        partner_id: partnerId,
        partner_type: partnerType,
        start_date: periodRange.start.format('YYYY-MM-DD'),
        end_date: periodRange.end.format('YYYY-MM-DD'),
        amount_basis: basis,
      });
      setCreateAmountBasis(basis);
      setPreview(data);
      const tableSource =
        data.document_lines?.length
          ? data.document_lines
          : resolvePartnerStatementTableLines({ lines: data.lines }, data.lines || []);
      const recalc = recalcPartnerStatementLines(data.summary.opening_balance, tableSource);
      setPreviewEditableLines(recalc.lines);
      setPreviewSelectedRowKeys(allPreviewLineKeys(recalc.lines));
      try {
        const summary = await priceSettlementService.getProvisionalSummary({
          period: periodRange.label,
          side: partnerType === 'Customer' ? 'sales' : 'purchase',
          partner_id: partnerId,
        });
        setProvisionalSummary(summary);
      } catch {
        setProvisionalSummary(null);
      }
    } catch (e: any) {
      messageApi.error(e?.message || t(`${PS}.previewFailed`));
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!partnerId || !preview) {
      messageApi.warning(t(`${PS}.previewFirst`));
      return;
    }
    const selectedLines = filterLinesBySelectedKeys(previewEditableLines, previewSelectedRowKeys);
    if (selectedLines.length === 0) {
      messageApi.warning(t(`${PS}.selectLinesRequired`));
      return;
    }
    setSubmitting(true);
    try {
      const created = await partnerStatementService.create({
        partner_id: partnerId,
        partner_type: partnerType,
        statement_period: periodRange.label,
        start_date: periodRange.start.format('YYYY-MM-DD'),
        end_date: periodRange.end.format('YYYY-MM-DD'),
        attachments: normalizeDocumentAttachments(createForm.getFieldValue('attachments')),
        line_amounts: buildLineAmountPayload(selectedLines),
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
        partnerOptions,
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
        uniActionRenderOptions: { directMax: 2, minPrimaryVisible: 1 },
        render: (_, record) => {
          const acts: React.ReactNode[] = [
            <Button
              key="det"
              {...rowActionKind('read')}
              onClick={() =>
                navigate(`/apps/kuaicaiwu/finance-management/partner-statements/${record.id}`)
              }
            />,
            <UniWorkflowActions
              {...rowActionKind('skip')}
              key="wf"
              record={record}
              entityType={PARTNER_STATEMENT_ENTITY}
              auditNodeKey={PARTNER_STATEMENT_ENTITY}
              workflowAuditEnabled={partnerStatementAuditEnabled}
              resourcePrefix={PARTNER_STATEMENT_RESOURCE}
              entityName={t(`${PS}.entityName`)}
              statusField="status"
              reviewStatusField="review_status"
              draftStatuses={['草稿', 'draft']}
              pendingStatuses={['待审核']}
              approvedStatuses={['已审核']}
              rejectedStatuses={['已驳回', '驳回']}
              theme="link"
              size="small"
              onSuccess={() => {
                customerActionRef.current?.reload();
                supplierActionRef.current?.reload();
              }}
            />,
          ];
          return acts;
        },
      },
    ];
      return insertAuditPhaseColumnBeforeLifecycle(cols, partnerStatementAuditColumn);
    },
    [
      t,
      navigate,
      statusEnum,
      partnerOptions,
      statementPerms.canDelete,
      partnerStatementAuditEnabled,
      partnerStatementAuditColumn,
    ],
  );

  const selectedPreviewLines = useMemo(
    () => filterLinesBySelectedKeys(previewEditableLines, previewSelectedRowKeys),
    [previewEditableLines, previewSelectedRowKeys],
  );

  const previewSummary = useMemo(() => {
    if (!preview) return null;
    const recalc = recalcPartnerStatementLines(preview.summary.opening_balance, selectedPreviewLines);
    return {
      ...preview.summary,
      debit_total: recalc.debitTotal,
      credit_total: recalc.creditTotal,
      closing_balance: recalc.closingBalance,
    };
  }, [preview, selectedPreviewLines]);

  const handlePreviewStatementAmountChange = useCallback(
    (lineKey: string, amount: number) => {
      setPreviewEditableLines((prev) => {
        let hit = false;
        const patched = prev.map((ln, idx) => {
          if (previewLineKey(ln, idx) !== lineKey) return ln;
          hit = true;
          return patchLineStatementAmount(ln, amount);
        });
        if (!hit) return prev;
        const opening = Number(preview?.summary.opening_balance ?? 0);
        return recalcPartnerStatementLines(opening, patched).lines;
      });
    },
    [preview?.summary.opening_balance],
  );

  const previewLineColumns = usePartnerStatementLineColumns({
    t,
    balanceLabel: preview?.balance_label || t(`${PS}.col.closingBalance`),
    editable: true,
    onStatementAmountChange: handlePreviewStatementAmountChange,
    lineKey: previewLineKey,
    onDocCodeClick: handleDocCodeClick,
  });

  const previewRowSelection = useMemo(
    () => ({
      selectedRowKeys: previewSelectedRowKeys,
      // 跨页勾选：翻页后仍保留其它页已选键，避免第 2 页操作冲掉第 1 页选中
      preserveSelectedRowKeys: true,
      onChange: (keys: React.Key[]) => setPreviewSelectedRowKeys(keys),
    }),
    [previewSelectedRowKeys],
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
      headerTitle={t(`${PS}.tabCustomer`)}
      actionRef={customerActionRef}
      enableRowSelection
      selectedRowKeys={customerSelectedRowKeys}
      onRowSelectionChange={setCustomerSelectedRowKeys}
      rowKey="id"
      columnPersistenceId="apps.kuaicaiwu.pages.finance-management.partner-statements.Customer.list-v7"
      showAdvancedSearch
      viewTypes={['table', 'help']}
      helpViewConfig={buildReportHelpViewConfig()}
      showCreateButton
      createButtonText={t(`${PS}.createButton`)}
      onCreate={() => {
        setActiveTab('Customer');
        resetCreate();
        setCreateOpen(true);
      }}
      showDeleteButton
      deleteButtonText={t('common.delete')}
      onDelete={(keys) => handleBatchDelete(keys, 'Customer')}
      deleteConfirmTitle={t('app.kuaicaiwu.common.confirmBatchDelete')}
      deleteConfirmDescription={(count) => t(`${PS}.batchDeleteCustomerConfirm`, { count })}
      onTableDataChange={(rows) => {
        customerTableRowsRef.current = rows;
        setCustomerTableRows(rows);
      }}
      toolBarActions={[
        ...(salesInvoicePerms.canRead
          ? [
              <Button key="pull-sales-invoice" size="medium" onClick={goCreateSalesInvoiceFromStatement}>
                {pullSalesInvoiceFromStatementAction.label}
              </Button>,
            ]
          : []),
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
      request={tableRequest('Customer')}
      columns={alignProColumns(buildColumns('Customer'), SALES_DOC_LIST_FIELD_RANK)}
      skipFuzzyPinyinClientFilter
      pinnedTabsField={FINANCE_DOC_PINNED_STATUS_FIELD}
    />
  );

  const supplierTable = (
    <UniTable<PartnerStatement>
      headerTitle={t(`${PS}.tabSupplier`)}
      actionRef={supplierActionRef}
      enableRowSelection
      selectedRowKeys={supplierSelectedRowKeys}
      onRowSelectionChange={setSupplierSelectedRowKeys}
      rowKey="id"
      columnPersistenceId="apps.kuaicaiwu.pages.finance-management.partner-statements.Supplier.list-v8"
      showAdvancedSearch
      viewTypes={['table', 'help']}
      helpViewConfig={buildReportHelpViewConfig()}
      showCreateButton
      createButtonText={t(`${PS}.createButton`)}
      onCreate={() => {
        setActiveTab('Supplier');
        resetCreate();
        setCreateOpen(true);
      }}
      showDeleteButton
      deleteButtonText={t('common.delete')}
      onDelete={(keys) => handleBatchDelete(keys, 'Supplier')}
      deleteConfirmTitle={t('app.kuaicaiwu.common.confirmBatchDelete')}
      deleteConfirmDescription={(count) => t(`${PS}.batchDeleteSupplierConfirm`, { count })}
      onTableDataChange={(rows) => {
        supplierTableRowsRef.current = rows;
        setSupplierTableRows(rows);
      }}
      toolBarActions={[
        ...(purchaseInvoicePerms.canRead
          ? [
              <Button key="pull-purchase-invoice" size="medium" onClick={goCreatePurchaseInvoiceFromStatement}>
                {pullPurchaseInvoiceFromStatementAction.label}
              </Button>,
            ]
          : []),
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
      request={tableRequest('Supplier')}
      columns={alignProColumns(buildColumns('Supplier'), SALES_DOC_LIST_FIELD_RANK)}
      skipFuzzyPinyinClientFilter
      pinnedTabsField={FINANCE_DOC_PINNED_STATUS_FIELD}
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
                columnPersistenceId="apps.kuaicaiwu.pages.finance-management.partner-statements.Outsource.list-v2"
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
        title={partnerType === 'Customer' ? t(`${PS}.createCustomer`) : t(`${PS}.createSupplier`)}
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
          <Button {...rowActionKind('read')} key="preview" loading={previewLoading} onClick={() => void handlePreview()}>
            {t('app.kuaicaiwu.common.preview')}
          </Button>,
          <Button {...rowActionKind('skip')}
            key="ok"
            type="primary"
            loading={submitting}
            disabled={
              !preview
              || previewEditableLines.length === 0
              || previewSelectedRowKeys.length === 0
            }
            onClick={() => void handleCreate()}
          >
            {t(`${PS}.generate`)}
          </Button>,
        ]}
        destroyOnHidden
      >
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          <Space wrap>
            <Select
              showSearch
              placeholder={partnerType === 'Customer' ? t(`${PS}.selectCustomer`) : t(`${PS}.selectSupplier`)}
              style={{ width: 280 }}
              options={partnerOptions}
              value={partnerId ?? undefined}
              onChange={(v) => {
                setPartnerId(v);
                clearPreviewLineDetailCache();
                setPreview(null);
                setPreviewEditableLines([]);
                setPreviewSelectedRowKeys([]);
              }}
              filterOption={(input, opt) =>
                String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())
              }
            />
            <PartnerStatementPeriodQuickSelect
              value={dateRange}
              startPlaceholder={t(`${PS}.startDate`)}
              endPlaceholder={t(`${PS}.endDate`)}
              onPeriodCleared={() => {
                clearPreviewLineDetailCache();
                setPreview(null);
                setPreviewEditableLines([]);
                setPreviewSelectedRowKeys([]);
              }}
              onChange={setDateRange}
            />
          </Space>
          {preview ? (
            <>
              <PartnerStatementSettingsBar
                showLedger={preview.partner_uses_statement_ledger === true}
                ledgerMode={createLedgerMode}
                amountBasis={createAmountBasis}
                headerBusy={previewLoading}
                onLedgerChange={setCreateLedgerMode}
                onAmountBasisChange={(next) => {
                  setCreateAmountBasis(next);
                  void handlePreview(next);
                }}
              />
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
              {preview.existing_period_statement_code && (preview.lines?.length ?? 0) > 0 ? (
                <Alert
                  type="info"
                  showIcon
                  title={t(`${PS}.periodHasPriorStatement`, {
                    period: preview.existing_period,
                    code: preview.existing_period_statement_code,
                  })}
                />
              ) : null}
              {preview.existing_period_statement_code && !(preview.lines?.length) ? (
                <Alert
                  type="warning"
                  showIcon
                  title={t(`${PS}.periodFullyStated`, {
                    period: preview.existing_period,
                    code: preview.existing_period_statement_code,
                  })}
                />
              ) : null}
              {Number(preview.excluded_from_period || 0) > 0 ? (
                <Alert
                  type="info"
                  showIcon
                  title={t(`${PS}.excludedStatedHint`, { count: preview.excluded_from_period })}
                />
              ) : null}
              <Alert
                type="info"
                showIcon
                title={t(`${PS}.previewSelectHint`, {
                  count: previewSelectedRowKeys.length,
                  total: previewEditableLines.length,
                })}
                style={{ marginBottom: 8 }}
              />
              <Descriptions size="small" bordered column={2}>
                <Descriptions.Item label={t(`${PS}.col.partner`)}>{preview.partner_name}</Descriptions.Item>
                <Descriptions.Item label={t(`${PS}.col.periodRange`)}>
                  {preview.start_date} ~ {preview.end_date}
                </Descriptions.Item>
                <Descriptions.Item label={t(`${PS}.col.openingBalance`)}>{money(previewSummary?.opening_balance)}</Descriptions.Item>
                <Descriptions.Item label={t(`${PS}.col.closingBalance`)}>{money(previewSummary?.closing_balance)}</Descriptions.Item>
                <Descriptions.Item label={t(`${PS}.col.debitTotal`)}>{money(previewSummary?.debit_total)}</Descriptions.Item>
                <Descriptions.Item label={t(`${PS}.col.creditTotal`)}>{money(previewSummary?.credit_total)}</Descriptions.Item>
              </Descriptions>
              <Table<PartnerStatementLine>
                size="small"
                rowKey={previewLineKey}
                pagination={{ pageSize: 8 }}
                scroll={{ x: 1400, y: 280 }}
                dataSource={previewEditableLines}
                rowSelection={previewRowSelection}
                columns={previewLineColumns}
                expandable={partnerStatementExpandableProps(
                  previewLineDetailCache,
                  loadPreviewLineDetail,
                )}
              />
              <ProForm form={createForm} submitter={false}>
                <DocumentAttachmentsField category="partner_statement_attachments" />
              </ProForm>
            </>
          ) : (
            <Typography.Text type="secondary">{t(`${PS}.previewHint`)}</Typography.Text>
          )}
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
