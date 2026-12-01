import type { QueryClient } from '@tanstack/react-query';

export const NAVIGATION_MENU_TREE_QUERY_KEY = 'navigationMenuTree';

// The version belongs to the session store, not to a particular layout mount.
const handledVersion = new WeakMap<QueryClient, number>();

export function invalidateChangedMenu(client: QueryClient, version: number): void {
  if (version <= (handledVersion.get(client) ?? 0)) return;
  handledVersion.set(client, version);
  void client.invalidateQueries({ queryKey: [NAVIGATION_MENU_TREE_QUERY_KEY] });
  void client.invalidateQueries({ queryKey: ['dashboard-menu-tree'] });
}
