/**
 * 技能管理页面
 */

import React, { useRef, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { ActionType, ProColumns, ProDescriptionsItemProps, type ProFormInstance } from '@ant-design/pro-components';
import { App, Button, Space, Spin, Typography, theme as AntdTheme } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { UniTable, type UniTableRequestMeta } from '../../../../../components/uni-table';
import { rowActionKind } from '../../../../../components/uni-action';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { SKILL_LIST_PATH, skillCreatePath, skillEditPath } from './skillPaths';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { buildDetailDrawerEditExtra } from '../../equipment-management/shared/equipmentMasterDataDetail';
import { PerformanceConfigDetailDrawer } from '../shared/performanceConfigDetailDrawer';
import { skillApi } from '../../../services/performance';
import { SkillFormModal } from '../../../components/SkillFormModal';
import type { Skill } from '../../../types/performance';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  getPerformanceActiveValueEnum,
  renderActiveTag,
  renderPerformanceTypeMarker,
} from '../components/performanceMeta';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import {
  normalizePerformanceListResponse,
  PERFORMANCE_PINNED_ACTIVE_FIELD,
  resolveSkillListParams,
} from '../../../utils/performanceListCore';

const SKILL_RESOURCE = 'kuaizhizao:performance-skills';

const SkillsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/skills\/([^/]+)\/edit$/);
  const editRouteUuid = editRouteMatch ? decodeURIComponent(editRouteMatch[1]) : null;
  const isEditPage = Boolean(editRouteUuid);
  const isCreatePage = location.pathname.endsWith('/skills/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveSkillFormPage = useLeaveFormTab(SKILL_LIST_PATH);
  const skillFormRef = useRef<ProFormInstance>();
  const [formSubmitting, setFormSubmitting] = useState(false);
  const { token } = AntdTheme.useToken();
  const skillDetailDrawerZIndex = token.zIndexPopupBase;
  const { message: messageApi } = App.useApp();
  const skillPerms = useResourcePermissions(SKILL_RESOURCE);
  const actionRef = useRef<ActionType>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [skillDetail, setSkillDetail] = useState<Skill | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRetryUuidRef = useRef<string | null>(null);

  const {
    customFields,
    customFieldValues,
    generateCustomFieldColumns,
    enrichRecordsWithCustomFields,
    loadFieldValuesForDetail,
    resetDetailFieldValues,
  } = useCustomFieldsForList<Skill>({ tableName: 'master_data_skills' });
  const skillDetailColumns: ProDescriptionsItemProps<Skill>[] = useMemo(
    () => [
      { title: t('app.kuaizhizao.performance.skills.columns.skillCode'), dataIndex: 'code' },
      { title: t('app.kuaizhizao.performance.skills.columns.skillName'), dataIndex: 'name' },
      {
        title: t('app.kuaizhizao.performance.skills.columns.category'),
        dataIndex: 'category',
        render: (_, record) => renderPerformanceTypeMarker(record?.category),
      },
      { title: t('common.remark'), dataIndex: 'description', span: 2 },
      {
        title: t('app.kuaizhizao.performance.holidays.columns.activeStatus'),
        dataIndex: 'isActive',
        render: (_, record) => renderActiveTag(t, record?.isActive),
      },
      { title: t('common.createdAt'), dataIndex: 'createdAt', valueType: 'dateTime' },
      { title: t('common.updatedAt'), dataIndex: 'updatedAt', valueType: 'dateTime' },
    ],
    [t],
  );

  const handleCreate = () => {
    navigate(skillCreatePath());
  };

  const openSkillEdit = (record: Skill) => {
    if (!record?.uuid) return;
    navigate(skillEditPath(record.uuid));
  };

  const handleFormSuccess = () => {
    leaveSkillFormPage();
    actionRef.current?.reload();
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    if (keys.length === 0) {
      messageApi.warning(t('common.selectToDelete'));
      return;
    }
    try {
      let successCount = 0;
      let failCount = 0;
      const errors: string[] = [];
      for (const key of keys) {
        try {
          await skillApi.delete(key.toString());
          successCount++;
        } catch (error: unknown) {
          failCount++;
          const err = error as { message?: string };
          errors.push(err.message || t('common.deleteFailed'));
        }
      }
      if (successCount > 0) messageApi.success(t('common.batchDeleteSuccess', { count: successCount }));
      if (failCount > 0) {
        messageApi.error(
          t('common.batchDeletePartial', {
            count: failCount,
            errors: errors.length > 0 ? '：' + errors.join('; ') : '',
          }),
        );
      }
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: unknown) {
      const err = error as { message?: string };
      messageApi.error(err.message || t('common.batchDeleteFailed'));
    }
  };

  const loadDetail = async (uuid: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const detail = await skillApi.get(uuid);
      setSkillDetail(detail);
      if (detail.id != null) {
        await loadFieldValuesForDetail(detail.id);
      }
    } catch (error) {
      setSkillDetail(null);
      setDetailError(getApiErrorMessage(error, t('app.master-data.skills.getDetailFailed')));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleOpenDetail = (record: Skill) => {
    detailRetryUuidRef.current = record.uuid;
    setDrawerVisible(true);
    setSkillDetail(null);
    setDetailError(null);
    void loadDetail(record.uuid);
  };

  const handleCloseDetail = () => {
    setDrawerVisible(false);
    setSkillDetail(null);
    setDetailError(null);
    resetDetailFieldValues();
  };

  useSubmitShortcut(() => void skillFormRef.current?.submit?.(), isFormPage);

  const skillFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveSkillFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {isCreatePage
            ? t('app.kuaioa.menu.skills.new')
            : t('app.kuaioa.menu.skills.edit')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveSkillFormPage}
        onSaveDraft={() => void skillFormRef.current?.submit?.()}
        onPrimarySubmit={() => void skillFormRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const columns: ProColumns<Skill>[] = useMemo(() => {
    const customFieldColumns = generateCustomFieldColumns();
    return alignProColumns<Skill>(
      [
        {
          title: t('app.kuaizhizao.performance.skills.columns.skillCode'),
          dataIndex: 'code',
          width: 120,
          minWidth: 120,
          uniTableKeepWidth: true,
          resizable: false,
          fixed: 'left',
          sorter: true,
          copyable: true,
        },
        {
          title: t('app.kuaizhizao.performance.skills.columns.skillName'),
          dataIndex: 'name',
          width: 160,
          minWidth: 160,
          uniTableKeepWidth: true,
          resizable: false,
          ellipsis: true,
          sorter: true,
        },
        {
          title: t('app.kuaizhizao.performance.skills.columns.category'),
          dataIndex: 'category',
          ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
          sorter: true,
          render: (_, r) => renderPerformanceTypeMarker(r.category),
        },
        {
          title: t('common.remark'),
          dataIndex: 'description',
          minWidth: 160,
          uniTableRemainderFlex: true,
          uniTablePrimaryFlex: true,
          resizable: false,
          ellipsis: true,
          hideInSearch: true,
        },
        ...customFieldColumns,
        {
          title: t('common.enabled'),
          dataIndex: 'isActive',
          hideInTable: true,
          valueType: 'select',
          valueEnum: getPerformanceActiveValueEnum(t),
        },
        ...buildDocumentAuditColumns<Skill>(t),
        {
          title: t('common.enabled'),
          dataIndex: 'isActive',
          ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
          hideInSearch: true,
          render: (_, r) => renderActiveTag(t, r.isActive),
        },
        {
          title: t('common.actions'),
          key: 'action',
          fixed: 'right',
          hideInSearch: true,
          render: (_, record) => {
            const parts: React.ReactNode[] = [];
            if (skillPerms.canRead) {
              parts.push(
                <Button key="view" {...rowActionKind('read')} onClick={() => handleOpenDetail(record)} />,
              );
            }
            if (skillPerms.canUpdate) {
              parts.push(
                <Button key="edit" {...rowActionKind('update')} onClick={() => openSkillEdit(record)} />,
              );
            }
            return parts;
          },
        },
      ],
      SALES_DOC_LIST_FIELD_RANK,
    );
  }, [t, customFields, generateCustomFieldColumns, skillPerms]);

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={skillFormPageHeader}>
        <Spin spinning={formSubmitting}>
          <div className="form-modal-content-inner">
            <SkillFormModal
              embedded
              open
              formRef={skillFormRef}
              editUuid={isCreatePage ? null : editRouteUuid}
              onSubmittingChange={setFormSubmitting}
              onClose={leaveSkillFormPage}
              onSuccess={handleFormSuccess}
            />
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<Skill>
          headerTitle={t('app.kuaizhizao.performance.skills.pageTitle')}
          actionRef={actionRef}
          columns={columns}
          columnPersistenceId="apps.kuaizhizao.pages.performance.skills.v4"
          viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('kuaizhizao.skills')}
          request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
            const pageSize = params.pageSize || 20;
            const skip = ((params.current || 1) - 1) * pageSize;
            const listParams = resolveSkillListParams(searchFormValues, sort);
            try {
              const result = await skillApi.list({ skip, limit: pageSize, ...listParams });
              const { data: raw, total } = normalizePerformanceListResponse(result);
              const enrichedRows =
                meta?.purpose === 'prefetch'
                  ? (raw as Skill[])
                  : await enrichRecordsWithCustomFields(raw as Skill[]);
              return { data: enrichedRows, success: true, total };
            } catch (error: unknown) {
              const err = error as { message?: string };
              messageApi.error(err.message || t('app.kuaizhizao.performance.skills.messages.loadListFailed'));
              return { data: [], success: false, total: 0 };
            }
          }}
          rowKey="uuid"
          showAdvancedSearch={true}
          skipFuzzyPinyinClientFilter
          pinnedTabsField={PERFORMANCE_PINNED_ACTIVE_FIELD}
          pagination={{ defaultPageSize: 20, showSizeChanger: true }}
          showCreateButton={skillPerms.canCreate}
          createButtonText={t('app.kuaizhizao.performance.skills.createButton')}
          onCreate={handleCreate}
          enableRowSelection={skillPerms.canDelete}
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          showDeleteButton={skillPerms.canDelete}
          onDelete={handleBatchDelete}
          deleteConfirmTitle={(count) => t('common.confirmBatchDeleteContent', { count })}
          deleteButtonText={t('common.delete')}
        />
      </ListPageTemplate>
      <PerformanceConfigDetailDrawer
        title={t('app.kuaizhizao.performance.skills.detailTitle')}
        open={drawerVisible}
        zIndex={skillDetailDrawerZIndex}
        onClose={handleCloseDetail}
        loading={detailLoading}
        error={detailError}
        onRetry={() => {
          const uuid = detailRetryUuidRef.current;
          if (uuid) void loadDetail(uuid);
        }}
        detail={skillDetail}
        detailColumns={skillDetailColumns}
        customFields={customFields}
        customFieldValues={customFieldValues}
        extra={buildDetailDrawerEditExtra(t, Boolean(skillDetail && skillPerms.canUpdate), () => {
          if (!skillDetail) return;
          openSkillEdit(skillDetail);
        })}
      />
    </>
  );
};

export default SkillsPage;