/**
 * 单位管理：单位目录 + 全局换算关系
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProFormDigit,
  ProFormInstance,
  ProFormSwitch,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, List, Modal, Popconfirm, Typography } from 'antd';
import SafeProFormSelect from '../../../../../components/safe-pro-form-select';
import { UniTable } from '../../../../../components/uni-table';
import { rowActionKind } from '../../../../../components/uni-action';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  FormModalTemplate,
  MODAL_CONFIG,
  MultiTabListPageTemplate,
} from '../../../../../components/layout-templates';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import {
  extractProTableSort,
  pickListSearchKeywordOrFields,
  pickSearchTriStateBoolean,
} from '../../../../../utils/tableQueryKey';
import { downloadRecordsAsXlsx } from '../../../../../utils/exportRecordsXlsx';
import { IMPORT_YES_NO_OPTIONS } from '../../../../../utils/loadImportDictionaryValues';
import {
  materialUnitApi,
  getMaterialUnitSyncBinding,
  UNIT_LIST_LIMIT_MAX,
} from '../../../services/material-unit';
import type { MaterialUnit, MaterialUnitConversion } from '../../../types/material-unit';
import { masterCrudCreatedUpdatedSnakeColumns } from '../../../utils/materialListCore';
import { alignProColumns } from '../../../../kuaizhizao/pages/sales-management/shared/documentFieldAlignment';
import { MASTER_DATA_LIST_FIELD_RANK } from '../../../utils/masterListCore';
import {
  renderMasterActiveTag,
  renderMasterYesNoTag,
  renderMasterTypeMarker,
} from '../../../utils/masterListPresentation';
import UnitSyncFromSourceModal from '../../../components/UnitSyncFromSourceModal';
import { SyncFreshnessBadge } from '../../../../../components/sync-from-source-modal/SyncFreshnessBadge';
import {
  ExternalSyncSourceIcon,
  hasExternalSyncSource,
} from '../../../../../components/external-sync-source/ExternalSyncSourceIcon';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateMaterialUnitDisplayMapCache } from '../../../../../utils/materialUnitDisplay';
import { invalidateMaterialUnitOptionsQuery } from '../../../hooks/useMaterialUnitOptions';
import {
  buildFactoryImportTemplate,
  resolveFactoryImportHeaderIndexMap,
} from '../../../utils/factoryImportTemplate';
import { getAntdModal } from '../../../../../utils/antdAppApis';
import { todaySiteDateString } from '../../../../../utils/format';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';

type TabKey = 'units' | 'conversions';

function parseImportActive(raw: string | undefined, defaultActive = true): boolean {
  const v = String(raw ?? '').trim();
  if (!v) return defaultActive;
  return !['0', 'false', 'no', 'n', '否', '停用', 'inactive', 'disabled'].includes(v.toLowerCase());
}

const UnitsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { message: messageApi } = App.useApp();
  const queryClient = useQueryClient();
  const perms = useResourcePermissions('master-data:material-unit');
  const unitActionRef = useRef<ActionType>(null);
  const convActionRef = useRef<ActionType>(null);
  const unitRowsRef = useRef<MaterialUnit[]>([]);
  const convRowsRef = useRef<MaterialUnitConversion[]>([]);
  const unitFormRef = useRef<ProFormInstance>(null);
  const convFormRef = useRef<ProFormInstance>(null);
  const lastUnitListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const lastConvListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});

  const [activeTabKey, setActiveTabKey] = useState<TabKey>('units');
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [unitEditingUuid, setUnitEditingUuid] = useState<string | null>(null);
  const [convModalOpen, setConvModalOpen] = useState(false);
  const [convEditingUuid, setConvEditingUuid] = useState<string | null>(null);
  const [unitOptions, setUnitOptions] = useState<{ label: string; value: string }[]>([]);
  const [presetLoading, setPresetLoading] = useState(false);
  const [syncModalVisible, setSyncModalVisible] = useState(false);
  const [syncFreshnessKey, setSyncFreshnessKey] = useState(0);
  const refreshMaterialUnitCaches = useCallback(() => {
    invalidateMaterialUnitDisplayMapCache();
    invalidateMaterialUnitOptionsQuery(queryClient);
  }, [queryClient]);
  const loadUnitSyncBinding = useCallback(() => getMaterialUnitSyncBinding(), []);

  const loadUnitOptions = useCallback(async () => {
    const res = await materialUnitApi.list({ skip: 0, limit: 500, is_active: true });
    setUnitOptions(
      res.items.map((u) => {
        const name = String(u.name || u.code || '').trim();
        return { label: name, value: name };
      }),
    );
  }, []);

  const handleLoadPreset = async () => {
    setPresetLoading(true);
    try {
      const res = await materialUnitApi.ensurePresets();
      messageApi.success(
        t('app.master-data.units.loadPresetSuccess', {
          units: res.units_created ?? 0,
          backfill: res.units_backfilled ?? 0,
          fromMaterials: res.units_from_materials ?? 0,
          conversions: res.conversions_created ?? 0,
        }),
      );
      refreshMaterialUnitCaches();
      unitActionRef.current?.reload();
      convActionRef.current?.reload();
      void loadUnitOptions();
    } catch (e: any) {
      messageApi.error(e?.message || t('common.operationFailed'));
    } finally {
      setPresetLoading(false);
    }
  };

  const openCreateUnit = () => {
    setUnitEditingUuid(null);
    setUnitModalOpen(true);
    unitFormRef.current?.resetFields();
    unitFormRef.current?.setFieldsValue({ is_active: true, sort_order: 0 });
  };

  const openCreateConversion = async () => {
    await loadUnitOptions();
    setConvEditingUuid(null);
    setConvModalOpen(true);
    convFormRef.current?.resetFields();
    convFormRef.current?.setFieldsValue({
      numerator: 1,
      denominator: 1,
      is_active: true,
    });
  };

  useNewShortcut(() => {
    if (!perms.canCreate) return;
    if (activeTabKey === 'units') openCreateUnit();
    else void openCreateConversion();
  });

  const handleBatchDeleteUnits = useCallback(
    async (keys: React.Key[]) => {
      const deletable = unitRowsRef.current.filter(
        (r) => keys.includes(r.uuid) && !r.is_system,
      );
      if (!deletable.length) {
        messageApi.warning(t('app.master-data.units.systemCannotDelete'));
        return;
      }
      for (const row of deletable) {
        await materialUnitApi.delete(row.uuid);
      }
      refreshMaterialUnitCaches();
      messageApi.success(t('common.batchDeleteSuccess', { count: deletable.length }));
      unitActionRef.current?.reload();
    },
    [messageApi, t, refreshMaterialUnitCaches],
  );

  const handleBatchDeleteConversions = useCallback(
    async (keys: React.Key[]) => {
      for (const uuid of keys) {
        await materialUnitApi.deleteConversion(String(uuid));
      }
      messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
      convActionRef.current?.reload();
    },
    [messageApi, t],
  );

  const unitImportTemplate = useMemo(
    () =>
      buildFactoryImportTemplate(
        t,
        [
          {
            field: 'name',
            required: true,
            labelKey: 'app.master-data.units.name',
            aliases: ['单位名称', '名称'],
          },
          {
            field: 'code',
            labelKey: 'app.master-data.units.code',
            aliases: ['单位编码', '编码'],
          },
          {
            field: 'sort_order',
            labelKey: 'app.master-data.units.sortOrder',
            aliases: ['排序'],
          },
          {
            field: 'is_active',
            labelKey: 'common.status',
            aliases: ['是否启用', '启用', '状态'],
            options: [...IMPORT_YES_NO_OPTIONS],
          },
          {
            field: 'description',
            labelKey: 'common.remark',
            aliases: ['备注', '描述'],
          },
        ],
        ['件', '件', '2', '是', '件数'],
      ),
    [t, i18n.language],
  );

  const conversionImportTemplate = useMemo(
    () =>
      buildFactoryImportTemplate(
        t,
        [
          {
            field: 'from_unit_code',
            required: true,
            labelKey: 'app.master-data.units.fromUnit',
            aliases: ['源单位', '从单位'],
          },
          {
            field: 'to_unit_code',
            required: true,
            labelKey: 'app.master-data.units.toUnit',
            aliases: ['目标单位', '到单位'],
          },
          {
            field: 'numerator',
            required: true,
            labelKey: 'app.master-data.units.numerator',
            aliases: ['分子'],
          },
          {
            field: 'denominator',
            required: true,
            labelKey: 'app.master-data.units.denominator',
            aliases: ['分母'],
          },
          {
            field: 'is_active',
            labelKey: 'common.status',
            aliases: ['是否启用', '启用', '状态'],
            options: [...IMPORT_YES_NO_OPTIONS],
          },
          {
            field: 'description',
            labelKey: 'common.remark',
            aliases: ['备注', '描述'],
          },
        ],
        ['千克', '克', '1000', '1', '是', '1千克=1000克'],
      ),
    [t, i18n.language],
  );

  const showImportErrors = useCallback(
    (errors: Array<{ row: number; message: string }>) => {
      getAntdModal().warning({
        title: t('app.master-data.dataValidationFailed'),
        width: 600,
        content: (
          <div>
            <p>{t('app.master-data.validationFailedIntro')}</p>
            <List
              size="small"
              dataSource={errors}
              renderItem={(item) => (
                <List.Item>
                  <Typography.Text type="danger">
                    {t('app.master-data.rowError', { row: item.row, message: item.message })}
                  </Typography.Text>
                </List.Item>
              )}
            />
          </div>
        ),
      });
    },
    [t],
  );

  const handleUnitImport = async (data: any[][]) => {
    if (!data?.length) {
      messageApi.warning(t('app.master-data.importEmpty'));
      return;
    }
    const headers = (data[0] || []).map((h: any) => String(h || '').trim());
    const rows = data.slice(2);
    const nonEmptyRows = rows.filter(
      (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim() !== ''),
    );
    if (!nonEmptyRows.length) {
      messageApi.warning(t('app.master-data.importNoRows'));
      return;
    }
    const headerIndexMap = resolveFactoryImportHeaderIndexMap(headers, unitImportTemplate.importHeaderMap);
    if (headerIndexMap.name === undefined) {
      messageApi.error(
        t('app.master-data.importMissingField', {
          field: t('app.master-data.units.name'),
          headers: headers.join(', '),
        }),
      );
      return;
    }

    const importData: Array<{
      code: string;
      name: string;
      sort_order?: number;
      is_active?: boolean;
      description?: string | null;
    }> = [];
    const errors: Array<{ row: number; message: string }> = [];

    nonEmptyRows.forEach((row, rowIndex) => {
      const actualRow = rowIndex + 3;
      const name = String(row[headerIndexMap.name] ?? '').trim();
      const codeRaw =
        headerIndexMap.code !== undefined ? String(row[headerIndexMap.code] ?? '').trim() : '';
      if (!name) {
        errors.push({ row: actualRow, message: t('app.master-data.units.nameRequired') });
        return;
      }
      const sortRaw =
        headerIndexMap.sort_order !== undefined
          ? String(row[headerIndexMap.sort_order] ?? '').trim()
          : '';
      let sort_order = 0;
      if (sortRaw) {
        const n = Number(sortRaw);
        if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
          errors.push({ row: actualRow, message: t('app.master-data.units.sortOrderInvalid') });
          return;
        }
        sort_order = n;
      }
      const isActiveRaw =
        headerIndexMap.is_active !== undefined
          ? String(row[headerIndexMap.is_active] ?? '').trim()
          : '';
      const description =
        headerIndexMap.description !== undefined
          ? String(row[headerIndexMap.description] ?? '').trim() || null
          : null;
      importData.push({
        code: codeRaw || name,
        name,
        sort_order,
        is_active: parseImportActive(isActiveRaw),
        description,
      });
    });

    if (errors.length) {
      showImportErrors(errors);
      return;
    }
    if (!importData.length) {
      messageApi.warning(t('app.master-data.importAllEmpty'));
      return;
    }

    try {
      const result = await importInChunksViaPerItemCreate({
        items: importData,
        createOne: async (item) => materialUnitApi.create(item),
        title: t('app.master-data.units.importTitle'),
        chunkSize: 100,
        concurrency: 4,
        rowNumberForIndex: (i) => i + 3,
        showResultModal: false,
      });
      if (result.failureCount > 0) {
        getAntdModal().warning({
          title: t('app.master-data.importPartialResultTitle'),
          width: 600,
          content: (
            <div>
              <p>
                <strong>
                  {t('app.master-data.importPartialResultIntro', {
                    success: result.successCount,
                    failure: result.failureCount,
                  })}
                </strong>
              </p>
              <List
                size="small"
                dataSource={result.errors}
                renderItem={(item) => (
                  <List.Item>
                    <Typography.Text type="danger">
                      {t('app.master-data.rowError', {
                        row: item.row,
                        message: item.error,
                      })}
                    </Typography.Text>
                  </List.Item>
                )}
              />
            </div>
          ),
        });
      } else {
        messageApi.success(t('app.master-data.units.importSuccess', { count: result.successCount }));
      }
      refreshMaterialUnitCaches();
      unitActionRef.current?.reload();
      void loadUnitOptions();
    } catch (e: any) {
      messageApi.error(e?.message || t('app.master-data.importFailed'));
    }
  };

  const handleConversionImport = async (data: any[][]) => {
    if (!data?.length) {
      messageApi.warning(t('app.master-data.importEmpty'));
      return;
    }
    const headers = (data[0] || []).map((h: any) => String(h || '').trim());
    const rows = data.slice(2);
    const nonEmptyRows = rows.filter(
      (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim() !== ''),
    );
    if (!nonEmptyRows.length) {
      messageApi.warning(t('app.master-data.importNoRows'));
      return;
    }
    const headerIndexMap = resolveFactoryImportHeaderIndexMap(
      headers,
      conversionImportTemplate.importHeaderMap,
    );
    for (const field of ['from_unit_code', 'to_unit_code', 'numerator', 'denominator'] as const) {
      if (headerIndexMap[field] === undefined) {
        messageApi.error(
          t('app.master-data.importMissingField', {
            field: t(`app.master-data.units.${field === 'from_unit_code' ? 'fromUnit' : field === 'to_unit_code' ? 'toUnit' : field === 'numerator' ? 'numerator' : 'denominator'}`),
            headers: headers.join(', '),
          }),
        );
        return;
      }
    }

    const importData: Array<{
      from_unit_code: string;
      to_unit_code: string;
      numerator: number;
      denominator: number;
      is_active?: boolean;
      description?: string | null;
    }> = [];
    const errors: Array<{ row: number; message: string }> = [];

    nonEmptyRows.forEach((row, rowIndex) => {
      const actualRow = rowIndex + 3;
      const from_unit_code = String(row[headerIndexMap.from_unit_code] ?? '').trim();
      const to_unit_code = String(row[headerIndexMap.to_unit_code] ?? '').trim();
      const numerator = Number(String(row[headerIndexMap.numerator] ?? '').trim());
      const denominator = Number(String(row[headerIndexMap.denominator] ?? '').trim());
      if (!from_unit_code) {
        errors.push({ row: actualRow, message: t('app.master-data.units.fromRequired') });
        return;
      }
      if (!to_unit_code) {
        errors.push({ row: actualRow, message: t('app.master-data.units.toRequired') });
        return;
      }
      if (!Number.isInteger(numerator) || numerator <= 0 || !Number.isInteger(denominator) || denominator <= 0) {
        errors.push({ row: actualRow, message: t('app.master-data.units.factorRequired') });
        return;
      }
      const isActiveRaw =
        headerIndexMap.is_active !== undefined
          ? String(row[headerIndexMap.is_active] ?? '').trim()
          : '';
      const description =
        headerIndexMap.description !== undefined
          ? String(row[headerIndexMap.description] ?? '').trim() || null
          : null;
      importData.push({
        from_unit_code,
        to_unit_code,
        numerator,
        denominator,
        is_active: parseImportActive(isActiveRaw),
        description,
      });
    });

    if (errors.length) {
      showImportErrors(errors);
      return;
    }
    if (!importData.length) {
      messageApi.warning(t('app.master-data.importAllEmpty'));
      return;
    }

    try {
      const result = await importInChunksViaPerItemCreate({
        items: importData,
        createOne: async (item) => materialUnitApi.createConversion(item),
        title: t('app.master-data.units.conversionImportTitle'),
        chunkSize: 100,
        concurrency: 4,
        rowNumberForIndex: (i) => i + 3,
        showResultModal: false,
      });
      if (result.failureCount > 0) {
        getAntdModal().warning({
          title: t('app.master-data.importPartialResultTitle'),
          width: 600,
          content: (
            <div>
              <p>
                <strong>
                  {t('app.master-data.importPartialResultIntro', {
                    success: result.successCount,
                    failure: result.failureCount,
                  })}
                </strong>
              </p>
              <List
                size="small"
                dataSource={result.errors}
                renderItem={(item) => (
                  <List.Item>
                    <Typography.Text type="danger">
                      {t('app.master-data.rowError', {
                        row: item.row,
                        message: item.error,
                      })}
                    </Typography.Text>
                  </List.Item>
                )}
              />
            </div>
          ),
        });
      } else {
        messageApi.success(
          t('app.master-data.units.conversionImportSuccess', { count: result.successCount }),
        );
      }
      convActionRef.current?.reload();
    } catch (e: any) {
      messageApi.error(e?.message || t('app.master-data.importFailed'));
    }
  };

  const handleUnitExport = async (
    type: 'selected' | 'currentPage' | 'all',
    selectedKeys?: React.Key[],
    pageData?: MaterialUnit[],
  ) => {
    try {
      let exportData: MaterialUnit[] = [];
      if (type === 'selected' && selectedKeys?.length && pageData) {
        exportData = pageData.filter((item) => selectedKeys.includes(item.uuid));
      } else if (type === 'currentPage' && pageData) {
        exportData = pageData;
      } else {
        exportData = await fetchAllListItems(
          (p) => materialUnitApi.list({ ...p, ...lastUnitListParamsRef.current }),
          { pageSize: UNIT_LIST_LIMIT_MAX },
        );
      }
      if (!exportData.length) {
        messageApi.warning(t('app.master-data.noExportData'));
        return;
      }
      await downloadRecordsAsXlsx(
        exportData.map((r) => ({
          code: r.code,
          name: r.name,
          sort_order: r.sort_order,
          is_active: r.is_active ? t('common.enabled') : t('common.disabled'),
          is_system: r.is_system ? t('app.master-data.units.isSystem') : '',
          description: r.description ?? '',
          updated_at: r.updated_at ?? '',
        })),
        `${t('app.master-data.units.exportFilename', {
          date: todaySiteDateString(),
        })}.xlsx`,
        {
          columns: [
            { key: 'code', title: t('app.master-data.units.code') },
            { key: 'name', title: t('app.master-data.units.name') },
            { key: 'sort_order', title: t('app.master-data.units.sortOrder') },
            { key: 'is_active', title: t('common.status') },
            { key: 'is_system', title: t('app.master-data.units.isSystem') },
            { key: 'description', title: t('common.remark') },
            { key: 'updated_at', title: t('common.updatedAt') },
          ],
        },
      );
      messageApi.success(t('common.exportSuccess', { count: exportData.length }));
    } catch (e: any) {
      messageApi.error(e?.message || t('common.exportFailed'));
    }
  };

  const handleConversionExport = async (
    type: 'selected' | 'currentPage' | 'all',
    selectedKeys?: React.Key[],
    pageData?: MaterialUnitConversion[],
  ) => {
    try {
      let exportData: MaterialUnitConversion[] = [];
      if (type === 'selected' && selectedKeys?.length && pageData) {
        exportData = pageData.filter((item) => selectedKeys.includes(item.uuid));
      } else if (type === 'currentPage' && pageData) {
        exportData = pageData;
      } else {
        exportData = await fetchAllListItems(
          (p) => materialUnitApi.listConversions({ ...p, ...lastConvListParamsRef.current }),
          { pageSize: UNIT_LIST_LIMIT_MAX },
        );
      }
      if (!exportData.length) {
        messageApi.warning(t('app.master-data.noExportData'));
        return;
      }
      await downloadRecordsAsXlsx(
        exportData.map((r) => ({
          from_unit_code: r.from_unit_code,
          to_unit_code: r.to_unit_code,
          numerator: r.numerator,
          denominator: r.denominator,
          formula: `1 ${r.from_unit_code} = ${r.numerator}/${r.denominator} ${r.to_unit_code}`,
          is_active: r.is_active ? t('common.enabled') : t('common.disabled'),
          is_system: r.is_system ? t('app.master-data.units.isSystem') : '',
          description: r.description ?? '',
          updated_at: r.updated_at ?? '',
        })),
        `${t('app.master-data.units.conversionExportFilename', {
          date: todaySiteDateString(),
        })}.xlsx`,
        {
          columns: [
            { key: 'from_unit_code', title: t('app.master-data.units.fromUnit') },
            { key: 'to_unit_code', title: t('app.master-data.units.toUnit') },
            { key: 'numerator', title: t('app.master-data.units.numerator') },
            { key: 'denominator', title: t('app.master-data.units.denominator') },
            { key: 'formula', title: t('app.master-data.units.formula') },
            { key: 'is_active', title: t('common.status') },
            { key: 'is_system', title: t('app.master-data.units.isSystem') },
            { key: 'description', title: t('common.remark') },
            { key: 'updated_at', title: t('common.updatedAt') },
          ],
        },
      );
      messageApi.success(t('common.exportSuccess', { count: exportData.length }));
    } catch (e: any) {
      messageApi.error(e?.message || t('common.exportFailed'));
    }
  };

  const unitColumns: ProColumns<MaterialUnit>[] = useMemo(
    () => [
      {
        title: t('app.master-data.units.name'),
        dataIndex: 'name',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
        fixed: 'left',
        render: (_, record) => (
          <span style={{ display: 'inline-flex', alignItems: 'center', maxWidth: '100%', minWidth: 0 }}>
            <Typography.Text ellipsis style={{ minWidth: 0 }}>
              {record.name}
            </Typography.Text>
            {hasExternalSyncSource(record as unknown as Record<string, unknown>) ? (
              <ExternalSyncSourceIcon style={{ marginLeft: 4 }} />
            ) : null}
          </span>
        ),
      },
      {
        title: t('app.master-data.units.code'),
        dataIndex: 'code',
        width: 140,
        minWidth: 140,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
      },
      {
        title: t('app.master-data.units.sortOrder'),
        dataIndex: 'sort_order',
        width: 90,
        minWidth: 90,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        hideInSearch: true,
      },
      {
        title: t('app.master-data.units.isSystem'),
        dataIndex: 'is_system',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        hideInSearch: true,
        render: (_, r) =>
          r.is_system ? renderMasterTypeMarker(t('app.master-data.units.isSystem')) : '—',
      },
      {
        title: t('common.status'),
        dataIndex: 'is_active',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        fixed: 'right',
        valueType: 'select',
        valueEnum: {
          true: { text: t('common.enabled') },
          false: { text: t('common.disabled') },
        },
        render: (_, r) => renderMasterActiveTag(t, r.is_active, 'common.enabled', 'common.disabled'),
      },
      {
        // 备注长短不一：唯一 RemainderFlex（稀疏不叠）
        title: t('common.remark'),
        dataIndex: 'description',
        minWidth: 160,
        uniTableRemainderFlex: true,
        uniTablePrimaryFlex: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => r.description || '—',
      },
      ...masterCrudCreatedUpdatedSnakeColumns<MaterialUnit>(t, { stackedAudit: false }),
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => [
          perms.canUpdate ? (
            <Button
              key="edit"
              type="link"
              size="small"
              {...rowActionKind('update')}
              onClick={async () => {
                setUnitEditingUuid(record.uuid);
                setUnitModalOpen(true);
                const detail = await materialUnitApi.get(record.uuid);
                unitFormRef.current?.setFieldsValue(detail);
              }}
            />
          ) : null,
          perms.canDelete ? (
            <Popconfirm
              key="delete"
              title={
                record.is_system
                  ? t('app.master-data.units.systemCannotDelete')
                  : t('common.confirmDelete')
              }
              disabled={record.is_system}
              onConfirm={async () => {
                if (record.is_system) return;
                await materialUnitApi.delete(record.uuid);
                refreshMaterialUnitCaches();
                messageApi.success(t('common.deleteSuccess'));
                unitActionRef.current?.reload();
              }}
            >
              <Button
                type="link"
                size="small"
                {...rowActionKind('delete')}
                disabled={record.is_system}
              />
            </Popconfirm>
          ) : null,
        ],
      },
    ],
    [t, perms.canUpdate, perms.canDelete, messageApi],
  );

  const convColumns: ProColumns<MaterialUnitConversion>[] = useMemo(
    () => [
      {
        title: t('app.master-data.units.formula'),
        dataIndex: 'from_unit_code',
        width: 240,
        minWidth: 240,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) =>
          `1 ${r.from_unit_code} = ${r.numerator}/${r.denominator} ${r.to_unit_code}`,
      },
      {
        title: t('app.master-data.units.fromUnit'),
        dataIndex: 'from_unit_code',
        width: 120,
        hideInTable: true,
      },
      {
        title: t('app.master-data.units.toUnit'),
        dataIndex: 'to_unit_code',
        width: 120,
        hideInTable: true,
      },
      {
        title: t('app.master-data.units.isSystem'),
        dataIndex: 'is_system',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        hideInSearch: true,
        render: (_, r) =>
          r.is_system ? renderMasterTypeMarker(t('app.master-data.units.isSystem')) : '—',
      },
      {
        title: t('common.status'),
        dataIndex: 'is_active',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        fixed: 'right',
        valueType: 'select',
        valueEnum: {
          true: { text: t('common.enabled') },
          false: { text: t('common.disabled') },
        },
        render: (_, r) => renderMasterActiveTag(t, r.is_active, 'common.enabled', 'common.disabled'),
      },
      {
        // 备注长短不一：唯一 RemainderFlex
        title: t('common.remark'),
        dataIndex: 'description',
        minWidth: 160,
        uniTableRemainderFlex: true,
        uniTablePrimaryFlex: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => r.description || '—',
      },
      ...masterCrudCreatedUpdatedSnakeColumns<MaterialUnitConversion>(t, { stackedAudit: false }),
      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => [
          perms.canUpdate ? (
            <Button
              key="edit"
              type="link"
              size="small"
              {...rowActionKind('update')}
              onClick={async () => {
                await loadUnitOptions();
                setConvEditingUuid(record.uuid);
                setConvModalOpen(true);
                convFormRef.current?.setFieldsValue(record);
              }}
            />
          ) : null,
          perms.canDelete ? (
            <Popconfirm
              key="delete"
              title={
                record.is_system
                  ? t('app.master-data.units.systemCannotDelete')
                  : t('common.confirmDelete')
              }
              disabled={record.is_system}
              onConfirm={async () => {
                if (record.is_system) return;
                await materialUnitApi.deleteConversion(record.uuid);
                messageApi.success(t('common.deleteSuccess'));
                convActionRef.current?.reload();
              }}
            >
              <Button
                type="link"
                size="small"
                {...rowActionKind('delete')}
                disabled={record.is_system}
              />
            </Popconfirm>
          ) : null,
        ],
      },
    ],
    [t, perms.canUpdate, perms.canDelete, messageApi, loadUnitOptions],
  );

  return (
    <>
      <MultiTabListPageTemplate
        activeTabKey={activeTabKey}
        onTabChange={(key) => setActiveTabKey(key as TabKey)}
        preserveMounted
        tabs={[
          {
            key: 'units',
            label: t('common.unit'),
            children: (
              <UniTable<MaterialUnit>
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('masterData.units')}
                columnPersistenceId="apps.master-data.pages.materials.units.catalog.list-v6"
                permissionResource="master-data:material-unit"
                actionRef={unitActionRef}
                rowKey="uuid"
                columns={alignProColumns(unitColumns, MASTER_DATA_LIST_FIELD_RANK)}
                headerTitle={t('common.unit')}
                showCreateButton={perms.canCreate}
                createButtonText={withSingleNewShortcutHint(t('app.master-data.units.createTitle'))}
                onCreate={openCreateUnit}
                toolBarActionsAfterCreate={
                  perms.canCreate
                    ? [
                        <Button
                          key="loadPreset"
                          type="default"
                          loading={presetLoading}
                          onClick={() => void handleLoadPreset()}
                        >
                          {t('app.master-data.units.loadPreset')}
                        </Button>,
                      ]
                    : []
                }
                enableRowSelection={perms.canDelete}
                showDeleteButton={perms.canDelete}
                deleteConfirmTitle={t('common.batchDeleteTitle')}
                deleteConfirmDescription={(count) => t('common.batchDeleteContent', { count })}
                onDelete={handleBatchDeleteUnits}
                onTableDataChange={(rows) => {
                  unitRowsRef.current = rows;
                }}
                showImportButton
                onImport={handleUnitImport}
                importHeaders={unitImportTemplate.importHeaders}
                importExampleRow={unitImportTemplate.importExampleRow}
                importColumnOptions={unitImportTemplate.importColumnOptions}
                importFieldMap={unitImportTemplate.importHeaderMap}
                importTemplateName={t('common.unit')}
                showExportButton
                onExport={handleUnitExport}
                showSyncButton={perms.canCreate}
                onSync={() => setSyncModalVisible(true)}
                syncToolbarExtra={
                  perms.canCreate
                    ? (syncButton) => (
                        <SyncFreshnessBadge
                          getBinding={loadUnitSyncBinding}
                          refreshKey={syncFreshnessKey}
                        >
                          {syncButton}
                        </SyncFreshnessBadge>
                      )
                    : undefined
                }
                request={async (params, sort, _filter, searchFormValues) => {
                  try {
                    const { sortBy, sortOrder } = extractProTableSort(sort);
                    const listParams = {
                      keyword: pickListSearchKeywordOrFields(
                        searchFormValues,
                        'code',
                        'name',
                      ),
                      is_active: pickSearchTriStateBoolean(searchFormValues, 'is_active'),
                      sort_by: sortBy,
                      sort_order: sortOrder,
                    };
                    lastUnitListParamsRef.current = listParams as Record<
                      string,
                      string | number | boolean | undefined
                    >;
                    const res = await materialUnitApi.list({
                      skip: ((params.current || 1) - 1) * (params.pageSize || 20),
                      limit: params.pageSize || 20,
                      ...listParams,
                    });
                    return { data: res.items, success: true, total: res.total };
                  } catch (e: any) {
                    messageApi.error(e?.message || t('app.master-data.units.listFailed'));
                    return { data: [], success: false, total: 0 };
                  }
                }}
              />
            ),
          },
          {
            key: 'conversions',
            label: t('app.master-data.units.tabConversions'),
            children: (
              <UniTable<MaterialUnitConversion>
                columnPersistenceId="apps.master-data.pages.materials.units.conversions.list-v5"
                permissionResource="master-data:material-unit"
                actionRef={convActionRef}
                rowKey="uuid"
                columns={alignProColumns(convColumns, MASTER_DATA_LIST_FIELD_RANK)}
                headerTitle={t('app.master-data.units.tabConversions')}
                showCreateButton={perms.canCreate}
                createButtonText={withSingleNewShortcutHint(
                  t('app.master-data.units.createConversionTitle'),
                )}
                onCreate={() => void openCreateConversion()}
                enableRowSelection={perms.canDelete}
                showDeleteButton={perms.canDelete}
                deleteConfirmTitle={t('common.batchDeleteTitle')}
                deleteConfirmDescription={(count) => t('common.batchDeleteContent', { count })}
                onDelete={handleBatchDeleteConversions}
                onTableDataChange={(rows) => {
                  convRowsRef.current = rows;
                }}
                showImportButton
                onImport={handleConversionImport}
                importHeaders={conversionImportTemplate.importHeaders}
                importExampleRow={conversionImportTemplate.importExampleRow}
                importColumnOptions={conversionImportTemplate.importColumnOptions}
                importFieldMap={conversionImportTemplate.importHeaderMap}
                importTemplateName={t('app.master-data.units.tabConversions')}
                showExportButton
                onExport={handleConversionExport}
                request={async (params, _sort, _filter, searchFormValues) => {
                  try {
                    const listParams = {
                      keyword: pickListSearchKeywordOrFields(
                        searchFormValues,
                        'from_unit_code',
                        'to_unit_code',
                      ),
                      is_active: pickSearchTriStateBoolean(searchFormValues, 'is_active'),
                    };
                    lastConvListParamsRef.current = listParams as Record<
                      string,
                      string | number | boolean | undefined
                    >;
                    const res = await materialUnitApi.listConversions({
                      skip: ((params.current || 1) - 1) * (params.pageSize || 20),
                      limit: params.pageSize || 20,
                      ...listParams,
                    });
                    return { data: res.items, success: true, total: res.total };
                  } catch (e: any) {
                    messageApi.error(e?.message || t('app.master-data.units.conversionListFailed'));
                    return { data: [], success: false, total: 0 };
                  }
                }}
              />
            ),
          },
        ]}
      />

      <FormModalTemplate
        title={
          unitEditingUuid
            ? t('app.master-data.units.editTitle')
            : t('app.master-data.units.createTitle')
        }
        open={unitModalOpen}
        onClose={() => setUnitModalOpen(false)}
        formRef={unitFormRef}
        width={MODAL_CONFIG.SMALL_WIDTH}
        onFinish={async (values) => {
          try {
            const name = String(values.name ?? '').trim();
            const code = String(values.code ?? '').trim() || name;
            if (!name) {
              messageApi.error(t('app.master-data.units.nameRequired'));
              return false;
            }
            if (!code) {
              messageApi.error(t('app.master-data.units.codeRequired'));
              return false;
            }
            if (unitEditingUuid) {
              await materialUnitApi.update(unitEditingUuid, {
                code,
                name,
                is_active: values.is_active,
                sort_order: values.sort_order,
                description: values.description,
              });
            } else {
              await materialUnitApi.create({
                code,
                name,
                is_active: values.is_active ?? true,
                sort_order: values.sort_order ?? 0,
                description: values.description,
              });
            }
            messageApi.success(t('common.saveSuccess'));
            refreshMaterialUnitCaches();
            setUnitModalOpen(false);
            unitActionRef.current?.reload();
            void loadUnitOptions();
            return true;
          } catch (e: any) {
            messageApi.error(e?.message || t('common.saveFailed'));
            return false;
          }
        }}
      >
        <ProFormText
          name="code"
          label={t('app.master-data.units.code')}
          rules={[{ required: true, message: t('app.master-data.units.codeRequired') }]}
          fieldProps={{ maxLength: 50 }}
          extra={t('app.master-data.units.codeEditableHint')}
        />
        <ProFormText
          name="name"
          label={t('app.master-data.units.name')}
          rules={[{ required: true, message: t('app.master-data.units.nameRequired') }]}
        />
        <ProFormDigit name="sort_order" label={t('app.master-data.units.sortOrder')} min={0} />
        <ProFormTextArea name="description" label={t('common.remark')} />
        <ProFormSwitch name="is_active" label={t('common.status')} />
      </FormModalTemplate>

      <FormModalTemplate
        title={
          convEditingUuid
            ? t('app.master-data.units.editConversionTitle')
            : t('app.master-data.units.createConversionTitle')
        }
        open={convModalOpen}
        onClose={() => setConvModalOpen(false)}
        formRef={convFormRef}
        width={MODAL_CONFIG.SMALL_WIDTH}
        onFinish={async (values) => {
          try {
            if (convEditingUuid) {
              await materialUnitApi.updateConversion(convEditingUuid, {
                numerator: values.numerator,
                denominator: values.denominator,
                is_active: values.is_active,
                description: values.description,
              });
            } else {
              await materialUnitApi.createConversion({
                from_unit_code: values.from_unit_code,
                to_unit_code: values.to_unit_code,
                numerator: values.numerator,
                denominator: values.denominator,
                is_active: values.is_active ?? true,
                description: values.description,
              });
            }
            messageApi.success(t('common.saveSuccess'));
            setConvModalOpen(false);
            convActionRef.current?.reload();
            return true;
          } catch (e: any) {
            messageApi.error(e?.message || t('common.saveFailed'));
            return false;
          }
        }}
      >
        {!convEditingUuid ? (
          <>
            <SafeProFormSelect
              name="from_unit_code"
              label={t('app.master-data.units.fromUnit')}
              options={unitOptions}
              rules={[{ required: true, message: t('app.master-data.units.fromRequired') }]}
              fieldProps={{ showSearch: true }}
            />
            <SafeProFormSelect
              name="to_unit_code"
              label={t('app.master-data.units.toUnit')}
              options={unitOptions}
              rules={[{ required: true, message: t('app.master-data.units.toRequired') }]}
              fieldProps={{ showSearch: true }}
              extra={t('app.master-data.units.formulaHint')}
            />
          </>
        ) : null}
        <ProFormDigit
          name="numerator"
          label={t('app.master-data.units.numerator')}
          min={1}
          rules={[{ required: true, message: t('app.master-data.units.factorRequired') }]}
        />
        <ProFormDigit
          name="denominator"
          label={t('app.master-data.units.denominator')}
          min={1}
          rules={[{ required: true, message: t('app.master-data.units.factorRequired') }]}
        />
        <ProFormSwitch name="is_active" label={t('common.status')} />
        <ProFormTextArea name="description" label={t('common.remark')} />
      </FormModalTemplate>

      <UnitSyncFromSourceModal
        open={syncModalVisible}
        onClose={() => setSyncModalVisible(false)}
        onComplete={() => {
          setSyncFreshnessKey((key) => key + 1);
          refreshMaterialUnitCaches();
          unitActionRef.current?.reload();
        }}
      />
    </>
  );
};

export default UnitsPage;
