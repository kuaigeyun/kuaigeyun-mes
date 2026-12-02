/**
 * 业务配置 - 定时任务（内置预设 + 可编辑 cron/启用）
 */

import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { App, Button, Input, InputNumber, Popconfirm, Select, Space, Switch, Typography } from 'antd';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { ReloadOutlined } from '@ant-design/icons';
import { UniTable } from '../uni-table';
import { FormModalTemplate, MODAL_CONFIG } from '../layout-templates';
import { StatusTag } from '../../constants/statusBadges';
import { formatDateTimeBySiteSetting } from '../../utils/format';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../apps/kuaizhizao/pages/sales-management/shared/documentFieldAlignment';
import { rowActionKind } from '../uni-action';
import { pickListSearchKeyword } from '../../utils/tableQueryKey';
import {
  getScheduledTaskList,
  getScheduledTaskByUuid,
  syncScheduledTaskPresets,
  updateScheduledTask,
  deleteScheduledTask,
  startScheduledTask,
  stopScheduledTask,
  type ScheduledTask,
} from '../../services/scheduledTask';
import { getApiErrorMessage } from '../../utils/errorHandler';
import { buildDetailDrawerEditExtra } from '../../apps/kuaizhizao/pages/equipment-management/shared/equipmentMasterDataDetail';
import { SystemMasterDetailDrawer } from '../../pages/system/shared/systemMasterDetailDrawer';
import { renderSystemActiveTag } from '../../pages/system/utils/systemListPresentation';

const { Paragraph, Text } = Typography;

function formatScheduledTaskSchedule(
  record: ScheduledTask,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const cfg = record.trigger_config || {};
  if (record.trigger_type === 'interval') {
    const sec = cfg.seconds;
    return t('pages.system.configCenter.scheduledTasks.intervalSeconds', {
      seconds: sec ?? '-',
    });
  }
  return String(cfg.cron || '-');
}

function resolveScheduledTaskModuleLabel(
  record: ScheduledTask,
  t: (key: string) => string,
): string {
  const key = record.preset_module ? MODULE_LABEL_KEYS[record.preset_module] : undefined;
  return key ? t(key) : record.preset_module || '-';
}

const MODULE_LABEL_KEYS: Record<string, string> = {
  common: 'pages.system.configCenter.category.common',
  sales: 'app.kuaizhizao.menu.sales-management',
  planning: 'app.kuaizhizao.menu.plan-management',
  procurement: 'app.kuaizhizao.menu.purchase-management',
  production: 'app.kuaizhizao.menu.production-execution',
  quality: 'app.kuaizhizao.menu.quality-management',
  equipment: 'app.kuaizhizao.menu.equipment-management',
  warehouse: 'app.kuaizhizao.menu.warehouse-management',
  finance: 'app.kuaizhizao.menu.finance-management',
};

export type ScheduledTasksPanelProps = {
  showPageHeader?: boolean;
};

export const ScheduledTasksPanel: React.FC<ScheduledTasksPanelProps> = ({
  showPageHeader = true,
}) => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const [loading, setLoading] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editRecord, setEditRecord] = useState<ScheduledTask | null>(null);
  const [triggerType, setTriggerType] = useState<'cron' | 'interval'>('cron');
  const [triggerCron, setTriggerCron] = useState('0 8 * * *');
  const [triggerIntervalSeconds, setTriggerIntervalSeconds] = useState(1800);
  const [formInitialValues, setFormInitialValues] = useState<Record<string, unknown>>({});
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [detailData, setDetailData] = useState<ScheduledTask | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRetryUuidRef = useRef<string | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const syncPresets = useCallback(async () => {
    setLoading(true);
    try {
      await syncScheduledTaskPresets();
      actionRef.current?.reload();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : t('pages.system.configCenter.scheduledTasks.syncFailed');
      messageApi.error(msg);
    } finally {
      setLoading(false);
    }
  }, [messageApi, t]);

  useEffect(() => {
    void syncPresets();
  }, [syncPresets]);

  const openEdit = useCallback((record: ScheduledTask) => {
    setEditRecord(record);
    setTriggerType(record.trigger_type === 'interval' ? 'interval' : 'cron');
    const tc = record.trigger_config || {};
    setTriggerCron(String(tc.cron || '0 8 * * *'));
    setTriggerIntervalSeconds(typeof tc.seconds === 'number' ? tc.seconds : 1800);
    setFormInitialValues({
      name: record.name,
      description: record.description,
      is_active: record.is_active,
    });
    setEditOpen(true);
  }, []);

  const loadDetail = useCallback(
    async (uuid: string) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const detail = await getScheduledTaskByUuid(uuid);
        setDetailData(detail);
      } catch (error: unknown) {
        setDetailData(null);
        setDetailError(
          getApiErrorMessage(error, t('field.scheduledTask.fetchDetailFailed')),
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [t],
  );

  const handleView = useCallback(
    (record: ScheduledTask) => {
      detailRetryUuidRef.current = record.uuid;
      setDrawerVisible(true);
      setDetailData(null);
      setDetailError(null);
      void loadDetail(record.uuid);
    },
    [loadDetail],
  );

  const handleSave = async (values: Record<string, unknown>) => {
    if (!editRecord) return;
    const trigger_config =
      triggerType === 'interval'
        ? { seconds: triggerIntervalSeconds }
        : { cron: triggerCron.trim() };
    try {
      await updateScheduledTask(editRecord.uuid, {
        name: String(values.name || editRecord.name),
        description: values.description ? String(values.description) : undefined,
        trigger_type: triggerType,
        trigger_config,
        is_active: Boolean(values.is_active),
      });
      messageApi.success(t('common.saveSuccess'));
      setEditOpen(false);
      actionRef.current?.reload();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : t('common.saveFailed');
      messageApi.error(msg);
    }
  };

  const handleDelete = useCallback(
    async (record: ScheduledTask) => {
      try {
        await deleteScheduledTask(record.uuid);
        messageApi.success(t('common.deleteSuccess'));
        if (detailData?.uuid === record.uuid) {
          setDrawerVisible(false);
          setDetailData(null);
        }
        actionRef.current?.reload();
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('common.deleteFailed')));
      }
    },
    [detailData?.uuid, messageApi, t],
  );

  const handleBatchDelete = useCallback(
    async (keys: React.Key[]) => {
      let successCount = 0;
      let failCount = 0;
      const errors: string[] = [];
      for (const key of keys) {
        try {
          await deleteScheduledTask(String(key));
          successCount += 1;
        } catch (error: unknown) {
          failCount += 1;
          errors.push(getApiErrorMessage(error, t('common.deleteFailed')));
        }
      }
      if (successCount > 0) {
        messageApi.success(t('common.deleteSuccess'));
      }
      if (failCount > 0) {
        messageApi.error(
          errors.length > 0 ? `${t('common.deleteFailed')}：${errors.join('；')}` : t('common.deleteFailed'),
        );
      }
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    },
    [messageApi, t],
  );

  const toggleActive = async (record: ScheduledTask, active: boolean) => {
    try {
      if (active) {
        await startScheduledTask(record.uuid);
      } else {
        await stopScheduledTask(record.uuid);
      }
      actionRef.current?.reload();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : t('common.operationFailed');
      messageApi.error(msg);
    }
  };

  const columns: ProColumns<ScheduledTask>[] = useMemo(
    () =>
      alignProColumns(
        [
          {
            title: t('pages.system.configCenter.scheduledTasks.colName'),
            dataIndex: 'name',
            key: 'name',
            minWidth: 160,
            uniTableRemainderFlex: true,
            resizable: false,
            ellipsis: true,
          },
          {
            title: t('pages.system.configCenter.scheduledTasks.colModule'),
            dataIndex: 'preset_module',
            key: 'preset_module',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
            render: (_, record) => resolveScheduledTaskModuleLabel(record, t),
          },
          {
            title: t('pages.system.configCenter.scheduledTasks.colSchedule'),
            dataIndex: 'trigger_config',
            key: 'trigger_config',
            width: 148,
            minWidth: 148,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
            render: (_, record) => formatScheduledTaskSchedule(record, t),
          },
          {
            title: t('pages.system.configCenter.scheduledTasks.colEnabled'),
            dataIndex: 'is_active',
            key: 'is_active',
            width: 76,
            minWidth: 76,
            uniTableKeepWidth: true,
            resizable: false,
            align: 'center',
            hideInSearch: true,
            render: (_, record) => (
              <Switch
                size="small"
                checked={record.is_active}
                onChange={(checked) => void toggleActive(record, checked)}
              />
            ),
          },
          {
            title: t('pages.system.configCenter.scheduledTasks.colLastRun'),
            dataIndex: 'last_run_at',
            key: 'last_run_at',
            width: 180,
            minWidth: 180,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, record) =>
              record.last_run_at ? formatDateTimeBySiteSetting(record.last_run_at) : '-',
          },
          {
            title: t('pages.system.configCenter.scheduledTasks.colLastStatus'),
            dataIndex: 'last_run_status',
            key: 'lifecycle',
            fixed: 'right',
            hideInSearch: true,
            render: (_, record) => {
              if (!record.last_run_status) return '-';
              return (
                <StatusTag
                  value={record.last_run_status === 'success' ? 'completed' : 'rejected'}
                  text={
                    record.last_run_status === 'success'
                      ? t('pages.system.configCenter.scheduledTasks.statusSuccess')
                      : t('pages.system.configCenter.scheduledTasks.statusFailed')
                  }
                />
              );
            },
          },
          {
            title: t('common.actions'),
            key: 'action',
            fixed: 'right',
            hideInSearch: true,
            render: (_, record) => [
              <Button
                key="view"
                type="link"
                size="small"
                {...rowActionKind('read')}
                onClick={() => handleView(record)}
              />,
              <Button
                key="edit"
                type="link"
                size="small"
                {...rowActionKind('update')}
                onClick={() => openEdit(record)}
              />,
              <Popconfirm
                key="delete"
                title={t('field.scheduledTask.deleteConfirm')}
                onConfirm={() => void handleDelete(record)}
                okText={t('common.confirm')}
                cancelText={t('common.cancel')}
              >
                <Button type="link" size="small" {...rowActionKind('delete')} />
              </Popconfirm>,
            ],
          },
        ],
        GLOBAL_DOC_LIST_FIELD_RANK,
      ),
    [t, toggleActive, handleView, openEdit, handleDelete],
  );

  const detailColumns = useMemo(
    () => [
      {
        title: t('pages.system.configCenter.scheduledTasks.colName'),
        dataIndex: 'name',
      },
      {
        title: t('field.scheduledTask.code'),
        dataIndex: 'code',
      },
      {
        title: t('pages.system.configCenter.scheduledTasks.colModule'),
        dataIndex: 'preset_module',
        render: (_: ReactNode, record: ScheduledTask) => resolveScheduledTaskModuleLabel(record, t),
      },
      {
        title: t('pages.system.configCenter.scheduledTasks.colDescription'),
        dataIndex: 'description',
        render: (_: ReactNode, record: ScheduledTask) => record.description?.trim() || '-',
      },
      {
        title: t('pages.system.configCenter.scheduledTasks.triggerType'),
        dataIndex: 'trigger_type',
        render: (_: ReactNode, record: ScheduledTask) => {
          if (record.trigger_type === 'interval') {
            return t('pages.system.configCenter.scheduledTasks.triggerInterval');
          }
          return t('pages.system.configCenter.scheduledTasks.triggerCron');
        },
      },
      {
        title: t('pages.system.configCenter.scheduledTasks.colSchedule'),
        dataIndex: 'trigger_config',
        render: (_: ReactNode, record: ScheduledTask) => formatScheduledTaskSchedule(record, t),
      },
      {
        title: t('pages.system.configCenter.scheduledTasks.colEnabled'),
        dataIndex: 'is_active',
        render: (_: ReactNode, record: ScheduledTask) =>
          renderSystemActiveTag(t, record.is_active, 'common.enabled', 'common.disabled'),
      },
      {
        title: t('pages.system.configCenter.scheduledTasks.colLastRun'),
        dataIndex: 'last_run_at',
        render: (_: ReactNode, record: ScheduledTask) =>
          record.last_run_at ? formatDateTimeBySiteSetting(record.last_run_at) : '-',
      },
      {
        title: t('pages.system.configCenter.scheduledTasks.colLastStatus'),
        dataIndex: 'last_run_status',
        render: (_: ReactNode, record: ScheduledTask) => {
          if (!record.last_run_status) return '-';
          return (
            <StatusTag
              value={record.last_run_status === 'success' ? 'completed' : 'rejected'}
              text={
                record.last_run_status === 'success'
                  ? t('pages.system.configCenter.scheduledTasks.statusSuccess')
                  : t('pages.system.configCenter.scheduledTasks.statusFailed')
              }
            />
          );
        },
      },
      {
        title: t('field.scheduledTask.lastError'),
        dataIndex: 'last_error',
        render: (_: ReactNode, record: ScheduledTask) => record.last_error?.trim() || '-',
      },
      {
        title: t('field.scheduledTask.inngestFunctionId'),
        dataIndex: 'inngest_function_id',
        render: (_: ReactNode, record: ScheduledTask) => record.inngest_function_id?.trim() || '-',
      },
    ],
    [t],
  );

  return (
    <div
      className={showPageHeader ? undefined : 'config-center-tab-layout-single-pane'}
      style={
        showPageHeader
          ? undefined
          : {
              display: 'flex',
              flexDirection: 'column',
              flex: 1,
              minHeight: 0,
              height: '100%',
              minWidth: 0,
            }
      }
    >
      {showPageHeader ? (
        <div style={{ marginBottom: 16 }}>
          <Typography.Title level={5} style={{ marginBottom: 8 }}>
            {t('pages.system.configCenter.scheduledTasks.title')}
          </Typography.Title>
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>
            {t('pages.system.configCenter.scheduledTasks.description')}
          </Paragraph>
        </div>
      ) : null}

      <UniTable<ScheduledTask>
        actionRef={actionRef}
        rowKey="uuid"
        permissionResource="system:config-center"
        columnPersistenceId="pages.system.configCenter.scheduled-tasks.list-v3"
        columns={columns}
        fillViewportBody={!showPageHeader}
        loading={loading}
        showFuzzySearch
        showAdvancedSearch={false}
        fuzzySearchPlaceholder={t('pages.system.configCenter.scheduledTasks.searchPlaceholder')}
        pagination={{ pageSize: 20 }}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        showDeleteButton
        onDelete={handleBatchDelete}
        deleteButtonText={t('common.delete')}
        deleteConfirmTitle={t('field.scheduledTask.batchDeleteConfirmTitle')}
        deleteConfirmDescription={(count) =>
          t('field.scheduledTask.batchDeleteConfirmDescription', { count })
        }
        request={async (_params, _sort, _filter, searchFormValues) => {
          const items = await getScheduledTaskList({ limit: 200 });
          const presetItems = items.filter((row) => row.is_preset);
          const keyword = (pickListSearchKeyword(searchFormValues) ?? '').trim().toLowerCase();
          const filtered = keyword
            ? presetItems.filter((row) => {
                const moduleKey = row.preset_module
                  ? MODULE_LABEL_KEYS[row.preset_module]
                  : undefined;
                const moduleLabel = moduleKey ? t(moduleKey) : '';
                return [row.name, row.description, row.code, row.preset_module, moduleLabel].some(
                  (v) => String(v ?? '').toLowerCase().includes(keyword),
                );
              })
            : presetItems;
          return { data: filtered, success: true, total: filtered.length };
        }}
        toolBarRender={() => [
          <Button
            key="sync"
            icon={<ReloadOutlined />}
            onClick={() => void syncPresets()}
            loading={loading}
          >
            {t('pages.system.configCenter.scheduledTasks.syncPresets')}
          </Button>,
        ]}
      />

      <SystemMasterDetailDrawer
        title={t('field.scheduledTask.detailTitle')}
        open={drawerVisible}
        onClose={() => {
          setDrawerVisible(false);
          setDetailData(null);
          setDetailError(null);
        }}
        loading={detailLoading}
        error={detailError}
        onRetry={() => {
          const uuid = detailRetryUuidRef.current;
          if (uuid) void loadDetail(uuid);
        }}
        extra={buildDetailDrawerEditExtra(t, Boolean(detailData), () => {
          if (detailData) {
            setDrawerVisible(false);
            openEdit(detailData);
          }
        })}
        detail={detailData}
        detailColumns={detailColumns}
      />

      <FormModalTemplate
        title={t('pages.system.configCenter.scheduledTasks.editTitle')}
        open={editOpen}
        onOpenChange={setEditOpen}
        initialValues={formInitialValues}
        onFinish={handleSave}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        modalProps={{ destroyOnHidden: true }}
      >
        <ProFormText
          name="name"
          label={t('pages.system.configCenter.scheduledTasks.colName')}
          rules={[{ required: true }]}
        />
        <ProFormTextArea
          name="description"
          label={t('pages.system.configCenter.scheduledTasks.colDescription')}
          fieldProps={{ rows: 2 }}
        />
        <ProFormSelect
          label={t('pages.system.configCenter.scheduledTasks.triggerType')}
          fieldProps={{
            value: triggerType,
            onChange: (v) => setTriggerType(v as 'cron' | 'interval'),
            options: [
              { label: t('pages.system.configCenter.scheduledTasks.triggerCron'), value: 'cron' },
              {
                label: t('pages.system.configCenter.scheduledTasks.triggerInterval'),
                value: 'interval',
              },
            ],
          }}
        />
        {triggerType === 'cron' ? (
          <div style={{ marginBottom: 24 }}>
            <Text>{t('pages.system.configCenter.scheduledTasks.cronExpression')}</Text>
            <Input
              value={triggerCron}
              onChange={(e) => setTriggerCron(e.target.value)}
              placeholder="*/30 * * * *"
              style={{ marginTop: 8 }}
            />
            <Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
              {t('pages.system.configCenter.scheduledTasks.cronHint')}
            </Paragraph>
          </div>
        ) : (
          <div style={{ marginBottom: 24 }}>
            <Text>{t('pages.system.configCenter.scheduledTasks.intervalSecondsLabel')}</Text>
            <InputNumber
              min={60}
              step={60}
              value={triggerIntervalSeconds}
              onChange={(v) => setTriggerIntervalSeconds(Number(v) || 60)}
              style={{ width: '100%', marginTop: 8 }}
            />
          </div>
        )}
        <ProFormSwitch
          name="is_active"
          label={t('pages.system.configCenter.scheduledTasks.colEnabled')}
        />
        {editRecord?.code ? (
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>
            {t('pages.system.configCenter.scheduledTasks.presetCodeHint', {
              code: editRecord.code,
            })}
          </Paragraph>
        ) : null}
      </FormModalTemplate>
    </div>
  );
};
