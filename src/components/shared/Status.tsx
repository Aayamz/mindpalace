import { cn } from '@/lib/utils'
import type { ApprovalStatus, HubStatusKind, MemoryScope, MemoryStatus, PresenceState } from '@/types/domain'

const pillBase =
  'inline-flex h-5 items-center gap-1 rounded-full border px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] whitespace-nowrap'

export function StatusDot({
  tone,
  pulse = false,
}: {
  tone: 'positive' | 'warning' | 'danger' | 'muted' | 'gold'
  pulse?: boolean
}) {
  const colors = {
    positive: 'bg-positive',
    warning: 'bg-primary',
    gold: 'bg-primary',
    danger: 'bg-danger',
    muted: 'bg-muted/70',
  }
  return <span className={cn('inline-block size-1.5 shrink-0 rounded-full', colors[tone], pulse && 'animate-pulse')} />
}

export function PresenceBadge({ state }: { state: PresenceState }) {
  const cfg: Record<PresenceState, { label: string; tone: 'positive' | 'warning' | 'danger' | 'muted' | 'gold'; cls: string }> = {
    online: { label: 'online', tone: 'positive', cls: 'border-positive/25 bg-positive-soft text-positive' },
    checking: { label: 'checking', tone: 'gold', cls: 'border-primary/25 bg-primary-soft text-primary' },
    blocked: { label: 'blocked', tone: 'danger', cls: 'border-danger/30 bg-danger-soft text-danger' },
    offline: { label: 'offline', tone: 'danger', cls: 'border-danger/25 bg-danger-soft text-danger' },
    'copy-packet': { label: 'copy packet', tone: 'gold', cls: 'border-primary/25 bg-primary-soft text-primary' },
    unknown: { label: 'local', tone: 'muted', cls: 'border-line bg-surface-2 text-muted' },
  }
  const c = cfg[state]
  return (
    <span className={cn(pillBase, c.cls)}>
      <StatusDot tone={c.tone} pulse={state === 'checking'} />
      {c.label}
    </span>
  )
}

/** Shows whether the Hub itself is reachable — separate from any agent's status. */
export function HubStatusBadge({ kind }: { kind: HubStatusKind }) {
  const cfg: Record<HubStatusKind, { label: string; tone: 'positive' | 'warning' | 'danger' | 'muted' | 'gold'; cls: string }> = {
    online: { label: 'reachable', tone: 'positive', cls: 'border-positive/25 bg-positive-soft text-positive' },
    checking: { label: 'checking', tone: 'gold', cls: 'border-primary/25 bg-primary-soft text-primary' },
    offline: { label: 'unreachable', tone: 'danger', cls: 'border-danger/30 bg-danger-soft text-danger' },
    blocked: { label: 'blocked', tone: 'danger', cls: 'border-danger/30 bg-danger-soft text-danger' },
    unconfigured: { label: 'not set', tone: 'muted', cls: 'border-line bg-surface-2 text-muted' },
    unknown: { label: 'not checked', tone: 'muted', cls: 'border-line bg-surface-2 text-muted' },
  }
  const c = cfg[kind]
  return (
    <span className={cn(pillBase, c.cls)}>
      <StatusDot tone={c.tone} pulse={kind === 'checking'} />
      {c.label}
    </span>
  )
}

export function ScopeBadge({ scope }: { scope: MemoryScope }) {
  const cls: Record<MemoryScope, string> = {
    global: 'border-primary/30 bg-primary-soft text-primary',
    video: 'border-line-strong bg-surface-2 text-ink',
    selling: 'border-line-strong bg-surface-2 text-ink/90',
    project: 'border-line bg-surface-2/80 text-ink/85',
    code: 'border-line bg-surface-2/80 text-muted',
  }
  return <span className={cn(pillBase, cls[scope])}>{scope}</span>
}

export function MemoryStatusBadge({ status }: { status: MemoryStatus }) {
  const cls: Record<MemoryStatus, string> = {
    active: 'border-positive/25 bg-positive-soft text-positive',
    superseded: 'border-line bg-surface-2 text-muted line-through',
    archived: 'border-line bg-surface-2/60 text-muted',
  }
  return <span className={cn(pillBase, cls[status])}>{status}</span>
}

export function ApprovalStatusBadge({ status }: { status: ApprovalStatus }) {
  const cls: Record<ApprovalStatus, string> = {
    pending: 'border-primary/35 bg-primary-soft text-primary',
    approved: 'border-positive/25 bg-positive-soft text-positive',
    rejected: 'border-danger/30 bg-danger-soft text-danger',
    sent: 'border-line-strong bg-surface-2 text-ink',
  }
  return <span className={cn(pillBase, cls[status])}>{status}</span>
}

export function PriorityBadge({ priority }: { priority: 'low' | 'medium' | 'high' }) {
  const cls = {
    low: 'border-line bg-surface-2/60 text-muted',
    medium: 'border-line-strong bg-surface-2 text-ink/85',
    high: 'border-danger/30 bg-danger-soft text-danger',
  }
  return <span className={cn(pillBase, cls[priority])}>{priority}</span>
}
