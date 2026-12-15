/**
 * UniTabDetail 共享类型。
 */

import type { ReactNode } from 'react';
import type { LifecycleResult } from '../uni-lifecycle';
import type { TraceBriefDocument } from '../layout-templates/DetailDrawerInlineFullChain';
import type { DocumentAttachmentCenterHostUpload } from '../../apps/kuaizhizao/components/DocumentAttachmentCenterPane';
import type { CustomField } from '../../services/customField';

/** 主栏里插在「明细」「执行链路」之间的单据专属标签 */
export interface UniTabDetailTab {
  key: string;
  label: ReactNode;
  children: ReactNode;
}

/** 底部人员条的一格 */
export interface UniTabDetailPerson {
  key: string;
  label: ReactNode;
  value: ReactNode;
}

/** 全链路节点简览里的操作；不传时默认给「查看」按钮（已登记详情页签的单据开页签，否则开关联抽屉） */
export interface UniTabDetailTrace {
  renderBriefActions?: (doc: TraceBriefDocument) => ReactNode;
}

/** 「相关附件」标签：附件中心 + 本单附件补充上传 */
export type UniTabDetailAttachmentHost = DocumentAttachmentCenterHostUpload;

export interface UniTabDetailContextValue {
  documentType: string;
  documentId: number | null;
  /** 页面当前的单据数据，供基本信息 / 印章等子件读取 */
  record: Record<string, any> | null;
  customFields: CustomField[];
  customFieldValues: Record<string, unknown>;
  lifecycle: LifecycleResult | null;
}

export const UNI_TAB_DETAIL_TAB_KEYS = {
  basic: 'basic',
  chain: 'chain',
  attachments: 'attachments',
} as const;
