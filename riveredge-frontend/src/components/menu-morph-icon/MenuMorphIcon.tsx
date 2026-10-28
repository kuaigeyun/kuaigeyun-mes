/**
 * 侧栏菜单图标：hover 时从统一「起始通用图标」Morphicons 形变到当前菜单图标；
 * 静止态始终显示当前图标，离开后不停留在通用图标。
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MorphIcon, type MorphHandle } from 'morphicons/react';
import type { IconNode } from 'lucide';
import { getLucideIconNode } from '../../utils/lucideIconNodes';
import {
  resolveLucidePascalFromComponent,
  resolveMenuIconComponent,
  resolveMenuIconLucidePascalName,
} from '../../utils/manufacturingIcons';

/** 全站菜单 hover 形变共用的起始图标（临时通用） */
const MENU_MORPH_START_NODE: IconNode | null =
  getLucideIconNode('Circle') || getLucideIconNode('Minus') || getLucideIconNode('Shapes');

/** 动画约 0.8s 到位（临界阻尼 ζ≈1；Morphicons 无独立 speed，用 stiffness/damping） */
const MENU_MORPH_SPRING = { stiffness: 48, damping: 14 } as const;

export type MenuMorphIconProps = {
  /** ManufacturingIcons 预置键或 Lucide PascalCase */
  iconKey?: string;
  /** 已知 lucide-react 组件时反查 PascalCase */
  lucideComponent?: React.ComponentType<any>;
  /** 直接指定 Lucide PascalCase */
  lucideName?: string;
  size?: number;
  className?: string;
  strokeWidth?: number;
  color?: string;
};

export const MenuMorphIcon: React.FC<MenuMorphIconProps> = ({
  iconKey,
  lucideComponent,
  lucideName: lucideNameProp,
  size = 16,
  className,
  strokeWidth = 2,
  color = 'currentColor',
}) => {
  const hostRef = useRef<HTMLSpanElement>(null);
  const morphRef = useRef<MorphHandle>(null);
  const endNodeRef = useRef<IconNode | null>(null);
  const [motionOk, setMotionOk] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setMotionOk(!mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const lucideName = useMemo(() => {
    if (lucideNameProp?.trim()) return lucideNameProp.trim();
    if (iconKey?.trim()) return resolveMenuIconLucidePascalName(iconKey) ?? '';
    if (lucideComponent) return resolveLucidePascalFromComponent(lucideComponent) ?? '';
    return '';
  }, [iconKey, lucideComponent, lucideNameProp]);

  const endNode = useMemo(
    () => (lucideName ? getLucideIconNode(lucideName) : null),
    [lucideName],
  );
  endNodeRef.current = endNode;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const item = host.closest(
      '.ant-menu-item, .ant-menu-submenu-title, .ant-pro-base-menu-inline-item, .ant-pro-base-menu-inline-submenu-title',
    );
    if (!item) return;

    const onEnter = () => {
      const end = endNodeRef.current;
      const start = MENU_MORPH_START_NODE;
      const handle = morphRef.current;
      if (!end || !handle) return;
      if (!motionOk || !start || start === end) {
        handle.set(end);
        return;
      }
      // 起始：通用图标 → 结束：当前菜单图标
      handle.set(start);
      handle.morphTo(end, MENU_MORPH_SPRING);
    };

    const onLeave = () => {
      const end = endNodeRef.current;
      if (end) morphRef.current?.set(end);
    };

    item.addEventListener('mouseenter', onEnter);
    item.addEventListener('mouseleave', onLeave);
    return () => {
      item.removeEventListener('mouseenter', onEnter);
      item.removeEventListener('mouseleave', onLeave);
    };
  }, [lucideName, motionOk]);

  const hostStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: size,
    height: size,
    lineHeight: 0,
    flexShrink: 0,
  };

  if (endNode) {
    return (
      <span ref={hostRef} className={className} style={hostStyle}>
        <MorphIcon
          ref={morphRef}
          icon={endNode}
          size={size}
          strokeWidth={strokeWidth}
          color={color}
          spring={MENU_MORPH_SPRING}
          reducedMotion="user"
        />
      </span>
    );
  }

  const Fallback =
    (iconKey ? resolveMenuIconComponent(iconKey) : null) || lucideComponent || null;
  if (!Fallback) return null;
  return (
    <span ref={hostRef} className={className} style={hostStyle}>
      <Fallback size={size} strokeWidth={strokeWidth} color={color} />
    </span>
  );
};

export default MenuMorphIcon;
