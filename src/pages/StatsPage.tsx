import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, BarChart3, MessageSquare, Mic, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useLive } from '@/lib/socket';
import { cn, formatDate, formatDuration, formatNumber } from '@/lib/utils';
import type { AnalyticsData } from '@/types';
import { EmptyState, PageHeader, StatCard } from '@/components/ui';

type Range = 'daily' | 'weekly' | 'monthly';

export function StatsPage() {
  const { overview: liveOverview } = useLive();
  const [range, setRange] = useState<Range>('daily');
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getStats(range)
      .then((res) => setAnalytics(res.analytics))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [range]);

  const guild = liveOverview?.guild;
  const offlineCount = guild ? Math.max(0, guild.memberCount - guild.onlineCount) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Server Statistics"
        description={
          analytics
            ? `Server activity and growth since ${formatDate(analytics.trackingStartedAt)}.`
            : 'Server activity and growth for The NXT.'
        }
        actions={
          <div className="inline-flex rounded-[8px] border border-border bg-surface p-0.5">
            {(
              [
                ['daily', '14 Days'],
                ['weekly', '30 Days'],
                ['monthly', '90 Days'],
              ] as [Range, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                onClick={() => setRange(val)}
                className={cn(
                  'rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors',
                  range === val ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink-secondary'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          label="Total Members"
          value={guild ? formatNumber(guild.memberCount) : '—'}
          sublabel={offlineCount !== null ? `${formatNumber(offlineCount)} offline` : undefined}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="Online Now"
          value={guild ? formatNumber(guild.onlineCount) : '—'}
          sublabel="Active presence"
          icon={<Activity className="h-4 w-4 text-live" />}
        />
        <StatCard
          label="Messages"
          value={analytics ? formatNumber(analytics.totals.messagesTracked) : '—'}
          sublabel="Recent activity"
          icon={<MessageSquare className="h-4 w-4" />}
        />
        <StatCard
          label={analytics && analytics.totals.voiceMinutesTracked > 0 ? 'Voice Time Tracked' : 'In Voice Now'}
          value={
            analytics && analytics.totals.voiceMinutesTracked > 0
              ? formatDuration(analytics.totals.voiceMinutesTracked)
              : formatNumber(liveOverview?.counts?.totalVoiceParticipants ?? 0)
          }
          sublabel={
            analytics && analytics.totals.voiceMinutesTracked > 0
              ? 'Cumulative sessions'
              : `${liveOverview?.counts?.activeVoiceChannels ?? 0} active channels`
          }
          icon={<Mic className="h-4 w-4" />}
        />
      </section>

      {loading ? (
        <div className="surface-panel p-12 text-center text-[13px] text-ink-muted">Loading analytics...</div>
      ) : !analytics || analytics.series.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-4.5 w-4.5" />}
          title="Not enough historical snapshots yet"
          description="Daily member, message, and voice snapshots accumulate automatically while The NXT backend is running."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Member Growth */}
          <div className="surface-panel p-5 space-y-4">
            <div>
              <h2 className="text-[14px] font-semibold text-ink">Member Growth</h2>
              <p className="text-[12px] text-ink-muted">Total members recorded per day</p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.series}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="day" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#141417',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 8,
                      fontSize: 12,
                      color: '#f4f4f5',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="totalMembers"
                    name="Total Members"
                    stroke="#e4e4e7"
                    fill="rgba(228,228,231,0.08)"
                    strokeWidth={1.75}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Message Activity */}
          <div className="surface-panel p-5 space-y-4">
            <div>
              <h2 className="text-[14px] font-semibold text-ink">Message Activity</h2>
              <p className="text-[12px] text-ink-muted">Messages sent per day</p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.series}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="day" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#141417',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 8,
                      fontSize: 12,
                      color: '#f4f4f5',
                    }}
                  />
                  <Bar dataKey="messages" name="Messages" fill="#e4e4e7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Voice Activity (shown when session data is tracked) */}
          {analytics.totals.voiceMinutesTracked > 0 && (
            <div className="surface-panel p-5 space-y-4 lg:col-span-2">
              <div>
                <h2 className="text-[14px] font-semibold text-ink">Voice Activity</h2>
                <p className="text-[12px] text-ink-muted">Total voice minutes recorded per day</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.series}>
                    <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                    <XAxis dataKey="day" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141417',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 8,
                        fontSize: 12,
                        color: '#f4f4f5',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="voiceMinutes"
                      name="Voice Minutes"
                      stroke="#22c55e"
                      fill="rgba(34,197,94,0.08)"
                      strokeWidth={1.75}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top Text & Voice Channels */}
      {analytics && (
        <div className={cn('grid grid-cols-1 gap-5', analytics.topVoiceChannels.length > 0 && 'lg:grid-cols-2')}>
          <div className="surface-panel overflow-hidden">
            <div className="px-4 py-3 divider-b text-[13.5px] font-semibold text-ink">Most Active Text Channels</div>
            {analytics.topTextChannels.length === 0 ? (
              <div className="p-6 text-[13px] text-ink-muted">No text channel data yet.</div>
            ) : (
              <div className="divide-y divide-border">
                {analytics.topTextChannels.map((c) => (
                  <div key={c.id} className="px-4 py-2.5 flex items-center justify-between text-[13px]">
                    <span className="text-ink truncate">#{c.name}</span>
                    <span className="text-ink-secondary tabular-nums">{formatNumber(c.messages)} msgs</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {analytics.topVoiceChannels.length > 0 && (
            <div className="surface-panel overflow-hidden">
              <div className="px-4 py-3 divider-b text-[13.5px] font-semibold text-ink">Most Active Voice Channels</div>
              <div className="divide-y divide-border">
                {analytics.topVoiceChannels.map((c) => (
                  <div key={c.id} className="px-4 py-2.5 flex items-center justify-between text-[13px]">
                    <span className="text-ink truncate">{c.name}</span>
                    <span className="text-ink-secondary tabular-nums">
                      {formatDuration(c.voiceMinutes)} · {c.sessions} sessions
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
