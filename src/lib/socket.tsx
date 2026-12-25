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
    const s = io(apiBase || undefined, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1500,
    });
    setSocket(s);

    s.on('connect', () => setSocketConnected(true));
    s.on('disconnect', () => setSocketConnected(false));
    s.on('status', (health: BotHealth) => setBotHealth(health));
    s.on('overview', (ov: GuildOverview) => setOverview(ov));
    s.on('voice:update', (voice: VoiceChannelState[]) => setVoiceChannels(voice));
    s.on('activity', (event: ActivityEvent) => {
      setLiveActivity((prev) => [event, ...prev].slice(0, 30));
    });

    return () => {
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
