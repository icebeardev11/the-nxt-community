import type { IncomingMessage, ServerResponse } from 'node:http';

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

function sendJson(res: ServerResponse, status: number, body: unknown, cacheSec = 5) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', `s-maxage=${cacheSec}, stale-while-revalidate=${cacheSec * 2}`);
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

async function getTeam() {
  return Promise.all(
    OWNERS.map(async (entry) => {
      const user = await discordGet<RawUser>(`/users/${entry.id}`, 300_000);
      const profileUrl = `https://discord.com/users/${entry.id}`;
      if (!user) {
        return {
          ...entry,
          displayName: entry.fallbackName,
          username: null,
          avatarUrl: null,
          bannerUrl: null,
          status: 'offline' as const,
          profileUrl,
        };
      }
      return {
        ...entry,
        displayName: user.global_name || user.username || entry.fallbackName,
        username: user.username,
        avatarUrl: avatarUrl(user),
        bannerUrl: user.banner
          ? `https://cdn.discordapp.com/banners/${user.id}/${user.banner}.${user.banner.startsWith('a_') ? 'gif' : 'png'}?size=512`
          : null,
        status: 'offline' as const,
        profileUrl,
      };
    })
  );
}

function buildOverview(guild: RawGuild | null, channels: ReturnType<typeof mapChannels>) {
  const voiceChannels = channels.filter((c) => (c.type === 'voice' || c.type === 'stage') && c.isPublicVoice);
  const publicTextChannels = channels.filter(
    (c) => (c.type === 'text' || c.type === 'announcement') && c.isPublicChat
  );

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
      activeVoiceChannels: 0,
      totalVoiceChannels: voiceChannels.length,
      totalVoiceParticipants: 0,
      publicTextChannels: publicTextChannels.length,
      messagesToday: 0,
      voiceMinutesToday: 0,
    },
  };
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
    const [{ guild, channels: rawChannels }, team] = await Promise.all([resolveGuild(), getTeam()]);
    const channels = mapChannels(rawChannels);
    const chatCh =
      channels.find((c) => c.isPublicChat && c.name.toLowerCase() === 'chat') ||
      channels.find((c) => c.isPublicChat && c.name.toLowerCase().includes('chat')) ||
      channels.find((c) => c.isPublicChat) ||
      null;

    let activity: {
      id: string;
      type: 'message';
      actorName: string;
      actorId: string;
      actorAvatar: string;
      targetName: string;
      detail: string;
      timestamp: string;
    }[] = [];

    if (chatCh) {
      const recent = (await discordGet<RawMessage[]>(`/channels/${chatCh.id}/messages?limit=10`, 10_000)) || [];
      activity = recent
        .filter((m) => !m.author.bot)
        .slice(0, 8)
        .map((m) => ({
          id: m.id,
          type: 'message' as const,
          actorName: m.author.global_name || m.author.username,
          actorId: m.author.id,
          actorAvatar: avatarUrl(m.author),
          targetName: chatCh.name,
          detail: m.content
            ? `in #${chatCh.name}: "${m.content.slice(0, 64)}${m.content.length > 64 ? '…' : ''}"`
            : `sent a message in #${chatCh.name}`,
          timestamp: m.timestamp,
        }));
    }

    sendJson(res, 200, {
      overview: buildOverview(guild, channels),
      settings: SITE_SETTINGS,
      activity,
      leaderboardPreview: [],
      updatesPreview: [],
      voicePreview: [],
      team,
    }, 10);
    return;
  }

  if (pathname === '/api/team') {
    sendJson(res, 200, { team: await getTeam() }, 30);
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
    const channels = mapChannels(rawChannels)
      .filter((c) => (c.type === 'voice' || c.type === 'stage') && c.isPublicVoice)
      .map((c) => ({ ...c, participants: [] }));
    sendJson(res, 200, { channels, status: guild ? 'connected' : 'unconfigured' }, 10);
    return;
  }

  if (pathname === '/api/about') {
    const { guild, channels: rawChannels } = await resolveGuild();
    sendJson(res, 200, { settings: SITE_SETTINGS, overview: buildOverview(guild, mapChannels(rawChannels)) }, 15);
    return;
  }

  if (pathname === '/api/leaderboard') {
    sendJson(res, 200, { period: 'all', sort: 'combined', trackingStartedAt: new Date().toISOString(), entries: [] }, 15);
    return;
  }

  if (pathname === '/api/members') {
    const { guild } = await resolveGuild();
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const rawMembers = guild
      ? (await discordGet<
          {
            user?: RawUser;
            nick?: string | null;
            joined_at?: string | null;
            roles?: string[];
          }[]
        >(`/guilds/${guild.id}/members?limit=200`)) || []
      : [];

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
          status: 'offline' as const,
          joinedAt: m.joined_at || null,
          roles: [],
          messageCount: 0,
          voiceMinutes: 0,
          lastSeenAt: null,
        };
      })
      .filter(
        (m) =>
          !search ||
          m.username.toLowerCase().includes(search) ||
          m.displayName.toLowerCase().includes(search)
      );

    sendJson(res, 200, {
      members,
      totalCount: guild?.approximate_member_count || members.length,
      intents: { guildMembers: members.length > 0, guildPresences: false, messageContent: true },
    }, 30);
    return;
  }

  if (pathname === '/api/updates') {
    sendJson(res, 200, { updates: [] }, 15);
    return;
  }

  if (pathname === '/api/stats') {
    const { guild, channels: rawChannels } = await resolveGuild();
    sendJson(res, 200, {
      overview: buildOverview(guild, mapChannels(rawChannels)),
      analytics: {
        trackingStartedAt: new Date().toISOString(),
        range: 'daily',
        series: [],
        topTextChannels: [],
        topVoiceChannels: [],
        totals: { messagesTracked: 0, voiceMinutesTracked: 0, knownMembers: 0 },
      },
    }, 15);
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
