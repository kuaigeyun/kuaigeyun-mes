/**
 * 订单评审徽章展示（列表 / 详情 / 评审弹窗唯一路径）
 * 状态走全局 documentStatusColors + StatusTag；紧急度 / 风险 / 部门结论走 MarkerTag filled。
 */

import React from 'react';
import type { TFunction } from 'i18next';
import { MarkerTag } from '../../../constants/statusBadges';
import { renderDocumentStatusTag } from '../../../utils/documentLifecycleStatusTag';
import { translateLifecycleStageByKey } from '../../../utils/globalLifecycleI18n';
import { partnerSettlementTermsLabel } from '../../master-data/utils/partner-static-labels';

/** 表单分段：紧急度与风险均为 低/中/高 三档（紧急度存库仍为 low | normal | high） */
export function buildSalesReviewUrgencySegmentedOptions(t: TFunction) {
  return [
    { label: t('app.kuaizhizao.salesReview.risk.low'), value: 'low' },
    { label: t('app.kuaizhizao.salesReview.risk.medium'), value: 'normal' },
    { label: t('app.kuaizhizao.salesReview.risk.high'), value: 'high' },
  ];
}

export function buildSalesReviewRiskSegmentedOptions(t: TFunction) {
  return [
    { label: t('app.kuaizhizao.salesReview.risk.low'), value: 'low' },
    { label: t('app.kuaizhizao.salesReview.risk.medium'), value: 'medium' },
    { label: t('app.kuaizhizao.salesReview.risk.high'), value: 'high' },
  ];
}

/** 历史 urgent 在表单中归入「高」档展示与编辑 */
export function coerceSalesReviewUrgencyForForm(
  value?: string | null,
): 'low' | 'normal' | 'high' {
  const v = String(value || 'normal').toLowerCase();
  if (v === 'low') return 'low';
  if (v === 'high' || v === 'urgent') return 'high';
  return 'normal';
}

/** 紧急度：低灰 → 正常蓝 → 高橙 → 加急红（非流程状态，仍用 MarkerTag） */
export function salesReviewUrgencyMarkerColor(value?: string | null): string {
  switch (String(value || 'normal').toLowerCase()) {
    case 'low':
      return 'default';
    case 'normal':
      return 'processing';
    case 'high':
      return 'warning';
    case 'urgent':
      return 'error';
    default:
      return 'default';
  }
}

/** 风险级次：低绿 → 中橙 → 高红 */
export function salesReviewRiskMarkerColor(value?: string | null): string {
  switch (String(value || 'medium').toLowerCase()) {
    case 'low':
      return 'success';
    case 'medium':
      return 'warning';
    case 'high':
      return 'error';
    default:
      return 'default';
  }
}

export function translateSalesReviewStatus(t: TFunction, status?: string | null): string {
  const key = String(status || 'draft').trim().toLowerCase();
  const domainKey = `app.kuaizhizao.salesReview.status.${key}`;
  const domain = t(domainKey);
  if (domain && domain !== domainKey) return domain;
  return translateLifecycleStageByKey(t, key);
}

export function translateSalesReviewUrgency(t: TFunction, value?: string | null): string {
  const key = String(value || 'normal').trim().toLowerCase();
  const domainKey = `app.kuaizhizao.salesReview.urgency.${key}`;
  const domain = t(domainKey);
  if (domain && domain !== domainKey) return domain;
  return '—';
}

export function translateSalesReviewRisk(t: TFunction, value?: string | null): string {
  const key = String(value || 'medium').trim().toLowerCase();
  const domainKey = `app.kuaizhizao.salesReview.risk.${key}`;
  const domain = t(domainKey);
  if (domain && domain !== domainKey) return domain;
  return '—';
}

export function renderSalesReviewStatusTag(t: TFunction, status?: string | null): React.ReactNode {
  return renderDocumentStatusTag(translateSalesReviewStatus(t, status), status || 'draft');
}

export function renderSalesReviewUrgencyMarkerTag(
  t: TFunction,
  value?: string | null,
): React.ReactNode {
  return (
    <MarkerTag color={salesReviewUrgencyMarkerColor(value)}>
      {translateSalesReviewUrgency(t, value)}
    </MarkerTag>
  );
}

export function renderSalesReviewRiskMarkerTag(
  t: TFunction,
  value?: string | null,
): React.ReactNode {
  return (
    <MarkerTag color={salesReviewRiskMarkerColor(value)}>
      {translateSalesReviewRisk(t, value)}
    </MarkerTag>
  );
}

/** 评审单头 settlement_method 存客商结算方式码，与销售订单 settlement_terms_code 一致 */
export function formatSalesReviewSettlementDisplay(t: TFunction, code?: string | null): string {
  return partnerSettlementTermsLabel(t, code);
}

/** 评审单头 payment_cycle：新数据为天数字符串；历史可能为 PAYMENT_TERMS 字典值 */
export function formatSalesReviewPaymentCycleDisplay(
  t: TFunction,
  raw?: string | null,
): string {
  const text = String(raw ?? '').trim();
  if (!text) return '—';
  if (/^\d+$/.test(text)) {
    return t('app.kuaizhizao.salesOrder.paymentCycleDaysValue', { days: Number(text) });
  }
  return text;
}

export function renderSalesReviewDeptOpinionResultTag(
  t: TFunction,
  result?: string | null,
): React.ReactNode {
  if (result === 'pass') {
    return <MarkerTag color="success">{t('app.kuaizhizao.salesReview.opinionPass')}</MarkerTag>;
  }
  if (result === 'fail') {
    return <MarkerTag color="error">{t('app.kuaizhizao.salesReview.opinionFail')}</MarkerTag>;
  }
  return <MarkerTag color="warning">{t('app.kuaizhizao.salesReview.deptPending')}</MarkerTag>;
}
