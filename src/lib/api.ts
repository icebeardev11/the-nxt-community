import type {
  ActivityEvent,
  AnalyticsData,
  BotHealth,
  ChannelInfo,
  ChatMessage,
  CommunityUpdate,
  GuildOverview,
  LeaderboardEntry,
  MemberDetail,
  MemberSummary,
  SiteSettings,
  TeamMember,
  UpdateCategory,
  VoiceChannelState,
} from '@/types';

const ADMIN_TOKEN_KEY = 'nxt_admin_token';
const API_BASE = ((import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL || '').replace(/\/$/, '');

export function getAdminToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string | null) {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function request<T>(url: string, options: RequestInit = {}, auth = false): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (auth) {
    const token = getAdminToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${url}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getOverview: () =>
    request<{
      overview: GuildOverview;
      settings: SiteSettings;
      activity: ActivityEvent[];
      leaderboardPreview: LeaderboardEntry[];
      updatesPreview: CommunityUpdate[];
      voicePreview: VoiceChannelState[];
      team: TeamMember[];
    }>('/api/overview'),

  getChannels: () =>
    request<{ textChannels: ChannelInfo[]; voiceChannels: ChannelInfo[] }>('/api/channels'),

  getChatMessages: (channelId: string) =>
    request<{ channel: ChannelInfo; messages: ChatMessage[] }>(`/api/chat/${channelId}/messages`),

  getVoice: () => request<{ channels: VoiceChannelState[]; status: string }>('/api/voice'),

  getLeaderboard: (period: 'weekly' | 'monthly' | 'all', sort: 'combined' | 'messages' | 'voice') =>
    request<{
      period: string;
      sort: string;
      trackingStartedAt: string;
      entries: LeaderboardEntry[];
    }>(`/api/leaderboard?period=${period}&sort=${sort}`),

  getMembers: (search = '', sort = 'status') =>
    request<{
      members: MemberSummary[];
      totalCount: number;
      intents: BotHealth['intents'];
    }>(`/api/members?search=${encodeURIComponent(search)}&sort=${encodeURIComponent(sort)}`),

  getMemberDetail: (id: string) =>
    request<{ member: MemberDetail; trackingStartedAt: string }>(`/api/members/${id}`),

  getUpdates: (category = 'all') =>
    request<{ updates: CommunityUpdate[] }>(`/api/updates?category=${encodeURIComponent(category)}`),

  getStats: (range: 'daily' | 'weekly' | 'monthly') =>
    request<{ overview: GuildOverview; analytics: AnalyticsData }>(`/api/stats?range=${range}`),

  getAbout: () => request<{ settings: SiteSettings; overview: GuildOverview }>('/api/about'),

  getTeam: () => request<{ team: TeamMember[] }>('/api/team'),

  // Admin
  adminLogin: (passphrase: string) =>
    request<{ token: string; role: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passphrase }),
    }),

  adminMe: () => request<{ authenticated: boolean; role: string }>('/api/admin/me', {}, true),

  adminDashboard: () =>
    request<{
      health: {
        bot: BotHealth;
        database: { ok: boolean; trackingStartedAt: string };
        uptimeSeconds: number;
        memoryMb: number;
      };
      channels: ChannelInfo[];
      roles: { id: string; name: string; color: string | null }[];
      settings: SiteSettings;
      updates: CommunityUpdate[];
    }>('/api/admin/dashboard', {}, true),

  adminUpdateChannel: (channelId: string, patch: { isPublicChat?: boolean; isPublicVoice?: boolean }) =>
    request<{ channels: ChannelInfo[] }>(
      `/api/admin/channels/${channelId}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      true
    ),

  adminCreateUpdate: (payload: {
    title: string;
    summary: string;
    content: string;
    category: UpdateCategory;
    pinned?: boolean;
  }) =>
    request<{ update: CommunityUpdate }>(
      '/api/admin/updates',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    ),

  adminEditUpdate: (
    id: string,
    payload: Partial<{
      title: string;
      summary: string;
      content: string;
      category: UpdateCategory;
      pinned: boolean;
    }>
  ) =>
    request<{ update: CommunityUpdate }>(
      `/api/admin/updates/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    ),

  adminDeleteUpdate: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/updates/${id}`, { method: 'DELETE' }, true),

  adminSaveSettings: (patch: Partial<SiteSettings>) =>
    request<{ settings: SiteSettings }>(
      '/api/admin/settings',
      { method: 'PATCH', body: JSON.stringify(patch) },
      true
    ),
};
