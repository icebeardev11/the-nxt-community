import type { IncomingMessage, ServerResponse } from 'node:http';
import { list, put } from '@vercel/blob';

const DISCORD_API = 'https://discord.com/api/v10';
const SENSITIVE_KEYWORDS = [
  'staff',
  'mod',
  'admin',
  'owner',
  'log',
  'audit',
  'ticket',
  'report',
  'private',
  'executive',
  'internal',
  'console',
];

const OWNERS = [
  { id: '378947220277297152', fallbackName: 'West', role: 'Owner' },
  { id: '1248080576229937294', fallbackName: 'Noah', role: 'Owner' },
  { id: '1360228164311322764', fallbackName: 'Nishank', role: 'Owner' },
];

const SITE_SETTINGS = {
  communityName: 'The NXT',
  communityTagline: 'A chilling & social Discord community.',
  communityDescription:
    'The NXT is a calm, welcoming Discord server built for hanging out, voice chats, late-night conversations, and genuine community.',
  inviteUrl: (process.env.DISCORD_INVITE_URL || 'https://discord.gg/nxt').trim(),
  rulesUrl: (process.env.DISCORD_INVITE_URL || 'https://discord.gg/nxt').trim(),
  leaderboardVoiceWeight: 2,
  leaderboardMessageWeight: 1,
  showOfflineMembers: true,
  publicRoleIds: [] as string[],
};

function token(): string {
  return (process.env.DISCORD_BOT_TOKEN || '').trim();
}

function sendJson(res: ServerResponse, status: number, body: unknown, cacheSec = 10) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', `public, s-maxage=${cacheSec}, stale-while-revalidate=${Math.max(cacheSec * 3, 30)}`);
  res.end(JSON.stringify(body));
}

const apiCache = new Map<string, { exp: number; data: unknown }>();

async function discordGet<T>(path: string, ttlMs = 15_000): Promise<T | null> {
  const t = token();
  if (!t) return null;
  const now = Date.now();
  const cached = apiCache.get(path);
  if (cached && cached.exp > now) {
    return cached.data as T;
  }
  try {
    const r = await fetch(`${DISCORD_API}${path}`, {
      headers: { Authorization: `Bot ${t}` },
    });
    if (!r.ok) return (cached?.data as T) ?? null;
    const data = (await r.json()) as T;
    apiCache.set(path, { exp: now + ttlMs, data });
    return data;
  } catch {
    return (cached?.data as T) ?? null;
  }
}

interface RawGuild {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  banner: string | null;
  approximate_member_count?: number;
  approximate_presence_count?: number;
  premium_tier?: number;
  premium_subscription_count?: number;
}

interface RawChannel {
  id: string;
  name: string;
  type: number;
  parent_id: string | null;
  position: number;
  topic?: string | null;
  user_limit?: number | null;
  bitrate?: number | null;
}

interface RawUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
  banner?: string | null;
  bot?: boolean;
}

interface RawMessage {
  id: string;
  channel_id: string;
  content: string;
  timestamp: string;
  edited_timestamp?: string | null;
  author: RawUser;
  referenced_message?: { id: string; content?: string; author?: RawUser } | null;
  attachments?: { id: string; filename: string; url: string; content_type?: string; size: number }[];
  embeds?: {
    title?: string;
    description?: string;
    url?: string;
    color?: number;
    author?: { name?: string };
    thumbnail?: { url?: string };
    image?: { url?: string };
    footer?: { text?: string };
    fields?: { name: string; value: string; inline?: boolean }[];
  }[];
}

function avatarUrl(user: RawUser): string {
  if (user.avatar) {
    const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
  }
  const idx = (BigInt(user.id) >> 22n) % 6n;
  return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
}

function guildCreatedAt(guildId: string): string | null {
  try {
    const ts = (BigInt(guildId) >> 22n) + 1420070400000n;
    return new Date(Number(ts)).toISOString();
  } catch {
    return null;
  }
}

function isPublicChannelName(name: string): boolean {
  const lower = name.toLowerCase();
  return !SENSITIVE_KEYWORDS.some((kw) => lower.includes(kw));
}

async function resolveGuild(): Promise<{ guild: RawGuild | null; channels: RawChannel[] }> {
  const configuredId = (process.env.DISCORD_GUILD_ID || '').trim();
  let guildId = configuredId;

  if (!guildId) {
    const guilds = await discordGet<{ id: string }[]>('/users/@me/guilds');
    guildId = guilds?.[0]?.id || '';
  }
  if (!guildId) return { guild: null, channels: [] };

  const [guild, channels] = await Promise.all([
    discordGet<RawGuild>(`/guilds/${guildId}?with_counts=true`),
    discordGet<RawChannel[]>(`/guilds/${guildId}/channels`),
  ]);

  return { guild, channels: channels || [] };
}

function mapChannels(raw: RawChannel[]) {
  const categories = new Map<string, string>();
  for (const c of raw) {
    if (c.type === 4) categories.set(c.id, c.name);
  }
  return raw
    .filter((c) => c.type === 0 || c.type === 5 || c.type === 2 || c.type === 13)
    .map((c) => {
      const type =
        c.type === 0 ? 'text' : c.type === 5 ? 'announcement' : c.type === 2 ? 'voice' : 'stage';
      const pub = isPublicChannelName(c.name);
      return {
        id: c.id,
        name: c.name,
        type,
        parentId: c.parent_id,
        parentName: c.parent_id ? categories.get(c.parent_id) || null : null,
        position: c.position,
        topic: c.topic || null,
        isPublicChat: (type === 'text' || type === 'announcement') && pub,
        isPublicVoice: (type === 'voice' || type === 'stage') && pub,
        userLimit: c.user_limit ?? null,
        bitrate: c.bitrate ?? null,
        messageCount: 0,
      };
    })
    .sort((a, b) => a.position - b.position);
}

interface PersistedVoiceUser {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  minutes: number;
}

interface PersistedVoiceState {
  lastTickMs: number;
  trackingStartedAt: string;
  users: Record<string, PersistedVoiceUser>;
  exists?: boolean;
}

const VOICE_BLOB_PATH = 'nxt-voice-state.json';
let persistedVoiceCache: { exp: number; data: PersistedVoiceState } | null = null;

async function loadPersistedVoiceState(): Promise<PersistedVoiceState> {
  const now = Date.now();
  if (persistedVoiceCache && persistedVoiceCache.exp > now) return persistedVoiceCache.data;
  const empty: PersistedVoiceState = {
    lastTickMs: now,
    trackingStartedAt: new Date(now).toISOString(),
    users: {},
    exists: false,
  };
  if (!process.env.BLOB_READ_WRITE_TOKEN) return empty;
  try {
    const res = await list({ prefix: VOICE_BLOB_PATH, limit: 1 });
    const blob = res.blobs.find((b) => b.pathname === VOICE_BLOB_PATH) || res.blobs[0];
    if (!blob) return empty;
    const r = await fetch(`${blob.url}?t=${now}`, { cache: 'no-store' });
    if (!r.ok) return empty;
    const parsed = (await r.json()) as PersistedVoiceState;
    parsed.exists = true;
    persistedVoiceCache = { exp: now + 10_000, data: parsed };
    return parsed;
  } catch {
    return empty;
  }
}

async function recordVoiceTick(
  channels: { participants: { userId: string; username: string; displayName: string; avatarUrl: string; bot?: boolean }[] }[]
): Promise<PersistedVoiceState> {
  const state = await loadPersistedVoiceState();
  if (!process.env.BLOB_READ_WRITE_TOKEN) return state;

  const now = Date.now();
  const isFirstWrite = state.exists === false;
  const elapsedMs = isFirstWrite ? 60_000 : now - (state.lastTickMs || now);

  // Always write immediately on first initialization; afterward throttle to >= 20s
  if (!isFirstWrite && elapsedMs < 20_000) return state;

  // Cap single gap at 15 minutes to avoid inflating times after quiet periods
  const deltaMinutes = isFirstWrite ? 0.5 : Math.min(elapsedMs / 60_000, 15);
  const nextUsers: Record<string, PersistedVoiceUser> = { ...state.users };
  const activeSeen = new Set<string>();

  for (const ch of channels) {
    for (const p of ch.participants) {
      if (p.bot || activeSeen.has(p.userId)) continue;
      // Also ignore common music/system bot entries by username
      if (/^lyvo$/i.test(p.username)) continue;
      activeSeen.add(p.userId);
      const prev = nextUsers[p.userId];
      nextUsers[p.userId] = {
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
        minutes: Math.round(((prev?.minutes || 0) + deltaMinutes) * 100) / 100,
      };
    }
  }

  const nextState: PersistedVoiceState = {
    lastTickMs: now,
    trackingStartedAt: state.trackingStartedAt || new Date(now).toISOString(),
    users: nextUsers,
    exists: true,
  };

  try {
    await put(VOICE_BLOB_PATH, JSON.stringify({
      lastTickMs: nextState.lastTickMs,
      trackingStartedAt: nextState.trackingStartedAt,
      users: nextState.users,
    }), {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
    });
    persistedVoiceCache = { exp: now + 10_000, data: nextState };
  } catch (err) {
    console.error('[Blob] Failed to save voice state:', err instanceof Error ? err.message : String(err));
  }
  return nextState;
}

function mergeCombinedLeaderboards(
  chatList: AggregatedStats['leaderboard'],
  voiceState: PersistedVoiceState
) {
  const merged = new Map<
    string,
    {
      userId: string;
      username: string;
      displayName: string;
      avatarUrl: string;
      messageCount: number;
      voiceMinutes: number;
    }
  >();

  for (const c of chatList) {
    merged.set(c.userId, {
      userId: c.userId,
      username: c.username,
      displayName: c.displayName,
      avatarUrl: c.avatarUrl,
      messageCount: c.messageCount,
      voiceMinutes: 0,
    });
  }

  for (const v of Object.values(voiceState.users || {})) {
    if (/^lyvo$/i.test(v.username)) continue;
    const existing = merged.get(v.userId);
    if (existing) {
      existing.voiceMinutes = Math.round(v.minutes * 10) / 10;
    } else {
      merged.set(v.userId, {
        userId: v.userId,
        username: v.username,
        displayName: v.displayName,
        avatarUrl: v.avatarUrl,
        messageCount: 0,
        voiceMinutes: Math.round(v.minutes * 10) / 10,
      });
    }
  }

  const all = Array.from(merged.values()).map((u) => ({
    ...u,
    rank: 0,
    score: Math.round(u.messageCount + u.voiceMinutes * 2),
    joinedAt: null,
  }));

  const entries = [...all]
    .sort((a, b) => b.score - a.score || b.messageCount - a.messageCount)
    .slice(0, 50)
    .map((e, i) => ({ ...e, rank: i + 1 }));

  const chatEntries = [...all]
    .filter((u) => u.messageCount > 0)
    .sort((a, b) => b.messageCount - a.messageCount)
    .slice(0, 50)
    .map((e, i) => ({ ...e, rank: i + 1 }));

  const voiceEntries = [...all]
    .filter((u) => u.voiceMinutes > 0)
    .sort((a, b) => b.voiceMinutes - a.voiceMinutes)
    .slice(0, 50)
    .map((e, i) => ({ ...e, rank: i + 1 }));

  return { entries, chatEntries, voiceEntries };
}

async function getTeam(guildId: string, presences?: Map<string, UserStatus>) {
  const rawRoles = guildId
    ? await discordGet<{ id: string; name: string; color: number; position: number }[]>(
        `/guilds/${guildId}/roles`,
        300_000
      )
    : null;

  const roleMap = new Map<string, { id: string; name: string; color: string | null; position: number }>();
  for (const r of rawRoles || []) {
    if (r.name === '@everyone') continue;
    roleMap.set(r.id, {
      id: r.id,
      name: r.name,
      color: r.color ? `#${r.color.toString(16).padStart(6, '0')}` : null,
      position: r.position,
    });
  }

  return Promise.all(
    OWNERS.map(async (entry) => {
      const [user, member] = await Promise.all([
        discordGet<RawUser>(`/users/${entry.id}`, 300_000),
        guildId
          ? discordGet<{ user?: RawUser; nick?: string | null; roles?: string[] }>(
              `/guilds/${guildId}/members/${entry.id}`,
              180_000
            )
          : Promise.resolve(null),
      ]);
      const profileUrl = `https://discord.com/users/${entry.id}`;
      const status: UserStatus = presences?.get(entry.id) || 'offline';
      const resolvedUser = user || member?.user || null;

      const roles = (member?.roles || [])
        .map((id) => roleMap.get(id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r))
        .sort((a, b) => b.position - a.position)
        .map(({ id, name, color }) => ({ id, name, color }));

      if (!resolvedUser) {
        return {
          ...entry,
          displayName: entry.fallbackName,
          username: null,
          avatarUrl: null,
          bannerUrl: null,
          status,
          roles,
          profileUrl,
        };
      }
      return {
        ...entry,
        displayName: member?.nick || resolvedUser.global_name || resolvedUser.username || entry.fallbackName,
        username: resolvedUser.username,
        avatarUrl: avatarUrl(resolvedUser),
        bannerUrl: resolvedUser.banner
          ? `https://cdn.discordapp.com/banners/${resolvedUser.id}/${resolvedUser.banner}.${resolvedUser.banner.startsWith('a_') ? 'gif' : 'png'}?size=512`
          : null,
        status,
        roles,
        profileUrl,
      };
    })
  );
}

interface RawVoiceState {
  user_id: string;
  channel_id: string | null;
  self_mute?: boolean;
  self_deaf?: boolean;
  mute?: boolean;
  deaf?: boolean;
  self_stream?: boolean;
  self_video?: boolean;
  suppress?: boolean;
  member?: {
    user?: RawUser;
    nick?: string | null;
  };
}

type UserStatus = 'online' | 'idle' | 'dnd' | 'offline';

interface RawPresence {
  user?: { id?: string };
  status?: string;
}

let gatewayCache: {
  exp: number;
  states: RawVoiceState[];
  presences: Map<string, UserStatus>;
} | null = null;

function mapPresenceStatus(raw?: string): UserStatus {
  if (raw === 'online' || raw === 'idle' || raw === 'dnd') return raw;
  return 'offline';
}

async function fetchLiveGatewaySnapshot(guildId: string): Promise<{
  states: RawVoiceState[];
  presences: Map<string, UserStatus>;
}> {
  const t = token();
  if (!t || !guildId) return { states: [], presences: new Map() };
  const now = Date.now();
  if (gatewayCache && gatewayCache.exp > now) {
    return { states: gatewayCache.states, presences: gatewayCache.presences };
  }

  const snapshot = await new Promise<{ states: RawVoiceState[]; presences: Map<string, UserStatus> }>((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;

    const finish = (result: { states: RawVoiceState[]; presences: Map<string, UserStatus> }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // ignore close errors
      }
      resolve(result);
    };

    const timer = setTimeout(
      () => finish({ states: gatewayCache?.states || [], presences: gatewayCache?.presences || new Map() }),
      9500
    );

    try {
      ws = new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json');
      ws.onmessage = (ev) => {
        try {
          const payload = JSON.parse(String(ev.data)) as {
            op: number;
            t?: string;
            d?: { id?: string; voice_states?: RawVoiceState[]; presences?: RawPresence[] };
          };
          if (payload.op === 10) {
            ws?.send(
              JSON.stringify({
                op: 2,
                d: {
                  token: t,
                  intents: (1 << 0) | (1 << 7) | (1 << 8), // GUILDS | GUILD_VOICE_STATES | GUILD_PRESENCES
                  properties: { os: 'linux', browser: 'the-nxt-web', device: 'the-nxt-web' },
                },
              })
            );
          } else if (payload.op === 0 && payload.t === 'GUILD_CREATE' && payload.d?.id === guildId) {
            const pMap = new Map<string, UserStatus>();
            for (const p of payload.d.presences || []) {
              const uid = p.user?.id;
              if (uid) pMap.set(uid, mapPresenceStatus(p.status));
            }
            finish({
              states: (payload.d.voice_states || []).filter((vs) => Boolean(vs.channel_id)),
              presences: pMap,
            });
          }
        } catch {
          // ignore malformed frames
        }
      };
      ws.onerror = () =>
        finish({ states: gatewayCache?.states || [], presences: gatewayCache?.presences || new Map() });
      ws.onclose = () =>
        finish({ states: gatewayCache?.states || [], presences: gatewayCache?.presences || new Map() });
    } catch {
      finish({ states: gatewayCache?.states || [], presences: gatewayCache?.presences || new Map() });
    }
  });

  gatewayCache = { exp: Date.now() + 25_000, ...snapshot };
  return snapshot;
}

async function fetchLiveVoiceStates(guildId: string): Promise<RawVoiceState[]> {
  return (await fetchLiveGatewaySnapshot(guildId)).states;
}

async function buildLiveVoiceChannels(guildId: string, channels: ReturnType<typeof mapChannels>) {
  const voiceChannels = channels.filter((c) => (c.type === 'voice' || c.type === 'stage') && c.isPublicVoice);
  const { states: rawStates, presences } = await fetchLiveGatewaySnapshot(guildId);

  const byChannel = new Map<string, RawVoiceState[]>();
  for (const vs of rawStates) {
    if (!vs.channel_id) continue;
    const arr = byChannel.get(vs.channel_id) || [];
    arr.push(vs);
    byChannel.set(vs.channel_id, arr);
  }

  // Hydrate any missing member user objects in parallel (cached in memory)
  const hydrated = await Promise.all(
    rawStates.map(async (vs) => {
      if (vs.member?.user) return [vs.user_id, vs.member] as const;
      const m = await discordGet<{ user?: RawUser; nick?: string | null }>(
        `/guilds/${guildId}/members/${vs.user_id}`,
        300_000
      );
      return [vs.user_id, m || null] as const;
    })
  );
  const memberMap = new Map(hydrated);

  return voiceChannels
    .map((ch) => {
      const states = byChannel.get(ch.id) || [];
      const participants = states.map((vs) => {
        const m = memberMap.get(vs.user_id) || vs.member || null;
        const u = m?.user || null;
        return {
          userId: vs.user_id,
          username: u?.username || 'member',
          displayName: m?.nick || u?.global_name || u?.username || 'Discord Member',
          avatarUrl: u ? avatarUrl(u) : `https://cdn.discordapp.com/embed/avatars/0.png`,
          bot: Boolean(u?.bot),
          status: presences.get(vs.user_id) || ('online' as const),
          selfMute: Boolean(vs.self_mute),
          selfDeaf: Boolean(vs.self_deaf),
          serverMute: Boolean(vs.mute),
          serverDeaf: Boolean(vs.deaf),
          streaming: Boolean(vs.self_stream),
          selfVideo: Boolean(vs.self_video),
          suppress: Boolean(vs.suppress),
          joinedAt: '',
        };
      });
      return {
        ...ch,
        participants,
      };
    })
    .sort((a, b) => b.participants.length - a.participants.length || a.position - b.position);
}

function buildOverview(
  guild: RawGuild | null,
  channels: ReturnType<typeof mapChannels>,
  liveVoice?: Awaited<ReturnType<typeof buildLiveVoiceChannels>>
) {
  const voiceChannels = channels.filter((c) => (c.type === 'voice' || c.type === 'stage') && c.isPublicVoice);
  const publicTextChannels = channels.filter(
    (c) => (c.type === 'text' || c.type === 'announcement') && c.isPublicChat
  );
  const activeVoiceChannels = liveVoice ? liveVoice.filter((v) => v.participants.length > 0).length : 0;
  const totalVoiceParticipants = liveVoice
    ? liveVoice.reduce((acc, v) => acc + v.participants.length, 0)
    : 0;

  return {
    configured: Boolean(token()),
    status: guild ? 'connected' : token() ? 'error' : 'unconfigured',
    trackingStartedAt: new Date().toISOString(),
    guild: guild
      ? {
          id: guild.id,
          name: guild.name,
          description: guild.description,
          iconUrl: guild.icon
            ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${guild.icon.startsWith('a_') ? 'gif' : 'png'}?size=256`
            : null,
          bannerUrl: guild.banner
            ? `https://cdn.discordapp.com/banners/${guild.id}/${guild.banner}.${guild.banner.startsWith('a_') ? 'gif' : 'png'}?size=1024`
            : null,
          inviteUrl: SITE_SETTINGS.inviteUrl,
          memberCount: guild.approximate_member_count || 0,
          onlineCount: guild.approximate_presence_count || 0,
          boostLevel: guild.premium_tier || 0,
          boostCount: guild.premium_subscription_count || 0,
          createdAt: guildCreatedAt(guild.id),
        }
      : null,
    counts: {
      activeVoiceChannels,
      totalVoiceChannels: voiceChannels.length,
      totalVoiceParticipants,
      publicTextChannels: publicTextChannels.length,
      messagesToday: 0,
      voiceMinutesToday: 0,
    },
  };
}

async function getRealAnnouncements(channels: ReturnType<typeof mapChannels>) {
  const annChannels = channels.filter(
    (c) =>
      c.isPublicChat &&
      (c.type === 'announcement' ||
        /announc|update|news|changelog/i.test(c.name))
  );
  const picked = annChannels[0];
  if (!picked) return [];

  const msgs = (await discordGet<RawMessage[]>(`/channels/${picked.id}/messages?limit=15`, 60_000)) || [];
  return msgs
    .filter((m) => (m.content && m.content.trim().length > 0) || m.embeds?.length)
    .slice(0, 10)
    .map((m) => {
      const firstEmbed = m.embeds?.[0];
      const rawText = (m.content || firstEmbed?.description || '').trim();
      const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);
      const title = firstEmbed?.title || (lines[0] || `Update from #${picked.name}`).slice(0, 90);
      const body = rawText.length > 0 ? rawText : firstEmbed?.title || '';
      const summary = body.replace(/\s+/g, ' ').slice(0, 160);
      return {
        id: m.id,
        title: title.replace(/^#+\s*/, ''),
        summary,
        content: body,
        category: picked.type === 'announcement' || /announc/i.test(picked.name) ? 'announcement' : 'server',
        authorName: m.author.global_name || m.author.username,
        pinned: false,
        publishedAt: m.timestamp,
        updatedAt: m.edited_timestamp || m.timestamp,
      };
    });
}

interface AggregatedStats {
  trackingStartedAt: string;
  messagesTracked: number;
  topTextChannels: { id: string; name: string; category: string | null; messages: number }[];
  seriesMap: Map<string, { day: string; messages: number }>;
  leaderboard: {
    rank: number;
    userId: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    messageCount: number;
    voiceMinutes: number;
    score: number;
    joinedAt: null;
  }[];
}

let aggCache: { exp: number; data: AggregatedStats } | null = null;

async function getAggregatedActivity(
  guildId: string,
  channels: ReturnType<typeof mapChannels>
): Promise<AggregatedStats> {
  const now = Date.now();
  if (aggCache && aggCache.exp > now) return aggCache.data;

  const textChannels = channels.filter((c) => c.isPublicChat && c.type === 'text');
  // Prioritize main chat / general channels first, cap to 4 to stay fast and avoid rate limits
  const prioritized = [...textChannels]
    .sort((a, b) => {
      const score = (n: string) =>
        /^chat$|main[- ]?chat|general|﹒chat/i.test(n) ? 0 : /chat/i.test(n) ? 1 : 2;
      return score(a.name) - score(b.name) || a.position - b.position;
    })
    .slice(0, 4);

  const results = await Promise.all(
    prioritized.map(async (ch) => ({
      ch,
      msgs: (await discordGet<RawMessage[]>(`/channels/${ch.id}/messages?limit=100`, 60_000)) || [],
    }))
  );

  const dayMap = new Map<string, { day: string; messages: number }>();
  const userMap = new Map<
    string,
    { userId: string; username: string; displayName: string; avatarUrl: string; count: number }
  >();
  const topTextChannels: { id: string; name: string; category: string | null; messages: number }[] = [];
  let earliest = Date.now();
  let totalMessages = 0;

  for (const { ch, msgs } of results) {
    const humanMsgs = msgs.filter((m) => !m.author.bot);
    topTextChannels.push({
      id: ch.id,
      name: ch.name,
      category: ch.parentName,
      messages: humanMsgs.length,
    });
    totalMessages += humanMsgs.length;

    for (const m of humanMsgs) {
      const ts = Date.parse(m.timestamp);
      if (!Number.isNaN(ts) && ts < earliest) earliest = ts;
      const day = m.timestamp.slice(0, 10);
      const d = dayMap.get(day) || { day, messages: 0 };
      d.messages += 1;
      dayMap.set(day, d);

      const u = userMap.get(m.author.id) || {
        userId: m.author.id,
        username: m.author.username,
        displayName: m.author.global_name || m.author.username,
        avatarUrl: avatarUrl(m.author),
        count: 0,
      };
      u.count += 1;
      userMap.set(m.author.id, u);
    }
  }

  topTextChannels.sort((a, b) => b.messages - a.messages);
  const leaderboard = Array.from(userMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 50)
    .map((u, idx) => ({
      rank: idx + 1,
      userId: u.userId,
      username: u.username,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl,
      messageCount: u.count,
      voiceMinutes: 0,
      score: u.count,
      joinedAt: null,
    }));

  const data: AggregatedStats = {
    trackingStartedAt: new Date(earliest).toISOString(),
    messagesTracked: totalMessages,
    topTextChannels,
    seriesMap: dayMap,
    leaderboard,
  };
  aggCache = { exp: now + 60_000, data };
  return data;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || '/api/health', 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname === '/api/health') {
    const { guild } = await resolveGuild();
    sendJson(res, 200, {
      ok: true,
      mode: 'vercel-rest',
      bot: {
        status: guild ? 'connected' : token() ? 'error' : 'unconfigured',
        guildId: guild?.id || null,
        guildName: guild?.name || null,
        pingMs: null,
        uptimeSeconds: 0,
        lastError: guild ? null : token() ? 'Unable to reach Discord REST API.' : 'DISCORD_BOT_TOKEN not set in Vercel env.',
        intents: { guildMembers: false, guildPresences: false, messageContent: true },
        connectedAt: null,
        lastEventAt: new Date().toISOString(),
      },
      database: { ok: false, trackingStartedAt: new Date().toISOString() },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (pathname === '/api/overview') {
    const { guild, channels: rawChannels } = await resolveGuild();
    const channels = mapChannels(rawChannels);
    const chatCh =
      channels.find((c) => c.isPublicChat && /﹒chat|^chat$/i.test(c.name)) ||
      channels.find((c) => c.isPublicChat && c.name.toLowerCase().includes('chat')) ||
      channels.find((c) => c.isPublicChat) ||
      null;

    // Fetch everything in parallel in ONE round-trip (team removed from home for speed)
    const [recent, agg, updates, voiceState] = await Promise.all([
      chatCh ? discordGet<RawMessage[]>(`/channels/${chatCh.id}/messages?limit=10`, 15_000) : Promise.resolve(null),
      guild ? getAggregatedActivity(guild.id, channels) : Promise.resolve(null),
      guild ? getRealAnnouncements(channels) : Promise.resolve([]),
      loadPersistedVoiceState(),
    ]);

    const mergedBoards = mergeCombinedLeaderboards(agg?.leaderboard || [], voiceState);

    const activity = (recent || [])
      .filter((m) => !m.author.bot)
      .slice(0, 6)
      .map((m) => {
        const cleaned = (m.content || '')
          .replace(/<a?:([a-zA-Z0-9_]+):\d+>/g, ':$1:')
          .replace(/<@!?(\d+)>/g, '')
          .trim();
        const isUrlOnly = /^https?:\/\/\S+$/i.test(cleaned);
        let detail = `sent a message in #${chatCh?.name || 'chat'}`;
        if (isUrlOnly) {
          detail = /gif|klipy|tenor/i.test(cleaned)
            ? `shared a GIF in #${chatCh?.name || 'chat'}`
            : `shared a link in #${chatCh?.name || 'chat'}`;
        } else if (cleaned) {
          detail = `in #${chatCh?.name || 'chat'}: "${cleaned.slice(0, 56)}${cleaned.length > 56 ? '…' : ''}"`;
        }
        return {
          id: m.id,
          type: 'message' as const,
          actorName: m.author.global_name || m.author.username,
          actorId: m.author.id,
          actorAvatar: avatarUrl(m.author),
          targetName: chatCh?.name || 'chat',
          detail,
          timestamp: m.timestamp,
        };
      });

    const todayKey = new Date().toISOString().slice(0, 10);
    const overviewObj = buildOverview(guild, channels);
    overviewObj.counts.messagesToday = agg?.seriesMap.get(todayKey)?.messages || 0;
    if (agg) overviewObj.trackingStartedAt = agg.trackingStartedAt;

    sendJson(res, 200, {
      overview: overviewObj,
      settings: SITE_SETTINGS,
      activity,
      leaderboardPreview: mergedBoards.entries.slice(0, 5),
      updatesPreview: updates.slice(0, 3),
      voicePreview: [],
      team: [],
    }, 20);
    return;
  }

  if (pathname === '/api/team') {
    const { guild } = await resolveGuild();
    const presences = guild ? (await fetchLiveGatewaySnapshot(guild.id)).presences : undefined;
    sendJson(res, 200, { team: await getTeam(guild?.id || '', presences) }, 20);
    return;
  }

  if (pathname === '/api/channels') {
    const { channels: rawChannels } = await resolveGuild();
    const channels = mapChannels(rawChannels);
    sendJson(res, 200, {
      textChannels: channels.filter((c) => (c.type === 'text' || c.type === 'announcement') && c.isPublicChat),
      voiceChannels: channels.filter((c) => (c.type === 'voice' || c.type === 'stage') && c.isPublicVoice),
    }, 15);
    return;
  }

  const chatMatch = pathname.match(/^\/api\/chat\/(\d+)\/messages$/);
  if (chatMatch) {
    const channelId = chatMatch[1];
    const { channels: rawChannels } = await resolveGuild();
    const channels = mapChannels(rawChannels);
    const target = channels.find((c) => c.id === channelId && c.isPublicChat);
    if (!target) {
      sendJson(res, 403, { error: 'This channel is not approved for public display.' }, 5);
      return;
    }
    const rawMsgs = (await discordGet<RawMessage[]>(`/channels/${channelId}/messages?limit=40`)) || [];
    const messages = rawMsgs.reverse().map((m) => ({
      id: m.id,
      channelId: m.channel_id,
      author: {
        id: m.author.id,
        username: m.author.username,
        displayName: m.author.global_name || m.author.username,
        avatarUrl: avatarUrl(m.author),
        bot: Boolean(m.author.bot),
        roleColor: null,
      },
      content: m.content || '',
      createdAt: m.timestamp,
      editedAt: m.edited_timestamp || null,
      replyTo: m.referenced_message
        ? {
            messageId: m.referenced_message.id,
            authorName: m.referenced_message.author?.global_name || m.referenced_message.author?.username || 'Earlier message',
            contentPreview: (m.referenced_message.content || 'Original message').slice(0, 80),
          }
        : null,
      attachments: (m.attachments || []).map((a) => ({
        id: a.id,
        name: a.filename,
        url: a.url,
        contentType: a.content_type || null,
        size: a.size,
        isImage: Boolean(a.content_type?.startsWith('image/')),
      })),
      embeds: (m.embeds || []).slice(0, 4).map((e) => ({
        title: e.title || null,
        description: e.description || null,
        url: e.url || null,
        color: e.color ? `#${e.color.toString(16).padStart(6, '0')}` : null,
        authorName: e.author?.name || null,
        thumbnailUrl: e.thumbnail?.url || null,
        imageUrl: e.image?.url || null,
        footerText: e.footer?.text || null,
        fields: (e.fields || []).slice(0, 6),
      })),
    }));
    sendJson(res, 200, { channel: target, messages }, 3);
    return;
  }

  if (pathname === '/api/voice') {
    const { guild, channels: rawChannels } = await resolveGuild();
    const mapped = mapChannels(rawChannels);
    const channels = guild ? await buildLiveVoiceChannels(guild.id, mapped) : [];
    // Persist real elapsed voice minutes into Vercel Blob for the Voice Leaderboard
    if (guild) {
      await recordVoiceTick(channels);
    }
    sendJson(res, 200, { channels, status: guild ? 'connected' : 'unconfigured' }, 15);
    return;
  }

  if (pathname === '/api/about') {
    const { guild, channels: rawChannels } = await resolveGuild();
    sendJson(res, 200, { settings: SITE_SETTINGS, overview: buildOverview(guild, mapChannels(rawChannels)) }, 15);
    return;
  }

  if (pathname === '/api/leaderboard') {
    const sortRaw = url.searchParams.get('sort') || 'combined';
    const periodRaw = url.searchParams.get('period') || 'all';
    const { guild, channels: rawChannels } = await resolveGuild();
    const channels = mapChannels(rawChannels);
    const [agg, voiceState] = await Promise.all([
      guild ? getAggregatedActivity(guild.id, channels) : Promise.resolve(null),
      loadPersistedVoiceState(),
    ]);
    const mergedBoards = mergeCombinedLeaderboards(agg?.leaderboard || [], voiceState);
    sendJson(res, 200, {
      period: periodRaw,
      sort: sortRaw,
      trackingStartedAt: agg?.trackingStartedAt || voiceState.trackingStartedAt,
      entries: mergedBoards.entries,
      chatEntries: mergedBoards.chatEntries,
      voiceEntries: mergedBoards.voiceEntries,
    }, 20);
    return;
  }

  const memberMatch = pathname.match(/^\/api\/members\/(\d+)$/);
  if (memberMatch) {
    const memberId = memberMatch[1];
    const { guild } = await resolveGuild();
    const [rawMember, rawUser, rawRoles, snap] = await Promise.all([
      guild
        ? discordGet<{ user?: RawUser; nick?: string | null; joined_at?: string | null; roles?: string[] }>(
            `/guilds/${guild.id}/members/${memberId}`,
            120_000
          )
        : Promise.resolve(null),
      discordGet<RawUser>(`/users/${memberId}`, 300_000),
      guild
        ? discordGet<{ id: string; name: string; color: number; position: number }[]>(
            `/guilds/${guild.id}/roles`,
            300_000
          )
        : Promise.resolve(null),
      guild ? fetchLiveGatewaySnapshot(guild.id) : Promise.resolve(null),
    ]);

    const user = rawMember?.user || rawUser;
    if (!user) {
      sendJson(res, 404, { error: 'Member not found.' }, 10);
      return;
    }

    const roleMap = new Map<string, { id: string; name: string; color: string | null; position: number }>();
    for (const r of rawRoles || []) {
      roleMap.set(r.id, {
        id: r.id,
        name: r.name,
        color: r.color ? `#${r.color.toString(16).padStart(6, '0')}` : null,
        position: r.position,
      });
    }

    const roles = (rawMember?.roles || [])
      .map((id) => roleMap.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .sort((a, b) => b.position - a.position)
      .map(({ id, name, color }) => ({ id, name, color }));

    sendJson(res, 200, {
      member: {
        id: user.id,
        username: user.username,
        displayName: rawMember?.nick || user.global_name || user.username,
        avatarUrl: avatarUrl(user),
        bot: Boolean(user.bot),
        status: snap?.presences.get(user.id) || 'offline',
        joinedAt: rawMember?.joined_at || null,
        roles,
        messageCount: 0,
        voiceMinutes: 0,
        lastSeenAt: null,
        rank: null,
        history: [],
      },
      trackingStartedAt: new Date().toISOString(),
    }, 30);
    return;
  }

  if (pathname === '/api/members') {
    const { guild } = await resolveGuild();
    const search = (url.searchParams.get('search') || '').trim();
    const rawMembers = guild
      ? search.length >= 1
        ? (await discordGet<
            {
              user?: RawUser;
              nick?: string | null;
              joined_at?: string | null;
              roles?: string[];
            }[]
          >(`/guilds/${guild.id}/members/search?query=${encodeURIComponent(search)}&limit=50`, 20_000)) || []
        : (await discordGet<
            {
              user?: RawUser;
              nick?: string | null;
              joined_at?: string | null;
              roles?: string[];
            }[]
          >(`/guilds/${guild.id}/members?limit=200`, 60_000)) || []
      : [];

    const snap = guild ? await fetchLiveGatewaySnapshot(guild.id) : null;
    const statusOrder: Record<UserStatus, number> = { online: 0, idle: 1, dnd: 2, offline: 3 };
    const q = search.toLowerCase();

    const members = rawMembers
      .filter((m) => m.user)
      .map((m) => {
        const u = m.user!;
        return {
          id: u.id,
          username: u.username,
          displayName: m.nick || u.global_name || u.username,
          avatarUrl: avatarUrl(u),
          bot: Boolean(u.bot),
          status: snap?.presences.get(u.id) || ('offline' as const),
          joinedAt: m.joined_at || null,
          roles: [],
          messageCount: 0,
          voiceMinutes: 0,
          lastSeenAt: null,
        };
      })
      .filter(
        (m) =>
          !q ||
          m.username.toLowerCase().includes(q) ||
          m.displayName.toLowerCase().includes(q)
      )
      .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || a.displayName.localeCompare(b.displayName));

    sendJson(res, 200, {
      members,
      totalCount: guild?.approximate_member_count || members.length,
      intents: { guildMembers: true, guildPresences: Boolean(snap?.presences.size), messageContent: true },
    }, 20);
    return;
  }

  if (pathname === '/api/updates') {
    const category = url.searchParams.get('category') || 'all';
    const { channels: rawChannels } = await resolveGuild();
    const all = await getRealAnnouncements(mapChannels(rawChannels));
    const updates = category === 'all' ? all : all.filter((u) => u.category === category);
    sendJson(res, 200, { updates }, 30);
    return;
  }

  if (pathname === '/api/stats') {
    const rangeRaw = url.searchParams.get('range') || 'daily';
    const { guild, channels: rawChannels } = await resolveGuild();
    const channels = mapChannels(rawChannels);
    const agg = guild ? await getAggregatedActivity(guild.id, channels) : null;
    const overviewObj = buildOverview(guild, channels);
    const todayKey = new Date().toISOString().slice(0, 10);
    if (agg) {
      overviewObj.counts.messagesToday = agg.seriesMap.get(todayKey)?.messages || 0;
      overviewObj.trackingStartedAt = agg.trackingStartedAt;
    }

    const totalMembers = guild?.approximate_member_count || 0;
    const onlineMembers = guild?.approximate_presence_count || 0;
    const series = agg
      ? Array.from(agg.seriesMap.values())
          .sort((a, b) => a.day.localeCompare(b.day))
          .map((d) => ({
            day: d.day,
            totalMembers,
            onlineMembers: d.day === todayKey ? onlineMembers : 0,
            messages: d.messages,
            voiceMinutes: 0,
          }))
      : [];

    sendJson(res, 200, {
      overview: overviewObj,
      analytics: {
        trackingStartedAt: agg?.trackingStartedAt || new Date().toISOString(),
        range: rangeRaw === 'weekly' || rangeRaw === 'monthly' ? rangeRaw : 'daily',
        series,
        topTextChannels: agg?.topTextChannels || [],
        topVoiceChannels: [],
        totals: {
          messagesTracked: agg?.messagesTracked || 0,
          voiceMinutesTracked: 0,
          knownMembers: totalMembers,
        },
      },
    }, 30);
    return;
  }

  if (pathname.startsWith('/api/admin')) {
    sendJson(res, 401, {
      error: 'Admin panel mutations require the persistent Node.js backend server.',
    }, 0);
    return;
  }

  sendJson(res, 404, { error: 'API route not found.' }, 0);
}
