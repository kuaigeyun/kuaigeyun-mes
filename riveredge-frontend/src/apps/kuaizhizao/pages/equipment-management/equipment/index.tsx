import { rowActionKind } from '../../../../../components/uni-action';
/**
 * 设备管理页面
 *
 * 提供设备的 CRUD 功能，包括列表展示、创建、编辑、删除等操作。
 * 支持设备基础信息管理、序列号管理、关联工作中心等。
 *
 * Author: Luigi Lu
 * Date: 2026-01-05
 */

import React, { useRef, useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ActionType,
  ProColumns,
  ProForm,
  ProFormInstance,
  ProFormText,
  ProFormDatePicker,
  ProFormDigit,
  ProFormTextArea,
  ProFormSwitch,
  ProFormUploadButton,
  ProFormSelect,
} from '@ant-design/pro-components';
import {
  App,
  Button,
  Modal,
  Row,
  Col,
  Space,
  Spin,
  Tabs,
  Typography,
  Upload,
} from 'antd';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { photoUuidToUploadList, uploadListToPhotoUuid } from '../../../utils/equipmentPhoto';
import { uploadMultipleFiles } from '../../../../../services/file';
import { SecureImage } from '../../../../../components/secure-image';
import { DictionarySelect } from '../../../../../components/dictionary-select';
import { EquipmentPersonSelect, resolveUserUuidById } from '../../../components/EquipmentPersonSelect';
import { searchUserDisplay, type UserDisplayItem } from '../../../../../services/user';
import { ArrowLeftOutlined, EditOutlined, EyeOutlined, HistoryOutlined, QrcodeOutlined } from '@ant-design/icons';
import { UniTable, type UniTableRequestMeta} from '../../../../../components/uni-table';
import CodeField from '../../../../../components/code-field';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { equipmentApi } from '../../../services/equipment';
import {
  buildEquipmentDetailPath,
  equipmentCreatePath,
  equipmentEditPath,
  KUAIZHIZAO_EQUIPMENT_LIST_PATH,
} from './equipmentPaths';
import { MEASURING_INSTRUMENT_NATURE } from '../measuring-instruments/measuringInstrumentConstants';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import EquipmentFactoryBindingFields from '../../../components/EquipmentFactoryBindingFields';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import {
  factoryListItems,
  productionLineApi,
  workCenterApi,
  workstationApi,
  workshopApi,
} from '../../../../master-data/services/factory';
import { operationApi, unwrapProcessPagedList } from '../../../../master-data/services/process';
import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import {
  buildLedgerCodeUuidMap,
  upsertLedgerImportItem,
} from '../../../utils/ledgerImportUpsert';
import { downloadRecordsAsXlsx } from '../../../../../utils/exportRecordsXlsx';
import {
  buildFactoryImportTemplate,
  resolveFactoryImportHeaderIndexMap,
} from '../../../../../utils/spreadsheetImportTemplate';
import { useImportDictionaryOptions } from '../../../../../hooks/useImportDictionaryOptions';
import dayjs from 'dayjs';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
} from '../../../../../components/custom-fields';
import { formatDateTime, todaySiteDateString } from '../../../../../utils/format';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  buildKeepWidthColumn,
  buildLedgerNameCodeRemainderColumn,
} from '../shared/equipmentTableColumns';
import {
  formDateFormItemProps,
  formDateRangeFormItemProps,
  parseSpreadsheetDateToApiString,
  toApiDateString,
} from '../../../../../utils/formDate';
import {
  buildActiveStatusValueEnum,
  buildEquipmentLedgerNatureValueEnum,
  DEFAULT_EQUIPMENT_LEDGER_NATURE,
  normalizeEquipmentListResponse,
  resolveLedgerListParams,
  EQUIPMENT_LEDGER_GROUP_PINNED_FIELD,
  type EquipmentLedgerGroupMode,
} from '../../../utils/equipmentListCore';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import { StatusTag } from '../../../../../constants/statusBadges';
import type { TFunction } from 'i18next';

const EQUIPMENT_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_equipment';

function equipmentListStatusTag(
  status: string | undefined,
  t: TFunction,
): { text: string; color: string } {
  const statusMap: Record<string, { text: string; color: string }> = {
    正常: { text: t('app.kuaizhizao.equipment.statusNormal'), color: 'success' },
    运行中: { text: t('app.kuaizhizao.equipment.statusRunning'), color: 'processing' },
    待机: { text: t('app.kuaizhizao.equipment.statusStandby'), color: 'default' },
    故障: { text: t('app.kuaizhizao.equipment.statusFault'), color: 'error' },
    维修中: { text: t('app.kuaizhizao.equipment.statusRepairing'), color: 'warning' },
    停用: { text: t('app.kuaizhizao.equipment.statusDisabled'), color: 'default' },
    校验中: { text: t('app.kuaizhizao.equipment.statusCalibrating'), color: 'processing' },
    报废: { text: t('app.kuaizhizao.equipment.statusScrapped'), color: 'error' },
  };
  return statusMap[status ?? ''] ?? { text: status ?? '-', color: 'default' };
}

interface Equipment {
  id?: number;
  uuid?: string;
  tenant_id?: number;
  code?: string;
  name?: string;
  type?: string;
  category?: string;
  brand?: string;
  model?: string;
  serial_number?: string;
  manufacturer?: string;
  supplier?: string;
  qr_bind_code?: string | null;
  purchase_date?: string;
  installation_date?: string;
  warranty_period?: number;
  technical_parameters?: any;
  workshop_id?: number;
  workshop_name?: string;
  plant_id?: number;
  plant_code?: string;
  plant_name?: string;
  production_line_id?: number;
  production_line_code?: string;
  production_line_name?: string;
  equipment_nature?: string;
  workstation_id?: number;
  workstation_code?: string;
  workstation_name?: string;
  work_center_id?: number;
  work_center_code?: string;
  work_center_name?: string;
  capable_operation_ids?: number[] | null;
  capable_operations?: Array<{ id?: number; code?: string; name?: string }> | null;
  responsible_person_id?: number;
  responsible_person_name?: string;
  spot_check_person_id?: number;
  spot_check_person_name?: string;
  status?: string;
  is_active?: boolean;
  description?: string;
  photo_file_uuid?: string | null;
  attachments?: Array<{ uid?: string; name?: string; url?: string }>;
  created_at?: string;
  updated_at?: string;
  lifecycle?: { main_stages?: Array<unknown> };
}

const EQUIPMENT_IMPORT_IS_ACTIVE_OPTIONS = ['是', '否'] as const;

const EquipmentPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/equipment\/([^/]+)\/edit$/);
  const editRouteUuid = editRouteMatch ? decodeURIComponent(editRouteMatch[1]) : null;
  const isEditPage = Boolean(editRouteUuid?.trim());
  const isCreatePage = location.pathname.endsWith('/equipment/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveEquipmentFormPage = useLeaveFormTab(KUAIZHIZAO_EQUIPMENT_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [editEquipmentId, setEditEquipmentId] = useState<number | undefined>();
  const { t, i18n } = useTranslation();

  const equipmentDictOptions = useImportDictionaryOptions([
    'EQUIPMENT_TYPE',
    'EQUIPMENT_NATURE',
    'EQUIPMENT_STATUS',
  ]);
  const parseEquipmentDict = equipmentDictOptions.parseDict;
  const importDictOptions = useMemo(
    () => ({
      type: equipmentDictOptions.EQUIPMENT_TYPE ?? [],
      nature: equipmentDictOptions.EQUIPMENT_NATURE ?? [],
      status: equipmentDictOptions.EQUIPMENT_STATUS ?? [],
    }),
    [equipmentDictOptions],
  );

  const equipmentImportTemplate = useMemo(() => {
    const pickExample = (options: string[], fallback: string) =>
      options.includes(fallback) ? fallback : options[0] ?? fallback;

    return buildFactoryImportTemplate(
      t,
      [
        { field: 'code', labelKey: 'app.kuaizhizao.equipment.import.code', aliases: ['设备编号', '编号'] },
        { field: 'name', required: true, labelKey: 'app.kuaizhizao.equipment.import.name', aliases: ['设备名称', '名称'] },
        {
          field: 'type',
          labelKey: 'app.kuaizhizao.equipment.import.type',
          aliases: ['设备类型', '类型'],
          options: importDictOptions.type,
        },
        { field: 'category', labelKey: 'app.kuaizhizao.equipment.import.category', aliases: ['设备分类', '分类'] },
        { field: 'brand', labelKey: 'app.kuaizhizao.equipment.import.brand', aliases: ['品牌'] },
        { field: 'model', labelKey: 'app.kuaizhizao.equipment.import.model', aliases: ['型号'] },
        {
          field: 'serial_number',
          labelKey: 'app.kuaizhizao.equipment.import.serialNumber',
          aliases: ['序列号', 'serial_number'],
        },
        {
          field: 'manufacturer',
          labelKey: 'app.kuaizhizao.equipment.import.manufacturer',
          aliases: ['制造商', 'manufacturer'],
        },
        {
          field: 'supplier',
          labelKey: 'app.kuaizhizao.equipment.import.supplier',
          aliases: ['供应商', 'supplier'],
        },
        {
          field: 'qr_bind_code',
          labelKey: 'app.kuaizhizao.equipment.import.qrBindCode',
          aliases: ['二维码绑定码', '绑定码', '手工绑定码', 'qr_bind_code'],
        },
        {
          field: 'purchase_date',
          labelKey: 'app.kuaizhizao.equipment.import.purchaseDate',
          aliases: ['采购日期', 'purchase_date'],
        },
        {
          field: 'installation_date',
          labelKey: 'app.kuaizhizao.equipment.import.installationDate',
          aliases: ['安装日期', 'installation_date'],
        },
        {
          field: 'warranty_period',
          labelKey: 'app.kuaizhizao.equipment.import.warrantyPeriod',
          aliases: ['保修期（月）', '保修期', 'warranty_period'],
        },
        {
          field: 'equipment_nature',
          labelKey: 'app.kuaizhizao.equipment.import.nature',
          aliases: ['设备性质', '性质'],
          options: importDictOptions.nature,
        },
        {
          field: 'workshop_name',
          labelKey: 'app.kuaizhizao.equipment.import.workshop',
          aliases: ['关联车间', '车间', 'workshop_name'],
        },
        {
          field: 'production_line_code',
          labelKey: 'app.kuaizhizao.equipment.import.productionLine',
          aliases: ['关联产线（线组）', '关联产线', '产线', 'production_line_code'],
        },
        {
          field: 'workstation_code',
          labelKey: 'app.kuaizhizao.equipment.import.workstation',
          aliases: ['关联工位', '工位', 'workstation_code'],
        },
        {
          field: 'work_center_code',
          labelKey: 'app.kuaizhizao.equipment.import.workCenter',
          aliases: ['关联工作中心', '工作中心', 'work_center_code'],
        },
        {
          field: 'responsible_person_name',
          labelKey: 'app.kuaizhizao.equipment.import.responsiblePerson',
          aliases: ['设备负责人', '负责人', 'responsible_person_name'],
        },
        {
          field: 'spot_check_person_name',
          labelKey: 'app.kuaizhizao.equipment.import.spotCheckPerson',
          aliases: ['点检人', '点检人员', 'spot_check_person_name'],
        },
        {
          field: 'status',
          required: true,
          labelKey: 'app.kuaizhizao.equipment.import.status',
          aliases: ['设备状态', '状态', 'status'],
          options: importDictOptions.status,
        },
        {
          field: 'description',
          labelKey: 'common.remark',
          aliases: ['备注', '描述', 'description'],
        },
        {
          field: 'is_active',
          labelKey: 'app.kuaizhizao.equipment.import.isActive',
          aliases: ['是否启用', '启用', 'is_active'],
          options: [...EQUIPMENT_IMPORT_IS_ACTIVE_OPTIONS],
        },
      ],
      [
        t('app.kuaizhizao.equipment.importExample.code'),
        t('app.kuaizhizao.equipment.importExample.name'),
        pickExample(importDictOptions.type, t('app.kuaizhizao.equipment.importExample.type')),
        t('app.kuaizhizao.equipment.importExample.category'),
        t('app.kuaizhizao.equipment.importExample.brand'),
        t('app.kuaizhizao.equipment.importExample.model'),
        t('app.kuaizhizao.equipment.importExample.serialNumber'),
        t('app.kuaizhizao.equipment.importExample.manufacturer'),
        t('app.kuaizhizao.equipment.importExample.supplier'),
        t('app.kuaizhizao.equipment.importExample.qrBindCode'),
        t('app.kuaizhizao.equipment.importExample.purchaseDate'),
        t('app.kuaizhizao.equipment.importExample.installationDate'),
        t('app.kuaizhizao.equipment.importExample.warrantyPeriod'),
        pickExample(importDictOptions.nature, t('app.kuaizhizao.equipment.importExample.nature')),
        t('app.kuaizhizao.equipment.importExample.workshop'),
        t('app.kuaizhizao.equipment.importExample.productionLine'),
        t('app.kuaizhizao.equipment.importExample.workstation'),
        t('app.kuaizhizao.equipment.importExample.workCenter'),
        t('app.kuaizhizao.equipment.importExample.responsiblePerson'),
        t('app.kuaizhizao.equipment.importExample.spotCheckPerson'),
        pickExample(importDictOptions.status, t('app.kuaizhizao.equipment.importExample.status')),
        '',
        pickExample(
          [...EQUIPMENT_IMPORT_IS_ACTIVE_OPTIONS],
          t('common.yes'),
        ),
      ],
    );
  }, [t, i18n.language, importDictOptions]);
  const { message: messageApi } = App.useApp();
  const equipmentPerms = useResourcePermissions('kuaizhizao:equipment-management-equipment');
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const actionRef = useRef<ActionType>(null);
  const searchFormRef = useRef<ProFormInstance>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [ledgerGroupMode, setLedgerGroupMode] = useState<EquipmentLedgerGroupMode>('nature');
  const [workshopGroupOptions, setWorkshopGroupOptions] = useState<Array<{ id: number; name: string }>>([]);
  const [productionLineGroupOptions, setProductionLineGroupOptions] = useState<Array<{ id: number; name: string; code?: string }>>([]);

  const [formActiveTab, setFormActiveTab] = useState('basic');
  const [createCodeSessionKey, setCreateCodeSessionKey] = useState(0);
  const formRef = useRef<any>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);

  useEffect(() => {
    if (isFormPage) {
      setFormActiveTab('basic');
    }
  }, [isFormPage, isCreatePage, editRouteUuid]);

  const {
    customFields: equipmentFormCustomFields,
    customFieldValues: equipmentFormCustomFieldValues,
    loadFieldValues: loadEquipmentFormFieldValues,
    extractFormValues: extractEquipmentFormValues,
    saveCustomFieldValues: saveEquipmentCustomFieldValues,
    resetFieldValues: resetEquipmentFormFieldValues,
  } = useCustomFields({ tableName: EQUIPMENT_CUSTOM_FIELD_TABLE, loadWhenOpen: true, open: isFormPage });

  const {
    customFields: equipmentListCustomFields,
    generateCustomFieldColumns: generateEquipmentCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichEquipmentRecordsWithCustomFields,
  } = useCustomFieldsForList<Equipment>({ tableName: EQUIPMENT_CUSTOM_FIELD_TABLE });
  useEffect(() => {
    if (ledgerGroupMode !== 'workshop' && ledgerGroupMode !== 'production_line') {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [workshopsRes, linesRes] = await Promise.all([
          workshopApi.list({ limit: 1000, is_active: true }),
          productionLineApi.list({ limit: 1000, is_active: true }),
        ]);
        if (cancelled) return;
        setWorkshopGroupOptions(
          factoryListItems(workshopsRes).map((ws) => ({ id: ws.id, name: ws.name })),
        );
        setProductionLineGroupOptions(
          factoryListItems(linesRes).map((line) => ({ id: line.id, name: line.name, code: line.code })),
        );
      } catch {
        if (!cancelled) {
          setWorkshopGroupOptions([]);
          setProductionLineGroupOptions([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ledgerGroupMode]);

  const handleCreate = () => {
    navigate(equipmentCreatePath());
  };
  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (equipmentPerms.canCreate) handleCreate();
        },
  );
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.equipment.create')),
    [t],
  );

  const handleEdit = (record: Equipment) => {
    if (!record.uuid) {
      messageApi.error(t('app.kuaizhizao.equipment.uuidNotFound'));
      return;
    }
    navigate(equipmentEditPath(record.uuid));
  };

  useEffect(() => {
    if (isFormPage) return;
    const openEditUuid = (location.state as { openEditUuid?: string } | null)?.openEditUuid;
    if (!openEditUuid) return;
    navigate(equipmentEditPath(openEditUuid), { replace: true, state: null });
  }, [isFormPage, location.state, navigate]);

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      setEditEquipmentId(undefined);
      return;
    }
    if (isCreatePage) {
      const initKey = `create-${location.key}`;
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      resetEquipmentFormFieldValues();
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({
        is_active: true,
        status: '正常',
        equipment_nature: DEFAULT_EQUIPMENT_LEDGER_NATURE,
      });
      setCreateCodeSessionKey((key) => key + 1);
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
        const detail = await equipmentApi.get(editRouteUuid);
        const [fieldFormValues, responsiblePersonUuid, spotCheckPersonUuid, photoList] = await Promise.all([
          detail.id != null ? loadEquipmentFormFieldValues(detail.id) : Promise.resolve({}),
          resolveUserUuidById(detail.responsible_person_id),
          resolveUserUuidById(detail.spot_check_person_id),
          photoUuidToUploadList(detail.photo_file_uuid),
        ]);
        setEditEquipmentId(detail.id);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          code: detail.code,
          name: detail.name,
          type: detail.type,
          category: detail.category,
          brand: detail.brand,
          model: detail.model,
          serial_number: detail.serial_number,
          manufacturer: detail.manufacturer,
          supplier: detail.supplier,
          qr_bind_code: detail.qr_bind_code,
          purchase_date: detail.purchase_date ? dayjs(detail.purchase_date) : null,
          installation_date: detail.installation_date ? dayjs(detail.installation_date) : null,
          warranty_period: detail.warranty_period,
          workshop_id: detail.workshop_id,
          workshop_name: detail.workshop_name,
          production_line_id: detail.production_line_id,
          production_line_code: detail.production_line_code,
          production_line_name: detail.production_line_name,
          equipment_nature: detail.equipment_nature,
          workstation_id: detail.workstation_id,
          workstation_code: detail.workstation_code,
          workstation_name: detail.workstation_name,
          work_center_id: detail.work_center_id,
          work_center_code: detail.work_center_code,
          work_center_name: detail.work_center_name,
          capable_operation_ids: Array.isArray(detail.capable_operation_ids)
            ? detail.capable_operation_ids
            : Array.isArray(detail.capable_operations)
              ? detail.capable_operations
                  .map((op) => Number(op?.id))
                  .filter((id) => Number.isInteger(id) && id > 0)
              : [],
          responsible_person_uuid: responsiblePersonUuid,
          responsible_person_id: detail.responsible_person_id,
          responsible_person_name: detail.responsible_person_name,
          spot_check_person_uuid: spotCheckPersonUuid,
          spot_check_person_id: detail.spot_check_person_id,
          spot_check_person_name: detail.spot_check_person_name,
          status: detail.status,
          is_active: detail.is_active,
          description: detail.description,
          photo: photoList,
          attachments: mapAttachmentsToUploadList(detail.attachments),
          ...fieldFormValues,
        });
      } catch {
        messageApi.error(t('app.kuaizhizao.equipment.getDetailFailed'));
        leaveEquipmentFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteUuid,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveEquipmentFormPage,
    loadEquipmentFormFieldValues,
    location.key,
    messageApi,
    resetEquipmentFormFieldValues,
    t,
  ]);

  /**
   * 处理查看详情
   */
  const handleDetail = (record: Equipment) => {
    if (!record.uuid) {
      messageApi.error(t('app.kuaizhizao.equipment.uuidNotFound'));
      return;
    }
    navigate(buildEquipmentDetailPath(record.uuid));
  };

  /**
   * 处理批量删除设备（keys 为 uuid 数组）
   */
  const handleDelete = async (keys: React.Key[]) => {
    try {
          for (const uuid of keys) {
            await equipmentApi.delete(String(uuid));
          }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
          setSelectedRowKeys([]);
    actionRef.current?.reload();
        } catch (error: any) {
          messageApi.error(error.message || t('common.deleteFailed'));
        }
  };

  /**
   * 处理查看设备追溯（跳转详情 Tab）
   */
  const handleTrace = (record: Equipment) => {
    if (!record.uuid) {
      messageApi.error(t('app.kuaizhizao.equipment.uuidNotFound'));
      return;
    }
    navigate(buildEquipmentDetailPath(record.uuid, 'faults_repairs'));
  };

  const handleBatchPrintEquipmentCards = () => {
    if (selectedRowKeys.length === 0) {
      messageApi.warning(t('app.kuaizhizao.equipment.selectEquipmentForQrcode'));
      return;
    }
    const uuids = selectedRowKeys.map((key) => String(key)).filter(Boolean);
    if (uuids.length === 0) {
      messageApi.error(t('app.kuaizhizao.equipment.getSelectedFailed'));
      return;
    }
    openPrint({
      documentType: 'equipment_card',
      documentId: uuids.length,
      printApiPath: '/apps/kuaizhizao/equipment/print-cards',
      printApiParams: { uuids },
      pdfDownloadFilename: 'equipment-cards.pdf',
    });
  };

  /**
   * 处理提交表单（创建/更新）
   */
  const handleSubmit = async (values: any): Promise<void> => {
    setFormSubmitting(true);
    try {
      const { customData, standardValues } = extractEquipmentFormValues(values);
      const {
        responsible_person_uuid: _responsiblePersonUuid,
        spot_check_person_uuid: _spotCheckPersonUuid,
        photo: _photo,
        ...standardWithoutPersonUuid
      } = standardValues;
      const submitData = {
        ...standardWithoutPersonUuid,
        purchase_date: toApiDateString(standardValues.purchase_date) ?? null,
        installation_date: toApiDateString(standardValues.installation_date) ?? null,
        responsible_person_id: standardValues.responsible_person_id ?? null,
        responsible_person_name: standardValues.responsible_person_name ?? null,
        spot_check_person_id: standardValues.spot_check_person_id ?? null,
        spot_check_person_name: standardValues.spot_check_person_name ?? null,
        capable_operation_ids: Array.isArray(standardValues.capable_operation_ids)
          ? standardValues.capable_operation_ids
              .map((id: unknown) => Number(id))
              .filter((id: number) => Number.isInteger(id) && id > 0)
          : [],
        photo_file_uuid: uploadListToPhotoUuid(standardValues.photo),
        attachments: normalizeDocumentAttachments(standardValues.attachments),
        qr_bind_code:
          typeof standardValues.qr_bind_code === 'string'
            ? standardValues.qr_bind_code.trim() || null
            : null,
      };

      if (submitData.equipment_nature === MEASURING_INSTRUMENT_NATURE) {
        messageApi.warning(t('app.kuaizhizao.equipment.measuringNatureUseMeasuringLedger'));
        throw new Error(t('app.kuaizhizao.equipment.measuringNatureUseMeasuringLedger'));
      }

      if (isEditPage && editRouteUuid) {
        await equipmentApi.update(editRouteUuid, submitData);
        messageApi.success(t('app.kuaizhizao.equipment.updateSuccess'));
        const updated = await equipmentApi.get(editRouteUuid);
        if (updated.id != null) {
          await saveEquipmentCustomFieldValues(updated.id, customData);
        }
      } else {
        if (!submitData.code || !String(submitData.code).trim()) {
          delete submitData.code;
        }
        const created = await equipmentApi.create(submitData);
        if (created?.id != null) {
          await saveEquipmentCustomFieldValues(created.id, customData);
        }
        messageApi.success(t('app.kuaizhizao.equipment.createSuccess'));
        const createdNature = created?.equipment_nature ?? submitData.equipment_nature;
        const createdWorkshopId = created?.workshop_id ?? submitData.workshop_id;
        const createdLineId = created?.production_line_id ?? submitData.production_line_id;
        const createdStatus = created?.status ?? submitData.status;
        const filters = searchFormRef.current?.getFieldsValue?.() ?? {};
        const hideByNature =
          !!filters.equipment_nature && String(filters.equipment_nature) !== String(createdNature ?? '');
        const hideByWorkshop =
          filters.workshop_id != null &&
          filters.workshop_id !== '' &&
          Number(filters.workshop_id) !== Number(createdWorkshopId);
        const hideByLine =
          filters.production_line_id != null &&
          filters.production_line_id !== '' &&
          Number(filters.production_line_id) !== Number(createdLineId);
        const hideByStatus =
          !!filters.status && String(filters.status) !== String(createdStatus ?? '');
        if (hideByNature || hideByWorkshop || hideByLine || hideByStatus) {
          (actionRef.current as ActionType & { resetSearch?: () => void })?.resetSearch?.();
        } else {
          actionRef.current?.reloadAndRest?.();
        }
        formRef.current?.resetFields();
        resetEquipmentFormFieldValues();
        leaveEquipmentFormPage();
        return;
      }
      formRef.current?.resetFields();
      resetEquipmentFormFieldValues();
      actionRef.current?.reloadAndRest?.();
      leaveEquipmentFormPage();
    } catch (error: any) {
      messageApi.error(error.message || t('common.operationFailed'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const renderEquipmentRowNodes = (record: Equipment): React.ReactNode[] => {
    const nodes: React.ReactNode[] = [
      <Button {...rowActionKind('read')}
        key="detail"
        type="link"
        size="small"
        icon={<EyeOutlined />}
        onClick={(e) => {
          e.stopPropagation();
          void handleDetail(record);
        }}
      >
        {t('common.detail')}
      </Button>,
      <Button {...rowActionKind('update')}
        key="edit"
        type="link"
        size="small"
        icon={<EditOutlined />}
        onClick={(e) => {
          e.stopPropagation();
          handleEdit(record);
        }}
      >
        {t('common.edit')}
      </Button>,
      <Button {...rowActionKind('read')}
        key="trace"
        type="link"
        size="small"
        icon={<HistoryOutlined />}
        onClick={(e) => {
          e.stopPropagation();
          void handleTrace(record);
        }}
      >
        {t('app.kuaizhizao.equipment.trace')}
      </Button>,
    ];
    return nodes;
  };

  const activeStatusValueEnum = useMemo(() => buildActiveStatusValueEnum(t), [t]);

  const equipmentNatureValueEnum = useMemo(() => buildEquipmentLedgerNatureValueEnum(t), [t]);

  const equipmentStatusValueEnum = useMemo(
    () => ({
      正常: { text: t('app.kuaizhizao.equipment.statusNormal') },
      运行中: { text: t('app.kuaizhizao.equipment.statusRunning') },
      待机: { text: t('app.kuaizhizao.equipment.statusStandby') },
      故障: { text: t('app.kuaizhizao.equipment.statusFault') },
      维修中: { text: t('app.kuaizhizao.equipment.statusRepairing') },
      停用: { text: t('app.kuaizhizao.equipment.statusDisabled') },
      校验中: { text: t('app.kuaizhizao.equipment.statusCalibrating') },
      报废: { text: t('app.kuaizhizao.equipment.statusScrapped') },
    }),
    [t],
  );

  const workshopTabsValueEnum = useMemo(() => {
    const map: Record<string, { text: string }> = {};
    for (const ws of workshopGroupOptions) {
      map[String(ws.id)] = { text: ws.name };
    }
    return map;
  }, [workshopGroupOptions]);

  const productionLineTabsValueEnum = useMemo(() => {
    const map: Record<string, { text: string }> = {};
    for (const line of productionLineGroupOptions) {
      map[String(line.id)] = { text: line.code ? `${line.code} - ${line.name}` : line.name };
    }
    return map;
  }, [productionLineGroupOptions]);

  const ledgerPinnedTabsField = EQUIPMENT_LEDGER_GROUP_PINNED_FIELD[ledgerGroupMode];

  const ledgerPinnedTabsValueEnum = useMemo(() => {
    switch (ledgerGroupMode) {
      case 'nature':
        return equipmentNatureValueEnum;
      case 'active':
        return activeStatusValueEnum;
      case 'status':
        return equipmentStatusValueEnum;
      case 'workshop':
        return workshopTabsValueEnum;
      case 'production_line':
        return productionLineTabsValueEnum;
      default:
        return equipmentNatureValueEnum;
    }
  }, [
    ledgerGroupMode,
    equipmentNatureValueEnum,
    activeStatusValueEnum,
    equipmentStatusValueEnum,
    workshopTabsValueEnum,
    productionLineTabsValueEnum,
  ]);

  const handleLedgerGroupModeChange = useCallback((mode: EquipmentLedgerGroupMode) => {
    const nextField = EQUIPMENT_LEDGER_GROUP_PINNED_FIELD[mode];
    const clearFields = Object.fromEntries(
      Object.values(EQUIPMENT_LEDGER_GROUP_PINNED_FIELD)
        .filter((field) => field !== nextField)
        .map((field) => [field, undefined]),
    );
    searchFormRef.current?.setFieldsValue(clearFields);
    setLedgerGroupMode(mode);
    actionRef.current?.reload();
  }, []);

  const ledgerGroupSegment = useMemo(
    () => (
      <ThemedSegmented<EquipmentLedgerGroupMode>
        surfaceBackground
        size="medium"
        value={ledgerGroupMode}
        onChange={(v) => handleLedgerGroupModeChange(v as EquipmentLedgerGroupMode)}
        options={[
          { label: t('app.kuaizhizao.equipment.ledgerGroupNature'), value: 'nature' },
          { label: t('app.kuaizhizao.equipment.ledgerGroupActive'), value: 'active' },
          { label: t('app.kuaizhizao.equipment.ledgerGroupStatus'), value: 'status' },
          { label: t('app.kuaizhizao.equipment.ledgerGroupWorkshop'), value: 'workshop' },
          { label: t('app.kuaizhizao.equipment.ledgerGroupProductionLine'), value: 'production_line' },
        ]}
      />
    ),
    [t, ledgerGroupMode, handleLedgerGroupModeChange],
  );

  /**
   * 表格列定义
   */
  const columns: ProColumns<Equipment>[] = useMemo(() => {
    const customFieldColumns = generateEquipmentCustomFieldColumns();
    return alignProColumns<Equipment>([
    {
      title: t('common.updatedAt'),
      dataIndex: 'updated_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
      search: { order: 10 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.equipment.colIsActive'),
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
      valueEnum: equipmentStatusValueEnum,
      hideInTable: true,
      search: { order: 21 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.equipment.colType'),
      dataIndex: 'type',
      hideInTable: true,
      search: { order: 22 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.equipment.colCategory'),
      dataIndex: 'category',
      hideInTable: true,
      search: { order: 23 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.equipment.colEquipmentNature'),
      dataIndex: 'equipment_nature',
      valueType: 'select',
      valueEnum: equipmentNatureValueEnum,
      hideInTable: true,
      search: { order: 19 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.equipment.colWorkshop'),
      dataIndex: 'workshop_id',
      valueType: 'select',
      valueEnum: workshopTabsValueEnum,
      hideInTable: true,
      search: { order: 24 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.equipment.colProductionLine'),
      dataIndex: 'production_line_id',
      valueType: 'select',
      valueEnum: productionLineTabsValueEnum,
      hideInTable: true,
      search: { order: 25 } as ProColumns['search'],
    },
    buildLedgerNameCodeRemainderColumn<Equipment>(t('app.kuaizhizao.equipment.colNameCode'), {
      searchOrder: 30,
    }),
    {
      title: t('app.kuaizhizao.equipment.colPhoto'),
      dataIndex: 'photo_file_uuid',
      width: 72,
      minWidth: 72,
      align: 'center',
      hideInSearch: true,
      search: false,
      sorter: false,
      uniTableKeepWidth: true,
      resizable: false,
      render: (_, r) => {
        const uuid = (r.photo_file_uuid || '').trim();
        if (!uuid) {
          return <Typography.Text type="secondary">-</Typography.Text>;
        }
        return (
          <span
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{ display: 'inline-flex', lineHeight: 0 }}
          >
            <SecureImage
              fileUuid={uuid}
              alt={r.name || t('app.kuaizhizao.equipment.fieldPhoto')}
              width={48}
              height={48}
              thumbSize={64}
              style={{ objectFit: 'cover', borderRadius: 6 }}
            />
          </span>
        );
      },
    },
    buildKeepWidthColumn<Equipment>(t('app.kuaizhizao.equipment.colPlant'), 'plant_name', {
      width: 140,
      hideInSearch: true,
    }),
    buildKeepWidthColumn<Equipment>(t('app.kuaizhizao.equipment.colType'), 'type', {
      width: 120,
      sorter: true,
      hideInSearch: true,
    }),
    buildKeepWidthColumn<Equipment>(t('app.kuaizhizao.equipment.colCategory'), 'category', {
      width: 120,
      sorter: true,
      hideInSearch: true,
    }),
    {
      ...buildKeepWidthColumn<Equipment>(
        t('app.kuaizhizao.equipment.colEquipmentNature'),
        'equipment_nature',
        { width: 110, hideInSearch: true },
      ),
      render: (_, r) => r.equipment_nature ?? '-',
    },
    {
      ...buildKeepWidthColumn<Equipment>(
        t('app.kuaizhizao.equipment.colResponsiblePerson'),
        'responsible_person_name',
        { width: 110, hideInSearch: true },
      ),
      render: (_, r) => r.responsible_person_name ?? '-',
    },
    {
      ...buildKeepWidthColumn<Equipment>(
        t('app.kuaizhizao.equipment.colSpotCheckPerson'),
        'spot_check_person_name',
        { width: 110, hideInSearch: true },
      ),
      render: (_, r) => r.spot_check_person_name ?? '-',
    },
    buildKeepWidthColumn<Equipment>(t('app.kuaizhizao.equipment.colBrand'), 'brand', {
      width: 100,
      hideInSearch: true,
    }),
    buildKeepWidthColumn<Equipment>(t('app.kuaizhizao.equipment.colModel'), 'model', {
      width: 120,
      hideInSearch: true,
    }),
    {
      ...buildKeepWidthColumn<Equipment>(
        t('app.kuaizhizao.equipment.colSerialNumber'),
        'serial_number',
        { width: 150, hideInSearch: true },
      ),
      render: (_, r) => (
        <Typography.Text copyable={{ text: String(r.serial_number ?? '') }} ellipsis>
          {r.serial_number ?? '-'}
        </Typography.Text>
      ),
    },
    buildKeepWidthColumn<Equipment>(t('app.kuaizhizao.equipment.colWorkshop'), 'workshop_name', {
      width: 120,
      hideInSearch: true,
    }),
    buildKeepWidthColumn<Equipment>(
      t('app.kuaizhizao.equipment.colProductionLine'),
      'production_line_name',
      { width: 140, hideInSearch: true },
    ),
    buildKeepWidthColumn<Equipment>(t('app.kuaizhizao.equipment.colSupplier'), 'supplier', {
      width: 120,
      hideInSearch: true,
    }),
    {
      ...buildKeepWidthColumn<Equipment>(
        t('app.kuaizhizao.equipment.colQrBindCode'),
        'qr_bind_code',
        { width: 140, hideInSearch: true },
      ),
      render: (_, r) =>
        r.qr_bind_code ? (
          <Typography.Text copyable={{ text: String(r.qr_bind_code) }} ellipsis>
            {r.qr_bind_code}
          </Typography.Text>
        ) : (
          <Typography.Text type="secondary">
            {t('app.kuaizhizao.equipment.qrBindSystem')}
          </Typography.Text>
        ),
    },
    buildKeepWidthColumn<Equipment>(t('app.kuaizhizao.equipment.colWorkCenter'), 'work_center_name', {
      width: 150,
      hideInSearch: true,
    }),
    {
      ...buildKeepWidthColumn<Equipment>(
        t('app.kuaizhizao.equipment.colCapableOperations'),
        'capable_operations',
        { width: 180, hideInSearch: true },
      ),
      render: (_, r) => {
        const ops = Array.isArray(r.capable_operations) ? r.capable_operations : [];
        if (ops.length === 0) return '-';
        const text = ops
          .map((op) => (op?.name || op?.code || '').trim())
          .filter(Boolean)
          .join('、');
        return (
          <Typography.Text ellipsis={{ tooltip: text }}>
            {text || '-'}
          </Typography.Text>
        );
      },
    },
    ...buildDocumentAuditColumns<Record<string, unknown>>(t),
    ...customFieldColumns,
    {
      title: t('common.status'),
      key: 'lifecycle',
      dataIndex: 'status',
      hideInSearch: true,
      fixed: 'right',
      render: (_, r) => {
        const mapped = equipmentListStatusTag(r.status, t);
        return <StatusTag color={mapped.color}>{mapped.text}</StatusTag>;
      },
    },
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => renderEquipmentRowNodes(record),
    },
  ], SALES_DOC_LIST_FIELD_RANK);
  }, [
    equipmentListCustomFields,
    generateEquipmentCustomFieldColumns,
    t,
    activeStatusValueEnum,
    equipmentStatusValueEnum,
    equipmentNatureValueEnum,
    workshopTabsValueEnum,
    productionLineTabsValueEnum,
  ]);

  const equipmentFormTabs = (
<Tabs
          activeKey={formActiveTab}
          onChange={setFormActiveTab}
          destroyOnHidden={false}
          style={{ width: '100%' }}
          items={[
            {
              key: 'basic',
              label: t('app.kuaizhizao.equipment.tabBasic'),
              children: (
                <Row gutter={16}>
                  <Col span={12}>
                    <CodeField
                      key={isEditPage ? `equipment-code-edit-${editEquipmentId ?? 'none'}` : `equipment-code-create-${createCodeSessionKey}`}
                      pageCode="kuaizhizao-equipment-management-equipment"
                      name="code"
                      label={t('app.kuaizhizao.equipment.fieldCode')}
                      required={false}
                      autoGenerateOnCreate={isCreatePage}
                      showGenerateButton={false}
                      documentId={isEditPage ? editEquipmentId : undefined}
                      formRef={formRef}
                      generateSessionKey={createCodeSessionKey}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormText
                      name="name"
                      label={t('app.kuaizhizao.equipment.fieldName')}
                      placeholder={t('app.kuaizhizao.equipment.phName')}
                      rules={[{ required: true, message: t('app.kuaizhizao.equipment.ruleNameRequired') }]}
                    />
                  </Col>
                  <Col span={12}>
                    <DictionarySelect
                      dictionaryCode="EQUIPMENT_TYPE"
                      name="type"
                      label={t('app.kuaizhizao.equipment.fieldType')}
                      placeholder={t('common.selectField', { field: t('app.kuaizhizao.equipment.fieldType') })}
                      formRef={formRef}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormText
                      name="category"
                      label={t('app.kuaizhizao.equipment.fieldCategory')}
                      placeholder={t('app.kuaizhizao.equipment.phCategory')}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormText
                      name="brand"
                      label={t('app.kuaizhizao.equipment.fieldBrand')}
                      placeholder={t('app.kuaizhizao.equipment.phBrand')}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormText
                      name="model"
                      label={t('app.kuaizhizao.equipment.fieldModel')}
                      placeholder={t('app.kuaizhizao.equipment.phModel')}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormText
                      name="serial_number"
                      label={t('app.kuaizhizao.equipment.fieldSerialNumber')}
                      placeholder={t('app.kuaizhizao.equipment.phSerialNumber')}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormText
                      name="manufacturer"
                      label={t('app.kuaizhizao.equipment.fieldManufacturer')}
                      placeholder={t('app.kuaizhizao.equipment.phManufacturer')}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormText
                      name="supplier"
                      label={t('app.kuaizhizao.equipment.fieldSupplier')}
                      placeholder={t('app.kuaizhizao.equipment.phSupplier')}
                    />
                  </Col>
                  <Col span={12}>
                    <DictionarySelect
                      dictionaryCode="EQUIPMENT_NATURE"
                      name="equipment_nature"
                      label={t('app.kuaizhizao.equipment.fieldEquipmentNature')}
                      placeholder={t('common.selectField', {
                        field: t('app.kuaizhizao.equipment.fieldEquipmentNature'),
                      })}
                      excludeValues={[MEASURING_INSTRUMENT_NATURE]}
                      formRef={formRef}
                    />
                  </Col>
                  <Col span={12}>
                    <DictionarySelect
                      dictionaryCode="EQUIPMENT_STATUS"
                      name="status"
                      label={t('app.kuaizhizao.equipment.fieldStatus')}
                      placeholder={t('app.kuaizhizao.equipment.phStatus')}
                      required={true}
                      rules={[{ required: true, message: t('app.kuaizhizao.equipment.ruleStatusRequired') }]}
                      formRef={formRef}
                    />
                  </Col>
                </Row>
              ),
            },
            {
              key: 'factory',
              label: t('app.kuaizhizao.equipment.tabFactory'),
              children: (
                <Row gutter={16}>
                  <EquipmentFactoryBindingFields formRef={formRef} embedInParentRow />
                  <Col span={24}>
                    <ProFormSelect
                      name="capable_operation_ids"
                      label={t('app.kuaizhizao.equipment.fieldCapableOperations')}
                      placeholder={t('app.kuaizhizao.equipment.phCapableOperations')}
                      tooltip={t('app.kuaizhizao.equipment.tooltipCapableOperations')}
                      mode="multiple"
                      showSearch
                      request={async () => {
                        const ops = unwrapProcessPagedList(
                          await operationApi.list({ isActive: true, limit: 1000 }),
                        );
                        return ops.map((op: { id?: number; code?: string; name?: string }) => ({
                          label: `${op.code || ''} - ${op.name || ''}`.replace(/^\s*-\s*/, '').trim(),
                          value: op.id,
                        }));
                      }}
                      fieldProps={{
                        style: { width: '100%' },
                        allowClear: true,
                        optionFilterProp: 'label',
                        maxTagCount: 'responsive',
                      }}
                    />
                  </Col>
                  <Col span={12}>
                    <EquipmentPersonSelect
                      uuidFieldName="responsible_person_uuid"
                      idFieldName="responsible_person_id"
                      nameFieldName="responsible_person_name"
                      label={t('app.kuaizhizao.equipment.fieldResponsiblePerson')}
                      placeholder={t('app.kuaizhizao.equipment.phResponsiblePerson')}
                      formRef={formRef}
                    />
                  </Col>
                  <Col span={12}>
                    <EquipmentPersonSelect
                      uuidFieldName="spot_check_person_uuid"
                      idFieldName="spot_check_person_id"
                      nameFieldName="spot_check_person_name"
                      label={t('app.kuaizhizao.equipment.fieldSpotCheckPerson')}
                      placeholder={t('app.kuaizhizao.equipment.phSpotCheckPerson')}
                      formRef={formRef}
                    />
                  </Col>
                </Row>
              ),
            },
            {
              key: 'purchase',
              label: t('app.kuaizhizao.equipment.tabPurchase'),
              children: (
                <Row gutter={16}>
                  <Col span={12}>
                    <ProFormDatePicker
                      name="purchase_date"
                      label={t('app.kuaizhizao.equipment.fieldPurchaseDate')}
                      placeholder={t('app.kuaizhizao.equipment.phPurchaseDate')}
                      formItemProps={formDateFormItemProps}
                      fieldProps={{ style: { width: '100%' } }}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormDatePicker
                      name="installation_date"
                      label={t('app.kuaizhizao.equipment.fieldInstallationDate')}
                      placeholder={t('app.kuaizhizao.equipment.phInstallationDate')}
                      formItemProps={formDateFormItemProps}
                      fieldProps={{ style: { width: '100%' } }}
                    />
                  </Col>
                  <Col span={12}>
                    <ProFormDigit
                      name="warranty_period"
                      label={t('app.kuaizhizao.equipment.fieldWarrantyPeriod')}
                      placeholder={t('app.kuaizhizao.equipment.phWarrantyPeriod')}
                      min={0}
                    />
                  </Col>
                  <Col span={24}>
                    <ProFormText
                      name="qr_bind_code"
                      label={t('app.kuaizhizao.equipment.fieldQrBindCode')}
                      placeholder={t('app.kuaizhizao.equipment.phQrBindCode')}
                      extra={t('app.kuaizhizao.equipment.fieldQrBindCodeHint')}
                      fieldProps={{
                        addonAfter: (
                          <Button
                            type="link"
                            size="small"
                            onClick={() => {
                              const code = formRef.current?.getFieldValue?.('code');
                              if (code) {
                                formRef.current?.setFieldsValue?.({ qr_bind_code: String(code) });
                              }
                            }}
                          >
                            {t('app.kuaizhizao.equipment.fillQrBindFromCode')}
                          </Button>
                        ),
                      }}
                    />
                  </Col>
                </Row>
              ),
            },
            {
              key: 'attachments',
              label: t('app.kuaizhizao.equipment.tabAttachments'),
              children: (
                <Row gutter={16}>
                  <CustomFieldsFormSection
                    customFields={equipmentFormCustomFields}
                    customFieldValues={equipmentFormCustomFieldValues}
                    gridColumns={2}
                    embedInParentRow
                  />
                  <Col span={24}>
                    <ProFormUploadButton
                      name="photo"
                      label={t('app.kuaizhizao.equipment.fieldPhoto')}
                      max={1}
                      extra={t('app.kuaizhizao.equipment.fieldPhotoHint')}
                      fieldProps={{
                        listType: 'picture-card',
                        accept: '.jpg,.jpeg,.png,.gif,.webp',
                        beforeUpload: (file) => {
                          const isLt20M = (file.size ?? 0) / 1024 / 1024 < 20;
                          if (!isLt20M) {
                            messageApi.error(t('app.kuaizhizao.equipment.photoSizeLimit'));
                            return Upload.LIST_IGNORE;
                          }
                          return true;
                        },
                        customRequest: async (options) => {
                          try {
                            const res = await uploadMultipleFiles([options.file as File], {
                              category: 'equipment_photo',
                            });
                            options.onSuccess?.(res[0], options.file as any);
                          } catch (err) {
                            options.onError?.(err as Error);
                          }
                        },
                      }}
                    />
                  </Col>
                  <Col span={24}>
                    <DocumentAttachmentsField category="equipment_attachments" />
                  </Col>
                  <Col span={24}>
                    <ProFormTextArea
                      name="description"
                      label={t('common.remark')}
                      placeholder={t('app.kuaizhizao.equipment.phDescription')}
                      fieldProps={{ rows: 3 }}
                    />
                  </Col>
                  <Col span={24}>
                    <ProFormSwitch name="is_active" label={t('app.kuaizhizao.equipment.fieldIsActive')} />
                  </Col>
                </Row>
              ),
            },
          ]}
        />
  );

  const equipmentFormPageTitle = isCreatePage
    ? t('app.kuaizhizao.equipment.create')
    : t('app.kuaizhizao.equipment.edit');

  const equipmentFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveEquipmentFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {equipmentFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveEquipmentFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
      />
    </>
  );

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={equipmentFormPageHeader}>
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
              {equipmentFormTabs}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  const equipmentCardToolbar = useMemo(
    () =>
      equipmentPerms.canPrint ? (
        <Button key="equipment-card-qr" icon={<QrcodeOutlined />} onClick={handleBatchPrintEquipmentCards}>
          {t('app.kuaizhizao.equipment.printEquipmentCards')}
        </Button>
      ) : null,
    [t, selectedRowKeys, equipmentPerms.canPrint],
  );

  return (
    <>
      <ListPageTemplate>
        <UniTable<Equipment>
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('kuaizhizao.equipmentLedger')}
          headerTitle={t('app.kuaizhizao.equipment.title')}
          columnPersistenceId="apps.kuaizhizao.pages.equipment-management.equipment-plant-col-v1"
          actionRef={actionRef}
          formRef={searchFormRef}
          rowKey="uuid"
          columns={columns}
          showAdvancedSearch={true}
          betweenFuzzyAndAdvancedButtons={ledgerGroupSegment}
          pinnedTabsField={ledgerPinnedTabsField}
          pinnedTabsValueEnum={ledgerPinnedTabsValueEnum}
          skipFuzzyPinyinClientFilter
          request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
            try {
              const listParams = resolveLedgerListParams(searchFormValues, sort);
              const response = await equipmentApi.list({
                skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
                limit: params.pageSize,
                ...listParams,
                exclude_equipment_nature: MEASURING_INSTRUMENT_NATURE,
              });
              const { data, total } = normalizeEquipmentListResponse(response);
              const enriched = meta?.purpose === 'prefetch'
                ? data as Equipment[]
                : await enrichEquipmentRecordsWithCustomFields(data as Equipment[]);
              return {
                data: enriched,
                success: true,
                total,
              };
            } catch (error) {
              messageApi.error(t('app.kuaizhizao.equipment.getListFailed'));
              return {
                data: [],
                success: false,
                total: 0,
              };
            }
          }}
          enableRowSelection={true}
          onRowSelectionChange={setSelectedRowKeys}
          onRow={(record) => ({
            onClick: () => void handleDetail(record),
            style: { cursor: 'pointer' },
          })}
          showDeleteButton={true}
          deleteButtonText={t('common.delete')}
          deleteConfirmTitle={t('app.kuaizhizao.equipment.confirmBatchDeleteTitle')}
          deleteConfirmDescription={(count) => t('app.kuaizhizao.equipment.confirmBatchDeleteContent', { count: count })}
          
          onDelete={handleDelete}
          showCreateButton={true}
          createButtonText={createButtonLabel}
          onCreate={handleCreate}
          showImportButton
          onImport={async (data) => {
            if (!data || data.length < 2) {
              messageApi.warning(t('app.kuaizhizao.equipment.importEmpty'));
              return;
            }
            const headers = (data[0] || []).map((h: any) => String(h || '').trim());
            const headerIndexMap = resolveFactoryImportHeaderIndexMap(
              headers,
              equipmentImportTemplate.importHeaderMap,
            );
            if (headerIndexMap.name === undefined) {
              messageApi.error(t('app.kuaizhizao.equipment.importHeaderMissingName'));
              return;
            }

            const cellAt = (row: any[], field: string): string => {
              const idx = headerIndexMap[field];
              if (idx === undefined) return '';
              return String(row[idx] ?? '').trim();
            };
            const parseDate = (raw: string): string | undefined => parseSpreadsheetDateToApiString(raw);
            const parseActive = (raw: string): boolean | undefined => {
              if (!raw) return undefined;
              const v = raw.toLowerCase();
              if (['1', 'true', 'yes', 'y', '是', '启用', 'active'].includes(v)) return true;
              if (['0', 'false', 'no', 'n', '否', '停用', 'inactive'].includes(v)) return false;
              return undefined;
            };

            const [workshops, lines, stations, centers, userSearchRes] = await Promise.all([
              workshopApi.list({ limit: 1000, is_active: true }).then(factoryListItems),
              productionLineApi.list({ limit: 1000, is_active: true }).then(factoryListItems),
              workstationApi.list({ limit: 1000, is_active: true }).then(factoryListItems),
              workCenterApi.list({ limit: 1000, is_active: true }).then(factoryListItems),
              searchUserDisplay({ page: 1, page_size: 200, is_active: true }),
            ]);
            const importUserDirectory = userSearchRes.items ?? [];
            const resolveImportPersonRef = (ref: string): Pick<UserDisplayItem, 'id' | 'full_name' | 'username'> | undefined => {
              const trimmed = ref.trim();
              if (!trimmed) return undefined;
              const exact = importUserDirectory.find(
                (user) =>
                  user.full_name?.trim() === trimmed ||
                  user.username?.trim() === trimmed ||
                  user.label?.trim() === trimmed,
              );
              if (exact) return exact;
              return undefined;
            };
            const resolveImportPersonFields = (ref: string) => {
              const matched = resolveImportPersonRef(ref);
              if (!matched?.id) return {};
              return {
                id: matched.id,
                name: matched.full_name || matched.username || ref.trim(),
              };
            };
            const matchByCodeOrName = <T extends { id: number; code?: string; name?: string }>(
              list: T[],
              ref: string,
            ): T | undefined =>
              list.find(
                (item) =>
                  (item.code && String(item.code).trim() === ref) ||
                  (item.name && String(item.name).trim() === ref),
              );

            const items: any[] = [];
            const importRows = data.slice(2).filter((row: any[]) =>
              row?.some((c: any) => c != null && String(c).trim() !== ''),
            );
            for (const row of importRows) {
              const name = cellAt(row, 'name');
              if (!name) continue;

              const workshopRef = cellAt(row, 'workshop_name');
              const lineRef = cellAt(row, 'production_line_code');
              const stationRef = cellAt(row, 'workstation_code');
              const centerRef = cellAt(row, 'work_center_code');
              const workshop = workshopRef ? matchByCodeOrName(workshops, workshopRef) : undefined;
              const line = lineRef ? matchByCodeOrName(lines, lineRef) : undefined;
              const station = stationRef ? matchByCodeOrName(stations, stationRef) : undefined;
              const center = centerRef ? matchByCodeOrName(centers, centerRef) : undefined;

              const warrantyRaw = cellAt(row, 'warranty_period');
              const warrantyParsed = warrantyRaw ? Number(warrantyRaw) : NaN;
              const status = parseEquipmentDict('EQUIPMENT_STATUS', cellAt(row, 'status')) || '正常';
              const isActive = parseActive(cellAt(row, 'is_active'));
              const responsiblePerson = resolveImportPersonFields(cellAt(row, 'responsible_person_name'));
              const spotCheckPerson = resolveImportPersonFields(cellAt(row, 'spot_check_person_name'));

              items.push({
                code: cellAt(row, 'code') || undefined,
                name,
                type: parseEquipmentDict('EQUIPMENT_TYPE', cellAt(row, 'type')) || undefined,
                category: cellAt(row, 'category') || undefined,
                brand: cellAt(row, 'brand') || undefined,
                model: cellAt(row, 'model') || undefined,
                serial_number: cellAt(row, 'serial_number') || undefined,
                manufacturer: cellAt(row, 'manufacturer') || undefined,
                supplier: cellAt(row, 'supplier') || undefined,
                purchase_date: parseDate(cellAt(row, 'purchase_date')),
                installation_date: parseDate(cellAt(row, 'installation_date')),
                warranty_period: Number.isFinite(warrantyParsed) ? warrantyParsed : undefined,
                equipment_nature:
                  parseEquipmentDict('EQUIPMENT_NATURE', cellAt(row, 'equipment_nature'))
                  || DEFAULT_EQUIPMENT_LEDGER_NATURE,
                workshop_id: workshop?.id,
                workshop_name: workshop?.name ?? (workshopRef || undefined),
                production_line_id: line?.id,
                production_line_code: line?.code ?? (lineRef || undefined),
                production_line_name: line?.name,
                workstation_id: station?.id,
                workstation_code: station?.code ?? (stationRef || undefined),
                workstation_name: station?.name,
                work_center_id: center?.id,
                work_center_code: center?.code ?? (centerRef || undefined),
                work_center_name: center?.name,
                ...(responsiblePerson.id
                  ? {
                      responsible_person_id: responsiblePerson.id,
                      responsible_person_name: responsiblePerson.name,
                    }
                  : {}),
                ...(spotCheckPerson.id
                  ? {
                      spot_check_person_id: spotCheckPerson.id,
                      spot_check_person_name: spotCheckPerson.name,
                    }
                  : {}),
                status,
                description: cellAt(row, 'description') || undefined,
                ...(isActive === undefined ? {} : { is_active: isActive }),
              });
            }
            if (items.length === 0) {
              messageApi.warning(t('app.kuaizhizao.equipment.importNoRows'));
              return;
            }
            const codeToUuid = await buildLedgerCodeUuidMap((p) => equipmentApi.list(p));
            const result = await importInChunksViaPerItemCreate({
              items,
              createOne: async (item, _index) =>
                upsertLedgerImportItem(
                  item,
                  codeToUuid,
                  (payload) => equipmentApi.create(payload),
                  (uuid, payload) => equipmentApi.update(uuid, payload),
                ),
              title: t('app.kuaizhizao.equipment.importTitle'),
              chunkSize: 100,
              concurrency: 4,
            });
            if (result.successCount > 0) {
              messageApi.success(t('app.kuaizhizao.equipment.importSuccess', { count: result.successCount }));
    actionRef.current?.reload();
            }
            if (result.failureCount > 0) {
              messageApi.warning(t('app.kuaizhizao.equipment.importPartialFail', { count: result.failureCount }));
            }
          }}
          importHeaders={equipmentImportTemplate.importHeaders}
          importExampleRow={equipmentImportTemplate.importExampleRow}
          importColumnOptions={equipmentImportTemplate.importColumnOptions}
          importFieldMap={equipmentImportTemplate.importHeaderMap}
          showExportButton
          onExport={async (type, keys, pageData) => {
            try {
              let items: Equipment[] =
                type === 'currentPage' && pageData?.length
                  ? pageData
                  : await fetchAllListItems((p) =>
                      equipmentApi.list({
                        ...p,
                        exclude_equipment_nature: MEASURING_INSTRUMENT_NATURE,
                      }),
                    );
              if (type === 'selected' && keys?.length) {
                items = items.filter((d) => d.uuid && keys.includes(d.uuid));
              }
              if (items.length === 0) {
                messageApi.warning(t('common.noDataToExport'));
                return;
              }
              const exportColumns = [
                { key: 'code', title: t('app.kuaizhizao.equipment.import.code') },
                { key: 'name', title: t('app.kuaizhizao.equipment.import.name') },
                { key: 'type', title: t('app.kuaizhizao.equipment.import.type') },
                { key: 'category', title: t('app.kuaizhizao.equipment.import.category') },
                { key: 'equipment_nature', title: t('app.kuaizhizao.equipment.import.nature') },
                { key: 'brand', title: t('app.kuaizhizao.equipment.import.brand') },
                { key: 'model', title: t('app.kuaizhizao.equipment.import.model') },
                { key: 'serial_number', title: t('app.kuaizhizao.equipment.fieldSerialNumber') },
                { key: 'plant_name', title: t('app.kuaizhizao.equipment.colPlant') },
                { key: 'workshop_name', title: t('app.kuaizhizao.equipment.fieldWorkshop') },
                { key: 'production_line_name', title: t('app.kuaizhizao.equipment.fieldProductionLine') },
                { key: 'supplier', title: t('app.kuaizhizao.equipment.fieldSupplier') },
                { key: 'qr_bind_code', title: t('app.kuaizhizao.equipment.colQrBindCode') },
                { key: 'work_center_name', title: t('app.kuaizhizao.equipment.fieldWorkCenter') },
                { key: 'responsible_person_name', title: t('app.kuaizhizao.equipment.colResponsiblePerson') },
                { key: 'spot_check_person_name', title: t('app.kuaizhizao.equipment.colSpotCheckPerson') },
                { key: 'status', title: t('app.kuaizhizao.equipment.fieldStatus') },
                { key: 'purchase_date', title: t('app.kuaizhizao.equipment.fieldPurchaseDate') },
                { key: 'installation_date', title: t('app.kuaizhizao.equipment.fieldInstallationDate') },
              ];
              await downloadRecordsAsXlsx(
                items as Array<Record<string, unknown>>,
                `equipment-${todaySiteDateString()}.xlsx`,
                { columns: exportColumns, sheetName: t('app.kuaizhizao.equipment.title') },
              );
              messageApi.success(t('common.exportCountSuccess', { count: items.length }));
            } catch (error: any) {
              messageApi.error(error?.message || t('common.exportFailed'));
            }
          }}
          toolbar={{ actions: [equipmentCardToolbar] }}
        />
      </ListPageTemplate>

      {PrintModal}
    </>
  );
};

export default EquipmentPage;

