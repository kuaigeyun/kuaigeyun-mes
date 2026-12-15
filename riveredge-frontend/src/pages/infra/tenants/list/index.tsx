/**
 * 超级管理员组织列表页面
 * 
 * 用于超级管理员查看和管理所有组织。
 * 支持组织注册审核、启用/禁用等功能。
 */

import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { rowActionKind, rowActionLabelKeep, rowActionToneDestructive } from '../../../../components/uni-action';
import { useTranslation } from 'react-i18next';
import { ActionType, ProColumns, ProFormText, ProFormDigit, ProFormDateTimePicker, ProFormInstance, ProFormSwitch } from '@ant-design/pro-components';
import type { ProDescriptionsItemProps } from '@ant-design/pro-components';
import SafeProFormSelect from '../../../../components/safe-pro-form-select';
import { App, Popconfirm, Button, Modal, List, Typography, Divider, Spin, Alert, Tooltip } from 'antd';
import { SyncOutlined, StarFilled } from '@ant-design/icons';
import { UniTable } from '../../../../components/uni-table';
import { ListPageTemplate, FormModalTemplate, FormModalGridBlock, MODAL_CONFIG } from '../../../../components/layout-templates';
import { getApiErrorMessage } from '../../../../utils/errorHandler';
import { SystemMasterDetailDrawer } from '../../../system/shared/systemMasterDetailDrawer';
import { MarkerTag, StatusTag } from '../../../../constants/statusBadges';
import { isReservedTenantDomain } from '../../../../utils/reservedTenantDomain';
import {
  getTenantList,
  getPackageList,
  getPackageConfigs,
  Tenant,
  SharedUserQuota,
  TenantStatus,
  TenantPlan,
  CreateTenantData,
  UpdateTenantData,
  PackageConfig,
  activateTenant,
  deactivateTenant,
  deleteTenantBySuperAdmin,
  getSharedUserQuota,
  syncTenantLimitsFromPlan,
  resolveTenantPlanMarkerColor,
  TENANT_PLAN_SORT_ORDER,
  resolveTenantPlanLabelKey,
} from '../../../../services/tenant';
import { getPlatformSettings, updatePlatformSettings } from '../../../../services/platformSettings';
import { pickSearchString } from '../../../../utils/tableQueryKey';
// 使用 apiRequest 统一处理 HTTP 请求

// @ts-ignore
import { apiRequest } from '../../../../services/api';
import { CODE_FONT_FAMILY } from '../../../../constants/fonts';
import { getAntdModal } from '../../../../utils/antdAppApis';
import { importInChunksViaPerItemCreate } from '../../../../utils/chunkedBulkImport';
import { buildListPageHelpViewConfig } from '../../../../components/page-help-wiki';
import { TenantApplicationCenterPermissionsDrawer } from '../components/TenantApplicationCenterPermissionsDrawer';
const statusTagMap: Record<TenantStatus, { color: string; textKey: string }> = {
  [TenantStatus.ACTIVE]: { color: 'success', textKey: 'pages.infra.tenant.statusActive' },
  [TenantStatus.INACTIVE]: { color: 'default', textKey: 'pages.infra.tenant.statusInactive' },
  [TenantStatus.EXPIRED]: { color: 'warning', textKey: 'pages.infra.tenant.statusExpired' },
  [TenantStatus.SUSPENDED]: { color: 'error', textKey: 'pages.infra.tenant.statusSuspended' },
};


/**
 * 超级管理员组织列表页面组件
 */
const SuperAdminTenantList: React.FC = () => {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<ProFormInstance>();
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [currentTenantId, setCurrentTenantId] = useState<number | null>(null);
  const [tenantDetail, setTenantDetail] = useState<Tenant | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRetryIdRef = useRef<number | null>(null);
  
  // Modal 相关状态
  const [modalVisible, setModalVisible] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [packageConfigs, setPackageConfigs] = useState<Record<string, PackageConfig>>({});
  const [selectedPlan, setSelectedPlan] = useState<string>('');
  const [createParentTenantId, setCreateParentTenantId] = useState<number | null>(null);
  const [sharedQuota, setSharedQuota] = useState<SharedUserQuota | null>(null);
  const [sharedQuotaLoading, setSharedQuotaLoading] = useState(false);
  const [syncLimitsLoading, setSyncLimitsLoading] = useState(false);
  const [editingIsSubtenant, setEditingIsSubtenant] = useState(false);
  const [defaultTenantId, setDefaultTenantId] = useState<number | null>(null);
  const [defaultTenantLoadingId, setDefaultTenantLoadingId] = useState<number | null>(null);
  const [appCenterPermTenant, setAppCenterPermTenant] = useState<Tenant | null>(null);
  const [appCenterPermOpen, setAppCenterPermOpen] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const tableRowsRef = useRef<Tenant[]>([]);

  const loadDefaultTenantId = useCallback(async () => {
    try {
      const settings = await getPlatformSettings();
      const id = settings.default_tenant_id;
      setDefaultTenantId(typeof id === 'number' && id > 0 ? id : null);
    } catch {
      setDefaultTenantId(null);
    }
  }, []);

  useEffect(() => {
    void loadDefaultTenantId();
  }, [loadDefaultTenantId]);

  const handleSetDefaultTenant = async (tenantId: number | null) => {
    const loadingKey = tenantId ?? defaultTenantId ?? 0;
    setDefaultTenantLoadingId(loadingKey);
    try {
      const updated = await updatePlatformSettings({ default_tenant_id: tenantId });
      const id = updated.default_tenant_id;
      setDefaultTenantId(typeof id === 'number' && id > 0 ? id : null);
      message.success(
        tenantId
          ? t('pages.infra.tenant.setDefaultSuccess')
          : t('pages.infra.tenant.clearDefaultSuccess'),
      );
      actionRef.current?.reload();
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : t('pages.infra.tenant.setDefaultFailed');
      message.error(errMsg);
    } finally {
      setDefaultTenantLoadingId(null);
    }
  };

  const packagePlanOptions = useMemo(
    () =>
      TENANT_PLAN_SORT_ORDER.map((plan) => {
        const labelKey = resolveTenantPlanLabelKey(plan);
        const builtinLabel = labelKey ? t(labelKey) : plan;
        const configName = packageConfigs[plan]?.name?.trim();
        return {
          // 类型用内置档位；若已建套餐名称与档位文案不同，附带名称便于辨认
          label:
            configName && configName !== builtinLabel
              ? `${builtinLabel}（${configName}）`
              : builtinLabel,
          value: plan,
        };
      }),
    [packageConfigs, t],
  );

  const packagePlanValueEnum = useMemo(() => {
    const valueEnum: Record<string, { text: string }> = {};
    packagePlanOptions.forEach((item) => {
      valueEnum[item.value] = { text: item.label };
    });
    return valueEnum;
  }, [packagePlanOptions]);

  const getPlanTagColor = (plan: string): string => resolveTenantPlanMarkerColor(plan);

  const getPlanName = (plan: string): string => {
    const planKey = String(plan || '').toLowerCase();
    return (
      packageConfigs[planKey]?.name ||
      packagePlanValueEnum[planKey]?.text ||
      planKey ||
      '-'
    );
  };

  const renderTenantSettings = (value: unknown) => {
    if (!value || (typeof value === 'object' && Object.keys(value as object).length === 0)) {
      return '-';
    }
    try {
      const jsonStr = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
      return (
        <pre
          style={{
            margin: 0,
            whiteSpace: 'pre-wrap',
            fontSize: '12px',
            fontFamily: CODE_FONT_FAMILY,
            backgroundColor: '#f5f5f5',
            padding: '8px',
            borderRadius: '4px',
            maxHeight: '240px',
            overflow: 'auto',
          }}
        >
          {jsonStr}
        </pre>
      );
    } catch {
      return <span style={{ color: '#ff4d4f' }}>{t('pages.infra.tenant.configError')}</span>;
    }
  };

  const tenantDetailDescColumns = useMemo<ProDescriptionsItemProps<Tenant>[]>(
    () => [
      { title: t('pages.infra.tenant.name'), dataIndex: 'name' },
      { title: t('pages.infra.tenant.domain'), dataIndex: 'domain' },
      {
        title: '组织类型',
        dataIndex: 'is_subtenant',
        render: (_, record) => (
          <MarkerTag color={record.is_subtenant ? 'purple' : 'processing'}>
            {record.is_subtenant ? '子组织' : '主组织'}
          </MarkerTag>
        ),
      },
      {
        title: '父组织ID',
        dataIndex: 'parent_tenant_id',
        render: (_, record) => record.parent_tenant_id ?? '-',
      },
      {
        title: t('common.status'),
        dataIndex: 'status',
        render: (_, record) => {
          const statusInfo = statusTagMap[record.status] ?? { color: 'default', textKey: '' };
          return (
            <StatusTag color={statusInfo.color}>
              {statusInfo.textKey ? t(statusInfo.textKey) : (record.status ?? '-')}
            </StatusTag>
          );
        },
      },
      {
        title: t('pages.infra.tenant.formSensitiveWordEnabled'),
        dataIndex: 'sensitive_word_enabled',
        render: (_, record) => (
          <MarkerTag color={record.sensitive_word_enabled ? 'success' : 'default'}>
            {record.sensitive_word_enabled
              ? t('pages.infra.tenant.sensitiveWordEnabledOn')
              : t('pages.infra.tenant.sensitiveWordEnabledOff')}
          </MarkerTag>
        ),
      },
      {
        title: t('pages.infra.tenant.plan'),
        dataIndex: 'plan',
        render: (_, record) => (
          <MarkerTag color={getPlanTagColor(String(record.plan))}>{getPlanName(String(record.plan))}</MarkerTag>
        ),
      },
      {
        title: t('pages.infra.tenant.maxUsers'),
        dataIndex: 'max_users',
        render: (_, record) => record.max_users ?? '-',
      },
      { title: t('pages.infra.tenant.maxStorage'), dataIndex: 'max_storage' },
      {
        title: t('pages.infra.tenant.expiresAt'),
        dataIndex: 'expires_at',
        valueType: 'dateTime',
      },
      {
        title: t('common.createdAt'),
        dataIndex: 'created_at',
        valueType: 'dateTime',
      },
      {
        title: t('common.updatedAt'),
        dataIndex: 'updated_at',
        valueType: 'dateTime',
      },
      {
        title: t('pages.infra.tenant.settings'),
        dataIndex: 'settings',
        render: (_, record) => renderTenantSettings(record.settings),
      },
    ],
    [packagePlanValueEnum, t],
  );

  const sharedQuotaPanel = useMemo(() => {
    if (sharedQuotaLoading) {
      return (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
          <Spin />
        </div>
      );
    }
    if (!sharedQuota) {
      return null;
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {sharedQuota.over_quota ? (
          <Alert type="warning" showIcon title={t('pages.infra.tenant.sharedQuotaOverQuotaHint')} />
        ) : null}
        <Typography.Text>
          主组织：{sharedQuota.root_tenant_name}（ID: {sharedQuota.root_tenant_id}）
        </Typography.Text>
        <Typography.Text type={sharedQuota.over_quota ? 'danger' : undefined}>
          配额：{sharedQuota.used_users}/{sharedQuota.max_users}
          {sharedQuota.over_quota
            ? `（超出 ${sharedQuota.used_users - sharedQuota.max_users}）`
            : `，剩余 ${sharedQuota.remaining_users}`}
        </Typography.Text>
        <Divider style={{ margin: '4px 0 8px' }} />
        {sharedQuota.tenants.map((item) => (
          <Typography.Text key={item.tenant_id}>
            {item.is_subtenant ? '子组织' : '主组织'} - {item.tenant_name}（ID: {item.tenant_id}）：{item.user_count}
          </Typography.Text>
        ))}
      </div>
    );
  }, [sharedQuota, sharedQuotaLoading, t]);

  const handleSyncLimitsFromPlan = async (tenantId: number) => {
    setSyncLimitsLoading(true);
    try {
      const result = await syncTenantLimitsFromPlan(tenantId);
      message.success(
        result.over_quota
          ? t('pages.infra.tenant.syncLimitsFromPlanOverQuotaSuccess')
          : t('pages.infra.tenant.syncLimitsFromPlanSuccess'),
      );
      if (modalVisible && isEdit && currentTenantId === tenantId) {
        formRef.current?.setFieldsValue({
          max_users: result.max_users,
          max_storage: result.max_storage,
        });
      }
      if (drawerVisible && currentTenantId === tenantId) {
        loadTenantDetail(tenantId);
        loadSharedQuota(tenantId);
      }
      actionRef.current?.reload();
    } catch (error: any) {
      message.error(error.message || t('pages.infra.tenant.syncLimitsFromPlanFailed'));
    } finally {
      setSyncLimitsLoading(false);
    }
  };

  const defaultPlan = useMemo<string>(() => packagePlanOptions[0]?.value || '', [packagePlanOptions]);
  
  /**
   * 审核通过组织注册
   * 
   * @param tenantId - 组织 ID
   */
  const approveTenant = async (tenantId: number) => {
    try {
      await apiRequest(`/infra/tenants/${tenantId}/approve`, {
        method: 'POST',
      });
      message.success(t('pages.infra.tenant.approveSuccess'));
      return true;
    } catch (error: any) {
      message.error(error.message || t('pages.infra.tenant.approveFailed'));
      return false;
    }
  };

  /**
   * 审核拒绝组织注册
   * 
   * @param tenantId - 组织 ID
   * @param reason - 拒绝原因
   */
  const rejectTenant = async (tenantId: number, reason?: string) => {
    try {
      await apiRequest(`/infra/tenants/${tenantId}/reject`, {
        method: 'POST',
        data: { reason },
      });
      message.success(t('pages.infra.tenant.rejectSuccess'));
      return true;
    } catch (error: any) {
      message.error(error.message || t('pages.infra.tenant.rejectFailed'));
      return false;
    }
  };

  // 表头字段映射（随语言变化，用于导入解析）
  const headerToFieldMap = useMemo(() => {
    const m: Record<string, string> = {
      'name': 'name', '*name': 'name',
      'domain': 'domain', '*domain': 'domain',
      'plan': 'plan', 'status': 'status',
      'max_users': 'max_users', 'max_storage': 'max_storage', 'expires_at': 'expires_at',
    };
    m[t('pages.infra.tenant.importHeaderName')] = 'name';
    m[t('pages.infra.tenant.name')] = 'name';
    m[t('common.name')] = 'name';
    m[t('pages.infra.tenant.importHeaderDomain')] = 'domain';
    m[t('pages.infra.tenant.domain')] = 'domain';
    m[t('pages.infra.tenant.importHeaderPlan')] = 'plan';
    m[t('pages.infra.tenant.plan')] = 'plan';
    m[t('pages.infra.tenant.planType')] = 'plan';
    m[t('common.status')] = 'status';
    m[t('common.status')] = 'status';
    m[t('pages.infra.tenant.importHeaderMaxUsers')] = 'max_users';
    m[t('pages.infra.tenant.maxUsers')] = 'max_users';
    m[t('pages.infra.tenant.maxUsersShort')] = 'max_users';
    m[t('pages.infra.tenant.importHeaderMaxStorage')] = 'max_storage';
    m[t('pages.infra.tenant.maxStorage')] = 'max_storage';
    m[t('pages.infra.tenant.maxStorageShort')] = 'max_storage';
    m[t('pages.infra.tenant.storageShort')] = 'max_storage';
    m[t('pages.infra.tenant.importHeaderExpiresAt')] = 'expires_at';
    m[t('pages.infra.tenant.expiresAt')] = 'expires_at';
    m[t('pages.infra.tenant.expiresAtShort')] = 'expires_at';
    return m;
  }, []);

  /**
   * 处理导入数据
   * 
   * 支持从 Excel 导入组织数据，批量创建组织
   * 数据格式：第一行为表头，后续行为数据
   * 表头字段：组织名称、域名、套餐类型、状态、最大用户数、存储空间(MB)、过期时间
   */
  const handleImport = async (data: any[][]) => {
    if (!data || data.length === 0) {
      message.warning(t('pages.infra.tenant.importEmpty'));
      return;
    }

    const headers = data[0] || [];
    const rows = data.slice(2);

    if (rows.length === 0) {
      message.warning(t('pages.infra.tenant.importNoRows'));
      return;
    }

    const headerMap = headerToFieldMap;

    // 找到表头索引
    const headerIndexMap: Record<string, number> = {};
    headers.forEach((header, index) => {
      const normalizedHeader = String(header || '').trim();
      if (headerMap[normalizedHeader]) {
        headerIndexMap[headerMap[normalizedHeader]] = index;
      }
    });

    // 验证必需字段
    const requiredFields = ['name', 'domain'];
    const missingFields = requiredFields.filter(field => headerIndexMap[field] === undefined);
    if (missingFields.length > 0) {
      const fieldLabels: Record<string, string> = { name: t('pages.infra.tenant.name'), domain: t('pages.infra.tenant.domain') };
      const missingLabels = missingFields.map(f => fieldLabels[f] || f).join('、');
      message.error(t('pages.infra.tenant.importMissingFields', { fields: missingLabels }));
      return;
    }

    // 过滤空行（所有单元格都为空的行）
    const nonEmptyRows = rows
      .map((row, index) => ({ row, originalIndex: index }))
      .filter(({ row }) => {
        // 检查行中是否有任何非空单元格
        return row.some(cell => {
          const value = cell !== null && cell !== undefined ? String(cell).trim() : '';
          return value !== '';
        });
      });

    if (nonEmptyRows.length === 0) {
      message.warning(t('pages.infra.tenant.importNoRowsAllEmpty'));
      return;
    }

    // 解析数据行
    const importData: Array<{ data: CreateTenantData; rowIndex: number; rawRow: any[] }> = [];
    const errors: Array<{ rowIndex: number; message: string }> = [];

    nonEmptyRows.forEach(({ row, originalIndex }) => {
      // Excel 行号：originalIndex 是从第3行开始的索引（0开始），所以实际行号是 originalIndex + 3
      // 例如：originalIndex=0 对应第3行，originalIndex=1 对应第4行
      const rowIndex = originalIndex + 3; // Excel 行号（从 3 开始，因为第 1 行是表头，第 2 行是示例数据）
      const rowData: any = {};

      // 提取字段值
      Object.keys(headerIndexMap).forEach(field => {
        const colIndex = headerIndexMap[field];
        if (colIndex !== undefined && row[colIndex] !== undefined && row[colIndex] !== null && row[colIndex] !== '') {
          rowData[field] = String(row[colIndex]).trim();
        }
      });

      if (!rowData.name || !rowData.domain) {
        errors.push({
          rowIndex,
          message: t('pages.infra.tenant.importRowMissing', { row: rowIndex }),
        });
        return;
      }

      const domainRegex = /^[a-zA-Z0-9_-]+$/;
      if (!domainRegex.test(rowData.domain)) {
        errors.push({
          rowIndex,
          message: t('pages.infra.tenant.importRowDomainInvalid', { row: rowIndex }),
        });
        return;
      }

      // 解析套餐类型（支持当前语言与英文）
      let plan: TenantPlan = (defaultPlan || '') as TenantPlan;
      if (rowData.plan) {
        const normalizedPlan = String(rowData.plan).trim();
        const normalizedPlanLower = normalizedPlan.toLowerCase();
        const matchedByKey = packagePlanOptions.find(
          (item) => item.value === normalizedPlan || item.value.toLowerCase() === normalizedPlanLower,
        );
        if (matchedByKey) {
          plan = matchedByKey.value;
        } else {
          const matchedByName = packagePlanOptions.find(
            (item) => item.label.trim().toLowerCase() === normalizedPlanLower,
          );
          if (matchedByName) {
            plan = matchedByName.value;
          }
        }
      }

      // 解析状态（支持当前语言与英文）
      let status: TenantStatus = TenantStatus.INACTIVE;
      if (rowData.status) {
        const statusMap: Record<string, TenantStatus> = {
          'active': TenantStatus.ACTIVE,
          [t('pages.infra.tenant.statusActive')]: TenantStatus.ACTIVE,
          'inactive': TenantStatus.INACTIVE,
          [t('pages.infra.tenant.statusInactive')]: TenantStatus.INACTIVE,
          'expired': TenantStatus.EXPIRED,
          [t('pages.infra.tenant.statusExpired')]: TenantStatus.EXPIRED,
          'suspended': TenantStatus.SUSPENDED,
          [t('pages.infra.tenant.statusSuspended')]: TenantStatus.SUSPENDED,
        };
        const normalizedStatus = String(rowData.status).trim();
        const normalizedStatusLower = normalizedStatus.toLowerCase();
        if (statusMap[normalizedStatus]) {
          status = statusMap[normalizedStatus];
        } else if (statusMap[normalizedStatusLower]) {
          status = statusMap[normalizedStatusLower];
        }
      }

      // 解析数字字段
      const maxUsers = rowData.max_users ? parseInt(rowData.max_users, 10) : undefined;
      const maxStorage = rowData.max_storage ? parseInt(rowData.max_storage, 10) : undefined;

      // 解析过期时间
      let expiresAt: string | undefined = undefined;
      if (rowData.expires_at) {
        try {
          // 尝试解析日期字符串
          const date = new Date(rowData.expires_at);
          if (!isNaN(date.getTime())) {
            expiresAt = date.toISOString();
          }
        } catch (e) {
          // 日期解析失败，忽略
        }
      }

      // 构建创建数据
      const createData: CreateTenantData = {
        name: rowData.name,
        domain: rowData.domain,
        plan,
        status,
        max_users: maxUsers,
        max_storage: maxStorage,
        expires_at: expiresAt,
      };

      importData.push({
        data: createData,
        rowIndex,
        rawRow: row,
      });
    });

    if (errors.length > 0) {
      getAntdModal().error({
        title: t('pages.infra.tenant.importValidationFailed'),
        width: 600,
        content: (
          <div>
            <p>{t('pages.infra.tenant.importValidationHint')}</p>
            <List
              size="small"
              dataSource={errors}
              renderItem={(item) => (
                <List.Item>
                  <Typography.Text type="danger">{item.message}</Typography.Text>
                </List.Item>
              )}
            />
          </div>
        ),
      });
      return;
    }

    const result = await importInChunksViaPerItemCreate({
      items: importData,
      createOne: async (item) => {
        return apiRequest<Tenant>('/infra/tenants', {
          method: 'POST',
          data: item.data,
        });
      },
      title: t('pages.infra.tenant.importing'),
      chunkSize: 100,
      concurrency: 4,
      rowNumberForIndex: (_i, item) => item.rowIndex,
      showResultModal: false,
    });

    if (result.failureCount > 0) {
      getAntdModal().warning({
        title: t('pages.infra.tenant.importPartialTitle'),
        width: 700,
        content: (
          <div>
            <p>
              <strong>
                {t('pages.infra.tenant.importResult', {
                  success: result.successCount,
                  fail: result.failureCount,
                })}
              </strong>
            </p>
            <p style={{ marginTop: 16 }}>{t('pages.infra.tenant.importFailedRecords')}</p>
            <List
              size="small"
              dataSource={result.errors}
              renderItem={(item) => (
                <List.Item>
                  <Typography.Text type="danger">
                    {t('pages.infra.tenant.importRowFail', {
                      row: item.row,
                      message: item.error,
                    })}
                  </Typography.Text>
                </List.Item>
              )}
            />
          </div>
        ),
        onOk: () => actionRef.current?.reload(),
      });
    } else {
      Modal.success({
        title: t('pages.infra.tenant.importSuccessTitle'),
        content: t('pages.infra.tenant.importSuccessContent', { count: result.successCount }),
        onOk: () => actionRef.current?.reload(),
      });
    }
  };

  /**
   * 加载组织详情
   */
  const loadTenantDetail = async (tenantId: number) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const data = await apiRequest<Tenant>(`/infra/tenants/${tenantId}`, {
        method: 'GET',
      });
      setTenantDetail(data);
    } catch (error) {
      setTenantDetail(null);
      setDetailError(getApiErrorMessage(error, t('pages.infra.tenant.loadDetailFailed')));
    } finally {
      setDetailLoading(false);
    }
  };

  const loadSharedQuota = async (tenantId: number) => {
    setSharedQuotaLoading(true);
    try {
      const quota = await getSharedUserQuota(tenantId);
      setSharedQuota(quota);
    } catch (error: any) {
      setSharedQuota(null);
      message.error(error.message || t('common.operationFailed'));
    } finally {
      setSharedQuotaLoading(false);
    }
  };

  const handleOpenDetail = (tenantId: number) => {
    detailRetryIdRef.current = tenantId;
    setCurrentTenantId(tenantId);
    setDrawerVisible(true);
    setTenantDetail(null);
    setSharedQuota(null);
    setDetailError(null);
    void loadTenantDetail(tenantId);
    void loadSharedQuota(tenantId);
  };

  /**
   * 关闭详情 Drawer
   */
  const handleCloseDetail = () => {
    setDrawerVisible(false);
    setCurrentTenantId(null);
    setTenantDetail(null);
    setSharedQuota(null);
    setDetailError(null);
  };

  /**
   * 处理导出数据
   */
  const handleExport = (
    type: 'selected' | 'currentPage' | 'all',
    selectedRowKeys?: React.Key[],
    currentPageData?: Tenant[]
  ) => {
    let exportInfo = '';
    switch (type) {
      case 'selected':
        exportInfo = t('pages.infra.tenant.exportSelected', { count: selectedRowKeys?.length || 0 });
        break;
      case 'currentPage':
        exportInfo = t('pages.infra.tenant.exportCurrentPage', { count: currentPageData?.length || 0 });
        break;
      case 'all':
        exportInfo = t('pages.infra.tenant.exportAll');
        break;
    }
    message.info(t('pages.infra.tenant.exportDeveloping', { info: exportInfo }));
    // TODO: 实现导出功能
    // 根据 type 调用不同的导出逻辑
    // - selected: 导出 selectedRowKeys 对应的数据
    // - currentPage: 导出 currentPageData
    // - all: 调用 API 获取全部数据并导出
  };

  /**
   * 加载套餐配置
   */
  useEffect(() => {
    getPackageList({
      page: 1,
      pageSize: 100,
      sort: 'created_at',
      order: 'asc',
    })
      .then((resp) => {
        const formattedConfigs: Record<string, PackageConfig> = {};
        (resp.items || []).forEach((item) => {
          formattedConfigs[String(item.plan).toLowerCase()] = {
            name: item.name,
            max_users: item.max_users,
            max_storage_mb: item.max_storage_mb,
            max_branch_organizations: item.max_branch_organizations ?? null,
            allow_pro_apps: item.allow_pro_apps || false,
            allowed_app_codes: item.allowed_app_codes || [],
            description: item.description || '',
          };
        });
        setPackageConfigs(formattedConfigs);
      })
      .catch((error: any) => {
        console.warn('⚠️ 加载套餐列表失败，回退套餐配置接口:', error);
        getPackageConfigs()
          .then((configs) => {
            const formattedConfigs: Record<string, PackageConfig> = {};
            Object.keys(configs).forEach((planKey) => {
              const config = configs[planKey];
              formattedConfigs[String(planKey).toLowerCase()] = {
                name: config.name,
                max_users: config.max_users,
                max_storage_mb: config.max_storage_mb,
                max_branch_organizations: config.max_branch_organizations ?? null,
                allow_pro_apps: config.allow_pro_apps || false,
                allowed_app_codes: config.allowed_app_codes || [],
                description: config.description || '',
              };
            });
            setPackageConfigs(formattedConfigs);
          })
          .catch((fallbackError: any) => {
            console.warn('⚠️ 回退套餐配置接口也失败:', fallbackError);
          });
      });
  }, []);

  /**
   * 处理套餐选择变化
   * 根据选择的套餐自动设置 max_users 和 max_storage
   */
  const handlePlanChange = async (plan: TenantPlan) => {
    setSelectedPlan(plan);
    try {
      const planKey = String(plan).toLowerCase();
      if (packageConfigs[planKey]) {
        formRef.current?.setFieldsValue({
          max_users: packageConfigs[planKey].max_users,
          max_storage: packageConfigs[planKey].max_storage_mb,
        });
      }
    } catch (error: any) {
      console.warn('⚠️ 获取套餐配置失败:', error);
    }
  };

  /**
   * 打开新建 Modal
   */
  const handleCreate = () => {
    if (!defaultPlan) {
      message.error('暂无可用套餐，请先在套餐管理中创建并激活套餐');
      return;
    }
    setIsEdit(false);
    setCurrentTenantId(null);
    setCreateParentTenantId(null);
    setSelectedPlan(defaultPlan);
    setModalVisible(true);
    // 重置表单
    setTimeout(() => {
      formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          status: TenantStatus.INACTIVE,
          plan: defaultPlan,
          sensitive_word_enabled: false,
          show_pro_badge: true,
        });
    }, 0);
  };

  const handleCreateSubtenant = (parentTenantId: number) => {
    if (!defaultPlan) {
      message.error('暂无可用套餐，请先在套餐管理中创建并激活套餐');
      return;
    }
    setIsEdit(false);
    setCurrentTenantId(null);
    setCreateParentTenantId(parentTenantId);
    setSelectedPlan(defaultPlan);
    setModalVisible(true);
    setTimeout(() => {
      formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          status: TenantStatus.ACTIVE,
          plan: defaultPlan,
          sensitive_word_enabled: false,
          show_pro_badge: true,
        });
    }, 0);
  };

  /**
   * 打开编辑 Modal
   */
  const openEditModal = async (tenantId: number) => {
    setIsEdit(true);
    setCurrentTenantId(tenantId);
    setModalVisible(true);
    setFormLoading(true);

    try {
      const data = await apiRequest<Tenant>(`/infra/tenants/${tenantId}`, {
        method: 'GET',
      });
      setSelectedPlan(data.plan);
      setEditingIsSubtenant(Boolean(data.is_subtenant));
      setTimeout(() => {
        formRef.current?.setFieldsValue({
          name: data.name,
          domain: data.domain,
          status: data.status,
          plan: data.plan,
          max_users: data.max_users,
          max_storage: data.max_storage,
          expires_at: data.expires_at,
          sensitive_word_enabled: Boolean(data.sensitive_word_enabled),
          show_pro_badge: data.show_pro_badge !== false,
        });
      }, 0);
    } catch (error: any) {
      message.error(error.message || t('pages.infra.tenant.loadDetailFailed'));
      setModalVisible(false);
    } finally {
      setFormLoading(false);
    }
  };

  /**
   * 删除单行组织（仅停用/未激活且无业务单据）
   */
  const handleDeleteRow = async (tenantId: number) => {
    try {
      await deleteTenantBySuperAdmin(tenantId);
      message.success(t('common.deleteSuccess'));
      actionRef.current?.reload();
    } catch (error: any) {
      message.error(error?.message || error?.detail || t('common.operationFailed'));
    }
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    if (keys.length === 0) return;
    const keySet = new Set(keys.map((k) => Number(k)));
    const deletable = tableRowsRef.current.filter(
      (row) => keySet.has(row.id) && row.status === TenantStatus.SUSPENDED,
    );
    if (deletable.length === 0) {
      message.warning(t('pages.infra.tenant.batchDeleteEmpty'));
      return;
    }
    try {
      await Promise.all(deletable.map((row) => deleteTenantBySuperAdmin(row.id)));
      message.success(t('pages.infra.tenant.deleteSuccessContent', { count: deletable.length }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      message.error(error?.message || error?.detail || t('pages.infra.tenant.deleteOpFailed', {
        message: error?.message || t('common.operationFailed'),
      }));
      actionRef.current?.reload();
    }
  };

  /**
   * 关闭 Modal
   */
  const handleCloseModal = () => {
    setModalVisible(false);
    setIsEdit(false);
    setCurrentTenantId(null);
    setCreateParentTenantId(null);
    setFormLoading(false);
    setEditingIsSubtenant(false);
    formRef.current?.resetFields();
  };

  /**
   * 处理表单提交
   */
  const handleSubmit = async (values: any) => {
    try {
      setFormLoading(true);
      
      if (isEdit && currentTenantId) {
        // 更新组织
        const updateData: UpdateTenantData = {
          name: values.name,
          domain: values.domain,
          status: values.status,
          plan: values.plan,
          settings: values.settings || {},
          max_users: values.max_users,
          max_storage: values.max_storage,
          expires_at: values.expires_at,
          sensitive_word_enabled: Boolean(values.sensitive_word_enabled),
          show_pro_badge: values.show_pro_badge !== false,
        };
        // 使用平台超级管理员接口更新组织
        await apiRequest<Tenant>(`/infra/tenants/${currentTenantId}`, {
          method: 'PUT',
          data: updateData,
        });
        message.success(t('common.updateSuccess'));
      } else {
        const adminAccount = values.admin_account;
        const createData: CreateTenantData = {
          name: values.name,
          domain: values.domain,
          status: values.status || TenantStatus.ACTIVE,
          plan: (values.plan || defaultPlan) as TenantPlan,
          settings: values.settings || {},
          parent_tenant_id: createParentTenantId || undefined,
          max_users: values.max_users,
          max_storage: values.max_storage,
          expires_at: values.expires_at,
          sensitive_word_enabled: Boolean(values.sensitive_word_enabled),
          show_pro_badge: values.show_pro_badge !== false,
          admin_account: {
            username: adminAccount.username,
            password: adminAccount.password,
            full_name: adminAccount.full_name || undefined,
            phone: adminAccount.phone || undefined,
          },
        };
        await apiRequest<Tenant>('/infra/tenants', {
          method: 'POST',
          data: createData,
        });
        message.success(t('common.createSuccess'));
      }

      handleCloseModal();
      actionRef.current?.reload();
      if (drawerVisible && currentTenantId) {
        loadTenantDetail(currentTenantId);
        loadSharedQuota(currentTenantId);
      }
    } catch (error: any) {
      message.error(error.message || t('common.operationFailed'));
    } finally {
      setFormLoading(false);
    }
  };

  /**
   * 表格列定义
   */
  const columns: ProColumns<Tenant>[] = [
    {
      title: t('pages.infra.admin.id'),
      dataIndex: 'id',
      key: 'id',
      width: 80,
      minWidth: 80,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
    },
    {
      title: t('pages.infra.tenant.name'),
      dataIndex: 'name',
      key: 'name',
      minWidth: 220,
      uniTableRemainderFlex: true,
      uniTablePrimaryFlex: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      responsive: ['md'],
      onCell: () => ({ className: 'uni-table-tree-name-cell uni-table-tree-name-ellipsis' }),
      onHeaderCell: () => ({ className: 'uni-table-tree-name-cell' }),
      render: (_, record) => (
        <span
          title={record.name}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            minWidth: 0,
            overflow: 'hidden',
          }}
        >
          <span
            style={{
              minWidth: 0,
              flex: '1 1 auto',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontWeight: 500,
              lineHeight: '22px',
            }}
          >
            {record.name}
          </span>
          {defaultTenantId === record.id && (
            <Tooltip title={t('pages.infra.tenant.defaultLoginTag')}>
              <MarkerTag
                color="gold"
                icon={<StarFilled />}
                style={{ marginInlineEnd: 0, flexShrink: 0, cursor: 'default' }}
              />
            </Tooltip>
          )}
        </span>
      ),
    },
    {
      title: t('pages.infra.tenant.domain'),
      dataIndex: 'domain',
      key: 'domain',
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      responsive: ['md'],
    },
    {
      title: '组织类型',
      dataIndex: 'is_subtenant',
      key: 'is_subtenant',
      hideInSearch: true,
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      render: (_, record) => (
        <MarkerTag color={record.is_subtenant ? 'purple' : 'processing'}>
          {record.is_subtenant ? '子组织' : '主组织'}
        </MarkerTag>
      ),
    },
    {
      title: t('pages.infra.tenant.plan'),
      dataIndex: 'plan',
      key: 'plan',
      width: 112,
      minWidth: 112,
      uniTableKeepWidth: true,
      resizable: false,
      valueType: 'select',
      sorter: true,
      valueEnum: packagePlanValueEnum,
      render: (_, record) => (
        <MarkerTag color={getPlanTagColor(String(record.plan))}>{getPlanName(String(record.plan))}</MarkerTag>
      ),
    },
    {
      title: t('pages.infra.tenant.maxUsers'),
      dataIndex: 'max_users',
      key: 'max_users',
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
      responsive: ['lg'],
      render: (_, record) => record.max_users ?? '-',
    },
    {
      title: t('pages.infra.tenant.userCount'),
      dataIndex: 'user_count',
      key: 'user_count',
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      responsive: ['lg'],
      render: (_, record) => record.user_count ?? 0,
    },
    {
      title: t('pages.infra.tenant.maxStorage'),
      dataIndex: 'max_storage',
      key: 'max_storage',
      width: 150,
      minWidth: 150,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      sorter: true,
      responsive: ['lg'],
    },
    {
      title: t('common.createdAt'),
      dataIndex: 'created_at',
      key: 'created_at',
      valueType: 'dateTime',
      hideInSearch: true,
      width: 180,
      minWidth: 180,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      responsive: ['xl'],
    },
    {
      title: t('pages.infra.tenant.lastLoginAt'),
      dataIndex: 'last_login_at',
      key: 'last_login_at',
      valueType: 'dateTime',
      hideInSearch: true,
      width: 180,
      minWidth: 180,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      responsive: ['xl'],
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      key: 'lifecycle',
      fixed: 'right',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      valueType: 'select',
      sorter: true,
      valueEnum: {
        [TenantStatus.ACTIVE]: { text: t('pages.infra.tenant.statusActive') },
        [TenantStatus.INACTIVE]: { text: t('pages.infra.tenant.statusInactive') },
        [TenantStatus.EXPIRED]: { text: t('pages.infra.tenant.statusExpired') },
        [TenantStatus.SUSPENDED]: { text: t('pages.infra.tenant.statusSuspended') },
      },
      render: (_, record) => {
        const statusInfo = statusTagMap[record.status] ?? { color: 'default', textKey: '' };
        return (
          <StatusTag color={statusInfo.color}>
            {statusInfo.textKey ? t(statusInfo.textKey) : (record.status ?? '-')}
          </StatusTag>
        );
      },
    },
    {
      title: t('common.actions'),
      key: 'action',
      fixed: 'right',
      hideInSearch: true,
      uniActionRenderOptions: { minPrimaryVisible: 2 },
      render: (_, record) => {
        const isInactive = record.status === TenantStatus.INACTIVE;
        const isActive = record.status === TenantStatus.ACTIVE;
        const isSuspended = record.status === TenantStatus.SUSPENDED;
        const isDefaultLogin = defaultTenantId === record.id;

        const actions: React.ReactNode[] = [
          <Button key="view" {...rowActionKind('read')} onClick={() => handleOpenDetail(record.id)} />,
          <Button key="edit" {...rowActionKind('update')} onClick={() => openEditModal(record.id)} />,
          <Button
            key="app-center-permissions"
            {...rowActionKind('update')}
            {...rowActionLabelKeep()}
            onClick={() => {
              setAppCenterPermTenant(record);
              setAppCenterPermOpen(true);
            }}
          >
            {t('pages.infra.tenantApplicationCenterPermissions.title')}
          </Button>,
        ];

        if (!record.is_subtenant) {
          actions.push(
            <Button
              key="create-subtenant"
              {...rowActionKind('create')}
              {...rowActionLabelKeep()}
              onClick={() => handleCreateSubtenant(record.id)}
            >
              新增子组织
            </Button>,
          );
        }

        if (isSuspended) {
          actions.push(
            <Popconfirm
              key="delete"
              title={t('pages.infra.tenant.deleteRowConfirmTitle')}
              description={t('pages.infra.tenant.deleteRowConfirmContent')}
              onConfirm={() => handleDeleteRow(record.id)}
            >
              <Button {...rowActionKind('delete')} />
            </Popconfirm>,
          );
        }

        if (isInactive) {
          actions.push(
            <Popconfirm
              key="approve"
              title={t('pages.infra.tenant.approveConfirm')}
              onConfirm={async () => {
                const success = await approveTenant(record.id);
                if (success) {
    actionRef.current?.reload();
                }
              }}
            >
              <Button {...rowActionKind('audit')} {...rowActionLabelKeep()}>
                {t('pages.infra.tenant.approve')}
              </Button>
            </Popconfirm>,
            <Popconfirm
              key="reject"
              title={t('pages.infra.tenant.rejectConfirm')}
              onConfirm={async () => {
                const success = await rejectTenant(record.id);
                if (success) {
    actionRef.current?.reload();
                }
              }}
            >
              <Button {...rowActionKind('reject')} />
            </Popconfirm>,
          );
        }

        if (isSuspended) {
          actions.push(
            <Popconfirm
              key="activate"
              title={t('pages.infra.tenant.activateConfirm')}
              onConfirm={async () => {
                const success = await activateTenant(record.id);
                if (success) {
    actionRef.current?.reload();
                }
              }}
            >
              <Button {...rowActionKind('execute')} {...rowActionLabelKeep()}>
                {t('common.enabled')}
              </Button>
            </Popconfirm>,
          );
        }

        if (isActive) {
          actions.push(
            <Popconfirm
              key="deactivate"
              title={t('pages.infra.tenant.deactivateConfirm')}
              onConfirm={async () => {
                const success = await deactivateTenant(record.id);
                if (success) {
    actionRef.current?.reload();
                }
              }}
            >
              <Button {...rowActionKind('close')} {...rowActionToneDestructive()} {...rowActionLabelKeep()}>
                {t('pages.infra.tenant.deactivate')}
              </Button>
            </Popconfirm>,
          );
        }

        if (isActive && !isDefaultLogin) {
          actions.push(
            <Popconfirm
              key="set-default"
              title={t('pages.infra.tenant.setDefaultConfirm')}
              onConfirm={() => handleSetDefaultTenant(record.id)}
            >
              <Button
                {...rowActionKind('update')}
                {...rowActionLabelKeep()}
                loading={defaultTenantLoadingId === record.id}
              >
                {t('pages.infra.tenant.setDefault')}
              </Button>
            </Popconfirm>,
          );
        }

        if (isDefaultLogin) {
          actions.push(
            <Popconfirm
              key="clear-default"
              title={t('pages.infra.tenant.clearDefaultConfirm')}
              onConfirm={() => handleSetDefaultTenant(null)}
            >
              <Button
                {...rowActionKind('update')}
                {...rowActionLabelKeep()}
                loading={defaultTenantLoadingId === record.id}
              >
                {t('pages.infra.tenant.clearDefault')}
              </Button>
            </Popconfirm>,
          );
        }

        return actions;
      },
    },
  ];

  return (
    <>
      <ListPageTemplate>
        <UniTable<Tenant>
      columnPersistenceId="pages.infra.tenants.list-lifecycle-v5"
      actionRef={actionRef}
      columns={columns}
      rowKey="id"
      showAdvancedSearch={true}
      showCreateButton={true}
      createButtonText={t('pages.infra.tenant.createButton')}
      onCreate={handleCreate}
      showDeleteButton
      onDelete={handleBatchDelete}
      deleteButtonText={t('common.batchDelete')}
      deleteConfirmTitle={t('pages.infra.tenant.batchDeleteTitle')}
      deleteConfirmDescription={(c) => t('pages.infra.tenant.batchDeleteDescription', { count: c })}
      enableRowSelection
      selectedRowKeys={selectedRowKeys}
      onRowSelectionChange={setSelectedRowKeys}
      onTableDataChange={(rows) => {
        const flatten = (list: Tenant[]): Tenant[] =>
          list.flatMap((row) => {
            const children = (row as Tenant & { children?: Tenant[] }).children;
            return children?.length ? [row, ...flatten(children)] : [row];
          });
        tableRowsRef.current = flatten(rows);
      }}
      showImportButton={true}
      onImport={handleImport}
      importHeaders={[t('pages.infra.tenant.importHeaderName'), t('pages.infra.tenant.importHeaderDomain'), t('pages.infra.tenant.importHeaderPlan'), t('common.status'), t('pages.infra.tenant.importHeaderMaxUsers'), t('pages.infra.tenant.importHeaderMaxStorage'), t('pages.infra.tenant.importHeaderExpiresAt')]}
      importExampleRow={[t('pages.infra.tenant.importExampleName'), 'example', packagePlanOptions[0]?.label || '-', t('pages.infra.tenant.statusInactive'), '10', '1024', '']}
      importFieldMap={headerToFieldMap}
      showExportButton={true}
      onExport={handleExport}
      viewTypes={['table', 'help']}
      helpViewConfig={buildListPageHelpViewConfig('system.tenants')}
      defaultViewType="table"
      request={async (params, sort, _filter, searchFormValues) => {
        // 处理排序参数
        let sortField: string | undefined;
        let sortOrder: 'asc' | 'desc' | undefined;
        
        if (sort && Object.keys(sort).length > 0) {
          // 获取第一个排序字段
          const firstSortKey = Object.keys(sort)[0];
          const firstSortValue = sort[firstSortKey];
          sortField = firstSortKey;
          sortOrder = firstSortValue === 'ascend' ? 'asc' : 'desc';
        }

        // 处理搜索参数
        const apiParams: any = {
          page: params.current || 1,
          page_size: params.pageSize || 10,
          sort: sortField,
          order: sortOrder,
        };
        
        // 状态和套餐筛选
        // ⭐ 修复：确保只有明确选择的状态才会被传递，避免意外过滤
        const status = pickSearchString(searchFormValues, 'status');
        if (status) {
          apiParams.status = status as TenantStatus;
        }
        const plan = pickSearchString(searchFormValues, 'plan');
        if (plan) {
          apiParams.plan = plan as TenantPlan;
        }
        const parentTenantIdRaw = pickSearchString(searchFormValues, 'parent_tenant_id');
        if (parentTenantIdRaw != null && Number.isFinite(Number(parentTenantIdRaw))) {
          apiParams.parent_tenant_id = Number(parentTenantIdRaw);
        }

        const name = pickSearchString(searchFormValues, 'name');
        const domain = pickSearchString(searchFormValues, 'domain');
        if (name) apiParams.name = name;
        if (domain) apiParams.domain = domain;

        try {
          const result = await getTenantList(
            apiParams,
            true  // 平台超级管理员接口
          );

          const flatRows = (result.items || []) as Tenant[];
          const nodeMap = new Map<number, Tenant & { children?: Tenant[] }>();
          flatRows.forEach((item) => {
            nodeMap.set(item.id, { ...item, children: [] });
          });
          const roots: (Tenant & { children?: Tenant[] })[] = [];
          flatRows.forEach((item) => {
            const current = nodeMap.get(item.id)!;
            const parentId = item.parent_tenant_id;
            if (parentId && nodeMap.has(parentId)) {
              const parent = nodeMap.get(parentId)!;
              if (!parent.children) parent.children = [];
              parent.children.push(current);
            } else {
              roots.push(current);
            }
          });
          const normalizeChildren = (rows: (Tenant & { children?: Tenant[] })[]) =>
            rows.map((row) => {
              const next = { ...row } as Tenant & { children?: Tenant[] };
              if (!next.children || next.children.length === 0) {
                delete next.children;
                return next;
              }
              next.children = normalizeChildren(next.children as (Tenant & { children?: Tenant[] })[]);
              return next;
            });
          const treeRows = normalizeChildren(roots);

          return {
            data: treeRows,
            success: true,
            total: result.total,
          };
        } catch (error: any) {
          // 如果获取数据失败，返回空列表而不是抛出错误
          // 避免错误导致页面跳转
          console.error('获取组织列表失败:', error);
          message.error(error?.message || t('pages.infra.tenant.listLoadFailed'));
          return {
            data: [],
            success: false,
            total: 0,
          };
        }
      }}
      expandable={{
        defaultExpandAllRows: true,
        // 树挂在组织名称上，与部门管理一致。antd 在有勾选列时会把该下标减 1。
        expandIconColumnIndex: columns.findIndex((column) => column.dataIndex === 'name') + 2,
      }}
        />
      </ListPageTemplate>
    
    {/* 组织详情 Drawer */}
    <SystemMasterDetailDrawer
      title={t('pages.infra.tenant.detailTitle')}
      open={drawerVisible}
      onClose={handleCloseDetail}
      basicColumn={1}
      loading={detailLoading}
      error={detailError}
      onRetry={() => {
        const id = detailRetryIdRef.current;
        if (id != null) {
          void loadTenantDetail(id);
          void loadSharedQuota(id);
        }
      }}
      extra={
        tenantDetail && !tenantDetail.is_subtenant ? (
          <Button
            icon={<SyncOutlined />}
            loading={syncLimitsLoading}
            onClick={() => handleSyncLimitsFromPlan(tenantDetail.id)}
          >
            {t('pages.infra.tenant.syncLimitsFromPlan')}
          </Button>
        ) : null
      }
      detail={tenantDetail}
      detailColumns={tenantDetailDescColumns}
      supplementaryTitle="共享用户池看板"
      supplementary={sharedQuotaLoading || sharedQuota != null ? sharedQuotaPanel : undefined}
    />

    {/* 新建/编辑组织 Modal */}
    <FormModalTemplate
      title={isEdit ? t('pages.infra.tenant.editTitle') : (createParentTenantId ? '新增子组织' : t('pages.infra.tenant.createTitle'))}
      open={modalVisible}
      onClose={handleCloseModal}
      onFinish={handleSubmit}
      isEdit={isEdit}
      loading={formLoading}
      width={MODAL_CONFIG.STANDARD_WIDTH}
      formRef={formRef}
      grid
      extraFooter={
        isEdit && currentTenantId && !editingIsSubtenant ? (
          <Button
            icon={<SyncOutlined />}
            loading={syncLimitsLoading}
            onClick={() => handleSyncLimitsFromPlan(currentTenantId)}
          >
            {t('pages.infra.tenant.syncLimitsFromPlan')}
          </Button>
        ) : undefined
      }
      initialValues={{
        status: TenantStatus.ACTIVE,
        plan: defaultPlan || undefined,
        sensitive_word_enabled: false,
        show_pro_badge: true,
      }}
    >
        {!isEdit && createParentTenantId && (
          <ProFormText
            name="parent_tenant_id_hint"
            label="父组织ID"
            colProps={{ span: 24 }}
            disabled
            initialValue={String(createParentTenantId)}
          />
        )}
        <FormModalGridBlock>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>
            {t('pages.infra.tenant.basicInfoTitle')}
          </div>
        </FormModalGridBlock>
        <ProFormText
          name="name"
          label={t('pages.infra.tenant.name')}
          placeholder={t('pages.infra.tenant.namePlaceholder')}
          colProps={{ span: 8 }}
          rules={[
            { required: true, message: t('pages.infra.tenant.nameRequired') },
            { min: 1, max: 100, message: t('pages.infra.tenant.nameLength') },
          ]}
        />
        <ProFormText
          name="domain"
          label={t('pages.infra.tenant.formDomainLabel')}
          placeholder={t('pages.infra.tenant.formDomainPlaceholder')}
          colProps={{ span: 8 }}
          rules={[
            { required: true, message: t('pages.infra.tenant.formDomainRequired') },
            { min: 1, max: 100, message: t('pages.infra.tenant.domainLength') },
            { pattern: /^[a-z0-9-]+$/, message: t('pages.infra.tenant.formDomainPattern') },
            {
              validator: async (_, value) => {
                const domain = String(value || '').trim().toLowerCase();
                if (!domain) return;
                if (isReservedTenantDomain(domain)) {
                  throw new Error(t('pages.system.siteSettings.tenantDomainReserved', { keyword: domain }));
                }
              },
            },
          ]}
        />
        <SafeProFormSelect
          name="status"
          label={t('pages.infra.tenant.formStatusLabel')}
          placeholder={t('pages.infra.tenant.formStatusPlaceholder')}
          colProps={{ span: 8 }}
          options={[
            { label: t('pages.infra.tenant.statusActive'), value: TenantStatus.ACTIVE },
            { label: t('pages.infra.tenant.statusInactive'), value: TenantStatus.INACTIVE },
            { label: t('pages.infra.tenant.statusExpired'), value: TenantStatus.EXPIRED },
            { label: t('pages.infra.tenant.statusSuspended'), value: TenantStatus.SUSPENDED },
          ]}
        />
        <ProFormSwitch
          name="sensitive_word_enabled"
          label={t('pages.infra.tenant.formSensitiveWordEnabled')}
          extra={t('pages.infra.tenant.formSensitiveWordEnabledExtra')}
          colProps={{ span: 8 }}
        />
        <ProFormSwitch
          name="show_pro_badge"
          label={t('pages.infra.tenant.formShowProBadge')}
          extra={t('pages.infra.tenant.formShowProBadgeExtra')}
          colProps={{ span: 8 }}
        />
        <SafeProFormSelect
          name="plan"
          label={t('pages.infra.tenant.formPlanLabel')}
          placeholder={t('pages.infra.tenant.formPlanPlaceholder')}
          colProps={{ span: 24 }}
          options={packagePlanOptions}
          fieldProps={{
            onChange: (value: TenantPlan) => {
              handlePlanChange(value);
            },
          }}
          extra={
            selectedPlan && packageConfigs[selectedPlan]
              ? t('pages.infra.tenant.planDescriptionExtra', {
                  description: packageConfigs[selectedPlan].description,
                  maxUsers: packageConfigs[selectedPlan].max_users,
                  maxStorage: packageConfigs[selectedPlan].max_storage_mb,
                })
              : undefined
          }
        />
        <ProFormDigit
          name="max_users"
          label={t('pages.infra.tenant.maxUsers')}
          placeholder={t('pages.infra.tenant.formMaxUsersPlaceholder')}
          colProps={{ span: 8 }}
          min={1}
          rules={[{ required: true, message: t('pages.infra.tenant.formMaxUsersRequired') }]}
        />
        <ProFormDigit
          name="max_storage"
          label={t('pages.infra.tenant.formMaxStorageLabel')}
          placeholder={t('pages.infra.tenant.formMaxStoragePlaceholder')}
          colProps={{ span: 8 }}
          min={0}
          rules={[{ required: true, message: t('pages.infra.tenant.formMaxStorageRequired') }]}
        />
        <ProFormDateTimePicker
          name="expires_at"
          label={t('pages.infra.tenant.formExpiresAtLabel')}
          placeholder={t('pages.infra.tenant.formExpiresAtPlaceholder')}
          colProps={{ span: 8 }}
          fieldProps={{ style: { width: '100%' } }}
        />
        {!isEdit && (
          <>
            <FormModalGridBlock>
              <div style={{ fontWeight: 600, marginBottom: 8, marginTop: 8 }}>
                {t('pages.infra.tenant.adminAccountTitle')}
              </div>
            </FormModalGridBlock>
            <ProFormText
              name={['admin_account', 'username']}
              label={t('pages.infra.tenant.adminUsername')}
              placeholder={t('field.user.usernamePlaceholder')}
              colProps={{ span: 8 }}
              rules={[
                { required: true, message: t('field.user.usernameRequired') },
                { min: 3, message: t('field.user.usernameMin') },
                { max: 50, message: t('field.user.usernameMax') },
                { pattern: /^[a-zA-Z0-9_-]+$/, message: t('field.user.usernamePattern') },
              ]}
            />
            <ProFormText
              name={['admin_account', 'full_name']}
              label={t('pages.infra.tenant.adminFullName')}
              placeholder={t('field.user.fullNamePlaceholder')}
              colProps={{ span: 8 }}
            />
            <ProFormText
              name={['admin_account', 'phone']}
              label={t('pages.infra.tenant.adminPhoneOptional')}
              placeholder={t('field.user.phonePlaceholder')}
              colProps={{ span: 8 }}
              rules={[
                {
                  validator: (_, value) => {
                    if (!value) return Promise.resolve();
                    if (!/^1[3-9]\d{9}$/.test(String(value).trim())) {
                      return Promise.reject(new Error(t('field.user.phonePattern')));
                    }
                    return Promise.resolve();
                  },
                },
              ]}
            />
            <ProFormText.Password
              name={['admin_account', 'password']}
              label={t('field.user.password')}
              placeholder={t('field.user.passwordPlaceholder')}
              colProps={{ span: 12 }}
              rules={[
                { required: true, message: t('field.user.passwordRequiredPlaceholder') },
                { min: 8, message: t('field.user.passwordMin') },
                { max: 128, message: t('field.user.passwordMax') },
              ]}
            />
            <ProFormText.Password
              name={['admin_account', 'password_confirm']}
              label={t('field.user.confirmPassword')}
              placeholder={t('field.user.confirmPasswordPlaceholder')}
              colProps={{ span: 12 }}
              dependencies={[['admin_account', 'password']]}
              rules={[
                { required: true, message: t('field.user.confirmPasswordRequired') },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue(['admin_account', 'password']) === value) {
                      return Promise.resolve();
                    }
                    return Promise.reject(new Error(t('field.user.passwordMismatch')));
                  },
                }),
              ]}
            />
          </>
        )}
    </FormModalTemplate>

    <TenantApplicationCenterPermissionsDrawer
      tenant={appCenterPermTenant}
      open={appCenterPermOpen}
      onClose={() => {
        setAppCenterPermOpen(false);
        setAppCenterPermTenant(null);
      }}
    />
    </>
  );
};

export default SuperAdminTenantList;

