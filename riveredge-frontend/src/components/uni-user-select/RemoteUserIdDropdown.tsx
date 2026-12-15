/**
 * 按用户 id 选人：输入关键字交给后端，不在已加载的前 N 条里本地筛选。
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDebounceFn } from 'ahooks';
import { UniDropdown } from '../uni-dropdown';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { normalizeUserDisplayName, searchUserIdOptions } from '../../utils/userDisplay';

const PAGE_SIZE = 20;

export type RemoteUserIdDropdownProps = {
  value?: number;
  onChange?: (
    value: number | undefined,
    option?: { label?: string; employeeNumber?: string; departmentUuid?: string },
  ) => void;
  /** 已选 id 被后端解析出姓名后回调，用来写姓名快照，不代替用户点选 */
  onResolved?: (
    value: number,
    option: { label?: string; employeeNumber?: string },
  ) => void;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  style?: React.CSSProperties;
  /** 宿主 {app}:{module}，业务页选人传给 display-search */
  hostResource?: string;
};

export const RemoteUserIdDropdown: React.FC<RemoteUserIdDropdownProps> = ({
  value,
  onChange,
  placeholder,
  allowClear = true,
  disabled,
  style,
  hostResource,
  onResolved,
}) => {
  const currentUser = useCurrentUser();
  const [options, setOptions] = useState<
    { label: string; value: number; employeeNumber?: string; departmentUuid?: string }[]
  >([]);
  const [loading, setLoading] = useState(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  const labelHintRef = useRef<Map<number, string>>(new Map());
  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;
  const resolvedKeyRef = useRef('');

  const load = useCallback(
    async (keyword?: string) => {
      setLoading(true);
      try {
        const selected = Number(valueRef.current);
        const selectedIds =
          Number.isFinite(selected) && selected > 0 ? [selected] : [];
        const opts = await searchUserIdOptions({
          keyword,
          pageSize: PAGE_SIZE,
          isActive: true,
          selectedIds,
          labelById: labelHintRef.current,
          currentUser,
          hostResource,
        });
        const next = opts.map((opt) => ({
          value: opt.value,
          label: normalizeUserDisplayName(opt.label) || opt.label,
          ...(opt.employeeNumber ? { employeeNumber: opt.employeeNumber } : {}),
          ...(opt.departmentUuid ? { departmentUuid: opt.departmentUuid } : {}),
        }));
        setOptions(next);
        const resolvedId = Number(valueRef.current);
        const row = next.find((opt) => opt.value === resolvedId);
        if (row && Number.isFinite(resolvedId) && resolvedId > 0 && row.label) {
          const key = `${resolvedId}:${row.label}:${row.employeeNumber ?? ''}`;
          if (resolvedKeyRef.current !== key) {
            resolvedKeyRef.current = key;
            onResolvedRef.current?.(resolvedId, {
              label: row.label,
              ...(row.employeeNumber ? { employeeNumber: row.employeeNumber } : {}),
            });
          }
        }
      } catch {
        setOptions([]);
      } finally {
        setLoading(false);
      }
    },
    [currentUser, hostResource],
  );

  useEffect(() => {
    void load();
  }, [load, value]);

  const { run: onSearch } = useDebounceFn(
    (text: string) => {
      void load(text);
    },
    { wait: 300 },
  );

  return (
    <UniDropdown
      showSearch
      filterOption={false}
      allowClear={allowClear}
      disabled={disabled}
      loading={loading}
      placeholder={placeholder}
      style={style ?? { width: '100%' }}
      options={options}
      value={value}
      onSearch={onSearch}
      onChange={(val, opt) => {
        const id =
          val != null && val !== '' && Number.isFinite(Number(val)) ? Number(val) : undefined;
        const rawLabel = !Array.isArray(opt) ? opt?.label : undefined;
        const label = typeof rawLabel === 'string' ? rawLabel : undefined;
        const picked = id != null ? options.find((row) => row.value === id) : undefined;
        const employeeNumber = picked?.employeeNumber;
        const departmentUuid = picked?.departmentUuid;
        if (id != null && label) labelHintRef.current.set(id, label);
        onChange?.(id, {
          label,
          ...(employeeNumber ? { employeeNumber } : {}),
          ...(departmentUuid ? { departmentUuid } : {}),
        });
      }}
    />
  );
};
