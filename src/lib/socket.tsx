import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { ActivityEvent, BotHealth, GuildOverview, VoiceChannelState } from '@/types';

interface LiveContextValue {
  socket: Socket | null;
  socketConnected: boolean;
  botHealth: BotHealth | null;
  overview: GuildOverview | null;
  voiceChannels: VoiceChannelState[];
  liveActivity: ActivityEvent[];
  isTrulyLive: boolean;
}

const LiveContext = createContext<LiveContextValue>({
  socket: null,
  socketConnected: false,
  botHealth: null,
  overview: null,
  voiceChannels: [],
  liveActivity: [],
  isTrulyLive: false,
});

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [botHealth, setBotHealth] = useState<BotHealth | null>(null);
  const [overview, setOverview] = useState<GuildOverview | null>(null);
  const [voiceChannels, setVoiceChannels] = useState<VoiceChannelState[]>([]);
  const [liveActivity, setLiveActivity] = useState<ActivityEvent[]>([]);

  useEffect(() => {
    const apiBase = ((import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL || '').replace(/\/$/, '');
    let wsConnected = false;

    const loadRestFallback = () => {
      fetch(`${apiBase}/api/overview`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || wsConnected) return;
          if (data.overview) {
            setOverview((prev) => ({
              ...data.overview,
              counts: {
                ...data.overview.counts,
                activeVoiceChannels: prev?.counts?.activeVoiceChannels ?? data.overview.counts.activeVoiceChannels,
                totalVoiceParticipants:
                  prev?.counts?.totalVoiceParticipants ?? data.overview.counts.totalVoiceParticipants,
              },
            }));
            setBotHealth({
              status: data.overview.status,
              guildId: data.overview.guild?.id || null,
              guildName: data.overview.guild?.name || null,
              pingMs: null,
              uptimeSeconds: 0,
              lastError: null,
              intents: { guildMembers: false, guildPresences: false, messageContent: true },
              connectedAt: null,
              lastEventAt: new Date().toISOString(),
            });
            setSocketConnected(data.overview.status === 'connected');
          }
        })
        .catch(() => {});

      // Fetch live voice separately so /api/overview stays instant
      fetch(`${apiBase}/api/voice`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || wsConnected || !Array.isArray(data.channels)) return;
          setVoiceChannels(data.channels);
          const active = data.channels.filter((c: VoiceChannelState) => c.participants.length > 0);
          const participants = active.reduce(
            (acc: number, c: VoiceChannelState) => acc + c.participants.length,
            0
          );
          setOverview((prev) =>
            prev
              ? {
                  ...prev,
                  counts: {
                    ...prev.counts,
                    activeVoiceChannels: active.length,
                    totalVoiceParticipants: participants,
                  },
                }
              : prev
          );
        })
        .catch(() => {});
    };

    loadRestFallback();
    const pollId = setInterval(() => {
      if (!wsConnected) loadRestFallback();
    }, 15_000);

    const s = io(apiBase || undefined, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 3,
      reconnectionDelay: 2000,
    });
    setSocket(s);

    s.on('connect', () => {
      wsConnected = true;
      setSocketConnected(true);
    });
    s.on('disconnect', () => {
      wsConnected = false;
      loadRestFallback();
    });
    s.on('status', (health: BotHealth) => setBotHealth(health));
    s.on('overview', (ov: GuildOverview) => setOverview(ov));
    s.on('voice:update', (voice: VoiceChannelState[]) => setVoiceChannels(voice));
    s.on('activity', (event: ActivityEvent) => {
      setLiveActivity((prev) => [event, ...prev].slice(0, 30));
    });

    return () => {
      clearInterval(pollId);
      s.disconnect();
    };
  }, []);

  const isTrulyLive = socketConnected && botHealth?.status === 'connected';

  return (
    <LiveContext.Provider
      value={{
        socket,
        socketConnected,
        botHealth,
        overview,
        voiceChannels,
        liveActivity,
        isTrulyLive,
      }}
    >
      {children}
    </LiveContext.Provider>
  );
}

export function useLive() {
  return useContext(LiveContext);
}
