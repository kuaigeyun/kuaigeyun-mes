import React, { useRef, useState, useMemo, useEffect, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProForm,
  ProFormDatePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { EquipmentPersonSelect, resolveUserUuidById } from '../../../components/EquipmentPersonSelect';
import { EQUIPMENT_DATE_FIELD_PROPS } from '../../../utils/equipmentFormFieldProps';
import { App, Button, Col, DatePicker, Input, Modal, Row, Space, Spin, Switch, Table, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { ColumnsType } from 'antd/es/table';
import { renderDocumentStatusTag } from '../../../../../utils/documentLifecycleStatusTag';
import { UniTable } from '../../../../../components/uni-table';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
  MODAL_CONFIG,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  TOOL_REPAIR_LIST_PATH,
  toolRepairCreatePath,
  toolRepairEditPath,
} from './toolRepairPaths';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { rowActionKind } from '../../../../../components/uni-action';
import { toolApi } from '../../../services/equipment';
import { repairSchemesApi, repairsApi, schemeBindingsApi } from '../../../services/toolOps';
import { formatDateTime } from '../../../../../utils/format';
import { formDateRangeFormItemProps, toApiDateString } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import {
  APPROVAL_DOC_PINNED_STATUS_FIELD,
  buildApprovalDocStatusValueEnum,
  normalizeEquipmentListResponse,
  resolveAssetWorkflowListParams,
} from '../../../utils/equipmentListCore';
import { isToolOpsCompletableStatus } from '../../../utils/equipmentLifecycle';
import {
  buildDetailDrawerEditExtra,
  EquipmentMasterDetailDrawer,
  FormModalLinesTableScroll,
  MasterDataLinesTable,
  useEquipmentDetailDrawer,
} from '../shared/equipmentMasterDataDetail';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  clearOpsOpenCreateParams,
  openCreateQuerySignature,
} from '../shared/opsDocumentOpenCreate';
import {
  MaintenanceLineView,
  mapMaintenanceLinesFromApi,
  toMaintenanceLinePayload,
} from '../../../utils/maintenanceWorkflowLines';

const P = 'app.kuaizhizao.toolOps.repair';
const RESOURCE = 'kuaizhizao:tool-repair';

interface ToolRepair {
  id?: number;
  document_no?: string;
  tool_id?: number;
  tool_code?: string;
  tool_name?: string;
  scheme_id?: number;
  repair_date?: string;
  fault_description?: string;
  urgency?: string;
  applicant_id?: number;
  applicant_name?: string;
  status?: string;
  remark?: string;
  updated_at?: string;
  lines?: MaintenanceLineView[];
}

const ToolRepairsPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const editRouteMatch = location.pathname.match(/\/tool-repairs\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/tool-repairs/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveToolRepairFormPage = useLeaveFormTab(TOOL_REPAIR_LIST_PATH);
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
  const [previewLines, setPreviewLines] = useState<MaintenanceLineView[]>([]);
  const [toolOptions, setToolOptions] = useState<{ label: string; value: number }[]>([]);
  const [schemeOptions, setSchemeOptions] = useState<{ label: string; value: number }[]>([]);
  const [rejectModalVisible, setRejectModalVisible] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<ToolRepair | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [completeModalVisible, setCompleteModalVisible] = useState(false);
  const [completeTarget, setCompleteTarget] = useState<ToolRepair | null>(null);
  const [completeLines, setCompleteLines] = useState<MaintenanceLineView[]>([]);
  const [completeRepairDate, setCompleteRepairDate] = useState<dayjs.Dayjs | null>(null);
  const { open: detailVisible, loading: detailLoading, detail, openDetail, closeDetail } =
    useEquipmentDetailDrawer<ToolRepair>();

  const handleDetail = useCallback(
    (record: ToolRepair) => {
      if (!record.id) return;
      void openDetail(() => repairsApi.get(record.id!) as Promise<ToolRepair>, t(`${P}.listFailed`));
    },
    [openDetail, t],
  );

  const loadOptions = useCallback(async () => {
    const [toolRes, schRes] = await Promise.all([
      toolApi.list({ limit: 1000 }),
      repairSchemesApi.list({ limit: 1000, is_active: true }),
    ]);
    setToolOptions(
      (toolRes.items ?? []).map((m: { id: number; code: string; name: string }) => ({
        label: `${m.code} - ${m.name}`,
        value: m.id,
      })),
    );
    setSchemeOptions(
      (schRes.items ?? []).map((s: { id: number; code: string; name: string }) => ({
        label: `${s.code} - ${s.name}`,
        value: s.id,
      })),
    );
  }, []);

  const handlePreview = useCallback(
    async (toolId?: number, schemeId?: number) => {
      if (!toolId || !schemeId) {
        setPreviewLines([]);
        return;
      }
      try {
        const res = await repairsApi.previewLines({ tool_id: toolId, scheme_id: schemeId });
        setPreviewLines(mapMaintenanceLinesFromApi(res.lines as unknown[] | undefined));
        if (res.scheme_id) {
          formRef.current?.setFieldsValue({ scheme_id: res.scheme_id });
        }
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t(`${P}.previewFailed`)));
        setPreviewLines([]);
      }
    },
    [messageApi, t],
  );

  const handleToolChange = useCallback(
    async (toolId?: number) => {
      if (!toolId) {
        setPreviewLines([]);
        return;
      }
      let schemeId = formRef.current?.getFieldValue('scheme_id') as number | undefined;
      if (!isEditPage) {
        try {
          const bindings = await schemeBindingsApi.list({
            tool_id: toolId,
            scheme_type: 'repair',
          });
          const list = Array.isArray(bindings) ? bindings : [];
          if (list.length === 1 && list[0]?.scheme_id != null) {
            schemeId = Number(list[0].scheme_id);
            formRef.current?.setFieldsValue({ scheme_id: schemeId });
          }
        } catch {
          // 无绑定或无方案绑定读权限时不阻断建单，等用户手动选方案
        }
      }
      await handlePreview(toolId, schemeId);
    },
    [handlePreview, isEditPage],
  );

  const buildToolRepairCreateUrl = useCallback((prefillToolId?: number) => {
    if (prefillToolId == null || !Number.isFinite(prefillToolId)) {
      return toolRepairCreatePath();
    }
    const qs = new URLSearchParams();
    qs.set('tool_id', String(prefillToolId));
    return `${toolRepairCreatePath()}?${qs.toString()}`;
  }, []);

  const handleCreate = useCallback(() => {
    navigate(toolRepairCreatePath());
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
      navigate(buildToolRepairCreateUrl(toolId));
    })();
  }, [
    buildToolRepairCreateUrl,
    isFormPage,
    messageApi,
    navigate,
    perms.canCreate,
    searchParams,
    setSearchParams,
    t,
  ]);

  const handleEdit = useCallback(
    (record: ToolRepair) => {
      if (!record.id) return;
      navigate(toolRepairEditPath(record.id));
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
      setPreviewLines([]);
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({
        repair_date: dayjs(),
        ...(urlToolId ? { tool_id: urlToolId } : {}),
      });
      void (async () => {
        setFormPageLoading(true);
        try {
          await loadOptions();
          if (urlToolId) {
            await handleToolChange(urlToolId);
          }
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
        const repairDetail = await repairsApi.get(editRouteId);
        const applicantUuid = await resolveUserUuidById(repairDetail.applicant_id);
        setPreviewLines(mapMaintenanceLinesFromApi(repairDetail.lines as unknown[] | undefined));
        await loadOptions();
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          tool_id: repairDetail.tool_id,
          scheme_id: repairDetail.scheme_id,
          repair_date: repairDetail.repair_date ? dayjs(repairDetail.repair_date) : dayjs(),
          fault_description: repairDetail.fault_description,
          urgency: repairDetail.urgency,
          applicant_uuid: applicantUuid,
          applicant_id: repairDetail.applicant_id,
          applicant_name: repairDetail.applicant_name,
          remark: repairDetail.remark,
        });
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t(`${P}.listFailed`)));
        leaveToolRepairFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    handleToolChange,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveToolRepairFormPage,
    loadOptions,
    location.key,
    messageApi,
    searchParams,
    t,
  ]);

  const executeDelete = async (keys: React.Key[]) => {
    for (const id of keys) {
      await repairsApi.delete(Number(id));
    }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
  };

  const handleSubmit = async (values: Record<string, unknown>) => {
    const payload = {
      tool_id: values.tool_id,
      scheme_id: values.scheme_id,
      repair_date: toApiDateString(values.repair_date),
      fault_description: values.fault_description,
      urgency: values.urgency,
      applicant_id: values.applicant_id,
      applicant_name: values.applicant_name,
      remark: values.remark,
      lines: previewLines.map((l) => toMaintenanceLinePayload({ ...l, is_done: false })),
    };
    setFormSubmitting(true);
    try {
      if (isEditPage && editRouteId) {
        await repairsApi.update(editRouteId, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await repairsApi.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void handleDetail({ id: editRouteId });
      }
      leaveToolRepairFormPage();
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleSubmitDoc = async (record: ToolRepair) => {
    if (!record.id) return;
    await repairsApi.submit(record.id);
    messageApi.success(t(`${P}.submitSuccess`));
    actionRef.current?.reload();
  };

  const handleApprove = async (record: ToolRepair) => {
    if (!record.id) return;
    await repairsApi.approve(record.id);
    messageApi.success(t(`${P}.approveSuccess`));
    actionRef.current?.reload();
  };

  const handleRejectConfirm = async () => {
    if (!rejectTarget?.id || !rejectReason.trim()) return;
    await repairsApi.reject(rejectTarget.id, { reject_reason: rejectReason });
    messageApi.success(t(`${P}.rejectSuccess`));
    setRejectModalVisible(false);
    setRejectTarget(null);
    setRejectReason('');
    actionRef.current?.reload();
  };

  const openCompleteModal = async (record: ToolRepair) => {
    if (!record.id) return;
    try {
      const detailDoc = (await repairsApi.get(record.id)) as ToolRepair;
      setCompleteTarget(detailDoc);
      setCompleteLines(mapMaintenanceLinesFromApi(detailDoc.lines as unknown[] | undefined));
      setCompleteRepairDate(detailDoc.repair_date ? dayjs(detailDoc.repair_date) : dayjs());
      setCompleteModalVisible(true);
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t(`${P}.listFailed`)));
    }
  };

  const handleCompleteConfirm = async () => {
    if (!completeTarget?.id) return;
    if (completeLines.length > 0 && completeLines.some((l) => !l.is_done)) {
      messageApi.warning(t(`${P}.completeAllItemsRequired`));
      return;
    }
    try {
      await repairsApi.complete(completeTarget.id, {
        repair_date: completeRepairDate?.format('YYYY-MM-DD'),
        lines: completeLines.map(toMaintenanceLinePayload),
      });
      messageApi.success(t(`${P}.completeSuccess`));
      setCompleteModalVisible(false);
      setCompleteTarget(null);
      actionRef.current?.reload();
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
    }
  };

  const completeLineColumns = [
    { title: t(`${P}.line.item`), dataIndex: 'item_name', width: 140 },
    { title: t(`${P}.line.requirement`), dataIndex: 'requirement', ellipsis: true },
    {
      title: t(`${P}.line.executed`),
      dataIndex: 'is_done',
      width: 88,
      render: (_: unknown, row: MaintenanceLineView, index: number) => (
        <Switch
          size="small"
          checked={row.is_done ?? false}
          onChange={(checked) => {
            const next = [...completeLines];
            next[index] = { ...next[index], is_done: checked };
            setCompleteLines(next);
          }}
        />
      ),
    },
    {
      title: t('common.remark'),
      dataIndex: 'remark',
      width: 140,
      render: (_: unknown, row: MaintenanceLineView, index: number) => (
        <Input
          size="small"
          value={row.remark}
          onChange={(e) => {
            const next = [...completeLines];
            next[index] = { ...next[index], remark: e.target.value };
            setCompleteLines(next);
          }}
        />
      ),
    },
  ];

  const lineColumns = [
    { title: t(`${P}.line.item`), dataIndex: 'item_name', width: 140 },
    { title: t(`${P}.line.requirement`), dataIndex: 'requirement', ellipsis: true },
    {
      title: t('common.remark'),
      dataIndex: 'remark',
      width: 140,
      render: (_: unknown, row: MaintenanceLineView, index: number) => (
        <Input
          size="small"
          value={row.remark}
          onChange={(e) => {
            const next = [...previewLines];
            next[index] = { ...next[index], remark: e.target.value };
            setPreviewLines(next);
          }}
        />
      ),
    },
  ];

  const workflowStatusValueEnum = useMemo(
    () => ({
      ...buildApprovalDocStatusValueEnum(),
      已完成: { text: '已完成' },
    }),
    [],
  );

  const detailColumns: ProDescriptionsItemProps<ToolRepair>[] = useMemo(
    () => [
      { title: t(`${P}.col.documentNo`), dataIndex: 'document_no' },
      { title: t(`${P}.col.tool`), dataIndex: 'tool_name' },
      {
        title: t(`${P}.col.repairDate`),
        dataIndex: 'repair_date',
        render: (_, r) => (r.repair_date ? formatDateTime(r.repair_date) : '-'),
      },
      { title: t(`${P}.col.faultDescription`), dataIndex: 'fault_description', span: 2 },
      { title: t(`${P}.col.urgency`), dataIndex: 'urgency' },
      { title: t(`${P}.col.executor`), dataIndex: 'applicant_name' },
      {
        title: t('common.status'),
        dataIndex: 'status',
        render: (_, r) => renderDocumentStatusTag(r.status ?? '-', r.status ?? '-'),
      },
      { title: t('common.remark'), dataIndex: 'remark', span: 2 },
    ],
    [t],
  );

  const detailLineColumns = useMemo<ColumnsType<MaintenanceLineView>>(
    () => [
      { title: t(`${P}.line.item`), dataIndex: 'item_name', width: 140 },
      { title: t(`${P}.line.requirement`), dataIndex: 'requirement', ellipsis: true },
      {
        title: t(`${P}.line.executed`),
        dataIndex: 'is_done',
        width: 80,
        render: (_, row) => (row.is_done ? t('common.yes') : t('common.no')),
      },
      { title: t('common.remark'), dataIndex: 'remark', width: 140 },
    ],
    [t],
  );

  const columns: ProColumns<ToolRepair>[] = useMemo(
    () =>
      alignProColumns<ToolRepair>(
        [
          {
            title: t(`${P}.col.repairDate`),
            dataIndex: 'doc_date_range',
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
            valueEnum: workflowStatusValueEnum,
            hideInTable: true,
            search: { order: 20 } as ProColumns['search'],
          },
          {
            title: t(`${P}.col.documentNo`),
            dataIndex: 'document_no',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            fixed: 'left',
            sorter: true,
            search: { order: 30 } as ProColumns['search'],
            render: (_, r) =>
              r.document_no != null && r.document_no !== '' ? String(r.document_no) : '-',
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
            title: t(`${P}.col.repairDate`),
            dataIndex: 'repair_date',
            width: 132,
            minWidth: 132,
            uniTableKeepWidth: true,
            resizable: false,
            sorter: true,
            hideInSearch: true,
            valueType: 'date',
          },
          {
            title: t(`${P}.col.faultDescription`),
            dataIndex: 'fault_description',
            minWidth: 160,
            uniTablePrimaryFlex: true,
            uniTableRemainderFlex: true,
            resizable: false,
            ellipsis: true,
            sorter: true,
            hideInSearch: true,
            render: (_, r) =>
              r.fault_description != null && r.fault_description !== ''
                ? String(r.fault_description)
                : '-',
          },
          {
            title: t(`${P}.col.urgency`),
            dataIndex: 'urgency',
            width: 90,
            minWidth: 90,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            sorter: true,
            hideInSearch: true,
            render: (_, r) => (r.urgency != null && r.urgency !== '' ? String(r.urgency) : '-'),
          },
          ...buildDocumentAuditColumns<ToolRepair>(t),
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
                {perms.canUpdate && (record.status === '草稿' || record.status === '已驳回') && (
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
                {perms.canAction?.('complete') && isToolOpsCompletableStatus(record.status) && (
                  <Button
                    {...rowActionKind('complete')}
                    type="link"
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      void openCompleteModal(record);
                    }}
                  >
                    {t(`${P}.action.complete`)}
                  </Button>
                )}
              </>
            ),
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      ),
    [t, perms, canAudit, workflowStatusValueEnum, handleDetail, handleEdit],
  );

  const toolRepairFormPageTitle = isCreatePage ? t(`${P}.createModal`) : t(`${P}.editModal`);

  const toolRepairFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveToolRepairFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {toolRepairFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveToolRepairFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderToolRepairFormFields = () => (
    <>
      <Row gutter={16}>
        <Col span={12}>
          <ProFormSelect
            name="tool_id"
            label={t(`${P}.form.tool`)}
            options={toolOptions}
            rules={[{ required: true }]}
            showSearch
            disabled={isEditPage}
            fieldProps={{
              onChange: (val: number) => {
                void handleToolChange(val);
              },
            }}
          />
        </Col>
        <Col span={12}>
          <ProFormSelect
            name="scheme_id"
            label={t(`${P}.form.scheme`)}
            options={schemeOptions}
            rules={[{ required: true, message: t(`${P}.schemeRequired`) }]}
            showSearch
            fieldProps={{
              onChange: (val: number) => {
                const toolId = formRef.current?.getFieldValue('tool_id');
                void handlePreview(toolId, val);
              },
            }}
          />
        </Col>
        <Col span={12}>
          <ProFormDatePicker
            name="repair_date"
            label={t(`${P}.col.repairDate`)}
            fieldProps={EQUIPMENT_DATE_FIELD_PROPS}
          />
        </Col>
        <Col span={12}>
          <EquipmentPersonSelect
            uuidFieldName="applicant_uuid"
            idFieldName="applicant_id"
            nameFieldName="applicant_name"
            label={t(`${P}.col.executor`)}
            formRef={formRef}
          />
        </Col>
        <Col span={12}>
          <ProFormText name="urgency" label={t(`${P}.col.urgency`)} />
        </Col>
        <Col span={24}>
          <ProFormTextArea
            name="fault_description"
            label={t(`${P}.col.faultDescription`)}
            fieldProps={{ rows: 2 }}
          />
        </Col>
        <Col span={24}>
          <ProFormTextArea name="remark" label={t('common.remark')} fieldProps={{ rows: 2 }} />
        </Col>
      </Row>
      {previewLines.length > 0 && (
        <FormModalLinesTableScroll style={{ marginTop: 16 }}>
          <Table
            size="small"
            dataSource={previewLines}
            rowKey={(r, i) => String(r.item_id ?? i)}
            pagination={false}
            columns={lineColumns}
          />
        </FormModalLinesTableScroll>
      )}
    </>
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={toolRepairFormPageHeader}>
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
              {renderToolRepairFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<ToolRepair>
          viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.toolRepairs)}
          headerTitle={t(`${P}.title`)}
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.tool-repairs-width-v3"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch
          pinnedTabsField={APPROVAL_DOC_PINNED_STATUS_FIELD}
          skipFuzzyPinyinClientFilter
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const listParams = resolveAssetWorkflowListParams(searchFormValues, sort);
              const res = await repairsApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
              });
              const { data, total } = normalizeEquipmentListResponse(res);
              return { data: data as ToolRepair[], success: true, total };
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
        title={`${t('common.detail')}${detail?.document_no ? ` - ${detail.document_no}` : ''}`}
        onClose={closeDetail}
        basicColumns={detailColumns}
        lines={
          <MasterDataLinesTable
            rows={mapMaintenanceLinesFromApi(detail?.lines as unknown[] | undefined)}
            columns={detailLineColumns}
            rowKey={(row) => String(row.item_id ?? row.line_no ?? '')}
            emptyDescription={t('common.noData')}
          />
        }
        extra={buildDetailDrawerEditExtra(
          t,
          Boolean(
            detail &&
              perms.canUpdate &&
              (detail.status === '草稿' || detail.status === '已驳回'),
          ),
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

      <Modal
        title={t(`${P}.completeModal`)}
        open={completeModalVisible}
        width={MODAL_CONFIG.LARGE_WIDTH}
        onOk={() => void handleCompleteConfirm()}
        onCancel={() => setCompleteModalVisible(false)}
        destroyOnHidden
      >
        <p style={{ marginBottom: 12, color: 'rgba(0,0,0,0.65)' }}>
          {t(`${P}.completeModalHint`)}
        </p>
        <div style={{ marginBottom: 12 }}>
          <span style={{ marginRight: 8 }}>{t(`${P}.col.repairDate`)}</span>
          <DatePicker
            value={completeRepairDate}
            onChange={(v) => setCompleteRepairDate(v)}
            {...EQUIPMENT_DATE_FIELD_PROPS}
          />
        </div>
        <Table
          size="small"
          dataSource={completeLines}
          rowKey={(r, i) => String(r.line_no ?? r.item_id ?? i)}
          pagination={false}
          columns={completeLineColumns}
        />
      </Modal>
    </>
  );
};

export default ToolRepairsPage;