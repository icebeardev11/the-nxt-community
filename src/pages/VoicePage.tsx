import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HeadphoneOff,
  Mic,
  MicOff,
  Monitor,
  Radio,
  ShieldOff,
  Video,
  Volume2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useLive } from '@/lib/socket';
import { cn, formatElapsedSince, formatNumber } from '@/lib/utils';
import type { VoiceChannelState } from '@/types';
import { Avatar, Badge, EmptyState, LiveBadge, PageHeader, StatCard } from '@/components/ui';

export function VoicePage() {
  const { voiceChannels: liveVoice, socketConnected, botHealth } = useLive();
  const [fallbackVoice, setFallbackVoice] = useState<VoiceChannelState[]>([]);
  const [, setTick] = useState(0);

  useEffect(() => {
    const load = () => {
      api
        .getVoice()
        .then((res) => setFallbackVoice(res.channels))
        .catch(() => {});
    };
    load();
    const id = setInterval(() => {
      if (!socketConnected) load();
    }, 10_000);
    return () => clearInterval(id);
  }, [socketConnected]);

  // Re-render every 15s to update elapsed durations cleanly
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 15_000);
    return () => clearInterval(id);
  }, []);

  const channels = liveVoice.length > 0 ? liveVoice : fallbackVoice;
  const activeChannels = channels.filter((c) => c.participants.length > 0);
  const totalParticipants = activeChannels.reduce((acc, c) => acc + c.participants.length, 0);
  const totalStreaming = activeChannels.reduce(
    (acc, c) => acc + c.participants.filter((p) => p.streaming).length,
    0
  );

  const groupedByCategory = useMemo(() => {
    const map = new Map<string, VoiceChannelState[]>();
    for (const ch of channels) {
      const key = ch.parentName || 'Voice Channels';
      const arr = map.get(key) || [];
      arr.push(ch);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [channels]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Voice"
        description="Real-time voice and stage channel presence across The NXT. Updates automatically as members join, leave, switch, or change voice state."
        actions={<LiveBadge socketConnected={socketConnected} botStatus={botHealth?.status} />}
      />

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          label="In Voice Now"
          value={formatNumber(totalParticipants)}
          sublabel="Live participants"
          icon={<Mic className="h-4 w-4 text-live" />}
        />
        <StatCard
          label="Active Channels"
          value={formatNumber(activeChannels.length)}
          sublabel={`of ${formatNumber(channels.length)} total channels`}
          icon={<Volume2 className="h-4 w-4" />}
        />
        <StatCard
          label="Empty Channels"
          value={formatNumber(Math.max(0, channels.length - activeChannels.length))}
          sublabel="Available to join"
          icon={<Radio className="h-4 w-4" />}
        />
        <StatCard
          label="Streaming"
          value={formatNumber(totalStreaming)}
          sublabel="Active screen shares"
          icon={<Monitor className="h-4 w-4" />}
        />
      </section>

      {channels.length === 0 ? (
        <EmptyState
          icon={<Volume2 className="h-4.5 w-4.5" />}
          title="No voice channels found"
          description="Connect The NXT Discord bot to monitor real-time voice and stage channel activity."
        />
      ) : (
        <div className="space-y-6">
          {/* Active Channels Spotlight */}
          {activeChannels.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-[13px] font-semibold uppercase tracking-wider text-emerald-400">
                Active Right Now ({activeChannels.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeChannels.map((ch) => (
                  <VoiceChannelCard key={ch.id} channel={ch} active />
                ))}
              </div>
            </section>
          )}

          {/* All Channels by Category */}
          <section className="space-y-5">
            <h2 className="text-[13px] font-semibold uppercase tracking-wider text-ink-muted">
              All Voice Channels by Category
            </h2>
            {groupedByCategory.map(([category, items]) => (
              <div key={category} className="space-y-2.5">
                <div className="text-[12px] font-medium text-ink-secondary">{category}</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {items.map((ch) => (
                    <VoiceChannelCard key={ch.id} channel={ch} active={ch.participants.length > 0} />
                  ))}
                </div>
              </div>
            ))}
          </section>
        </div>
      )}

      <p className="text-[11.5px] text-ink-muted">
        Presence only: this dashboard displays Discord voice channel status and participant states. Audio is never captured, recorded, or broadcast.
      </p>
    </div>
  );
}

function VoiceChannelCard({ channel, active }: { channel: VoiceChannelState; active: boolean }) {
  return (
    <div
      className={cn(
        'surface-panel p-4 space-y-3 transition-colors',
        active ? 'border-emerald-500/25' : ''
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {channel.type === 'stage' ? (
              <Radio className={cn('h-4 w-4 shrink-0', active ? 'text-emerald-400' : 'text-ink-muted')} />
            ) : (
              <Volume2 className={cn('h-4 w-4 shrink-0', active ? 'text-emerald-400' : 'text-ink-muted')} />
            )}
            <span className="text-[14px] font-medium text-ink truncate">{channel.name}</span>
            {channel.type === 'stage' && <Badge>Stage</Badge>}
          </div>
          <div className="text-[11.5px] text-ink-muted mt-0.5 flex items-center gap-2">
            <span>{channel.parentName || 'Uncategorized'}</span>
            {channel.bitrate && <span>· {Math.round(channel.bitrate / 1000)} kbps</span>}
          </div>
        </div>
        <Badge variant={active ? 'green' : 'default'} className="tabular-nums shrink-0">
          {channel.participants.length}
          {channel.userLimit ? ` / ${channel.userLimit}` : ''}
        </Badge>
      </div>

      {channel.participants.length === 0 ? (
        <div className="text-[12px] text-ink-muted py-1">Empty channel</div>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border bg-white/[0.015] overflow-hidden">
          {channel.participants.map((p) => (
            <div key={p.userId} className="px-3 py-2 flex items-center justify-between gap-2">
              <Link to={`/members/${p.userId}`} className="flex items-center gap-2.5 min-w-0 hover:opacity-90">
                <Avatar src={p.avatarUrl} name={p.displayName} size="sm" status={p.status} />
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-ink truncate">{p.displayName}</div>
                  <div className="text-[11px] text-ink-muted tabular-nums">
                    {p.joinedAt ? `In channel for ${formatElapsedSince(p.joinedAt)}` : channel.type === 'stage' ? 'In stage' : 'In voice'}
                  </div>
                </div>
              </Link>

              <div className="flex items-center gap-1.5 shrink-0 text-ink-muted">
                {p.streaming && (
                  <Badge variant="red" className="px-1.5 py-0">
                    <Monitor className="h-3 w-3" /> Live
                  </Badge>
                )}
                {p.selfVideo && (
                  <span title="Camera on" className="text-sky-400">
                    <Video className="h-3.5 w-3.5" />
                  </span>
                )}
                {p.serverMute && (
                  <span title="Server muted" className="text-red-400">
                    <ShieldOff className="h-3.5 w-3.5" />
                  </span>
                )}
                {p.selfMute && !p.serverMute && (
                  <span title="Muted">
                    <MicOff className="h-3.5 w-3.5" />
                  </span>
                )}
                {(p.selfDeaf || p.serverDeaf) && (
                  <span title={p.serverDeaf ? 'Server deafened' : 'Deafened'} className={p.serverDeaf ? 'text-red-400' : ''}>
                    <HeadphoneOff className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
