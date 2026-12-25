import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  discordBotToken: (process.env.DISCORD_BOT_TOKEN || '').trim(),
  discordGuildId: (process.env.DISCORD_GUILD_ID || '').trim(),
  discordInviteUrl: (process.env.DISCORD_INVITE_URL || 'https://discord.gg/nxt').trim(),
  databasePath: path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/nxt.db'),
  adminPassphrase: (process.env.ADMIN_PASSPHRASE || '').trim(),
  sessionSecret: (process.env.SESSION_SECRET || 'dev-insecure-change-me').trim(),
  adminDiscordIds: (process.env.ADMIN_DISCORD_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  chatHistoryLimit: Math.min(Math.max(Number(process.env.CHAT_HISTORY_LIMIT || 50), 10), 200),
} as const;
