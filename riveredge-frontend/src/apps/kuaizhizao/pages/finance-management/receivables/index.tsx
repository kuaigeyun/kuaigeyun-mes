/**
 * 应收单列表页
 */
import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { rowActionKind, rowActionCollectReceipt, rowActionIssueInvoice } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { ActionType, ProColumns } from '@ant-design/pro-components';
import { App, Button, Typography, Modal, Spin, Alert, Table, Empty, Form } from 'antd';
import { ModalForm, ProForm, ProFormDatePicker, ProFormMoney, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import type { ProFormInstance } from '@ant-design/pro-components';
import { PlusOutlined } from '@ant-design/icons';
import { apiRequest } from '../../../../../services/api';
import {
  receivableService,
  type ReceivablePullCandidate,
  type ReceivablePullPreview,
} from '../../../services/finance/receivable';
import { Receivable, ReceivableCreateData, ReceivableListParams } from '../../../types/finance/receivable';
import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import { buildFutureDateShortcutFieldProps } from '../../../../../utils/futureDatePickerShortcuts';
import { useTranslation } from 'react-i18next';
import {
  buildFactoryImportTemplate,
  resolveFactoryImportHeaderIndexMap,
} from '../../../../../utils/spreadsheetImportTemplate';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
import { ListPageTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import { financeColFull, financeColHalf, financeFormGridProps } from '../../../utils/financeFormLayout';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniPullQueryModal,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import { loadFinancePullCandidatePage } from '../shared/loadFinancePullCandidatePage';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { getReceivableLifecycle } from '../../../utils/financeLifecycle';
import { isSalesReturnOffsetReceivable } from '../../../utils/receivableOffset';
import { buildReceivableStatusEnum, buildReviewStatusEnum } from '../../../utils/financeSharedOptions';
import { buildKuaicaiwuPullCreateMenuItems, getKuaicaiwuDocumentAction } from '../../../constants/financeDocumentActionRegistry';
import { receivableCapabilityReasonMessage } from '../../../utils/receivableCapabilityMessages';
import dayjs from 'dayjs';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { formatDateTime, todaySiteDateString, formatCurrencyAmount, formatAmount } from '../../../../../utils/format';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
import {
  DocumentPushProgressBar,
  DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
} from '../../sales-management/shared/DocumentPushProgressBar';
import { receivableReceiptPushPercent, receivableInvoicePushPercent } from '../../sales-management/shared/pushProgress';
import { renderReceivableInvoiceStatusTag } from '../../../utils/financeInvoiceStatusUi';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { MarkerTag } from '../../../../../constants/statusBadges';
import {
  FINANCE_DOC_PINNED_STATUS_FIELD,
  financeDocCodePartnerSearchColumns,
  financeDocCreatedUpdatedColumns,
  parseFinanceAgingUrlFilters,
  RECEIVABLE_LIST_AMOUNT_SUMMARY_FIELDS,
  resolveReceivableListParams,
  sumNumericFieldsFromRows,
} from '../../../utils/financeListCore';
import { buildUniReportSummaryFooter } from '../../../../../components/uni-report/UniReportSummaryFooter';
import { formatAgingBucket, renderRefundExecutionMarker } from '../../../utils/financeUiLabels';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import { downloadRecordsAsXlsx } from '../../../../../utils/exportRecordsXlsx';
import { LinkedDocumentCode } from '../../../../../components/linked-document-code/LinkedDocumentCode';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import MergeFinanceDocsModal, {
  type MergeFinanceMode,
  type MergeFinanceSourceRow,
} from '../../../components/MergeFinanceDocsModal';

const P = 'app.kuaicaiwu.receivable';
const RECEIVABLE_RESOURCE = 'kuaicaiwu:receivable';
const RECEIPT_RESOURCE = 'kuaicaiwu:receipt';

function canCorrectReceivableRow(record: Receivable): boolean {
  if (isSalesReturnOffsetReceivable(record)) return false;
  if (Number(record.received_amount ?? 0) > 0) return false;
  if (Number(record.refunded_amount ?? 0) > 0) return false;
  const refundExec = String(record.refund_execution_status || '').trim();
  if (refundExec === '部分退款' || refundExec === '全部退款') return false;
  const review = String(record.review_status || '').trim();
  if (review && !['草稿', 'draft', '驳回', 'rejected', '已驳回'].includes(review)) return false;
  return true;
}
const SALES_INVOICE_RESOURCE = 'kuaicaiwu:sales-invoice';

type PullPreviewKind = 'sales_order' | 'sales_delivery';

const formatPullMoney = (value: number) =>
  formatCurrencyAmount(value || 0);

const ReceivableList: React.FC = () => {
    const actionRef = useRef<ActionType>();
    const lastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
    const createFormRef = useRef<ProFormInstance>(null);
    const [pullForm] = Form.useForm();
    const [createModalVisible, setCreateModalVisible] = useState(false);
    const [editingRecord, setEditingRecord] = useState<Receivable | null>(null);
    const [pullPreviewOpen, setPullPreviewOpen] = useState(false);
    const [pullPreviewLoading, setPullPreviewLoading] = useState(false);
    const [pullSubmitting, setPullSubmitting] = useState(false);
    const [pullPreviewData, setPullPreviewData] = useState<ReceivablePullPreview | null>(null);
    const [pullPreviewSourceIds, setPullPreviewSourceIds] = useState<number[]>([]);
    const [pullPreviewKind, setPullPreviewKind] = useState<PullPreviewKind | null>(null);
    const pullFromSalesOrderCloseRef = useRef<(() => void) | null>(null);
    const pullFromSalesDeliveryCloseRef = useRef<(() => void) | null>(null);
    const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
    const [tableRows, setTableRows] = useState<Receivable[]>([]);
    const [receivableFilterAmountTotals, setReceivableFilterAmountTotals] = useState<
        Record<string, number> | undefined
    >(undefined);
    const receivableAmountTotalsRequestRef = useRef(0);
    const [customerOptions, setCustomerOptions] = useState<{ label: string; value: number }[]>([]);
    const { message: messageApi } = App.useApp();
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const urlAgingFilters = useMemo(() => parseFinanceAgingUrlFilters(searchParams), [searchParams]);
    const pullFromSalesOrderAction = getKuaicaiwuDocumentAction('receivable.pull_from_sales_order');
    const pullFromSalesDeliveryAction = getKuaicaiwuDocumentAction('receivable.pull_from_sales_delivery');

    const receivableAuditEnabled = useAuditRequired('receivable', false);
    const receivableAuditColumn = useMemo(
        () => createListAuditPhaseColumn<Receivable>({ t, auditEnabled: receivableAuditEnabled }),
        [t, receivableAuditEnabled],
    );
    const receivablePerms = useResourcePermissions(RECEIVABLE_RESOURCE);
    const receiptPerms = useResourcePermissions(RECEIPT_RESOURCE);
    const salesInvoicePerms = useResourcePermissions(SALES_INVOICE_RESOURCE);
    const commitAfterSaveRef = useRef(false);
    const editFormRef = useRef<ProFormInstance>(null);
    const [createSeed, setCreateSeed] = useState<Record<string, unknown> | undefined>(undefined);
    const selectedRecordsForBatch = useMemo(
        () => tableRows.filter((row) => row.id != null && selectedRowKeys.includes(row.id)),
        [tableRows, selectedRowKeys],
    );
    const [mergeModalOpen, setMergeModalOpen] = useState(false);
    const [mergeMode, setMergeMode] = useState<MergeFinanceMode>('merge_receipt');
    const [mergeSources, setMergeSources] = useState<MergeFinanceSourceRow[]>([]);
    const {
        runAction: runReceivableAuditBatch,
        auditModal: receivableAuditModal,
    } = useAuditBatchRunner<Receivable>({
        permGates: receivablePerms,
        handlers: {
            approve: (id) => receivableService.approveReceivable(id),
            revoke: (id) => receivableService.revokeReceivable(id),
            withdraw: (id) => receivableService.withdrawReceivable(id),
        },
        onBatchComplete: () => {
            setSelectedRowKeys([]);
            actionRef.current?.reload();
        },
        auditEntity: {
            entityType: 'receivable',
            entityName: t(`${P}.entityName`),
        },
    });
    const handleReceivableAuditBatchSuccess = () => {
        setSelectedRowKeys([]);
        actionRef.current?.reload();
    };

    const receivableToolbarAuditMenus = useMemo(() => {
        const reviewOf = (row: Receivable) => String(row.review_status || '').trim();
        const allowed = (row: Receivable, key: string) => pickCapability(row, key)?.allowed === true;
        const run = (
            records: Receivable[],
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
                onSuccess: handleReceivableAuditBatchSuccess,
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
            (row) => reviewOf(row) !== 'SUBMITTED' && isPendingReviewStatus(reviewOf(row)) && allowed(row, 'approve'),
        );
        const revokeRows = selectedRecordsForBatch.filter((row) => allowed(row, 'revoke_approval'));
        const canSubmit = receivablePerms.canAction?.('submit') ?? false;
        const canApprove = receivablePerms.canAction?.('approve') ?? false;
        const canRevoke = receivablePerms.canAction?.('revoke') ?? false;
        const hasSelection = selectedRecordsForBatch.length > 0;
        const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);
        const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
            [
                {
                    key: 'submit',
                    label: t('common.submit'),
                    disabled: submitDisabled,
                    onClick: () => run(submitRows, 'submit', canSubmit, (id) => receivableService.commitReceivable(id)),
                },
                {
                    key: 'withdraw-submit',
                    label: t(`${P}.toolbar.withdrawSubmit`),
                    disabled: hasSelection && committedRows.length === 0,
                    onClick: () =>
                        run(committedRows, 'withdraw_submit', canSubmit, (id) => receivableService.withdrawReceivable(id)),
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
                            (id) => receivableService.submitReceivableForReview(id),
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
                commit: (id) => receivableService.commitReceivable(id),
                submitReview: (id) => receivableService.submitReceivableForReview(id),
                onSuccess: handleReceivableAuditBatchSuccess,
            },
        );
        const auditItems: UniBatchMenuItem[] = [
            {
                key: 'approve',
                label: t('common.audit'),
                disabled: hasSelection && !(canApprove && approveRows.length > 0),
                onClick: () =>
                    void runReceivableAuditBatch(
                        'approve',
                        approveRows.map((row) => Number(row.id)),
                        approveRows,
                        receivableAuditEnabled,
                    ),
            },
            {
                key: 'withdraw-review',
                label: t(`${P}.toolbar.withdrawReview`),
                disabled: hasSelection && pendingRows.length === 0,
                onClick: () =>
                    run(pendingRows, 'withdraw_submit', canSubmit, (id) => receivableService.withdrawReceivable(id)),
            },
            {
                key: 'revoke',
                label: t(`${P}.toolbar.revoke`),
                disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
                onClick: () =>
                    run(revokeRows, 'revoke_approval', canRevoke, (id) => receivableService.revokeReceivable(id)),
            },
        ];
        return { submitItems, auditItems };
    }, [messageApi, receivablePerms, receivableAuditEnabled, runReceivableAuditBatch, selectedRecordsForBatch, t]);

    useSubmitShortcut(() => {
        commitAfterSaveRef.current = false;
        if (createModalVisible) createFormRef.current?.submit?.();
        else editFormRef.current?.submit?.();
    }, createModalVisible || Boolean(editingRecord));

    const renderReceivableSubmitter = (
        props: { submit?: () => void },
        dom: React.ReactNode,
    ) => [
        ...(Array.isArray(dom) ? [dom[0]] : []),
        <Button
            key="save"
            type="primary"
            onClick={() => {
                commitAfterSaveRef.current = false;
                props.submit?.();
            }}
        >
            {t('common.save')}
        </Button>,
        <Button
            key="commit"
            onClick={() => {
                commitAfterSaveRef.current = true;
                props.submit?.();
            }}
        >
            {t('common.submit')}
        </Button>,
    ];

    useEffect(() => {
    actionRef.current?.reload();
    }, [urlAgingFilters.aging_bucket, urlAgingFilters.overdue_only]);

    const agingFilterDescription = useMemo(() => {
        const parts: string[] = [];
        if (urlAgingFilters.aging_bucket) {
            parts.push(formatAgingBucket(urlAgingFilters.aging_bucket, t));
        }
        if (urlAgingFilters.overdue_only) {
            parts.push(t('app.kuaicaiwu.financeUi.aging.overdueOnly'));
        }
        return parts.join(' / ');
    }, [t, urlAgingFilters.aging_bucket, urlAgingFilters.overdue_only]);

    const openMergeModal = (mode: MergeFinanceMode) => {
        const selected = selectedRecordsForBatch;
        if (selected.length === 0) {
            messageApi.warning(t('app.kuaicaiwu.mergeFinance.needSelection'));
            return;
        }
        const partnerIds = new Set(selected.map((r) => Number(r.customer_id)));
        if (partnerIds.size !== 1) {
            messageApi.error(t('app.kuaicaiwu.mergeFinance.sameCustomerRequired'));
            return;
        }
        const sources: MergeFinanceSourceRow[] = [];
        for (const row of selected) {
            const isInvoice = mode === 'merge_sales_invoice';
            const available = isInvoice
                ? Number(row.remaining_invoice_amount ?? row.total_amount ?? 0)
                : Number(row.remaining_amount ?? 0);
            const pushAllowed = isInvoice
                ? row.capabilities?.push_sales_invoice?.allowed !== false
                : row.capabilities?.push_receipt?.allowed !== false;
            if (!(available > 0) || !pushAllowed) {
                messageApi.error(
                    t('app.kuaicaiwu.mergeFinance.sourceNotEligible', {
                        code: row.receivable_code || row.id,
                    }),
                );
                return;
            }
            sources.push({
                id: Number(row.id),
                code: String(row.receivable_code || row.id),
                partnerId: Number(row.customer_id),
                partnerName: String(row.customer_name || ''),
                availableAmount: available,
            });
        }
        setMergeMode(mode);
        setMergeSources(sources);
        setMergeModalOpen(true);
    };

    const mergeReceiptDisabled =
        !receiptPerms.canCreate ||
        selectedRecordsForBatch.length === 0 ||
        selectedRecordsForBatch.some((r) => isSalesReturnOffsetReceivable(r)) ||
        new Set(selectedRecordsForBatch.map((r) => Number(r.customer_id))).size !== 1;
    const mergeInvoiceDisabled =
        !salesInvoicePerms.canCreate ||
        selectedRecordsForBatch.length === 0 ||
        selectedRecordsForBatch.some((r) => isSalesReturnOffsetReceivable(r)) ||
        new Set(selectedRecordsForBatch.map((r) => Number(r.customer_id))).size !== 1;

    const receivableImportTemplate = useMemo(
        () =>
            buildFactoryImportTemplate(
                t,
                [
                    {
                        field: 'customer',
                        required: true,
                        labelKey: `${P}.import.customerName`,
                        aliases: ['客户名称', '客户'],
                    },
                    {
                        field: 'amount',
                        required: true,
                        labelKey: `${P}.import.amount`,
                        aliases: ['应收金额', '金额'],
                    },
                    { field: 'dueDate', labelKey: `${P}.import.dueDate`, aliases: ['到期日期'] },
                    { field: 'businessDate', labelKey: `${P}.import.businessDate`, aliases: ['业务日期'] },
                    { field: 'notes', labelKey: 'common.remark', aliases: ['备注'] },
                ],
                [
                    t(`${P}.importExample.customerName`),
                    t(`${P}.importExample.amount`),
                    t(`${P}.importExample.dueDate`),
                    t(`${P}.importExample.businessDate`),
                    '',
                ],
            ),
        [t, i18n.language],
    );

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
    }, []);

    const handleCreate = async (values: any) => {
        const today = formatDateTime(dayjs(), 'YYYY-MM-DD');
        const data: ReceivableCreateData = {
            source_type: '手工',
            source_id: 0,
            source_code: '手工',
            customer_id: values.customer_id,
            customer_name: customerOptions.find(o => o.value === values.customer_id)?.label || '',
            total_amount: values.total_amount,
            received_amount: 0,
            remaining_amount: values.total_amount,
            due_date: values.due_date || today,
            business_date: values.business_date || today,
            status: '未收款',
            review_status: '草稿',
            notes: values.notes,
            attachments: normalizeDocumentAttachments(values.attachments),
        };
        const commit = commitAfterSaveRef.current;
        commitAfterSaveRef.current = false;
        try {
            const created = await receivableService.createReceivable(data);
            if (commit && created?.id) {
                try {
                    await receivableService.commitReceivable(created.id);
                } catch (error: any) {
                    messageApi.error(error?.message || t('common.operationFailed'));
                    setCreateSeed(undefined);
                    setCreateModalVisible(false);
                    actionRef.current?.reload();
                    return false;
                }
                messageApi.success(t(`${P}.toolbar.submitted`));
            } else {
                messageApi.success(t('common.createSuccess'));
            }
            setCreateSeed(undefined);
            setCreateModalVisible(false);
            actionRef.current?.reload();
            if (created?.id) {
                navigate(`/apps/kuaicaiwu/finance-management/receivables/${created.id}`);
            }
            return true;
        } catch (error: any) {
            messageApi.error(error?.message || t('common.operationFailed'));
            return false;
        }
    };

    const openEdit = (record: Receivable) => {
        setEditingRecord(record);
    };

    const executeDeleteOne = async (record: Receivable) => {
        try {
            await receivableService.deleteReceivable(record.id);
            messageApi.success(t('common.deleteSuccess'));
            actionRef.current?.reload();
        } catch (error: any) {
            messageApi.error(error?.message || t('common.deleteFailed'));
        }
    };

    const handleUpdate = async (values: any) => {
        if (!editingRecord) return false;
        const today = formatDateTime(dayjs(), 'YYYY-MM-DD');
        try {
            const commit = commitAfterSaveRef.current;
            commitAfterSaveRef.current = false;
            await receivableService.updateReceivable(editingRecord.id, {
                customer_id: values.customer_id,
                customer_name: customerOptions.find((o) => o.value === values.customer_id)?.label || editingRecord.customer_name,
                total_amount: values.total_amount,
                due_date: values.due_date || today,
                business_date: values.business_date || today,
                notes: values.notes,
                attachments: normalizeDocumentAttachments(values.attachments),
            });
            if (commit) {
                await receivableService.commitReceivable(editingRecord.id);
                messageApi.success(t(`${P}.toolbar.submitted`));
            } else {
                messageApi.success(t('common.updateSuccess'));
            }
            setEditingRecord(null);
            actionRef.current?.reload();
            return true;
        } catch (error: any) {
            messageApi.error(error?.message || t('common.updateFailed'));
            return false;
        }
    };

    const resetPullPreview = () => {
        setPullPreviewOpen(false);
        setPullPreviewSourceIds([]);
        setPullPreviewData(null);
        setPullPreviewKind(null);
        pullForm.resetFields();
    };

    const openPullPreview = async (kind: PullPreviewKind, sourceIdsInput: number | number[]) => {
        const sourceIds = (Array.isArray(sourceIdsInput) ? sourceIdsInput : [sourceIdsInput])
            .map((id) => Number(id))
            .filter((id) => Number.isFinite(id) && id > 0);
        if (!sourceIds.length) return;
        setPullPreviewKind(kind);
        setPullPreviewOpen(true);
        setPullPreviewLoading(true);
        setPullPreviewData(null);
        setPullPreviewSourceIds(sourceIds);
        try {
            const data =
                kind === 'sales_order'
                    ? await receivableService.previewPullFromSalesOrder(sourceIds[0])
                    : sourceIds.length === 1
                      ? await receivableService.previewPullFromSalesDelivery(sourceIds[0])
                      : await receivableService.previewPullFromSalesDeliveries(sourceIds);
            setPullPreviewData(data);
        } catch (e: any) {
            messageApi.error(
                e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
            );
            resetPullPreview();
        } finally {
            setPullPreviewLoading(false);
        }
    };

    const isPullReceivableSelectable = useCallback(
        (record: ReceivablePullCandidate) => record.capabilities?.pull_receivable?.allowed !== false,
        [],
    );

    const pullQueryScopeOptions = useMemo(
        () => [
            { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
            { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
        ],
        [t],
    );

    const pullFromSalesOrderQuery = useUniPullQuery<ReceivablePullCandidate>({
        rowKey: 'id',
        selectionType: 'radio',
        scopeOptions: pullQueryScopeOptions,
        defaultScope: 'pullable',
        isRowDisabled: (record) => !isPullReceivableSelectable(record),
        loadData: async (params) => {
            try {
                return await loadFinancePullCandidatePage(
                    params,
                    params.scope,
                    isPullReceivableSelectable,
                    (api) => receivableService.listSalesOrderPullCandidates(api),
                );
            } catch (e: any) {
                messageApi.error(
                    e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message || t(`${P}.loadSourceFailed`),
                );
                return { data: [], total: 0 };
            }
        },
        onConfirm: async (keys, rows) => {
            const selected = rows.find((x) => String(x.id) === String(keys[0]));
            if (!selected?.id) {
                messageApi.warning(t(`${P}.selectSource`, { label: pullFromSalesOrderAction.sourceLabel }));
                return;
            }
            pullFromSalesOrderCloseRef.current?.();
            await openPullPreview('sales_order', selected.id);
        },
    });
    pullFromSalesOrderCloseRef.current = pullFromSalesOrderQuery.closeModal;

    const pullFromSalesDeliveryQuery = useUniPullQuery<ReceivablePullCandidate>({
        rowKey: 'id',
        selectionType: 'checkbox',
        scopeOptions: pullQueryScopeOptions,
        defaultScope: 'pullable',
        isRowDisabled: (record) => !isPullReceivableSelectable(record),
        loadData: async (params) => {
            try {
                return await loadFinancePullCandidatePage(
                    params,
                    params.scope,
                    isPullReceivableSelectable,
                    (api) => receivableService.listSalesDeliveryPullCandidates(api),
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
                messageApi.warning(t(`${P}.selectSource`, { label: pullFromSalesDeliveryAction.sourceLabel }));
                return;
            }
            const customerIds = new Set(
                rows
                    .filter((x) => selectedIds.includes(Number(x.id)))
                    .map((x) => Number(x.customer_id ?? 0))
                    .filter((id) => id > 0),
            );
            if (customerIds.size > 1) {
                messageApi.warning(t('app.kuaicaiwu.receivable.pull.sameCustomerRequired'));
                return;
            }
            pullFromSalesDeliveryCloseRef.current?.();
            await openPullPreview('sales_delivery', selectedIds);
        },
    });
    pullFromSalesDeliveryCloseRef.current = pullFromSalesDeliveryQuery.closeModal;

    const handlePullCreateSubmit = async (values: any) => {
        if (!pullPreviewData || !pullPreviewSourceIds.length || !pullPreviewKind) {
            messageApi.warning(t(`${P}.pullPreviewIncomplete`));
            return false;
        }
        if (pullPreviewData.has_blocking_issues) {
            messageApi.warning(
                receivableCapabilityReasonMessage(pullPreviewData.blocking_reason, t)
                    || t(`${P}.pullPreviewBlocked`),
            );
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
            messageApi.warning(t(`${P}.amountRequired`));
            return false;
        }
        if (totalAmount > maxPush) {
            messageApi.warning(t(`${P}.pullExceedMax`, { max: formatAmount(maxPush) }));
            return false;
        }
        const sourceLabel =
            pullPreviewKind === 'sales_order'
                ? pullFromSalesOrderAction.sourceLabel
                : pullFromSalesDeliveryAction.sourceLabel;
        setPullSubmitting(true);
        try {
            await receivableService.createReceivable({
                source_type: pullPreviewKind,
                source_id: pullPreviewSourceIds[0],
                source_code: pullPreviewData.source_code || '',
                pull_source_type: pullPreviewKind,
                pull_source_id: pullPreviewSourceIds[0],
                pull_source_ids:
                    pullPreviewKind === 'sales_delivery' && pullPreviewSourceIds.length > 1
                        ? pullPreviewSourceIds
                        : undefined,
                customer_id: Number(pullPreviewData.customer_id || 0),
                customer_name: pullPreviewData.customer_name || '',
                total_amount: totalAmount,
                received_amount: 0,
                remaining_amount: totalAmount,
                due_date: formatDateTime(values.due_date || dayjs().add(30, 'day'), 'YYYY-MM-DD'),
                business_date: formatDateTime(values.business_date || dayjs(), 'YYYY-MM-DD'),
                status: '未收款',
                review_status: '草稿',
                notes:
                    String(values.notes ?? '').trim() ||
                    t('app.kuaicaiwu.common.createdFromSourceNote', {
                        source: sourceLabel,
                        code: pullPreviewData.source_code,
                    }),
                attachments: normalizeDocumentAttachments(values.attachments),
            });
            messageApi.success(t(`${P}.pullCreateSuccess`, { target: pullFromSalesOrderAction.targetLabel }));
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

    const pullPreviewMaxPush =
        Number(
            pullPreviewData?.max_push_total ??
                (pullPreviewData?.items || []).reduce(
                    (sum, row) => sum + Number(row.max_push_quantity ?? 0),
                    0,
                ),
        ) || 0;
    const pullPreviewTargetLabel = pullFromSalesOrderAction.targetLabel;

    const pullFormInitialValues = useMemo(() => {
        if (!pullPreviewData || !pullPreviewKind) return undefined;
        const maxPush =
            Number(
                pullPreviewData.max_push_total ??
                    (pullPreviewData.items || []).reduce(
                        (sum, row) => sum + Number(row.max_push_quantity ?? 0),
                        0,
                    ),
            ) || 0;
        const sourceLabel =
            pullPreviewKind === 'sales_order'
                ? pullFromSalesOrderAction.sourceLabel
                : pullFromSalesDeliveryAction.sourceLabel;
        return {
            source_code: pullPreviewData.source_code,
            customer_name: pullPreviewData.customer_name,
            total_amount: maxPush > 0 ? maxPush : undefined,
            due_date: dayjs().add(30, 'day'),
            business_date: dayjs(),
            notes: t('app.kuaicaiwu.common.createdFromSourceNote', {
                source: sourceLabel,
                code: pullPreviewData.source_code,
            }),
        };
    }, [
        pullPreviewData,
        pullPreviewKind,
        pullFromSalesOrderAction.sourceLabel,
        pullFromSalesDeliveryAction.sourceLabel,
        t,
    ]);

    useEffect(() => {
        if (!pullPreviewOpen || pullPreviewLoading || !pullFormInitialValues) return;
        pullForm.setFieldsValue(pullFormInitialValues);
    }, [pullPreviewOpen, pullPreviewLoading, pullFormInitialValues, pullForm]);

    const handlePullPreviewOk = async () => {
        if (pullPreviewLoading || !pullPreviewData) {
            messageApi.warning(t(`${P}.pullPreviewIncomplete`));
            return;
        }
        if (pullPreviewData.has_blocking_issues) {
            messageApi.warning(
                receivableCapabilityReasonMessage(pullPreviewData.blocking_reason, t)
                    || t(`${P}.pullPreviewBlocked`),
            );
            return;
        }
        if (pullPreviewMaxPush <= 0) {
            messageApi.warning(t(`${P}.pullNoReceivableAmount`));
            return;
        }
        try {
            const values = await pullForm.validateFields();
            await handlePullCreateSubmit(values);
        } catch {
            messageApi.warning(t(`${P}.pullFormValidationFailed`));
        }
    };

    const pullTableColumns: ProColumns<ReceivablePullCandidate>[] = useMemo(
        () => [
            { title: t(`${P}.pullCol.sourceCode`), dataIndex: 'code', width: 220, ellipsis: true },
            { title: t('app.kuaicaiwu.common.customer'), dataIndex: 'customer_name', width: 160, ellipsis: true },
            { title: t(`${P}.pullCol.sourceStatus`), dataIndex: 'source_status', width: 100, ellipsis: true },
            { title: t(`${P}.pullCol.sourceDate`), dataIndex: 'source_date', width: 120, ellipsis: true },
            { title: t(`${P}.pullCol.docAmount`), dataIndex: 'amount', valueType: 'money', width: 120, align: 'right' },
        ],
        [t],
    );

    const handleBatchDelete = async (keys: React.Key[]) => {
        try {
            for (const id of keys) {
                await receivableService.deleteReceivable(Number(id));
            }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
            setSelectedRowKeys([]);
    actionRef.current?.reload();
        } catch (error: any) {
            messageApi.error(error?.message || t('common.deleteFailed'));
        }
    };

    const columns: ProColumns<Receivable>[] = useMemo(() => [
        ...financeDocCodePartnerSearchColumns({
            docCodeLabel: t('app.kuaicaiwu.common.code'),
            docCodeField: 'receivable_code',
            partnerLabel: t('app.kuaicaiwu.common.customer'),
            partnerIdField: 'customer_id',
            partnerNameField: 'customer_name',
            partnerOptions: customerOptions,
        }),
        {
            // 有 RemainderFlex：主标识叠列 KeepWidth，禁止再抢 primaryFlex
            title: t('app.kuaicaiwu.common.code'),
            key: 'finance_doc_partner_stacked',
            dataIndex: 'receivable_code',
            width: 240,
            minWidth: 240,
            uniTableKeepWidth: true,
            uniTablePrimaryFlex: false,
            resizable: false,
            fixed: 'left',
            hideInSearch: true,
            sorter: true,
            ellipsis: false,
            render: (_, entity) => (
                <UniTableStackedPrimaryCell
                    primary={String(entity.customer_name ?? '')}
                    secondary={String(entity.receivable_code ?? '')}
                    onSecondaryClick={() =>
                        navigate(`/apps/kuaicaiwu/finance-management/receivables/${entity.id}`)
                    }
                    primaryExtra={
                        (() => {
                            const tags: React.ReactNode[] = [];
                            if (isSalesReturnOffsetReceivable(entity)) {
                                tags.push(
                                    <MarkerTag key="offset" color="geekblue">
                                        {t(`${P}.offsetMarker`)}
                                    </MarkerTag>,
                                );
                            }
                            const refundExec = String(entity.refund_execution_status || '').trim();
                            if (refundExec === '部分退款' || refundExec === '全部退款') {
                                const { label, color } = renderRefundExecutionMarker(refundExec, t);
                                tags.push(
                                    <MarkerTag key="refund" color={color}>
                                        {label}
                                    </MarkerTag>,
                                );
                            }
                            if (tags.length === 0) return null;
                            return <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>{tags}</span>;
                        })()
                    }
                />
            ),
        },
        {
            title: t(`${P}.col.customerName`),
            dataIndex: 'customer_name',
            hideInTable: true,
        },
        {
            title: t(`${P}.col.sourceCode`),
            dataIndex: 'source_code',
            width: 140,
            minWidth: 140,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, record) => (
                <LinkedDocumentCode
                    documentType={record.source_type}
                    documentId={record.source_id}
                    code={record.source_code}
                />
            ),
        },
        {
            title: t(`${P}.col.invoiceStatus`),
            key: 'invoice_status',
            dataIndex: 'invoice_status',
            ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
            hideInSearch: true,
            render: (_, record) => renderReceivableInvoiceStatusTag(record.invoice_status, t),
        },
        {
            title: t(`${P}.col.totalAmount`),
            dataIndex: 'total_amount',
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
            title: t(`${P}.col.receivedAmount`),
            dataIndex: 'received_amount',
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
            title: t(`${P}.col.remainingAmount`),
            dataIndex: 'remaining_amount',
            valueType: 'money',
            align: 'right',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
            render: (_, record) => (
                <span style={{ color: record.remaining_amount > 0 ? 'red' : 'inherit', fontWeight: 'bold' }}>
                    {record.remaining_amount != null
                        ? formatCurrencyAmount(record.remaining_amount)
                        : '-'}
                </span>
            ),
        },
        {
            title: t(`${P}.col.invoicedAmount`),
            dataIndex: 'invoiced_amount',
            valueType: 'money',
            align: 'right',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
        },
        {
            title: t(`${P}.col.remainingInvoiceAmount`),
            dataIndex: 'remaining_invoice_amount',
            valueType: 'money',
            align: 'right',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, record) => (
                <span
                    style={{
                        color: Number(record.remaining_invoice_amount ?? 0) > 0 ? '#1677ff' : 'inherit',
                        fontWeight: Number(record.remaining_invoice_amount ?? 0) > 0 ? 'bold' : 'normal',
                    }}
                >
                    {record.remaining_invoice_amount != null
                        ? formatCurrencyAmount(record.remaining_invoice_amount)
                        : '-'}
                </span>
            ),
        },
        {
            title: t(`${P}.col.paymentTerms`),
            dataIndex: 'payment_terms',
            width: 140,
            minWidth: 140,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            ellipsis: true,
            render: (_, record) => record.payment_terms || '-',
        },
        {
            title: t('app.kuaicaiwu.common.businessDate'),
            key: 'finance_business_date',
            dataIndex: 'business_date',
            valueType: 'date',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
        },
        {
            title: t('app.kuaicaiwu.common.businessDate'),
            dataIndex: 'business_date_range',
            valueType: 'dateRange',
            hideInTable: true,
            order: 20,
        },
        {
            title: t('app.kuaicaiwu.common.dueDate'),
            key: 'finance_due_date',
            dataIndex: 'due_date',
            valueType: 'date',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
        },
        {
            title: t('app.kuaicaiwu.common.dueDate'),
            dataIndex: 'due_date_range',
            valueType: 'dateRange',
            hideInTable: true,
            order: 21,
        },
        {
            title: t('common.status'),
            dataIndex: 'status',
            hideInTable: true,
            order: 22,
            valueEnum: buildReceivableStatusEnum(t),
        },
        {
            title: t('app.kuaicaiwu.common.reviewStatus'),
            dataIndex: 'review_status',
            hideInTable: true,
            order: 23,
            valueEnum: buildReviewStatusEnum(t),
        },
        {
            title: t('app.kuaizhizao.salesManagement.pushProgress.title'),
            dataIndex: 'receipt_push_progress',
            ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
            render: (_, record) => {
                const percent = receivableReceiptPushPercent(record.received_amount, record.total_amount);
                return (
                    <DocumentPushProgressBar
                        percent={percent}
                        tooltip={t('app.kuaizhizao.salesManagement.pushProgress.percentOnly', {
                            percent: Math.round(percent),
                        })}
                    />
                );
            },
        },
        {
            title: t(`${P}.col.invoicePushProgress`),
            dataIndex: 'invoice_push_progress',
            ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
            render: (_, record) => {
                const percent = receivableInvoicePushPercent(record.invoiced_amount, record.total_amount);
                return (
                    <DocumentPushProgressBar
                        percent={percent}
                        tooltip={t(`${P}.col.invoicePushProgressTooltip`, {
                            percent: Math.round(percent),
                        })}
                    />
                );
            },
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
        ...financeDocCreatedUpdatedColumns<Receivable>(t),
        ...(receivableAuditColumn ? [receivableAuditColumn] : []),
        {
            title: t('app.kuaicaiwu.common.lifecycle'),
            key: 'lifecycle',
            dataIndex: 'lifecycle_stage',
            fixed: 'right',
            hideInSearch: true,
            render: (_, record) => {
                const lc = getReceivableLifecycle(record as unknown as Record<string, unknown>, t);
                return (
                    <UniLifecycle
                        percent={lc.percent}
                        stageName={lc.stageName}
                        status={lc.status}
                        subStages={lc.subStages}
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
                    <Button
                        key="det"
                        {...rowActionKind('read')}
                        onClick={() => navigate(`/apps/kuaicaiwu/finance-management/receivables/${record.id}`)}
                    />,
                ];
                if (
                    !isSalesReturnOffsetReceivable(record) &&
                    record.remaining_amount > 0 &&
                    record.capabilities?.push_receipt?.allowed !== false &&
                    receiptPerms.canCreate
                ) {
                    acts.push(
                        <Button
                            key="pay"
                            {...rowActionCollectReceipt('skip')}
                            onClick={() =>
                                navigate(`/apps/kuaicaiwu/finance-management/receipts`, {
                                    state: { pullReceivableId: record.id },
                                })
                            }
                        />,
                    );
                }
                if (
                    !isSalesReturnOffsetReceivable(record) &&
                    record.capabilities?.push_sales_invoice?.allowed !== false &&
                    Number(record.remaining_invoice_amount ?? record.total_amount ?? 0) > 0 &&
                    salesInvoicePerms.canCreate
                ) {
                    acts.push(
                        <Button
                            key="invoice"
                            {...rowActionIssueInvoice('create')}
                            onClick={() =>
                                navigate('/apps/kuaicaiwu/finance-management/sales-invoices', {
                                    state: { pullReceivableId: record.id },
                                })
                            }
                        />,
                    );
                }
                if (canCorrectReceivableRow(record) && receivablePerms.canUpdate) {
                    acts.push(
                        <Button
                            key="ed"
                            {...rowActionKind('update')}
                            onClick={() => openEdit(record)}
                        />,
                    );
                }
                return acts;
            },
        },
    ], [t, navigate, customerOptions, receiptPerms, salesInvoicePerms, receivablePerms, receivableAuditColumn]);

    const alignedReceivableColumns = useMemo(
        () => alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK),
        [columns],
    );

    const refreshReceivableFilterAmountTotals = useCallback(
        async (listParams: Record<string, string | number | boolean | undefined>, total: number) => {
            const requestId = ++receivableAmountTotalsRequestRef.current;
            if (total <= 0) {
                setReceivableFilterAmountTotals(
                    sumNumericFieldsFromRows([], [...RECEIVABLE_LIST_AMOUNT_SUMMARY_FIELDS]),
                );
                return;
            }
            try {
                const items = await fetchAllListItems((p) =>
                    receivableService.listReceivables({
                        ...listParams,
                        skip: p.skip,
                        limit: p.limit,
                    }),
                );
                if (requestId !== receivableAmountTotalsRequestRef.current) return;
                setReceivableFilterAmountTotals(
                    sumNumericFieldsFromRows(
                        items as Record<string, unknown>[],
                        [...RECEIVABLE_LIST_AMOUNT_SUMMARY_FIELDS],
                    ),
                );
            } catch {
                if (requestId !== receivableAmountTotalsRequestRef.current) return;
                setReceivableFilterAmountTotals(undefined);
            }
        },
        [],
    );

    const receivableTableSummary = useMemo(
        () =>
            buildUniReportSummaryFooter({
                columns: alignedReceivableColumns,
                summaryFields: [...RECEIVABLE_LIST_AMOUNT_SUMMARY_FIELDS],
                pageData: tableRows as Record<string, unknown>[],
                globalSummary: receivableFilterAmountTotals,
            }),
        [alignedReceivableColumns, tableRows, receivableFilterAmountTotals],
    );

    return (
        <>
        <ListPageTemplate>
            {(urlAgingFilters.aging_bucket || urlAgingFilters.overdue_only) ? (
                <Alert
                    type="info"
                    showIcon
                    closable={{ onClose: () => setSearchParams({}) }}
                    style={{ marginBottom: 16 }}
                    title={t('app.kuaicaiwu.financeUi.aging.listFilterActive', {
                        filter: agingFilterDescription,
                    })}
                />
            ) : null}
            <UniTable<Receivable>
                headerTitle={t(`${P}.pageTitle`)}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.receivable)}
                actionRef={actionRef}
                columns={alignedReceivableColumns}
                columnPersistenceId="apps.kuaicaiwu.pages.finance-management.receivables.list-v9"
                summary={receivableTableSummary}
                request={async (params, sort, _filter, searchFormValues) => {
                    const { current, pageSize } = params;
                    const listParams = resolveReceivableListParams(searchFormValues, sort, urlAgingFilters);
                    lastListParamsRef.current = listParams;
                    const apiParams: ReceivableListParams = {
                        skip: ((current || 1) - 1) * (pageSize || 20),
                        limit: pageSize || 20,
                        ...listParams,
                    };

                    try {
                        const res = await receivableService.listReceivables(apiParams);
                        void refreshReceivableFilterAmountTotals(listParams, res.total ?? 0);
                        return {
                            data: res.items || [],
                            total: res.total || 0,
                            success: true,
                        };
                    } catch (error: any) {
                        messageApi.error(error?.message || t('app.kuaicaiwu.common.loadListFailed'));
                        return { data: [], total: 0, success: false };
                    }
                }}
                skipFuzzyPinyinClientFilter
                pinnedTabsField={FINANCE_DOC_PINNED_STATUS_FIELD}
                rowKey="id"
                showCreateButton={false}
                createButtonText={t(`${P}.createTitle`)}
                onCreate={() => {
                    setCreateSeed(undefined);
                    setCreateModalVisible(true);
                }}
                toolBarRender={() => [
                    <UniPullCreateToolbar
                        key="create-receivable-with-pull"
                        createIcon={<PlusOutlined />}
                        createLabel={t(`${P}.createTitle`)}
                        onCreate={() => {
                            setCreateSeed(undefined);
                            setCreateModalVisible(true);
                        }}
                        menuItems={[
                            ...buildKuaicaiwuPullCreateMenuItems([
                            {
                                key: 'pull-from-sales-order',
                                actionKey: 'receivable.pull_from_sales_order',
                                onClick: () => {
                                    pullFromSalesOrderQuery.openModal();
                                },
                            },
                            {
                                key: 'pull-from-sales-delivery',
                                actionKey: 'receivable.pull_from_sales_delivery',
                                onClick: () => {
                                    pullFromSalesDeliveryQuery.openModal();
                                },
                            },
                            ]),
                            { key: 'copy-divider', type: 'divider' },
                            {
                                key: 'copy-selected',
                                label: t(`${P}.copySelectedCreate`),
                                disabled:
                                    selectedRecordsForBatch.length !== 1
                                    || isSalesReturnOffsetReceivable(selectedRecordsForBatch[0]),
                                onClick: () => {
                                    const row = selectedRecordsForBatch[0];
                                    if (!row || isSalesReturnOffsetReceivable(row)) return;
                                    setCreateSeed({
                                        customer_id: row.customer_id,
                                        total_amount: row.total_amount,
                                        business_date: dayjs(),
                                        due_date: row.due_date ? dayjs(row.due_date) : dayjs().add(30, 'day'),
                                        notes: row.notes,
                                    });
                                    setCreateModalVisible(true);
                                },
                            },
                        ]}
                    />,
                ]}
                toolBarActions={[
                    <UniBatchMenuButton
                        key="receivable-submit"
                        selectedRowKeys={selectedRowKeys}
                        menuItems={receivableToolbarAuditMenus.submitItems}
                        buttonText={t('common.submit')}
                    />,
                    <UniBatchMenuButton
                        key="receivable-audit"
                        selectedRowKeys={selectedRowKeys}
                        menuItems={receivableToolbarAuditMenus.auditItems}
                        buttonText={t('components.uniAction.audit')}
                    />,
                ]}
                enableRowSelection
                rowSelectionGetCheckboxProps={(record) => ({
                    disabled: isSalesReturnOffsetReceivable(record),
                })}
                selectedRowKeys={selectedRowKeys}
                onRowSelectionChange={setSelectedRowKeys}
                onTableDataChange={setTableRows}
                showDeleteButton
                deleteButtonText={t('common.delete')}
                onDelete={handleBatchDelete}
                deleteConfirmTitle={t('app.kuaicaiwu.common.confirmBatchDelete')}
                deleteConfirmDescription={(count) => t(`${P}.deleteConfirm`, { count })}
                toolBarActionsAfterDelete={[
                    <Button
                        key="merge-receipt"
                        size="medium"
                        disabled={mergeReceiptDisabled}
                        onClick={() => openMergeModal('merge_receipt')}
                    >
                        {t('app.kuaicaiwu.mergeFinance.mergeReceipt')}
                    </Button>,
                    <Button
                        key="merge-sales-invoice"
                        size="medium"
                        disabled={mergeInvoiceDisabled}
                        onClick={() => openMergeModal('merge_sales_invoice')}
                    >
                        {t('app.kuaicaiwu.mergeFinance.mergeSalesInvoice')}
                    </Button>,
                ]}
                showAdvancedSearch={true}
                showImportButton
                onImport={async (data) => {
                    if (!data || data.length < 2) {
                        messageApi.warning(t('app.kuaicaiwu.common.importEmpty'));
                        return;
                    }
                    const headers = (data[0] || []).map((h: any) => String(h || '').trim());
                    const headerIndexMap = resolveFactoryImportHeaderIndexMap(
                        headers,
                        receivableImportTemplate.importHeaderMap,
                    );
                    if (headerIndexMap.customer === undefined || headerIndexMap.amount === undefined) {
                        messageApi.error(t(`${P}.importHeaderError`));
                        return;
                    }
                    const items: ReceivableCreateData[] = [];
                    const importRows = data.slice(2).filter((row: any[]) =>
                        row?.some((c: any) => c != null && String(c).trim() !== ''),
                    );
                    for (const row of importRows) {
                        const custLabel = String(row[headerIndexMap.customer] ?? '').trim();
                        const custOpt = customerOptions.find(o => (o.label || '').trim() === custLabel) ?? customerOptions.find(o => (o.label || '').includes(custLabel));
                        const custId = custOpt?.value;
                        const amount = Number(row[headerIndexMap.amount]) || 0;
                        if (!custId || amount <= 0) continue;
                        const today = formatDateTime(dayjs(), 'YYYY-MM-DD');
                        const dueDate =
                            headerIndexMap.dueDate !== undefined && row[headerIndexMap.dueDate]
                                ? formatDateTime(row[headerIndexMap.dueDate], 'YYYY-MM-DD')
                                : today;
                        const bizDate =
                            headerIndexMap.businessDate !== undefined && row[headerIndexMap.businessDate]
                                ? formatDateTime(row[headerIndexMap.businessDate], 'YYYY-MM-DD')
                                : today;
                        items.push({
                            source_type: '手工',
                            source_id: 0,
                            source_code: '手工',
                            customer_id: custId,
                            customer_name: custOpt?.label || custLabel,
                            total_amount: amount,
                            received_amount: 0,
                            remaining_amount: amount,
                            due_date: dueDate,
                            business_date: bizDate,
                            notes:
                              headerIndexMap.notes !== undefined && row[headerIndexMap.notes]
                                ? String(row[headerIndexMap.notes]).trim() || undefined
                                : undefined,
                            status: '未收款',
                            review_status: '草稿',
                        });
                    }
                    if (items.length === 0) {
                        messageApi.warning(t('app.kuaicaiwu.common.importNoValidRows'));
                        return;
                    }
                    const result = await importInChunksViaPerItemCreate({
                        items,
                        createOne: async (item, _index) => receivableService.createReceivable(item),
                        title: t(`${P}.importTitle`),
                        chunkSize: 100,
                        concurrency: 4,
                    });
                    if (result.successCount > 0) {
                        messageApi.success(t(`${P}.importSuccess`, { count: result.successCount }));
    actionRef.current?.reload();
                    }
                    if (result.failureCount > 0) {
                        messageApi.warning(t('app.kuaicaiwu.common.importPartialFail', { count: result.failureCount }));
                    }
                }}
                importHeaders={receivableImportTemplate.importHeaders}
                importExampleRow={receivableImportTemplate.importExampleRow}
                importColumnOptions={receivableImportTemplate.importColumnOptions}
                importFieldMap={receivableImportTemplate.importHeaderMap}
                showExportButton
                onExport={async (type, keys, pageData) => {
                    try {
                        let items: Receivable[] =
                            type === 'currentPage' && pageData?.length
                                ? pageData
                                : await fetchAllListItems((p) =>
                                      receivableService.listReceivables({
                                          ...p,
                                          ...lastListParamsRef.current,
                                      }),
                                  );
                        if (type === 'selected' && keys?.length) {
                            items = items.filter((d: Receivable) => d.id != null && keys.includes(d.id));
                        }
                        if (items.length === 0) {
                            messageApi.warning(t('common.exportNoData'));
                            return;
                        }
                        await downloadRecordsAsXlsx(
                          items as Array<Record<string, unknown>>,
                          `receivables-${todaySiteDateString()}.xlsx`,
                        );
                        messageApi.success(t('common.exportCountSuccess', { count: items.length }));
                    } catch (error: any) {
                        messageApi.error(error?.message || t('common.exportFailed'));
                    }
                }}
            />

            <UniPullQueryModal<ReceivablePullCandidate>
                open={pullFromSalesOrderQuery.open}
                title={pullFromSalesOrderAction.label}
                onCancel={pullFromSalesOrderQuery.closeModal}
                onOk={() => {
                    void pullFromSalesOrderQuery.handleConfirm();
                }}
                rowKey="id"
                columns={pullTableColumns}
                dataSource={pullFromSalesOrderQuery.dataSource}
                loading={pullFromSalesOrderQuery.loading}
                confirmLoading={pullFromSalesOrderQuery.confirmLoading}
                selectionType={pullFromSalesOrderQuery.selectionType}
                selectedRowKeys={pullFromSalesOrderQuery.selectedRowKeys}
                selectedRows={pullFromSalesOrderQuery.selectedRows}
                onSelectedRowKeysChange={pullFromSalesOrderQuery.handleSelectedRowKeysChange}
                isRowDisabled={pullFromSalesOrderQuery.isRowDisabled}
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
                okText={t('common.next')}
            />

            <UniPullQueryModal<ReceivablePullCandidate>
                open={pullFromSalesDeliveryQuery.open}
                title={pullFromSalesDeliveryAction.label}
                onCancel={pullFromSalesDeliveryQuery.closeModal}
                onOk={() => {
                    void pullFromSalesDeliveryQuery.handleConfirm();
                }}
                rowKey="id"
                columns={pullTableColumns}
                dataSource={pullFromSalesDeliveryQuery.dataSource}
                loading={pullFromSalesDeliveryQuery.loading}
                confirmLoading={pullFromSalesDeliveryQuery.confirmLoading}
                selectionType={pullFromSalesDeliveryQuery.selectionType}
                selectedRowKeys={pullFromSalesDeliveryQuery.selectedRowKeys}
                selectedRows={pullFromSalesDeliveryQuery.selectedRows}
                onSelectedRowKeysChange={pullFromSalesDeliveryQuery.handleSelectedRowKeysChange}
                isRowDisabled={pullFromSalesDeliveryQuery.isRowDisabled}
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
                okText={t('common.next')}
            />

            <Modal
                title={
                    pullPreviewKind === 'sales_delivery'
                        ? pullFromSalesDeliveryAction.label
                        : pullFromSalesOrderAction.label
                }
                open={pullPreviewOpen}
                destroyOnHidden
                width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
                onCancel={resetPullPreview}
                okText={pullPreviewTargetLabel}
                cancelText={t('common.cancel')}
                confirmLoading={pullSubmitting}
                onOk={() => {
                    void handlePullPreviewOk();
                }}
                okButtonProps={{
                    disabled:
                        pullPreviewLoading ||
                        !pullPreviewData ||
                        !!pullPreviewData?.has_blocking_issues ||
                        pullPreviewMaxPush <= 0,
                }}
            >
                {pullPreviewLoading ? (
                    <div style={{ minHeight: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                        <Spin />
                        <div style={{ color: 'var(--ant-color-primary)' }}>{t('app.kuaizhizao.salesOrder.loadingPreview')}</div>
                    </div>
                ) : pullPreviewData ? (
                    <div>
                        <p style={{ marginBottom: 12, fontWeight: 500 }}>{pullPreviewData.summary}</p>
                        {pullPreviewData.has_blocking_issues && pullPreviewData.blocking_reason ? (
                            <Alert
                                type="warning"
                                showIcon
                                style={{ marginBottom: 12 }}
                                title={receivableCapabilityReasonMessage(pullPreviewData.blocking_reason, t)}
                            />
                        ) : null}
                        {pullPreviewData.items?.length > 0 ? (
                            <Table
                                size="small"
                                dataSource={pullPreviewData.items}
                                rowKey={(row) => String(row.item_id)}
                                pagination={false}
                                scroll={{ x: 840 }}
                                columns={[
                                    { title: t(`${P}.pull.col.sourceCode`), dataIndex: 'source_code', width: 140, ellipsis: true },
                                    { title: t('app.kuaicaiwu.common.customer'), dataIndex: 'customer_name', width: 140, ellipsis: true },
                                    {
                                        title: t(`${P}.pull.col.docAmount`),
                                        dataIndex: 'quantity',
                                        width: 110,
                                        align: 'right',
                                        render: (v: number) => formatPullMoney(v),
                                    },
                                    {
                                        title: t(`${P}.pull.col.receivableAmount`),
                                        dataIndex: 'pushed_quantity',
                                        width: 110,
                                        align: 'right',
                                        render: (v: number) => formatPullMoney(v),
                                    },
                                    {
                                        title: t(`${P}.pull.col.prepaidOffset`),
                                        dataIndex: 'prepaid_offset',
                                        width: 110,
                                        align: 'right',
                                        render: (v: number) => formatPullMoney(v),
                                    },
                                    {
                                        title: t(`${P}.pull.col.receivableableAmount`),
                                        dataIndex: 'max_push_quantity',
                                        width: 110,
                                        align: 'right',
                                        render: (v: number) => formatPullMoney(v),
                                    },
                                ]}
                            />
                        ) : (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.purchaseReturn.pull.previewNoLines')} />
                        )}
                        {pullPreviewData.tip ? (
                            <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 16 }}>
                                {pullPreviewData.tip}
                            </Typography.Paragraph>
                        ) : null}
                        {!pullPreviewData.has_blocking_issues && pullPreviewMaxPush > 0 ? (
                            <ProForm
                                key={`pull-receivable-${pullPreviewKind}-${pullPreviewSourceIds.join('-')}`}
                                form={pullForm}
                                initialValues={pullFormInitialValues}
                                submitter={false}
                                onFinish={handlePullCreateSubmit}
                                layout="vertical"
                                {...financeFormGridProps}
                            >
                                <ProFormText name="source_code" label={t(`${P}.pullCol.sourceCode`)} readonly colProps={financeColHalf} />
                                <ProFormText name="customer_name" label={t('app.kuaicaiwu.common.customer')} readonly colProps={financeColHalf} />
                                <ProFormMoney
                                    name="total_amount"
                                    label={t(`${P}.col.amount`)}
                                    min={0.01}
                                    max={pullPreviewMaxPush}
                                    rules={[{ required: true, message: t(`${P}.amountRequired`) }]}
                                    colProps={financeColFull}
                                />
                                <ProFormDatePicker
                                    name="business_date"
                                    label={t('app.kuaicaiwu.common.businessDate')}
                                    fieldProps={{ style: { width: '100%' } }}
                                    colProps={financeColHalf}
                                />
                                <ProFormDatePicker
                                    name="due_date"
                                    label={t('app.kuaicaiwu.common.dueDate')}
                                    rules={[{ required: true }]}
                                    colProps={financeColHalf}
                                    fieldProps={buildFutureDateShortcutFieldProps({
                                        getForm: () => pullForm,
                                        fieldName: 'due_date',
                                        baseFieldName: 'business_date',
                                        t,
                                    })}
                                />
                                <ProFormTextArea name="notes" label={t('common.remark')} colProps={financeColFull} />
                                <DocumentAttachmentsField category="receivable_attachments" />
                            </ProForm>
                        ) : null}
                    </div>
                ) : null}
            </Modal>

            <ModalForm
                key={createSeed ? 'create-receivable-copy' : 'create-receivable'}
                title={t(`${P}.createTitle`)}
                open={createModalVisible}
                onOpenChange={(open) => {
                    setCreateModalVisible(open);
                    if (!open) setCreateSeed(undefined);
                }}
                initialValues={createSeed}
                onFinish={handleCreate}
                formRef={createFormRef}
                submitter={{ render: renderReceivableSubmitter }}
                width={MODAL_CONFIG.STANDARD_WIDTH}
                {...financeFormGridProps}
            >
                <ProFormSelect
                    name="customer_id"
                    label={t('app.kuaicaiwu.common.customer')}
                    options={customerOptions}
                    rules={[{ required: true, message: t('app.kuaicaiwu.common.selectCustomer') }]}
                    placeholder={t('app.kuaicaiwu.common.selectCustomer')}
                    colProps={financeColHalf}
                />
                <ProFormMoney
                    name="total_amount"
                    label={t(`${P}.col.amount`)}
                    min={0.01}
                    rules={[{ required: true }]}
                    colProps={financeColHalf}
                />
                <ProFormDatePicker
                    name="business_date"
                    label={t('app.kuaicaiwu.common.businessDate')}
                    fieldProps={{ style: { width: '100%' } }}
                    colProps={financeColHalf}
                />
                <ProFormDatePicker
                    name="due_date"
                    label={t('app.kuaicaiwu.common.dueDate')}
                    rules={[{ required: true }]}
                    colProps={financeColHalf}
                    fieldProps={buildFutureDateShortcutFieldProps({
                        getForm: () => createFormRef.current,
                        fieldName: 'due_date',
                        baseFieldName: 'business_date',
                        t,
                    })}
                />
                <ProFormTextArea name="notes" label={t('common.remark')} colProps={financeColFull} />
                <DocumentAttachmentsField category="receivable_attachments" />
            </ModalForm>

            <ModalForm
                key={editingRecord ? `edit-receivable-${editingRecord.id}` : 'edit-receivable'}
                title={t(`${P}.editTitle`)}
                open={Boolean(editingRecord)}
                formRef={editFormRef}
                submitter={{ render: renderReceivableSubmitter }}
                onOpenChange={(open) => {
                    if (!open) setEditingRecord(null);
                }}
                initialValues={
                    editingRecord
                        ? {
                              customer_id: editingRecord.customer_id,
                              total_amount: editingRecord.total_amount,
                              business_date: editingRecord.business_date
                                  ? dayjs(editingRecord.business_date)
                                  : dayjs(),
                              due_date: editingRecord.due_date ? dayjs(editingRecord.due_date) : undefined,
                              notes: editingRecord.notes,
                          }
                        : undefined
                }
                onFinish={handleUpdate}
                width={MODAL_CONFIG.STANDARD_WIDTH}
                {...financeFormGridProps}
            >
                <ProFormSelect
                    name="customer_id"
                    label={t('app.kuaicaiwu.common.customer')}
                    options={customerOptions}
                    rules={[{ required: true, message: t('app.kuaicaiwu.common.selectCustomer') }]}
                    placeholder={t('app.kuaicaiwu.common.selectCustomer')}
                    colProps={financeColHalf}
                />
                <ProFormMoney
                    name="total_amount"
                    label={t(`${P}.col.amount`)}
                    min={0.01}
                    rules={[{ required: true }]}
                    colProps={financeColHalf}
                />
                <ProFormDatePicker
                    name="business_date"
                    label={t('app.kuaicaiwu.common.businessDate')}
                    fieldProps={{ style: { width: '100%' } }}
                    colProps={financeColHalf}
                />
                <ProFormDatePicker
                    name="due_date"
                    label={t('app.kuaicaiwu.common.dueDate')}
                    rules={[{ required: true }]}
                    colProps={financeColHalf}
                />
                <ProFormTextArea name="notes" label={t('common.remark')} colProps={financeColFull} />
                <DocumentAttachmentsField category="receivable_attachments" />
            </ModalForm>

            <MergeFinanceDocsModal
                open={mergeModalOpen}
                mode={mergeMode}
                sources={mergeSources}
                onOpenChange={setMergeModalOpen}
                onSuccess={() => {
                    setSelectedRowKeys([]);
    actionRef.current?.reload();
                }}
            />
        </ListPageTemplate>
        {receivableAuditModal}
        </>
    );
};

export default ReceivableList;
