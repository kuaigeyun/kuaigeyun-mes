/**
 * 快智造：按菜单路径预取页面 chunk（与 index.tsx 中 lazy 同源），hover 菜单时触发，减轻「点击后等白屏」。
 * 自动预取仅限当前业务分组内可访问的少量页面。
 */

import { canPrefetchRoutes } from '../../utils/routePrefetchPolicy';

const pageModules = import.meta.glob('./pages/**/*.tsx') as Record<string, () => Promise<unknown>>;

/** 与 Route path 不一致的页面模块（其余默认 ./pages/{route}/index.tsx） */
const ROUTE_MODULE_OVERRIDES: Record<string, string> = {
  'plan-management/production-control-tower':
    './pages/plan-management/production-plans/ProductionControlTower.tsx',
  // 生产终端路由已下线
  // 'production-execution/terminal': './pages/production-execution/work-orders/kiosk.tsx',
};

/** 销售订单 / 采购订单 / 工单 / 库存 / 应用首页 */
export const KUZHI_TOP_PREFETCH_ROUTES: readonly string[] = [
  '/apps/kuaizhizao',
  '/apps/kuaizhizao/sales-management/sales-orders',
  '/apps/kuaizhizao/purchase-management/purchase-orders',
  '/apps/kuaizhizao/production-execution/work-orders',
  '/apps/kuaizhizao/warehouse-management/inventory',
];

const pageLoads = new Map<string, Promise<void>>();

function runLoader(key: string | undefined): Promise<void> {
  if (!key || !canPrefetchRoutes()) return Promise.resolve();
  const load = pageModules[key];
  if (!load) return Promise.resolve();
  const pending = pageLoads.get(key);
  if (pending) return pending;
  const result = load().then(() => {}, () => { pageLoads.delete(key); });
  pageLoads.set(key, result);
  return result;
}

/**
 * @param fullPath 菜单 path，如 /apps/kuaizhizao/sales-management/sales-orders
 */
export function prefetchKuaizhizaoRoute(fullPath: string | undefined): Promise<void> {
  if (!fullPath || !/^\/apps\/kuaizhizao(?:\/|$)/.test(fullPath)) return Promise.resolve();

  const raw = fullPath.split('?')[0].replace(/\/$/, '');
  const base = '/apps/kuaizhizao';
  const rel = raw === base ? '' : raw.startsWith(`${base}/`) ? raw.slice(base.length + 1) : '';

  if (!rel) {
    return runLoader('./pages/dashboard/index.tsx');
  }

  if (/\/work-orders\/[^/]+\/kiosk$/.test(rel)) {
    return runLoader('./pages/production-execution/work-orders/detail-kiosk.tsx');
  }

  const override = ROUTE_MODULE_OVERRIDES[rel];
  if (override) {
    return runLoader(override);
  }

  const asIndex = `./pages/${rel}/index.tsx`;
  if (pageModules[asIndex]) {
    return runLoader(asIndex);
  }

  const asFile = `./pages/${rel}.tsx`;
  if (pageModules[asFile]) {
    return runLoader(asFile);
  }
  return Promise.resolve();
}

export function selectKuaizhizaoPrefetchRoutes(currentPath: string, allowedPaths: readonly string[]): string[] {
  const current = currentPath.split('?')[0].replace(/\/$/, '');
  const match = current.match(/^\/apps\/kuaizhizao(?:\/([^/]+))?(?:\/|$)/);
  if (!match) return [];
  const prefix = '/apps/kuaizhizao' + (match[1] ? `/${match[1]}` : '');
  const allowed = new Set(allowedPaths);
  return [...new Set([...KUZHI_TOP_PREFETCH_ROUTES, ...allowedPaths])].filter((path) =>
    path !== current && allowed.has(path) && path.startsWith(prefix + '/'),
  ).slice(0, 2);
}

/** One import at a time; route/account/menu changes cancel work not yet started. */
export function schedulePrefetchKuaizhizaoTopRoutes(
  currentPath: string,
  allowedPaths: readonly string[],
): () => void {
  const paths = selectKuaizhizaoPrefetchRoutes(currentPath, allowedPaths);
  if (!paths.length || !canPrefetchRoutes()) return () => {};
  let cancelled = false;
  let idleId: number | undefined;
  let timerId: number | undefined;
  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };
  const schedule = () => {
    if (cancelled || !paths.length || !canPrefetchRoutes()) return;
    const run = async () => {
      if (cancelled || !canPrefetchRoutes()) return;
      await prefetchKuaizhizaoRoute(paths.shift());
      schedule();
    };
    if (idleWindow.requestIdleCallback) {
      idleId = idleWindow.requestIdleCallback(() => { void run(); }, { timeout: 4000 });
    } else {
      timerId = window.setTimeout(() => { void run(); }, 1800);
    }
  };
  schedule();
  return () => {
    cancelled = true;
    if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId);
    if (timerId !== undefined) window.clearTimeout(timerId);
  };
}
