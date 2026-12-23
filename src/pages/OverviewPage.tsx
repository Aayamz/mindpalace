import { useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Circle,
  FileText,
  Plus,
  RefreshCw,
  ShieldCheck,
  Target,
  Wallet,
} from 'lucide-react'
import NeuronSphere, { type SphereShape } from '@/components/NeuronSphere'
import { AgentIcon } from '@/components/shared/AgentIcon'
import { EmptyState, KpiCell, PageHeader, SectionHeader } from '@/components/shared/Page'
import { ApprovalStatusBadge, PresenceBadge } from '@/components/shared/Status'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useApp } from '@/context/app-context'
import { AGENT_ORDER, agentLabel, agentMemoryCount } from '@/lib/agents'
import { buildMindGraph } from '@/lib/graph'
import { useSpotlight } from '@/lib/hooks'
import { cn, formatRelativeTime, inr } from '@/lib/utils'

export function OverviewPage() {
  const {
    state,
    presence,
    heartbeats,
    navigate,
    openSphereForAgent,
    openDrawer,
    syncMemory,
    syncStatus,
    toggleGoal,
    approveDraft,
  } = useApp()

  const spotlightRef = useRef<HTMLDivElement>(null)
  useSpotlight(spotlightRef)
  const [shape, setShape] = useState<SphereShape>('clusters')

  const openTasks = state.tasks.filter(t => !t.done)
  const pendingApprovals = state.approvals.filter(a => a.status === 'pending')
  const sentApprovals = state.approvals.filter(a => a.status === 'sent').length
  const activeMemory = state.memoryEntries.filter(e => !e.deletedAt && e.status === 'active')
  const pct = Math.min(100, state.money.target ? (state.money.collected / state.money.target) * 100 : 0)
  const nextApproval = pendingApprovals[0]

  const jumpToApprovalsQueue = () => {
    navigate('pipeline')
    window.setTimeout(() => {
      const inbox = document.getElementById('approvals-inbox')
      if (!inbox) return
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      inbox.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
      inbox.focus({ preventScroll: true })
    }, 60)
  }

  const { nodes, edges } = useMemo(() => buildMindGraph(state, presence), [state, presence])
  const [selectedId, setSelectedId] = useState('hub-tasks')
  const onlineAgents = AGENT_ORDER.filter(id => presence[id] === 'online').length

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Command Overview"
        description="Sell · Build · Collect — unified memory, exact-word approvals, and live agent state."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void syncMemory()} disabled={syncStatus.kind === 'syncing'}>
              <RefreshCw className={cn('size-3.5', syncStatus.kind === 'syncing' && 'animate-spin')} />
              Sync Hub
            </Button>
            <Button size="sm" onClick={() => openDrawer({ kind: 'approval', mode: 'new' })}>
              <Plus className="size-3.5" /> New Draft
            </Button>
          </>
        }
      />

      {/* Command KPI strip: agent status cards + KPI tiles + approvals jump badge */}
      <section
        ref={spotlightRef}
        aria-label="Command KPI strip"
        className="overflow-hidden rounded-xl border border-line bg-surface"
      >
        <div className="flex flex-col gap-2.5 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-4">
          <div>
            <h2 className="section-title">Command KPI strip</h2>
            <p className="section-note">
              {onlineAgents} of {AGENT_ORDER.length} agents online · live pipeline load and approval gates.
            </p>
          </div>
          <button
            type="button"
            onClick={jumpToApprovalsQueue}
            aria-label={`Approvals pending: ${pendingApprovals.length}. Jump to approvals queue.`}
            className={cn(
              'flex min-h-10 w-full touch-manipulation items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:inline-flex sm:min-h-0 sm:w-auto sm:justify-start sm:self-auto sm:px-2.5 sm:py-1 sm:text-[11px]',
              pendingApprovals.length > 0
                ? 'border-danger/35 bg-danger-soft text-danger hover:border-danger/60'
                : 'border-line bg-surface-2 text-muted hover:text-ink',
            )}
          >
            <ShieldCheck className="size-3.5" />
            Approvals pending
            <span className="rounded-full bg-surface px-1.5 py-0.5 font-mono text-[10px] tabular">
              {pendingApprovals.length}
            </span>
            <ArrowRight className="size-3.5" />
          </button>
        </div>

        {/* Compact agent status cards — click to focus that agent in the Mind Sphere */}
        <div className="grid grid-cols-2 gap-2 border-b border-line p-2.5 sm:gap-2.5 sm:p-3 xl:grid-cols-4">
          {AGENT_ORDER.map(id => {
            const memories = agentMemoryCount(state.memoryEntries, id)
            const lastSeen = heartbeats[id]
            return (
              <button
                key={id}
                type="button"
                onClick={() => openSphereForAgent(id)}
                title={`Open ${agentLabel(id)} in the Mind Sphere`}
                className="group flex touch-manipulation flex-col gap-1.5 rounded-xl border border-line bg-surface-2/45 p-3 text-left transition-colors hover:border-primary/40 hover:bg-surface-2/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-3.5 sm:py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <AgentIcon id={id} className="text-primary" />
                    <span className="truncate text-[12.5px] font-semibold text-ink sm:text-[13px]">{agentLabel(id)}</span>
                    <span className="hidden sm:inline-flex"><PresenceBadge state={presence[id]} /></span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 sm:hidden">
                    <PresenceBadge state={presence[id]} />
                    <span className="font-mono text-[9.5px] text-muted">
                      {memories} {memories === 1 ? 'memory' : 'memories'}
                    </span>
                  </div>
                  <p className="mt-1 hidden truncate font-mono text-[10.5px] text-muted sm:block">
                    {memories} {memories === 1 ? 'memory' : 'memories'}
                    {lastSeen ? ` · seen ${formatRelativeTime(lastSeen)}` : ' · no heartbeat yet'}
                  </p>
                </div>
                <ArrowRight className="hidden size-4 shrink-0 text-muted/50 transition-transform group-hover:translate-x-0.5 group-hover:text-primary sm:block" />
              </button>
            )
          })}
        </div>

        {/* KPI tiles: 2-up compact grid on phones, 5-up on desktop */}
        <div className="grid grid-cols-2 gap-px bg-line [&>*:last-child]:col-span-2 lg:grid-cols-5 lg:[&>*:last-child]:col-span-1">
          <KpiCell
            index={0}
            label="Collected"
            prefix="₹"
            value={state.money.collected}
            foot={`Target ${inr(state.money.target)} by ${state.money.deadline}`}
            tone="gold"
            onClick={() => openDrawer({ kind: 'money', mode: 'edit' })}
          />
          <KpiCell
            index={1}
            label="Pending Approvals"
            value={pendingApprovals.length}
            foot={pendingApprovals.length > 0 ? 'Jump to approval queue' : 'Exact-word lock enforced'}
            tone={pendingApprovals.length > 0 ? 'danger' : 'positive'}
            onClick={jumpToApprovalsQueue}
          />
          <KpiCell
            index={2}
            label="Open Tasks"
            value={openTasks.length}
            foot={openTasks[0]?.text || 'All clear'}
            onClick={() => navigate('pipeline')}
          />
          <KpiCell
            index={3}
            label="Active Memory"
            value={activeMemory.length}
            foot={`Last sync ${formatRelativeTime(state.memoryPolicy.lastSync)}`}
            onClick={() => navigate('memory')}
          />
          <KpiCell
            index={4}
            label="Sellbird Prospects"
            value={state.prospects.length}
            foot={`${pendingApprovals.length} awaiting approval · ${sentApprovals} sent`}
            onClick={() => navigate('prospects')}
          />
        </div>
      </section>

      {/* Bottleneck / Approval Alert */}
      {pendingApprovals.length > 0 && (
        <div className="beam-card flex flex-col justify-between gap-3 rounded-xl bg-surface p-3.5 sm:flex-row sm:items-center sm:p-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-danger/30 bg-danger-soft text-danger">
              <AlertTriangle className="size-4" />
            </div>
            <div>
              <p className="text-[13.5px] font-semibold text-ink">
                {pendingApprovals.length} {pendingApprovals.length === 1 ? 'draft awaits' : 'drafts await'} exact-word approval before outreach
              </p>
              <p className="mt-0.5 text-[12px] text-muted">
                Nothing sends under Aayam’s name without approval.
                {nextApproval ? ` Next up: ${nextApproval.title} (${nextApproval.channel}).` : ''}
              </p>
            </div>
          </div>
          <Button size="sm" variant="outline" className="w-full sm:w-auto" onClick={jumpToApprovalsQueue}>
            Open approval queue <ArrowRight className="size-3.5" />
          </Button>
        </div>
      )}

      {/* Main grid: Sphere preview + Money/Approvals */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* Compact Sphere */}
        <section className="overflow-hidden rounded-xl border border-line bg-surface">
          <SectionHeader
            title="Mind Sphere"
            note="Drag to rotate · click any node · open full stage for filters"
            action={
              <div className="flex items-center gap-1.5">
                {(['clusters', 'sphere', 'helix', 'orbit'] as SphereShape[]).map(s => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setShape(s)}
                    className={cn(
                      'tap-pill touch-manipulation rounded-full border px-3 font-mono text-[10.5px] capitalize transition-colors sm:px-2 sm:py-0.5 sm:text-[10px]',
                      shape === s
                        ? 'border-primary/40 bg-primary-soft text-primary'
                        : 'border-line bg-surface-2 text-muted hover:text-ink',
                    )}
                  >
                    {s}
                  </button>
                ))}
                <Button variant="ghost" size="sm" onClick={() => navigate('sphere')}>
                  Expand <ArrowRight className="size-3.5" />
                </Button>
              </div>
            }
          />
          <div
            className="relative h-[280px] w-full border-t border-line sm:h-[360px]"
            style={{ background: 'radial-gradient(circle at 50% 45%, #16151c 0%, #09090d 72%)' }}
          >
            <NeuronSphere
              nodes={nodes}
              edges={edges}
              selectedId={selectedId}
              shape={shape}
              compact
              onSelect={n => setSelectedId(n.id)}
            />
            <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-1.5">
              <span className="rounded-full border border-line bg-surface/85 px-2.5 py-0.5 font-mono text-[10px] text-muted backdrop-blur">
                {nodes.length} nodes · {edges.length} edges
              </span>
            </div>
          </div>
        </section>

        {/* Right column: Money + Exact-word Queue */}
        <div className="space-y-4">
          <section className="rounded-xl border border-line bg-surface p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="size-4 text-primary" />
                <h2 className="section-title">Revenue Target</h2>
              </div>
              <Button variant="ghost" size="sm" onClick={() => openDrawer({ kind: 'money', mode: 'edit' })}>
                Edit
              </Button>
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[26px] font-semibold tracking-tight text-primary tabular sm:text-[28px]">
                {inr(state.money.collected)}
              </span>
              <span className="text-[12.5px] text-muted sm:text-[13px]">/ {inr(state.money.target)} by {state.money.deadline}</span>
            </div>
            <Progress value={pct} className="my-3" />
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px] text-muted">
              <span>{state.money.note}</span>
              <span className="font-mono text-ink">
                Year {inr(state.yearGoal.collected)} / {inr(state.yearGoal.target)}
              </span>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-line bg-surface">
            <SectionHeader
              title="Exact-Word Approval Queue"
              note="Click to inspect wording or approve"
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('pipeline')}>
                  All <ArrowRight className="size-3.5" />
                </Button>
              }
            />
            <div className="divide-y divide-line border-t border-line">
              {state.approvals.length === 0 ? (
                <EmptyState
                  icon={<FileText />}
                  title="No drafts in the queue"
                  description="Capture exact wording in a draft and approve it before anything goes out."
                  action={
                    <Button size="sm" variant="outline" onClick={() => openDrawer({ kind: 'approval', mode: 'new' })}>
                      <Plus className="size-3.5" /> Create draft
                    </Button>
                  }
                />
              ) : (
                state.approvals.slice(0, 4).map(apr => (
                <div
                  key={apr.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-3 transition-colors hover:bg-surface-2/50 sm:px-4 sm:py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => openDrawer({ kind: 'approval', mode: 'detail', id: apr.id })}
                    className="min-w-0 flex-1 py-0.5 text-left"
                  >
                    <p className="truncate text-[13px] font-medium text-ink">{apr.title}</p>
                    <p className="truncate text-[11.5px] text-muted">{apr.channel} · {apr.draftText}</p>
                  </button>
                  <div className="flex shrink-0 items-center gap-2">
                    <ApprovalStatusBadge status={apr.status} />
                    {apr.status === 'pending' && (
                      <Button size="sm" variant="outline" onClick={() => approveDraft(apr.id)}>
                        <ShieldCheck className="size-3.5" /> Approve
                      </Button>
                    )}
                  </div>
                </div>
              ))
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Bottom grid: Milestones + Goals */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="overflow-hidden rounded-xl border border-line bg-surface">
          <SectionHeader
            title={`Milestones to ${state.money.deadline}`}
            action={
              <Button variant="outline" size="sm" onClick={() => openDrawer({ kind: 'milestone', mode: 'new' })}>
                <Plus className="size-3.5" /> Add
              </Button>
            }
          />
          <div className="divide-y divide-line border-t border-line">
            {state.milestones.slice(0, 6).map(m => (
              <button
                key={m.id}
                type="button"
                onClick={() => openDrawer({ kind: 'milestone', mode: 'edit', id: m.id })}
                className="flex min-h-12 w-full touch-manipulation items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-2/50 sm:min-h-0 sm:px-4"
              >
                <CalendarDays className="size-3.5 shrink-0 text-primary" />
                <span className="w-16 shrink-0 font-mono text-[11.5px] font-semibold text-ink">{m.date}</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">{m.text}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-line bg-surface">
          <SectionHeader
            title="Active Goals"
            action={
              <Button variant="outline" size="sm" onClick={() => openDrawer({ kind: 'goal', mode: 'new' })}>
                <Plus className="size-3.5" /> Add
              </Button>
            }
          />
          <div className="divide-y divide-line border-t border-line">
            {state.goals.slice(0, 6).map(g => (
              <div
                key={g.id}
                className="flex min-h-11 items-center gap-3 px-3.5 py-3 transition-colors hover:bg-surface-2/50 sm:min-h-0 sm:px-4 sm:py-2.5"
              >
                <button
                  type="button"
                  onClick={() => toggleGoal(g.id)}
                  className="flex size-9 shrink-0 touch-manipulation items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-primary sm:size-5"
                  aria-label="Toggle goal"
                >
                  {g.done ? <CheckCircle2 className="size-4 text-positive" /> : <Circle className="size-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => openDrawer({ kind: 'goal', mode: 'edit', id: g.id })}
                  className={cn(
                    'min-w-0 flex-1 truncate text-left text-[12.5px]',
                    g.done ? 'text-muted line-through' : 'text-ink',
                  )}
                >
                  {g.text}
                </button>
                <Target className="size-3.5 shrink-0 text-muted/60" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
