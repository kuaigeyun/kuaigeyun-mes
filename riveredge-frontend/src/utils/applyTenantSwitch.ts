/**
 * 租户软切换：更新会话上下文后清缓存并跳转首页，避免 location.reload() 重解析巨量 vendor。
 *
 * 频繁切换时必须：取消上一波请求 → 再清缓存；并串行化侧效，避免叠风暴打满后端连接池。
 */
import type { QueryClient } from '@tanstack/react-query';
import type { NavigateFunction } from 'react-router-dom';
import { useGlobalStore } from '../stores/globalStore';
import { useUserPreferenceStore } from '../stores/userPreferenceStore';
import { clearAllSessionTabs } from '../stores/sessionTabsCache';
import { clearTabsData } from '../stores/tabsStorage';
import { applyAppShellFromLocalCache, abandonAppShellRefreshInFlight, refreshAppShellFromApi } from './appShellSessionInit';
import { resolvePostLoginHomePath } from './tenantHomePath';
import { abortAllInflightApiRequests, isRequestCancellation } from './requestCancellation';

let tenantSwitchGeneration = 0;

export function getTenantSwitchGeneration(): number {
  return tenantSwitchGeneration;
}

/**
 * 切换组织前必须先中断在途 HTTP（不仅是 React Query cancelQueries）。
 * 供顶栏组织选择器在打 switch-tenant 之前调用，避免旧请求与换票叠打连接池。
 */
export function prepareTenantSwitchNetwork(): void {
  abortAllInflightApiRequests();
}

/** 组织选择器列表与当前租户无关（超管=平台列表，普通用户=账号可切换列表），清业务缓存后必须立刻回填 */
const TENANT_SELECTOR_OPTIONS_QUERY_ROOT = 'tenant-selector-options';

/** 切换租户后使侧栏/业务 Query 与主题语言按新租户重新拉取 */
export async function applyTenantSwitchSideEffects(
  queryClient: QueryClient,
  navigate: NavigateFunction,
): Promise<void> {
  const generation = ++tenantSwitchGeneration;

  const preservedTenantSelectorOptions = queryClient
    .getQueriesData<unknown>({ queryKey: [TENANT_SELECTOR_OPTIONS_QUERY_ROOT] })
    .filter(([, data]) => data != null);

  // 仅 cancelQueries 拦不住未接 RQ signal 的 fetch；先 abort 在途 apiRequest
  abortAllInflightApiRequests();
  await queryClient.cancelQueries();
  if (generation !== tenantSwitchGeneration) return;

  abandonAppShellRefreshInFlight();
  queryClient.clear();
  // 标签会话/本地标签缓存按租户隔离；切换时清掉，避免上一组织打开的质检等页签残留
  clearAllSessionTabs();
  clearTabsData();

  for (const [queryKey, data] of preservedTenantSelectorOptions) {
    queryClient.setQueryData(queryKey, data);
  }

  useGlobalStore.getState().incrementApplicationMenuVersion();

  useUserPreferenceStore.getState().rehydrateFromStorage();
  applyAppShellFromLocalCache();

  let homePath: string;
  try {
    homePath = await resolvePostLoginHomePath();
  } catch {
    homePath = '/';
  }
  navigate(homePath, { replace: true });

  try {
    await refreshAppShellFromApi({ force: true });
  } catch (error) {
    if (generation !== tenantSwitchGeneration && isRequestCancellation(error)) {
      return;
    }
    throw error;
  }
  if (generation !== tenantSwitchGeneration) return;
}
