import { rowActionKind } from '../../../../../components/uni-action';
/**
 * 设备维护提醒页面
 *
 * 展示设备维护计划到期提醒，支持查看、标记已读、标记已处理等操作。
 *
 * Author: Luigi Lu
 * Date: 2026-01-16
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ActionType, ProColumns, ProDescriptionsItemProps, ProForm, ProFormInstance } from '@ant-design/pro-components';
import { App, Button, Space, Tag, notification, Descriptions, Typography, Empty, Spin, theme as AntdTheme } from 'antd';
import { ArrowLeftOutlined, ReloadOutlined } from '@ant-design/icons';
import { UniTable } from '../../../../../components/uni-table';
import { UniLifecycleStepper } from '../../../../../components/uni-lifecycle';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DetailDrawerTemplate,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  DRAWER_CONFIG,
  MultiTabListPageTemplate,
  useDetailDrawerDescriptionItems,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  MAINTENANCE_REMINDER_LIST_PATH,
  maintenanceReminderHandlePath,
} from './maintenanceReminderPaths';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { useEquipmentDetailDrawer } from '../shared/equipmentMasterDataDetail';
import { maintenanceReminderApi, equipmentApi } from '../../../services/equipment';
import { ProFormTextArea } from '@ant-design/pro-components';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { getMaintenanceReminderLifecycle } from '../../../utils/equipmentLifecycle';
import dayjs from 'dayjs';
import { DocumentTrackingTimelineBody, useDocumentTracking } from '../../../../../components/document-tracking-panel';
import { EquipmentTraceBriefPrimaryActions } from '../EquipmentTraceBriefFooter';
import { formatDateTime } from '../../../../../utils/format';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import {
  normalizeEquipmentListResponse,
  resolveReminderListParams,
} from '../../../utils/equipmentListCore';
import { ROUTES } from '../../../constants/routes';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MEASURING_INSTRUMENT_NATURE } from '../measuring-instruments/measuringInstrumentConstants';
import { pickSearchString } from '../../../../../utils/tableQueryKey';

const P = 'app.kuaizhizao.maintenanceReminder';

interface MaintenanceReminder {
  id?: number;
  uuid?: string;
  tenant_id?: number;
  maintenance_plan_id?: number;
  maintenance_plan_uuid?: string;
  equipment_id?: number;
  equipment_uuid?: string;
  equipment_code?: string;
  equipment_name?: string;
  reminder_type?: string;
  reminder_date?: string;
  planned_maintenance_date?: string;
  days_until_due?: number;
  reminder_message?: string;
  is_read?: boolean;
  read_at?: string;
  read_by?: number;
  is_handled?: boolean;
  handled_at?: string;
  handled_by?: number;
  handled_by_name?: string;
  created_at?: string;
  updated_at?: string;
}

const MaintenanceRemindersPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const handleRouteMatch = location.pathname.match(/\/maintenance-reminders\/([^/]+)\/handle$/);
  const handleRouteUuid = handleRouteMatch ? decodeURIComponent(handleRouteMatch[1]) : null;
  const isHandlePage = Boolean(handleRouteUuid?.trim());
  const isFormPage = isHandlePage;
  const leaveMaintenanceReminderHandlePage = useLeaveFormTab(MAINTENANCE_REMINDER_LIST_PATH);
  const handleFormInitRef = useRef<string | null>(null);
  const [handleFormLoading, setHandleFormLoading] = useState(false);
  const [handleFormSubmitting, setHandleFormSubmitting] = useState(false);
  const [handleContext, setHandleContext] = useState<MaintenanceReminder | null>(null);
  const { t } = useTranslation();
  const { token } = AntdTheme.useToken();
  const reminderDetailDrawerZIndex = token.zIndexPopupBase;
  const { message: messageApi, notification: notificationApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const calibrationActionRef = useRef<ActionType>(null);
  const [activeTabKey, setActiveTabKey] = useState('maintenance');
  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [selectedRows, setSelectedRows] = useState<MaintenanceReminder[]>([]);
  const { open: detailVisible, loading: detailLoading, detail, setDetail, openDetail, closeDetail } =
    useEquipmentDetailDrawer<MaintenanceReminder>();
  const [reminderTrackingRefreshKey, setReminderTrackingRefreshKey] = useState(0);

  const reminderTracking = useDocumentTracking(
    detailVisible && detail?.id ? 'maintenance_reminder' : undefined,
    detail?.id,
    reminderTrackingRefreshKey,
  );

  const handleFormRef = useRef<ProFormInstance>();
  useSubmitShortcut(() => {
    void handleFormRef.current?.submit?.();
  }, isFormPage);

  /**
   * 获取未读提醒数量
   */
  const fetchUnreadCount = async () => {
    try {
      const data = await maintenanceReminderApi.getUnreadCount();
      setUnreadCount(data.unread_count || 0);

      // 如果有未读提醒，显示通知
      if (data.unread_count > 0) {
        notificationApi.info({
          message: t(`${P}.notificationTitle`),
          description: t(`${P}.notificationDescription`, { count: data.unread_count }),
          duration: 5,
          placement: 'topRight',
        });
      }
    } catch (error: any) {
      console.error('获取未读数量失败:', error);
    }
  };

  /**
   * 初始化加载
   */
  useEffect(() => {
    fetchUnreadCount();
    // 每30秒刷新一次未读数量
    const interval = setInterval(() => {
      fetchUnreadCount();
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  /**
   * 跳转到保养计划执行
   */
  const handleGoExecute = (record: MaintenanceReminder) => {
    if (record.maintenance_plan_uuid) {
      navigate(`${ROUTES.MAINTENANCE_PLANS}?uuid=${encodeURIComponent(record.maintenance_plan_uuid)}`);
      return;
    }
    if (record.equipment_uuid) {
      navigate(`${ROUTES.MAINTENANCE_PLANS}?equipment_uuid=${encodeURIComponent(record.equipment_uuid)}`);
      return;
    }
    navigate(ROUTES.MAINTENANCE_PLANS);
  };

  /**
   * 处理标记为已读
   */
  const handleMarkAsRead = async (record: MaintenanceReminder) => {
    try {
      if (!record.uuid) {
        messageApi.error(t(`${P}.uuidNotFound`));
        return;
      }

      await maintenanceReminderApi.markAsRead({
        reminder_uuids: [record.uuid],
      });

      messageApi.success(t(`${P}.markReadSuccess`));
      actionRef.current?.reload();
      fetchUnreadCount();
      if (detailVisible && detail?.uuid === record.uuid) {
        setDetail((prev) => (prev ? { ...prev, is_read: true } : null));
        setReminderTrackingRefreshKey((k) => k + 1);
      }
    } catch (error: any) {
      messageApi.error(t(`${P}.markReadFailed`, { message: error.message || t('common.unknownError') }));
    }
  };

  /**
   * 处理标记为已处理
   */
  const handleMarkAsHandled = useCallback(
    (record: MaintenanceReminder) => {
      if (!record.uuid) {
        messageApi.error(t(`${P}.uuidNotFound`));
        return;
      }
      navigate(maintenanceReminderHandlePath(record.uuid));
    },
    [messageApi, navigate, t],
  );

  useEffect(() => {
    if (!isHandlePage || !handleRouteUuid) {
      handleFormInitRef.current = null;
      setHandleContext(null);
      return;
    }
    const initKey = `handle-${handleRouteUuid}`;
    if (handleFormInitRef.current === initKey) return;
    handleFormInitRef.current = initKey;
    setHandleFormLoading(true);
    void (async () => {
      try {
        const res = await maintenanceReminderApi.list({ limit: 1000 });
        const { data } = normalizeEquipmentListResponse(res);
        const found = (data as MaintenanceReminder[]).find((row) => row.uuid === handleRouteUuid);
        if (!found) {
          messageApi.error(t(`${P}.uuidNotFound`));
          leaveMaintenanceReminderHandlePage();
          return;
        }
        if (found.is_handled) {
          messageApi.warning(t(`${P}.markHandledSuccess`));
          leaveMaintenanceReminderHandlePage();
          return;
        }
        setHandleContext(found);
        handleFormRef.current?.resetFields();
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('common.loadFailed')));
        leaveMaintenanceReminderHandlePage();
      } finally {
        setHandleFormLoading(false);
      }
    })();
  }, [handleRouteUuid, isHandlePage, leaveMaintenanceReminderHandlePage, messageApi, t]);

  /**
   * 提交标记为已处理
   */
  const handleMarkAsHandledSubmit = async (values: Record<string, unknown>) => {
    if (!handleRouteUuid) {
      messageApi.error(t(`${P}.uuidNotFound`));
      return;
    }
    setHandleFormSubmitting(true);
    try {
      const drawerUuid = handleRouteUuid;
      const updated = (await maintenanceReminderApi.markAsHandled({
        reminder_uuid: handleRouteUuid,
        remark: values.remark as string | undefined,
        attachments: normalizeDocumentAttachments(values.attachments),
      })) as MaintenanceReminder;

      messageApi.success(t(`${P}.markHandledSuccess`));
      actionRef.current?.reload();
      fetchUnreadCount();
      if (detailVisible && updated?.uuid === drawerUuid) {
        setDetail(updated);
        setReminderTrackingRefreshKey((k) => k + 1);
      }
      leaveMaintenanceReminderHandlePage();
    } catch (error: unknown) {
      messageApi.error(
        getApiErrorMessage(error, t(`${P}.markHandledFailed`, { message: t('common.unknownError') })),
      );
    } finally {
      setHandleFormSubmitting(false);
    }
  };

  /**
   * 批量标记为已读
   */
  const handleBatchMarkAsRead = async (selectedRows: MaintenanceReminder[]) => {
    try {
      const uuids = selectedRows.map((row) => row.uuid).filter(Boolean) as string[];
      if (uuids.length === 0) {
        messageApi.warning(t(`${P}.selectReminders`));
        return;
      }

      await maintenanceReminderApi.markAsRead({
        reminder_uuids: uuids,
      });

      messageApi.success(t(`${P}.batchMarkReadSuccess`, { count: uuids.length }));
      setSelectedRowKeys([]);
      setSelectedRows([]);
      actionRef.current?.reload();
      fetchUnreadCount();
    } catch (error: any) {
      messageApi.error(t(`${P}.batchMarkReadFailed`, { message: error.message || t('common.unknownError') }));
    }
  };

  /**
   * 处理查看详情
   */
  const handleViewDetail = useCallback(
    (record: MaintenanceReminder) => {
      if (!record.uuid) return;
      setReminderTrackingRefreshKey((k) => k + 1);
      void openDetail(async () => record as MaintenanceReminder);
    },
    [openDetail],
  );

  /**
   * 手动检查维护计划
   */
  const handleCheckMaintenancePlans = async () => {
    try {
      const result = await maintenanceReminderApi.checkMaintenancePlans({
        advance_days: 7,
      });

      messageApi.success(t(`${P}.checkSuccess`, { count: result.reminder_count || 0 }));
      actionRef.current?.reload();
      fetchUnreadCount();
    } catch (error: any) {
      messageApi.error(t(`${P}.checkFailed`, { message: error.message || t('common.unknownError') }));
    }
  };

  const detailBaseColumns: ProDescriptionsItemProps<MaintenanceReminder>[] = useMemo(
    () => {
      const getReminderTypeTag = (type: string) => {
        if (type === 'overdue') {
          return <Tag color="red">{t(`${P}.reminderType.overdue`)}</Tag>;
        }
        if (type === 'due_soon') {
          return <Tag color="orange">{t(`${P}.reminderType.dueSoon`)}</Tag>;
        }
        return <Tag>{type}</Tag>;
      };

      const renderDaysUntilDue = (days: number) => {
        if (days < 0) {
          return <Tag color="red">{t(`${P}.daysOverdue`, { days: Math.abs(days) })}</Tag>;
        }
        if (days === 0) {
          return <Tag color="orange">{t(`${P}.dueToday`)}</Tag>;
        }
        return <Tag color="blue">{t(`${P}.daysRemaining`, { days })}</Tag>;
      };

      return [
        {
          title: t(`${P}.col.equipmentCode`),
          dataIndex: 'equipment_code',
          render: (_, r) => (
            <Typography.Text copyable={{ text: String(r.equipment_code ?? '') }}>{r.equipment_code ?? '-'}</Typography.Text>
          ),
        },
        { title: t(`${P}.col.equipmentName`), dataIndex: 'equipment_name' },
        {
          title: t(`${P}.col.reminderType`),
          dataIndex: 'reminder_type',
          render: (_, r) => getReminderTypeTag(r.reminder_type || ''),
        },
        {
          title: t(`${P}.col.plannedMaintenanceDate`),
          dataIndex: 'planned_maintenance_date',
          render: (_, r) =>
            r.planned_maintenance_date ? formatDateTime(r.planned_maintenance_date, 'YYYY-MM-DD HH:mm') : '-',
        },
        {
          title: t(`${P}.col.daysUntilDue`),
          dataIndex: 'days_until_due',
          render: (_, r) => renderDaysUntilDue(r.days_until_due ?? 0),
        },
        { title: t(`${P}.col.reminderMessage`), dataIndex: 'reminder_message' },
        {
          title: t(`${P}.col.reminderDate`),
          dataIndex: 'reminder_date',
          valueType: 'dateTime',
        },
      ];
    },
    [t],
  );

  /**
   * 表格列定义
   */
  const columns: ProColumns<MaintenanceReminder>[] = useMemo(
    () => {
      const getReminderTypeTag = (type: string) => {
        if (type === 'overdue') {
          return <Tag color="red">{t(`${P}.reminderType.overdue`)}</Tag>;
        }
        if (type === 'due_soon') {
          return <Tag color="orange">{t(`${P}.reminderType.dueSoon`)}</Tag>;
        }
        return <Tag>{type}</Tag>;
      };

      const renderDaysUntilDue = (days: number) => {
        if (days < 0) {
          return <Tag color="red">{t(`${P}.daysOverdue`, { days: Math.abs(days) })}</Tag>;
        }
        if (days === 0) {
          return <Tag color="orange">{t(`${P}.dueToday`)}</Tag>;
        }
        return <Tag color="blue">{t(`${P}.daysRemaining`, { days })}</Tag>;
      };

      return [
        {
          title: t(`${P}.col.reminderDate`),
          dataIndex: 'reminder_date_range',
          valueType: 'dateRange',
          hideInTable: true,
          formItemProps: formDateRangeFormItemProps,
          search: { order: 10 } as ProColumns['search'],
        },
        {
          title: t(`${P}.col.reminderType`),
          dataIndex: 'reminder_type',
          valueType: 'select',
          valueEnum: {
            due_soon: { text: t(`${P}.reminderType.dueSoon`) },
            overdue: { text: t(`${P}.reminderType.overdue`) },
          },
          hideInTable: true,
          search: { order: 20 } as ProColumns['search'],
        },
        {
          title: t(`${P}.col.equipmentCode`),
          dataIndex: 'equipment_code',
          hideInTable: true,
          search: { order: 30 } as ProColumns['search'],
        },
        {
          title: t(`${P}.col.equipmentName`),
          dataIndex: 'equipment_name',
          minWidth: 200,
          uniTablePrimaryFlex: true,
          uniTableRemainderFlex: true,
          resizable: false,
          ellipsis: false,
          fixed: 'left',
          hideInSearch: true,
          render: (_, r) => (
            <UniTableStackedPrimaryCell
              primary={String(r.equipment_name ?? '') || '-'}
              secondary={String(r.equipment_code ?? '') || '-'}
            />
          ),
        },
        {
          title: t(`${P}.col.reminderType`),
          dataIndex: 'reminder_type',
          width: 120,
          minWidth: 120,
          uniTableKeepWidth: true,
          resizable: false,
          sorter: true,
          hideInSearch: true,
          render: (_, record) => getReminderTypeTag(record.reminder_type || ''),
        },
        {
          title: t(`${P}.col.plannedMaintenanceDate`),
          dataIndex: 'planned_maintenance_date',
          width: 132,
          minWidth: 132,
          uniTableKeepWidth: true,
          resizable: false,
          sorter: true,
          hideInSearch: true,
          render: (_, record) =>
            record.planned_maintenance_date
              ? formatDateTime(record.planned_maintenance_date, 'YYYY-MM-DD HH:mm')
              : '-',
        },
        {
          title: t(`${P}.col.daysUntilDue`),
          dataIndex: 'days_until_due',
          width: 100,
          minWidth: 100,
          uniTableKeepWidth: true,
          resizable: false,
          sorter: true,
          hideInSearch: true,
          render: (_, record) => renderDaysUntilDue(record.days_until_due || 0),
        },
        {
          title: t(`${P}.col.reminderMessage`),
          dataIndex: 'reminder_message',
          width: 200,
          minWidth: 200,
          uniTableKeepWidth: true,
          resizable: false,
          ellipsis: true,
          sorter: true,
          hideInSearch: true,
          render: (_, r) =>
            r.reminder_message != null && r.reminder_message !== ''
              ? String(r.reminder_message)
              : '-',
        },
        {
          title: t(`${P}.col.reminderDate`),
          dataIndex: 'reminder_date',
          width: 132,
          minWidth: 132,
          uniTableKeepWidth: true,
          resizable: false,
          sorter: true,
          hideInSearch: true,
          render: (_, record) =>
            record.reminder_date ? formatDateTime(record.reminder_date, 'YYYY-MM-DD HH:mm:ss') : '-',
        },
        {
          title: t('common.actions'),
          key: 'option',
          fixed: 'right',
          render: (_, record) => (
            <Space>
              <Button key="view" {...rowActionKind('read')}
                onClick={() => handleViewDetail(record)}
              >
                {t('common.view')}
              </Button>
              {!record.is_read && (
                <Button key="approve" {...rowActionKind('audit')}
                  onClick={() => handleMarkAsRead(record)}
                >
                  {t(`${P}.action.markRead`)}
                </Button>
              )}
              {!record.is_handled && (
                <Button key="approve" {...rowActionKind('audit')}
                  onClick={() => handleMarkAsHandled(record)}
                >
                  {t(`${P}.action.markHandled`)}
                </Button>
              )}
              <Button key="execute" {...rowActionKind('update')}
                onClick={() => handleGoExecute(record)}
              >
                {t(`${P}.action.goExecute`)}
              </Button>
            </Space>
          ),
        },
      ];
    },
    [t],
  );

  interface EquipmentCalibrationReminder {
    equipment_uuid?: string;
    equipment_code?: string;
    equipment_name?: string;
    due_date?: string;
    days_until_due?: number;
    due_type?: string;
  }

  const calibrationColumns: ProColumns<EquipmentCalibrationReminder>[] = useMemo(
    () => [
      {
        title: t(`${P}.calibration.colEquipmentName`),
        dataIndex: 'equipment_name',
        minWidth: 200,
        uniTablePrimaryFlex: true,
        uniTableRemainderFlex: true,
        resizable: false,
        ellipsis: false,
        hideInSearch: true,
        render: (_, r) => (
          <UniTableStackedPrimaryCell
            primary={String(r.equipment_name ?? '') || '-'}
            secondary={String(r.equipment_code ?? '') || '-'}
          />
        ),
      },
      {
        title: t(`${P}.calibration.colDueDate`),
        dataIndex: 'due_date',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => (r.due_date ? formatDateTime(r.due_date, 'YYYY-MM-DD') : '-'),
      },
      {
        title: t(`${P}.calibration.colDaysUntilDue`),
        dataIndex: 'days_until_due',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => {
          const v = r.days_until_due ?? 0;
          if (v < 0) return <Tag color="red">{t(`${P}.calibration.overdueDays`, { count: Math.abs(v) })}</Tag>;
          return <span>{t(`${P}.calibration.daysRemaining`, { count: v })}</span>;
        },
      },
      {
        title: t(`${P}.calibration.colReminderStatus`),
        dataIndex: 'due_type',
        valueType: 'select',
        valueEnum: {
          due_soon: { text: t(`${P}.calibration.statusDueSoon`), status: 'Warning' },
          overdue: { text: t(`${P}.calibration.statusOverdue`), status: 'Error' },
        },
      },
    ],
    [t],
  );

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    detailBaseColumns,
    detail,
    'maintenance_reminder',
  );

  const maintenanceReminderHandlePageTitle = handleContext?.equipment_name
    ? `${t(`${P}.handleModal`)} ${handleContext.equipment_code ?? ''} ${handleContext.equipment_name}`.trim()
    : t(`${P}.handleModal`);

  const maintenanceReminderHandlePageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveMaintenanceReminderHandlePage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {maintenanceReminderHandlePageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveMaintenanceReminderHandlePage}
        onSaveDraft={() => void handleFormRef.current?.submit?.()}
        onPrimarySubmit={() => void handleFormRef.current?.submit?.()}
        isCreatePage={false}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={handleFormSubmitting}
        primarySubmitLabel={t(`${P}.action.markHandled`)}
        canSubmitAfterSave
      />
    </>
  );

  if (isHandlePage) {
    return (
      <DocumentFormPageLayout header={maintenanceReminderHandlePageHeader}>
        <Spin spinning={handleFormLoading || handleFormSubmitting}>
          <div className="form-modal-content-inner">
            <ProForm
              formRef={handleFormRef}
              grid={false}
              layout="vertical"
              submitter={false}
              onFinish={handleMarkAsHandledSubmit}
              onFinishFailed={({ errorFields }) => {
                const first = errorFields?.[0];
                const errText = first?.errors?.filter(Boolean)[0];
                messageApi.error(
                  errText || t('components.layoutTemplates.formModal.checkFormHint'),
                );
              }}
              scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
            >
              <DocumentAttachmentsField category="maintenance_reminder_attachments" />
              <ProFormTextArea
                name="remark"
                label={t(`${P}.form.handleRemark`)}
                placeholder={t(`${P}.form.handleRemarkPlaceholder`)}
              />
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <MultiTabListPageTemplate
        activeTabKey={activeTabKey}
        onTabChange={setActiveTabKey}
        preserveMounted
        tabs={[
          {
            key: 'maintenance',
            label: t(`${P}.tabMaintenance`),
            children: (
              <UniTable<MaintenanceReminder>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.maintenanceReminders)}
        columnPersistenceId="apps.kuaizhizao.pages.equipment-management.maintenance-reminders-width-v3"
        actionRef={actionRef}
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        request={async (params, sort, _filter, searchFormValues) => {
          const listParams = resolveReminderListParams(searchFormValues, sort);
          const response = await maintenanceReminderApi.list({
            skip: (params.current! - 1) * params.pageSize!,
            limit: params.pageSize,
            ...listParams,
          });

          if (response.unread_count !== undefined) {
            setUnreadCount(response.unread_count);
          }

          const { data, total } = normalizeEquipmentListResponse(response);
          return {
            data: data as MaintenanceReminder[],
            success: true,
            total,
          };
        }}
        columns={alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK)}
        rowKey="uuid"
        pagination={{
          defaultPageSize: 20,
          showSizeChanger: true,
          showQuickJumper: true,
        }}
        rowSelection={{
          selectedRowKeys,
          onChange: (keys, rows) => {
            setSelectedRowKeys(keys);
            setSelectedRows(rows as MaintenanceReminder[]);
          },
        }}
        toolBarRender={() => [
          <Button key="manual-check" icon={<ReloadOutlined />} onClick={handleCheckMaintenancePlans}>
            {t(`${P}.manualCheck`)}
          </Button>,
          <Button {...rowActionKind('update')}
            key="batch-read"
            disabled={selectedRows.length === 0}
            onClick={() => handleBatchMarkAsRead(selectedRows)}
          >
            {t(`${P}.batchMarkRead`, { count: selectedRows.length })}
          </Button>,
        ]}
              />
            ),
          },
          {
            key: 'calibration',
            label: t(`${P}.tabCalibration`),
            children: (
              <UniTable<EquipmentCalibrationReminder>
                columnPersistenceId="apps.kuaizhizao.pages.equipment-management.maintenance-reminders.calibration-width-v4"
                actionRef={calibrationActionRef}
                showAdvancedSearch
                skipFuzzyPinyinClientFilter
                rowKey={(record) =>
                  [record.equipment_uuid, record.due_date, record.due_type].filter(Boolean).join(':') ||
                  'calibration-reminder-unknown'
                }
                columns={calibrationColumns}
                request={async (params, _sort, _filter, searchFormValues) => {
                  const res = await equipmentApi.listCalibrationReminders({
                    skip: ((params.current || 1) - 1) * (params.pageSize || 20),
                    limit: params.pageSize || 20,
                    due_type: pickSearchString(searchFormValues, 'due_type'),
                    exclude_equipment_nature: MEASURING_INSTRUMENT_NATURE,
                  });
                  return { data: res.items || [], success: true, total: res.total || 0 };
                }}
              />
            ),
          },
        ]}
      />

      {/* 详情抽屉 */}
      <DetailDrawerTemplate
        title={t(`${P}.detailTitle`)}
        open={detailVisible}
        loading={detailLoading}
        zIndex={reminderDetailDrawerZIndex}
        onClose={() => {
          closeDetail();
        }}
        size={DRAWER_CONFIG.HALF_WIDTH}
        basic={
          detail ? (
            <Descriptions
              column={2}
              size="small"
              items={timeconfigBasicItems}
            />
          ) : undefined
        }
        basicTitle={t(`${P}.section.basicInfo`)}
        collaborationTitle={t(`${P}.section.lifecycle`)}
        collaborationLifecycle={
          detail ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {(() => {
                const lc = getMaintenanceReminderLifecycle(detail as Record<string, unknown>, t);
                const mainStages = lc.mainStages ?? [];
                if (mainStages.length === 0) return null;
                return (
                  <UniLifecycleStepper
                    steps={mainStages}
                    showLabels
                    status={lc.status}
                    nextStepSuggestions={lc.nextStepSuggestions}
                    hideNextStepSuggestions
                  />
                );
              })()}
              <Typography.Text type="secondary">
                {t(`${P}.readHandleStatus`, {
                  read: detail.is_read ? t('common.yes') : t('common.no'),
                  readAt: detail.read_at
                    ? `（${formatDateTime(detail.read_at, 'YYYY-MM-DD HH:mm:ss')}）`
                    : '',
                  handled: detail.is_handled ? t('common.yes') : t('common.no'),
                  handledAt: detail.handled_at
                    ? `（${formatDateTime(detail.handled_at, 'YYYY-MM-DD HH:mm:ss')}，${detail.handled_by_name || '-'}）`
                    : '',
                })}
              </Typography.Text>
            </div>
          ) : undefined
        }
        traceDocument={
          detail?.id != null
            ? {
                documentType: 'maintenance_reminder',
                documentId: detail.id,
                selfDocumentId: detail.id,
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
        timeline={
          reminderTracking.loading ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <Spin />
            </div>
          ) : reminderTracking.error ? (
            <Typography.Text type="danger">{reminderTracking.error}</Typography.Text>
          ) : reminderTracking.data ? (
            <DocumentTrackingTimelineBody data={reminderTracking.data} />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t(`${P}.empty.noOperationRecords`)} />
          )
        }
        timelineTitle={t(`${P}.section.operationHistory`)}
      />

    </>
  );
};

export default MaintenanceRemindersPage;
