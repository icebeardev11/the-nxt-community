import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Mic, Trophy } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, formatDate, formatDuration, formatNumber } from '@/lib/utils';
import type { LeaderboardEntry } from '@/types';
import { Avatar, EmptyState, PageHeader } from '@/components/ui';

type Period = 'weekly' | 'monthly' | 'all';

function RankBadge({ rank }: { rank: number }) {
  return (
    <span
      className={cn(
        'w-6 text-[12px] font-mono tabular-nums shrink-0',
        rank === 1
          ? 'font-semibold text-amber-400'
          : rank === 2
            ? 'font-semibold text-slate-300'
            : rank === 3
              ? 'font-semibold text-orange-400'
              : 'text-ink-muted'
      )}
    >
      #{rank}
    </span>
  );
}

export function LeaderboardPage() {
  const [period, setPeriod] = useState<Period>('all');
  const [combined, setCombined] = useState<LeaderboardEntry[]>([]);
  const [chatEntries, setChatEntries] = useState<LeaderboardEntry[]>([]);
  const [voiceEntries, setVoiceEntries] = useState<LeaderboardEntry[]>([]);
  const [trackingStartedAt, setTrackingStartedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getLeaderboard(period, 'combined')
      .then((res) => {
        if (!active) return;
        const data = res as typeof res & {
          chatEntries?: LeaderboardEntry[];
          voiceEntries?: LeaderboardEntry[];
        };
        setCombined(data.entries || []);
        setChatEntries(
          data.chatEntries && data.chatEntries.length > 0
            ? data.chatEntries
            : [...(data.entries || [])]
                .filter((e) => e.messageCount > 0)
                .sort((a, b) => b.messageCount - a.messageCount)
                .map((e, i) => ({ ...e, rank: i + 1 }))
        );
        setVoiceEntries(
          data.voiceEntries && data.voiceEntries.length > 0
            ? data.voiceEntries
            : [...(data.entries || [])]
                .filter((e) => e.voiceMinutes > 0)
                .sort((a, b) => b.voiceMinutes - a.voiceMinutes)
                .map((e, i) => ({ ...e, rank: i + 1 }))
        );
        setTrackingStartedAt(data.trackingStartedAt);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leaderboard"
        description={
          trackingStartedAt
            ? `Most active members in The NXT since ${formatDate(trackingStartedAt)}.`
            : 'Most active members in The NXT.'
        }
        actions={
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
        }
      />

      {loading ? (
        <div className="surface-panel p-10 text-center text-[13px] text-ink-muted">Loading rankings...</div>
      ) : (
        <div className="space-y-6">
          {/* Two Distinct Sections: Chat Leaderboard & Voice Leaderboard */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
            {/* Chat Leaderboard */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-ink flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-sky-300" />
                  Chat Leaderboard
                </h2>
                <span className="text-[11.5px] text-ink-muted">By messages</span>
              </div>

              <div className="surface-panel flex-1 overflow-hidden">
                {chatEntries.length === 0 ? (
                  <div className="p-10 text-center text-[13px] text-ink-muted">
                    No chat activity recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {chatEntries.slice(0, 20).map((entry) => (
                      <Link
                        key={entry.userId}
                        to={`/members/${entry.userId}`}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <RankBadge rank={entry.rank} />
                          <Avatar src={entry.avatarUrl} name={entry.displayName} size="sm" />
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-medium text-ink truncate">{entry.displayName}</div>
                            <div className="text-[11.5px] text-ink-muted truncate">@{entry.username}</div>
                          </div>
                        </div>
                        <span className="text-[12.5px] font-medium text-ink-secondary tabular-nums shrink-0">
                          {formatNumber(entry.messageCount)} msgs
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Voice Leaderboard */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-ink flex items-center gap-2">
                  <Mic className="h-4 w-4 text-emerald-400" />
                  Voice Leaderboard
                </h2>
                <span className="text-[11.5px] text-ink-muted">By voice time</span>
              </div>

              <div className="surface-panel flex-1 overflow-hidden">
                {voiceEntries.length === 0 ? (
                  <div className="p-10 text-center text-[13px] text-ink-muted">
                    Voice rankings accumulate automatically as members spend time in voice channels.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {voiceEntries.slice(0, 20).map((entry) => (
                      <Link
                        key={entry.userId}
                        to={`/members/${entry.userId}`}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <RankBadge rank={entry.rank} />
                          <Avatar src={entry.avatarUrl} name={entry.displayName} size="sm" />
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-medium text-ink truncate">{entry.displayName}</div>
                            <div className="text-[11.5px] text-ink-muted truncate">@{entry.username}</div>
                          </div>
                        </div>
                        <span className="text-[12.5px] font-medium text-emerald-300/90 tabular-nums shrink-0">
                          {formatDuration(entry.voiceMinutes)}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Overall Combined Leaderboard */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-300" />
                Overall Rankings
              </h2>
              <span className="text-[11.5px] text-ink-muted">Combined messages & voice</span>
            </div>

            {combined.length === 0 ? (
              <EmptyState
                icon={<Trophy className="h-4.5 w-4.5" />}
                title="No rankings yet"
                description="Rankings update automatically as members chat and join voice channels."
              />
            ) : (
              <div className="surface-panel overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="divider-b text-[11.5px] font-medium uppercase tracking-wider text-ink-muted">
                      <th className="py-3 pl-4 pr-3 w-14">Rank</th>
                      <th className="py-3 px-3">Member</th>
                      <th className="py-3 px-3 text-right">Messages</th>
                      <th className="py-3 px-3 text-right">Voice Time</th>
                      <th className="py-3 pl-3 pr-4 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[13px]">
                    {combined.slice(0, 25).map((entry) => (
                      <tr key={entry.userId} className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-3 pl-4 pr-3">
                          <RankBadge rank={entry.rank} />
                        </td>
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
                        <td className="py-3 px-3 text-right text-ink-secondary tabular-nums">
                          {formatDuration(entry.voiceMinutes)}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right font-medium text-ink tabular-nums">
                          {formatNumber(entry.score)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
