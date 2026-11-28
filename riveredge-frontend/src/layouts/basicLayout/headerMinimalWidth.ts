/** 视口宽度低于此值时顶栏仅保留基础入口（Logo/菜单/用户） */
export const HEADER_MINIMAL_MAX_WIDTH_PX = 1100;

export function isViewportHeaderMinimal(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < HEADER_MINIMAL_MAX_WIDTH_PX;
}