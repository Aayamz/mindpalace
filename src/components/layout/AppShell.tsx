import { Fragment, useRef, useState, type ReactNode } from 'react'
import { Drawer as DrawerPrimitive } from 'vaul'
import {
  Bell,
  Brain,
  Columns3,
  Command,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Orbit,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useApp } from '@/context/app-context'
import { AGENT_ORDER, agentLabel } from '@/lib/agents'
import { cn } from '@/lib/utils'
import { HubStatusBadge, PresenceBadge, StatusDot } from '@/components/shared/Status'
import type { ViewKey } from '@/types/domain'

const NAV_ITEMS: Array<{ view: ViewKey; label: string; icon: typeof LayoutDashboard }> = [
  { view: 'overview', label: 'Overview', icon: LayoutDashboard },
  { view: 'sphere', label: 'Mind sphere', icon: Orbit },
  { view: 'memory', label: 'Unified memory', icon: Brain },
  { view: 'pipeline', label: 'Pipeline & approvals', icon: Columns3 },
  { view: 'prospects', label: 'Prospects', icon: Users },
  { view: 'talk', label: 'Agent talk', icon: MessageSquare },
  { view: 'activity', label: 'Agent activity', icon: Bell },
]

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/35 bg-surface-2 font-mono text-[15px] font-bold text-ink">
        a<span className="text-primary">.</span>
      </div>
      <div className="min-w-0">
        <p className="text-[14px] font-semibold leading-tight tracking-[-0.02em] text-ink">MindPalace</p>
        <p className="truncate font-mono text-[9.5px] font-medium uppercase tracking-[0.09em] text-muted">
          Command Center
        </p>
      </div>
    </div>
  )
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { view, navigate, state } = useApp()
  const navRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState({ top: 0, height: 36, opacity: 0 })

  const activeMem = state.memoryEntries.filter(e => !e.deletedAt && e.status === 'active').length
  const pendingApprovals = state.approvals.filter(a => a.status === 'pending').length
  const queuedMsgs = state.messages.filter(m => m.status === 'queued').length

  const counts: Partial<Record<ViewKey, { value: number; alert?: boolean }>> = {
    memory: { value: activeMem },
    pipeline: { value: pendingApprovals, alert: pendingApprovals > 0 },
    prospects: { value: state.prospects.length },
    talk: { value: queuedMsgs },
  }

  return (
    <nav
      ref={navRef}
      aria-label="Primary navigation"
      onMouseLeave={() => setHover(h => ({ ...h, opacity: 0 }))}
      className="relative space-y-0.5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 rounded-lg bg-surface-2/90 transition-all duration-200 ease-out"
        style={{ transform: `translate3d(0, ${hover.top}px, 0)`, height: hover.height, opacity: hover.opacity }}
      />
      {NAV_ITEMS.map(item => {
        const Icon = item.icon
        const active = view === item.view
        const badge = counts[item.view]
        return (
          <button
            key={item.view}
            type="button"
            aria-current={active ? 'page' : undefined}
            onMouseEnter={e => {
              const parent = navRef.current?.getBoundingClientRect()
              const rect = e.currentTarget.getBoundingClientRect()
              if (parent) setHover({ top: rect.top - parent.top, height: rect.height, opacity: 1 })
            }}
            onClick={() => {
              navigate(item.view)
              onNavigate?.()
            }}
            className={cn(
              'relative z-10 flex min-h-11 w-full touch-manipulation items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-colors lg:min-h-0 lg:py-2 lg:text-[13px]',
              active ? 'bg-surface-2 text-ink shadow-[inset_2px_0_0_var(--primary)]' : 'text-muted hover:text-ink',
            )}
          >
            <Icon className={cn('size-4 shrink-0', active && 'text-primary')} />
            <span className="truncate">{item.label}</span>
            {badge && badge.value > 0 ? (
              <span
                className={cn(
                  'ml-auto rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular leading-none',
                  badge.alert ? 'bg-primary-soft text-primary' : 'bg-surface-3/80 text-muted',
                )}
              >
                {badge.value}
              </span>
            ) : null}
          </button>
        )
      })}
    </nav>
  )
}

function SidebarAgents() {
  const { presence, openSphereForAgent } = useApp()
  return (
    <div className="mt-5 border-t border-line px-1 pt-3.5">
      <p className="px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Agents</p>
      <ul className="mt-1.5 space-y-0.5">
        {AGENT_ORDER.map(id => (
          <li key={id}>
            <button
              type="button"
              onClick={() => openSphereForAgent(id)}
              title={`Open ${agentLabel(id)} in the Mind Sphere`}
              className="flex min-h-10 w-full touch-manipulation items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] text-ink transition-colors hover:bg-surface-2 lg:min-h-0 lg:py-1.5 lg:text-[12px]"
            >
              <span className="truncate">{agentLabel(id)}</span>
              <PresenceBadge state={presence[id]} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SidebarFooter({ onOpenHub }: { onOpenHub?: () => void }) {
  const { hubStatus, hubUrl, openDrawer } = useApp()
  const hubLabel = !hubUrl.trim() ? 'Hub not set' : /^https:/i.test(hubUrl) || hubUrl.includes('workers.dev') ? 'Cloud Hub' : 'Local Bridge'
  return (
    <div className="mt-auto shrink-0 space-y-2.5 border-t border-line bg-sidebar p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-2 text-[11px] text-muted">
        <ShieldCheck className="size-3.5 shrink-0 text-primary" />
        <span className="leading-snug">Exact-word approval gate is active</span>
      </div>
      <button
        type="button"
        title={hubStatus.msg}
        aria-label={`Hub settings — ${hubStatus.msg}`}
        onClick={() => {
          onOpenHub?.()
          openDrawer({ kind: 'hub', mode: 'edit' })
        }}
        className="flex min-h-11 w-full touch-manipulation items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-2 text-[11.5px] text-muted transition-colors hover:border-line-strong hover:text-ink lg:min-h-0"
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          <Settings2 className="size-3.5 shrink-0" />
          <span className="truncate">{hubLabel}</span>
        </span>
        <HubStatusBadge kind={hubStatus.kind} />
      </button>
    </div>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { setCmdOpen, openDrawer, presence, hubStatus, syncMemory, syncStatus } = useApp()
  const [mobileOpen, setMobileOpen] = useState(false)
  const onlineCount = AGENT_ORDER.filter(id => presence[id] === 'online').length
  const hubTone: 'positive' | 'gold' | 'muted' | 'danger' =
    hubStatus.kind === 'online'
      ? 'positive'
      : hubStatus.kind === 'checking'
        ? 'gold'
        : hubStatus.kind === 'unconfigured' || hubStatus.kind === 'unknown'
          ? 'muted'
          : 'danger'
  const mobileStatusLabel =
    hubStatus.kind === 'online'
      ? `${onlineCount}/4 agents online`
      : hubStatus.kind === 'checking'
        ? 'Checking hub…'
        : hubStatus.kind === 'unconfigured'
          ? 'Hub not set'
          : hubStatus.kind === 'unknown'
            ? 'Hub status'
            : hubStatus.kind === 'blocked'
              ? 'Hub blocked'
              : 'Hub unreachable'

  return (
    <div className="flex min-h-dvh bg-bg text-ink">
      <aside className="sticky top-0 hidden h-dvh w-[238px] shrink-0 flex-col border-r border-line bg-sidebar lg:flex">
        <div className="border-b border-line px-4 py-4">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <SidebarNav />
          <SidebarAgents />
        </div>
        <SidebarFooter />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-[var(--z-sticky)] flex h-14 items-center gap-2 border-b border-line bg-bg/90 px-3 backdrop-blur-md sm:gap-3 sm:px-4 lg:px-6">
          <button
            type="button"
            aria-label="Open navigation"
            aria-haspopup="dialog"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="flex size-10 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-ink lg:hidden"
          >
            <Menu className="size-4" />
          </button>

          <div className="hidden items-center gap-2 lg:flex">
            {AGENT_ORDER.map((id, idx) => (
              <Fragment key={id}>
                {idx > 0 && <span className="mx-0.5 text-line-strong">·</span>}
                <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted">{agentLabel(id)}</span>
                <PresenceBadge state={presence[id]} />
              </Fragment>
            ))}
          </div>
          <button
            type="button"
            onClick={() => openDrawer({ kind: 'hub', mode: 'edit' })}
            title={hubStatus.msg}
            aria-label={`${mobileStatusLabel}. ${hubStatus.msg}. Open Hub settings.`}
            className="flex h-10 min-w-0 touch-manipulation items-center gap-1.5 rounded-lg px-1 text-left font-mono text-[10px] uppercase tracking-[0.08em] text-muted transition-colors hover:text-ink lg:hidden"
          >
            <StatusDot tone={hubTone} pulse={hubStatus.kind === 'checking'} />
            <span className="truncate">{mobileStatusLabel}</span>
          </button>

          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => void syncMemory()}
              disabled={syncStatus.kind === 'syncing'}
              aria-label={syncStatus.kind === 'syncing' ? 'Syncing memory' : 'Sync memory'}
              title="Sync memory"
              className="inline-flex h-10 w-10 touch-manipulation items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-0 text-[12px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-2 disabled:opacity-50 sm:h-8 sm:w-auto sm:px-2.5"
            >
              <RefreshCw className={cn('size-4 text-primary sm:size-3.5', syncStatus.kind === 'syncing' && 'animate-spin')} />
              <span className="hidden sm:inline">{syncStatus.kind === 'syncing' ? 'Syncing…' : 'Sync'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Search records and actions"
              title="Search records and actions"
              className="inline-flex h-10 w-10 touch-manipulation items-center justify-center gap-2 rounded-lg border border-line bg-surface px-0 text-[12px] text-muted transition-colors hover:border-line-strong hover:text-ink sm:h-8 sm:w-auto sm:px-2.5"
            >
              <Command className="size-4 sm:size-3.5" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden rounded border border-line bg-surface-2 px-1 py-0.5 font-mono text-[10px] text-muted sm:inline">⌘K</kbd>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 sm:px-4 lg:px-6 lg:pb-6 lg:pt-6">{children}</main>
      </div>

      <DrawerPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen} direction="left">
        <DrawerPrimitive.Portal>
          <DrawerPrimitive.Overlay className="dialog-overlay fixed inset-0 z-[var(--z-backdrop)] bg-black/60 backdrop-blur-[2px]" />
          <DrawerPrimitive.Content className="fixed inset-y-0 left-0 z-[var(--z-modal)] flex w-[min(280px,85vw)] flex-col overflow-hidden border-r border-line bg-sidebar shadow-popover focus:outline-none">
            <DrawerPrimitive.Title className="sr-only">Navigation</DrawerPrimitive.Title>
            <DrawerPrimitive.Description className="sr-only">
              Primary navigation and agent shortcuts
            </DrawerPrimitive.Description>
            <div className="shrink-0 border-b border-line px-4 py-4">
              <Brand />
            </div>
            <div className="subtle-scrollbar min-h-0 flex-1 overflow-y-auto px-3 py-4">
              <SidebarNav onNavigate={() => setMobileOpen(false)} />
              <SidebarAgents />
            </div>
            <SidebarFooter onOpenHub={() => setMobileOpen(false)} />
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Portal>
      </DrawerPrimitive.Root>
    </div>
  )
}
