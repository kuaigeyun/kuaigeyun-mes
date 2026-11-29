import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActionType, ProColumns, ProFormInstance } from '@ant-design/pro-components';
import { App, Button, Input, Modal, Space, Spin, Typography } from 'antd';
import {
  ArrowLeftOutlined,
  CheckOutlined,
  CloseOutlined,
  RollbackOutlined,
  SendOutlined,
} from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { rowActionKind } from '../../../../../components/uni-action';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  DetailDrawerActions,
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
} from '../../../../../components/layout-templates';
import {
  OUTSOURCE_SETTLEMENT_LIST_PATH,
  outsourceSettlementCreatePath,
  outsourceSettlementEditPath,
} from './outsourceSettlementPaths';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { UniTable } from '../../../../../components/uni-table';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { hasReviewPermission } from '../../../../../utils/permissionContract';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import { MarkerTag, StatusTag } from '../../../../../constants/statusBadges';
import { formatBusinessDateOnly } from '../../../../../utils/format';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { pickListSearchKeyword, pickSearchString } from '../../../../../utils/tableQueryKey';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../../sales-management/shared/documentLineMaterialsPreview';
import {
  outsourceSettlementApi,
  type OutsourceSettlement,
} from '../../../services/outsource-settlement';
import OutsourceSettlementFormModal from './OutsourceSettlementFormModal';
import { OutsourceSettlementDetailDrawer } from './components/OutsourceSettlementDetailDrawer';

const RESOURCE = 'kuaizhizao:outsource-settlement';

const REVIEW_STATUS_COLOR: Record<string, string> = {
  草稿: 'default',
  待审核: 'processing',
  已审核: 'success',
};

const OutsourceSettlementsPage: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/settlements\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/settlements/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveSettlementFormPage = useLeaveFormTab(OUTSOURCE_SETTLEMENT_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const settlementFormRef = useRef<ProFormInstance>();
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [editingForForm, setEditingForForm] = useState<OutsourceSettlement | null>(null);
  const perms = useResourcePermissions(RESOURCE);
  const currentUser = useCurrentUser();
  const canReview = hasReviewPermission(currentUser ?? undefined, RESOURCE);
  const actionRef = useRef<ActionType>();
  const tableRowsRef = useRef<OutsourceSettlement[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<OutsourceSettlement | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRetryIdRef = useRef<number | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectRemarks, setRejectRemarks] = useState('');

  const settlementStatusValueEnum = useMemo(
    () => ({
      草稿: { text: '草稿' },
      待审核: { text: '待审核' },
      已审核: { text: '已审核' },
    }),
    [],
  );

  const loadDetail = useCallback(async (id: number) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      setDetail(await outsourceSettlementApi.get(id));
    } catch (error) {
      setDetail(null);
      setDetailError(getApiErrorMessage(error, t('common.loadFailed')));
    } finally {
      setDetailLoading(false);
    }
  }, [t]);

  const openDetail = (row: OutsourceSettlement) => {
    detailRetryIdRef.current = row.id;
    setDetailOpen(true);
    setDetail(null);
    setDetailError(null);
    void loadDetail(row.id);
  };

  const refreshDetail = async (id: number) => {
    setDetail(await outsourceSettlementApi.get(id));
    actionRef.current?.reload();
  };

  const openEdit = (row: OutsourceSettlement) => {
    if (row?.id == null) return;
    navigate(outsourceSettlementEditPath(row.id));
  };

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      setEditingForForm(null);
      return;
    }
    if (isCreatePage) {
      const initKey = 'create';
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      setEditingForForm(null);
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void outsourceSettlementApi
      .get(editRouteId)
      .then((detail) => setEditingForForm(detail))
      .catch(() => {
        messageApi.error(t('common.loadFailed'));
        leaveSettlementFormPage();
      })
      .finally(() => setFormPageLoading(false));
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveSettlementFormPage,
    messageApi,
    t,
  ]);

  useSubmitShortcut(() => void settlementFormRef.current?.submit?.(), isFormPage);

  const settlementFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveSettlementFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {isCreatePage
            ? t('app.kuaizhizao.menu.outsource-management.settlements.new')
            : t('app.kuaizhizao.menu.outsource-management.settlements.edit')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveSettlementFormPage}
        onSaveDraft={() => void settlementFormRef.current?.submit?.()}
        onPrimarySubmit={() => void settlementFormRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const handleBatchDelete = async (keys: React.Key[]) => {
    if (!keys.length) return;
    const rows = keys
      .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
      .filter((row): row is OutsourceSettlement => row != null);
    const deletable = rows.filter((row) => row.status === '草稿');
    if (deletable.length === 0) {
      messageApi.warning(t('app.kuaizhizao.outsourceManagement.settlement.batchDeleteNoneDeletable'));
      return;
    }
    if (deletable.length < rows.length) {
      messageApi.warning(t('app.kuaizhizao.outsourceManagement.settlement.batchDeletePartial'));
    }
    for (const row of deletable) {
      await outsourceSettlementApi.delete(row.id);
    }
    messageApi.success(
      t('app.kuaizhizao.outsourceManagement.settlement.batchDeleteSuccess', {
        count: deletable.length,
      }),
    );
    setSelectedRowKeys([]);
    if (detail?.id != null && deletable.some((row) => row.id === detail.id)) {
      setDetailOpen(false);
      setDetail(null);
    }
    actionRef.current?.reload();
  };

  const columns: ProColumns<OutsourceSettlement>[] = useMemo(
    () =>
      alignProColumns<OutsourceSettlement>(
        [
          {
            title: t('app.kuaizhizao.outsourceManagement.settlement.field.settlementCode'),
            dataIndex: 'settlement_code',
            width: 188,
            minWidth: 188,
            uniTableKeepWidth: true,
            resizable: false,
            fixed: 'left',
            copyable: true,
            hideInSearch: true,
          },
          {
            title: t('app.kuaizhizao.outsourceManagement.settlement.field.settlementCode'),
            dataIndex: 'settlement_code',
            hideInTable: true,
          },
          {
            title: t('app.kuaizhizao.outsourceManagement.settlement.field.supplierName'),
            dataIndex: 'supplier_name',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
          },
          {
            title: t('common.status'),
            dataIndex: 'status',
            hideInTable: true,
            valueType: 'select',
            valueEnum: settlementStatusValueEnum,
          },
          {
            title: t('app.kuaizhizao.outsourceManagement.settlement.field.settlementKind'),
            dataIndex: 'settlement_kind',
            width: 88,
            minWidth: 88,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, row) =>
              row.settlement_kind === 'credit' ? (
                <MarkerTag>{t('app.kuaizhizao.outsourceManagement.settlement.kindCredit')}</MarkerTag>
              ) : (
                <MarkerTag>{t('app.kuaizhizao.outsourceManagement.settlement.kindNormal')}</MarkerTag>
              ),
          },
          {
            title: t('app.kuaizhizao.outsourceManagement.settlement.field.invoiceStatus'),
            dataIndex: 'invoice_status',
            width: 96,
            minWidth: 96,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
          },
          {
            title: t('app.kuaizhizao.outsourceManagement.settlement.field.businessDate'),
            dataIndex: 'business_date',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, row) =>
              row.business_date ? formatBusinessDateOnly(String(row.business_date)) : '-',
          },
          {
            title: t('app.kuaizhizao.common.colLineMaterials'),
            ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
            render: (_, row) =>
              renderDocumentLineMaterialsPreview(
                (row.items || []).map((it) => ({ material_name: it.product_name })),
                t,
              ),
          },
          {
            title: t('app.kuaizhizao.outsourceManagement.settlement.field.totalAmount'),
            dataIndex: 'total_amount',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            align: 'right',
            hideInSearch: true,
            render: (_, row) => (row.total_amount != null ? row.total_amount : '-'),
          },
          {
            title: t('common.status'),
            key: 'lifecycle',
            dataIndex: 'status',
            fixed: 'right',
            hideInSearch: true,
            render: (_, row) => (
              <StatusTag color={REVIEW_STATUS_COLOR[row.status] ?? 'default'}>{row.status}</StatusTag>
            ),
          },
          {
            title: t('common.actions'),
            key: 'action',
            fixed: 'right',
            hideInSearch: true,
            render: (_, row) => [
              <Button {...rowActionKind('read')} key="read" onClick={() => openDetail(row)} />,
              perms.canUpdate && row.status === '草稿' ? (
                <Button
                  {...rowActionKind('update')}
                  key="edit"
                  onClick={() => void openEdit(row)}
                />
              ) : null,
              perms.canAction?.('submit') && row.status === '草稿' ? (
                <Button
                  key="submit"
                  {...rowActionKind('submit')}
                  onClick={async () => {
                    await outsourceSettlementApi.submit(row.id);
                    messageApi.success(t('app.kuaizhizao.outsourceManagement.settlement.submitSuccess'));
                    actionRef.current?.reload();
                  }}
                />
              ) : null,
            ],
          },
        ],
        GLOBAL_DOC_LIST_FIELD_RANK,
      ),
    [messageApi, perms, settlementStatusValueEnum, t],
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={settlementFormPageHeader}>
        <Spin spinning={formPageLoading || (isEditPage && editingForForm == null && !formPageLoading)}>
          <div className="form-modal-content-inner">
            <OutsourceSettlementFormModal
              embedded
              open
              formRef={settlementFormRef}
              editing={isCreatePage ? null : editingForForm}
              onSubmittingChange={setFormSubmitting}
              onClose={leaveSettlementFormPage}
              onSuccess={leaveSettlementFormPage}
            />
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <ListPageTemplate>
      <UniTable<OutsourceSettlement>
        actionRef={actionRef}
        columns={columns}
        columnPersistenceId="apps.kuaizhizao.pages.outsource-management.settlements.v4"
        rowKey="id"
        headerTitle={t('app.kuaizhizao.menu.outsource-management.settlements')}
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        pinnedTabsField="status"
        pinnedTabsValueEnum={settlementStatusValueEnum}
        enableRowSelection={perms.canDelete}
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        request={async (params, _sort, _filter, searchFormValues) => {
          const fuzzyKeyword = pickListSearchKeyword(searchFormValues);
          const settlementCode = pickSearchString(searchFormValues, 'settlement_code');
          const supplierName = pickSearchString(searchFormValues, 'supplier_name');
          const res = await outsourceSettlementApi.list({
            skip: ((params.current || 1) - 1) * (params.pageSize || 20),
            limit: params.pageSize,
            keyword: fuzzyKeyword ?? settlementCode ?? supplierName,
            status: pickSearchString(searchFormValues, 'status'),
          });
          return { data: res.items, total: res.total, success: true };
        }}
        showCreateButton={perms.canCreate}
        createButtonText={t('app.kuaizhizao.outsourceManagement.settlement.createTitle')}
        onCreate={() => navigate(outsourceSettlementCreatePath())}
        showDeleteButton={perms.canDelete}
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={(count) =>
          t('app.kuaizhizao.outsourceManagement.settlement.confirmBatchDelete', { count })
        }
      />

      <OutsourceSettlementDetailDrawer
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setDetail(null);
          setDetailError(null);
        }}
        record={detail}
        loading={detailLoading}
        error={detailError}
        onRetry={() => {
          const id = detailRetryIdRef.current;
          if (id != null) void loadDetail(id);
        }}
        extra={
          <DetailDrawerActions
            items={[
              {
                key: 'edit',
                visible: Boolean(detail && perms.canUpdate && detail.status === '草稿'),
                render: (
                  <Button
                    onClick={() => {
                      if (!detail) return;
                      openEdit(detail);
                    }}
                  >
                    {t('common.edit')}
                  </Button>
                ),
              },
              {
                key: 'submit',
                visible: Boolean(detail && perms.canAction?.('submit') && detail.status === '草稿'),
                render: (
                  <Button
                    icon={<SendOutlined />}
                    onClick={async () => {
                      if (!detail) return;
                      await outsourceSettlementApi.submit(detail.id);
                      await refreshDetail(detail.id);
                      messageApi.success(t('app.kuaizhizao.outsourceManagement.settlement.submitSuccess'));
                    }}
                  >
                    {t('components.uniAction.submit')}
                  </Button>
                ),
              },
              {
                key: 'audit',
                visible: Boolean(detail && detail.status === '待审核' && canReview),
                render: (
                  <Button
                    type="primary"
                    icon={<CheckOutlined />}
                    onClick={async () => {
                      if (!detail) return;
                      await outsourceSettlementApi.audit(detail.id);
                      await refreshDetail(detail.id);
                      messageApi.success(t('app.kuaizhizao.outsourceManagement.settlement.auditSuccess'));
                    }}
                  >
                    {t('components.uniAction.audit')}
                  </Button>
                ),
              },
              {
                key: 'reject',
                visible: Boolean(detail && detail.status === '待审核' && canReview),
                render: (
                  <Button
                    danger
                    icon={<CloseOutlined />}
                    onClick={() => {
                      setRejectRemarks('');
                      setRejectOpen(true);
                    }}
                  >
                    {t('components.uniAction.reject')}
                  </Button>
                ),
              },
              {
                key: 'revoke',
                visible: Boolean(detail && detail.status === '已审核' && canReview),
                render: (
                  <Button
                    icon={<RollbackOutlined />}
                    onClick={async () => {
                      if (!detail) return;
                      await outsourceSettlementApi.revoke(detail.id);
                      await refreshDetail(detail.id);
                      messageApi.success(t('app.kuaizhizao.outsourceManagement.settlement.revokeSuccess'));
                    }}
                  >
                    {t('components.uniAction.revoke')}
                  </Button>
                ),
              },
            ]}
          />
        }
      />

      <Modal
        open={rejectOpen}
        title={t('app.kuaizhizao.outsourceManagement.settlement.rejectTitle')}
        onCancel={() => setRejectOpen(false)}
        destroyOnHidden
        onOk={async () => {
          if (!detail) return;
          if (!rejectRemarks.trim()) {
            messageApi.warning(t('app.kuaizhizao.outsourceManagement.settlement.rejectPlaceholder'));
            return;
          }
          await outsourceSettlementApi.reject(detail.id, { review_remarks: rejectRemarks });
          setRejectOpen(false);
          await refreshDetail(detail.id);
          messageApi.success(t('app.kuaizhizao.outsourceManagement.settlement.rejectSuccess'));
        }}
      >
        <Input.TextArea
          rows={3}
          value={rejectRemarks}
          onChange={(e) => setRejectRemarks(e.target.value)}
          placeholder={t('app.kuaizhizao.outsourceManagement.settlement.rejectPlaceholder')}
        />
      </Modal>
    </ListPageTemplate>
  );
};

export default OutsourceSettlementsPage;
