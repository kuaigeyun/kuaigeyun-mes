/**
 * 工作台 KPI 面板：单 Card 整合时间筛选 + 1×4 指标行（工单 / 工序 / 设备 / 质量）
 */

import React, { useMemo } from 'react';
import { Card, Segmented } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { NavigateFunction } from 'react-router-dom';
import type { TFunction } from 'i18next';
import {
  getProcessProgress,
  type ProcessProgressItem,
  type StatisticsResponse,
} from '../../../services/dashboard';
import { DASHBOARD_SECTION_CARD_CLASS } from './dashboardCardSurface';
import DashboardKpiRichCard, {
  formatDashboardMetric,
  formatDashboardRate,
  type DashboardKpiMainSemantic,
} from './DashboardKpiRichCard';

export type DashboardTimeRange =
  | 'today'
  | 'yesterday'
  | 'thisWeek'
  | 'thisMonth'
  | 'last7days'
  | 'last30days'
  | 'all';

const TIME_RANGE_OPTIONS: DashboardTimeRange[] = [
  'today',
  'yesterday',
  'thisWeek',
  'thisMonth',
  'last7days',
  'last30days',
  'all',
];

const TIME_RANGE_I18N: Record<DashboardTimeRange, string> = {
  today: 'pages.dashboard.timeToday',
  yesterday: 'pages.dashboard.timeYesterday',
  thisWeek: 'pages.dashboard.timeThisWeek',
  thisMonth: 'pages.dashboard.timeThisMonth',
  last7days: 'pages.dashboard.timeLast7Days',
  last30days: 'pages.dashboard.timeLast30Days',
  all: 'pages.dashboard.timeAll',
};

export interface DashboardKpiPanelProps {
  timeRange: DashboardTimeRange;
  onTimeRangeChange: (value: DashboardTimeRange) => void;
  statistics: StatisticsResponse | undefined;
  isDark: boolean;
  t: TFunction;
  navigate: NavigateFunction;
  cardRadius: number;
  kpiCellHeight?: number;
  layoutGutter: number;
  /** 撑满左侧顶区剩余高度（与右侧日历对齐） */
  fillHeight?: boolean;
}

type KpiItemConfig = {
  titleKey: string;
  subtitleKey: string;
  mainSuffixKey?: string;
  mainSemantic?: DashboardKpiMainSemantic;
  path: string;
  getMainValue: (
    stats: StatisticsResponse | undefined,
    processItems: ProcessProgressItem[] | undefined,
  ) => React.ReactNode;
  getMainNumeric: (
    stats: StatisticsResponse | undefined,
    processItems: ProcessProgressItem[] | undefined,
  ) => number | null | undefined;
  getRightTop: (
    stats: StatisticsResponse | undefined,
    processItems: ProcessProgressItem[] | undefined,
    tr: TFunction,
  ) => { label: string; value: React.ReactNode };
  getRightBottom: (
    stats: StatisticsResponse | undefined,
    processItems: ProcessProgressItem[] | undefined,
    tr: TFunction,
  ) => { label: string; value: React.ReactNode };
};

function aggregateProcessProgress(items: ProcessProgressItem[] | undefined) {
  if (!items?.length) {
    return { processCount: 0, taskCount: 0, avgProgress: 0, qualifiedQuantity: 0 };
  }
  let taskCount = 0;
  let progressSum = 0;
  let qualifiedQuantity = 0;
  for (const row of items) {
    taskCount += row.task_count ?? 0;
    progressSum += row.current_progress ?? 0;
    qualifiedQuantity += row.qualified_quantity ?? 0;
  }
  return {
    processCount: items.length,
    taskCount,
    avgProgress: progressSum / items.length,
    qualifiedQuantity,
  };
}

function buildKpiItems(_t: TFunction): KpiItemConfig[] {
  return [
    {
      titleKey: 'pages.dashboard.statWorkOrderBlock',
      subtitleKey: 'pages.dashboard.kpiSubWorkOrderBlock',
      mainSuffixKey: 'pages.dashboard.unitOrder',
      mainSemantic: 'work_order_wip',
      path: '/apps/kuaizhizao/production-execution/work-orders?status=in_progress',
      getMainValue: (s) => formatDashboardMetric(s?.production?.in_progress),
      getMainNumeric: (s) => s?.production?.in_progress ?? null,
      getRightTop: (s, _p, tr) => ({
        label: tr('pages.dashboard.kpiSideTotalOrders'),
        value: `${formatDashboardMetric(s?.production?.total)}${tr('pages.dashboard.unitOrder')}`,
      }),
      getRightBottom: (s, _p, tr) => ({
        label: tr('pages.dashboard.statWorkOrderCompletion'),
        value: `${formatDashboardRate(s?.production?.completion_rate)}%`,
      }),
    },
    {
      titleKey: 'pages.dashboard.statProcessBlock',
      subtitleKey: 'pages.dashboard.kpiSubProcessBlock',
      mainSuffixKey: 'pages.dashboard.kpiSideProcessTaskUnit',
      mainSemantic: 'process_active',
      path: '/apps/kuaizhizao/production-execution/work-orders?status=in_progress',
      getMainValue: (_s, p) => formatDashboardMetric(aggregateProcessProgress(p).taskCount),
      getMainNumeric: (_s, p) => aggregateProcessProgress(p).taskCount,
      getRightTop: (_s, p, tr) => ({
        label: tr('pages.dashboard.kpiSideProcessCount'),
        value: `${formatDashboardMetric(aggregateProcessProgress(p).processCount)}${tr('pages.dashboard.kpiSideProcessUnit')}`,
      }),
      getRightBottom: (_s, p, tr) => ({
        label: tr('pages.dashboard.kpiSideProcessAvgProgress'),
        value: `${formatDashboardRate(aggregateProcessProgress(p).avgProgress)}%`,
      }),
    },
    {
      titleKey: 'pages.dashboard.statEquipmentBlock',
      subtitleKey: 'pages.dashboard.kpiSubEquipmentAssets',
      mainSuffixKey: 'pages.dashboard.unitDevice',
      mainSemantic: 'equipment_total',
      path: '/apps/kuaizhizao/equipment-management/dashboard',
      getMainValue: (s) => formatDashboardMetric(s?.equipment?.total_count),
      getMainNumeric: (s) => s?.equipment?.total_count ?? null,
      getRightTop: (s, _p, tr) => ({
        label: tr('pages.dashboard.kpiSideEquipmentFaulty'),
        value: `${formatDashboardMetric(s?.equipment?.faulty_count)}${tr('pages.dashboard.unitDevice')}`,
      }),
      getRightBottom: (s, _p, tr) => ({
        label: tr('pages.dashboard.kpiSideEquipmentAvailability'),
        value: `${formatDashboardRate(s?.equipment?.availability_rate)}%`,
      }),
    },
    {
      titleKey: 'pages.dashboard.statQualityBlock',
      subtitleKey: 'pages.dashboard.kpiSubQualityInRange',
      mainSemantic: 'quality_rate',
      path: '/apps/kuaizhizao/quality-management/inspection-center',
      getMainValue: (s) => formatDashboardRate(s?.quality?.quality_rate),
      getMainNumeric: (s) => s?.quality?.quality_rate ?? null,
      getRightTop: (s, _p, tr) => ({
        label: tr('pages.dashboard.statQualityOpenSuffix'),
        value: formatDashboardMetric(s?.quality?.open_exceptions),
      }),
      getRightBottom: (s, _p, tr) => ({
        label: tr('pages.dashboard.statFirstPassYield'),
        value: `${formatDashboardRate(s?.quality?.first_pass_yield_rate)}%`,
      }),
    },
  ];
}

/** KPI 面板高度：左侧顶区总高 − 欢迎行 − 间距 */
export function getDashboardKpiPanelHeight(
  calendarWidgetHeight: number,
  welcomeLineHeight: number,
  layoutGutter: number,
): number {
  return calendarWidgetHeight - welcomeLineHeight - layoutGutter;
}

export default function DashboardKpiPanel({
  timeRange,
  onTimeRangeChange,
  statistics,
  isDark,
  t,
  navigate,
  cardRadius,
  kpiCellHeight = 132,
  layoutGutter,
  fillHeight = false,
}: DashboardKpiPanelProps) {
  const kpiItems = useMemo(() => buildKpiItems(t), [t]);
  const { data: processProgressItems } = useQuery({
    queryKey: ['dashboard-kpi-process-progress'],
    queryFn: () => getProcessProgress(false),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  });

  const segmentedOptions = TIME_RANGE_OPTIONS.map((key) => ({
    label: t(TIME_RANGE_I18N[key]),
    value: key,
  }));

  return (
    <Card
      variant="borderless"
      className={[
        'dashboard-kpi-panel',
        DASHBOARD_SECTION_CARD_CLASS,
        fillHeight ? 'dashboard-kpi-panel--fill' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        borderRadius: cardRadius,
        flexShrink: fillHeight ? undefined : 0,
        flex: fillHeight ? '1 1 0' : undefined,
        minHeight: fillHeight ? 0 : undefined,
        ...(fillHeight
          ? {}
          : { ['--dashboard-kpi-cell-height' as string]: `${kpiCellHeight}px` }),
      }}
      styles={{
        body: {
          padding: '12px 16px 16px',
          ...(fillHeight
            ? {
                flex: '1 1 0',
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
              }
            : {}),
        },
      }}
    >
      <div className="dashboard-kpi-panel-toolbar" style={{ marginBottom: layoutGutter }}>
        <Segmented
          className="dashboard-kpi-panel-segmented"
          value={timeRange}
          options={segmentedOptions}
          onChange={(value) => onTimeRangeChange(value as DashboardTimeRange)}
          size="small"
        />
      </div>
      <div className="dashboard-kpi-panel-grid">
        {kpiItems.map((item) => (
          <DashboardKpiRichCard
            key={item.titleKey}
            embedded
            title={t(item.titleKey)}
            mainValue={item.getMainValue(statistics, processProgressItems)}
            mainSuffix={item.mainSuffixKey ? t(item.mainSuffixKey) : '%'}
            subtitle={t(item.subtitleKey)}
            rightTop={item.getRightTop(statistics, processProgressItems, t)}
            rightBottom={item.getRightBottom(statistics, processProgressItems, t)}
            isDark={isDark}
            mainSemantic={item.mainSemantic}
            mainNumeric={item.getMainNumeric(statistics, processProgressItems)}
            onClick={() => navigate(item.path)}
          />
        ))}
      </div>
    </Card>
  );
}
