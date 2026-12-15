/**
 * 部门管理列表页面
 *
 * 用于系统管理员查看和管理组织内的部门。
 * 使用树形表格展示，支持统计、创建、编辑、删除等功能。
 * Schema 驱动 + 国际化
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rowActionKind, rowActionLabelKeep } from '../../../../components/uni-action';
import { useTranslation } from 'react-i18next';
import { ProColumns, ProDescriptionsItemProps } from '@ant-design/pro-components';
import {
  App,
  Alert,
  AutoComplete,
  Button,
  Col,
  Form,
  List,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
} from 'antd';
import { CheckCircleOutlined, StopOutlined } from '@ant-design/icons';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../../../apps/kuaizhizao/pages/sales-management/shared/documentFieldAlignment';
import { renderSystemActiveTag, renderSystemTypeMarker } from '../../utils/systemListPresentation';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../utils/uniTableLayoutColumns';
import { masterCrudCreatedUpdatedSnakeColumns } from '../../../../apps/master-data/utils/materialListCore';
import { ListPageTemplate } from '../../../../components/layout-templates';
import { UniBatchMenuButton } from '../../../../components/uni-batch';
import { getApiErrorMessage } from '../../../../utils/errorHandler';
import { buildDetailDrawerEditExtra } from '../../../../apps/kuaizhizao/pages/equipment-management/shared/equipmentMasterDataDetail';
import { SystemMasterDetailDrawer } from '../../shared/systemMasterDetailDrawer';
import { UniTable } from '../../../../components/uni-table';
import { toolbarExpandIcon, toolbarLoadPresetIcon } from '../../../../components/uni-table/toolbarActionSpec';
import {
  extractReportProTableSort,
  pickListSearchKeywordOrFields,
  pickSearchTriStateBoolean,
} from '../../../../utils/tableQueryKey';
import { DepartmentFormModal } from '../components/DepartmentFormModal';
import {
  getDepartmentTree,
  getDepartmentByUuid,
  deleteDepartment,
  importDepartments,
  loadPresetDepartments,
  getDepartmentPresetPreview,
  getDepartmentDatasetBinding,
  putDepartmentDatasetBinding,
  syncDepartmentsFromDataset,
  batchUpdateDepartmentsStatus,
  type DepartmentDatasetBindingPayload,
  type PresetDepartmentItem,
  Department,
  DepartmentTreeItem,
} from '../../../../services/department';
import { executeDatasetQuery, getDatasetList } from '../../../../services/dataset';
import { downloadFile } from '../../../../utils';
import { useTrialRunMode } from '../../../../hooks/useTrialRunMode';
import {
  resolvePresetDepartmentCatalogName,
  resolvePresetDepartmentName,
} from '../../../../utils/presetEntityI18n';
import { formatDateTimeBySiteSetting, todaySiteDateString } from '../../../../utils/format';
import { importExcelMatrixInChunks } from '../../../../utils/chunkedBulkImport';
import { buildListPageHelpViewConfig } from '../../../../components/page-help-wiki';

const DEPARTMENT_LIST_SORT_FIELDS = new Set<string>([
  'name',
  'code',
  'manager_name',
  'description',
  'user_count',
  'sort_order',
  'is_active',
  'updated_by_name',
  'updated_at',
]);

function compareDepartmentSortValue(a: unknown, b: unknown, desc: boolean): number {
  const aEmpty = a == null || a === '';
  const bEmpty = b == null || b === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  let base = 0;
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    base = Number(Boolean(a)) - Number(Boolean(b));
  } else if (typeof a === 'number' || typeof b === 'number') {
    base = Number(a) - Number(b);
  } else {
    base = String(a).localeCompare(String(b), 'zh-CN', { numeric: true, sensitivity: 'base' });
  }
  return desc ? -base : base;
}

function sortDepartmentTree(
  nodes: DepartmentTreeItem[],
  field: string,
  desc: boolean,
): DepartmentTreeItem[] {
  const next = nodes.map((node) => {
    if (!node.children?.length) return node;
    return { ...node, children: sortDepartmentTree(node.children, field, desc) };
  });
  next.sort((left, right) =>
    compareDepartmentSortValue(
      (left as unknown as Record<string, unknown>)[field],
      (right as unknown as Record<string, unknown>)[field],
      desc,
    ),
  );
  return next;
}

const DepartmentListPage: React.FC = () => {
  const { t } = useTranslation();
  const trialRunMode = useTrialRunMode();
  const { message: messageApi, modal } = App.useApp();
  const actionRef = useRef<any>();
  const detailRetryUuidRef = useRef<string | null>(null);

  const departmentDetailDescColumns = useMemo<ProDescriptionsItemProps<Department>[]>(
    () => [
      {
        title: t('field.department.name'),
        dataIndex: 'name',
        render: (_: unknown, entity: Department) => resolvePresetDepartmentName(entity, t),
      },
      { title: t('field.department.code'), dataIndex: 'code' },
      {
        title: t('field.department.parentName'),
        dataIndex: ['parent', 'name'],
        render: (_: unknown, record: Department) => (record as any)?.parent_name || '-',
      },
      {
        title: t('field.department.managerName'),
        dataIndex: 'manager_name',
        render: (_: unknown, entity: Department) => entity.manager_name || '-',
      },
      {
        title: t('common.status'),
        dataIndex: 'is_active',
        render: (_: unknown, entity: Department) =>
          renderSystemActiveTag(t, entity?.is_active, 'common.enabled', 'common.disabled'),
      },
      { title: t('field.department.userCount'), dataIndex: 'user_count' },
      { title: t('field.department.sortOrder'), dataIndex: 'sort_order' },
      { title: t('field.department.queryCode'), dataIndex: 'query_code' },
      { title: t('common.createdAt'), dataIndex: 'created_at', valueType: 'dateTime' },
      { title: t('common.updatedAt'), dataIndex: 'updated_at', valueType: 'dateTime' },
      { title: t('common.remark'), dataIndex: 'description' },
    ],
    [t]
  );

  const [modalVisible, setModalVisible] = useState(false);
  const [currentDepartmentUuid, setCurrentDepartmentUuid] = useState<string | null>(null);
  const [initialParentUuid, setInitialParentUuid] = useState<string | null>(null);

  const [deptTreeData, setDeptTreeData] = useState<DepartmentTreeItem[]>([]);
  const [expandedRowKeys, setExpandedRowKeys] = useState<React.Key[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [allDepts, setAllDepts] = useState<Department[]>([]);

  const [drawerVisible, setDrawerVisible] = useState(false);
  const [detailData, setDetailData] = useState<Department | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loadPresetLoading, setLoadPresetLoading] = useState(false);
  const [presetModalVisible, setPresetModalVisible] = useState(false);
  const [presetList, setPresetList] = useState<PresetDepartmentItem[]>([]);
  const [selectedPresetCodes, setSelectedPresetCodes] = useState<string[]>([]);
  const [presetConfirmLoading, setPresetConfirmLoading] = useState(false);

  const [datasetBinding, setDatasetBinding] = useState<DepartmentDatasetBindingPayload | null>(null);
  const [bindingModalOpen, setBindingModalOpen] = useState(false);
  const [bindingCfgForm] = Form.useForm<DepartmentDatasetBindingPayload>();
  const bindingDatasetUuidWatched = Form.useWatch('dataset_uuid', bindingCfgForm);
  const [datasetSelectOptions, setDatasetSelectOptions] = useState<{ label: string; value: string }[]>([]);
  const [bindingModalBusy, setBindingModalBusy] = useState(false);
  const [bindingColumnOptions, setBindingColumnOptions] = useState<{ value: string; label: string }[]>([]);
  const [bindingColumnsLoading, setBindingColumnsLoading] = useState(false);
  const [syncIntroModalOpen, setSyncIntroModalOpen] = useState(false);

  const getAllKeys = (data: DepartmentTreeItem[]): string[] => {
    let keys: string[] = [];
    data.forEach((item) => {
      keys.push(item.uuid);
      if (item.children && item.children.length > 0) {
        keys.push(...getAllKeys(item.children));
      }
    });
    return keys;
  };

  const loadBindingDatasetColumns = useCallback(
    async (datasetUuid: string | undefined, opts?: { silent?: boolean }) => {
      const uuid = (datasetUuid ?? '').trim();
      if (!uuid) {
        setBindingColumnOptions([]);
        return;
      }
      setBindingColumnsLoading(true);
      try {
        const res = await executeDatasetQuery(uuid, {
          parameters: {},
          fill_missing_sql_parameters: true,
          limit: 5,
          offset: 0,
        });
        const raw = res.columns?.length
          ? res.columns
          : res.data?.[0]
            ? Object.keys(res.data[0] as object)
            : [];
        if (!raw.length) {
          if (!opts?.silent) {
            messageApi.warning(res.error || t('common.loadFailed'));
          }
          setBindingColumnOptions([]);
          return;
        }
        const unique = [...new Set(raw.map((c) => String(c).trim()).filter(Boolean))];
        setBindingColumnOptions(unique.map((c) => ({ value: c, label: c })));
        if (!opts?.silent && unique.length) {
          messageApi.success(t('field.department.bindingColumnsLoaded', { count: unique.length }));
        }
      } catch (e) {
        if (!opts?.silent) messageApi.error((e as Error).message || t('common.operationFailed'));
        setBindingColumnOptions([]);
      } finally {
        setBindingColumnsLoading(false);
      }
    },
    [messageApi, t],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const b = await getDepartmentDatasetBinding();
        if (cancelled) return;
        setDatasetBinding(b.dataset_uuid ? b : null);
      } catch {
        if (!cancelled) setDatasetBinding(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!bindingModalOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const options: { label: string; value: string }[] = [];
        let page = 1;
        const pageSize = 100;
        for (;;) {
          const res = await getDatasetList({ page, page_size: pageSize, is_active: true });
          const items = res.items ?? [];
          for (const d of items) {
            options.push({ label: `${d.name} (${d.code})`, value: d.uuid });
          }
          if (items.length < pageSize) break;
          page += 1;
        }
        if (!cancelled) setDatasetSelectOptions(options);
      } catch (e) {
        if (!cancelled) {
          setDatasetSelectOptions([]);
          messageApi.error((e as Error).message || t('common.operationFailed'));
        }
      }
    })();
    bindingCfgForm.resetFields();
    const d = datasetBinding;
    bindingCfgForm.setFieldsValue({
      dataset_uuid: d?.dataset_uuid ?? undefined,
      department_name_column: d?.department_name_column ?? undefined,
      department_code_column: d?.department_code_column ?? undefined,
      parent_ref_column: d?.parent_ref_column ?? undefined,
      description_column: d?.description_column ?? undefined,
    });
    setBindingColumnOptions([]);
    return () => {
      cancelled = true;
    };
  }, [bindingModalOpen, datasetBinding, bindingCfgForm, messageApi, t]);

  const handleDatasetConfig = useCallback(() => {
    setBindingModalOpen(true);
  }, []);

  const canSyncFromDataset = useMemo(() => {
    const b = datasetBinding;
    return Boolean(b?.dataset_uuid?.trim() && b.department_name_column?.trim());
  }, [datasetBinding]);

  const handleBindingSave = async () => {
    const ds = String(bindingCfgForm.getFieldValue('dataset_uuid') ?? '').trim();
    if (!ds) {
      setBindingModalBusy(true);
      try {
        const saved = await putDepartmentDatasetBinding({ dataset_uuid: '' });
        setDatasetBinding(saved.dataset_uuid ? saved : null);
        messageApi.success(t('common.operationSuccess'));
        setBindingModalOpen(false);
      } catch (e) {
        messageApi.error((e as Error).message || t('common.operationFailed'));
      } finally {
        setBindingModalBusy(false);
      }
      return;
    }
    let v: Record<string, unknown>;
    try {
      v = await bindingCfgForm.validateFields();
    } catch {
      return;
    }
    setBindingModalBusy(true);
    try {
      const saved = await putDepartmentDatasetBinding({
        dataset_uuid: ds,
        department_name_column: String(v.department_name_column ?? '').trim(),
        department_code_column: String(v.department_code_column ?? '').trim() || undefined,
        parent_ref_column: String(v.parent_ref_column ?? '').trim() || undefined,
        description_column: String(v.description_column ?? '').trim() || undefined,
      });
      setDatasetBinding(saved);
      messageApi.success(t('common.operationSuccess'));
      setBindingModalOpen(false);
    } catch (e) {
      messageApi.error((e as Error).message || t('common.operationFailed'));
    } finally {
      setBindingModalBusy(false);
    }
  };

  const handleStartDatasetSync = useCallback(() => {
    setSyncIntroModalOpen(false);
    const hideLoading = messageApi.loading(t('field.department.syncIntroWarning'), 0);
    void syncDepartmentsFromDataset()
      .then((r) => {
        hideLoading();
        messageApi.success(
          t('field.department.syncComplete', { created: r.created, updated: r.updated, skipped: r.skipped }),
        );
    actionRef.current?.reload();
      })
      .catch((e) => {
        hideLoading();
        messageApi.error((e as Error).message || t('common.operationFailed'));
      });
  }, [messageApi, t]);

  const flattenTree = (nodes: DepartmentTreeItem[]): Department[] => {
    const result: Department[] = [];
    const traverse = (items: DepartmentTreeItem[]) => {
      items.forEach((node) => {
        const { children, ...rest } = node;
        result.push(rest as Department);
        if (children?.length) traverse(children);
      });
    };
    traverse(nodes);
    return result;
  };

  const handleExport = async (
    type: 'selected' | 'currentPage' | 'all',
    selectedRowKeys?: React.Key[],
    currentPageData?: DepartmentTreeItem[]
  ) => {
    try {
      let toExport: Department[] = [];
      if (type === 'all') {
        const res = await getDepartmentTree();
        toExport = flattenTree(res.items);
      } else if (type === 'selected' && selectedRowKeys?.length) {
        const flat = flattenTree(deptTreeData);
        toExport = flat.filter((d) => selectedRowKeys.includes(d.uuid));
      } else if (type === 'currentPage' && currentPageData?.length) {
        toExport = flattenTree(currentPageData);
      } else {
        const flat = flattenTree(deptTreeData);
        toExport = flat;
      }
      if (toExport.length === 0) {
        messageApi.warning(t('app.master-data.noExportData'));
        return;
      }
      const headers = [
        t('field.department.code'),
        t('field.department.name'),
        t('field.department.parentName'),
        t('common.status'),
        t('field.department.sortOrder'),
        t('common.createdAt'),
      ];
      const csvRows = [headers.join(',')];
      toExport.forEach((d) => {
        const row = [
          d.code || '',
          d.name || '',
          (d as any).parent_name || '-',
          d.is_active ? t('common.enabled') : t('common.disabled'),
          String(d.sort_order ?? ''),
          d.created_at ? formatDateTimeBySiteSetting(d.created_at) : '',
        ];
        csvRows.push(
          row.map((c) => {
            const s = String(c ?? '');
            return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
          }).join(',')
        );
      });
      const blob = new Blob(['\ufeff' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8' });
      downloadFile(blob, `departments_${todaySiteDateString()}.csv`);
      messageApi.success(t('common.exportSuccess', { count: toExport.length }));
    } catch (error: any) {
      messageApi.error(error?.message || t('common.exportFailed'));
    }
  };

  const loadData = async (params: any, sort: any, _filter: any, searchFormValues?: any) => {
    try {
      const keyword = pickListSearchKeywordOrFields(searchFormValues, 'name', 'code');
      const is_active = pickSearchTriStateBoolean(searchFormValues, 'is_active');

      const response = await getDepartmentTree({ keyword, is_active });

      const allKeys: string[] = [];
      const traverse = (nodes: DepartmentTreeItem[]) => {
        nodes.forEach((node) => {
          allKeys.push(node.uuid);
          if (node.children) traverse(node.children);
        });
      };
      traverse(response.items);

      const flatDepts: Department[] = [];
      const flatten = (nodes: DepartmentTreeItem[]) => {
        nodes.forEach((node) => {
          const { children, ...rest } = node;
          flatDepts.push(rest as Department);
          if (children) flatten(children);
        });
      };
      flatten(response.items);
      setAllDepts(flatDepts);
      setDeptTreeData(response.items);

      const { sortBy, sortOrder } = extractReportProTableSort(sort ?? {});
      const tableItems =
        sortBy && sortOrder && DEPARTMENT_LIST_SORT_FIELDS.has(sortBy)
          ? sortDepartmentTree(response.items, sortBy, sortOrder === 'desc')
          : response.items;

      // 与菜单管理一致：默认只展开第一层；有关键词时展开过滤后的整树
      if (expandedRowKeys.length === 0 && !keyword) {
        setExpandedRowKeys(response.items.map((node) => node.uuid));
      } else if (keyword) {
        setExpandedRowKeys(allKeys);
      }

      return { data: tableItems, success: true, total: response.total };
    } catch (error: any) {
      messageApi.error(error.message || t('common.loadFailed'));
      return { data: [], success: false, total: 0 };
    }
  };

  const handleCreate = (parentUuid?: string) => {
    setCurrentDepartmentUuid(null);
    setInitialParentUuid(parentUuid ?? null);
    setModalVisible(true);
  };

  const handleEdit = async (record: Department) => {
    setCurrentDepartmentUuid(record.uuid);
    setInitialParentUuid(null);
    setModalVisible(true);
  };

  const loadDetail = async (uuid: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const detail = await getDepartmentByUuid(uuid);
      setDetailData(detail);
    } catch (error) {
      setDetailData(null);
      setDetailError(getApiErrorMessage(error, t('common.loadFailed')));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleView = (record: Department) => {
    detailRetryUuidRef.current = record.uuid;
    setDrawerVisible(true);
    setDetailData(null);
    setDetailError(null);
    void loadDetail(record.uuid);
  };

  const isDepartmentNotFoundError = (error: unknown): boolean => {
    const msg = String((error as { message?: string })?.message ?? '');
    const status = (error as { status?: number })?.status;
    return status === 404 || msg.includes('不存在');
  };

  const handleDelete = async (record: Department) => {
    try {
      await deleteDepartment(record.uuid);
      messageApi.success(t('common.deleteSuccess'));
      actionRef.current?.reload();
    } catch (error: unknown) {
      if (isDepartmentNotFoundError(error)) {
        messageApi.warning(t('field.department.alreadyDeletedRefresh'));
    actionRef.current?.reload();
        return;
      }
      messageApi.error((error as Error).message || t('common.deleteFailed'));
    }
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    if (keys.length === 0) return;

    try {
      await Promise.all(keys.map((key) => deleteDepartment(String(key))));
      messageApi.success(t('common.deleteSuccess'));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: unknown) {
      if (isDepartmentNotFoundError(error)) {
        messageApi.warning(t('field.department.alreadyDeletedRefresh'));
      } else {
        messageApi.error((error as Error).message || t('common.deleteFailed'));
      }
      actionRef.current?.reload();
    }
  };

  const reportBatchStatusResult = useCallback(
    (result: { success_count: number; failure_count: number; errors?: Array<{ message: string }> }) => {
      if (result.failure_count > 0) {
        const reasonHint =
          result.errors && result.errors.length > 0
            ? `：${result.errors
                .slice(0, 3)
                .map((e) => e.message)
                .join('；')}${result.errors.length > 3 ? '…' : ''}`
            : '';
        messageApi.warning(
          t('field.department.batchUpdatePartial', {
            success: result.success_count,
            fail: result.failure_count,
          }) + reasonHint,
        );
      } else {
        messageApi.success(t('field.department.batchUpdateSuccess', { count: result.success_count }));
      }
      actionRef.current?.reload();
    },
    [messageApi, t],
  );

  const handleBatchStatus = useCallback(
    async (uuids: React.Key[], isActive: boolean) => {
      if (!uuids.length) return;
      try {
        const result = await batchUpdateDepartmentsStatus(uuids as string[], isActive);
        reportBatchStatusResult(result);
      } catch (error: any) {
        messageApi.error(error.message || t('common.operationFailed'));
      }
    },
    [messageApi, reportBatchStatusResult, t],
  );

  const handleImport = async (data: any[][]) => {
    try {
      const result = await importExcelMatrixInChunks({
        data,
        hasExampleRow: true,
        chunkSize: 100,
        title: t('field.department.importing', { defaultValue: '正在导入部门' }),
        importChunk: (matrix) => importDepartments(matrix),
      });
      if (result.success_count > 0) {
        messageApi.success(t('field.department.importSuccess', { count: result.success_count }));
    actionRef.current?.reload();
      }
      if (result.failure_count > 0) {
        modal.error({
          title: t('field.department.importPartialFail'),
          content: (
            <List
              size="small"
              dataSource={result.errors}
              renderItem={(item) => (
                <List.Item>
                  {t('common.row')} {item.row}: {item.error}
                </List.Item>
              )}
            />
          ),
        });
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('field.department.importFail'));
    }
  };

  const columns = useMemo<ProColumns<Department>[]>(() => alignProColumns([
    {
      title: t('field.department.name'),
      dataIndex: 'name',
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      onHeaderCell: () => ({ className: 'uni-table-tree-name-cell' }),
      render: (_, record) => (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            verticalAlign: 'middle',
            minWidth: 0,
          }}
        >
          <span style={{ fontWeight: 500, lineHeight: '22px' }}>{resolvePresetDepartmentName(record, t)}</span>
          {(record.children_count || 0) > 0 && (
            renderSystemTypeMarker(t('field.department.childrenCount', { count: record.children_count }), 'processing')
          )}
        </span>
      ),
    },
    {
      title: t('field.department.code'),
      dataIndex: 'code',
      uniTableKeepWidth: true,
      resizable: false,
      copyable: true,
      ellipsis: true,
      sorter: true,
    },
    {
      title: t('field.department.managerName'),
      dataIndex: 'manager_name',
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      sorter: true,
      render: (_, record) => record.manager_name || '-',
    },
    {
      // 备注长短不一：唯一 RemainderFlex
      title: t('common.remark'),
      dataIndex: 'description',
      minWidth: 140,
      uniTableRemainderFlex: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      sorter: true,
    },
    {
      title: t('field.department.userCount'),
      dataIndex: 'user_count',
      uniTableKeepWidth: true,
      resizable: false,
      align: 'center',
      hideInSearch: true,
      sorter: true,
      render: (_, record) =>
        record.user_count
          ? renderSystemTypeMarker(t('field.department.userCountTag', { count: record.user_count }), 'processing')
          : '-',
    },
    {
      title: t('field.department.sortOrder'),
      dataIndex: 'sort_order',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      valueType: 'digit',
      hideInSearch: true,
      sorter: true,
    },
    {
      title: t('common.status'),
      dataIndex: 'is_active',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      fixed: 'right',
      sorter: true,
      valueType: 'select',
      valueEnum: {
        true: { text: t('common.enabled'), status: 'Success' },
        false: { text: t('common.disabled'), status: 'Default' },
      },
      render: (_, record) =>
        renderSystemActiveTag(t, record.is_active, 'common.enabled', 'common.disabled'),
    },
    ...masterCrudCreatedUpdatedSnakeColumns<Department>(t, { stackedAudit: false }).map((col) =>
      col.hideInTable ? col : { ...col, sorter: true },
    ),
    {
      title: t('common.actions'),
      key: 'action',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const actions: React.ReactNode[] = [
          <Button {...rowActionKind('read')} key="view" onClick={() => handleView(record)} />,
          <Button {...rowActionKind('update')} key="edit" onClick={() => handleEdit(record)} />,
          <Button
            {...rowActionKind('skip')}
            {...rowActionLabelKeep()}
            key="addChild"
            onClick={() => handleCreate(record.uuid)}
          >
            {t('field.department.addChild')}
          </Button>,
          <Popconfirm
            key="delete"
            title={t('field.department.deleteConfirm', { name: record.name })}
            description={t('field.department.deleteConfirmDesc')}
            onConfirm={() => handleDelete(record)}
            okText={t('common.confirm')}
            cancelText={t('common.cancel')}
          >
            <Button {...rowActionKind('delete')} />
          </Popconfirm>,
        ];
        return actions;
      },
    },
  ], GLOBAL_DOC_LIST_FIELD_RANK), [t, handleView, handleEdit, handleCreate, handleDelete]);

  return (
    <ListPageTemplate>
      <UniTable<Department>
        columnPersistenceId="pages.system.departments.list-v10"
        showAdvancedSearch
        permissionResource="system:department"
        viewTypes={['table', 'help']}
        helpViewConfig={buildListPageHelpViewConfig('system.departments')}
        actionRef={actionRef}
        headerTitle={t('field.department.listTitle')}
        rowKey="uuid"
        columns={columns}
        request={loadData}
        showCreateButton
        createButtonText={t('field.department.createTitle')}
        onCreate={() => handleCreate()}
        showDeleteButton
        onDelete={handleBatchDelete}
        deleteButtonText={t('common.delete')}
        deleteConfirmTitle={t('field.department.batchDeleteTitle')}
        deleteConfirmDescription={(c) => t('field.department.batchDeleteDescription', { count: c })}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        toolBarActionsAfterDelete={[
          <UniBatchMenuButton
            key="department-batch-actions"
            selectedRowKeys={selectedRowKeys}
            buttonText={t('components.uniBatch.batchActions')}
            menuItems={[
              {
                key: 'batch-enable',
                label: t('field.department.batchEnable'),
                icon: <CheckCircleOutlined />,
                requireConfirm: true,
                confirmTitle: t('field.department.batchEnableConfirmTitle'),
                confirmDescription: (c) =>
                  t('field.department.batchEnableConfirmDescription', { count: c }),
                onClick: (keys) => handleBatchStatus(keys, true),
              },
              {
                key: 'batch-disable',
                label: t('field.department.batchDisable'),
                icon: <StopOutlined />,
                requireConfirm: true,
                confirmTitle: t('field.department.batchDisableConfirmTitle'),
                confirmDescription: (c) =>
                  t('field.department.batchDisableConfirmDescription', { count: c }),
                onClick: (keys) => handleBatchStatus(keys, false),
              },
            ]}
          />,
        ]}
        toolBarActionsAfterBatch={[
          ...(trialRunMode
            ? [
                <Button
                  {...rowActionKind('import')}
                  key="loadPreset"
                  icon={toolbarLoadPresetIcon()}
                  loading={loadPresetLoading}
                  onClick={async () => {
                    try {
                      setLoadPresetLoading(true);
                      const list = await getDepartmentPresetPreview();
                      setPresetList(list);
                      setSelectedPresetCodes(list.map((x) => x.code));
                      setPresetModalVisible(true);
                    } catch (e: any) {
                      messageApi.error(e?.message || t('common.operationFailed'));
                    } finally {
                      setLoadPresetLoading(false);
                    }
                  }}
                >
                  {t('field.department.loadPreset')}
                </Button>,
              ]
            : []),
          <Button
            {...rowActionKind('skip')}
            key="toggleExpand"
            icon={toolbarExpandIcon(expandedRowKeys.length > 0)}
            onClick={() => {
              if (expandedRowKeys.length > 0) {
                setExpandedRowKeys([]);
              } else {
                setExpandedRowKeys(getAllKeys(deptTreeData));
              }
            }}
          >
            {expandedRowKeys.length > 0
              ? t('field.department.collapseAll')
              : t('field.department.expandAll')}
          </Button>,
        ]}
        showImportButton={true}
        onImport={handleImport}
        // 过渡：columns 自动生成模板；后续可改为 buildFactoryImportTemplate 显式模板
        autoGenerateImportConfig
        showExportButton={true}
        onExport={handleExport}
        pagination={{
          defaultPageSize: 20,
          showSizeChanger: true,
          showQuickJumper: true,
        }}
        showAdvancedSearch={true}
        expandable={{
          expandedRowKeys,
          onExpandedRowsChange: (keys) => setExpandedRowKeys(keys as React.Key[]),
          // 树挂在部门名称上，与菜单管理的名称列一致。antd 在有勾选列时会把该下标减 1。
          expandIconColumnIndex: columns.findIndex((column) => column.dataIndex === 'name') + 2,
        }}
        showQuickJumper={false}
        showDatasetConfigButton
        onDatasetConfig={handleDatasetConfig}
        showSyncButton
        onSync={() => {
          if (!canSyncFromDataset) {
            messageApi.warning(t('field.department.syncNeedBinding'));
            return;
          }
          setSyncIntroModalOpen(true);
        }}
      />

      <Modal
        title={t('field.department.loadPreset')}
        open={presetModalVisible}
        onCancel={() => setPresetModalVisible(false)}
        width={560}
        destroyOnHidden
        footer={[
          <Button {...rowActionKind('revoke')} key="cancel" onClick={() => setPresetModalVisible(false)}>
            {t('common.cancel')}
          </Button>,
          <Button {...rowActionKind('audit')}
            key="confirm"
            type="primary"
            loading={presetConfirmLoading}
            disabled={selectedPresetCodes.length === 0}
            onClick={async () => {
              try {
                setPresetConfirmLoading(true);
                const res = await loadPresetDepartments(selectedPresetCodes);
                messageApi.success(res.message);
                setPresetModalVisible(false);
    actionRef.current?.reload();
              } catch (e: any) {
                messageApi.error(e?.message || t('common.operationFailed'));
              } finally {
                setPresetConfirmLoading(false);
              }
            }}
          >
            {t('common.confirm')}
          </Button>,
        ]}
      >
        <p style={{ marginBottom: 12, color: 'var(--ant-color-text-secondary)' }}>
          {t('app.master-data.presetModalDesc')}
        </p>
        <Table<PresetDepartmentItem>
          size="small"
          rowKey="code"
          dataSource={presetList}
          pagination={false}
          scroll={{ y: 280 }}
          rowSelection={{
            selectedRowKeys: selectedPresetCodes,
            onChange: (keys) => setSelectedPresetCodes(keys as string[]),
          }}
          columns={[
            {
              title: t('field.department.name'),
              dataIndex: 'name',
              width: 140,
              render: (_: unknown, row: PresetDepartmentItem) =>
                resolvePresetDepartmentCatalogName(row, t),
            },
            { title: t('field.department.code'), dataIndex: 'code', width: 100 },
            { title: t('field.department.sortOrder'), dataIndex: 'sort_order', width: 88 },
          ]}
        />
      </Modal>

      <DepartmentFormModal
        open={modalVisible}
        onClose={() => {
          setModalVisible(false);
          setCurrentDepartmentUuid(null);
          setInitialParentUuid(null);
        }}
        editUuid={currentDepartmentUuid}
        initialParentUuid={initialParentUuid}
        onSuccess={() => actionRef.current?.reload()}
        deptTreeItems={deptTreeData}
      />

      <SystemMasterDetailDrawer
        title={t('field.department.detailTitle')}
        open={drawerVisible}
        onClose={() => {
          setDrawerVisible(false);
          setDetailData(null);
          setDetailError(null);
        }}
        loading={detailLoading}
        error={detailError}
        onRetry={() => {
          const id = detailRetryUuidRef.current;
          if (id) void loadDetail(id);
        }}
        extra={buildDetailDrawerEditExtra(t, Boolean(detailData), () => {
          if (!detailData) return;
          void handleEdit(detailData);
        })}
        detail={detailData}
        detailColumns={departmentDetailDescColumns}
      />

      <Modal
        title={t('field.department.syncIntroTitle')}
        open={syncIntroModalOpen}
        onCancel={() => setSyncIntroModalOpen(false)}
        width={560}
        destroyOnHidden
        footer={[
          <Button {...rowActionKind('revoke')} key="cancel" onClick={() => setSyncIntroModalOpen(false)}>
            {t('common.cancel')}
          </Button>,
          <Button {...rowActionKind('update')} key="sync" type="primary" onClick={handleStartDatasetSync}>
            {t('common.confirm')}
          </Button>,
        ]}
      >
        <Space orientation="vertical" size="medium" style={{ width: '100%' }}>
          <div>{t('field.department.syncIntroBody')}</div>
          <Alert type="warning" showIcon title={t('field.department.syncIntroWarning')} />
        </Space>
      </Modal>

      <Modal
        title={t('field.department.datasetBindingModalTitle')}
        open={bindingModalOpen}
        onCancel={() => setBindingModalOpen(false)}
        width={640}
        destroyOnHidden
        footer={[
          <Button {...rowActionKind('revoke')} key="cancel" onClick={() => setBindingModalOpen(false)}>
            {t('common.cancel')}
          </Button>,
          <Button {...rowActionKind('skip')} key="save" type="primary" loading={bindingModalBusy} onClick={() => void handleBindingSave()}>
            {t('common.save')}
          </Button>,
        ]}
      >
        <Form<DepartmentDatasetBindingPayload> form={bindingCfgForm} layout="vertical">
          <Form.Item name="dataset_uuid" label={t('field.department.datasetBindingDataset')}>
            <Select
              allowClear
              showSearch
              placeholder={t('field.department.datasetBindingDatasetPlaceholder')}
              optionFilterProp="label"
              options={datasetSelectOptions}
              onChange={() => {
                bindingCfgForm.setFieldsValue({
                  department_name_column: undefined,
                  department_code_column: undefined,
                  parent_ref_column: undefined,
                  description_column: undefined,
                });
                setBindingColumnOptions([]);
              }}
            />
          </Form.Item>
          <div style={{ marginBottom: 16 }}>
            <Button
              type="link"
              size="small"
              style={{ padding: 0 }}
              loading={bindingColumnsLoading}
              disabled={!bindingDatasetUuidWatched}
              onClick={() => {
                const u = bindingDatasetUuidWatched as string | undefined;
                void loadBindingDatasetColumns(typeof u === 'string' ? u : undefined, { silent: false });
              }}
            >
              {t('field.department.datasetBindingLoadColumns')}
            </Button>
          </div>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="department_name_column"
                label={t('field.department.colDepartmentName')}
                rules={[{ required: true, message: t('field.department.nameRequired') }]}
              >
                <AutoComplete
                  allowClear
                  options={bindingColumnOptions}
                  placeholder={t('field.department.namePlaceholder')}
                  filterOption={(input, option) =>
                    String(option?.value ?? '')
                      .toLowerCase()
                      .includes(String(input).trim().toLowerCase())
                  }
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="department_code_column" label={t('field.department.colDepartmentCode')}>
                <AutoComplete
                  allowClear
                  options={bindingColumnOptions}
                  placeholder={t('field.department.codePlaceholder')}
                  filterOption={(input, option) =>
                    String(option?.value ?? '')
                      .toLowerCase()
                      .includes(String(input).trim().toLowerCase())
                  }
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="parent_ref_column" label={t('field.department.colParentRef')}>
                <AutoComplete
                  allowClear
                  options={bindingColumnOptions}
                  filterOption={(input, option) =>
                    String(option?.value ?? '')
                      .toLowerCase()
                      .includes(String(input).trim().toLowerCase())
                  }
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="description_column" label={t('field.department.colDescription')}>
                <AutoComplete
                  allowClear
                  options={bindingColumnOptions}
                  filterOption={(input, option) =>
                    String(option?.value ?? '')
                      .toLowerCase()
                      .includes(String(input).trim().toLowerCase())
                  }
                />
              </Form.Item>
            </Col>
          </Row>
          <Alert type="info" showIcon title={t('field.department.datasetBindingInfo')} />
        </Form>
      </Modal>

    </ListPageTemplate>
  );
};

export default DepartmentListPage;
