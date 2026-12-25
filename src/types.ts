export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected' | 'error' | 'unconfigured';

export interface BotHealth {
  status: ConnectionStatus;
  guildId: string | null;
  guildName: string | null;
  pingMs: number | null;
  uptimeSeconds: number;
  lastError: string | null;
  intents: {
    guildMembers: boolean;
    guildPresences: boolean;
    messageContent: boolean;
  };
  connectedAt: string | null;
  lastEventAt: string | null;
}

export interface GuildOverview {
  configured: boolean;
  status: ConnectionStatus;
  trackingStartedAt: string;
  guild: {
    id: string;
    name: string;
    description: string | null;
    iconUrl: string | null;
    bannerUrl: string | null;
    inviteUrl: string;
    memberCount: number;
    onlineCount: number;
    boostLevel: number;
    boostCount: number;
    createdAt: string | null;
  } | null;
  counts: {
    activeVoiceChannels: number;
    totalVoiceChannels: number;
    totalVoiceParticipants: number;
    publicTextChannels: number;
    messagesToday: number;
    voiceMinutesToday: number;
  };
}

export interface ChannelInfo {
  id: string;
  name: string;
  type: 'text' | 'announcement' | 'voice' | 'stage' | 'category' | 'other';
  parentId: string | null;
  parentName: string | null;
  position: number;
  topic: string | null;
  isPublicChat: boolean;
  isPublicVoice: boolean;
  userLimit: number | null;
  bitrate: number | null;
  messageCount: number;
}

export interface ChatAttachment {
  id: string;
  name: string;
  url: string;
  contentType: string | null;
  size: number;
  isImage: boolean;
}

export interface ChatEmbed {
  title: string | null;
  description: string | null;
  url: string | null;
  color: string | null;
  authorName: string | null;
  thumbnailUrl: string | null;
  imageUrl: string | null;
  footerText: string | null;
  fields: { name: string; value: string; inline?: boolean }[];
}

export interface ChatMessage {
  id: string;
  channelId: string;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    bot: boolean;
    roleColor: string | null;
  };
  content: string;
  createdAt: string;
  editedAt: string | null;
  replyTo: {
    messageId: string;
    authorName: string;
    contentPreview: string;
  } | null;
  attachments: ChatAttachment[];
  embeds: ChatEmbed[];
  deleted?: boolean;
}

export interface VoiceParticipant {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  status: 'online' | 'idle' | 'dnd' | 'offline';
  selfMute: boolean;
  selfDeaf: boolean;
  serverMute: boolean;
  serverDeaf: boolean;
  streaming: boolean;
  selfVideo: boolean;
  suppress: boolean;
  joinedAt: string;
}

export interface VoiceChannelState {
  id: string;
  name: string;
  type: 'voice' | 'stage';
  parentId: string | null;
  parentName: string | null;
  position: number;
  userLimit: number | null;
  bitrate: number | null;
  participants: VoiceParticipant[];
}

export interface ActivityEvent {
  id: string;
  type: 'voice_join' | 'voice_leave' | 'voice_switch' | 'message' | 'member_join' | 'member_leave' | 'stream_start';
  actorName: string;
  actorId: string | null;
  actorAvatar: string | null;
  targetName: string | null;
  detail: string;
  timestamp: string;
}

export interface MemberSummary {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bot: boolean;
  status: 'online' | 'idle' | 'dnd' | 'offline';
  joinedAt: string | null;
  roles: { id: string; name: string; color: string | null }[];
  messageCount: number;
  voiceMinutes: number;
  lastSeenAt: string | null;
}

export interface MemberDetail extends MemberSummary {
  rank: number | null;
  history: { day: string; messages: number; voiceMinutes: number }[];
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  messageCount: number;
  voiceMinutes: number;
  score: number;
  joinedAt: string | null;
}

export type UpdateCategory = 'announcement' | 'server' | 'website' | 'feature' | 'improvement';

export interface CommunityUpdate {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: UpdateCategory;
  authorName: string;
  pinned: boolean;
  publishedAt: string;
  updatedAt: string;
}

export interface TeamMember {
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
}

export interface SiteSettings {
  communityName: string;
  communityTagline: string;
  communityDescription: string;
  inviteUrl: string;
  rulesUrl: string;
  leaderboardVoiceWeight: number;
  leaderboardMessageWeight: number;
  showOfflineMembers: boolean;
  publicRoleIds: string[];
}

export interface AnalyticsData {
  trackingStartedAt: string;
  range: 'daily' | 'weekly' | 'monthly';
  series: {
    day: string;
    totalMembers: number;
    onlineMembers: number;
    messages: number;
    voiceMinutes: number;
  }[];
  topTextChannels: { id: string; name: string; category: string | null; messages: number }[];
  topVoiceChannels: {
    id: string;
    name: string;
    category: string | null;
    voiceMinutes: number;
    sessions: number;
  }[];
  totals: {
    messagesTracked: number;
    voiceMinutesTracked: number;
    knownMembers: number;
  };
}
