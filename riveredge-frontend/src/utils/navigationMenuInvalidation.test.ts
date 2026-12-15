import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { invalidateChangedMenu, NAVIGATION_MENU_TREE_QUERY_KEY } from './navigationMenuInvalidation';

it('reuses a fresh menu on remount but fetches again for a new menu version', async () => {
  const client = new QueryClient();
  const fetchMenu = vi.fn(async () => ['orders']);
  const options = {
    queryKey: [NAVIGATION_MENU_TREE_QUERY_KEY, 7],
    queryFn: fetchMenu,
    staleTime: 300_000,
  };
  await client.fetchQuery(options);
  let stop = new QueryObserver(client, options).subscribe(() => {});
  try {
    invalidateChangedMenu(client, 0);
    expect(fetchMenu).toHaveBeenCalledTimes(1);
    invalidateChangedMenu(client, 1);
    await vi.waitFor(() => expect(client.isFetching()).toBe(0));
    expect(fetchMenu).toHaveBeenCalledTimes(2);

    stop();
    stop = new QueryObserver(client, options).subscribe(() => {});
    invalidateChangedMenu(client, 1);
    expect(fetchMenu).toHaveBeenCalledTimes(2);
    invalidateChangedMenu(client, 2);
    await vi.waitFor(() => expect(client.isFetching()).toBe(0));
    expect(fetchMenu).toHaveBeenCalledTimes(3);
  } finally {
    stop();
    client.clear();
  }
});
