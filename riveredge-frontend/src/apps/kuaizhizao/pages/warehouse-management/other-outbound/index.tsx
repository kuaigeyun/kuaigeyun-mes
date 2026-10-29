/**
 * 其他出库单管理页面
 *
 * 提供其他出库单的创建、查看、确认和管理功能（盘亏/样品/报废/其他）
 *
 * @author RiverEdge Team
 * @date 2026-02-19
 */

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useToolbarSyncPushFlags } from '../../../../../hooks/useToolbarSyncPushFlags';
import { SyncPushHubButton } from '../../../../../components/sync-push-hub';
import OtherOutboundDocumentPushPanel from './OtherOutboundDocumentPushPanel';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';
import { useNavigate } from 'react-router-dom';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProFormItem,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Tag, Space, Modal, Table, Form as AntForm, Input, Row, Col, Select, Typography, Descriptions } from 'antd';
import { UniInputNumber } from '../../../../../components/uni-input-number/UniInputNumber';
import { PlusOutlined, EyeOutlined, CheckCircleOutlined, DeleteOutlined, ShoppingOutlined } from '@ant-design/icons';
import OutboundConfirmPreviewModal from '../outbound/OutboundConfirmPreviewModal';
import type { OutboundHubOrder } from '../outbound/outboundHubTypes';
import {
  isMaterialBatchEntryEnabled,
  useWarehouseTrackingFlags,
} from '../shared/warehouseTrackingFlags';
import { materialApi } from '../../../../master-data/services/material';
import {
  loadBatchOptionsByMaterialId,
  type InventoryPickOption,
} from '../outbound/outboundConfirmInventoryOptions';
import { getPopupContainerInModal } from '../../../../../utils/modalEventIsolation';
import { UniTable, type UniTableRequestMeta} from '../../../../../components/uni-table';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';
import { fetchBatchMaterialInventory } from '../../../../../components/uni-material-batch-picker/utils';
import { MaterialUnitSelect } from '../../../../../components/material-unit-select';
import { DocumentLineUnitSelect } from '../../../../../components/quantity-with-unit';
import { DocumentLineDualQuantityFormCell } from '../../../../../components/quantity-with-unit/documentLineDualQuantityColumn';
import { pickDocumentLineDualQuantityFields } from '../../../../../utils/materialDualQuantity';
import { resolveMaterialScenarioUnit } from '../../../../../utils/materialScenarioUnit';
import type { Material } from '../../../../master-data/types/material';
import { UniWarehouseSelect } from '../../../../../components/uni-warehouse-select';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { UniTableDetailHeader } from '../../../../../components/uni-table-detail/UniTableDetail';
import CodeField from '../../../../../components/code-field';
import { MaterialUnitLabel } from '../../../../../components/material-unit-label';
import { getDataDictionaryList, getDictionaryItemList } from '../../../../../services/dataDictionary';
import {   useDetailDrawerDescriptionItems, detailDrawerBasicColumn, DetailDrawerTemplate, DRAWER_CONFIG, FormModalTemplate, ListPageTemplate, MODAL_CONFIG, WAREHOUSE_DETAIL_TABLE_STYLES } from '../../../../../components/layout-templates';
import { warehouseApi } from '../../../services/production';
import { getOtherOutboundLifecycle } from '../../../utils/otherOutboundLifecycle';
import { UniLifecycle, UniLifecycleStepper } from '../../../../../components/uni-lifecycle';
import dayjs from 'dayjs';
import { warehouseApi as masterDataWarehouseApi } from '../../../../master-data/services/warehouse';
import { useTranslation } from 'react-i18next';
import { useNumericPrecision } from '../../../../../hooks/useNumericPrecision';
import { useWarehouseLocationOptions } from '../../../hooks/useWarehouseLocationOptions';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { rowActionKind, rowActionLabelKeep } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { renderWarehouseReasonTypeMarkerTag } from '../shared/warehouseMarkerTags';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { formatDateTime, formatQuantity } from '../../../../../utils/format';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { alignDescriptionColumns, alignProColumns } from '../../sales-management/shared/documentFieldAlignment';
import { WAREHOUSE_DOC_LIST_FIELD_RANK } from '../shared/warehouseDocListFieldRank';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../../sales-management/shared/documentLineMaterialsPreview';
import {
  WAREHOUSE_DOC_PINNED_STATUS_FIELD,
  buildOtherOutboundStatusValueEnum,
  normalizeWarehouseListResponse,
  resolveWarehouseDocListParams,
} from '../../../utils/warehouseListCore';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { loadAvailableQtyByMaterialId } from '../outbound/outboundConfirmInventoryOptions';
import {
  mapOtherOutboundReasonTypeOptions,
  translateOtherOutboundReasonTypeLabel,
} from './otherOutboundReasonTypeLabels';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import { searchUserDisplay } from '../../../../../services/user';
import type { User } from '../../../../../services/user';
import { displayItemsToUsers, normalizeUserDisplayName } from '../../../../../utils/userDisplay';
import {
  getDepartmentTree,
  type DepartmentTreeItem,
} from '../../../../../services/department';
import { CustomerSelectDropdown } from '../../../../master-data/components/CustomerSelectDropdown';
import type { Customer } from '../../../../master-data/types/supply-chain';

/** 明细物料 ID 指纹：仅物料变化时触发库存重拉，忽略数量改动 */
function otherOutboundMaterialIdsKey(items: unknown): string {
  if (!Array.isArray(items)) return '';
  const ids = [
    ...new Set(
      items
        .map((it) => Number((it as { material_id?: unknown })?.material_id))
        .filter((id) => Number.isFinite(id) && id > 0),
    ),
  ].sort((a, b) => a - b);
  return ids.join(',');
}

const REASON_TYPES_FALLBACK = [
  { value: '盘亏', label: '盘亏' },
  { value: '样品', label: '样品' },
  { value: '报废', label: '报废' },
  { value: '其他', label: '其他' },
];

interface OtherOutbound {
  id?: number;
  tenant_id?: number;
  outbound_code?: string;
  reason_type?: string;
  reason_desc?: string;
  warehouse_id?: number;
  warehouse_name?: string;
  status?: string;
  deliverer_id?: number;
  deliverer_name?: string;
  delivery_time?: string;
  total_quantity?: number;
  total_items?: number;
  total_amount?: number;
  /** 列表「明细」列预览（仅 material_name） */
  items?: { material_name?: string }[];
  notes?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

interface OtherOutboundDetail extends OtherOutbound {
  items?: OtherOutboundItem[];
}

interface OtherOutboundItem {
  id?: number;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string;
  material_unit?: string;
  location_code?: string;
  outbound_quantity?: number;
  unit_price?: number;
  total_amount?: number;
  batch_number?: string;
  notes?: string;
}

const OTHER_OUTBOUND_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_other_outbounds';

function flattenDepartmentTree(items: DepartmentTreeItem[]): DepartmentTreeItem[] {
  const out: DepartmentTreeItem[] = [];
  const walk = (nodes: DepartmentTreeItem[]) => {
    for (const node of nodes) {
      out.push(node);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(items);
  return out;
}

function OtherOutboundUserPickField({
  name,
  nameField,
  label,
  placeholder,
  required,
  userList,
  loading,
}: {
  name: string;
  nameField: string;
  label: string;
  placeholder: string;
  required?: boolean;
  userList: User[];
  loading: boolean;
}) {
  const form = AntForm.useFormInstance();
  const pickedId = AntForm.useWatch(name, form);
  const pickedName = AntForm.useWatch(nameField, form);
  const options = useMemo(() => {
    const base = userList.map((u) => ({
      value: Number(u.id),
      label: normalizeUserDisplayName(u.full_name || u.username),
    }));
    const bid =
      pickedId != null && pickedId !== '' && Number.isFinite(Number(pickedId))
        ? Number(pickedId)
        : NaN;
    if (Number.isFinite(bid) && !base.some((o) => o.value === bid)) {
      const labelText = normalizeUserDisplayName(pickedName) || String(bid);
      return [{ value: bid, label: labelText }, ...base];
    }
    return base;
  }, [pickedId, pickedName, userList]);

  return (
    <>
      <ProFormItem
        name={name}
        label={label}
        rules={required ? [{ required: true, message: placeholder }] : undefined}
        normalize={(v) =>
          v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined
        }
      >
        <UniDropdown
          placeholder={placeholder}
          showSearch
          allowClear={!required}
          loading={loading}
          style={{ width: '100%' }}
          options={options}
          onChange={(_val, opt: { label?: React.ReactNode } | undefined) => {
            form.setFieldsValue({
              [nameField]: typeof opt?.label === 'string' ? opt.label : undefined,
            });
          }}
        />
      </ProFormItem>
      <AntForm.Item name={nameField} hidden>
        <Input />
      </AntForm.Item>
    </>
  );
}

const OtherOutboundPage: React.FC = () => {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { quantity: quantityDecimals, price: priceDecimals } = useNumericPrecision();
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const navigate = useNavigate();
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);

  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const outboundPerms = useResourcePermissions('kuaizhizao:other-outbound');
  const toolbarSyncPush = useToolbarSyncPushFlags('kuaizhizao:other-outbound');
  const canConfirmOutbound = outboundPerms.canAction?.('execute') ?? false;
  const canRevokeOutbound = outboundPerms.canAction?.('revoke') ?? false;
  const canDeleteOutbound = outboundPerms.canDelete ?? false;
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [outboundDetail, setOutboundDetail] = useState<OtherOutboundDetail | null>(null);

  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [materialPickerOpen, setMaterialPickerOpen] = useState(false);
  const formRef = useRef<any>(null);

  const {
    customFields: otherOutboundFormCustomFields,
    customFieldValues: otherOutboundFormCustomFieldValues,
    extractFormValues: extractOtherOutboundFormValues,
    saveCustomFieldValues: saveOtherOutboundCustomFieldValues,
    resetFieldValues: resetOtherOutboundFormFieldValues,
  } = useCustomFields({
    tableName: OTHER_OUTBOUND_CUSTOM_FIELD_TABLE,
    loadWhenOpen: true,
    open: createModalVisible,
  });

  const {
    customFields: otherOutboundListCustomFields,
    generateCustomFieldColumns: generateOtherOutboundCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichOtherOutboundRecordsWithCustomFields,
    customFieldValues: otherOutboundDetailCustomFieldValues,
    loadFieldValuesForDetail: loadOtherOutboundFieldValuesForDetail,
    resetDetailFieldValues: resetOtherOutboundDetailFieldValues,
  } = useCustomFieldsForList<OtherOutbound>({ tableName: OTHER_OUTBOUND_CUSTOM_FIELD_TABLE });
  const [warehouseList, setWarehouseList] = useState<any[]>([]);
  const {
    selectedWarehouseId,
    locationOptions,
    updateSelectedWarehouseId,
    resetSelectedWarehouseId,
  } = useWarehouseLocationOptions();
  const [reasonTypeOptions, setReasonTypeOptions] = useState<Array<{ label: string; value: string }>>([]);
  /** 表头仓库下明细物料可出库库存（自购在库，与确认出库扣减口径一致） */
  const [stockByMaterialId, setStockByMaterialId] = useState<Record<number, number>>({});
  const [stockLoading, setStockLoading] = useState(false);
  const [lineMaterialKey, setLineMaterialKey] = useState('');
  const trackingFlags = useWarehouseTrackingFlags();
  const [batchOptionsByKey, setBatchOptionsByKey] = useState<Record<string, InventoryPickOption[]>>({});
  const [batchOptionsLoadingKey, setBatchOptionsLoadingKey] = useState<string | null>(null);
  const [confirmPreviewOpen, setConfirmPreviewOpen] = useState(false);
  const [confirmPreviewRecord, setConfirmPreviewRecord] = useState<OutboundHubOrder | null>(null);
  const [departmentOptions, setDepartmentOptions] = useState<Array<{ value: number; label: string; code?: string }>>(
    [],
  );
  const [departmentsLoading, setDepartmentsLoading] = useState(false);
  const [pickerUsers, setPickerUsers] = useState<User[]>([]);
  const [pickerUsersLoading, setPickerUsersLoading] = useState(false);

  useEffect(() => {
    if (!createModalVisible) return;
    let cancelled = false;
    (async () => {
      setDepartmentsLoading(true);
      setPickerUsersLoading(true);
      try {
        const [deptRes, userRes] = await Promise.all([
          getDepartmentTree({ is_active: true }),
          searchUserDisplay({ page_size: 100, is_active: true }),
        ]);
        if (!cancelled) {
          setDepartmentOptions(
            flattenDepartmentTree(deptRes.items || []).map((d) => ({
              value: d.id,
              label: d.code ? `${d.code} - ${d.name}` : d.name,
              code: d.code,
            })),
          );
          setPickerUsers(displayItemsToUsers(userRes.items || []));
        }
      } catch {
        if (!cancelled) {
          setDepartmentOptions([]);
          setPickerUsers([]);
        }
      } finally {
        if (!cancelled) {
          setDepartmentsLoading(false);
          setPickerUsersLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [createModalVisible]);

  useEffect(() => {
    if (!createModalVisible || !currentUser) return;
    const id =
      currentUser.id != null && Number(currentUser.id) > 0 ? Number(currentUser.id) : undefined;
    const name = String(currentUser.full_name || currentUser.username || '').trim();
    formRef.current?.setFieldsValue({
      picker_id: id,
      picker_name: name,
    });
  }, [createModalVisible, currentUser]);

  const defaultOutboundItem = {
    material_id: undefined,
    material_uuid: undefined as string | undefined,
    material_code: '',
    material_name: '',
    material_unit: '',
    location_code: undefined,
    batch_number: undefined as string | undefined,
    batch_managed: false,
    batch_rule_id: undefined as string | undefined,
    default_batch_rule_id: undefined as string | undefined,
    outbound_quantity: 1,
    unit_price: 0,
  };
  const [reasonTypeLoading, setReasonTypeLoading] = useState(false);

  const syncLineMaterialKeyFromForm = useCallback(() => {
    setLineMaterialKey(otherOutboundMaterialIdsKey(formRef.current?.getFieldValue('items')));
  }, []);

  const applyMaterialBatchFlags = useCallback(
    async (idx: number, material: Material | undefined) => {
      if (!material) return;
      const uuid = material.uuid;
      let batchManaged = material.batchManaged ?? false;
      let defaultBatchRuleId = material.defaultBatchRuleId;
      if (uuid) {
        try {
          const full = await materialApi.get(uuid);
          batchManaged = full.batchManaged ?? false;
          defaultBatchRuleId = full.defaultBatchRuleId;
        } catch {
          // 使用列表返回的字段
        }
      }
      formRef.current?.setFieldValue(['items', idx, 'material_uuid'], uuid);
      formRef.current?.setFieldValue(
        ['items', idx, 'batch_managed'],
        isMaterialBatchEntryEnabled(trackingFlags, batchManaged),
      );
      formRef.current?.setFieldValue(['items', idx, 'default_batch_rule_id'], defaultBatchRuleId);
    },
    [trackingFlags],
  );

  const openConfirmPreview = useCallback((record: OtherOutbound) => {
    if (record.id == null) return;
    setConfirmPreviewRecord({
      id: record.id,
      outbound_type: 'other_outbound',
      warehouse_id: record.warehouse_id,
      outbound_code: record.outbound_code,
    });
    setConfirmPreviewOpen(true);
  }, []);

  const closeConfirmPreview = useCallback(() => {
    setConfirmPreviewOpen(false);
    setConfirmPreviewRecord(null);
  }, []);

  const handleConfirmPreviewSuccess = useCallback(() => {
    closeConfirmPreview();
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
  }, [closeConfirmPreview, invalidateMenuBadgeCounts]);

  const batchOptionLabel = useCallback(
    (batch: string, qty: number, warehouseName?: string) =>
      warehouseName
        ? t('app.kuaizhizao.warehouseOutbound.confirm.batchAvailableWithWh', {
            batch,
            qty,
            warehouse: warehouseName,
          })
        : t('app.kuaizhizao.warehouseOutbound.confirm.batchAvailable', { batch, qty }),
    [t],
  );

  const ensureBatchOptions = useCallback(
    async (materialId: number, warehouseId: number) => {
      const mid = Number(materialId);
      const whId = Number(warehouseId);
      if (!(mid > 0) || !(whId > 0)) return;
      const key = `${mid}:${whId}`;
      setBatchOptionsLoadingKey(key);
      try {
        const map = await loadBatchOptionsByMaterialId([mid], whId, batchOptionLabel);
        setBatchOptionsByKey((prev) => ({ ...prev, [key]: map[mid] ?? [] }));
      } finally {
        setBatchOptionsLoadingKey((cur) => (cur === key ? null : cur));
      }
    },
    [batchOptionLabel],
  );

  useEffect(() => {
    if (!createModalVisible) {
      setStockByMaterialId({});
      setStockLoading(false);
      setLineMaterialKey('');
      setBatchOptionsByKey({});
      setBatchOptionsLoadingKey(null);
      return;
    }
    const mids = lineMaterialKey
      .split(',')
      .map((s) => Number(s))
      .filter((id) => Number.isFinite(id) && id > 0);
    const wid = Number(selectedWarehouseId) || 0;
    if (!mids.length) {
      setStockByMaterialId({});
      setStockLoading(false);
      return;
    }
    let cancelled = false;
    setStockLoading(true);
    // 已选仓：与出库扣减同口径；未选仓：与多选物料「可用库存」同口径（全仓汇总），避免查询有数表体却为 —
    const stockPromise =
      wid > 0 ? loadAvailableQtyByMaterialId(mids, wid) : fetchBatchMaterialInventory(mids);
    void stockPromise
      .then((map) => {
        if (!cancelled) setStockByMaterialId(map);
      })
      .catch(() => {
        if (!cancelled) setStockByMaterialId({});
      })
      .finally(() => {
        if (!cancelled) setStockLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [createModalVisible, selectedWarehouseId, lineMaterialKey]);

  useEffect(() => {
    const load = async () => {
      try {
        const wh = await masterDataWarehouseApi.list({ limit: 1000, is_active: true });
        setWarehouseList(Array.isArray(wh) ? wh : (wh as any)?.items || []);
      } catch (e) {
        console.error('加载仓库失败', e);
      }
    };
    load();
  }, []);

  const fallbackReasonTypeOptions = useMemo(
    () => mapOtherOutboundReasonTypeOptions(REASON_TYPES_FALLBACK, t),
    [t],
  );

  useEffect(() => {
    setReasonTypeOptions(fallbackReasonTypeOptions);
  }, [fallbackReasonTypeOptions]);

  useEffect(() => {
    const loadReasonType = async () => {
      setReasonTypeLoading(true);
      try {
        const dictList = await getDataDictionaryList({
          code: 'OUTBOUND_REASON_TYPE',
          page: 1,
          page_size: 1,
        });
        const dict = dictList.items?.[0];
        if (!dict) {
          setReasonTypeOptions(fallbackReasonTypeOptions);
          return;
        }
        const items = await getDictionaryItemList(dict.uuid, true);
        const sorted = items.sort((a, b) => a.sort_order - b.sort_order).map((it) => ({ label: it.label, value: it.value }));
        setReasonTypeOptions(mapOtherOutboundReasonTypeOptions(sorted, t));
      } catch {
        setReasonTypeOptions(fallbackReasonTypeOptions);
      } finally {
        setReasonTypeLoading(false);
      }
    };
    loadReasonType();
  }, [fallbackReasonTypeOptions, t]);

  const otherOutboundCustomFieldColumns = generateOtherOutboundCustomFieldColumns();
  const otherOutboundStatusValueEnum = useMemo(() => buildOtherOutboundStatusValueEnum(t), [t]);

  const columns: ProColumns<OtherOutbound>[] = useMemo(() => alignProColumns<OtherOutbound>([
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
      valueEnum: otherOutboundStatusValueEnum,
      hideInTable: true,
      search: { order: 20 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.otherOutbound.col.reasonType'),
      dataIndex: 'reason_type',
      valueType: 'select',
      fieldProps: { options: reasonTypeOptions, loading: reasonTypeLoading },
      hideInTable: true,
      search: { order: 30 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.otherOutbound.col.deliveryTime'),
      dataIndex: 'doc_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
      search: { order: 40 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.otherOutbound.col.outboundCode'),
      dataIndex: 'outbound_code',
      width: 160,
      minWidth: 160,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      fixed: 'left',
      sorter: true,
      search: { order: 50 } as ProColumns['search'],
      render: (_, r) => (
        <Typography.Text copyable={{ text: String(r.outbound_code ?? '') }} ellipsis>
          {r.outbound_code ?? '-'}
        </Typography.Text>
      ),
    },
    {
      title: t('app.kuaizhizao.warehouseReports.colWarehouse'),
      dataIndex: 'warehouse_name',
      width: 160,
      minWidth: 160,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) =>
        r.warehouse_name != null && r.warehouse_name !== '' ? String(r.warehouse_name) : '-',
    },
    {
      title: t('app.kuaizhizao.otherOutbound.col.reasonType'),
      dataIndex: 'reason_type',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      sorter: true,
      hideInSearch: true,
      render: (v) =>
        renderWarehouseReasonTypeMarkerTag(
          translateOtherOutboundReasonTypeLabel(t, v as string | undefined, reasonTypeOptions),
          v as string | undefined,
        ),
    },
    {
      title: t('app.kuaizhizao.common.colLineMaterials'),
      ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
      render: (_, r) => renderDocumentLineMaterialsPreview(r.items, t),
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colTotalQuantity'),
      dataIndex: 'total_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      render: (_, r) => formatQuantity(r.total_quantity),
    },
    {
      title: t('app.kuaizhizao.otherOutbound.col.deliverer'),
      dataIndex: 'deliverer_name',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) =>
        r.deliverer_name != null && r.deliverer_name !== '' ? String(r.deliverer_name) : '-',
    },
    {
      title: t('app.kuaizhizao.otherOutbound.col.deliveryTime'),
      dataIndex: 'delivery_time',
      width: 132,
      minWidth: 132,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      render: (_, r) => (r.delivery_time ? formatDateTime(r.delivery_time) : '-'),
    },
    ...buildDocumentAuditColumns<Record<string, unknown>>(t),
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.lifecycle'),
      dataIndex: 'lifecycle_stage',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const lifecycle = getOtherOutboundLifecycle(record as Record<string, unknown>, t);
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
    ...otherOutboundCustomFieldColumns,
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const actions: React.ReactNode[] = [
          <Button key="detail" {...rowActionKind('read')} onClick={() => handleDetail(record)} />,
        ];
        if (record.status === '待出库' && canConfirmOutbound) {
          actions.push(
            <Button
              key="confirm"
              {...rowActionKind('execute')}
              {...rowActionLabelKeep()}
              onClick={(e) => {
                e.stopPropagation();
                openConfirmPreview(record);
              }}
            >
              {t('app.kuaizhizao.warehouseOutbound.action.confirmOutbound')}
            </Button>,
          );
        }
        if (record.status === '待出库' && canDeleteOutbound) {
          actions.push(
            <ActionConfirmPopconfirm title={t('app.kuaizhizao.otherOutbound.msg.deleteTitle')} description={t('app.kuaizhizao.otherOutbound.msg.deleteContent', { code: record.outbound_code })} onConfirm={() => executeDelete(record)}>
              <Button key="delete" {...rowActionKind('delete')} onClick={(e) => e.stopPropagation()} />
            </ActionConfirmPopconfirm>,
          );
        }
        if (record.status === '已出库' && canRevokeOutbound) {
          actions.push(
            <ActionConfirmPopconfirm title={t('app.kuaizhizao.otherOutbound.msg.withdrawTitle')} description={t('app.kuaizhizao.otherOutbound.msg.withdrawContent', { code: record.outbound_code })} onConfirm={() => executeWithdraw(record)}>
              <Button key="withdraw" {...rowActionKind('revoke')} {...rowActionLabelKeep()} onClick={(e) => e.stopPropagation()}>
              {t('app.kuaizhizao.warehouseOutbound.action.withdraw')}
            </Button>
            </ActionConfirmPopconfirm>,
          );
        }
        return <Space>{actions}</Space>;
      },
    },
  ], WAREHOUSE_DOC_LIST_FIELD_RANK), [
    t,
    otherOutboundCustomFieldColumns,
    otherOutboundStatusValueEnum,
    reasonTypeOptions,
    reasonTypeLoading,
    canConfirmOutbound,
    canDeleteOutbound,
    canRevokeOutbound,
    openConfirmPreview,
  ]);

  const handleDetail = async (record: OtherOutbound) => {
    setDetailDrawerVisible(true);
    setDetailLoading(true);
    setOutboundDetail(null);
    resetOtherOutboundDetailFieldValues();
    try {
      const detail = await warehouseApi.otherOutbound.get(record.id!.toString());
      setOutboundDetail(detail as OtherOutboundDetail);
      if (record.id != null) {
        await loadOtherOutboundFieldValuesForDetail(record.id);
      }
    } catch {
      messageApi.error(t('app.kuaizhizao.otherOutbound.msg.loadDetailFailed'));
      setDetailDrawerVisible(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const executeWithdraw = async (record: OtherOutbound) => {
    try {
      await warehouseApi.otherOutbound.withdraw(record.id!.toString());
      messageApi.success(t('app.kuaizhizao.otherOutbound.msg.withdrawSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('app.kuaizhizao.otherOutbound.msg.withdrawFailed'));
    }
  };

  const handlePrint = (record: OtherOutbound) => {
    if (!record.id) return;
    openPrint({ documentType: 'other_outbound', documentId: record.id });
  };

  const executeDelete = async (record: OtherOutbound) => {
    try {
      await warehouseApi.otherOutbound.delete(record.id!.toString());
      messageApi.success(t('common.deleteSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('common.deleteFailed'));
    }
  };

  const listRowsRef = useRef<Map<string, OtherOutbound>>(new Map());
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const isOtherOutboundDeletable = (record: OtherOutbound) => record.status === '待出库' && !!record.id;
  const isOtherOutboundPrintable = (record: OtherOutbound) =>
    record.status === '已出库' && !!record.id;

  const selectedOtherOutboundForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => listRowsRef.current.get(String(key)))
        .filter((row): row is OtherOutbound => row != null),
    [selectedRowKeys],
  );

  const selectedOtherOutboundIdsForDocumentPush = useMemo(
    () =>
      selectedOtherOutboundForBatch
        .filter((row) => Number(row.id) > 0)
        .map((row) => Number(row.id)),
    [selectedOtherOutboundForBatch],
  );

  const canToolbarPrint =
    selectedRowKeys.length === 1 &&
    !!selectedOtherOutboundForBatch[0] &&
    isOtherOutboundPrintable(selectedOtherOutboundForBatch[0]);

  const handleBatchDelete = async (keys: React.Key[]) => {
    const rows = keys
      .map((k) => listRowsRef.current.get(String(k)))
      .filter((r): r is OtherOutbound => !!r && isOtherOutboundDeletable(r));
    if (rows.length === 0) {
      messageApi.warning(t('app.kuaizhizao.warehouseCommon.batchDeleteNoneDeletable'));
      return;
    }
    try {
      for (const row of rows) {
        await warehouseApi.otherOutbound.delete(String(row.id));
      }
      messageApi.success(t('app.kuaizhizao.warehouseCommon.deleteSuccess', { count: rows.length }));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('app.kuaizhizao.warehouseCommon.batchDeleteFailed'));
    }
  };

  const appendOtherOutboundItemsFromMaterials = useCallback(
    (selected: Material[]) => {
      const current = formRef.current?.getFieldValue('items') ?? [];
      const newRows = selected.map((m) => ({
        ...defaultOutboundItem,
        material_id: m.id,
        material_code: m.mainCode ?? m.code ?? '',
        material_name: m.name ?? '',
        material_unit: m.baseUnit ?? '',
      }));
      const nextItems = [...current, ...newRows];
      formRef.current?.setFieldsValue({ items: nextItems });
      // setFieldsValue 不触发 onValuesChange，需显式同步库存查询指纹
      setLineMaterialKey(otherOutboundMaterialIdsKey(nextItems));
      messageApi.success(t('app.kuaizhizao.common.materialBatchAdded', { count: selected.length }));
    },
    [messageApi, t]
  );

  /** 参考销售订单：先打开弹窗，再让 CodeField 自动生成编号 */
  const handleCreate = () => {
    resetSelectedWarehouseId();
    setCreateModalVisible(true);
    // FormModalTemplate 设置了 destroyOnHidden，ProForm 每次打开都是全新挂载，无需 setTimeout + resetFields
  };
  useNewShortcut(handleCreate);
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.otherOutbound.create')),
    [t],
  );

  const handleCreateSubmit = async (values: any) => {
    const needValidLinesMsg = t('app.kuaizhizao.otherOutbound.msg.needValidLines');
    try {
      const validItems = (values.items ?? []).filter((it: any) => it.material_id && (Number(it.outbound_quantity) || 0) > 0);
      if (!validItems.length) {
        messageApi.error(needValidLinesMsg);
        throw new Error(needValidLinesMsg);
      }
      for (const it of validItems) {
        if (!String(it.location_code || '').trim()) {
          const material = it.material_code || it.material_name || '-';
          const msg = t('app.kuaizhizao.warehouseOutbound.msg.selectLocationForMaterial', {
            material,
          });
          messageApi.error(msg);
          throw new Error(msg);
        }
      }
      const wh = warehouseList.find((w: any) => (w.id ?? w.warehouse_id) === values.warehouse_id);
      const warehouseName = values.warehouse_name ?? wh?.name ?? wh?.warehouse_name ?? '';
      const { standardValues, customData } = extractOtherOutboundFormValues(values);
      const created = await warehouseApi.otherOutbound.create({
        outbound_code: standardValues.outbound_code,
        reason_type: standardValues.reason_type,
        reason_desc: standardValues.reason_desc,
        warehouse_id: standardValues.warehouse_id,
        warehouse_name: warehouseName,
        pick_department_id: values.pick_department_id ?? undefined,
        pick_department_code: values.pick_department_code || undefined,
        pick_department_name: values.pick_department_name || undefined,
        picker_id: values.picker_id ?? undefined,
        picker_name: values.picker_name || undefined,
        picker_operator_number: String(values.picker_operator_number ?? '').trim() || undefined,
        customer_id: values.customer_id ?? undefined,
        customer_name: values.customer_name || undefined,
        customer_number: values.customer_number || undefined,
        notes: standardValues.notes,
        attachments: normalizeDocumentAttachments(standardValues.attachments),
        items: validItems.map((it: any) => {
          const outboundQty = Number(it.outbound_quantity) || 0;
          const unitPrice = Number(it.unit_price) || 0;
          return {
            material_id: it.material_id,
            material_code: it.material_code || undefined,
            material_name: it.material_name || undefined,
            material_unit: it.material_unit || '',
            location_code: it.location_code || undefined,
            batch_number: it.batch_number || undefined,
            outbound_quantity: outboundQty,
            unit_price: unitPrice,
            total_amount: outboundQty * unitPrice,
          };
        }),
      });
      const recordId = Number((created as { id?: number })?.id ?? 0);
      if (recordId > 0 && Object.keys(customData).length > 0) {
        await saveOtherOutboundCustomFieldValues(recordId, customData);
      }
      messageApi.success(t('common.createSuccess'));
      resetOtherOutboundFormFieldValues();
      resetSelectedWarehouseId();
      setCreateModalVisible(false);
      invalidateMenuBadgeCounts();

      actionRef.current?.reload();
    } catch (error: any) {
      if (error.message !== needValidLinesMsg) messageApi.error(error.message || t('common.createFailed'));
      throw error;
    }
  };

  const detailColumns = useMemo(() => alignDescriptionColumns([
    { title: t('app.kuaizhizao.otherOutbound.col.outboundCode'), dataIndex: 'outbound_code' },
    {
      title: t('app.kuaizhizao.otherOutbound.col.reasonType'),
      dataIndex: 'reason_type',
      render: (_, record) =>
        renderWarehouseReasonTypeMarkerTag(
          translateOtherOutboundReasonTypeLabel(t, record.reason_type, reasonTypeOptions),
          record.reason_type,
        ),
    },
    { title: t('app.kuaizhizao.otherOutbound.field.reasonDesc'), dataIndex: 'reason_desc', span: 3 },
    {
      title: t('app.kuaizhizao.otherOutbound.field.pickDepartment'),
      dataIndex: 'pick_department_name',
      render: (_, r) =>
        r.pick_department_code
          ? `${r.pick_department_code} ${r.pick_department_name || ''}`.trim()
          : r.pick_department_name || '-',
    },
    { title: t('app.kuaizhizao.otherOutbound.field.picker'), dataIndex: 'picker_name' },
    { title: t('app.kuaizhizao.otherOutbound.field.pickerOperatorNumber'), dataIndex: 'picker_operator_number' },
    { title: t('app.kuaizhizao.otherOutbound.field.customer'), dataIndex: 'customer_name' },
    { title: t('app.kuaizhizao.warehouseReports.colWarehouse'), dataIndex: 'warehouse_name' },
    {
      title: t('common.status'),
      dataIndex: 'status',
      render: (s) => {
        const map: Record<string, { text: string; color: string }> = {
          '待出库': { text: '待出库', color: 'default' },
          '已出库': { text: '已出库', color: 'success' },
          '已取消': { text: '已取消', color: 'error' },
        };
        const c = map[(s as any) || ''] || { text: (s as any) || '-', color: 'default' };
        return <Tag color={c.color}>{c.text}</Tag>;
      },
    },
    { title: t('app.kuaizhizao.otherOutbound.col.deliverer'), dataIndex: 'deliverer_name' },
    { title: t('app.kuaizhizao.otherOutbound.col.deliveryTime'), dataIndex: 'delivery_time', valueType: 'dateTime' },
  ]), [t, reasonTypeOptions]);

  const detailNotesColumn: ProDescriptionsItemProps<OtherOutboundDetail> = useMemo(() => ({
    title: t('common.remark'),
    dataIndex: 'notes',
    span: 3,
  }), [t]);

  const detailCollaboration = useMemo(() => {
    if (!outboundDetail) return undefined;
    const lifecycle = getOtherOutboundLifecycle(outboundDetail as unknown as Record<string, unknown>, t);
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
  }, [outboundDetail, t]);

  const timeconfigBasicItems0 = useDetailDrawerDescriptionItems(
    [detailNotesColumn],
    outboundDetail,
    'other_outbound',
  );
  const timeconfigBasicItems1 = useDetailDrawerDescriptionItems(
    detailColumns,
    outboundDetail,
    'other_outbound',
  );

  const detailSupplementary = useMemo(() => {
    if (!outboundDetail) return undefined;
    const nodes: React.ReactNode[] = [];
    if (hasCustomFieldsDetailContent(otherOutboundListCustomFields, otherOutboundDetailCustomFieldValues)) {
      nodes.push(
        <CustomFieldsDetailSection
          key="custom-fields"
          customFields={otherOutboundListCustomFields}
          customFieldValues={otherOutboundDetailCustomFieldValues}
        />,
      );
    }
    if (outboundDetail.notes) {
      nodes.push(
        <Descriptions
          key="notes"
          column={detailDrawerBasicColumn(false)}
          size="small"
          style={nodes.length > 0 ? { marginTop: 16 } : undefined}
          items={timeconfigBasicItems0}
        />,
      );
    }
    if (nodes.length === 0) return undefined;
    return <>{nodes}</>;
  }, [detailNotesColumn, outboundDetail, otherOutboundDetailCustomFieldValues, otherOutboundListCustomFields, timeconfigBasicItems0]);

  return (
    <>
      <ListPageTemplate>
        <UniTable
          headerTitle={t('app.kuaizhizao.otherOutbound.title')}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.otherOutbound)}
          columnPersistenceId="apps.kuaizhizao.pages.warehouse-management.other-outbound-width-v3"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch
          pinnedTabsField={WAREHOUSE_DOC_PINNED_STATUS_FIELD}
          skipFuzzyPinyinClientFilter
          showCreateButton
          createButtonText={createButtonLabel}
          onCreate={handleCreate}
          enableRowSelection
          onTableDataChange={(rows) => {
            const next = new Map<string, OtherOutbound>();
            for (const row of rows) {
              if (row.id != null) next.set(String(row.id), row);
            }
            listRowsRef.current = next;
          }}
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          showSyncButton={toolbarSyncPush.hubVisible && toolbarSyncPush.pushEnabled}
          onSync={() => undefined}
          syncToolbarExtra={
            toolbarSyncPush.hubVisible && toolbarSyncPush.pushEnabled
              ? () => (
                  <SyncPushHubButton
                    syncEnabled={false}
                    pushEnabled={toolbarSyncPush.pushEnabled}
                    historySourceType="other_outbound"
                    historyTargetProfiles={['kingdee_im_otheroutbill']}
                    size="middle"
                    renderPushPanel={({ active, close }) => (
                      <OtherOutboundDocumentPushPanel
                        embedded
                        open={active}
                        onClose={close}
                        outboundIds={selectedOtherOutboundIdsForDocumentPush}
                        onComplete={() => {
                          actionRef.current?.reload?.();
                          close();
                        }}
                      />
                    )}
                  />
                )
              : undefined
          }
          showDeleteButton
          rowSelectionGetCheckboxProps={(record) => ({
            disabled: !isOtherOutboundDeletable(record) && !isOtherOutboundPrintable(record),
          })}
          onDelete={handleBatchDelete}
          deleteConfirmTitle={(count) =>
            t('app.kuaizhizao.warehouseCommon.batchDeleteConfirm', {
              count,
              noun: t('app.kuaizhizao.otherOutbound.title'),
            })
          }
          request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
            try {
              const listParams = resolveWarehouseDocListParams(searchFormValues, sort, {
                docDateParamPrefix: 'delivery',
              });
              const response = await warehouseApi.otherOutbound.list({
                skip: ((params.current || 1) - 1) * (params.pageSize || 20),
                limit: params.pageSize || 20,
                ...listParams,
              });
              const { data: raw, total } = normalizeWarehouseListResponse(response);
              const data = meta?.purpose === 'prefetch'
                ? raw
                : await enrichOtherOutboundRecordsWithCustomFields(raw);
              return { data, success: true, total };
            } catch {
              messageApi.error(t('app.kuaizhizao.otherOutbound.msg.loadListFailed'));
              return { data: [], success: false, total: 0 };
            }
          }}
          showPrintButton
          printButtonDisabled={!canToolbarPrint}
          printButtonText={t('components.uniAction.print')}
          onPrint={() => {
            const row = selectedOtherOutboundForBatch[0];
            if (row) handlePrint(row);
          }}
        />
      </ListPageTemplate>

      <DetailDrawerTemplate
        title={`${t('app.kuaizhizao.otherOutbound.detailTitle')}${outboundDetail?.outbound_code ? ` - ${outboundDetail.outbound_code}` : ''}`}
        open={detailDrawerVisible}
        loading={detailLoading}
        onClose={() => {
          setDetailDrawerVisible(false);
          setOutboundDetail(null);
          resetOtherOutboundDetailFieldValues();
        }}
        size={DRAWER_CONFIG.HALF_WIDTH}
        basic={
          outboundDetail ? (
            <Descriptions column={detailDrawerBasicColumn(false)} size="small" items={timeconfigBasicItems1} />
          ) : undefined
        }
        collaboration={detailCollaboration}
        supplementary={detailSupplementary}
        linesTitle={t('app.kuaizhizao.warehouseOutbound.section.lines')}
        lines={
          outboundDetail?.items && outboundDetail.items.length > 0 ? (
            <>
              <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
              <Table
                className="warehouse-detail-table"
                size="small"
                rowKey="id"
                columns={[
                  { title: t('app.kuaizhizao.warehouseOutbound.col.materialCode'), dataIndex: 'material_code', width: 120 },
                  { title: t('app.kuaizhizao.warehouseOutbound.col.materialName'), dataIndex: 'material_name', width: 150 },
                  {
                    title: t('common.unit'),
                    dataIndex: 'material_unit',
                    width: 60,
                    render: (val) => <MaterialUnitLabel value={val} />,
                  },
                  { title: t('app.kuaizhizao.warehouseOutbound.col.deliveryQty'), dataIndex: 'outbound_quantity', width: 100, align: 'right' },
                  { title: t('app.kuaizhizao.warehouseOutbound.field.unitPrice'), dataIndex: 'unit_price', width: 100, align: 'right' },
                  { title: t('app.kuaizhizao.warehouseOutbound.field.amount'), dataIndex: 'total_amount', width: 100, align: 'right' },
                  { title: t('app.kuaizhizao.warehouseOutbound.col.batchNo'), dataIndex: 'batch_number', width: 100 },
                  { title: t('common.remark'), dataIndex: 'notes' },
                ]}
                dataSource={outboundDetail.items}
                pagination={false}
              />
            </>
          ) : undefined
        }
      />

      <FormModalTemplate
        title={t('app.kuaizhizao.otherOutbound.createModal')}
        open={createModalVisible}
        onClose={() => {
          resetSelectedWarehouseId();
          setCreateModalVisible(false);
          resetOtherOutboundFormFieldValues();
        }}
        formRef={formRef}
        onFinish={handleCreateSubmit}
        width={MODAL_CONFIG.LARGE_WIDTH}
        initialValues={{ reason_type: '其他' }}
        grid={false}
        onValuesChange={(changed, all) => {
          if (changed.items !== undefined || changed.warehouse_id !== undefined) {
            setLineMaterialKey(otherOutboundMaterialIdsKey(all?.items));
          }
        }}
      >
        <Row gutter={16}>
          <Col span={12}>
            <CodeField
              pageCode="kuaizhizao-warehouse-other-outbound"
              name="outbound_code"
              label={t('app.kuaizhizao.otherOutbound.col.outboundCode')}
              autoGenerateOnCreate={true}
              showGenerateButton={false}
              context={{}}
            />
          </Col>
          <Col span={12}>
            <UniWarehouseSelect
              name="warehouse_id"
              label={t('app.kuaizhizao.warehouseReports.colWarehouse')}
              placeholder={t('app.kuaizhizao.warehouseOutbound.field.selectWarehouse')}
              required
              onChange={(val, wh) => {
                updateSelectedWarehouseId(val);
                formRef.current?.setFieldsValue({ warehouse_name: wh?.name ?? '' });
                setBatchOptionsByKey({});
                const items = (formRef.current?.getFieldValue('items') ?? []) as Array<{
                  material_id?: number;
                  batch_number?: string;
                }>;
                if (items.length) {
                  formRef.current?.setFieldsValue({
                    items: items.map((it) => ({ ...it, batch_number: undefined })),
                  });
                }
                const whId = Number(val ?? 0);
                if (whId > 0) {
                  items.forEach((it) => {
                    const mid = Number(it.material_id ?? 0);
                    if (mid > 0) void ensureBatchOptions(mid, whId);
                  });
                }
              }}
            />
          </Col>
        </Row>
        <AntForm.Item name="warehouse_name" hidden />
        <Row gutter={16}>
          <Col span={12}>
            <ProFormItem name="reason_type" label={t('app.kuaizhizao.otherOutbound.field.reasonType')} rules={[{ required: true }]}>
              <UniDropdown
                placeholder={t('app.kuaizhizao.otherOutbound.field.selectReasonType')}
                showSearch
                allowClear
                loading={reasonTypeLoading}
                style={{ width: '100%' }}
                options={reasonTypeOptions}
                quickCreate={{
                  label: t('app.kuaizhizao.otherOutbound.field.dataDictionary'),
                  onClick: () => navigate('/system/data-dictionaries?keyword=OUTBOUND_REASON_TYPE'),
                }}
              />
            </ProFormItem>
          </Col>
          <Col span={12}>
            <ProFormItem name="reason_desc" label={t('app.kuaizhizao.otherOutbound.field.reasonDesc')}>
              <Input.TextArea rows={2} placeholder={t('app.kuaizhizao.warehouseOutbound.field.optional')} />
            </ProFormItem>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <ProFormItem
              name="pick_department_id"
              label={t('app.kuaizhizao.otherOutbound.field.pickDepartment')}
              rules={[
                {
                  validator: async (_, val) => {
                    const customerId = formRef.current?.getFieldValue('customer_id');
                    if (val != null && val !== '') return;
                    if (customerId != null && customerId !== '') return;
                    throw new Error(t('app.kuaizhizao.otherOutbound.msg.pickDeptOrCustomerRequired'));
                  },
                },
              ]}
            >
              <UniDropdown
                placeholder={t('app.kuaizhizao.otherOutbound.field.pickDepartmentPlaceholder')}
                showSearch
                allowClear
                loading={departmentsLoading}
                style={{ width: '100%' }}
                options={departmentOptions}
                onChange={(val, opt) => {
                  const row = departmentOptions.find((d) => d.value === val);
                  const label =
                    typeof opt === 'object' && opt && 'label' in opt && typeof opt.label === 'string'
                      ? opt.label
                      : row?.label;
                  formRef.current?.setFieldsValue({
                    pick_department_code: row?.code ?? undefined,
                    pick_department_name: label?.includes(' - ')
                      ? label.split(' - ').slice(1).join(' - ').trim()
                      : label,
                  });
                }}
              />
            </ProFormItem>
            <AntForm.Item name="pick_department_code" hidden>
              <Input />
            </AntForm.Item>
            <AntForm.Item name="pick_department_name" hidden>
              <Input />
            </AntForm.Item>
          </Col>
          <Col span={12}>
            <OtherOutboundUserPickField
              name="picker_id"
              nameField="picker_name"
              label={t('app.kuaizhizao.otherOutbound.field.picker')}
              placeholder={t('app.kuaizhizao.otherOutbound.field.pickerPlaceholder')}
              required
              userList={pickerUsers}
              loading={pickerUsersLoading}
            />
          </Col>
          <Col span={12}>
            <ProFormText
              name="picker_operator_number"
              label={t('app.kuaizhizao.otherOutbound.field.pickerOperatorNumber')}
              placeholder={t('app.kuaizhizao.otherOutbound.field.pickerOperatorNumberPlaceholder')}
              rules={[{ required: true, message: t('app.kuaizhizao.otherOutbound.field.pickerOperatorNumberPlaceholder') }]}
              extra={t('app.kuaizhizao.otherOutbound.field.pickerOperatorNumberExtra')}
            />
          </Col>
          <Col span={12}>
            <ProFormItem name="customer_id" label={t('app.kuaizhizao.otherOutbound.field.customer')}>
              <CustomerSelectDropdown
                allowClear
                placeholder={t('app.kuaizhizao.otherOutbound.field.customerPlaceholder')}
                hostResource="kuaizhizao:other-outbound"
                onCustomerPick={(customer: Customer | null) => {
                  if (!customer) {
                    formRef.current?.setFieldsValue({
                      customer_name: undefined,
                      customer_number: undefined,
                    });
                    return;
                  }
                  const row = customer as Record<string, unknown>;
                  const code = String(row.code ?? row.customer_code ?? '').trim();
                  const name = String(row.name ?? row.customer_name ?? '').trim();
                  formRef.current?.setFieldsValue({
                    customer_name: name || undefined,
                    customer_number: code || undefined,
                  });
                }}
              />
            </ProFormItem>
            <AntForm.Item name="customer_name" hidden>
              <Input />
            </AntForm.Item>
            <AntForm.Item name="customer_number" hidden>
              <Input />
            </AntForm.Item>
          </Col>
          <CustomFieldsFormSection
            customFields={otherOutboundFormCustomFields}
            customFieldValues={otherOutboundFormCustomFieldValues}
            gridColumns={2}
            embedInParentRow
          />
        </Row>
        <div className="uni-table-detail" style={{ width: '100%' }}>
          <UniTableDetailHeader title={t('app.kuaizhizao.warehouseOutbound.section.lines')} required />
          <AntForm.List name="items">
              {(fields, { add, remove }) => {
                const cols = [
                  {
                    title: t('app.kuaizhizao.warehouseOutbound.field.material'),
                    dataIndex: 'material_id',
                    width: 260,
                    render: (_: any, __: any, index: number) => (
                      <AntForm.Item noStyle shouldUpdate={(prev: any, curr: any) => prev?.items?.[index] !== curr?.items?.[index]}>
                        {({ getFieldValue }: any) => {
                          const row = getFieldValue('items')?.[index];
                          const mid = row?.material_id ? Number(row.material_id) : null;
                          const fallback = mid && (row?.material_code || row?.material_name)
                            ? { value: mid, label: `${row.material_code || ''} - ${row.material_name || ''}`.trim() || String(mid) }
                            : undefined;
                          return (
                            <div className="warehouse-detail-material-cell">
                              <AntForm.Item name={[index, 'material_code']} hidden>
                                <input type="hidden" />
                              </AntForm.Item>
                              <AntForm.Item name={[index, 'material_name']} hidden>
                                <input type="hidden" />
                              </AntForm.Item>
                              <UniMaterialSelect
                                name={[index, 'material_id']}
                                label=""
                                placeholder={t('app.kuaizhizao.warehouseOutbound.field.selectMaterial')}
                                required
                                size="small"
                                listFieldKey={index}
                                listFieldName="items"
                                warehouseId={selectedWarehouseId ?? undefined}
                                fillMapping={{
                                  material_code: 'mainCode',
                                  material_name: 'name',
                                }}
                                onChange={async (_val, material) => {
                                  formRef.current?.setFieldValue(['items', index, 'batch_number'], undefined);
                                  if (material) {
                                    formRef.current?.setFieldValue(
                                      ['items', index, 'material_unit'],
                                      resolveMaterialScenarioUnit(material, 'sale'),
                                    );
                                    await applyMaterialBatchFlags(index, material);
                                    const mid = Number(_val ?? material.id ?? 0);
                                    const whId = Number(selectedWarehouseId ?? 0);
                                    if (mid > 0 && whId > 0) {
                                      void ensureBatchOptions(mid, whId);
                                    }
                                  }
                                  syncLineMaterialKeyFromForm();
                                }}
                                fallbackOption={fallback}
                                formItemProps={{ style: { margin: 0 } }}
                                showQuickCreate
                                showAdvancedSearch
                              />
                            </div>
                          );
                        }}
                      </AntForm.Item>
                    ),
                  },
                  {
                    title: t('common.unit'),
                    dataIndex: 'material_unit',
                    width: 100,
                    render: (_: any, __: any, index: number) => (
                      <AntForm.Item noStyle shouldUpdate={(prev, curr) => prev?.items?.[index]?.material_id !== curr?.items?.[index]?.material_id}>
                        {({ getFieldValue }) => {
                          const materialId = getFieldValue(['items', index, 'material_id']);
                          if (!formRef.current) return null;
                          return (
                            <AntForm.Item name={[index, 'material_unit']} style={{ margin: 0 }}>
                              <DocumentLineUnitSelect
                                form={formRef.current}
                                listName="items"
                                rowIndex={index}
                                fields={{ quantity: 'outbound_quantity', unit: 'material_unit' }}
                                materialId={materialId}
                                size="small"
                                noStyle
                              />
                            </AntForm.Item>
                          );
                        }}
                      </AntForm.Item>
                    ),
                  },
                  {
                    title: t('app.kuaizhizao.warehouseOutbound.pull.colCurrentStock'),
                    key: 'current_stock',
                    width: 100,
                    align: 'right' as const,
                    render: (_: any, __: any, index: number) => (
                      <AntForm.Item
                        noStyle
                        shouldUpdate={(prev, curr) =>
                          prev?.items?.[index]?.material_id !== curr?.items?.[index]?.material_id ||
                          prev?.items?.[index]?.outbound_quantity !== curr?.items?.[index]?.outbound_quantity ||
                          prev?.warehouse_id !== curr?.warehouse_id
                        }
                      >
                        {({ getFieldValue }) => {
                          const mid = Number(getFieldValue(['items', index, 'material_id']) || 0);
                          if (!(mid > 0)) return '—';
                          if (stockLoading) return '…';
                          const stock = stockByMaterialId[mid];
                          if (stock == null) return '—';
                          const qty = Number(getFieldValue(['items', index, 'outbound_quantity']) || 0);
                          const insufficient = qty > 0 && stock < qty;
                          return (
                            <Typography.Text type={insufficient ? 'danger' : undefined}>
                              {formatQuantity(stock)}
                            </Typography.Text>
                          );
                        }}
                      </AntForm.Item>
                    ),
                  },
                  {
                    title: t('common.quantity'),
                    dataIndex: 'outbound_quantity',
                    width: 180,
                    align: 'right' as const,
                    render: (_: any, __: any, index: number) => (
                      <AntForm.Item
                        noStyle
                        shouldUpdate={(prev, curr) => prev?.items?.[index]?.material_id !== curr?.items?.[index]?.material_id}
                      >
                        {({ getFieldValue }) => {
                          const materialId = getFieldValue(['items', index, 'material_id']);
                          if (!formRef.current) return null;
                          return (
                            <DocumentLineDualQuantityFormCell
                              form={formRef.current}
                              listName="items"
                              rowIndex={index}
                              quantityField="outbound_quantity"
                              unitField="material_unit"
                              scenario="purchase"
                              quantityPrecision={quantityDecimals}
                              materialId={materialId}
                            />
                          );
                        }}
                      </AntForm.Item>
                    ),
                  },
                  {
                    title: t('app.kuaizhizao.warehouseOutbound.col.location'),
                    dataIndex: 'location_code',
                    width: 180,
                    render: (_: any, __: any, index: number) => (
                      <AntForm.Item
                        name={[index, 'location_code']}
                        style={{ margin: 0 }}
                        rules={[
                          {
                            required: true,
                            message: t('app.kuaizhizao.warehouseOutbound.field.selectLocation'),
                          },
                        ]}
                      >
                        <Select
                          options={locationOptions}
                          placeholder={selectedWarehouseId ? t('app.kuaizhizao.warehouseOutbound.field.selectLocation') : t('app.kuaizhizao.warehouseOutbound.field.selectWarehouseFirst')}
                          style={{ width: '100%' }}
                          size="small"
                          showSearch
                          optionFilterProp="label"
                          disabled={!selectedWarehouseId}
                        />
                      </AntForm.Item>
                    ),
                  },
                  {
                    title: t('app.kuaizhizao.warehouseOutbound.col.batchNo'),
                    dataIndex: 'batch_number',
                    width: 160,
                    render: (_: any, __: any, index: number) => (
                      <AntForm.Item
                        noStyle
                        shouldUpdate={(prev, curr) =>
                          prev?.items?.[index] !== curr?.items?.[index] ||
                          prev?.warehouse_id !== curr?.warehouse_id
                        }
                      >
                        {({ getFieldValue }) => {
                          const row = getFieldValue('items')?.[index];
                          if (!row?.batch_managed) return '—';
                          const materialId = Number(row?.material_id ?? 0);
                          const whId = Number(selectedWarehouseId ?? 0);
                          const key = materialId > 0 && whId > 0 ? `${materialId}:${whId}` : '';
                          const opts = key ? batchOptionsByKey[key] ?? [] : [];
                          const loading = !!key && batchOptionsLoadingKey === key;
                          return (
                            <AntForm.Item name={[index, 'batch_number']} style={{ margin: 0 }}>
                              <Select
                                size="small"
                                style={{ width: '100%' }}
                                allowClear
                                showSearch
                                optionFilterProp="label"
                                options={opts}
                                loading={loading}
                                disabled={!(whId > 0) || !(materialId > 0)}
                                placeholder={
                                  whId > 0
                                    ? t('app.kuaizhizao.warehouseCommon.selectBatchPlaceholder')
                                    : t('app.kuaizhizao.warehouseOutbound.field.selectWarehouseFirst')
                                }
                                getPopupContainer={getPopupContainerInModal}
                                onOpenChange={(openSel) => {
                                  if (openSel && materialId > 0 && whId > 0 && !batchOptionsByKey[key]?.length) {
                                    void ensureBatchOptions(materialId, whId);
                                  }
                                }}
                              />
                            </AntForm.Item>
                          );
                        }}
                      </AntForm.Item>
                    ),
                  },
                  {
                    title: t('app.kuaizhizao.warehouseOutbound.field.unitPrice'),
                    dataIndex: 'unit_price',
                    width: 100,
                    align: 'right' as const,
                    render: (_: any, __: any, index: number) => (
                      <AntForm.Item name={[index, 'unit_price']} style={{ margin: 0 }}>
                        <UniInputNumber placeholder="0" min={0} precision={priceDecimals} style={{ width: '100%' }} size="small" />
                      </AntForm.Item>
                    ),
                  },
                  {
                    title: t('common.actions'),
                    width: 60,
                    render: (_: any, __: any, index: number) => (
                      <Button type="link" danger size="small" icon={<DeleteOutlined />} onClick={() => remove(index)} disabled={fields.length <= 1} />
                    ),
                  },
                ];
                const totalWidth = cols.reduce((s, c) => s + (c.width as number || 0), 0);
                return (
                  <div style={{ width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
                    <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
                    <div style={{ width: '100%', overflowX: 'auto' }}>
                      <Table
                        className="warehouse-detail-table"
                        size="small"
                        dataSource={fields.map((f, i) => ({ ...f, key: f.key ?? i }))}
                        rowKey="key"
                        pagination={false}
                        columns={cols}
                        scroll={fields.length > 0 ? { x: totalWidth } : undefined}
                        style={{ width: '100%', margin: 0 }}
                        footer={() => (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%' }}>
                            <Button type="dashed" icon={<PlusOutlined />} style={{ flex: 1, minWidth: 120 }} onClick={() => add(defaultOutboundItem)}>
                              {t('app.kuaizhizao.warehouseOutbound.action.addLine')}
                            </Button>
                            <Button
                              type="default"
                              icon={<ShoppingOutlined />}
                              style={{ flex: 1, minWidth: 120 }}
                              onClick={() => setMaterialPickerOpen(true)}
                            >
                              {t('app.kuaizhizao.common.materialBatchSelect')}
                            </Button>
                          </div>
                        )}
                      />
                    </div>
                  </div>
                );
              }}
            </AntForm.List>
        </div>
        <DocumentAttachmentsField category="other_outbound_attachments" />
        <ProFormTextArea name="notes" label={t('common.remark')} placeholder={t('app.kuaizhizao.warehouseOutbound.field.optional')} fieldProps={{ rows: 2 }} />
      </FormModalTemplate>

      <UniMaterialBatchPicker
        open={materialPickerOpen}
        onCancel={() => setMaterialPickerOpen(false)}
        onConfirm={appendOtherOutboundItemsFromMaterials}
        warehouseId={selectedWarehouseId ?? undefined}
      />

      <OutboundConfirmPreviewModal
        open={confirmPreviewOpen}
        record={confirmPreviewRecord}
        executionConfig={null}
        onClose={closeConfirmPreview}
        onSuccess={handleConfirmPreviewSuccess}
      />
      {PrintModal}
    </>
  );
};

export default OtherOutboundPage;
