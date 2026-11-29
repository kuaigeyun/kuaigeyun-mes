/**
 * 物料序列号台账（唯一序列号、状态与日期；与「序列号规则」配置、质量管理追溯互补）
 */

import React, { useRef, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActionType, ProColumns } from '@ant-design/pro-components';
import { App, Popconfirm, Button } from 'antd';
import {
  ProFormText,
  ProFormTextArea,
  ProFormSelect,
  ProFormDatePicker,
  ProFormRadio,
} from '@ant-design/pro-components';
import { UniTable } from '../../../../../components/uni-table';
import { rowActionKind } from '../../../../../components/uni-action';
import { formatBusinessDateOnly } from '../../../../../utils/format';
import { ListPageTemplate, FormModalTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import {
  GLOBAL_DOC_LIST_FIELD_RANK,
  batchSerialLedgerNoSearchColumn,
  masterCrudCreatedUpdatedColumns,
  resolveBatchSerialLedgerListParams,
} from '../../../utils/materialListCore';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { materialSerialApi, materialApi } from '../../../services/material';
import type { MaterialSerial, MaterialSerialCreate, MaterialSerialUpdate } from '../../../types/material';
import { alignProColumns } from '../../../../kuaizhizao/pages/sales-management/shared/documentFieldAlignment';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import {
  renderMasterActiveTag,
  renderMasterYesNoTag,
  renderMasterTypeMarker,
} from '../../../utils/masterListPresentation';

const SERIAL_STATUS_PINNED_FIELD = 'status';

const SerialsPage: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();

  const serialStatusOptions = useMemo(
    () => [
      { label: t('app.master-data.inventoryStatus.inStock'), value: 'in_stock' },
      { label: t('app.master-data.inventoryStatus.outStock'), value: 'out_stock' },
      { label: t('app.master-data.inventoryStatus.sold'), value: 'sold' },
      { label: t('app.master-data.inventoryStatus.scrapped'), value: 'scrapped' },
      { label: t('app.master-data.inventoryStatus.returned'), value: 'returned' },
    ],
    [t],
  );

  const serialStatusValueEnum = useMemo(
    () => ({
      in_stock: { text: t('app.master-data.inventoryStatus.inStock'), status: 'Success' as const },
      out_stock: { text: t('app.master-data.inventoryStatus.outStock'), status: 'Default' as const },
      sold: { text: t('app.master-data.inventoryStatus.sold'), status: 'Processing' as const },
      scrapped: { text: t('app.master-data.inventoryStatus.scrapped'), status: 'Warning' as const },
      returned: { text: t('app.master-data.inventoryStatus.returned'), status: 'Error' as const },
    }),
    [t],
  );
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<any>();
  const lastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const [modalVisible, setModalVisible] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [currentUuid, setCurrentUuid] = useState<string | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const handleCreate = () => {
    setIsEdit(false);
    setCurrentUuid(null);
    setModalVisible(true);
    formRef.current?.resetFields();
  };

  const handleEdit = async (record: MaterialSerial) => {
    setIsEdit(true);
    setCurrentUuid(record.uuid);
    setModalVisible(true);
    try {
      const detail = await materialSerialApi.get(record.uuid);
      formRef.current?.setFieldsValue({
        materialUuid: detail.materialUuid,
        serialNo: detail.serialNo,
        productionDate: detail.productionDate,
        factoryDate: detail.factoryDate,
        supplierSerialNo: detail.supplierSerialNo,
        status: detail.status,
        remark: detail.remark,
      });
    } catch (e: any) {
      messageApi.error(e?.message || t('app.master-data.serials.getDetailFailed'));
    }
  };

  const formatDate = (v: unknown): string | undefined => {
    if (!v) return undefined;
    if (typeof v === 'string') return v;
    if (v && typeof v === 'object' && 'format' in v && typeof (v as any).format === 'function') {
      return (v as any).format('YYYY-MM-DD');
    }
    return String(v);
  };

  const handleSubmit = async (values: Record<string, unknown>) => {
    try {
      if (isEdit && currentUuid) {
        const upd: MaterialSerialUpdate = {
          productionDate: formatDate(values.productionDate),
          factoryDate: formatDate(values.factoryDate),
          supplierSerialNo: values.supplierSerialNo as string | undefined,
          status: values.status as string | undefined,
          remark: values.remark as string | undefined,
        };
        await materialSerialApi.update(currentUuid, upd);
        messageApi.success(t('common.updateSuccess'));
      } else {
        const crt: MaterialSerialCreate = {
          materialUuid: values.materialUuid as string,
          serialNo: values.serialNo as string,
          productionDate: formatDate(values.productionDate),
          factoryDate: formatDate(values.factoryDate),
          supplierSerialNo: values.supplierSerialNo as string | undefined,
          status: (values.status as string) ?? 'in_stock',
          remark: values.remark as string | undefined,
        };
        await materialSerialApi.create(crt);
        messageApi.success(t('common.createSuccess'));
      }
      setModalVisible(false);
      actionRef.current?.reload();
    } catch (e: any) {
      messageApi.error(e?.message || t('common.operationFailed'));
      throw e;
    }
  };

  const handleDelete = async (record: MaterialSerial) => {
    try {
      await materialSerialApi.delete(record.uuid);
      messageApi.success(t('common.deleteSuccess'));
      actionRef.current?.reload();
    } catch (e: any) {
      messageApi.error(e?.message || t('common.deleteFailed'));
    }
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    for (const key of keys) {
      await materialSerialApi.delete(String(key));
    }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    setSelectedRowKeys([]);
    actionRef.current?.reload();
  };

  const formatSerialDateCell = (value: unknown) => {
    if (value == null || value === '') return '-';
    return formatBusinessDateOnly(String(value));
  };

  const columns: ProColumns<MaterialSerial>[] = useMemo(() => [
    batchSerialLedgerNoSearchColumn(t('app.master-data.serials.serialNo'), 'serialNo'),
    {
      title: t('app.master-data.serials.serialNo'),
      dataIndex: 'serialNo',
      width: 160,
      minWidth: 160,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      copyable: true,
      hideInSearch: true,
    },
    {
      title: t('app.master-data.serials.materialCode'),
      dataIndex: 'materialCode',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      sorter: true,
      copyable: true,
    },
    {
      // 物料名称长短不一：唯一 RemainderFlex（台账无备注列）
      title: t('app.master-data.serials.materialName'),
      dataIndex: 'materialName',
      minWidth: 160,
      uniTableRemainderFlex: true,
      uniTablePrimaryFlex: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      sorter: true,
    },
    {
      title: t('app.master-data.serials.materialModel'),
      dataIndex: 'materialModel',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      sorter: true,
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      hideInTable: true,
      order: 20,
      valueType: 'select',
      valueEnum: serialStatusValueEnum,
      fieldProps: { allowClear: true },
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      fixed: 'right',
      sorter: true,
      hideInSearch: true,
      valueEnum: serialStatusValueEnum,
      render: (_, r) => {
        const color =
          r.status === 'in_stock'
            ? 'success'
            : r.status === 'expired'
              ? 'error'
              : r.status === 'scrapped'
                ? 'warning'
                : 'default';
        const text =
          serialStatusValueEnum[r.status as keyof typeof serialStatusValueEnum]?.text || r.status || '—';
        return renderMasterTypeMarker(text, color);
      },
    },
    {
      title: t('app.master-data.serials.productionDate'),
      dataIndex: 'productionDate',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      valueType: 'date',
      sorter: true,
      hideInSearch: true,
      render: (_, r) => formatSerialDateCell(r.productionDate),
    },
    {
      title: t('app.master-data.serials.factoryDate'),
      dataIndex: 'factoryDate',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      valueType: 'date',
      sorter: true,
      hideInSearch: true,
      render: (_, r) => formatSerialDateCell(r.factoryDate),
    },
    ...masterCrudCreatedUpdatedColumns<MaterialSerial>(t, { stackedAudit: false }),
    {
      title: t('common.actions'),
      key: 'action',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => [
        <Button
          key="edit"
          type="link"
          size="small"
          {...rowActionKind('update')}
          onClick={() => handleEdit(record)}
        />,
        <Popconfirm
          key="delete"
          title={t('common.confirmDelete')}
          onConfirm={() => handleDelete(record)}
        >
          <Button type="link" size="small" {...rowActionKind('delete')} />
        </Popconfirm>,
      ],
    },
  ], [t, serialStatusValueEnum]);

  return (
    <ListPageTemplate>
      <UniTable<MaterialSerial>
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('masterData.serials')}
        columnPersistenceId="apps.master-data.pages.materials.serials.list-v5"
        headerTitle={t('app.master-data.menu.materials.serials')}
        actionRef={actionRef}
        rowKey="uuid"
        columns={alignProColumns(columns, GLOBAL_DOC_LIST_FIELD_RANK)}
        request={async (params, sort, _filter, searchFormValues) => {
          const { current = 1, pageSize = 20 } = params;
          const listParams = resolveBatchSerialLedgerListParams(searchFormValues, sort, {
            serialNoField: 'serialNo',
          });
          lastListParamsRef.current = listParams;
          const res = await materialSerialApi.list({
            page: current,
            pageSize,
            serialNo: listParams.serial_no as string | undefined,
            status: listParams.status as string | undefined,
            keyword: listParams.keyword as string | undefined,
            created_start_date: listParams.created_start_date as string | undefined,
            created_end_date: listParams.created_end_date as string | undefined,
            sortBy: listParams.sort_by as string | undefined,
            sortOrder: listParams.sort_order as 'asc' | 'desc' | undefined,
          });
          return { data: res.items || [], success: true, total: res.total || 0 };
        }}
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        pinnedTabsField={SERIAL_STATUS_PINNED_FIELD}
        showCreateButton
        createButtonText={t('app.master-data.serials.createTitle')}
        onCreate={handleCreate}
        showDeleteButton
        onDelete={handleBatchDelete}
        deleteConfirmTitle={t('common.confirmBatchDelete')}
        deleteConfirmDescription={(count) => t('common.confirmBatchDeleteContent', { count })}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
      />

      <FormModalTemplate
        title={isEdit ? t('app.master-data.serials.editTitle') : t('app.master-data.serials.createTitle')}
        open={modalVisible}
        onClose={() => setModalVisible(false)}
        onFinish={handleSubmit}
        isEdit={isEdit}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        formRef={formRef}
        grid
      >
        <ProFormSelect
          name="materialUuid"
          label={t('app.master-data.serials.material')}
          rules={[{ required: !isEdit, message: t('app.master-data.serials.selectMaterial') }]}
          disabled={isEdit}
          request={async () => {
            const res = await materialApi.list({ limit: 500, isActive: true });
            const items = Array.isArray(res) ? res : (res as any)?.items ?? [];
            return items.map((m: any) => ({
              label: `${m.mainCode ?? ''} - ${m.name ?? ''}`.trim() || m.uuid,
              value: m.uuid,
            }));
          }}
          colProps={{ span: 12 }}
          fieldProps={{ style: { width: '100%' } }}
        />
        <ProFormText
          name="serialNo"
          label={t('app.master-data.serials.serialNo')}
          rules={[{ required: true, message: t('app.master-data.serials.enterSerialNo') }]}
          disabled={isEdit}
          colProps={{ span: 12 }}
        />
        <ProFormDatePicker
          name="productionDate"
          label={t('app.master-data.serials.productionDate')}
          colProps={{ span: 12 }}
          fieldProps={{ style: { width: '100%' } }}
        />
        <ProFormDatePicker
          name="factoryDate"
          label={t('app.master-data.serials.factoryDate')}
          colProps={{ span: 12 }}
          fieldProps={{ style: { width: '100%' } }}
        />
        <ProFormText
          name="supplierSerialNo"
          label={t('app.master-data.serials.supplierSerialNo')}
          colProps={{ span: 12 }}
        />
        <ProFormTextArea name="remark" label={t('common.remark')} colProps={{ span: 24 }} fieldProps={{ rows: 3 }} />
        <ProFormRadio.Group
          name="status"
          label={t('common.status')}
          options={serialStatusOptions}
          initialValue="in_stock"
          colProps={{ span: 24 }}
          fieldProps={{ optionType: 'button' }}
        />
      </FormModalTemplate>
    </ListPageTemplate>
  );
};

export default SerialsPage;
