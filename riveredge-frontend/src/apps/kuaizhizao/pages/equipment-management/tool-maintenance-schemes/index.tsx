import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProForm,
  ProFormDigit,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Col, Form, Row, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { UniTable } from '../../../../../components/uni-table';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  TOOL_MAINTENANCE_SCHEME_LIST_PATH,
  toolMaintenanceSchemeCreatePath,
  toolMaintenanceSchemeEditPath,
} from './toolMaintenanceSchemePaths';
import {
  FormListDetailTable,
  type FormListDetailTableHandle,
} from '../../../../../components/form-list-detail-table';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import CodeField from '../../../../../components/code-field';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { maintenanceItemsApi, maintenanceSchemesApi } from '../../../services/toolOps';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  MASTER_DATA_PINNED_ACTIVE_FIELD,
  buildActiveStatusValueEnum,
  normalizeEquipmentListResponse,
  resolveMasterDataListParams,
} from '../../../utils/equipmentListCore';
import {
  buildDetailDrawerEditExtra,
  buildIsActiveDescriptionColumn,
  EquipmentMasterDetailDrawer,
  MasterDataLinesTable,
  renderEquipmentMasterRowActions,
  renderIsActiveTag,
  useEquipmentDetailDrawer,
} from '../shared/equipmentMasterDataDetail';
import {
  ToolOpsItemQuickCreateModal,
  type ToolOpsItemCreated,
} from '../shared/ToolOpsItemQuickCreateModal';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';

const P = 'app.kuaizhizao.toolOps.maintenanceScheme';
const ITEM_P = 'app.kuaizhizao.toolOps.maintenanceItem';


function resolveMaintenanceTriggerTypeLabel(
  t: (key: string) => string,
  triggerType?: string | null,
): string {
  const raw = String(triggerType ?? '').trim();
  if (raw === 'days') return t(`${P}.triggerType.days`);
  if (raw === 'count' || raw === 'usage_count') return t(`${P}.triggerType.count`);
  return raw || '-';
}

const RESOURCE = 'kuaizhizao:tool-maintenance-scheme';
const ITEM_RESOURCE = 'kuaizhizao:tool-maintenance-item';

interface SchemeLine {
  item_id?: number;
  sort_order?: number;
  item_code?: string;
  item_name?: string;
}

interface MaintenanceScheme {
  id?: number;
  code?: string;
  name?: string;
  description?: string;
  trigger_type?: string;
  interval_value?: number;
  is_active?: boolean;
  lines?: SchemeLine[];
  line_count?: number;
  updated_at?: string;
}

const ToolMaintenanceSchemesPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/tool-maintenance-schemes\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/tool-maintenance-schemes/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveToolMaintenanceSchemeFormPage = useLeaveFormTab(TOOL_MAINTENANCE_SCHEME_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const { message: messageApi } = App.useApp();
  const perms = useResourcePermissions(RESOURCE);
  const itemPerms = useResourcePermissions(ITEM_RESOURCE);
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<any>(null);
  const linesTableRef = useRef<FormListDetailTableHandle>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);
  const [current, setCurrent] = useState<MaintenanceScheme | null>(null);
  const [createCodeSessionKey, setCreateCodeSessionKey] = useState(0);
  const [itemOptions, setItemOptions] = useState<{ label: string; value: number }[]>([]);
  const [itemQuickCreateOpen, setItemQuickCreateOpen] = useState(false);
  const itemQuickCreateTargetRef = useRef<'bulk' | number | null>(null);
  const {
    open: detailVisible,
    loading: detailLoading,
    detail,
    openDetail,
    closeDetail,
  } = useEquipmentDetailDrawer<MaintenanceScheme>();

  const triggerTypeOptions = useMemo(
    () => [
      { label: t(`${P}.triggerType.count`), value: 'usage_count' },
      { label: t(`${P}.triggerType.days`), value: 'days' },
    ],
    [t],
  );

  const openItemQuickCreate = useCallback((target: 'bulk' | number) => {
    itemQuickCreateTargetRef.current = target;
    setItemQuickCreateOpen(true);
  }, []);

  const handleItemQuickCreated = useCallback((item: ToolOpsItemCreated) => {
    setItemOptions((prev) => {
      if (prev.some((opt) => opt.value === item.id)) return prev;
      return [...prev, { label: `${item.code} - ${item.name}`, value: item.id }];
    });
    const target = itemQuickCreateTargetRef.current;
    itemQuickCreateTargetRef.current = null;
    if (target === 'bulk') {
      linesTableRef.current?.pickBulkValue(item.id);
    } else if (typeof target === 'number') {
      formRef.current?.setFieldValue(['lines', target, 'item_id'], item.id);
    }
  }, []);

  const itemQuickCreateConfig = useMemo(
    () =>
      itemPerms.canCreate
        ? {
            label: t(`${ITEM_P}.quickCreate`),
            onClick: () => openItemQuickCreate('bulk'),
          }
        : undefined,
    [itemPerms.canCreate, openItemQuickCreate, t],
  );

  const loadItemOptions = async () => {
    const res = await maintenanceItemsApi.list({ limit: 1000, is_active: true });
    setItemOptions(
      (res.items ?? []).map((it: { id: number; code: string; name: string }) => ({
        label: `${it.code} - ${it.name}`,
        value: it.id,
      })),
    );
  };

  const handleCreate = useCallback(() => {
    navigate(toolMaintenanceSchemeCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );

  const handleEdit = useCallback(
    (record: MaintenanceScheme) => {
      if (!record.id) return;
      navigate(toolMaintenanceSchemeEditPath(record.id));
    },
    [navigate],
  );

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      return;
    }
    void loadItemOptions();
    if (isCreatePage) {
      const initKey = `create-${location.key}`;
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      setCurrent(null);
      setCreateCodeSessionKey((k) => k + 1);
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({
        is_active: true,
        trigger_type: 'usage_count',
        lines: [{ sort_order: 0 }],
      });
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void (async () => {
      try {
        const loaded = await maintenanceSchemesApi.get(editRouteId);
        setCurrent(loaded);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          ...loaded,
          trigger_type:
            loaded.trigger_type === 'count' ? 'usage_count' : loaded.trigger_type,
          lines: (loaded.lines ?? []).map((l: SchemeLine, i: number) => ({
            item_id: l.item_id,
            sort_order: l.sort_order ?? i,
          })),
        });
      } catch (error: unknown) {
        messageApi.error(error instanceof Error ? error.message : t('common.loadFailed'));
        leaveToolMaintenanceSchemeFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveToolMaintenanceSchemeFormPage,
    location.key,
    messageApi,
    t,
  ]);

  const handleDetail = useCallback(
    async (record: MaintenanceScheme) => {
      if (!record.id) return;
      await openDetail(() => maintenanceSchemesApi.get(record.id));
    },
    [openDetail],
  );

  const handleDelete = async (keys: React.Key[]) => {
    for (const id of keys) {
          await maintenanceSchemesApi.delete(Number(id));
        }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
  };

  const handleSubmit = async (values: Record<string, unknown>) => {
    const payload = {
      code: values.code,
      name: values.name,
      description: values.description,
      trigger_type:
        values.trigger_type === 'count' ? 'usage_count' : values.trigger_type,
      interval_value: values.interval_value,
      is_active: values.is_active,
      lines: (values.lines as SchemeLine[] | undefined)?.map((l, i) => ({
        item_id: l.item_id,
        sort_order: l.sort_order ?? i,
      })),
    };
    setFormSubmitting(true);
    try {
      if (isEditPage && editRouteId) {
        await maintenanceSchemesApi.update(editRouteId, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await maintenanceSchemesApi.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void openDetail(() => maintenanceSchemesApi.get(editRouteId));
      }
      leaveToolMaintenanceSchemeFormPage();
    } finally {
      setFormSubmitting(false);
    }
  };

  const toolMaintenanceSchemeFormPageTitle = isCreatePage
    ? t(`${P}.createModal`)
    : t(`${P}.editModal`);

  const toolMaintenanceSchemeFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveToolMaintenanceSchemeFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {toolMaintenanceSchemeFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveToolMaintenanceSchemeFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderToolMaintenanceSchemeFormFields = () => (
    <>
      <Row gutter={16}>
        <Col span={12}>
          <CodeField
            key={
              isEditPage
                ? `tool-maint-scheme-code-edit-${current?.id ?? editRouteId ?? 'none'}`
                : `tool-maint-scheme-code-create-${createCodeSessionKey}`
            }
            pageCode="kuaizhizao-tool-maintenance-scheme"
            name="code"
            label={t('common.code')}
            required={false}
            autoGenerateOnCreate={isCreatePage}
            showGenerateButton={false}
            documentId={isEditPage ? current?.id ?? editRouteId : undefined}
            formRef={formRef}
            generateSessionKey={createCodeSessionKey}
          />
        </Col>
        <Col span={12}>
          <ProFormText name="name" label={t('common.name')} rules={[{ required: true }]} />
        </Col>
        <Col span={12}>
          <ProFormSelect name="trigger_type" label={t(`${P}.col.triggerType`)} options={triggerTypeOptions} />
        </Col>
        <Col span={12}>
          <ProFormDigit name="interval_value" label={t(`${P}.col.intervalValue`)} min={1} />
        </Col>
      </Row>
      <FormListDetailTable
        ref={linesTableRef}
        name="lines"
        label={t(`${P}.form.lines`)}
        addButtonText={t(`${P}.form.addLine`)}
        defaultRow={{ sort_order: 0 }}
        bulkAdd={{
          title: t('common.bulkAddPickTitle', { item: t(`${P}.form.item`) }),
          options: itemOptions,
          valueField: 'item_id',
          quickCreate: itemQuickCreateConfig,
        }}
        columns={[
          {
            title: t(`${P}.form.item`),
            key: 'item_id',
            render: (field) => (
              <Form.Item
                name={[field.name, 'item_id']}
                rules={[{ required: true, message: t('common.required') }]}
                noStyle
              >
                <UniDropdown
                  options={itemOptions}
                  showSearch
                  optionFilterProp="label"
                  style={{ width: '100%' }}
                  placeholder={t('common.select')}
                  quickCreate={
                    itemPerms.canCreate
                      ? {
                          label: t(`${ITEM_P}.quickCreate`),
                          onClick: () => openItemQuickCreate(field.name),
                        }
                      : undefined
                  }
                />
              </Form.Item>
            ),
          },
          {
            title: t(`${P}.form.sortOrder`),
            key: 'sort_order',
            width: 100,
            align: 'right',
            render: (field) => (
              <ProFormDigit
                name={[field.name, 'sort_order']}
                min={0}
                formItemProps={{ noStyle: true }}
                fieldProps={{ style: { width: '100%' } }}
              />
            ),
          },
        ]}
      />
      <Row gutter={16} style={{ marginTop: 16 }}>
        <Col span={24}>
          <ProFormTextArea name="description" label={t('common.remark')} fieldProps={{ rows: 2 }} />
        </Col>
        <Col span={24}>
          <ProFormSwitch name="is_active" label={t('common.enabled')} />
        </Col>
      </Row>
    </>
  );

  const activeStatusValueEnum = useMemo(() => buildActiveStatusValueEnum(t), [t]);

  const detailBasicColumns = useMemo<ProDescriptionsItemProps<MaintenanceScheme>[]>(
    () => [
      { title: t('common.code'), dataIndex: 'code' },
      { title: t('common.name'), dataIndex: 'name' },
      {
        title: t(`${P}.col.triggerType`),
        dataIndex: 'trigger_type',
        render: (_, record) => resolveMaintenanceTriggerTypeLabel(t, record.trigger_type),
      },
      { title: t(`${P}.col.intervalValue`), dataIndex: 'interval_value' },
      { title: t('common.remark'), dataIndex: 'description', span: 2 },
      buildIsActiveDescriptionColumn<MaintenanceScheme>(t),
    ],
    [t],
  );

  const detailLineColumns = useMemo<ColumnsType<SchemeLine>>(
    () => [
      {
        title: t(`${P}.form.item`),
        key: 'item',
        render: (_, row) => `${row.item_code ?? '-'} - ${row.item_name ?? '-'}`,
      },
      { title: t(`${P}.form.sortOrder`), dataIndex: 'sort_order', width: 80, align: 'right' },
    ],
    [t],
  );

  const columns: ProColumns<MaintenanceScheme>[] = useMemo(() => alignProColumns<MaintenanceScheme>([
      {
        title: t('common.updatedAt'),
        dataIndex: 'updated_at_range',
        valueType: 'dateRange',
        hideInTable: true,
        formItemProps: formDateRangeFormItemProps,
        search: { order: 10 } as ProColumns['search'],
      },
      {
        title: t('common.enabled'),
        dataIndex: 'is_active',
        valueType: 'select',
        valueEnum: activeStatusValueEnum,
        hideInTable: true,
        search: { order: 20 } as ProColumns['search'],
      },
      {
        title: t('common.code'),
        dataIndex: 'code',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        fixed: 'left',
        sorter: true,
        search: { order: 30 } as ProColumns['search'],
        render: (_, r) => (r.code != null && r.code !== '' ? String(r.code) : '-'),
      },
      {
        title: t('common.name'),
        dataIndex: 'name',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => (r.name != null && r.name !== '' ? String(r.name) : '-'),
      },
      {
        title: t(`${P}.col.triggerType`),
        dataIndex: 'trigger_type',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => resolveMaintenanceTriggerTypeLabel(t, r.trigger_type),
      },
      {
        title: t(`${P}.col.intervalValue`),
        dataIndex: 'interval_value',
        width: 90,
        minWidth: 90,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => (r.interval_value != null ? String(r.interval_value) : '-'),
      },
      {
        title: t(`${P}.col.lineCount`),
        key: 'line_count',
        dataIndex: 'line_count',
        width: 80,
        minWidth: 80,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => (r.line_count != null ? String(r.line_count) : (r.lines?.length ?? 0)),
      },
      {
        title: t('common.remark'),
        dataIndex: 'description',
        minWidth: 160,
        uniTablePrimaryFlex: true,
        uniTableRemainderFlex: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => (r.description != null && r.description !== '' ? String(r.description) : '-'),
      },
      {
        title: t('common.enabled'),
        dataIndex: 'is_active',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => renderIsActiveTag(t, r.is_active),
      },
      ...buildDocumentAuditColumns<MaintenanceScheme>(t),
      {
        title: t('common.actions'),
        key: 'option',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) =>
          renderEquipmentMasterRowActions({
            record,
            t,
            canRead: perms.canRead,
            canUpdate: perms.canUpdate,
            canDelete: perms.canDelete,
            onDetail: (row) => {
              void handleDetail(row);
            },
            onEdit: (row) => {
              void handleEdit(row);
            },
            onDelete: (row) => {
              if (row.id != null) {
                void handleDelete([row.id]);
              }
            },
          }),
      },
    ], SALES_DOC_LIST_FIELD_RANK),
    [t, perms, activeStatusValueEnum, handleDetail, handleEdit],
  );

  if (isFormPage) {
    return (
      <>
        <DocumentFormPageLayout header={toolMaintenanceSchemeFormPageHeader}>
          <Spin spinning={formPageLoading || formSubmitting}>
            <div className="form-modal-content-inner">
              <ProForm
                formRef={formRef}
                grid={false}
                layout="vertical"
                submitter={false}
                onFinish={handleSubmit}
                onFinishFailed={({ errorFields }) => {
                  const first = errorFields?.[0];
                  const errText = first?.errors?.filter(Boolean)[0];
                  messageApi.error(
                    errText || t('components.layoutTemplates.formModal.checkFormHint'),
                  );
                }}
                scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
              >
                {renderToolMaintenanceSchemeFormFields()}
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
        <ToolOpsItemQuickCreateModal
          kind="maintenance"
          open={itemQuickCreateOpen}
          onClose={() => {
            setItemQuickCreateOpen(false);
            itemQuickCreateTargetRef.current = null;
          }}
          onCreated={handleItemQuickCreated}
        />
      </>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<MaintenanceScheme>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.toolMaintenanceSchemes)}
          headerTitle={t(`${P}.title`)}
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.tool-maintenance-schemes-width-v2"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch={true}
          pinnedTabsField={MASTER_DATA_PINNED_ACTIVE_FIELD}
          skipFuzzyPinyinClientFilter
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const listParams = resolveMasterDataListParams(searchFormValues, sort);
              const res = await maintenanceSchemesApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
              });
              const { data, total } = normalizeEquipmentListResponse(res);
              return { data: data as MaintenanceScheme[], success: true, total };
            } catch {
              messageApi.error(t(`${P}.listFailed`));
              return { data: [], success: false, total: 0 };
            }
          }}
          showCreateButton={perms.canCreate}
          createButtonText={withSingleNewShortcutHint(t(`${P}.create`))}
          onCreate={handleCreate}
          showDeleteButton={perms.canDelete}
          deleteConfirmTitle={t('common.batchDeleteTitle')}
          deleteConfirmDescription={(count) => t('common.batchDeleteContent', { count: count })}
          
          onDelete={handleDelete}
          enableRowSelection={perms.canDelete}
        />
      </ListPageTemplate>

      <EquipmentMasterDetailDrawer
        open={detailVisible}
        loading={detailLoading}
        detail={detail}
        title={`${t(`${P}.detailTitle`)}${detail?.code ? ` - ${detail.code}` : ''}`}
        onClose={closeDetail}
        basicColumns={detailBasicColumns}
        linesTitle={t(`${P}.form.lines`)}
        lines={
          <MasterDataLinesTable
            rows={detail?.lines ?? []}
            columns={detailLineColumns}
            rowKey={(row) => String(row.item_id ?? row.sort_order ?? '')}
            emptyDescription={t('common.noData')}
          />
        }
        extra={buildDetailDrawerEditExtra(t, Boolean(detail && perms.canUpdate), () => {
          if (!detail) return;
          closeDetail();
          void handleEdit(detail);
        })}
      />
    </>
  );
};

export default ToolMaintenanceSchemesPage;

