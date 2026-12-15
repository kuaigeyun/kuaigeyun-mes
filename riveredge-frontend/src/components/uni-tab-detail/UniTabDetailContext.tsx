/**
 * UniTabDetail 上下文：页面壳把单据类型 / id / 当前数据 / 自定义字段 / 生命周期提供给子件，
 * 基本信息表、印章等不必逐个透传。
 */

import React, { createContext, useContext } from 'react';
import type { UniTabDetailContextValue } from './types';

const UniTabDetailContext = createContext<UniTabDetailContextValue | null>(null);

export function UniTabDetailProvider({
  value,
  children,
}: {
  value: UniTabDetailContextValue;
  children: React.ReactNode;
}) {
  return <UniTabDetailContext.Provider value={value}>{children}</UniTabDetailContext.Provider>;
}

export function useUniTabDetail(): UniTabDetailContextValue {
  const value = useContext(UniTabDetailContext);
  if (!value) throw new Error('useUniTabDetail 须在 UniTabDetail 内使用');
  return value;
}

/** 可在 UniTabDetail 之外复用的子件（如印章）用：拿不到上下文时返回 null */
export function useOptionalUniTabDetail(): UniTabDetailContextValue | null {
  return useContext(UniTabDetailContext);
}
