/**
 * 客户选择下拉：快速新建 / 快速编辑 / 高级搜索（与报价单一致）
 * 输入关键词走远端 display-search，避免仅预加载首页导致百名开外选不到。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App, Form } from 'antd';
import { UniDropdown, type UniDropdownProps } from '../../../components/uni-dropdown';
import type { Customer } from '../types/supply-chain';
import { CustomerFormModal } from './CustomerFormModal';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import {
  REFERENCE_DISPLAY_MAX_PAGE_SIZE,
  ReferenceDisplayAccessError,
  canReadReferenceResource,
  mapPartnerReferenceDisplayItem,
  referenceDisplayToIdOptions,
  resolveReferenceDisplay,
  searchReferenceDisplay,
} from '../../../utils/referenceDisplay';

const INITIAL_PAGE_SIZE = 50;
const SEARCH_PAGE_SIZE = 100;
const SEARCH_DEBOUNCE_MS = 300;
/** 仅有名称快照、尚无客户 id 时的回显占位 value（不落库） */
const SNAPSHOT_ECHO_VALUE = '__customer_snapshot_echo__';

function formatCustomerLabel(c: Customer | Record<string, unknown>): string {
  const row = c as Record<string, unknown>;
  return (
    `${row.code ?? row.customer_code ?? ''} - ${row.name ?? row.customer_name ?? ''}`.trim() ||
    String(row.id ?? row.customer_id)
  );
}

function getCustomerId(c: Customer | Record<string, unknown>): number | undefined {
  const row = c as Record<string, unknown>;
  const id = row.id ?? row.customer_id;
  return id != null ? Number(id) : undefined;
}

export type CustomerSelectDropdownProps = Omit<
  UniDropdownProps,
  'options' | 'quickCreate' | 'quickEdit' | 'advancedSearch' | 'loading'
> & {
  customers?: Customer[];
  loading?: boolean;
  onCustomersChange?: (customers: Customer[]) => void;
  /** 选中或新建/编辑成功后回调，用于回填表单其它字段 */
  onCustomerPick?: (customer: Customer | null) => void;
  modalZIndex?: number;
  /** 未传入 customers 时是否自动加载 */
  autoLoad?: boolean;
  /** 宿主 {app}:{module}，供隐式 display 鉴权 */
  hostResource?: string;
  /**
   * 与表单 customer_name 快照字段联动，options 未就绪时用名称回显，避免裸 id 闪烁。
   * 设为 false 则不读取 Form。
   */
  snapshotNameField?: string | false;
};

export const CustomerSelectDropdown: React.FC<CustomerSelectDropdownProps> = ({
  customers: customersProp,
  loading: loadingProp,
  onCustomersChange,
  onCustomerPick,
  modalZIndex,
  autoLoad = true,
  hostResource,
  snapshotNameField = 'customer_name',
  onChange,
  value,
  ...rest
}) => {
  const { message: messageApi } = App.useApp();
  const currentUser = useCurrentUser();
  const form = Form.useFormInstance();
  const snapshotName =
    snapshotNameField === false
      ? undefined
      : Form.useWatch(snapshotNameField, form);
  const [internalCustomers, setInternalCustomers] = useState<Customer[]>([]);
  const [internalLoading, setInternalLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [resolvedById, setResolvedById] = useState<Map<number, Customer>>(new Map());
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editUuid, setEditUuid] = useState<string | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSeqRef = useRef(0);

  const customers = customersProp ?? internalCustomers;
  const loading = (loadingProp ?? internalLoading) || searchLoading;

  const mergeCustomerList = useCallback(
    (prev: Customer[], customer: Customer) => {
      const matchKey = customer.uuid ?? customer.id;
      const idx = prev.findIndex((c) => (c.uuid ?? c.id) === matchKey);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...customer };
        return next;
      }
      return [...prev, customer];
    },
    [],
  );

  const applyCustomerList = useCallback(
    (list: Customer[]) => {
      if (customersProp == null) {
        setInternalCustomers(list);
      }
      onCustomersChange?.(list);
    },
    [customersProp, onCustomersChange],
  );

  const fetchCustomers = useCallback(
    async (keyword?: string, pageSize = INITIAL_PAGE_SIZE) => {
      const res = await searchReferenceDisplay({
        resource: 'master-data:supply-chain:customer',
        hostResource,
        keyword: keyword?.trim() || undefined,
        pageSize,
      });
      return res.items.map((item) => mapPartnerReferenceDisplayItem(item) as Customer);
    },
    [hostResource],
  );

  const refreshCustomers = useCallback(async () => {
    setInternalLoading(true);
    try {
      const list = await fetchCustomers(undefined, INITIAL_PAGE_SIZE);
      applyCustomerList(list);
      return list;
    } catch (err) {
      if (err instanceof ReferenceDisplayAccessError) {
        messageApi.warning(err.message);
      }
      return [];
    } finally {
      setInternalLoading(false);
    }
  }, [applyCustomerList, fetchCustomers, messageApi]);

  useEffect(() => {
    if (autoLoad && customersProp == null) {
      void refreshCustomers();
    }
  }, [autoLoad, customersProp, refreshCustomers]);

  useEffect(
    () => () => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
      }
    },
    [],
  );

  const handleRemoteSearch = useCallback(
    (raw: string) => {
      if (customersProp != null) return;
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
      }
      const keyword = (raw || '').trim();
      searchTimerRef.current = setTimeout(() => {
        const seq = ++searchSeqRef.current;
        void (async () => {
          setSearchLoading(true);
          try {
            const list = keyword
              ? await fetchCustomers(keyword, SEARCH_PAGE_SIZE)
              : await fetchCustomers(undefined, INITIAL_PAGE_SIZE);
            if (seq !== searchSeqRef.current) return;
            applyCustomerList(list);
          } catch (err) {
            if (seq !== searchSeqRef.current) return;
            if (err instanceof ReferenceDisplayAccessError) {
              messageApi.warning(err.message);
            }
          } finally {
            if (seq === searchSeqRef.current) {
              setSearchLoading(false);
            }
          }
        })();
      }, SEARCH_DEBOUNCE_MS);
    },
    [applyCustomerList, customersProp, fetchCustomers, messageApi],
  );

  const selectedId =
    value != null && value !== '' && value !== SNAPSHOT_ECHO_VALUE ? Number(value) : NaN;

  useEffect(() => {
    if (!Number.isFinite(selectedId)) return;
    if (customers.some((c) => getCustomerId(c) === selectedId)) return;
    if (resolvedById.has(selectedId)) return;

    let cancelled = false;
    setResolvingId(selectedId);
    void resolveReferenceDisplay({
      resource: 'master-data:supply-chain:customer',
      recordIds: [selectedId],
      hostResource,
    })
      .then((items) => {
        if (cancelled || !items.length) return;
        const item = items[0];
        const id = item.id != null ? Number(item.id) : selectedId;
        setResolvedById((prev) => {
          if (prev.has(id)) return prev;
          const next = new Map(prev);
          next.set(id, mapPartnerReferenceDisplayItem(item) as Customer);
          return next;
        });
      })
      .catch((err) => {
        if (err instanceof ReferenceDisplayAccessError) {
          messageApi.warning(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setResolvingId((cur) => (cur === selectedId ? null : cur));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, customers, hostResource, messageApi, resolvedById]);

  const allCustomers = useMemo(() => {
    const seen = new Set<number>();
    const merged: Customer[] = [];
    for (const c of customers) {
      const id = getCustomerId(c);
      if (id == null || seen.has(id)) continue;
      seen.add(id);
      merged.push(c);
    }
    for (const [id, c] of resolvedById) {
      if (!seen.has(id)) merged.push(c);
    }
    return merged;
  }, [customers, resolvedById]);

  const snapshotDisplayLabel = useMemo(() => {
    if (snapshotName == null || snapshotName === '') return undefined;
    const text = String(snapshotName).trim();
    return text || undefined;
  }, [snapshotName]);

  const options = useMemo(() => {
    const base = allCustomers.map((c) => ({
      value: getCustomerId(c),
      label: formatCustomerLabel(c),
    }));
    if (!Number.isFinite(selectedId)) {
      // 无 id、仅有名称快照：注入占位选项，避免编辑回显空白
      if (snapshotDisplayLabel) {
        return [{ value: SNAPSHOT_ECHO_VALUE, label: snapshotDisplayLabel }, ...base];
      }
      return base;
    }
    if (base.some((o) => o.value === selectedId)) {
      return base;
    }
    const resolved = resolvedById.get(selectedId);
    const label =
      (resolved ? formatCustomerLabel(resolved) : undefined) ??
      snapshotDisplayLabel ??
      (resolvingId === selectedId ? snapshotDisplayLabel ?? '\u00A0' : undefined);
    if (!label) return base;
    return [...base, { value: selectedId, label }];
  }, [allCustomers, selectedId, resolvedById, snapshotDisplayLabel, resolvingId]);

  const displayValue = Number.isFinite(selectedId)
    ? value
    : snapshotDisplayLabel
      ? SNAPSHOT_ECHO_VALUE
      : value;

  const handleChange = useCallback(
    (nextValue: number | string | undefined, option: unknown) => {
      if (nextValue === SNAPSHOT_ECHO_VALUE) {
        return;
      }
      onChange?.(nextValue, option as Parameters<NonNullable<UniDropdownProps['onChange']>>[1]);
      if (nextValue == null || nextValue === '') {
        onCustomerPick?.(null);
        return;
      }
      const id = Number(nextValue);
      if (!Number.isFinite(id) || id <= 0) {
        onCustomerPick?.(null);
        return;
      }
      const cached = allCustomers.find((x) => getCustomerId(x) === id);
      if (cached) {
        onCustomerPick?.(cached);
        return;
      }
      setResolvingId(id);
      void resolveReferenceDisplay({
        resource: 'master-data:supply-chain:customer',
        recordIds: [id],
        hostResource,
      })
        .then((items) => {
          if (!items.length) {
            onCustomerPick?.(null);
            return;
          }
          const mapped = mapPartnerReferenceDisplayItem(items[0]) as Customer;
          setResolvedById((prev) => {
            const next = new Map(prev);
            next.set(id, mapped);
            return next;
          });
          onCustomerPick?.(mapped);
        })
        .catch((err) => {
          if (err instanceof ReferenceDisplayAccessError) {
            messageApi.warning(err.message);
          }
          onCustomerPick?.(null);
        })
        .finally(() => {
          setResolvingId((cur) => (cur === id ? null : cur));
        });
    },
    [allCustomers, hostResource, messageApi, onChange, onCustomerPick],
  );

  const openCreate = useCallback(() => {
    setEditUuid(null);
    setFormOpen(true);
  }, []);

  const openEdit = useCallback(
    (customerId: unknown) => {
      const c = allCustomers.find((x) => getCustomerId(x) === customerId);
      const uuid = c?.uuid;
      if (!uuid) {
        messageApi.warning('无法编辑该客户，请刷新客户列表后重试');
        return;
      }
      setEditUuid(String(uuid));
      setFormOpen(true);
    },
    [allCustomers, messageApi],
  );

  const handleSuccess = useCallback(
    (customer: Customer) => {
      const nextList = mergeCustomerList(allCustomers, customer);
      if (customersProp == null) {
        setInternalCustomers(nextList);
      }
      onCustomersChange?.(nextList);
      onCustomerPick?.(customer);
      onChange?.(customer.id, {
        value: customer.id,
        label: formatCustomerLabel(customer),
      });
      setFormOpen(false);
      setEditUuid(null);
    },
    [allCustomers, customersProp, mergeCustomerList, onChange, onCustomerPick, onCustomersChange],
  );

  const canManageCustomer = canReadReferenceResource(currentUser, 'master-data:supply-chain:customer');

  const optionPending =
    Number.isFinite(selectedId) && !options.some((o) => o.value === selectedId);

  return (
    <>
      <UniDropdown
        {...rest}
        value={displayValue}
        showSearch
        allowClear
        filterOption={false}
        onSearch={handleRemoteSearch}
        loading={loading || (optionPending && resolvingId === selectedId)}
        options={options}
        onChange={handleChange}
        quickCreate={
          canManageCustomer
            ? {
                label: '快速新建',
                onClick: openCreate,
              }
            : undefined
        }
        quickEdit={
          canManageCustomer
            ? {
                label: '编辑客户',
                onEdit: openEdit,
              }
            : undefined
        }
        advancedSearch={{
          label: '高级搜索',
          fields: [{ name: 'keyword', label: '关键词' }],
          onSearch: async (values) => {
            try {
              const res = await searchReferenceDisplay({
                resource: 'master-data:supply-chain:customer',
                hostResource,
                keyword: values.keyword,
                pageSize: REFERENCE_DISPLAY_MAX_PAGE_SIZE,
              });
              const mapped = res.items.map(
                (item) => mapPartnerReferenceDisplayItem(item) as Customer,
              );
              let next = allCustomers;
              for (const c of mapped) {
                next = mergeCustomerList(next, c);
              }
              if (customersProp == null) {
                setInternalCustomers(mapped.length ? mapped : next);
              }
              onCustomersChange?.(mapped.length ? mapped : next);
              return referenceDisplayToIdOptions(res.items);
            } catch (err) {
              if (err instanceof ReferenceDisplayAccessError) {
                messageApi.warning(err.message);
              }
              return [];
            }
          },
        }}
      />
      <CustomerFormModal
        open={formOpen}
        zIndex={modalZIndex}
        hostResource={hostResource}
        onClose={() => {
          setFormOpen(false);
          setEditUuid(null);
        }}
        editUuid={editUuid}
        onSuccess={handleSuccess}
      />
    </>
  );
};
