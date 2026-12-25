import React, { useEffect, useState } from 'react';
import { Megaphone, Pin } from 'lucide-react';
import { api } from '@/lib/api';
import { useLive } from '@/lib/socket';
import { cn, formatDate } from '@/lib/utils';
import type { CommunityUpdate } from '@/types';
import { Badge, EmptyState, PageHeader } from '@/components/ui';

const CATEGORIES = [
  ['all', 'All'],
  ['announcement', 'Announcements'],
  ['server', 'Server'],
  ['website', 'Website'],
  ['feature', 'Features'],
  ['improvement', 'Improvements'],
];

export function UpdatesPage() {
  const { socket } = useLive();
  const [category, setCategory] = useState('all');
  const [updates, setUpdates] = useState<CommunityUpdate[]>([]);
  const [loading, setLoading] = useState(true);

  const load = (cat: string) => {
    setLoading(true);
    api
      .getUpdates(cat)
      .then((res) => setUpdates(res.updates))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load(category);
  }, [category]);

  useEffect(() => {
    if (!socket) return;
    const onChange = () => load(category);
    socket.on('updates:changed', onChange);
    return () => {
      socket.off('updates:changed', onChange);
    };
  }, [socket, category]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Updates"
        description="Official changelog, announcements, server improvements, and website releases for The NXT."
      />

      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map(([val, label]) => (
          <button
            key={val}
            onClick={() => setCategory(val)}
            className={cn(
              'rounded-[7px] border px-3 py-1.5 text-[12.5px] font-medium transition-colors',
              category === val
                ? 'bg-surface-raised border-border-strong text-ink'
                : 'bg-surface border-border text-ink-muted hover:text-ink-secondary'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="surface-panel p-10 text-center text-[13px] text-ink-muted">Loading updates...</div>
      ) : updates.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-4.5 w-4.5" />}
          title="No updates published"
          description="Administrators can publish server updates, announcements, and website changelog notes from the Admin Panel."
        />
      ) : (
        <div className="space-y-4">
          {updates.map((u) => (
            <article key={u.id} className="surface-panel p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant={u.category === 'announcement' ? 'amber' : u.category === 'feature' ? 'green' : 'default'}>
                    {u.category}
                  </Badge>
                  {u.pinned && (
                    <Badge variant="blue">
                      <Pin className="h-3 w-3" /> Pinned
                    </Badge>
                  )}
                </div>
                <span className="text-[12px] text-ink-muted tabular-nums">{formatDate(u.publishedAt)}</span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-[16px] font-semibold tracking-tight text-ink">{u.title}</h2>
                <p className="text-[13.5px] text-ink-secondary">{u.summary}</p>
              </div>

              <div className="pt-3 divider-t text-[13.5px] text-ink-secondary leading-relaxed whitespace-pre-wrap">
                {u.content}
              </div>

              <div className="text-[11.5px] text-ink-muted">Published by {u.authorName}</div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
