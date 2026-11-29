import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ActionType, ProColumns, ProFormInstance } from '@ant-design/pro-components';
import { ProForm, ProFormSwitch, ProFormText } from '@ant-design/pro-components';
import { App, Button, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
} from '../../../../../components/layout-templates';
import { UniTable } from '../../../../../components/uni-table';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { UniBatchMenuButton } from '../../../../../components/uni-batch';
import { rowActionKind } from '../../../../../components/uni-action';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  financeMiscCategoryService,
  type MiscCategory,
  type MiscCategoryKind,
} from '../../../services/finance/finance-misc-category';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import {
  FINANCE_MISC_CATEGORY_LIST_PATH,
  financeMiscCategoryCreatePath,
  financeMiscCategoryEditPath,
  parseMiscCategoryKind,
} from './financeMiscCategoryPaths';

const RESOURCE = 'kuaicaiwu:finance-misc-category';
const NS = 'app.kuaicaiwu.miscCategory';

const FinanceMiscCategoriesPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/finance-misc-categories\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/finance-misc-categories/new');
  const isFormPage = isCreatePage || isEditPage;
  const kindFromRoute = parseMiscCategoryKind(new URLSearchParams(location.search).get('kind'));
  const leaveMiscCategoryFormPage = useLeaveFormTab(FINANCE_MISC_CATEGORY_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const miscCategoryFormRef = useRef<ProFormInstance>();
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [editingForForm, setEditingForForm] = useState<MiscCategory | null>(null);
  const [formKind, setFormKind] = useState<MiscCategoryKind | null>(null);
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>();
  const tableRowsRef = useRef<MiscCategory[]>([]);
  const perms = useResourcePermissions(RESOURCE);
  const [kind, setKind] = useState<MiscCategoryKind>('income');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const openCreate = () => navigate(financeMiscCategoryCreatePath(kind));

  const openEdit = (record: MiscCategory) => {
    if (record?.id == null) return;
    navigate(financeMiscCategoryEditPath(kind, record.id));
  };

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      setEditingForForm(null);
      setFormKind(null);
      return;
    }
    if (kindFromRoute == null) {
      messageApi.warning(t(`${NS}.kindRequired`));
      leaveMiscCategoryFormPage();
      return;
    }
    setFormKind(kindFromRoute);
    if (isCreatePage) {
      const initKey = `create-${kindFromRoute}`;
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      setEditingForForm(null);
      miscCategoryFormRef.current?.resetFields();
      miscCategoryFormRef.current?.setFieldsValue({ is_active: true });
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${kindFromRoute}-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void financeMiscCategoryService
      .list(kindFromRoute, { ensure_defaults: true })
      .then((rows) => {
        const list = Array.isArray(rows) ? rows : [];
        const detail = list.find((row) => Number(row.id) === editRouteId) ?? null;
        if (!detail) {
          messageApi.error(t('common.loadFailed'));
          leaveMiscCategoryFormPage();
          return;
        }
        setEditingForForm(detail);
        miscCategoryFormRef.current?.setFieldsValue({
          name: detail.name,
          default_gl_account_code: detail.default_gl_account_code ?? undefined,
          is_active: detail.is_active,
        });
      })
      .catch((e) => {
        messageApi.error(getApiErrorMessage(e, t('common.loadFailed')));
        leaveMiscCategoryFormPage();
      })
      .finally(() => setFormPageLoading(false));
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    kindFromRoute,
    leaveMiscCategoryFormPage,
    messageApi,
    t,
  ]);

  const handleFormFinish = async (values: Record<string, unknown>) => {
    const activeKind = formKind ?? kindFromRoute;
    if (!activeKind) return;
    try {
      setFormSubmitting(true);
      if (isEditPage && editingForForm) {
        await financeMiscCategoryService.update(activeKind, editingForForm.id, values);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await financeMiscCategoryService.create(activeKind, values);
        messageApi.success(t('common.createSuccess'));
      }
      leaveMiscCategoryFormPage();
      actionRef.current?.reload();
    } catch (e) {
      messageApi.error(getApiErrorMessage(e, t('common.saveFailed')));
    } finally {
      setFormSubmitting(false);
    }
  };

  useSubmitShortcut(() => void miscCategoryFormRef.current?.submit?.(), isFormPage);

  const miscCategoryFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveMiscCategoryFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {isCreatePage
            ? t('app.kuaizhizao.menu.finance-management.finance-misc-categories.new')
            : t('app.kuaizhizao.menu.finance-management.finance-misc-categories.edit')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveMiscCategoryFormPage}
        onSaveDraft={() => void miscCategoryFormRef.current?.submit?.()}
        onPrimarySubmit={() => void miscCategoryFormRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const handleBatchDelete = async (keys: React.Key[]) => {
    for (const key of keys) {
      await financeMiscCategoryService.delete(kind, Number(key));
    }
    messageApi.success(t(`${NS}.batchDeleted`, { count: keys.length }));
    setSelectedRowKeys([]);
    actionRef.current?.reload();
  };

  const handleBatchSetActive = async (keys: React.Key[], isActive: boolean) => {
    for (const key of keys) {
      await financeMiscCategoryService.update(kind, Number(key), { is_active: isActive });
    }
    messageApi.success(t(isActive ? `${NS}.batchEnabled` : `${NS}.batchDisabled`, { count: keys.length }));
    setSelectedRowKeys([]);
    actionRef.current?.reload();
  };

  const columns: ProColumns<MiscCategory>[] = useMemo(
    () => [
      {
        title: t(`${NS}.col.code`),
        dataIndex: 'code',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
      },
      { title: t(`${NS}.col.name`), dataIndex: 'name', ellipsis: true },
      {
        title: t(`${NS}.col.active`),
        dataIndex: 'is_active',
        width: 88,
        minWidth: 88,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, r) =>
          r.is_active ? (
            <MarkerTag color="success">{t('common.enabled')}</MarkerTag>
          ) : (
            <MarkerTag>{t('common.disabled')}</MarkerTag>
          ),
      },
      {
        title: t(`${NS}.col.glAccount`),
        dataIndex: 'default_gl_account_code',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
      },
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => {
          const actions: React.ReactNode[] = [];
          if (perms.canUpdate) {
            actions.push(
              <Button
                key="edit"
                type="link"
                size="small"
                {...rowActionKind('update')}
                onClick={() => openEdit(record)}
              />,
            );
          }
          return actions;
        },
      },
    ],
    [perms.canUpdate, t],
  );

  const kindSegment = useMemo(
    () => (
      <ThemedSegmented
        surfaceBackground
        value={kind}
        onChange={(v) => {
          setKind(v as MiscCategoryKind);
          setSelectedRowKeys([]);
        }}
        options={[
          { label: t(`${NS}.tab.income`), value: 'income' },
          { label: t(`${NS}.tab.expense`), value: 'expense' },
        ]}
      />
    ),
    [kind, t],
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={miscCategoryFormPageHeader}>
        <Spin spinning={formPageLoading || formSubmitting}>
          <div className="form-modal-content-inner">
            <ProForm
              formRef={miscCategoryFormRef}
              layout="vertical"
              submitter={false}
              initialValues={{ is_active: true }}
              onFinish={handleFormFinish}
              onFinishFailed={({ errorFields }) => {
                const first = errorFields?.[0];
                const errText = first?.errors?.filter(Boolean)[0];
                messageApi.error(
                  errText || t('components.layoutTemplates.formModal.checkFormHint'),
                );
              }}
              scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
            >
              {isCreatePage ? (
                <ProFormText name="code" label={t(`${NS}.col.code`)} rules={[{ required: true }]} />
              ) : null}
              <ProFormText name="name" label={t(`${NS}.col.name`)} rules={[{ required: true }]} />
              <ProFormText name="default_gl_account_code" label={t(`${NS}.col.glAccount`)} />
              <ProFormSwitch name="is_active" label={t(`${NS}.col.active`)} />
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <ListPageTemplate>
      <UniTable<MiscCategory>
        actionRef={actionRef}
        rowKey="id"
        permissionResource={RESOURCE}
        columnPersistenceId="apps.kuaizhizao.pages.finance-management.finance-misc-categories.list-v2"
        columns={columns}
        params={{ kind }}
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        beforeSearchButtons={kindSegment}
        enableRowSelection={perms.canDelete || perms.canUpdate}
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        showCreateButton={perms.canCreate}
        createButtonText={t(`${NS}.createButton`)}
        onCreate={openCreate}
        showDeleteButton={perms.canDelete}
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={t('app.kuaicaiwu.common.confirmBatchDelete')}
        deleteConfirmDescription={(count) => t(`${NS}.batchDeleteConfirm`, { count })}
        toolBarActionsAfterDelete={
          perms.canUpdate
            ? [
                <UniBatchMenuButton
                  key="misc-category-batch-actions"
                  selectedRowKeys={selectedRowKeys}
                  buttonText={t('components.uniBatch.batchActions')}
                  menuItems={[
                    {
                      key: 'batch-enable',
                      label: t(`${NS}.batchEnable`),
                      onClick: (keys) => handleBatchSetActive(keys, true),
                    },
                    {
                      key: 'batch-disable',
                      label: t(`${NS}.batchDisable`),
                      onClick: (keys) => handleBatchSetActive(keys, false),
                    },
                  ]}
                />,
              ]
            : undefined
        }
        request={async (params) => {
          const activeKind = (params?.kind as MiscCategoryKind | undefined) ?? kind;
          const rows = await financeMiscCategoryService.list(activeKind, { ensure_defaults: true });
          const list = Array.isArray(rows) ? rows : [];
          return { data: list, success: true, total: list.length };
        }}
      />
    </ListPageTemplate>
  );
};

export default FinanceMiscCategoriesPage;