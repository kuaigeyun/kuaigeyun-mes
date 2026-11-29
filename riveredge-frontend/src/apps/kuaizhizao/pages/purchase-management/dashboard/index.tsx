import React, { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { Typography } from 'antd';
import {
  ShoppingCartOutlined,
  InboxOutlined,
  CheckCircleOutlined,
  UserOutlined,
  FileSearchOutlined,
  BellOutlined,
  RocketOutlined,
  RollbackOutlined,
  AlertOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { mesDashboardService } from '../../../services/dashboard';
import { listPurchaseOrders, type PurchaseOrder } from '../../../services/purchase';
import { listPurchaseRequisitions } from '../../../services/purchase-requisition';
import {
  listPurchaseArrivalWarnings,
  type PurchaseArrivalWarningRow,
} from '../../../services/purchase-arrival';
import { getPurchaseTop10 } from '../../../../../services/dashboard';
import { AmountDisplay } from '../../../../../components/permission';
import { KUAIZHIZAO_PURCHASE_ORDER_FIELD_RESOURCE as PO } from '../../../constants/fieldPermissionResources';
import { useDashboardRequest } from '../../../utils/dashboardRequestOptions';
import { formatDateTime } from '../../../../../utils/format';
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
} from '../../../components/module-center';
import type { ModuleQueueRowMapper } from '../../../components/module-center';
import type { ModuleKpiDef, ModuleShortcutDef } from '../../../components/module-center';

const { Text } = Typography;

const PurchaseTopColumn = lazy(async () => {
  const { Column } = await import('@ant-design/charts');
  return { default: (props: React.ComponentProps<typeof Column>) => <Column {...props} /> };
});

const PurchaseDashboard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [trendType, setTrendType] = useState<'amount' | 'quantity'>('amount');

  const openPurchaseOrder = useCallback((orderId: number) => {
    if (!Number.isFinite(orderId) || orderId <= 0) return;
    navigate('/apps/kuaizhizao/purchase-management/purchase-orders', {
      state: { openPurchaseOrderId: orderId },
    });
  }, [navigate]);

  const { data: summary, loading: summaryLoading } = useDashboardRequest(
    mesDashboardService.getPurchaseSummary,
    'kz:purchase-dashboard:summary',
  );
  const { data: todosData, loading: todosLoading } = useDashboardRequest(
    () => mesDashboardService.getTodosByModule('purchase', 8),
    'kz:purchase-dashboard:todos',
  );
  const { data: recentOrdersData, loading: ordersLoading } = useDashboardRequest(
    () => listPurchaseOrders({ limit: 50, order_by: 'delivery_date' }),
    'kz:purchase-dashboard:recent-orders',
  );
  const { data: overdueWarningsData, loading: overdueLoading } = useDashboardRequest(
    () => listPurchaseArrivalWarnings({ warning_level: 'overdue', limit: 50 }),
    'kz:purchase-dashboard:overdue-warnings',
  );
  const { data: recentRequisitionsData, loading: requisitionsLoading } = useDashboardRequest(
    () => listPurchaseRequisitions({ limit: 8 }),
    'kz:purchase-dashboard:recent-requisitions',
  );
  const { data: trendData, loading: trendLoading } = useDashboardRequest(
    mesDashboardService.getPurchaseTrend,
    'kz:purchase-dashboard:trend',
  );
  const { data: top10Data, loading: topLoading } = useDashboardRequest(
    () => getPurchaseTop10(undefined, undefined, 8),
    'kz:purchase-dashboard:top10',
  );

  const s = summary as Record<string, number> | undefined;
  const recentOrders = recentOrdersData?.data || [];
  const recentRequisitions = recentRequisitionsData?.data || [];
  const todos = todosData?.items || [];

  // 待到货：仍有未到货数量（与采购中心 KPI / 到货预警口径一致），禁止仅凭头状态猜测
  const pendingReceiptOrders = useMemo(
    () =>
      (recentOrders as PurchaseOrder[]).filter(
        (r) => Number(r.outstanding_total ?? 0) > 0,
      ),
    [recentOrders],
  );

  // 逾期未到货：与菜单角标 / 订单列表统计同口径（行级未关闭逾期），不再按单去重、不截断前 6 条
  const overdueReceiptOrders = useMemo(
    () => (overdueWarningsData?.data || []).slice(0, 50),
    [overdueWarningsData],
  );

  const kpis: ModuleKpiDef[] = useMemo(
    () => [
      {
        key: 'requisitions',
        title: t('app.kuaizhizao.purchaseDashboard.kpi.pendingRequisitions'),
        value: s?.pending_requisitions ?? 0,
        subtitle: t('app.kuaizhizao.purchaseDashboard.kpi.newRequisitionsThisMonth', {
          count: s?.new_requisitions_this_month ?? 0,
        }),
        icon: <RocketOutlined style={{ fontSize: 24, color: '#fff' }} />,
        gradient: 'linear-gradient(135deg, #1890ff 0%, #36cfc9 100%)',
        boxShadow: '0 4px 12px rgba(24, 144, 255, 0.15)',
        onClick: () => navigate('/apps/kuaizhizao/purchase-management/purchase-requisitions'),
        sideMetrics: [{
          label: t('app.kuaizhizao.purchaseDashboard.kpi.newThisMonth'),
          value: s?.new_requisitions_this_month ?? 0,
        }],
      },
      {
        key: 'receipts',
        title: t('app.kuaizhizao.purchaseDashboard.kpi.pendingReceipts'),
        value: s?.pending_receipts ?? 0,
        subtitle:
          (s?.overdue_receipts ?? 0) > 0
            ? t('app.kuaizhizao.purchaseDashboard.kpi.overdueReceiptsSubtitle', { count: s?.overdue_receipts })
            : t('app.kuaizhizao.purchaseDashboard.kpi.allReceiptsOnTime'),
        icon: <InboxOutlined style={{ fontSize: 24, color: '#fff' }} />,
        gradient: 'linear-gradient(135deg, #ff4d4f 0%, #ff7875 100%)',
        boxShadow: '0 4px 12px rgba(255, 77, 79, 0.15)',
        onClick: () => navigate('/apps/kuaizhizao/purchase-management/arrival-warnings'),
        sideMetrics: [{
          label: t('app.kuaizhizao.purchaseDashboard.kpi.overdue'),
          value: s?.overdue_receipts ?? 0,
        }],
      },
      {
        key: 'arrival',
        title: t('app.kuaizhizao.purchaseDashboard.kpi.arrivalRate'),
        value: `${s?.arrival_rate ?? 0}%`,
        icon: <CheckCircleOutlined style={{ fontSize: 24, color: '#fff' }} />,
        gradient: 'linear-gradient(135deg, #52c41a 0%, #95de64 100%)',
        boxShadow: '0 4px 12px rgba(82, 196, 26, 0.15)',
        progress: s?.arrival_rate ?? 0,
      },
    ],
    [navigate, s, t],
  );

  const shortcuts: ModuleShortcutDef[] = useMemo(
    () => [
      { key: 'req', title: t('app.kuaizhizao.purchaseDashboard.shortcut.requisition'), icon: <FileSearchOutlined style={{ fontSize: 22, color: '#1890ff' }} />, path: '/apps/kuaizhizao/purchase-management/purchase-requisitions' },
      { key: 'po', title: t('app.kuaizhizao.purchaseDashboard.shortcut.purchaseOrder'), icon: <ShoppingCartOutlined style={{ fontSize: 22, color: '#52c41a' }} />, path: '/apps/kuaizhizao/purchase-management/purchase-orders' },
      { key: 'warn', title: t('app.kuaizhizao.menu.purchase-management.arrival-warnings'), icon: <AlertOutlined style={{ fontSize: 22, color: '#fa541c' }} />, path: '/apps/kuaizhizao/purchase-management/arrival-warnings' },
      { key: 'supplier', title: t('app.kuaizhizao.purchaseDashboard.shortcut.supplier'), icon: <UserOutlined style={{ fontSize: 22, color: '#fa8c16' }} />, path: '/apps/kuaizhizao/purchase-management/suppliers' },
      { key: 'notice', title: t('app.kuaizhizao.purchaseDashboard.shortcut.receiptNotice'), icon: <BellOutlined style={{ fontSize: 22, color: '#722ed1' }} />, path: '/apps/kuaizhizao/purchase-management/receipt-notices' },
      { key: 'return', title: t('app.kuaizhizao.purchaseDashboard.shortcut.purchaseReturn'), icon: <RollbackOutlined style={{ fontSize: 22, color: '#ff4d4f' }} />, path: '/apps/kuaizhizao/purchase-management/purchase-returns' },
    ],
    [t],
  );

  const pendingRequisitions = useMemo(
    () =>
      recentRequisitions.filter((r: { status?: string }) =>
        ['待审核', '审批中', 'draft', 'pending'].includes(String(r.status)),
      ),
    [recentRequisitions],
  );

  const requisitionQueueMapper = useMemo<ModuleQueueRowMapper<{ id: number; requisition_code?: string; status?: string }>>(
    () => ({
      id: (r) => r.id,
      title: (r) => r.requisition_code ?? '-',
      tag: (r) => (r.status ? { label: r.status, color: 'warning' } : null),
      onClick: () => navigate('/apps/kuaizhizao/purchase-management/purchase-requisitions'),
    }),
    [navigate],
  );

  const orderQueueMapper = useMemo<ModuleQueueRowMapper<PurchaseOrder>>(
    () => ({
      id: (r) => Number(r.id),
      title: (r) => r.order_code ?? '-',
      subtitle: (r) => r.supplier_name || '-',
      meta: (row) => (
        <Text strong style={{ fontSize: 11 }}>
          <AmountDisplay
            resource={PO}
            fieldName="total_amount"
            value={row.total_amount != null ? Number(row.total_amount) : null}
          />
        </Text>
      ),
      onClick: (r) => openPurchaseOrder(Number(r.id)),
    }),
    [openPurchaseOrder],
  );

  const overdueQueueMapper = useMemo<ModuleQueueRowMapper<PurchaseArrivalWarningRow>>(
    () => ({
      id: (r, index) =>
        String(r.purchase_order_item_id || r.id || `${r.purchase_order_id}-${r.material_code}-${index}`),
      title: (r) => r.order_code ?? '-',
      subtitle: (r) => r.material_name || r.material_code || '-',
      meta: (row) => (
        <Text type="secondary" style={{ fontSize: 10 }}>
          {row.required_date ? formatDateTime(row.required_date, 'MM-DD') : '-'}
        </Text>
      ),
      tag: () => ({ label: t('app.kuaizhizao.purchaseDashboard.kpi.overdue'), color: 'error' }),
      onClick: (r) => openPurchaseOrder(Number(r.purchase_order_id)),
    }),
    [openPurchaseOrder, t],
  );

  const trendChartData = useMemo(() => {
    const items = trendData?.items || [];
    return items.map((it) => ({
      date: it.date,
      value: trendType === 'amount' ? it.amount : it.quantity,
    }));
  }, [trendData, trendType]);

  const topChartData = useMemo(() => {
    return (top10Data?.items || []).map((it: { material_name?: string; quantity?: number }) => ({
      name: (it.material_name || '').slice(0, 8),
      quantity: it.quantity ?? 0,
    }));
  }, [top10Data]);

  return (
    <ModuleCenterLayout
      loading={summaryLoading && !s}
      kpiRow={<ModuleKpiRow items={kpis} />}
      shortcutRow={
        <ModuleShortcutGrid
          items={shortcuts}
          colProps={{ xs: 12, sm: 8, md: 4, lg: 4 }}
          fillByItemCount
        />
      }
      actionRow={
        <ModuleActionMasonry>
          <ModuleActionPanel
            layout="masonry"
            title={t('app.kuaizhizao.purchaseDashboard.todosTitle')}
            loading={todosLoading}
            extra={<a onClick={() => navigate('/apps/kuaizhizao/purchase-management/purchase-requisitions')}>{t('app.kuaizhizao.purchaseDashboard.viewAll')}</a>}
          >
            <ModuleTodoList items={todos} />
          </ModuleActionPanel>
          <ModuleActionPanel
            layout="masonry"
            title={t('app.kuaizhizao.purchaseDashboard.pendingRequisitionsTitle')}
            loading={requisitionsLoading}
            extra={<a onClick={() => navigate('/apps/kuaizhizao/purchase-management/purchase-requisitions')}>{t('app.kuaizhizao.purchaseDashboard.all')}</a>}
          >
            <ModuleQueueList
              rows={pendingRequisitions}
              max={6}
              mapper={requisitionQueueMapper}
            />
          </ModuleActionPanel>
          <ModuleActionPanel
            layout="masonry"
            title={t('app.kuaizhizao.purchaseDashboard.pendingOrdersTitle')}
            loading={ordersLoading}
            extra={<a onClick={() => navigate('/apps/kuaizhizao/purchase-management/purchase-orders')}>{t('app.kuaizhizao.purchaseDashboard.all')}</a>}
          >
            <ModuleQueueList
              rows={pendingReceiptOrders}
              max={6}
              mapper={orderQueueMapper}
            />
          </ModuleActionPanel>
          <ModuleActionPanel
            layout="masonry"
            title={t('app.kuaizhizao.purchaseDashboard.overdueReceiptsTitle')}
            loading={overdueLoading}
            extra={<a onClick={() => navigate('/apps/kuaizhizao/purchase-management/arrival-warnings')}>{t('app.kuaizhizao.purchaseDashboard.all')}</a>}
          >
            <ModuleQueueList
              rows={overdueReceiptOrders}
              max={8}
              mapper={overdueQueueMapper}
            />
          </ModuleActionPanel>
          <ModuleChartPanel
            layout="masonry"
            title={t('app.kuaizhizao.purchaseDashboard.trendTitle')}
            loading={trendLoading}
            segmented={{
              value: trendType,
              options: [
                { label: t('app.kuaizhizao.purchaseDashboard.trendAmount'), value: 'amount' },
                { label: t('common.quantity'), value: 'quantity' },
              ],
              onChange: (v) => setTrendType(v as 'amount' | 'quantity'),
            }}
          >
            <ModuleTrendLine
                data={trendChartData}
                xField="date"
                yField="value"
                height={240}
                axis={{ y: { title: false }, x: { title: false } }}
              />
          </ModuleChartPanel>
          <ModuleChartPanel
            layout="masonry"
            title={t('app.kuaizhizao.purchaseDashboard.topMaterialsTitle')}
            loading={topLoading}
          >
            <Suspense fallback={null}>
              <PurchaseTopColumn
                data={topChartData}
                xField="name"
                yField="quantity"
                height={240}
                label={{ position: 'top' }}
                axis={{ y: { title: false }, x: { title: false } }}
              />
            </Suspense>
          </ModuleChartPanel>
        </ModuleActionMasonry>
      }
    />
  );
};

export default PurchaseDashboard;
