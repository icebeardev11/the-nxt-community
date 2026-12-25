import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Megaphone,
  MessageSquare,
  Radio,
  Trophy,
  Users,
  Volume2,
  Zap,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useLive } from '@/lib/socket';
import { formatDuration, formatNumber, formatRelativeTime } from '@/lib/utils';
import type { ActivityEvent, CommunityUpdate, LeaderboardEntry, SiteSettings, TeamMember, VoiceChannelState } from '@/types';
import { Avatar, Badge, EmptyState, Skeleton } from '@/components/ui';
import { Reveal } from '@/components/Reveal';

export function HomePage() {
  const { overview: liveOverview, voiceChannels: liveVoice, liveActivity, botHealth } = useLive();
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [initialActivity, setInitialActivity] = useState<ActivityEvent[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [updates, setUpdates] = useState<CommunityUpdate[]>([]);
  const [initialVoice, setInitialVoice] = useState<VoiceChannelState[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getOverview()
      .then((res) => {
        if (!active) return;
        setSettings(res.settings);
        setInitialActivity(res.activity);
        setLeaderboard(res.leaderboardPreview);
        setUpdates(res.updatesPreview);
        setInitialVoice(res.voicePreview);
        setTeam((prev) => (prev.length > 0 ? prev : res.team || []));
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load server overview.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // Always load live Owner presence status from /api/team (works reliably on Vercel)
    const loadTeam = () => {
      api
        .getTeam()
        .then((res) => {
          if (active && Array.isArray(res.team) && res.team.length > 0) {
            setTeam(res.team);
          }
        })
        .catch(() => {});
    };
    loadTeam();
    const teamTimer = setInterval(loadTeam, 30_000);

    return () => {
      active = false;
      clearInterval(teamTimer);
    };
  }, []);

  const activeVoice = (liveVoice.length > 0 ? liveVoice : initialVoice).filter((v) => v.participants.length > 0);
  const activity = liveActivity.length > 0 ? liveActivity.slice(0, 7) : initialActivity.slice(0, 7);
  const guild = liveOverview?.guild;
  const counts = liveOverview?.counts;
  const fullName = guild?.name || settings?.communityName || 'The NXT';
  const shortName = fullName.split('|')[0]?.trim() || 'The NXT';
  const inviteUrl = guild?.inviteUrl || settings?.inviteUrl || 'https://discord.gg/nxt';
  const inviteDisplay = inviteUrl.replace(/^https?:\/\//, '');
  const totalChannels = counts ? counts.totalVoiceChannels + counts.publicTextChannels : null;
  const onlinePercent =
    guild && guild.memberCount > 0 ? Math.max(0, Math.round((guild.onlineCount / guild.memberCount) * 100)) : null;
  const topMember = leaderboard[0] || null;

  const handleCopyInvite = () => {
    navigator.clipboard
      .writeText(inviteUrl)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  return (
    <div className="space-y-10">
      {/* Iconic Discord Server Profile Hero Card */}
      <section className="overflow-hidden rounded-2xl border border-white/12 bg-[#0b0f17]/72 backdrop-blur-xl shadow-2xl">
        {/* Top Banner Area */}
        <div className="relative h-44 sm:h-56 w-full overflow-hidden">
          <img
            src={guild?.bannerUrl || '/bg-winter.jpg'}
            alt={shortName}
            className="h-full w-full object-cover object-center"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(11,15,23,0.18) 0%, rgba(11,15,23,0.55) 65%, rgba(11,15,23,0.96) 100%)',
            }}
          />
          {/* Subtle centered banner typography */}
          <div className="absolute inset-0 flex items-center justify-center px-6 pb-4">
            <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight text-white/95 drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)] text-center">
              {shortName}
            </h1>
          </div>
        </div>

        {/* Card Body */}
        <div className="relative px-5 sm:px-7 pb-6 sm:pb-7 -mt-10 sm:-mt-12 space-y-6">
          {/* Icon + Server Title Row */}
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="relative inline-flex shrink-0">
              {guild?.iconUrl ? (
                <img
                  src={guild.iconUrl}
                  alt={shortName}
                  className="h-20 w-20 sm:h-22 sm:w-22 rounded-2xl object-cover border-2 border-[#0b0f17] ring-1 ring-white/20 shadow-xl"
                />
              ) : (
                <div className="h-20 w-20 sm:h-22 sm:w-22 rounded-2xl bg-surface-raised border-2 border-[#0b0f17] ring-1 ring-white/20 flex items-center justify-center text-2xl font-semibold text-ink shadow-xl">
                  N
                </div>
              )}
              <span
                className={
                  botHealth?.status === 'connected'
                    ? 'absolute bottom-0.5 right-0.5 h-4 w-4 rounded-full bg-live border-2 border-[#0b0f17] animate-live-dot'
                    : 'absolute bottom-0.5 right-0.5 h-4 w-4 rounded-full bg-offline border-2 border-[#0b0f17]'
                }
                title={botHealth?.status === 'connected' ? 'Bot Online' : 'Offline'}
              />
            </div>

            <div className="space-y-1 min-w-0 pb-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-ink leading-snug">
                  {fullName}
                </h2>
              </div>
              <p className="text-[13px] text-ink-secondary">
                {settings?.communityTagline || 'Chill, Late-Night Talks, Active Voice Channels & Good Vibes'}
              </p>
            </div>
          </div>

          {/* Description + Featured Member Mini Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <p className="lg:col-span-7 text-[13.5px] sm:text-[14px] text-ink-secondary leading-relaxed">
              {guild?.description ||
                settings?.communityDescription ||
                `Welcome to ${shortName} — your cozy corner to chill, chat, and hang out. Jump into active voice channels, follow live conversations in #chat, check the community leaderboard, and connect with friendly members.`}
            </p>

            {/* Right-side real live highlight card */}
            <div className="lg:col-span-5">
              {topMember ? (
                <Link
                  to={`/members/${topMember.userId}`}
                  className="block overflow-hidden rounded-xl border border-amber-200/20 bg-[#0f141f]/85 hover:border-amber-200/40 transition-all duration-200"
                >
                  <div className="h-14 w-full relative overflow-hidden">
                    <img
                      src={guild?.bannerUrl || '/bg-winter.jpg'}
                      alt=""
                      className="h-full w-full object-cover opacity-55"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0f141f] via-[#0f141f]/40 to-transparent" />
                    <span className="absolute top-2 right-2.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200/95 bg-black/45 border border-amber-200/25 rounded-full px-2 py-0.5">
                      #1 Active
                    </span>
                  </div>
                  <div className="px-3.5 pb-3.5 -mt-6 relative flex items-end gap-3">
                    <Avatar src={topMember.avatarUrl} name={topMember.displayName} size="lg" className="ring-2 ring-[#0f141f]" />
                    <div className="min-w-0 flex-1 pb-0.5">
                      <div className="text-[13.5px] font-semibold text-ink truncate">{topMember.displayName}</div>
                      <div className="text-[11.5px] text-ink-muted truncate">
                        @{topMember.username} · {formatNumber(topMember.messageCount)} msgs · {formatDuration(topMember.voiceMinutes)}
                      </div>
                    </div>
                  </div>
                </Link>
              ) : (
                <div className="rounded-xl border border-white/10 bg-[#0f141f]/75 p-4 flex items-center gap-3.5">
                  <div className="h-10 w-10 rounded-lg bg-emerald-500/12 border border-emerald-400/25 flex items-center justify-center text-emerald-400 shrink-0">
                    <Radio className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-ink">
                      {counts ? `${counts.totalVoiceParticipants} in voice right now` : 'Live Discord Bridge'}
                    </div>
                    <div className="text-[12px] text-ink-muted truncate">
                      {counts
                        ? `${counts.activeVoiceChannels} active of ${counts.totalVoiceChannels} voice channels`
                        : 'Streaming live events from Discord'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3-Card Stat Row (Reference Style) */}
          {loading && !liveOverview ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-24 rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Online Members */}
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-1.5 transition-colors duration-200 hover:bg-white/[0.05] hover:border-white/16">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Online Members
                  </span>
                  <span className="h-2 w-2 rounded-full bg-live animate-live-dot" />
                </div>
                <div className="text-3xl font-semibold tracking-tight text-ink tabular-nums">
                  {guild ? formatNumber(guild.onlineCount) : '—'}
                </div>
                <div className="text-[12px] text-ink-muted">
                  {onlinePercent !== null ? `${onlinePercent}% active right now` : 'Waiting for Discord'}
                </div>
              </div>

              {/* Total Members */}
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-1.5 transition-colors duration-200 hover:bg-white/[0.05] hover:border-white/16">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Total Members
                  </span>
                  <Users className="h-4 w-4 text-ink-muted" />
                </div>
                <div className="text-3xl font-semibold tracking-tight text-ink tabular-nums">
                  {guild ? formatNumber(guild.memberCount) : '—'}
                </div>
                <div className="text-[12px] text-ink-muted">Community members</div>
              </div>

              {/* Channels & Boosts */}
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-1.5 transition-colors duration-200 hover:bg-white/[0.05] hover:border-white/16">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Channels & Boosts
                  </span>
                  <Zap className="h-4 w-4 text-ink-muted" />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-semibold tracking-tight text-ink tabular-nums">
                    {guild ? formatNumber(guild.boostCount) : '—'}
                  </span>
                  <span className="text-[13px] text-ink-secondary font-medium">Boosts</span>
                </div>
                <div className="text-[12px] text-ink-muted">
                  {guild
                    ? `${totalChannels ?? '—'} Channels · Tier ${guild.boostLevel}`
                    : 'Connected channel stats'}
                </div>
              </div>
            </div>
          )}

          {/* Action Buttons Row */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <a
              href={inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-100 px-5 py-2.5 text-[13px] font-medium text-zinc-950 hover:bg-white transition-colors duration-150"
            >
              Join {shortName}
              <ExternalLink className="h-3.5 w-3.5 opacity-75" />
            </a>

            <Link
              to="/voice"
              className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/[0.06] px-4 py-2.5 text-[13px] font-medium text-ink hover:bg-white/[0.11] transition-colors"
            >
              Live Voice
              <ArrowRight className="h-3.5 w-3.5 text-ink-muted" />
            </Link>

            <a
              href="#team"
              className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/[0.06] px-4 py-2.5 text-[13px] font-medium text-ink hover:bg-white/[0.11] transition-colors"
            >
              Meet Owners
            </a>

            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-black/25 px-4 py-2.5 text-[13px] font-mono text-ink-secondary hover:text-ink hover:border-white/20 transition-colors"
            >
              <span>{inviteDisplay}</span>
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 opacity-70" />}
            </button>
          </div>
        </div>
      </section>

      {/* Honest connection alert */}
      {botHealth && botHealth.status !== 'connected' && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] backdrop-blur-md px-4 py-3 text-[13px] text-amber-200 flex items-start justify-between gap-4">
          <div className="space-y-0.5">
            <div className="font-medium">
              {botHealth.status === 'connecting'
                ? 'Connecting to Discord Gateway...'
                : botHealth.status === 'unconfigured'
                  ? 'Discord bot token not configured'
                  : 'Discord bot is currently disconnected'}
            </div>
            {botHealth.lastError && <div className="text-[12px] text-amber-300/80">{botHealth.lastError}</div>}
          </div>
          <Link to="/admin" className="text-[12px] font-medium underline shrink-0 hover:text-white">
            System Health
          </Link>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/25 bg-red-500/[0.08] backdrop-blur-md px-4 py-3 text-[13px] text-red-300">
          {error}
        </div>
      )}

      {/* Team / Owners Section */}
      <Reveal delay={60}>
        <section id="team" className="scroll-mt-24 space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight text-ink flex items-center gap-2">
                <Crown className="h-4.5 w-4.5 text-amber-300" />
                Meet the Owners
              </h2>
              <p className="text-[13px] text-ink-secondary">
                The leadership team behind The NXT.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {(team.length > 0
              ? team
              : [
                  {
                    id: '378947220277297152',
                    fallbackName: 'West',
                    role: 'Owner',
                    displayName: 'West',
                    username: null,
                    avatarUrl: null,
                    bannerUrl: null,
                    status: 'offline' as const,
                    profileUrl: 'https://discord.com/users/378947220277297152',
                  },
                  {
                    id: '1248080576229937294',
                    fallbackName: 'Noah',
                    role: 'Owner',
                    displayName: 'Noah',
                    username: null,
                    avatarUrl: null,
                    bannerUrl: null,
                    status: 'offline' as const,
                    profileUrl: 'https://discord.com/users/1248080576229937294',
                  },
                  {
                    id: '1360228164311322764',
                    fallbackName: 'Nishank',
                    role: 'Owner',
                    displayName: 'Nishank',
                    username: null,
                    avatarUrl: null,
                    bannerUrl: null,
                    status: 'offline' as const,
                    profileUrl: 'https://discord.com/users/1360228164311322764',
                  },
                ]
            ).map((member) => (
              <a
                key={member.id}
                href={member.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="surface-panel group overflow-hidden flex flex-col"
              >
                <div className="relative h-24 w-full overflow-hidden">
                  <img
                    src={member.bannerUrl || '/bg-winter.jpg'}
                    alt=""
                    className="h-full w-full object-cover object-center opacity-70 transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0d111a] via-[#0d111a]/45 to-transparent" />
                  <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-black/50 backdrop-blur-sm px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-amber-200">
                    <Crown className="h-3 w-3" />
                    {member.role}
                  </span>
                </div>

                <div className="px-4 pb-4 -mt-9 relative flex-1 flex flex-col justify-between gap-3">
                  <div className="flex items-end gap-3">
                    <Avatar
                      src={member.avatarUrl}
                      name={member.displayName}
                      size="lg"
                      status={member.status}
                      className="ring-2 ring-[#0d111a]"
                    />
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold text-ink truncate">{member.displayName}</div>
                      <div className="text-[12px] text-ink-muted truncate">
                        {member.username ? `@${member.username}` : 'View Discord Profile'}
                      </div>
                    </div>
                    <ExternalLink className="h-3.5 w-3.5 text-ink-muted group-hover:text-amber-200 transition-colors shrink-0 mb-0.5" />
                  </div>
                </div>
              </a>
            ))}
          </div>
        </section>
      </Reveal>

      {/* Active Voice Spotlight */}
      <Reveal delay={80}>
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight text-ink flex items-center gap-2">
                <Radio className="h-4.5 w-4.5 text-emerald-400" />
                Happening in Voice
              </h2>
              <p className="text-[13px] text-ink-secondary">
                Real-time presence from public voice and stage channels.
              </p>
            </div>
            <Link to="/voice" className="text-[13px] text-ink-secondary hover:text-ink inline-flex items-center gap-1 shrink-0">
              All channels <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {activeVoice.length === 0 ? (
            <EmptyState
              icon={<Volume2 className="h-4.5 w-4.5" />}
              title="Voice channels are quiet right now"
              description="When someone hops into a voice or stage channel on Discord, they will show up here live."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeVoice.slice(0, 4).map((vc) => (
                <div key={vc.id} className="surface-panel p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Volume2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        <span className="text-[14.5px] font-semibold text-ink truncate">{vc.name}</span>
                        {vc.type === 'stage' && <Badge>Stage</Badge>}
                      </div>
                      {vc.parentName && <div className="text-[12px] text-ink-muted mt-0.5">{vc.parentName}</div>}
                    </div>
                    <Badge variant="green" className="tabular-nums shrink-0">
                      {vc.participants.length}
                      {vc.userLimit ? ` / ${vc.userLimit}` : ''}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {vc.participants.map((p) => (
                      <Link
                        key={p.userId}
                        to={`/members/${p.userId}`}
                        className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] pl-1 pr-3 py-1 hover:bg-white/[0.09] transition-colors"
                      >
                        <Avatar src={p.avatarUrl} name={p.displayName} size="xs" />
                        <span className="text-[12.5px] text-ink-secondary">{p.displayName}</span>
                        {p.streaming && <span className="text-[10px] font-semibold text-red-400 uppercase">Live</span>}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </Reveal>

      {/* Two-Column Live Feed & Top Members */}
      <Reveal delay={110}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold tracking-tight text-ink flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-300" />
                Top Members
              </h2>
              <Link to="/leaderboard" className="text-[12.5px] text-ink-secondary hover:text-ink inline-flex items-center gap-1">
                Leaderboard <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="surface-panel divide-y divide-border overflow-hidden">
              {leaderboard.length === 0 ? (
                <div className="p-8 text-center text-[13px] text-ink-muted">
                  Rankings update automatically as members chat and spend time in voice.
                </div>
              ) : (
                leaderboard.map((entry) => (
                  <Link
                    key={entry.userId}
                    to={`/members/${entry.userId}`}
                    className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={
                          entry.rank === 1
                            ? 'w-5 text-[12px] font-mono font-semibold text-amber-400 tabular-nums'
                            : entry.rank === 2
                              ? 'w-5 text-[12px] font-mono font-semibold text-slate-300 tabular-nums'
                              : entry.rank === 3
                                ? 'w-5 text-[12px] font-mono font-semibold text-orange-400 tabular-nums'
                                : 'w-5 text-[12px] font-mono text-ink-muted tabular-nums'
                        }
                      >
                        #{entry.rank}
                      </span>
                      <Avatar src={entry.avatarUrl} name={entry.displayName} size="sm" />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium text-ink truncate">{entry.displayName}</div>
                        <div className="text-[11.5px] text-ink-muted truncate">@{entry.username}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-[12px] text-ink-secondary tabular-nums shrink-0">
                      <span>{formatNumber(entry.messageCount)} msgs</span>
                      <span>{formatDuration(entry.voiceMinutes)}</span>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </section>

          <section className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold tracking-tight text-ink flex items-center gap-2">
                <Activity className="h-4 w-4 text-sky-300" />
                Live Activity
              </h2>
              <Link to="/chat" className="text-[12.5px] text-ink-secondary hover:text-ink inline-flex items-center gap-1">
                Open #chat <MessageSquare className="h-3 w-3" />
              </Link>
            </div>

            <div className="surface-panel divide-y divide-border overflow-hidden">
              {activity.length === 0 ? (
                <div className="p-8 text-center text-[13px] text-ink-muted">
                  Waiting for live Discord events — messages, voice joins, and new members will appear here.
                </div>
              ) : (
                activity.map((evt) => (
                  <div key={evt.id} className="px-4 py-3 flex items-center gap-3">
                    <Avatar src={evt.actorAvatar} name={evt.actorName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] text-ink-secondary leading-snug truncate">
                        <span className="font-medium text-ink">{evt.actorName}</span> {evt.detail}
                      </p>
                      <p className="text-[11px] text-ink-muted mt-0.5 tabular-nums">{formatRelativeTime(evt.timestamp)}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </Reveal>

      {/* Latest Updates */}
      {updates.length > 0 && (
        <Reveal delay={140}>
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold tracking-tight text-ink flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-ink-muted" />
                Latest Updates
              </h2>
              <Link to="/updates" className="text-[12.5px] text-ink-secondary hover:text-ink inline-flex items-center gap-1">
                All updates <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {updates.map((u) => (
                <Link
                  key={u.id}
                  to="/updates"
                  className="surface-panel p-5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge>{u.category}</Badge>
                    <span className="text-[11px] text-ink-muted">{formatRelativeTime(u.publishedAt)}</span>
                  </div>
                  <h3 className="text-[14.5px] font-semibold text-ink line-clamp-1">{u.title}</h3>
                  <p className="text-[13px] text-ink-secondary line-clamp-2 leading-relaxed">{u.summary}</p>
                </Link>
              ))}
            </div>
          </section>
        </Reveal>
      )}
    </div>
  );
}
