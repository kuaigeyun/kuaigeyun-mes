/**
 * 上下游分组表：按单据类型列出状态 / 日期 / 数量 / 金额。
 * 详情页不再自动挂「关联单据」标签（上下游在执行链路里）。本组件只给业务切片标签用。
 *
 * 数据来自 document-relations overview（切到才请求，离开即卸载），只含当前用户有读权限的单据类型；
 * 金额由后端按对端单据的角色字段权限脱敏。单号可点开：已登记详情页签的开页签，其余开关联抽屉
 * （与执行链路同一入口）。下游分组标题栏右侧给「继续生成」：下推登记表里有「本单 → 这类单据」
 * 且当前可做的才出，点了与顶栏「下推」做同一件事。
 * 这类单据没有的列（审核状态 / 数量 / 金额 / 说明）整组不出。
 * 也能裁成业务标签：只看某几类单据（采购订单「资金」），或看另一张单的下游（销售变更单「变更影响」）。
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Button, Dropdown, Tag, Typography } from 'antd';
import type { ColumnType } from 'antd/es/table';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getDocumentRelationOverview } from '../../apps/kuaizhizao/services/document-relation';
import type {
  DocumentRelationBriefItem,
  DocumentRelationOverviewData,
  DocumentRelationOverviewGroup,
} from '../../apps/kuaizhizao/services/document-relation';
import {
  useDocumentPush,
  type DocumentPushState,
} from '../../apps/kuaizhizao/components/DocumentPushMenu';
import type {
  DocumentPushContext,
  DocumentPushEntry,
} from '../../apps/kuaizhizao/constants/documentPushRegistry';
import {
  ReviewStatusEnum,
  getReviewStatusDisplay,
  isDraftStatus,
  isPendingReviewStatus,
  isRejectedStatus,
  isStrictlyAuditedStatus,
  normalizeReviewStatusCode,
} from '../../apps/kuaizhizao/constants/documentStatus';
import { getDocumentStatusLabel } from '../../apps/kuaizhizao/constants/documentStatusLabels';
import {
  DOCUMENT_STATUS_SEMANTIC_COLOR,
  resolveDocumentStatusSemantic,
} from '../../constants/documentStatusColors';
import { MarkerTag, StatusTag } from '../../constants/statusBadges';
import { AmountDisplay } from '../permission';
import { openDocumentDetail } from '../linked-document-detail/documentDetailTab';
import { useOptionalLinkedDocumentDetail } from '../linked-document-detail/LinkedDocumentDetailContext';
import { getApiErrorMessage } from '../../utils/errorHandler';
import { formatBusinessDateOnly, formatDateTimeBySiteSetting, formatQuantity } from '../../utils/format';
import { UNI_TAB_DETAIL_LINE_COL, UniTabDetailLinesTable } from './UniTabDetailLinesTable';
import { useUniTabDetail } from './UniTabDetailContext';
import type { UniTabDetailTab } from './types';

const CODE_WIDTH = 200;
const STATUS_WIDTH = 100;
const DATE_WIDTH = 168;
const QUANTITY_WIDTH = 120;
const AMOUNT_WIDTH = 140;

/** 审核状态已经表达了同一个意思的状态码（草稿 / 待审核 / 已审核 / 已驳回）：状态列不再重复显示 */
const SAME_AS_REVIEW: Record<string, (status: string) => boolean> = {
  [ReviewStatusEnum.DRAFT]: isDraftStatus,
  [ReviewStatusEnum.PENDING]: isPendingReviewStatus,
  [ReviewStatusEnum.APPROVED]: isStrictlyAuditedStatus,
  [ReviewStatusEnum.REJECTED]: isRejectedStatus,
};

export function statusShown(item: { status?: string | null; review_status?: string | null }): boolean {
  if (!item.status) return false;
  return !SAME_AS_REVIEW[normalizeReviewStatusCode(item.review_status)]?.(item.status);
}

/** 后端的金额：没脱敏是数字字符串，按字段权限打码后是「1***0」这类文本，原样显示 */
export function relatedAmountCell(value: string | number | null | undefined) {
  if (value == null || value === '') return '';
  const num = Number(value);
  return Number.isFinite(num) ? <AmountDisplay value={num} /> : String(value);
}

/** 日期列：只有日期的显示日期，带时间的显示到秒 */
export function relatedDateCell(value: string | null | undefined) {
  if (!value) return '';
  return value.length > 10 ? formatDateTimeBySiteSetting(value) : formatBusinessDateOnly(value, '');
}

function RelatedCodeCell({ documentType, item }: { documentType: string; item: DocumentRelationBriefItem }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const linked = useOptionalLinkedDocumentDetail();
  const code = item.document_code || `#${item.document_id}`;
  if (item.is_deleted) {
    return (
      <span style={{ textDecoration: 'line-through', opacity: 0.65 }}>
        {code}
        <Tag color="error" style={{ margin: '0 0 0 8px', lineHeight: '16px', fontSize: 11 }}>
          {t('components.uniPush.pushedDocDeleted')}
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
          documentType,
          item.document_id,
        )
      }
    >
      {code}
    </Button>
  );
}

export type RunPush = (fn: (ctx: DocumentPushContext) => void) => void;

/** 分组标题栏右侧的「继续生成」：一项是一个按钮，分几种做法的是下拉（业财链条的环节标题栏共用） */
export function RelatedGroupAction({ entry, run }: { entry: DocumentPushEntry; run: RunPush }) {
  const { t } = useTranslation();
  const label = entry.label(t);
  const { run: entryRun } = entry;
  if (!entry.children?.length) {
    if (!entryRun) return null;
    return (
      <Button type="link" size="small" onClick={() => run(entryRun)}>
        {label}
      </Button>
    );
  }
  return (
    <Dropdown
      menu={{
        items: entry.children.map((child) => ({
          key: child.key,
          label: child.label(t),
          onClick: () => run(child.run),
        })),
      }}
    >
      <Button type="link" size="small">{label}</Button>
    </Dropdown>
  );
}

function RelatedGroupTable({
  group,
  push,
  loading,
}: {
  group: DocumentRelationOverviewGroup;
  push: DocumentPushState;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const items = group.items;
  // 这类单据整组都没有值的列不出。pick 返回要判断的那个值本身（返回布尔永远算「有」）
  const has = (pick: (item: DocumentRelationBriefItem) => unknown) =>
    items.some((item) => pick(item) != null && pick(item) !== '');
  const showReview = has((item) => item.review_status);
  const showStatus = items.some(statusShown);
  const showQuantity = has((item) => item.quantity);
  const showAmount = has((item) => item.amount);
  const showName = has((item) => item.document_name);
  const directionLabel =
    group.direction === 'upstream'
      ? t('components.uniTabDetail.relatedUpstream')
      : t('components.uniTabDetail.relatedDownstream');
  // 下游分组才谈「继续生成」；上游是本单的来源
  const pushEntries = group.direction === 'downstream' ? push.entriesForTarget(group.document_type) : [];

  const columns: ColumnType<DocumentRelationBriefItem>[] = [
    {
      title: t('components.uniTabDetail.relatedColCode'),
      key: 'document_code',
      width: CODE_WIDTH,
      render: (_: unknown, item) => <RelatedCodeCell documentType={group.document_type} item={item} />,
    },
    ...(showReview
      ? [
          {
            title: t('components.uniTabDetail.relatedColReviewStatus'),
            dataIndex: 'review_status',
            width: STATUS_WIDTH,
            render: (value: string | null | undefined) => {
              if (!value) return '';
              const display = getReviewStatusDisplay(value);
              return <StatusTag color={display.color}>{display.text}</StatusTag>;
            },
          } as ColumnType<DocumentRelationBriefItem>,
        ]
      : []),
    ...(showStatus
      ? [
          {
            title: t('common.status'),
            dataIndex: 'status',
            width: STATUS_WIDTH,
            render: (value: string | null | undefined, item) => {
              if (!statusShown(item)) return '';
              const text = getDocumentStatusLabel(group.document_type, value, t);
              // 配色先看文案（各单据自己的说法登记在全局语义表里），再看状态码
              const semantic =
                resolveDocumentStatusSemantic(text) ?? resolveDocumentStatusSemantic(value);
              return (
                <MarkerTag color={DOCUMENT_STATUS_SEMANTIC_COLOR[semantic ?? 'muted']}>{text}</MarkerTag>
              );
            },
          } as ColumnType<DocumentRelationBriefItem>,
        ]
      : []),
    {
      title: t('components.uniTabDetail.relatedColDate'),
      dataIndex: 'document_date',
      width: DATE_WIDTH,
      render: (value: string | null | undefined) => relatedDateCell(value),
    },
    ...(showQuantity
      ? [
          {
            ...UNI_TAB_DETAIL_LINE_COL.num,
            title: t('common.quantity'),
            dataIndex: 'quantity',
            width: QUANTITY_WIDTH,
            render: (value: string | number | null | undefined) =>
              value == null ? '' : formatQuantity(Number(value)),
          },
        ]
      : []),
    ...(showAmount
      ? [
          {
            ...UNI_TAB_DETAIL_LINE_COL.num,
            title: t('components.uniTabDetail.relatedColAmount'),
            dataIndex: 'amount',
            width: AMOUNT_WIDTH,
            render: (value: string | number | null | undefined) => relatedAmountCell(value),
          },
        ]
      : []),
    ...(showName
      ? [
          {
            title: t('components.uniTabDetail.relatedColName'),
            dataIndex: 'document_name',
            ellipsis: true,
          } as ColumnType<DocumentRelationBriefItem>,
        ]
      : []),
  ];

  return (
    <div className="document-detail-section-table">
      <div
        className={
          pushEntries.length
            ? 'document-detail-line-caption document-detail-line-caption-bar'
            : 'document-detail-line-caption'
        }
      >
        <span>
          {directionLabel} {group.label || group.document_type}
          <Typography.Text type="secondary" style={{ marginLeft: 8, fontWeight: 400 }}>
            ({group.total})
          </Typography.Text>
        </span>
        {pushEntries.length ? (
          <span>
            {pushEntries.map((entry) => (
              <RelatedGroupAction key={entry.key} entry={entry} run={push.run} />
            ))}
          </span>
        ) : null}
      </div>
      <UniTabDetailLinesTable<DocumentRelationBriefItem>
        rowKey="document_id"
        loading={loading}
        dataSource={items}
        columns={columns}
      />
      {group.total > items.length ? (
        <Typography.Text type="secondary" style={{ display: 'block', padding: '4px 12px' }}>
          {t('components.uniTabDetail.relatedTruncated', { shown: items.length, total: group.total })}
        </Typography.Text>
      ) : null}
    </div>
  );
}

export interface UniTabDetailRelatedProps {
  /** 只看这几类单据（裁成「资金」这类业务标签时用）；不传看全部上下游 */
  types?: string[];
  /** 只看上游或只看下游（如变更单的「变更影响」只看原单的下游）；不传上下游都看 */
  direction?: 'upstream' | 'downstream';
  /**
   * 看另一张单的关联（如变更单看原单的下游）；不传看本单。
   * 看别的单时没有「继续生成」：下推登记表是按本单的能力位解析的，对别的单不成立。
   */
  document?: { type: string; id: number };
  /** 没有可看的分组时显示的话；不传用通用的「暂无关联单据」 */
  emptyText?: string;
  /** 变化时重新取（顶栏下推生成下游后由页面刷新） */
  refreshKey?: number;
  /** 在这里「继续生成」了下游单据后重载本单（页面传；不传只刷新关联单据） */
  onReload?: () => void;
}

export function UniTabDetailRelated({
  types,
  direction,
  document,
  emptyText,
  refreshKey = 0,
  onReload,
}: UniTabDetailRelatedProps) {
  const { t } = useTranslation();
  const page = useUniTabDetail();
  const documentType = document?.type ?? page.documentType;
  const documentId = document?.id ?? page.documentId;
  const [localRefresh, setLocalRefresh] = useState(0);
  const [state, setState] = useState<{
    key: string;
    data: DocumentRelationOverviewData | null;
    error: string | null;
  }>({ key: '', data: null, error: null });
  const requestKey = `${documentType}:${documentId}:${refreshKey}:${localRefresh}`;

  useEffect(() => {
    if (documentId == null) return;
    let cancelled = false;
    getDocumentRelationOverview(documentType, documentId)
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

  const push = useDocumentPush(documentType, document ? null : page.record, () => {
    setLocalRefresh((key) => key + 1);
    onReload?.();
  });

  const groups = useMemo(
    () =>
      (state.data?.groups ?? []).filter(
        (group) =>
          (!types || types.includes(group.document_type)) &&
          (!direction || group.direction === direction),
      ),
    [state.data, types, direction],
  );
  const loading = state.key !== requestKey;

  if (loading && !state.data) {
    return <div style={{ minHeight: 120 }} />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {state.error ? (
        <div className="uni-table-detail-empty-panel">{state.error}</div>
      ) : groups.length ? (
        groups.map((group) => (
          <RelatedGroupTable
            key={`${group.direction}-${group.document_type}`}
            group={group}
            push={push}
            loading={loading}
          />
        ))
      ) : (
        <div className="uni-table-detail-empty-panel">
          {emptyText || t('components.uniTabDetail.relatedEmpty')}
        </div>
      )}
    </div>
  );
}

/**
 * 把关联单据裁成一个业务标签，放进页面的 extraTabs；切到才挂载、才请求，与通用「关联单据」标签同一份数据。
 * 按类型裁（如采购订单「资金」只看应付 / 发票 / 付款申请 / 付款单），
 * 或看另一张单的某个方向（如销售变更单「变更影响」看原单的需求 / 需求计算 / 工单）。
 */
export function uniTabDetailRelatedTab({
  key,
  title,
  types,
  direction,
  document,
  emptyText,
  refreshKey,
  onReload,
}: {
  key: string;
  title: React.ReactNode;
  types?: string[];
  direction?: 'upstream' | 'downstream';
  document?: { type: string; id: number };
  emptyText?: string;
  refreshKey?: number;
  onReload?: () => void;
}): UniTabDetailTab {
  return {
    key,
    label: title,
    children: (
      <div className="uni-tab-detail-tab-body">
        <UniTabDetailRelated
          types={types}
          direction={direction}
          document={document}
          emptyText={emptyText}
          refreshKey={refreshKey}
          onReload={onReload}
        />
      </div>
    ),
  };
}
