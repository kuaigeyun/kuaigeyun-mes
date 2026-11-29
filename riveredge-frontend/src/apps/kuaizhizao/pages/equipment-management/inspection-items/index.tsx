import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProForm,
  ProFormDependency,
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
  INSPECTION_ITEM_LIST_PATH,
  inspectionItemCreatePath,
  inspectionItemEditPath,
} from './inspectionItemPaths';
import CodeField from '../../../../../components/code-field';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { inspectionItemsApi } from '../../../services/equipmentOps';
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
  buildInspectionItemImportTemplate,
  inspectionItemExportColumns,
} from '../shared/equipmentMasterImportTemplates';

const P = 'app.kuaizhizao.equipmentOps.inspectionItem';
const RESOURCE = 'kuaizhizao:equipment-inspection-item';

function normalizeInspectionItemSubmitValues(values: Record<string, unknown>): Record<string, unknown> {
  const valueType = String(values.value_type || 'boolean').toLowerCase();
  if (valueType === 'numeric') {
    return values;
  }
  return {
    ...values,
    unit: null,
    numeric_min: null,
    numeric_max: null,
  };
}

interface InspectionItem {
  id?: number;
  code?: string;
  name?: string;
  requirement?: string;
  method?: string;
  judgment_standard?: string;
  value_type?: string;
  unit?: string;
  numeric_min?: number;
  numeric_max?: number;
  is_active?: boolean;
  updated_at?: string;
}

const InspectionItemsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/inspection-items\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/inspection-items/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveInspectionItemFormPage = useLeaveFormTab(INSPECTION_ITEM_LIST_PATH);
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
  const [current, setCurrent] = useState<InspectionItem | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<InspectionItem | null>(null);
  const [createCodeSessionKey, setCreateCodeSessionKey] = useState(0);

  const handleCreate = useCallback(() => {
    navigate(inspectionItemCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );

  const handleEdit = useCallback(
    (record: InspectionItem) => {
      if (!record.id) return;
      navigate(inspectionItemEditPath(record.id));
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
      formRef.current?.setFieldsValue({ value_type: 'boolean', is_active: true });
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void (async () => {
      try {
        const loaded = await inspectionItemsApi.get(editRouteId);
        setCurrent(loaded);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({ ...loaded });
      } catch (error: unknown) {
        messageApi.error(error instanceof Error ? error.message : t('common.loadFailed'));
        leaveInspectionItemFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveInspectionItemFormPage,
    location.key,
    messageApi,
    t,
  ]);

  const handleDetail = useCallback(async (record: InspectionItem) => {
    if (!record.id) return;
    setDetailVisible(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const loaded = await inspectionItemsApi.get(record.id);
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
          await inspectionItemsApi.delete(Number(id));
        }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
  };

  const handleSubmit = async (values: Record<string, unknown>) => {
    setFormSubmitting(true);
    try {
      const payload = normalizeInspectionItemSubmitValues(values);
      if (isEditPage && editRouteId) {
        await inspectionItemsApi.update(editRouteId, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await inspectionItemsApi.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void handleDetail({ id: editRouteId });
      }
      leaveInspectionItemFormPage();
    } finally {
      setFormSubmitting(false);
    }
  };

  const inspectionItemFormPageTitle = isCreatePage
    ? t(`${P}.createModal`)
    : t(`${P}.editModal`);

  const inspectionItemFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveInspectionItemFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {inspectionItemFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveInspectionItemFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderInspectionItemFormFields = () => (
    <>
      <Row gutter={16}>
        <Col span={12}>
          <CodeField
            key={
              isEditPage
                ? `inspection-item-code-edit-${current?.id ?? editRouteId ?? 'none'}`
                : `inspection-item-code-create-${createCodeSessionKey}`
            }
            pageCode="kuaizhizao-equipment-inspection-item"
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
          <ProFormSelect
            name="value_type"
            label={t(`${P}.col.valueType`)}
            options={[
              { label: t(`${P}.valueType.boolean`), value: 'boolean' },
              { label: t(`${P}.valueType.numeric`), value: 'numeric' },
              { label: t(`${P}.valueType.text`), value: 'text' },
            ]}
            fieldProps={{
              onChange: (nextType: string) => {
                if (nextType !== 'numeric') {
                  formRef.current?.setFieldsValue({
                    unit: undefined,
                    numeric_min: undefined,
                    numeric_max: undefined,
                  });
                }
              },
            }}
          />
        </Col>
      </Row>
      <ProFormDependency name={['value_type']}>
        {({ value_type: valueType }) => {
          if (String(valueType || 'boolean').toLowerCase() !== 'numeric') {
            return null;
          }
          return (
            <Row gutter={16}>
              <Col span={12}>
                <ProFormText name="unit" label={t('common.unit')} />
              </Col>
              <Col span={12}>
                <ProFormDigit name="numeric_min" label={t(`${P}.col.numericMin`)} />
              </Col>
              <Col span={12}>
                <ProFormDigit name="numeric_max" label={t(`${P}.col.numericMax`)} />
              </Col>
            </Row>
          );
        }}
      </ProFormDependency>
      <Row gutter={16}>
        <Col span={24}>
          <ProFormTextArea name="method" label={t(`${P}.col.method`)} fieldProps={{ rows: 2 }} />
        </Col>
        <Col span={24}>
          <ProFormTextArea
            name="judgment_standard"
            label={t(`${P}.col.judgmentStandard`)}
            fieldProps={{ rows: 2 }}
          />
        </Col>
        <Col span={24}>
          <ProFormTextArea name="requirement" label={t(`${P}.col.requirement`)} />
        </Col>
        <Col span={24}>
          <ProFormSwitch name="is_active" label={t('common.enabled')} />
        </Col>
      </Row>
    </>
  );

  const activeStatusValueEnum = useMemo(() => buildActiveStatusValueEnum(t), [t]);

  const importTemplate = useMemo(() => buildInspectionItemImportTemplate(t), [t]);
  const exportColumns = useMemo(() => inspectionItemExportColumns(t), [t]);
  const handleImport = useMemo(
    () =>
      createMasterCrudImportHandler({
        t,
        messageApi,
        actionRef,
        api: inspectionItemsApi,
        template: importTemplate,
        importTitle: t(`${P}.title`),
        importEmptyKey: `${P}.importEmpty`,
        importNoRowsKey: `${P}.importNoRows`,
        importHeaderMissingNameKey: `${P}.importHeaderMissingName`,
        mapRow: (cellAt) => {
          const code = cellAt('code');
          const name = cellAt('name');
          if (!code || !name) return null;
          const valueType = parseInspectionValueType(cellAt('value_type') || 'boolean');
          const isActive = parseImportActiveFlag(cellAt('is_active'));
          const payload: Record<string, unknown> = {
            code,
            name,
            value_type: valueType,
            unit: cellAt('unit') || null,
            numeric_min: parseImportNumber(cellAt('numeric_min')),
            numeric_max: parseImportNumber(cellAt('numeric_max')),
            method: cellAt('method') || null,
            judgment_standard: cellAt('judgment_standard') || null,
            requirement: cellAt('requirement') || null,
          };
          if (valueType !== 'numeric') {
            payload.unit = null;
            payload.numeric_min = null;
            payload.numeric_max = null;
          }
          if (isActive !== undefined) payload.is_active = isActive;
          return payload;
        },
      }),
    [t, messageApi, importTemplate],
  );
  const handleExport = useMemo(
    () =>
      createMasterCrudExportHandler<InspectionItem>({
        t,
        messageApi,
        api: inspectionItemsApi,
        fileName: t(`${P}.exportFileName`),
        columns: exportColumns,
      }),
    [t, messageApi, exportColumns],
  );

  const detailBasicColumns = useMemo<ProDescriptionsItemProps<InspectionItem>[]>(
    () => [
      { title: t('common.code'), dataIndex: 'code' },
      { title: t('common.name'), dataIndex: 'name' },
      {
        title: t(`${P}.col.valueType`),
        dataIndex: 'value_type',
        render: (_, record) => t(`${P}.valueType.${record.value_type || 'boolean'}`, record.value_type || '-'),
      },
      { title: t('common.unit'), dataIndex: 'unit' },
      { title: t(`${P}.col.numericMin`), dataIndex: 'numeric_min' },
      { title: t(`${P}.col.numericMax`), dataIndex: 'numeric_max' },
      { title: t(`${P}.col.method`), dataIndex: 'method', span: 2 },
      { title: t(`${P}.col.judgmentStandard`), dataIndex: 'judgment_standard', span: 2 },
      { title: t(`${P}.col.requirement`), dataIndex: 'requirement', span: 2 },
      buildIsActiveDescriptionColumn<InspectionItem>(t),
    ],
    [t],
  );

  const columns: ProColumns<InspectionItem>[] = useMemo(() => alignProColumns<InspectionItem>([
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
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
        hideInSearch: true,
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
        title: t('common.unit'),
        dataIndex: 'unit',
        width: 80,
        minWidth: 80,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => {
          const unit = r.unit;
          if (unit == null || unit === '') return '-';
          return typeof unit === 'string' || typeof unit === 'number' ? String(unit) : '-';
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
      ...buildDocumentAuditColumns<InspectionItem>(t),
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
              handleEdit(row);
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
      <DocumentFormPageLayout header={inspectionItemFormPageHeader}>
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
              {renderInspectionItemFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<InspectionItem>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.inspectionItems)}
          headerTitle={t(`${P}.title`)}
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.inspection-items-abc-r10-v1"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch={true}
          pinnedTabsField={MASTER_DATA_PINNED_ACTIVE_FIELD}
          skipFuzzyPinyinClientFilter
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const listParams = resolveMasterDataListParams(searchFormValues, sort);
              const res = await inspectionItemsApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
              });
              const { data, total } = normalizeEquipmentListResponse(res);
              return { data: data as InspectionItem[], success: true, total };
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
          if (!detail?.id) return;
          closeDetail();
          handleEdit(detail);
        })}
      />
    </>
  );
};

export default InspectionItemsPage;
