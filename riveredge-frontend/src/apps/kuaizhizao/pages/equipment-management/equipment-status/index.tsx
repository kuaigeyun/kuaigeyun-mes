/**
 * 设备状态监控页面
 *
 * 实时监控设备状态，使用Card和Badge组件展示设备状态信息。
 *
 * Author: Luigi Lu
 * Date: 2026-01-16
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, Badge, Button, Space, Timeline, Tag, Row, Col, Select, Input, App, Typography, Spin, Empty, theme as AntdTheme } from 'antd';
import { ProDescriptions } from '@ant-design/pro-components';
import type { ProDescriptionsItemProps } from '@ant-design/pro-components';
import {
  ArrowLeftOutlined,
  ReloadOutlined,
  HistoryOutlined,
  EditOutlined,
  PlayCircleOutlined,
  PauseCircleOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
  DetailDrawerTemplate,
  DRAWER_CONFIG,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  EQUIPMENT_STATUS_LIST_PATH,
  equipmentStatusUpdatePath,
} from './equipmentStatusPaths';
import { equipmentStatusApi } from '../../../services/equipment';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import LineAttachmentsUpload from '../../../components/LineAttachmentsUpload';
import {
  normalizeDocumentAttachments,
  type DocumentAttachmentFile,
} from '../../../utils/documentAttachments';
import { ProForm, ProFormSelect, ProFormTextArea } from '@ant-design/pro-components';
import dayjs from 'dayjs';
import { DocumentTrackingTimelineBody, useDocumentTracking } from '../../../../../components/document-tracking-panel';
import { EquipmentTraceBriefPrimaryActions } from '../EquipmentTraceBriefFooter';
import { formatDateTime } from '../../../../../utils/format';
import './index.less';

const { Meta } = Card;
const { Option } = Select;
const { Search } = Input;

const P = 'app.kuaizhizao.equipmentStatus';

const STATUS_I18N: Record<string, string> = {
  '正常': `${P}.status.normal`,
  '运行中': `${P}.status.running`,
  '待机': `${P}.status.standby`,
  '维修中': `${P}.status.maintenance`,
  '故障': `${P}.status.fault`,
  '停用': `${P}.status.disabled`,
  '校验中': `${P}.status.calibrating`,
  '报废': `${P}.status.scrapped`,
};

const STATUS_MONITOR_PROTECTED = new Set(['停用', '报废', '校验中']);

interface EquipmentStatus {
  equipment: {
    id: number;
    uuid: string;
    code: string;
    name: string;
    type?: string;
    category?: string;
  };
  status: string;
  is_online: boolean;
  monitored_at?: string;
  runtime_hours?: number;
  temperature?: number;
  pressure?: number;
  vibration?: number;
  other_parameters?: any;
  last_maintenance_date?: string;
  next_maintenance_date?: string;
}

interface StatusHistoryItem {
  uuid: string;
  from_status?: string;
  to_status: string;
  status_changed_at: string;
  changed_by_name?: string;
  reason?: string;
  remark?: string;
  attachments?: Array<{ uid?: string; name?: string; url?: string }>;
}

function hasMetric(value: number | null | undefined): boolean {
  return value != null && !Number.isNaN(Number(value));
}

function formatMetric(value: number | null | undefined, decimals: number, suffix = ''): string | undefined {
  if (!hasMetric(value)) return undefined;
  return `${Number(value).toFixed(decimals)}${suffix}`;
}

const EquipmentStatusPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const updateRouteMatch = location.pathname.match(/\/equipment-status\/([^/]+)\/update$/);
  const updateRouteUuid = updateRouteMatch ? decodeURIComponent(updateRouteMatch[1]) : null;
  const isUpdatePage = Boolean(updateRouteUuid?.trim());
  const isFormPage = isUpdatePage;
  const leaveEquipmentStatusFormPage = useLeaveFormTab(EQUIPMENT_STATUS_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formStatusContext, setFormStatusContext] = useState<EquipmentStatus | null>(null);
  const { t } = useTranslation();
  const { token } = AntdTheme.useToken();
  const equipmentStatusDrawerZIndex = token.zIndexPopupBase;
  const { message: messageApi } = App.useApp();
  const [statusList, setStatusList] = useState<EquipmentStatus[]>([]);
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const refreshIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // 筛选状态
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [onlineFilter, setOnlineFilter] = useState<string>('all');
  const [searchKeyword, setSearchKeyword] = useState<string>('');

  // 详情和编辑相关状态
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [currentEquipment, setCurrentEquipment] = useState<EquipmentStatus | null>(null);
  const [historyList, setHistoryList] = useState<StatusHistoryItem[]>([]);

  const [eqStatusTrackingRefreshKey, setEqStatusTrackingRefreshKey] = useState(0);

  const equipmentDocTracking = useDocumentTracking(
    detailVisible && currentEquipment?.equipment?.id ? 'equipment' : undefined,
    currentEquipment?.equipment?.id,
    eqStatusTrackingRefreshKey,
  );

  const formRef = useRef<any>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);

  const translateStatus = (status: string) => {
    const key = STATUS_I18N[status];
    return key ? t(key) : status;
  };

  const statusFormOptions = useMemo(() => {
    const base = [
      { label: t(`${P}.status.normal`), value: '正常' },
      { label: t(`${P}.status.running`), value: '运行中' },
      { label: t(`${P}.status.standby`), value: '待机' },
      { label: t(`${P}.status.maintenance`), value: '维修中' },
      { label: t(`${P}.status.fault`), value: '故障' },
      { label: t(`${P}.status.disabled`), value: '停用' },
      { label: t(`${P}.status.calibrating`), value: '校验中' },
      { label: t(`${P}.status.scrapped`), value: '报废' },
    ];
    // 报废/停用/校验中仅展示当前值，不可在监控页改到其它态（须走报废/状态变更单据）
    const current = String(
      (isFormPage ? formStatusContext?.status : currentEquipment?.status) || '',
    );
    if (STATUS_MONITOR_PROTECTED.has(current)) {
      return base.filter((opt) => opt.value === current);
    }
    return base.filter((opt) => !STATUS_MONITOR_PROTECTED.has(opt.value));
  }, [t, currentEquipment?.status, formStatusContext?.status, isFormPage]);

  const descriptionColumns: ProDescriptionsItemProps<Record<string, unknown>>[] = useMemo(
    () => [
      { title: t(`${P}.col.code`), dataIndex: 'code' },
      { title: t(`${P}.col.name`), dataIndex: 'name' },
      { title: t(`${P}.col.type`), dataIndex: 'type' },
      { title: t(`${P}.col.category`), dataIndex: 'category' },
      { title: t(`${P}.col.status`), dataIndex: 'status' },
      { title: t(`${P}.col.onlineStatus`), dataIndex: 'is_online' },
      { title: t(`${P}.col.runtimeHours`), dataIndex: 'runtime_hours' },
      { title: t(`${P}.col.temperature`), dataIndex: 'temperature' },
      { title: t(`${P}.col.pressure`), dataIndex: 'pressure' },
      { title: t(`${P}.col.vibration`), dataIndex: 'vibration' },
      { title: t(`${P}.col.lastMaintenanceDate`), dataIndex: 'last_maintenance_date' },
      { title: t(`${P}.col.nextMaintenanceDate`), dataIndex: 'next_maintenance_date' },
      { title: t(`${P}.col.monitoredAt`), dataIndex: 'monitored_at' },
    ],
    [t],
  );

  /**
   * 获取设备实时状态列表
   */
  const fetchStatusList = async () => {
    try {
      setLoading(true);
      const data = await equipmentStatusApi.getRealtimeStatus();
      setStatusList(data || []);
    } catch (error: any) {
      messageApi.error(t(`${P}.listFailed`, { message: error.message || t('common.unknownError') }));
    } finally {
      setLoading(false);
    }
  };

  /**
   * 初始化加载
   */
  useEffect(() => {
    fetchStatusList();

    // 自动刷新（每30秒）
    if (autoRefresh) {
      refreshIntervalRef.current = setInterval(() => {
        fetchStatusList();
      }, 30000);
    }

    return () => {
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current);
      }
    };
  }, [autoRefresh]);

  /**
   * 获取状态颜色
   */
  const getStatusColor = (status: string): string => {
    const statusColors: Record<string, string> = {
      '正常': 'success',
      '运行中': 'processing',
      '待机': 'default',
      '维修中': 'warning',
      '故障': 'error',
      '停用': 'default',
      '校验中': 'processing',
      '报废': 'error',
    };
    return statusColors[status] || 'default';
  };

  /**
   * 获取状态标签
   */
  const getStatusTag = (status: string) => {
    return <Badge status={getStatusColor(status) as any} text={translateStatus(status)} />;
  };

  /**
   * 处理查看详情
   */
  const handleViewDetail = async (equipment: EquipmentStatus) => {
    setCurrentEquipment(equipment);
    setDetailVisible(true);
    setDetailLoading(true);
    setHistoryList([]);
    setEqStatusTrackingRefreshKey((k) => k + 1);

    try {
      const historyData = await equipmentStatusApi.getStatusHistory(equipment.equipment.uuid);
      setHistoryList(historyData.items || []);
    } catch (error: any) {
      messageApi.error(t(`${P}.historyFailed`, { message: error.message || t('common.unknownError') }));
      setDetailVisible(false);
      setCurrentEquipment(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    setDetailVisible(false);
    setCurrentEquipment(null);
    setHistoryList([]);
  };

  /**
   * 处理更新状态
   */
  const handleUpdateStatus = (equipment: EquipmentStatus) => {
    navigate(equipmentStatusUpdatePath(equipment.equipment.uuid));
  };

  useEffect(() => {
    if (!isFormPage || !updateRouteUuid) {
      formPageInitRef.current = null;
      setFormStatusContext(null);
      return;
    }
    const initKey = `update-${updateRouteUuid}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void (async () => {
      try {
        const data = await equipmentStatusApi.getRealtimeStatus();
        const found = (data || []).find(
          (s: EquipmentStatus) => s.equipment.uuid === updateRouteUuid,
        );
        if (!found) {
          messageApi.error(t(`${P}.updateFailed`, { message: t('common.loadFailed') }));
          leaveEquipmentStatusFormPage();
          return;
        }
        setFormStatusContext(found);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          status: found.status,
          is_online: found.is_online,
        });
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : t('common.loadFailed');
        messageApi.error(t(`${P}.updateFailed`, { message: msg }));
        leaveEquipmentStatusFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [isFormPage, leaveEquipmentStatusFormPage, messageApi, t, updateRouteUuid]);

  /**
   * 提交状态更新
   */
  const handleUpdateStatusSubmit = async (values: Record<string, unknown>) => {
    const targetUuid = isFormPage ? updateRouteUuid : currentEquipment?.equipment?.uuid;
    if (!targetUuid) {
      messageApi.error(t(`${P}.updateFailed`, { message: t('common.loadFailed') }));
      return;
    }
    setFormSubmitting(true);
    try {
      await equipmentStatusApi.updateStatus({
        equipment_uuid: targetUuid,
        status: values.status,
        is_online: values.is_online,
        reason: values.reason,
        remark: values.remark,
        attachments: normalizeDocumentAttachments(
          values.attachments as DocumentAttachmentFile[] | null | undefined,
        ),
      });
      messageApi.success(t(`${P}.updateSuccess`));
      if (isFormPage) {
        leaveEquipmentStatusFormPage();
        return;
      }
      await fetchStatusList();
      if (detailVisible && currentEquipment?.equipment?.uuid === targetUuid) {
        try {
          const [historyData, data] = await Promise.all([
            equipmentStatusApi.getStatusHistory(targetUuid),
            equipmentStatusApi.getRealtimeStatus(),
          ]);
          setHistoryList(historyData.items || []);
          const found = (data || []).find((s: EquipmentStatus) => s.equipment.uuid === targetUuid);
          if (found) {
            setCurrentEquipment(found);
          }
          setEqStatusTrackingRefreshKey((k) => k + 1);
        } catch {
          /* ignore */
        }
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : t('common.unknownError');
      messageApi.error(t(`${P}.updateFailed`, { message: msg }));
    } finally {
      setFormSubmitting(false);
    }
  };

  /**
   * 筛选设备列表
   */
  const filteredStatusList = statusList.filter((item) => {
    // 状态筛选
    if (statusFilter !== 'all' && item.status !== statusFilter) {
      return false;
    }

    // 在线状态筛选
    if (onlineFilter !== 'all') {
      const isOnline = onlineFilter === 'online';
      if (item.is_online !== isOnline) {
        return false;
      }
    }

    // 关键词搜索
    if (searchKeyword) {
      const keyword = searchKeyword.toLowerCase();
      return (
        item.equipment.code?.toLowerCase().includes(keyword) ||
        item.equipment.name?.toLowerCase().includes(keyword)
      );
    }

    return true;
  });

  /**
   * 统计信息
   */
  const stats = {
    total: filteredStatusList.length,
    online: filteredStatusList.filter((item) => item.is_online).length,
    offline: filteredStatusList.filter((item) => !item.is_online).length,
    normal: filteredStatusList.filter((item) => item.status === '正常').length,
    running: filteredStatusList.filter((item) => item.status === '运行中').length,
    maintenance: filteredStatusList.filter((item) => item.status === '维修中').length,
    fault: filteredStatusList.filter((item) => item.status === '故障').length,
    scrapped: filteredStatusList.filter((item) => item.status === '报废').length,
  };

  const statCards = useMemo(
    () => [
      { key: 'total', value: stats.total, color: undefined as string | undefined, labelKey: `${P}.stat.total` },
      { key: 'online', value: stats.online, color: '#52c41a', labelKey: `${P}.stat.online` },
      { key: 'offline', value: stats.offline, color: '#ff4d4f', labelKey: `${P}.stat.offline` },
      { key: 'running', value: stats.running, color: '#1890ff', labelKey: `${P}.stat.running` },
      { key: 'maintenance', value: stats.maintenance, color: '#faad14', labelKey: `${P}.stat.maintenance` },
      { key: 'fault', value: stats.fault, color: '#ff4d4f', labelKey: `${P}.stat.fault` },
      { key: 'scrapped', value: stats.scrapped, color: '#8c8c8c', labelKey: `${P}.stat.scrapped` },
    ],
    [stats.fault, stats.maintenance, stats.offline, stats.online, stats.running, stats.scrapped, stats.total],
  );

  const hoursSuffix = t(`${P}.unit.hours`);

  const drawerDescriptionColumns = useMemo(() => {
    if (!currentEquipment) return descriptionColumns;

    return descriptionColumns.map((col) => {
      const dataIndex = col.dataIndex as string | undefined;
      if (dataIndex === 'runtime_hours') {
        return { ...col, hide: !hasMetric(currentEquipment.runtime_hours) };
      }
      if (dataIndex === 'temperature') {
        return { ...col, hide: !hasMetric(currentEquipment.temperature) };
      }
      if (dataIndex === 'pressure') {
        return { ...col, hide: !hasMetric(currentEquipment.pressure) };
      }
      if (dataIndex === 'vibration') {
        return { ...col, hide: !hasMetric(currentEquipment.vibration) };
      }
      if (dataIndex === 'last_maintenance_date') {
        return { ...col, hide: !currentEquipment.last_maintenance_date };
      }
      if (dataIndex === 'next_maintenance_date') {
        return { ...col, hide: !currentEquipment.next_maintenance_date };
      }
      if (dataIndex === 'monitored_at') {
        return { ...col, hide: !currentEquipment.monitored_at };
      }
      return col;
    });
  }, [descriptionColumns, currentEquipment]);

  const equipmentStatusFormPageTitle = formStatusContext?.equipment
    ? `${t(`${P}.updateModal`)} ${formStatusContext.equipment.code} ${formStatusContext.equipment.name}`
    : t(`${P}.updateModal`);

  const equipmentStatusFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveEquipmentStatusFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {equipmentStatusFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveEquipmentStatusFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={false}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderEquipmentStatusUpdateFields = () => (
    <>
      <ProFormSelect
        name="status"
        label={t(`${P}.form.status`)}
        options={statusFormOptions}
        rules={[{ required: true, message: t(`${P}.form.selectStatus`) }]}
      />
      <ProFormSelect
        name="is_online"
        label={t(`${P}.form.onlineStatus`)}
        options={[
          { label: t(`${P}.online`), value: true },
          { label: t(`${P}.offline`), value: false },
        ]}
      />
      <ProFormTextArea
        name="reason"
        label={t(`${P}.form.changeReason`)}
        placeholder={t(`${P}.form.changeReasonPlaceholder`)}
      />
      <DocumentAttachmentsField category="equipment_status_attachments" />
      <ProFormTextArea
        name="remark"
        label={t('common.remark')}
        placeholder={t(`${P}.form.remarkPlaceholder`)}
      />
    </>
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={equipmentStatusFormPageHeader}>
        <Spin spinning={formPageLoading || formSubmitting}>
          <div className="form-modal-content-inner">
            <ProForm
              formRef={formRef}
              grid={false}
              layout="vertical"
              submitter={false}
              onFinish={handleUpdateStatusSubmit}
              onFinishFailed={({ errorFields }) => {
                const first = errorFields?.[0];
                const errText = first?.errors?.filter(Boolean)[0];
                messageApi.error(
                  errText || t('components.layoutTemplates.formModal.checkFormHint'),
                );
              }}
              scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
            >
              {renderEquipmentStatusUpdateFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <ListPageTemplate>
      <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          {t(`${P}.title`)}
        </Typography.Title>
        <Space>
          <Button
            icon={autoRefresh ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
            onClick={() => setAutoRefresh(!autoRefresh)}
          >
            {autoRefresh ? t(`${P}.pauseAutoRefresh`) : t(`${P}.startAutoRefresh`)}
          </Button>
          <Button icon={<ReloadOutlined />} onClick={fetchStatusList} loading={loading}>
            {t('common.refresh')}
          </Button>
        </Space>
      </div>
      {/* 统计卡片：宽屏 7 列单行，标签不换行 */}
      <div className="kuaizhizao-equipment-status-stat-grid">
        {statCards.map((item) => (
          <Card key={item.key} size="small" className="kuaizhizao-equipment-status-stat-card">
            <div className="kuaizhizao-equipment-status-stat-card__body">
              <div
                className="kuaizhizao-equipment-status-stat-card__value"
                style={item.color ? { color: item.color } : undefined}
              >
                {item.value}
              </div>
              <div className="kuaizhizao-equipment-status-stat-card__label">{t(item.labelKey)}</div>
            </div>
          </Card>
        ))}
      </div>

      {/* 筛选栏 */}
      <Card size="small" style={{ marginBottom: 16 }}>
        <Row gutter={16} align="middle">
          <Col xs={24} sm={8} md={6}>
            <Space>
              <span>{t(`${P}.filter.status`)}</span>
              <Select
                value={statusFilter}
                onChange={setStatusFilter}
                style={{ width: 120 }}
              >
                <Option value="all">{t(`${P}.filter.all`)}</Option>
                <Option value="正常">{t(`${P}.status.normal`)}</Option>
                <Option value="运行中">{t(`${P}.status.running`)}</Option>
                <Option value="待机">{t(`${P}.status.standby`)}</Option>
                <Option value="维修中">{t(`${P}.status.maintenance`)}</Option>
                <Option value="故障">{t(`${P}.status.fault`)}</Option>
                <Option value="停用">{t(`${P}.status.disabled`)}</Option>
                <Option value="校验中">{t(`${P}.status.calibrating`)}</Option>
                <Option value="报废">{t(`${P}.status.scrapped`)}</Option>
              </Select>
            </Space>
          </Col>
          <Col xs={24} sm={8} md={6}>
            <Space>
              <span>{t(`${P}.filter.onlineStatus`)}</span>
              <Select
                value={onlineFilter}
                onChange={setOnlineFilter}
                style={{ width: 120 }}
              >
                <Option value="all">{t(`${P}.filter.all`)}</Option>
                <Option value="online">{t(`${P}.filter.online`)}</Option>
                <Option value="offline">{t(`${P}.filter.offline`)}</Option>
              </Select>
            </Space>
          </Col>
          <Col xs={24} sm={8} md={12}>
            <Search
              placeholder={t(`${P}.searchPlaceholder`)}
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              style={{ maxWidth: 300 }}
            />
          </Col>
        </Row>
      </Card>

      {/* 设备状态卡片列表 */}
      <Row gutter={[16, 16]}>
        {filteredStatusList.map((item) => (
          <Col xs={24} sm={12} md={8} lg={6} xl={4} key={item.equipment.uuid}>
            <Card
              hoverable
              actions={[
                <Button
                  type="link"
                  icon={<HistoryOutlined />}
                  onClick={() => handleViewDetail(item)}
                >
                  {t(`${P}.action.history`)}
                </Button>,
                <Button
                  type="link"
                  icon={<EditOutlined />}
                  onClick={() => handleUpdateStatus(item)}
                >
                  {t(`${P}.action.update`)}
                </Button>,
              ]}
              style={{
                border: item.status === '故障' ? '2px solid #ff4d4f' : undefined,
              }}
            >
              <Meta
                title={
                  <Space>
                    <span>{item.equipment.code}</span>
                    {item.status === '故障' && <WarningOutlined style={{ color: '#ff4d4f' }} />}
                  </Space>
                }
                description={
                  <div>
                    <div style={{ marginBottom: 8 }}>{item.equipment.name}</div>
                    <div style={{ marginBottom: 8 }}>
                      {getStatusTag(item.status)}
                    </div>
                    <div style={{ marginBottom: 8 }}>
                      <Badge
                        status={item.is_online ? 'success' : 'error'}
                        text={item.is_online ? t(`${P}.online`) : t(`${P}.offline`)}
                      />
                    </div>
                    {hasMetric(item.runtime_hours) && (
                      <div style={{ color: '#999', fontSize: 12 }}>
                        {t(`${P}.runtimeHours`, { value: formatMetric(item.runtime_hours, 1, hoursSuffix) })}
                      </div>
                    )}
                    {hasMetric(item.temperature) && (
                      <div style={{ color: '#999', fontSize: 12 }}>
                        {t(`${P}.temperature`, { value: formatMetric(item.temperature, 1, '°C') })}
                      </div>
                    )}
                    {item.monitored_at && (
                      <div style={{ color: '#999', fontSize: 12 }}>
                        {t(`${P}.updatedAt`, { time: formatDateTime(item.monitored_at, 'HH:mm:ss') })}
                      </div>
                    )}
                  </div>
                }
              />
            </Card>
          </Col>
        ))}
      </Row>

      {filteredStatusList.length === 0 && !loading && (
        <Card style={{ textAlign: 'center', padding: 40 }}>
          {t(`${P}.empty`)}
        </Card>
      )}

      {/* 详情抽屉 */}
      <DetailDrawerTemplate
        title={t(`${P}.detailTitle`)}
        open={detailVisible}
        loading={detailLoading}
        zIndex={equipmentStatusDrawerZIndex}
        onClose={closeDetail}
        size={DRAWER_CONFIG.HALF_WIDTH}
        collaborationTitle={t(`${P}.section.lifecycle`)}
        traceDocument={
          currentEquipment?.equipment?.id != null
            ? {
                documentType: 'equipment',
                documentId: currentEquipment.equipment.id,
                selfDocumentId: currentEquipment.equipment.id,
                renderBriefActions: (doc) => (
                  <EquipmentTraceBriefPrimaryActions
                    doc={doc}
                    t={t}
                    navigate={navigate}
                    closeDrawer={closeDetail}
                  />
                ),
              }
            : null
        }
        basic={
          currentEquipment ? (
            <ProDescriptions
              title={false}
              bordered
              column={2}
              dataSource={{
                code: currentEquipment.equipment.code,
                name: currentEquipment.equipment.name,
                type: currentEquipment.equipment.type || '-',
                category: currentEquipment.equipment.category || '-',
                status: getStatusTag(currentEquipment.status),
                is_online: (
                  <Badge
                    status={currentEquipment.is_online ? 'success' : 'error'}
                    text={currentEquipment.is_online ? t(`${P}.online`) : t(`${P}.offline`)}
                  />
                ),
                runtime_hours: formatMetric(currentEquipment.runtime_hours, 2, hoursSuffix),
                temperature: formatMetric(currentEquipment.temperature, 1, '°C'),
                pressure: formatMetric(currentEquipment.pressure, 2),
                vibration: formatMetric(currentEquipment.vibration, 2),
                last_maintenance_date: currentEquipment.last_maintenance_date
                  ? formatDateTime(currentEquipment.last_maintenance_date, 'YYYY-MM-DD')
                  : undefined,
                next_maintenance_date: currentEquipment.next_maintenance_date
                  ? formatDateTime(currentEquipment.next_maintenance_date, 'YYYY-MM-DD')
                  : undefined,
                monitored_at: currentEquipment.monitored_at
                  ? formatDateTime(currentEquipment.monitored_at, 'YYYY-MM-DD HH:mm:ss')
                  : undefined,
              }}
              columns={drawerDescriptionColumns}
            />
          ) : undefined
        }
        basicTitle={t(`${P}.section.realtimeMonitor`)}
        lines={
          detailLoading ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <Spin />
            </div>
          ) : (
            <Timeline
              items={historyList.map((history) => ({
                color:
                  history.to_status === '故障' ? 'red' : history.to_status === '维修中' ? 'orange' : 'blue',
                children: (
                  <div>
                    <div>
                      <Tag color={getStatusColor(history.to_status)}>{translateStatus(history.to_status)}</Tag>
                      {history.from_status && (
                        <>
                          <span style={{ margin: '0 8px' }}>←</span>
                          <Tag>{translateStatus(history.from_status)}</Tag>
                        </>
                      )}
                    </div>
                    <div style={{ color: '#999', fontSize: 12, marginTop: 4 }}>
                      {formatDateTime(history.status_changed_at, 'YYYY-MM-DD HH:mm:ss')}
                      {history.changed_by_name && ` - ${history.changed_by_name}`}
                    </div>
                    {history.reason && (
                      <div style={{ marginTop: 4, color: '#666' }}>
                        {t(`${P}.history.reason`, { reason: history.reason })}
                      </div>
                    )}
                    {history.remark && (
                      <div style={{ marginTop: 4, color: '#999', fontSize: 12 }}>
                        {t(`${P}.history.remark`, { remark: history.remark })}
                      </div>
                    )}
                    {history.attachments?.length ? (
                      <div style={{ marginTop: 8 }}>
                        <LineAttachmentsUpload
                          readOnly
                          category="equipment_status_attachments"
                          value={history.attachments}
                        />
                      </div>
                    ) : null}
                  </div>
                ),
              }))}
            />
          )
        }
        linesTitle={t(`${P}.section.statusHistory`)}
        timeline={
          equipmentDocTracking.loading ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <Spin />
            </div>
          ) : equipmentDocTracking.error ? (
            <Typography.Text type="danger">{equipmentDocTracking.error}</Typography.Text>
          ) : equipmentDocTracking.data ? (
            <DocumentTrackingTimelineBody data={equipmentDocTracking.data} />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t(`${P}.empty.noOperationRecords`)} />
          )
        }
        timelineTitle={t(`${P}.section.operationHistory`)}
      />
      </>
    </ListPageTemplate>
  );
};

export default EquipmentStatusPage;
