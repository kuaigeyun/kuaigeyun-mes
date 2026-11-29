/**
 * 代工来料管理页面
 *
 * 支持普通登记与扫码登记，确认后写入客供库存。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProFormText,
  ProFormDigit,
  ProFormTextArea,
  ProFormSelect,
  ProFormDatePicker,
  ProForm,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { App, Button, Space, Popconfirm, Row, Col, Spin, Typography, Segmented, Input, InputNumber, Form as AntForm, Table, Descriptions, Tag } from 'antd';
import { ArrowLeftOutlined, EyeOutlined, CheckCircleOutlined, CloseCircleOutlined, ScanOutlined, RollbackOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { UniTable, type UniTableRequestMeta } from '../../../../../components/uni-table';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
  DetailDrawerTemplate,
  useDetailDrawerDescriptionItems,
  detailDrawerBasicColumn,
  MODAL_CONFIG,
  DRAWER_CONFIG,
  WAREHOUSE_DETAIL_TABLE_STYLES,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  CUSTOMER_MATERIAL_REGISTRATION_LIST_PATH,
  customerMaterialRegistrationCreatePath,
} from './customerMaterialRegistrationPaths';
import { customerMaterialRegistrationApi } from '../../../services/customer-material-registration';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { rowActionKind, rowActionLabelKeep } from '../../../../../components/uni-action';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { UniLifecycle, UniLifecycleStepper } from '../../../../../components/uni-lifecycle';
import { getCustomerMaterialRegistrationLifecycle } from '../../../utils/customerMaterialRegistrationLifecycle';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import {
  buildDocumentDetailSpecModelFormColumns,
  withMaterialLineFillMapping,
} from '../../sales-management/shared/materialLineFormDetail';
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';
import type { Material } from '../../../../master-data/types/material';
import { MaterialUnitSelect } from '../../../../../components/material-unit-select';
import { UniTableDetail } from '../../../../../components/uni-table-detail';
import { CustomerSelectDropdown } from '../../../../master-data/components/CustomerSelectDropdown';
import { UniWarehouseSelect } from '../../../../../components/uni-warehouse-select';
import dayjs from 'dayjs';
import { coerceFormDate, formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { formatDateTime, formatQuantity, todaySiteDateString } from '../../../../../utils/format';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import {
  enrichStandaloneDocsWithDetail,
  exportWarehouseDocLinesXlsx,
  filterWarehouseFlatRowsByExportKeys,
  flattenStandaloneWarehouseDocsForExport,
  resolveWarehouseListExportHeaders,
} from '../shared/warehouseDocListExport';
import { alignDescriptionColumns, alignProColumns } from '../../sales-management/shared/documentFieldAlignment';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../../sales-management/shared/documentLineMaterialsPreview';
import { WAREHOUSE_DOC_LIST_FIELD_RANK } from '../shared/warehouseDocListFieldRank';
import {
  KUAIZHIZAO_CUSTOMER_MATERIAL_REGISTRATION_FIELD_RESOURCE,
  renderWarehousePartyNameDisplay,
} from '../shared/warehouseAmountDisplay';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  WAREHOUSE_DOC_PINNED_STATUS_FIELD,
  buildCustomerMaterialRegistrationStatusValueEnum,
  normalizeWarehouseListResponse,
  resolveCustomerMaterialRegistrationListParams,
} from '../../../utils/warehouseListCore';
import { materialApi, materialBatchApi, materialSerialApi, MATERIAL_SERIAL_GENERATE_MAX_COUNT } from '../../../../master-data/services/material';
import { SerialNumbersImportTrigger } from '../../../../../components/serial-numbers-import';
import {
  filterWarehouseTrackingColumns,
  isMaterialBatchEntryEnabled,
  isMaterialSerialEntryEnabled,
  useWarehouseTrackingFlags,
} from '../shared/warehouseTrackingFlags';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';

const CUSTOMER_MATERIAL_REGISTRATION_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_customer_material_registrations';

interface RegistrationItem {
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string;
  material_unit?: string;
  quantity?: number;
  barcode?: string;
  batch_number?: string;
  serial_numbers?: string[];
  material_uuid?: string;
  batch_managed?: boolean;
  serial_managed?: boolean;
  default_batch_rule_id?: number;
  default_serial_rule_id?: number;
}

const defaultRegistrationItem: RegistrationItem = {
  quantity: 1,
  material_uuid: undefined,
  batch_managed: false,
  serial_managed: false,
  default_batch_rule_id: undefined,
  default_serial_rule_id: undefined,
  batch_number: undefined,
  serial_numbers: undefined,
};

interface CustomerMaterialRegistration {
  id?: number;
  uuid?: string;
  registration_code?: string;
  customer_id?: number;
  customer_name?: string;
  barcode?: string;
  barcode_type?: string;
  mapped_material_id?: number;
  mapped_material_code?: string;
  mapped_material_name?: string;
  quantity?: number;
  total_quantity?: number;
  registration_date?: string;
  registered_by_name?: string;
  warehouse_id?: number;
  warehouse_name?: string;
  sales_order_id?: number;
  sales_order_code?: string;
  work_order_id?: number;
  work_order_code?: string;
  status?: string;
  processed_at?: string;
  processed_by_name?: string;
  remarks?: string;
  items?: RegistrationItem[];
  created_at?: string;
  updated_at?: string;
  capabilities?: {
    confirm?: { allowed?: boolean; reason?: string };
    withdraw?: { allowed?: boolean; reason?: string };
    cancel?: { allowed?: boolean; reason?: string };
    delete?: { allowed?: boolean; reason?: string };
  };
}

const CustomerMaterialRegistrationPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const isCreatePage = location.pathname.endsWith('/customer-material-registration/new');
  const isFormPage = isCreatePage;
  const leaveCustomerMaterialRegistrationFormPage = useLeaveFormTab(
    CUSTOMER_MATERIAL_REGISTRATION_LIST_PATH,
  );
  const formPageInitRef = useRef<string | null>(null);
  const trackingFlags = useWarehouseTrackingFlags();
  const quantityDecimals = useNumericPrecisionPlaces('quantity');
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const [entryMode, setEntryMode] = useState<'scan' | 'document'>('document');
  const formRef = useRef<ProFormInstance | undefined>(undefined);
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [currentRegistration, setCurrentRegistration] = useState<CustomerMaterialRegistration | null>(null);
  const [scanning, setScanning] = useState(false);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [startProductionLoading, setStartProductionLoading] = useState(false);
  const [materialPickerOpen, setMaterialPickerOpen] = useState(false);
  const [generatingBatchIdx, setGeneratingBatchIdx] = useState<number | null>(null);
  const [generatingSerialIdx, setGeneratingSerialIdx] = useState<number | null>(null);
  const [scanBatchManaged, setScanBatchManaged] = useState(false);
  const [scanSerialManaged, setScanSerialManaged] = useState(false);
  const [scanMaterialUuid, setScanMaterialUuid] = useState<string | undefined>();
  const [scanDefaultBatchRuleId, setScanDefaultBatchRuleId] = useState<number | undefined>();
  const [scanDefaultSerialRuleId, setScanDefaultSerialRuleId] = useState<number | undefined>();
  const [generatingScanBatch, setGeneratingScanBatch] = useState(false);
  const [generatingScanSerial, setGeneratingScanSerial] = useState(false);
  const resourcePerms = useResourcePermissions('kuaizhizao:warehouse-management-customer-material-registration');
  const canStartProduction =
    !resourcePerms.enabled || (resourcePerms.canAction?.('execute') ?? false);

  const {
    customFields: customerMaterialFormCustomFields,
    customFieldValues: customerMaterialFormCustomFieldValues,
    extractFormValues: extractCustomerMaterialFormValues,
    saveCustomFieldValues: saveCustomerMaterialCustomFieldValues,
    resetFieldValues: resetCustomerMaterialFormFieldValues,
  } = useCustomFields({
    tableName: CUSTOMER_MATERIAL_REGISTRATION_CUSTOM_FIELD_TABLE,
    loadWhenOpen: true,
    open: isFormPage,
  });

  const {
    customFields: customerMaterialListCustomFields,
    generateCustomFieldColumns: generateCustomerMaterialCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichCustomerMaterialRecordsWithCustomFields,
    customFieldValues: customerMaterialDetailCustomFieldValues,
    loadFieldValuesForDetail: loadCustomerMaterialFieldValuesForDetail,
    resetDetailFieldValues: resetCustomerMaterialDetailFieldValues,
  } = useCustomFieldsForList<CustomerMaterialRegistration>({
    tableName: CUSTOMER_MATERIAL_REGISTRATION_CUSTOM_FIELD_TABLE,
  });

  const customerMaterialCustomFieldColumns = generateCustomerMaterialCustomFieldColumns();

  const appendItemsFromMaterials = useCallback(
    async (selected: Material[]) => {
      const isEmptyItemRow = (row: RegistrationItem | undefined) => {
        if (row == null) return true;
        if (row.material_id != null && row.material_id !== '') return false;
        const code = row.material_code;
        return code == null || String(code).trim() === '';
      };
      const rowFromMaterial = async (m: Material): Promise<RegistrationItem> => {
        const row: RegistrationItem = {
          ...defaultRegistrationItem,
          material_id: m.id,
          material_code: m.mainCode ?? m.code ?? '',
          material_name: m.name ?? '',
          material_spec: m.specification ?? '',
          material_unit: m.baseUnit ?? '',
          material_uuid: m.uuid,
          batch_managed: isMaterialBatchEntryEnabled(trackingFlags, m.batchManaged ?? false),
          serial_managed: isMaterialSerialEntryEnabled(trackingFlags, m.serialManaged ?? false),
          default_batch_rule_id: m.defaultBatchRuleId,
          default_serial_rule_id: m.defaultSerialRuleId,
        };
        if (m.uuid) {
          try {
            const full = await materialApi.get(m.uuid);
            return {
              ...row,
              batch_managed: isMaterialBatchEntryEnabled(trackingFlags, full.batchManaged ?? false),
              serial_managed: isMaterialSerialEntryEnabled(trackingFlags, full.serialManaged ?? false),
              default_batch_rule_id: full.defaultBatchRuleId,
              default_serial_rule_id: full.defaultSerialRuleId,
            };
          } catch {
            return row;
          }
        }
        return row;
      };
      const queue = await Promise.all(selected.map(rowFromMaterial));
      const items = [...(formRef.current?.getFieldValue('items') ?? [])].map((row: RegistrationItem) => ({
        ...row,
      }));
      for (let i = 0; i < items.length && queue.length > 0; i++) {
        if (isEmptyItemRow(items[i])) {
          items[i] = queue.shift()!;
        }
      }
      while (queue.length > 0) {
        items.push(queue.shift()!);
      }
      formRef.current?.setFieldsValue({ items });
      setMaterialPickerOpen(false);
      messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.itemsAdded', { count: selected.length }));
    },
    [messageApi, t],
  );

  const onMaterialSelectForBatchSerial = async (
    idx: number,
    _val: number | undefined,
    material: Material | undefined,
  ) => {
    if (!material) return;
    const uuid = material.uuid;
    let batchManaged = material.batchManaged ?? false;
    let serialManaged = material.serialManaged ?? false;
    let defaultBatchRuleId = material.defaultBatchRuleId;
    let defaultSerialRuleId = material.defaultSerialRuleId;
    if (uuid) {
      try {
        const full = await materialApi.get(uuid);
        batchManaged = full.batchManaged ?? false;
        serialManaged = full.serialManaged ?? false;
        defaultBatchRuleId = full.defaultBatchRuleId;
        defaultSerialRuleId = full.defaultSerialRuleId;
      } catch {
        // 使用列表返回字段
      }
    }
    formRef.current?.setFieldValue(['items', idx, 'material_uuid'], uuid);
    formRef.current?.setFieldValue(['items', idx, 'batch_managed'], isMaterialBatchEntryEnabled(trackingFlags, batchManaged));
    formRef.current?.setFieldValue(['items', idx, 'serial_managed'], isMaterialSerialEntryEnabled(trackingFlags, serialManaged));
    formRef.current?.setFieldValue(['items', idx, 'default_batch_rule_id'], defaultBatchRuleId);
    formRef.current?.setFieldValue(['items', idx, 'default_serial_rule_id'], defaultSerialRuleId);
  };

  const onScanMaterialSelect = async (_val: number | undefined, material: Material | undefined) => {
    if (!material) {
      setScanMaterialUuid(undefined);
      setScanBatchManaged(false);
      setScanSerialManaged(false);
      return;
    }
    const uuid = material.uuid;
    let batchManaged = material.batchManaged ?? false;
    let serialManaged = material.serialManaged ?? false;
    let defaultBatchRuleId = material.defaultBatchRuleId;
    let defaultSerialRuleId = material.defaultSerialRuleId;
    if (uuid) {
      try {
        const full = await materialApi.get(uuid);
        batchManaged = full.batchManaged ?? false;
        serialManaged = full.serialManaged ?? false;
        defaultBatchRuleId = full.defaultBatchRuleId;
        defaultSerialRuleId = full.defaultSerialRuleId;
      } catch {
        // 使用列表返回字段
      }
    }
    setScanMaterialUuid(uuid);
    setScanBatchManaged(isMaterialBatchEntryEnabled(trackingFlags, batchManaged));
    setScanSerialManaged(isMaterialSerialEntryEnabled(trackingFlags, serialManaged));
    setScanDefaultBatchRuleId(defaultBatchRuleId);
    setScanDefaultSerialRuleId(defaultSerialRuleId);
  };

  const handleGenerateBatch = async (idx: number) => {
    const items = formRef.current?.getFieldValue('items') ?? [];
    const row = items[idx];
    if (!row?.material_uuid) {
      messageApi.warning(t('app.kuaizhizao.customerMaterialRegistration.selectMaterialFirst'));
      return;
    }
    setGeneratingBatchIdx(idx);
    try {
      const res = await materialBatchApi.generate(row.material_uuid, {
        ruleId: row.default_batch_rule_id,
      });
      formRef.current?.setFieldValue(['items', idx, 'batch_number'], res.batch_no);
      messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.batchGenerated'));
    } catch (e: unknown) {
      messageApi.error((e as Error)?.message || t('app.kuaizhizao.customerMaterialRegistration.batchGenerateFailed'));
    } finally {
      setGeneratingBatchIdx(null);
    }
  };

  const handleGenerateSerials = async (idx: number): Promise<string[]> => {
    const items = formRef.current?.getFieldValue('items') ?? [];
    const row = items[idx];
    if (!row?.material_uuid) {
      messageApi.warning(t('app.kuaizhizao.customerMaterialRegistration.selectMaterialFirst'));
      return [];
    }
    const count = Math.max(1, Math.floor(Number(row.quantity) || 1));
    if (count > MATERIAL_SERIAL_GENERATE_MAX_COUNT) {
      messageApi.warning(
        t('app.kuaizhizao.customerMaterialRegistration.serialMax100', {
          max: MATERIAL_SERIAL_GENERATE_MAX_COUNT,
        }),
      );
      return [];
    }
    setGeneratingSerialIdx(idx);
    try {
      const res = await materialSerialApi.generate(row.material_uuid, count, {
        ruleId: row.default_serial_rule_id,
      });
      const serialNos = res.serial_nos ?? [];
      formRef.current?.setFieldValue(['items', idx, 'serial_numbers'], serialNos);
      messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.serialGenerated', { count: res.count }));
      return serialNos;
    } catch (e: unknown) {
      messageApi.error((e as Error)?.message || t('app.kuaizhizao.customerMaterialRegistration.serialGenerateFailed'));
      return [];
    } finally {
      setGeneratingSerialIdx(null);
    }
  };

  const handleGenerateScanBatch = async () => {
    if (!scanMaterialUuid) {
      messageApi.warning(t('app.kuaizhizao.customerMaterialRegistration.selectMaterialFirst'));
      return;
    }
    setGeneratingScanBatch(true);
    try {
      const res = await materialBatchApi.generate(scanMaterialUuid, { ruleId: scanDefaultBatchRuleId });
      formRef.current?.setFieldValue('batch_number', res.batch_no);
      messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.batchGenerated'));
    } catch (e: unknown) {
      messageApi.error((e as Error)?.message || t('app.kuaizhizao.customerMaterialRegistration.batchGenerateFailed'));
    } finally {
      setGeneratingScanBatch(false);
    }
  };

  const handleGenerateScanSerials = async (): Promise<string[]> => {
    if (!scanMaterialUuid) {
      messageApi.warning(t('app.kuaizhizao.customerMaterialRegistration.selectMaterialFirst'));
      return [];
    }
    const count = Math.max(1, Math.floor(Number(formRef.current?.getFieldValue('quantity') || 1)));
    if (count > MATERIAL_SERIAL_GENERATE_MAX_COUNT) {
      messageApi.warning(
        t('app.kuaizhizao.customerMaterialRegistration.serialMax100', {
          max: MATERIAL_SERIAL_GENERATE_MAX_COUNT,
        }),
      );
      return [];
    }
    setGeneratingScanSerial(true);
    try {
      const res = await materialSerialApi.generate(scanMaterialUuid, count, {
        ruleId: scanDefaultSerialRuleId,
      });
      const serialNos = res.serial_nos ?? [];
      formRef.current?.setFieldValue('serial_numbers', serialNos);
      messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.serialGenerated', { count: res.count }));
      return serialNos;
    } catch (e: unknown) {
      messageApi.error((e as Error)?.message || t('app.kuaizhizao.customerMaterialRegistration.serialGenerateFailed'));
      return [];
    } finally {
      setGeneratingScanSerial(false);
    }
  };

  const buildCreatePayload = (values: any) => {
    if (!values.customer_id) {
      messageApi.error(t('app.kuaizhizao.customerMaterialRegistration.selectCustomer'));
      throw new Error('no customer');
    }
    const payload: any = {
      customer_id: Number(values.customer_id),
      customer_name: values.customer_name || '',
      registration_date: coerceFormDate(values.registration_date)?.format('YYYY-MM-DD HH:mm:ss'),
      warehouse_id: values.warehouse_id,
      warehouse_name: values.warehouse_name,
      remarks: values.remarks,
      attachments: normalizeDocumentAttachments(values.attachments),
    };

    if (entryMode === 'document') {
      const validItems = (values.items || []).filter(
        (it: RegistrationItem) => it.material_id && (it.quantity || 0) > 0
      );
      if (!validItems.length) {
        messageApi.error(t('app.kuaizhizao.customerMaterialRegistration.minOneValidItem'));
        throw new Error('no items');
      }
      for (const it of validItems) {
        const material = it.material_code || it.material_name || '-';
        if (it.batch_managed && !String(it.batch_number ?? '').trim()) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.confirm.batchRequired', {
              material,
              batches: '—',
            }),
          );
          throw new Error('batch required');
        }
        if (it.serial_managed) {
          const qty = Math.floor(Number(it.quantity) || 0);
          const serials = (Array.isArray(it.serial_numbers) ? it.serial_numbers : [])
            .map((s) => String(s ?? '').trim())
            .filter(Boolean);
          if (serials.length !== qty) {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.entry.serialCountMismatch', {
                material,
                required: qty,
                actual: serials.length,
              }),
            );
            throw new Error('serial mismatch');
          }
        }
      }
      payload.items = validItems.map((it: RegistrationItem) => ({
        material_id: it.material_id,
        material_code: it.material_code || '',
        material_name: it.material_name || '',
        material_spec: it.material_spec,
        material_unit: it.material_unit,
        quantity: it.quantity,
        barcode: it.barcode,
        batch_number: it.batch_number || undefined,
        serial_numbers: it.serial_numbers || undefined,
      }));
    } else {
      if (!values.material_id) {
        messageApi.error(t('app.kuaizhizao.customerMaterialRegistration.selectMaterialOrCreate'));
        throw new Error('no material');
      }
      const material = values.material_code || values.material_name || '-';
      if (scanBatchManaged && !String(values.batch_number ?? '').trim()) {
        messageApi.error(
          t('app.kuaizhizao.warehouseOutbound.confirm.batchRequired', { material, batches: '—' }),
        );
        throw new Error('batch required');
      }
      if (scanSerialManaged) {
        const qty = Math.floor(Number(values.quantity) || 0);
        const serials = (Array.isArray(values.serial_numbers) ? values.serial_numbers : [])
          .map((s: unknown) => String(s ?? '').trim())
          .filter(Boolean);
        if (serials.length !== qty) {
          messageApi.error(
            t('app.kuaizhizao.warehouseOutbound.entry.serialCountMismatch', {
              material,
              required: qty,
              actual: serials.length,
            }),
          );
          throw new Error('serial mismatch');
        }
      }
      payload.barcode = values.barcode;
      payload.barcode_type = values.barcode_type || '1d';
      payload.quantity = values.quantity;
      payload.batch_number = values.batch_number;
      payload.serial_numbers = values.serial_numbers || undefined;
      payload.material_id = values.material_id;
      payload.material_code = values.material_code;
      payload.material_name = values.material_name;
    }
    return payload;
  };

  const resetCustomerMaterialRegistrationFormState = () => {
    resetCustomerMaterialFormFieldValues();
    formRef.current?.resetFields();
    setEntryMode('document');
    setScanMaterialUuid(undefined);
    setScanBatchManaged(false);
    setScanSerialManaged(false);
  };

  const hydrateCustomerMaterialRegistrationCreateForm = () => {
    resetCustomerMaterialFormFieldValues();
    setEntryMode('document');
    setScanMaterialUuid(undefined);
    setScanBatchManaged(false);
    setScanSerialManaged(false);
    formRef.current?.resetFields();
    formRef.current?.setFieldsValue({
      registration_date: dayjs(),
      barcode_type: '1d',
      items: [{ ...defaultRegistrationItem }],
    });
  };

  const handleCreate = () => {
    navigate(customerMaterialRegistrationCreatePath());
  };

  useEffect(() => {
    if (!isCreatePage) {
      formPageInitRef.current = null;
      return;
    }
    const initKey = 'create';
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    hydrateCustomerMaterialRegistrationCreateForm();
  }, [isCreatePage]);
  useNewShortcut(() => {
    void handleCreate();
  });
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.customerMaterialRegistration.createButton')),
    [t],
  );

  const handleScanBarcode = async (barcode: string) => {
    try {
      setScanning(true);
      const result = await customerMaterialRegistrationApi.parseBarcode({
        barcode,
        barcode_type: formRef.current?.getFieldValue('barcode_type') || '1d',
        customer_id: formRef.current?.getFieldValue('customer_id'),
      });
      if (result.mapped_material_id) {
        formRef.current?.setFieldsValue({
          material_id: result.mapped_material_id,
          material_code: result.mapped_material_code,
          material_name: result.mapped_material_name,
        });
        messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.barcodeMatched'));
      } else {
        messageApi.warning(t('app.kuaizhizao.customerMaterialRegistration.barcodeNotMatched'));
      }
    } catch (error: any) {
      messageApi.warning(error.message || t('app.kuaizhizao.customerMaterialRegistration.barcodeParseFailed'));
    } finally {
      setScanning(false);
    }
  };

  const handleCreateSubmit = async (values: any) => {
    try {
      setSubmitLoading(true);
      const { standardValues, customData } = extractCustomerMaterialFormValues(values);
      const payload = buildCreatePayload(standardValues);
      const created = await customerMaterialRegistrationApi.create(payload);
      if (!created?.id) {
        throw new Error(t('app.kuaizhizao.customerMaterialRegistration.createFailed'));
      }
      await saveCustomerMaterialCustomFieldValues(created.id, customData);
      messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.draftSaved'));
      resetCustomerMaterialRegistrationFormState();
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      if (isFormPage) leaveCustomerMaterialRegistrationFormPage();
    } catch (error: any) {
      if (
        error?.message !== 'no items' &&
        error?.message !== 'no material' &&
        error?.message !== 'no customer' &&
        error?.message !== 'batch required' &&
        error?.message !== 'serial mismatch'
      ) {
        messageApi.error(error.message || t('app.kuaizhizao.customerMaterialRegistration.inboundFailed'));
      }
      throw error;
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleStartProduction = async () => {
    try {
      setStartProductionLoading(true);
      const values = await formRef.current?.validateFields();
      const { standardValues, customData } = extractCustomerMaterialFormValues(values);
      const payload = buildCreatePayload(standardValues);
      const result = await customerMaterialRegistrationApi.createAndStartProduction(payload);
      const createdId = Number(result.registration?.id ?? 0);
      if (createdId > 0) {
        await saveCustomerMaterialCustomFieldValues(createdId, customData);
      }
      const woLabel = result.work_order_group_code
        ? t('app.kuaizhizao.customerMaterialRegistration.workOrderGroup', { code: result.work_order_group_code })
        : (result.work_order_codes || []).join('、') || t('app.kuaizhizao.warehouseCommon.notApplicable');
      const batchLabel = (result.batching_order_codes || []).join('、');
      messageApi.success(
        t('app.kuaizhizao.customerMaterialRegistration.startProductionSuccess', {
          registration: result.registration?.registration_code || '',
          workOrder: woLabel,
          batching: batchLabel
            ? t('app.kuaizhizao.customerMaterialRegistration.batchingOrders', { codes: batchLabel })
            : '',
        }),
      );
      if (result.warnings?.length) {
        messageApi.warning(result.warnings.join('；'));
      }
      resetCustomerMaterialRegistrationFormState();
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      if (isFormPage) leaveCustomerMaterialRegistrationFormPage();
    } catch (error: any) {
      if (error?.message !== 'no items' && error?.message !== 'no material' && error?.message !== 'no customer') {
        messageApi.error(error.message || t('app.kuaizhizao.customerMaterialRegistration.startProductionFailed'));
      }
    } finally {
      setStartProductionLoading(false);
    }
  };

  const handleDetail = async (record: CustomerMaterialRegistration) => {
    if (!record.id) return;
    setDetailDrawerVisible(true);
    setDetailLoading(true);
    setCurrentRegistration(null);
    resetCustomerMaterialDetailFieldValues();
    try {
      const detail = await customerMaterialRegistrationApi.get(record.id.toString());
      setCurrentRegistration(detail);
      await loadCustomerMaterialFieldValuesForDetail(record.id);
    } catch (error: unknown) {
      messageApi.error((error as Error)?.message || t('common.loadFailed'));
      setDetailDrawerVisible(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleProcess = async (record: CustomerMaterialRegistration) => {
    try {
      await customerMaterialRegistrationApi.process(record.id!.toString());
      messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.processSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('app.kuaizhizao.customerMaterialRegistration.processFailed'));
    }
  };

  const handleWithdraw = async (record: CustomerMaterialRegistration) => {
    await customerMaterialRegistrationApi.withdraw(record.id!.toString());
    messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.withdrawSuccess'));
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
  };

  const handleCancel = async (record: CustomerMaterialRegistration) => {
    await customerMaterialRegistrationApi.cancel(record.id!.toString());
    messageApi.success(t('app.kuaizhizao.customerMaterialRegistration.cancelSuccess'));
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
  };

  const listRowsRef = useRef<Map<string, CustomerMaterialRegistration>>(new Map());
  const isCustomerMaterialDeletable = (record: CustomerMaterialRegistration) =>
    !!record.id && record.capabilities?.delete?.allowed === true;

  const handleBatchDelete = async (keys: React.Key[]) => {
    const ids = keys
      .map((k) => listRowsRef.current.get(String(k)))
      .filter((r): r is CustomerMaterialRegistration => !!r && isCustomerMaterialDeletable(r))
      .map((r) => r.id!);
    if (ids.length === 0) {
      messageApi.warning(t('app.kuaizhizao.warehouseCommon.batchDeleteNoneDeletable'));
      return;
    }
    try {
      await customerMaterialRegistrationApi.batchDelete(ids);
      messageApi.success(t('app.kuaizhizao.warehouseCommon.deleteSuccess', { count: ids.length }));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaizhizao.warehouseCommon.batchDeleteFailed'));
    }
  };

  const registrationStatusValueEnum = useMemo(() => buildCustomerMaterialRegistrationStatusValueEnum(t), [t]);

  const columns: ProColumns<CustomerMaterialRegistration>[] = useMemo(() => alignProColumns<CustomerMaterialRegistration>([
    {
      title: t('common.updatedAt'),
      dataIndex: 'updated_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
      search: { order: 10 } as ProColumns['search'],
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      valueType: 'select',
      valueEnum: registrationStatusValueEnum,
      hideInTable: true,
      search: { order: 20 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colRegistrationDate'),
      dataIndex: 'registration_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
      search: { order: 30 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colCode'),
      dataIndex: 'registration_code',
      width: 160,
      minWidth: 160,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      fixed: 'left',
      sorter: true,
      search: { order: 40 } as ProColumns['search'],
      render: (_, r) => (
        <Typography.Text copyable={{ text: String(r.registration_code ?? '') }} ellipsis>
          {r.registration_code ?? '-'}
        </Typography.Text>
      ),
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colCustomer'),
      dataIndex: 'customer_name',
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) =>
        renderWarehousePartyNameDisplay(
          r.customer_name,
          KUAIZHIZAO_CUSTOMER_MATERIAL_REGISTRATION_FIELD_RESOURCE,
          'customer_name',
        ),
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colWorkOrder'),
      dataIndex: 'work_order_code',
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) =>
        r.work_order_code != null && r.work_order_code !== '' ? String(r.work_order_code) : '-',
    },
    {
      title: t('app.kuaizhizao.common.colLineMaterials'),
      ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
      render: (_, r) => renderDocumentLineMaterialsPreview(r.items, t),
    },
    {
      title: t('common.quantity'),
      dataIndex: 'total_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_, r) =>
        formatQuantity(r.total_quantity ?? r.quantity),
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colWarehouse'),
      dataIndex: 'warehouse_name',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) =>
        r.warehouse_name != null && r.warehouse_name !== '' ? String(r.warehouse_name) : '-',
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colRegistrationDate'),
      dataIndex: 'registration_date',
      width: 132,
      minWidth: 132,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      render: (_, r) => (r.registration_date ? formatDateTime(r.registration_date) : '-'),
    },
    ...buildDocumentAuditColumns<CustomerMaterialRegistration>(t),
    ...customerMaterialCustomFieldColumns,
    {
      title: t('app.kuaizhizao.warehouseCommon.colLifecycle'),
      dataIndex: 'lifecycle_stage',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const lifecycle = getCustomerMaterialRegistrationLifecycle(record as Record<string, unknown>, t);
        return (
          <UniLifecycle
            percent={lifecycle.percent}
            stageName={lifecycle.stageName}
            status={lifecycle.status}
            subStages={lifecycle.subStages}
            showLabel
            size="small"
            showCircleTooltip={false}
          />
        );
      },
    },
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => (
        <Space>
          <Button {...rowActionKind('read')} onClick={() => handleDetail(record)} />
          {record.capabilities?.confirm?.allowed && (resourcePerms.canAction?.('execute') ?? false) && (
            <Popconfirm title={t('app.kuaizhizao.customerMaterialRegistration.confirmProcess')} onConfirm={() => handleProcess(record)}>
              <Button {...rowActionKind('execute')} {...rowActionLabelKeep()}>
                {t('app.kuaizhizao.customerMaterialRegistration.confirmInbound')}
              </Button>
            </Popconfirm>
          )}
          {record.capabilities?.cancel?.allowed && (resourcePerms.canAction?.('reject') ?? false) && (
            <Popconfirm title={t('app.kuaizhizao.customerMaterialRegistration.confirmCancel')} onConfirm={() => handleCancel(record)}>
              <Button {...rowActionKind('reject')} {...rowActionLabelKeep()}>
                {t('common.cancel')}
              </Button>
            </Popconfirm>
          )}
          {record.capabilities?.withdraw?.allowed && (resourcePerms.canAction?.('revoke') ?? false) && (
            <Popconfirm title={t('app.kuaizhizao.customerMaterialRegistration.confirmWithdraw')} onConfirm={() => handleWithdraw(record)}>
              <Button {...rowActionKind('revoke')} {...rowActionLabelKeep()}>
                {t('app.kuaizhizao.customerMaterialRegistration.withdraw')}
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ], WAREHOUSE_DOC_LIST_FIELD_RANK), [t, resourcePerms, registrationStatusValueEnum, customerMaterialCustomFieldColumns]);

  const detailBasicColumns = useMemo(() => alignDescriptionColumns([
    { title: t('app.kuaizhizao.warehouseCommon.colCode'), dataIndex: 'registration_code' },
    {
      title: t('app.kuaizhizao.warehouseCommon.colCustomer'),
      dataIndex: 'customer_name',
      render: (_: unknown, record: CustomerMaterialRegistration) =>
        renderWarehousePartyNameDisplay(
          record.customer_name,
          KUAIZHIZAO_CUSTOMER_MATERIAL_REGISTRATION_FIELD_RESOURCE,
          'customer_name',
        ),
    },
    { title: t('app.kuaizhizao.warehouseCommon.colWorkOrder'), dataIndex: 'work_order_code', key: 'linked_work_order_code' },
    { title: t('app.kuaizhizao.warehouseCommon.colSalesOrder'), dataIndex: 'sales_order_code' },
    { title: t('app.kuaizhizao.warehouseCommon.colWarehouse'), dataIndex: 'warehouse_name' },
    {
      title: t('app.kuaizhizao.warehouseCommon.colRegistrationDate'),
      dataIndex: 'registration_date',
      valueType: 'dateTime',
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colTotalQuantity'),
      dataIndex: 'total_quantity',
      render: (_, record) => formatQuantity(record.total_quantity ?? record.quantity),
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      render: (_, record) => {
        const status = String(record.status ?? '');
        const label =
          status === 'pending'
            ? t('app.kuaizhizao.warehouseCommon.statusPendingInbound')
            : status === 'processed'
              ? t('app.kuaizhizao.warehouseCommon.statusInbound')
              : status === 'cancelled'
                ? t('app.kuaizhizao.warehouseCommon.statusCancelled')
                : status || '-';
        const color =
          status === 'processed' ? 'success' : status === 'cancelled' ? 'default' : 'warning';
        return <Tag color={color}>{label}</Tag>;
      },
    },
    { title: t('app.kuaizhizao.warehouseCommon.colConfirmedBy'), dataIndex: 'processed_by_name' },
    {
      title: t('app.kuaizhizao.warehouseCommon.colExecutedAt'),
      dataIndex: 'processed_at',
      valueType: 'dateTime',
    },
    { title: t('common.remark'), dataIndex: 'remarks', span: 3 },
  ]), [t]);

  const detailItemColumns = useMemo(() => [
    { title: t('app.kuaizhizao.warehouseCommon.colMaterialCode'), dataIndex: 'material_code', width: 120, ellipsis: true },
    { title: t('app.kuaizhizao.warehouseCommon.colMaterialName'), dataIndex: 'material_name', width: 150, ellipsis: true },
    { title: t('app.kuaizhizao.warehouseCommon.colSpec'), dataIndex: 'material_spec', width: 100, ellipsis: true },
    { title: t('common.unit'), dataIndex: 'material_unit', width: 70 },
    { title: t('common.quantity'), dataIndex: 'quantity', width: 90, align: 'right' as const , render: formatQuantity },
    { title: t('app.kuaizhizao.warehouseCommon.colBatchNo'), dataIndex: 'batch_number', width: 120, ellipsis: true },
    {
      title: t('app.kuaizhizao.warehouseCommon.colSerialNo'),
      dataIndex: 'serial_numbers',
      width: 140,
      ellipsis: true,
      render: (val: unknown) => {
        const list = Array.isArray(val) ? val : [];
        return list.length > 0 ? list.join('、') : t('app.kuaizhizao.warehouseCommon.notApplicable');
      },
    },
  ], [t]);

  const detailCollaboration = useMemo(() => {
    if (!currentRegistration) return undefined;
    const lifecycle = getCustomerMaterialRegistrationLifecycle(currentRegistration as Record<string, unknown>, t);
    const mainStages = lifecycle.mainStages ?? [];
    if (!mainStages.length) return undefined;
    return (
      <UniLifecycleStepper
        steps={mainStages}
        status={lifecycle.status}
        showLabels
        nextStepSuggestions={lifecycle.nextStepSuggestions}
      />
    );
  }, [currentRegistration, t]);

  const formItemColumns = useMemo(
    () =>
      filterWarehouseTrackingColumns(
        [
    {
      title: t('app.kuaizhizao.warehouseCommon.colMaterial'),
      dataIndex: 'material_id',
      width: 220,
      render: (_: unknown, __: unknown, index: number) => (
        <AntForm.Item
          noStyle
          shouldUpdate={(prev, curr) => prev?.items?.[index] !== curr?.items?.[index]}
        >
          {({ getFieldValue }) => {
            const row = getFieldValue('items')?.[index];
            const mid = row?.material_id ? Number(row.material_id) : null;
            const fallback =
              mid && (row?.material_code || row?.material_name)
                ? {
                    value: mid,
                    label: `${row.material_code || ''} - ${row.material_name || ''}`.trim() || String(mid),
                  }
                : undefined;
            return (
              <div className="uni-detail-material-cell">
                <UniMaterialSelect
                  name={[index, 'material_id']}
                  label=""
                  placeholder={t('app.kuaizhizao.customerMaterialRegistration.selectIncomingMaterial')}
                  required
                  size="small"
                  listFieldKey={index}
                  listFieldName="items"
                  fillMapping={withMaterialLineFillMapping({ material_unit: 'baseUnit' })}
                  fallbackOption={fallback}
                  formItemProps={{ style: { margin: 0 } }}
                  showQuickCreate
                  showAdvancedSearch
                  onChange={(v, m) => void onMaterialSelectForBatchSerial(index, v, m as Material | undefined)}
                />
                <AntForm.Item name={[index, 'material_code']} hidden />
                <AntForm.Item name={[index, 'material_name']} hidden />
              </div>
            );
          }}
        </AntForm.Item>
      ),
    },
    ...buildDocumentDetailSpecModelFormColumns(t, {
      includeTotalStock: false,
      inputSize: 'small',
    }),
    {
      title: t('common.unit'),
      dataIndex: 'material_unit',
      width: 90,
      render: (_: unknown, __: unknown, index: number) => (
        <AntForm.Item
          noStyle
          shouldUpdate={(prev, curr) =>
            prev?.items?.[index]?.material_id !== curr?.items?.[index]?.material_id
          }
        >
          {({ getFieldValue }) => {
            const materialId = getFieldValue(['items', index, 'material_id']);
            return (
              <AntForm.Item name={[index, 'material_unit']} style={{ margin: 0 }}>
                <MaterialUnitSelect materialId={materialId} size="small" noStyle />
              </AntForm.Item>
            );
          }}
        </AntForm.Item>
      ),
    },
    {
      title: t('common.quantity'),
      dataIndex: 'quantity',
      width: 100,
      align: 'right' as const,
      render: (_: unknown, __: unknown, index: number) => (
        <AntForm.Item
          name={[index, 'quantity']}
          rules={[{ required: true, message: t('app.kuaizhizao.warehouseCommon.required') }]}
          style={{ margin: 0 }}
        >
          <InputNumber min={0} precision={quantityDecimals} style={{ width: '100%' }} size="small" />
        </AntForm.Item>
      ),
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colBatchNo'),
      dataIndex: 'batch_number',
      width: 130,
      render: (_: unknown, __: unknown, index: number) => (
        <AntForm.Item
          noStyle
          shouldUpdate={(prev, curr) => prev?.items?.[index] !== curr?.items?.[index]}
        >
          {({ getFieldValue }) => {
            const row = getFieldValue('items')?.[index];
            if (!row?.batch_managed) return t('app.kuaizhizao.warehouseCommon.notApplicable');
            return (
              <Space size={2}>
                <AntForm.Item name={[index, 'batch_number']} style={{ margin: 0 }}>
                  <Input placeholder={t('app.kuaizhizao.warehouseCommon.optional')} size="small" style={{ width: 96 }} />
                </AntForm.Item>
                <Button
                  type="link"
                  size="small"
                  icon={<ThunderboltOutlined />}
                  loading={generatingBatchIdx === index}
                  onClick={() => void handleGenerateBatch(index)}
                  style={{ padding: 0 }}
                />
              </Space>
            );
          }}
        </AntForm.Item>
      ),
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colSerialNo'),
      dataIndex: 'serial_numbers',
      width: 150,
      render: (_: unknown, __: unknown, index: number) => (
        <AntForm.Item
          noStyle
          shouldUpdate={(prev, curr) => prev?.items?.[index] !== curr?.items?.[index]}
        >
          {({ getFieldValue }) => {
            const row = getFieldValue('items')?.[index];
            if (!row?.serial_managed) return t('app.kuaizhizao.warehouseCommon.notApplicable');
            const qty = Number(row?.quantity ?? 0);
            const sn = getFieldValue(['items', index, 'serial_numbers']);
            return (
              <SerialNumbersImportTrigger
                serials={Array.isArray(sn) ? sn : []}
                expectedCount={qty > 0 ? qty : undefined}
                materialLabel={row?.material_code || row?.material_name}
                generateLoading={generatingSerialIdx === index}
                onSerialsChange={(next) =>
                  formRef.current?.setFieldValue(['items', index, 'serial_numbers'], next)
                }
                onGenerate={() => handleGenerateSerials(index)}
              />
            );
          }}
        </AntForm.Item>
      ),
    },
        ],
        trackingFlags,
      ),
    [t, trackingFlags, generatingBatchIdx, generatingSerialIdx],
  );

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    detailBasicColumns,
    currentRegistration,
    'customer_material_registration',
  );


  const customerMaterialRegistrationFormPageHeader = (
    <>
      <Space align="center">
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={() => {
            resetCustomerMaterialRegistrationFormState();
            leaveCustomerMaterialRegistrationFormPage();
          }}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {t('app.kuaizhizao.menu.warehouse-management.customer-material-registration.new')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={() => {
          resetCustomerMaterialRegistrationFormState();
          leaveCustomerMaterialRegistrationFormPage();
        }}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void (canStartProduction ? handleStartProduction() : formRef.current?.submit?.())}
        isCreatePage
        showSaveDraft={canStartProduction}
        saveDraftLabel={t('app.kuaizhizao.customerMaterialRegistration.submitDraft')}
        saveDraftLoading={submitLoading}
        primaryLoading={canStartProduction ? startProductionLoading : submitLoading}
        primaryCreateLabel={
          canStartProduction
            ? t('app.kuaizhizao.customerMaterialRegistration.startProduction')
            : t('app.kuaizhizao.customerMaterialRegistration.submitDraft')
        }
      />
    </>
  );

  useSubmitShortcut(() => void formRef.current?.submit?.(), isFormPage);

  if (isFormPage) {
    return (
      <>
        <DocumentFormPageLayout header={customerMaterialRegistrationFormPageHeader}>
          <Spin spinning={submitLoading || startProductionLoading}>
            <div className="form-modal-content-inner" style={{ maxWidth: MODAL_CONFIG.EXTRA_LARGE_WIDTH }}>
              <ProForm
                formRef={formRef}
                layout="vertical"
                grid={false}
                submitter={false}
                onFinish={async (values) => {
                  await handleCreateSubmit(values);
                }}
                onFinishFailed={({ errorFields }) => {
                  const first = errorFields?.[0];
                  const errText = first?.errors?.filter(Boolean)[0];
                  messageApi.error(
                    errText || t('components.layoutTemplates.formModal.checkFormHint'),
                  );
                }}
                scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
              >
        <Segmented
          options={[
            { label: t('app.kuaizhizao.customerMaterialRegistration.entryDocument'), value: 'document' },
            { label: t('app.kuaizhizao.customerMaterialRegistration.entryScan'), value: 'scan' },
          ]}
          value={entryMode}
          onChange={(v) => {
            const mode = v as 'scan' | 'document';
            setEntryMode(mode);
            if (mode === 'document' && !(formRef.current?.getFieldValue('items') || []).length) {
              formRef.current?.setFieldsValue({ items: [{ ...defaultRegistrationItem }] });
            }
          }}
          style={{ marginBottom: 16 }}
        />
        <Row gutter={16}>
            <Col span={12}>
            <ProForm.Item
              name="customer_id"
              label={t('app.kuaizhizao.warehouseCommon.colCustomer')}
              rules={[{ required: true, message: t('app.kuaizhizao.customerMaterialRegistration.selectCustomer') }]}
            >
              <CustomerSelectDropdown
                hostResource="kuaizhizao:warehouse-management-customer-material-registration"
                placeholder={t('app.kuaizhizao.customerMaterialRegistration.selectCustomer')}
                style={{ width: '100%' }}
                onCustomerPick={(c) => {
                  formRef.current?.setFieldsValue({
                    customer_name: c?.name ?? (c as { customer_name?: string })?.customer_name,
                  });
                }}
              />
            </ProForm.Item>
            <AntForm.Item name="customer_name" hidden />
          </Col>
          <Col span={12}>
            <UniWarehouseSelect
              name="warehouse_id"
              label={t('app.kuaizhizao.customerMaterialRegistration.inboundWarehouse')}
              placeholder={t('app.kuaizhizao.customerMaterialRegistration.selectInboundWarehouse')}
              required
              onChange={(_val, wh) => formRef.current?.setFieldsValue({ warehouse_name: wh?.name ?? '' })}
            />
            <AntForm.Item name="warehouse_name" hidden />
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <ProFormDatePicker
              name="registration_date"
              label={t('app.kuaizhizao.warehouseCommon.colRegistrationDate')}
              rules={[{ required: true }]}
              fieldProps={{ showTime: true, style: { width: '100%' } }}
            />
          </Col>
        </Row>

        {entryMode === 'scan' ? (
          <>
            <Row gutter={16}>
              <Col span={12}>
                <ProFormText
                  name="barcode"
                  label={t('app.kuaizhizao.customerMaterialRegistration.customerBarcode')}
                  rules={[{ required: true }]}
                  fieldProps={{
                    onBlur: (e: any) => e.target.value && handleScanBarcode(e.target.value),
                    suffix: scanning ? <ScanOutlined spin /> : null,
                  }}
                />
              </Col>
              <Col span={12}>
                <ProFormSelect
                  name="barcode_type"
                  label={t('app.kuaizhizao.barcodeMapping.colBarcodeType')}
                  options={[
                    { label: t('app.kuaizhizao.warehouseCommon.barcodeType1d'), value: '1d' },
                    { label: t('app.kuaizhizao.warehouseCommon.barcodeType2d'), value: '2d' },
                  ]}
                />
              </Col>
            </Row>
            <UniMaterialSelect
              name="material_id"
              label={t('app.kuaizhizao.customerMaterialRegistration.incomingMaterial')}
              placeholder={t('app.kuaizhizao.customerMaterialRegistration.selectIncomingMaterial')}
              required
              showQuickCreate
              showAdvancedSearch
              fillMapping={{
                material_code: 'mainCode',
                material_name: 'name',
              }}
              onChange={(v, m) => void onScanMaterialSelect(v, m as Material | undefined)}
            />
            <AntForm.Item name="material_code" hidden />
            <AntForm.Item name="material_name" hidden />
            <Row gutter={16}>
              <Col span={12}>
                <ProFormDigit name="quantity" label={t('app.kuaizhizao.customerMaterialRegistration.incomingQty')} rules={[{ required: true }]} min={0} fieldProps={{ precision: 2 }} />
              </Col>
              <Col span={12}>
                {trackingFlags.batchManagement ? (
                  scanBatchManaged ? (
                  <ProForm.Item label={t('app.kuaizhizao.warehouseCommon.colBatchNo')}>
                    <Space size={4}>
                      <ProFormText name="batch_number" noStyle fieldProps={{ placeholder: t('app.kuaizhizao.warehouseCommon.optional') }} />
                      <Button
                        type="link"
                        icon={<ThunderboltOutlined />}
                        loading={generatingScanBatch}
                        onClick={() => void handleGenerateScanBatch()}
                      />
                    </Space>
                  </ProForm.Item>
                ) : (
                  <ProFormText name="batch_number" label={t('app.kuaizhizao.warehouseCommon.colBatchNo')} fieldProps={{ placeholder: t('app.kuaizhizao.warehouseCommon.notApplicable') }} disabled />
                )
                ) : null}
              </Col>
            </Row>
            {trackingFlags.serialManagement && scanSerialManaged ? (
              <ProForm.Item label={t('app.kuaizhizao.warehouseCommon.colSerialNo')} shouldUpdate>
                {({ getFieldValue }) => {
                  const qty = Number(getFieldValue('quantity') ?? 0);
                  const sn = getFieldValue('serial_numbers');
                  return (
                    <SerialNumbersImportTrigger
                      serials={Array.isArray(sn) ? sn : []}
                      expectedCount={qty > 0 ? qty : undefined}
                      materialLabel={getFieldValue('material_code') || getFieldValue('material_name')}
                      generateLoading={generatingScanSerial}
                      onSerialsChange={(next) => formRef.current?.setFieldValue('serial_numbers', next)}
                      onGenerate={() => handleGenerateScanSerials()}
                    />
                  );
                }}
              </ProForm.Item>
            ) : null}
            <AntForm.Item name="serial_numbers" hidden />
          </>
        ) : (
          <UniTableDetail
            name="items"
            title={t('app.kuaizhizao.customerMaterialRegistration.itemsTitle')}
            required
            requiredMessage={t('app.kuaizhizao.customerMaterialRegistration.minOneItem')}
            initialValue={{ ...defaultRegistrationItem }}
            containerStyle={{ width: '100%' }}
            onBatchSelect={() => setMaterialPickerOpen(true)}
            columns={formItemColumns}
          />
        )}
        <CustomFieldsFormSection
          customFields={customerMaterialFormCustomFields}
          customFieldValues={customerMaterialFormCustomFieldValues}
          gridColumns={2}
        />
        <DocumentAttachmentsField category="customer_material_registration_attachments" />
        <ProFormTextArea name="remarks" label={t('common.remark')} fieldProps={{ rows: 2 }} />
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
        <UniMaterialBatchPicker
          open={materialPickerOpen}
          onCancel={() => setMaterialPickerOpen(false)}
          onConfirm={appendItemsFromMaterials}
          hostResource="kuaizhizao:warehouse-management-customer-material-registration"
        />
      </>
    );
  }

  return (
    <ListPageTemplate>
      <UniTable
        headerTitle={t('app.kuaizhizao.customerMaterialRegistration.headerTitle')}
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        columnPersistenceId="apps.kuaizhizao.pages.warehouse-management.customer-material-registration-width-v4"
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('kuaizhizao.customerMaterialRegistration')}
        showAdvancedSearch
        pinnedTabsField={WAREHOUSE_DOC_PINNED_STATUS_FIELD}
        skipFuzzyPinyinClientFilter
        showCreateButton
        createButtonText={createButtonLabel}
        onCreate={handleCreate}
        onTableDataChange={(rows) => {
          const next = new Map<string, CustomerMaterialRegistration>();
          for (const row of rows) {
            if (row.id != null) next.set(String(row.id), row);
          }
          listRowsRef.current = next;
        }}
        enableRowSelection={resourcePerms.canDelete}
        showDeleteButton={resourcePerms.canDelete}
        deleteButtonText={t('common.delete')}
        rowSelectionGetCheckboxProps={(record) => ({
          disabled: !isCustomerMaterialDeletable(record),
        })}
        onDelete={handleBatchDelete}
        deleteConfirmTitle={(count) =>
          t('app.kuaizhizao.warehouseCommon.batchDeleteConfirm', {
            count,
            noun: t('app.kuaizhizao.customerMaterialRegistration.headerTitle'),
          })
        }
        showExportButton
        onExport={async (type, keys, pageData) => {
          try {
            const loadAll = async () => {
              const listParams = resolveCustomerMaterialRegistrationListParams({}, undefined);
              const rows = await fetchAllListItems((p) =>
                customerMaterialRegistrationApi.list({ ...listParams, ...p }),
              );
              return enrichCustomerMaterialRecordsWithCustomFields(rows);
            };
            const headers = await resolveWarehouseListExportHeaders(
              type,
              keys,
              pageData as CustomerMaterialRegistration[] | undefined,
              listRowsRef.current,
              loadAll,
            );
            if (headers.length === 0) {
              messageApi.warning(t('common.exportNoData'));
              return;
            }
            const enriched = await enrichStandaloneDocsWithDetail(headers, (id) =>
              customerMaterialRegistrationApi.get(String(id)),
            );
            let flatRows = flattenStandaloneWarehouseDocsForExport(enriched, {
              docCodeField: 'registration_code',
              docTypeLabel: t('app.kuaizhizao.warehouseInbound.receiptType.customer_material'),
              partnerField: 'customer_name',
              dateFields: ['registration_date', 'processed_at'],
              operatorFields: ['registered_by_name', 'processed_by_name'],
            });
            if (type === 'selected' && keys?.length) {
              flatRows = filterWarehouseFlatRowsByExportKeys(flatRows, keys);
            }
            await exportWarehouseDocLinesXlsx(
              flatRows,
              `customer-material-lines-${todaySiteDateString()}.xlsx`,
              {
                t,
                sheetName: t('app.kuaizhizao.customerMaterialRegistration.headerTitle'),
                includeDocTypeColumn: false,
                direction: 'standalone',
              },
            );
            messageApi.success(t('common.exportSuccess', { count: flatRows.length }));
          } catch (error: unknown) {
            messageApi.error((error as { message?: string })?.message || t('common.exportFailed'));
          }
        }}
        request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
          const pageSize = params.pageSize || 20;
          const skip = ((params.current ?? 1) - 1) * pageSize;
          const listParams = resolveCustomerMaterialRegistrationListParams(searchFormValues, sort);
          const result = await customerMaterialRegistrationApi.list({
            skip,
            limit: pageSize,
            ...listParams,
          });
          const { data: raw, total } = normalizeWarehouseListResponse(result);
          const data = meta?.purpose === 'prefetch'
            ? raw
            : await enrichCustomerMaterialRecordsWithCustomFields(raw);
          return { data, success: true, total };
        }}
      />



      <UniMaterialBatchPicker
        open={materialPickerOpen}
        onCancel={() => setMaterialPickerOpen(false)}
        onConfirm={appendItemsFromMaterials}
        hostResource="kuaizhizao:warehouse-management-customer-material-registration"
      />

      <DetailDrawerTemplate
        title={`${t('app.kuaizhizao.customerMaterialRegistration.detailTitle')}${currentRegistration?.registration_code ? ` - ${currentRegistration.registration_code}` : ''}`}
        open={detailDrawerVisible}
        loading={detailLoading}
        onClose={() => {
          setDetailDrawerVisible(false);
          setCurrentRegistration(null);
          resetCustomerMaterialDetailFieldValues();
        }}
        size={DRAWER_CONFIG.HALF_WIDTH}
        basic={
          currentRegistration ? (
            <Descriptions
              column={detailDrawerBasicColumn(false)}
              size="small"
              items={timeconfigBasicItems}
            />
          ) : undefined
        }
        collaboration={detailCollaboration}
        supplementary={
          currentRegistration &&
          hasCustomFieldsDetailContent(customerMaterialListCustomFields, customerMaterialDetailCustomFieldValues) ? (
            <CustomFieldsDetailSection
              customFields={customerMaterialListCustomFields}
              customFieldValues={customerMaterialDetailCustomFieldValues}
            />
          ) : undefined
        }
        linesTitle={t('app.kuaizhizao.customerMaterialRegistration.itemsTitle')}
        lines={
          currentRegistration?.items && currentRegistration.items.length > 0 ? (
            <>
              <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
              <Table
                className="warehouse-detail-table"
                size="small"
                rowKey={(r) => String(r.id ?? `${r.material_id}-${r.material_code}`)}
                pagination={false}
                dataSource={currentRegistration.items}
                columns={detailItemColumns}
              />
            </>
          ) : undefined
        }
      />
    </ListPageTemplate>
  );
};

export default CustomerMaterialRegistrationPage;
