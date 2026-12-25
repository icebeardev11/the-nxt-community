import {
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  Guild,
  GuildChannel,
  GuildMember,
  Message,
  Partials,
  PermissionFlagsBits,
  VoiceState,
  type PartialMessage,
} from 'discord.js';
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import { config } from './config.js';
import {
  closeOpenVoiceSessionsOnBoot,
  closeVoiceSession,
  deleteChannelRecord,
  getChannelVisibilityMap,
  getTodayCounts,
  getTrackingStartedAt,
  openVoiceSession,
  recordMemberSnapshot,
  recordMessageCounter,
  upsertChannel,
  upsertMember,
} from './db.js';
import type {
  ActivityEvent,
  BotHealth,
  ChannelInfo,
  ChatMessage,
  ConnectionStatus,
  GuildOverview,
  VoiceChannelState,
  VoiceParticipant,
} from './types.js';

const SENSITIVE_CHANNEL_KEYWORDS = [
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
  'bot-cmd',
  'console',
];

function isLikelyPublicChannel(channel: GuildChannel): boolean {
  const lower = channel.name.toLowerCase();
  if (SENSITIVE_CHANNEL_KEYWORDS.some((kw) => lower.includes(kw))) {
    return false;
  }
  const everyone = channel.guild.roles.everyone;
  const perms = channel.permissionsFor(everyone);
  return Boolean(perms?.has(PermissionFlagsBits.ViewChannel));
}

function mapChannelType(type: ChannelType): ChannelInfo['type'] {
  switch (type) {
    case ChannelType.GuildText:
      return 'text';
    case ChannelType.GuildAnnouncement:
      return 'announcement';
    case ChannelType.GuildVoice:
      return 'voice';
    case ChannelType.GuildStageVoice:
      return 'stage';
    case ChannelType.GuildCategory:
      return 'category';
    default:
      return 'other';
  }
}

export class DiscordBridge extends EventEmitter {
  private client: Client | null = null;
  private guild: Guild | null = null;
  private status: ConnectionStatus = 'unconfigured';
  private lastError: string | null = null;
  private connectedAt: string | null = null;
  private lastEventAt: string | null = null;
  private startTime = Date.now();
  private activeIntents = {
    guildMembers: false,
    guildPresences: false,
    messageContent: false,
  };

  // Real-time bounded in-memory caches (no persistent message content in DB)
  private chatBuffers = new Map<string, ChatMessage[]>();
  private voiceJoinTimes = new Map<string, string>();
  private recentActivity: ActivityEvent[] = [];
  private seenEvents = new Set<string>();
  private snapshotTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;

  async start() {
    closeOpenVoiceSessionsOnBoot();

    if (!config.discordBotToken) {
      this.status = 'unconfigured';
      this.lastError = 'DISCORD_BOT_TOKEN is not configured in .env.';
      this.emitStatus();
      return;
    }

    await this.connect(true);
  }

  private async connect(withPrivileged: boolean) {
    this.cleanupClient();
    this.status = 'connecting';
    this.emitStatus();

    const intents = [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessages,
    ];
    if (withPrivileged) {
      intents.push(
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildPresences,
        GatewayIntentBits.MessageContent
      );
    }

    this.activeIntents = {
      guildMembers: withPrivileged,
      guildPresences: withPrivileged,
      messageContent: withPrivileged,
    };

    const client = new Client({
      intents,
      partials: [Partials.Message, Partials.Channel, Partials.GuildMember],
    });
    this.client = client;

    client.once(Events.ClientReady, async (readyClient) => {
      try {
        this.reconnectAttempt = 0;
        const guild = config.discordGuildId
          ? readyClient.guilds.cache.get(config.discordGuildId) ||
            (await readyClient.guilds.fetch(config.discordGuildId).catch(() => null))
          : readyClient.guilds.cache.first() || null;

        if (!guild) {
          this.status = 'error';
          this.lastError = config.discordGuildId
            ? `Bot is not in guild ${config.discordGuildId}.`
            : 'Bot is not a member of any Discord server yet.';
          this.emitStatus();
          return;
        }

        this.guild = guild;
        this.status = 'connected';
        this.connectedAt = new Date().toISOString();
        this.lastError = null;
        this.touchEvent();

        console.log(`[Discord] Connected as ${readyClient.user.tag} to guild "${guild.name}" (${guild.id})`);

        await this.syncGuildState(guild);
        this.emitStatus();
        this.emit('overview', this.getOverview());
        this.emit('voice:update', this.getVoiceState());

        if (this.snapshotTimer) clearInterval(this.snapshotTimer);
        this.snapshotTimer = setInterval(() => {
          if (this.guild) {
            recordMemberSnapshot(this.guild.memberCount, this.getOnlineCount());
            this.emit('overview', this.getOverview());
          }
        }, 60_000);
      } catch (err) {
        this.status = 'error';
        this.lastError = err instanceof Error ? err.message : 'Failed to initialize Discord guild state.';
        this.emitStatus();
      }
    });

    client.on(Events.ShardDisconnect, () => {
      if (this.status === 'connected') {
        this.status = 'disconnected';
        this.emitStatus();
      }
    });

    client.on(Events.ShardReconnecting, () => {
      this.status = 'connecting';
      this.emitStatus();
    });

    client.on(Events.ShardResume, () => {
      this.status = 'connected';
      this.lastError = null;
      this.emitStatus();
    });

    client.on(Events.Error, (err) => {
      this.lastError = err.message;
      console.error('[Discord] Client error:', err.message);
    });

    client.on(Events.GuildMemberAdd, (member) => {
      if (!this.guild || member.guild.id !== this.guild.id) return;
      this.touchEvent();
      this.syncMember(member);
      recordMemberSnapshot(this.guild.memberCount, this.getOnlineCount());
      this.pushActivity({
        type: 'member_join',
        actorName: member.displayName,
        actorId: member.id,
        actorAvatar: member.displayAvatarURL({ size: 64 }),
        targetName: this.guild.name,
        detail: 'joined the server',
      });
      this.emit('member:update', { type: 'add', memberId: member.id });
      this.emit('overview', this.getOverview());
    });

    client.on(Events.GuildMemberRemove, (member) => {
      if (!this.guild || member.guild.id !== this.guild.id) return;
      this.touchEvent();
      recordMemberSnapshot(this.guild.memberCount, this.getOnlineCount());
      this.pushActivity({
        type: 'member_leave',
        actorName: member.displayName || member.user.username,
        actorId: member.id,
        actorAvatar: member.user.displayAvatarURL({ size: 64 }),
        targetName: this.guild.name,
        detail: 'left the server',
      });
      this.emit('member:update', { type: 'remove', memberId: member.id });
      this.emit('overview', this.getOverview());
    });

    client.on(Events.GuildMemberUpdate, (_oldMember, newMember) => {
      if (!this.guild || newMember.guild.id !== this.guild.id) return;
      this.touchEvent();
      this.syncMember(newMember);
      this.emit('member:update', { type: 'update', memberId: newMember.id });
    });

    client.on(Events.PresenceUpdate, (_oldP, newP) => {
      if (!this.guild || newP.guild?.id !== this.guild.id || !newP.member) return;
      this.touchEvent();
      this.syncMember(newP.member);
      this.emit('overview', this.getOverview());
    });

    client.on(Events.ChannelCreate, (channel) => {
      if (!this.guild || !('guild' in channel) || channel.guild.id !== this.guild.id) return;
      this.touchEvent();
      this.syncChannel(channel as GuildChannel);
      this.emit('channel:update', this.getChannels());
      this.emit('voice:update', this.getVoiceState());
    });

    client.on(Events.ChannelUpdate, (_oldCh, newCh) => {
      if (!this.guild || !('guild' in newCh) || newCh.guild.id !== this.guild.id) return;
      this.touchEvent();
      this.syncChannel(newCh as GuildChannel);
      this.emit('channel:update', this.getChannels());
      this.emit('voice:update', this.getVoiceState());
    });

    client.on(Events.ChannelDelete, (channel) => {
      if (!this.guild || !('guild' in channel) || channel.guild.id !== this.guild.id) return;
      this.touchEvent();
      deleteChannelRecord(channel.id);
      this.chatBuffers.delete(channel.id);
      this.emit('channel:update', this.getChannels());
      this.emit('voice:update', this.getVoiceState());
    });

    client.on(Events.VoiceStateUpdate, (oldState, newState) => {
      if (!this.guild || newState.guild.id !== this.guild.id) return;
      this.handleVoiceStateUpdate(oldState, newState);
    });

    client.on(Events.MessageCreate, (message) => {
      if (!this.guild || message.guildId !== this.guild.id) return;
      this.handleMessageCreate(message);
    });

    client.on(Events.MessageUpdate, (_oldMsg, newMsg) => {
      if (!this.guild || newMsg.guildId !== this.guild.id) return;
      this.handleMessageUpdate(newMsg);
    });

    client.on(Events.MessageDelete, (message) => {
      if (!this.guild || message.guildId !== this.guild.id) return;
      this.handleMessageDelete(message);
    });

    try {
      await client.login(config.discordBotToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (withPrivileged && msg.toLowerCase().includes('disallowed intents')) {
        console.warn(
          '[Discord] One or more privileged intents are disabled in the Developer Portal. Retrying with base intents...'
        );
        await this.connect(false);
        this.lastError =
          'Connected with base intents only. Enable Server Members, Presence, and Message Content intents in the Discord Developer Portal for full live chat and presence data.';
        this.emitStatus();
        return;
      }

      this.status = 'error';
      this.lastError = msg.replace(config.discordBotToken, '[REDACTED]');
      console.error('[Discord] Login failed:', this.lastError);
      this.emitStatus();

      // Bounded backoff retry on transient network failures
      if (!msg.toLowerCase().includes('invalid token') && this.reconnectAttempt < 5) {
        this.reconnectAttempt += 1;
        const delay = Math.min(30_000, 3_000 * this.reconnectAttempt);
        setTimeout(() => {
          this.connect(withPrivileged).catch(() => {});
        }, delay);
      }
    }
  }

  private cleanupClient() {
    if (this.snapshotTimer) {
      clearInterval(this.snapshotTimer);
      this.snapshotTimer = null;
    }
    if (this.client) {
      this.client.removeAllListeners();
      this.client.destroy().catch(() => {});
      this.client = null;
    }
  }

  private touchEvent() {
    this.lastEventAt = new Date().toISOString();
  }

  private isDuplicate(key: string): boolean {
    if (this.seenEvents.has(key)) return true;
    this.seenEvents.add(key);
    if (this.seenEvents.size > 1000) {
      const first = this.seenEvents.values().next().value;
      if (first) this.seenEvents.delete(first);
    }
    return false;
  }

  private async syncGuildState(guild: Guild) {
    // Sync channels
    const fetchedChannels = await guild.channels.fetch().catch(() => guild.channels.cache);
    for (const ch of fetchedChannels.values()) {
      if (ch) this.syncChannel(ch as GuildChannel);
    }

    // Sync members if privileged intent is active
    if (this.activeIntents.guildMembers) {
      const members = await guild.members.fetch({ withPresences: this.activeIntents.guildPresences }).catch(() => null);
      if (members) {
        for (const member of members.values()) {
          this.syncMember(member);
        }
      }
    } else {
      for (const member of guild.members.cache.values()) {
        this.syncMember(member);
      }
    }

    // Sync currently active voice states
    for (const vs of guild.voiceStates.cache.values()) {
      if (vs.channelId && vs.member) {
        this.syncMember(vs.member);
        const now = new Date().toISOString();
        this.voiceJoinTimes.set(vs.id, now);
        openVoiceSession(vs.id, vs.channelId, now);
      }
    }

    // Record initial snapshot
    recordMemberSnapshot(guild.memberCount, this.getOnlineCount());

    // Preload recent messages for public-approved text channels
    const vis = getChannelVisibilityMap();
    for (const [channelId, cfg] of vis.entries()) {
      if (!cfg.isPublicChat) continue;
      const ch = guild.channels.cache.get(channelId);
      if (!ch || !ch.isTextBased()) continue;
      try {
        const msgs = await ch.messages.fetch({ limit: Math.min(config.chatHistoryLimit, 35) });
        const serialized = Array.from(msgs.values())
          .reverse()
          .map((m) => this.serializeMessage(m));
        this.chatBuffers.set(channelId, serialized);
      } catch {
        // Channel might not allow ReadMessageHistory; skip cleanly
      }
    }
  }

  private syncChannel(channel: GuildChannel) {
    const type = mapChannelType(channel.type);
    const parentName = channel.parent?.name || null;
    const topic = 'topic' in channel && typeof channel.topic === 'string' ? channel.topic : null;
    const userLimit = 'userLimit' in channel && typeof channel.userLimit === 'number' ? channel.userLimit : null;
    const bitrate = 'bitrate' in channel && typeof channel.bitrate === 'number' ? channel.bitrate : null;

    upsertChannel({
      id: channel.id,
      name: channel.name,
      type,
      parentId: channel.parentId,
      parentName,
      position: channel.rawPosition ?? 0,
      topic,
      userLimit,
      bitrate,
      defaultPublicChat: (type === 'text' || type === 'announcement') && isLikelyPublicChannel(channel),
    });
  }

  private syncMember(member: GuildMember) {
    const status = member.presence?.status || 'offline';
    const mappedStatus = status === 'invisible' ? 'offline' : status;
    const roles = member.roles.cache
      .filter((r) => r.id !== member.guild.id)
      .sort((a, b) => b.position - a.position)
      .map((r) => ({
        id: r.id,
        name: r.name,
        color: r.hexColor && r.hexColor !== '#000000' ? r.hexColor : null,
      }));

    upsertMember({
      id: member.id,
      username: member.user.username,
      displayName: member.displayName,
      avatarUrl: member.displayAvatarURL({ size: 128 }),
      isBot: member.user.bot,
      status: mappedStatus,
      joinedAt: member.joinedAt?.toISOString() || null,
      roles,
    });
  }

  private handleVoiceStateUpdate(oldState: VoiceState, newState: VoiceState) {
    this.touchEvent();
    const member = newState.member || oldState.member;
    if (!member) return;
    this.syncMember(member);

    const oldCh = oldState.channelId;
    const newCh = newState.channelId;
    const oldName = oldState.channel?.name || null;
    const newName = newState.channel?.name || null;
    const avatar = member.displayAvatarURL({ size: 64 });

    if (!oldCh && newCh) {
      const now = new Date().toISOString();
      this.voiceJoinTimes.set(member.id, now);
      openVoiceSession(member.id, newCh, now);
      this.pushActivity({
        type: 'voice_join',
        actorName: member.displayName,
        actorId: member.id,
        actorAvatar: avatar,
        targetName: newName,
        detail: `joined #${newName || 'voice'}`,
      });
    } else if (oldCh && !newCh) {
      this.voiceJoinTimes.delete(member.id);
      closeVoiceSession(member.id);
      this.pushActivity({
        type: 'voice_leave',
        actorName: member.displayName,
        actorId: member.id,
        actorAvatar: avatar,
        targetName: oldName,
        detail: `left #${oldName || 'voice'}`,
      });
    } else if (oldCh && newCh && oldCh !== newCh) {
      const now = new Date().toISOString();
      closeVoiceSession(member.id);
      this.voiceJoinTimes.set(member.id, now);
      openVoiceSession(member.id, newCh, now);
      this.pushActivity({
        type: 'voice_switch',
        actorName: member.displayName,
        actorId: member.id,
        actorAvatar: avatar,
        targetName: newName,
        detail: `switched from #${oldName || 'voice'} to #${newName || 'voice'}`,
      });
    } else if (!oldState.streaming && newState.streaming) {
      this.pushActivity({
        type: 'stream_start',
        actorName: member.displayName,
        actorId: member.id,
        actorAvatar: avatar,
        targetName: newName,
        detail: `started streaming in #${newName || 'voice'}`,
      });
    }

    this.emit('voice:update', this.getVoiceState());
    this.emit('overview', this.getOverview());
  }

  private serializeMessage(msg: Message): ChatMessage {
    const member = msg.member;
    const displayName = member?.displayName || msg.author.globalName || msg.author.username;
    const roleColor = member?.displayHexColor && member.displayHexColor !== '#000000' ? member.displayHexColor : null;

    let replyTo: ChatMessage['replyTo'] = null;
    if (msg.reference?.messageId) {
      const buf = this.chatBuffers.get(msg.channelId) || [];
      const ref = buf.find((m) => m.id === msg.reference?.messageId);
      replyTo = {
        messageId: msg.reference.messageId,
        authorName: ref?.author.displayName || 'Earlier message',
        contentPreview: ref?.content ? ref.content.slice(0, 80) : 'Original message',
      };
    }

    return {
      id: msg.id,
      channelId: msg.channelId,
      author: {
        id: msg.author.id,
        username: msg.author.username,
        displayName,
        avatarUrl: msg.author.displayAvatarURL({ size: 64 }),
        bot: msg.author.bot,
        roleColor,
      },
      content: msg.cleanContent || msg.content || '',
      createdAt: msg.createdAt.toISOString(),
      editedAt: msg.editedAt ? msg.editedAt.toISOString() : null,
      replyTo,
      attachments: Array.from(msg.attachments.values()).map((a) => ({
        id: a.id,
        name: a.name || 'attachment',
        url: a.url,
        contentType: a.contentType,
        size: a.size,
        isImage: Boolean(a.contentType?.startsWith('image/')),
      })),
      embeds: msg.embeds.slice(0, 4).map((e) => ({
        title: e.title || null,
        description: e.description || null,
        url: e.url || null,
        color: e.hexColor || null,
        authorName: e.author?.name || null,
        thumbnailUrl: e.thumbnail?.url || null,
        imageUrl: e.image?.url || null,
        footerText: e.footer?.text || null,
        fields: e.fields.slice(0, 6).map((f) => ({ name: f.name, value: f.value, inline: f.inline })),
      })),
    };
  }

  private handleMessageCreate(msg: Message) {
    if (this.isDuplicate(`msg:${msg.id}`)) return;
    this.touchEvent();

    if (msg.member) this.syncMember(msg.member);
    if (!msg.author.bot) {
      recordMessageCounter(msg.author.id, msg.channelId);
    }

    const vis = getChannelVisibilityMap().get(msg.channelId);
    if (!vis?.isPublicChat) {
      this.emit('overview', this.getOverview());
      return;
    }

    const serialized = this.serializeMessage(msg);
    const buf = this.chatBuffers.get(msg.channelId) || [];
    buf.push(serialized);
    if (buf.length > config.chatHistoryLimit) {
      buf.splice(0, buf.length - config.chatHistoryLimit);
    }
    this.chatBuffers.set(msg.channelId, buf);

    if (!msg.author.bot) {
      const ch = this.guild?.channels.cache.get(msg.channelId);
      this.pushActivity({
        type: 'message',
        actorName: serialized.author.displayName,
        actorId: serialized.author.id,
        actorAvatar: serialized.author.avatarUrl,
        targetName: ch?.name || null,
        detail: `sent a message in #${ch?.name || 'channel'}`,
      });
    }

    this.emit('message:create', serialized);
    this.emit('overview', this.getOverview());
  }

  private handleMessageUpdate(msg: Message | PartialMessage) {
    const vis = getChannelVisibilityMap().get(msg.channelId);
    if (!vis?.isPublicChat) return;
    const buf = this.chatBuffers.get(msg.channelId);
    if (!buf) return;
    const idx = buf.findIndex((m) => m.id === msg.id);
    if (idx === -1) return;

    const updated: ChatMessage = {
      ...buf[idx],
      content: msg.cleanContent ?? msg.content ?? buf[idx].content,
      editedAt: new Date().toISOString(),
    };
    buf[idx] = updated;
    this.emit('message:update', updated);
  }

  private handleMessageDelete(msg: Message | PartialMessage) {
    const vis = getChannelVisibilityMap().get(msg.channelId);
    if (!vis?.isPublicChat) return;
    const buf = this.chatBuffers.get(msg.channelId);
    if (!buf) return;
    const idx = buf.findIndex((m) => m.id === msg.id);
    if (idx !== -1) {
      buf[idx] = { ...buf[idx], content: '', attachments: [], embeds: [], deleted: true };
    }
    this.emit('message:delete', { id: msg.id, channelId: msg.channelId });
  }

  private pushActivity(input: Omit<ActivityEvent, 'id' | 'timestamp'>) {
    const event: ActivityEvent = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      ...input,
    };
    this.recentActivity.unshift(event);
    if (this.recentActivity.length > 40) {
      this.recentActivity.length = 40;
    }
    this.emit('activity', event);
  }

  private emitStatus() {
    this.emit('status', this.getHealth());
  }

  getOnlineCount(): number {
    if (!this.guild) return 0;
    if (this.guild.approximatePresenceCount && !this.activeIntents.guildPresences) {
      return this.guild.approximatePresenceCount;
    }
    let count = 0;
    for (const m of this.guild.members.cache.values()) {
      const s = m.presence?.status;
      if (s && s !== 'offline' && s !== 'invisible') count += 1;
    }
    return count;
  }

  getHealth(): BotHealth {
    return {
      status: this.status,
      guildId: this.guild?.id || null,
      guildName: this.guild?.name || null,
      pingMs: this.client?.ws.ping && this.client.ws.ping >= 0 ? Math.round(this.client.ws.ping) : null,
      uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000),
      lastError: this.lastError,
      intents: this.activeIntents,
      connectedAt: this.connectedAt,
      lastEventAt: this.lastEventAt,
    };
  }

  getOverview(): GuildOverview {
    const voiceChannels = this.getVoiceState();
    const activeVoiceChannels = voiceChannels.filter((v) => v.participants.length > 0).length;
    const totalVoiceParticipants = voiceChannels.reduce((acc, v) => acc + v.participants.length, 0);
    const publicTextChannels = this.getChannels().filter(
      (c) => (c.type === 'text' || c.type === 'announcement') && c.isPublicChat
    ).length;
    const today = getTodayCounts();

    return {
      configured: Boolean(config.discordBotToken),
      status: this.status,
      trackingStartedAt: getTrackingStartedAt(),
      guild: this.guild
        ? {
            id: this.guild.id,
            name: this.guild.name,
            description: this.guild.description,
            iconUrl: this.guild.iconURL({ size: 256 }),
            bannerUrl: this.guild.bannerURL({ size: 1024 }),
            inviteUrl: config.discordInviteUrl,
            memberCount: this.guild.memberCount,
            onlineCount: this.getOnlineCount(),
            boostLevel: this.guild.premiumTier,
            boostCount: this.guild.premiumSubscriptionCount || 0,
            createdAt: this.guild.createdAt.toISOString(),
          }
        : null,
      counts: {
        activeVoiceChannels,
        totalVoiceChannels: voiceChannels.length,
        totalVoiceParticipants,
        publicTextChannels,
        messagesToday: today.messagesToday,
        voiceMinutesToday: today.voiceMinutesToday,
      },
    };
  }

  getChannels(): ChannelInfo[] {
    if (!this.guild) return [];
    const vis = getChannelVisibilityMap();
    const list: ChannelInfo[] = [];

    for (const ch of this.guild.channels.cache.values()) {
      const type = mapChannelType(ch.type);
      if (type === 'other' || type === 'category') continue;
      const v = vis.get(ch.id);
      list.push({
        id: ch.id,
        name: ch.name,
        type,
        parentId: ch.parentId,
        parentName: ch.parent?.name || null,
        position: 'rawPosition' in ch && typeof ch.rawPosition === 'number' ? ch.rawPosition : 0,
        topic: 'topic' in ch && typeof ch.topic === 'string' ? ch.topic : null,
        isPublicChat: v?.isPublicChat ?? false,
        isPublicVoice: v?.isPublicVoice ?? true,
        userLimit: 'userLimit' in ch && typeof ch.userLimit === 'number' ? ch.userLimit : null,
        bitrate: 'bitrate' in ch && typeof ch.bitrate === 'number' ? ch.bitrate : null,
        messageCount: v?.messageCount ?? 0,
      });
    }

    return list.sort((a, b) => a.position - b.position);
  }

  getPublicChatMessages(channelId: string): ChatMessage[] {
    const vis = getChannelVisibilityMap().get(channelId);
    if (!vis?.isPublicChat) return [];
    return this.chatBuffers.get(channelId) || [];
  }

  async ensureChannelMessagesLoaded(channelId: string): Promise<ChatMessage[]> {
    const vis = getChannelVisibilityMap().get(channelId);
    if (!vis?.isPublicChat) return [];
    const existing = this.chatBuffers.get(channelId);
    if (existing && existing.length > 0) return existing;
    if (!this.guild) return [];
    const ch = this.guild.channels.cache.get(channelId);
    if (!ch || !ch.isTextBased()) return [];
    try {
      const msgs = await ch.messages.fetch({ limit: Math.min(config.chatHistoryLimit, 35) });
      const serialized = Array.from(msgs.values())
        .reverse()
        .map((m) => this.serializeMessage(m));
      this.chatBuffers.set(channelId, serialized);
      return serialized;
    } catch {
      return [];
    }
  }

  getVoiceState(): VoiceChannelState[] {
    if (!this.guild) return [];
    const vis = getChannelVisibilityMap();
    const result: VoiceChannelState[] = [];

    for (const ch of this.guild.channels.cache.values()) {
      const type = mapChannelType(ch.type);
      if (type !== 'voice' && type !== 'stage') continue;
      const v = vis.get(ch.id);
      if (v && !v.isPublicVoice) continue;

      const participants: VoiceParticipant[] = [];
      if (ch.type === ChannelType.GuildVoice || ch.type === ChannelType.GuildStageVoice) {
        for (const member of ch.members.values()) {
          const vs = member.voice;
          const presence = member.presence?.status || 'online';
          participants.push({
            userId: member.id,
            username: member.user.username,
            displayName: member.displayName,
            avatarUrl: member.displayAvatarURL({ size: 128 }),
            status: presence === 'invisible' ? 'offline' : presence,
            selfMute: Boolean(vs.selfMute),
            selfDeaf: Boolean(vs.selfDeaf),
            serverMute: Boolean(vs.serverMute),
            serverDeaf: Boolean(vs.serverDeaf),
            streaming: Boolean(vs.streaming),
            selfVideo: Boolean(vs.selfVideo),
            suppress: Boolean(vs.suppress),
            joinedAt: this.voiceJoinTimes.get(member.id) || new Date().toISOString(),
          });
        }
      }

      result.push({
        id: ch.id,
        name: ch.name,
        type,
        parentId: ch.parentId,
        parentName: ch.parent?.name || null,
        position: 'rawPosition' in ch && typeof ch.rawPosition === 'number' ? ch.rawPosition : 0,
        userLimit: 'userLimit' in ch && typeof ch.userLimit === 'number' ? ch.userLimit : null,
        bitrate: 'bitrate' in ch && typeof ch.bitrate === 'number' ? ch.bitrate : null,
        participants,
      });
    }

    return result.sort((a, b) => b.participants.length - a.participants.length || a.position - b.position);
  }

  getRecentActivity(limit = 20): ActivityEvent[] {
    return this.recentActivity.slice(0, limit);
  }

  getGuildRoles(): { id: string; name: string; color: string | null }[] {
    if (!this.guild) return [];
    return this.guild.roles.cache
      .filter((r) => r.id !== this.guild!.id)
      .sort((a, b) => b.position - a.position)
      .map((r) => ({
        id: r.id,
        name: r.name,
        color: r.hexColor && r.hexColor !== '#000000' ? r.hexColor : null,
      }));
  }

  async getTeamProfiles(): Promise<
    {
      id: string;
      fallbackName: string;
      role: string;
      displayName: string;
      username: string | null;
      avatarUrl: string | null;
      bannerUrl: string | null;
      status: 'online' | 'idle' | 'dnd' | 'offline';
      roles: { id: string; name: string; color: string | null }[];
      profileUrl: string;
    }[]
  > {
    const OWNERS = [
      { id: '378947220277297152', fallbackName: 'West', role: 'Owner' },
      { id: '1248080576229937294', fallbackName: 'Noah', role: 'Owner' },
      { id: '1360228164311322764', fallbackName: 'Nishank', role: 'Owner' },
    ];

    const results = await Promise.all(
      OWNERS.map(async (entry) => {
        const profileUrl = `https://discord.com/users/${entry.id}`;
        try {
          const member =
            this.guild?.members.cache.get(entry.id) ||
            (await this.guild?.members.fetch(entry.id).catch(() => null)) ||
            null;
          const user =
            member?.user ||
            this.client?.users.cache.get(entry.id) ||
            (await this.client?.users.fetch(entry.id).catch(() => null)) ||
            null;

          if (!user) {
            return {
              ...entry,
              displayName: entry.fallbackName,
              username: null,
              avatarUrl: null,
              bannerUrl: null,
              status: 'offline' as const,
              roles: [],
              profileUrl,
            };
          }

          const rawStatus = member?.presence?.status || 'offline';
          const status = (rawStatus === 'invisible' ? 'offline' : rawStatus) as
            | 'online'
            | 'idle'
            | 'dnd'
            | 'offline';

          const roles = member
            ? member.roles.cache
                .filter((r) => r.id !== member.guild.id)
                .sort((a, b) => b.position - a.position)
                .map((r) => ({
                  id: r.id,
                  name: r.name,
                  color: r.hexColor && r.hexColor !== '#000000' ? r.hexColor : null,
                }))
            : [];

          // Fetch user banner if not cached yet
          let bannerUrl: string | null = user.bannerURL({ size: 512 }) || null;
          if (!bannerUrl && this.client) {
            const full = await this.client.users.fetch(entry.id, { force: true }).catch(() => null);
            bannerUrl = full?.bannerURL({ size: 512 }) || null;
          }

          return {
            ...entry,
            displayName: member?.displayName || user.globalName || user.username || entry.fallbackName,
            username: user.username,
            avatarUrl: member?.displayAvatarURL({ size: 256 }) || user.displayAvatarURL({ size: 256 }),
            bannerUrl,
            status,
            roles,
            profileUrl,
          };
        } catch {
          return {
            ...entry,
            displayName: entry.fallbackName,
            username: null,
            avatarUrl: null,
            bannerUrl: null,
            status: 'offline' as const,
            roles: [],
            profileUrl,
          };
        }
      })
    );

    return results;
  }

  refreshChannelBuffer(channelId: string) {
    const vis = getChannelVisibilityMap().get(channelId);
    if (!vis?.isPublicChat) {
      this.chatBuffers.delete(channelId);
    } else {
      this.ensureChannelMessagesLoaded(channelId).catch(() => {});
    }
  }
}

export const discordBridge = new DiscordBridge();
