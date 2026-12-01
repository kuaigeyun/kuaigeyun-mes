/**
 * 送货单管理页面
 *
 * 在销售出库前/后向客户发送发货通知，记录物流信息。
 * 归属仓储管理-出库组（与 manifest 一致）。
 *
 * @author RiverEdge Team
 * @date 2026-02-19
 */

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import {
  ActionType,
  ProColumns,
  ProFormItem,
  ProFormTextArea,
  ProFormSelect,
  ProForm,
  ProFormText,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { App, Button, Tag, Space, Spin, Table, Form as AntForm, Select, InputNumber, Input, DatePicker, Dropdown, Row, Col, Typography } from 'antd';
import { ArrowLeftOutlined, PlusOutlined, EyeOutlined, EditOutlined, DeleteOutlined, SendOutlined, CheckOutlined, MoreOutlined, ShoppingOutlined, DownOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { UniTable, type UniTableRequestMeta } from '../../../../../components/uni-table';
import { LinkedDocumentCode } from '../../../../../components/linked-document-code';
import {
  UniTableStackedPrimaryCell,
  MaterialStackedCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../../sales-management/shared/documentLineMaterialsPreview';
import SyncFromDatasetModal from '../../../../../components/sync-from-dataset-modal';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
  WAREHOUSE_DETAIL_TABLE_STYLES,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  DELIVERY_NOTE_LIST_PATH,
  deliveryNoteCreatePath,
  deliveryNoteEditPath,
} from './deliveryNotePaths';
import {
  DeliveryNoticeDetailDrawer,
  type DeliveryNoticeDetailRecord,
} from './components/DeliveryNoticeDetailDrawer';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import { UniPullQueryModal, isPullableScope, renderPullCapabilityTag, useUniPullQuery } from '../../../../../components/uni-pull-query';
import { UniTableDetailHeader } from '../../../../../components/uni-table-detail/UniTableDetail';
import { deliveryNoticeApi, type DeliveryNoticePullLine } from '../../../services/delivery-notice';
import { getDeliveryNoticeLifecycle } from '../../../utils/deliveryNoticeLifecycle';
import { useTranslation } from 'react-i18next';
import { useNumericPrecision } from '../../../../../hooks/useNumericPrecision';
import { useLocation, useNavigate } from 'react-router-dom';
import { FutureDatePicker } from '../../../../../utils/futureDatePickerShortcuts';
import { warehouseApi } from '../../../services/production';
import {
  KUAIZHIZAO_DELIVERY_NOTICE_FIELD_RESOURCE,
  resolveWarehouseHubStackedPartyPrimary,
} from '../shared/warehouseAmountDisplay';
import { listSalesOrders, getSalesOrder } from '../../../services/sales-order';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
import {
  KUAIZHIZAO_DOC_HOST,
  loadCustomerFormReferenceList,
} from '../../../../../utils/documentFormReferenceLoad';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';
import type { Material } from '../../../../master-data/types/material';
import { buildKuaizhizaoPullCreateMenuItems, resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { buildDocumentLineDualQuantityPairColumns } from '../../../../../components/quantity-with-unit';
import { pickDocumentLineDualQuantityFields } from '../../../../../utils/materialDualQuantity';
import { resolveMaterialScenarioUnit } from '../../../../../utils/materialScenarioUnit';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { rowActionKind, rowActionLabelKeep } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { resolveDeliveryNoticeQualityCertificates } from '../../../services/print';
import { SafetyCertificateOutlined } from '@ant-design/icons';
import { formatBusinessDateOnly, formatDateTime, formatQuantity, formatAmount, todaySiteDateString } from '../../../../../utils/format';
import { DocumentAmountSummaryWatch } from '../../../components/document-amount-summary/DocumentAmountSummary';
import { computeSimpleDocumentLineTotal } from '../../../utils/documentLineAmounts';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { alignProColumns } from '../../sales-management/shared/documentFieldAlignment';
import { WAREHOUSE_DOC_LIST_FIELD_RANK } from '../shared/warehouseDocListFieldRank';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  WAREHOUSE_DOC_PINNED_STATUS_FIELD,
  buildDeliveryNoticeStatusValueEnum,
  normalizeWarehouseListResponse,
  resolveDeliveryNoticeListParams,
} from '../../../utils/warehouseListCore';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { getAntdModal } from '../../../../../utils/antdAppApis';
import { lookupFreightOrderBySource } from '../../../services/logistics';
import { buildLogisticsTrackingUrl } from '../../logistics-management/tracking/logisticsTrackingDeepLink';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import {
  enrichDeliveryNoticesForExport,
  exportDeliveryNoticeLinesXlsx,
  flattenDeliveryNoticesForExport,
} from './deliveryNoteListExport';
import {
  filterWarehouseFlatRowsByExportKeys,
  resolveWarehouseListExportHeaders,
} from '../shared/warehouseDocListExport';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  buildUniPushMenuItems,
  buildUniPushToolbarDisabledReason,
  UniPushToolbarButton,
} from '../../../../../components/uni-push';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';

const DELIVERY_NOTICE_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_delivery_notices';

function deliveryNoticeCapabilityReasonMessage(
  code: string | null | undefined,
  t: (key: string) => string,
): string {
  if (!code) return '';
  const key = `app.kuaizhizao.deliveryNote.capability.${code}`;
  const translated = t(key);
  return translated !== key ? translated : code;
}

interface DeliveryNotice {
  id?: number;
  notice_code?: string;
  sales_delivery_id?: number;
  sales_delivery_code?: string;
  sales_order_id?: number;
  sales_order_code?: string;
  customer_id?: number;
  customer_name?: string;
  customer_contact?: string;
  customer_phone?: string;
  planned_delivery_date?: string;
  carrier?: string;
  tracking_number?: string;
  shipping_address?: string;
  status?: string;
  sent_at?: string;
  total_quantity?: number;
  total_amount?: number;
  notes?: string;
  created_at?: string;
  updated_at?: string;
  /** 列表明细物料名预览 */
  items?: Array<{ material_name?: string | null }>;
  capabilities?: {
    push_freight_order?: { allowed?: boolean; reason?: string | null };
  };
}

type DeliveryNoticeDetail = DeliveryNoticeDetailRecord;

const STATUS_MAP: Record<string, { text: string; color: string }> = {
  待发送: { text: '待发送', color: 'default' },
  已发送: { text: '已发送', color: 'processing' },
  已签收: { text: '已签收', color: 'success' },
};

const deliveryNoticeStatusValueEnum = buildDeliveryNoticeStatusValueEnum();

const DeliveryNotesPage: React.FC = () => {
  const { t } = useTranslation();
  const { quantity: quantityDecimals, price: priceDecimals } = useNumericPrecision();
  const navigate = useNavigate();
  const location = useLocation();
  const editRouteMatch = location.pathname.match(/\/delivery-notes\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/delivery-notes/new');
  const isFormPage = isCreatePage || isEditPage;
  const editingDeliveryNoticeId = isEditPage ? editRouteId : null;
  const leaveDeliveryNoteFormPage = useLeaveFormTab(DELIVERY_NOTE_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const editLoadGenRef = useRef(0);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const pullFromSalesDeliveryAction = resolveKuaizhizaoDocumentAction(t, 'delivery_note.pull_from_sales_delivery');
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [noticeDetail, setNoticeDetail] = useState<DeliveryNoticeDetail | null>(null);

  const openLinkedFreightTracking = useCallback(async () => {
    if (!noticeDetail?.id) return;
    try {
      const order = await lookupFreightOrderBySource('delivery_notice', noticeDetail.id);
      navigate(buildLogisticsTrackingUrl({ id: order.id, uuid: order.uuid }));
    } catch (error) {
      messageApi.warning(getApiErrorMessage(error, t('app.kuaizhizao.logistics.message.trackingNotFound')));
    }
  }, [messageApi, navigate, noticeDetail?.id, t]);

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [syncModalVisible, setSyncModalVisible] = useState(false);

  const {
    customFields: deliveryNoticeFormCustomFields,
    customFieldValues: deliveryNoticeFormCustomFieldValues,
    loadFieldValues: loadDeliveryNoticeFormFieldValues,
    extractFormValues: extractDeliveryNoticeFormValues,
    saveCustomFieldValues: saveDeliveryNoticeCustomFieldValues,
    resetFieldValues: resetDeliveryNoticeFormFieldValues,
  } = useCustomFields({
    tableName: DELIVERY_NOTICE_CUSTOM_FIELD_TABLE,
    hostResource: KUAIZHIZAO_DELIVERY_NOTICE_FIELD_RESOURCE,
    loadWhenOpen: true,
    open: isFormPage,
  });

  const {
    customFields: deliveryNoticeListCustomFields,
    generateCustomFieldColumns: generateDeliveryNoticeCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichDeliveryNoticeRecordsWithCustomFields,
    customFieldValues: deliveryNoticeDetailCustomFieldValues,
    loadFieldValuesForDetail: loadDeliveryNoticeFieldValuesForDetail,
    resetDetailFieldValues: resetDeliveryNoticeDetailFieldValues,
  } = useCustomFieldsForList<DeliveryNotice>({
    tableName: DELIVERY_NOTICE_CUSTOM_FIELD_TABLE,
    hostResource: KUAIZHIZAO_DELIVERY_NOTICE_FIELD_RESOURCE,
  });

  const deliveryNoticeCustomFieldColumns = generateDeliveryNoticeCustomFieldColumns();
  const pullSourceDeliveryIdRef = useRef<number | undefined>(undefined);
  const [pullSourceDeliveryId, setPullSourceDeliveryId] = useState<number | undefined>();
  const [pullSourceDeliveryOptions, setPullSourceDeliveryOptions] = useState<Array<{ value: number; label: string }>>([]);
  const { canPrint: canPrintQualityCertificate } = useResourcePermissions(
    'kuaizhizao:quality-management-finished-goods-inspection',
  );
  const freightOrderPerms = useResourcePermissions('kuaizhizao:freight-order');
  const formRef = useRef<ProFormInstance | undefined>(undefined);
  const [materialPickerOpen, setMaterialPickerOpen] = useState(false);
  const [customerList, setCustomerList] = useState<any[]>([]);
  const defaultDeliveryItem = { material_id: undefined, material_code: '', material_name: '', material_unit: '', notice_quantity: 1, unit_price: 0 };
  const DeliveryNoticeFormSummary: React.FC = () => (
    <DocumentAmountSummaryWatch variant="basic" quantityField="notice_quantity" />
  );

  useEffect(() => {
    void loadCustomerFormReferenceList(KUAIZHIZAO_DOC_HOST.salesDelivery).then(setCustomerList);
  }, []);

  const appendDeliveryNoteItemsFromMaterials = useCallback(
    (selected: Material[]) => {
      const current = formRef.current?.getFieldValue('items') ?? [];
      const newRows = selected.map((m) => ({
        material_id: m.id,
        material_code: m.mainCode ?? m.code ?? '',
        material_name: m.name ?? '',
        material_unit: m.baseUnit ?? '',
        notice_quantity: 1,
        unit_price: 0,
      }));
      formRef.current?.setFieldsValue({ items: [...current, ...newRows] });
      messageApi.success(t('app.kuaizhizao.common.materialBatchAdded', { count: selected.length }));
    },
    [messageApi, t],
  );

  const columns: ProColumns<DeliveryNotice>[] = useMemo(() => alignProColumns<DeliveryNotice>([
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
      valueEnum: deliveryNoticeStatusValueEnum,
      hideInTable: true,
      search: { order: 20 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.deliveryNote.col.plannedDelivery'),
      dataIndex: 'planned_delivery_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
      search: { order: 30 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.deliveryNote.col.sentAt'),
      dataIndex: 'sent_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
      search: { order: 40 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.deliveryNote.col.customerNotice'),
      key: 'notice_code',
      dataIndex: 'notice_code',
      width: 240,
      minWidth: 240,
      uniTableKeepWidth: true,
      uniTablePrimaryFlex: false,
      resizable: false,
      fixed: 'left',
      sorter: true,
      search: { order: 50 } as ProColumns['search'],
      render: (_, r) => {
        const party = resolveWarehouseHubStackedPartyPrimary(KUAIZHIZAO_DELIVERY_NOTICE_FIELD_RESOURCE, r);
        const primary = party?.primary ?? String(r.customer_name ?? '');
        return (
          <UniTableStackedPrimaryCell
            primary={primary}
            primaryContent={party?.primaryContent}
            secondary={String(r.notice_code ?? '')}
          />
        );
      },
    },
    { title: t('app.kuaizhizao.deliveryNote.col.noticeCode'), dataIndex: 'notice_code', hideInTable: true, hideInSearch: true },
    { title: t('app.kuaizhizao.deliveryNote.field.customer'), dataIndex: 'customer_name', hideInTable: true, hideInSearch: true },
    {
      title: t('app.kuaizhizao.deliveryNote.col.salesDeliveryCode'),
      dataIndex: 'sales_delivery_code',
      width: 160,
      minWidth: 160,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) => (
        <LinkedDocumentCode
          documentType="sales_delivery"
          documentId={r.sales_delivery_id}
          code={r.sales_delivery_code}
        />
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
      title: t('app.kuaizhizao.warehouseCommon.colAmount'),
      dataIndex: 'total_amount',
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      sorter: true,
      hideInSearch: true,
      render: (v: number | null | undefined) => formatAmount(v),
    },
    {
      title: t('app.kuaizhizao.deliveryNote.col.carrier'),
      dataIndex: 'carrier',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) => (r.carrier != null && r.carrier !== '' ? String(r.carrier) : '-'),
    },
    {
      title: t('app.kuaizhizao.deliveryNote.col.trackingNumber'),
      dataIndex: 'tracking_number',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: true,
      render: (_, r) =>
        r.tracking_number != null && r.tracking_number !== '' ? String(r.tracking_number) : '-',
    },
    {
      title: t('app.kuaizhizao.deliveryNote.col.plannedDelivery'),
      dataIndex: 'planned_delivery_date',
      width: 132,
      minWidth: 132,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      valueType: 'date',
    },
    {
      title: t('app.kuaizhizao.deliveryNote.col.sentAt'),
      dataIndex: 'sent_at',
      width: 132,
      minWidth: 132,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      render: (_, r) => (r.sent_at ? formatDateTime(r.sent_at) : '-'),
    },
    ...buildDocumentAuditColumns<Record<string, unknown>>(t),
    ...deliveryNoticeCustomFieldColumns,
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.lifecycle'),
      dataIndex: 'lifecycle_stage',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const lc = getDeliveryNoticeLifecycle(record as Record<string, unknown>, t);
        return (
          <UniLifecycle
            percent={lc.percent}
            stageName={lc.stageName}
            status={lc.status}
            subStages={lc.subStages}
            showLabel
            showCircleTooltip={false}
            size="small"
          />
        );
      },
    },
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const moreItems = [
          ...(record.status === '待发送'
            ? [{ key: 'send', label: t('app.kuaizhizao.deliveryNote.action.send'), icon: <SendOutlined />, onClick: () => handleSend(record) }]
            : []),
          ...(record.status === '已发送'
            ? [{ key: 'sign', label: t('app.kuaizhizao.deliveryNote.action.sign'), icon: <CheckOutlined />, onClick: () => handleSign(record) }]
            : []),
        ];
        return (
          <Space>
            <Button {...rowActionKind('read')} onClick={() => handleDetail(record)} />
            {record.status === '待发送' && (
              <Button {...rowActionKind('update')} onClick={() => handleEdit(record)} />
            )}
            {moreItems.length > 0 && (
              <Dropdown menu={{ items: moreItems }} trigger={['click']}>
                <Button {...rowActionKind('display')} {...rowActionLabelKeep()} icon={<MoreOutlined />}>
                  {t('common.more')}
                </Button>
              </Dropdown>
            )}
          </Space>
        );
      },
    },
  ], WAREHOUSE_DOC_LIST_FIELD_RANK), [t, deliveryNoticeCustomFieldColumns]);

  const handleDetail = async (record: DeliveryNotice) => {
    setDetailDrawerVisible(true);
    setDetailLoading(true);
    setNoticeDetail(null);
    resetDeliveryNoticeDetailFieldValues();
    try {
      const detail = await deliveryNoticeApi.get(record.id!.toString());
      setNoticeDetail(detail as DeliveryNoticeDetail);
      if (record.id != null) {
        await loadDeliveryNoticeFieldValuesForDetail(record.id);
      }
    } catch {
      messageApi.error(t('app.kuaizhizao.deliveryNote.msg.loadDetailFailed'));
      setDetailDrawerVisible(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const loadEditingDeliveryNoticeForm = useCallback(
    async (noticeId: number) => {
      try {
        const detail = (await deliveryNoticeApi.get(String(noticeId))) as DeliveryNoticeDetail;
        const items = (detail.items || []).map((it: any) => ({
          material_id: it.material_id,
          material_code: it.material_code || '',
          material_name: it.material_name || '',
          material_unit: it.material_unit || '',
          ...pickDocumentLineDualQuantityFields(it as Record<string, unknown>),
          notice_quantity: Number(it.notice_quantity) || 0,
          unit_price: Number(it.unit_price) || 0,
          delivery_item_id: it.delivery_item_id,
        }));
        const fieldFormValues = await loadDeliveryNoticeFormFieldValues(noticeId);
        formRef.current?.setFieldsValue({
          sales_delivery_id: detail.sales_delivery_id,
          sales_delivery_code: detail.sales_delivery_code,
          sales_order_id: detail.sales_order_id,
          sales_order_code: detail.sales_order_code,
          customer_id: detail.customer_id,
          customer_name: detail.customer_name,
          customer_contact: detail.customer_contact,
          customer_phone: detail.customer_phone,
          planned_delivery_date: detail.planned_delivery_date ? dayjs(detail.planned_delivery_date) : undefined,
          carrier: detail.carrier,
          tracking_number: detail.tracking_number,
          shipping_address: detail.shipping_address,
          notes: detail.notes,
          attachments: mapAttachmentsToUploadList(detail.attachments),
          items: items.length > 0 ? items : [defaultDeliveryItem],
          ...fieldFormValues,
        });
      } catch {
        messageApi.error(t('app.kuaizhizao.deliveryNote.msg.loadEditFailed'));
        leaveDeliveryNoteFormPage();
      }
    },
    [leaveDeliveryNoteFormPage, loadDeliveryNoticeFormFieldValues, messageApi, t],
  );

  const handleEdit = (record: DeliveryNotice) => {
    const id = Number(record.id);
    if (!(id > 0)) return;
    navigate(deliveryNoteEditPath(id));
  };

  const executeSend = async (record: DeliveryNotice) => {
    try {
      await deliveryNoticeApi.send(record.id!.toString());
      messageApi.success(t('app.kuaizhizao.deliveryNote.msg.sendSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('app.kuaizhizao.deliveryNote.msg.sendFailed'));
    }
  };

  const handleSend = (record: DeliveryNotice) => {
    getAntdModal().confirm({
      title: t('app.kuaizhizao.deliveryNote.msg.sendTitle'),
      content: t('app.kuaizhizao.deliveryNote.msg.sendContent', { code: record.notice_code }),
      onOk: () => executeSend(record),
    });
  };

  const executeSign = async (record: DeliveryNotice) => {
    try {
      await deliveryNoticeApi.sign(record.id!.toString(), {
        notes: t('app.kuaizhizao.deliveryNote.msg.signDefaultNote'),
      });
      messageApi.success(t('app.kuaizhizao.deliveryNote.msg.signSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('app.kuaizhizao.deliveryNote.msg.signFailed'));
    }
  };

  const handleSign = (record: DeliveryNotice) => {
    getAntdModal().confirm({
      title: t('app.kuaizhizao.deliveryNote.msg.signTitle'),
      content: t('app.kuaizhizao.deliveryNote.msg.signContent', { code: record.notice_code }),
      onOk: () => executeSign(record),
    });
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    if (keys.length === 0) return;
    try {
      for (const k of keys) {
        await deliveryNoticeApi.delete(String(k));
      }
      messageApi.success(t('app.kuaizhizao.deliveryNote.msg.batchDeleteSuccess', { count: keys.length }));
      setSelectedRowKeys([]);
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaizhizao.deliveryNote.msg.batchDeleteFailed'));
    }
  };

  const handleSyncConfirm = async (rows: Record<string, any>[]) => {
    try {
      let successCount = 0;
      for (const row of rows) {
        const payload = {
          customer_id: row.customer_id ?? row.customerId,
          customer_name: row.customer_name || row.customerName,
          planned_delivery_date: row.planned_delivery_date || row.plannedDeliveryDate,
          status: row.status || '待发送',
          items: Array.isArray(row.items) ? row.items : [],
        };
        await deliveryNoticeApi.create(payload);
        successCount += 1;
      }
      messageApi.success(t('app.kuaizhizao.deliveryNote.msg.syncSuccess', { count: successCount }));
      invalidateMenuBadgeCounts();

      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaizhizao.deliveryNote.msg.syncFailed'));
    }
  };

  const handlePrintCertificate = async (record: DeliveryNotice) => {
    if (!record.id) return;
    try {
      const res = await resolveDeliveryNoticeQualityCertificates(record.id);
      const certs = res?.certificates ?? [];
      if (!certs.length) {
        messageApi.warning(t('app.kuaizhizao.deliveryNote.msg.noCertificate'));
        return;
      }
      const first = certs[0];
      openPrint({
        documentType: 'product_quality_certificate',
        documentId: first.inspection_id,
        title: t('app.kuaizhizao.deliveryNote.msg.printCertificateTitle'),
      });
      if (certs.length > 1) {
        messageApi.info(
          t('app.kuaizhizao.deliveryNote.msg.multipleCertificates', {
            count: certs.length,
            name: first.material_name || first.release_certificate || '',
          }),
        );
      }
    } catch (e: any) {
      messageApi.error(e?.message || t('app.kuaizhizao.deliveryNote.msg.resolveCertificateFailed'));
    }
  };

  const handlePrint = (record: DeliveryNotice) => {
    if (!record.id) return;
    openPrint({ documentType: 'delivery_notice', documentId: record.id });
  };

  const listRowsRef = useRef<Map<string, DeliveryNotice>>(new Map());
  const isDeliveryNoticePrintable = (record: DeliveryNotice) => !!record.id;

  const selectedDeliveryNoticeForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => listRowsRef.current.get(String(key)))
        .filter((row): row is DeliveryNotice => row != null),
    [selectedRowKeys],
  );

  const canToolbarPrint =
    selectedRowKeys.length === 1 &&
    !!selectedDeliveryNoticeForBatch[0] &&
    isDeliveryNoticePrintable(selectedDeliveryNoticeForBatch[0]);

  const canToolbarPrintCertificate =
    canToolbarPrint && canPrintQualityCertificate;

  const selectedDeliveryNoticeForPush = useMemo(
    () => (selectedRowKeys.length === 1 ? selectedDeliveryNoticeForBatch[0] : undefined),
    [selectedDeliveryNoticeForBatch, selectedRowKeys.length],
  );

  const canPushFreightOrderToolbar = useMemo(() => {
    if (!selectedDeliveryNoticeForPush || !freightOrderPerms.canCreate) return false;
    return selectedDeliveryNoticeForPush.capabilities?.push_freight_order?.allowed === true;
  }, [freightOrderPerms.canCreate, selectedDeliveryNoticeForPush]);

  const handlePushToFreightOrder = useCallback(
    async (records: DeliveryNotice[]) => {
      const ids = records
        .map((row) => Number(row.id))
        .filter((id) => Number.isFinite(id) && id > 0);
      if (!ids.length) return;
      try {
        const res = await deliveryNoticeApi.pushToFreightOrders(ids);
        messageApi.success(res.message || t('app.kuaizhizao.deliveryNote.msg.pushFreightSuccess'));
        setSelectedRowKeys([]);
        invalidateMenuBadgeCounts();
        actionRef.current?.reload();
      } catch (error: unknown) {
        messageApi.error(
          getApiErrorMessage(error, t('app.kuaizhizao.deliveryNote.msg.pushFreightFailed')),
        );
      }
    },
    [invalidateMenuBadgeCounts, messageApi, t],
  );

  const toolbarPushMenuItems = useMemo(
    () =>
      buildUniPushMenuItems([
        {
          key: 'push-freight-order',
          label: t('app.kuaizhizao.deliveryNote.action.pushFreightOrder'),
          disabled: !canPushFreightOrderToolbar,
          title:
            selectedDeliveryNoticeForPush && !canPushFreightOrderToolbar
              ? !freightOrderPerms.canCreate
                ? t('app.kuaizhizao.deliveryNote.msg.pushFreightNoPermission')
                : deliveryNoticeCapabilityReasonMessage(
                    selectedDeliveryNoticeForPush.capabilities?.push_freight_order?.reason,
                    t,
                  )
              : undefined,
          onClick: () => {
            if (selectedDeliveryNoticeForPush && canPushFreightOrderToolbar) {
              void handlePushToFreightOrder([selectedDeliveryNoticeForPush]);
            }
          },
          targetDocumentType: 'freight_order',
        },
      ]),
    [
      canPushFreightOrderToolbar,
      freightOrderPerms.canCreate,
      handlePushToFreightOrder,
      selectedDeliveryNoticeForPush,
      t,
    ],
  );

  const deliveryNoticeToolbarPushDisabledReason = useMemo(() => {
    const base = buildUniPushToolbarDisabledReason(t, {
      selectedCount: selectedRowKeys.length,
      hasSelectedRecord: !!selectedDeliveryNoticeForPush,
    });
    if (base) return base;
    if (!freightOrderPerms.canCreate) {
      return t('app.kuaizhizao.deliveryNote.msg.pushFreightNoPermission');
    }
    if (
      selectedDeliveryNoticeForPush &&
      selectedDeliveryNoticeForPush.capabilities?.push_freight_order?.allowed !== true
    ) {
      return (
        deliveryNoticeCapabilityReasonMessage(
          selectedDeliveryNoticeForPush.capabilities?.push_freight_order?.reason,
          t,
        ) || t('app.kuaizhizao.deliveryNote.msg.pushFreightNotAllowed')
      );
    }
    return undefined;
  }, [
    freightOrderPerms.canCreate,
    selectedDeliveryNoticeForPush,
    selectedRowKeys.length,
    t,
  ]);

  /** 参考销售订单：先打开弹窗，再执行其他逻辑 */
  const handleCreate = () => {
    navigate(deliveryNoteCreatePath());
  };

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      return;
    }
    if (!isCreatePage) return;
    const initKey = 'create';
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    resetDeliveryNoticeFormFieldValues();
    formRef.current?.resetFields();
    formRef.current?.setFieldsValue({ items: [defaultDeliveryItem] });
  }, [isCreatePage, isFormPage, resetDeliveryNoticeFormFieldValues]);

  useEffect(() => {
    if (!isEditPage || !editRouteId) return;
    const gen = ++editLoadGenRef.current;
    void (async () => {
      await loadEditingDeliveryNoticeForm(editRouteId);
      if (gen !== editLoadGenRef.current) return;
    })();
  }, [editRouteId, isEditPage, loadEditingDeliveryNoticeForm]);

  useNewShortcut(handleCreate);
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.deliveryNote.create')),
    [t],
  );

  const isPullLineSelectable = useCallback(
    (record: { remaining_quantity?: number }) => Number(record.remaining_quantity ?? 0) > 0,
    [],
  );

  const pullDocumentScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromSalesDeliveryQuery = useUniPullQuery<DeliveryNoticePullLine>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullDocumentScopeOptions,
    defaultScope: 'pullable',
    onOpen: () => {
      pullSourceDeliveryIdRef.current = undefined;
      setPullSourceDeliveryId(undefined);
      void warehouseApi.salesDelivery.list({ skip: 0, limit: 100 })
        .then((res: { items?: Array<{ id?: number; delivery_code?: string }>; data?: Array<{ id?: number; delivery_code?: string }> }) => {
          const rows = res?.items ?? res?.data ?? [];
          setPullSourceDeliveryOptions(
            rows
              .filter((row) => row.id != null && row.delivery_code)
              .map((row) => ({ value: row.id!, label: String(row.delivery_code) })),
          );
        })
        .catch((error: unknown) => {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.deliveryNote.pull.loadSourceFailed')));
          setPullSourceDeliveryOptions([]);
        });
    },
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const listRes = await deliveryNoticeApi.listSalesDeliveryPullLines({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          keyword: keyword.trim() || undefined,
          sales_delivery_id: pullSourceDeliveryIdRef.current,
          pullable_only: isPullableScope(scope),
        });
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.deliveryNote.msg.loadListFailed')));
        return { data: [], total: 0 };
      }
    },
    isRowDisabled: (record) => !isPullLineSelectable(record),
    onConfirm: async (_keys, rows) => {
      const selectedIds = rows
        .filter((row) => isPullLineSelectable(row))
        .map((row) => Number(row.id))
        .filter((id) => id > 0);
      if (!selectedIds.length) {
        messageApi.warning(t('app.kuaizhizao.deliveryNote.pull.selectLinesFirst'));
        return;
      }
      try {
        const res = await deliveryNoticeApi.pullFromSalesDeliveryItems(selectedIds);
        messageApi.success(
          res.message ||
            t('app.kuaizhizao.shipmentNotice.createFromSourceSuccess', {
              source: pullFromSalesDeliveryAction.sourceLabel,
              target: pullFromSalesDeliveryAction.targetLabel,
            }),
        );
        pullFromSalesDeliveryQuery.closeModal();
        invalidateMenuBadgeCounts();
    actionRef.current?.reload();
      } catch (error: unknown) {
        messageApi.error(
          getApiErrorMessage(
            error,
            t('app.kuaizhizao.shipmentNotice.createFromSourceFailed', {
              source: pullFromSalesDeliveryAction.sourceLabel,
              target: pullFromSalesDeliveryAction.targetLabel,
            }),
          ),
        );
      }
    },
  });

  const handleCreateSubmit = async (values: any) => {
    const { standardValues, customData } = extractDeliveryNoticeFormValues(values);
    const validItems = (standardValues.items ?? []).filter((it: any) => it.material_id && (Number(it.notice_quantity) || 0) > 0);
    if (!validItems.length) {
      messageApi.error(t('app.kuaizhizao.deliveryNote.msg.needValidLines'));
      throw new Error(t('app.kuaizhizao.deliveryNote.msg.needValidLines'));
    }
    const cust = customerList.find((c: any) => (c.id ?? c.customer_id) === standardValues.customer_id);
    if (!cust) {
      messageApi.error(t('app.kuaizhizao.deliveryNote.msg.selectCustomer'));
      throw new Error(t('app.kuaizhizao.deliveryNote.msg.selectCustomer'));
    }
    try {
      const created = await deliveryNoticeApi.create({
        customer_id: standardValues.customer_id,
        customer_name: cust.name || cust.customer_name || cust.code,
        customer_contact: standardValues.customer_contact,
        customer_phone: standardValues.customer_phone,
        sales_delivery_id: standardValues.sales_delivery_id,
        sales_delivery_code: standardValues.sales_delivery_code,
        sales_order_id: standardValues.sales_order_id,
        sales_order_code: standardValues.sales_order_code,
        planned_delivery_date: standardValues.planned_delivery_date ? formatDateTime(standardValues.planned_delivery_date, 'YYYY-MM-DD') : undefined,
        carrier: standardValues.carrier,
        tracking_number: standardValues.tracking_number,
        shipping_address: standardValues.shipping_address,
        notes: standardValues.notes,
        attachments: normalizeDocumentAttachments(standardValues.attachments),
        items: validItems.map((it: any) => ({
          material_id: it.material_id,
          material_code: it.material_code || '',
          material_name: it.material_name || '',
          material_unit: it.material_unit || '',
          ...pickDocumentLineDualQuantityFields(it as Record<string, unknown>),
        notice_quantity: Number(it.notice_quantity) || 0,
          unit_price: Number(it.unit_price) || 0,
          total_amount: computeSimpleDocumentLineTotal(
            Number(it.notice_quantity) || 0,
            Number(it.unit_price) || 0,
          ),
          ...(it.delivery_item_id != null && Number(it.delivery_item_id) > 0
            ? { delivery_item_id: Number(it.delivery_item_id) }
            : {}),
        })),
      });
      const recordId = Number((created as { id?: number })?.id ?? 0);
      if (recordId > 0) {
        await saveDeliveryNoticeCustomFieldValues(recordId, customData);
      }
      messageApi.success(t('common.createSuccess'));
      resetDeliveryNoticeFormFieldValues();
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      leaveDeliveryNoteFormPage();
    } catch (error: any) {
      messageApi.error(error.message || t('common.createFailed'));
      throw error;
    }
  };

  const handleEditSubmit = async (values: any) => {
    if (!editingDeliveryNoticeId) return;
    const { standardValues, customData } = extractDeliveryNoticeFormValues(values);
    const validItems = (standardValues.items ?? []).filter((it: any) => it.material_id && (Number(it.notice_quantity) || 0) > 0);
    if (!validItems.length) {
      messageApi.error(t('app.kuaizhizao.deliveryNote.msg.needValidLines'));
      throw new Error(t('app.kuaizhizao.deliveryNote.msg.needValidLines'));
    }
    const cust = customerList.find((c: any) => (c.id ?? c.customer_id) === standardValues.customer_id);
    try {
      await deliveryNoticeApi.update(editingDeliveryNoticeId.toString(), {
        customer_id: standardValues.customer_id,
        customer_name: cust?.name || cust?.customer_name || standardValues.customer_name,
        customer_contact: standardValues.customer_contact,
        customer_phone: standardValues.customer_phone,
        sales_delivery_id: standardValues.sales_delivery_id,
        sales_delivery_code: standardValues.sales_delivery_code,
        sales_order_id: standardValues.sales_order_id,
        sales_order_code: standardValues.sales_order_code,
        planned_delivery_date: standardValues.planned_delivery_date ? formatDateTime(standardValues.planned_delivery_date, 'YYYY-MM-DD') : undefined,
        carrier: standardValues.carrier,
        tracking_number: standardValues.tracking_number,
        shipping_address: standardValues.shipping_address,
        notes: standardValues.notes,
        attachments: normalizeDocumentAttachments(standardValues.attachments),
        items: validItems.map((it: any) => ({
          material_id: it.material_id,
          material_code: it.material_code || '',
          material_name: it.material_name || '',
          material_unit: it.material_unit || '',
          ...pickDocumentLineDualQuantityFields(it as Record<string, unknown>),
        notice_quantity: Number(it.notice_quantity) || 0,
          unit_price: Number(it.unit_price) || 0,
          total_amount: computeSimpleDocumentLineTotal(
            Number(it.notice_quantity) || 0,
            Number(it.unit_price) || 0,
          ),
          ...(it.delivery_item_id != null && Number(it.delivery_item_id) > 0
            ? { delivery_item_id: Number(it.delivery_item_id) }
            : {}),
        })),
      });
      await saveDeliveryNoticeCustomFieldValues(editingDeliveryNoticeId, customData);
      messageApi.success(t('common.updateSuccess'));
      resetDeliveryNoticeFormFieldValues();
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      leaveDeliveryNoteFormPage();
    } catch (error: any) {
      messageApi.error(error.message || t('common.updateFailed'));
      throw error;
    }
  };

  const pullModalColumns = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.deliveryNote.col.salesDeliveryCode'),
        dataIndex: 'delivery_code',
        width: 168,
        ellipsis: true,
      },
      {
        title: t('app.kuaizhizao.salesOrder.materialName'),
        dataIndex: 'material_name',
        ellipsis: true,
        render: (_: unknown, record: DeliveryNoticePullLine) => (
          <MaterialStackedCell
            material_name={record.material_name}
            material_code={record.material_code}
            material_spec={record.material_spec}
          />
        ),
      },
      {
        title: t('common.quantity'),
        dataIndex: 'suggested_quantity',
        width: 100,
        align: 'right' as const,
        render: (v: number) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesOrder.colShippedQty'),
        dataIndex: 'pushed_quantity',
        width: 100,
        align: 'right' as const,
        render: (v: number) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.salesOrder.colShippableQty'),
        dataIndex: 'remaining_quantity',
        width: 100,
        align: 'right' as const,
        render: (v: number) => formatQuantity(v),
      },
      {
        title: t('app.kuaizhizao.deliveryNote.field.customer'),
        dataIndex: 'customer_name',
        width: 140,
        ellipsis: true,
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.pull.colOutboundDate'),
        dataIndex: 'required_date',
        width: 112,
        render: (v: string) => (v ? formatBusinessDateOnly(v) : '-'),
      },
      {
        title: t('app.kuaizhizao.deliveryNote.pull.gateStatus'),
        key: 'convert_status',
        width: 100,
        align: 'center' as const,
        render: (_: unknown, record: DeliveryNoticePullLine) =>
          renderPullCapabilityTag(
            Number(record.remaining_quantity ?? 0) > 0,
            t('app.kuaizhizao.deliveryNote.pull.canCreate'),
            t('app.kuaizhizao.purchaseRequisition.pull.cannotCreate'),
          ),
      },
    ],
    [t],
  );

  const renderForm = (activeFormRef: React.RefObject<any>, onFinish: (values: any) => Promise<void>) => (
    <>
      <Row gutter={16}>
        <Col span={12}>
          <ProFormItem name="customer_id" label={t('app.kuaizhizao.deliveryNote.field.customer')} rules={[{ required: true }]}>
            <Select
              placeholder={t('app.kuaizhizao.deliveryNote.field.selectCustomer')}
              options={customerList.map((c: any) => ({ value: c.id ?? c.customer_id, label: c.name || c.customer_name || c.code }))}
              onChange={(v) => {
                const cust = customerList.find((x: any) => (x.id ?? x.customer_id) === v);
                if (cust) activeFormRef.current?.setFieldsValue({ customer_name: cust.name || cust.customer_name, customer_contact: cust.contact, customer_phone: cust.phone });
              }}
            />
          </ProFormItem>
        </Col>
        <Col span={12}>
          <ProFormItem name="customer_contact" label={t('app.kuaizhizao.deliveryNote.field.contact')}>
            <Input placeholder={t('app.kuaizhizao.deliveryNote.field.contact')} />
          </ProFormItem>
        </Col>
      </Row>
      <Row gutter={16}>
        <Col span={12}>
          <ProFormItem name="customer_phone" label={t('app.kuaizhizao.deliveryNote.field.phone')}>
            <Input placeholder={t('app.kuaizhizao.deliveryNote.field.phone')} />
          </ProFormItem>
        </Col>
        <Col span={12} />
      </Row>
      <Row gutter={16}>
        <Col span={12}>
          <ProFormSelect
            name="sales_delivery_id"
            label={t('app.kuaizhizao.deliveryNote.field.linkedSalesDelivery')}
            placeholder={t('app.kuaizhizao.deliveryNote.field.linkedSalesDeliveryPlaceholder')}
            allowClear
            showSearch
            debounceTime={300}
            fieldProps={{ optionFilterProp: 'label' }}
            request={async () => {
              try {
                const res = await warehouseApi.salesDelivery.list({ limit: 200, skip: 0 });
                const list = (res as { items?: unknown[] })?.items ?? [];
                return (list as any[]).map((d: any) => ({
                  label: `${d.delivery_code || d.code || '#' + d.id}${d.customer_name ? ' - ' + d.customer_name : ''}`,
                  value: d.id,
                }));
              } catch {
                return [];
              }
            }}
            onChange={async (val) => {
              if (val == null || val === '') {
                activeFormRef.current?.setFieldsValue({
                  sales_delivery_code: undefined,
                });
                return;
              }
              try {
                const d: any = await warehouseApi.salesDelivery.get(String(val));
                activeFormRef.current?.setFieldsValue({
                  sales_delivery_code: d.delivery_code ?? d.code,
                  sales_order_id: d.sales_order_id,
                  sales_order_code: d.sales_order_code,
                });
              } catch {
                /* ignore */
              }
            }}
          />
        </Col>
        <Col span={12}>
          <ProFormSelect
            name="sales_order_id"
            label={t('app.kuaizhizao.deliveryNote.field.linkedSalesOrder')}
            placeholder={t('app.kuaizhizao.deliveryNote.field.linkedSalesOrderPlaceholder')}
            allowClear
            showSearch
            debounceTime={300}
            fieldProps={{ optionFilterProp: 'label' }}
            request={async ({ keyWords }) => {
              try {
                const r = await listSalesOrders({
                  limit: 100,
                  skip: 0,
                  keyword: keyWords || undefined,
                  view: 'options',
                });
                return (r.data || []).map((o: any) => ({
                  label: `${o.order_code || o.id}${o.customer_name ? ' - ' + o.customer_name : ''}`,
                  value: o.id,
                }));
              } catch {
                return [];
              }
            }}
            onChange={async (val) => {
              if (val == null || val === '') {
                activeFormRef.current?.setFieldsValue({ sales_order_code: undefined });
                return;
              }
              try {
                const o = await getSalesOrder(Number(val), false, false);
                activeFormRef.current?.setFieldsValue({ sales_order_code: o.order_code });
              } catch {
                /* ignore */
              }
            }}
          />
        </Col>
      </Row>
      <ProFormText name="sales_delivery_code" hidden />
      <ProFormText name="sales_order_code" hidden />
      <Row gutter={16}>
        <Col span={12}>
          <ProFormItem name="planned_delivery_date" label={t('app.kuaizhizao.deliveryNote.field.plannedDeliveryDate')}>
            <FutureDatePicker getForm={() => activeFormRef.current} t={t} style={{ width: '100%' }} />
          </ProFormItem>
        </Col>
        <Col span={12}>
          <ProFormItem name="carrier" label={t('app.kuaizhizao.deliveryNote.field.carrier')}>
            <Input placeholder={t('app.kuaizhizao.deliveryNote.field.carrierPlaceholder')} />
          </ProFormItem>
        </Col>
      </Row>
      <Row gutter={16}>
        <Col span={12}>
          <ProFormItem name="tracking_number" label={t('app.kuaizhizao.deliveryNote.field.trackingNumber')}>
            <Input placeholder={t('app.kuaizhizao.deliveryNote.field.trackingPlaceholder')} />
          </ProFormItem>
        </Col>
        <Col span={12} />
      </Row>
      <Row gutter={16}>
        <Col span={12}>
          <ProFormItem name="shipping_address" label={t('app.kuaizhizao.deliveryNote.field.shippingAddress')}>
            <Input.TextArea rows={2} placeholder={t('app.kuaizhizao.deliveryNote.field.shippingAddress')} />
          </ProFormItem>
        </Col>
        <Col span={12} />
      </Row>
      <div className="uni-table-detail" style={{ width: '100%' }}>
        <UniTableDetailHeader title={t('app.kuaizhizao.warehouseOutbound.section.lines')} required />
        <AntForm.Item name="items" noStyle rules={[{ type: 'array', min: 1, message: t('app.kuaizhizao.deliveryNote.msg.needValidLines') }]}>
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
                            <UniMaterialSelect
                              name={[index, 'material_id']}
                              label=""
                              placeholder={t('app.kuaizhizao.warehouseOutbound.field.selectMaterial')}
                              required
                              size="small"
                              listFieldKey={index}
                              listFieldName="items"
                              fillMapping={{
                                material_code: 'mainCode',
                                material_name: 'name',
                              }}
                              onChange={(_val, material) => {
                                if (!material || !activeFormRef.current) return;
                                activeFormRef.current.setFieldValue(
                                  ['items', index, 'material_unit'],
                                  resolveMaterialScenarioUnit(material, 'sale'),
                                );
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
                ...buildDocumentLineDualQuantityPairColumns({
                  t,
                  getForm: () => activeFormRef.current,
                  quantityField: 'notice_quantity',
                  unitField: 'material_unit',
                  scenario: 'sale',
                  quantityPrecision: quantityDecimals,
                  width: 168,
                  columnSpread: { align: 'right' as const },
                }),
                {
                  title: t('app.kuaizhizao.warehouseOutbound.field.unitPrice'),
                  dataIndex: 'unit_price',
                  width: 100,
                  align: 'right' as const,
                  render: (_: any, __: any, index: number) => (
                    <AntForm.Item name={[index, 'unit_price']} style={{ margin: 0 }}>
                      <InputNumber placeholder="0" min={0} precision={priceDecimals} style={{ width: '100%' }} size="small" />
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
                          <Button type="dashed" icon={<PlusOutlined />} style={{ flex: 1, minWidth: 120 }} onClick={() => add(defaultDeliveryItem)}>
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
        </AntForm.Item>
      </div>
      <DeliveryNoticeFormSummary />
      <CustomFieldsFormSection
        customFields={deliveryNoticeFormCustomFields}
        customFieldValues={deliveryNoticeFormCustomFieldValues}
        gridColumns={2}
      />
      <DocumentAttachmentsField category="delivery_notice_attachments" />
      <ProFormTextArea name="notes" label={t('common.remark')} placeholder={t('app.kuaizhizao.warehouseOutbound.field.optional')} fieldProps={{ rows: 2 }} />
    </>
  );

  const deliveryNoteFormPageHeader = (
    <>
      <Space align="center">
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveDeliveryNoteFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {isCreatePage
            ? t('app.kuaizhizao.menu.warehouse-management.delivery-notes.new')
            : t('app.kuaizhizao.menu.warehouse-management.delivery-notes.edit')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveDeliveryNoteFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
        primaryCreateLabel={t('app.kuaizhizao.deliveryNote.create')}
        primarySaveLabel={t('components.layoutTemplates.formModal.submitUpdate')}
      />
    </>
  );

  useSubmitShortcut(() => void formRef.current?.submit?.(), isFormPage);

  if (isFormPage) {
    return (
      <>
        <DocumentFormPageLayout header={deliveryNoteFormPageHeader}>
          <Spin spinning={formSubmitting}>
            <div className="form-modal-content-inner">
              <ProForm
                formRef={formRef}
                layout="vertical"
                grid={false}
                submitter={false}
                onFinish={async (values) => {
                  setFormSubmitting(true);
                  try {
                    if (isCreatePage) await handleCreateSubmit(values);
                    else await handleEditSubmit(values);
                  } finally {
                    setFormSubmitting(false);
                  }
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
                {renderForm(formRef, isCreatePage ? handleCreateSubmit : handleEditSubmit)}
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
        <UniMaterialBatchPicker
          open={materialPickerOpen}
          onCancel={() => setMaterialPickerOpen(false)}
          onConfirm={appendDeliveryNoteItemsFromMaterials}
        />
        {PrintModal}
      </>
    );
  }

  return (
    <>
      <ListPageTemplate>
        <UniTable
          headerTitle={t('app.kuaizhizao.deliveryNote.title')}
          columnPersistenceId="apps.kuaizhizao.pages.warehouse-management.delivery-notes-width-v4"
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch={true}
          pinnedTabsField={WAREHOUSE_DOC_PINNED_STATUS_FIELD}
          skipFuzzyPinyinClientFilter
          showCreateButton={false}
          createButtonText={createButtonLabel}
          onCreate={handleCreate}
          onTableDataChange={(rows) => {
            const next = new Map<string, DeliveryNotice>();
            for (const row of rows) {
              if (row.id != null) next.set(String(row.id), row);
            }
            listRowsRef.current = next;
          }}
          toolBarRender={() => [
            <UniPullCreateToolbar
              key="create-delivery-note-with-pull"
              compactKey="create-delivery-note-with-pull"
              createIcon={<PlusOutlined />}
              createLabel={createButtonLabel}
              onCreate={handleCreate}
              menuItems={buildKuaizhizaoPullCreateMenuItems(t, [
                {
                  key: 'pull-from-sales-delivery',
                  actionKey: 'delivery_note.pull_from_sales_delivery',
                  onClick: () => {
                    pullFromSalesDeliveryQuery.openModal();
                  },
                },
              ])}
            />,
            <UniPushToolbarButton
              key={`delivery-note-push-freight-${selectedDeliveryNoticeForPush?.id ?? 'none'}`}
              menuItems={toolbarPushMenuItems}
              disabled={selectedRowKeys.length !== 1 || !selectedDeliveryNoticeForPush}
              disabledReason={deliveryNoticeToolbarPushDisabledReason}
              sourceDocument={
                selectedDeliveryNoticeForPush?.id
                  ? { type: 'delivery_notice', id: Number(selectedDeliveryNoticeForPush.id) }
                  : null
              }
              pushTargets={{ 'push-freight-order': 'freight_order' }}
            />,
          ]}
          enableRowSelection
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          showDeleteButton
          deleteButtonText={t('common.delete')}
          onDelete={handleBatchDelete}
          deleteConfirmTitle={(count) => t('app.kuaizhizao.deliveryNote.msg.deleteConfirm', { count })}
          showImportButton={false}
          showExportButton
          rightToolBarActionsBeforeExport={
            canPrintQualityCertificate
              ? [
                  <Button
                    key="delivery-note-toolbar-print-certificate"
                    icon={<SafetyCertificateOutlined />}
                    disabled={!canToolbarPrintCertificate}
                    onClick={() => {
                      const row = selectedDeliveryNoticeForBatch[0];
                      if (row) void handlePrintCertificate(row);
                    }}
                  >
                    {t('app.kuaizhizao.deliveryNote.action.printCertificate')}
                  </Button>,
                ]
              : undefined
          }
          showPrintButton
          printButtonDisabled={!canToolbarPrint}
          printButtonText={t('components.uniAction.print')}
          onPrint={() => {
            const row = selectedDeliveryNoticeForBatch[0];
            if (row) handlePrint(row);
          }}
          onExport={async (type, keys, pageData) => {
            try {
              const loadAll = async () => {
                const rows = await fetchAllListItems((p) =>
                  deliveryNoticeApi.list({ ...resolveDeliveryNoticeListParams({}), ...p }),
                );
                return enrichDeliveryNoticeRecordsWithCustomFields(rows);
              };
              const headers = await resolveWarehouseListExportHeaders(
                type,
                keys,
                pageData as DeliveryNotice[] | undefined,
                listRowsRef.current,
                loadAll,
              );
              if (headers.length === 0) {
                messageApi.warning(t('common.exportNoData'));
                return;
              }
              const enriched = await enrichDeliveryNoticesForExport(
                headers as Array<Record<string, unknown>>,
              );
              let flatRows = flattenDeliveryNoticesForExport(enriched);
              if (type === 'selected' && keys?.length) {
                flatRows = filterWarehouseFlatRowsByExportKeys(flatRows, keys);
              }
              await exportDeliveryNoticeLinesXlsx(
                flatRows,
                `delivery-notes-lines-${todaySiteDateString()}.xlsx`,
                t,
              );
              messageApi.success(t('common.exportSuccess', { count: flatRows.length }));
            } catch (error: unknown) {
              messageApi.error((error as { message?: string })?.message || t('common.exportFailed'));
            }
          }}
          showSyncButton
          onSync={() => setSyncModalVisible(true)}
          request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
            try {
              const listParams = resolveDeliveryNoticeListParams(searchFormValues, sort);
              const response = await deliveryNoticeApi.list({
                skip: ((params.current || 1) - 1) * (params.pageSize || 20),
                limit: params.pageSize || 20,
                ...listParams,
              });
              const { data: raw, total } = normalizeWarehouseListResponse(response);
              const data = meta?.purpose === 'prefetch'
                ? raw
                : await enrichDeliveryNoticeRecordsWithCustomFields(raw);
              return { data, success: true, total };
            } catch {
              messageApi.error(t('app.kuaizhizao.deliveryNote.msg.loadListFailed'));
              return { data: [], success: false, total: 0 };
            }
          }}
        />
      </ListPageTemplate>

      <UniPullQueryModal<DeliveryNoticePullLine>
        open={pullFromSalesDeliveryQuery.open}
        title={pullFromSalesDeliveryAction.label}
        onCancel={pullFromSalesDeliveryQuery.closeModal}
        onOk={pullFromSalesDeliveryQuery.handleConfirm}
        rowKey="id"
        columns={pullModalColumns}
        dataSource={pullFromSalesDeliveryQuery.dataSource}
        loading={pullFromSalesDeliveryQuery.loading}
        confirmLoading={pullFromSalesDeliveryQuery.confirmLoading}
        selectionType={pullFromSalesDeliveryQuery.selectionType}
        selectedRowKeys={pullFromSalesDeliveryQuery.selectedRowKeys}
        selectedRows={pullFromSalesDeliveryQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesDeliveryQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromSalesDeliveryQuery.isRowDisabled}
        searchDraft={pullFromSalesDeliveryQuery.searchDraft}
        onSearchDraftChange={pullFromSalesDeliveryQuery.setSearchDraft}
        onSearchApply={pullFromSalesDeliveryQuery.handleSearchApply}
        onSearchClear={pullFromSalesDeliveryQuery.handleSearchClear}
        appliedKeyword={pullFromSalesDeliveryQuery.appliedKeyword}
        searchPlaceholder={t('app.kuaizhizao.deliveryNote.pull.searchPlaceholder')}
        filterExtra={(
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t('app.kuaizhizao.deliveryNote.pull.sourceDocPlaceholder')}
            style={{ width: 220, flexShrink: 0 }}
            value={pullSourceDeliveryId}
            options={pullSourceDeliveryOptions}
            onChange={(value) => {
              const nextId = Number(value);
              const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
              pullSourceDeliveryIdRef.current = next;
              setPullSourceDeliveryId(next);
              pullFromSalesDeliveryQuery.handleSearchApply(
                pullFromSalesDeliveryQuery.appliedKeyword,
              );
            }}
          />
        )}
        getRowLabel={(row) =>
          [row.delivery_code, row.material_code].filter(Boolean).join(' ')
        }
        page={pullFromSalesDeliveryQuery.page}
        pageSize={pullFromSalesDeliveryQuery.pageSize}
        total={pullFromSalesDeliveryQuery.total}
        onPageChange={pullFromSalesDeliveryQuery.handlePageChange}
        scopeOptions={pullFromSalesDeliveryQuery.scopeOptions}
        scope={pullFromSalesDeliveryQuery.scope}
        onScopeChange={pullFromSalesDeliveryQuery.handleScopeChange}
        okText={t('app.kuaizhizao.deliveryNote.pull.ok')}
      />

      <DeliveryNoticeDetailDrawer
        open={detailDrawerVisible}
        loading={detailLoading}
        notice={noticeDetail}
        onClose={() => {
          setDetailDrawerVisible(false);
          setNoticeDetail(null);
          resetDeliveryNoticeDetailFieldValues();
        }}
        supplementary={
          noticeDetail &&
          hasCustomFieldsDetailContent(deliveryNoticeListCustomFields, deliveryNoticeDetailCustomFieldValues) ? (
            <CustomFieldsDetailSection
              customFields={deliveryNoticeListCustomFields}
              customFieldValues={deliveryNoticeDetailCustomFieldValues}
            />
          ) : undefined
        }
        extra={
          noticeDetail?.id != null ? (
            <Button onClick={() => void openLinkedFreightTracking()}>
              {t('app.kuaizhizao.logistics.action.openTracking')}
            </Button>
          ) : null
        }
      />



      <SyncFromDatasetModal
        open={syncModalVisible}
        onClose={() => setSyncModalVisible(false)}
        onConfirm={handleSyncConfirm}
        title={t('app.kuaizhizao.deliveryNote.syncTitle')}
      />

      {PrintModal}
    </>
  );
};

export default DeliveryNotesPage;
