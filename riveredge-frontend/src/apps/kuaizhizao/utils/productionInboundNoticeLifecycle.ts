/**
 * 生产入库通知生命周期：待入库 → 已通知 → 已入库
 */

import { createLifecycleResolver } from './createLifecycleResolver';
import { requireI18nText, type LifecycleTranslateFn } from './lifecycleI18n';
import {
  resolveListLifecycleStageFromSearch,
  toListLifecycleStageApiParams,
} from '../../../utils/listLifecycleStage';
import { extractProTableSort, pickListSearchKeyword } from '../../../utils/tableQueryKey';

const P = 'app.kuaizhizao.productionInboundNotice';

export const PRODUCTION_INBOUND_NOTICE_LIFECYCLE_STAGE_LABELS = ['待入库', '已通知', '已入库'] as const;

const STAGE_I18N: Record<string, string> = {
  待入库: `${P}.statusPendingInbound`,
  已通知: `${P}.statusNotified`,
  已入库: `${P}.statusReceived`,
};

export const getProductionInboundNoticeLifecycle = createLifecycleResolver({
  stageDefs: [
    { key: 'pending_inbound', label: '待入库', labelKey: `${P}.statusPendingInbound` },
    { key: 'notified', label: '已通知', labelKey: `${P}.statusNotified` },
    { key: 'received', label: '已入库', labelKey: `${P}.statusReceived` },
  ],
  statusToKey: {
    待入库: 'pending_inbound',
    已通知: 'notified',
    已入库: 'received',
  },
  nextStepSuggestionKeys: {
    pending_inbound: [`${P}.lifecycleNextReview`, `${P}.lifecycleNextNotify`],
    notified: [`${P}.lifecycleNextInbound`],
    received: [],
  },
  successKeys: ['received'],
});

export function buildProductionInboundNoticeLifecycleValueEnum(
  t: LifecycleTranslateFn,
): Record<string, { text: string }> {
  return Object.fromEntries(
    PRODUCTION_INBOUND_NOTICE_LIFECYCLE_STAGE_LABELS.map((stage) => [
      stage,
      { text: requireI18nText(t, STAGE_I18N[stage]!) },
    ]),
  );
}

export function resolveProductionInboundNoticeListLifecycleParams(
  searchFormValues?: Record<string, unknown> | null,
  params?: Record<string, unknown> | null,
): { status?: string } {
  const stage = resolveListLifecycleStageFromSearch(searchFormValues, params, {
    allowedStages: [...PRODUCTION_INBOUND_NOTICE_LIFECYCLE_STAGE_LABELS],
  });
  const api = toListLifecycleStageApiParams(stage);
  return api.lifecycle_stage ? { status: api.lifecycle_stage } : {};
}

export function resolveProductionInboundNoticeListApiParams(
  params: { current?: number; pageSize?: number },
  sort?: Record<string, unknown>,
  searchFormValues?: Record<string, unknown> | null,
): Record<string, unknown> {
  const lifecycleParams = resolveProductionInboundNoticeListLifecycleParams(searchFormValues, params);
  const { sortBy, sortOrder } = extractProTableSort(sort ?? {});
  const orderBy =
    sortBy && sortOrder ? (sortOrder === 'desc' ? `-${sortBy}` : sortBy) : undefined;
  const fuzzyKeyword = pickListSearchKeyword(searchFormValues);

  return {
    skip: ((params.current || 1) - 1) * (params.pageSize || 20),
    limit: params.pageSize || 20,
    keyword: fuzzyKeyword || undefined,
    ...lifecycleParams,
    ...(orderBy ? { order_by: orderBy } : {}),
  };
}