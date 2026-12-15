/**
 * 「业财链条」标签：订单 → 出入库 → 应收应付 → 发票 → 收付款，五个环节固定顺序。
 *
 * 数据来自 document-relations fund-chain（切到才请求，离开即卸载），只含当前用户有读权限的单据类型；
 * 金额由后端按对端单据的字段权限脱敏。单号可点开：已登记详情页签的开页签，其余开关联抽屉
 * （与关联单据同一入口）。打开链条的那张单据只标「本单」，不再给链接。
 * 没有单据的环节也出，一眼看出链走到哪一步；没有读权限的环节只写明看不到。
 * 这里只陈述链上有什么、已收付多少、立账策略是什么，不按策略推「缺口」——
 * 按开票 / 按对账单立账时出入库之后没有应收应付是正常的，只有「出入库即立账」时才提示。
 *
 * 订单页原来的「资金信息」也在这里：页面把自己的页首（立账结论、金额汇总）、列更全的环节表、
 * 不在链条上的单据（付款申请）通过 header / renderStep / trailing 放进来，一个页签说完。
 * 环节标题栏右侧的「继续生成」与关联单据下游分组同一份下推登记项。
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Empty, Tag, Typography } from 'antd';
import type { ColumnType } from 'antd/es/table';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  getDocumentFundChain,
  type DocumentFundChainData,
  type DocumentFundChainDocument,
  type DocumentFundChainStep,
} from '../../apps/kuaizhizao/services/document-relation';
import { getReviewStatusDisplay } from '../../apps/kuaizhizao/constants/documentStatus';
import { getDocumentStatusLabel } from '../../apps/kuaizhizao/constants/documentStatusLabels';
import type { DocumentPushEntry } from '../../apps/kuaizhizao/constants/documentPushRegistry';
import { useDocumentPush } from '../../apps/kuaizhizao/components/DocumentPushMenu';
import {
  DOCUMENT_STATUS_SEMANTIC_COLOR,
  resolveDocumentStatusSemantic,
} from '../../constants/documentStatusColors';
import { MarkerTag, StatusTag } from '../../constants/statusBadges';
import {
  payableLedgerRecognitionLabel,
  revenueLedgerRecognitionLabel,
} from '../../utils/documentLedgerRecognition';
import { openDocumentDetail } from '../linked-document-detail/documentDetailTab';
import { useOptionalLinkedDocumentDetail } from '../linked-document-detail/LinkedDocumentDetailContext';
import { getApiErrorMessage } from '../../utils/errorHandler';
import { UNI_TAB_DETAIL_LINE_COL, UniTabDetailLinesTable } from './UniTabDetailLinesTable';
import {
  RelatedGroupAction,
  relatedAmountCell,
  relatedDateCell,
  statusShown,
  type RunPush,
} from './UniTabDetailRelated';
import { useOptionalUniTabDetail } from './UniTabDetailContext';
import type { UniTabDetailTab } from './types';

const CODE_WIDTH = 200;
const STATUS_WIDTH = 100;
const DATE_WIDTH = 168;
const AMOUNT_WIDTH = 140;

/** 已收付 / 未结清两列的含义随环节变：应收应付是已收 / 已付，收付款是已核销；订单、出入库、发票没有这两列 */
export type FundChainAmountKind = 'receivable' | 'payable' | 'voucher' | 'none';

export interface FundChainStepSpec {
  type: string;
  labelKey: string;
  amountKind: FundChainAmountKind;
}

const FLOW_STEPS: Record<'sales' | 'purchase', FundChainStepSpec[]> = {
  sales: [
    { type: 'sales_order', labelKey: 'components.uniTabDetail.fundChain.step.salesOrder', amountKind: 'none' },
    {
      type: 'sales_delivery',
      labelKey: 'components.uniTabDetail.fundChain.step.salesDelivery',
      amountKind: 'none',
    },
    { type: 'receivable', labelKey: 'components.uniTabDetail.fundChain.step.receivable', amountKind: 'receivable' },
    {
      type: 'sales_invoice',
      labelKey: 'components.uniTabDetail.fundChain.step.salesInvoice',
      amountKind: 'none',
    },
    { type: 'receipt', labelKey: 'components.uniTabDetail.fundChain.step.receipt', amountKind: 'voucher' },
  ],
  purchase: [
    {
      type: 'purchase_order',
      labelKey: 'components.uniTabDetail.fundChain.step.purchaseOrder',
      amountKind: 'none',
    },
    {
      type: 'purchase_receipt',
      labelKey: 'components.uniTabDetail.fundChain.step.purchaseReceipt',
      amountKind: 'none',
    },
    { type: 'payable', labelKey: 'components.uniTabDetail.fundChain.step.payable', amountKind: 'payable' },
    {
      type: 'purchase_invoice',
      labelKey: 'components.uniTabDetail.fundChain.step.purchaseInvoice',
      amountKind: 'none',
    },
    { type: 'payment', labelKey: 'components.uniTabDetail.fundChain.step.payment', amountKind: 'voucher' },
  ],
};

const SETTLED_TITLE_KEY: Record<Exclude<FundChainAmountKind, 'none'>, string> = {
  receivable: 'components.uniTabDetail.fundChain.colReceived',
  payable: 'components.uniTabDetail.fundChain.colPaid',
  voucher: 'components.uniTabDetail.fundChain.colSettled',
};

const REMAINING_TITLE_KEY: Record<Exclude<FundChainAmountKind, 'none'>, string> = {
  receivable: 'components.uniTabDetail.fundChain.colRemaining',
  payable: 'components.uniTabDetail.fundChain.colUnpaid',
  voucher: 'components.uniTabDetail.fundChain.colUnsettled',
};

/** 出入库即立账的策略码：只有这时「已出入库却没有应收应付」才是真的断了 */
const LEDGER_DUE_ON_MOVEMENT: Record<'sales' | 'purchase', string> = {
  sales: 'on_shipment',
  purchase: 'on_receipt',
};

function FundChainCodeCell({ item }: { item: DocumentFundChainDocument }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const linked = useOptionalLinkedDocumentDetail();
  const code = item.document_code || `#${item.document_id}`;
  if (item.is_anchor) {
    return (
      <span>
        {code}
        <Tag style={{ margin: '0 0 0 8px', lineHeight: '16px', fontSize: 11 }}>
          {t('components.uniTabDetail.fundChain.thisDocument')}
        </Tag>
      </span>
    );
  }
  return (
    <Button
      type="link"
      size="small"
      style={{ padding: 0 }}
      onClick={() =>
        openDocumentDetail(
          navigate,
          (type, id) => linked?.openLinkedDocumentDetail(type, id) ?? false,
          item.document_type,
          item.document_id,
        )
      }
    >
      {code}
    </Button>
  );
}

function FundChainStepTable({
  step,
  spec,
  index,
  loading,
  pushEntries,
  runPush,
}: {
  step: DocumentFundChainStep;
  spec: FundChainStepSpec;
  index: number;
  loading: boolean;
  /** 这一环节当前可做的下推项；没有就不出标题栏右侧的操作 */
  pushEntries: DocumentPushEntry[];
  runPush: RunPush;
}) {
  const { t } = useTranslation();
  const stepName = t(spec.labelKey);
  const items = step.documents;
  // 这一环节整组都没有值的金额列不出。pick 返回要判断的那个值本身（返回布尔永远算「有」）
  const has = (pick: (item: DocumentFundChainDocument) => unknown) =>
    items.some((item) => pick(item) != null && pick(item) !== '');
  const showStatus = items.some(statusShown);
  const showSettled = spec.amountKind !== 'none' && has((item) => item.settled_amount);
  const showRemaining = spec.amountKind !== 'none' && has((item) => item.remaining_amount);

  const caption = (
    <div
      className={
        pushEntries.length
          ? 'document-detail-line-caption document-detail-line-caption-bar'
          : 'document-detail-line-caption'
      }
    >
      <span>
        {index}. {stepName}
        {step.readable ? (
          <Typography.Text type="secondary" style={{ marginLeft: 8, fontWeight: 400 }}>
            ({items.length})
          </Typography.Text>
        ) : null}
      </span>
      {pushEntries.length ? (
        <span>
          {pushEntries.map((entry) => (
            <RelatedGroupAction key={entry.key} entry={entry} run={runPush} />
          ))}
        </span>
      ) : null}
    </div>
  );

  // 没有单据、没有查看权限：标题栏下面不出表格，正文是空状态；外框与有单据时的明细表一致
  if (!step.readable) {
    return (
      <div className="document-detail-section-table">
        {caption}
        <div className="uni-tab-detail-fund-chain-step-empty-body">
          <Typography.Text type="secondary">
            {t('components.uniTabDetail.fundChain.noPermission', { step: stepName })}
          </Typography.Text>
        </div>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="document-detail-section-table">
        {caption}
        <div className="uni-tab-detail-fund-chain-step-empty-body">
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={t('components.uniTabDetail.fundChain.stepEmpty', { step: stepName })}
          />
        </div>
      </div>
    );
  }

  const columns: ColumnType<DocumentFundChainDocument>[] = [
    {
      title: t('components.uniTabDetail.relatedColCode'),
      key: 'document_code',
      width: CODE_WIDTH,
      render: (_: unknown, item: DocumentFundChainDocument) => <FundChainCodeCell item={item} />,
    },
    {
      title: t('components.uniTabDetail.relatedColReviewStatus'),
      dataIndex: 'review_status',
      width: STATUS_WIDTH,
      render: (value: string | null | undefined) => {
        if (!value) return '';
        const display = getReviewStatusDisplay(value);
        return <StatusTag color={display.color}>{display.text}</StatusTag>;
      },
    },
    ...(showStatus
      ? [
          {
            title: t('common.status'),
            dataIndex: 'status',
            width: STATUS_WIDTH,
            render: (value: string | null | undefined, item: DocumentFundChainDocument) => {
              if (!statusShown(item)) return '';
              const text = getDocumentStatusLabel(item.document_type, value, t);
              // 配色先看文案（各单据自己的说法登记在全局语义表里），再看状态码
              const semantic =
                resolveDocumentStatusSemantic(text) ?? resolveDocumentStatusSemantic(value ?? '');
              return (
                <MarkerTag color={DOCUMENT_STATUS_SEMANTIC_COLOR[semantic ?? 'muted']}>{text}</MarkerTag>
              );
            },
          } as ColumnType<DocumentFundChainDocument>,
        ]
      : []),
    {
      title: t('components.uniTabDetail.relatedColDate'),
      dataIndex: 'document_date',
      width: DATE_WIDTH,
      render: (value: string | null | undefined) => relatedDateCell(value),
    },
    {
      ...UNI_TAB_DETAIL_LINE_COL.num,
      title: t('components.uniTabDetail.fundChain.colAmount'),
      dataIndex: 'total_amount',
      width: AMOUNT_WIDTH,
      render: (value: string | number | null | undefined) => relatedAmountCell(value),
    },
    ...(showSettled
      ? [
          {
            ...UNI_TAB_DETAIL_LINE_COL.num,
            title: t(SETTLED_TITLE_KEY[spec.amountKind]),
            dataIndex: 'settled_amount',
            width: AMOUNT_WIDTH,
            render: (value: string | number | null | undefined) => relatedAmountCell(value),
          },
        ]
      : []),
    ...(showRemaining
      ? [
          {
            ...UNI_TAB_DETAIL_LINE_COL.num,
            title: t(REMAINING_TITLE_KEY[spec.amountKind]),
            dataIndex: 'remaining_amount',
            width: AMOUNT_WIDTH,
            render: (value: string | number | null | undefined) => relatedAmountCell(value),
          },
        ]
      : []),
  ];

  return (
    <div className="document-detail-section-table">
      {caption}
      <UniTabDetailLinesTable<DocumentFundChainDocument>
        rowKey={(item) => `${item.document_type}:${item.document_id}`}
        loading={loading}
        dataSource={items}
        columns={columns}
      />
    </div>
  );
}

export interface UniTabDetailFundChainProps {
  /** 看另一张单的链条；不传看本单（页面在 UniTabDetail 里时） */
  document?: { type: string; id: number };
  /** 变化时重新取（顶栏操作生成下游后由页面刷新） */
  refreshKey?: number;
  /** 页面自己的页首（订单页的立账结论、金额汇总），放在环节条上面；页首里已写立账策略，环节条标题不再重复 */
  header?: React.ReactNode;
  /** 某个环节换成页面自己的内容（列比通用表全的时候，标题和序号自己写）；返回 undefined 用通用表 */
  renderStep?: (
    step: DocumentFundChainStep,
    spec: FundChainStepSpec,
    index: number,
  ) => React.ReactNode | undefined;
  /** 五个环节之后追加的内容：不在链条上的单据（如付款申请） */
  trailing?: React.ReactNode;
  /** 在环节标题栏「继续生成」了下游单据后重载本单（页面传；不传只刷新链条） */
  onReload?: () => void;
}

export function UniTabDetailFundChain({
  document,
  refreshKey = 0,
  header,
  renderStep,
  trailing,
  onReload,
}: UniTabDetailFundChainProps) {
  const { t } = useTranslation();
  const page = useOptionalUniTabDetail();
  const documentType = document?.type ?? page?.documentType;
  const documentId = document?.id ?? page?.documentId;
  const [localRefresh, setLocalRefresh] = useState(0);
  const [state, setState] = useState<{
    key: string;
    data: DocumentFundChainData | null;
    error: string | null;
  }>({ key: '', data: null, error: null });
  const requestKey = `${documentType}:${documentId}:${refreshKey}:${localRefresh}`;

  const handleGenerated = useCallback(() => {
    setLocalRefresh((key) => key + 1);
    onReload?.();
  }, [onReload]);
  // 「继续生成」只对本单成立（下推登记表按本单的能力位解析），看别的单的链条时不出
  const push = useDocumentPush(
    documentType ?? '',
    document ? null : page?.record ?? null,
    handleGenerated,
  );

  useEffect(() => {
    if (!documentType || documentId == null) return;
    let cancelled = false;
    getDocumentFundChain(documentType, documentId)
      .then((data) => {
        if (!cancelled) setState({ key: requestKey, data, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({ key: requestKey, data: null, error: getApiErrorMessage(error, t('common.loadFailed')) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, documentType, requestKey, t]);

  const loading = state.key !== requestKey;

  if (loading && !state.data) {
    // 页首不依赖链条数据：链条还在取（或取失败）时也照常出
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {header}
        <div style={{ minHeight: 120 }} />
      </div>
    );
  }

  const data = state.data;
  const specs = data ? FLOW_STEPS[data.flow_type] : [];
  const stepByType = new Map((data?.steps ?? []).map((step) => [step.step_type, step]));
  const strategy = data?.ledger_strategy ?? null;
  const strategyLabel = !data
    ? ''
    : data.flow_type === 'sales'
      ? revenueLedgerRecognitionLabel(t, strategy)
      : payableLedgerRecognitionLabel(t, strategy);
  const strategyKnown = Boolean(strategy);
  // 出入库即立账，或者链上的策略没取到（多张不一致）时，已出入库却没有应收应付才提示
  const movementWithoutLedger =
    Boolean(data?.movement_confirmed_without_ledger) &&
    (!strategyKnown || strategy === LEDGER_DUE_ON_MOVEMENT[data?.flow_type ?? 'sales']);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {header}
      {state.error ? (
        <div className="uni-table-detail-empty-panel">{state.error}</div>
      ) : data ? (
        <>
          <div className="document-detail-section-table">
            <div className="document-detail-line-caption document-detail-line-caption-bar">
              <span>{t('components.uniTabDetail.fundChainTab')}</span>
              {strategyKnown && !header ? (
                <Typography.Text type="secondary" style={{ fontWeight: 400 }}>
                  {t('components.uniTabDetail.fundChain.ledgerStrategy')}：{strategyLabel}
                </Typography.Text>
              ) : null}
            </div>
            <div className="uni-tab-detail-fund-chain-steps">
              {specs.map((spec, index) => {
                const step = stepByType.get(spec.type);
                const stepName = t(spec.labelKey);
                const anchor = step?.documents.some((item) => item.is_anchor);
                const className = [
                  'uni-tab-detail-fund-chain-step',
                  anchor ? 'uni-tab-detail-fund-chain-step-anchor' : '',
                  step?.readable && !step.documents.length ? 'uni-tab-detail-fund-chain-step-empty' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <React.Fragment key={spec.type}>
                    {index > 0 ? (
                      <Typography.Text className="uni-tab-detail-fund-chain-step-arrow">→</Typography.Text>
                    ) : null}
                    <div className={className} title={stepName}>
                      <Typography.Text style={{ fontSize: 12 }}>
                        {index + 1} {stepName}
                      </Typography.Text>
                      <div>
                        {step && !step.readable ? (
                          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            {t('components.uniTabDetail.fundChain.noPermissionShort')}
                          </Typography.Text>
                        ) : (
                          <Typography.Text strong style={anchor ? { color: 'inherit' } : undefined}>
                            {step?.documents.length ?? 0}
                          </Typography.Text>
                        )}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
          {movementWithoutLedger ? (
            <Alert
              type="warning"
              showIcon
              message={t(
                data.flow_type === 'sales'
                  ? 'components.uniTabDetail.fundChain.movementWithoutReceivable'
                  : 'components.uniTabDetail.fundChain.movementWithoutPayable',
              )}
            />
          ) : null}
          {specs.map((spec, index) => {
            // 后端每个环节都会返回；取不到时按「没有单据」画，不出空标签
            const step = stepByType.get(spec.type) ?? {
              step_type: spec.type,
              readable: true,
              documents: [],
            };
            // 没有读权限的环节一律只写明看不到：页面自己的内容和「继续生成」都只在有权限时出
            const custom = step.readable ? renderStep?.(step, spec, index + 1) : undefined;
            return (
              <React.Fragment key={spec.type}>
                {custom ?? (
                  <FundChainStepTable
                    step={step}
                    spec={spec}
                    index={index + 1}
                    loading={loading}
                    pushEntries={step.readable ? push.entriesForTarget(spec.type) : []}
                    runPush={push.run}
                  />
                )}
              </React.Fragment>
            );
          })}
          {trailing}
        </>
      ) : null}
    </div>
  );
}

/**
 * 把业财链条做成一个标签，放进页面的 extraTabs；切到才挂载、才请求。
 */
export function uniTabDetailFundChainTab({
  key = 'fund_chain',
  title,
  document,
  refreshKey,
  header,
  renderStep,
  trailing,
  onReload,
}: {
  key?: string;
  title: React.ReactNode;
  document?: { type: string; id: number };
  refreshKey?: number;
  header?: React.ReactNode;
  renderStep?: UniTabDetailFundChainProps['renderStep'];
  trailing?: React.ReactNode;
  onReload?: () => void;
}): UniTabDetailTab {
  return {
    key,
    label: title,
    children: (
      <div className="uni-tab-detail-tab-body">
        <UniTabDetailFundChain
          document={document}
          refreshKey={refreshKey}
          header={header}
          renderStep={renderStep}
          trailing={trailing}
          onReload={onReload}
        />
      </div>
    ),
  };
}
