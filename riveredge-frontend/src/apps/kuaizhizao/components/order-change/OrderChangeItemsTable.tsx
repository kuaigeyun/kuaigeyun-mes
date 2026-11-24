import React, { useCallback, useMemo } from 'react';
import { Button, DatePicker, InputNumber, Space, Table, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined, RollbackOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { UniMaterialSelect } from '../../../../components/uni-material-select';
import { fetchMaterialForUnitSelectCache } from '../../../../components/material-unit-select';
import type { Material } from '../../../master-data/types/material';
import type { OrderChangeItem } from '../../services/sales-order-change';
import { formatDateTime } from '../../../../utils/format';
import {
  getOrderChangeTypeMarkerColor,
  translateOrderChangeLineType,
} from '../../utils/orderChangeType';
import { renderInlineMarkerTagGroup } from '../../../../components/inline-marker-tag-preview';
import {
  isOrderChangeLineUnitPriceLocked,
  resolveOrderChangeLineAfterUnitPrice,
} from '../../utils/orderChangeLinePricing';
import { computeSimpleDocumentLineTotal } from '../../utils/documentLineAmounts';

export type OrderChangeItemsTablePricing = {
  side: 'sales' | 'purchase';
  partnerId?: number;
  asOf?: string | dayjs.Dayjs;
};

interface OrderChangeItemsTableProps {
  items: OrderChangeItem[];
  editable?: boolean;
  onChange?: (items: OrderChangeItem[]) => void;
  pricing?: OrderChangeItemsTablePricing;
  /** 表单页明细限高：表头列固定、表身在区域内纵向滚动 */
  bodyMaxHeight?: number;
}

function resolveRowKey(row: OrderChangeItem): string {
  if (row.id != null) return String(row.id);
  if (row.source_item_id != null) return `src-${row.source_item_id}`;
  // 新建行尚无 id：用行号+物料稳定标识，避免 rowKey(record, index) 触发 antd 弃用警告
  return `new-${row.line_no ?? 0}-${row.material_id ?? row.material_code ?? 'x'}-${row.change_type ?? ''}`;
}

function calcDelta(row: OrderChangeItem): number {
  const bq = Number(row.before_quantity ?? 0);
  const aq = Number(row.after_quantity ?? 0);
  const bp = Number(row.before_unit_price ?? 0);
  const ap = Number(row.after_unit_price ?? 0);
  return (
    computeSimpleDocumentLineTotal(aq, ap) - computeSimpleDocumentLineTotal(bq, bp)
  );
}

function normAuxQuantityValue(v: number | null | undefined): number | null {
  if (v == null || Number.isNaN(Number(v))) return null;
  return Number(v);
}

function auxQuantityChanged(before?: number | null, after?: number | null): boolean {
  const b = normAuxQuantityValue(before ?? undefined);
  const a = normAuxQuantityValue(after ?? undefined);
  if (b === a) return false;
  if (b == null && a == null) return false;
  return b !== a;
}

/** 采购变更：副数量仅当原单行已启用（变更前有副数量）时可编辑 */
function purchaseChangeLineAuxEditable(row: OrderChangeItem): boolean {
  if (row.change_type === 'LINE_ADD') return false;
  return normAuxQuantityValue(row.before_aux_quantity ?? undefined) != null;
}

/** 与后端 diff_sales_item / diff_purchase_item 一致：按 before/after 推断变更维度 */
function inferLineChangeTypes(row: OrderChangeItem): string[] {
  if (row.change_type === 'LINE_ADD') return ['LINE_ADD'];
  if (row.change_type === 'LINE_CANCEL') return ['LINE_CANCEL'];

  const changes: string[] = [];
  if (Number(row.after_quantity ?? 0) !== Number(row.before_quantity ?? 0)) {
    changes.push('QUANTITY');
  }
  if (
    purchaseChangeLineAuxEditable(row) &&
    auxQuantityChanged(row.before_aux_quantity, row.after_aux_quantity)
  ) {
    changes.push('AUX_QUANTITY');
  }
  if (Number(row.after_unit_price ?? 0) !== Number(row.before_unit_price ?? 0)) {
    changes.push('UNIT_PRICE');
  }
  const beforeDate = row.before_delivery_date ? String(row.before_delivery_date).slice(0, 10) : '';
  const afterDate = row.after_delivery_date ? String(row.after_delivery_date).slice(0, 10) : '';
  if (afterDate !== beforeDate) {
    changes.push('DELIVERY_DATE');
  }
  return changes;
}

/** 落库 change_type：与后端「单维取首项、多维暂记 QUANTITY」一致 */
function inferLineChangeTypeForSave(row: OrderChangeItem): string {
  const types = inferLineChangeTypes(row);
  if (types.length === 0) return row.change_type ?? 'QUANTITY';
  if (types.length === 1) return types[0];
  return 'QUANTITY';
}

export const OrderChangeItemsTable: React.FC<OrderChangeItemsTableProps> = ({
  items,
  editable,
  onChange,
  pricing,
  bodyMaxHeight,
}) => {
  const { t } = useTranslation();

  const updateItem = (index: number, patch: Partial<OrderChangeItem>) => {
    if (!onChange) return;
    const next = items.map((row, i) => {
      if (i !== index) return row;
      const merged = { ...row, ...patch };
      if (
        pricing?.side === 'purchase' &&
        !purchaseChangeLineAuxEditable(merged)
      ) {
        merged.after_aux_quantity = null;
      }
      const inferredType =
        merged.change_type === 'LINE_ADD' || merged.change_type === 'LINE_CANCEL'
          ? merged.change_type
          : inferLineChangeTypeForSave(merged);
      return {
        ...merged,
        change_type: inferredType,
        delta_amount: calcDelta(merged),
      };
    });
    onChange(next);
  };

  const removeNewLine = (index: number) => {
    if (!onChange) return;
    onChange(items.filter((_, i) => i !== index));
  };

  const cancelLine = (index: number) => {
    const row = items[index];
    updateItem(index, {
      change_type: 'LINE_CANCEL',
      after_quantity: 0,
      after_aux_quantity: row.before_aux_quantity ?? null,
      after_unit_price: row.before_unit_price,
      after_delivery_date: row.before_delivery_date,
    });
  };

  const restoreLine = (index: number) => {
    const row = items[index];
    updateItem(index, {
      change_type: 'QUANTITY',
      after_quantity: row.before_quantity,
      after_aux_quantity: row.before_aux_quantity,
      after_unit_price: row.before_unit_price,
      after_delivery_date: row.before_delivery_date,
    });
  };

  const addLine = () => {
    if (!onChange) return;
    const lineNo = items.length + 1;
    onChange([
      ...items,
      {
        line_no: lineNo,
        change_type: 'LINE_ADD',
        before_quantity: 0,
        after_quantity: 1,
        before_unit_price: 0,
        after_unit_price: 0,
        after_delivery_date: formatDateTime(dayjs(), 'YYYY-MM-DD'),
        delta_amount: 0,
      },
    ]);
  };

  const repriceLineIfAllowed = useCallback(
    async (index: number, material: Material, quantity: number) => {
      if (!pricing || !onChange) return;
      const row = items[index];
      if (!row || isOrderChangeLineUnitPriceLocked(row)) return;
      if (row.change_type !== 'LINE_ADD') return;
      const partnerId =
        pricing.partnerId != null && Number.isFinite(Number(pricing.partnerId))
          ? Number(pricing.partnerId)
          : undefined;
      try {
        const unitPrice = await resolveOrderChangeLineAfterUnitPrice(
          pricing.side,
          partnerId,
          material,
          quantity,
          pricing.asOf,
        );
        if (unitPrice > 0) {
          updateItem(index, { after_unit_price: unitPrice });
        }
      } catch {
        /* 取价失败保持手工价 */
      }
    },
    [items, onChange, pricing],
  );

  const onMaterialPick = (index: number, material: Material | null) => {
    if (!material) return;
    const row = items[index];
    const qty = Number(row?.after_quantity ?? 1) || 1;
    updateItem(index, {
      material_id: material.id,
      material_code: material.code,
      material_name: material.name,
      material_spec: material.spec,
      material_unit: material.unit,
    });
    void repriceLineIfAllowed(index, material, qty);
  };

  const columns = useMemo(() => {
    const cols: any[] = [
      { title: t('app.kuaizhizao.orderChange.colLineNo'), dataIndex: 'line_no', width: 56 },
      {
        title: t('app.kuaizhizao.orderChange.colMaterial'),
        width: 220,
        render: (_: unknown, row: OrderChangeItem, index: number) => {
          if (row.change_type === 'LINE_ADD' && editable) {
            return (
              <UniMaterialSelect
                label=""
                placeholder={t('common.selectMaterial')}
                formItemProps={{ style: { margin: 0, width: '100%' } }}
                value={row.material_id}
                onChange={(_id, material) => onMaterialPick(index, material as Material)}
              />
            );
          }
          return (
            <div>
              <div>{row.material_code || '-'}</div>
              <div style={{ color: 'var(--ant-color-text-secondary)', fontSize: 12 }}>{row.material_name}</div>
            </div>
          );
        },
      },
      {
        title: t('app.kuaizhizao.orderChange.colMaterialSpec'),
        dataIndex: 'material_spec',
        width: 120,
        ellipsis: true,
        render: (v: string | null | undefined) => {
          const text = String(v ?? '').trim();
          return text ? text : '—';
        },
      },
      {
        title: t('app.kuaizhizao.orderChange.colChangeType'),
        dataIndex: 'change_type',
        width: 96,
        render: (_v: string, row: OrderChangeItem) => {
          const types = inferLineChangeTypes(row);
          if (types.length === 0) return '—';
          return renderInlineMarkerTagGroup(
            types.map((type) => ({
              key: type,
              label: translateOrderChangeLineType(t, type),
              color: getOrderChangeTypeMarkerColor(type),
            })),
          );
        },
      },
      {
        title: t('app.kuaizhizao.orderChange.colBeforeQuantity'),
        dataIndex: 'before_quantity',
        width: 96,
        render: (v: number) => v ?? '-',
      },
      {
        title: t('app.kuaizhizao.orderChange.colAfterQuantity'),
        dataIndex: 'after_quantity',
        width: 110,
        render: (v: number, row: OrderChangeItem, index: number) => {
          if (!editable || row.change_type === 'LINE_CANCEL') return v ?? '-';
          return (
            <InputNumber
              min={0}
              value={v}
              style={{ width: '100%' }}
              onChange={(val) => {
                updateItem(index, { after_quantity: val ?? undefined });
                const row = items[index];
                if (
                  row?.change_type === 'LINE_ADD' &&
                  row.material_id &&
                  val != null &&
                  Number(val) > 0
                ) {
                  void fetchMaterialForUnitSelectCache(row.material_id).then((mat) => {
                    if (mat) void repriceLineIfAllowed(index, mat, Number(val));
                  });
                }
              }}
            />
          );
        },
      },
      ...(pricing?.side === 'purchase'
        ? [
            {
              title: t('app.kuaizhizao.orderChange.colBeforeAuxQuantity'),
              dataIndex: 'before_aux_quantity',
              width: 108,
              render: (v: number | null | undefined) => (v == null ? '-' : v),
            },
            {
              title: t('app.kuaizhizao.orderChange.colAfterAuxQuantity'),
              dataIndex: 'after_aux_quantity',
              width: 120,
              render: (v: number | null | undefined, row: OrderChangeItem, index: number) => {
                if (!editable || row.change_type === 'LINE_CANCEL') {
                  return v == null ? '-' : v;
                }
                if (!purchaseChangeLineAuxEditable(row)) {
                  return '—';
                }
                return (
                  <InputNumber
                    min={0}
                    value={v ?? undefined}
                    style={{ width: '100%' }}
                    onChange={(val) =>
                      updateItem(index, {
                        after_aux_quantity: val === null ? null : (val ?? undefined),
                      })
                    }
                  />
                );
              },
            },
          ]
        : []),
      {
        title: t('app.kuaizhizao.orderChange.colBeforeUnitPrice'),
        dataIndex: 'before_unit_price',
        width: 96,
        render: (v: number) => v ?? '-',
      },
      {
        title: t('app.kuaizhizao.orderChange.colAfterUnitPrice'),
        dataIndex: 'after_unit_price',
        width: 110,
        render: (v: number, row: OrderChangeItem, index: number) => {
          if (!editable || row.change_type === 'LINE_CANCEL') return v ?? '-';
          return (
            <InputNumber
              min={0}
              value={v}
              style={{ width: '100%' }}
              onChange={(val) => updateItem(index, { after_unit_price: val ?? undefined })}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.orderChange.colAfterDeliveryDate'),
        dataIndex: 'after_delivery_date',
        width: 130,
        render: (v: string, row: OrderChangeItem, index: number) => {
          if (!editable || row.change_type === 'LINE_CANCEL') return v ?? '-';
          return (
            <DatePicker
              value={v ? dayjs(v) : undefined}
              onChange={(val) =>
                updateItem(index, {
                  after_delivery_date: val ? val.format('YYYY-MM-DD') : undefined,
                })
              }
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.salesOrderChange.colDeltaAmount'),
        dataIndex: 'delta_amount',
        width: 88,
        render: (_: number, row: OrderChangeItem) => calcDelta(row).toFixed(2),
      },
    ];

    if (editable) {
      cols.push({
        title: t('common.actions'),
        width: 120,
        fixed: 'right' as const,
        render: (_: unknown, row: OrderChangeItem, index: number) => (
          <Space size={4}>
            {row.change_type === 'LINE_ADD' ? (
              <Button type="link" size="small" danger icon={<DeleteOutlined />} onClick={() => removeNewLine(index)}>
                {t('common.delete')}
              </Button>
            ) : row.change_type === 'LINE_CANCEL' ? (
              <Button type="link" size="small" icon={<RollbackOutlined />} onClick={() => restoreLine(index)}>
                {t('app.kuaizhizao.orderChange.restore')}
              </Button>
            ) : (
              <Button type="link" size="small" danger onClick={() => cancelLine(index)}>
                {t('app.kuaizhizao.orderChange.cancelLine')}
              </Button>
            )}
          </Space>
        ),
      });
    }

    return cols;
  }, [editable, items, pricing, repriceLineIfAllowed, t]);

  return (
    <div style={{ marginBottom: 24 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        }}
      >
        <Typography.Text strong>{t('app.kuaizhizao.orderChange.itemsSectionTitle')}</Typography.Text>
        {editable ? (
          <Button type="dashed" icon={<PlusOutlined />} onClick={addLine}>
            {t('app.kuaizhizao.orderChange.addLine')}
          </Button>
        ) : null}
      </div>
      <div
        className={bodyMaxHeight != null ? 'order-change-items-table-frame' : undefined}
        style={bodyMaxHeight != null ? { maxHeight: bodyMaxHeight + 48 } : undefined}
      >
        <Table
          rowKey={resolveRowKey}
          size="small"
          pagination={false}
          scroll={{
            x: pricing?.side === 'purchase' ? 1460 : 1320,
            ...(bodyMaxHeight != null ? { y: bodyMaxHeight } : {}),
          }}
          dataSource={items}
          columns={columns}
          rowClassName={(row) => (row.change_type === 'LINE_CANCEL' ? 'order-change-row-cancelled' : '')}
        />
      </div>
      {editable ? (
        <style>{`.order-change-row-cancelled td { opacity: 0.55; text-decoration: line-through; }`}</style>
      ) : null}
    </div>
  );
};

export default OrderChangeItemsTable;
