import React, { useRef, useState, useMemo, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
/**
 * 工装台账页面
 *
 * 提供工装的 CRUD 功能，包括列表展示、创建、编辑等操作。
 * 详情为独立标签页（与设备台账一致）。
 */
import {
  ActionType,
  ProColumns,
  ProForm,
  ProFormText,
  ProFormDatePicker,
  ProFormDigit,
  ProFormTextArea,
  ProFormSwitch,
} from '@ant-design/pro-components';
import { DictionarySelect } from '../../../../../components/dictionary-select';
import { App, Button, Col, Row, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { UniTable, type UniTableRequestMeta } from '../../../../../components/uni-table';
import CodeField from '../../../../../components/code-field';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { toolApi } from '../../../services/equipment';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import { CustomFieldsFormSection } from '../../../../../components/custom-fields';

const TOOL_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_tools';
import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import {
  buildFactoryImportTemplate,
  resolveFactoryImportHeaderIndexMap,
} from '../../../../../utils/spreadsheetImportTemplate';
import {
  IMPORT_YES_NO_OPTIONS,
  pickImportExampleValue,
} from '../../../../../utils/loadImportDictionaryValues';
import { useImportDictionaryOptions } from '../../../../../hooks/useImportDictionaryOptions';
import { buildFutureDateShortcutFieldProps } from '../../../../../utils/futureDatePickerShortcuts';
import dayjs from 'dayjs';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  formDateFormItemProps,
  formDateRangeFormItemProps,
  parseSpreadsheetDateToApiString,
  toApiDateString,
} from '../../../../../utils/formDate';
import {
  MASTER_DATA_PINNED_ACTIVE_FIELD,
  buildActiveStatusValueEnum,
  normalizeEquipmentListResponse,
  resolveLedgerListParams,
} from '../../../utils/equipmentListCore';
import { downloadRecordsAsXlsx } from '../../../../../utils/exportRecordsXlsx';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MarkerTag } from '../../../../../constants/statusBadges';
import {
  renderEquipmentMasterRowActions,
} from '../shared/equipmentMasterDataDetail';
import {
  buildToolLedgerDetailPath,
  KUAIZHIZAO_TOOL_LEDGER_LIST_PATH,
  toolLedgerCreatePath,
  toolLedgerEditPath,
} from './toolLedgerPaths';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { buildToolStatusValueEnum, toolStatusTag } from './toolLedgerStatus';
import { todaySiteDateString } from '../../../../../utils/format';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import {
  buildLedgerCodeUuidMap,
  upsertLedgerImportItem,
} from '../../../utils/ledgerImportUpsert';
interface Tool {
  id?: number;
  uuid?: string;
  tenant_id?: number;
  code?: string;
  name?: string;
  type?: string;
  spec?: string;
  manufacturer?: string;
  supplier?: string;
  purchase_date?: string;
  inbound_date?: string;
  warranty_expiry?: string;
  quantity?: number;
  borrowed_quantity?: number;
  custodian_name?: string;
  product_model?: string;
  storage_location?: string;
  current_borrower_name?: string;
  current_borrow_at?: string;
  last_return_at?: string;
  last_return_by_name?: string;
  status?: string;
  is_active?: boolean;
  maintenance_period?: number;
  needs_calibration?: boolean;
  calibration_period?: number;
  total_usage_count?: number;
  description?: string;
  attachments?: Array<{ uid?: string; name?: string; url?: string }>;
  created_at?: string;
  updated_at?: string;
}


const ToolLedgerPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/tool-ledger\/([^/]+)\/edit$/);
  const editRouteUuid = editRouteMatch ? decodeURIComponent(editRouteMatch[1]) : null;
  const isEditPage = Boolean(editRouteUuid?.trim());
  const isCreatePage = location.pathname.endsWith('/tool-ledger/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveToolLedgerFormPage = useLeaveFormTab(KUAIZHIZAO_TOOL_LEDGER_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [editToolId, setEditToolId] = useState<number | undefined>();
  const perms = useResourcePermissions('kuaizhizao:equipment-management-tool-ledger');
  const { t, i18n } = useTranslation();
  const toolDictOptions = useImportDictionaryOptions(['TOOL_TYPE', 'TOOL_STATUS']);
  const parseToolDict = toolDictOptions.parseDict;

  const toolLedgerImportTemplate = useMemo(
    () =>
      buildFactoryImportTemplate(
        t,
        [
          { field: 'code', labelKey: 'app.kuaizhizao.toolLedger.import.code', aliases: ['工装编号', '编号'] },
          { field: 'name', required: true, labelKey: 'app.kuaizhizao.toolLedger.import.name', aliases: ['工装名称', '名称'] },
          {
            field: 'type',
            labelKey: 'app.kuaizhizao.toolLedger.import.type',
            aliases: ['工装类型', '类型'],
            options: toolDictOptions.TOOL_TYPE,
          },
          { field: 'spec', labelKey: 'app.kuaizhizao.toolLedger.import.specification', aliases: ['规格型号', '规格'] },
          { field: 'manufacturer', labelKey: 'app.kuaizhizao.toolLedger.import.manufacturer', aliases: ['制造商'] },
          { field: 'supplier', labelKey: 'app.kuaizhizao.toolLedger.import.supplier', aliases: ['供应商'] },
          { field: 'inbound_date', labelKey: 'app.kuaizhizao.toolLedger.import.inboundDate', aliases: ['入库日期', '入库时间'] },
          { field: 'purchase_date', labelKey: 'app.kuaizhizao.toolLedger.import.purchaseDate', aliases: ['采购日期'] },
          { field: 'quantity', labelKey: 'app.kuaizhizao.toolLedger.import.quantity', aliases: ['数量'] },
          { field: 'custodian_name', labelKey: 'app.kuaizhizao.toolLedger.import.custodian', aliases: ['保管人'] },
          { field: 'product_model', labelKey: 'app.kuaizhizao.toolLedger.import.productModel', aliases: ['产品型号', '型号'] },
          { field: 'warranty_expiry', labelKey: 'app.kuaizhizao.toolLedger.import.warrantyExpiry', aliases: ['保修到期日'] },
          {
            field: 'status',
            required: true,
            labelKey: 'app.kuaizhizao.toolLedger.import.status',
            aliases: ['工装状态', '状态'],
            options: toolDictOptions.TOOL_STATUS,
          },
          { field: 'maintenance_period', labelKey: 'app.kuaizhizao.toolLedger.import.maintenancePeriod', aliases: ['保养周期（天）', '保养周期'] },
          { field: 'calibration_period', labelKey: 'app.kuaizhizao.toolLedger.import.calibrationPeriod', aliases: ['校验周期（天）', '校验周期'] },
          { field: 'description', labelKey: 'common.remark', aliases: ['备注', '描述'] },
          {
            field: 'is_active',
            labelKey: 'app.kuaizhizao.toolLedger.import.isActive',
            aliases: ['是否启用', '启用'],
            options: [...IMPORT_YES_NO_OPTIONS],
          },
        ],
        [
          t('app.kuaizhizao.toolLedger.importExample.code'),
          t('app.kuaizhizao.toolLedger.importExample.name'),
          pickImportExampleValue(toolDictOptions.TOOL_TYPE, t('app.kuaizhizao.toolLedger.importExample.type')),
          t('app.kuaizhizao.toolLedger.importExample.specification'),
          t('app.kuaizhizao.toolLedger.importExample.manufacturer'),
          t('app.kuaizhizao.toolLedger.importExample.supplier'),
          t('app.kuaizhizao.toolLedger.importExample.inboundDate'),
          t('app.kuaizhizao.toolLedger.importExample.purchaseDate'),
          t('app.kuaizhizao.toolLedger.importExample.quantity'),
          t('app.kuaizhizao.toolLedger.importExample.custodian'),
          t('app.kuaizhizao.toolLedger.importExample.productModel'),
          t('app.kuaizhizao.toolLedger.importExample.warrantyExpiry'),
          pickImportExampleValue(toolDictOptions.TOOL_STATUS, t('app.kuaizhizao.toolLedger.importExample.status')),
          t('app.kuaizhizao.toolLedger.importExample.maintenancePeriod'),
          t('app.kuaizhizao.toolLedger.importExample.calibrationPeriod'),
          '',
          pickImportExampleValue(
            [...IMPORT_YES_NO_OPTIONS],
            t('common.yes'),
          ),
        ],
      ),
    [t, i18n.language, toolDictOptions],
  );
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);

  const formRef = useRef<any>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);

  const {
    customFields: toolFormCustomFields,
    customFieldValues: toolFormCustomFieldValues,
    loadFieldValues: loadToolFormFieldValues,
    extractFormValues: extractToolFormValues,
    saveCustomFieldValues: saveToolCustomFieldValues,
    resetFieldValues: resetToolFormFieldValues,
  } = useCustomFields({
    tableName: TOOL_CUSTOM_FIELD_TABLE,
    loadWhenOpen: true,
    open: isFormPage,
  });

  const {
    generateCustomFieldColumns: generateToolCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichToolRecordsWithCustomFields,
  } = useCustomFieldsForList<Tool>({ tableName: TOOL_CUSTOM_FIELD_TABLE });

  const toolCustomFieldColumns = generateToolCustomFieldColumns();

  const handleCreate = () => {
    navigate(toolLedgerCreatePath());
  };
  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (perms.canCreate) handleCreate();
        },
  );
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.toolLedger.create')),
    [t],
  );

  const handleEdit = (record: Tool) => {
    if (!record.uuid) {
      messageApi.error(t('app.kuaizhizao.toolLedger.uuidNotFound'));
      return;
    }
    navigate(toolLedgerEditPath(record.uuid));
  };

  useEffect(() => {
    if (isFormPage) return;
    const openEditUuid = (location.state as { openEditUuid?: string } | null)?.openEditUuid;
    if (!openEditUuid) return;
    navigate(toolLedgerEditPath(openEditUuid), { replace: true, state: null });
  }, [isFormPage, location.state, navigate]);

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      setEditToolId(undefined);
      return;
    }
    if (isCreatePage) {
      const initKey = `create-${location.key}`;
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      resetToolFormFieldValues();
      formRef.current?.resetFields();
      setFormPageLoading(false);
      return;
    }
    if (!isEditPage || !editRouteUuid) return;
    const initKey = `edit-${editRouteUuid}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void (async () => {
      try {
        const detail = await toolApi.get(editRouteUuid);
        const fieldFormValues =
          detail.id != null ? await loadToolFormFieldValues(detail.id) : {};
        setEditToolId(detail.id);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          code: detail.code,
          name: detail.name,
          type: detail.type,
          spec: detail.spec,
          manufacturer: detail.manufacturer,
          supplier: detail.supplier,
          purchase_date: detail.purchase_date ? dayjs(detail.purchase_date) : null,
          inbound_date: detail.inbound_date ? dayjs(detail.inbound_date) : null,
          warranty_expiry: detail.warranty_expiry ? dayjs(detail.warranty_expiry) : null,
          quantity: detail.quantity ?? 1,
          custodian_name: detail.custodian_name,
          product_model: detail.product_model,
          storage_location: detail.storage_location,
          status: detail.status,
          is_active: detail.is_active,
          maintenance_period: detail.maintenance_period,
          needs_calibration: detail.needs_calibration,
          calibration_period: detail.calibration_period,
          description: detail.description,
          attachments: mapAttachmentsToUploadList(detail.attachments),
          ...fieldFormValues,
        });
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.toolLedger.getDetailFailed')));
        leaveToolLedgerFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteUuid,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveToolLedgerFormPage,
    loadToolFormFieldValues,
    location.key,
    messageApi,
    resetToolFormFieldValues,
    t,
  ]);

  const handleDetail = (record: Tool) => {
    if (!record.uuid) {
      messageApi.error(t('app.kuaizhizao.toolLedger.uuidNotFound'));
      return;
    }
    navigate(buildToolLedgerDetailPath(record.uuid));
  };



  const handleDelete = async (keys: React.Key[]) => {
    try {
          for (const uuid of keys) {
            await toolApi.delete(String(uuid));
          }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
    actionRef.current?.reload();
        } catch (error: any) {
          messageApi.error(error.message || t('common.deleteFailed'));
        }
  };

  const handleSubmit = async (values: any) => {
    setFormSubmitting(true);
    try {
      const { customData, standardValues } = extractToolFormValues(values);
      const data = {
        ...standardValues,
        purchase_date: toApiDateString(standardValues.purchase_date) ?? null,
        inbound_date: toApiDateString(standardValues.inbound_date) ?? null,
        warranty_expiry: toApiDateString(standardValues.warranty_expiry) ?? null,
        attachments: normalizeDocumentAttachments(standardValues.attachments),
      };
      if (isEditPage && editRouteUuid) {
        await toolApi.update(editRouteUuid, data);
        messageApi.success(t('app.kuaizhizao.toolLedger.updateSuccess'));
        const updated = await toolApi.get(editRouteUuid);
        if (updated?.id != null) {
          await saveToolCustomFieldValues(updated.id, customData);
        }
      } else {
        const created = await toolApi.create(data);
        if (created?.id != null) {
          await saveToolCustomFieldValues(created.id, customData);
        }
        messageApi.success(t('app.kuaizhizao.toolLedger.createSuccess'));
      }
      formRef.current?.resetFields();
      resetToolFormFieldValues();
      actionRef.current?.reload();
      leaveToolLedgerFormPage();
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
    } finally {
      setFormSubmitting(false);
    }
  };

  const activeStatusValueEnum = useMemo(() => buildActiveStatusValueEnum(t), [t]);

  const toolStatusValueEnum = useMemo(() => buildToolStatusValueEnum(t), [t]);

  const columns: ProColumns<Tool>[] = useMemo(() => alignProColumns<Tool>([
    {
      title: t('common.updatedAt'),
      dataIndex: 'updated_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
      search: { order: 10 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.toolLedger.fieldIsActive'),
      dataIndex: 'is_active',
      valueType: 'select',
      valueEnum: activeStatusValueEnum,
      hideInTable: true,
      search: { order: 20 } as ProColumns['search'],
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      valueType: 'select',
      valueEnum: toolStatusValueEnum,
      hideInTable: true,
      search: { order: 21 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.toolLedger.colType'),
      dataIndex: 'type',
      hideInTable: true,
      search: { order: 22 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.toolLedger.colNameCode'),
      dataIndex: 'code',
      minWidth: 200,
      uniTablePrimaryFlex: true,
      uniTableRemainderFlex: true,
      resizable: false,
      ellipsis: false,
      fixed: 'left',
      sorter: true,
      search: { order: 30 } as ProColumns['search'],
      render: (_, r) => (
        <UniTableStackedPrimaryCell
          primary={String(r.name ?? '') || '-'}
          secondary={String(r.code ?? '') || '-'}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.toolLedger.colType'),
      dataIndex: 'type',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) => (r.type != null && r.type !== '' ? String(r.type) : '-'),
    },
    {
      title: t('app.kuaizhizao.toolLedger.colProductModel'),
      dataIndex: 'product_model',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      search: { order: 23 } as ProColumns['search'],
      render: (_, r) => (r.product_model != null && r.product_model !== '' ? String(r.product_model) : '-'),
    },
    {
      title: t('app.kuaizhizao.toolLedger.colSpec'),
      dataIndex: 'spec',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      render: (_, r) => (r.spec != null && r.spec !== '' ? String(r.spec) : '-'),
    },
    {
      title: t('app.kuaizhizao.toolLedger.colQuantity'),
      dataIndex: 'quantity',
      width: 80,
      minWidth: 80,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_, r) => (r.quantity != null ? String(r.quantity) : '-'),
    },
    {
      title: t('app.kuaizhizao.toolLedger.colBorrowedQuantity'),
      dataIndex: 'borrowed_quantity',
      width: 96,
      minWidth: 96,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_, r) => (r.borrowed_quantity != null ? String(r.borrowed_quantity) : '0'),
    },
    {
      title: t('app.kuaizhizao.toolLedger.colSupplier'),
      dataIndex: 'supplier',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      render: (_, r) => (r.supplier != null && r.supplier !== '' ? String(r.supplier) : '-'),
    },
    {
      // 未进 GLOBAL status(91)：用独立 key 落在供应商与保管人之间（与库存列序一致）
      title: t('common.status'),
      key: 'tool_inventory_status',
      dataIndex: 'status',
      width: 96,
      minWidth: 96,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_, r) => {
        const mapped = toolStatusTag(r.status, t);
        return <MarkerTag color={mapped.color}>{mapped.text}</MarkerTag>;
      },
    },
    {
      title: t('app.kuaizhizao.toolLedger.colCustodian'),
      dataIndex: 'custodian_name',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      render: (_, r) => (r.custodian_name != null && r.custodian_name !== '' ? String(r.custodian_name) : '-'),
    },
    {
      title: t('app.kuaizhizao.toolLedger.colInboundDate'),
      dataIndex: 'inbound_date',
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_, r) => (r.inbound_date != null && r.inbound_date !== '' ? String(r.inbound_date) : '-'),
    },
    {
      title: t('app.kuaizhizao.toolLedger.colCurrentBorrower'),
      dataIndex: 'current_borrower_name',
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      render: (_, r) =>
        r.current_borrower_name != null && r.current_borrower_name !== ''
          ? String(r.current_borrower_name)
          : '-',
    },
    {
      title: t('app.kuaizhizao.toolLedger.colTotalUsageCount'),
      dataIndex: 'total_usage_count',
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      render: (_, r) => (r.total_usage_count != null ? String(r.total_usage_count) : '-'),
    },
    ...buildDocumentAuditColumns<Record<string, unknown>>(t),
    ...toolCustomFieldColumns,
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) =>
        renderEquipmentMasterRowActions({
          record,
          t,
          canRead: perms.canRead,
          canUpdate: perms.canUpdate,
          canDelete: perms.canDelete,
          onDetail: (row) => {
            void handleDetail(row);
          },
          onEdit: (row) => {
            void handleEdit(row);
          },
          onDelete: (row) => {
            if (row.uuid != null) {
              void handleDelete([row.uuid]);
            }
          },
        }),
    },
  ], SALES_DOC_LIST_FIELD_RANK),
  [t, activeStatusValueEnum, toolStatusValueEnum, perms, handleDetail, handleEdit, toolCustomFieldColumns],
  );

  const toolLedgerFormPageTitle = isCreatePage
    ? t('app.kuaizhizao.toolLedger.create')
    : t('app.kuaizhizao.toolLedger.edit');

  const toolLedgerFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveToolLedgerFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {toolLedgerFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveToolLedgerFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  const renderToolLedgerFormFields = () => (
    <Row gutter={16}>
      <Col span={12}>
        <CodeField
          pageCode="kuaizhizao-equipment-management-tool"
          name="code"
          label={t('app.kuaizhizao.toolLedger.fieldCode')}
          required={false}
          autoGenerateOnCreate={isCreatePage}
          showGenerateButton={false}
          documentId={isEditPage ? editToolId : undefined}
        />
      </Col>
      <Col span={12}>
        <ProFormText
          name="name"
          label={t('app.kuaizhizao.toolLedger.fieldName')}
          placeholder={t('app.kuaizhizao.toolLedger.phName')}
          rules={[{ required: true, message: t('app.kuaizhizao.toolLedger.ruleNameRequired') }]}
        />
      </Col>
      <Col span={12}>
        <DictionarySelect
          dictionaryCode="TOOL_TYPE"
          name="type"
          label={t('app.kuaizhizao.toolLedger.fieldType')}
          placeholder={t('common.selectField', { field: t('app.kuaizhizao.toolLedger.fieldType') })}
          formRef={formRef}
        />
      </Col>
      <Col span={12}>
        <ProFormText name="spec" label={t('app.kuaizhizao.toolLedger.fieldSpec')} placeholder={t('app.kuaizhizao.toolLedger.phSpec')} />
      </Col>
      <Col span={12}>
        <ProFormText name="manufacturer" label={t('app.kuaizhizao.toolLedger.fieldManufacturer')} placeholder={t('app.kuaizhizao.toolLedger.phManufacturer')} />
      </Col>
      <Col span={12}>
        <ProFormText name="supplier" label={t('app.kuaizhizao.toolLedger.fieldSupplier')} placeholder={t('app.kuaizhizao.toolLedger.phSupplier')} />
      </Col>
      <Col span={12}>
        <ProFormText
          name="product_model"
          label={t('app.kuaizhizao.toolLedger.fieldProductModel')}
          placeholder={t('app.kuaizhizao.toolLedger.phProductModel')}
        />
      </Col>
      <Col span={12}>
        <ProFormDigit
          name="quantity"
          label={t('app.kuaizhizao.toolLedger.fieldQuantity')}
          min={1}
          fieldProps={{ precision: 0 }}
          initialValue={1}
        />
      </Col>
      <Col span={12}>
        <ProFormText
          name="custodian_name"
          label={t('app.kuaizhizao.toolLedger.fieldCustodian')}
          placeholder={t('app.kuaizhizao.toolLedger.phCustodian')}
        />
      </Col>
      <Col span={12}>
        <ProFormDatePicker
          name="inbound_date"
          label={t('app.kuaizhizao.toolLedger.fieldInboundDate')}
          formItemProps={formDateFormItemProps}
          fieldProps={{ style: { width: '100%' } }}
        />
      </Col>
      <Col span={12}>
        <ProFormDatePicker
          name="purchase_date"
          label={t('app.kuaizhizao.toolLedger.fieldPurchaseDate')}
          formItemProps={formDateFormItemProps}
          fieldProps={{ style: { width: '100%' } }}
        />
      </Col>
      <Col span={12}>
        <ProFormDatePicker
          name="warranty_expiry"
          label={t('app.kuaizhizao.toolLedger.fieldWarrantyExpiry')}
          formItemProps={formDateFormItemProps}
          fieldProps={buildFutureDateShortcutFieldProps({
            getForm: () => formRef.current,
            fieldName: 'warranty_expiry',
            baseFieldName: 'purchase_date',
            t,
            fieldProps: { style: { width: '100%' } },
          })}
        />
      </Col>
      <Col span={12}>
        <DictionarySelect
          dictionaryCode="TOOL_STATUS"
          name="status"
          label={t('app.kuaizhizao.toolLedger.fieldStatus')}
          placeholder={t('app.kuaizhizao.toolLedger.phStatus')}
          formRef={formRef}
        />
      </Col>
      <Col span={12}>
        <ProFormDigit name="maintenance_period" label={t('app.kuaizhizao.toolLedger.fieldMaintenancePeriod')} placeholder={t('app.kuaizhizao.toolLedger.phMaintenancePeriod')} />
      </Col>
      <Col span={12}>
        <ProFormDigit name="calibration_period" label={t('app.kuaizhizao.toolLedger.fieldCalibrationPeriod')} placeholder={t('app.kuaizhizao.toolLedger.phCalibrationPeriod')} />
      </Col>
      <Col span={24}>
        <DocumentAttachmentsField category="tool_ledger_attachments" />
      </Col>
      <CustomFieldsFormSection
        customFields={toolFormCustomFields}
        customFieldValues={toolFormCustomFieldValues}
        gridColumns={2}
        embedInParentRow
      />
      <Col span={24}>
        <ProFormTextArea name="description" label={t('common.remark')} placeholder={t('app.kuaizhizao.toolLedger.phDescription')} fieldProps={{ rows: 2 }} />
      </Col>
      <Col span={24}>
        <ProFormSwitch name="is_active" label={t('app.kuaizhizao.toolLedger.fieldIsActive')} />
      </Col>
    </Row>
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={toolLedgerFormPageHeader}>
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
              {renderToolLedgerFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable<Tool>
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('kuaizhizao.toolsLedger')}
          headerTitle={t('app.kuaizhizao.toolLedger.title')}
          permissionResource="kuaizhizao:equipment-management-tool-ledger"
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.tool-ledger-r11-inventory-v1"
          actionRef={actionRef}
          rowKey="uuid"
          columns={columns}
          showAdvancedSearch={true}
          pinnedTabsField={MASTER_DATA_PINNED_ACTIVE_FIELD}
          skipFuzzyPinyinClientFilter
          onRow={(record) => ({
            onClick: () => void handleDetail(record),
            style: { cursor: 'pointer' },
          })}
          request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
            try {
              const listParams = resolveLedgerListParams(searchFormValues, sort);
              const response = await toolApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
              });
              const { data, total } = normalizeEquipmentListResponse(response);
              const enriched =
                meta?.purpose === 'prefetch'
                  ? (data as Tool[])
                  : await enrichToolRecordsWithCustomFields(data as Tool[]);
              return {
                data: enriched,
                success: true,
                total,
              };
            } catch (error) {
              messageApi.error(t('app.kuaizhizao.toolLedger.getListFailed'));
              return { data: [], success: false, total: 0 };
            }
          }}
          enableRowSelection={perms.canDelete}
          showDeleteButton={perms.canDelete}
          deleteConfirmTitle={t('app.kuaizhizao.toolLedger.confirmBatchDeleteTitle')}
          deleteConfirmDescription={(count) => t('app.kuaizhizao.toolLedger.confirmBatchDeleteContent', { count: count })}
          
          onDelete={handleDelete}
          showCreateButton={perms.canCreate}
          createButtonText={createButtonLabel}
          onCreate={handleCreate}
          showImportButton={perms.canImport}
          onImport={async (data) => {
            if (!data || data.length < 2) {
              messageApi.warning(t('app.kuaizhizao.toolLedger.importEmpty'));
              return;
            }
            const headers = (data[0] || []).map((h: any) => String(h || '').trim());
            const headerIndexMap = resolveFactoryImportHeaderIndexMap(
              headers,
              toolLedgerImportTemplate.importHeaderMap,
            );
            if (headerIndexMap.name === undefined) {
              messageApi.error(t('app.kuaizhizao.toolLedger.importHeaderMissingName'));
              return;
            }
            const cellAt = (row: any[], field: string): string => {
              const idx = headerIndexMap[field];
              if (idx === undefined) return '';
              return String(row[idx] ?? '').trim();
            };
            const parseDate = (raw: string): string | undefined => parseSpreadsheetDateToApiString(raw);
            const parseIntField = (raw: string): number | undefined => {
              if (!raw) return undefined;
              const n = Number(raw);
              return Number.isFinite(n) ? n : undefined;
            };
            const parseActive = (raw: string): boolean | undefined => {
              if (!raw) return undefined;
              const v = raw.toLowerCase();
              if (['1', 'true', 'yes', 'y', '是', '启用', 'active'].includes(v)) return true;
              if (['0', 'false', 'no', 'n', '否', '停用', 'inactive'].includes(v)) return false;
              return undefined;
            };
            const items: any[] = [];
            const importRows = data.slice(2).filter((row: any[]) =>
              row?.some((c: any) => c != null && String(c).trim() !== ''),
            );
            for (const row of importRows) {
              const name = cellAt(row, 'name');
              if (!name) continue;
              const isActive = parseActive(cellAt(row, 'is_active'));
              items.push({
                code: cellAt(row, 'code') || undefined,
                name,
                type: parseToolDict('TOOL_TYPE', cellAt(row, 'type')) || undefined,
                spec: cellAt(row, 'spec') || undefined,
                manufacturer: cellAt(row, 'manufacturer') || undefined,
                supplier: cellAt(row, 'supplier') || undefined,
                inbound_date: parseDate(cellAt(row, 'inbound_date')),
                purchase_date: parseDate(cellAt(row, 'purchase_date')),
                quantity: parseIntField(cellAt(row, 'quantity')) ?? 1,
                custodian_name: cellAt(row, 'custodian_name') || undefined,
                product_model: cellAt(row, 'product_model') || undefined,
                warranty_expiry: parseDate(cellAt(row, 'warranty_expiry')),
                status: parseToolDict('TOOL_STATUS', cellAt(row, 'status')) || '正常',
                maintenance_period: parseIntField(cellAt(row, 'maintenance_period')),
                calibration_period: parseIntField(cellAt(row, 'calibration_period')),
                description: cellAt(row, 'description') || undefined,
                ...(isActive === undefined ? {} : { is_active: isActive }),
              });
            }
            if (items.length === 0) {
              messageApi.warning(t('app.kuaizhizao.toolLedger.importNoRows'));
              return;
            }
            const codeToUuid = await buildLedgerCodeUuidMap((p) => toolApi.list(p));
            const result = await importInChunksViaPerItemCreate({
              items,
              createOne: async (item, _index) =>
                upsertLedgerImportItem(
                  item,
                  codeToUuid,
                  (payload) => toolApi.create(payload),
                  (uuid, payload) => toolApi.update(uuid, payload),
                ),
              title: t('app.kuaizhizao.toolLedger.importTitle'),
              chunkSize: 100,
              concurrency: 4,
            });
            if (result.successCount > 0) {
              messageApi.success(t('app.kuaizhizao.toolLedger.importSuccess', { count: result.successCount }));
    actionRef.current?.reload();
            }
            if (result.failureCount > 0) {
              messageApi.warning(t('app.kuaizhizao.toolLedger.importPartialFail', { count: result.failureCount }));
            }
          }}
          importHeaders={toolLedgerImportTemplate.importHeaders}
          importExampleRow={toolLedgerImportTemplate.importExampleRow}
          importColumnOptions={toolLedgerImportTemplate.importColumnOptions}
          importFieldMap={toolLedgerImportTemplate.importHeaderMap}
          showExportButton
          onExport={async (type, keys, pageData) => {
            try {
              let items: any[] =
                type === 'currentPage' && pageData?.length
                  ? pageData
                  : await fetchAllListItems((p) => toolApi.list(p));
              if (type === 'selected' && keys?.length) {
                items = items.filter((d: any) => d.uuid && keys.includes(d.uuid));
              }
              if (items.length === 0) {
                messageApi.warning(t('common.noDataToExport'));
                return;
              }
              const exportColumns = [
                { key: 'code', title: t('app.kuaizhizao.toolLedger.import.code') },
                { key: 'name', title: t('app.kuaizhizao.toolLedger.import.name') },
                { key: 'type', title: t('app.kuaizhizao.toolLedger.import.type') },
                { key: 'product_model', title: t('app.kuaizhizao.toolLedger.colProductModel') },
                { key: 'spec', title: t('app.kuaizhizao.toolLedger.import.specification') },
                { key: 'quantity', title: t('app.kuaizhizao.toolLedger.colQuantity') },
                { key: 'borrowed_quantity', title: t('app.kuaizhizao.toolLedger.colBorrowedQuantity') },
                { key: 'manufacturer', title: t('app.kuaizhizao.toolLedger.fieldManufacturer') },
                { key: 'supplier', title: t('app.kuaizhizao.toolLedger.fieldSupplier') },
                { key: 'status', title: t('common.status') },
                { key: 'custodian_name', title: t('app.kuaizhizao.toolLedger.colCustodian') },
                { key: 'inbound_date', title: t('app.kuaizhizao.toolLedger.colInboundDate') },
                { key: 'purchase_date', title: t('app.kuaizhizao.toolLedger.fieldPurchaseDate') },
                { key: 'current_borrower_name', title: t('app.kuaizhizao.toolLedger.colCurrentBorrower') },
                { key: 'current_borrow_at', title: t('app.kuaizhizao.toolLedger.colCurrentBorrowAt') },
                { key: 'last_return_at', title: t('app.kuaizhizao.toolLedger.colLastReturnAt') },
                { key: 'last_return_by_name', title: t('app.kuaizhizao.toolLedger.colLastReturnBy') },
                { key: 'is_active', title: t('app.kuaizhizao.toolLedger.fieldIsActive') },
              ];
              await downloadRecordsAsXlsx(
                items as Array<Record<string, unknown>>,
                `tools-${todaySiteDateString()}.xlsx`,
                { columns: exportColumns, sheetName: t('app.kuaizhizao.toolLedger.title') },
              );
              messageApi.success(t('common.exportCountSuccess', { count: items.length }));
            } catch (error: any) {
              messageApi.error(error?.message || t('common.exportFailed'));
            }
          }}
        />
      </ListPageTemplate>
    </>
  );
};

export default ToolLedgerPage;
