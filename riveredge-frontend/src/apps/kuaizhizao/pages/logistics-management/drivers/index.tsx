import React, { useMemo, useRef, useState } from 'react';
import type { ActionType, ProColumns, ProDescriptionsItemProps } from '@ant-design/pro-components';
import { Button, message } from 'antd';
import { useTranslation } from 'react-i18next';
import { rowActionKind } from '../../../../../components/uni-action';
import { ListPageTemplate } from '../../../../../components/layout-templates';
import { UniTable, type UniTableRequestMeta } from '../../../../../components/uni-table';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import { buildDetailDrawerEditExtra } from '../../equipment-management/shared/equipmentMasterDataDetail';
import {
  alignDescriptionColumns,
  alignProColumns,
  MASTER_DATA_DETAIL_BASIC_FIELD_RANK,
} from '../../sales-management/shared/documentFieldAlignment';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { LogisticsMasterDetailDrawer } from '../shared/LogisticsMasterDetailDrawer';
import {
  renderLogisticsEnabledTag,
  renderLogisticsOwnershipTag,
} from '../shared/logisticsListPresentation';
import { deleteDriver, listDrivers, type Driver } from '../../../services/logistics';
import { DriverFormModal } from '../shared/DriverFormModal';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import { pickListSearchKeyword } from '../../../../../utils/tableQueryKey';

const DriversPage: React.FC = () => {
  const { t } = useTranslation();
  const perms = useResourcePermissions('kuaizhizao:driver');
  const actionRef = useRef<ActionType>();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Driver | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<Driver | null>(null);
  const {
    customFields: listCustomFields,
    customFieldValues: detailCustomFieldValues,
    generateCustomFieldColumns,
    enrichRecordsWithCustomFields,
    loadFieldValuesForDetail,
    resetDetailFieldValues,
  } = useCustomFieldsForList<Driver>({
    tableName: 'apps_kuaizhizao_drivers',
    hostResource: 'kuaizhizao:driver',
  });
  const customFieldColumns = generateCustomFieldColumns();

  const openCreate = () => {
    setEditing(null);
    setOpen(true);
  };

  const openEdit = (row: Driver) => {
    setEditing(row);
    setOpen(true);
  };

  const openDetail = (row: Driver) => {
    setDetail(row);
    setDetailOpen(true);
    resetDetailFieldValues();
    if (row.id != null) {
      void loadFieldValuesForDetail(row.id);
    }
  };

  const basicColumns = useMemo(
    () =>
      alignDescriptionColumns<Driver>(
        [
          { title: t('common.code'), dataIndex: 'code' },
          { title: t('app.kuaizhizao.logistics.field.driverName'), dataIndex: 'name' },
          { title: t('app.kuaizhizao.logistics.field.phone'), dataIndex: 'phone' },
          { title: t('app.kuaizhizao.logistics.field.licenseNumber'), dataIndex: 'license_number' },
          {
            title: t('app.kuaizhizao.logistics.field.ownership'),
            dataIndex: 'ownership',
            render: (_, record) => renderLogisticsOwnershipTag(t, record.ownership),
          },
          {
            title: t('common.enabled'),
            dataIndex: 'is_enabled',
            render: (_, record) => renderLogisticsEnabledTag(t, record.is_enabled),
          },
          { title: t('common.remark'), dataIndex: 'remark', span: 2 },
        ] as ProDescriptionsItemProps<Driver>[],
        MASTER_DATA_DETAIL_BASIC_FIELD_RANK,
      ),
    [t],
  );

  const columns: ProColumns<Driver>[] = useMemo(
    () =>
      alignProColumns<Driver>([
        {
          title: t('app.kuaizhizao.logistics.field.driverName'),
          key: 'logistics_driver_stacked',
          dataIndex: 'name',
          minWidth: 120,
          uniTableRemainderFlex: true,
          uniTablePrimaryFlex: true,
          resizable: false,
          ellipsis: true,
          fixed: 'left',
        },
        {
          title: t('common.code'),
          dataIndex: 'code',
          width: 88,
          minWidth: 88,
          uniTableKeepWidth: true,
          resizable: false,
        },
        {
          title: t('app.kuaizhizao.logistics.field.phone'),
          dataIndex: 'phone',
          width: 132,
          minWidth: 132,
          uniTableKeepWidth: true,
          resizable: false,
          render: (_, row) => row.phone || '-',
        },
        {
          title: t('app.kuaizhizao.logistics.field.ownership'),
          dataIndex: 'ownership',
          ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
          render: (_, row) => renderLogisticsOwnershipTag(t, row.ownership),
        },
        {
          title: t('common.enabled'),
          dataIndex: 'is_enabled',
          ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
          hideInSearch: true,
          render: (_, row) => renderLogisticsEnabledTag(t, row.is_enabled),
        },
        ...customFieldColumns,
        {
          title: t('common.action'),
          key: 'option',
          fixed: 'right',
          hideInSearch: true,
          render: (_, row) => {
            const nodes: React.ReactNode[] = [];
            if (perms.canRead) {
              nodes.push(
                <Button key="detail" {...rowActionKind('read')} onClick={() => openDetail(row)} />,
              );
            }
            if (perms.canUpdate) {
              nodes.push(
                <Button key="edit" {...rowActionKind('update')} onClick={() => openEdit(row)} />,
              );
            }
            if (perms.canDelete) {
              nodes.push(
                <Button
                  key="delete"
                  {...rowActionKind('delete')}
                  onClick={async () => {
                    await deleteDriver(row.id);
                    message.success(t('common.deleteSuccess'));
    actionRef.current?.reload();
                  }}
                />,
              );
            }
            return nodes;
          },
        },
      ]),
    [customFieldColumns, perms.canDelete, perms.canRead, perms.canUpdate, t],
  );

  return (
    <ListPageTemplate>
      <UniTable<Driver>
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('kuaizhizao.drivers')}
        actionRef={actionRef}
        columns={columns}
        columnPersistenceId="apps.kuaizhizao.pages.logistics-management.drivers.v5-cf"
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        rowKey="id"
        request={async (params, _sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
          const res = await listDrivers({
            skip: ((params.current || 1) - 1) * (params.pageSize || 20),
            limit: params.pageSize,
            keyword: pickListSearchKeyword(searchFormValues),
          });
          const items =
            meta?.purpose === 'prefetch'
              ? res.items
              : await enrichRecordsWithCustomFields(res.items);
          return { data: items, total: res.total, success: true };
        }}
        showCreateButton={perms.canCreate}
        createButtonText={t('app.kuaizhizao.logistics.action.createDriver')}
        onCreate={openCreate}
        enableRowSelection={perms.canDelete}
        showDeleteButton={perms.canDelete}
        onDelete={async (keys) => {
          await Promise.all(keys.map((key) => deleteDriver(Number(key))));
          message.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
        }}
      />
      <LogisticsMasterDetailDrawer
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setDetail(null);
          resetDetailFieldValues();
        }}
        record={detail}
        title={`${t('app.kuaizhizao.logistics.detail.driverTitle')}${detail?.name ? ` - ${detail.name}` : ''}`}
        extra={buildDetailDrawerEditExtra(t, Boolean(detail && perms.canUpdate), () => {
          if (detail) openEdit(detail);
        })}
        basicColumns={basicColumns}
        customFields={listCustomFields}
        customFieldValues={detailCustomFieldValues}
      />
      <DriverFormModal
        open={open}
        editing={editing}
        onClose={() => setOpen(false)}
        onSuccess={(record) => {
          if (detail?.id === record.id) {
            setDetail(record);
          }
    actionRef.current?.reload();
        }}
      />
    </ListPageTemplate>
  );
};

export default DriversPage;
