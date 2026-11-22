import { formatQuantity, todaySiteDateString } from '../../../../../utils/format';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ProColumns } from '@ant-design/pro-components';
import { App, Popover, Select, Space, Tag, Typography } from 'antd';
import { WarningOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ListPageTemplate, type StatCard } from '../../../../../components/layout-templates';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { MaterialUnitLabel } from '../../../../../components/material-unit-label';
import { UniTable } from '../../../../../components/uni-table';
import {
  MaterialStackedCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import { StatusTag } from '../../../../../constants/statusBadges';
import { apiRequest } from '../../../../../services/api';
import { warehouseApi } from '../../../../master-data/services/warehouse';
import {
  formatInventoryLocationDisplay,
  resolveInventoryBatchLineListParams,
} from '../../../utils/warehouseListCore';
import { alignProColumns } from '../../sales-management/shared/documentFieldAlignment';
import { WAREHOUSE_DOC_LIST_FIELD_RANK } from '../shared/warehouseDocListFieldRank';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import { fetchAllCurrentPageItems } from '../../../../../utils/fetchAllListPages';

interface InTransitBreakdown {
  purchase_quantity: number;
  work_order_quantity: number;
  outsource_work_order_quantity: number;
}

interface BatchInventoryItem {
  id: number;
  material_id: number;
  material_code: string;
  material_name: string;
  material_spec?: string | null;
  brand?: string | null;
  texture?: string | null;
  model?: string | null;
  material_unit?: string | null;
  primary_unit?: string | null;
  secondary_unit?: string | null;
  primary_quantity: number;
  ledger_is_dual_unit?: boolean;
  ledger_has_auxiliary_unit?: boolean;
  secondary_quantity?: number | null;
  batch_no: string;
  serial_no?: string | null;
  production_date: string | null;
  shelf_life_days?: number | null;
  expiry_date: string | null;
  in_transit_quantity?: number;
  in_transit_breakdown?: InTransitBreakdown | null;
  alert_status?: string | null;
  alert_level?: string | null;
  alert_label?: string | null;
  alert_message?: string | null;
  supplier_batch_no: string | null;
  status: string;
  warehouse_id: number | null;
  warehouse_name: string | null;
  storage_area_name?: string | null;
  location_name?: string | null;
  location_code?: string | null;
}

/** 与即时库存一致：台账副单位/副数量是否展示 */
function inventoryRowShowsLedgerSecondary(row: BatchInventoryItem): boolean {
  if (row.ledger_is_dual_unit === true) {
    return true;
  }
  if (row.ledger_has_auxiliary_unit === true) {
    return true;
  }
  const primary = (row.primary_unit ?? row.material_unit ?? '').trim();
  const secondary = (row.secondary_unit ?? '').trim();
  return Boolean(secondary && primary && secondary !== primary);
}

interface WarehouseOption {
  id: number;
  name: string;
}

function InTransitPopoverContent({
  breakdown,
  t,
}: {
  breakdown?: InTransitBreakdown | null;
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  const rows = [
    {
      key: 'purchase',
      label: t('app.kuaizhizao.warehouseInventory.inTransitPurchase'),
      value: breakdown?.purchase_quantity ?? 0,
    },
    {
      key: 'work_order',
      label: t('app.kuaizhizao.warehouseInventory.inTransitWorkOrder'),
      value: breakdown?.work_order_quantity ?? 0,
    },
    {
      key: 'outsource',
      label: t('app.kuaizhizao.warehouseInventory.inTransitOutsource'),
      value: breakdown?.outsource_work_order_quantity ?? 0,
    },
  ];
  return (
    <div style={{ minWidth: 200, fontSize: 12 }}>
      <Typography.Text strong>{t('app.kuaizhizao.warehouseInventory.inTransitDetailTitle')}</Typography.Text>
      <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
        {rows.map((row) => (
          <li key={row.key}>
            {row.label}: <strong>{formatQuantity(row.value)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function renderInTransitCell(record: BatchInventoryItem, t: (key: string) => string) {
  const total = Number(record.in_transit_quantity ?? 0);
  if (!total) return '—';
  const breakdown = record.in_transit_breakdown;
  const hasDetail =
    breakdown &&
    (breakdown.purchase_quantity > 0 ||
      breakdown.work_order_quantity > 0 ||
      breakdown.outsource_work_order_quantity > 0);
  if (!hasDetail) return formatQuantity(total);
  return (
    <Popover content={<InTransitPopoverContent breakdown={breakdown} t={t} />} trigger="hover">
      <span style={{ cursor: 'help', borderBottom: '1px dashed var(--ant-color-text-secondary)' }}>
        {formatQuantity(total)}
      </span>
    </Popover>
  );
}

/** 与后端 format_batch_no_for_display 一致：不展示过账占位 DEFAULT */
const batchInventoryDateCellStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 22,
  lineHeight: '22px',
  gap: 6,
};

function formatBatchNoForDisplay(batchNo?: string | null): string {
  const bn = String(batchNo ?? '').trim();
  if (!bn || bn.toUpperCase() === 'DEFAULT') return '';
  return bn;
}

function renderAlertCell(record: BatchInventoryItem, t: (key: string) => string) {
  const status = record.alert_status || 'normal';
  const label = record.alert_label || t('app.kuaizhizao.warehouseInventory.alertNormal');
  let color: string | undefined;
  if (status === 'low_stock') color = record.alert_level === 'critical' ? 'error' : 'warning';
  else if (status === 'high_stock') color = 'orange';
  else if (status === 'expired') color = 'error';
  else if (status === 'normal') color = 'success';

  const tag = <StatusTag color={color}>{label}</StatusTag>;
  if (record.alert_message && status !== 'normal') {
    return (
      <Popover content={<Typography.Text style={{ fontSize: 12 }}>{record.alert_message}</Typography.Text>}>
        <span style={{ cursor: 'help' }}>{tag}</span>
      </Popover>
    );
  }
  return tag;
}

function renderBatchStockStatus(status: string) {
  let color: string = 'default';
  if (status === '已过期') color = 'error';
  else if (status === '无库存') color = 'warning';
  else if (status === '在库') color = 'success';
  return <StatusTag color={color}>{status}</StatusTag>;
}

const BatchInventoryQuery: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const [searchParams] = useSearchParams();
  const [includeExpired, setIncludeExpired] = useState(false);
  const [includeZeroStock, setIncludeZeroStock] = useState(true);
  const [agingBucket, setAgingBucket] = useState<'all' | 'expired' | '0-30' | '31-90' | '90+'>('all');
  const [warehouseFilter, setWarehouseFilter] = useState<'all' | number>('all');
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  // setState 后立刻 reload 时闭包仍是旧值；用 ref 保证请求参数与开关一致
  const includeExpiredRef = useRef(false);
  const includeZeroStockRef = useRef(true);
  const agingBucketRef = useRef(agingBucket);
  const warehouseFilterRef = useRef(warehouseFilter);
  includeExpiredRef.current = includeExpired;
  includeZeroStockRef.current = includeZeroStock;
  agingBucketRef.current = agingBucket;
  warehouseFilterRef.current = warehouseFilter;
  const lastQueryRef = useRef<Record<string, any>>({});
  const actionRef = useRef<any>(null);
  const [summary, setSummary] = useState({
    total_records: 0,
    total_primary_quantity: 0,
    in_stock_count: 0,
    zero_stock_count: 0,
    expired_count: 0,
    near_expiry_count: 0,
  });

  useEffect(() => {
    let cancelled = false;
    warehouseApi
      .list({ limit: 1000, is_active: true })
      .then((res: any) => {
        if (cancelled) return;
        const items = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
        setWarehouses(
          items
            .map((w: any) => ({
              id: Number(w.id ?? w.warehouse_id),
              name: String(w.name || '').trim(),
            }))
            .filter((w: WarehouseOption) => Number.isFinite(w.id) && w.id > 0 && w.name)
            .sort((a: WarehouseOption, b: WarehouseOption) => a.name.localeCompare(b.name, 'zh-CN')),
        );
      })
      .catch(() => {
        if (!cancelled) {
          messageApi.error(t('app.kuaizhizao.warehouseInventory.loadWarehousesFailed'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [messageApi, t]);

  const escapeCsv = (v: unknown) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const renderCell = (v: unknown) => {
    const s = String(v ?? '').trim();
    return s || '—';
  };

  const warehouseSelectOptions = useMemo(
    () => [
      { label: t('app.kuaizhizao.warehouseCommon.allWarehouses'), value: 'all' },
      ...warehouses.map((w) => ({ label: w.name, value: String(w.id) })),
    ],
    [t, warehouses],
  );

  const tableHeaderActions = useMemo(
    () => (
      <Space wrap>
        <ThemedSegmented
          surfaceBackground
          value={includeExpired ? 'show' : 'hide'}
          options={[
            { label: t('app.kuaizhizao.batchInventoryQuery.showExpiredBatches'), value: 'show' },
            { label: t('app.kuaizhizao.batchInventoryQuery.hideExpiredBatches'), value: 'hide' },
          ]}
          onChange={(v) => {
            const next = v === 'show';
            includeExpiredRef.current = next;
            setIncludeExpired(next);
    actionRef.current?.reload();
          }}
        />
        <ThemedSegmented
          surfaceBackground
          value={includeZeroStock ? 'show' : 'hide'}
          options={[
            { label: t('app.kuaizhizao.warehouseCommon.showZeroStock'), value: 'show' },
            { label: t('app.kuaizhizao.warehouseCommon.hideZeroStock'), value: 'hide' },
          ]}
          onChange={(v) => {
            const next = v === 'show';
            includeZeroStockRef.current = next;
            setIncludeZeroStock(next);
    actionRef.current?.reload();
          }}
        />
        <Select
          value={warehouseFilter === 'all' ? 'all' : String(warehouseFilter)}
          style={{ width: 200 }}
          showSearch
          optionFilterProp="label"
          options={warehouseSelectOptions}
          onChange={(v) => {
            const next: 'all' | number = v === 'all' ? 'all' : Number(v);
            warehouseFilterRef.current = next;
            setWarehouseFilter(next);
    actionRef.current?.reload();
          }}
        />
        <Select
          value={agingBucket}
          style={{ width: 160 }}
          options={[
            { label: t('app.kuaizhizao.warehouseCommon.allAging'), value: 'all' },
            { label: t('app.kuaizhizao.warehouseCommon.agingExpired'), value: 'expired' },
            { label: t('app.kuaizhizao.warehouseCommon.aging0_30'), value: '0-30' },
            { label: t('app.kuaizhizao.warehouseCommon.aging31_90'), value: '31-90' },
            { label: t('app.kuaizhizao.warehouseCommon.aging90Plus'), value: '90+' },
          ]}
          onChange={(v) => {
            agingBucketRef.current = v;
            setAgingBucket(v);
    actionRef.current?.reload();
          }}
        />
      </Space>
    ),
    [t, includeExpired, includeZeroStock, warehouseFilter, warehouseSelectOptions, agingBucket]
  );

  const columns: ProColumns<BatchInventoryItem>[] = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.warehouseCommon.colMaterial'),
        key: 'material_name',
        dataIndex: 'material_name',
        minWidth: 200,
        uniTablePrimaryFlex: true,
        uniTableRemainderFlex: true,
        resizable: false,
        ellipsis: false,
        fixed: 'left',
        render: (_, r) => (
          <MaterialStackedCell material_name={r.material_name} material_code={r.material_code} />
        ),
      },
      { title: t('app.kuaizhizao.warehouseReports.colMaterialCode'), dataIndex: 'material_code', hideInTable: true, sorter: true },
      { title: t('app.kuaizhizao.warehouseReports.colMaterialName'), dataIndex: 'material_name', hideInTable: true },
      {
        title: t('app.master-data.materials.specification'),
        dataIndex: 'material_spec',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => renderCell(r.material_spec),
      },
      {
        title: t('app.master-data.materials.model'),
        dataIndex: 'model',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => renderCell(r.model),
      },
      {
        title: t('app.kuaizhizao.warehouseInventory.colBrand'),
        dataIndex: 'brand',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => renderCell(r.brand),
      },
      {
        title: t('app.kuaizhizao.warehouseInventory.colTexture'),
        dataIndex: 'texture',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, r) => renderCell(r.texture),
      },
      {
        title: t('app.kuaizhizao.warehouseInventory.colPrimaryUnit'),
        dataIndex: 'primary_unit',
        key: 'primary_unit',
        width: 88,
        minWidth: 88,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        render: (_, r) => (
          <div style={{ textAlign: 'right' }}>
            <MaterialUnitLabel value={r.primary_unit ?? r.material_unit} />
          </div>
        ),
      },
      {
        title: t('app.kuaizhizao.batchInventoryQuery.colBatchNo'),
        dataIndex: 'batch_no',
        width: 200,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        sorter: true,
        render: (_, record) => {
          const display = formatBatchNoForDisplay(record.batch_no);
          if (!display) return '—';
          return (
            <Typography.Text ellipsis={{ tooltip: display }} style={{ maxWidth: '100%' }}>
              {display}
            </Typography.Text>
          );
        },
        copyable: (_, record) => {
          const display = formatBatchNoForDisplay(record.batch_no);
          return display ? { text: display } : false;
        },
      },
      {
        title: t('app.kuaizhizao.warehouseCommon.colSerialNo'),
        dataIndex: 'serial_no',
        width: 120,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (v: unknown) => (v != null && String(v).trim() ? String(v) : '—'),
      },
      {
        title: t('app.kuaizhizao.batchInventoryQuery.colProductionDate'),
        dataIndex: 'production_date',
        key: 'production_date',
        width: 132,
        minWidth: 132,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        render: (_, record) => (
          <span style={batchInventoryDateCellStyle}>{record.production_date || '—'}</span>
        ),
      },
      {
        title: t('app.kuaizhizao.batchInventoryQuery.colShelfLifeDays'),
        dataIndex: 'shelf_life_days',
        key: 'shelf_life_days',
        width: 88,
        minWidth: 88,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        render: (_, record) => {
          const days = record.shelf_life_days;
          if (days == null || days < 1) return '—';
          return (
            <span
              style={{
                ...batchInventoryDateCellStyle,
                width: '100%',
                justifyContent: 'flex-end',
              }}
            >
              {days}
              {t('app.master-data.materialForm.shelfLifeDayUnit')}
            </span>
          );
        },
      },
      {
        title: t('app.kuaizhizao.batchInventoryQuery.colExpiryDate'),
        dataIndex: 'expiry_date',
        key: 'expiry_date',
        width: 148,
        minWidth: 148,
        uniTableKeepWidth: true,
        resizable: false,
        sorter: true,
        render: (_, record) => {
          if (!record.expiry_date) {
            return <span style={batchInventoryDateCellStyle}>—</span>;
          }
          const isExpired = dayjs(record.expiry_date).isBefore(dayjs());
          const isNearExpiry = dayjs(record.expiry_date).diff(dayjs(), 'day') <= 30;

          return (
            <span style={batchInventoryDateCellStyle}>
              {record.expiry_date}
              {isExpired ? (
                <Tag color="red">{t('app.kuaizhizao.warehouseCommon.tagExpired')}</Tag>
              ) : null}
              {!isExpired && isNearExpiry ? (
                <WarningOutlined style={{ color: '#faad14', fontSize: 14 }} />
              ) : null}
            </span>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseInventory.colPrimaryQuantity'),
        dataIndex: 'primary_quantity',
        key: 'primary_quantity',
        width: 110,
        minWidth: 110,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        valueType: 'digit',
        sorter: true,
        render: (_, record) => {
          const qty = Number(record.primary_quantity || 0);
          return (
            <span style={{ color: qty <= 0 ? '#ff4d4f' : undefined }}>{formatQuantity(qty)}</span>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseInventory.colSecondaryUnit'),
        dataIndex: 'secondary_unit',
        key: 'secondary_unit',
        width: 88,
        minWidth: 88,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        render: (_, r) => {
          if (!inventoryRowShowsLedgerSecondary(r)) {
            return <span style={{ textAlign: 'right' }}>—</span>;
          }
          return (
            <div style={{ textAlign: 'right' }}>
              <MaterialUnitLabel value={r.secondary_unit} />
            </div>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseInventory.colSecondaryQuantity'),
        dataIndex: 'secondary_quantity',
        key: 'secondary_quantity',
        width: 110,
        minWidth: 110,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        render: (_, record) => {
          if (!inventoryRowShowsLedgerSecondary(record)) {
            return <span>—</span>;
          }
          if (
            record.secondary_quantity === null ||
            record.secondary_quantity === undefined
          ) {
            return <span>—</span>;
          }
          const qty = Number(record.secondary_quantity);
          return (
            <span style={{ color: qty <= 0 ? '#ff4d4f' : undefined }}>{formatQuantity(qty)}</span>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseInventory.colLocation'),
        dataIndex: 'location_name',
        key: 'location_name',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        hideInSearch: true,
        render: (_, record) => {
          const text = formatInventoryLocationDisplay(record);
          return text || '—';
        },
      },
      {
        title: t('app.kuaizhizao.warehouseInventory.colInTransit'),
        dataIndex: 'in_transit_quantity',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        render: (_, record) => renderInTransitCell(record, t),
      },
      {
        title: t('app.kuaizhizao.warehouseInventory.colAlert'),
        dataIndex: 'alert_label',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => renderAlertCell(record, t),
      },
      {
        title: t('app.kuaizhizao.batchInventoryQuery.colSupplierBatchNo'),
        dataIndex: 'supplier_batch_no',
        key: 'supplier_batch_no',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        render: (_, record) => {
          const text = record.supplier_batch_no?.trim();
          if (!text) return '—';
          return (
            <Typography.Text ellipsis={{ tooltip: text }} style={{ maxWidth: '100%' }}>
              {text}
            </Typography.Text>
          );
        },
      },
      {
        title: t('app.kuaizhizao.warehouseReports.colWarehouse'),
        dataIndex: 'warehouse_name',
        key: 'warehouse_name',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        render: (_, record) => record.warehouse_name || '-',
      },
      {
        title: t('common.status'),
        key: 'lifecycle',
        dataIndex: 'status',
        fixed: 'right',
        hideInSearch: true,
        render: (_, record) => renderBatchStockStatus(record.status),
      },
    ],
    [t]
  );

  const fetchBatchInventory = async (params: any, sort: any, _filter: any, searchFormValues?: Record<string, any>) => {
    const listParams = resolveInventoryBatchLineListParams(searchFormValues, sort);
    const aging = agingBucketRef.current;
    const warehouse = warehouseFilterRef.current;
    const apiParams = {
      ...listParams,
      material_id: listParams.material_id,
      include_expired: includeExpiredRef.current,
      include_zero_stock: includeZeroStockRef.current,
      aging_bucket: aging === 'all' ? undefined : aging,
      warehouse_id: warehouse === 'all' ? undefined : warehouse,
    };
    lastQueryRef.current = apiParams;
    try {
      const [listRes, summaryRes] = await Promise.all([
        apiRequest<{ items: BatchInventoryItem[]; total: number }>(
          '/apps/kuaizhizao/reports/inventory/batch-lines',
          {
            method: 'GET',
            params: {
              ...apiParams,
              current: params.current || 1,
              page_size: params.pageSize || 20,
            },
          }
        ),
        apiRequest<{ summary: typeof summary }>(
          '/apps/kuaizhizao/reports/inventory/batch-lines/summary',
          {
            method: 'GET',
            params: apiParams,
          }
        ),
      ]);
      setSummary(summaryRes.summary);
      return {
        data: listRes.items || [],
        total: listRes.total || 0,
        success: true,
      };
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaizhizao.warehouseCommon.queryFailed'));
      return {
        data: [],
        total: 0,
        success: false,
      };
    }
  };

  const handleExport = async (
    type: 'selected' | 'currentPage' | 'all',
    selectedRowKeys?: React.Key[],
    currentPageData?: BatchInventoryItem[]
  ) => {
    try {
      let items: BatchInventoryItem[] = [];
      if (type === 'selected') {
        const keySet = new Set((selectedRowKeys || []).map(String));
        items = (currentPageData || []).filter((row) => keySet.has(String(row.id)));
      } else if (type === 'currentPage') {
        items = currentPageData || [];
      } else {
        items = await fetchAllCurrentPageItems<BatchInventoryItem>((page) =>
          apiRequest<{ items?: BatchInventoryItem[]; total?: number }>(
            '/apps/kuaizhizao/reports/inventory/batch-lines',
            {
              method: 'GET',
              params: { ...lastQueryRef.current, ...page },
            },
          ),
        );
      }
      if (items.length === 0) {
        messageApi.warning(t('common.exportNoData'));
        return;
      }
      const headers = [
        t('app.kuaizhizao.warehouseReports.colMaterialCode'),
        t('app.kuaizhizao.warehouseReports.colMaterialName'),
        t('app.master-data.materials.specification'),
        t('app.master-data.materials.model'),
        t('app.kuaizhizao.warehouseInventory.colBrand'),
        t('app.kuaizhizao.warehouseInventory.colTexture'),
        t('app.kuaizhizao.warehouseInventory.colPrimaryUnit'),
        t('app.kuaizhizao.batchInventoryQuery.colBatchNo'),
        t('app.kuaizhizao.warehouseCommon.colSerialNo'),
        t('app.kuaizhizao.batchInventoryQuery.colProductionDate'),
        t('app.kuaizhizao.batchInventoryQuery.colShelfLifeDays'),
        t('app.kuaizhizao.batchInventoryQuery.colExpiryDate'),
        t('app.kuaizhizao.warehouseInventory.colPrimaryQuantity'),
        t('app.kuaizhizao.warehouseInventory.colSecondaryUnit'),
        t('app.kuaizhizao.warehouseInventory.colSecondaryQuantity'),
        t('app.kuaizhizao.warehouseInventory.colInTransit'),
        t('app.kuaizhizao.warehouseInventory.inTransitPurchase'),
        t('app.kuaizhizao.warehouseInventory.inTransitWorkOrder'),
        t('app.kuaizhizao.warehouseInventory.inTransitOutsource'),
        t('app.kuaizhizao.warehouseInventory.colLocation'),
        t('app.kuaizhizao.warehouseInventory.colAlert'),
        t('app.kuaizhizao.inventoryAlert.colAlertMessage'),
        t('app.kuaizhizao.batchInventoryQuery.colSupplierBatchNo'),
        t('app.kuaizhizao.warehouseReports.colWarehouse'),
        t('common.status'),
      ];
      const lines = items.map((r) => {
        const breakdown = r.in_transit_breakdown;
        return [
          r.material_code,
          r.material_name,
          renderCell(r.material_spec),
          renderCell(r.model),
          renderCell(r.brand),
          renderCell(r.texture),
          r.primary_unit ?? r.material_unit,
          formatBatchNoForDisplay(r.batch_no) || '—',
          renderCell(r.serial_no),
          r.production_date || '—',
          r.shelf_life_days != null && r.shelf_life_days >= 1
            ? `${r.shelf_life_days}${t('app.master-data.materialForm.shelfLifeDayUnit')}`
            : '—',
          r.expiry_date || '—',
          r.primary_quantity,
          inventoryRowShowsLedgerSecondary(r) ? r.secondary_unit ?? '' : '—',
          inventoryRowShowsLedgerSecondary(r) &&
          r.secondary_quantity !== null &&
          r.secondary_quantity !== undefined
            ? r.secondary_quantity
            : '—',
          r.in_transit_quantity ?? 0,
          breakdown?.purchase_quantity ?? 0,
          breakdown?.work_order_quantity ?? 0,
          breakdown?.outsource_work_order_quantity ?? 0,
          formatInventoryLocationDisplay(r) || '—',
          renderCell(r.alert_label ?? t('app.kuaizhizao.warehouseInventory.alertNormal')),
          renderCell(r.alert_message),
          renderCell(r.supplier_batch_no),
          r.warehouse_name || '—',
          r.status,
        ]
          .map(escapeCsv)
          .join(',');
      });
      const csv = [headers.join(','), ...lines].join('\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `batch-inventory-${todaySiteDateString()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      messageApi.success(t('app.kuaizhizao.warehouseCommon.exportSuccess', { count: items.length }));
    } catch (error: any) {
      messageApi.error(error?.message || t('common.exportFailed'));
    }
  };

  const statCards: StatCard[] = useMemo(
    () => [
      { title: t('app.kuaizhizao.warehouseCommon.statRecords'), value: summary.total_records },
      {
        title: t('app.kuaizhizao.warehouseCommon.statTotalQty'),
        value: summary.total_primary_quantity,
        precision: 2,
      },
      { title: t('app.kuaizhizao.warehouseCommon.statInStock'), value: summary.in_stock_count },
      { title: t('app.kuaizhizao.warehouseCommon.statZeroStock'), value: summary.zero_stock_count },
      { title: t('app.kuaizhizao.warehouseCommon.statNearExpiry'), value: summary.near_expiry_count },
      { title: t('app.kuaizhizao.warehouseCommon.statExpired'), value: summary.expired_count },
    ],
    [summary, t],
  );

  return (
    <ListPageTemplate
      statCards={statCards}
      statCardsPreferenceKey="apps.kuaizhizao.pages.warehouse-management.batch-inventory-query"
    >
      <UniTable<BatchInventoryItem>
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('kuaizhizao.batchInventoryQuery')}
        headerActions={tableHeaderActions}
        actionRef={actionRef}
        columns={alignProColumns(columns, WAREHOUSE_DOC_LIST_FIELD_RANK)}
        columnPersistenceId="apps.kuaizhizao.pages.warehouse-management.batch-inventory-query-width-v12-primary-qty"
        request={fetchBatchInventory}
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        showExportButton
        onExport={handleExport}
        enableRowSelection
        rowKey="id"
        pagination={{ defaultPageSize: 20, showSizeChanger: true }}
        params={{
          material_id: searchParams.get('material_id') || undefined,
          warehouse_id: warehouseFilter === 'all' ? undefined : warehouseFilter,
        }}
      />
    </ListPageTemplate>
  );
};

export default BatchInventoryQuery;
