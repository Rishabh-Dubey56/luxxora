'use client';

import Link from 'next/link';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import type { NotificationDto, Page } from '@luxora/shared-types';
import { api, messageOf } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { keys, useChange } from '@/lib/queries';
import { EmptyState, ErrorState, Skeleton } from '../ui/bits';
import { Button } from '../ui/button';

type List = Page<NotificationDto> & { unread: number };
const KEY = ['notifications', 'all'];

export function NotificationsView() {
  const client = useQueryClient();
  const list = useInfiniteQuery({ queryKey: KEY, queryFn: ({ pageParam }) => api<List>(`/notifications?page=${pageParam}`), initialPageParam: 1, getNextPageParam: (last) => (last.page < last.pageCount ? last.page + 1 : undefined) });
  const readAll = useChange((_: void) => api('/notifications/read-all', { method: 'POST' }), { refresh: [keys.notifications] });
  const read = (id: string) => void api(`/notifications/${id}/read`, { method: 'POST' }).then(() => client.invalidateQueries({ queryKey: keys.notifications })).catch(() => {});
  if (list.error) return <ErrorState message={messageOf(list.error)} retry={<Button onClick={() => void list.refetch()}>Try again</Button>} />;
  if (!list.data) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>;
  const items = list.data.pages.flatMap((p) => p.items);
  if (!items.length) return <EmptyState icon={Bell} title="Nothing new">News about your orders, returns and refunds appears here.</EmptyState>;
  return (
    <>
      {list.data.pages[0]!.unread > 0 && <div className="mb-4 flex justify-end"><Button size="sm" variant="outline" loading={readAll.isPending} onClick={() => readAll.mutate()}>Mark all as read</Button></div>}
      <ul className="overflow-hidden rounded-xl border border-line bg-surface">
        {items.map((n) => {
          const body = (
            <>
              <span aria-hidden className={`mt-2 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-white/14' : 'bg-neon shadow-[0_0_12px_rgb(192_132_252)]'}`} />
              <span className="min-w-0"><span className="block font-semibold">{n.title}{!n.readAt && <span className="sr-only"> (unread)</span>}</span><span className="mt-0.5 block text-[0.95rem] text-muted">{n.body}</span><span className="nums mt-1 block text-sm text-muted/80">{formatDateTime(n.createdAt)}</span></span>
            </>
          );
          const row = 'flex w-full gap-4 p-5 text-left transition-colors hover:bg-primary/8';
          return (
            <li key={n.id} className="border-b border-line last:border-0">
              {n.link ? <Link href={n.link} onClick={() => n.readAt || read(n.id)} className={row}>{body}</Link> : n.readAt ? <div className={row}>{body}</div> : <button type="button" onClick={() => read(n.id)} className={row}>{body}</button>}
            </li>
          );
        })}
      </ul>
      {list.hasNextPage && <div className="mt-6 text-center"><Button variant="outline" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>Show older</Button></div>}
    </>
  );
}
