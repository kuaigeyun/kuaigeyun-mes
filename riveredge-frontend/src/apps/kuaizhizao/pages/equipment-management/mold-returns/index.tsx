import React, { useRef, useState, useMemo, useEffect, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProForm,
  ProFormDatePicker,
  ProFormDigit,
  ProFormSelect,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Col, Row, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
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
  MOLD_RETURN_LIST_PATH,
  moldReturnCreatePath,
  moldReturnEditPath,
} from './moldReturnPaths';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { rowActionKind } from '../../../../../components/uni-action';
import { borrowsApi, returnsApi } from '../../../services/moldOps';
import { formDateRangeFormItemProps, toApiDateString } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import {
  normalizeEquipmentListResponse,
  resolveAssetWorkflowListParams,
} from '../../../utils/equipmentListCore';
import {
  buildDetailDrawerEditExtra,
  EquipmentMasterDetailDrawer,
  useEquipmentDetailDrawer,
} from '../shared/equipmentMasterDataDetail';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';

const P = 'app.kuaizhizao.moldOps.return';
const RESOURCE = 'kuaizhizao:mold-return';

interface MoldReturn {
  id?: number;
  document_no?: string;
  return_no?: string;
  borrow_id?: number;
  borrow_no?: string;
  borrow_document_no?: string;
  mold_id?: number;
  mold_code?: string;
  mold_name?: string;
  return_date?: string;
  manufacture_qty?: number;
  usage_count?: number;
  remark?: string;
  updated_at?: string;
}

type BorrowOption = {
  label: string;
  value: number;
  moldId: number;
};

const MoldReturnsPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const editRouteMatch = location.pathname.match(/\/mold-returns\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/mold-returns/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveMoldReturnFormPage = useLeaveFormTab(MOLD_RETURN_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const pushHandledRef = useRef<string | null>(null);
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const perms = useResourcePermissions(RESOURCE);
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<any>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);
  const [borrowOptions, setBorrowOptions] = useState<BorrowOption[]>([]);
  const { open: detailVisible, loading: detailLoading, detail, openDetail, closeDetail } =
    useEquipmentDetailDrawer<MoldReturn>();

  const handleDetail = useCallback(
    (record: MoldReturn) => {
      if (!record.id) return;
      void openDetail(() => returnsApi.get(record.id!), t(`${P}.listFailed`));
    },
    [openDetail, t],
  );

  const loadBorrowOptions = useCallback(async (): Promise<BorrowOption[]> => {
    const res = await borrowsApi.listOutstanding({ limit: 500 });
    const options = (res.items ?? []).map(
      (b: {
        id: number;
        document_no?: string;
        borrow_no?: string;
        mold_name?: string;
        mold_id?: number;
      }) => ({
        label: `${b.document_no ?? b.borrow_no ?? b.id} - ${b.mold_name ?? ''}`,
        value: b.id,
        moldId: Number(b.mold_id),
      }),
    );
    setBorrowOptions(options);
    return options;
  }, []);

  const applyUsagePreview = useCallback(
    async (borrowId: number) => {
      try {
        const preview = await returnsApi.usagePreview(borrowId);
        formRef.current?.setFieldsValue({
          borrow_id: borrowId,
          mold_id: preview.mold_id,
          manufacture_qty: preview.manufacture_qty ?? undefined,
          usage_count: preview.usage_count ?? 1,
        });
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t(`${P}.usagePreviewFailed`)));
      }
    },
    [messageApi, t],
  );

  const buildMoldReturnCreateUrl = useCallback((prefillBorrowId?: number) => {
    if (prefillBorrowId == null || !Number.isFinite(prefillBorrowId)) {
      return moldReturnCreatePath();
    }
    const qs = new URLSearchParams();
    qs.set('borrow_id', String(prefillBorrowId));
    return `${moldReturnCreatePath()}?${qs.toString()}`;
  }, []);

  const handleCreate = useCallback(() => {
    navigate(moldReturnCreatePath());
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
    const borrowIdRaw = searchParams.get('borrow_id');
    if (!borrowIdRaw || !perms.canCreate) return;
    if (pushHandledRef.current === borrowIdRaw) return;
    const borrowId = Number(borrowIdRaw);
    if (!Number.isFinite(borrowId)) return;
    pushHandledRef.current = borrowIdRaw;
    const next = new URLSearchParams(searchParams);
    next.delete('borrow_id');
    setSearchParams(next, { replace: true });
    navigate(buildMoldReturnCreateUrl(borrowId));
  }, [
    buildMoldReturnCreateUrl,
    isFormPage,
    navigate,
    perms.canCreate,
    searchParams,
    setSearchParams,
  ]);

  const handleEdit = useCallback(
    (record: MoldReturn) => {
      if (!record.id) return;
      navigate(moldReturnEditPath(record.id));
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
      const urlBorrowId = Number(searchParams.get('borrow_id') || 0) || undefined;
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({
        return_date: dayjs(),
        usage_count: 1,
        borrow_id: urlBorrowId,
      });
      void (async () => {
        setFormPageLoading(true);
        try {
          const options = await loadBorrowOptions();
          if (urlBorrowId) {
            const moldId = options.find((o) => o.value === urlBorrowId)?.moldId;
            if (moldId) {
              formRef.current?.setFieldsValue({ mold_id: moldId });
            }
            await applyUsagePreview(urlBorrowId);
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
        const returnDetail = await returnsApi.get(editRouteId);
        await loadBorrowOptions();
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          borrow_id: returnDetail.borrow_id,
          mold_id: returnDetail.mold_id,
          return_date: returnDetail.return_date ? dayjs(returnDetail.return_date) : dayjs(),
          manufacture_qty: returnDetail.manufacture_qty,
          usage_count: returnDetail.usage_count,
          remark: returnDetail.remark,
        });
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t(`${P}.listFailed`)));
        leaveMoldReturnFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    applyUsagePreview,
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveMoldReturnFormPage,
    loadBorrowOptions,
    location.key,
    messageApi,
    searchParams,
    t,
  ]);

  const executeDelete = async (keys: React.Key[]) => {
    try {
      for (const id of keys) {
        await returnsApi.delete(Number(id));
      }
      messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
      actionRef.current?.reload();
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
    }
  };

  const handleSubmit = async (values: Record<string, unknown>) => {
    const borrowId = Number(values.borrow_id);
    const moldIdFromOption = borrowOptions.find((o) => o.value === borrowId)?.moldId;
    const moldId = Number(values.mold_id ?? moldIdFromOption);
    if (!Number.isFinite(moldId) || moldId <= 0) {
      messageApi.error(t(`${P}.moldRequired`));
      return;
    }
    const payload = {
      mold_id: moldId,
      borrow_id: Number.isFinite(borrowId) ? borrowId : undefined,
      return_date: toApiDateString(values.return_date),
      usage_count: Number(values.usage_count) || 1,
      remark: values.remark,
    };
    setFormSubmitting(true);
    try {
      if (isEditPage && editRouteId) {
        await returnsApi.update(editRouteId, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await returnsApi.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      actionRef.current?.reload();
      if (detailVisible && detail?.id === editRouteId && editRouteId) {
        void handleDetail({ id: editRouteId });
      }
      leaveMoldReturnFormPage();
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
    } finally {
      setFormSubmitting(false);
    }
  };

  const detailColumns: ProDescriptionsItemProps<MoldReturn>[] = useMemo(
    () => [
      {
        title: t(`${P}.col.returnNo`),
        dataIndex: 'document_no',
        render: (_, r) => r.document_no ?? r.return_no ?? '-',
      },
      {
        title: t(`${P}.col.borrowNo`),
        dataIndex: 'borrow_document_no',
        render: (_, r) => r.borrow_document_no ?? r.borrow_no ?? '-',
      },
      { title: t(`${P}.col.mold`), dataIndex: 'mold_name' },
      { title: t(`${P}.col.returnDate`), dataIndex: 'return_date', valueType: 'date' },
      { title: t(`${P}.col.manufactureQty`), dataIndex: 'manufacture_qty' },
      { title: t(`${P}.col.usageCount`), dataIndex: 'usage_count' },
      { title: t('common.remark'), dataIndex: 'remark', span: 2 },
    ],
    [t],
  );

  const columns: ProColumns<MoldReturn>[] = useMemo(
    () =>
      alignProColumns<MoldReturn>(
        [
          {
            title: t(`${P}.col.returnDate`),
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
            title: t(`${P}.col.returnNo`),
            dataIndex: 'document_no',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            fixed: 'left',
            sorter: true,
            search: { order: 30 } as ProColumns['search'],
            render: (_, r) => {
              const no = r.document_no ?? r.return_no;
              return no != null && no !== '' ? String(no) : '-';
            },
          },
          {
            title: t(`${P}.col.borrowNo`),
            dataIndex: 'borrow_document_no',
            width: 130,
            minWidth: 130,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
            render: (_, r) => {
              const no = r.borrow_document_no ?? r.borrow_no;
              return no != null && no !== '' ? String(no) : '-';
            },
          },
          {
            title: t(`${P}.col.mold`),
            dataIndex: 'mold_name',
            minWidth: 160,
            uniTablePrimaryFlex: true,
            uniTableRemainderFlex: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
            render: (_, r) => (r.mold_name != null && r.mold_name !== '' ? String(r.mold_name) : '-'),
          },
          {
            title: t(`${P}.col.returnDate`),
            dataIndex: 'return_date',
            width: 132,
            minWidth: 132,
            uniTableKeepWidth: true,
            resizable: false,
            sorter: true,
            hideInSearch: true,
            valueType: 'date',
          },
          {
            title: t(`${P}.col.manufactureQty`),
            dataIndex: 'manufacture_qty',
            width: 100,
            minWidth: 100,
            uniTableKeepWidth: true,
            resizable: false,
            sorter: true,
            hideInSearch: true,
            render: (_, r) => (r.manufacture_qty != null ? String(r.manufacture_qty) : '-'),
          },
          {
            title: t(`${P}.col.usageCount`),
            dataIndex: 'usage_count',
            width: 90,
            minWidth: 90,
            uniTableKeepWidth: true,
            resizable: false,
            sorter: true,
            hideInSearch: true,
            render: (_, r) => (r.usage_count != null ? String(r.usage_count) : '-'),
          },
          ...buildDocumentAuditColumns<Record<string, unknown>>(t),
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
                {perms.canUpdate && (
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
              </>
            ),
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      ),
    [t, perms, handleDetail, handleEdit],
  );

  const moldReturnFormPageTitle = isCreatePage ? t(`${P}.createModal`) : t(`${P}.editModal`);

  const moldReturnFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveMoldReturnFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {moldReturnFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveMoldReturnFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderMoldReturnFormFields = () => (
    <Row gutter={16}>
      <Col span={24}>
        <ProFormSelect
          name="borrow_id"
          label={t(`${P}.form.borrow`)}
          options={borrowOptions}
          rules={[{ required: true }]}
          showSearch
          disabled={isEditPage}
          fieldProps={{
            onChange: (value: number) => {
              const moldId = borrowOptions.find((o) => o.value === value)?.moldId;
              formRef.current?.setFieldsValue({ mold_id: moldId });
              if (value) void applyUsagePreview(value);
            },
          }}
        />
        <ProFormDigit name="mold_id" hidden />
      </Col>
      <Col span={12}>
        <ProFormDatePicker
          name="return_date"
          label={t(`${P}.col.returnDate`)}
          rules={[{ required: true }]}
          fieldProps={EQUIPMENT_DATE_FIELD_PROPS}
        />
      </Col>
      <Col span={12}>
        <ProFormDigit
          name="manufacture_qty"
          label={t(`${P}.col.manufactureQty`)}
          min={0}
          fieldProps={{ disabled: true }}
          tooltip={t(`${P}.form.manufactureQtyHint`)}
        />
      </Col>
      <Col span={12}>
        <ProFormDigit
          name="usage_count"
          label={t(`${P}.col.usageCount`)}
          min={1}
          rules={[{ required: true }]}
        />
      </Col>
      <Col span={24}>
        <ProFormTextArea name="remark" label={t('common.remark')} fieldProps={{ rows: 2 }} />
      </Col>
    </Row>
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={moldReturnFormPageHeader}>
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
              {renderMoldReturnFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<MoldReturn>
          viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.moldReturns)}
          headerTitle={t(`${P}.title`)}
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.mold-returns-width-v3"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch
          skipFuzzyPinyinClientFilter
          request={async (params, sort, _filter, searchFormValues) => {
            try {
              const listParams = resolveAssetWorkflowListParams(searchFormValues, sort);
              const res = await returnsApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
              });
              const { data, total } = normalizeEquipmentListResponse(res);
              return { data: data as MoldReturn[], success: true, total };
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
          deleteConfirmDescription={(count) => t('common.batchDeleteContent', { count: count })}
          onDelete={executeDelete}
          enableRowSelection={perms.canDelete}
        />
      </ListPageTemplate>

      <EquipmentMasterDetailDrawer
        open={detailVisible}
        loading={detailLoading}
        detail={detail}
        title={`${t('common.detail')}${detail?.document_no ?? detail?.return_no ? ` - ${detail.document_no ?? detail.return_no}` : ''}`}
        onClose={closeDetail}
        basicColumns={detailColumns}
        extra={buildDetailDrawerEditExtra(t, Boolean(detail && perms.canUpdate), () => {
          if (!detail?.id) return;
          closeDetail();
          handleEdit(detail);
        })}
      />
    </>
  );
};

export default MoldReturnsPage;