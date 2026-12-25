import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  Copy,
  Crown,
  ExternalLink,
  HeartHandshake,
  MessageSquare,
  Mic,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useLive } from '@/lib/socket';
import { formatDate, formatNumber } from '@/lib/utils';
import type { SiteSettings, TeamMember } from '@/types';
import { Avatar, Badge } from '@/components/ui';
import { Reveal } from '@/components/Reveal';

const FEATURES = [
  {
    icon: MessageSquare,
    accent: 'text-sky-300 bg-sky-500/12 border-sky-400/25',
    title: 'Real-Time #chat',
    description:
      'Follow live conversations from The NXT right from the web — clean, read-only, and updated instantaneously via Discord Gateway.',
  },
  {
    icon: Mic,
    accent: 'text-emerald-300 bg-emerald-500/12 border-emerald-400/25',
    title: 'Live Voice Presence',
    description:
      'See who is hanging out in voice and stage channels at any moment, with live mute, deafen, video, and stream indicators.',
  },
  {
    icon: BarChart3,
    accent: 'text-amber-200 bg-amber-500/12 border-amber-300/25',
    title: 'Real Analytics',
    description:
      'Every counter, leaderboard entry, and growth chart comes straight from real Discord activity persisted in SQLite — zero fake numbers.',
  },
  {
    icon: ShieldCheck,
    accent: 'text-indigo-300 bg-indigo-500/12 border-indigo-400/25',
    title: 'Privacy First',
    description:
      'Private and staff channels are never exposed. Message contents stay only in volatile memory and voice audio is never captured.',
  },
];

const VIBE_PILLARS = [
  {
    title: 'Chill & Welcoming',
    detail: 'No toxic gatekeeping — hop in, say hi, and feel at home whether you talk daily or lurk quietly.',
  },
  {
    title: 'Late-Night Voice Chats',
    detail: 'Active hangout VCs for music, conversations, watch parties, and winding down after a long day.',
  },
  {
    title: 'Built With Care',
    detail: 'Moderated by real humans and supported by custom tooling made specifically for The NXT.',
  },
];

export function AboutPage() {
  const { overview, botHealth } = useLive();
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api
      .getAbout()
      .then((res) => setSettings(res.settings))
      .catch(() => {});
    api
      .getTeam()
      .then((d) => {
        if (Array.isArray(d.team)) setTeam(d.team);
      })
      .catch(() => {});
  }, []);

  const guild = overview?.guild;
  const fullName = guild?.name || settings?.communityName || 'The NXT';
  const shortName = fullName.split('|')[0]?.trim() || 'The NXT';
  const inviteUrl = guild?.inviteUrl || settings?.inviteUrl || 'https://discord.gg/nxt';
  const rulesUrl = settings?.rulesUrl || inviteUrl;
  const inviteDisplay = inviteUrl.replace(/^https?:\/\//, '');

  const handleCopy = () => {
    navigator.clipboard
      .writeText(inviteUrl)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  return (
    <div className="space-y-8">
      {/* Hero Banner Card */}
      <section className="overflow-hidden rounded-2xl border border-white/12 bg-[#0b0f17]/72 backdrop-blur-xl shadow-2xl">
        <div className="relative h-36 sm:h-44 w-full overflow-hidden">
          <img
            src={guild?.bannerUrl || '/bg-winter.jpg'}
            alt={shortName}
            className="h-full w-full object-cover object-center opacity-80"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(11,15,23,0.22) 0%, rgba(11,15,23,0.68) 70%, rgba(11,15,23,0.96) 100%)',
            }}
          />
        </div>

        <div className="relative px-5 sm:px-7 pb-6 -mt-10 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-end gap-4 min-w-0">
              <div className="relative shrink-0">
                {guild?.iconUrl ? (
                  <img
                    src={guild.iconUrl}
                    alt={shortName}
                    className="h-18 w-18 sm:h-20 sm:w-20 rounded-2xl object-cover border-2 border-[#0b0f17] ring-1 ring-white/20 shadow-xl"
                  />
                ) : (
                  <div className="h-18 w-18 sm:h-20 sm:w-20 rounded-2xl bg-surface-raised border-2 border-[#0b0f17] ring-1 ring-white/20 flex items-center justify-center text-2xl font-semibold text-ink shadow-xl">
                    N
                  </div>
                )}
                <span
                  className={
                    botHealth?.status === 'connected'
                      ? 'absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full bg-live border-2 border-[#0b0f17] animate-live-dot'
                      : 'absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full bg-offline border-2 border-[#0b0f17]'
                  }
                />
              </div>

              <div className="space-y-1 min-w-0 pb-0.5">
                <Badge variant="amber">About Us</Badge>
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink truncate">
                  {shortName}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-3 py-2 text-[12.5px] font-mono text-ink-secondary hover:text-ink transition-colors"
              >
                {inviteDisplay}
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 opacity-70" />}
              </button>
              <a
                href={inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-[13px] font-medium text-zinc-950 hover:bg-white transition-colors duration-150"
              >
                Join <ExternalLink className="h-3.5 w-3.5 opacity-75" />
              </a>
            </div>
          </div>

          <p className="text-[14.5px] text-ink-secondary leading-relaxed max-w-3xl">
            {guild?.description ||
              settings?.communityDescription ||
              'The NXT is a calm, welcoming Discord community built for hanging out, late-night voice chats, genuine conversations, and unforgettable moments with friendly people.'}
          </p>

          {/* Compact Live Server Facts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-ink-muted">
                <Users className="h-3.5 w-3.5 text-amber-300" /> Members
              </div>
              <div className="text-lg font-semibold text-ink tabular-nums mt-1">
                {guild ? formatNumber(guild.memberCount) : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-ink-muted">
                <span className="h-2 w-2 rounded-full bg-live animate-live-dot" /> Online Now
              </div>
              <div className="text-lg font-semibold text-ink tabular-nums mt-1">
                {guild ? formatNumber(guild.onlineCount) : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-ink-muted">
                <Zap className="h-3.5 w-3.5 text-sky-300" /> Boosts
              </div>
              <div className="text-lg font-semibold text-ink tabular-nums mt-1">
                {guild ? `${guild.boostCount} (Tier ${guild.boostLevel})` : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-ink-muted">
                <Calendar className="h-3.5 w-3.5 text-indigo-300" /> Created
              </div>
              <div className="text-[15px] font-semibold text-ink mt-1">
                {guild?.createdAt ? formatDate(guild.createdAt) : '—'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* What Makes The NXT Special */}
      <Reveal delay={60}>
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-ink flex items-center gap-2">
              <Sparkles className="h-4.5 w-4.5 text-amber-200" />
              What We're About
            </h2>
            <p className="text-[13px] text-ink-secondary">
              A chill corner of Discord designed to feel warm, active, and easy to be part of.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {VIBE_PILLARS.map((item, idx) => (
              <div key={item.title} className="surface-panel p-5 space-y-2">
                <span className="text-[11px] font-mono text-amber-200/80">0{idx + 1}</span>
                <h3 className="text-[14.5px] font-semibold text-ink">{item.title}</h3>
                <p className="text-[13px] text-ink-secondary leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </Reveal>

      {/* Platform Features */}
      <Reveal delay={90}>
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-ink flex items-center gap-2">
              <HeartHandshake className="h-4.5 w-4.5 text-sky-300" />
              Platform Features
            </h2>
            <p className="text-[13px] text-ink-secondary">
              Everything on this site runs directly off our live Discord bot and database.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="surface-panel p-5 flex items-start gap-4">
                  <div className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 ${f.accent}`}>
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-[14.5px] font-semibold text-ink">{f.title}</h3>
                    <p className="text-[13px] text-ink-secondary leading-relaxed">{f.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </Reveal>

      {/* Owners Strip */}
      {team.length > 0 && (
        <Reveal delay={110}>
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold tracking-tight text-ink flex items-center gap-2">
                <Crown className="h-4.5 w-4.5 text-amber-300" />
                Owners
              </h2>
              <Link to="/#team" className="text-[12.5px] text-ink-secondary hover:text-ink inline-flex items-center gap-1">
                View on Home <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {team.map((m) => (
                <a
                  key={m.id}
                  href={m.profileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="surface-panel p-4 flex items-center gap-3.5 group"
                >
                  <Avatar src={m.avatarUrl} name={m.displayName} size="lg" status={m.status} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-semibold text-ink truncate">{m.displayName}</span>
                    </div>
                    <div className="text-[12px] text-ink-muted truncate">
                      {m.username ? `@${m.username}` : 'Owner'}
                    </div>
                    <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-amber-200/90">
                      <Crown className="h-3 w-3" /> {m.role}
                    </div>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 text-ink-muted group-hover:text-amber-200 transition-colors shrink-0" />
                </a>
              ))}
            </div>
          </section>
        </Reveal>
      )}

      {/* Rules & Join Banner */}
      <Reveal delay={130}>
        <section className="surface-panel p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5 border-amber-200/15">
          <div className="space-y-1">
            <h2 className="text-[15.5px] font-semibold text-ink flex items-center gap-2">
              <BookOpen className="h-4.5 w-4.5 text-amber-200" />
              Ready to hang out?
            </h2>
            <p className="text-[13px] text-ink-secondary">
              Check the community guidelines and drop into voice or `#chat` anytime.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={rulesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-medium text-ink hover:bg-white/[0.12] transition-colors"
            >
              Server Rules <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href={inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-[13px] font-medium text-zinc-950 hover:bg-white transition-colors duration-150"
            >
              <Users className="h-3.5 w-3.5 opacity-75" /> Join {shortName}
            </a>
          </div>
        </section>
      </Reveal>
    </div>
  );
}
