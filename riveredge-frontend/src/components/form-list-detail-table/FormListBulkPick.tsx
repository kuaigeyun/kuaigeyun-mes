/**
 * 明细批量选择：多选已有项追加到 Form.List。
 * 与 UniTableDetail 的 onBatchSelect 配合，选择弹窗不画在表格壳里。
 */

import React, { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { App, Form, Modal, Select, Typography, theme } from 'antd';
import { useTranslation } from 'react-i18next';
import { MODAL_NESTED_ABOVE_PARENT_OFFSET } from '../layout-templates/constants';
import { UniDropdown } from '../uni-dropdown';
import type { QuickCreateConfig } from '../uni-dropdown/types';
import { MODAL_ISOLATE_POINTER_PROPS } from '../../utils/modalEventIsolation';

export interface FormListBulkPickHandle {
  open: () => void;
  /** 快速新建成功后：弹窗已打开则勾选新项，否则追加一行 */
  pickBulkValue: (value: string | number) => void;
}

export interface FormListBulkPickProps {
  name: string | (string | number)[];
  title: string;
  options: { label: string; value: string | number }[];
  valueField: string;
  defaultRow?: Record<string, unknown> | (() => Record<string, unknown>);
  /** 跳过列表中已存在的 valueField 值，默认 true */
  dedupe?: boolean;
  quickCreate?: QuickCreateConfig;
  searchPlaceholder?: string;
}

function resolveDefaultRow(
  defaultRow?: Record<string, unknown> | (() => Record<string, unknown>),
): Record<string, unknown> {
  return typeof defaultRow === 'function' ? defaultRow() : { ...(defaultRow ?? {}) };
}

export const FormListBulkPick = forwardRef<FormListBulkPickHandle, FormListBulkPickProps>(
  function FormListBulkPick(
    {
      name,
      title,
      options,
      valueField,
      defaultRow,
      dedupe = true,
      quickCreate,
      searchPlaceholder,
    },
    ref,
  ) {
    const { t } = useTranslation();
    const { message } = App.useApp();
    const { token } = theme.useToken();
    const form = Form.useFormInstance();
    const [pickOpen, setPickOpen] = useState(false);
    const [pickedValues, setPickedValues] = useState<Array<string | number>>([]);

    const modalZIndex = token.zIndexPopupBase + MODAL_NESTED_ABOVE_PARENT_OFFSET;

    const existingValues = useMemo(() => {
      const list = (form.getFieldValue(name) ?? []) as Record<string, unknown>[];
      return new Set(
        list
          .map((row) => row[valueField])
          .filter((v): v is string | number => v !== undefined && v !== null && v !== ''),
      );
    }, [form, name, pickOpen, valueField]);

    const availableOptions = useMemo(
      () => (dedupe ? options.filter((opt) => !existingValues.has(opt.value)) : options),
      [dedupe, existingValues, options],
    );

    const appendLineWithValue = (value: string | number) => {
      const list = [...((form.getFieldValue(name) ?? []) as Record<string, unknown>[])];
      if (dedupe && list.some((row) => row[valueField] === value)) {
        return;
      }
      const baseDefault = resolveDefaultRow(defaultRow);
      const maxSort = list.reduce((max, row) => Math.max(max, Number(row.sort_order) || 0), -1);
      form.setFieldValue(name, [
        ...list,
        {
          ...baseDefault,
          [valueField]: value,
          ...(Object.prototype.hasOwnProperty.call(baseDefault, 'sort_order')
            ? { sort_order: maxSort + 1 }
            : {}),
        },
      ]);
    };

    useImperativeHandle(ref, () => ({
      open: () => {
        setPickedValues([]);
        setPickOpen(true);
      },
      pickBulkValue: (value) => {
        if (pickOpen) {
          setPickedValues((prev) => (prev.includes(value) ? prev : [...prev, value]));
          return;
        }
        appendLineWithValue(value);
      },
    }));

    const handlePickConfirm = () => {
      if (!pickedValues.length) {
        message.warning(t('common.bulkAddSelectRequired'));
        return;
      }
      const list = [...((form.getFieldValue(name) ?? []) as Record<string, unknown>[])];
      const existSet = dedupe
        ? new Set(
            list
              .map((row) => row[valueField])
              .filter((v) => v !== undefined && v !== null && v !== ''),
          )
        : new Set<unknown>();
      const toAdd = pickedValues.filter((v) => !existSet.has(v));
      if (!toAdd.length) {
        message.warning(t('common.bulkAddAllExist'));
        return;
      }
      const baseDefault = resolveDefaultRow(defaultRow);
      const maxSort = list.reduce((max, row) => Math.max(max, Number(row.sort_order) || 0), -1);
      form.setFieldValue(name, [
        ...list,
        ...toAdd.map((value, index) => ({
          ...baseDefault,
          [valueField]: value,
          ...(Object.prototype.hasOwnProperty.call(baseDefault, 'sort_order')
            ? { sort_order: maxSort + 1 + index }
            : {}),
        })),
      ]);
      setPickOpen(false);
      setPickedValues([]);
      message.success(t('common.bulkAddSuccess', { count: toAdd.length }));
    };

    return (
      <Modal
        title={title}
        open={pickOpen}
        zIndex={modalZIndex}
        destroyOnHidden
        maskProps={{ ...MODAL_ISOLATE_POINTER_PROPS }}
        wrapProps={{ ...MODAL_ISOLATE_POINTER_PROPS }}
        onCancel={() => {
          setPickOpen(false);
          setPickedValues([]);
        }}
        onOk={handlePickConfirm}
        okText={t('common.confirm')}
        cancelText={t('common.cancel')}
      >
        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
          {t('common.bulkAddSelected', { count: pickedValues.length })}
        </Typography.Text>
        {quickCreate ? (
          <UniDropdown
            mode="multiple"
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: '100%' }}
            placeholder={searchPlaceholder ?? t('common.bulkAddSearchPlaceholder')}
            value={pickedValues}
            options={availableOptions}
            onChange={(vals) => setPickedValues(vals as Array<string | number>)}
            quickCreate={quickCreate}
          />
        ) : (
          <Select
            mode="multiple"
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: '100%' }}
            placeholder={searchPlaceholder ?? t('common.bulkAddSearchPlaceholder')}
            value={pickedValues}
            options={availableOptions}
            onChange={(vals) => setPickedValues(vals)}
          />
        )}
      </Modal>
    );
  },
);
