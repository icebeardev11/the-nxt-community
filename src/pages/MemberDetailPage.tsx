import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, MessageSquare, Mic, Trophy } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '@/lib/api';
import { formatDate, formatDuration, formatNumber } from '@/lib/utils';
import type { MemberDetail } from '@/types';
import { Avatar, Badge, EmptyState, StatCard } from '@/components/ui';

export function MemberDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [member, setMember] = useState<MemberDetail | null>(null);
  const [trackingStartedAt, setTrackingStartedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api
      .getMemberDetail(id)
      .then((res) => {
        setMember(res.member);
        setTrackingStartedAt(res.trackingStartedAt);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Member not found.'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return <div className="py-12 text-center text-[13px] text-ink-muted">Loading member profile...</div>;
  }

  if (error || !member) {
    return (
      <div className="space-y-4">
        <Link to="/members" className="inline-flex items-center gap-1.5 text-[13px] text-ink-secondary hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to members
        </Link>
        <EmptyState
          icon={<Trophy className="h-4.5 w-4.5" />}
          title="Member not found"
          description={error || 'This member could not be found in the synced database.'}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link to="/members" className="inline-flex items-center gap-1.5 text-[13px] text-ink-secondary hover:text-ink">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to members
      </Link>

      <section className="surface-panel p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4">
        <Avatar src={member.avatarUrl} name={member.displayName} size="xl" status={member.status} />
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-semibold text-ink">{member.displayName}</h1>
            {member.bot && <Badge variant="blue">BOT</Badge>}
            <Badge className="capitalize">{member.status}</Badge>
          </div>
          <div className="text-[13px] text-ink-muted">@{member.username}</div>
          {member.roles.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {member.roles.map((r) => (
                <span
                  key={r.id}
                  className="inline-flex items-center gap-1.5 rounded-[5px] border border-border bg-white/[0.02] px-2 py-0.5 text-[11px] text-ink-secondary"
                >
                  {r.color && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: r.color }} />}
                  {r.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          label="Rank"
          value={member.rank ? `#${member.rank}` : 'Unranked'}
          sublabel="All-time combined"
          icon={<Trophy className="h-4 w-4" />}
        />
        <StatCard
          label="Messages"
          value={formatNumber(member.messageCount)}
          sublabel="Since tracking began"
          icon={<MessageSquare className="h-4 w-4" />}
        />
        <StatCard
          label="Voice Activity"
          value={formatDuration(member.voiceMinutes)}
          sublabel="Total tracked duration"
          icon={<Mic className="h-4 w-4" />}
        />
        <StatCard
          label="Joined Server"
          value={member.joinedAt ? formatDate(member.joinedAt) : 'Unknown'}
          sublabel={trackingStartedAt ? `Stats since ${formatDate(trackingStartedAt)}` : undefined}
          icon={<Calendar className="h-4 w-4" />}
        />
      </section>

      <section className="surface-panel p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-ink">30-Day Activity History</h2>
          <span className="text-[11.5px] text-ink-muted">Messages per day</span>
        </div>
        {member.history.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-ink-muted">
            No daily history recorded for this member yet.
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={member.history}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="day" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141417',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 8,
                    fontSize: 12,
                    color: '#f4f4f5',
                  }}
                />
                <Bar dataKey="messages" name="Messages" fill="#e4e4e7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
