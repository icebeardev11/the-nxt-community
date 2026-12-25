import React, { useEffect, useState } from 'react';
import {
  Activity,
  Database,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';
import { api, getAdminToken, setAdminToken } from '@/lib/api';
import { cn, formatDate, formatUptime } from '@/lib/utils';
import type { BotHealth, ChannelInfo, CommunityUpdate, SiteSettings, UpdateCategory } from '@/types';
import { Badge, LiveBadge, PageHeader } from '@/components/ui';

type Tab = 'health' | 'channels' | 'updates' | 'settings';

export function AdminPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [passphrase, setPassphrase] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('health');

  const [health, setHealth] = useState<{
    bot: BotHealth;
    database: { ok: boolean; trackingStartedAt: string };
    uptimeSeconds: number;
    memoryMb: number;
  } | null>(null);
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [roles, setRoles] = useState<{ id: string; name: string; color: string | null }[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [updates, setUpdates] = useState<CommunityUpdate[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // New update form
  const [uTitle, setUTitle] = useState('');
  const [uSummary, setUSummary] = useState('');
  const [uContent, setUContent] = useState('');
  const [uCategory, setUCategory] = useState<UpdateCategory>('announcement');
  const [uPinned, setUPinned] = useState(false);

  const loadDashboard = async () => {
    const res = await api.adminDashboard();
    setHealth(res.health);
    setChannels(res.channels);
    setRoles(res.roles);
    setSettings(res.settings);
    setUpdates(res.updates);
  };

  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      setChecking(false);
      return;
    }
    api
      .adminMe()
      .then(() => {
        setAuthenticated(true);
        return loadDashboard();
      })
      .catch(() => {
        setAdminToken(null);
        setAuthenticated(false);
      })
      .finally(() => setChecking(false));
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await api.adminLogin(passphrase);
      setAdminToken(res.token);
      setAuthenticated(true);
      setPassphrase('');
      await loadDashboard();
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed.');
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setAuthenticated(false);
  };

  const toggleChannel = async (ch: ChannelInfo, field: 'isPublicChat' | 'isPublicVoice') => {
    try {
      const res = await api.adminUpdateChannel(ch.id, { [field]: !ch[field] });
      setChannels(res.channels);
      flash(`Updated visibility for #${ch.name}.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to update channel.');
    }
  };

  const handleCreateUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.adminCreateUpdate({
        title: uTitle.trim(),
        summary: uSummary.trim(),
        content: uContent.trim(),
        category: uCategory,
        pinned: uPinned,
      });
      setUTitle('');
      setUSummary('');
      setUContent('');
      setUPinned(false);
      await loadDashboard();
      flash('Update published.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to publish update.');
    }
  };

  const handleDeleteUpdate = async (id: string) => {
    try {
      await api.adminDeleteUpdate(id);
      await loadDashboard();
      flash('Update deleted.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to delete update.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      const res = await api.adminSaveSettings(settings);
      setSettings(res.settings);
      flash('Settings saved.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const togglePublicRole = (roleId: string) => {
    if (!settings) return;
    const exists = settings.publicRoleIds.includes(roleId);
    const next = exists
      ? settings.publicRoleIds.filter((r) => r !== roleId)
      : [...settings.publicRoleIds, roleId];
    setSettings({ ...settings, publicRoleIds: next });
  };

  if (checking) {
    return <div className="py-16 text-center text-[13px] text-ink-muted">Checking admin session...</div>;
  }

  if (!authenticated) {
    return (
      <div className="max-w-md mx-auto pt-10 space-y-6">
        <div className="text-center space-y-2">
          <div className="h-10 w-10 mx-auto rounded-lg bg-surface-raised border border-border flex items-center justify-center text-ink-secondary">
            <Shield className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-semibold text-ink">Admin Access</h1>
          <p className="text-[13px] text-ink-secondary">
            Enter your server administrator passphrase from <code className="font-mono text-ink">.env</code>.
          </p>
        </div>

        <form onSubmit={handleLogin} className="surface-panel p-5 space-y-4">
          {loginError && (
            <div className="rounded-md border border-red-500/25 bg-red-500/[0.06] px-3 py-2 text-[12.5px] text-red-300">
              {loginError}
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium text-ink-secondary">Admin Passphrase</label>
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              required
              autoFocus
              className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-[13px] text-ink focus:outline-none focus:border-border-strong"
              placeholder="Enter passphrase..."
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-[7px] bg-accent py-2 text-[13px] font-medium text-accent-ink hover:opacity-90"
          >
            Sign In
          </button>
        </form>
      </div>
    );
  }

  const textChannels = channels.filter((c) => c.type === 'text' || c.type === 'announcement');
  const voiceChannels = channels.filter((c) => c.type === 'voice' || c.type === 'stage');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Panel"
        description="Manage public channel visibility, community updates, leaderboard settings, and monitor system health."
        actions={
          <>
            <button
              onClick={() => loadDashboard().then(() => flash('Refreshed.'))}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-surface px-3 py-1.5 text-[12.5px] text-ink-secondary hover:text-ink"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-surface px-3 py-1.5 text-[12.5px] text-ink-secondary hover:text-ink"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </>
        }
      />

      {notice && (
        <div className="rounded-[8px] border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-2.5 text-[12.5px] text-emerald-300">
          {notice}
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex rounded-[8px] border border-border bg-surface p-0.5 flex-wrap">
        {(
          [
            ['health', 'System Health'],
            ['channels', 'Channel Visibility'],
            ['updates', 'Updates'],
            ['settings', 'Settings & Roles'],
          ] as [Tab, string][]
        ).map(([val, label]) => (
          <button
            key={val}
            onClick={() => setTab(val)}
            className={cn(
              'rounded-[6px] px-3 py-1.5 text-[12.5px] font-medium transition-colors',
              tab === val ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink-secondary'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Health Tab */}
      {tab === 'health' && health && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="surface-panel p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-ink flex items-center gap-2">
                <Activity className="h-4 w-4 text-ink-muted" /> Discord Bot
              </h2>
              <LiveBadge socketConnected botStatus={health.bot.status} />
            </div>
            <dl className="grid grid-cols-2 gap-y-2.5 text-[12.5px]">
              <dt className="text-ink-muted">Guild</dt>
              <dd className="text-ink text-right">{health.bot.guildName || '—'}</dd>
              <dt className="text-ink-muted">Gateway Ping</dt>
              <dd className="text-ink text-right font-mono tabular-nums">
                {health.bot.pingMs !== null ? `${health.bot.pingMs} ms` : '—'}
              </dd>
              <dt className="text-ink-muted">Uptime</dt>
              <dd className="text-ink text-right tabular-nums">{formatUptime(health.bot.uptimeSeconds)}</dd>
              <dt className="text-ink-muted">Members Intent</dt>
              <dd className="text-right">
                <Badge variant={health.bot.intents.guildMembers ? 'green' : 'amber'}>
                  {health.bot.intents.guildMembers ? 'Enabled' : 'Disabled'}
                </Badge>
              </dd>
              <dt className="text-ink-muted">Presence Intent</dt>
              <dd className="text-right">
                <Badge variant={health.bot.intents.guildPresences ? 'green' : 'amber'}>
                  {health.bot.intents.guildPresences ? 'Enabled' : 'Disabled'}
                </Badge>
              </dd>
              <dt className="text-ink-muted">Message Content</dt>
              <dd className="text-right">
                <Badge variant={health.bot.intents.messageContent ? 'green' : 'amber'}>
                  {health.bot.intents.messageContent ? 'Enabled' : 'Disabled'}
                </Badge>
              </dd>
            </dl>
            {health.bot.lastError && (
              <div className="rounded-md border border-amber-500/20 bg-amber-500/[0.05] p-2.5 text-[12px] text-amber-200">
                {health.bot.lastError}
              </div>
            )}
          </div>

          <div className="surface-panel p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-ink flex items-center gap-2">
                <Database className="h-4 w-4 text-ink-muted" /> Database & Server
              </h2>
              <Badge variant={health.database.ok ? 'green' : 'red'}>
                {health.database.ok ? 'Connected' : 'Error'}
              </Badge>
            </div>
            <dl className="grid grid-cols-2 gap-y-2.5 text-[12.5px]">
              <dt className="text-ink-muted">Engine</dt>
              <dd className="text-ink text-right">SQLite (WAL)</dd>
              <dt className="text-ink-muted">Tracking Since</dt>
              <dd className="text-ink text-right">{formatDate(health.database.trackingStartedAt)}</dd>
              <dt className="text-ink-muted">Process Uptime</dt>
              <dd className="text-ink text-right tabular-nums">{formatUptime(health.uptimeSeconds)}</dd>
              <dt className="text-ink-muted">Memory RSS</dt>
              <dd className="text-ink text-right font-mono tabular-nums">{health.memoryMb} MB</dd>
            </dl>
          </div>
        </div>
      )}

      {/* Channel Visibility Tab */}
      {tab === 'channels' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="surface-panel overflow-hidden">
            <div className="px-4 py-3 divider-b text-[13.5px] font-semibold text-ink">
              Text Channels (Live Chat Approval)
            </div>
            <div className="divide-y divide-border max-h-[520px] overflow-y-auto">
              {textChannels.length === 0 ? (
                <div className="p-6 text-[13px] text-ink-muted">No text channels synced yet.</div>
              ) : (
                textChannels.map((ch) => (
                  <div key={ch.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[13px] text-ink truncate">#{ch.name}</div>
                      <div className="text-[11px] text-ink-muted truncate">{ch.parentName || 'Uncategorized'}</div>
                    </div>
                    <button
                      onClick={() => toggleChannel(ch, 'isPublicChat')}
                      className={cn(
                        'rounded-[6px] border px-2.5 py-1 text-[11.5px] font-medium shrink-0 transition-colors',
                        ch.isPublicChat
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                          : 'bg-white/[0.02] text-ink-muted border-border hover:text-ink'
                      )}
                    >
                      {ch.isPublicChat ? 'Public' : 'Hidden'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="surface-panel overflow-hidden">
            <div className="px-4 py-3 divider-b text-[13.5px] font-semibold text-ink">
              Voice & Stage Channels
            </div>
            <div className="divide-y divide-border max-h-[520px] overflow-y-auto">
              {voiceChannels.length === 0 ? (
                <div className="p-6 text-[13px] text-ink-muted">No voice channels synced yet.</div>
              ) : (
                voiceChannels.map((ch) => (
                  <div key={ch.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[13px] text-ink truncate">{ch.name}</div>
                      <div className="text-[11px] text-ink-muted truncate">
                        {ch.parentName || 'Uncategorized'} · {ch.type}
                      </div>
                    </div>
                    <button
                      onClick={() => toggleChannel(ch, 'isPublicVoice')}
                      className={cn(
                        'rounded-[6px] border px-2.5 py-1 text-[11.5px] font-medium shrink-0 transition-colors',
                        ch.isPublicVoice
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                          : 'bg-white/[0.02] text-ink-muted border-border hover:text-ink'
                      )}
                    >
                      {ch.isPublicVoice ? 'Public' : 'Hidden'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Updates Tab */}
      {tab === 'updates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleCreateUpdate} className="surface-panel p-5 space-y-3.5 lg:col-span-5">
            <h2 className="text-[14px] font-semibold text-ink flex items-center gap-2">
              <Plus className="h-4 w-4" /> Publish Update
            </h2>
            <input
              value={uTitle}
              onChange={(e) => setUTitle(e.target.value)}
              required
              placeholder="Title"
              className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-[13px] text-ink"
            />
            <input
              value={uSummary}
              onChange={(e) => setUSummary(e.target.value)}
              required
              placeholder="Short summary"
              className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-[13px] text-ink"
            />
            <textarea
              value={uContent}
              onChange={(e) => setUContent(e.target.value)}
              required
              rows={5}
              placeholder="Full update content..."
              className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-[13px] text-ink resize-y"
            />
            <div className="flex items-center justify-between gap-3">
              <select
                value={uCategory}
                onChange={(e) => setUCategory(e.target.value as UpdateCategory)}
                className="rounded-[7px] border border-border bg-canvas px-3 py-1.5 text-[12.5px] text-ink"
              >
                <option value="announcement">Announcement</option>
                <option value="server">Server</option>
                <option value="website">Website</option>
                <option value="feature">Feature</option>
                <option value="improvement">Improvement</option>
              </select>
              <label className="inline-flex items-center gap-2 text-[12.5px] text-ink-secondary">
                <input
                  type="checkbox"
                  checked={uPinned}
                  onChange={(e) => setUPinned(e.target.checked)}
                />
                Pin update
              </label>
            </div>
            <button
              type="submit"
              className="w-full rounded-[7px] bg-accent py-2 text-[13px] font-medium text-accent-ink hover:opacity-90"
            >
              Publish
            </button>
          </form>

          <div className="surface-panel divide-y divide-border lg:col-span-7 overflow-hidden">
            <div className="px-4 py-3 text-[13.5px] font-semibold text-ink">Published Updates ({updates.length})</div>
            {updates.length === 0 ? (
              <div className="p-6 text-[13px] text-ink-muted">No updates published yet.</div>
            ) : (
              updates.map((u) => (
                <div key={u.id} className="px-4 py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13.5px] font-medium text-ink truncate">{u.title}</span>
                      <Badge>{u.category}</Badge>
                    </div>
                    <p className="text-[12px] text-ink-muted truncate">{u.summary}</p>
                    <div className="text-[11px] text-ink-muted">{formatDate(u.publishedAt)}</div>
                  </div>
                  <button
                    onClick={() => handleDeleteUpdate(u.id)}
                    className="p-1.5 rounded-md text-ink-muted hover:text-red-400 hover:bg-red-500/10"
                    aria-label="Delete update"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Settings & Roles Tab */}
      {tab === 'settings' && settings && (
        <form onSubmit={handleSaveSettings} className="surface-panel p-5 space-y-5 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-[12.5px]">
              <span className="text-ink-secondary font-medium">Community Name</span>
              <input
                value={settings.communityName}
                onChange={(e) => setSettings({ ...settings, communityName: e.target.value })}
                className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-ink"
              />
            </label>
            <label className="space-y-1.5 text-[12.5px]">
              <span className="text-ink-secondary font-medium">Invite URL</span>
              <input
                value={settings.inviteUrl}
                onChange={(e) => setSettings({ ...settings, inviteUrl: e.target.value })}
                className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-ink"
              />
            </label>
            <label className="space-y-1.5 text-[12.5px] sm:col-span-2">
              <span className="text-ink-secondary font-medium">Tagline</span>
              <input
                value={settings.communityTagline}
                onChange={(e) => setSettings({ ...settings, communityTagline: e.target.value })}
                className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-ink"
              />
            </label>
            <label className="space-y-1.5 text-[12.5px] sm:col-span-2">
              <span className="text-ink-secondary font-medium">Description</span>
              <textarea
                rows={3}
                value={settings.communityDescription}
                onChange={(e) => setSettings({ ...settings, communityDescription: e.target.value })}
                className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-ink"
              />
            </label>
            <label className="space-y-1.5 text-[12.5px]">
              <span className="text-ink-secondary font-medium">Message Score Weight</span>
              <input
                type="number"
                min={0}
                value={settings.leaderboardMessageWeight}
                onChange={(e) => setSettings({ ...settings, leaderboardMessageWeight: Number(e.target.value) })}
                className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-ink"
              />
            </label>
            <label className="space-y-1.5 text-[12.5px]">
              <span className="text-ink-secondary font-medium">Voice Minute Score Weight</span>
              <input
                type="number"
                min={0}
                value={settings.leaderboardVoiceWeight}
                onChange={(e) => setSettings({ ...settings, leaderboardVoiceWeight: Number(e.target.value) })}
                className="w-full rounded-[7px] border border-border bg-canvas px-3 py-2 text-ink"
              />
            </label>
          </div>

          <label className="inline-flex items-center gap-2 text-[13px] text-ink-secondary">
            <input
              type="checkbox"
              checked={settings.showOfflineMembers}
              onChange={(e) => setSettings({ ...settings, showOfflineMembers: e.target.checked })}
            />
            Show offline members in the public member directory
          </label>

          {roles.length > 0 && (
            <div className="space-y-2 pt-3 divider-t">
              <div className="text-[12.5px] font-medium text-ink">
                Public Roles (leave all unchecked to display all roles)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {roles.map((r) => {
                  const selected = settings.publicRoleIds.includes(r.id);
                  return (
                    <button
                      type="button"
                      key={r.id}
                      onClick={() => togglePublicRole(r.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-1 text-[11.5px] transition-colors',
                        selected
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-canvas border-border text-ink-muted hover:text-ink-secondary'
                      )}
                    >
                      {r.color && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: r.color }} />}
                      {r.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="submit"
            className="rounded-[7px] bg-accent px-4 py-2 text-[13px] font-medium text-accent-ink hover:opacity-90"
          >
            Save Settings
          </button>
        </form>
      )}
    </div>
  );
}
