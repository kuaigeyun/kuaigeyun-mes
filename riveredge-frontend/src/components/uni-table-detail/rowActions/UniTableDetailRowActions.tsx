import React, { useState } from 'react';
import { Button, Form as AntForm, Popover, Space, Typography } from 'antd';
import type { FormInstance } from 'antd/es/form';
import { CopyOutlined, DeleteOutlined, SplitCellsOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { quantizeNumericByPlaces } from '../../../services/businessConfig';
import { UniInputNumber } from '../../uni-input-number/UniInputNumber';
import type { DocumentLineQuantityBinding } from '../../quantity-with-unit/documentLineQuantityBinding';
import { coerceDocumentLineQuantity } from '../../../utils/materialDualQuantity';

const SPLIT_POPOVER_WIDTH = 264;

type SplitLineButtonProps = {
  form: FormInstance;
  rowIndex: number;
  quantity: DocumentLineQuantityBinding;
  /** 返回 false = 拆分被拒（数量在浮层打开后变了），浮层留在原地提示 */
  onSplit: (rowIndex: number, splitQuantity: number) => boolean;
};

/** 行拆分：行内浮层填「拆出数量」，拆出的数量进新行，原行保留剩余数量 */
const SplitLineButton: React.FC<SplitLineButtonProps> = ({ form, rowIndex, quantity, onSplit }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<number | undefined>(undefined);
  const [rejected, setRejected] = useState(false);

  const watched = AntForm.useWatch([quantity.listName, rowIndex, quantity.quantityField], form);
  const total = quantizeNumericByPlaces(coerceDocumentLineQuantity(watched) ?? 0, quantity.precision);
  const step = 10 ** -quantity.precision;
  const canSplit = quantizeNumericByPlaces(total - step, quantity.precision) > 0;
  const remaining =
    draft == null ? total : quantizeNumericByPlaces(total - draft, quantity.precision);
  // 拆出后原行必须还剩至少一个最小步长
  const valid = draft != null && draft > 0 && remaining > 0;
  const outOfRange = (draft != null && !valid) || rejected;
  const unit = String(form.getFieldValue([quantity.listName, rowIndex, quantity.unitField]) ?? '');

  const confirm = () => {
    if (!valid || draft == null) return;
    if (onSplit(rowIndex, draft)) {
      setOpen(false);
      setDraft(undefined);
      setRejected(false);
    } else {
      setRejected(true);
    }
  };

  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDraft(undefined);
          setRejected(false);
        }
      }}
      content={(
        <div style={{ width: SPLIT_POPOVER_WIDTH }}>
          <div style={{ marginBottom: 8 }}>{t('common.splitRowQuantity')}</div>
          <UniInputNumber
            autoFocus
            value={draft}
            min={0}
            max={total}
            precision={quantity.precision}
            addonAfter={unit || undefined}
            onChange={(value) => {
              setDraft(typeof value === 'number' ? value : undefined);
              setRejected(false);
            }}
            onPressEnter={confirm}
            style={{ width: '100%' }}
          />
          <Typography.Text
            type={outOfRange ? 'danger' : 'secondary'}
            style={{ display: 'block', marginTop: 8, fontSize: 12, lineHeight: 1.5 }}
          >
            {outOfRange ? t('common.splitRowRangeError') : t('common.splitRowHint', { total, remaining })}
          </Typography.Text>
          <Space style={{ marginTop: 12, width: '100%', justifyContent: 'flex-end' }}>
            <Button size="small" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button size="small" type="primary" disabled={!valid} onClick={confirm}>
              {t('common.confirm')}
            </Button>
          </Space>
        </div>
      )}
    >
      <Button
        type="link"
        size="small"
        icon={<SplitCellsOutlined />}
        disabled={!canSplit}
        title={t('common.splitRow')}
        aria-label={t('common.splitRow')}
      />
    </Popover>
  );
};

export type UniTableDetailRowActionsProps = {
  rowIndex: number;
  form: FormInstance;
  quantity: DocumentLineQuantityBinding | null;
  showCopy: boolean;
  showSplit: boolean;
  deleteDisabled: boolean;
  onCopy: (rowIndex: number) => void;
  onSplit: (rowIndex: number, splitQuantity: number) => boolean;
  onDelete: (rowIndex: number) => void;
};

/** 明细行操作：复制 / 拆分（有数量绑定时）+ 删除 */
export const UniTableDetailRowActions: React.FC<UniTableDetailRowActionsProps> = ({
  rowIndex,
  form,
  quantity,
  showCopy,
  showSplit,
  deleteDisabled,
  onCopy,
  onSplit,
  onDelete,
}) => {
  const { t } = useTranslation();
  return (
    <Space size={0}>
      {showCopy ? (
        <Button
          type="link"
          size="small"
          icon={<CopyOutlined />}
          title={t('common.copyRow')}
          aria-label={t('common.copyRow')}
          onClick={() => onCopy(rowIndex)}
        />
      ) : null}
      {showSplit && quantity ? (
        <SplitLineButton form={form} rowIndex={rowIndex} quantity={quantity} onSplit={onSplit} />
      ) : null}
      <Button
        type="link"
        danger
        size="small"
        icon={<DeleteOutlined />}
        disabled={deleteDisabled}
        aria-label={t('common.delete')}
        onClick={() => onDelete(rowIndex)}
      />
    </Space>
  );
};
