import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProForm,
} from '@ant-design/pro-components';
import { App, Button, Form, Space, Spin, Typography } from 'antd';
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
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { qualityInspectionItemsApi } from '../../../services/quality-execution';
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
} from '../../equipment-management/shared/equipmentMasterDataDetail';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  QUALITY_INSPECTION_ITEM_LIST_PATH,
  qualityInspectionItemCreatePath,
  qualityInspectionItemEditPath,
} from './qualityInspectionItemPaths';
import {
  buildQualityInspectionItemPayloadFromForm,
  qualityInspectionItemToFormValues,
  type QualityInspectionItemRecord,
} from '../../../utils/qualityInspectionItemSnapshot';
import {
  defaultValueSpec,
  normalizeSamplingSpec,
  normalizeValueType,
} from '../../../types/inspectionStepSpec';
import { valueTypeOptions } from '../../../components/InspectionStepValueSpecFields';
import { InspectionSamplingTypeTag, InspectionValueTypeTag } from '../../../components/inspectionStepTableBadges';
import { QualityInspectionItemFormFields } from './QualityInspectionItemFormFields';

const P = 'app.kuaizhizao.quality.inspectionItem';
const RESOURCE = 'kuaizhizao:quality-management-inspection-items';

const QualityInspectionItemsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/inspection-items\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage = editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/inspection-items/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveFormPage = useLeaveFormTab(QUALITY_INSPECTION_ITEM_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const { message: messageApi } = App.useApp();
  const perms = useResourcePermissions(RESOURCE);
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<any>(null);
  const [form] = Form.useForm();
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);
  const [current, setCurrent] = useState<QualityInspectionItemRecord | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<QualityInspectionItemRecord | null>(null);
  const [createCodeSessionKey, setCreateCodeSessionKey] = useState(0);

  const typeLabelMap = useMemo(() => {
    const opts = valueTypeOptions(t);
    return Object.fromEntries(opts.map((o) => [o.value, o.label]));
  }, [t]);

  const handleCreate = useCallback(() => {
    navigate(qualityInspectionItemCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );

  const handleEdit = useCallback(
    (record: QualityInspectionItemRecord) => {
      if (!record.id) return;
      navigate(qualityInspectionItemEditPath(record.id));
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
      form.resetFields();
      form.setFieldsValue({
        value_type: 'boolean',
        value_spec: defaultValueSpec('boolean', t),
        sampling_type: 'full',
        sampling_spec: normalizeSamplingSpec(undefined),
        is_active: true,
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
        const loaded = (await qualityInspectionItemsApi.get(editRouteId)) as QualityInspectionItemRecord;
        setCurrent(loaded);
        form.resetFields();
        form.setFieldsValue(qualityInspectionItemToFormValues(loaded, t));
      } catch (error: unknown) {
        messageApi.error(error instanceof Error ? error.message : t('common.loadFailed'));
        leaveFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    form,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveFormPage,
    location.key,
    messageApi,
    t,
  ]);

  const handleDetail = useCallback(async (record: QualityInspectionItemRecord) => {
    if (!record.id) return;
    setDetailVisible(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const loaded = (await qualityInspectionItemsApi.get(record.id)) as QualityInspectionItemRecord;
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
      await qualityInspectionItemsApi.delete(Number(id));
    }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
  };

  const handleSubmit = async (values: Record<string, unknown>) => {
    setFormSubmitting(true);
    try {
      const payload = buildQualityInspectionItemPayloadFromForm(values, t);
      if (isEditPage && editRouteId) {
        await qualityInspectionItemsApi.update(editRouteId, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await qualityInspectionItemsApi.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void handleDetail({ id: editRouteId } as QualityInspectionItemRecord);
      }
      leaveFormPage();
    } finally {
      setFormSubmitting(false);
    }
  };

  const activeStatusValueEnum = useMemo(() => buildActiveStatusValueEnum(t), [t]);

  const formPageTitle = isCreatePage ? t(`${P}.create`) : t(`${P}.edit`);

  const formPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {formPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const detailBasicColumns = useMemo<ProDescriptionsItemProps<QualityInspectionItemRecord>[]>(
    () => [
      { title: t(`${P}.col.code`), dataIndex: 'item_code' },
      { title: t(`${P}.col.name`), dataIndex: 'item_name' },
      {
        title: t('app.kuaizhizao.quality.plans.stepSpec.valueType'),
        dataIndex: 'value_type',
        render: (_, record) => (
          <InspectionValueTypeTag
            valueType={record.value_type}
            label={typeLabelMap[normalizeValueType(record.value_type)]}
          />
        ),
      },
      {
        title: t('app.kuaizhizao.quality.plans.step.samplingType'),
        dataIndex: 'sampling_type',
        render: (_, record) => (
          <InspectionSamplingTypeTag samplingType={record.sampling_type || 'full'} t={t} />
        ),
      },
      { title: t('app.kuaizhizao.quality.plans.step.inspectionMethod'), dataIndex: 'inspection_method', span: 2 },
      { title: t('app.kuaizhizao.quality.plans.step.acceptanceCriteria'), dataIndex: 'acceptance_criteria', span: 2 },
      { title: t('common.remark'), dataIndex: 'remarks', span: 2 },
      buildIsActiveDescriptionColumn<QualityInspectionItemRecord>(t),
    ],
    [t, typeLabelMap],
  );

  const columns: ProColumns<QualityInspectionItemRecord>[] = useMemo(
    () =>
      alignProColumns<QualityInspectionItemRecord>(
        [
          {
            title: t('common.updatedAt'),
            dataIndex: 'updated_at_range',
            valueType: 'dateRange',
            hideInTable: true,
            formItemProps: formDateRangeFormItemProps,
          },
          {
            title: t('common.enabled'),
            dataIndex: 'is_active',
            valueType: 'select',
            valueEnum: activeStatusValueEnum,
            hideInTable: true,
          },
          {
            title: t(`${P}.col.code`),
            dataIndex: 'item_code',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            fixed: 'left',
            sorter: true,
          },
          {
            title: t(`${P}.col.name`),
            dataIndex: 'item_name',
            minWidth: 160,
            uniTableRemainderFlex: true,
            resizable: false,
            ellipsis: true,
            sorter: true,
          },
          {
            title: t('app.kuaizhizao.quality.plans.stepSpec.valueType'),
            dataIndex: 'value_type',
            width: 112,
            minWidth: 112,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, r) => (
              <InspectionValueTypeTag
                valueType={r.value_type}
                label={typeLabelMap[normalizeValueType(r.value_type)]}
              />
            ),
          },
          {
            title: t('app.kuaizhizao.quality.plans.step.samplingType'),
            dataIndex: 'sampling_type',
            width: 112,
            minWidth: 112,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, r) => <InspectionSamplingTypeTag samplingType={r.sampling_type || 'full'} t={t} />,
          },
          {
            title: t('common.enabled'),
            dataIndex: 'is_active',
            ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
            hideInSearch: true,
            render: (_, r) => renderIsActiveTag(t, r.is_active),
          },
          ...buildDocumentAuditColumns<QualityInspectionItemRecord>(t),
          {
            title: t('common.actions'),
            key: 'option',
            fixed: 'right',
            hideInSearch: true,
            render: (_, record) =>
              renderEquipmentMasterRowActions({
                record: { ...record, code: record.item_code, name: record.item_name, id: record.id },
                t,
                canRead: perms.canRead,
                canUpdate: perms.canUpdate,
                canDelete: perms.canDelete,
                onDetail: (row) => {
                  void handleDetail(row as QualityInspectionItemRecord);
                },
                onEdit: (row) => {
                  handleEdit(row as QualityInspectionItemRecord);
                },
                onDelete: (row) => {
                  if (row.id != null) {
                    void handleDelete([row.id]);
                  }
                },
              }),
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      ),
    [t, perms, activeStatusValueEnum, typeLabelMap, handleDetail, handleEdit],
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={formPageHeader}>
        <Spin spinning={formPageLoading || formSubmitting}>
          <div className="form-modal-content-inner">
            <ProForm
              formRef={formRef}
              form={form}
              grid={false}
              layout="vertical"
              submitter={false}
              onFinish={handleSubmit}
              onFinishFailed={({ errorFields }) => {
                const first = errorFields?.[0];
                const errText = first?.errors?.filter(Boolean)[0];
                messageApi.error(errText || t('components.layoutTemplates.formModal.checkFormHint'));
              }}
              scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
            >
              <QualityInspectionItemFormFields
                form={form}
                formRef={formRef}
                isCreate={isCreatePage}
                editingId={editRouteId}
                current={current}
                createCodeSessionKey={createCodeSessionKey}
              />
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<QualityInspectionItemRecord>
          headerTitle={t(`${P}.title`)}
          columnPersistenceId="apps.kuaizhizao.pages.quality-management.inspection-items-v2"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch
          pinnedTabsField={MASTER_DATA_PINNED_ACTIVE_FIELD}
          skipFuzzyPinyinClientFilter
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const listParams = resolveMasterDataListParams(searchFormValues, sort);
              const res = await qualityInspectionItemsApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
              });
              const { data, total } = normalizeEquipmentListResponse(res);
              return { data: data as QualityInspectionItemRecord[], success: true, total };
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
          deleteConfirmDescription={(count) => t('common.batchDeleteContent', { count })}
          onDelete={handleDelete}
          enableRowSelection={perms.canDelete}
        />
      </ListPageTemplate>

      <EquipmentMasterDetailDrawer
        open={detailVisible}
        loading={detailLoading}
        detail={detail ? { ...detail, code: detail.item_code, name: detail.item_name } : null}
        title={`${t(`${P}.detailTitle`)}${detail?.item_code ? ` - ${detail.item_code}` : ''}`}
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

export default QualityInspectionItemsPage;