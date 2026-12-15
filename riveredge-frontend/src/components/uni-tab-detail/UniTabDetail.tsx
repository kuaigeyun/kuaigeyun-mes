/**
 * UniTabDetail — 业务单据详情页签（从销售订单详情页抽出，销售订单是它的第一个使用方）。
 *
 * 页面骨架：顶栏（返回 + 标题 + 操作）/ 主栏标签页 + 底部人员条 / 右栏（操作记录 + 评论）。
 * 标准标签：基本信息（字段表 + 明细）→ 单据专属标签 → 执行链路 → 相关附件；没传的内容不出标签。
 * 上下游单据在执行链路里看。单据专属 / 执行链路 / 附件只在切到时挂载，离开即卸载。
 * 全链路 / 操作记录 / 节点时间与详情抽屉同一套 timeconfig（useDetailDrawerFeatures）。
 *
 * 页面只需提供：列表路径与单据类型、标题与编号、顶栏操作、各标签内容。返回列表、页签改名、
 * 操作记录、评论、全链路由本组件负责。
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Button, Result, Space, Spin, Tabs, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DocumentDetailPageLayout } from '../layout-templates/DocumentDetailPageLayout';
import { DOCUMENT_DETAIL_PAGE_TITLE_STYLE } from '../layout-templates/constants';
import { DocumentTrackingTimelineBody, useDocumentTracking } from '../document-tracking-panel';
import { useDetailDrawerFeatures } from '../../hooks/useDetailDrawerFeatures';
import type { UseDocumentTrackingResult } from '../document-tracking-panel/useDocumentTracking';
import { useLeaveFormTab, uniTabKey } from '../uni-tabs/navigateClosingTab';
import { UniTabDetailAttachments } from './UniTabDetailAttachments';
import { UniTabDetailChain } from './UniTabDetailChain';
import { UniTabDetailComments } from './UniTabDetailComments';
import { UniTabDetailPeople } from './UniTabDetailPeople';
import { UniTabDetailProvider } from './UniTabDetailContext';
import type { LifecycleResult } from '../uni-lifecycle';
import type { CustomField } from '../../services/customField';
import type {
  UniTabDetailAttachmentHost,
  UniTabDetailPerson,
  UniTabDetailTab,
  UniTabDetailTrace,
} from './types';

const BASIC_TAB_KEY = 'basic';
const CHAIN_TAB_KEY = 'chain';
const ATTACHMENTS_TAB_KEY = 'attachments';

const TAB_PLACEHOLDER = <div style={{ minHeight: 120 }} />;

export interface UniTabDetailProps {
  /** 列表页路径：顶栏返回时关掉本页签回列表 */
  listPath: string;
  /** 单据类型（与单据跟踪 / 全链路 / 评论所用的一致，如 sales_order） */
  documentType: string;
  /** 路由里的单据 id */
  documentId?: number | null;
  /** 标题前缀，如「销售预测详情」 */
  titlePrefix: React.ReactNode;
  /** 单据编号：拼在标题后；未传 tabTitle 时页签名用这个编号 */
  code?: string | null;
  /** 页签和面包屑末级。传入后不再用单据编号当页签名 */
  tabTitle?: string | null;
  /** 加载中。已有数据时重载不遮挡内容 */
  loading?: boolean;
  /** 加载失败的提示 */
  error?: React.ReactNode;
  onRetry?: () => void;
  /** 顶栏右侧操作（编辑 / 下推 / 删除 / 提交审核 / 打印） */
  actions?: React.ReactNode;
  /** 当前单据数据：基本信息表、印章等子件从这里读 */
  record?: Record<string, any> | null;
  /** 「基本信息」标签内容 */
  basic?: React.ReactNode;
  /**
   * 明细区块：排在「基本信息」标签里字段表的下面；不传不出。
   * 必须用 UniTabDetailLines（自带「明细信息」表名标题栏与表宽），页面不要自己另写表。
   */
  lines?: React.ReactNode;
  /** 单据专属标签，排在「基本信息」之后、「执行链路」之前 */
  extraTabs?: UniTabDetailTab[];
  /** 单据专属标签，排在「执行链路」之后、「相关附件」之前 */
  afterChainTabs?: UniTabDetailTab[];
  /** 生命周期：出「执行链路」标签上方的步骤条 */
  lifecycle?: LifecycleResult | null;
  /** 全链路节点简览的操作；没有生命周期且传 null 时不出「执行链路」标签 */
  trace?: UniTabDetailTrace | null;
  /** 「相关附件」标签的附件中心；不传不出该标签 */
  attachments?: UniTabDetailAttachmentHost | null;
  /** 底部人员条 */
  people?: UniTabDetailPerson[];
  customFields?: CustomField[];
  customFieldValues?: Record<string, unknown>;
  /** 右栏员工评论（可评论的单据类型须在后端注册表登记）；默认开 */
  comments?: boolean;
  /** @提到时检索同事所用的资源前缀 */
  mentionHostResource?: string;
  /**
   * 右栏操作记录上方的附加内容（如工单二维码）。
   * 不改右栏标签结构，只排在「操作记录」上面。
   */
  railHeader?: React.ReactNode;
  /** 重新拉操作记录的键 */
  trackingRefreshKey?: number;
  /** 页面已自取单据跟踪时传入，组件不再重复请求 */
  tracking?: UseDocumentTrackingResult;
  /** 受控的当前标签：页面要按「切到某标签才取数」时自己管 */
  activeTab?: string;
  onTabChange?: (tabKey: string) => void;
  defaultTab?: string;
}

export function UniTabDetail({
  listPath,
  documentType,
  documentId,
  titlePrefix,
  code,
  tabTitle,
  loading = false,
  error,
  onRetry,
  actions,
  record,
  basic,
  lines,
  extraTabs,
  afterChainTabs,
  lifecycle,
  trace,
  attachments,
  people,
  customFields,
  customFieldValues,
  comments = true,
  mentionHostResource,
  railHeader,
  trackingRefreshKey = 0,
  tracking: externalTracking,
  activeTab: activeTabProp,
  onTabChange,
  defaultTab = BASIC_TAB_KEY,
}: UniTabDetailProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const leaveToList = useLeaveFormTab(listPath);
  const { fullChainEnabled, fullChainShowCreatedAt, operationLogEnabled } = useDetailDrawerFeatures();

  const idOk = documentId != null && Number.isFinite(Number(documentId)) && Number(documentId) > 0;
  const resolvedId = idOk ? Number(documentId) : null;

  // 页面已自取时传 undefined，钩子不发请求；操作记录关闭时也不拉跟踪
  const internalTracking = useDocumentTracking(
    externalTracking || !resolvedId || !operationLogEnabled ? undefined : documentType,
    resolvedId ?? undefined,
    trackingRefreshKey,
  );
  const tracking = externalTracking ?? internalTracking;

  useEffect(() => {
    const title = String(tabTitle || code || '').trim();
    if (!title) return;
    const tabKey = uniTabKey(location.pathname, location.search);
    window.dispatchEvent(
      new CustomEvent('riveredge:update-tab-title', {
        detail: { key: tabKey, title },
      }),
    );
  }, [code, location.pathname, location.search, tabTitle]);

  const [internalTab, setInternalTab] = useState(defaultTab);
  const activeTab = activeTabProp ?? internalTab;

  const handleTabChange = (tabKey: string) => {
    setInternalTab(tabKey);
    onTabChange?.(tabKey);
  };

  const contextValue = useMemo(
    () => ({
      documentType,
      documentId: resolvedId,
      record: record ?? null,
      customFields: customFields ?? [],
      customFieldValues: customFieldValues ?? {},
      lifecycle: lifecycle ?? null,
    }),
    [documentType, resolvedId, record, customFields, customFieldValues, lifecycle],
  );

  if (!idOk) {
    return <Result status="error" title={t('components.uniTabDetail.invalidDocument')} />;
  }

  const hasRecord = record != null;

  if (loading && !hasRecord) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
        <Spin />
      </div>
    );
  }

  if (error && !hasRecord) {
    return (
      <Result
        status="error"
        title={error}
        extra={
          onRetry ? (
            <Button type="primary" onClick={onRetry}>
              {t('common.retry')}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const showFullChain = fullChainEnabled && trace !== null && resolvedId != null;
  const showChain = Boolean(lifecycle) || showFullChain;
  const showComments = comments && resolvedId != null;
  const showRail = operationLogEnabled || showComments || railHeader != null;
  const railTabs = operationLogEnabled || showComments;

  const pageTab = (tab: UniTabDetailTab) => ({
    key: tab.key,
    label: tab.label,
    children: activeTab === tab.key ? tab.children : TAB_PLACEHOLDER,
  });

  const tabItems = [
    {
      key: BASIC_TAB_KEY,
      label: t('components.uniTabDetail.tabBasic'),
      // 明细紧跟在基本信息字段表后面：同一标签里先看表头再看明细
      children: (
        // 页签滚动区给直接子元素加 12px 内边距。基本信息必须包在这一层里，
        // 内边距才不会落到印章容器上，印章才能和销售订单一样压在表格右上角。
        <div className="uni-tab-detail-tab-body">
          {basic}
          {lines ? <div className="uni-tab-detail-lines">{lines}</div> : null}
        </div>
      ),
    },
    ...(extraTabs ?? []).map(pageTab),
    ...(showChain
      ? [
          {
            key: CHAIN_TAB_KEY,
            label: t('components.uniTabDetail.tabChain'),
            children:
              activeTab === CHAIN_TAB_KEY ? (
                <UniTabDetailChain
                  lifecycle={lifecycle}
                  trace={trace ?? undefined}
                  showFullChain={showFullChain}
                  showCreatedAt={fullChainShowCreatedAt}
                />
              ) : (
                TAB_PLACEHOLDER
              ),
          },
        ]
      : []),
    ...(afterChainTabs ?? []).map(pageTab),
    ...(attachments
      ? [
          {
            key: ATTACHMENTS_TAB_KEY,
            label: t('components.uniTabDetail.tabAttachments'),
            children:
              activeTab === ATTACHMENTS_TAB_KEY ? (
                <UniTabDetailAttachments hostUpload={attachments} />
              ) : (
                TAB_PLACEHOLDER
              ),
          },
        ]
      : []),
  ];

  return (
    <UniTabDetailProvider value={contextValue}>
      <DocumentDetailPageLayout
        header={
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              width: '100%',
            }}
          >
            <Space size={8}>
              <Button
                type="text"
                icon={<ArrowLeftOutlined />}
                aria-label={t('common.back')}
                onClick={leaveToList}
              />
              <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
                {titlePrefix}
                {code ? ` ${code}` : ''}
              </Typography.Title>
            </Space>
            {actions}
          </div>
        }
        main={
          <>
            <Tabs
              className="document-detail-page-tabs"
              activeKey={activeTab}
              onChange={handleTabChange}
              items={tabItems}
            />
            {people && people.length > 0 ? (
              <div className="document-detail-page-people">
                <UniTabDetailPeople items={people} />
              </div>
            ) : null}
          </>
        }
        rail={
          showRail ? (
            <>
              {railHeader ? (
                <div style={{ flexShrink: 0, padding: '12px 12px 8px', textAlign: 'center' }}>
                  {railHeader}
                </div>
              ) : null}
              {railTabs ? (
            <Tabs
              className="document-detail-page-tabs"
              items={[
                ...(operationLogEnabled
                  ? [
                      {
                        key: 'timeline',
                        label: t('app.uniDetail.sectionTimeline'),
                        children: tracking.data ? (
                          <DocumentTrackingTimelineBody data={tracking.data} />
                        ) : tracking.error ? (
                          <Typography.Text type="secondary">
                            {t('components.uniTabDetail.emptyTimeline')}
                          </Typography.Text>
                        ) : (
                          <Typography.Text type="secondary">{t('common.loading')}</Typography.Text>
                        ),
                      },
                    ]
                  : []),
                ...(showComments
                  ? [
                      {
                        key: 'comments',
                        label: t('app.uniDetail.tabComments'),
                        children: (
                          <UniTabDetailComments
                            documentType={documentType}
                            documentId={resolvedId}
                            mentionHostResource={mentionHostResource}
                          />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
              ) : null}
            </>
          ) : undefined
        }
      />
    </UniTabDetailProvider>
  );
}

/** 详情页签路由约定用 :id，从这里取单据 id */
export function useUniTabDetailId(paramName = 'id'): { documentId: number; idOk: boolean } {
  const params = useParams<Record<string, string | undefined>>();
  const documentId = Number(params[paramName]);
  const idOk = Number.isFinite(documentId) && documentId > 0;
  return { documentId, idOk };
}
