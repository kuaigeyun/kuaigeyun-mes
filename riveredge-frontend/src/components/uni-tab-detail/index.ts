/**
 * UniTabDetail — 业务单据详情页签组件族（契约见 .agents/skills/document-detail-unitab）。
 *
 * 页面：UniTabDetail（骨架）+ useUniTabDetailPage（按路由 id 加载）。
 * 子件：基本信息表 / 明细区块（表名标题栏 + 明细表）/ 印章 / 人员条 / 生命周期 / 执行链路 / 评论 / 标准顶栏操作。
 */

export { UniTabDetail, useUniTabDetailId } from './UniTabDetail';
export type { UniTabDetailProps } from './UniTabDetail';
export { useUniTabDetailPage } from './useUniTabDetailPage';
export type { UniTabDetailPageOptions } from './useUniTabDetailPage';
export { UniTabDetailBasic } from './UniTabDetailBasic';
export {
  UniTabDetailLines,
  UniTabDetailLinesTable,
  UNI_TAB_DETAIL_LINE_COL,
} from './UniTabDetailLinesTable';
export type { UniTabDetailLinesProps, UniTabDetailLinesTableProps } from './UniTabDetailLinesTable';
export { UniTabDetailStamp, UniTabDetailStamps } from './UniTabDetailStamps';
export { UniTabDetailPeople, uniTabDetailPersonName } from './UniTabDetailPeople';
export { UniTabDetailCollaboration } from './UniTabDetailCollaboration';
export { UniTabDetailChain } from './UniTabDetailChain';
export { UniTabDetailAttachments } from './UniTabDetailAttachments';
export { UniTabDetailRelated, uniTabDetailRelatedTab } from './UniTabDetailRelated';
export type { UniTabDetailRelatedProps } from './UniTabDetailRelated';
export { UniTabDetailFundChain, uniTabDetailFundChainTab } from './UniTabDetailFundChain';
export type { UniTabDetailFundChainProps } from './UniTabDetailFundChain';
export { UniTabDetailComments } from './UniTabDetailComments';
export { UniTabDetailActions } from './UniTabDetailActions';
export type { UniTabDetailPrintAction } from './UniTabDetailActions';
export { UniTabDetailProvider, useUniTabDetail, useOptionalUniTabDetail } from './UniTabDetailContext';
export type {
  UniTabDetailTab,
  UniTabDetailPerson,
  UniTabDetailTrace,
  UniTabDetailAttachmentHost,
  UniTabDetailContextValue,
} from './types';
