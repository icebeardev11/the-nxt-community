import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';
import { config } from './config.js';
import {
  checkDbHealth,
  createUpdate,
  deleteUpdate,
  editUpdate,
  getAnalytics,
  getDb,
  getLeaderboard,
  getMemberDetail,
  getSiteSettings,
  listMembers,
  listUpdates,
  setChannelVisibility,
  updateSiteSettings,
} from './db.js';
import { checkPassphrase, createAdminToken, requireAdmin } from './auth.js';
import { discordBridge } from './discord.js';

// Ensure DB schema is initialized before starting server
getDb();

const app = express();
const server = http.createServer(app);

const io = new SocketIOServer(server, {
  cors: {
    origin: config.corsOrigin,
    methods: ['GET', 'POST'],
  },
});

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(
  cors({
    origin: config.corsOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: { error: 'Too many login attempts. Please try again later.' },
});

// Wire Discord events -> Socket.IO clients
discordBridge.on('status', (health) => io.emit('status', health));
discordBridge.on('overview', (overview) => io.emit('overview', overview));
discordBridge.on('voice:update', (voice) => io.emit('voice:update', voice));
discordBridge.on('channel:update', (channels) => io.emit('channel:update', channels));
discordBridge.on('message:create', (msg) => io.emit('message:create', msg));
discordBridge.on('message:update', (msg) => io.emit('message:update', msg));
discordBridge.on('message:delete', (payload) => io.emit('message:delete', payload));
discordBridge.on('activity', (event) => io.emit('activity', event));
discordBridge.on('member:update', (payload) => io.emit('member:update', payload));

io.on('connection', (socket) => {
  socket.emit('status', discordBridge.getHealth());
  socket.emit('overview', discordBridge.getOverview());
  socket.emit('voice:update', discordBridge.getVoiceState());
});

// --- Public API Routes ---

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    bot: discordBridge.getHealth(),
    database: checkDbHealth(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/overview', async (_req, res) => {
  res.json({
    overview: discordBridge.getOverview(),
    settings: getSiteSettings(),
    activity: discordBridge.getRecentActivity(12),
    leaderboardPreview: getLeaderboard('all', 'combined', 5),
    updatesPreview: listUpdates().slice(0, 3),
    voicePreview: discordBridge.getVoiceState().filter((v) => v.participants.length > 0).slice(0, 4),
    team: await discordBridge.getTeamProfiles(),
  });
});

app.get('/api/team', async (_req, res) => {
  res.json({ team: await discordBridge.getTeamProfiles() });
});

app.get('/api/channels', (_req, res) => {
  const all = discordBridge.getChannels();
  res.json({
    textChannels: all.filter((c) => (c.type === 'text' || c.type === 'announcement') && c.isPublicChat),
    voiceChannels: all.filter((c) => (c.type === 'voice' || c.type === 'stage') && c.isPublicVoice),
  });
});

app.get('/api/chat/:channelId/messages', async (req, res) => {
  const channelId = String(req.params.channelId || '').replace(/[^0-9]/g, '');
  if (!channelId) {
    res.status(400).json({ error: 'Invalid channel ID.' });
    return;
  }
  const channels = discordBridge.getChannels();
  const target = channels.find((c) => c.id === channelId && c.isPublicChat);
  if (!target) {
    res.status(403).json({ error: 'This channel is not approved for public display.' });
    return;
  }
  const messages = await discordBridge.ensureChannelMessagesLoaded(channelId);
  res.json({ channel: target, messages });
});

app.get('/api/voice', (_req, res) => {
  res.json({
    channels: discordBridge.getVoiceState(),
    status: discordBridge.getHealth().status,
  });
});

app.get('/api/leaderboard', (req, res) => {
  const periodRaw = String(req.query.period || 'all');
  const period = periodRaw === 'weekly' || periodRaw === 'monthly' ? periodRaw : 'all';
  const sortRaw = String(req.query.sort || 'combined');
  const sort = sortRaw === 'messages' || sortRaw === 'voice' ? sortRaw : 'combined';
  res.json({
    period,
    sort,
    trackingStartedAt: checkDbHealth().trackingStartedAt,
    entries: getLeaderboard(period, sort, 100),
    chatEntries: getLeaderboard(period, 'messages', 50).filter((e) => e.messageCount > 0),
    voiceEntries: getLeaderboard(period, 'voice', 50).filter((e) => e.voiceMinutes > 0),
  });
});

app.get('/api/members', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'status';
  const members = listMembers({ search, sort, limit: 250 });
  res.json({
    members,
    totalCount: discordBridge.getOverview().guild?.memberCount ?? members.length,
    intents: discordBridge.getHealth().intents,
  });
});

app.get('/api/members/:id', (req, res) => {
  const id = String(req.params.id || '').replace(/[^0-9]/g, '');
  const member = getMemberDetail(id);
  if (!member) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }
  res.json({ member, trackingStartedAt: checkDbHealth().trackingStartedAt });
});

app.get('/api/updates', (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  res.json({ updates: listUpdates(category) });
});

app.get('/api/stats', (req, res) => {
  const rangeRaw = String(req.query.range || 'daily');
  const range = rangeRaw === 'weekly' || rangeRaw === 'monthly' ? rangeRaw : 'daily';
  res.json({
    overview: discordBridge.getOverview(),
    analytics: getAnalytics(range),
  });
});

app.get('/api/about', (_req, res) => {
  res.json({
    settings: getSiteSettings(),
    overview: discordBridge.getOverview(),
  });
});

// --- Admin Authentication & Protected Routes ---

const loginSchema = z.object({
  passphrase: z.string().min(1),
});

app.post('/api/admin/login', adminLoginLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Passphrase is required.' });
    return;
  }
  if (!config.adminPassphrase) {
    res.status(503).json({ error: 'ADMIN_PASSPHRASE is not configured on the server.' });
    return;
  }
  if (!checkPassphrase(parsed.data.passphrase)) {
    res.status(401).json({ error: 'Invalid admin passphrase.' });
    return;
  }
  const token = createAdminToken('Server Administrator');
  res.json({ token, role: 'admin' });
});

app.get('/api/admin/me', requireAdmin, (_req, res) => {
  res.json({ authenticated: true, role: 'admin' });
});

app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  res.json({
    health: {
      bot: discordBridge.getHealth(),
      database: checkDbHealth(),
      uptimeSeconds: Math.floor(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    },
    channels: discordBridge.getChannels(),
    roles: discordBridge.getGuildRoles(),
    settings: getSiteSettings(),
    updates: listUpdates(),
  });
});

const channelVisSchema = z.object({
  isPublicChat: z.boolean().optional(),
  isPublicVoice: z.boolean().optional(),
});

app.patch('/api/admin/channels/:channelId', requireAdmin, (req, res) => {
  const parsed = channelVisSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid visibility settings.' });
    return;
  }
  const channelId = String(req.params.channelId || '').replace(/[^0-9]/g, '');
  setChannelVisibility(channelId, parsed.data);
  discordBridge.refreshChannelBuffer(channelId);
  io.emit('channel:update', discordBridge.getChannels());
  io.emit('voice:update', discordBridge.getVoiceState());
  res.json({ channels: discordBridge.getChannels() });
});

const updateSchema = z.object({
  title: z.string().min(2).max(160),
  summary: z.string().min(2).max(320),
  content: z.string().min(2).max(8000),
  category: z.enum(['announcement', 'server', 'website', 'feature', 'improvement']),
  pinned: z.boolean().optional(),
});

app.post('/api/admin/updates', requireAdmin, (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload.', details: parsed.error.flatten() });
    return;
  }
  const created = createUpdate({ ...parsed.data, authorName: 'The NXT Team' });
  io.emit('updates:changed', listUpdates());
  res.status(201).json({ update: created });
});

app.patch('/api/admin/updates/:id', requireAdmin, (req, res) => {
  const parsed = updateSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload.' });
    return;
  }
  const updated = editUpdate(String(req.params.id), parsed.data);
  if (!updated) {
    res.status(404).json({ error: 'Update not found.' });
    return;
  }
  io.emit('updates:changed', listUpdates());
  res.json({ update: updated });
});

app.delete('/api/admin/updates/:id', requireAdmin, (req, res) => {
  const ok = deleteUpdate(String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Update not found.' });
    return;
  }
  io.emit('updates:changed', listUpdates());
  res.json({ ok: true });
});

const settingsSchema = z.object({
  communityName: z.string().min(1).max(80).optional(),
  communityTagline: z.string().min(1).max(160).optional(),
  communityDescription: z.string().min(1).max(2000).optional(),
  inviteUrl: z.string().url().optional(),
  rulesUrl: z.string().url().optional(),
  leaderboardVoiceWeight: z.number().min(0).max(100).optional(),
  leaderboardMessageWeight: z.number().min(0).max(100).optional(),
  showOfflineMembers: z.boolean().optional(),
  publicRoleIds: z.array(z.string()).optional(),
});

app.patch('/api/admin/settings', requireAdmin, (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  const next = updateSiteSettings(parsed.data);
  io.emit('settings:changed', next);
  res.json({ settings: next });
});

// Serve static production build when present
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) {
      res.status(404).json({ error: 'API route not found.' });
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

server.listen(config.port, () => {
  console.log(`[Server] The NXT backend listening on http://localhost:${config.port}`);
  discordBridge.start().catch((err) => {
    console.error('[Discord] Startup error:', err instanceof Error ? err.message : String(err));
  });
});
