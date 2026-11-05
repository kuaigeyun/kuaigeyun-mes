import { formatCurrencyAmount, formatAmount } from '../../../../../utils/format';
import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  rowActionKind,
  rowActionPickSettlement,
  rowActionMatchSettlement,
} from '../../../../../components/uni-action';
import type { ActionType } from '@ant-design/pro-components';
import { ProColumns } from '@ant-design/pro-components';
import { Modal, message, Space, InputNumber, Divider, Typography, Row, Col, Alert, Button, Spin, Table, Empty } from 'antd';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import { UniTable } from '../../../../../components/uni-table';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MultiTabListPageTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import { settlementService, type SettlementPreview } from '../../../services/finance/settlement';
import { receivableService } from '../../../services/finance/receivable';
import { receiptService } from '../../../services/finance/receipt';
import { payableService } from '../../../services/finance/payable';
import { paymentService } from '../../../services/finance/payment';
import type { ReceivableListParams } from '../../../types/finance/receivable';
import type { PayableListParams } from '../../../types/finance/payable';
import type { ReceiptListParams } from '../../../services/finance/receipt';
import type { PaymentListParams } from '../../../services/finance/payment';
import type { SettlementRecord } from '../../../types/finance/settlement';
import {
  financeDocCodePartnerSearchColumns,
  financeDocCreatedUpdatedColumns,
  resolvePayableListParams,
  resolvePaymentListParams,
  resolveReceiptListParams,
  resolveReceivableListParams,
  resolveSettlementHistoryListParams,
} from '../../../utils/financeListCore';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { settlementCapabilityReasonMessage } from '../../../utils/settlementCapabilityMessages';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  referenceDisplayToIdOptions,
  searchReferenceDisplay,
} from '../../../../../utils/referenceDisplay';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';

const P = 'app.kuaicaiwu.settlement';
const SETTLEMENT_RESOURCE = 'kuaicaiwu:settlement';
const C = 'app.kuaicaiwu.common';

/** 半宽选单无备注列：编号叠列唯一 RemainderFlex，吃掉视口余量、避免假横滚 */
const SETTLEMENT_PICK_STACKED_REMAINDER = {
  minWidth: 160,
  uniTableRemainderFlex: true,
  uniTablePrimaryFlex: true,
  resizable: false,
  ellipsis: false,
} as const;

const formatSettleMoney = (value: number) =>
  formatCurrencyAmount(value || 0);

const parsePositiveInt = (raw: string | null): number | null => {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const SettlementPage: React.FC = () => {
  const { t } = useTranslation();
  const amountDecimals = useNumericPrecisionPlaces('amount');
  const [searchParams, setSearchParams] = useSearchParams();
  const settlementPerms = useResourcePermissions(SETTLEMENT_RESOURCE);
  const receivableActionRef = useRef<ActionType>();
  const receiptActionRef = useRef<ActionType>();
  const payableActionRef = useRef<ActionType>();
  const paymentActionRef = useRef<ActionType>();
  const historyActionRef = useRef<ActionType>();
  const [activeTab, setActiveTab] = useState(() => {
    const tab = searchParams.get('tab');
    const paymentId = parsePositiveInt(searchParams.get('paymentId'));
    const receiptId = parsePositiveInt(searchParams.get('receiptId'));
    const remediation = searchParams.get('remediation') === '1';
    if (tab === 'history') return 'history';
    if (tab === 'payable' && (remediation || paymentId != null)) return 'payable';
    if (tab === 'receivable' && (remediation || receiptId != null)) return 'receivable';
    if (paymentId != null) return 'payable';
    if (receiptId != null) return 'receivable';
    return 'history';
  });
  const [focusSupplierId, setFocusSupplierId] = useState<number | null>(() =>
    parsePositiveInt(searchParams.get('supplierId')),
  );
  const [focusCustomerId, setFocusCustomerId] = useState<number | null>(() =>
    parsePositiveInt(searchParams.get('customerId')),
  );
  const [focusPaymentId, setFocusPaymentId] = useState<number | null>(() =>
    parsePositiveInt(searchParams.get('paymentId')),
  );
  const [focusReceiptId, setFocusReceiptId] = useState<number | null>(() =>
    parsePositiveInt(searchParams.get('receiptId')),
  );
  const [focusPaymentCode, setFocusPaymentCode] = useState<string>('');
  const [focusReceiptCode, setFocusReceiptCode] = useState<string>('');
  const [selectedReceivable, setSelectedReceivable] = useState<Record<string, unknown> | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<Record<string, unknown> | null>(null);
  const [selectedPayable, setSelectedPayable] = useState<Record<string, unknown> | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<Record<string, unknown> | null>(null);
  const selectedReceivableRef = useRef<Record<string, unknown> | null>(null);
  const selectedPayableRef = useRef<Record<string, unknown> | null>(null);
  const receivableRowsRef = useRef<Record<string, unknown>[]>([]);
  const payableRowsRef = useRef<Record<string, unknown>[]>([]);
  selectedReceivableRef.current = selectedReceivable;
  selectedPayableRef.current = selectedPayable;
  const [settleAmount, setSettleAmount] = useState<number>(0);
  const [arPreviewLoading, setArPreviewLoading] = useState(false);
  const [arPreviewData, setArPreviewData] = useState<SettlementPreview | null>(null);
  const [apPreviewLoading, setApPreviewLoading] = useState(false);
  const [apPreviewData, setApPreviewData] = useState<SettlementPreview | null>(null);
  const [settleSubmitting, setSettleSubmitting] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const remediationMode =
    searchParams.get('remediation') === '1' ||
    focusPaymentId != null ||
    focusReceiptId != null;

  const searchCustomers = useCallback(async ({ keyWords }: { keyWords?: string }) => {
    const res = await searchReferenceDisplay({
      resource: 'master-data:supply-chain:customer',
      hostResource: SETTLEMENT_RESOURCE,
      keyword: keyWords?.trim() || undefined,
      pageSize: 20,
    });
    return referenceDisplayToIdOptions(res.items);
  }, []);

  const searchSuppliers = useCallback(async ({ keyWords }: { keyWords?: string }) => {
    const res = await searchReferenceDisplay({
      resource: 'master-data:supply-chain:supplier',
      hostResource: SETTLEMENT_RESOURCE,
      keyword: keyWords?.trim() || undefined,
      pageSize: 20,
    });
    return referenceDisplayToIdOptions(res.items);
  }, []);

  useEffect(() => {
    if (!remediationMode && (activeTab === 'payable' || activeTab === 'receivable')) {
      setActiveTab('history');
    }
  }, [remediationMode, activeTab]);

  useEffect(() => {
    let cancelled = false;
    const loadFocusDocs = async () => {
      if (focusPaymentId) {
        try {
          const payment = await paymentService.getPayment(focusPaymentId);
          if (cancelled) return;
          if (Number(payment.unsettled_amount ?? 0) <= 0) {
            message.info(t(`${P}.focusDocAlreadySettled`));
            setFocusPaymentId(null);
            setFocusPaymentCode('');
          } else {
            setFocusPaymentCode(String(payment.payment_code || ''));
            if (!focusSupplierId && payment.supplier_id != null) {
              setFocusSupplierId(Number(payment.supplier_id));
            }
          }
        } catch {
          if (!cancelled) {
            setFocusPaymentId(null);
            setFocusPaymentCode('');
          }
        }
      }
      if (focusReceiptId) {
        try {
          const receipt = await receiptService.getReceipt(focusReceiptId);
          if (cancelled) return;
          if (Number(receipt.unsettled_amount ?? 0) <= 0) {
            message.info(t(`${P}.focusDocAlreadySettled`));
            setFocusReceiptId(null);
            setFocusReceiptCode('');
          } else {
            setFocusReceiptCode(String(receipt.receipt_code || ''));
            if (!focusCustomerId && receipt.customer_id != null) {
              setFocusCustomerId(Number(receipt.customer_id));
            }
          }
        } catch {
          if (!cancelled) {
            setFocusReceiptId(null);
            setFocusReceiptCode('');
          }
        }
      }
    };
    void loadFocusDocs();
    return () => {
      cancelled = true;
    };
    // 仅随入口单据 ID 解析一次上下文
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPaymentId, focusReceiptId]);

  const tableOnlyViewTypes = ['table'] as const;

  const arPreviewOpen = !!(selectedReceivable && selectedReceipt);
  const apPreviewOpen = !!(selectedPayable && selectedPayment);
  const arMaxSettle = Number(arPreviewData?.max_settle_quantity ?? 0);
  const apMaxSettle = Number(apPreviewData?.max_settle_quantity ?? 0);

  const resetArSelection = useCallback(() => {
    setSelectedReceivable(null);
    setSelectedReceipt(null);
    setArPreviewData(null);
    setSettleAmount(0);
  }, []);

  const resetApSelection = useCallback(() => {
    setSelectedPayable(null);
    setSelectedPayment(null);
    setApPreviewData(null);
    setSettleAmount(0);
  }, []);

  /** 左侧待核销应收：勾选 / 点行 /「选择」共用 */
  const applyReceivableSelection = useCallback((record: Record<string, unknown> | null) => {
    setSelectedReceivable(record);
    setSelectedReceipt(null);
    setArPreviewData(null);
    setSettleAmount(0);
  }, []);

  /** 左侧待核销应付：勾选 / 点行 /「选择」共用 */
  const applyPayableSelection = useCallback((record: Record<string, unknown> | null) => {
    setSelectedPayable(record);
    setSelectedPayment(null);
    setApPreviewData(null);
    setSettleAmount(0);
  }, []);

  const resolveSingleRowSelection = useCallback(
    (
      keys: React.Key[],
      rows: Record<string, unknown>[],
      prevId: unknown,
    ): Record<string, unknown> | null => {
      if (!keys.length) return null;
      const newlySelected =
        keys.find((k) => String(k) !== String(prevId ?? '')) ?? keys[keys.length - 1];
      return rows.find((r) => String(r.id) === String(newlySelected)) ?? null;
    },
    [],
  );

  /** 关闭核销确认弹窗：只撤销右侧匹配单据，保留左侧已选应收/应付，便于取消后再次点「匹配」 */
  const dismissArPreview = useCallback(() => {
    setSelectedReceipt(null);
    setArPreviewData(null);
    setSettleAmount(0);
    setFocusReceiptId(null);
    setFocusReceiptCode('');
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('receiptId');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const dismissApPreview = useCallback(() => {
    setSelectedPayment(null);
    setApPreviewData(null);
    setSettleAmount(0);
    setFocusPaymentId(null);
    setFocusPaymentCode('');
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('paymentId');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const clearFocusContext = useCallback(() => {
    setFocusSupplierId(null);
    setFocusCustomerId(null);
    setFocusPaymentId(null);
    setFocusReceiptId(null);
    setFocusPaymentCode('');
    setFocusReceiptCode('');
    if (searchParams.toString()) {
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (activeTab === 'payable' && (focusSupplierId || focusPaymentId)) {
      payableActionRef.current?.reload();
      paymentActionRef.current?.reload();
    }
  }, [activeTab, focusSupplierId, focusPaymentId]);

  useEffect(() => {
    if (activeTab === 'receivable' && (focusCustomerId || focusReceiptId)) {
      receivableActionRef.current?.reload();
      receiptActionRef.current?.reload();
    }
  }, [activeTab, focusCustomerId, focusReceiptId]);

  useEffect(() => {
    if (!selectedPayable || !focusPaymentId || selectedPayment) return;
    if (
      focusSupplierId != null &&
      Number(selectedPayable.supplier_id) !== focusSupplierId
    ) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const payment = await paymentService.getPayment(focusPaymentId);
        if (cancelled) return;
        if (Number(payment.unsettled_amount ?? 0) <= 0) return;
        if (
          selectedPayable.supplier_id != null &&
          Number(payment.supplier_id) !== Number(selectedPayable.supplier_id)
        ) {
          return;
        }
        setSelectedPayment(payment as unknown as Record<string, unknown>);
      } catch {
        /* 入口付款单不可用时忽略自动匹配 */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedPayable, focusPaymentId, focusSupplierId, selectedPayment]);

  useEffect(() => {
    if (!selectedReceivable || !focusReceiptId || selectedReceipt) return;
    if (
      focusCustomerId != null &&
      Number(selectedReceivable.customer_id) !== focusCustomerId
    ) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const receipt = await receiptService.getReceipt(focusReceiptId);
        if (cancelled) return;
        if (Number(receipt.unsettled_amount ?? 0) <= 0) return;
        if (
          selectedReceivable.customer_id != null &&
          Number(receipt.customer_id) !== Number(selectedReceivable.customer_id)
        ) {
          return;
        }
        setSelectedReceipt(receipt as unknown as Record<string, unknown>);
      } catch {
        /* 入口收款单不可用时忽略自动匹配 */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedReceivable, focusReceiptId, focusCustomerId, selectedReceipt]);

  useEffect(() => {
    if (!selectedReceivable?.id || !selectedReceipt?.id) {
      setArPreviewData(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setArPreviewLoading(true);
      setArPreviewData(null);
      try {
        const data = await settlementService.previewReceivableSettle(
          Number(selectedReceivable.id),
          Number(selectedReceipt.id),
        );
        if (cancelled) return;
        setArPreviewData(data);
        const maxPush = Number(data.max_settle_quantity ?? 0);
        setSettleAmount(maxPush > 0 ? maxPush : 0);
      } catch (error: any) {
        if (!cancelled) {
          message.error(
            error?.response?.data?.detail?.message || error?.message || t(`${P}.previewFailed`),
          );
          resetArSelection();
        }
      } finally {
        if (!cancelled) setArPreviewLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [selectedReceivable?.id, selectedReceipt?.id, resetArSelection, t]);

  useEffect(() => {
    if (!selectedPayable?.id || !selectedPayment?.id) {
      setApPreviewData(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setApPreviewLoading(true);
      setApPreviewData(null);
      try {
        const data = await settlementService.previewPayableSettle(
          Number(selectedPayable.id),
          Number(selectedPayment.id),
        );
        if (cancelled) return;
        setApPreviewData(data);
        const maxPush = Number(data.max_settle_quantity ?? 0);
        setSettleAmount(maxPush > 0 ? maxPush : 0);
      } catch (error: any) {
        if (!cancelled) {
          message.error(
            error?.response?.data?.detail?.message || error?.message || t(`${P}.previewFailed`),
          );
          resetApSelection();
        }
      } finally {
        if (!cancelled) setApPreviewLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [selectedPayable?.id, selectedPayment?.id, resetApSelection, t]);

  const handleManualSettleReceivable = async () => {
    if (!settlementPerms.canUpdate) return;
    if (!selectedReceivable || !selectedReceipt || !arPreviewData || arPreviewData.has_blocking_issues) {
      message.error(t(`${P}.invalidAmount`));
      return;
    }
    if (settleAmount <= 0 || settleAmount > arMaxSettle) {
      message.error(t(`${P}.pullExceedMax`, { max: formatAmount(arMaxSettle) }));
      return;
    }
    setSettleSubmitting(true);
    try {
      await settlementService.settleReceivable(
        selectedReceivable.id as number,
        selectedReceipt.id as number,
        settleAmount,
      );
      message.success(t(`${P}.settleSuccess`));
      resetArSelection();
      receivableActionRef.current?.reload();
      receiptActionRef.current?.reload();
      historyActionRef.current?.reload();
    } catch (error: any) {
      message.error(
        error?.response?.data?.detail?.message || error?.message || t(`${P}.settleFailed`, { message: '' }),
      );
    } finally {
      setSettleSubmitting(false);
    }
  };

  const handleManualSettlePayable = async () => {
    if (!settlementPerms.canUpdate) return;
    if (!selectedPayable || !selectedPayment || !apPreviewData || apPreviewData.has_blocking_issues) {
      message.error(t(`${P}.invalidAmount`));
      return;
    }
    if (settleAmount <= 0 || settleAmount > apMaxSettle) {
      message.error(t(`${P}.pullExceedMax`, { max: formatAmount(apMaxSettle) }));
      return;
    }
    setSettleSubmitting(true);
    try {
      await settlementService.settlePayable(
        selectedPayable.id as number,
        selectedPayment.id as number,
        settleAmount,
      );
      message.success(t(`${P}.settleSuccess`));
      resetApSelection();
      payableActionRef.current?.reload();
      paymentActionRef.current?.reload();
      historyActionRef.current?.reload();
    } catch (error: any) {
      message.error(
        error?.response?.data?.detail?.message || error?.message || t(`${P}.settleFailed`, { message: '' }),
      );
    } finally {
      setSettleSubmitting(false);
    }
  };

  const renderPreviewBody = (preview: SettlementPreview | null, loading: boolean, partnerLabel: string) => {
    if (loading) {
      return (
        <div style={{ minHeight: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <Spin />
          <div style={{ color: 'var(--ant-color-primary)' }}>{t(`${P}.loadingPreview`)}</div>
        </div>
      );
    }
    if (!preview) return null;
    return (
      <Space orientation="vertical" style={{ width: '100%' }} size={12}>
        <Typography.Paragraph style={{ marginBottom: 0, fontWeight: 500 }}>{preview.summary}</Typography.Paragraph>
        {preview.has_blocking_issues && preview.blocking_reason ? (
          <Alert
            type="warning"
            showIcon
            title={settlementCapabilityReasonMessage(preview.blocking_reason, t)}
          />
        ) : null}
        {preview.items?.length ? (
          <Table
            size="small"
            dataSource={preview.items}
            rowKey={(row) => `${row.doc_type}-${row.item_id}`}
            pagination={false}
            scroll={{ x: 800 }}
            columns={[
              {
                title: t(`${P}.preview.col.docType`),
                dataIndex: 'doc_type',
                width: 100,
                render: (v: string) => t(`${P}.preview.docType.${v}`, { defaultValue: v }),
              },
              { title: t(`${C}.code`), dataIndex: 'source_code', width: 140, ellipsis: true },
              { title: partnerLabel, dataIndex: 'partner_name', width: 160, ellipsis: true },
              {
                title: t(`${P}.preview.col.docAmount`),
                dataIndex: 'quantity',
                width: 120,
                align: 'right',
                render: (v: number) => formatSettleMoney(v),
              },
              {
                title: t(`${P}.preview.col.settledAmount`),
                dataIndex: 'pushed_quantity',
                width: 120,
                align: 'right',
                render: (v: number) => formatSettleMoney(v),
              },
              {
                title: t(`${P}.preview.col.settleableAmount`),
                dataIndex: 'max_push_quantity',
                width: 120,
                align: 'right',
                render: (v: number) => formatSettleMoney(v),
              },
            ]}
          />
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t(`${P}.previewNoLines`)} />
        )}
        {preview.tip ? (
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
            {preview.tip}
          </Typography.Paragraph>
        ) : null}
        {!preview.has_blocking_issues && Number(preview.max_settle_quantity) > 0 ? (
          <>
            <Divider style={{ margin: '8px 0' }} />
            <Typography.Text>{t(`${P}.settleAmount`)}</Typography.Text>
            <InputNumber
              style={{ width: '100%' }}
              value={settleAmount}
              min={0.01}
              max={Number(preview.max_settle_quantity)}
              precision={amountDecimals}
              onChange={(val) => setSettleAmount(val || 0)}
            />
          </>
        ) : null}
      </Space>
    );
  };

  const receivableColumns: ProColumns<Record<string, unknown>>[] = useMemo(
    () => [
      ...financeDocCodePartnerSearchColumns({
        docCodeLabel: t(`${C}.code`),
        docCodeField: 'receivable_code',
        partnerLabel: t('app.kuaicaiwu.common.customer'),
        partnerIdField: 'customer_id',
        partnerNameField: 'customer_name',
        partnerRequest: searchCustomers,
      }),
      {
        // 无备注：编号叠列唯一 RemainderFlex
        title: t(`${C}.code`),
        key: 'finance_doc_partner_stacked',
        dataIndex: 'receivable_code',
        ...SETTLEMENT_PICK_STACKED_REMAINDER,
        fixed: 'left',
        hideInSearch: true,
        sorter: true,
        render: (_, r) => (
          <UniTableStackedPrimaryCell
            primary={String(r.customer_name ?? '')}
            secondary={String(r.receivable_code ?? '')}
          />
        ),
      },
      { title: t('app.kuaicaiwu.common.customer'), dataIndex: 'customer_name', hideInTable: true },
      {
        title: t(`${P}.col.pendingReceive`),
        dataIndex: 'remaining_amount',
        valueType: 'money',
        align: 'right',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
      },
      ...financeDocCreatedUpdatedColumns<Record<string, unknown>>(t),
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => [
          <Button
            key="sel"
            {...rowActionPickSettlement('skip')}
            onClick={() => {
              applyReceivableSelection(record);
            }}
          />,
        ],
      },
    ],
    [t, searchCustomers, applyReceivableSelection],
  );

  const receiptColumns: ProColumns<Record<string, unknown>>[] = useMemo(
    () => [
      ...financeDocCodePartnerSearchColumns({
        docCodeLabel: t(`${C}.code`),
        docCodeField: 'receipt_code',
        partnerLabel: t('app.kuaicaiwu.common.customer'),
        partnerIdField: 'customer_id',
        partnerNameField: 'customer_name',
        partnerRequest: searchCustomers,
      }),
      {
        title: t(`${C}.code`),
        key: 'finance_doc_partner_stacked',
        dataIndex: 'receipt_code',
        ...SETTLEMENT_PICK_STACKED_REMAINDER,
        fixed: 'left',
        hideInSearch: true,
        sorter: true,
        render: (_, r) => (
          <UniTableStackedPrimaryCell
            primary={String(r.customer_name ?? '')}
            secondary={String(r.receipt_code ?? '')}
          />
        ),
      },
      { title: t('app.kuaicaiwu.common.customer'), dataIndex: 'customer_name', hideInTable: true },
      {
        title: t(`${P}.col.balance`),
        dataIndex: 'unsettled_amount',
        valueType: 'money',
        align: 'right',
        width: 110,
        minWidth: 110,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
      },
      ...financeDocCreatedUpdatedColumns<Record<string, unknown>>(t),
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => {
          if (!settlementPerms.canUpdate) return [];
          return [
            <Button
              key="m"
              {...rowActionMatchSettlement('update')}
              onClick={() => {
                if (!selectedReceivableRef.current) {
                  message.warning(t(`${P}.selectReceivableFirst`));
                  return;
                }
                setSelectedReceipt(record);
              }}
            />,
          ];
        },
      },
    ],
    [t, searchCustomers, settlementPerms.canUpdate],
  );

  const payableColumns: ProColumns<Record<string, unknown>>[] = useMemo(
    () => [
      ...financeDocCodePartnerSearchColumns({
        docCodeLabel: t(`${C}.code`),
        docCodeField: 'payable_code',
        partnerLabel: t('app.kuaicaiwu.common.supplier'),
        partnerIdField: 'supplier_id',
        partnerNameField: 'supplier_name',
        partnerRequest: searchSuppliers,
      }),
      {
        title: t(`${C}.code`),
        key: 'finance_doc_partner_stacked',
        dataIndex: 'payable_code',
        ...SETTLEMENT_PICK_STACKED_REMAINDER,
        fixed: 'left',
        hideInSearch: true,
        sorter: true,
        render: (_, r) => (
          <UniTableStackedPrimaryCell
            primary={String(r.supplier_name ?? '')}
            secondary={String(r.payable_code ?? '')}
          />
        ),
      },
      { title: t('app.kuaicaiwu.common.supplier'), dataIndex: 'supplier_name', hideInTable: true },
      {
        title: t(`${P}.col.pendingPay`),
        dataIndex: 'remaining_amount',
        valueType: 'money',
        align: 'right',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
      },
      ...financeDocCreatedUpdatedColumns<Record<string, unknown>>(t),
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => [
          <Button
            key="sel"
            {...rowActionPickSettlement('skip')}
            onClick={() => {
              applyPayableSelection(record);
            }}
          />,
        ],
      },
    ],
    [t, searchSuppliers, applyPayableSelection],
  );

  const paymentColumns: ProColumns<Record<string, unknown>>[] = useMemo(
    () => [
      ...financeDocCodePartnerSearchColumns({
        docCodeLabel: t(`${C}.code`),
        docCodeField: 'payment_code',
        partnerLabel: t('app.kuaicaiwu.common.supplier'),
        partnerIdField: 'supplier_id',
        partnerNameField: 'supplier_name',
        partnerRequest: searchSuppliers,
      }),
      {
        title: t(`${C}.code`),
        key: 'finance_doc_partner_stacked',
        dataIndex: 'payment_code',
        ...SETTLEMENT_PICK_STACKED_REMAINDER,
        fixed: 'left',
        hideInSearch: true,
        sorter: true,
        render: (_, r) => (
          <UniTableStackedPrimaryCell
            primary={String(r.supplier_name ?? '')}
            secondary={String(r.payment_code ?? '')}
          />
        ),
      },
      { title: t('app.kuaicaiwu.common.supplier'), dataIndex: 'supplier_name', hideInTable: true },
      {
        title: t(`${P}.col.balance`),
        dataIndex: 'unsettled_amount',
        valueType: 'money',
        align: 'right',
        width: 110,
        minWidth: 110,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
      },
      ...financeDocCreatedUpdatedColumns<Record<string, unknown>>(t),
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => {
          if (!settlementPerms.canUpdate) return [];
          return [
            <Button
              key="m"
              {...rowActionMatchSettlement('update')}
              onClick={() => {
                if (!selectedPayableRef.current) {
                  message.warning(t(`${P}.selectPayableFirst`));
                  return;
                }
                setSelectedPayment(record);
              }}
            />,
          ];
        },
      },
    ],
    [t, searchSuppliers, settlementPerms.canUpdate],
  );

  const historyColumns: ProColumns<SettlementRecord>[] = useMemo(
    () =>
      alignProColumns(
        [
          {
            title: t(`${P}.history.col.settlementCode`),
            dataIndex: 'settlement_code',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${P}.history.col.businessType`),
            key: 'finance_settlement_business_type',
            dataIndex: 'business_type',
            ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
            valueType: 'select',
            order: 10,
            valueEnum: {
              receivable: { text: t(`${P}.tabReceivable`) },
              payable: { text: t(`${P}.tabPayable`) },
            },
            render: (_, record) => {
              const isPayable = record.debit_doc_type === 'Payable';
              return (
                <MarkerTag color={isPayable ? 'orange' : 'blue'}>
                  {isPayable ? t(`${P}.tabPayable`) : t(`${P}.tabReceivable`)}
                </MarkerTag>
              );
            },
          },
          {
            // 伙伴名长短不一：唯一 RemainderFlex
            title: t(`${P}.history.col.partner`),
            key: 'finance_settlement_partner',
            dataIndex: 'partner_name',
            minWidth: 160,
            uniTableRemainderFlex: true,
            uniTablePrimaryFlex: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
            ellipsis: true,
          },
          {
            title: t(`${P}.history.col.debitDoc`),
            key: 'finance_settlement_debit_doc',
            dataIndex: 'debit_doc_code',
            width: 150,
            minWidth: 150,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            ellipsis: true,
          },
          {
            title: t(`${P}.history.col.creditDoc`),
            key: 'finance_settlement_credit_doc',
            dataIndex: 'credit_doc_code',
            width: 150,
            minWidth: 150,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            ellipsis: true,
          },
          {
            title: t(`${P}.history.col.amount`),
            key: 'finance_settlement_amount',
            dataIndex: 'amount',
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
            title: t(`${P}.history.col.settlementDate`),
            key: 'finance_settlement_date',
            dataIndex: 'settlement_date',
            valueType: 'date',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            sorter: true,
          },
          {
            title: t(`${P}.history.col.settlementDate`),
            dataIndex: 'settlement_date_range',
            valueType: 'dateRange',
            hideInTable: true,
            order: 11,
            formItemProps: formDateRangeFormItemProps,
          },
          {
            title: t(`${P}.history.col.operator`),
            key: 'finance_settlement_operator',
            dataIndex: 'operator_name',
            width: 100,
            minWidth: 100,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            ellipsis: true,
            render: (_, record) => record.operator_name || '—',
          },
          {
            title: t('common.keyword'),
            dataIndex: 'keyword',
            hideInTable: true,
            order: 12,
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      ),
    [t],
  );

  const settlementHistory = (
    <>
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title={t(`${P}.history.alert`)} />
      <UniTable<SettlementRecord>
        headerTitle={t(`${P}.history.title`)}
        actionRef={historyActionRef}
        rowKey="id"
        viewTypes={[...tableOnlyViewTypes, 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.settlement)}
        columnPersistenceId="apps.kuaicaiwu.pages.finance-management.settlement.history-v3"
        showAdvancedSearch
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        request={async (params, sort, _filter, searchFormValues) => {
          const { current, pageSize } = params;
          const listParams = resolveSettlementHistoryListParams(searchFormValues, sort);
          try {
            const res = await settlementService.listRecords({
              skip: ((current || 1) - 1) * (pageSize || 20),
              limit: pageSize || 20,
              ...listParams,
            });
            return {
              data: res?.items || [],
              total: res?.total || 0,
              success: true,
            };
          } catch (error: unknown) {
            const err = error as { message?: string };
            message.error(err?.message || t('app.kuaicaiwu.common.loadListFailed'));
            return { data: [], total: 0, success: false };
          }
        }}
        columns={historyColumns}
      />
    </>
  );

  useEffect(() => {
    if (activeTab === 'receivable' && selectedReceivable?.id) {
      receiptActionRef.current?.reload();
    }
  }, [activeTab, selectedReceivable?.id]);

  useEffect(() => {
    if (activeTab === 'payable' && selectedPayable?.id) {
      paymentActionRef.current?.reload();
    }
  }, [activeTab, selectedPayable?.id]);

  const partnerCustomerId = selectedReceivable?.customer_id
    ? Number(selectedReceivable.customer_id)
    : null;
  const partnerSupplierId = selectedPayable?.supplier_id
    ? Number(selectedPayable.supplier_id)
    : null;

  const receivableSettlement = (
    <>
      <Alert type="warning" showIcon style={{ marginBottom: 16 }} title={t(`${P}.remediationModeAlert`)} />
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title={t(`${P}.arAlertExtended`)} />
      {focusReceiptCode ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={t(`${P}.focusedReceipt`, { code: focusReceiptCode })}
        />
      ) : null}
      {selectedReceivable ? (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 16 }}
          title={t(`${P}.selectedReceivable`, { code: String(selectedReceivable.receivable_code ?? '') })}
        />
      ) : null}
      <Row gutter={16}>
        <Col span={12}>
          <UniTable
            headerTitle={t(`${P}.pendingReceivables`)}
            actionRef={receivableActionRef}
            rowKey="id"
            viewTypes={[...tableOnlyViewTypes]}
            columnPersistenceId="apps.kuaicaiwu.pages.finance-management.settlement.list-v6"
            showAdvancedSearch
            showAdvancedSearch
            skipFuzzyPinyinClientFilter
            enableRowSelection
            selectedRowKeys={
              selectedReceivable?.id != null ? [selectedReceivable.id as React.Key] : []
            }
            onRowSelectionChange={(keys) => {
              applyReceivableSelection(
                resolveSingleRowSelection(
                  keys,
                  receivableRowsRef.current,
                  selectedReceivableRef.current?.id,
                ),
              );
            }}
            onTableDataChange={(rows) => {
              receivableRowsRef.current = rows;
              if (
                focusCustomerId != null &&
                !selectedReceivableRef.current &&
                rows.length === 1 &&
                Number(rows[0]?.customer_id) === focusCustomerId
              ) {
                applyReceivableSelection(rows[0]);
              }
            }}
            request={async (params, sort, _filter, searchFormValues) => {
              const { current, pageSize } = params;
              const listParams = resolveReceivableListParams(searchFormValues, sort);
              const apiParams: ReceivableListParams = {
                skip: ((current || 1) - 1) * (pageSize || 20),
                limit: pageSize || 20,
                pending_settlement: true,
                ...listParams,
                ...(listParams.customer_id == null && focusCustomerId != null
                  ? { customer_id: focusCustomerId }
                  : {}),
              };
              try {
                const res = await receivableService.listReceivables(apiParams);
                return {
                  data: (res?.items || []) as Record<string, unknown>[],
                  total: res?.total || 0,
                  success: true,
                };
              } catch (error: unknown) {
                const err = error as { message?: string };
                message.error(err?.message || t('app.kuaicaiwu.common.loadListFailed'));
                return { data: [], total: 0, success: false };
              }
            }}
            columns={alignProColumns(receivableColumns, SALES_DOC_LIST_FIELD_RANK)}
          />
        </Col>
        <Col span={12}>
          <UniTable
            headerTitle={t(`${P}.availableReceipts`)}
            actionRef={receiptActionRef}
            rowKey="id"
            viewTypes={[...tableOnlyViewTypes]}
            columnPersistenceId="apps.kuaicaiwu.pages.finance-management.settlement:2.list-v5"
            showAdvancedSearch
            showAdvancedSearch
            skipFuzzyPinyinClientFilter
            request={async (params, sort, _filter, searchFormValues) => {
              if (partnerCustomerId == null) {
                return { data: [], total: 0, success: true };
              }
              const { current, pageSize } = params;
              const listParams = resolveReceiptListParams(searchFormValues, sort);
              const apiParams: ReceiptListParams = {
                skip: ((current || 1) - 1) * (pageSize || 20),
                limit: pageSize || 20,
                unsettled_only: true,
                customer_id: partnerCustomerId,
                ...listParams,
              };
              try {
                const res = await receiptService.listReceipts(apiParams);
                return {
                  data: (res?.items || []) as Record<string, unknown>[],
                  total: res?.total || 0,
                  success: true,
                };
              } catch (error: unknown) {
                const err = error as { message?: string };
                message.error(err?.message || t('app.kuaicaiwu.common.loadListFailed'));
                return { data: [], total: 0, success: false };
              }
            }}
            columns={alignProColumns(receiptColumns, SALES_DOC_LIST_FIELD_RANK)}
            locale={{
              emptyText: selectedReceivable
                ? undefined
                : t(`${P}.selectReceivableFirst`),
            }}
          />
        </Col>
      </Row>

      <Modal
        title={t(`${P}.confirmArTitle`)}
        open={arPreviewOpen}
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        onOk={handleManualSettleReceivable}
        onCancel={dismissArPreview}
        confirmLoading={settleSubmitting}
        okText={t(`${P}.confirmSettle`)}
        okButtonProps={{
          disabled:
            !settlementPerms.canUpdate ||
            arPreviewLoading ||
            !arPreviewData ||
            !!arPreviewData?.has_blocking_issues ||
            arMaxSettle <= 0 ||
            settleAmount <= 0,
        }}
      >
        {renderPreviewBody(arPreviewData, arPreviewLoading, t('app.kuaicaiwu.common.customer'))}
      </Modal>
    </>
  );

  const payableSettlement = (
    <>
      <Alert type="warning" showIcon style={{ marginBottom: 16 }} title={t(`${P}.remediationModeAlert`)} />
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title={t(`${P}.apAlertExtended`)} />
      {focusPaymentCode ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={t(`${P}.focusedPayment`, { code: focusPaymentCode })}
        />
      ) : null}
      {selectedPayable ? (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 16 }}
          title={t(`${P}.selectedPayable`, { code: String(selectedPayable.payable_code ?? '') })}
        />
      ) : null}
      <Row gutter={16}>
        <Col span={12}>
          <UniTable
            headerTitle={t(`${P}.pendingPayables`)}
            actionRef={payableActionRef}
            rowKey="id"
            viewTypes={[...tableOnlyViewTypes]}
            columnPersistenceId="apps.kuaicaiwu.pages.finance-management.settlement:payable.list-v6"
            showAdvancedSearch
            showAdvancedSearch
            skipFuzzyPinyinClientFilter
            enableRowSelection
            selectedRowKeys={
              selectedPayable?.id != null ? [selectedPayable.id as React.Key] : []
            }
            onRowSelectionChange={(keys) => {
              applyPayableSelection(
                resolveSingleRowSelection(
                  keys,
                  payableRowsRef.current,
                  selectedPayableRef.current?.id,
                ),
              );
            }}
            onTableDataChange={(rows) => {
              payableRowsRef.current = rows;
              if (
                focusSupplierId != null &&
                !selectedPayableRef.current &&
                rows.length === 1 &&
                Number(rows[0]?.supplier_id) === focusSupplierId
              ) {
                applyPayableSelection(rows[0]);
              }
            }}
            request={async (params, sort, _filter, searchFormValues) => {
              const { current, pageSize } = params;
              const listParams = resolvePayableListParams(searchFormValues, sort);
              const apiParams: PayableListParams = {
                skip: ((current || 1) - 1) * (pageSize || 20),
                limit: pageSize || 20,
                pending_settlement: true,
                ...listParams,
                ...(listParams.supplier_id == null && focusSupplierId != null
                  ? { supplier_id: focusSupplierId }
                  : {}),
              };
              try {
                const res = await payableService.listPayables(apiParams);
                return {
                  data: (res?.items || []) as Record<string, unknown>[],
                  total: res?.total || 0,
                  success: true,
                };
              } catch (error: unknown) {
                const err = error as { message?: string };
                message.error(err?.message || t('app.kuaicaiwu.common.loadListFailed'));
                return { data: [], total: 0, success: false };
              }
            }}
            columns={alignProColumns(payableColumns, SALES_DOC_LIST_FIELD_RANK)}
          />
        </Col>
        <Col span={12}>
          <UniTable
            headerTitle={t(`${P}.availablePayments`)}
            actionRef={paymentActionRef}
            rowKey="id"
            viewTypes={[...tableOnlyViewTypes]}
            columnPersistenceId="apps.kuaicaiwu.pages.finance-management.settlement:payment.list-v5"
            showAdvancedSearch
            showAdvancedSearch
            skipFuzzyPinyinClientFilter
            request={async (params, sort, _filter, searchFormValues) => {
              if (partnerSupplierId == null) {
                return { data: [], total: 0, success: true };
              }
              const { current, pageSize } = params;
              const listParams = resolvePaymentListParams(searchFormValues, sort);
              const apiParams: PaymentListParams = {
                skip: ((current || 1) - 1) * (pageSize || 20),
                limit: pageSize || 20,
                unsettled_only: true,
                supplier_id: partnerSupplierId,
                ...listParams,
              };
              try {
                const res = await paymentService.listPayments(apiParams);
                return {
                  data: (res?.items || []) as Record<string, unknown>[],
                  total: res?.total || 0,
                  success: true,
                };
              } catch (error: unknown) {
                const err = error as { message?: string };
                message.error(err?.message || t('app.kuaicaiwu.common.loadListFailed'));
                return { data: [], total: 0, success: false };
              }
            }}
            columns={alignProColumns(paymentColumns, SALES_DOC_LIST_FIELD_RANK)}
            locale={{
              emptyText: selectedPayable
                ? undefined
                : t(`${P}.selectPayableFirst`),
            }}
          />
        </Col>
      </Row>

      <Modal
        title={t(`${P}.confirmApTitle`)}
        open={apPreviewOpen}
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        onOk={handleManualSettlePayable}
        onCancel={dismissApPreview}
        confirmLoading={settleSubmitting}
        okText={t(`${P}.confirmSettle`)}
        okButtonProps={{
          disabled:
            !settlementPerms.canUpdate ||
            apPreviewLoading ||
            !apPreviewData ||
            !!apPreviewData?.has_blocking_issues ||
            apMaxSettle <= 0 ||
            settleAmount <= 0,
        }}
      >
        {renderPreviewBody(apPreviewData, apPreviewLoading, t('app.kuaicaiwu.common.supplier'))}
      </Modal>
    </>
  );

  const handleTabChange = (key: string) => {
    setActiveTab(key);
    resetArSelection();
    resetApSelection();
    clearFocusContext();
  };

  const tabBarExtraContent = useMemo(
    () => (
      <Button type="default" icon={<QuestionCircleOutlined />} onClick={() => setHelpOpen(true)}>
        {t(`${P}.help`)}
      </Button>
    ),
    [t],
  );

  const settlementTabs = useMemo(() => {
    const historyTab = {
      key: 'history',
      label: t(`${P}.tabHistory`),
      children: settlementHistory,
    };
    if (!remediationMode) {
      return [historyTab];
    }
    return [
      historyTab,
      { key: 'receivable', label: t(`${P}.tabReceivableRemediation`), children: receivableSettlement },
      { key: 'payable', label: t(`${P}.tabPayableRemediation`), children: payableSettlement },
    ];
  }, [remediationMode, t, settlementHistory, receivableSettlement, payableSettlement]);

  return (
    <>
      <MultiTabListPageTemplate
        activeTabKey={activeTab}
        onTabChange={handleTabChange}
        preserveMounted
        tabBarExtraContent={tabBarExtraContent}
        tabs={settlementTabs}
      />

      <Modal
        title={t(`${P}.helpTitle`)}
        open={helpOpen}
        onCancel={() => setHelpOpen(false)}
        footer={[
          <Button {...rowActionKind('close')} key="close" type="primary" onClick={() => setHelpOpen(false)}>
            {t(`${P}.helpGotIt`)}
          </Button>,
        ]}
        width={560}
      >
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          <div>
            <Typography.Text strong>{t(`${P}.helpArTitle`)}</Typography.Text>
            <Typography.Paragraph type="secondary" style={{ marginBottom: 0, marginTop: 8 }}>
              {t(`${P}.helpArDesc`)}
            </Typography.Paragraph>
          </div>
          <Divider style={{ margin: 0 }} />
          <div>
            <Typography.Text strong>{t(`${P}.helpApTitle`)}</Typography.Text>
            <Typography.Paragraph type="secondary" style={{ marginBottom: 0, marginTop: 8 }}>
              {t(`${P}.helpApDesc`)}
            </Typography.Paragraph>
          </div>
        </Space>
      </Modal>
    </>
  );
};

export default SettlementPage;
