import { useMemo, useRef, useState } from 'react'
import {
  Brain,
  Copy,
  Download,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import { EntityContextMenu } from '@/components/EntityContextMenu'
import { EmptyState, PageHeader } from '@/components/shared/Page'
import { MemoryStatusBadge, ScopeBadge } from '@/components/shared/Status'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useApp } from '@/context/app-context'
import { buildMuseBrief } from '@/lib/hubClient'
import { cn, copyText, formatRelativeTime } from '@/lib/utils'
import type { MemoryScope, MemoryStatus } from '@/types/domain'

export function MemoryPage() {
  const {
    state,
    openDrawer,
    syncMemory,
    syncStatus,
    exportMemoryPacket,
    importPacket,
    upsertMemory,
    setMemoryStatus,
  } = useApp()

  const [query, setQuery] = useState('')
  const [scopeFilter, setScopeFilter] = useState<'all' | MemoryScope>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | MemoryStatus>('active')
  const [sourceFilter, setSourceFilter] = useState<string>('all')
  const fileRef = useRef<HTMLInputElement>(null)

  const liveEntries = useMemo(() => state.memoryEntries.filter(e => !e.deletedAt), [state.memoryEntries])

  const sources = useMemo(() => {
    const names = new Set(liveEntries.map(e => e.source))
    return ['all', ...[...names].sort((a, b) => a.localeCompare(b))]
  }, [liveEntries])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return liveEntries
      .filter(e => (statusFilter === 'all' ? true : e.status === statusFilter))
      .filter(e => (scopeFilter === 'all' ? true : e.scope === scopeFilter))
      .filter(e => (sourceFilter === 'all' ? true : e.source === sourceFilter))
      .filter(e => (!q ? true : `${e.source} ${e.scope} ${e.text}`.toLowerCase().includes(q)))
  }, [liveEntries, query, scopeFilter, statusFilter, sourceFilter])

  const handleCopyMuseBrief = () => {
    const active = state.memoryEntries.filter(e => !e.deletedAt && e.status === 'active')
    const brief = buildMuseBrief(active, state.approvals)
    void copyText(brief, 'Copied Muse sync brief to clipboard')
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Unified Memory"
        description="Conflict-safe LWW memory across Muse, Instinct, Antigravity, and OpenCode (ECC). Right-click any row to promote, verify, archive, or delete."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleCopyMuseBrief}>
              <Copy className="size-3.5" /> Copy for Muse
            </Button>
            <Button variant="outline" size="sm" onClick={exportMemoryPacket}>
              <Download className="size-3.5" /> Export Packet
            </Button>
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="size-3.5" /> Import
            </Button>
            <Button variant="outline" size="sm" onClick={() => void syncMemory()} disabled={syncStatus.kind === 'syncing'}>
              <RefreshCw className={cn('size-3.5', syncStatus.kind === 'syncing' && 'animate-spin')} />
              Sync Hub
            </Button>
            <Button size="sm" onClick={() => openDrawer({ kind: 'memory', mode: 'new' })}>
              <Plus className="size-3.5" /> Add Memory
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              hidden
              onChange={e => {
                const file = e.target.files?.[0]
                if (file) void importPacket(file)
                e.target.value = ''
              }}
            />
          </>
        }
      />

      {/* Sync status banner */}
      {syncStatus.msg && (
        <div
          role={syncStatus.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'rounded-xl border px-4 py-2.5 text-[12.5px]',
            syncStatus.kind === 'error'
              ? 'border-danger/35 bg-danger-soft text-danger'
              : syncStatus.kind === 'ok'
                ? 'border-positive/30 bg-positive-soft text-positive'
                : 'border-line bg-surface text-muted',
          )}
        >
          {syncStatus.msg}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="space-y-3 rounded-xl border border-line bg-surface p-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
            <Input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search memory entries, sources, rules…"
              className="pl-8"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-muted">Status</span>
            {(['active', 'superseded', 'archived', 'all'] as const).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={cn(
                  'tap-pill touch-manipulation rounded-full border px-3 font-mono text-[11px] uppercase transition-colors sm:px-2.5 sm:py-1 sm:text-[10.5px]',
                  statusFilter === st
                    ? 'border-line-strong bg-surface-3 text-ink'
                    : 'border-line bg-surface-2 text-muted hover:text-ink',
                )}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-line pt-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-muted">Scope</span>
            {(['all', 'global', 'selling', 'video', 'project', 'code'] as const).map(sc => (
              <button
                key={sc}
                type="button"
                onClick={() => setScopeFilter(sc)}
                className={cn(
                  'tap-pill touch-manipulation rounded-full border px-3 font-mono text-[11px] uppercase transition-colors sm:px-2.5 sm:py-1 sm:text-[10.5px]',
                  scopeFilter === sc
                    ? 'border-primary/40 bg-primary-soft text-primary'
                    : 'border-line bg-surface-2 text-muted hover:text-ink',
                )}
              >
                {sc}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-muted">Source</span>
            {sources.map(src => {
              const count = src === 'all' ? liveEntries.length : liveEntries.filter(e => e.source === src).length
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSourceFilter(src)}
                  className={cn(
                    'tap-pill touch-manipulation rounded-full border px-3 font-mono text-[11px] transition-colors sm:px-2.5 sm:py-1 sm:text-[10.5px]',
                    sourceFilter === src
                      ? 'border-primary/40 bg-primary-soft text-primary'
                      : 'border-line bg-surface-2 text-muted hover:text-ink',
                  )}
                >
                  {src === 'all' ? 'all sources' : src}
                  <span className="ml-1.5 opacity-60">{count}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Memory Table */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Brain />}
            title="No memory entries match"
            description="Adjust your filters or add a new memory rule."
            action={
              <Button size="sm" onClick={() => openDrawer({ kind: 'memory', mode: 'new' })}>
                <Plus className="size-3.5" /> Add Memory
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {filtered.map(entry => (
              <EntityContextMenu key={entry.id} entity={{ kind: 'memory', item: entry }}>
                <div
                  onClick={() => openDrawer({ kind: 'memory', mode: 'detail', id: entry.id })}
                  className="group flex cursor-pointer flex-col gap-2 px-3.5 py-3 transition-colors hover:bg-surface-2/60 sm:flex-row sm:items-center sm:justify-between sm:px-4"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-line bg-surface-2 px-2 py-0.5 font-mono text-[10px] font-semibold text-ink">
                        {entry.source}
                      </span>
                      <ScopeBadge scope={entry.scope} />
                      <MemoryStatusBadge status={entry.status} />
                      {entry.trust === 'verified' && (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-positive">
                          <ShieldCheck className="size-3" /> verified
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-muted tabular">
                        {Math.round(entry.confidence * 100)}%
                      </span>
                    </div>
                    <p className="text-[13px] leading-relaxed text-ink">{entry.text}</p>
                  </div>

                  <div
                    className="flex shrink-0 flex-wrap items-center gap-2 sm:pl-4"
                    onClick={e => e.stopPropagation()}
                  >
                    <span className="font-mono text-[10.5px] text-muted">
                      {formatRelativeTime(entry.updatedAt)}
                    </span>
                    {entry.scope !== 'global' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="opacity-70 group-hover:opacity-100"
                        onClick={() => upsertMemory({ ...entry, scope: 'global', trust: 'verified' })}
                      >
                        Promote
                      </Button>
                    )}
                    {entry.status === 'active' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="opacity-70 group-hover:opacity-100"
                        onClick={() => setMemoryStatus(entry.id, 'archived')}
                      >
                        Archive
                      </Button>
                    )}
                  </div>
                </div>
              </EntityContextMenu>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
