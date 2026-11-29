import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProForm,
  ProFormDatePicker,
  ProFormSelect,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Col, Input, Modal, Row, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { EQUIPMENT_DATE_FIELD_PROPS } from '../../../utils/equipmentFormFieldProps';
import { renderDocumentStatusTag } from '../../../../../utils/documentLifecycleStatusTag';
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
  TOOL_SCRAP_APPLICATION_LIST_PATH,
  toolScrapApplicationCreatePath,
  toolScrapApplicationEditPath,
} from './toolScrapApplicationPaths';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { rowActionKind } from '../../../../../components/uni-action';
import { toolApi } from '../../../services/equipment';
import { scrapApplicationsApi } from '../../../services/toolOps';
import { formatDateTime } from '../../../../../utils/format';
import { formDateRangeFormItemProps, toApiDateString } from '../../../../../utils/formDate';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  APPROVAL_DOC_PINNED_STATUS_FIELD,
  buildApprovalDocStatusValueEnum,
  normalizeEquipmentListResponse,
  resolveApprovalDocListParams,
} from '../../../utils/equipmentListCore';
import {
  buildDetailDrawerEditExtra,
  EquipmentMasterDetailDrawer,
  useEquipmentDetailDrawer,
} from '../shared/equipmentMasterDataDetail';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  clearOpsOpenCreateParams,
  openCreateQuerySignature,
} from '../shared/opsDocumentOpenCreate';

const P = 'app.kuaizhizao.toolOps.scrap';
const RESOURCE = 'kuaizhizao:tool-scrap';

interface ToolScrapApplication {
  id?: number;
  application_no?: string;
  tool_id?: number;
  tool_code?: string;
  tool_name?: string;
  reason?: string;
  scrap_date?: string;
  applicant_name?: string;
  status?: string;
  reject_reason?: string;
  remark?: string;
  updated_at?: string;
}

const ToolScrapApplicationsPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const editRouteMatch = location.pathname.match(/\/tool-scrap-applications\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/tool-scrap-applications/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveToolScrapFormPage = useLeaveFormTab(TOOL_SCRAP_APPLICATION_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const openCreateHandledRef = useRef<string | null>(null);
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const perms = useResourcePermissions(RESOURCE);
  const canAudit = perms.canAction?.('audit') ?? perms.canAction?.('approve') ?? false;
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<any>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);
  const [toolOptions, setToolOptions] = useState<{ label: string; value: number }[]>([]);
  const [rejectModalVisible, setRejectModalVisible] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<ToolScrapApplication | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const { open: detailVisible, loading: detailLoading, detail, openDetail, closeDetail } =
    useEquipmentDetailDrawer<ToolScrapApplication>();

  const handleDetail = useCallback(
    (record: ToolScrapApplication) => {
      if (!record.id) return;
      void openDetail(
        () => scrapApplicationsApi.get(record.id!) as Promise<ToolScrapApplication>,
        t(`${P}.listFailed`),
      );
    },
    [openDetail, t],
  );

  const loadToolOptions = useCallback(async () => {
    const res = await toolApi.list({ limit: 1000 });
    setToolOptions(
      (res.items ?? []).map((eq: { id: number; code: string; name: string }) => ({
        label: `${eq.code} - ${eq.name}`,
        value: eq.id,
      })),
    );
  }, []);

  const buildToolScrapCreateUrl = useCallback((prefillToolId?: number) => {
    if (prefillToolId == null || !Number.isFinite(prefillToolId)) {
      return toolScrapApplicationCreatePath();
    }
    const qs = new URLSearchParams();
    qs.set('tool_id', String(prefillToolId));
    return `${toolScrapApplicationCreatePath()}?${qs.toString()}`;
  }, []);

  const handleCreate = useCallback(() => {
    navigate(toolScrapApplicationCreatePath());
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
          messageApi.error(getApiErrorMessage(error, t(`${P}.listFailed`)));
          return;
        }
      }
      if (!Number.isFinite(toolId)) return;
      openCreateHandledRef.current = sig;
      setSearchParams(clearOpsOpenCreateParams(searchParams), { replace: true });
      navigate(buildToolScrapCreateUrl(toolId));
    })();
  }, [
    buildToolScrapCreateUrl,
    isFormPage,
    messageApi,
    navigate,
    perms.canCreate,
    searchParams,
    setSearchParams,
    t,
  ]);

  const handleEdit = useCallback(
    (record: ToolScrapApplication) => {
      if (!record.id) return;
      navigate(toolScrapApplicationEditPath(record.id));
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
      const urlToolId = Number(searchParams.get('tool_id') || 0) || undefined;
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({
        scrap_date: dayjs(),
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
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void (async () => {
      try {
        const scrapDetail = await scrapApplicationsApi.get(editRouteId);
        await loadToolOptions();
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          tool_id: scrapDetail.tool_id,
          reason: scrapDetail.reason,
          scrap_date: scrapDetail.scrap_date ? dayjs(scrapDetail.scrap_date) : dayjs(),
          remark: scrapDetail.remark,
        });
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t(`${P}.listFailed`)));
        leaveToolScrapFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveToolScrapFormPage,
    loadToolOptions,
    location.key,
    messageApi,
    searchParams,
    t,
  ]);

  const executeDelete = async (keys: React.Key[]) => {
    for (const id of keys) {
      await scrapApplicationsApi.delete(Number(id));
    }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
  };

  const handleSubmit = async (values: Record<string, unknown>) => {
    const payload = {
      tool_id: values.tool_id,
      reason: values.reason,
      scrap_date: toApiDateString(values.scrap_date),
      remark: values.remark,
    };
    setFormSubmitting(true);
    try {
      if (isEditPage && editRouteId) {
        await scrapApplicationsApi.update(editRouteId, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await scrapApplicationsApi.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void handleDetail({ id: editRouteId });
      }
      leaveToolScrapFormPage();
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleSubmitDoc = async (record: ToolScrapApplication) => {
    if (!record.id) return;
    await scrapApplicationsApi.submit(record.id);
    messageApi.success(t(`${P}.submitSuccess`));
    actionRef.current?.reload();
  };

  const handleApprove = async (record: ToolScrapApplication) => {
    if (!record.id) return;
    await scrapApplicationsApi.approve(record.id);
    messageApi.success(t(`${P}.approveSuccess`));
    actionRef.current?.reload();
  };

  const handleRejectConfirm = async () => {
    if (!rejectTarget?.id || !rejectReason.trim()) return;
    await scrapApplicationsApi.reject(rejectTarget.id, { reject_reason: rejectReason });
    messageApi.success(t(`${P}.rejectSuccess`));
    setRejectModalVisible(false);
    setRejectTarget(null);
    setRejectReason('');
    actionRef.current?.reload();
  };

  const approvalStatusValueEnum = useMemo(() => buildApprovalDocStatusValueEnum(), []);

  const detailColumns: ProDescriptionsItemProps<ToolScrapApplication>[] = useMemo(
    () => [
      { title: t(`${P}.col.applicationNo`), dataIndex: 'application_no' },
      { title: t(`${P}.col.tool`), dataIndex: 'tool_name' },
      { title: t(`${P}.col.reason`), dataIndex: 'reason', span: 2 },
      {
        title: t(`${P}.col.scrapDate`),
        dataIndex: 'scrap_date',
        render: (_, r) => (r.scrap_date ? formatDateTime(r.scrap_date) : '-'),
      },
      { title: t(`${P}.col.applicant`), dataIndex: 'applicant_name' },
      {
        title: t('common.status'),
        dataIndex: 'status',
        render: (_, r) => renderDocumentStatusTag(r.status ?? '-', r.status ?? '-'),
      },
      { title: t(`${P}.form.rejectReason`), dataIndex: 'reject_reason', span: 2 },
      { title: t('common.remark'), dataIndex: 'remark', span: 2 },
    ],
    [t],
  );

  const columns: ProColumns<ToolScrapApplication>[] = useMemo(
    () =>
      alignProColumns<ToolScrapApplication>(
        [
          {
            title: t(`${P}.col.scrapDate`),
            dataIndex: 'scrap_date_range',
            valueType: 'dateRange',
            hideInTable: true,
            formItemProps: formDateRangeFormItemProps,
            search: { order: 10 } as ProColumns['search'],
          },
          {
            title: t('common.updatedAt'),
            dataIndex: 'updated_at_range',
            valueType: 'dateRange',
            hideInTable: true,
            formItemProps: formDateRangeFormItemProps,
            search: { order: 11 } as ProColumns['search'],
          },
          {
            title: t('common.status'),
            dataIndex: 'status',
            valueType: 'select',
            valueEnum: approvalStatusValueEnum,
            hideInTable: true,
            search: { order: 20 } as ProColumns['search'],
          },
          {
            title: t(`${P}.col.applicationNo`),
            dataIndex: 'application_no',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            fixed: 'left',
            sorter: true,
            search: { order: 30 } as ProColumns['search'],
            render: (_, r) =>
              r.application_no != null && r.application_no !== '' ? String(r.application_no) : '-',
          },
          {
            title: t(`${P}.col.tool`),
            dataIndex: 'tool_name',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            sorter: true,
            hideInSearch: true,
            render: (_, r) => (r.tool_name != null && r.tool_name !== '' ? String(r.tool_name) : '-'),
          },
          {
            title: t(`${P}.col.reason`),
            dataIndex: 'reason',
            minWidth: 160,
            uniTablePrimaryFlex: true,
            uniTableRemainderFlex: true,
            resizable: false,
            ellipsis: true,
            sorter: true,
            hideInSearch: true,
            render: (_, r) => (r.reason != null && r.reason !== '' ? String(r.reason) : '-'),
          },
          {
            title: t(`${P}.col.scrapDate`),
            dataIndex: 'scrap_date',
            width: 132,
            minWidth: 132,
            uniTableKeepWidth: true,
            resizable: false,
            sorter: true,
            hideInSearch: true,
            valueType: 'date',
          },
          {
            title: t(`${P}.col.applicant`),
            dataIndex: 'applicant_name',
            width: 100,
            minWidth: 100,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            sorter: true,
            hideInSearch: true,
            render: (_, r) =>
              r.applicant_name != null && r.applicant_name !== '' ? String(r.applicant_name) : '-',
          },
          ...buildDocumentAuditColumns<ToolScrapApplication>(t),
          {
            title: t('common.status'),
            key: 'lifecycle',
            dataIndex: 'status',
            hideInSearch: true,
            fixed: 'right',
            render: (_, r) => renderDocumentStatusTag(r.status ?? '-', r.status ?? '-'),
          },
          {
            title: t('common.actions'),
            key: 'option',
            fixed: 'right',
            hideInSearch: true,
            render: (_, record) => (
              <>
                <Button
                  {...rowActionKind('read')}
                  type="link"
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDetail(record);
                  }}
                >
                  {t('common.detail')}
                </Button>
                {perms.canUpdate && record.status === '草稿' && (
                  <Button
                    {...rowActionKind('update')}
                    type="link"
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleEdit(record);
                    }}
                  >
                    {t('common.edit')}
                  </Button>
                )}
                {perms.canAction?.('submit') && record.status === '草稿' && (
                  <Button
                    {...rowActionKind('submit')}
                    type="link"
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleSubmitDoc(record);
                    }}
                  >
                    {t('common.submit')}
                  </Button>
                )}
                {canAudit && record.status === '已提交' && (
                  <Button
                    {...rowActionKind('approve')}
                    type="link"
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleApprove(record);
                    }}
                  >
                    {t(`${P}.action.approve`)}
                  </Button>
                )}
                {canAudit && record.status === '已提交' && (
                  <Button
                    {...rowActionKind('reject')}
                    type="link"
                    size="small"
                    danger
                    onClick={(e) => {
                      e.stopPropagation();
                      setRejectTarget(record);
                      setRejectReason('');
                      setRejectModalVisible(true);
                    }}
                  >
                    {t(`${P}.action.reject`)}
                  </Button>
                )}
              </>
            ),
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      ),
    [t, perms, canAudit, approvalStatusValueEnum, handleDetail, handleEdit],
  );

  const toolScrapFormPageTitle = isCreatePage ? t(`${P}.createModal`) : t(`${P}.editModal`);

  const toolScrapFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveToolScrapFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {toolScrapFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveToolScrapFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderToolScrapFormFields = () => (
    <Row gutter={16}>
      <Col span={24}>
        <ProFormSelect
          name="tool_id"
          label={t(`${P}.form.tool`)}
          options={toolOptions}
          rules={[{ required: true }]}
          showSearch
          disabled={isEditPage}
        />
      </Col>
      <Col span={24}>
        <ProFormTextArea
          name="reason"
          label={t(`${P}.col.reason`)}
          rules={[{ required: true }]}
          fieldProps={{ rows: 3 }}
        />
      </Col>
      <Col span={12}>
        <ProFormDatePicker
          name="scrap_date"
          label={t(`${P}.col.scrapDate`)}
          fieldProps={EQUIPMENT_DATE_FIELD_PROPS}
        />
      </Col>
      <Col span={24}>
        <ProFormTextArea name="remark" label={t('common.remark')} fieldProps={{ rows: 2 }} />
      </Col>
    </Row>
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={toolScrapFormPageHeader}>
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
              {renderToolScrapFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<ToolScrapApplication>
          viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.toolScrapApplications)}
          headerTitle={t(`${P}.title`)}
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.tool-scrap-applications-width-v3"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch
          pinnedTabsField={APPROVAL_DOC_PINNED_STATUS_FIELD}
          skipFuzzyPinyinClientFilter
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const listParams = resolveApprovalDocListParams(searchFormValues, sort, {
                docDateRangeKeys: ['scrap_date_range', 'scrapDateRange'],
                docDateParamPrefix: 'scrap',
              });
              const res = await scrapApplicationsApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
              });
              const { data, total } = normalizeEquipmentListResponse(res);
              return { data: data as ToolScrapApplication[], success: true, total };
            } catch {
              messageApi.error(t(`${P}.listFailed`));
              return { data: [], success: false, total: 0 };
            }
          }}
          showCreateButton={perms.canCreate}
          createButtonText={withSingleNewShortcutHint(t(`${P}.create`))}
          onCreate={handleCreate}
          showDeleteButton={perms.canDelete}
          deleteButtonText={t('common.delete')}
          deleteConfirmTitle={t('common.batchDeleteTitle')}
          deleteConfirmDescription={(count) => t('common.batchDeleteContent', { count })}
          onDelete={executeDelete}
          enableRowSelection={perms.canDelete}
        />
      </ListPageTemplate>

      <EquipmentMasterDetailDrawer
        open={detailVisible}
        loading={detailLoading}
        detail={detail}
        title={`${t('common.detail')}${detail?.application_no ? ` - ${detail.application_no}` : ''}`}
        onClose={closeDetail}
        basicColumns={detailColumns}
        extra={buildDetailDrawerEditExtra(
          t,
          Boolean(detail && perms.canUpdate && detail.status === '草稿'),
          () => {
            if (!detail?.id) return;
            closeDetail();
            handleEdit(detail);
          },
        )}
      />

      <Modal
        title={t(`${P}.rejectModal`)}
        open={rejectModalVisible}
        onOk={() => void handleRejectConfirm()}
        onCancel={() => setRejectModalVisible(false)}
      >
        <Input.TextArea
          rows={4}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder={t(`${P}.form.rejectReason`)}
        />
      </Modal>
    </>
  );
};

export default ToolScrapApplicationsPage;