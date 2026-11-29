import React, { useMemo, useCallback } from 'react';
import { App, Typography } from 'antd';
import {
  InboxOutlined,
  AlertOutlined,
  CheckCircleOutlined,
  SwapOutlined,
  ImportOutlined,
  ExportOutlined,
  AppstoreOutlined,
  HistoryOutlined,
  FormOutlined,
  RetweetOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { getWarehouseDashboardSummary, type WarehouseDashboardSummary } from '../../../services/warehouse-dashboard';
import { inventoryAlertApi } from '../../../services/inventory-alert';
import { mesDashboardService } from '../../../services/dashboard';
import { useDashboardRequest } from '../../../utils/dashboardRequestOptions';
import { AmountDisplay } from '../../../../../components/permission';
import { KUAIZHIZAO_WAREHOUSE_INVENTORY_FIELD_RESOURCE as INV } from '../../../constants/fieldPermissionResources';
import {
  ModuleCenterLayout,
  ModuleKpiRow,
  ModuleShortcutGrid,
  ModuleActionPanel,
  ModuleActionMasonry,
  ModuleTodoList,
  ModuleQueueList,
  ModuleChartPanel,
  ModuleTrendLine,
  showMasonryCard,
  masonryWeightFromRows,
  resolveMasonryEmptyFallback,
} from '../../../components/module-center';
import type { ModuleKpiDef, ModuleQueueRowMapper, ModuleShortcutDef } from '../../../components/module-center';

const { Text } = Typography;
import { inventoryAlertLevelLabel, inventoryAlertLevelTagColor } from '../../../utils/warehouseListCore';
import { MarkerTag } from '../../../../../constants/statusBadges';

const WAREHOUSE_INBOUND_PATH = '/apps/kuaizhizao/warehouse-management/inbound';
const WAREHOUSE_OUTBOUND_PATH = '/apps/kuaizhizao/warehouse-management/outbound';

/** 待办出入库 KPI：仅有待出库时进出库 Hub，否则进数量更多的一侧（持平时优先出库）。 */
function resolveWarehousePendingInOutPath(pendingInbound: number, pendingOutbound: number): string {
  if (pendingOutbound > 0 && pendingInbound === 0) {
    return WAREHOUSE_OUTBOUND_PATH;
  }
  if (pendingInbound > 0 && pendingOutbound === 0) {
    return WAREHOUSE_INBOUND_PATH;
  }
  if (pendingOutbound > pendingInbound) {
    return WAREHOUSE_OUTBOUND_PATH;
  }
  if (pendingInbound > pendingOutbound) {
    return WAREHOUSE_INBOUND_PATH;
  }
  return WAREHOUSE_OUTBOUND_PATH;
}

const WarehouseDashboard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const { data, loading } = useDashboardRequest(
    () => getWarehouseDashboardSummary({ recent_limit: 8 }),
    'kz:warehouse-dashboard:summary',
    {
      onError: (e: { message?: string }) =>
        message.error(e?.message || t('app.kuaizhizao.warehouseDashboard.loadFailed')),
    },
  );
  const { data: todosData, loading: todosLoading } = useDashboardRequest(
    () => mesDashboardService.getTodosByModule('warehouse', 8),
    'kz:warehouse-dashboard:todos',
  );
  const { data: trendData, loading: trendLoading } = useDashboardRequest(
    mesDashboardService.getWarehouseTrend,
    'kz:warehouse-dashboard:trend',
  );
  const { data: alertRows, loading: alertsLoading } = useDashboardRequest(async () => {
    const res = await inventoryAlertApi.list({ limit: 6, status: 'pending' });
    return Array.isArray(res) ? res : (res as { items?: unknown[] })?.items ?? [];
  }, 'kz:warehouse-dashboard:inventory-alerts');

  const s = data as WarehouseDashboardSummary | undefined;
  const todos = todosData?.items || [];

  const normalSkuPercent = useMemo(() => {
    if (!s || s.total_sku <= 0) return 100;
    return Math.min(100, Math.round((s.normal_stock / s.total_sku) * 100));
  }, [s]);

  const healthTone = useMemo(() => {
    if ((s?.out_of_stock ?? 0) > 0) return 'error';
    if ((s?.low_stock ?? 0) > 0) return 'warning';
    return 'success';
  }, [s]);

  const healthVisual =
    healthTone === 'success'
      ? {
          gradient: 'linear-gradient(135deg, #52c41a 0%, #95de64 100%)',
          icon: <CheckCircleOutlined style={{ fontSize: 24, color: '#fff' }} />,
        }
      : healthTone === 'warning'
        ? {
            gradient: 'linear-gradient(135deg, #fa8c16 0%, #ffc069 100%)',
            icon: <AlertOutlined style={{ fontSize: 24, color: '#fff' }} />,
          }
        : {
            gradient: 'linear-gradient(135deg, #ff4d4f 0%, #ff7875 100%)',
            icon: <AlertOutlined style={{ fontSize: 24, color: '#fff' }} />,
          };

  const kpis: ModuleKpiDef[] = useMemo(
    () => [
      {
        key: 'value',
        title: t('app.kuaizhizao.warehouseDashboard.kpi.totalInventoryValue'),
        value: (
          <AmountDisplay
            resource={INV}
            fieldName="total_amount"
            value={s?.total_inventory_value != null ? Number(s.total_inventory_value) : null}
            prefix=""
            style={{ fontSize: 30, fontWeight: 700 }}
          />
        ),
        subtitle: t('app.kuaizhizao.warehouseDashboard.kpi.totalInventoryValueSubtitle'),
        icon: <InboxOutlined style={{ fontSize: 24, color: '#fff' }} />,
        gradient: 'linear-gradient(135deg, #1890ff 0%, #36cfc9 100%)',
        onClick: () => navigate('/apps/kuaizhizao/warehouse-management/inventory'),
        sideMetrics: [
          {
            label: t('app.kuaizhizao.warehouseDashboard.kpi.totalQuantity'),
            value: s?.total_quantity ?? 0,
          },
        ],
      },
      {
        key: 'health',
        title: t('app.kuaizhizao.warehouseDashboard.kpi.inventoryHealth'),
        value: `${normalSkuPercent}%`,
        subtitle: t('app.kuaizhizao.warehouseDashboard.kpi.inventoryHealthSubtitle', {
          lowStock: s?.low_stock ?? 0,
          outOfStock: s?.out_of_stock ?? 0,
        }),
        icon: healthVisual.icon,
        gradient: healthVisual.gradient,
        onClick: () => navigate('/apps/kuaizhizao/warehouse-management/inventory-alert'),
        progress: normalSkuPercent,
        sideMetrics: [
          {
            label: t('app.kuaizhizao.warehouseDashboard.kpi.skuCount'),
            value: s?.total_sku ?? 0,
          },
        ],
      },
      {
        key: 'pending',
        title: t('app.kuaizhizao.warehouseDashboard.kpi.pendingInOut'),
        value: (s?.pending_inbound || 0) + (s?.pending_outbound || 0),
        subtitle: s?.overdue_inbound
          ? t('app.kuaizhizao.warehouseDashboard.kpi.pendingSubtitleOverdue', {
              pendingInbound: s?.pending_inbound ?? 0,
              overdueInbound: s.overdue_inbound,
            })
          : t('app.kuaizhizao.warehouseDashboard.kpi.pendingSubtitle', {
              pendingInbound: s?.pending_inbound ?? 0,
              pendingOutbound: s?.pending_outbound ?? 0,
            }),
        icon: <SwapOutlined style={{ fontSize: 24, color: '#fff' }} />,
        gradient: 'linear-gradient(135deg, #52c41a 0%, #95de64 100%)',
        onClick: () =>
          navigate(
            resolveWarehousePendingInOutPath(
              s?.pending_inbound ?? 0,
              s?.pending_outbound ?? 0,
            ),
          ),
        sideMetrics: [
          {
            label: t('app.kuaizhizao.warehouseDashboard.kpi.pendingOutbound'),
            value: s?.pending_outbound ?? 0,
          },
        ],
      },
    ],
    [healthVisual, navigate, normalSkuPercent, s, t],
  );

  const shortcuts: ModuleShortcutDef[] = useMemo(
    () => [
      {
        key: 'in',
        title: t('app.kuaizhizao.warehouseDashboard.shortcut.purchaseInbound'),
        icon: <ImportOutlined style={{ fontSize: 20, color: '#1890ff' }} />,
        path: '/apps/kuaizhizao/warehouse-management/inbound',
      },
      {
        key: 'out',
        title: t('app.kuaizhizao.warehouseDashboard.shortcut.salesOutbound'),
        icon: <ExportOutlined style={{ fontSize: 20, color: '#52c41a' }} />,
        path: '/apps/kuaizhizao/warehouse-management/outbound',
      },
      {
        key: 'pick',
        title: t('app.kuaizhizao.warehouseDashboard.shortcut.productionPicking'),
        icon: <AppstoreOutlined style={{ fontSize: 20, color: '#722ed1' }} />,
        path: '/apps/kuaizhizao/warehouse-management/picking',
      },
      {
        key: 'other',
        title: t('app.kuaizhizao.warehouseDashboard.shortcut.otherInOut'),
        icon: <HistoryOutlined style={{ fontSize: 20, color: '#fa8c16' }} />,
        path: '/apps/kuaizhizao/warehouse-management/other-inventory',
      },
      {
        key: 'stock',
        title: t('app.kuaizhizao.warehouseDashboard.shortcut.stocktaking'),
        icon: <FormOutlined style={{ fontSize: 20, color: '#ff4d4f' }} />,
        path: '/apps/kuaizhizao/warehouse-management/stocktake',
      },
      {
        key: 'transfer',
        title: t('app.kuaizhizao.warehouseDashboard.shortcut.transfer'),
        icon: <RetweetOutlined style={{ fontSize: 20, color: '#36cfc9' }} />,
        path: '/apps/kuaizhizao/warehouse-management/transfer',
      },
    ],
    [t],
  );

  const trendInboundLabel = t('app.kuaizhizao.warehouseDashboard.trendInbound');
  const trendOutboundLabel = t('app.kuaizhizao.warehouseDashboard.trendOutbound');

  const trendChartData = useMemo(() => {
    const items = trendData?.items || [];
    return items.flatMap((it) => [
      { date: it.date, value: it.in, type: trendInboundLabel },
      { date: it.date, value: it.out, type: trendOutboundLabel },
    ]);
  }, [trendData, trendInboundLabel, trendOutboundLabel]);

  const formatTime = useCallback((iso: string | null | undefined) => {
    if (!iso) return '—';
    const d = dayjs(iso);
    return d.isValid() ? d.format('MM-DD HH:mm') : '—';
  }, []);

  const warehouseQueueMapper = useMemo<
    ModuleQueueRowMapper<{ doc_type?: string; doc_code?: string; material_name?: string; time?: string }>
  >(
    () => ({
      id: (row, index) => `${row.doc_type ?? 'doc'}-${row.doc_code ?? index}`,
      title: (row) => row.doc_code ?? '-',
      subtitle: (row) => row.material_name || '-',
      meta: (row) => (
        <Text type="secondary" style={{ fontSize: 10 }}>
          {formatTime(row.time)}
        </Text>
      ),
    }),
    [formatTime],
  );

  const stockStructureRows = useMemo(
    () => [
      {
        key: 'normal',
        label: t('app.kuaizhizao.warehouseDashboard.stockNormal'),
        count: s?.normal_stock ?? 0,
        tone: 'success' as const,
      },
      {
        key: 'low',
        label: t('app.kuaizhizao.warehouseDashboard.stockLow'),
        count: s?.low_stock ?? 0,
        tone: 'warning' as const,
      },
      {
        key: 'out',
        label: t('app.kuaizhizao.warehouseDashboard.stockOut'),
        count: s?.out_of_stock ?? 0,
        tone: 'error' as const,
      },
      {
        key: 'high',
        label: t('app.kuaizhizao.warehouseDashboard.stockHigh'),
        count: s?.high_stock ?? 0,
        tone: 'processing' as const,
      },
    ],
    [s, t],
  );

  const stockStructureMapper = useMemo<
    ModuleQueueRowMapper<{ key: string; label: string; count: number; tone: 'success' | 'warning' | 'error' | 'processing' }>
  >(
    () => ({
      id: (row) => row.key,
      title: (row) => row.label,
      meta: (row) => (
        <Text type="secondary" style={{ fontSize: 10 }}>
          {t('app.kuaizhizao.warehouseDashboard.colSkuCount')} {row.count}
        </Text>
      ),
      tag: (row) => ({ label: row.label, color: row.tone }),
      onClick: () => navigate('/apps/kuaizhizao/warehouse-management/inventory'),
    }),
    [navigate, t],
  );

  const alertQueueMapper = useMemo<
    ModuleQueueRowMapper<{ id?: unknown; uuid?: unknown; material_id?: number; warehouse_id?: number; material_name?: string; alert_level?: string }>
  >(
    () => ({
      id: (row, index) =>
        String(row.id ?? row.uuid ?? `${row.material_id}-${row.warehouse_id}-${index}`),
      title: (row) => String(row.material_name ?? '-'),
      tag: (row) => {
        const level = String(row.alert_level ?? '');
        return level
          ? { label: inventoryAlertLevelLabel(level, t), color: inventoryAlertLevelTagColor(level) }
          : null;
      },
      onClick: () => navigate('/apps/kuaizhizao/warehouse-management/inventory-alert'),
    }),
    [navigate, t],
  );

  const alertList = (alertRows as Record<string, unknown>[]) ?? [];
  const pendingOutbound = s?.recent_outbounds ?? [];
  const pendingInbound = s?.pending_inbounds ?? [];
  const hasStockStructure = stockStructureRows.some((row) => Number(row.count) > 0);
  const hasTrendData = trendChartData.some((d) => Number(d.value) > 0);

  const masonryLoading = loading || todosLoading || alertsLoading || trendLoading;
  const masonryEmptyFallback = resolveMasonryEmptyFallback(masonryLoading, [
    todos.length > 0,
    alertList.length > 0,
    pendingOutbound.length > 0,
    pendingInbound.length > 0,
    hasTrendData,
    hasStockStructure,
  ]);

  return (
    <ModuleCenterLayout
      loading={loading && !s}
      kpiRow={<ModuleKpiRow items={kpis} />}
      shortcutRow={<ModuleShortcutGrid items={shortcuts} />}
      actionRow={
        <ModuleActionMasonry>
          {showMasonryCard(todosLoading, todos.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel layout="masonry" title={t('app.kuaizhizao.warehouseDashboard.todosTitle')} loading={todosLoading} masonryWeight={masonryWeightFromRows(todos.length)}>
              <ModuleTodoList items={todos} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(alertsLoading, alertList.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.warehouseDashboard.inventoryAlertsTitle')}
              loading={alertsLoading}
              masonryWeight={masonryWeightFromRows(Math.min(alertList.length, 6))}
              extra={<a onClick={() => navigate('/apps/kuaizhizao/warehouse-management/inventory-alert')}>{t('common.more')}</a>}
            >
              <ModuleQueueList
                rows={alertList}
                max={6}
                mapper={alertQueueMapper}
                emptyText={t('common.noData')}
              />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(false, pendingOutbound.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.warehouseDashboard.pendingOutboundTitle')}
              masonryWeight={masonryWeightFromRows(pendingOutbound.length)}
              extra={<a onClick={() => navigate('/apps/kuaizhizao/warehouse-management/outbound')}>{t('common.more')}</a>}
            >
              <ModuleQueueList rows={pendingOutbound} mapper={warehouseQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(false, pendingInbound.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.warehouseDashboard.pendingInboundTitle')}
              masonryWeight={masonryWeightFromRows(pendingInbound.length)}
              extra={<a onClick={() => navigate('/apps/kuaizhizao/warehouse-management/inbound')}>{t('common.more')}</a>}
            >
              <ModuleQueueList rows={pendingInbound} mapper={warehouseQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(trendLoading, hasTrendData, masonryEmptyFallback) ? (
            <ModuleChartPanel layout="masonry" title={t('app.kuaizhizao.warehouseDashboard.dailyTrendTitle')} loading={trendLoading} height={260} masonryWeight={3}>
              <ModuleTrendLine data={trendChartData} xField="date" yField="value" colorField="type" height={260} autoFit style={{ lineWidth: 2 }} axis={{ x: { title: false }, y: { title: false } }} legend={{ color: { itemLabelFontSize: 13 } }} />
            </ModuleChartPanel>
          ) : null}
          {showMasonryCard(false, hasStockStructure, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.warehouseDashboard.stockStructureTitle')}
              masonryWeight={masonryWeightFromRows(stockStructureRows.filter((row) => row.count > 0).length)}
              extra={<a onClick={() => navigate('/apps/kuaizhizao/warehouse-management/inventory')}>{t('common.more')}</a>}
            >
              <ModuleQueueList
                rows={stockStructureRows.filter((row) => row.count > 0)}
                mapper={stockStructureMapper}
                emptyText={t('common.noData')}
              />
            </ModuleActionPanel>
          ) : null}
        </ModuleActionMasonry>
      }
    />
  );
};

export default WarehouseDashboard;
