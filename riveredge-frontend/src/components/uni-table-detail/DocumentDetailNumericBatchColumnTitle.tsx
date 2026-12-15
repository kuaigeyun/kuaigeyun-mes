import React, { useState } from 'react';
import { Button, InputNumber, Popconfirm, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { getCachedNumericPrecisionPlaces } from '../../hooks/useNumericPrecision';
import { getNumericAbsMax } from '../../utils/numericFieldLimits';

const BATCH_POPCONFIRM_BODY: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  minWidth: 220,
  paddingTop: 2,
};

export type DocumentDetailNumericBatchKind = 'quantity' | 'unit_price' | 'amount' | 'tax_rate';

const KIND_I18N: Record<
  DocumentDetailNumericBatchKind,
  { title: string; hint: string; defaultValue: number }
> = {
  quantity: {
    title: 'app.kuaizhizao.documentDetail.numericBatch.quantity.title',
    hint: 'app.kuaizhizao.documentDetail.numericBatch.hint',
    defaultValue: 1,
  },
  unit_price: {
    title: 'app.kuaizhizao.documentDetail.numericBatch.unitPrice.title',
    hint: 'app.kuaizhizao.documentDetail.numericBatch.unitPrice.hint',
    defaultValue: 0,
  },
  amount: {
    title: 'app.kuaizhizao.documentDetail.numericBatch.amount.title',
    hint: 'app.kuaizhizao.documentDetail.numericBatch.amount.hint',
    defaultValue: 0,
  },
  tax_rate: {
    title: 'app.kuaizhizao.salesOrder.taxRateBatchTitle',
    hint: 'app.kuaizhizao.salesOrder.taxRateBatchHint',
    defaultValue: 13,
  },
};

function defaultPrecision(kind: DocumentDetailNumericBatchKind): number {
  if (kind === 'tax_rate') return 0;
  if (kind === 'quantity') return getCachedNumericPrecisionPlaces('quantity');
  if (kind === 'unit_price') return getCachedNumericPrecisionPlaces('price');
  return getCachedNumericPrecisionPlaces('amount');
}

export function DocumentDetailNumericBatchColumnTitle({
  kind,
  label,
  onBatch,
  precision,
  min = 0,
  max,
  addonAfter,
  defaultValue,
}: {
  kind: DocumentDetailNumericBatchKind;
  label: React.ReactNode;
  onBatch: (value: number) => void;
  precision?: number;
  min?: number;
  max?: number;
  addonAfter?: React.ReactNode;
  defaultValue?: number;
}) {
  const { t } = useTranslation();
  const copy = KIND_I18N[kind];
  const fallback = defaultValue ?? copy.defaultValue;
  const [value, setValue] = useState<number>(fallback);
  const places = precision ?? defaultPrecision(kind);
  const maxValue = max ?? (kind === 'tax_rate' ? 100 : getNumericAbsMax());

  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      {label}
      <Popconfirm
        icon={null}
        title={t(copy.title)}
        description={
          <div style={BATCH_POPCONFIRM_BODY}>
            <Typography.Text type="secondary" style={{ fontSize: 12, lineHeight: 1.5 }}>
              {t(copy.hint)}
            </Typography.Text>
            <InputNumber
              min={min}
              max={maxValue}
              precision={places}
              value={value}
              onChange={(next) => setValue(typeof next === 'number' ? next : fallback)}
              style={{ width: '100%' }}
              addonAfter={addonAfter ?? (kind === 'tax_rate' ? '%' : undefined)}
            />
          </div>
        }
        onConfirm={() => {
          const num = Number(value);
          if (!Number.isFinite(num) || num < min || num > maxValue) return;
          onBatch(kind === 'tax_rate' ? Math.round(num) : num);
        }}
        onOpenChange={(open) => {
          if (open) setValue(fallback);
        }}
      >
        <Button
          type="link"
          size="small"
          style={{ padding: '0 4px', height: 'auto' }}
          onClick={(e) => e.stopPropagation()}
        >
          {t('app.kuaizhizao.salesOrder.batch')}
        </Button>
      </Popconfirm>
    </span>
  );
}
