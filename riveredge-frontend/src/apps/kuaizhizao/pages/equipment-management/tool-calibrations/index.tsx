/**
 * 工装校准记录页面
 *
 * 展示全量工装校准记录，支持新建校准记录。
 */

import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProForm,
  ProFormSelect,
  ProFormText,
  ProFormDatePicker,
  ProDescriptionsItemProps,
} from '@ant-design/pro-components';
import { App, Button, Col, Descriptions, Row, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined, PlusOutlined } from '@ant-design/icons';
import { EQUIPMENT_DATE_FIELD_PROPS } from '../../../utils/equipmentFormFieldProps';
import { MarkerTag } from '../../../../../constants/statusBadges';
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
import { TOOL_CALIBRATION_LIST_PATH, toolCalibrationCreatePath } from './toolCalibrationPaths';
import { rowActionKind } from '../../../../../components/uni-action';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import LineAttachmentsUpload from '../../../components/LineAttachmentsUpload';
import {
  normalizeDocumentAttachments,
  resolveDocumentAttachmentFileUuid,
} from '../../../utils/documentAttachments';
import { toolApi } from '../../../services/equipment';
import { calibrationsApi } from '../../../services/toolOps';
import { useEquipmentDetailDrawer } from '../shared/equipmentMasterDataDetail';
import dayjs from 'dayjs';
import { formatDateTime } from '../../../../../utils/format';
import { formDateRangeFormItemProps, toApiDateString } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  normalizeEquipmentListResponse,
  resolveAssetWorkflowListParams,
} from '../../../utils/equipmentListCore';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  clearOpsOpenCreateParams,
  openCreateQuerySignature,
} from '../shared/opsDocumentOpenCreate';

const RESOURCE = 'kuaizhizao:tool-calibration';
const P = 'app.kuaizhizao.toolCalibration';

interface ToolCalibration {
  id?: number;
  uuid?: string;
  tool_id?: number;
  tool_uuid?: string;
  tool_code?: string;
  tool_name?: string;
  calibration_date?: string;
  result?: string;
  certificate_no?: string;
  expiry_date?: string;
  calibration_org?: string;
  remark?: string;
  attachments?: Array<{ uid?: string; name?: string; url?: string }>;
  created_at?: string;
}

const CALIBRATION_RESULT_LABEL_KEYS: Record<string, string> = {
  合格: `${P}.resultPass`,
  不合格: `${P}.resultFail`,
  准用: `${P}.resultConditional`,
};

const ToolCalibrationsPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isCreatePage = location.pathname.endsWith('/tool-calibrations/new');
  const isFormPage = isCreatePage;
  const leaveToolCalibrationFormPage = useLeaveFormTab(TOOL_CALIBRATION_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const perms = useResourcePermissions(RESOURCE);
  const openCreateHandledRef = useRef<string | null>(null);
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<any>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const { open: drawerVisible, loading: detailLoading, detail, openDetail, closeDetail } =
    useEquipmentDetailDrawer<ToolCalibration>();
  const [toolOptions, setToolOptions] = useState<{ label: string; value: number }[]>([]);

  const loadToolOptions = useCallback(async () => {
    const res: { items?: Array<{ id: number; code: string; name: string }> } = await toolApi.list({
      limit: 500,
    });
    setToolOptions(
      (res.items || []).map((item) => ({
        label: `${item.code} - ${item.name}`,
        value: item.id,
      })),
    );
  }, []);

  const buildToolCalibrationCreateUrl = useCallback((prefillToolId?: number) => {
    if (prefillToolId == null || !Number.isFinite(prefillToolId)) {
      return toolCalibrationCreatePath();
    }
    const qs = new URLSearchParams();
    qs.set('tool_id', String(prefillToolId));
    return `${toolCalibrationCreatePath()}?${qs.toString()}`;
  }, []);

  const handleCreate = useCallback(() => {
    navigate(toolCalibrationCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );

  useEffect(() => {
    if (isFormPage) return;
    const sig = openCreateQuerySignature(searchParams);
    if (!sig || !perms.canCreate) return;
    if (openCreateHandledRef.current === sig) return;
    void (async () => {
      let toolId = Number(searchParams.get('tool_id'));
      const toolUuid = searchParams.get('tool_uuid');
      if (!Number.isFinite(toolId) && toolUuid) {
        try {
          const tool = await toolApi.get(toolUuid);
          toolId = Number(tool.id);
        } catch (error: unknown) {
          messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
          return;
        }
      }
      if (!Number.isFinite(toolId)) return;
      openCreateHandledRef.current = sig;
      setSearchParams(clearOpsOpenCreateParams(searchParams), { replace: true });
      navigate(buildToolCalibrationCreateUrl(toolId));
    })();
  }, [
    buildToolCalibrationCreateUrl,
    isFormPage,
    messageApi,
    navigate,
    perms.canCreate,
    searchParams,
    setSearchParams,
    t,
  ]);

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      return;
    }
    const initKey = `create-${location.key}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    const urlToolId = Number(searchParams.get('tool_id') || 0) || undefined;
    formRef.current?.resetFields();
    formRef.current?.setFieldsValue({
      calibration_date: dayjs(),
      result: '合格',
      ...(urlToolId ? { tool_id: urlToolId } : {}),
    });
    void (async () => {
      setFormPageLoading(true);
      try {
        await loadToolOptions();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [isFormPage, loadToolOptions, location.key, searchParams]);

  const handleDetail = useCallback(
    (record: ToolCalibration) => {
      if (!record.uuid && record.id == null) return;
      void openDetail(async () => record as ToolCalibration);
    },
    [openDetail],
  );

  const handleSubmit = async (values: Record<string, unknown>) => {
    const toolId = Number(values.tool_id);
    if (!Number.isFinite(toolId) || toolId <= 0) {
      messageApi.error(t(`${P}.formSelectToolRequired`));
      return;
    }
    const attachments = normalizeDocumentAttachments(
      values.attachments as Parameters<typeof normalizeDocumentAttachments>[0],
    );
    const firstAttachmentUuid = attachments?.[0]
      ? resolveDocumentAttachmentFileUuid(attachments[0])
      : undefined;
    setFormSubmitting(true);
    try {
      await calibrationsApi.create({
        tool_id: toolId,
        calibration_date: toApiDateString(values.calibration_date),
        result: values.result,
        certificate_no: values.certificate_no,
        expiry_date: toApiDateString(values.expiry_date),
        calibration_org: values.calibration_org,
        remark: values.remark,
        attachment_uuid: firstAttachmentUuid,
      });
      messageApi.success(t(`${P}.saveSuccess`));
      actionRef.current?.reload();
      leaveToolCalibrationFormPage();
    } catch (e: unknown) {
      messageApi.error(getApiErrorMessage(e, t('common.saveFailed')));
    } finally {
      setFormSubmitting(false);
    }
  };

  const resultOptions = useMemo(
    () => [
      { label: t(`${P}.resultPass`), value: '合格' },
      { label: t(`${P}.resultFail`), value: '不合格' },
      { label: t(`${P}.resultConditional`), value: '准用' },
    ],
    [t],
  );

  const detailColumns = useMemo<ProDescriptionsItemProps<ToolCalibration>[]>(
    () => [
      { title: t(`${P}.colToolCode`), dataIndex: 'tool_code' },
      { title: t(`${P}.colToolName`), dataIndex: 'tool_name' },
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
      { title: t(`${P}.colCalibrationOrg`), dataIndex: 'calibration_org' },
      { title: t('common.remark'), dataIndex: 'remark', span: 2 },
    ],
    [t],
  );

  const columns: ProColumns<ToolCalibration>[] = useMemo(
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
        title: t(`${P}.colToolCode`),
        dataIndex: 'tool_code',
        hideInTable: true,
        search: { order: 30 } as ProColumns['search'],
      },
      {
        title: t(`${P}.colToolName`),
        dataIndex: 'tool_name',
        minWidth: 200,
        uniTablePrimaryFlex: true,
        uniTableRemainderFlex: true,
        resizable: false,
        ellipsis: false,
        sorter: true,
        hideInSearch: true,
        render: (_, r) => (
          <UniTableStackedPrimaryCell
            primary={String(r.tool_name ?? '') || '-'}
            secondary={String(r.tool_code ?? '') || '-'}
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
        title: t(`${P}.colCalibrationOrg`),
        dataIndex: 'calibration_org',
        width: 140,
        minWidth: 140,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
        hideInSearch: true,
        render: (_, r) =>
          r.calibration_org != null && r.calibration_org !== '' ? String(r.calibration_org) : '-',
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
      ...buildDocumentAuditColumns<ToolCalibration>(t),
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
    'tool_calibration',
  );

  const toolCalibrationFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveToolCalibrationFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {t(`${P}.createModalTitle`)}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveToolCalibrationFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderToolCalibrationFormFields = () => (
    <Row gutter={16}>
      <Col span={12}>
        <ProFormSelect
          name="tool_id"
          label={t(`${P}.formTool`)}
          options={toolOptions}
          showSearch
          placeholder={t(`${P}.formSelectTool`)}
          rules={[{ required: true, message: t(`${P}.formSelectToolRequired`) }]}
        />
      </Col>
      <Col span={12}>
        <ProFormDatePicker
          name="calibration_date"
          label={t(`${P}.formCalibrationDate`)}
          rules={[{ required: true, message: t(`${P}.formSelectCalibrationDateRequired`) }]}
          fieldProps={EQUIPMENT_DATE_FIELD_PROPS}
        />
      </Col>
      <Col span={12}>
        <ProFormSelect
          name="result"
          label={t(`${P}.formResult`)}
          options={resultOptions}
          rules={[{ required: true, message: t(`${P}.formSelectResultRequired`) }]}
        />
      </Col>
      <Col span={12}>
        <ProFormText name="certificate_no" label={t(`${P}.formCertificateNo`)} />
      </Col>
      <Col span={12}>
        <ProFormDatePicker
          name="expiry_date"
          label={t(`${P}.formExpiryDate`)}
          fieldProps={EQUIPMENT_DATE_FIELD_PROPS}
        />
      </Col>
      <Col span={12}>
        <ProFormText name="calibration_org" label={t(`${P}.formCalibrationOrg`)} />
      </Col>
      <Col span={24}>
        <DocumentAttachmentsField category="tool_calibration_attachments" />
      </Col>
      <Col span={24}>
        <ProFormText name="remark" label={t('common.remark')} />
      </Col>
    </Row>
  );

  if (!perms.canRead) return null;

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={toolCalibrationFormPageHeader}>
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
              {renderToolCalibrationFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<ToolCalibration>
          viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.toolCalibrations)}
          headerTitle={t(`${P}.title`)}
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.tool-calibrations-width-v4"
          actionRef={actionRef}
          enableRowSelection
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          rowKey={(r) => String(r.id ?? r.uuid ?? '')}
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
            const res = await calibrationsApi.list({
              skip: ((params.current || 1) - 1) * (params.pageSize || 20),
              limit: params.pageSize || 20,
              ...listParams,
            });
            const { data, total } = normalizeEquipmentListResponse(res);
            return { data: data as ToolCalibration[], success: true, total };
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
        title={`${t(`${P}.detailTitle`, { defaultValue: t('common.detail') })}${detail?.tool_code ? ` - ${detail.tool_code}` : ''}`}
        open={drawerVisible}
        loading={detailLoading}
        onClose={closeDetail}
        size={DRAWER_CONFIG.STANDARD_WIDTH}
        basic={
          detail ? (
            <Descriptions column={2} size="small" items={timeconfigBasicItems} />
          ) : undefined
        }
        supplementary={
          detail?.attachments?.length ? (
            <LineAttachmentsUpload
              category="tool_calibration_attachments"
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

export default ToolCalibrationsPage;