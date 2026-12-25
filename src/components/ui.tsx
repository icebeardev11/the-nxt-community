import React from 'react';
import { cn } from '@/lib/utils';
import type { ConnectionStatus } from '@/types';

export function LiveBadge({
  socketConnected,
  botStatus,
  className,
}: {
  socketConnected: boolean;
  botStatus: ConnectionStatus | undefined;
  className?: string;
}) {
  const isLive = socketConnected && botStatus === 'connected';
  const isConnecting = botStatus === 'connecting' || (!socketConnected && botStatus !== 'unconfigured');

  let label = 'Offline';
  let dotClass = 'bg-offline';
  let pillClass = 'text-ink-muted border-border bg-white/[0.02]';

  if (isLive) {
    label = 'Live';
    dotClass = 'bg-live animate-live-dot';
    pillClass = 'text-emerald-300 border-emerald-400/30 bg-emerald-500/[0.1] backdrop-blur-sm';
  } else if (botStatus === 'unconfigured') {
    label = 'Bot Unconfigured';
    dotClass = 'bg-warning';
    pillClass = 'text-amber-400 border-amber-500/25 bg-amber-500/[0.06]';
  } else if (botStatus === 'error') {
    label = 'Connection Error';
    dotClass = 'bg-dnd';
    pillClass = 'text-red-400 border-red-500/25 bg-red-500/[0.06]';
  } else if (isConnecting) {
    label = 'Connecting';
    dotClass = 'bg-idle';
    pillClass = 'text-amber-300 border-amber-500/20 bg-amber-500/[0.05]';
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide uppercase',
        pillClass,
        className
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', dotClass)} />
      {label}
    </span>
  );
}

export function StatusDot({ status, className }: { status: 'online' | 'idle' | 'dnd' | 'offline'; className?: string }) {
  const color =
    status === 'online'
      ? 'bg-live'
      : status === 'idle'
        ? 'bg-idle'
        : status === 'dnd'
          ? 'bg-dnd'
          : 'bg-offline';
  return <span className={cn('inline-block h-2.5 w-2.5 rounded-full ring-2 ring-surface', color, className)} />;
}

export function Avatar({
  src,
  name,
  size = 'md',
  status,
  className,
}: {
  src: string | null | undefined;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  status?: 'online' | 'idle' | 'dnd' | 'offline';
  className?: string;
}) {
  const sizeClass =
    size === 'xs'
      ? 'h-6 w-6 text-[10px]'
      : size === 'sm'
        ? 'h-8 w-8 text-xs'
        : size === 'md'
          ? 'h-9 w-9 text-xs'
          : size === 'lg'
            ? 'h-12 w-12 text-sm'
            : 'h-16 w-16 text-lg';

  const initials = (name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className={cn('relative inline-flex shrink-0', className)}>
      {src ? (
        <img
          src={src}
          alt={name}
          className={cn('rounded-full object-cover bg-surface-raised border border-border', sizeClass)}
          loading="lazy"
        />
      ) : (
        <div
          className={cn(
            'flex items-center justify-center rounded-full bg-surface-raised border border-border font-medium text-ink-secondary',
            sizeClass
          )}
        >
          {initials || '?'}
        </div>
      )}
      {status && <StatusDot status={status} className="absolute -bottom-0.5 -right-0.5" />}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  icon,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="surface-panel p-4 flex flex-col justify-between gap-2 hover:border-white/20">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-medium text-ink-muted">{label}</span>
        {icon && <span className="text-ink-muted">{icon}</span>}
      </div>
      <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">{value}</div>
      {sublabel && <div className="text-[12px] text-ink-secondary">{sublabel}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 divider-b">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {description && <p className="text-[13.5px] text-ink-secondary max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="surface-panel py-14 px-6 flex flex-col items-center justify-center text-center gap-3">
      <div className="h-10 w-10 rounded-lg bg-surface-raised border border-border flex items-center justify-center text-ink-muted">
        {icon}
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="text-[14px] font-medium text-ink">{title}</h3>
        <p className="text-[13px] text-ink-muted leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('rounded-md bg-white/[0.04]', className)} />;
}

export function Badge({
  children,
  variant = 'default',
  className,
}: {
  children: React.ReactNode;
  variant?: 'default' | 'green' | 'amber' | 'red' | 'blue';
  className?: string;
}) {
  const styles =
    variant === 'green'
      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
      : variant === 'amber'
        ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
        : variant === 'red'
          ? 'bg-red-500/10 text-red-400 border-red-500/20'
          : variant === 'blue'
            ? 'bg-sky-500/10 text-sky-400 border-sky-500/20'
            : 'bg-white/[0.04] text-ink-secondary border-border';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[5px] border px-1.5 py-0.5 text-[11px] font-medium',
        styles,
        className
      )}
    >
      {children}
    </span>
  );
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8">
          <div className="surface-panel p-6 max-w-lg mx-auto space-y-2">
            <h2 className="text-base font-semibold text-ink">Something went wrong</h2>
            <p className="text-sm text-ink-secondary">{this.state.message || 'An unexpected UI error occurred.'}</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-2 inline-flex items-center rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:opacity-90"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
