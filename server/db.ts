import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import type {
  CommunityUpdate,
  LeaderboardEntry,
  SiteSettings,
  UpdateCategory,
} from './types.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(config.databasePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(config.databasePath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  migrate(db);
  dbInstance = db;
  return db;
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_url TEXT,
      is_bot INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'offline',
      joined_at TEXT,
      roles_json TEXT NOT NULL DEFAULT '[]',
      message_count INTEGER NOT NULL DEFAULT 0,
      voice_minutes REAL NOT NULL DEFAULT 0,
      last_seen_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_members_messages ON members(message_count DESC);
    CREATE INDEX IF NOT EXISTS idx_members_voice ON members(voice_minutes DESC);
    CREATE INDEX IF NOT EXISTS idx_members_status ON members(status);

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      parent_id TEXT,
      parent_name TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      topic TEXT,
      user_limit INTEGER,
      bitrate INTEGER,
      is_public_chat INTEGER NOT NULL DEFAULT 0,
      is_public_voice INTEGER NOT NULL DEFAULT 1,
      message_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_channels_type ON channels(type);

    CREATE TABLE IF NOT EXISTS message_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      day TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_msg_events_day ON message_events(day);
    CREATE INDEX IF NOT EXISTS idx_msg_events_user ON message_events(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_msg_events_channel ON message_events(channel_id, day);

    CREATE TABLE IF NOT EXISTS voice_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      joined_at TEXT NOT NULL,
      left_at TEXT,
      duration_minutes REAL NOT NULL DEFAULT 0,
      day TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_voice_sessions_open ON voice_sessions(left_at);
    CREATE INDEX IF NOT EXISTS idx_voice_sessions_day ON voice_sessions(day);
    CREATE INDEX IF NOT EXISTS idx_voice_sessions_user ON voice_sessions(user_id, joined_at);
    CREATE INDEX IF NOT EXISTS idx_voice_sessions_channel ON voice_sessions(channel_id, day);

    CREATE TABLE IF NOT EXISTS daily_snapshots (
      day TEXT PRIMARY KEY,
      total_members INTEGER NOT NULL DEFAULT 0,
      online_members INTEGER NOT NULL DEFAULT 0,
      message_count INTEGER NOT NULL DEFAULT 0,
      voice_minutes REAL NOT NULL DEFAULT 0,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS updates (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      category TEXT NOT NULL,
      author_name TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      published_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_updates_published ON updates(pinned DESC, published_at DESC);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const now = new Date().toISOString();
  const insertMeta = db.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)');
  insertMeta.run('tracking_started_at', now);

  const defaultSettings: SiteSettings = {
    communityName: 'The NXT',
    communityTagline: 'A chilling & social Discord community.',
    communityDescription:
      'The NXT is a calm, welcoming Discord server built for hanging out, voice chats, late-night conversations, and genuine community.',
    inviteUrl: config.discordInviteUrl,
    rulesUrl: `${config.discordInviteUrl}`,
    leaderboardVoiceWeight: 2,
    leaderboardMessageWeight: 1,
    showOfflineMembers: true,
    publicRoleIds: [],
  };

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insertSetting.run('site', JSON.stringify(defaultSettings));
}

export function getTrackingStartedAt(): string {
  const db = getDb();
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get('tracking_started_at') as
    | { value: string }
    | undefined;
  return row?.value || new Date().toISOString();
}

export function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getSiteSettings(): SiteSettings {
  const db = getDb();
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('site') as
    | { value: string }
    | undefined;
  const fallback: SiteSettings = {
    communityName: 'The NXT',
    communityTagline: 'A chilling & social Discord community.',
    communityDescription:
      'The NXT is a calm, welcoming Discord server built for hanging out, voice chats, late-night conversations, and genuine community.',
    inviteUrl: config.discordInviteUrl,
    rulesUrl: config.discordInviteUrl,
    leaderboardVoiceWeight: 2,
    leaderboardMessageWeight: 1,
    showOfflineMembers: true,
    publicRoleIds: [],
  };
  if (!row) return fallback;
  try {
    return { ...fallback, ...JSON.parse(row.value) };
  } catch {
    return fallback;
  }
}

export function updateSiteSettings(patch: Partial<SiteSettings>): SiteSettings {
  const current = getSiteSettings();
  const next: SiteSettings = {
    ...current,
    ...patch,
    leaderboardMessageWeight: Math.max(0, Number(patch.leaderboardMessageWeight ?? current.leaderboardMessageWeight)),
    leaderboardVoiceWeight: Math.max(0, Number(patch.leaderboardVoiceWeight ?? current.leaderboardVoiceWeight)),
  };
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('site', JSON.stringify(next));
  return next;
}

export function upsertMember(data: {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isBot: boolean;
  status: string;
  joinedAt: string | null;
  roles: { id: string; name: string; color: string | null }[];
}) {
  const now = new Date().toISOString();
  getDb()
    .prepare(`
      INSERT INTO members (id, username, display_name, avatar_url, is_bot, status, joined_at, roles_json, last_seen_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        username = excluded.username,
        display_name = excluded.display_name,
        avatar_url = excluded.avatar_url,
        is_bot = excluded.is_bot,
        status = excluded.status,
        joined_at = COALESCE(excluded.joined_at, members.joined_at),
        roles_json = excluded.roles_json,
        last_seen_at = CASE WHEN excluded.status != 'offline' THEN excluded.last_seen_at ELSE members.last_seen_at END,
        updated_at = excluded.updated_at
    `)
    .run(
      data.id,
      data.username,
      data.displayName,
      data.avatarUrl,
      data.isBot ? 1 : 0,
      data.status,
      data.joinedAt,
      JSON.stringify(data.roles),
      now,
      now
    );
}

export function upsertChannel(data: {
  id: string;
  name: string;
  type: string;
  parentId: string | null;
  parentName: string | null;
  position: number;
  topic: string | null;
  userLimit: number | null;
  bitrate: number | null;
  defaultPublicChat?: boolean;
}) {
  const now = new Date().toISOString();
  getDb()
    .prepare(`
      INSERT INTO channels (id, name, type, parent_id, parent_name, position, topic, user_limit, bitrate, is_public_chat, is_public_voice, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        type = excluded.type,
        parent_id = excluded.parent_id,
        parent_name = excluded.parent_name,
        position = excluded.position,
        topic = excluded.topic,
        user_limit = excluded.user_limit,
        bitrate = excluded.bitrate,
        updated_at = excluded.updated_at
    `)
    .run(
      data.id,
      data.name,
      data.type,
      data.parentId,
      data.parentName,
      data.position,
      data.topic,
      data.userLimit,
      data.bitrate,
      data.defaultPublicChat ? 1 : 0,
      now
    );
}

export function deleteChannelRecord(channelId: string) {
  getDb().prepare('DELETE FROM channels WHERE id = ?').run(channelId);
}

export function setChannelVisibility(channelId: string, patch: { isPublicChat?: boolean; isPublicVoice?: boolean }) {
  const db = getDb();
  if (typeof patch.isPublicChat === 'boolean') {
    db.prepare('UPDATE channels SET is_public_chat = ? WHERE id = ?').run(patch.isPublicChat ? 1 : 0, channelId);
  }
  if (typeof patch.isPublicVoice === 'boolean') {
    db.prepare('UPDATE channels SET is_public_voice = ? WHERE id = ?').run(patch.isPublicVoice ? 1 : 0, channelId);
  }
}

export function getChannelVisibilityMap(): Map<string, { isPublicChat: boolean; isPublicVoice: boolean; messageCount: number }> {
  const rows = getDb()
    .prepare('SELECT id, is_public_chat, is_public_voice, message_count FROM channels')
    .all() as { id: string; is_public_chat: number; is_public_voice: number; message_count: number }[];
  const map = new Map<string, { isPublicChat: boolean; isPublicVoice: boolean; messageCount: number }>();
  for (const r of rows) {
    map.set(r.id, {
      isPublicChat: r.is_public_chat === 1,
      isPublicVoice: r.is_public_voice === 1,
      messageCount: r.message_count,
    });
  }
  return map;
}

export function recordMessageCounter(userId: string, channelId: string) {
  const db = getDb();
  const now = new Date().toISOString();
  const day = todayKey();
  db.prepare('INSERT INTO message_events (user_id, channel_id, day, created_at) VALUES (?, ?, ?, ?)').run(
    userId,
    channelId,
    day,
    now
  );
  db.prepare('UPDATE members SET message_count = message_count + 1, last_seen_at = ?, updated_at = ? WHERE id = ?').run(
    now,
    now,
    userId
  );
  db.prepare('UPDATE channels SET message_count = message_count + 1, updated_at = ? WHERE id = ?').run(now, channelId);
  db.prepare(`
    INSERT INTO daily_snapshots (day, message_count, recorded_at) VALUES (?, 1, ?)
    ON CONFLICT(day) DO UPDATE SET message_count = message_count + 1, recorded_at = excluded.recorded_at
  `).run(day, now);
}

export function closeOpenVoiceSessionsOnBoot() {
  const db = getDb();
  const now = new Date().toISOString();
  const open = db
    .prepare('SELECT id, user_id, joined_at FROM voice_sessions WHERE left_at IS NULL')
    .all() as { id: number; user_id: string; joined_at: string }[];
  for (const row of open) {
    const mins = Math.max(0, (Date.now() - Date.parse(row.joined_at)) / 60000);
    db.prepare('UPDATE voice_sessions SET left_at = ?, duration_minutes = ? WHERE id = ?').run(now, mins, row.id);
    if (mins > 0) {
      db.prepare('UPDATE members SET voice_minutes = voice_minutes + ? WHERE id = ?').run(mins, row.user_id);
    }
  }
}

export function openVoiceSession(userId: string, channelId: string, joinedAtIso?: string) {
  const db = getDb();
  const joinedAt = joinedAtIso || new Date().toISOString();
  const day = joinedAt.slice(0, 10);
  // Avoid duplicate open sessions for the same user
  const existing = db
    .prepare('SELECT id FROM voice_sessions WHERE user_id = ? AND left_at IS NULL')
    .get(userId) as { id: number } | undefined;
  if (existing) {
    closeVoiceSession(userId);
  }
  db.prepare('INSERT INTO voice_sessions (user_id, channel_id, joined_at, day) VALUES (?, ?, ?, ?)').run(
    userId,
    channelId,
    joinedAt,
    day
  );
}

export function closeVoiceSession(userId: string): number {
  const db = getDb();
  const now = new Date().toISOString();
  const row = db
    .prepare('SELECT id, joined_at, day FROM voice_sessions WHERE user_id = ? AND left_at IS NULL ORDER BY id DESC LIMIT 1')
    .get(userId) as { id: number; joined_at: string; day: string } | undefined;
  if (!row) return 0;
  const mins = Math.max(0, (Date.now() - Date.parse(row.joined_at)) / 60000);
  db.prepare('UPDATE voice_sessions SET left_at = ?, duration_minutes = ? WHERE id = ?').run(now, mins, row.id);
  db.prepare('UPDATE members SET voice_minutes = voice_minutes + ?, last_seen_at = ?, updated_at = ? WHERE id = ?').run(
    mins,
    now,
    now,
    userId
  );
  db.prepare(`
    INSERT INTO daily_snapshots (day, voice_minutes, recorded_at) VALUES (?, ?, ?)
    ON CONFLICT(day) DO UPDATE SET voice_minutes = voice_minutes + excluded.voice_minutes, recorded_at = excluded.recorded_at
  `).run(todayKey(), mins, now);
  return mins;
}

export function recordMemberSnapshot(totalMembers: number, onlineMembers: number) {
  const now = new Date().toISOString();
  const day = todayKey();
  getDb()
    .prepare(`
      INSERT INTO daily_snapshots (day, total_members, online_members, recorded_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(day) DO UPDATE SET
        total_members = excluded.total_members,
        online_members = MAX(online_members, excluded.online_members),
        recorded_at = excluded.recorded_at
    `)
    .run(day, totalMembers, onlineMembers, now);
}

export function getTodayCounts(): { messagesToday: number; voiceMinutesToday: number } {
  const day = todayKey();
  const row = getDb()
    .prepare('SELECT message_count, voice_minutes FROM daily_snapshots WHERE day = ?')
    .get(day) as { message_count: number; voice_minutes: number } | undefined;
  return {
    messagesToday: row?.message_count || 0,
    voiceMinutesToday: Math.round((row?.voice_minutes || 0) * 10) / 10,
  };
}

export function getLeaderboard(
  period: 'weekly' | 'monthly' | 'all',
  sortBy: 'combined' | 'messages' | 'voice' = 'combined',
  limit = 50
): LeaderboardEntry[] {
  const db = getDb();
  const settings = getSiteSettings();
  const msgWeight = settings.leaderboardMessageWeight;
  const voiceWeight = settings.leaderboardVoiceWeight;

  if (period === 'all') {
    const rows = db
      .prepare(`
        SELECT id, username, display_name, avatar_url, message_count, voice_minutes, joined_at
        FROM members
        WHERE is_bot = 0 AND (message_count > 0 OR voice_minutes > 0)
      `)
      .all() as {
      id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      message_count: number;
      voice_minutes: number;
      joined_at: string | null;
    }[];

    return sortLeaderboard(
      rows.map((r) => ({
        rank: 0,
        userId: r.id,
        username: r.username,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        messageCount: r.message_count,
        voiceMinutes: Math.round(r.voice_minutes * 10) / 10,
        score: Math.round(r.message_count * msgWeight + r.voice_minutes * voiceWeight),
        joinedAt: r.joined_at,
      })),
      sortBy,
      limit
    );
  }

  const daysBack = period === 'weekly' ? 7 : 30;
  const cutoffIso = new Date(Date.now() - daysBack * 86400 * 1000).toISOString();

  const msgRows = db
    .prepare(`SELECT user_id, COUNT(*) as cnt FROM message_events WHERE created_at >= ? GROUP BY user_id`)
    .all(cutoffIso) as { user_id: string; cnt: number }[];
  const voiceRows = db
    .prepare(`SELECT user_id, SUM(duration_minutes) as mins FROM voice_sessions WHERE joined_at >= ? GROUP BY user_id`)
    .all(cutoffIso) as { user_id: string; mins: number }[];

  const map = new Map<string, { messages: number; voice: number }>();
  for (const r of msgRows) {
    const cur = map.get(r.user_id) || { messages: 0, voice: 0 };
    cur.messages += r.cnt;
    map.set(r.user_id, cur);
  }
  for (const r of voiceRows) {
    const cur = map.get(r.user_id) || { messages: 0, voice: 0 };
    cur.voice += r.mins || 0;
    map.set(r.user_id, cur);
  }

  if (map.size === 0) return [];

  const getMember = db.prepare(
    'SELECT id, username, display_name, avatar_url, joined_at, is_bot FROM members WHERE id = ?'
  );

  const entries: LeaderboardEntry[] = [];
  for (const [userId, stats] of map.entries()) {
    const m = getMember.get(userId) as
      | { id: string; username: string; display_name: string; avatar_url: string | null; joined_at: string | null; is_bot: number }
      | undefined;
    if (!m || m.is_bot === 1) continue;
    entries.push({
      rank: 0,
      userId: m.id,
      username: m.username,
      displayName: m.display_name,
      avatarUrl: m.avatar_url,
      messageCount: stats.messages,
      voiceMinutes: Math.round(stats.voice * 10) / 10,
      score: Math.round(stats.messages * msgWeight + stats.voice * voiceWeight),
      joinedAt: m.joined_at,
    });
  }

  return sortLeaderboard(entries, sortBy, limit);
}

function sortLeaderboard(entries: LeaderboardEntry[], sortBy: 'combined' | 'messages' | 'voice', limit: number) {
  entries.sort((a, b) => {
    if (sortBy === 'messages') return b.messageCount - a.messageCount || b.voiceMinutes - a.voiceMinutes;
    if (sortBy === 'voice') return b.voiceMinutes - a.voiceMinutes || b.messageCount - a.messageCount;
    return b.score - a.score || b.messageCount - a.messageCount;
  });
  return entries.slice(0, limit).map((e, i) => ({ ...e, rank: i + 1 }));
}

export function getMemberDetail(userId: string) {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT id, username, display_name, avatar_url, is_bot, status, joined_at, roles_json, message_count, voice_minutes, last_seen_at
      FROM members WHERE id = ?
    `)
    .get(userId) as
    | {
        id: string;
        username: string;
        display_name: string;
        avatar_url: string | null;
        is_bot: number;
        status: string;
        joined_at: string | null;
        roles_json: string;
        message_count: number;
        voice_minutes: number;
        last_seen_at: string | null;
      }
    | undefined;

  if (!row) return null;

  const settings = getSiteSettings();
  const allRoles = JSON.parse(row.roles_json || '[]') as { id: string; name: string; color: string | null }[];
  const roles =
    settings.publicRoleIds.length > 0 ? allRoles.filter((r) => settings.publicRoleIds.includes(r.id)) : allRoles;

  const allRank = getLeaderboard('all', 'combined', 500).find((e) => e.userId === userId)?.rank ?? null;

  const since30 = new Date(Date.now() - 30 * 86400 * 1000).toISOString().slice(0, 10);
  const dailyMessages = db
    .prepare(`SELECT day, COUNT(*) as count FROM message_events WHERE user_id = ? AND day >= ? GROUP BY day ORDER BY day ASC`)
    .all(userId, since30) as { day: string; count: number }[];
  const dailyVoice = db
    .prepare(`SELECT day, SUM(duration_minutes) as minutes FROM voice_sessions WHERE user_id = ? AND day >= ? GROUP BY day ORDER BY day ASC`)
    .all(userId, since30) as { day: string; minutes: number }[];

  const historyMap = new Map<string, { day: string; messages: number; voiceMinutes: number }>();
  for (const m of dailyMessages) {
    historyMap.set(m.day, { day: m.day, messages: m.count, voiceMinutes: 0 });
  }
  for (const v of dailyVoice) {
    const cur = historyMap.get(v.day) || { day: v.day, messages: 0, voiceMinutes: 0 };
    cur.voiceMinutes = Math.round((v.minutes || 0) * 10) / 10;
    historyMap.set(v.day, cur);
  }

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    bot: row.is_bot === 1,
    status: row.status,
    joinedAt: row.joined_at,
    roles,
    messageCount: row.message_count,
    voiceMinutes: Math.round(row.voice_minutes * 10) / 10,
    lastSeenAt: row.last_seen_at,
    rank: allRank,
    history: Array.from(historyMap.values()).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

export function listMembers(options: { search?: string; sort?: string; includeOffline?: boolean; limit?: number }) {
  const db = getDb();
  const settings = getSiteSettings();
  const allowOffline = options.includeOffline ?? settings.showOfflineMembers;
  const limit = Math.min(Math.max(options.limit || 200, 1), 1000);

  let sql = `
    SELECT id, username, display_name, avatar_url, is_bot, status, joined_at, roles_json, message_count, voice_minutes, last_seen_at
    FROM members
    WHERE 1=1
  `;
  const params: (string | number)[] = [];

  if (!allowOffline) {
    sql += ` AND status != 'offline'`;
  }
  if (options.search?.trim()) {
    sql += ` AND (LOWER(username) LIKE ? OR LOWER(display_name) LIKE ?)`;
    const q = `%${options.search.trim().toLowerCase()}%`;
    params.push(q, q);
  }

  switch (options.sort) {
    case 'messages':
      sql += ` ORDER BY message_count DESC, display_name ASC`;
      break;
    case 'voice':
      sql += ` ORDER BY voice_minutes DESC, display_name ASC`;
      break;
    case 'joined':
      sql += ` ORDER BY joined_at ASC`;
      break;
    case 'name':
      sql += ` ORDER BY LOWER(display_name) ASC`;
      break;
    default:
      sql += ` ORDER BY CASE status WHEN 'online' THEN 0 WHEN 'idle' THEN 1 WHEN 'dnd' THEN 2 ELSE 3 END, message_count DESC, LOWER(display_name) ASC`;
  }

  sql += ` LIMIT ?`;
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as {
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_bot: number;
    status: string;
    joined_at: string | null;
    roles_json: string;
    message_count: number;
    voice_minutes: number;
    last_seen_at: string | null;
  }[];

  return rows.map((r) => {
    const allRoles = JSON.parse(r.roles_json || '[]') as { id: string; name: string; color: string | null }[];
    const roles =
      settings.publicRoleIds.length > 0 ? allRoles.filter((role) => settings.publicRoleIds.includes(role.id)) : allRoles;
    return {
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      bot: r.is_bot === 1,
      status: r.status as 'online' | 'idle' | 'dnd' | 'offline',
      joinedAt: r.joined_at,
      roles,
      messageCount: r.message_count,
      voiceMinutes: Math.round(r.voice_minutes * 10) / 10,
      lastSeenAt: r.last_seen_at,
    };
  });
}

export function getAnalytics(range: 'daily' | 'weekly' | 'monthly' = 'daily') {
  const db = getDb();
  const days = range === 'daily' ? 14 : range === 'weekly' ? 30 : 90;
  const cutoff = new Date(Date.now() - days * 86400 * 1000).toISOString().slice(0, 10);

  const snapshots = db
    .prepare(
      `SELECT day, total_members, online_members, message_count, voice_minutes FROM daily_snapshots WHERE day >= ? ORDER BY day ASC`
    )
    .all(cutoff) as {
    day: string;
    total_members: number;
    online_members: number;
    message_count: number;
    voice_minutes: number;
  }[];

  const topTextChannels = db
    .prepare(`
      SELECT c.id, c.name, c.parent_name, COUNT(m.id) as message_count
      FROM channels c
      LEFT JOIN message_events m ON m.channel_id = c.id AND m.day >= ?
      WHERE c.type IN ('text', 'announcement') AND c.is_public_chat = 1
      GROUP BY c.id
      ORDER BY message_count DESC, c.message_count DESC
      LIMIT 8
    `)
    .all(cutoff) as { id: string; name: string; parent_name: string | null; message_count: number }[];

  const topVoiceChannels = db
    .prepare(`
      SELECT c.id, c.name, c.parent_name, COALESCE(SUM(v.duration_minutes), 0) as voice_minutes, COUNT(v.id) as sessions
      FROM channels c
      LEFT JOIN voice_sessions v ON v.channel_id = c.id AND v.day >= ?
      WHERE c.type IN ('voice', 'stage') AND c.is_public_voice = 1
      GROUP BY c.id
      ORDER BY voice_minutes DESC, sessions DESC
      LIMIT 8
    `)
    .all(cutoff) as { id: string; name: string; parent_name: string | null; voice_minutes: number; sessions: number }[];

  const totals = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM message_events) as total_messages_tracked,
        (SELECT COALESCE(SUM(duration_minutes), 0) FROM voice_sessions) as total_voice_minutes_tracked,
        (SELECT COUNT(*) FROM members WHERE is_bot = 0) as known_members
    `)
    .get() as { total_messages_tracked: number; total_voice_minutes_tracked: number; known_members: number };

  return {
    trackingStartedAt: getTrackingStartedAt(),
    range,
    series: snapshots.map((s) => ({
      day: s.day,
      totalMembers: s.total_members,
      onlineMembers: s.online_members,
      messages: s.message_count,
      voiceMinutes: Math.round(s.voice_minutes * 10) / 10,
    })),
    topTextChannels: topTextChannels.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.parent_name,
      messages: c.message_count,
    })),
    topVoiceChannels: topVoiceChannels.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.parent_name,
      voiceMinutes: Math.round(c.voice_minutes * 10) / 10,
      sessions: c.sessions,
    })),
    totals: {
      messagesTracked: totals.total_messages_tracked,
      voiceMinutesTracked: Math.round(totals.total_voice_minutes_tracked * 10) / 10,
      knownMembers: totals.known_members,
    },
  };
}

export function listUpdates(category?: string): CommunityUpdate[] {
  const db = getDb();
  const rows = (
    category && category !== 'all'
      ? db
          .prepare('SELECT * FROM updates WHERE category = ? ORDER BY pinned DESC, published_at DESC')
          .all(category)
      : db.prepare('SELECT * FROM updates ORDER BY pinned DESC, published_at DESC').all()
  ) as {
    id: string;
    title: string;
    summary: string;
    content: string;
    category: UpdateCategory;
    author_name: string;
    pinned: number;
    published_at: string;
    updated_at: string;
  }[];

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    summary: r.summary,
    content: r.content,
    category: r.category,
    authorName: r.author_name,
    pinned: r.pinned === 1,
    publishedAt: r.published_at,
    updatedAt: r.updated_at,
  }));
}

export function createUpdate(data: {
  title: string;
  summary: string;
  content: string;
  category: UpdateCategory;
  authorName: string;
  pinned?: boolean;
}): CommunityUpdate {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  getDb()
    .prepare(
      'INSERT INTO updates (id, title, summary, content, category, author_name, pinned, published_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(id, data.title, data.summary, data.content, data.category, data.authorName, data.pinned ? 1 : 0, now, now);
  return {
    id,
    title: data.title,
    summary: data.summary,
    content: data.content,
    category: data.category,
    authorName: data.authorName,
    pinned: Boolean(data.pinned),
    publishedAt: now,
    updatedAt: now,
  };
}

export function editUpdate(
  id: string,
  data: Partial<{ title: string; summary: string; content: string; category: UpdateCategory; pinned: boolean }>
): CommunityUpdate | null {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM updates WHERE id = ?').get(id) as
    | {
        id: string;
        title: string;
        summary: string;
        content: string;
        category: UpdateCategory;
        author_name: string;
        pinned: number;
        published_at: string;
      }
    | undefined;
  if (!existing) return null;

  const now = new Date().toISOString();
  const next = {
    title: data.title ?? existing.title,
    summary: data.summary ?? existing.summary,
    content: data.content ?? existing.content,
    category: data.category ?? existing.category,
    pinned: typeof data.pinned === 'boolean' ? (data.pinned ? 1 : 0) : existing.pinned,
  };
  db.prepare(
    'UPDATE updates SET title = ?, summary = ?, content = ?, category = ?, pinned = ?, updated_at = ? WHERE id = ?'
  ).run(next.title, next.summary, next.content, next.category, next.pinned, now, id);

  return {
    id,
    title: next.title,
    summary: next.summary,
    content: next.content,
    category: next.category,
    authorName: existing.author_name,
    pinned: next.pinned === 1,
    publishedAt: existing.published_at,
    updatedAt: now,
  };
}

export function deleteUpdate(id: string): boolean {
  const res = getDb().prepare('DELETE FROM updates WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function checkDbHealth(): { ok: boolean; trackingStartedAt: string } {
  try {
    getDb().prepare('SELECT 1').get();
    return { ok: true, trackingStartedAt: getTrackingStartedAt() };
  } catch {
    return { ok: false, trackingStartedAt: '' };
  }
}
