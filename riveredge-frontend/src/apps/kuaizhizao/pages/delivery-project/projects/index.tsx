import React, { useCallback, useMemo, useRef, useState } from 'react';

import { App, Button, Popconfirm } from 'antd';

import type { ActionType, ProColumns, ProFormInstance } from '@ant-design/pro-components';

import {

  ProForm,

  ProFormDatePicker,

  ProFormSelect,

  ProFormText,

  ProFormTextArea,

} from '@ant-design/pro-components';

import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import dayjs from 'dayjs';

import { UniTable } from '../../../../../components/uni-table';

import {
  UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,
  UniTableStackedPrimaryCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';

import { FormModalGridBlock, FormModalTemplate, ListPageTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import { CustomFieldsFormSection } from '../../../../../components/custom-fields';

import { rowActionKind, rowActionOpenWorkbench } from '../../../../../components/uni-action';

import { UniUserSelect } from '../../../../../components/uni-user-select';

import { CustomerSelectDropdown } from '../../../../master-data/components/CustomerSelectDropdown';

import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';

import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';

import { NEW_SHORTCUT_HINT } from '../../../../../utils/globalNewShortcut';
import { extractProTableSort, pickListSearchKeyword } from '../../../../../utils/tableQueryKey';

import { getApiErrorMessage } from '../../../../../utils/errorHandler';

import { resolveUserDisplay, type User } from '../../../../../services/user';

import {

  deliveryProcessTemplateApi,

  deliveryProjectApi,

  DELIVERY_PROJECT_STATUS,

  type DeliveryMember,

  type DeliveryProcessTemplate,

  type DeliveryProject,

} from '../../../services/delivery-project';

import { formatBusinessDateOnly } from '../../../../../utils/format';

/** ProForm 提交时日期可能是 dayjs、字符串或 Date，避免直接调用 .format 报错导致保存无反应 */
function toApiDateString(v: unknown): string | undefined {
  if (v == null || v === '') return undefined;
  if (dayjs.isDayjs(v)) return v.isValid() ? v.format('YYYY-MM-DD') : undefined;
  const d = dayjs(v as string | Date | number);
  return d.isValid() ? d.format('YYYY-MM-DD') : undefined;
}

import { DOCUMENT_PROGRESS_COLUMN_DEFAULTS } from '../../sales-management/shared/DocumentPushProgressBar';
import { renderDeliveryProgressCell, resolveDeliveryProgressStatus } from '../shared/deliveryProgressColumn';

import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';

import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';

import { createDeliveryListExporter } from '../shared/deliveryListExport';
import { DELIVERY_CUSTOMER_COLUMN_DEFAULTS, DELIVERY_NODE_PROGRESS_REMAINDER_COLUMN_DEFAULTS } from '../shared/deliveryTableColumns';
import { renderDeliveryStatusTag } from '../shared/deliveryListPresentation';
import { renderDeliveryNodeProgressCell } from '../shared/deliveryNodeProgressCell';
import { resolveListLifecycleStageFromSearch } from '../../../../../utils/listLifecycleStage';



const RESOURCE = 'kuaizhizao:delivery-project';
const CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_delivery_projects';



const DeliveryProjectsPage: React.FC = () => {

  const { t } = useTranslation();

  const { message } = App.useApp();

  const navigate = useNavigate();

  const actionRef = useRef<ActionType>(null);

  const tableRowsRef = useRef<DeliveryProject[]>([]);
  const lastListParamsRef = useRef<Record<string, unknown>>({});

  const formRef = useRef<ProFormInstance>();

  const selectedOwnerRef = useRef<number | undefined>();
  const selectedMembersRef = useRef<DeliveryMember[]>([]);

  const perms = useResourcePermissions(RESOURCE);

  const [createOpen, setCreateOpen] = useState(false);

  const [editOpen, setEditOpen] = useState(false);

  const [editingProject, setEditingProject] = useState<DeliveryProject | null>(null);

  const [templates, setTemplates] = useState<DeliveryProcessTemplate[]>([]);


  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const formModalOpen = createOpen || editOpen;
  const {
    customFields: formCustomFields,
    customFieldValues: formCustomFieldValues,
    loadFieldValues: loadFormCustomFieldValues,
    extractFormValues: extractCustomFormValues,
    saveCustomFieldValues,
    resetFieldValues: resetFormCustomFieldValues,
  } = useCustomFields({
    tableName: CUSTOM_FIELD_TABLE,
    hostResource: RESOURCE,
    loadWhenOpen: true,
    open: formModalOpen,
  });
  const {
    generateCustomFieldColumns,
    enrichRecordsWithCustomFields,
  } = useCustomFieldsForList<DeliveryProject>({
    tableName: CUSTOM_FIELD_TABLE,
    hostResource: RESOURCE,
  });
  const customFieldColumns = generateCustomFieldColumns();



  const loadTemplates = useCallback(async () => {

    const res = await deliveryProcessTemplateApi.list({ limit: 100, is_active: true });

    setTemplates(res.items);

  }, []);



  const openCreate = useCallback(() => {

    selectedOwnerRef.current = undefined;
    selectedMembersRef.current = [];

    formRef.current?.resetFields();
    resetFormCustomFieldValues();

    void loadTemplates();

    setCreateOpen(true);

  }, [loadTemplates, resetFormCustomFieldValues]);



  useNewShortcut(perms.canCreate ? openCreate : undefined);



  const openWorkbench = useCallback(
    (id: number) => {
      navigate(`/apps/kuaizhizao/delivery-project/projects/${id}`);
    },
    [navigate],
  );



  const openEdit = useCallback(

    async (record: DeliveryProject) => {

      selectedOwnerRef.current = record.owner_id ?? undefined;

      const detail = await deliveryProjectApi.get(record.id);

      setEditingProject(detail);
      selectedMembersRef.current = detail.members ?? [];

      void loadTemplates();

      setEditOpen(true);

      let memberUuids: string[] = [];
      const memberIds = (detail.members ?? []).map((m) => m.user_id);
      if (memberIds.length > 0) {
        try {
          const resolved = await resolveUserDisplay({ user_ids: memberIds });
          memberUuids = resolved.map((u) => u.uuid).filter(Boolean);
        } catch {
          memberUuids = [];
        }
      }

      let ownerUuid: string | undefined;
      if (detail.owner_id) {
        try {
          const resolved = await resolveUserDisplay({ user_ids: [detail.owner_id] });
          ownerUuid = resolved[0]?.uuid;
        } catch {
          ownerUuid = undefined;
        }
      }

      formRef.current?.setFieldsValue({

        project_name: detail.project_name,

        process_template_id: detail.process_template_id,

        customer_id: detail.customer_id ?? undefined,

        customer_name: detail.customer_name ?? undefined,

        delivery_date: detail.delivery_date ? dayjs(detail.delivery_date) : undefined,

        notes: detail.notes,

        board_section: detail.board_section || 'active',

        config_attrs: detail.config_attrs || {},

        owner_uuid: ownerUuid,

        member_uuids: memberUuids,

      });
      void loadFormCustomFieldValues(detail.id).then((cfValues) => {
        formRef.current?.setFieldsValue(cfValues);
      });

    },

    [loadFormCustomFieldValues, loadTemplates],

  );



  const resolveSelectedRows = useCallback(
    (keys: React.Key[]) =>
      tableRowsRef.current.filter((row) => row.id != null && keys.includes(row.id)),
    [],
  );

  const confirmDeleteRow = useCallback(

    async (record: DeliveryProject) => {

      await deliveryProjectApi.delete(record.id);

      message.success(t('common.deleted'));

      actionRef.current?.reload();

    },

    [message, t],

  );

  const handleBatchDelete = useCallback(
    async (keys: React.Key[]) => {
      const rows = resolveSelectedRows(keys).filter((row) => row.status === 'draft');
      if (rows.length === 0) {
        message.warning(t('app.kuaizhizao.deliveryProject.batchDeleteEmptyDraft'));
        return;
      }
      try {
        for (const row of rows) {
          await deliveryProjectApi.delete(row.id);
        }
        message.success(t('common.batchDeleteSuccess', { count: rows.length }));
        setSelectedRowKeys([]);
    actionRef.current?.reload();
      } catch (error: unknown) {
        message.error((error as Error)?.message || t('common.batchDeleteFailed'));
      }
    },
    [message, resolveSelectedRows, t],
  );



  const handleExport = useCallback(
    createDeliveryListExporter<DeliveryProject>({
      filename: 'delivery-projects',
      columns: [
        { title: t('app.kuaizhizao.deliveryProject.fields.projectCode'), key: 'project_code' },
        { title: t('app.kuaizhizao.deliveryProject.fields.projectName'), key: 'project_name' },
        { title: t('app.kuaizhizao.deliveryProject.fields.customerName'), key: 'customer_name' },
        { title: t('app.kuaizhizao.deliveryProject.fields.salesOrderCode'), key: 'sales_order_code' },
        { title: t('app.kuaizhizao.deliveryProject.fields.deliveryDate'), key: 'delivery_date' },
        { title: t('app.kuaizhizao.deliveryProject.fields.status'), key: 'status', getValue: (r) => DELIVERY_PROJECT_STATUS[r.status] ?? r.status },
      ],
      fetchPage: ({ skip, limit, ...params }) =>
        deliveryProjectApi.list({ skip, limit, ...params }).then((res) => res),
      getListParams: () => lastListParamsRef.current,
      tableRowsRef,
      onEmpty: () => message.warning(t('common.exportNoData')),
    }),
    [message, t],
  );

  const templateOptions = useMemo(

    () =>

      templates.map((tpl) => ({

        label: tpl.is_default

          ? `${tpl.template_name} (${t('app.kuaizhizao.deliveryProject.defaultTemplate')})`

          : tpl.template_name,

        value: tpl.id,

      })),

    [templates, t],

  );



  const columns: ProColumns<DeliveryProject>[] = alignProColumns(

    [

      {

        title: t('app.kuaizhizao.deliveryProject.fields.projectName'),

        dataIndex: 'project_name',

        key: 'project_name',

        hideInSearch: true,

        ...UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,

        render: (_, r) => (

          <UniTableStackedPrimaryCell

            primary={r.project_name}

            secondary={r.project_code}

            secondaryCopyable

          />

        ),

      },

      {
        title: t('app.kuaizhizao.deliveryProject.fields.customerName'),
        dataIndex: 'customer_name',
        key: 'delivery_customer_sales_stacked',
        hideInSearch: true,
        ...DELIVERY_CUSTOMER_COLUMN_DEFAULTS,
        ellipsis: false,
        render: (_, r) => (
          <UniTableStackedPrimaryCell
            primary={r.customer_name || '-'}
            secondary={r.sales_order_code || '-'}
            secondaryCopyable={Boolean(r.sales_order_code)}
          />
        ),
      },

      {

        title: t('app.kuaizhizao.deliveryProject.fields.deliveryDate'),

        dataIndex: 'delivery_date',

        key: 'delivery_date',

        width: 110,

        uniTableKeepWidth: true,

        sorter: true,

        defaultSortOrder: 'descend',

        render: (_, r) => formatBusinessDateOnly(r.delivery_date),

      },

      {

        title: t('app.kuaizhizao.deliveryProject.fields.currentNode'),

        dataIndex: 'current_node_name',

        key: 'current_node_name',

        width: 120,

        uniTableKeepWidth: true,

        hideInSearch: true,

      },

      {

        title: t('app.kuaizhizao.deliveryProject.fields.progress'),

        dataIndex: 'progress_percent',

        key: 'progress_percent',

        search: false,

        ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,

        render: (_, r) =>
          renderDeliveryProgressCell(r.progress_percent, t, {
            status: resolveDeliveryProgressStatus(r.status, r.progress_percent),
          }),

      },

      {
        title: t('app.kuaizhizao.deliveryProject.followUp.nodeProgress'),
        dataIndex: 'nodes',
        key: 'nodes',
        search: false,
        ...DELIVERY_NODE_PROGRESS_REMAINDER_COLUMN_DEFAULTS,
        render: (_, r) => renderDeliveryNodeProgressCell(r.nodes),
      },

      ...buildDocumentAuditColumns<DeliveryProject>(t),

      {

        title: t('app.kuaizhizao.deliveryProject.fields.status'),

        dataIndex: 'status',

        key: 'lifecycle',

        fixed: 'right',

        valueType: 'select',

        valueEnum: Object.fromEntries(Object.entries(DELIVERY_PROJECT_STATUS).map(([k, v]) => [k, { text: v }])),

        render: (_, r) => renderDeliveryStatusTag(r.status, DELIVERY_PROJECT_STATUS),

      },

      ...customFieldColumns,

      {

        title: t('common.actions'),

        key: 'action',

        fixed: 'right',

        hideInSearch: true,

        render: (_, r) => {

          const parts: React.ReactNode[] = [

            <Button
              {...rowActionOpenWorkbench()}
              key="read"
              onClick={(e) => {
                e.stopPropagation();
                openWorkbench(r.id);
              }}
            />,

          ];

          if (['draft', 'paused'].includes(r.status) && perms.canUpdate) {

            parts.push(

              <Button

                {...rowActionKind('update')}

                key="edit"

                onClick={(e) => {

                  e.stopPropagation();

                  void openEdit(r);

                }}

              />,

            );

          }

          if (r.status === 'draft' && perms.canDelete) {

            parts.push(
              <Popconfirm
                key="delete"
                title={t('app.kuaizhizao.deliveryProject.deleteProjectConfirm')}
                onConfirm={(e) => {
                  e?.stopPropagation();
                  void confirmDeleteRow(r);
                }}
                onCancel={(e) => e?.stopPropagation()}
              >
                <Button
                  {...rowActionKind('delete')}
                  onClick={(e) => e.stopPropagation()}
                />
              </Popconfirm>,
            );

          }

          return parts;

        },

      },

    ],

    GLOBAL_DOC_LIST_FIELD_RANK,

  );



  const handleCreate = async (values: Record<string, unknown>) => {

    try {
      const { customData, standardValues } = extractCustomFormValues(values, formRef.current);

      const created = await deliveryProjectApi.create({

        project_name: standardValues.project_name as string,

        process_template_id: standardValues.process_template_id as number,

        customer_id: standardValues.customer_id as number,

        delivery_date: toApiDateString(standardValues.delivery_date),

        owner_id: selectedOwnerRef.current,

        members: selectedMembersRef.current,

        notes: standardValues.notes as string | undefined,

        board_section: (standardValues.board_section as string) || 'active',

        config_attrs: (standardValues.config_attrs as Record<string, unknown>) || {},

      });
      if (created?.id != null) {
        await saveCustomFieldValues(created.id, customData);
      }
      resetFormCustomFieldValues();

      message.success(t('common.created'));

      setCreateOpen(false);

      actionRef.current?.reload();

    } catch (error: unknown) {

      message.error(getApiErrorMessage(error, t('common.createFailed')));

    }

  };



  const handleUpdate = async (values: Record<string, unknown>) => {

    if (!editingProject) return;

    try {
      const { customData, standardValues } = extractCustomFormValues(values, formRef.current);

      await deliveryProjectApi.update(editingProject.id, {

        project_name: standardValues.project_name as string,

        ...(editingProject.sales_order_id
          ? {}
          : { customer_id: standardValues.customer_id as number | undefined }),

        delivery_date: toApiDateString(standardValues.delivery_date),

        owner_id: selectedOwnerRef.current,

        members: selectedMembersRef.current,

        notes: standardValues.notes as string | undefined,

        board_section: (standardValues.board_section as string) || 'active',

        config_attrs: (standardValues.config_attrs as Record<string, unknown>) || {},

      });
      await saveCustomFieldValues(editingProject.id, customData);
      resetFormCustomFieldValues();

      message.success(t('common.updated'));

      setEditOpen(false);

      setEditingProject(null);

      actionRef.current?.reload();

    } catch (error: unknown) {

      message.error(getApiErrorMessage(error, t('common.updateFailed')));

    }

  };



  const projectFormFields = (

    <>

      <ProFormText

        name="project_name"

        label={t('app.kuaizhizao.deliveryProject.fields.projectName')}

        rules={[{ required: true }]}

        colProps={{ span: 12 }}

      />

      <ProFormSelect

        name="process_template_id"

        label={t('app.kuaizhizao.deliveryProject.fields.processTemplate')}

        rules={[{ required: true }]}

        colProps={{ span: 12 }}

        options={templateOptions}

        disabled={editOpen}

      />

      {/* CustomerSelect 不是 ProForm 字段，colProps 不会进 Col；须 FormModalGridBlock */}
      <FormModalGridBlock span={12}>
        <ProForm.Item
          name="customer_id"
          label={t('app.kuaizhizao.deliveryProject.fields.customerName')}
          rules={[
            {
              required: true,
              message: t('app.kuaizhizao.deliveryProject.selectCustomerRequired'),
            },
          ]}
        >
          <CustomerSelectDropdown
            hostResource={RESOURCE}
            placeholder={t('app.kuaizhizao.deliveryProject.selectCustomer')}
            style={{ width: '100%' }}
            disabled={editOpen && Boolean(editingProject?.sales_order_id)}
          />
        </ProForm.Item>
      </FormModalGridBlock>

      <ProFormDatePicker

        name="delivery_date"

        label={t('app.kuaizhizao.deliveryProject.fields.deliveryDate')}

        colProps={{ span: 12 }}

        fieldProps={{ style: { width: '100%' } }}

      />

      <UniUserSelect

        name="owner_uuid"

        label={t('app.kuaizhizao.deliveryProject.fields.ownerName')}

        colProps={{ span: 12 }}

        onChange={(_value, user) => {

          const picked = Array.isArray(user) ? user[0] : user;

          selectedOwnerRef.current = picked?.id;
          // 负责人变更时从成员中剔除同一人
          if (picked?.id) {
            selectedMembersRef.current = selectedMembersRef.current.filter((m) => m.user_id !== picked.id);
          }

        }}

      />

      <UniUserSelect

        name="member_uuids"

        label={t('app.kuaizhizao.deliveryProject.fields.members')}

        mode="multiple"

        colProps={{ span: 12 }}

        onChange={(_value, users) => {

          const list = (Array.isArray(users) ? users : users ? [users] : []) as User[];
          selectedMembersRef.current = list
            .filter((u) => u?.id && u.id !== selectedOwnerRef.current)
            .map((u) => ({
              user_id: u.id,
              user_name: u.full_name || u.username || '',
            }));

        }}

      />

      <ProFormSelect
        name="board_section"
        label={t('app.kuaizhizao.deliveryProject.fields.boardSection')}
        colProps={{ span: 12 }}
        initialValue="active"
        options={[
          { value: 'active', label: t('app.kuaizhizao.deliveryProject.boardSection.active') },
          { value: 'inventory', label: t('app.kuaizhizao.deliveryProject.boardSection.inventory') },
          { value: 'returned', label: t('app.kuaizhizao.deliveryProject.boardSection.returned') },
          { value: 'shipped', label: t('app.kuaizhizao.deliveryProject.boardSection.shipped') },
        ]}
      />
      <ProFormText
        name={['config_attrs', 'controller_model']}
        label={t('app.kuaizhizao.deliveryProject.configAttrs.controllerModel')}
        colProps={{ span: 12 }}
      />
      <ProFormText
        name={['config_attrs', 'product_model']}
        label={t('app.kuaizhizao.deliveryProject.configAttrs.productModel')}
        colProps={{ span: 12 }}
        placeholder={t('app.kuaizhizao.deliveryProject.configAttrs.productModelPlaceholder')}
      />
      <ProFormText
        name={['config_attrs', 'handedness']}
        label={t('app.kuaizhizao.deliveryProject.configAttrs.handedness')}
        colProps={{ span: 12 }}
      />
      <ProFormText
        name={['config_attrs', 'intake_exhaust']}
        label={t('app.kuaizhizao.deliveryProject.configAttrs.intakeExhaust')}
        colProps={{ span: 12 }}
      />
      <ProFormText
        name={['config_attrs', 'fan']}
        label={t('app.kuaizhizao.deliveryProject.configAttrs.fan')}
        colProps={{ span: 12 }}
      />
      <ProFormText
        name={['config_attrs', 'cloth_slot']}
        label={t('app.kuaizhizao.deliveryProject.configAttrs.clothSlot')}
        colProps={{ span: 12 }}
      />
      <ProFormText
        name={['config_attrs', 'barrel']}
        label={t('app.kuaizhizao.deliveryProject.configAttrs.barrel')}
        colProps={{ span: 12 }}
      />
      <CustomFieldsFormSection
        fields={formCustomFields}
        values={formCustomFieldValues}
        colProps={{ span: 12 }}
      />

      <ProFormTextArea

        name="notes"

        label={t('app.kuaizhizao.deliveryProject.fields.notes')}

        colProps={{ span: 24 }}

        fieldProps={{ rows: 2 }}

      />

    </>

  );



  return (

    <>

      <ListPageTemplate>

        <UniTable<DeliveryProject>

          actionRef={actionRef}

          rowKey="id"

          permissionResource={RESOURCE}

          columns={columns}

          columnPersistenceId="kuaizhizao-delivery-projects-v12-cf"

          enableRowSelection

          selectedRowKeys={selectedRowKeys}

          onRowSelectionChange={setSelectedRowKeys}

          showCreateButton={perms.canCreate}

          onCreate={openCreate}

          createButtonText={t('app.kuaizhizao.deliveryProject.createDeliveryProject') + NEW_SHORTCUT_HINT}

          showDeleteButton={perms.canDelete}

          onDelete={handleBatchDelete}

          deleteConfirmTitle={(count) =>
            t('app.kuaizhizao.deliveryProject.batchDeleteProjectConfirm', { count })
          }

          deleteConfirmDescription={t('app.kuaizhizao.deliveryProject.deleteProjectConfirm')}

          showExportButton={perms.canExport}

          onExport={handleExport}

          onTableDataChange={(rows) => {

            tableRowsRef.current = rows;

          }}

          request={async (params, sort, _filter, searchFormValues, meta) => {
            const listParams = {
              keyword: pickListSearchKeyword(searchFormValues),
              status: resolveListLifecycleStageFromSearch(searchFormValues),
            };
            lastListParamsRef.current = listParams;

            const { sortBy, sortOrder } = extractProTableSort(sort);
            const orderBy =
              sortBy && sortOrder
                ? sortOrder === 'desc'
                  ? `-${sortBy}`
                  : sortBy
                : '-delivery_date';

            const res = await deliveryProjectApi.list({

              skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),

              limit: params.pageSize ?? 20,

              order_by: orderBy,

              ...listParams,

            });
            const data =
              meta?.purpose === 'prefetch'
                ? res.items
                : await enrichRecordsWithCustomFields(res.items);

            return { data, success: true, total: res.total };

          }}

        />

      </ListPageTemplate>



      <FormModalTemplate

        title={t('app.kuaizhizao.deliveryProject.createDeliveryProject')}

        open={createOpen}

        width={MODAL_CONFIG.STANDARD_WIDTH}

        onClose={() => {
          resetFormCustomFieldValues();
          setCreateOpen(false);
        }}

        formRef={formRef}

        grid

        onFinish={handleCreate}

      >

        {projectFormFields}

      </FormModalTemplate>



      <FormModalTemplate

        title={t('app.kuaizhizao.deliveryProject.editDeliveryProject')}

        open={editOpen}

        width={MODAL_CONFIG.STANDARD_WIDTH}

        onClose={() => {
          resetFormCustomFieldValues();
          setEditOpen(false);
          setEditingProject(null);
        }}

        formRef={formRef}

        grid

        onFinish={handleUpdate}

      >

        {projectFormFields}

      </FormModalTemplate>
    </>
  );
};



export default DeliveryProjectsPage;


