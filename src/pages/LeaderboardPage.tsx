import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, formatDate, formatDuration, formatNumber } from '@/lib/utils';
import type { LeaderboardEntry } from '@/types';
import { Avatar, EmptyState, PageHeader } from '@/components/ui';

type Period = 'weekly' | 'monthly' | 'all';
type SortBy = 'combined' | 'messages' | 'voice';

export function LeaderboardPage() {
  const [period, setPeriod] = useState<Period>('all');
  const [sortBy, setSortBy] = useState<SortBy>('combined');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [trackingStartedAt, setTrackingStartedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getLeaderboard(period, sortBy)
      .then((res) => {
        if (!active) return;
        setEntries(res.entries);
        setTrackingStartedAt(res.trackingStartedAt);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period, sortBy]);

  const hasVoiceData = entries.some((e) => e.voiceMinutes > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leaderboard"
        description={
          trackingStartedAt
            ? `Most active members in The NXT since ${formatDate(trackingStartedAt)}.`
            : 'Most active members in The NXT.'
        }
      />

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex rounded-[8px] border border-border bg-surface p-0.5">
          {(
            [
              ['weekly', 'Weekly'],
              ['monthly', 'Monthly'],
              ['all', 'All Time'],
            ] as [Period, string][]
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setPeriod(val)}
              className={cn(
                'rounded-[6px] px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                period === val ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink-secondary'
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-[8px] border border-border bg-surface p-0.5">
          {(
            hasVoiceData
              ? ([
                  ['combined', 'Overall'],
                  ['messages', 'Messages'],
                  ['voice', 'Voice Time'],
                ] as [SortBy, string][])
              : ([
                  ['combined', 'Overall'],
                  ['messages', 'Messages'],
                ] as [SortBy, string][])
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setSortBy(val)}
              className={cn(
                'rounded-[6px] px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                sortBy === val ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink-secondary'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="surface-panel p-10 text-center text-[13px] text-ink-muted">Loading rankings...</div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-4.5 w-4.5" />}
          title="No activity recorded yet"
          description="Rankings update automatically as members chat in the server."
        />
      ) : (
        <div className="surface-panel overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="divider-b text-[11.5px] font-medium uppercase tracking-wider text-ink-muted">
                <th className="py-3 pl-4 pr-3 w-14">Rank</th>
                <th className="py-3 px-3">Member</th>
                <th className="py-3 px-3 text-right">Messages</th>
                {hasVoiceData && <th className="py-3 px-3 text-right">Voice Time</th>}
                <th className="py-3 pl-3 pr-4 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-[13px]">
              {entries.map((entry) => (
                <tr key={entry.userId} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 pl-4 pr-3 font-mono text-ink-muted tabular-nums">#{entry.rank}</td>
                  <td className="py-3 px-3">
                    <Link to={`/members/${entry.userId}`} className="flex items-center gap-3 hover:opacity-90">
                      <Avatar src={entry.avatarUrl} name={entry.displayName} size="sm" />
                      <div className="min-w-0">
                        <div className="font-medium text-ink truncate">{entry.displayName}</div>
                        <div className="text-[11.5px] text-ink-muted truncate">@{entry.username}</div>
                      </div>
                    </Link>
                  </td>
                  <td className="py-3 px-3 text-right text-ink-secondary tabular-nums">
                    {formatNumber(entry.messageCount)}
                  </td>
                  {hasVoiceData && (
                    <td className="py-3 px-3 text-right text-ink-secondary tabular-nums">
                      {formatDuration(entry.voiceMinutes)}
                    </td>
                  )}
                  <td className="py-3 pl-3 pr-4 text-right font-medium text-ink tabular-nums">
                    {formatNumber(entry.score)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
