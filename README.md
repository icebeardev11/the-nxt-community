# The NXT — Discord Community Website

A full-stack, real-time community platform built for **The NXT** Discord server (`https://discord.gg/nxt`).

Features a calm, minimal frosted-glass interface over a snowy winter night backdrop with subtle ambient snowfall, smooth route & scroll transitions, route-level code splitting, and live Discord Gateway integration.

## Highlights

- **Server Profile Hero (`/`):** Banner + overlapping rounded-square server icon, real-time online/total members, boosts & channel count, `#1 Active` highlight card, copyable `discord.gg/nxt` invite, **Meet the Owners** section (live Discord profiles for **West**, **Noah**, and **Nishank**), active voice spotlight, top members, live activity feed, and latest updates.
- **Focused `#chat` Viewer (`/chat`):** Read-only real-time viewer locked directly to `#chat` with grouped consecutive messages, reply previews, attachments, embeds, edit/delete handling, smooth entrance animations, and a jump-to-latest pill.
- **Live Voice Dashboard (`/voice`):** Real-time voice and stage channels grouped by category with participant avatars, elapsed duration, self/server mute & deafen, video, and streaming indicators.
- **Leaderboard (`/leaderboard`):** Weekly, monthly, and all-time rankings backed by SQLite tracking with a clear tracking-start timestamp.
- **Member Directory & Profiles (`/members`, `/members/:id`):** Searchable, sortable member directory with live presence, approved public roles, and 30-day history charts.
- **Server Statistics (`/stats`):** Recharts visualizations backed by real daily snapshots (lazy-loaded on demand).
- **Community Updates (`/updates`):** Admin-managed changelog and announcements with category filters.
- **About (`/about`):** Community overview, live server facts, platform features, Owners strip, rules link, and Discord invite.
- **Protected Admin Panel (`/admin`):** Server-side authenticated management for channel visibility, updates publishing, site settings, public role filtering, and bot/DB health monitoring.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Recharts, Lucide Icons, Socket.IO Client
- **Backend:** Node.js, Express, Socket.IO, `discord.js` v14, Helmet, Express Rate Limit, Zod
- **Database:** Built-in SQLite (`node:sqlite`, WAL mode)

## Local Setup

1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/icebeardev11/the-nxt-community.git
   cd the-nxt-community
   npm install
   ```

2. Create `.env` from `.env.example` and configure your values:
   - `DISCORD_BOT_TOKEN` — Your Discord bot token (kept strictly server-side; never committed)
   - `DISCORD_GUILD_ID` — Optional (defaults to the first guild the bot joins)
   - `DISCORD_INVITE_URL` — Public invite URL (e.g. `https://discord.gg/nxt`)
   - `ADMIN_PASSPHRASE` — Strong passphrase for `/admin`
   - `SESSION_SECRET` — Long random string for HMAC-signed admin session tokens

3. Enable privileged Gateway intents in the **Discord Developer Portal** (Bot settings) for full live functionality:
   - **Server Members Intent**
   - **Presence Intent**
   - **Message Content Intent**

   > If any privileged intent is disabled, the backend automatically falls back to base intents and reports the exact status inside `/admin`.

4. Run in development or production:
   ```bash
   # Development
   npm run dev

   # Production build & start
   npm run build
   npm start
   ```

## Hosting Architecture Note (Vercel)

- **Vercel** hosts the **React/Vite frontend** (`dist/`) via global CDN with SPA routing configured in `vercel.json`.
- Because Vercel Serverless Functions cannot maintain a persistent **Discord Gateway WebSocket (`discord.js`)**, **Socket.IO server**, or local **SQLite file**, deploy the `server/` backend on an always-on Node.js host (such as Railway, Render, Fly.io, or a VPS), and set `VITE_API_URL` in your Vercel project environment variables to point the frontend at that backend URL.

## Privacy & Security

- `.env`, databases (`data/`), and build artifacts are excluded via `.gitignore`.
- The Discord bot token is never exposed to browser JavaScript or logged.
- Private/staff/moderation channels are excluded by default; only approved public channels are served.
- Full message content is held only in a bounded in-memory ring buffer and is not persisted in SQLite.
- Voice presence displays status metadata only; audio is never captured or recorded.
- Admin API routes enforce server-side HMAC-signed bearer token verification.
