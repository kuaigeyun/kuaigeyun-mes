import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProForm,
  ProFormDatePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
  ProDescriptionsItemProps,
} from '@ant-design/pro-components';
import { App, Button, Col, Input, Modal, Row, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { renderDocumentStatusTag } from '../../../../../utils/documentLifecycleStatusTag';
import dayjs from 'dayjs';
import { EQUIPMENT_DATE_FIELD_PROPS } from '../../../utils/equipmentFormFieldProps';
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
  EQUIPMENT_TRANSFER_LIST_PATH,
  equipmentTransferCreatePath,
  equipmentTransferEditPath,
} from './equipmentTransferPaths';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { rowActionKind } from '../../../../../components/uni-action';
import {
  buildDetailDrawerEditExtra,
  EquipmentMasterDetailDrawer,
  useEquipmentDetailDrawer,
} from '../shared/equipmentMasterDataDetail';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { equipmentApi } from '../../../services/equipment';
import { transferApplicationsApi } from '../../../services/equipmentOps';
import { formDateRangeFormItemProps, toApiDateString } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  APPROVAL_DOC_PINNED_STATUS_FIELD,
  buildApprovalDocStatusValueEnum,
  normalizeEquipmentListResponse,
  resolveApprovalDocListParams,
} from '../../../utils/equipmentListCore';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';

const P = 'app.kuaizhizao.equipmentOps.transfer';
const RESOURCE = 'kuaizhizao:equipment-transfer';

interface TransferApplication {
  id?: number;
  application_no?: string;
  equipment_id?: number;
  equipment_name?: string;
  from_workshop_name?: string;
  to_workshop_name?: string;
  to_workstation_name?: string;
  to_status?: string;
  reason?: string;
  transfer_date?: string;
  applicant_name?: string;
  status?: string;
  remark?: string;
  reject_reason?: string;
  updated_at?: string;
}

const EQUIPMENT_STATUS_OPTIONS = ['正常', '故障', '维修中', '停用', '校验中'].map((s) => ({ label: s, value: s }));

const EquipmentTransfersPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/equipment-transfers\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/equipment-transfers/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveEquipmentTransferFormPage = useLeaveFormTab(EQUIPMENT_TRANSFER_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const perms = useResourcePermissions(RESOURCE);
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<any>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);
  const [equipmentOptions, setEquipmentOptions] = useState<{ label: string; value: number }[]>([]);
  const [rejectModalVisible, setRejectModalVisible] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<TransferApplication | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const { open: detailVisible, loading: detailLoading, detail, openDetail, closeDetail } =
    useEquipmentDetailDrawer<TransferApplication>();

  const handleDetail = useCallback(
    (record: TransferApplication) => {
      if (!record.id) return;
      void openDetail(() => transferApplicationsApi.get(record.id!) as Promise<TransferApplication>);
    },
    [openDetail],
  );

  const loadEquipmentOptions = useCallback(async () => {
    const res = await equipmentApi.list({ limit: 1000 });
    setEquipmentOptions(
      (res.items ?? []).map((eq: { id: number; code: string; name: string }) => ({
        label: `${eq.code} - ${eq.name}`,
        value: eq.id,
      })),
    );
  }, []);

  const handleCreate = useCallback(() => {
    navigate(equipmentTransferCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );

  const handleEdit = useCallback(
    (record: TransferApplication) => {
      if (!record.id) return;
      navigate(equipmentTransferEditPath(record.id));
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
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({ transfer_date: dayjs() });
      void (async () => {
        setFormPageLoading(true);
        try {
          await loadEquipmentOptions();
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
        const loaded = await transferApplicationsApi.get(editRouteId);
        await loadEquipmentOptions();
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          equipment_id: loaded.equipment_id,
          to_workshop_name: loaded.to_workshop_name,
          to_workstation_name: loaded.to_workstation_name,
          to_status: loaded.to_status,
          reason: loaded.reason,
          transfer_date: loaded.transfer_date ? dayjs(loaded.transfer_date) : dayjs(),
        });
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t(`${P}.listFailed`)));
        leaveEquipmentTransferFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveEquipmentTransferFormPage,
    loadEquipmentOptions,
    location.key,
    messageApi,
    t,
  ]);

  const handleDelete = async (keys: React.Key[]) => {
    for (const id of keys) {
      await transferApplicationsApi.delete(Number(id));
    }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
  };

  const handleSubmit = async (values: Record<string, unknown>) => {
    const payload = {
      equipment_id: values.equipment_id,
      to_workshop_name: values.to_workshop_name,
      to_workstation_name: values.to_workstation_name,
      to_status: values.to_status,
      reason: values.reason,
      transfer_date: toApiDateString(values.transfer_date),
    };
    setFormSubmitting(true);
    try {
      if (isEditPage && editRouteId) {
        await transferApplicationsApi.update(editRouteId, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await transferApplicationsApi.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void handleDetail({ id: editRouteId });
      }
      leaveEquipmentTransferFormPage();
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t(`${P}.submitFailed`, { defaultValue: t('common.saveFailed') })));
    } finally {
      setFormSubmitting(false);
    }
  };

  const approvalStatusValueEnum = useMemo(() => buildApprovalDocStatusValueEnum(), []);

  const detailBasicColumns = useMemo<ProDescriptionsItemProps<TransferApplication>[]>(
    () => [
      { title: t(`${P}.col.applicationNo`), dataIndex: 'application_no' },
      { title: t(`${P}.col.equipment`), dataIndex: 'equipment_name' },
      { title: t(`${P}.col.fromWorkshop`), dataIndex: 'from_workshop_name' },
      { title: t(`${P}.col.toWorkshop`), dataIndex: 'to_workshop_name' },
      { title: t(`${P}.col.toLocation`), dataIndex: 'to_workstation_name' },
      { title: t(`${P}.form.toStatus`), dataIndex: 'to_status' },
      { title: t(`${P}.col.transferDate`), dataIndex: 'transfer_date', valueType: 'date' },
      { title: t(`${P}.col.applicant`, { defaultValue: '申请人' }), dataIndex: 'applicant_name' },
      {
        title: t('common.status'),
        dataIndex: 'status',
        render: (_, r) => renderDocumentStatusTag(r.status ?? '-', r.status ?? '-'),
      },
      { title: t(`${P}.form.reason`), dataIndex: 'reason', span: 2 },
      { title: t('common.remark'), dataIndex: 'remark', span: 2 },
      { title: t(`${P}.form.rejectReason`, { defaultValue: '驳回原因' }), dataIndex: 'reject_reason', span: 2 },
    ],
    [t],
  );

  const columns: ProColumns<TransferApplication>[] = useMemo(
    () =>
      alignProColumns<TransferApplication>(
        [
          {
            title: t(`${P}.col.transferDate`),
            dataIndex: 'transfer_date_range',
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
            title: t(`${P}.col.equipment`),
            dataIndex: 'equipment_name',
            minWidth: 160,
            uniTablePrimaryFlex: true,
            uniTableRemainderFlex: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
            render: (_, r) =>
              r.equipment_name != null && r.equipment_name !== '' ? String(r.equipment_name) : '-',
          },
          {
            title: t(`${P}.col.fromWorkshop`),
            dataIndex: 'from_workshop_name',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            sorter: true,
            hideInSearch: true,
            render: (_, r) =>
              r.from_workshop_name != null && r.from_workshop_name !== ''
                ? String(r.from_workshop_name)
                : '-',
          },
          {
            title: t(`${P}.col.toWorkshop`),
            dataIndex: 'to_workshop_name',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            sorter: true,
            hideInSearch: true,
            render: (_, r) =>
              r.to_workshop_name != null && r.to_workshop_name !== '' ? String(r.to_workshop_name) : '-',
          },
          {
            title: t(`${P}.col.toLocation`),
            dataIndex: 'to_workstation_name',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
            render: (_, r) =>
              r.to_workstation_name != null && r.to_workstation_name !== ''
                ? String(r.to_workstation_name)
                : '-',
          },
          {
            title: t(`${P}.col.transferDate`),
            dataIndex: 'transfer_date',
            width: 132,
            minWidth: 132,
            uniTableKeepWidth: true,
            resizable: false,
            valueType: 'date',
            sorter: true,
            hideInSearch: true,
          },
          ...buildDocumentAuditColumns<TransferApplication>(t),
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
            render: (_, record) => [
              perms.canRead ? (
                <Button key="detail" {...rowActionKind('read')} onClick={() => handleDetail(record)}>
                  {t('common.detail')}
                </Button>
              ) : null,
              perms.canUpdate && record.status === '草稿' ? (
                <Button key="edit" {...rowActionKind('update')} onClick={() => handleEdit(record)}>
                  {t('common.edit')}
                </Button>
              ) : null,
              perms.canAction?.('submit') && record.status === '草稿' ? (
                <Button
                  key="submit"
                  {...rowActionKind('submit')}
                  onClick={async () => {
                    if (!record.id) return;
                    await transferApplicationsApi.submit(record.id);
                    messageApi.success(t(`${P}.submitSuccess`));
                    actionRef.current?.reload();
                  }}
                >
                  {t('common.submit')}
                </Button>
              ) : null,
              perms.canAction?.('approve') && record.status === '已提交' ? (
                <Button
                  key="approve"
                  {...rowActionKind('approve')}
                  onClick={async () => {
                    if (!record.id) return;
                    await transferApplicationsApi.approve(record.id);
                    messageApi.success(t(`${P}.approveSuccess`));
                    actionRef.current?.reload();
                  }}
                >
                  {t(`${P}.action.approve`)}
                </Button>
              ) : null,
              perms.canAction?.('reject') && record.status === '已提交' ? (
                <Button
                  key="reject"
                  {...rowActionKind('reject')}
                  danger
                  onClick={() => {
                    setRejectTarget(record);
                    setRejectReason('');
                    setRejectModalVisible(true);
                  }}
                >
                  {t(`${P}.action.reject`)}
                </Button>
              ) : null,
            ],
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      ),
    [t, perms, messageApi, approvalStatusValueEnum, handleDetail, handleEdit],
  );

  const equipmentTransferFormPageTitle = isCreatePage ? t(`${P}.createModal`) : t(`${P}.editModal`);

  const equipmentTransferFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveEquipmentTransferFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {equipmentTransferFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveEquipmentTransferFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderTransferFormFields = () => (
    <Row gutter={16}>
      <Col span={12}>
        <ProFormSelect
          name="equipment_id"
          label={t(`${P}.form.equipment`)}
          options={equipmentOptions}
          rules={[{ required: true }]}
          showSearch
          disabled={isEditPage}
        />
      </Col>
      <Col span={12}>
        <ProFormDatePicker
          name="transfer_date"
          label={t(`${P}.col.transferDate`)}
          fieldProps={EQUIPMENT_DATE_FIELD_PROPS}
        />
      </Col>
      <Col span={12}>
        <ProFormText name="to_workshop_name" label={t(`${P}.form.toWorkshop`)} rules={[{ required: true }]} />
      </Col>
      <Col span={12}>
        <ProFormText name="to_workstation_name" label={t(`${P}.form.toLocation`)} />
      </Col>
      <Col span={12}>
        <ProFormSelect
          name="to_status"
          label={t(`${P}.form.toStatus`)}
          options={EQUIPMENT_STATUS_OPTIONS}
          allowClear
        />
      </Col>
      <Col span={24}>
        <ProFormTextArea name="reason" label={t(`${P}.form.reason`)} rules={[{ required: true }]} />
      </Col>
    </Row>
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={equipmentTransferFormPageHeader}>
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
              {renderTransferFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<TransferApplication>
          viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.equipmentTransfers)}
          headerTitle={t(`${P}.title`)}
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.equipment-transfers-width-v2"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch={true}
          pinnedTabsField={APPROVAL_DOC_PINNED_STATUS_FIELD}
          skipFuzzyPinyinClientFilter
          onRow={(record) => ({
            onClick: () => perms.canRead && handleDetail(record),
            style: { cursor: perms.canRead ? 'pointer' : undefined },
          })}
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const listParams = resolveApprovalDocListParams(searchFormValues, sort, {
                docDateRangeKeys: ['transfer_date_range', 'transferDateRange'],
                docDateParamPrefix: 'transfer',
              });
              const res = await transferApplicationsApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
              });
              const { data, total } = normalizeEquipmentListResponse(res);
              return { data: data as TransferApplication[], success: true, total };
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
        title={`${t(`${P}.detailTitle`, { defaultValue: t('common.detail') })}${detail?.application_no ? ` - ${detail.application_no}` : ''}`}
        onClose={closeDetail}
        basicColumns={detailBasicColumns}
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
        onCancel={() => setRejectModalVisible(false)}
        onOk={async () => {
          if (!rejectTarget?.id || !rejectReason.trim()) return;
          await transferApplicationsApi.reject(rejectTarget.id, { reject_reason: rejectReason });
          messageApi.success(t(`${P}.rejectSuccess`));
          setRejectModalVisible(false);
          actionRef.current?.reload();
        }}
      >
        <Input.TextArea rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
      </Modal>
    </>
  );
};

export default EquipmentTransfersPage;