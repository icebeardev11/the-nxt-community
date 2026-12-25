import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, FileText, Hash, MessageSquare, Reply } from 'lucide-react';
import { api } from '@/lib/api';
import { useLive } from '@/lib/socket';
import { cn, formatBytes, formatClock } from '@/lib/utils';
import type { ChannelInfo, ChatMessage } from '@/types';
import { Avatar, Badge, EmptyState, LiveBadge } from '@/components/ui';

function isGroupedWithPrev(prev: ChatMessage | undefined, cur: ChatMessage): boolean {
  if (!prev) return false;
  if (prev.deleted || cur.deleted) return false;
  if (cur.replyTo) return false;
  if (prev.author.id !== cur.author.id) return false;
  const diffMs = Date.parse(cur.createdAt) - Date.parse(prev.createdAt);
  return diffMs >= 0 && diffMs < 5 * 60 * 1000;
}

function pickChatChannel(channels: ChannelInfo[]): ChannelInfo | null {
  if (channels.length === 0) return null;
  const exact = channels.find((c) => c.name.toLowerCase() === 'chat');
  if (exact) return exact;
  const contains = channels.find((c) => c.name.toLowerCase().includes('chat'));
  if (contains) return contains;
  const general = channels.find((c) => c.name.toLowerCase().includes('general'));
  if (general) return general;
  return channels[0];
}

export function ChatPage() {
  const { socket, socketConnected, botHealth } = useLive();
  const [activeChannel, setActiveChannel] = useState<ChannelInfo | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showJumpBottom, setShowJumpBottom] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const shouldStickRef = useRef(true);
  const activeIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeIdRef.current = activeChannel?.id || null;
  }, [activeChannel]);

  useEffect(() => {
    setLoading(true);
    api
      .getChannels()
      .then(async (res) => {
        const chosen = pickChatChannel(res.textChannels);
        setActiveChannel(chosen);
        if (!chosen) {
          setMessages([]);
          return;
        }
        const msgRes = await api.getChatMessages(chosen.id);
        setMessages(msgRes.messages);
        requestAnimationFrame(() => {
          endRef.current?.scrollIntoView({ behavior: 'auto' });
        });
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load #chat.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!activeChannel?.id) return;
    const poll = setInterval(() => {
      if (socket?.connected) return;
      api
        .getChatMessages(activeChannel.id)
        .then((res) => {
          setMessages(res.messages);
          if (shouldStickRef.current) {
            requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
          }
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(poll);
  }, [activeChannel?.id, socket]);

  useEffect(() => {
    if (!socket) return;

    const onChannelUpdate = (all: ChannelInfo[]) => {
      const pub = all.filter((c) => (c.type === 'text' || c.type === 'announcement') && c.isPublicChat);
      const chosen = pickChatChannel(pub);
      if (chosen && chosen.id !== activeIdRef.current) {
        setActiveChannel(chosen);
        api
          .getChatMessages(chosen.id)
          .then((r) => setMessages(r.messages))
          .catch(() => {});
      }
    };

    const onCreate = (msg: ChatMessage) => {
      if (msg.channelId !== activeIdRef.current) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev.slice(-99), msg];
      });
      if (shouldStickRef.current) {
        requestAnimationFrame(() => {
          endRef.current?.scrollIntoView({ behavior: 'smooth' });
        });
      } else {
        setShowJumpBottom(true);
      }
    };

    const onUpdate = (msg: ChatMessage) => {
      if (msg.channelId !== activeIdRef.current) return;
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
    };

    const onDelete = (payload: { id: string; channelId: string }) => {
      if (payload.channelId !== activeIdRef.current) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === payload.id ? { ...m, deleted: true, content: '', attachments: [], embeds: [] } : m
        )
      );
    };

    socket.on('channel:update', onChannelUpdate);
    socket.on('message:create', onCreate);
    socket.on('message:update', onUpdate);
    socket.on('message:delete', onDelete);

    return () => {
      socket.off('channel:update', onChannelUpdate);
      socket.off('message:create', onCreate);
      socket.off('message:update', onUpdate);
      socket.off('message:delete', onDelete);
    };
  }, [socket]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    shouldStickRef.current = nearBottom;
    setShowJumpBottom(!nearBottom);
  };

  const jumpToBottom = () => {
    shouldStickRef.current = true;
    setShowJumpBottom(false);
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="h-[calc(100vh-4rem)] max-w-4xl mx-auto px-0 sm:px-6 sm:py-5 flex flex-col">
      <section className="relative flex-1 min-h-0 flex flex-col overflow-hidden sm:rounded-2xl sm:border sm:border-white/12 bg-[#0c1018]/86 md:bg-[#0c1018]/72 md:backdrop-blur-xl shadow-2xl">
        {/* Focused #chat Header */}
        <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3 divider-b bg-[#0d121c]/88 md:bg-[#0d121c]/65 md:backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-sky-500/12 border border-sky-400/25 flex items-center justify-center text-sky-400 shrink-0">
              <Hash className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[14.5px] font-semibold text-ink truncate leading-tight">
                {activeChannel ? activeChannel.name : 'chat'}
              </div>
              {activeChannel?.topic && (
                <div className="text-[11.5px] text-ink-muted truncate leading-tight">
                  {activeChannel.topic}
                </div>
              )}
            </div>
          </div>

          <LiveBadge socketConnected={socketConnected} botStatus={botHealth?.status} />
        </div>

        {/* Pure Chat Feed */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-3 sm:px-6 py-5"
        >
          {error && (
            <div className="mb-4 rounded-xl border border-red-500/25 bg-red-500/[0.06] px-4 py-2.5 text-[12.5px] text-red-300 animate-fade-in">
              {error}
            </div>
          )}

          {botHealth && !botHealth.intents.messageContent && botHealth.status === 'connected' && (
            <div className="mb-4 rounded-xl border border-amber-500/20 bg-amber-500/[0.05] px-4 py-2.5 text-[12px] text-amber-200 animate-fade-in">
              Enable Message Content Intent in the Discord Developer Portal to display message text.
            </div>
          )}

          {loading ? (
            <div className="space-y-5 animate-fade-in px-1">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex items-start gap-3.5">
                  <div className="h-9 w-9 rounded-full bg-white/[0.06] shrink-0" />
                  <div className="flex-1 space-y-2 pt-1">
                    <div className="h-3 w-28 rounded bg-white/[0.07]" />
                    <div className="h-3.5 w-3/4 rounded bg-white/[0.04]" />
                  </div>
                </div>
              ))}
            </div>
          ) : !activeChannel ? (
            <div className="h-full flex items-center justify-center p-6">
              <EmptyState
                icon={<MessageSquare className="h-4.5 w-4.5 text-sky-400" />}
                title="#chat is not available right now"
                description="Check back shortly or join the Discord server directly."
              />
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex items-center justify-center p-6">
              <EmptyState
                icon={<MessageSquare className="h-4.5 w-4.5 text-sky-400" />}
                title={`Waiting for messages in #${activeChannel.name}`}
                description="Live messages from Discord will slide in here automatically."
              />
            </div>
          ) : (
            <div className="space-y-0.5">
              {messages.map((msg, idx) => {
                const grouped = isGroupedWithPrev(messages[idx - 1], msg);
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      'group animate-msg-in flex items-start gap-3.5 rounded-xl px-2.5 transition-colors duration-150 hover:bg-white/[0.03]',
                      grouped ? 'py-0.5' : 'pt-3 pb-1 mt-1'
                    )}
                  >
                    <div className="w-9 shrink-0 flex justify-center">
                      {grouped ? (
                        <span className="text-[10px] font-mono text-ink-muted/0 group-hover:text-ink-muted transition-opacity pt-1 tabular-nums select-none">
                          {formatClock(msg.createdAt)}
                        </span>
                      ) : (
                        <Avatar
                          src={msg.author.avatarUrl}
                          name={msg.author.displayName}
                          size="md"
                          className="mt-0.5"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      {msg.replyTo && (
                        <div className="flex items-center gap-1.5 text-[11.5px] text-ink-muted">
                          <Reply className="h-3 w-3 shrink-0 text-sky-400/80" />
                          <span className="font-medium text-ink-secondary">{msg.replyTo.authorName}</span>
                          <span className="truncate opacity-80">{msg.replyTo.contentPreview}</span>
                        </div>
                      )}

                      {!grouped && (
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span
                            className="text-[13.5px] font-semibold leading-snug"
                            style={{ color: msg.author.roleColor || 'var(--color-ink)' }}
                          >
                            {msg.author.displayName}
                          </span>
                          {msg.author.bot && <Badge variant="blue">BOT</Badge>}
                          <span className="text-[11px] text-ink-muted tabular-nums">
                            {formatClock(msg.createdAt)}
                          </span>
                        </div>
                      )}

                      {msg.deleted ? (
                        <p className="text-[13px] italic text-ink-muted">Message deleted</p>
                      ) : (
                        <>
                          {msg.content && (
                            <p className="text-[14px] text-ink/90 leading-[1.55] whitespace-pre-wrap break-words">
                              {msg.content}
                              {msg.editedAt && (
                                <span className="ml-1.5 text-[10.5px] text-ink-muted">(edited)</span>
                              )}
                            </p>
                          )}

                          {msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1.5 pb-1">
                              {msg.attachments.map((att) =>
                                att.isImage ? (
                                  <a
                                    key={att.id}
                                    href={att.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block overflow-hidden rounded-xl border border-border hover:border-sky-400/40 transition-colors"
                                  >
                                    <img
                                      src={att.url}
                                      alt={att.name}
                                      className="max-h-72 max-w-sm object-cover transition-transform duration-300 hover:scale-[1.02]"
                                      loading="lazy"
                                    />
                                  </a>
                                ) : (
                                  <a
                                    key={att.id}
                                    href={att.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2 text-[12px] text-ink-secondary hover:text-ink transition-colors"
                                  >
                                    <FileText className="h-3.5 w-3.5 text-sky-400" />
                                    <span className="truncate max-w-[200px]">{att.name}</span>
                                    <span className="text-ink-muted">{formatBytes(att.size)}</span>
                                  </a>
                                )
                              )}
                            </div>
                          )}

                          {msg.embeds.length > 0 && (
                            <div className="space-y-2 pt-1.5 pb-1 max-w-lg">
                              {msg.embeds.map((emb, i) => (
                                <div
                                  key={i}
                                  className="rounded-xl bg-surface-raised/90 border border-border p-3.5 space-y-1.5"
                                  style={emb.color ? { borderLeftColor: emb.color, borderLeftWidth: 3 } : undefined}
                                >
                                  {emb.authorName && (
                                    <div className="text-[11px] font-medium text-ink-muted">{emb.authorName}</div>
                                  )}
                                  {emb.title &&
                                    (emb.url ? (
                                      <a
                                        href={emb.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="block text-[13px] font-semibold text-sky-400 hover:underline"
                                      >
                                        {emb.title}
                                      </a>
                                    ) : (
                                      <div className="text-[13px] font-semibold text-ink">{emb.title}</div>
                                    ))}
                                  {emb.description && (
                                    <div className="text-[12.5px] text-ink-secondary whitespace-pre-wrap leading-relaxed">
                                      {emb.description}
                                    </div>
                                  )}
                                  {emb.fields.length > 0 && (
                                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                                      {emb.fields.map((f, fi) => (
                                        <div key={fi} className={f.inline ? '' : 'col-span-2'}>
                                          <div className="text-[11px] font-medium text-ink">{f.name}</div>
                                          <div className="text-[11.5px] text-ink-secondary">{f.value}</div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  {emb.footerText && (
                                    <div className="text-[11px] text-ink-muted pt-1">{emb.footerText}</div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={endRef} className="h-2" />
            </div>
          )}
        </div>

        {/* Jump to Latest Pill */}
        {showJumpBottom && (
          <button
            onClick={jumpToBottom}
            className="animate-msg-in absolute bottom-4 right-5 inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-surface-raised/95 backdrop-blur-md px-3.5 py-1.5 text-[12px] font-medium text-sky-300 shadow-xl hover:bg-surface-hover transition-colors"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            Latest
          </button>
        )}
      </section>
    </div>
  );
}
