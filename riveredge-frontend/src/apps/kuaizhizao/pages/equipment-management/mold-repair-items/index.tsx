import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useTranslation } from 'react-i18next';

import {

  ActionType,

  ProColumns,

  ProDescriptionsItemProps,

  ProForm,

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
  MOLD_REPAIR_ITEM_LIST_PATH,
  moldRepairItemCreatePath,
  moldRepairItemEditPath,
} from './moldRepairItemPaths';
import CodeField from '../../../../../components/code-field';

import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';

import { useNewShortcut } from '../../../../../hooks/useNewShortcut';

import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';

import { repairItemsApi } from '../../../services/moldOps';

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

const P = 'app.kuaizhizao.moldOps.repairItem';

const RESOURCE = 'kuaizhizao:mold-repair-item';


interface RepairItem {

  id?: number;

  code?: string;

  name?: string;

  fault_category?: string;

  requirement?: string;

  is_active?: boolean;

  updated_at?: string;

}



const MoldRepairItemsPage: React.FC = () => {

  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/mold-repair-items\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/mold-repair-items/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveMoldRepairItemFormPage = useLeaveFormTab(MOLD_REPAIR_ITEM_LIST_PATH);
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

  const [current, setCurrent] = useState<RepairItem | null>(null);
  const [createCodeSessionKey, setCreateCodeSessionKey] = useState(0);

  const {

    open: detailVisible,

    loading: detailLoading,

    detail,

    openDetail,

    closeDetail,

  } = useEquipmentDetailDrawer<RepairItem>();



  const handleCreate = useCallback(() => {
    navigate(moldRepairItemCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );

  const handleEdit = useCallback(
    (record: RepairItem) => {
      if (!record.id) return;
      navigate(moldRepairItemEditPath(record.id));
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
      formRef.current?.setFieldsValue({ is_active: true });
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void (async () => {
      try {
        const loaded = await repairItemsApi.get(editRouteId);
        setCurrent(loaded);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue(loaded);
      } catch (error: unknown) {
        messageApi.error(error instanceof Error ? error.message : t('common.loadFailed'));
        leaveMoldRepairItemFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveMoldRepairItemFormPage,
    location.key,
    messageApi,
    t,
  ]);



  const handleDetail = useCallback(

    async (record: RepairItem) => {

      if (!record.id) return;

      await openDetail(() => repairItemsApi.get(record.id));

    },

    [openDetail],

  );



  const handleDelete = async (keys: React.Key[]) => {
    for (const id of keys) {

          await repairItemsApi.delete(Number(id));

        }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
  };



  const handleSubmit = async (values: Record<string, unknown>) => {
    setFormSubmitting(true);
    try {
      if (isEditPage && editRouteId) {
        await repairItemsApi.update(editRouteId, values);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await repairItemsApi.create(values);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void openDetail(() => repairItemsApi.get(editRouteId));
      }
      leaveMoldRepairItemFormPage();
    } finally {
      setFormSubmitting(false);
    }
  };

  const moldRepairItemFormPageTitle = isCreatePage
    ? t(`${P}.createModal`)
    : t(`${P}.editModal`);

  const moldRepairItemFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveMoldRepairItemFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {moldRepairItemFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveMoldRepairItemFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderMoldRepairItemFormFields = () => (
    <Row gutter={16}>
      <Col span={12}>
        <CodeField
          key={
            isEditPage
              ? `mold-repair-item-code-edit-${current?.id ?? editRouteId ?? 'none'}`
              : `mold-repair-item-code-create-${createCodeSessionKey}`
          }
          pageCode="kuaizhizao-mold-repair-item"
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
        <ProFormText name="fault_category" label={t(`${P}.col.faultCategory`)} />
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



  const detailBasicColumns = useMemo<ProDescriptionsItemProps<RepairItem>[]>(

    () => [

      { title: t('common.code'), dataIndex: 'code' },

      { title: t('common.name'), dataIndex: 'name' },

      { title: t(`${P}.col.faultCategory`), dataIndex: 'fault_category' },

      { title: t(`${P}.col.requirement`), dataIndex: 'requirement', span: 2 },

      buildIsActiveDescriptionColumn<RepairItem>(t),

    ],

    [t],

  );



  const columns: ProColumns<RepairItem>[] = useMemo(() => alignProColumns<RepairItem>([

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
        title: t(`${P}.col.faultCategory`),
        dataIndex: 'fault_category',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) =>
          r.fault_category != null && r.fault_category !== '' ? String(r.fault_category) : '-',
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
      ...buildDocumentAuditColumns<RepairItem>(t),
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
      <DocumentFormPageLayout header={moldRepairItemFormPageHeader}>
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
              {renderMoldRepairItemFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (

    <>

      <ListPageTemplate>

        <UniTable<RepairItem>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.moldRepairItems)}

          headerTitle={t(`${P}.title`)}

          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.mold-repair-items-width-v2"

          actionRef={actionRef}

          rowKey="id"

          columns={columns}

          showAdvancedSearch={true}

          pinnedTabsField={MASTER_DATA_PINNED_ACTIVE_FIELD}

          skipFuzzyPinyinClientFilter

          request={async (params, sort, _filter, searchFormValues) => {

            try {

              const listParams = resolveMasterDataListParams(searchFormValues, sort);

              const res = await repairItemsApi.list({

                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),

                limit: params.pageSize,

                ...listParams,

              });

              const { data, total } = normalizeEquipmentListResponse(res);

              return { data: data as RepairItem[], success: true, total };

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

        extra={buildDetailDrawerEditExtra(t, Boolean(detail && perms.canUpdate), () => {

          if (!detail) return;

          closeDetail();

          void handleEdit(detail);

        })}

      />

    </>

  );

};



export default MoldRepairItemsPage;


