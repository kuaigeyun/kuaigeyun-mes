/**
 * 质检方案管理页面
 *
 * 提供质检方案的 CRUD 功能，包括列表、新建、编辑、详情。
 * 支持检验步骤的拖拽排序、添加、删除。
 *
 * @author RiverEdge Team
 * @date 2026-02-26
 */

import React, { useRef, useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProForm,
  ProFormText,
  ProFormTextArea,
  ProFormItem,
  ProFormSwitch,
  ProFormDependency,
} from '@ant-design/pro-components';
import CodeField from '../../../../../components/code-field';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { ArrowLeftOutlined, DatabaseOutlined } from '@ant-design/icons';
import { App, Button, Table, Modal, Row, Col, Descriptions, Typography, Empty, Result, Space, Spin } from 'antd';
import { UniTable } from '../../../../../components/uni-table';
import { rowActionCopyCreate, rowActionKind } from '../../../../../components/uni-action';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { stackedPrimarySecondaryColumn, buildInspectionPlanStepsColumn, buildInspectionPlanTypeColumn } from '../components/qualityTableColumns';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
  DetailDrawerTemplate,
  DetailDrawerActions,
  useDetailDrawerDescriptionItems,
  DRAWER_CONFIG,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  INSPECTION_PLAN_LIST_PATH,
  inspectionPlanCreatePath,
  inspectionPlanEditPath,
  type InspectionPlanFormSeedState,
} from './inspectionPlanPaths';
import QualityInspectionItemsManageModal from '../inspection-items/QualityInspectionItemsManageModal';
import { inspectionPlanApi } from '../../../services/production';
import { InspectionPlanStepEditor, type InspectionPlanStepItem } from '../../../components/InspectionPlanStepEditor';
import { InspectionSamplingTypeTag, InspectionValueTypeTag } from '../../../components/inspectionStepTableBadges';
import { formatStepCriteriaDisplay, normalizeValueType, bumpPlanVersion, stepsFingerprint } from '../../../types/inspectionStepSpec';
import { valueTypeOptions } from '../../../components/InspectionStepValueSpecFields';
import { useTranslation } from 'react-i18next';
import { getQualityPlanTypeFallback, getQualityTypeText, resolveQualityPlanTypeShortCode } from '../components/qualityMeta';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import {
  buildInspectionPlanActiveValueEnum,
  buildInspectionPlanTypeValueEnum,
  INSPECTION_PLAN_PINNED_STATUS_FIELD,
  normalizeQualityImprovementListResponse,
  resolveInspectionPlanListParams,
} from '../../../utils/qualityImprovementListCore';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import {
  alignDescriptionColumns,
  alignProColumns,
  MASTER_DATA_DETAIL_BASIC_FIELD_RANK,
  SALES_DOC_LIST_FIELD_RANK,
} from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { renderMasterActiveTag } from '../../../../master-data/utils/masterListPresentation';
import { getAntdModal } from '../../../../../utils/antdAppApis';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';

const INSPECTION_PLAN_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_inspection_plans';

interface InspectionPlan {
  id?: number;
  uuid?: string;
  tenant_id?: number;
  plan_code?: string;
  plan_name?: string;
  plan_type?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  operation_id?: number;
  version?: string;
  is_active?: boolean;
  remarks?: string;
  created_at?: string;
  updated_at?: string;
  steps?: InspectionPlanStepItem[];
}

const INSPECTION_PLAN_RESOURCE = 'kuaizhizao:quality-management-inspection-plans';
const QUALITY_INSPECTION_ITEM_RESOURCE = 'kuaizhizao:quality-management-inspection-items';

const mapDetailSteps = (detail: InspectionPlan): InspectionPlanStepItem[] =>
  (detail.steps || []).map((s) => ({
    sequence: s.sequence ?? 0,
    step_key: s.step_key,
    inspection_item: s.inspection_item || '',
    inspection_method: s.inspection_method,
    acceptance_criteria: s.acceptance_criteria,
    value_type: s.value_type,
    value_spec: s.value_spec,
    sampling_type: (s.sampling_type as 'full' | 'sampling') || 'full',
    quality_standard_id: s.quality_standard_id,
    quality_inspection_item_id: s.quality_inspection_item_id,
    remarks: s.remarks,
  }));

const InspectionPlansPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { message: messageApi } = App.useApp();
  const editRouteMatch = location.pathname.match(/\/inspection-plans\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/inspection-plans/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveInspectionPlanFormPage = useLeaveFormTab(INSPECTION_PLAN_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const { canCreate, canRead, canUpdate, canDelete } = useResourcePermissions(INSPECTION_PLAN_RESOURCE);
  const qualityInspectionItemPerms = useResourcePermissions(QUALITY_INSPECTION_ITEM_RESOURCE);
  const actionRef = useRef<ActionType>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [inspectionItemsManageOpen, setInspectionItemsManageOpen] = useState(false);
  const planTypeOptions = useMemo(() => getQualityPlanTypeFallback(t), [t]);
  const planTypeValueEnum = useMemo(() => buildInspectionPlanTypeValueEnum(t), [t]);
  const planActiveValueEnum = useMemo(() => buildInspectionPlanActiveValueEnum(t), [t]);
  const stepValueTypeLabels = useMemo(() => {
    return Object.fromEntries(valueTypeOptions(t).map((o) => [o.value, o.label]));
  }, [t]);

  const [isCopyCreate, setIsCopyCreate] = useState(false);
  const [currentPlan, setCurrentPlan] = useState<InspectionPlan | null>(null);
  const [steps, setSteps] = useState<InspectionPlanStepItem[]>([]);
  const [stepsBaseline, setStepsBaseline] = useState('');
  const formRef = useRef<any>(null);
  const isEdit = isEditPage;
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);

  const [drawerVisible, setDrawerVisible] = useState(false);
  const [planDetail, setPlanDetail] = useState<InspectionPlan | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailPlanId, setDetailPlanId] = useState<number | null>(null);

  const {
    customFields: planFormCustomFields,
    customFieldValues: planFormCustomFieldValues,
    loadFieldValues: loadPlanFormFieldValues,
    extractFormValues: extractPlanFormValues,
    saveCustomFieldValues: savePlanCustomFieldValues,
    resetFieldValues: resetPlanFormFieldValues,
  } = useCustomFields({
    tableName: INSPECTION_PLAN_CUSTOM_FIELD_TABLE,
    loadWhenOpen: true,
    open: isFormPage,
  });

  const {
    customFields: planListCustomFields,
    generateCustomFieldColumns: generatePlanCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichPlanRecordsWithCustomFields,
    customFieldValues: planDetailCustomFieldValues,
    loadFieldValuesForDetail: loadPlanFieldValuesForDetail,
    resetDetailFieldValues: resetPlanDetailFieldValues,
  } = useCustomFieldsForList<InspectionPlan>({ tableName: INSPECTION_PLAN_CUSTOM_FIELD_TABLE });

  /** 列表页 URL 含 operationId 时跳转新建 Tab（仅首次） */
  const hasAutoOpenedRef = useRef(false);
  useEffect(() => {
    if (isFormPage || hasAutoOpenedRef.current) return;
    const operationId = searchParams.get('operationId');
    if (operationId) {
      hasAutoOpenedRef.current = true;
      navigate(
        inspectionPlanCreatePath(
          new URLSearchParams({ operationId }).toString(),
        ),
      );
    }
  }, [isFormPage, navigate, searchParams]);

  const handleCreate = () => {
    navigate(inspectionPlanCreatePath());
  };
  useNewShortcut(isFormPage ? undefined : () => {
    handleCreate();
  });
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.quality.plans.createButton')),
    [t],
  );

  const handleEdit = (record: InspectionPlan) => {
    if (record.id == null) return;
    navigate(inspectionPlanEditPath(record.id));
  };

  const handleCopyCreate = async (record: InspectionPlan) => {
    if (record.id == null) return;
    try {
      const detail = await inspectionPlanApi.get(record.id.toString());
      const stepItems = mapDetailSteps(detail);
      const copySuffix = t('app.kuaizhizao.quality.plans.copySuffix');
      const baseName = (detail.plan_name || '').trim();
      const copiedName = baseName.endsWith(copySuffix) ? baseName : `${baseName} ${copySuffix}`.trim();
      navigate(inspectionPlanCreatePath(), {
        state: {
          isCopyCreate: true,
          inspectionPlanCopySteps: stepItems,
          inspectionPlanCopySeed: {
            plan_name: copiedName,
            plan_type: detail.plan_type,
            version: '1.0',
            is_active: detail.is_active,
            remarks: detail.remarks,
            operation_id: detail.operation_id,
          },
        } satisfies InspectionPlanFormSeedState,
      });
    } catch (error) {
      messageApi.error(t('app.kuaizhizao.quality.plans.messages.loadDetailFailed'));
    }
  };

  const loadPlanDetail = async (id: number) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const detail = await inspectionPlanApi.get(id.toString());
      setPlanDetail(detail);
      await loadPlanFieldValuesForDetail(id);
    } catch (error: any) {
      setDetailError(error?.message || t('app.kuaizhizao.quality.plans.messages.loadDetailFailed'));
      setPlanDetail((prev) => (prev?.id === id ? prev : null));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDetail = (record: InspectionPlan) => {
    if (record.id == null) return;
    setDetailPlanId(record.id);
    setDrawerVisible(true);
    setPlanDetail((prev) => (prev?.id === record.id ? prev : null));
    void loadPlanDetail(record.id);
  };

  const submitPlan = async (values: any) => {
    const { customData, standardValues } = extractPlanFormValues(values);
    const planCode =
      typeof standardValues.plan_code === 'string'
        ? standardValues.plan_code.trim()
        : standardValues.plan_code;
    const submitData = {
      ...standardValues,
      plan_code: planCode,
      material_id: null,
      material_code: null,
      material_name: null,
      steps: steps.map((s, i) => ({ ...s, sequence: i })),
    };

    if (isEditPage && currentPlan?.id) {
      await inspectionPlanApi.update(currentPlan.id.toString(), submitData);
      await savePlanCustomFieldValues(currentPlan.id, customData);
      messageApi.success(t('app.kuaizhizao.quality.plans.messages.updateSuccess'));
    } else {
      const created = await inspectionPlanApi.create(submitData);
      if (created?.id != null) {
        await savePlanCustomFieldValues(created.id, customData);
      }
      messageApi.success(t('app.kuaizhizao.quality.plans.messages.createSuccess'));
    }
    leaveInspectionPlanFormPage();
    setIsCopyCreate(false);
    setCurrentPlan(null);
    setSteps([]);
    setStepsBaseline('');
    formRef.current?.resetFields();
    resetPlanFormFieldValues();
    actionRef.current?.reload();
  };

  const handleSubmit = async (values: any): Promise<void> => {
    try {
      const stepsChanged = isEditPage && stepsFingerprint(steps) !== stepsBaseline;
      if (stepsChanged) {
        const nextVersion = bumpPlanVersion(values.version || currentPlan?.version);
        getAntdModal().confirm({
          title: t('app.kuaizhizao.quality.plans.versionBump.title'),
          content: t('app.kuaizhizao.quality.plans.versionBump.content', {
            from: values.version || currentPlan?.version || '1.0',
            to: nextVersion,
          }),
          okText: t('app.kuaizhizao.quality.plans.versionBump.confirm'),
          cancelText: t('common.cancel'),
          onOk: async () => {
            await submitPlan({ ...values, version: nextVersion });
          },
        });
        return;
      }
      await submitPlan(values);
    } catch (error: any) {
      messageApi.error(error.message || t('common.operationFailed'));
      throw error;
    }
  };

  const planTypeLabel = (planType: string | undefined) => getQualityTypeText(t, planType);

  const detailBaseColumns: ProDescriptionsItemProps<InspectionPlan>[] = useMemo(
    () =>
      alignDescriptionColumns(
        [
          {
            title: t('app.kuaizhizao.quality.plans.columns.planCode'),
            dataIndex: 'plan_code',
            render: (_, r) => (
              <Typography.Text copyable={{ text: String(r.plan_code ?? '') }}>{r.plan_code ?? '-'}</Typography.Text>
            ),
          },
          { title: t('app.kuaizhizao.quality.plans.columns.planName'), dataIndex: 'plan_name' },
          {
            title: t('app.kuaizhizao.quality.plans.columns.planType'),
            dataIndex: 'plan_type',
            render: (_, r) => getQualityTypeText(t, r?.plan_type),
          },
          { title: t('app.kuaizhizao.quality.plans.columns.version'), dataIndex: 'version' },
          {
            title: t('common.status'),
            dataIndex: 'is_active',
            render: (_, r) =>
              r
                ? renderMasterActiveTag(
                    t,
                    r.is_active,
                    'common.enabled',
                    'app.kuaizhizao.quality.plans.active.disabled',
                  )
                : '-',
          },
          {
            title: t('common.remark'),
            dataIndex: 'remarks',
            span: 2,
            render: (val) => val || '-',
          },
        ],
        MASTER_DATA_DETAIL_BASIC_FIELD_RANK,
      ),
    [t],
  );

  const columns: ProColumns<InspectionPlan>[] = useMemo(() => {
    const customFieldColumns = generatePlanCustomFieldColumns();
    return alignProColumns<InspectionPlan>([
      {
        title: t('app.kuaizhizao.quality.plans.columns.planCode'),
        dataIndex: 'plan_code',
        hideInTable: true,
        order: 10,
        fieldProps: { allowClear: true },
      },
      {
        title: t('app.kuaizhizao.quality.plans.columns.planName'),
        dataIndex: 'plan_name',
        hideInTable: true,
        order: 11,
        fieldProps: { allowClear: true },
      },
      {
        ...stackedPrimarySecondaryColumn<InspectionPlan>(
          t('app.kuaizhizao.quality.plans.columns.planStacked'),
          'planStacked',
          ['plan_name', 'planName'],
          ['plan_code', 'planCode'],
          { dataIndex: 'plan_name', fixed: 'left' },
        ),
        sorter: true,
        width: 240,
        minWidth: 240,
        uniTableKeepWidth: true,
        uniTablePrimaryFlex: false,
        resizable: false,
      },
      {
        title: t('app.kuaizhizao.quality.plans.columns.planType'),
        dataIndex: 'plan_type',
        hideInTable: true,
        order: 20,
        valueType: 'select',
        valueEnum: planTypeValueEnum,
        fieldProps: {
          showSearch: true,
          allowClear: true,
          options: planTypeOptions,
        },
      },
      buildInspectionPlanTypeColumn<InspectionPlan>(
        t,
        (_, record) => {
          if (!record) return '-';
          return planTypeLabel(record.plan_type);
        },
        { sorter: true },
      ),
      buildInspectionPlanStepsColumn<InspectionPlan>(t),
      {
        title: t('app.kuaizhizao.quality.plans.columns.version'),
        dataIndex: 'version',
        width: 80,
        minWidth: 80,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
      },
      ...buildDocumentAuditColumns<InspectionPlan>(t),
      ...customFieldColumns,
      {
        title: t('common.createdAt'),
        dataIndex: 'created_at_range',
        valueType: 'dateRange',
        hideInTable: true,
        order: 30,
        formItemProps: formDateRangeFormItemProps,
      },
      {
        title: t('common.updatedAt'),
        dataIndex: 'updated_at_range',
        valueType: 'dateRange',
        hideInTable: true,
        order: 31,
        formItemProps: formDateRangeFormItemProps,
      },
      {
        title: t('common.status'),
        dataIndex: 'is_active',
        hideInTable: true,
        order: 21,
        valueType: 'select',
        valueEnum: planActiveValueEnum,
        fieldProps: { allowClear: true },
      },
      {
        title: t('common.status'),
        dataIndex: 'is_active',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        sorter: true,
        fixed: 'right',
        hideInSearch: true,
        valueEnum: planActiveValueEnum,
        render: (_, record) =>
          renderMasterActiveTag(
            t,
            record.is_active,
            'common.enabled',
            'app.kuaizhizao.quality.plans.active.disabled',
          ),
      },
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => [
          canRead ? (
            <Button
              key="read"
              {...rowActionKind('read')}
              onClick={(e) => {
                e.stopPropagation();
                void handleDetail(record);
              }}
            />
          ) : null,
          canUpdate ? (
            <Button
              key="update"
              {...rowActionKind('update')}
              onClick={(e) => {
                e.stopPropagation();
                void handleEdit(record);
              }}
            />
          ) : null,
          canCreate ? (
            <Button
              key="copy-create"
              {...rowActionCopyCreate()}
              onClick={(e) => {
                e.stopPropagation();
                void handleCopyCreate(record);
              }}
            />
          ) : null,
        ],
      },
    ], SALES_DOC_LIST_FIELD_RANK);
  }, [
    canCreate,
    canRead,
    canUpdate,
    generatePlanCustomFieldColumns,
    planActiveValueEnum,
    planListCustomFields,
    planTypeOptions,
    planTypeValueEnum,
    t,
  ]);


  const applyInspectionPlanCreateDefaults = () => {
    formRef.current?.resetFields();
    const operationId = searchParams.get('operationId');
    if (operationId) {
      formRef.current?.setFieldsValue({
        plan_type: 'process',
        operation_id: parseInt(operationId, 10) || operationId,
      });
    }
  };

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      return;
    }
    if (isCreatePage) {
      const initKey = `create-${location.key}`;
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      setCurrentPlan(null);
      setStepsBaseline('');
      resetPlanFormFieldValues();
      const copyState = location.state as InspectionPlanFormSeedState | null;
      const isCopy = copyState?.isCopyCreate === true;
      setIsCopyCreate(isCopy);
      if (copyState?.inspectionPlanCopySteps) {
        setSteps(copyState.inspectionPlanCopySteps);
      } else {
        setSteps([]);
      }
      const seed = copyState?.inspectionPlanCopySeed;
      formRef.current?.resetFields();
      if (seed) {
        formRef.current?.setFieldsValue(seed);
      } else {
        applyInspectionPlanCreateDefaults();
      }
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setIsCopyCreate(false);
    setFormPageLoading(true);
    void (async () => {
      try {
        const detail = await inspectionPlanApi.get(editRouteId.toString());
        setCurrentPlan(detail);
        const stepItems = mapDetailSteps(detail);
        setSteps(stepItems);
        setStepsBaseline(stepsFingerprint(stepItems));
        const customFormValues = await loadPlanFormFieldValues(editRouteId);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          plan_code: detail.plan_code,
          plan_name: detail.plan_name,
          plan_type: detail.plan_type,
          version: detail.version,
          is_active: detail.is_active,
          remarks: detail.remarks,
          ...customFormValues,
        });
      } catch {
        messageApi.error(t('app.kuaizhizao.quality.plans.messages.loadDetailFailed'));
        leaveInspectionPlanFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveInspectionPlanFormPage,
    location.key,
    location.state,
    messageApi,
    resetPlanFormFieldValues,
    searchParams,
    t,
  ]);

  const inspectionPlanFormTitle = isCreatePage
    ? isCopyCreate
      ? t('app.kuaizhizao.quality.plans.modal.copyCreateTitle')
      : t('app.kuaizhizao.quality.plans.modal.createTitle')
    : t('app.kuaizhizao.quality.plans.modal.editTitle');

  const inspectionPlanFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveInspectionPlanFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {inspectionPlanFormTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveInspectionPlanFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderInspectionPlanFormFields = () => (
    <>
        <ProFormItem name="operation_id" hidden>
          <input type="hidden" />
        </ProFormItem>
        <Row gutter={16}>
          <ProFormDependency name={['plan_type']}>
            {({ plan_type }) => {
              const planTypeCode = resolveQualityPlanTypeShortCode(plan_type);
              return (
                <Col span={12}>
                  <CodeField
                    pageCode="kuaizhizao-quality-inspection-plan"
                    name="plan_code"
                    label={t('app.kuaizhizao.quality.plans.form.planCode')}
                    required
                    autoGenerateOnCreate={!isEdit && Boolean(planTypeCode)}
                    generateSessionKey={!isEdit && planTypeCode ? planTypeCode : undefined}
                    showGenerateButton={false}
                    documentId={isEdit ? currentPlan?.id : undefined}
                    context={{
                      plan_type: plan_type || '',
                      plan_type_code: planTypeCode,
                    }}
                  />
                </Col>
              );
            }}
          </ProFormDependency>
          <Col span={12}>
            <ProFormText
              name="plan_name"
              label={t('app.kuaizhizao.quality.plans.form.planName')}
              rules={[{ required: true, message: t('app.kuaizhizao.quality.plans.validation.requiredPlanName') }]}
              placeholder={t('app.kuaizhizao.quality.plans.placeholder.enterPlanName')}
            />
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <ProFormItem
              name="plan_type"
              label={t('app.kuaizhizao.quality.plans.form.planType')}
              extra={t('app.kuaizhizao.quality.plans.form.planTypeHint')}
              rules={[{ required: true, message: t('app.kuaizhizao.quality.plans.validation.requiredPlanType') }]}
            >
              <UniDropdown
                placeholder={t('app.kuaizhizao.quality.plans.placeholder.selectPlanType')}
                showSearch
                allowClear
                options={planTypeOptions}
                style={{ width: '100%' }}
              />
            </ProFormItem>
          </Col>
          <Col span={12}>
            <ProFormText
              name="version"
              label={t('app.kuaizhizao.quality.plans.form.version')}
              initialValue="1.0"
              extra={t('app.kuaizhizao.quality.plans.form.versionHint')}
            />
          </Col>
        </Row>

        <ProFormItem label={t('app.kuaizhizao.quality.plans.form.steps')} style={{ width: '100%' }}>
          <InspectionPlanStepEditor value={steps} onChange={setSteps} disabled={false} />
        </ProFormItem>

        <CustomFieldsFormSection
          customFields={planFormCustomFields}
          customFieldValues={planFormCustomFieldValues}
          gridColumns={2}
        />

        <Row gutter={16}>
          <Col span={24}>
            <ProFormTextArea
              name="remarks"
              label={t('common.remark')}
              placeholder={t('app.kuaizhizao.quality.plans.placeholder.optional')}
            />
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <ProFormSwitch name="is_active" label={t('app.kuaizhizao.quality.plans.form.isActive')} initialValue={true} />
          </Col>
        </Row>
    </>
  );

  const handleInspectionPlanFormFinish = async (values: Record<string, unknown>) => {
    setFormSubmitting(true);
    try {
      await handleSubmit(values);
    } finally {
      setFormSubmitting(false);
    }
  };

  if (isFormPage) {
    return (
      <>
        <DocumentFormPageLayout header={inspectionPlanFormPageHeader}>
          <Spin spinning={formPageLoading || formSubmitting}>
            <div className="form-modal-content-inner inspection-plan-modal">
              <ProForm
                formRef={formRef}
                grid={false}
                layout="vertical"
                submitter={false}
                onFinish={handleInspectionPlanFormFinish}
                onFinishFailed={({ errorFields }) => {
                  const first = errorFields?.[0];
                  const errText = first?.errors?.filter(Boolean)[0];
                  messageApi.error(
                    errText || t('components.layoutTemplates.formModal.checkFormHint'),
                  );
                }}
                scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
              >
                {renderInspectionPlanFormFields()}
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
      </>
    );
  }

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    detailBaseColumns, planDetail
  );

  return (
    <>
    <ListPageTemplate>
      <UniTable<InspectionPlan>
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('kuaizhizao.inspectionPlans')}
        headerTitle={t('app.kuaizhizao.quality.plans.pageTitle')}
        columnPersistenceId="apps.kuaizhizao.pages.quality-management.inspection-plans-cf-v1"
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        pinnedTabsField={INSPECTION_PLAN_PINNED_STATUS_FIELD}
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        request={async (params, sort, _filter, searchFormValues, meta) => {
          try {
            const pageSize = params.pageSize || 20;
            const skip = ((params.current || 1) - 1) * pageSize;
            const listParams = resolveInspectionPlanListParams(searchFormValues, sort);
            const response = await inspectionPlanApi.list({
              skip,
              limit: pageSize,
              include_steps: true,
              ...listParams,
            });
            const { data, total } = normalizeQualityImprovementListResponse(response);
            const rows = data as InspectionPlan[];
            const enriched =
              meta?.purpose === 'prefetch'
                ? rows
                : await enrichPlanRecordsWithCustomFields(rows);
            return { data: enriched, success: true, total };
          } catch {
            messageApi.error(t('app.kuaizhizao.quality.plans.messages.loadListFailed'));
            return { data: [], success: false, total: 0 };
          }
        }}
        showCreateButton
        createButtonText={createButtonLabel}
        onCreate={handleCreate}
        enableRowSelection={true}
        onRowSelectionChange={setSelectedRowKeys}
        onRow={(record) => ({
          onClick: () => void handleDetail(record),
          style: { cursor: 'pointer' },
        })}
        showDeleteButton={true}
        deleteButtonText={t('common.delete')}
        onDelete={async (keys) => {
          try {
            const ids = keys.map(Number);
            for (const id of keys) {
              await inspectionPlanApi.delete(String(id));
            }
            messageApi.success(t('app.kuaizhizao.quality.common.messages.deleteSuccess', { count: keys.length }));
            setSelectedRowKeys([]);
            if (planDetail?.id != null && ids.includes(planDetail.id)) {
              setDrawerVisible(false);
              setPlanDetail(null);
              setDetailError(null);
              setDetailPlanId(null);
            }
    actionRef.current?.reload();
          } catch (error: any) {
            messageApi.error(error.message || t('common.deleteFailed'));
          }
        }}
        deleteConfirmTitle={(count) => t('app.kuaizhizao.quality.plans.messages.deleteConfirm', { count })}
        toolBarActionsAfterDelete={
          qualityInspectionItemPerms.canRead
            ? [
                <Button
                  key="quality-inspection-items-manage"
                  icon={<DatabaseOutlined />}
                  onClick={() => setInspectionItemsManageOpen(true)}
                >
                  {t('app.kuaizhizao.quality.plans.manageInspectionItems')}
                </Button>,
              ]
            : undefined
        }
      />



      <DetailDrawerTemplate
        title={t('app.kuaizhizao.quality.plans.modal.detailTitle')}
        open={drawerVisible}
        onClose={() => {
          setDrawerVisible(false);
          setPlanDetail(null);
          setDetailError(null);
          setDetailPlanId(null);
          resetPlanDetailFieldValues();
        }}
        loading={detailLoading && !planDetail}
        size={DRAWER_CONFIG.STANDARD_WIDTH}
        extra={
          planDetail
            ? (
                <DetailDrawerActions
                  items={[
                    {
                      key: 'edit',
                      visible: true,
                      render: () => (
                        <Button
                          {...rowActionKind('update')}
                          size="small"
                          onClick={() => {
                            setDrawerVisible(false);
                            void handleEdit(planDetail);
                          }}
                        >
                          {t('common.edit')}
                        </Button>
                      ),
                    },
                    {
                      key: 'copy-create',
                      visible: canCreate,
                      render: () => (
                        <Button
                          {...rowActionCopyCreate()}
                          size="small"
                          onClick={() => {
                            setDrawerVisible(false);
                            void handleCopyCreate(planDetail);
                          }}
                        />
                      ),
                    },
                  ]}
                />
              )
            : null
        }
        plainBody={
          detailError && !planDetail && !detailLoading ? (
            <Result
              status="error"
              title={detailError}
              extra={
                detailPlanId != null ? (
                  <Button type="primary" onClick={() => void loadPlanDetail(detailPlanId)}>
                    {t('common.retry', { defaultValue: '重试' })}
                  </Button>
                ) : null
              }
            />
          ) : undefined
        }
        basic={
          planDetail ? (
            <>
              <Descriptions
                column={2}
                size="small"
                items={timeconfigBasicItems}
              />
              {hasCustomFieldsDetailContent(planListCustomFields, planDetailCustomFieldValues) ? (
                <div style={{ marginTop: 16 }}>
                  <CustomFieldsDetailSection
                    customFields={planListCustomFields}
                    customFieldValues={planDetailCustomFieldValues}
                  />
                </div>
              ) : null}
            </>
          ) : detailError && !detailLoading ? null : (
            <div style={{ minHeight: 80 }} />
          )
        }
        linesTitle={t('app.kuaizhizao.quality.common.sections.detailInfo')}
        lines={
          planDetail ? (
            planDetail.steps && planDetail.steps.length > 0 ? (
              <div style={{ overflowX: 'auto', overflowY: 'hidden' }}>
                <Table
                  style={{ minWidth: 720 }}
                  dataSource={planDetail.steps}
                  rowKey={(_, i) => `step-${i}`}
                  pagination={false}
                  size="small"
                  columns={[
                    {
                      title: t('app.kuaizhizao.quality.plans.step.sequence'),
                      key: 'index',
                      width: 60,
                      render: (_, __, i) => i + 1,
                    },
                    { title: t('app.kuaizhizao.quality.plans.step.inspectionItem'), dataIndex: 'inspection_item' },
                    {
                      title: t('app.kuaizhizao.quality.plans.stepSpec.valueType'),
                      dataIndex: 'value_type',
                      width: 96,
                      render: (v: string) => (
                        <InspectionValueTypeTag
                          valueType={v}
                          label={stepValueTypeLabels[normalizeValueType(v)] || v}
                        />
                      ),
                    },
                    { title: t('app.kuaizhizao.quality.plans.step.inspectionMethod'), dataIndex: 'inspection_method', width: 120 },
                    {
                      title: t('app.kuaizhizao.quality.plans.step.acceptanceCriteria'),
                      dataIndex: 'acceptance_criteria',
                      width: 150,
                      ellipsis: true,
                      render: (_v: string, row: InspectionPlanStepItem) =>
                        formatStepCriteriaDisplay(row, t) || '-',
                    },
                    {
                      title: t('app.kuaizhizao.quality.plans.step.samplingType'),
                      dataIndex: 'sampling_type',
                      width: 90,
                      render: (v: string) => <InspectionSamplingTypeTag samplingType={v} t={t} />,
                    },
                  ]}
                />
              </div>
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.quality.plans.detail.noSteps')} />
            )
          ) : null
        }
      />
    </ListPageTemplate>
    <QualityInspectionItemsManageModal
      open={inspectionItemsManageOpen}
      onClose={() => setInspectionItemsManageOpen(false)}
    />
    </>
  );
};

export default InspectionPlansPage;
