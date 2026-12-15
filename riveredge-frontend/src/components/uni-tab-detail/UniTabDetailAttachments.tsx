/**
 * UniTabDetail「相关附件」标签：附件中心（聚合上游带来的附件 + 系统附件）+ 本单附件补充上传。
 * 懒加载：切到该标签才请求。
 */

import React, { lazy, Suspense } from 'react';
import { Spin } from 'antd';
import { useUniTabDetail } from './UniTabDetailContext';
import type { UniTabDetailAttachmentHost } from './types';

const LazyDocumentAttachmentCenterPane = lazy(() =>
  import('../../apps/kuaizhizao/components/DocumentAttachmentCenterPane').then((m) => ({
    default: m.DocumentAttachmentCenterPane,
  })),
);

export function UniTabDetailAttachments({ hostUpload }: { hostUpload: UniTabDetailAttachmentHost | null }) {
  const { documentType, documentId } = useUniTabDetail();
  if (documentId == null) return <div style={{ minHeight: 120 }} />;
  return (
    <Suspense fallback={<Spin />}>
      <LazyDocumentAttachmentCenterPane
        documentType={documentType}
        documentId={documentId}
        active
        hostUpload={hostUpload}
      />
    </Suspense>
  );
}
