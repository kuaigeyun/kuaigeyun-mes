import React, { useMemo, useState } from 'react';
import { Segmented, Space, Typography } from 'antd';
import { ProjectOutlined, ClockCircleOutlined, ExclamationCircleOutlined, FileTextOutlined, FormOutlined, AuditOutlined, CalendarOutlined, BugOutlined, BarChartOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ModuleActionMasonry,
  ModuleActionPanel,
  ModuleCenterLayout,
  ModuleChartPanel,
  ModuleFeedList,
  ModuleQueueList,
  ModuleKpiRow,
  ModuleShortcutGrid,
  masonryWeightFromRows,
  type ModuleFeedItem,
  type ModuleKpiDef,
  type ModuleQueueRowMapper,
  type ModuleShortcutDef,
} from '../../../components/module-center';

const { Text } = Typography;
import { useDashboardRequest } from '../../../utils/dashboardRequestOptions';
import {
  deliveryProjectApi,
  deliveryIssueApi,
  deliveryNodeReportApi,
  DELIVERY_ALERT_KIND,
  DELIVERY_ISSUE_PRIORITY,
  DELIVERY_ISSUE_STATUS,
  DELIVERY_NODE_REPORT_STATUS,
  DELIVERY_PROJECT_STATUS,
  type DeliveryIssue,
  type DeliveryNodeReport,
} from '../../../services/delivery-project';
import { renderDeliveryStatusTag } from '../shared/deliveryListPresentation';
import DeliveryProjectGanttChart, {
  type DeliveryGanttViewMode,
} from '../components/DeliveryProjectGanttChart';

import { formatBusinessDateOnly } from '../../../../../utils/format';

const DeliveryProjectDashboard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [ganttViewMode, setGanttViewMode] = useState<DeliveryGanttViewMode>('week');
  const { data, loading } = useDashboardRequest(deliveryProjectApi.dashboard, 'kz:delivery-dashboard');

  const ganttViewOptions = useMemo(
    () => [
      { label: t('app.kuaizhizao.deliveryProject.gantt.viewDay'), value: 'day' as const },
      { label: t('app.kuaizhizao.deliveryProject.gantt.viewWeek'), value: 'week' as const },
      { label: t('app.kuaizhizao.deliveryProject.gantt.viewMonth'), value: 'month' as const },
    ],
    [t],
  );

  const { data: openIssuesData, loading: openIssuesLoading } = useDashboardRequest(async () => {
    const res = await deliveryIssueApi.list({ limit: 24 });
    return (res?.items ?? [])
      .filter((item) => item.status === 'open' || item.status === 'in_progress')
      .slice(0, 6);
  }, 'kz:delivery-dashboard:open-issues');

  const { data: pendingReportsData, loading: pendingReportsLoading } = useDashboardRequest(async () => {
    const res = await deliveryNodeReportApi.list({ limit: 6, status: 'submitted' });
    return res?.items ?? [];
  }, 'kz:delivery-dashboard:pending-reports');

  const openWorkbench = (projectId: number) => {
    navigate(`/apps/kuaizhizao/delivery-project/projects/${projectId}`);
  };

  const kpis: ModuleKpiDef[] = [
    {
      key: 'active',
      title: t('app.kuaizhizao.deliveryProject.dashboard.activeProjects'),
      value: data?.kpis.active_projects ?? 0,
      icon: <ProjectOutlined style={{ fontSize: 24, color: '#fff' }} />,
      gradient: 'linear-gradient(135deg, #1890ff 0%, #36cfc9 100%)',
      boxShadow: '0 4px 12px rgba(24, 144, 255, 0.15)',
      onClick: () => navigate('/apps/kuaizhizao/delivery-project/projects'),
    },
    {
      key: 'alerts',
      title: t('app.kuaizhizao.deliveryProject.dashboard.nodeAlerts'),
      value: data?.kpis.alert_count ?? 0,
      icon: <ClockCircleOutlined style={{ fontSize: 24, color: '#fff' }} />,
      gradient: 'linear-gradient(135deg, #ff4d4f 0%, #ff7875 100%)',
      boxShadow: '0 4px 12px rgba(255, 77, 79, 0.15)',
    },
    {
      key: 'risk',
      title: t('app.kuaizhizao.deliveryProject.dashboard.atRiskProjects'),
      value: data?.kpis.at_risk_projects ?? 0,
      icon: <ExclamationCircleOutlined style={{ fontSize: 24, color: '#fff' }} />,
      gradient: 'linear-gradient(135deg, #fa8c16 0%, #ffc069 100%)',
      boxShadow: '0 4px 12px rgba(250, 140, 22, 0.15)',
      onClick: () => navigate('/apps/kuaizhizao/delivery-project/projects'),
    },
    {
      key: 'issues',
      title: t('app.kuaizhizao.deliveryProject.dashboard.openIssues'),
      value: data?.kpis.open_issues ?? 0,
      icon: <BugOutlined style={{ fontSize: 24, color: '#fff' }} />,
      gradient: 'linear-gradient(135deg, #722ed1 0%, #b37feb 100%)',
      boxShadow: '0 4px 12px rgba(114, 46, 209, 0.15)',
      onClick: () => navigate('/apps/kuaizhizao/delivery-project/issues'),
    },
  ];

  const shortcuts: ModuleShortcutDef[] = [
    {
      key: 'projects',
      title: t('app.kuaizhizao.menu.delivery-project.projects'),
      icon: <FileTextOutlined style={{ fontSize: 22, color: '#1890ff' }} />,
      path: '/apps/kuaizhizao/delivery-project/projects',
    },
    {
      key: 'templates',
      title: t('app.kuaizhizao.menu.delivery-project.process-templates'),
      icon: <FormOutlined style={{ fontSize: 22, color: '#fa8c16' }} />,
      path: '/apps/kuaizhizao/delivery-project/process-templates',
    },
    {
      key: 'node-reports',
      title: t('app.kuaizhizao.menu.delivery-project.node-reports'),
      icon: <AuditOutlined style={{ fontSize: 22, color: '#722ed1' }} />,
      path: '/apps/kuaizhizao/delivery-project/node-reports',
    },
    {
      key: 'schedules',
      title: t('app.kuaizhizao.menu.delivery-project.schedules'),
      icon: <CalendarOutlined style={{ fontSize: 22, color: '#13c2c2' }} />,
      path: '/apps/kuaizhizao/delivery-project/schedules',
    },
    {
      key: 'issues',
      title: t('app.kuaizhizao.menu.delivery-project.issues'),
      icon: <BugOutlined style={{ fontSize: 22, color: '#eb2f96' }} />,
      path: '/apps/kuaizhizao/delivery-project/issues',
    },
    {
      key: 'progress-summary',
      title: t('app.kuaizhizao.menu.delivery-project.reports.progress-summary'),
      icon: <BarChartOutlined style={{ fontSize: 22, color: '#2f54eb' }} />,
      path: '/apps/kuaizhizao/delivery-project/reports/progress-summary',
    },
  ];

  const recentProjectItems: ModuleFeedItem[] = useMemo(
    () =>
      (data?.recent_projects ?? []).map((p) => ({
        id: p.id,
        title: `${p.project_code} ${p.project_name}`,
        subtitle: `${p.customer_name ?? '-'} ${formatBusinessDateOnly(p.delivery_date) ?? '-'}`,
        meta: renderDeliveryStatusTag(p.status, DELIVERY_PROJECT_STATUS),
        onClick: () => openWorkbench(p.id),
      })),
    [data?.recent_projects],
  );

  const overdueNodes = data?.overdue_nodes ?? [];
  const alertRows = data?.alerts ?? [];
  const openIssues = (openIssuesData ?? []) as DeliveryIssue[];
  const pendingReports = (pendingReportsData ?? []) as DeliveryNodeReport[];

  const deliveryAlertQueueMapper = useMemo<
    ModuleQueueRowMapper<{
      project_id: number;
      node_id?: number;
      alert_kind?: string;
      project_code?: string;
      node_name?: string;
      planned_end_date?: string;
    }>
  >(
    () => ({
      id: (row) => `${row.project_id}-${row.node_id}-${row.alert_kind}`,
      title: (row) => row.project_code ?? '-',
      subtitle: (row) => row.node_name || '-',
      tag: (row) => ({
        label: DELIVERY_ALERT_KIND[row.alert_kind ?? ''] ?? row.alert_kind ?? '-',
        color: 'warning',
      }),
      meta: (row) => (
        <Text type="secondary" style={{ fontSize: 10 }}>
          {formatBusinessDateOnly(row.planned_end_date) ?? '-'}
        </Text>
      ),
      onClick: (row) => openWorkbench(row.project_id),
    }),
    [openWorkbench],
  );

  const overdueNodeQueueMapper = useMemo<
    ModuleQueueRowMapper<{
      project_id: number;
      node_id?: number;
      project_code?: string;
      node_name?: string;
      planned_end_date?: string;
    }>
  >(
    () => ({
      id: (row) => `${row.project_id}-${row.node_id}`,
      title: (row) => row.project_code ?? '-',
      subtitle: (row) => row.node_name || '-',
      meta: (row) => (
        <Text type="secondary" style={{ fontSize: 10 }}>
          {formatBusinessDateOnly(row.planned_end_date) ?? '-'}
        </Text>
      ),
      onClick: (row) => openWorkbench(row.project_id),
    }),
    [openWorkbench],
  );

  const openIssueQueueMapper = useMemo<ModuleQueueRowMapper<DeliveryIssue>>(
    () => ({
      id: (row) => row.id,
      title: (row) => row.issue_code ?? '-',
      subtitle: (row) => row.project_code || '-',
      tag: (row) => ({
        label: DELIVERY_ISSUE_STATUS[row.status] ?? row.status ?? '-',
        color: 'warning',
      }),
      meta: (row) => (
        <Text type="secondary" style={{ fontSize: 10 }}>
          {DELIVERY_ISSUE_PRIORITY[row.priority] ?? row.priority ?? '-'}
        </Text>
      ),
      onClick: () => navigate('/apps/kuaizhizao/delivery-project/issues'),
    }),
    [navigate],
  );

  const pendingReportQueueMapper = useMemo<ModuleQueueRowMapper<DeliveryNodeReport>>(
    () => ({
      id: (row) => row.id,
      title: (row) => row.report_code ?? '-',
      subtitle: (row) => row.node_name || '-',
      tag: (row) => ({
        label: DELIVERY_NODE_REPORT_STATUS[row.status] ?? row.status ?? '-',
        color: 'processing',
      }),
      onClick: () => navigate('/apps/kuaizhizao/delivery-project/node-reports'),
    }),
    [navigate],
  );

  const alertListPanel = (
    <ModuleActionPanel
      layout="masonry"
      title={t('app.kuaizhizao.deliveryProject.dashboard.alertList')}
      loading={loading}
      masonryWeight={2}
      extra={
        <a onClick={() => navigate('/apps/kuaizhizao/delivery-project/projects')}>
          {t('app.kuaizhizao.deliveryProject.dashboard.viewAll')}
        </a>
      }
    >
      <ModuleQueueList
        rows={alertRows}
        mapper={deliveryAlertQueueMapper}
        emptyText={t('common.noData')}
      />
    </ModuleActionPanel>
  );

  return (
    <>
    <ModuleCenterLayout
      loading={loading && !data}
      kpiRow={<ModuleKpiRow items={kpis} colProps={{ xs: 24, sm: 12, lg: 6 }} />}
      shortcutRow={<ModuleShortcutGrid items={shortcuts} />}
      fullWidthRow={
        <ModuleChartPanel
          title={t('app.kuaizhizao.deliveryProject.dashboard.ganttTitle')}
          extra={
            <Space size={12} align="center">
              <Segmented
                size="small"
                value={ganttViewMode}
                options={ganttViewOptions}
                onChange={(value) => setGanttViewMode(value as DeliveryGanttViewMode)}
              />
              <a onClick={() => navigate('/apps/kuaizhizao/delivery-project/projects')}>
                {t('app.kuaizhizao.deliveryProject.dashboard.viewAll')}
              </a>
            </Space>
          }
          loading={loading}
          fitContent
          layout="standalone"
        >
          <DeliveryProjectGanttChart items={data?.project_gantt ?? []} viewMode={ganttViewMode} />
        </ModuleChartPanel>
      }
      actionRow={
        <ModuleActionMasonry>
          {alertListPanel}

          <ModuleActionPanel
            layout="masonry"
            title={t('app.kuaizhizao.deliveryProject.dashboard.overdueNodeList')}
            loading={loading}
            masonryWeight={2}
            extra={
              <a onClick={() => navigate('/apps/kuaizhizao/delivery-project/projects')}>
                {t('app.kuaizhizao.deliveryProject.dashboard.viewAll')}
              </a>
            }
          >
            <ModuleQueueList
              rows={overdueNodes}
              mapper={overdueNodeQueueMapper}
              emptyText={t('common.noData')}
            />
          </ModuleActionPanel>

          <ModuleActionPanel
            layout="masonry"
            title={t('app.kuaizhizao.deliveryProject.dashboard.openIssuesList')}
            loading={openIssuesLoading}
            masonryWeight={masonryWeightFromRows(openIssues.length)}
            extra={
              <a onClick={() => navigate('/apps/kuaizhizao/delivery-project/issues')}>
                {t('app.kuaizhizao.deliveryProject.dashboard.viewAll')}
              </a>
            }
          >
            <ModuleQueueList
              rows={openIssues}
              mapper={openIssueQueueMapper}
              emptyText={t('common.noData')}
            />
          </ModuleActionPanel>

          <ModuleActionPanel
            layout="masonry"
            title={t('app.kuaizhizao.deliveryProject.dashboard.recentProjects')}
            loading={loading}
            masonryWeight={masonryWeightFromRows(recentProjectItems.length)}
            extra={
              <a onClick={() => navigate('/apps/kuaizhizao/delivery-project/projects')}>
                {t('app.kuaizhizao.deliveryProject.dashboard.viewAll')}
              </a>
            }
          >
            <ModuleFeedList
              items={recentProjectItems}
            />
          </ModuleActionPanel>

          <ModuleActionPanel
            layout="masonry"
            title={t('app.kuaizhizao.deliveryProject.dashboard.pendingNodeReports')}
            loading={pendingReportsLoading}
            masonryWeight={masonryWeightFromRows(pendingReports.length)}
            extra={
              <a onClick={() => navigate('/apps/kuaizhizao/delivery-project/node-reports')}>
                {t('app.kuaizhizao.deliveryProject.dashboard.viewAll')}
              </a>
            }
          >
            <ModuleQueueList
              rows={pendingReports}
              mapper={pendingReportQueueMapper}
              emptyText={t('common.noData')}
            />
          </ModuleActionPanel>
        </ModuleActionMasonry>
      }
    />
    </>
  );
};

export default DeliveryProjectDashboard;
