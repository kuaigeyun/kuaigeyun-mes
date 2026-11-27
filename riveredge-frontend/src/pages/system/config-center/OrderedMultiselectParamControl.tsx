import React, { useMemo } from 'react';
import { Button, Checkbox, Space } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import type { ParamSelectOption } from './configTree';

export type OrderedMultiselectParamControlProps = {
  value?: string[] | string;
  onChange?: (next: string[]) => void;
  options: ParamSelectOption[];
  disabled?: boolean;
  renderLabel: (labelKey: string, fallback: string) => string;
};

export function normalizePartnerPriceSourceFormValue(value: unknown): string[] {
  if (Array.isArray(value)) {
    const steps: string[] = [];
    for (const item of value) {
      const key = String(item).trim();
      if (key !== 'recent' && key !== 'price_book') continue;
      if (!steps.includes(key)) steps.push(key);
    }
    if (steps.length > 0) return steps.slice(0, 2);
  }
  if (value === 'recent' || value === 'price_book') return [value];
  return ['recent', 'price_book'];
}

/**
 * 配置中心有序多选：勾选参与取价，上下调整优先级；至少保留 1 项。
 */
export const OrderedMultiselectParamControl: React.FC<OrderedMultiselectParamControlProps> = ({
  value,
  onChange,
  options,
  disabled,
  renderLabel,
}) => {
  const optionValues = useMemo(() => options.map((o) => o.value), [options]);
  const orderedValues = useMemo(() => normalizePartnerPriceSourceFormValue(value), [value]);

  const labelByValue = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of options) {
      map.set(opt.value, renderLabel(opt.labelKey, opt.value));
    }
    return map;
  }, [options, renderLabel]);

  const toggleEnabled = (key: string, checked: boolean) => {
    if (!onChange) return;
    if (checked) {
      if (orderedValues.includes(key)) return;
      onChange([...orderedValues, key]);
      return;
    }
    const next = orderedValues.filter((v) => v !== key);
    if (next.length === 0) return;
    onChange(next);
  };

  const move = (key: string, direction: -1 | 1) => {
    if (!onChange) return;
    const idx = orderedValues.indexOf(key);
    if (idx < 0) return;
    const target = idx + direction;
    if (target < 0 || target >= orderedValues.length) return;
    const next = [...orderedValues];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  return (
    <Space direction="vertical" size={4} style={{ minWidth: 200, maxWidth: 320 }}>
      {optionValues.map((key) => {
        const enabled = orderedValues.includes(key);
        const idx = orderedValues.indexOf(key);
        return (
          <div
            key={key}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              justifyContent: 'space-between',
            }}
          >
            <Checkbox
              checked={enabled}
              disabled={disabled || (enabled && orderedValues.length === 1)}
              onChange={(e) => toggleEnabled(key, e.target.checked)}
            >
              {labelByValue.get(key) ?? key}
            </Checkbox>
            <Space size={4}>
              <Button
                type="text"
                size="small"
                icon={<ArrowUpOutlined />}
                disabled={disabled || !enabled || idx <= 0}
                onClick={() => move(key, -1)}
                aria-label="上移"
              />
              <Button
                type="text"
                size="small"
                icon={<ArrowDownOutlined />}
                disabled={disabled || !enabled || idx < 0 || idx >= orderedValues.length - 1}
                onClick={() => move(key, 1)}
                aria-label="下移"
              />
            </Space>
          </div>
        );
      })}
    </Space>
  );
};