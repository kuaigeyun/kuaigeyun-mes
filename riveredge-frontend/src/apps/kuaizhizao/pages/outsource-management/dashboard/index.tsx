import React, { useMemo, useCallback } from 'react';
import { App, Typography } from 'antd';
import {
  UnorderedListOutlined,
  PartitionOutlined,
  ExportOutlined,
  ImportOutlined,
  RollbackOutlined,
  FileSearchOutlined,
  AccountBookOutlined,
  AlertOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import {
  outsourceWorkOrderApi,
  outsourceOrderApi,
  outsourceMaterialIssueApi,
  outsourceMaterialReceiptApi,
} from '../../../services/production';
import { useDashboardRequest } from '../../../utils/dashboardRequestOptions';
import { formatDateTime } from '../../../../../utils/format';
import {
  translateOutsourceWorkOrderLifecycleStatus,
} from '../../../utils/outsourceWorkOrderLifecycle';
import { MarkerTag, StatusTag } from '../../../../../constants/statusBadges';
import {
  ModuleCenterLayout,
  ModuleKpiRow,
  ModuleShortcutGrid,
  ModuleActionPanel,
  ModuleActionMasonry,
  showMasonryCard,
  masonryWeightFromRows,
  resolveMasonryEmptyFallback,
  ModuleQueueList,
} from '../../../components/module-center';
import type { ModuleKpiDef, ModuleQueueRowMapper, ModuleShortcutDef } from '../../../components/module-center';

const { Text } = Typography;

const BASE = '/apps/kuaizhizao/outsource-management';

const OPEN_STATUSES = new Set(['released', 'in_progress', '已下达', '执行中']);
const DRAFT_STATUSES = new Set(['draft', '草稿']);

type OutsourceRow = Record<string, unknown>;

function normStatus(value: unknown): string {
  return String(value ?? '').trim();
}

function isOpenStatus(status: unknown): boolean {
  return OPEN_STATUSES.has(normStatus(status));
}

function isDraftStatus(status: unknown): boolean {
  return DRAFT_STATUSES.has(normStatus(status));
}

function plannedEndRaw(row: OutsourceRow): string | null {
  const raw = row.planned_end_date ?? row.plannedEndDate;
  if (raw == null || String(raw).trim() === '') return null;
  return String(raw);
}

function isOverdueOpen(row: OutsourceRow): boolean {
  if (!isOpenStatus(row.status)) return false;
  const end = plannedEndRaw(row);
  if (!end) return false;
  return dayjs(end).isBefore(dayjs(), 'day');
}

function needsIssue(row: OutsourceRow): boolean {
  if (!isOpenStatus(row.status)) return false;
  const qty = Number(row.quantity ?? 0);
  const issued = Number(row.issued_quantity ?? row.issuedQuantity ?? 0);
  return qty > 0 && issued < qty;
}

function needsReceipt(row: OutsourceRow): boolean {
  if (!isOpenStatus(row.status)) return false;
  const qty = Number(row.quantity ?? 0);
  const received = Number(row.received_quantity ?? row.receivedQuantity ?? 0);
  return qty > 0 && received < qty;
}

function rowCode(row: OutsourceRow): string {
  return String(row.code ?? '').trim() || '-';
}

function supplierName(row: OutsourceRow): string {
  return String(row.supplier_name ?? row.supplierName ?? '').trim() || '-';
}

function productName(row: OutsourceRow): string {
  return String(row.product_name ?? row.productName ?? '').trim() || '-';
}

function asRows(raw: unknown): OutsourceRow[] {
  if (Array.isArray(raw)) return raw as OutsourceRow[];
  if (raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown }).data)) {
    return (raw as { data: OutsourceRow[] }).data;
  }
  if (raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)) {
    return (raw as { items: OutsourceRow[] }).items;
  }
  return [];
}

function statusTagColor(status: string): 'default' | 'processing' | 'success' | 'error' | 'warning' {
  const s = normStatus(status);
  if (DRAFT_STATUSES.has(s)) return 'default';
  if (s === 'released' || s === '已下达') return 'processing';
  if (s === 'in_progress' || s === '执行中') return 'warning';
  if (s === 'completed' || s === '已完成') return 'success';
  if (s === 'cancelled' || s === '已取消') return 'error';
  return 'default';
}

const PROCESS_ORDER_STATUS_I18N: Record<string, string> = {
  draft: 'app.kuaizhizao.outsourceOrder.statusDraft',
  released: 'app.kuaizhizao.outsourceOrder.statusReleased',
  in_progress: 'app.kuaizhizao.outsourceOrder.statusInProgress',
  completed: 'app.kuaizhizao.outsourceOrder.statusCompleted',
  cancelled: 'app.kuaizhizao.outsourceOrder.statusCancelled',
  草稿: 'app.kuaizhizao.outsourceOrder.statusDraft',
  已下达: 'app.kuaizhizao.outsourceOrder.statusReleased',
  执行中: 'app.kuaizhizao.outsourceOrder.statusInProgress',
  已完成: 'app.kuaizhizao.outsourceOrder.statusCompleted',
  已取消: 'app.kuaizhizao.outsourceOrder.statusCancelled',
};

function translateProcessOrderStatus(t: (key: string) => string, status?: string | null): string {
  if (!status) return '-';
  const key = PROCESS_ORDER_STATUS_I18N[normStatus(status)];
  return key ? t(key) : status;
}

const OutsourceDashboard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const { data: woData, loading: woLoading } = useDashboardRequest(
    () => outsourceWorkOrderApi.list({ limit: 50, order_by: '-updated_at' }),
    'kz:outsource-dashboard:work-orders',
    {
      onError: (e: { message?: string }) =>
        message.error(e?.message || t('app.kuaizhizao.outsourceDashboard.loadFailed')),
    },
  );

  const { data: orderData, loading: orderLoading } = useDashboardRequest(
    () => outsourceOrderApi.list({ limit: 50, order_by: '-updated_at' }),
    'kz:outsource-dashboard:process-orders',
    {
      onError: (e: { message?: string }) =>
        message.error(e?.message || t('app.kuaizhizao.outsourceDashboard.loadFailed')),
    },
  );

  const { data: issueRaw, loading: issueLoading } = useDashboardRequest(
    () => outsourceMaterialIssueApi.list({ limit: 8 }),
    'kz:outsource-dashboard:recent-issues',
  );

  const { data: receiptRaw, loading: receiptLoading } = useDashboardRequest(
    () => outsourceMaterialReceiptApi.list({ limit: 8 }),
    'kz:outsource-dashboard:recent-receipts',
  );

  const workOrders = useMemo(() => asRows(woData?.data ?? woData), [woData]);
  const processOrders = useMemo(() => asRows(orderData?.data ?? orderData), [orderData]);
  const recentIssues = useMemo(() => asRows(issueRaw).slice(0, 6), [issueRaw]);
  const recentReceipts = useMemo(() => asRows(receiptRaw).slice(0, 6), [receiptRaw]);

  const openWorkOrders = useMemo(
    () => workOrders.filter((row) => isOpenStatus(row.status)).slice(0, 8),
    [workOrders],
  );
  const draftWorkOrders = useMemo(
    () => workOrders.filter((row) => isDraftStatus(row.status)).slice(0, 8),
    [workOrders],
  );
  const overdueWorkOrders = useMemo(
    () =>
      workOrders
        .filter(isOverdueOpen)
        .sort((a, b) => dayjs(plannedEndRaw(a)!).valueOf() - dayjs(plannedEndRaw(b)!).valueOf())
        .slice(0, 8),
    [workOrders],
  );
  const pendingIssueRows = useMemo(
    () => workOrders.filter(needsIssue).slice(0, 8),
    [workOrders],
  );
  const pendingReceiptRows = useMemo(
    () => workOrders.filter(needsReceipt).slice(0, 8),
    [workOrders],
  );
  const openProcessOrders = useMemo(
    () => processOrders.filter((row) => isOpenStatus(row.status)).slice(0, 8),
    [processOrders],
  );

  const openWoCount = useMemo(
    () => workOrders.filter((row) => isOpenStatus(row.status)).length,
    [workOrders],
  );
  const draftWoCount = useMemo(
    () => workOrders.filter((row) => isDraftStatus(row.status)).length,
    [workOrders],
  );
  const openProcessCount = useMemo(
    () => processOrders.filter((row) => isOpenStatus(row.status)).length,
    [processOrders],
  );
  const draftProcessCount = useMemo(
    () => processOrders.filter((row) => isDraftStatus(row.status)).length,
    [processOrders],
  );
  const overdueCount = useMemo(() => workOrders.filter(isOverdueOpen).length, [workOrders]);
  const pendingReceiptCount = useMemo(
    () => workOrders.filter(needsReceipt).length,
    [workOrders],
  );

  const statusStructureRows = useMemo(() => {
    const counts: Record<string, number> = {
      draft: 0,
      released: 0,
      in_progress: 0,
      completed: 0,
      cancelled: 0,
    };
    workOrders.forEach((row) => {
      const s = normStatus(row.status);
      if (s === 'draft' || s === '草稿') counts.draft += 1;
      else if (s === 'released' || s === '已下达') counts.released += 1;
      else if (s === 'in_progress' || s === '执行中') counts.in_progress += 1;
      else if (s === 'completed' || s === '已完成') counts.completed += 1;
      else if (s === 'cancelled' || s === '已取消') counts.cancelled += 1;
    });
    return [
      {
        key: 'draft',
        label: translateOutsourceWorkOrderLifecycleStatus(t, 'draft'),
        count: counts.draft,
        tone: 'default' as const,
      },
      {
        key: 'released',
        label: translateOutsourceWorkOrderLifecycleStatus(t, 'released'),
        count: counts.released,
        tone: 'processing' as const,
      },
      {
        key: 'in_progress',
        label: translateOutsourceWorkOrderLifecycleStatus(t, 'in_progress'),
        count: counts.in_progress,
        tone: 'warning' as const,
      },
      {
        key: 'completed',
        label: translateOutsourceWorkOrderLifecycleStatus(t, 'completed'),
        count: counts.completed,
        tone: 'success' as const,
      },
      {
        key: 'cancelled',
        label: translateOutsourceWorkOrderLifecycleStatus(t, 'cancelled'),
        count: counts.cancelled,
        tone: 'error' as const,
      },
    ].filter((row) => row.count > 0);
  }, [t, workOrders]);

  const kpis: ModuleKpiDef[] = useMemo(
    () => [
      {
        key: 'open-wo',
        title: t('app.kuaizhizao.outsourceDashboard.kpi.openWorkOrders'),
        value: openWoCount,
        subtitle: t('app.kuaizhizao.outsourceDashboard.kpi.openWorkOrdersSubtitle'),
        icon: <UnorderedListOutlined style={{ fontSize: 24, color: '#fff' }} />,
        gradient: 'linear-gradient(135deg, #1890ff 0%, #36cfc9 100%)',
        boxShadow: '0 4px 12px rgba(24, 144, 255, 0.15)',
        onClick: () => navigate(`${BASE}/outsource-work-orders`),
        sideMetrics: [
          {
            label: t('app.kuaizhizao.outsourceDashboard.kpi.draft'),
            value: draftWoCount,
          },
        ],
      },
      {
        key: 'open-process',
        title: t('app.kuaizhizao.outsourceDashboard.kpi.openProcessOrders'),
        value: openProcessCount,
        subtitle: t('app.kuaizhizao.outsourceDashboard.kpi.openProcessOrdersSubtitle'),
        icon: <PartitionOutlined style={{ fontSize: 24, color: '#fff' }} />,
        gradient: 'linear-gradient(135deg, #722ed1 0%, #b37feb 100%)',
        boxShadow: '0 4px 12px rgba(114, 46, 209, 0.15)',
        onClick: () => navigate(`${BASE}/outsource-orders`),
        sideMetrics: [
          {
            label: t('app.kuaizhizao.outsourceDashboard.kpi.draft'),
            value: draftProcessCount,
          },
        ],
      },
      {
        key: 'overdue',
        title: t('app.kuaizhizao.outsourceDashboard.kpi.overdue'),
        value: overdueCount,
        subtitle:
          overdueCount > 0
            ? t('app.kuaizhizao.outsourceDashboard.kpi.overdueSubtitle', { count: overdueCount })
            : t('app.kuaizhizao.outsourceDashboard.kpi.overdueNone'),
        icon: <AlertOutlined style={{ fontSize: 24, color: '#fff' }} />,
        gradient:
          overdueCount > 0
            ? 'linear-gradient(135deg, #ff4d4f 0%, #ff7875 100%)'
            : 'linear-gradient(135deg, #52c41a 0%, #95de64 100%)',
        boxShadow:
          overdueCount > 0
            ? '0 4px 12px rgba(255, 77, 79, 0.15)'
            : '0 4px 12px rgba(82, 196, 26, 0.15)',
        onClick: () => navigate(`${BASE}/outsource-work-orders`),
        sideMetrics: [
          {
            label: t('app.kuaizhizao.outsourceDashboard.kpi.pendingReceipt'),
            value: pendingReceiptCount,
          },
        ],
      },
    ],
    [
      draftProcessCount,
      draftWoCount,
      navigate,
      openProcessCount,
      openWoCount,
      overdueCount,
      pendingReceiptCount,
      t,
    ],
  );

  const shortcuts: ModuleShortcutDef[] = useMemo(
    () => [
      {
        key: 'work-orders',
        title: t('app.kuaizhizao.outsourceWorkOrder.title'),
        icon: <UnorderedListOutlined style={{ fontSize: 22, color: '#1890ff' }} />,
        path: `${BASE}/outsource-work-orders`,
      },
      {
        key: 'process-orders',
        title: t('app.kuaizhizao.outsourceOrder.title'),
        icon: <PartitionOutlined style={{ fontSize: 22, color: '#722ed1' }} />,
        path: `${BASE}/outsource-orders`,
      },
      {
        key: 'issue',
        title: t('app.kuaizhizao.menu.outsource-management.outsource-issue'),
        icon: <ExportOutlined style={{ fontSize: 22, color: '#fa8c16' }} />,
        path: `${BASE}/outsource-issue`,
      },
      {
        key: 'receipt',
        title: t('app.kuaizhizao.menu.outsource-management.outsource-receipt'),
        icon: <ImportOutlined style={{ fontSize: 22, color: '#52c41a' }} />,
        path: `${BASE}/outsource-receipt`,
      },
      {
        key: 'material-return',
        title: t('app.kuaizhizao.menu.outsource-management.outsource-material-return'),
        icon: <RollbackOutlined style={{ fontSize: 22, color: '#13c2c2' }} />,
        path: `${BASE}/outsource-material-return`,
      },
      {
        key: 'product-return',
        title: t('app.kuaizhizao.menu.outsource-management.outsource-product-return'),
        icon: <RollbackOutlined style={{ fontSize: 22, color: '#ff4d4f' }} />,
        path: `${BASE}/outsource-product-return`,
      },
      {
        key: 'report-query',
        title: t('app.kuaizhizao.menu.reports.outsource-order-query'),
        icon: <FileSearchOutlined style={{ fontSize: 22, color: '#597ef7' }} />,
        path: `${BASE}/reports/outsource-order-query`,
      },
      {
        key: 'cost',
        title: t('app.kuaizhizao.menu.cost-management.outsource-cost'),
        icon: <AccountBookOutlined style={{ fontSize: 22, color: '#eb2f96' }} />,
        path: '/apps/kuaicaiwu/cost-management/cost-calculations?tab=outsource',
      },
    ],
    [t],
  );

  const formatEnd = useCallback((raw: string | null | undefined) => {
    if (!raw) return '—';
    const d = dayjs(raw);
    return d.isValid() ? formatDateTime(raw, 'MM-DD') : '—';
  }, []);

  const woQueueMapper = useMemo<ModuleQueueRowMapper<OutsourceRow>>(
    () => ({
      id: (row) => String(row.id ?? row.uuid ?? row.code ?? ''),
      title: (row) => rowCode(row),
      subtitle: (row) => `${productName(row)} ${supplierName(row)}`,
      meta: (row) => (
        <StatusTag color={statusTagColor(String(row.status ?? ''))}>
          {translateOutsourceWorkOrderLifecycleStatus(t, String(row.status ?? ''))}
        </StatusTag>
      ),
      onClick: () => navigate(`${BASE}/outsource-work-orders`),
    }),
    [navigate, t],
  );

  const overdueQueueMapper = useMemo<ModuleQueueRowMapper<OutsourceRow>>(
    () => ({
      id: (row) => String(row.id ?? row.uuid ?? row.code ?? ''),
      title: (row) => rowCode(row),
      subtitle: (row) => supplierName(row),
      meta: (row) => (
        <Text type="danger" style={{ fontSize: 10 }}>
          {formatEnd(plannedEndRaw(row))}
        </Text>
      ),
      tag: () => ({ label: t('app.kuaizhizao.outsourceDashboard.overdueTitle'), color: 'error' }),
      onClick: () => navigate(`${BASE}/outsource-work-orders`),
    }),
    [formatEnd, navigate, t],
  );

  const processQueueMapper = useMemo<ModuleQueueRowMapper<OutsourceRow>>(
    () => ({
      id: (row) => String(row.id ?? row.uuid ?? row.code ?? ''),
      title: (row) => rowCode(row),
      subtitle: (row) => supplierName(row),
      meta: (row) => (
        <StatusTag color={statusTagColor(String(row.status ?? ''))}>
          {translateProcessOrderStatus(t, String(row.status ?? ''))}
        </StatusTag>
      ),
      onClick: () => navigate(`${BASE}/outsource-orders`),
    }),
    [navigate, t],
  );

  const issueQueueMapper = useMemo<ModuleQueueRowMapper<OutsourceRow>>(
    () => ({
      id: (row) => String(row.id ?? row.uuid ?? row.code ?? ''),
      title: (row) => rowCode(row),
      subtitle: (row) =>
        String(row.outsource_work_order_code ?? row.outsourceWorkOrderCode ?? '').trim() || '—',
      meta: (row) => {
        const raw = String(row.issued_at ?? row.issuedAt ?? row.created_at ?? '');
        if (!raw) return null;
        return (
          <Text type="secondary" style={{ fontSize: 10 }}>
            {formatDateTime(raw, 'MM-DD HH:mm')}
          </Text>
        );
      },
      onClick: () => navigate(`${BASE}/outsource-issue`),
    }),
    [navigate],
  );

  const receiptQueueMapper = useMemo<ModuleQueueRowMapper<OutsourceRow>>(
    () => ({
      id: (row) => String(row.id ?? row.uuid ?? row.code ?? ''),
      title: (row) => rowCode(row),
      subtitle: (row) =>
        String(row.outsource_work_order_code ?? row.outsourceWorkOrderCode ?? '').trim() || '—',
      meta: (row) => {
        const raw = String(row.received_at ?? row.receivedAt ?? row.created_at ?? '');
        if (!raw) return null;
        return (
          <Text type="secondary" style={{ fontSize: 10 }}>
            {formatDateTime(raw, 'MM-DD HH:mm')}
          </Text>
        );
      },
      onClick: () => navigate(`${BASE}/outsource-receipt`),
    }),
    [navigate],
  );

  const statusStructureQueueMapper = useMemo<
    ModuleQueueRowMapper<{ key: string; label: string; count: number; tone: 'default' | 'processing' | 'success' | 'error' | 'warning' }>
  >(
    () => ({
      id: (row) => row.key,
      title: (row) => row.label,
      meta: (row) => (
        <Text type="secondary" style={{ fontSize: 10 }}>
          {t('app.kuaizhizao.outsourceDashboard.colCount')} {row.count}
        </Text>
      ),
      tag: (row) => ({ label: row.label, color: row.tone }),
      onClick: () => navigate(`${BASE}/outsource-work-orders`),
    }),
    [navigate, t],
  );

  const masonryLoading = woLoading || orderLoading || issueLoading || receiptLoading;
  const masonryEmptyFallback = resolveMasonryEmptyFallback(masonryLoading, [
    overdueWorkOrders.length > 0,
    openWorkOrders.length > 0,
    openProcessOrders.length > 0,
    pendingIssueRows.length > 0,
    pendingReceiptRows.length > 0,
    draftWorkOrders.length > 0,
    recentIssues.length > 0,
    recentReceipts.length > 0,
    statusStructureRows.length > 0,
  ]);

  return (
    <ModuleCenterLayout
      loading={(woLoading || orderLoading) && workOrders.length === 0 && processOrders.length === 0}
      kpiRow={<ModuleKpiRow items={kpis} />}
      shortcutRow={<ModuleShortcutGrid items={shortcuts} />}
      actionRow={
        <ModuleActionMasonry>
          {showMasonryCard(woLoading, overdueWorkOrders.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.outsourceDashboard.overdueTitle')}
              loading={woLoading}
              masonryWeight={masonryWeightFromRows(overdueWorkOrders.length)}
              extra={
                <a onClick={() => navigate(`${BASE}/outsource-work-orders`)}>
                  {t('app.kuaizhizao.outsourceDashboard.viewAll')}
                </a>
              }
            >
              <ModuleQueueList rows={overdueWorkOrders} mapper={overdueQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(woLoading, openWorkOrders.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.outsourceDashboard.openWorkOrdersTitle')}
              loading={woLoading}
              masonryWeight={masonryWeightFromRows(openWorkOrders.length)}
              extra={
                <a onClick={() => navigate(`${BASE}/outsource-work-orders`)}>
                  {t('app.kuaizhizao.outsourceDashboard.viewAll')}
                </a>
              }
            >
              <ModuleQueueList rows={openWorkOrders} mapper={woQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(orderLoading, openProcessOrders.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.outsourceDashboard.openProcessOrdersTitle')}
              loading={orderLoading}
              masonryWeight={masonryWeightFromRows(openProcessOrders.length)}
              extra={
                <a onClick={() => navigate(`${BASE}/outsource-orders`)}>
                  {t('app.kuaizhizao.outsourceDashboard.viewAll')}
                </a>
              }
            >
              <ModuleQueueList rows={openProcessOrders} mapper={processQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(woLoading, pendingIssueRows.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.outsourceDashboard.pendingIssueTitle')}
              loading={woLoading}
              masonryWeight={masonryWeightFromRows(pendingIssueRows.length)}
              extra={
                <a onClick={() => navigate(`${BASE}/outsource-issue`)}>
                  {t('app.kuaizhizao.outsourceDashboard.viewAll')}
                </a>
              }
            >
              <ModuleQueueList rows={pendingIssueRows} mapper={woQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(woLoading, pendingReceiptRows.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.outsourceDashboard.pendingReceiptTitle')}
              loading={woLoading}
              masonryWeight={masonryWeightFromRows(pendingReceiptRows.length)}
              extra={
                <a onClick={() => navigate(`${BASE}/outsource-receipt`)}>
                  {t('app.kuaizhizao.outsourceDashboard.viewAll')}
                </a>
              }
            >
              <ModuleQueueList rows={pendingReceiptRows} mapper={woQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(woLoading, draftWorkOrders.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.outsourceDashboard.draftWorkOrdersTitle')}
              loading={woLoading}
              masonryWeight={masonryWeightFromRows(draftWorkOrders.length)}
              extra={
                <a onClick={() => navigate(`${BASE}/outsource-work-orders`)}>
                  {t('app.kuaizhizao.outsourceDashboard.viewAll')}
                </a>
              }
            >
              <ModuleQueueList rows={draftWorkOrders} mapper={woQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(issueLoading, recentIssues.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.outsourceDashboard.recentIssuesTitle')}
              loading={issueLoading}
              masonryWeight={masonryWeightFromRows(recentIssues.length)}
              extra={
                <a onClick={() => navigate(`${BASE}/outsource-issue`)}>
                  {t('app.kuaizhizao.outsourceDashboard.viewAll')}
                </a>
              }
            >
              <ModuleQueueList rows={recentIssues} mapper={issueQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(receiptLoading, recentReceipts.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.outsourceDashboard.recentReceiptsTitle')}
              loading={receiptLoading}
              masonryWeight={masonryWeightFromRows(recentReceipts.length)}
              extra={
                <a onClick={() => navigate(`${BASE}/outsource-receipt`)}>
                  {t('app.kuaizhizao.outsourceDashboard.viewAll')}
                </a>
              }
            >
              <ModuleQueueList rows={recentReceipts} mapper={receiptQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
          {showMasonryCard(woLoading, statusStructureRows.length > 0, masonryEmptyFallback) ? (
            <ModuleActionPanel
              layout="masonry"
              title={t('app.kuaizhizao.outsourceDashboard.statusStructureTitle')}
              loading={woLoading}
              masonryWeight={masonryWeightFromRows(statusStructureRows.length)}
              extra={
                <a onClick={() => navigate(`${BASE}/outsource-work-orders`)}>
                  {t('app.kuaizhizao.outsourceDashboard.viewAll')}
                </a>
              }
            >
              <ModuleQueueList rows={statusStructureRows} mapper={statusStructureQueueMapper} emptyText={t('common.noData')} />
            </ModuleActionPanel>
          ) : null}
        </ModuleActionMasonry>
      }
    />
  );
};

export default OutsourceDashboard;
