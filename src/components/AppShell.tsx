import React, { useEffect, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { ExternalLink, Menu, Shield, X } from 'lucide-react';
import { useLive } from '@/lib/socket';
import { cn, formatNumber } from '@/lib/utils';
import { LiveBadge } from './ui';
import { Snowfall } from './Snowfall';

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/chat', label: 'Chat' },
  { to: '/voice', label: 'Voice' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/members', label: 'Members' },
  { to: '/stats', label: 'Stats' },
  { to: '/updates', label: 'Updates' },
  { to: '/about', label: 'About' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { socketConnected, botHealth, overview } = useLive();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const guildName = overview?.guild?.name?.split('|')[0]?.trim() || 'The NXT';
  const guildIcon = overview?.guild?.iconUrl || null;
  const inviteUrl = overview?.guild?.inviteUrl || 'https://discord.gg/nxt';
  const voiceCount = overview?.counts?.totalVoiceParticipants ?? 0;
  const isChat = location.pathname === '/chat';

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  return (
    <div className="relative min-h-screen flex flex-col text-ink">
      {/* Full-site winter night background */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <img
          src="/bg-winter.jpg"
          alt=""
          className="h-full w-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(9, 12, 18, 0.50) 0%, rgba(10, 14, 22, 0.42) 45%, rgba(8, 11, 17, 0.66) 100%)',
          }}
        />
      </div>

      {/* Gentle ambient snowfall */}
      <Snowfall />

      {/* Top Navbar — real community website style */}
      <header className="sticky top-0 z-40 h-16 bg-[#0b0f17]/60 backdrop-blur-xl divider-b">
        <div className="h-full max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Brand */}
          <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
            {guildIcon ? (
              <img
                src={guildIcon}
                alt={guildName}
                className="h-8 w-8 rounded-full object-cover border border-border-strong shrink-0"
              />
            ) : (
              <div className="h-8 w-8 rounded-full bg-surface-raised border border-border-strong flex items-center justify-center text-xs font-semibold text-ink shrink-0">
                N
              </div>
            )}
            <span className="text-[14.5px] font-semibold tracking-tight text-ink group-hover:opacity-90 transition-opacity">
              {guildName}
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary">
            {NAV_ITEMS.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'relative inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors',
                    isActive
                      ? 'text-ink bg-white/[0.08]'
                      : 'text-ink-secondary hover:text-ink hover:bg-white/[0.04]'
                  )
                }
              >
                {label}
                {to === '/voice' && voiceCount > 0 && (
                  <span className="text-[10.5px] tabular-nums font-semibold text-emerald-400 bg-emerald-500/12 border border-emerald-500/25 rounded-full px-1.5 leading-4">
                    {voiceCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex">
              <LiveBadge socketConnected={socketConnected} botStatus={botHealth?.status} />
            </div>

            <Link
              to="/admin"
              title="Admin Panel"
              className="hidden md:inline-flex items-center justify-center h-8 w-8 rounded-full border border-border bg-surface text-ink-muted hover:text-ink hover:border-border-strong transition-colors"
            >
              <Shield className="h-3.5 w-3.5" />
            </Link>

            <a
              href={inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[12.5px] font-medium text-canvas hover:opacity-90 transition-opacity"
            >
              Join
              <ExternalLink className="h-3 w-3" />
            </a>

            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-1.5 rounded-full border border-border text-ink-secondary hover:text-ink"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown menu */}
        {mobileOpen && (
          <div className="lg:hidden bg-sidebar border-b border-border px-4 py-3 space-y-1">
            <div className="pb-2 mb-2 divider-b flex items-center justify-between">
              <LiveBadge socketConnected={socketConnected} botStatus={botHealth?.status} />
              <Link
                to="/admin"
                onClick={() => setMobileOpen(false)}
                className="inline-flex items-center gap-1.5 text-[12px] text-ink-secondary hover:text-ink"
              >
                <Shield className="h-3.5 w-3.5" /> Admin
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {NAV_ITEMS.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center justify-between rounded-[8px] px-3 py-2 text-[13px] font-medium',
                      isActive ? 'bg-surface-raised text-ink' : 'text-ink-secondary hover:bg-white/[0.04]'
                    )
                  }
                >
                  {label}
                  {to === '/voice' && voiceCount > 0 && (
                    <span className="text-[10.5px] font-semibold text-emerald-400">{voiceCount}</span>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main
        key={location.pathname}
        className={cn(
          'relative z-10 flex-1 min-w-0 animate-page-in',
          isChat ? 'h-[calc(100vh-4rem)]' : 'w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10'
        )}
      >
        {children}
      </main>

      {/* Clean community footer */}
      {!isChat && (
        <footer className="relative z-10 divider-t mt-8 bg-[#0b0f17]/55 backdrop-blur-md">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[12.5px] text-ink-muted">
            <div className="flex items-center gap-3">
              {guildIcon ? (
                <img src={guildIcon} alt={guildName} className="h-6 w-6 rounded-full object-cover border border-border" />
              ) : (
                <div className="h-6 w-6 rounded-full bg-surface-raised border border-border flex items-center justify-center text-[10px] font-semibold text-ink">
                  N
                </div>
              )}
              <div>
                <span className="text-ink-secondary font-medium">{guildName}</span>
                {overview?.guild && (
                  <span className="ml-2 tabular-nums">
                    {formatNumber(overview.guild.memberCount)} members · {formatNumber(overview.guild.onlineCount)} online
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <Link to="/chat" className="hover:text-ink transition-colors">
                Chat
              </Link>
              <Link to="/voice" className="hover:text-ink transition-colors">
                Voice
              </Link>
              <Link to="/leaderboard" className="hover:text-ink transition-colors">
                Leaderboard
              </Link>
              <Link to="/stats" className="hover:text-ink transition-colors">
                Stats
              </Link>
              <Link to="/about" className="hover:text-ink transition-colors">
                About
              </Link>
              <a
                href={inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink-secondary hover:text-ink transition-colors inline-flex items-center gap-1"
              >
                discord.gg/nxt <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
