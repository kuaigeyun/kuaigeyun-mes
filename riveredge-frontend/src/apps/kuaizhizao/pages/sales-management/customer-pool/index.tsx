import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ActionType, ProColumns } from '@ant-design/pro-components';
import {
  App,
  Button,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Switch,
  Timeline,
  Typography,
} from 'antd';
import type { MenuProps } from 'antd';
import {
  UserAddOutlined,
  UserSwitchOutlined,
  RollbackOutlined,
  SyncOutlined,
  EditOutlined,
  TeamOutlined,
  HistoryOutlined,
  MoreOutlined,
  DeleteOutlined,
  FormOutlined,
} from '@ant-design/icons';
import { CollaboratorMarkerTags } from './collaboratorMarkerTags';
import { useCustomerPoolPermissions } from '../../../hooks/useCustomerPoolPermissions';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';

import { UniTable } from '../../../../../components/uni-table';
import { UniDetail } from '../../../../../components/uni-detail';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { ListPageTemplate } from '../../../../../components/layout-templates';
import { rowActionKind } from '../../../../../components/uni-action';
import { customerApi, getUserOptions } from '../../../../master-data/services/supply-chain';
import { CustomerFormModal } from '../../../../master-data/components/CustomerFormModal';
import { CustomerDetailDrawer } from '../../../../master-data/components/CustomerDetailDrawer';
import { CustomerFollowUpFormModal } from '../../../components/CustomerFollowUpFormModal';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import {
  customerPoolApi,
  type CustomerPoolItem,
  type CustomerPoolLogItem,
  type CustomerPoolRule,
} from '../../../services/customer-pool';
import {
  bulkDeleteSalesOrders,
  listSalesOrders,
} from '../../../services/sales-order';
import { batchProcess, downloadFile } from '../../../../../utils';
import { NEW_SHORTCUT_HINT } from '../../../../../utils/globalNewShortcut';
import { resolveDictionaryDisplayLabel } from '../../../../../utils/loadImportDictionaryValues';
import { useImportDictionaryOptions } from '../../../../../hooks/useImportDictionaryOptions';

const CUSTOMER_LEVEL_MARKER_COLOR: Record<string, string> = {
  STRATEGIC: 'purple',
  A: 'gold',
  B: 'processing',
  C: 'default',
};
import { formatDateTime } from '../../../../../utils/format';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { normalizeUserDisplayName } from '../../../../../utils/userDisplay';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../shared/documentFieldAlignment';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import {
  formatCustomerPoolDateTimeCell,
  resolveCustomerPoolListParams,
} from '../../../utils/customerPoolListCore';

const CUSTOMER_POOL_HOST_RESOURCE = 'kuaizhizao:customer-pool';
const MASTER_DATA_CUSTOMER_RESOURCE = 'master-data:supply-chain:customer';

const CustomerPoolPage: React.FC = () => {
  const { t } = useTranslation();
  const poolDictOptions = useImportDictionaryOptions(['CUSTOMER_LEVEL']);
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const actionRef = useRef<ActionType>(null);
  const [scope, setScope] = useState<'pool' | 'mine' | 'all'>('mine');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const tableRowsRef = useRef<CustomerPoolItem[]>([]);
  const lastListParamsRef = useRef<Record<string, string | number | undefined>>({});
  const {
    canClaim,
    canAssign,
    canCollaborate,
    canRelease,
    canRecycle,
    canUpdateRules,
    currentUserId,
  } = useCustomerPoolPermissions();
  useEffect(() => {
    if (!canAssign && scope === 'all') setScope('mine');
  }, [canAssign, scope]);
  const {
    canCreate: canCreateCustomer,
    canUpdate: canUpdateCustomer,
    canDelete: canDeleteCustomer,
  } = useResourcePermissions(MASTER_DATA_CUSTOMER_RESOURCE);
  const { canDelete: canDeleteSalesOrder } =
    useResourcePermissions('kuaizhizao:sales-order');
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editUuid, setEditUuid] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailUuid, setDetailUuid] = useState<string | null>(null);
  const [followUpCustomerId, setFollowUpCustomerId] = useState<number | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignTargets, setAssignTargets] = useState<CustomerPoolItem[]>([]);
  const [assignUsers, setAssignUsers] = useState<Array<{ label: string; value: string | number }>>([]);
  const [salesmanOptions, setSalesmanOptions] = useState<Array<{ label: string; value: string | number }>>([]);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [rulesSaving, setRulesSaving] = useState(false);
  const [rules, setRules] = useState<CustomerPoolRule | null>(null);
  const [assignForm] = Form.useForm<{ salesman_id: number; reason?: string }>();
  const [rulesForm] = Form.useForm<CustomerPoolRule>();
  const [collabOpen, setCollabOpen] = useState(false);
  const [collabTarget, setCollabTarget] = useState<CustomerPoolItem | null>(null);
  const [collabSaving, setCollabSaving] = useState(false);
  const [collabLoading, setCollabLoading] = useState(false);
  const [collabUserOptions, setCollabUserOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [collabForm] = Form.useForm<{ user_ids: number[] }>();
  const [logsOpen, setLogsOpen] = useState(false);
  const [logsLoading, setLogsLoading] = useState(false);
  const [poolLogs, setPoolLogs] = useState<CustomerPoolLogItem[]>([]);
  const [inactiveAlertDays, setInactiveAlertDays] = useState(7);

  const loadRules = async () => {
    const data = await customerPoolApi.getRules();
    setRules(data);
    setInactiveAlertDays(Math.max(1, Number(data.inactive_alert_days)));
    rulesForm.setFieldsValue(data);
    return data;
  };

  const openRules = async () => {
    try {
      await loadRules();
      setRulesOpen(true);
    } catch {
      message.error(t('app.kuaizhizao.customerPool.loadRulesFailed'));
    }
  };

  const openAssignModal = async (rows: CustomerPoolItem[]) => {
    setAssignTargets(rows);
    setAssignOpen(true);
    assignForm.resetFields();
    try {
      const options = await getUserOptions(CUSTOMER_POOL_HOST_RESOURCE);
      setAssignUsers(options || []);
    } catch {
      setAssignUsers([]);
    }
  };

  const openFollowUp = (customerId: number) => {
    setFollowUpCustomerId(customerId);
    setFollowUpOpen(true);
  };

  const openEditCustomer = (uuid: string) => {
    setEditUuid(uuid);
    setEditOpen(true);
  };

  const openCreateCustomer = useCallback(() => {
    if (!canCreateCustomer) return;
    setEditUuid(null);
    setEditOpen(true);
  }, [canCreateCustomer]);

  const openDetailCustomer = (uuid: string) => {
    setDetailUuid(uuid);
    setDetailOpen(true);
  };

  const toQuotation = (customerId: number) => {
    navigate(`/apps/kuaizhizao/sales-management/quotations/new?customerId=${customerId}`);
  };

  const canManageCollaborators = useCallback(
    (row: CustomerPoolItem) =>
      row.pool_status === 'owned' &&
      (canCollaborate || canAssign || (currentUserId != null && row.salesman_id === currentUserId)),
    [canAssign, canCollaborate, currentUserId],
  );

  const renderCollaboratorsCell = useCallback((collaborators?: CustomerPoolItem['collaborators']) => {
    if (!collaborators?.length) return '—';
    return <CollaboratorMarkerTags collaborators={collaborators} />;
  }, []);

  const openCollaboratorsModal = useCallback(
    async (row: CustomerPoolItem) => {
      setCollabTarget(row);
      setCollabOpen(true);
      setCollabLoading(true);
      collabForm.resetFields();
      try {
        const [options, collaborators] = await Promise.all([
          getUserOptions(CUSTOMER_POOL_HOST_RESOURCE),
          customerPoolApi.getCollaborators(row.id),
        ]);
        setCollabUserOptions(
          (options || []).map((option) => ({
            label: String(option.label ?? option.value),
            value: Number(option.value),
          })),
        );
        collabForm.setFieldsValue({ user_ids: collaborators.map((item) => item.user_id) });
      } catch (error: any) {
        message.error(error?.message || t('app.kuaizhizao.customerPool.collaboratorsSaveFailed'));
        setCollabOpen(false);
        setCollabTarget(null);
      } finally {
        setCollabLoading(false);
      }
    },
    [collabForm, message, t],
  );

  const saveCollaborators = useCallback(async () => {
    if (!collabTarget) return;
    try {
      setCollabSaving(true);
      const values = await collabForm.validateFields();
      await customerPoolApi.setCollaborators(collabTarget.id, values.user_ids || []);
      message.success(t('app.kuaizhizao.customerPool.collaboratorsSaved'));
      setCollabOpen(false);
      setCollabTarget(null);
      actionRef.current?.reload();
    } catch (error: any) {
      if (!error?.errorFields) {
        message.error(error?.message || t('app.kuaizhizao.customerPool.collaboratorsSaveFailed'));
      }
    } finally {
      setCollabSaving(false);
    }
  }, [collabForm, collabTarget, message, t]);

  const formatPoolLogAction = useCallback(
    (action: string) => t(`app.kuaizhizao.customerPool.logAction.${action}`, { defaultValue: action }),
    [t],
  );

  const buildPoolLogDescription = useCallback(
    (log: CustomerPoolLogItem) => {
      const parts: string[] = [];
      const fromName = log.from_salesman_name || (log.from_salesman_id != null ? String(log.from_salesman_id) : '');
      const toName = log.to_salesman_name || (log.to_salesman_id != null ? String(log.to_salesman_id) : '');
      if (fromName || toName) {
        parts.push(
          t('app.kuaizhizao.customerPool.logFromTo', {
            from: fromName || '—',
            to: toName || '—',
          }),
        );
      }
      const operatorName = log.operator_name?.trim() || (log.operator_user_id > 0 ? String(log.operator_user_id) : '—');
      parts.push(t('app.kuaizhizao.customerPool.logOperator', { name: operatorName }));
      if (log.reason?.trim()) {
        parts.push(t('app.kuaizhizao.customerPool.logReason', { reason: log.reason.trim() }));
      }
      return parts.join(' ');
    },
    [t],
  );

  const openPoolLogsModal = useCallback(
    async (row: CustomerPoolItem) => {
      setLogsOpen(true);
      setLogsLoading(true);
      setPoolLogs([]);
      try {
        const res = await customerPoolApi.getLogs(row.id);
        setPoolLogs(res.items || []);
      } catch (error: any) {
        message.error(error?.message || t('app.kuaizhizao.customerPool.poolLogsLoadFailed'));
        setLogsOpen(false);
      } finally {
        setLogsLoading(false);
      }
    },
    [message, t],
  );

  const poolLogTimelineItems = useMemo(
    () =>
      poolLogs.map((log, index) => ({
        key: `${log.action}-${log.created_at}-${index}`,
        label: formatCustomerPoolDateTimeCell(log.created_at),
        children: (
          <Space orientation="vertical" size={4}>
            <Typography.Text strong>{formatPoolLogAction(log.action)}</Typography.Text>
            <Typography.Text type="secondary">{buildPoolLogDescription(log)}</Typography.Text>
          </Space>
        ),
      })),
    [buildPoolLogDescription, formatPoolLogAction, poolLogs],
  );

  const releaseCustomer = useCallback(
    async (row: CustomerPoolItem) => {
      try {
        await customerPoolApi.release(row.id);
        message.success(t('app.kuaizhizao.customerPool.releasedSuccess'));
        actionRef.current?.reload();
      } catch (error: any) {
        message.error(error?.message || t('app.kuaizhizao.customerPool.releaseFailed'));
        throw error;
      }
    },
    [message, t],
  );

  const claimCustomers = async (rows: CustomerPoolItem[]) => {
    if (!rows.length) {
      message.warning(t('app.kuaizhizao.customerPool.selectPublicPoolCustomers'));
      return;
    }
    try {
      const results = await Promise.allSettled(rows.map((row) => customerPoolApi.claim(row.id)));
      const success = results.filter((item) => item.status === 'fulfilled').length;
      const failed = rows.length - success;
      if (success > 0) {
        message.success(
          success === 1
            ? t('app.kuaizhizao.customerPool.claimSuccess')
            : t('app.kuaizhizao.customerPool.claimSuccessBatch', { count: success }),
        );
      }
      if (failed > 0) {
        message.warning(t('app.kuaizhizao.customerPool.claimPartialFailed', { count: failed }));
      }
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      message.error(error?.message || t('app.kuaizhizao.customerPool.claimFailed'));
    }
  };

  useEffect(() => {
    const customerId = searchParams.get('customerId');
    if (!customerId) return;
    setScope('all');
    const next = new URLSearchParams(searchParams);
    next.delete('customerId');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const options = await getUserOptions(CUSTOMER_POOL_HOST_RESOURCE);
        if (!cancelled) setSalesmanOptions(options || []);
      } catch {
        if (!cancelled) setSalesmanOptions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const salesmanValueEnum = useMemo(
    () =>
      Object.fromEntries(
        salesmanOptions.map((option) => [String(option.value), { text: option.label }]),
      ),
    [salesmanOptions],
  );

  const poolStatusValueEnum = useMemo(
    () => ({
      pool: { text: t('app.kuaizhizao.customerPool.scopePublic') },
      owned: { text: t('app.kuaizhizao.customerPool.scopePrivate') },
    }),
    [t],
  );

  const handleDeleteCustomer = useCallback(async (row: CustomerPoolItem) => {
    if (!row.uuid) {
      message.warning(t('app.kuaizhizao.customerPool.missingUuidForDelete'));
      return;
    }
    try {
      await customerApi.delete(row.uuid);
      message.success(t('common.deleteSuccess'));
      setSelectedRowKeys((prev) => prev.filter((key) => String(key) !== String(row.id)));
      actionRef.current?.reload();
    } catch (error: any) {
      message.error(error?.message || t('common.deleteFailed'));
    }
  }, [message, t]);

  const columns: ProColumns<CustomerPoolItem>[] = useMemo(
    () => alignProColumns<CustomerPoolItem>([
      {
        title: t('field.customer.code'),
        dataIndex: 'code',
        hideInTable: true,
        order: 10,
        fieldProps: { allowClear: true, placeholder: t('field.customer.code') },
      },
      {
        title: t('field.customer.name'),
        dataIndex: 'name',
        hideInTable: true,
        order: 11,
        fieldProps: { allowClear: true, placeholder: t('field.customer.name') },
      },
      {
        title: t('field.customer.code'),
        dataIndex: 'code',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        copyable: true,
        ellipsis: true,
        sorter: true,
        hideInSearch: true,
      },
      {
        title: t('field.customer.name'),
        dataIndex: 'name',
        minWidth: 200,
        uniTableRemainderFlex: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
        hideInSearch: true,
      },
      {
        title: t('field.customer.contactPerson'),
        dataIndex: 'contact_person',
        hideInTable: true,
        order: 12,
        fieldProps: { allowClear: true, placeholder: t('field.customer.contactPerson') },
      },
      {
        title: t('field.customer.phone'),
        dataIndex: 'phone',
        hideInTable: true,
        order: 13,
        fieldProps: { allowClear: true, placeholder: t('field.customer.phone') },
      },
      {
        title: t('field.customer.contactPerson'),
        dataIndex: 'contact_person',
        width: 88,
        minWidth: 88,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
        hideInSearch: true,
        render: (_, row) => row.contact_person || '—',
      },
      {
        title: t('field.customer.phone'),
        dataIndex: 'phone',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, row) => row.phone || '—',
      },
      {
        title: t('field.customer.salesman'),
        key: 'pool_salesman_name',
        dataIndex: 'salesman_name',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, row) => normalizeUserDisplayName(row.salesman_name) || '—',
      },
      {
        title: t('app.kuaizhizao.customerPool.collaborators'),
        dataIndex: 'collaborators',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, row) =>
          row.pool_status === 'owned' ? renderCollaboratorsCell(row.collaborators) : '—',
      },
      {
        title: t('field.customer.salesman'),
        dataIndex: 'salesmanId',
        hideInTable: true,
        order: 20,
        valueType: 'select',
        valueEnum: salesmanValueEnum,
        fieldProps: {
          options: salesmanOptions,
          showSearch: true,
          optionFilterProp: 'label',
          filterOption: (input: string, option?: { label?: React.ReactNode }) =>
            String(option?.label ?? '')
              .toLowerCase()
              .includes(input.toLowerCase()),
          allowClear: true,
          placeholder: t('field.customer.salesmanPlaceholder'),
        },
      },
      {
        title: t('field.customer.poolStatus'),
        dataIndex: 'poolStatus',
        hideInTable: true,
        order: 21,
        valueType: 'select',
        valueEnum: poolStatusValueEnum,
        hideInSearch: scope !== 'all',
        fieldProps: { allowClear: true },
      },
      {
        title: t('field.customer.poolStatus'),
        dataIndex: 'pool_status',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        sorter: true,
        hideInSearch: true,
        render: (_, row) =>
          row.pool_status === 'pool' ? (
            <MarkerTag color="processing">{t('app.kuaizhizao.customerPool.scopePublic')}</MarkerTag>
          ) : (
            <MarkerTag color="success">{t('app.kuaizhizao.customerPool.scopePrivate')}</MarkerTag>
          ),
      },
      {
        title: t('app.kuaizhizao.customerPool.followStatus'),
        dataIndex: 'follow_status',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        hideInSearch: true,
        render: (_, row) =>
          row.follow_status === 'followed' ? (
            <MarkerTag color="success">{t('app.kuaizhizao.customerPool.followStatusFollowed')}</MarkerTag>
          ) : (
            <MarkerTag color="warning">{t('app.kuaizhizao.customerPool.followStatusPending')}</MarkerTag>
          ),
      },
      {
        title: t('app.kuaizhizao.customerPool.followStatus'),
        dataIndex: 'follow_status',
        hideInTable: true,
        order: 22,
        valueType: 'select',
        valueEnum: {
          pending: { text: t('app.kuaizhizao.customerPool.followStatusPending') },
          followed: { text: t('app.kuaizhizao.customerPool.followStatusFollowed') },
        },
        fieldProps: { allowClear: true },
      },
      {
        title: t('field.customer.level'),
        dataIndex: 'customer_level_code',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        hideInSearch: true,
        render: (_, row) => {
          const code = String(row.customer_level_code || '').trim();
          if (!code) return '—';
          const label = resolveDictionaryDisplayLabel(
            poolDictOptions.packs.CUSTOMER_LEVEL?.labelByCode,
            code,
          );
          return (
            <MarkerTag color={CUSTOMER_LEVEL_MARKER_COLOR[code] || 'default'}>{label}</MarkerTag>
          );
        },
      },
      {
        title: t('field.customer.level'),
        dataIndex: 'customerLevelCode',
        hideInTable: true,
        order: 23,
        valueType: 'select',
        valueEnum: Object.fromEntries(
          Object.entries(poolDictOptions.packs.CUSTOMER_LEVEL?.labelByCode || {}).map(
            ([value, label]) => [value, { text: label }],
          ),
        ),
        fieldProps: {
          allowClear: true,
          options: Object.entries(poolDictOptions.packs.CUSTOMER_LEVEL?.labelByCode || {}).map(
            ([value, label]) => ({ value, label }),
          ),
        },
      },
      {
        title: t('app.kuaizhizao.customerPool.intentMaterial'),
        dataIndex: 'intent_material_name',
        width: 140,
        minWidth: 140,
        uniTableKeepWidth: true,
        ellipsis: true,
        hideInSearch: true,
        render: (_, row) => row.intent_material_name || '—',
      },
      {
        title: t('app.kuaizhizao.customerPool.intentMaterial'),
        dataIndex: 'intent_material_name',
        hideInTable: true,
        order: 24,
        fieldProps: { allowClear: true },
      },
      {
        title: t('app.kuaizhizao.customerPool.region'),
        dataIndex: 'region_text',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        hideInSearch: true,
        render: (_, row) => row.region_text || '—',
      },
      {
        title: t('app.kuaizhizao.customerPool.region'),
        dataIndex: 'region_text',
        hideInTable: true,
        order: 25,
        fieldProps: { allowClear: true },
      },
      {
        title: t('app.kuaizhizao.customerPool.followUpCount'),
        dataIndex: 'follow_up_count',
        width: 88,
        minWidth: 88,
        uniTableKeepWidth: true,
        hideInSearch: true,
        render: (_, row) => (row.follow_up_count != null ? String(row.follow_up_count) : '0'),
      },
      {
        title: t('app.kuaizhizao.customerPool.inactiveDays', { days: inactiveAlertDays }),
        dataIndex: 'inactive',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        hideInSearch: true,
        render: (_, row) =>
          row.inactive ? (
            <MarkerTag color="error">
              {t('app.kuaizhizao.customerPool.inactiveDaysTag', { days: inactiveAlertDays })}
            </MarkerTag>
          ) : (
            '—'
          ),
      },
      {
        title: t('app.kuaizhizao.customerPool.inactiveDays', { days: inactiveAlertDays }),
        dataIndex: 'inactive',
        hideInTable: true,
        order: 26,
        valueType: 'select',
        valueEnum: {
          true: {
            text: t('app.kuaizhizao.customerPool.inactiveDaysOnly', { days: inactiveAlertDays }),
          },
        },
        fieldProps: { allowClear: true },
      },
      {
        title: t('field.customer.lastFollowUpAt'),
        dataIndex: 'last_follow_up_at',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, row) => formatCustomerPoolDateTimeCell(row.last_follow_up_at),
      },
      {
        title: t('field.customer.lastFollowUpAt'),
        dataIndex: 'last_follow_up_at_range',
        valueType: 'dateTimeRange',
        hideInTable: true,
        order: 30,
        fieldProps: {
          placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
        },
        formItemProps: formDateRangeFormItemProps,
      },
      {
        title: t('field.customer.recycleAt'),
        dataIndex: 'recycle_at',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, row) => formatCustomerPoolDateTimeCell(row.recycle_at),
      },
      {
        title: t('field.customer.recycleAt'),
        dataIndex: 'recycle_at_range',
        valueType: 'dateTimeRange',
        hideInTable: true,
        order: 31,
        fieldProps: {
          placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
        },
        formItemProps: formDateRangeFormItemProps,
      },
      {
        title: t('field.customer.assignedAt'),
        dataIndex: 'assigned_at',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, row) => formatCustomerPoolDateTimeCell(row.assigned_at),
      },
      {
        title: t('field.customer.assignedAt'),
        dataIndex: 'assigned_at_range',
        valueType: 'dateTimeRange',
        hideInTable: true,
        order: 32,
        fieldProps: {
          placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
        },
        formItemProps: formDateRangeFormItemProps,
      },
      {
        title: t('common.updatedBy'),
        dataIndex: 'updated_by_name',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, row) => {
          const hasUpdatedAt = Boolean(row.updated_at);
          const operator = hasUpdatedAt ? row.updated_by_name : row.created_by_name;
          return normalizeUserDisplayName(operator) || '—';
        },
      },
      {
        title: t('common.updatedAt'),
        dataIndex: 'updated_at',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, row) => {
          const hasUpdatedAt = Boolean(row.updated_at);
          return hasUpdatedAt
            ? formatCustomerPoolDateTimeCell(row.updated_at)
            : formatCustomerPoolDateTimeCell(row.created_at);
        },
      },
      {
        title: t('common.createdAt'),
        dataIndex: 'created_at_range',
        valueType: 'dateRange',
        hideInTable: true,
        order: 33,
        fieldProps: {
          placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
        },
        formItemProps: formDateRangeFormItemProps,
      },
      {
        title: t('common.updatedAt'),
        dataIndex: 'updated_at_range',
        valueType: 'dateRange',
        hideInTable: true,
        order: 34,
        fieldProps: {
          placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
        },
        formItemProps: formDateRangeFormItemProps,
      },
      {
        title: t('common.actions'),
        dataIndex: 'option',
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, row) => {
          const inline: React.ReactNode[] = [];
          if (row.uuid) {
            inline.push(
              <Button
                {...rowActionKind('read')}
                key="detail"
                type="link"
                size="small"
                onClick={() => openDetailCustomer(row.uuid)}
              >
                {t('common.detail')}
              </Button>,
            );
            if (canUpdateCustomer) {
              inline.push(
                <Button
                  {...rowActionKind('update')}
                  key="edit"
                  type="link"
                  size="small"
                  icon={<EditOutlined />}
                  onClick={() => openEditCustomer(row.uuid)}
                >
                  {t('common.edit')}
                </Button>,
              );
            }
          }

          const isOwned = row.pool_status !== 'pool';
          if (isOwned) {
            inline.push(
              <Button
                {...rowActionKind('create')}
                key="quote"
                type="link"
                size="small"
                onClick={() => toQuotation(row.id)}
              >
                {t('app.kuaizhizao.customerPool.goToQuotation')}
              </Button>,
            );
          }

          const makeItem = (
            key: string,
            label: React.ReactNode,
            onClick?: () => void,
            options?: { icon?: React.ReactNode; danger?: boolean },
          ): NonNullable<MenuProps['items']>[number] => ({
            key,
            icon: options?.icon,
            label,
            danger: options?.danger,
            onClick: onClick
              ? ({ domEvent }) => {
                  domEvent?.stopPropagation?.();
                  onClick();
                }
              : undefined,
          });

          const followUpItems: NonNullable<MenuProps['items']> = [];
          const ownershipItems: NonNullable<MenuProps['items']> = [];
          const recordItems: NonNullable<MenuProps['items']> = [];
          const dangerItems: NonNullable<MenuProps['items']> = [];

          if (isOwned) {
            followUpItems.push(
              makeItem(
                'follow-up',
                t('app.kuaizhizao.customerPool.newFollowUp'),
                () => openFollowUp(row.id),
                { icon: <FormOutlined /> },
              ),
            );
            if (canManageCollaborators(row)) {
              followUpItems.push(
                makeItem(
                  'collaborators',
                  t('app.kuaizhizao.customerPool.manageCollaborators'),
                  () => {
                    void openCollaboratorsModal(row);
                  },
                  { icon: <TeamOutlined /> },
                ),
              );
            }
            if (canRelease) {
              ownershipItems.push(
                makeItem(
                  'release',
                  (
                    <ActionConfirmPopconfirm
                      title={t('app.kuaizhizao.customerPool.confirmReleaseTitle')}
                      description={t('app.kuaizhizao.customerPool.confirmReleaseContent', { name: row.name })}
                      okText={t('app.kuaizhizao.customerPool.confirmReleaseOk')}
                      onConfirm={() => releaseCustomer(row)}
                    >
                      <span onClick={(e) => e.stopPropagation()}>{t('components.uniAction.release')}</span>
                    </ActionConfirmPopconfirm>
                  ),
                  undefined,
                  { icon: <RollbackOutlined /> },
                ),
              );
            }
            if (canRecycle) {
              ownershipItems.push(
                makeItem(
                  'recycle',
                  t('app.kuaizhizao.customerPool.forceRecycle'),
                  () => {
                    void (async () => {
                      try {
                        await customerPoolApi.recycle(row.id);
                        message.success(t('app.kuaizhizao.customerPool.recycledSuccess'));
    actionRef.current?.reload();
                      } catch (error: any) {
                        message.error(error?.message || t('app.kuaizhizao.customerPool.recycleFailed'));
                      }
                    })();
                  },
                  { icon: <SyncOutlined />, danger: true },
                ),
              );
            }
            recordItems.push(
              makeItem(
                'pool-logs',
                t('app.kuaizhizao.customerPool.poolLogs'),
                () => {
                  void openPoolLogsModal(row);
                },
                { icon: <HistoryOutlined /> },
              ),
            );
          }

          if (row.uuid && canDeleteCustomer) {
            dangerItems.push(
              makeItem(
                'delete',
                (
                  <ActionConfirmPopconfirm
                    title={t('app.kuaizhizao.customerPool.confirmDeleteCustomer')}
                    description={t('app.kuaizhizao.customerPool.confirmDeleteCustomerDesc', {
                      name: row.name || row.code || t('app.kuaizhizao.customerPool.customerFallback'),
                    })}
                    okButtonProps={{ danger: true }}
                    onConfirm={() => handleDeleteCustomer(row)}
                  >
                    <span onClick={(e) => e.stopPropagation()}>{t('common.delete')}</span>
                  </ActionConfirmPopconfirm>
                ),
                undefined,
                { icon: <DeleteOutlined />, danger: true },
              ),
            );
          }

          const moreItems: MenuProps['items'] = [];
          if (followUpItems.length) {
            moreItems.push({
              type: 'group',
              label: t('app.kuaizhizao.customerPool.groupFollowUp'),
              children: followUpItems,
            });
          }
          if (ownershipItems.length) {
            moreItems.push({
              type: 'group',
              label: t('app.kuaizhizao.customerPool.groupOwnership'),
              children: ownershipItems,
            });
          }
          if (recordItems.length) {
            moreItems.push({
              type: 'group',
              label: t('app.kuaizhizao.customerPool.groupRecords'),
              children: recordItems,
            });
          }
          if (dangerItems.length) {
            moreItems.push({
              type: 'group',
              label: t('app.kuaizhizao.customerPool.groupDanger'),
              children: dangerItems,
            });
          }

          if (moreItems.length > 0) {
            inline.push(
              <Dropdown
                {...rowActionKind('skip')}
                key="more"
                trigger={['click']}
                menu={{ items: moreItems }}
              >
                <Button
                  {...rowActionKind('skip')}
                  type="text"
                  size="small"
                  className="ant-btn-row-action"
                  icon={<MoreOutlined />}
                >
                  {t('common.more')}
                </Button>
              </Dropdown>,
            );
          }

          return inline;
        },
      },
    ], SALES_DOC_LIST_FIELD_RANK),
    [
      canDeleteCustomer,
      canManageCollaborators,
      canRecycle,
      canRelease,
      canUpdateCustomer,
      releaseCustomer,
      handleDeleteCustomer,
      openCollaboratorsModal,
      openPoolLogsModal,
      inactiveAlertDays,
      poolDictOptions.packs.CUSTOMER_LEVEL,
      poolStatusValueEnum,
      renderCollaboratorsCell,
      salesmanOptions,
      salesmanValueEnum,
      scope,
      t,
    ],
  );

  const listSalesOrderIdsByCustomer = useCallback(async (customerId: number) => {
    const ids: number[] = [];
    const pageSize = 200;
    let skip = 0;
    let total = Number.POSITIVE_INFINITY;
    while (skip < total) {
      const res = await listSalesOrders({
        customer_id: customerId,
        skip,
        limit: pageSize,
        view: 'options',
      });
      const rows = res.data || [];
      total = Number(res.total ?? skip + rows.length);
      for (const row of rows) {
        const id = Number(row.id);
        if (Number.isFinite(id) && id > 0) ids.push(id);
      }
      if (rows.length === 0) break;
      skip += rows.length;
      if (rows.length < pageSize) break;
    }
    return ids;
  }, []);

  const showBatchDeleteResultModal = useCallback(
    (opts: {
      targets: Array<{ key: string; row?: CustomerPoolItem; label: string }>;
      successCount: number;
      failureCount: number;
      errors: Array<{ index: number; error: string }>;
      allowCascade: boolean;
      onCascade?: () => void | Promise<void>;
    }) => {
      const {
        targets,
        successCount,
        failureCount,
        errors,
        allowCascade,
        onCascade,
      } = opts;
      const errorList = (
        <div>
          <p>
            {t('app.kuaizhizao.customerPool.batchDeleteResultSummary', {
              success: successCount,
              failed: failureCount,
            })}
          </p>
          <ul
            style={{
              margin: '12px 0 0',
              paddingLeft: 20,
              maxHeight: 320,
              overflow: 'auto',
            }}
          >
            {errors.map((err) => {
              const target = targets[err.index];
              return (
                <li key={`${err.index}-${err.error}`} style={{ marginBottom: 6 }}>
                  {t('app.kuaizhizao.customerPool.batchDeleteErrorItem', {
                    name:
                      target?.label ||
                      t('app.kuaizhizao.customerPool.customerFallback'),
                    reason: err.error || t('common.deleteFailed'),
                  })}
                </li>
              );
            })}
          </ul>
          {allowCascade ? (
            <p style={{ marginTop: 12, color: 'rgba(0,0,0,0.65)' }}>
              {t('app.kuaizhizao.customerPool.batchDeleteCascadeHint')}
            </p>
          ) : null}
        </div>
      );

      if (!allowCascade || !onCascade) {
        modal.warning({
          title: t('app.kuaizhizao.customerPool.batchDeleteCompletePartial'),
          width: 640,
          content: errorList,
          okText: t('app.kuaizhizao.customerPool.batchDeleteGotIt'),
        });
        return;
      }

      modal.confirm({
        title: t('app.kuaizhizao.customerPool.batchDeleteCompletePartial'),
        width: 640,
        content: errorList,
        okText: t('app.kuaizhizao.customerPool.batchDeleteCascadeOk'),
        cancelText: t('app.kuaizhizao.customerPool.batchDeleteGotIt'),
        okButtonProps: { danger: true },
        onOk: async () => {
          await onCascade();
        },
      });
    },
    [modal, t],
  );

  const deleteCustomersClearingSalesOrders = useCallback(
    async (
      targets: Array<{ key: string; row?: CustomerPoolItem; label: string }>,
    ) => {
      const result = await batchProcess(
        targets,
        async (item) => {
          if (!item.row?.uuid || !item.row?.id) {
            throw new Error(t('app.kuaizhizao.customerPool.missingUuidForDelete'));
          }
          const orderIds = await listSalesOrderIdsByCustomer(item.row.id);
          if (orderIds.length > 0) {
            const bulk = await bulkDeleteSalesOrders(orderIds);
            if ((bulk.failed_count ?? 0) > 0) {
              const reason =
                bulk.failed_items?.[0]?.reason || t('common.deleteFailed');
              throw new Error(
                t('app.kuaizhizao.customerPool.batchDeleteCascadeOrdersFailed', {
                  failed: bulk.failed_count,
                  reason,
                }),
              );
            }
          }
          await customerApi.delete(item.row.uuid);
        },
        {
          title: t('app.kuaizhizao.customerPool.batchDeletingCascade'),
          concurrency: 1,
          preparingText: (total) =>
            t('app.kuaizhizao.customerPool.batchDeleteCascadePreparing', {
              count: total,
            }),
          progressText: (current, total) =>
            t('app.kuaizhizao.customerPool.batchDeleteCascadeProgress', {
              current,
              total,
            }),
        },
      );

      if (result.failureCount === 0) {
        message.success(
          t('app.kuaizhizao.customerPool.batchDeleteComplete', {
            count: result.successCount,
          }),
        );
      } else {
        showBatchDeleteResultModal({
          targets,
          successCount: result.successCount,
          failureCount: result.failureCount,
          errors: result.errors,
          allowCascade: false,
        });
      }
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    },
    [listSalesOrderIdsByCustomer, message, showBatchDeleteResultModal, t],
  );

  const handleBatchDelete = useCallback(async (keys: React.Key[]) => {
    if (!keys || keys.length === 0) {
      message.warning(t('app.kuaizhizao.customerPool.selectCustomersToDelete'));
      return;
    }
    const rowMap = new Map(tableRowsRef.current.map((row) => [String(row.id), row]));
    const targets = keys.map((key) => {
      const row = rowMap.get(String(key));
      return {
        key: String(key),
        row,
        label:
          row?.name ||
          row?.code ||
          t('app.kuaizhizao.customerPool.customerFallback'),
      };
    });

    const result = await batchProcess(
      targets,
      async (item) => {
        if (!item.row?.uuid) {
          throw new Error(t('app.kuaizhizao.customerPool.missingUuidForDelete'));
        }
        await customerApi.delete(item.row.uuid);
      },
      {
        title: t('app.kuaizhizao.customerPool.batchDeleting'),
        concurrency: 1,
        preparingText: (total) =>
          t('app.kuaizhizao.customerPool.batchDeletePreparing', { count: total }),
        progressText: (current, total) =>
          t('app.kuaizhizao.customerPool.batchDeleteProgress', { current, total }),
      },
    );

    if (result.failureCount === 0) {
      message.success(
        t('app.kuaizhizao.customerPool.batchDeleteComplete', {
          count: result.successCount,
        }),
      );
      setSelectedRowKeys([]);
      actionRef.current?.reload();
      return;
    }

    const failedTargets = result.errors
      .map((err) => targets[err.index])
      .filter((item): item is (typeof targets)[number] => Boolean(item?.row?.uuid));
    const blockedBySalesOrder = result.errors.some((err) =>
      String(err.error || '').includes('销售订单'),
    );
    const allowCascade =
      canDeleteSalesOrder && blockedBySalesOrder && failedTargets.length > 0;

    showBatchDeleteResultModal({
      targets,
      successCount: result.successCount,
      failureCount: result.failureCount,
      errors: result.errors,
      allowCascade,
      onCascade: allowCascade
        ? () => deleteCustomersClearingSalesOrders(failedTargets)
        : undefined,
    });

    setSelectedRowKeys([]);
    actionRef.current?.reload();
  }, [
    canDeleteSalesOrder,
    deleteCustomersClearingSalesOrders,
    message,
    showBatchDeleteResultModal,
    t,
  ]);

  const selectedPoolRows = useMemo(() => {
    const selectedSet = new Set(selectedRowKeys.map((key) => String(key)));
    return tableRowsRef.current.filter((row) => selectedSet.has(String(row.id)) && row.pool_status === 'pool');
  }, [selectedRowKeys]);

  const handleExport = useCallback(async (
    type: 'selected' | 'currentPage' | 'all',
    selectedKeys?: React.Key[],
    currentPageData?: CustomerPoolItem[],
  ) => {
    let exportData: CustomerPoolItem[] = [];
    if (type === 'selected' && selectedKeys?.length) {
      const selectedSet = new Set(selectedKeys.map((key) => String(key)));
      exportData = (currentPageData || []).filter((item) => selectedSet.has(String(item.id)));
    } else if (type === 'currentPage') {
      exportData = currentPageData || [];
    } else {
      const rows: CustomerPoolItem[] = [];
      const pageSize = 200;
      let skip = 0;
      let total = 0;
      do {
        const res = await customerPoolApi.list({
          scope,
          skip,
          limit: pageSize,
          ...lastListParamsRef.current,
        });
        rows.push(...(res.items || []));
        total = res.total || 0;
        skip += pageSize;
      } while (skip < total);
      exportData = rows;
    }

    if (exportData.length === 0) {
      message.warning(t('app.master-data.noExportData'));
      return;
    }

    const headers = [
      t('field.customer.code'),
      t('field.customer.name'),
      t('field.customer.contactPerson'),
      t('field.customer.phone'),
      t('field.customer.salesman'),
      t('field.customer.poolStatus'),
      t('field.customer.lastFollowUpAt'),
      t('field.customer.recycleAt'),
    ];
    const csvRows = [headers.join(',')];
    for (const row of exportData) {
      const status = row.pool_status === 'pool' ? t('app.kuaizhizao.customerPool.scopePublic') : t('app.kuaizhizao.customerPool.scopePrivate');
      const cells = [
        row.code ?? '',
        row.name ?? '',
        row.contact_person ?? '',
        row.phone ?? '',
        row.salesman_name ?? '',
        status,
        row.last_follow_up_at ? formatDateTime(row.last_follow_up_at, 'YYYY-MM-DD HH:mm:ss') : '',
        row.recycle_at ? formatDateTime(row.recycle_at, 'YYYY-MM-DD HH:mm:ss') : '',
      ];
      csvRows.push(cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','));
    }
    const blob = new Blob(['\ufeff' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    downloadFile(blob, t('app.kuaizhizao.customerPool.exportFileName', { date: formatDateTime(new Date(), 'YYYY-MM-DD') }));
    message.success(t('common.exportSuccess', { count: exportData.length }));
  }, [message, t]);

  const customerPoolCollaboratorSupport = useMemo(
    () => ({
      maxCount: 10,
      load: async (customerId: number) => {
        const rows = await customerPoolApi.getCollaborators(customerId);
        return rows.map((item) => item.user_id);
      },
      save: async (customerId: number, userIds: number[]) => {
        await customerPoolApi.setCollaborators(customerId, userIds);
      },
    }),
    [],
  );

  return (
    <>
      <ListPageTemplate style={{ padding: 0 }}>
        <UniTable<CustomerPoolItem>
          actionRef={actionRef}
          rowKey="id"
          enableRowSelection
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          columns={columns}
          headerTitle={t('app.kuaizhizao.menu.sales-management.customer-pool')}
          permissionResource={MASTER_DATA_CUSTOMER_RESOURCE}
          showCreateButton={canCreateCustomer}
          createButtonText={t('app.master-data.customers.create') + NEW_SHORTCUT_HINT}
          onCreate={canCreateCustomer ? openCreateCustomer : undefined}
          showAdvancedSearch
          skipFuzzyPinyinClientFilter
          columnPersistenceId="apps.kuaizhizao.pages.sales-management.customer-pool-crm-v4"
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('kuaizhizao.customerPool')}
          params={{ scope }}
          onTableDataChange={(data) => {
            tableRowsRef.current = data || [];
          }}
          beforeSearchButtons={
            <ThemedSegmented
              surfaceBackground
              value={scope}
              onChange={(v) => setScope(v as 'pool' | 'mine' | 'all')}
              options={[
                { label: t('app.kuaizhizao.customerPool.scopePrivate'), value: 'mine' },
                { label: t('app.kuaizhizao.customerPool.scopePublic'), value: 'pool' },
                ...(canAssign
                  ? [{ label: t('app.kuaizhizao.customerPool.scopeAll'), value: 'all' as const }]
                  : []),
              ]}
            />
          }
          showImportButton={false}
          showExportButton
          onExport={handleExport}
          request={async (params, sort, _filter, searchValues) => {
            try {
              const listParams = resolveCustomerPoolListParams(searchValues, sort);
              lastListParamsRef.current = listParams;
              const res = await customerPoolApi.list({
                scope: params.scope,
                skip: ((params.current || 1) - 1) * (params.pageSize || 20),
                limit: params.pageSize || 20,
                ...listParams,
              });
              if (typeof res.inactive_alert_days === 'number' && res.inactive_alert_days >= 1) {
                setInactiveAlertDays(res.inactive_alert_days);
              }
              return { data: res.items || [], total: res.total || 0, success: true };
            } catch {
              message.error(t('app.kuaizhizao.customerPool.loadFailed'));
              return { data: [], total: 0, success: false };
            }
          }}
          showDeleteButton={canDeleteCustomer}
          deleteButtonText={t('common.delete')}
          onDelete={handleBatchDelete}
          deleteConfirmTitle={(count) => t('app.kuaizhizao.customerPool.confirmBatchDeleteCustomers', { count })}
          toolBarActionsAfterDelete={[
            ...(canClaim
              ? [
                  <Button
                    {...rowActionKind('claim')}
                    key="claim"
                    disabled={selectedPoolRows.length === 0}
                    onClick={() => {
                      if (selectedPoolRows.length === 0) {
                        message.warning(t('app.kuaizhizao.customerPool.publicPoolClaimOnly'));
                        return;
                      }
                      void claimCustomers(selectedPoolRows);
                    }}
                  >
                    {selectedPoolRows.length > 1
                      ? t('app.kuaizhizao.customerPool.batchClaim')
                      : t('app.kuaizhizao.customerPool.claim')}
                  </Button>,
                ]
              : []),
            ...(canAssign
              ? [
                  <Button
                    {...rowActionKind('assign')}
                    key="assign"
                    disabled={selectedPoolRows.length === 0}
                    onClick={async () => {
                      if (selectedPoolRows.length === 0) {
                        message.warning(t('app.kuaizhizao.customerPool.publicPoolAssignOnly'));
                        return;
                      }
                      await openAssignModal(selectedPoolRows);
                    }}
                  >
                    {selectedPoolRows.length > 1
                      ? t('app.kuaizhizao.customerPool.batchAssign')
                      : t('app.kuaizhizao.customerPool.assign')}
                  </Button>,
                ]
              : []),
          ]}
          toolBarActionsAfterBatch={
            canUpdateRules
              ? [
                  <Button {...rowActionKind('update')} key="rules" onClick={openRules}>
                    {t('app.kuaizhizao.customerPool.recycleRules')}
                  </Button>,
                ]
              : undefined
          }
        />
      </ListPageTemplate>

      <Modal
        title={
          assignTargets.length > 1
            ? t('app.kuaizhizao.customerPool.batchAssignTitle')
            : t('app.kuaizhizao.customerPool.assignTitle')
        }
        open={assignOpen}
        onCancel={() => {
          setAssignOpen(false);
          setAssignTargets([]);
        }}
        onOk={async () => {
          try {
            const values = await assignForm.validateFields();
            if (!assignTargets.length) return;
            const results = await Promise.allSettled(
              assignTargets.map((target) =>
                customerPoolApi.assign(target.id, values.salesman_id, values.reason),
              ),
            );
            const success = results.filter((item) => item.status === 'fulfilled').length;
            const failed = assignTargets.length - success;
            if (success > 0) {
              message.success(
                success === 1
                  ? t('common.assignSuccess')
                  : t('app.kuaizhizao.customerPool.assignSuccessBatch', { count: success }),
              );
            }
            if (failed > 0) {
              message.warning(t('app.kuaizhizao.customerPool.assignPartialFailed', { count: failed }));
            }
            setAssignOpen(false);
            setAssignTargets([]);
            setSelectedRowKeys([]);
    actionRef.current?.reload();
          } catch (error: any) {
            if (!error?.errorFields) message.error(error?.message || t('app.kuaizhizao.customerPool.assignFailed'));
          }
        }}
      >
        <Form form={assignForm} layout="vertical">
          <Form.Item
            name="salesman_id"
            label={t('app.kuaizhizao.customerPool.assignToSalesman')}
            rules={[{ required: true, message: t('common.selectField', { field: t('field.customer.salesman') }) }]}
          >
            <Select showSearch options={assignUsers} optionFilterProp="label" />
          </Form.Item>
          <Form.Item name="reason" label={t('app.kuaizhizao.customerPool.assignReason')}>
            <Input placeholder={t('app.kuaizhizao.customerPool.assignReasonPlaceholder')} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={t('app.kuaizhizao.customerPool.collaboratorsTitle')}
        open={collabOpen}
        confirmLoading={collabSaving}
        onCancel={() => {
          setCollabOpen(false);
          setCollabTarget(null);
        }}
        onOk={() => {
          void saveCollaborators();
        }}
      >
        <Spin spinning={collabLoading}>
          <Typography.Paragraph type="secondary">
            {t('app.kuaizhizao.customerPool.collaboratorsHint')}
          </Typography.Paragraph>
          <Form form={collabForm} layout="vertical">
            <Form.Item name="user_ids" label={t('app.kuaizhizao.customerPool.collaborators')}>
              <Select
                mode="multiple"
                showSearch
                options={collabUserOptions}
                optionFilterProp="label"
                placeholder={t('common.selectField', { field: t('app.kuaizhizao.customerPool.collaborators') })}
              />
            </Form.Item>
          </Form>
        </Spin>
      </Modal>

      <Modal
        title={t('app.kuaizhizao.customerPool.poolLogsTitle')}
        open={logsOpen}
        footer={null}
        onCancel={() => {
          setLogsOpen(false);
          setPoolLogs([]);
        }}
      >
        <Spin spinning={logsLoading}>
          {poolLogs.length === 0 && !logsLoading ? (
            <Empty description={t('app.kuaizhizao.customerPool.poolLogsEmpty')} />
          ) : (
            <Timeline
              mode="left"
              items={poolLogTimelineItems}
            />
          )}
        </Spin>
      </Modal>

      <UniDetail
        title={t('app.kuaizhizao.customerPool.rulesTitle')}
        open={rulesOpen}
        size={420}
        onClose={() => setRulesOpen(false)}
        extra={
          <Button
            type="primary"
            loading={rulesSaving}
            onClick={async () => {
              try {
                const values = await rulesForm.validateFields();
                setRulesSaving(true);
                const saved = await customerPoolApi.updateRules(values);
                setRules(saved);
                setInactiveAlertDays(Math.max(1, Number(saved.inactive_alert_days)));
                message.success(t('app.kuaizhizao.customerPool.rulesSaved'));
                setRulesOpen(false);
                actionRef.current?.reload();
              } catch (error: any) {
                if (!error?.errorFields) message.error(error?.message || t('app.kuaizhizao.customerPool.rulesSaveFailed'));
              } finally {
                setRulesSaving(false);
              }
            }}
          >
            {t('common.save')}
          </Button>
        }
        basic={
          <Form form={rulesForm} layout="vertical" initialValues={rules || undefined}>
            <Form.Item
              name="inactive_alert_days"
              label={t('app.kuaizhizao.customerPool.inactiveAlertDays')}
              extra={t('app.kuaizhizao.customerPool.inactiveAlertDaysExtra')}
              initialValue={7}
              rules={[
                { required: true, message: t('app.kuaizhizao.customerPool.inactiveAlertDaysRequired') },
              ]}
            >
              <InputNumber min={1} max={365} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="recycle_enabled" label={t('app.kuaizhizao.customerPool.autoRecycleEnabled')} valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item
              name="recycle_after_days"
              label={t('app.kuaizhizao.customerPool.recycleAfterDays')}
              rules={[{ required: true, message: t('app.kuaizhizao.customerPool.recycleAfterDaysRequired') }]}
            >
              <InputNumber min={1} max={365} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="max_owned_customers"
              label={t('app.kuaizhizao.customerPool.maxOwnedCustomers')}
              rules={[{ required: true, message: t('app.kuaizhizao.customerPool.maxOwnedCustomersRequired') }]}
            >
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="allow_claim_others" label={t('app.kuaizhizao.customerPool.allowClaimOthers')} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Form>
        }
        basicTitle={t('app.kuaizhizao.customerPool.rulesSectionTitle')}
      >
      </UniDetail>

      <CustomerFollowUpFormModal
        open={followUpOpen}
        editing={null}
        preset={followUpCustomerId ? { customer_id: followUpCustomerId } : null}
        onClose={() => {
          setFollowUpOpen(false);
          setFollowUpCustomerId(null);
        }}
        onSuccess={() => {
    actionRef.current?.reload();
        }}
      />

      <CustomerFormModal
        open={editOpen}
        editUuid={editUuid}
        hostResource={CUSTOMER_POOL_HOST_RESOURCE}
        collaboratorSupport={customerPoolCollaboratorSupport}
        onClose={() => {
          setEditOpen(false);
          setEditUuid(null);
        }}
        onSuccess={() => {
    actionRef.current?.reload();
        }}
      />

      <CustomerDetailDrawer
        open={detailOpen}
        customerUuid={detailUuid}
        onClose={() => {
          setDetailOpen(false);
          setDetailUuid(null);
        }}
      />
    </>
  );
};

export default CustomerPoolPage;

