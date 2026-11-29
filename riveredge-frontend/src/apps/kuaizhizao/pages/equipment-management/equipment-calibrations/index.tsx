import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProForm,
  ProFormSelect,
  ProFormText,
  ProFormDatePicker,
  ProFormDependency,
  ProDescriptionsItemProps,
} from '@ant-design/pro-components';
import { App, Button, Descriptions, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { EQUIPMENT_DATE_FIELD_PROPS } from '../../../utils/equipmentFormFieldProps';
import { PlusOutlined } from '@ant-design/icons';
import { UniTable } from '../../../../../components/uni-table';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { NEW_SHORTCUT_HINT } from '../../../../../utils/globalNewShortcut';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
  DetailDrawerTemplate,
  DRAWER_CONFIG,
  useDetailDrawerDescriptionItems,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { rowActionKind } from '../../../../../components/uni-action';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import LineAttachmentsUpload from '../../../components/LineAttachmentsUpload';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { equipmentApi } from '../../../services/equipment';
import { useEquipmentDetailDrawer } from '../shared/equipmentMasterDataDetail';
import dayjs from 'dayjs';
import { formatDateTime } from '../../../../../utils/format';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  normalizeEquipmentListResponse,
  resolveAssetWorkflowListParams,
} from '../../../utils/equipmentListCore';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MEASURING_INSTRUMENT_NATURE } from '../measuring-instruments/measuringInstrumentConstants';
import {
  EQUIPMENT_CALIBRATION_LIST_PATH,
  equipmentCalibrationCreatePath,
} from './equipmentCalibrationPaths';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';

const RESOURCE = 'kuaizhizao:equipment-calibration';
const P = 'app.kuaizhizao.equipmentCalibration';

interface EquipmentCalibration {
  uuid?: string;
  equipment_uuid?: string;
  equipment_code?: string;
  equipment_name?: string;
  plan_type?: string;
  calibration_date?: string;
  result?: string;
  certificate_no?: string;
  expiry_date?: string;
  remark?: string;
  attachments?: Array<{ uid?: string; name?: string; url?: string }>;
  created_at?: string;
  updated_at?: string;
  created_by_name?: string;
  updated_by_name?: string;
}

const PLAN_TYPE_LABEL_KEYS: Record<string, string> = {
  internal: `${P}.planTypeInternal`,
  external: `${P}.planTypeExternal`,
};

const CALIBRATION_RESULT_LABEL_KEYS: Record<string, string> = {
  合格: `${P}.resultPass`,
  不合格: `${P}.resultFail`,
  限制使用: `${P}.resultConditional`,
};

const EquipmentCalibrationsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const isCreatePage = location.pathname.endsWith('/equipment-calibrations/new');
  const isFormPage = isCreatePage;
  const leaveEquipmentCalibrationFormPage = useLeaveFormTab(EQUIPMENT_CALIBRATION_LIST_PATH);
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
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const { open: drawerVisible, loading: detailLoading, detail, openDetail, closeDetail } =
    useEquipmentDetailDrawer<EquipmentCalibration>();
  const [equipmentOptions, setEquipmentOptions] = useState<{ label: string; value: string }[]>([]);

  const loadEquipmentOptions = useCallback(() => {
    return equipmentApi.list({ limit: 500, needs_calibration: true }).then((res: any) => {
      setEquipmentOptions(
        (res.items || []).map((item: any) => ({ label: `${item.code} - ${item.name}`, value: item.uuid })),
      );
    });
  }, []);

  useEffect(() => {
    if (!isFormPage) return;
    setFormPageLoading(true);
    void loadEquipmentOptions()
      .catch(() => {})
      .finally(() => setFormPageLoading(false));
  }, [isFormPage, loadEquipmentOptions]);

  useEffect(() => {
    if (!isCreatePage) {
      formPageInitRef.current = null;
      return;
    }
    const initKey = `create-${location.key}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    formRef.current?.resetFields();
    formRef.current?.setFieldsValue({
      calibration_date: dayjs(),
      result: '合格',
      plan_type: 'internal',
    });
  }, [isCreatePage, location.key]);

  const handleCreate = useCallback(() => {
    navigate(equipmentCalibrationCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );

  const handleDetail = useCallback(
    (record: EquipmentCalibration) => {
      if (!record.uuid) return;
      void openDetail(async () => record as EquipmentCalibration);
    },
    [openDetail],
  );

  const handleSubmit = async (values: any) => {
    setFormSubmitting(true);
    try {
      await equipmentApi.createCalibrationRecord({
        equipment_uuid: values.equipment_uuid,
        plan_type: values.plan_type || 'internal',
        calibration_date: values.calibration_date?.format?.('YYYY-MM-DD') || values.calibration_date,
        result: values.result,
        certificate_no: values.certificate_no,
        expiry_date: values.expiry_date?.format?.('YYYY-MM-DD') || values.expiry_date,
        remark: values.remark,
        attachments: normalizeDocumentAttachments(values.attachments),
      });
      messageApi.success(t(`${P}.saveSuccess`));
      actionRef.current?.reload();
      leaveEquipmentCalibrationFormPage();
    } catch (e: unknown) {
      messageApi.error(getApiErrorMessage(e, t('common.saveFailed')));
    } finally {
      setFormSubmitting(false);
    }
  };

  const planTypeOptions = useMemo(
    () => [
      { label: t(`${P}.planTypeInternal`), value: 'internal' },
      { label: t(`${P}.planTypeExternal`), value: 'external' },
    ],
    [t],
  );

  const resultOptions = useMemo(
    () => [
      { label: t(`${P}.resultPass`), value: '合格' },
      { label: t(`${P}.resultFail`), value: '不合格' },
      { label: t(`${P}.resultConditional`), value: '限制使用' },
    ],
    [t],
  );

  const detailColumns = useMemo<ProDescriptionsItemProps<EquipmentCalibration>[]>(
    () => [
      { title: t(`${P}.colEquipmentCode`), dataIndex: 'equipment_code' },
      { title: t(`${P}.colEquipmentName`), dataIndex: 'equipment_name' },
      {
        title: t(`${P}.colPlanType`),
        dataIndex: 'plan_type',
        render: (_, r) => {
          const key = r.plan_type ? PLAN_TYPE_LABEL_KEYS[r.plan_type] : undefined;
          return key ? t(key) : r.plan_type || '-';
        },
      },
      {
        title: t(`${P}.colCalibrationDate`),
        dataIndex: 'calibration_date',
        render: (_, r) => (r.calibration_date ? formatDateTime(r.calibration_date, 'YYYY-MM-DD') : '-'),
      },
      {
        title: t(`${P}.colResult`),
        dataIndex: 'result',
        render: (_, r) => {
          const color = r.result === '合格' ? 'success' : r.result === '不合格' ? 'error' : 'warning';
          const labelKey = r.result ? CALIBRATION_RESULT_LABEL_KEYS[r.result] : undefined;
          return <MarkerTag color={color}>{labelKey ? t(labelKey) : r.result || '-'}</MarkerTag>;
        },
      },
      { title: t(`${P}.colCertificateNo`), dataIndex: 'certificate_no' },
      {
        title: t(`${P}.colExpiryDate`),
        dataIndex: 'expiry_date',
        render: (_, r) => (r.expiry_date ? formatDateTime(r.expiry_date, 'YYYY-MM-DD') : '-'),
      },
      { title: t('common.remark'), dataIndex: 'remark', span: 2 },
    ],
    [t],
  );

  const columns: ProColumns<EquipmentCalibration>[] = useMemo(
    () => [
      {
        title: t(`${P}.colCalibrationDate`),
        dataIndex: 'calibration_date_range',
        valueType: 'dateRange',
        hideInTable: true,
        formItemProps: formDateRangeFormItemProps,
        search: { order: 10 } as ProColumns['search'],
      },
      {
        title: t('common.updatedAt'),
        dataIndex: 'created_at_range',
        valueType: 'dateRange',
        hideInTable: true,
        formItemProps: formDateRangeFormItemProps,
        search: { order: 11 } as ProColumns['search'],
      },
      {
        title: t(`${P}.colEquipmentCode`),
        dataIndex: 'equipment_code',
        hideInTable: true,
        search: { order: 30 } as ProColumns['search'],
      },
      {
        title: t(`${P}.colEquipmentName`),
        dataIndex: 'equipment_name',
        minWidth: 200,
        uniTablePrimaryFlex: true,
        uniTableRemainderFlex: true,
        resizable: false,
        ellipsis: false,
        hideInSearch: true,
        render: (_, r) => (
          <UniTableStackedPrimaryCell
            primary={String(r.equipment_name ?? '') || '-'}
            secondary={String(r.equipment_code ?? '') || '-'}
          />
        ),
      },
      {
        title: t(`${P}.colCalibrationDate`),
        dataIndex: 'calibration_date',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => (r.calibration_date ? formatDateTime(r.calibration_date, 'YYYY-MM-DD') : '-'),
      },
      {
        title: t(`${P}.colPlanType`),
        dataIndex: 'plan_type',
        width: 88,
        minWidth: 88,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) => {
          const key = r.plan_type ? PLAN_TYPE_LABEL_KEYS[r.plan_type] : undefined;
          const label = key ? t(key) : r.plan_type || '-';
          return (
            <MarkerTag color={r.plan_type === 'external' ? 'processing' : 'default'}>
              {label}
            </MarkerTag>
          );
        },
      },
      {
        title: t(`${P}.colResult`),
        key: 'equipment_calibration_result',
        dataIndex: 'result',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => {
          const color = r.result === '合格' ? 'success' : r.result === '不合格' ? 'error' : 'warning';
          const labelKey = r.result ? CALIBRATION_RESULT_LABEL_KEYS[r.result] : undefined;
          return <MarkerTag color={color}>{labelKey ? t(labelKey) : r.result || '-'}</MarkerTag>;
        },
      },
      {
        title: t(`${P}.colCertificateNo`),
        dataIndex: 'certificate_no',
        width: 140,
        minWidth: 140,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => (
          <Typography.Text copyable={{ text: String(r.certificate_no ?? '') }} ellipsis>
            {r.certificate_no ?? '-'}
          </Typography.Text>
        ),
      },
      {
        title: t(`${P}.colExpiryDate`),
        dataIndex: 'expiry_date',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => (r.expiry_date ? formatDateTime(r.expiry_date, 'YYYY-MM-DD') : '-'),
      },
      {
        title: t('common.remark'),
        dataIndex: 'remark',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => (r.remark != null && r.remark !== '' ? String(r.remark) : '-'),
      },
      ...buildDocumentAuditColumns<EquipmentCalibration>(t),
      {
        title: t('common.actions'),
        key: 'option',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) =>
          perms.canRead
            ? [
                <Button key="detail" {...rowActionKind('read')} onClick={() => handleDetail(record)}>
                  {t('common.detail')}
                </Button>,
              ]
            : null,
      },
    ],
    [t, perms.canRead, handleDetail],
  );

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    detailColumns,
    detail,
    'equipment_calibration',
  );

  const equipmentCalibrationFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveEquipmentCalibrationFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {t(`${P}.createModal`)}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveEquipmentCalibrationFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderEquipmentCalibrationFormFields = () => (
    <>
      <ProFormSelect
        name="equipment_uuid"
        label={t(`${P}.formEquipment`)}
        options={equipmentOptions}
        showSearch
        rules={[{ required: true, message: t(`${P}.formEquipmentPlaceholder`) }]}
      />
      <ProFormSelect
        name="plan_type"
        label={t(`${P}.formPlanType`)}
        options={planTypeOptions}
        rules={[{ required: true, message: t(`${P}.formPlanTypeRequired`) }]}
      />
      <ProFormDatePicker
        name="calibration_date"
        label={t(`${P}.formCalibrationDate`)}
        {...EQUIPMENT_DATE_FIELD_PROPS}
        rules={[{ required: true }]}
      />
      <ProFormSelect name="result" label={t(`${P}.formResult`)} options={resultOptions} rules={[{ required: true }]} />
      <ProFormText name="certificate_no" label={t(`${P}.formCertificateNo`)} />
      <ProFormDependency name={['plan_type']}>
        {({ plan_type }) => (
          <ProFormDatePicker
            name="expiry_date"
            label={t(`${P}.formExpiryDate`)}
            {...EQUIPMENT_DATE_FIELD_PROPS}
            rules={
              plan_type === 'external'
                ? [{ required: true, message: t(`${P}.formExpiryDateRequiredExternal`) }]
                : undefined
            }
          />
        )}
      </ProFormDependency>
      <DocumentAttachmentsField category="equipment_calibration_attachments" />
      <ProFormText name="remark" label={t('common.remark')} />
    </>
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={equipmentCalibrationFormPageHeader}>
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
              {renderEquipmentCalibrationFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  if (!perms.canRead) return null;

  return (
    <>
    <ListPageTemplate>
      <UniTable<EquipmentCalibration>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.equipmentCalibrations)}
        headerTitle={t(`${P}.title`)}
        columnPersistenceId="apps.kuaizhizao.pages.equipment-management.equipment-calibrations-width-v4"
        actionRef={actionRef}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        rowKey="uuid"
        columns={alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK)}
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        onRow={(record) => ({
          onClick: () => perms.canRead && handleDetail(record),
          style: { cursor: perms.canRead ? 'pointer' : undefined },
        })}
        request={async (params, sort, _filter, searchFormValues) => {
          const listParams = resolveAssetWorkflowListParams(searchFormValues, sort, {
            docDateRangeKeys: ['calibration_date_range', 'calibrationDateRange'],
            docDateParamPrefix: 'calibration',
          });
          const res = await equipmentApi.listCalibrations({
            skip: ((params.current || 1) - 1) * (params.pageSize || 20),
            limit: params.pageSize || 20,
            equipment_uuid: params.equipment_uuid as string | undefined,
            exclude_equipment_nature: MEASURING_INSTRUMENT_NATURE,
            ...listParams,
          });
          const { data, total } = normalizeEquipmentListResponse(res);
          return { data: data as EquipmentCalibration[], success: true, total };
        }}
        toolBarRender={() =>
          perms.canCreate
            ? [
                <Button key="create" type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
                  {t(`${P}.createCalibration`) + NEW_SHORTCUT_HINT}
                </Button>,
              ]
            : []
        }
        pagination={{ defaultPageSize: 20 }}
      />
      </ListPageTemplate>

      <DetailDrawerTemplate
        title={`${t(`${P}.detailTitle`, { defaultValue: t('common.detail') })}${detail?.equipment_code ? ` - ${detail.equipment_code}` : ''}`}
        open={drawerVisible}
        loading={detailLoading}
        onClose={closeDetail}
        size={DRAWER_CONFIG.STANDARD_WIDTH}
        basic={
          detail ? (
            <Descriptions
              column={2}
              size="small"
              items={timeconfigBasicItems}
            />
          ) : undefined
        }
        supplementary={
          detail?.attachments?.length ? (
            <LineAttachmentsUpload
              category="equipment_calibration_attachments"
              value={detail.attachments}
              readOnly
            />
          ) : undefined
        }
        supplementaryTitle={t(`${P}.formAttachments`, { defaultValue: '附件' })}
      />
    </>
  );
};

export default EquipmentCalibrationsPage;
