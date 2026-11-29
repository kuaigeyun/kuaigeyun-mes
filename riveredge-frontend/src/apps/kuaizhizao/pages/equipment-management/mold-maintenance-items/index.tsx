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

import { App, Button, Col, Row, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';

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
  MOLD_MAINTENANCE_ITEM_LIST_PATH,
  moldMaintenanceItemCreatePath,
  moldMaintenanceItemEditPath,
} from './moldMaintenanceItemPaths';
import CodeField from '../../../../../components/code-field';

import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';

import { useNewShortcut } from '../../../../../hooks/useNewShortcut';

import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';

import { maintenanceItemsApi } from '../../../services/moldOps';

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

  renderEquipmentMasterRowActions,

  renderIsActiveTag,

  useEquipmentDetailDrawer,

} from '../shared/equipmentMasterDataDetail';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  createMasterCrudExportHandler,
  createMasterCrudImportHandler,
  parseImportActiveFlag,
  parseImportNumber,
  parseInspectionValueType,
} from '../shared/equipmentMasterCrudImportExport';
import {
  buildEquipmentMaintenanceItemImportTemplate,
  equipmentMaintenanceItemExportColumns,
} from '../shared/equipmentMasterImportTemplates';

const P = 'app.kuaizhizao.moldOps.maintenanceItem';

const RESOURCE = 'kuaizhizao:mold-maintenance-item';



interface MaintenanceItem {

  id?: number;

  code?: string;

  name?: string;

  requirement?: string;

  standard_hours?: number;

  value_type?: string;

  is_active?: boolean;

  updated_at?: string;

}



const MoldMaintenanceItemsPage: React.FC = () => {

  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/mold-maintenance-items\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/mold-maintenance-items/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveMoldMaintenanceItemFormPage = useLeaveFormTab(MOLD_MAINTENANCE_ITEM_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);

  const { message: messageApi } = App.useApp();

  const perms = useResourcePermissions(RESOURCE);

  const actionRef = useRef<ActionType>(null);

  const formRef = useRef<any>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);

  const [current, setCurrent] = useState<MaintenanceItem | null>(null);
  const [createCodeSessionKey, setCreateCodeSessionKey] = useState(0);

  const {

    open: detailVisible,

    loading: detailLoading,

    detail,

    openDetail,

    closeDetail,

  } = useEquipmentDetailDrawer<MaintenanceItem>();



  const valueTypeOptions = useMemo(

    () => [

      { label: t(`${P}.valueType.boolean`), value: 'boolean' },

      { label: t(`${P}.valueType.numeric`), value: 'numeric' },

      { label: t(`${P}.valueType.text`), value: 'text' },

    ],

    [t],

  );



  const handleCreate = useCallback(() => {
    navigate(moldMaintenanceItemCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );

  const handleEdit = useCallback(
    (record: MaintenanceItem) => {
      if (!record.id) return;
      navigate(moldMaintenanceItemEditPath(record.id));
    },
    [navigate],
  );

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      return;
    }
    if (isCreatePage) {
      const initKey = `create-${location.key}`;
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      setCurrent(null);
      setCreateCodeSessionKey((k) => k + 1);
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({ is_active: true, value_type: 'text' });
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void (async () => {
      try {
        const loaded = await maintenanceItemsApi.get(editRouteId);
        setCurrent(loaded);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue(loaded);
      } catch (error: unknown) {
        messageApi.error(error instanceof Error ? error.message : t('common.loadFailed'));
        leaveMoldMaintenanceItemFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveMoldMaintenanceItemFormPage,
    location.key,
    messageApi,
    t,
  ]);



  const handleDetail = useCallback(

    async (record: MaintenanceItem) => {

      if (!record.id) return;

      await openDetail(() => maintenanceItemsApi.get(record.id));

    },

    [openDetail],

  );



  const handleDelete = async (keys: React.Key[]) => {
    for (const id of keys) {

          await maintenanceItemsApi.delete(Number(id));

        }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
  };



  const handleSubmit = async (values: Record<string, unknown>) => {
    setFormSubmitting(true);
    try {
      if (isEditPage && editRouteId) {
        await maintenanceItemsApi.update(editRouteId, values);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await maintenanceItemsApi.create(values);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void openDetail(() => maintenanceItemsApi.get(editRouteId));
      }
      leaveMoldMaintenanceItemFormPage();
    } finally {
      setFormSubmitting(false);
    }
  };

  const moldMaintenanceItemFormPageTitle = isCreatePage
    ? t(`${P}.createModal`)
    : t(`${P}.editModal`);

  const moldMaintenanceItemFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveMoldMaintenanceItemFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {moldMaintenanceItemFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveMoldMaintenanceItemFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderMoldMaintenanceItemFormFields = () => (
    <Row gutter={16}>
      <Col span={12}>
        <CodeField
          key={
            isEditPage
              ? `mold-maint-item-code-edit-${current?.id ?? editRouteId ?? 'none'}`
              : `mold-maint-item-code-create-${createCodeSessionKey}`
          }
          pageCode="kuaizhizao-mold-maintenance-item"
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
        <ProFormDigit
          name="standard_hours"
          label={t(`${P}.col.standardHours`)}
          min={0}
          fieldProps={{ precision: 2, step: 0.01 }}
        />
      </Col>
      <Col span={12}>
        <ProFormSelect name="value_type" label={t(`${P}.col.valueType`)} options={valueTypeOptions} />
      </Col>
      <Col span={24}>
        <ProFormTextArea name="requirement" label={t(`${P}.col.requirement`)} fieldProps={{ rows: 3 }} />
      </Col>
      <Col span={24}>
        <ProFormSwitch name="is_active" label={t('common.enabled')} />
      </Col>
    </Row>
  );



  const activeStatusValueEnum = useMemo(() => buildActiveStatusValueEnum(t), [t]);

  const importTemplate = useMemo(() => buildEquipmentMaintenanceItemImportTemplate(t), [t]);
  const exportColumns = useMemo(() => equipmentMaintenanceItemExportColumns(t), [t]);
  const handleImport = useMemo(
    () =>
      createMasterCrudImportHandler({
        t,
        messageApi,
        actionRef,
        api: maintenanceItemsApi,
        template: importTemplate,
        importTitle: t(`${P}.title`),
        importEmptyKey: `${P}.importEmpty`,
        importNoRowsKey: `${P}.importNoRows`,
        importHeaderMissingNameKey: `${P}.importHeaderMissingName`,
        mapRow: (cellAt) => {
          const code = cellAt('code');
          const name = cellAt('name');
          if (!code || !name) return null;
          const isActive = parseImportActiveFlag(cellAt('is_active'));
          const payload: Record<string, unknown> = {
            code,
            name,
            standard_hours: parseImportNumber(cellAt('standard_hours')),
            requirement: cellAt('requirement') || null,
            value_type: parseInspectionValueType(cellAt('value_type') || 'text'),
          };
          if (isActive !== undefined) payload.is_active = isActive;
          return payload;
        },
      }),
    [t, messageApi, importTemplate],
  );
  const handleExport = useMemo(
    () =>
      createMasterCrudExportHandler<MaintenanceItem>({
        t,
        messageApi,
        api: maintenanceItemsApi,
        fileName: t(`${P}.exportFileName`),
        columns: exportColumns,
      }),
    [t, messageApi, exportColumns],
  );

  const detailBasicColumns = useMemo<ProDescriptionsItemProps<MaintenanceItem>[]>(

    () => [

      { title: t('common.code'), dataIndex: 'code' },

      { title: t('common.name'), dataIndex: 'name' },

      { title: t(`${P}.col.standardHours`), dataIndex: 'standard_hours' },

      {

        title: t(`${P}.col.valueType`),

        dataIndex: 'value_type',

        render: (_, record) => t(`${P}.valueType.${record.value_type || 'text'}`, record.value_type || '-'),

      },

      { title: t(`${P}.col.requirement`), dataIndex: 'requirement', span: 2 },

      buildIsActiveDescriptionColumn<MaintenanceItem>(t),

    ],

    [t],

  );



  const columns: ProColumns<MaintenanceItem>[] = useMemo(() => alignProColumns<MaintenanceItem>([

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
        title: t(`${P}.col.standardHours`),
        dataIndex: 'standard_hours',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => (r.standard_hours != null ? String(r.standard_hours) : '-'),
      },
      {
        title: t(`${P}.col.valueType`),
        dataIndex: 'value_type',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => {
          const vt = String(r.value_type || 'boolean');
          return t(`${P}.valueType.${vt}`, vt);
        },
      },
      {
        title: t(`${P}.col.requirement`),
        dataIndex: 'requirement',
        minWidth: 160,
        uniTablePrimaryFlex: true,
        uniTableRemainderFlex: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => (r.requirement != null && r.requirement !== '' ? String(r.requirement) : '-'),
      },
      {
        title: t('common.enabled'),
        dataIndex: 'is_active',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => renderIsActiveTag(t, r.is_active),
      },
      ...buildDocumentAuditColumns<MaintenanceItem>(t),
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
      <DocumentFormPageLayout header={moldMaintenanceItemFormPageHeader}>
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
              {renderMoldMaintenanceItemFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (

    <>

      <ListPageTemplate>

        <UniTable<MaintenanceItem>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.moldMaintenanceItems)}

          headerTitle={t(`${P}.title`)}

          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.mold-maintenance-items-width-v2"

          actionRef={actionRef}

          rowKey="id"

          columns={columns}

          showAdvancedSearch={true}

          pinnedTabsField={MASTER_DATA_PINNED_ACTIVE_FIELD}

          skipFuzzyPinyinClientFilter

          request={async (params, sort, _filter, searchFormValues) => {

            try {

              const listParams = resolveMasterDataListParams(searchFormValues, sort);

              const res = await maintenanceItemsApi.list({

                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),

                limit: params.pageSize,

                ...listParams,

              });

              const { data, total } = normalizeEquipmentListResponse(res);

              return { data: data as MaintenanceItem[], success: true, total };

            } catch {

              messageApi.error(t(`${P}.listFailed`));

              return { data: [], success: false, total: 0 };

            }

          }}

          showCreateButton={perms.canCreate}

          createButtonText={withSingleNewShortcutHint(t(`${P}.create`))}

          onCreate={handleCreate}
          showImportButton={perms.canImport}
          onImport={handleImport}
          importHeaders={importTemplate.importHeaders}
          importExampleRow={importTemplate.importExampleRow}
          importColumnOptions={importTemplate.importColumnOptions}
          importFieldMap={importTemplate.importHeaderMap}
          importTemplateName={t(`${P}.importTemplateName`)}
          showExportButton={perms.canExport}
          onExport={handleExport}
          showDeleteButton={perms.canDelete}
          deleteConfirmTitle={t('common.batchDeleteTitle')}
          deleteConfirmDescription={(count) => t('common.batchDeleteContent', { count: count })}
          onDelete={handleDelete}
          enableRowSelection={perms.canDelete || perms.canExport}

        />

      </ListPageTemplate>



      <EquipmentMasterDetailDrawer

        open={detailVisible}

        loading={detailLoading}

        detail={detail}

        title={`${t(`${P}.detailTitle`)}${detail?.code ? ` - ${detail.code}` : ''}`}

        onClose={closeDetail}

        basicColumns={detailBasicColumns}

        extra={buildDetailDrawerEditExtra(t, Boolean(detail && perms.canUpdate), () => {

          if (!detail) return;

          closeDetail();

          void handleEdit(detail);

        })}

      />

    </>

  );

};



export default MoldMaintenanceItemsPage;


