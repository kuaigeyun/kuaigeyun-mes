import React, { useMemo } from 'react';
import { ModuleFeedList, type ModuleFeedItem } from './ModuleFeedList';
import { useModuleCenterEmptyText } from './moduleCenterEmptyText';

export type ModuleQueueRowMapper<T> = {
  id: (row: T, index: number) => string | number;
  title: (row: T) => React.ReactNode;
  subtitle?: (row: T) => React.ReactNode;
  meta?: (row: T) => React.ReactNode;
  tag?: (row: T) => { label: React.ReactNode; color?: string } | null | undefined;
  onClick?: (row: T) => void;
};

export function mapModuleQueueRows<T>(
  rows: T[],
  mapper: ModuleQueueRowMapper<T>,
  max?: number,
): ModuleFeedItem[] {
  const slice = max != null ? rows.slice(0, max) : rows;
  return slice.map((row, index) => {
    const tag = mapper.tag?.(row);
    return {
      id: mapper.id(row, index),
      title: mapper.title(row),
      subtitle: mapper.subtitle?.(row),
      meta: mapper.meta?.(row),
      ...(tag ? { tag } : {}),
      ...(mapper.onClick ? { onClick: () => mapper.onClick!(row) } : {}),
    };
  });
}

/** 模块中心单据队列：列表形态，替代瀑布流内 Table */
export function ModuleQueueList<T>({
  rows,
  mapper,
  emptyText,
  max,
}: {
  rows: T[];
  mapper: ModuleQueueRowMapper<T>;
  /** 默认统一为 common.noData（暂无数据） */
  emptyText?: string;
  max?: number;
}) {
  const items = useMemo(() => mapModuleQueueRows(rows, mapper, max), [rows, mapper, max]);
  const emptyDescription = useModuleCenterEmptyText(emptyText);
  return <ModuleFeedList items={items} emptyText={emptyDescription} />;
}

export default ModuleQueueList;