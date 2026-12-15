/**
 * UniTabDetail「执行链路」标签：生命周期步骤条 + 全链路跟踪（从销售订单详情页抽出）。
 * 全链路节点的默认操作是「查看」：已登记详情页签的单据开页签，其余开关联抽屉。
 */

import React from 'react';
import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DetailDrawerInlineFullChain, type TraceBriefDocument } from '../layout-templates';
import { openDocumentDetail } from '../linked-document-detail/documentDetailTab';
import { useOptionalLinkedDocumentDetail } from '../linked-document-detail/LinkedDocumentDetailContext';
import { UniTabDetailCollaboration } from './UniTabDetailCollaboration';
import { useUniTabDetail } from './UniTabDetailContext';
import type { LifecycleResult } from '../uni-lifecycle';
import type { UniTabDetailTrace } from './types';

function UniTabDetailTraceOpenButton({ doc }: { doc: TraceBriefDocument }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const linked = useOptionalLinkedDocumentDetail();
  return (
    <Button
      type="primary"
      size="small"
      onClick={() =>
        openDocumentDetail(
          navigate,
          (documentType, documentId) =>
            linked?.openLinkedDocumentDetail(documentType, documentId) ?? false,
          doc.document_type,
          doc.document_id,
        )
      }
    >
      {t('components.uniTabDetail.openRelated')}
    </Button>
  );
}

export function UniTabDetailChain({
  lifecycle,
  trace,
  children,
  showFullChain = true,
  showCreatedAt = true,
}: {
  lifecycle?: LifecycleResult | null;
  trace?: UniTabDetailTrace | null;
  /** 生命周期与全链路之间的单据专属区块 */
  children?: React.ReactNode;
  /** timeconfig 全链路关闭时为 false：只留生命周期步骤条 */
  showFullChain?: boolean;
  /** timeconfig「启用」才展示节点创建时间；「只显示单据」为 false */
  showCreatedAt?: boolean;
}) {
  const { documentType, documentId } = useUniTabDetail();
  return (
    <div style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {lifecycle ? (
        <div style={{ flexShrink: 0 }}>
          <UniTabDetailCollaboration lifecycle={lifecycle} />
        </div>
      ) : null}
      {children}
      {showFullChain && documentId != null ? (
        <DetailDrawerInlineFullChain
          documentType={documentType}
          documentId={documentId}
          selfDocumentId={documentId}
          active
          fill
          showCreatedAt={showCreatedAt}
          renderBriefActions={
            trace?.renderBriefActions ?? ((doc: TraceBriefDocument) => <UniTabDetailTraceOpenButton doc={doc} />)
          }
        />
      ) : null}
    </div>
  );
}
