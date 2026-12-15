/**
 * 登录日志页面
 * 
 * 用于查看和管理系统登录日志。
 * 支持多维度查询、统计等功能。
 *
 * @author Luigi Lu
 * @date 2025-01-11
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActionType, ProColumns, type ProDescriptionsItemProps } from '@ant-design/pro-components';
import { App, Button } from 'antd';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../../apps/kuaizhizao/pages/sales-management/shared/documentFieldAlignment';
import { renderSystemStatusTag } from '../utils/systemListPresentation';
import { EyeOutlined, BarChartOutlined, GlobalOutlined } from '@ant-design/icons';
import { UniTable } from '../../../components/uni-table';
import { StatCardTrendArea } from '../../../components/common/StatCardTrendArea';
import { ListPageTemplate } from '../../../components/layout-templates';
import { SystemMasterDetailDrawer } from '../shared/systemMasterDetailDrawer';
import { useListPageStatCardsVisible } from '../../../components/layout-templates/listPageStatCardsContext';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import {
  getLoginLogs,
  getLoginLogStats,
  LoginLog,
  LoginLogStats,
} from '../../../services/loginLog';
import type { LoginLogMapQuery } from '../../../services/loginLog';
import { resolveLoginLogListFilter } from '../../../utils/systemUniTableListFilters';
import { LoginLogsWorldMap } from './LoginLogsWorldMap';
import dayjs from 'dayjs';
import { formatDateTimeBySiteSetting, todaySiteDateString } from '../../../utils/format';
import { downloadRecordsAsXlsx } from '../../../utils/exportRecordsXlsx';
import { buildListPageHelpViewConfig } from '../../../components/page-help-wiki';
import { readAccountViewTypeWithMigration } from '../../../components/uni-table/uniTablePreferenceMigration';
import { useUserPreferenceStore } from '../../../stores/userPreferenceStore';

const LOGIN_LOG_VIEW_TYPES = ['table', 'map', 'help'] as const;
const LOGIN_LOG_VIEW_PERSISTENCE_ID = 'pages.system.login-logs.list-v8';

function isAllowedLoginLogView(viewType: string, allowed?: readonly string[]): boolean {
  if (!viewType || viewType === 'help') return false;
  if (allowed && allowed.length > 0 && !allowed.includes(viewType)) return false;
  return true;
}

/**
 * 登录日志页面组件
 */
const LoginLogsPage: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const currentUser = useCurrentUser();
  const statCardsVisible = useListPageStatCardsVisible();
  const actionRef = useRef<ActionType>(null);
  const [stats, setStats] = useState<LoginLogStats | null>(null);
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [currentLog, setCurrentLog] = useState<LoginLog | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const mapQueryRef = useRef<LoginLogMapQuery>({});
  const [mapQueryVersion, setMapQueryVersion] = useState(0);
  const [activeView, setActiveView] = useState(() =>
    readAccountViewTypeWithMigration(
      LOGIN_LOG_VIEW_PERSISTENCE_ID,
      'table',
      LOGIN_LOG_VIEW_TYPES,
      useUserPreferenceStore.getState().getPreference,
      isAllowedLoginLogView,
    ),
  );
  const fillMapViewport = activeView === 'map';

  /**
   * 加载统计信息
   */
  const loadStats = React.useCallback(async () => {
    // 检查 currentUser，确保在调用 API 前用户已登录
    if (!currentUser || !statCardsVisible) {
      return;
    }
    
    try {
      const data = await getLoginLogStats();
      setStats(data);
    } catch (error: any) {
      // 如果是 401 错误，不显示错误消息（可能是用户未登录）
      if (error?.response?.status !== 401) {
        messageApi.error(error.message || t('pages.system.loginLogs.loadStatsFailed'));
      }
    }
  }, [currentUser, messageApi, statCardsVisible]);

  useEffect(() => {
    // 只有在用户已登录（currentUser 存在）时才加载统计数据
    if (currentUser && statCardsVisible) {
      loadStats();
    }
  }, [currentUser, loadStats, statCardsVisible]);

  /**
   * 查看日志详情
   */
  const handleViewDetail = (record: LoginLog) => {
    setDetailDrawerVisible(true);
    setCurrentLog(null);
    setDetailError(null);
    setCurrentLog(record);
  };

  /**
   * 登录状态标签（列表 lifecycle 列）
   */
  const renderLoginStatusTag = (status: string) => {
    if (status === 'success') {
      return renderSystemStatusTag(t('pages.system.loginLogs.statusSuccess'), 'success');
    }
    if (status === 'failed') {
      return renderSystemStatusTag(t('pages.system.loginLogs.statusFailed'), 'error');
    }
    return renderSystemStatusTag(status);
  };

  /**
   * 详情列定义
   */
  const detailColumns: ProDescriptionsItemProps<LoginLog>[] = [
    {
      title: 'UUID',
      dataIndex: 'uuid',
      render: (_: unknown, record: LoginLog) => record.uuid,
    },
    {
      title: t('pages.system.loginLogs.username'),
      dataIndex: 'username',
      render: (_: unknown, record: LoginLog) => record.username || '-',
    },
    {
      title: t('pages.system.loginLogs.userId'),
      dataIndex: 'user_id',
      render: (_: unknown, record: LoginLog) => record.user_id || '-',
    },
    {
      title: t('pages.system.loginLogs.tenantId'),
      dataIndex: 'tenant_id',
      render: (_: unknown, record: LoginLog) => record.tenant_id || '-',
    },
    {
      title: t('pages.system.loginLogs.loginIp'),
      dataIndex: 'login_ip',
      render: (_: unknown, record: LoginLog) => record.login_ip || '-',
    },
    {
      title: t('pages.system.loginLogs.loginLocation'),
      dataIndex: 'login_location',
      render: (_: unknown, record: LoginLog) => record.login_location || '-',
    },
    {
      title: t('pages.system.loginLogs.loginDevice'),
      dataIndex: 'login_device',
      render: (_: unknown, record: LoginLog) => record.login_device || '-',
    },
    {
      title: t('pages.system.loginLogs.loginBrowser'),
      dataIndex: 'login_browser',
      render: (_: unknown, record: LoginLog) => record.login_browser || '-',
    },
    {
      title: t('pages.system.loginLogs.loginTime'),
      dataIndex: 'created_at',
      valueType: 'dateTime' as const,
    },
    {
      title: t('pages.system.loginLogs.failureReason'),
      dataIndex: 'failure_reason',
      render: (_: unknown, record: LoginLog) => record.failure_reason || '-',
    },
    {
      title: t('pages.system.loginLogs.loginStatus'),
      dataIndex: 'login_status',
      render: (_: unknown, record: LoginLog) => renderLoginStatusTag(record.login_status),
    },
  ];

  const renderDOD = (today?: number, yesterday?: number) => {
    if (today === undefined || yesterday === undefined) return null;
    const diff = today - yesterday;
    const color = diff > 0 ? '#cf1322' : diff < 0 ? '#3f8600' : 'rgba(0, 0, 0, 0.45)';
    const icon = diff > 0 ? '↑' : diff < 0 ? '↓' : '';
    return (
      <span style={{ marginLeft: 8, fontSize: 13, color }}>
        <span style={{ color: 'rgba(0,0,0,0.45)' }}>较昨日</span> {icon} {Math.abs(diff)}
      </span>
    );
  };

  // 构建统计卡片数据，始终返回卡片结构，避免数据加载前后产生的布局抖动
  const statCards = [
    {
      title: t('pages.system.loginLogs.statTotal'),
      value: stats?.total || 0,
      description: stats?.today_total !== undefined ? (
        <div>
          今日: {stats.today_total} {renderDOD(stats.today_total, stats.yesterday_total)}
        </div>
      ) : undefined,
      valueStyle: { color: '#1890ff' },
      backgroundChart:
        stats?.trend_data?.length ? (
          <StatCardTrendArea data={stats.trend_data} color="#1890ff" />
        ) : undefined,
    },
    {
      title: t('pages.system.loginLogs.statSuccess'),
      value: stats?.success_count || 0,
      valueStyle: { color: '#52c41a' },
    },
    {
      title: t('pages.system.loginLogs.statFailed'),
      value: stats?.failed_count || 0,
      valueStyle: { color: '#ff4d4f' },
    },
  ];

  /**
   * 表格列定义
   */
  const columns = useMemo<ProColumns<LoginLog>[]>(() => alignProColumns([
    {
      title: t('pages.system.loginLogs.username'),
      dataIndex: 'username',
      key: 'username',
      ellipsis: true,
      width: 150,
      minWidth: 150,
      uniTableKeepWidth: true,
      resizable: false,
    },
    {
      title: t('pages.system.loginLogs.loginIp'),
      dataIndex: 'login_ip',
      key: 'login_ip',
      ellipsis: true,
      // IPv6 最长约 39 字符，KeepWidth 360
      width: 360,
      minWidth: 360,
      uniTableKeepWidth: true,
      resizable: false,
    },
    {
      title: t('pages.system.loginLogs.loginLocation'),
      dataIndex: 'login_location',
      key: 'login_location',
      ellipsis: true,
      search: false,
      minWidth: 180,
      uniTableRemainderFlex: true,
      resizable: false,
    },
    {
      title: t('pages.system.loginLogs.loginDevice'),
      dataIndex: 'login_device',
      key: 'login_device',
      ellipsis: true,
      search: false,
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
    },
    {
      title: t('pages.system.loginLogs.loginBrowser'),
      dataIndex: 'login_browser',
      key: 'login_browser',
      ellipsis: true,
      search: false,
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
    },
    {
      title: t('pages.system.loginLogs.loginTime'),
      dataIndex: 'created_at',
      key: 'created_at',
      valueType: 'dateTimeRange',
      sorter: true,
      render: (_: any, record: LoginLog) => formatDateTimeBySiteSetting(record.created_at),
      width: 180,
      minWidth: 180,
      uniTableKeepWidth: true,
      resizable: false,
    },
    {
      title: t('pages.system.loginLogs.failureReason'),
      dataIndex: 'failure_reason',
      key: 'failure_reason',
      ellipsis: true,
      search: false,
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      render: (_: unknown, record: LoginLog) => record.failure_reason || '-',
    },
    {
      title: t('pages.system.loginLogs.loginStatus'),
      dataIndex: 'login_status',
      key: 'lifecycle',
      valueType: 'select',
      valueEnum: {
        success: { text: t('pages.system.loginLogs.statusSuccess') },
        failed: { text: t('pages.system.loginLogs.statusFailed') },
      },
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      fixed: 'right',
      hideInSearch: true,
      render: (_: any, record: LoginLog) => renderLoginStatusTag(record.login_status),
    },
  ], GLOBAL_DOC_LIST_FIELD_RANK), [t]);

  const loginLogMapView = useMemo(
    () => ({
      key: 'map',
      label: t('pages.system.loginLogs.viewMap'),
      icon: GlobalOutlined,
      render: () => (
        <LoginLogsWorldMap
          query={mapQueryRef.current}
          refreshToken={mapQueryVersion}
        />
      ),
    }),
    [mapQueryVersion, t],
  );

  return (
    <>
      <ListPageTemplate statCards={statCards} fillMain={fillMapViewport}>
        <UniTable<LoginLog>
          viewTypes={[...LOGIN_LOG_VIEW_TYPES]}
          customViews={[loginLogMapView]}
          fillViewportBody={fillMapViewport}
          onViewTypeChange={setActiveView}
          helpViewConfig={buildListPageHelpViewConfig('system.loginLogs')}
          columnPersistenceId={LOGIN_LOG_VIEW_PERSISTENCE_ID}
          actionRef={actionRef}
          columns={columns}
          request={async (params, sort, _filter, searchFormValues) => {
            // 检查 currentUser，如果用户未登录则直接返回空数据
            if (!currentUser) {
              return {
                data: [],
                success: true,
                total: 0,
              };
            }
            
            const { current, pageSize } = params;
            const filter = resolveLoginLogListFilter(searchFormValues);

            mapQueryRef.current = {
              login_status: filter.login_status,
              username: filter.username,
              login_ip: filter.login_ip,
              keyword: filter.keyword,
              start_time: filter.start_time,
              end_time: filter.end_time,
            };
            setMapQueryVersion((v) => v + 1);
            
            try {
              const response = await getLoginLogs({
                page: current || 1,
                page_size: pageSize || 20,
                login_status: filter.login_status,
                username: filter.username,
                user_id: filter.user_id,
                login_ip: filter.login_ip,
                keyword: filter.keyword,
                start_time: filter.start_time,
                end_time: filter.end_time,
              });
              return {
                data: response.items,
                success: true,
                total: response.total,
              };
            } catch (error: any) {
              // 如果是 401 错误，返回空数据而不是抛出错误
              if (error?.response?.status === 401) {
                return {
                  data: [],
                  success: true,
                  total: 0,
                };
              }
              messageApi.error(error.message || t('pages.system.loginLogs.loadListFailed'));
              return {
                data: [],
                success: false,
                total: 0,
              };
            }
          }}
          rowKey="uuid"
          showAdvancedSearch={true}
          showImportButton={false}
          showExportButton={true}
          onExport={async (type, keys, pageData) => {
            try {
              const res = await getLoginLogs({ page: 1, page_size: 10000 });
              let items = res.items || [];
              if (type === 'currentPage' && pageData?.length) {
                items = pageData;
              } else if (type === 'selected' && keys?.length) {
                items = items.filter((d) => keys.includes(d.uuid));
              }
              if (items.length === 0) {
                messageApi.warning(t('common.exportNoData'));
                return;
              }
              await downloadRecordsAsXlsx(
                items as Array<Record<string, unknown>>,
                `login-logs-${todaySiteDateString()}.xlsx`,
              );
              messageApi.success(t('pages.system.loginLogs.exportSuccessCount', { count: items.length }));
            } catch (error: any) {
              messageApi.error(error?.message || t('common.exportFailed'));
            }
          }}
          toolBarRender={() => [
            <Button
              key="refresh"
              icon={<BarChartOutlined />}
              onClick={() => {
                loadStats();
                actionRef.current?.reload();
              }}
            >
              {t('pages.system.loginLogs.refreshStats')}
            </Button>,
          ]}
          headerTitle={t('pages.system.loginLogs.headerTitle')}
        />
      </ListPageTemplate>

      {/* 日志详情 Drawer */}
      <SystemMasterDetailDrawer
        title={t('pages.system.loginLogs.detailTitle')}
        open={detailDrawerVisible}
        onClose={() => {
          setDetailDrawerVisible(false);
          setCurrentLog(null);
          setDetailError(null);
        }}
        detail={currentLog}
        detailColumns={detailColumns}
        error={detailError}
      />
    </>
  );
};

export default LoginLogsPage;
