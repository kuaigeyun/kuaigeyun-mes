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
  PATROL_ROUTE_LIST_PATH,
  patrolRouteCreatePath,
  patrolRouteEditPath,
} from './patrolRoutePaths';
import { FormListDetailTable } from '../../../../../components/form-list-detail-table';
import CodeField from '../../../../../components/code-field';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { equipmentApi } from '../../../services/equipment';
import { inspectionSchemesApi, patrolRoutesApi } from '../../../services/equipmentOps';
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
} from '../shared/equipmentMasterDataDetail';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';

const P = 'app.kuaizhizao.equipmentOps.patrolRoute';
const RESOURCE = 'kuaizhizao:equipment-patrol-route';

interface RouteStep {
  sort_order?: number;
  equipment_id?: number;
  scheme_id?: number;
  equipment_code?: string;
  equipment_name?: string;
}

interface PatrolRoute {
  id?: number;
  code?: string;
  name?: string;
  workshop_name?: string;
  description?: string;
  is_active?: boolean;
  steps?: RouteStep[];
  updated_at?: string;
}

const PatrolRoutesPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/patrol-routes\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/patrol-routes/new');
  const isFormPage = isCreatePage || isEditPage;
  const leavePatrolRouteFormPage = useLeaveFormTab(PATROL_ROUTE_LIST_PATH);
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
  const [current, setCurrent] = useState<PatrolRoute | null>(null);
  const [equipmentOptions, setEquipmentOptions] = useState<{ label: string; value: number }[]>([]);
  const [schemeOptions, setSchemeOptions] = useState<{ label: string; value: number }[]>([]);
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<PatrolRoute | null>(null);
  const [createCodeSessionKey, setCreateCodeSessionKey] = useState(0);

  const loadOptions = async () => {
    const [eqRes, schRes] = await Promise.all([
      equipmentApi.list({ limit: 1000 }),
      inspectionSchemesApi.list({ limit: 1000, is_active: true }),
    ]);
    setEquipmentOptions(
      (eqRes.items ?? []).map((eq: { id: number; code: string; name: string }) => ({
        label: `${eq.code} - ${eq.name}`,
        value: eq.id,
      })),
    );
    setSchemeOptions(
      (schRes.items ?? []).map((s: { id: number; code: string; name: string }) => ({
        label: `${s.code} - ${s.name}`,
        value: s.id,
      })),
    );
  };

  const handleCreate = useCallback(() => {
    navigate(patrolRouteCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );

  const handleEdit = useCallback(
    (record: PatrolRoute) => {
      if (!record.id) return;
      navigate(patrolRouteEditPath(record.id));
    },
    [navigate],
  );

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      return;
    }
    void loadOptions();
    if (isCreatePage) {
      const initKey = `create-${location.key}`;
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      setCurrent(null);
      setCreateCodeSessionKey((k) => k + 1);
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({
        is_active: true,
        steps: [{ sort_order: 0 }],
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
        const loaded = await patrolRoutesApi.get(editRouteId);
        setCurrent(loaded);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          ...loaded,
          steps: (loaded.steps ?? []).map((s: RouteStep, i: number) => ({
            equipment_id: s.equipment_id,
            scheme_id: s.scheme_id,
            sort_order: s.sort_order ?? i,
          })),
        });
      } catch (error: unknown) {
        messageApi.error(error instanceof Error ? error.message : t('common.loadFailed'));
        leavePatrolRouteFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leavePatrolRouteFormPage,
    location.key,
    messageApi,
    t,
  ]);

  const handleDetail = useCallback(async (record: PatrolRoute) => {
    if (!record.id) return;
    setDetailVisible(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const loaded = await patrolRoutesApi.get(record.id);
      setDetail(loaded);
    } catch (error: unknown) {
      messageApi.error(error instanceof Error ? error.message : t('common.loadFailed'));
      setDetailVisible(false);
    } finally {
      setDetailLoading(false);
    }
  }, [messageApi, t]);

  const closeDetail = () => {
    setDetailVisible(false);
    setDetail(null);
  };

  const handleDelete = async (keys: React.Key[]) => {
    for (const id of keys) {
          await patrolRoutesApi.delete(Number(id));
        }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
  };

  const handleSubmit = async (values: Record<string, unknown>) => {
    const payload = {
      ...values,
      steps: ((values.steps as RouteStep[]) ?? []).map((s, i) => ({
        equipment_id: s.equipment_id,
        scheme_id: s.scheme_id,
        sort_order: s.sort_order ?? i,
      })),
    };
    setFormSubmitting(true);
    try {
      if (isEditPage && editRouteId) {
        await patrolRoutesApi.update(editRouteId, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await patrolRoutesApi.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void handleDetail({ id: editRouteId });
      }
      leavePatrolRouteFormPage();
    } finally {
      setFormSubmitting(false);
    }
  };

  const patrolRouteFormPageTitle = isCreatePage ? t(`${P}.createModal`) : t(`${P}.editModal`);

  const patrolRouteFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leavePatrolRouteFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {patrolRouteFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leavePatrolRouteFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderPatrolRouteFormFields = () => (
    <>
      <Row gutter={16}>
        <Col span={12}>
          <CodeField
            key={
              isEditPage
                ? `patrol-route-code-edit-${current?.id ?? editRouteId ?? 'none'}`
                : `patrol-route-code-create-${createCodeSessionKey}`
            }
            pageCode="kuaizhizao-equipment-patrol-route"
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
          <ProFormText name="workshop_name" label={t(`${P}.col.workshop`)} />
        </Col>
      </Row>
      <FormListDetailTable
        name="steps"
        label={t(`${P}.form.steps`)}
        addButtonText={t(`${P}.form.addStep`)}
        defaultRow={{ sort_order: 0 }}
        bulkAdd={{
          title: t('common.bulkAddPickTitle', { item: t(`${P}.form.equipment`) }),
          options: equipmentOptions,
          valueField: 'equipment_id',
        }}
        columns={[
          {
            title: t(`${P}.form.equipment`),
            key: 'equipment_id',
            render: (field) => (
              <ProFormSelect
                name={[field.name, 'equipment_id']}
                options={equipmentOptions}
                rules={[{ required: true }]}
                showSearch
                formItemProps={{ noStyle: true }}
                fieldProps={{ style: { width: '100%' }, placeholder: t('common.select') }}
              />
            ),
          },
          {
            title: t(`${P}.form.scheme`),
            key: 'scheme_id',
            render: (field) => (
              <ProFormSelect
                name={[field.name, 'scheme_id']}
                options={schemeOptions}
                showSearch
                allowClear
                formItemProps={{ noStyle: true }}
                fieldProps={{ style: { width: '100%' }, placeholder: t('common.select') }}
              />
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

  const detailBasicColumns = useMemo<ProDescriptionsItemProps<PatrolRoute>[]>(
    () => [
      { title: t('common.code'), dataIndex: 'code' },
      { title: t('common.name'), dataIndex: 'name' },
      { title: t(`${P}.col.workshop`), dataIndex: 'workshop_name' },
      { title: t('common.remark'), dataIndex: 'description', span: 2 },
      buildIsActiveDescriptionColumn<PatrolRoute>(t),
    ],
    [t],
  );

  const detailStepColumns = useMemo<ColumnsType<RouteStep>>(
    () => [
      { title: t(`${P}.form.sortOrder`), dataIndex: 'sort_order', width: 80, align: 'right' },
      {
        title: t(`${P}.form.equipment`),
        key: 'equipment',
        render: (_, row) => {
          if (row.equipment_code || row.equipment_name) {
            return `${row.equipment_code ?? '-'} - ${row.equipment_name ?? '-'}`;
          }
          return row.equipment_id ?? '-';
        },
      },
      {
        title: t(`${P}.form.scheme`),
        dataIndex: 'scheme_id',
        render: (value) => value ?? '-',
      },
    ],
    [t],
  );

  const columns: ProColumns<PatrolRoute>[] = useMemo(() => alignProColumns<PatrolRoute>([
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
      },
      {
        title: t('common.name'),
        dataIndex: 'name',
        minWidth: 160,
        uniTablePrimaryFlex: true,
        uniTableRemainderFlex: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => (r.name != null && r.name !== '' ? String(r.name) : '-'),
      },
      {
        title: t(`${P}.col.workshop`),
        dataIndex: 'workshop_name',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => (r.workshop_name != null && r.workshop_name !== '' ? String(r.workshop_name) : '-'),
      },
      {
        title: t(`${P}.col.stepCount`),
        key: 'step_count',
        dataIndex: 'steps',
        width: 90,
        minWidth: 90,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => r.steps?.length ?? 0,
      },
      {
        title: t('common.enabled'),
        dataIndex: 'is_active',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => renderIsActiveTag(t, r.is_active),
      },
      ...buildDocumentAuditColumns<PatrolRoute>(t),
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
      <DocumentFormPageLayout header={patrolRouteFormPageHeader}>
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
              {renderPatrolRouteFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<PatrolRoute>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.patrolRoutes)}
          headerTitle={t(`${P}.title`)}
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.patrol-routes-width-v2"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch={true}
          pinnedTabsField={MASTER_DATA_PINNED_ACTIVE_FIELD}
          skipFuzzyPinyinClientFilter
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const listParams = resolveMasterDataListParams(searchFormValues, sort);
              const res = await patrolRoutesApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
              });
              const { data, total } = normalizeEquipmentListResponse(res);
              return { data: data as PatrolRoute[], success: true, total };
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
        linesTitle={t(`${P}.form.steps`)}
        lines={
          <MasterDataLinesTable
            rows={detail?.steps ?? []}
            columns={detailStepColumns}
            rowKey={(row) => String(row.equipment_id ?? row.sort_order ?? '')}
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

export default PatrolRoutesPage;
