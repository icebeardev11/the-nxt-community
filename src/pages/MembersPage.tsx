import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDuration, formatNumber } from '@/lib/utils';
import type { BotHealth, MemberSummary } from '@/types';
import { Avatar, Badge, EmptyState, PageHeader } from '@/components/ui';

export function MembersPage() {
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [intents, setIntents] = useState<BotHealth['intents'] | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('status');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      api
        .getMembers(search, sort)
        .then((res) => {
          setMembers(res.members);
          setTotalCount(res.totalCount);
          setIntents(res.intents);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [search, sort]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Members"
        description={`Browse and search members of The NXT (${formatNumber(totalCount)} total on Discord, ${formatNumber(members.length)} shown).`}
      />

      {intents && !intents.guildMembers && (
        <div className="rounded-[10px] border border-amber-500/20 bg-amber-500/[0.05] px-4 py-3 text-[12.5px] text-amber-200">
          Server Members Intent is currently disabled in the Discord Developer Portal. Enable it to sync the complete member directory and presence status.
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by username or display name..."
            className="w-full rounded-[8px] border border-border bg-surface pl-9 pr-3 py-2 text-[13px] text-ink placeholder:text-ink-muted focus:outline-none focus:border-border-strong"
          />
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="rounded-[8px] border border-border bg-surface px-3 py-2 text-[13px] text-ink focus:outline-none focus:border-border-strong"
        >
          <option value="status">Sort: Online Status</option>
          <option value="messages">Sort: Most Messages</option>
          <option value="voice">Sort: Most Voice Time</option>
          <option value="joined">Sort: Join Date</option>
          <option value="name">Sort: Name (A–Z)</option>
        </select>
      </div>

      {loading ? (
        <div className="surface-panel p-10 text-center text-[13px] text-ink-muted">Loading members...</div>
      ) : members.length === 0 ? (
        <EmptyState
          icon={<Users className="h-4.5 w-4.5" />}
          title="No members matched"
          description={
            search
              ? 'Try clearing your search filter to see all members.'
              : 'Member data will appear once the Discord bot connects and syncs the server.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {members.map((m) => (
            <Link
              key={m.id}
              to={`/members/${m.id}`}
              className="surface-panel p-4 flex flex-col gap-3 hover:border-border-strong hover:bg-surface-raised transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar src={m.avatarUrl} name={m.displayName} size="md" status={m.status} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13.5px] font-medium text-ink truncate">{m.displayName}</span>
                    {m.bot && <Badge variant="blue">BOT</Badge>}
                  </div>
                  <div className="text-[12px] text-ink-muted truncate">@{m.username}</div>
                </div>
              </div>

              {m.roles.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {m.roles.slice(0, 3).map((r) => (
                    <span
                      key={r.id}
                      className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-white/[0.02] px-1.5 py-0.5 text-[10.5px] text-ink-secondary"
                    >
                      {r.color && (
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: r.color }} />
                      )}
                      {r.name}
                    </span>
                  ))}
                </div>
              )}

              {(m.messageCount > 0 || m.voiceMinutes > 0) && (
                <div className="pt-2 divider-t flex items-center justify-between text-[11.5px] text-ink-muted tabular-nums">
                  <span>{formatNumber(m.messageCount)} messages</span>
                  {m.voiceMinutes > 0 && <span>{formatDuration(m.voiceMinutes)} voice</span>}
                </div>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
