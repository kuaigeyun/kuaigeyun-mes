import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listImConversations } from '../../services/im';
import { getUserMessageStats } from '../../services/userMessage';
import { useCurrentUser } from '../../hooks/useCurrentUser';

/** 顶栏未读：实时推送失败时的兜底。多个页签各开一份，短于 60 秒会把单进程接口排满并顶出 504。 */
const HEADER_POLL_MS = 60_000;

export function useImUnreadTotal(enabled: boolean): number {
  const currentUser = useCurrentUser();
  const tenantId = currentUser?.tenant_id ?? null;

  const { data: conversations } = useQuery({
    queryKey: ['imConversations', tenantId],
    queryFn: () => listImConversations({ page: 1, page_size: 50 }),
    enabled: enabled && tenantId != null,
    staleTime: HEADER_POLL_MS,
    refetchInterval: enabled ? HEADER_POLL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });

  const { data: messageStats } = useQuery({
    queryKey: ['userMessageStats', tenantId],
    queryFn: getUserMessageStats,
    enabled: enabled && tenantId != null,
    staleTime: HEADER_POLL_MS,
    refetchInterval: enabled ? HEADER_POLL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });

  return useMemo(() => {
    const imUnread = (conversations?.items ?? []).reduce(
      (sum, item) => sum + (item.unread_count || 0),
      0,
    );
    return imUnread + (messageStats?.unread ?? 0);
  }, [conversations?.items, messageStats?.unread]);
}
