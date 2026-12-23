import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { toast } from 'sonner'
import { Bell, Check, Clock3, FileText, ListTodo, MessageSquareText, RefreshCw } from 'lucide-react'
import { PageHeader, SectionHeader } from '@/components/shared/Page'
import { Button } from '@/components/ui/button'
import { useApp } from '@/context/app-context'
import { isHubActivityPage } from '@/lib/activity'
import {
  ACTIVITY_FILTERS,
  activityFilterForShortcut,
  countUnreadSubmissions,
  filterActivityEvents,
  isCompleteSubmission,
  isImportedSubmission,
  payloadText,
  tabIndexForKey,
  type ActivityFilter,
} from '@/lib/activityFeed'
import { hubClient } from '@/lib/hubClient'
import { cn, shortTime } from '@/lib/utils'
import type { AgentId, HubActivityEvent } from '@/types/domain'

const OWNER_BY_SOURCE: Record<string, AgentId> = {
  Muse: 'jarvis',
  Antigravity: 'antigravity',
  OpenCode: 'opencode',
  Instinct: 'instinct',
}

const EMPTY_EVENTS: HubActivityEvent[] = []

const KBD_CLASS = 'rounded border border-line bg-surface-2 px-1 py-0.5 font-mono text-[10px] leading-none text-muted'

function eventIcon(event: HubActivityEvent) {
  if (event.type === 'work.submitted') {
    const kind = event.payload.kind
    return kind === 'task' ? ListTodo : kind === 'draft' ? FileText : MessageSquareText
  }
  if (event.type.startsWith('approval.')) return FileText
  return Check
}

export function ActivityPage() {
  const { state, hubUrl, hubToken, upsertTask, upsertApproval, upsertMemory } = useApp()
  const [feed, setFeed] = useState<{ hubUrl: string; events: HubActivityEvent[] }>({ hubUrl: '', events: [] })
  const events = feed.hubUrl === hubUrl ? feed.events : EMPTY_EVENTS
  const [status, setStatus] = useState<{ hubUrl: string; kind: 'ready' | 'offline' } | null>(null)
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState<ActivityFilter>('all')
  const cursorRef = useRef<number | undefined>(undefined)
  const requestGenerationRef = useRef(0)
  const activeRequestRef = useRef<{ hubUrl: string; hubToken: string; id: symbol } | null>(null)
  const processingRef = useRef(new Set<string>())
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const viewStatus = !hubUrl.trim() ? 'offline' : status?.hubUrl === hubUrl ? status.kind : 'loading'

  const imported = useMemo(
    () => ({
      taskIds: new Set(state.tasks.map(task => task.id)),
      approvalIds: new Set(state.approvals.map(item => item.id)),
      memoryIds: new Set(state.memoryEntries.map(item => item.id)),
    }),
    [state.tasks, state.approvals, state.memoryEntries],
  )

  const visibleEvents = useMemo(() => [...filterActivityEvents(events, filter)].reverse(), [events, filter])
  const unreadCount = useMemo(() => countUnreadSubmissions(events, imported), [events, imported])
  const activeFilterLabel = ACTIVITY_FILTERS.find(item => item.id === filter)?.label ?? 'All'

  const refresh = useCallback(async (initial = false) => {
    if (!hubUrl.trim()) return
    const active = activeRequestRef.current
    if (active?.hubUrl === hubUrl && active.hubToken === hubToken) return

    const requestId = Symbol('activity-request')
    const generation = ++requestGenerationRef.current
    activeRequestRef.current = { hubUrl, hubToken, id: requestId }
    const cursor = initial ? undefined : cursorRef.current
    try {
      const result = await hubClient.pullActivity(hubUrl, hubToken, cursor)
      if (generation !== requestGenerationRef.current) return
      const page = result.data
      if (!result.ok || !isHubActivityPage(page)) {
        setStatus({ hubUrl, kind: 'offline' })
        return
      }
      const incoming = page.events
      const ordered = incoming.every(
        (event, index) =>
          (cursor === undefined || event.cursor > cursor) &&
          event.cursor <= page.nextCursor &&
          (index === 0 || event.cursor > incoming[index - 1].cursor),
      )
      if (!ordered || (cursor !== undefined && page.nextCursor < cursor)) {
        setStatus({ hubUrl, kind: 'offline' })
        return
      }

      cursorRef.current = page.nextCursor
      setFeed(previous => {
        const existingEvents = previous.hubUrl === hubUrl ? previous.events : []
        const byId = new Map(existingEvents.map(event => [event.id, event]))
        for (const event of incoming) byId.set(event.id, event)
        return {
          hubUrl,
          events: [...byId.values()].sort((a, b) => a.cursor - b.cursor).slice(-100),
        }
      })
      setStatus({ hubUrl, kind: 'ready' })
    } catch {
      if (generation === requestGenerationRef.current) setStatus({ hubUrl, kind: 'offline' })
    } finally {
      if (activeRequestRef.current?.id === requestId) activeRequestRef.current = null
    }
  }, [hubUrl, hubToken])

  useEffect(() => {
    cursorRef.current = undefined
    const initialRequest = window.setTimeout(() => void refresh(true), 0)
    const timer = window.setInterval(() => void refresh(false), 15000)
    return () => {
      window.clearTimeout(initialRequest)
      window.clearInterval(timer)
    }
  }, [refresh])

  // Page-level keyboard shortcuts: 1–4 switch filters, R refreshes the hub feed.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return
      }
      const shortcutFilter = activityFilterForShortcut(event.key)
      if (shortcutFilter) {
        event.preventDefault()
        setFilter(shortcutFilter)
        return
      }
      if (event.key.toLowerCase() === 'r' && viewStatus !== 'loading' && hubUrl.trim()) {
        event.preventDefault()
        void refresh(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [hubUrl, refresh, viewStatus])

  const selectTab = (nextFilter: ActivityFilter, focusTab = false) => {
    setFilter(nextFilter)
    if (focusTab) {
      const index = ACTIVITY_FILTERS.findIndex(item => item.id === nextFilter)
      tabRefs.current[index]?.focus()
    }
  }

  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const nextIndex = tabIndexForKey(event.key, index, ACTIVITY_FILTERS.length)
    if (nextIndex < 0) return
    event.preventDefault()
    selectTab(ACTIVITY_FILTERS[nextIndex].id, true)
  }

  const acceptSubmission = async (event: HubActivityEvent) => {
    const kind = payloadText(event, 'kind')
    if (!['task', 'draft', 'note'].includes(kind) || processingRef.current.has(event.id)) return
    const title = payloadText(event, 'title').trim()
    const body = payloadText(event, 'body').trim()
    const entityId = event.entityId.trim()
    const source = payloadText(event, 'source') || event.actor
    if (!title || !body || !entityId) return

    processingRef.current.add(event.id)
    setProcessingIds(new Set(processingRef.current))
    try {
      if (kind === 'task') {
        if (state.tasks.some(task => task.id === entityId)) return
        upsertTask({
          id: entityId,
          text: `${title}: ${body}`,
          when: 'Inbox',
          column: 'queued',
          done: false,
          priority: 'medium',
          owner: OWNER_BY_SOURCE[source] || 'aayam',
        })
        return
      }

      if (kind === 'draft') {
        const id = `agent-${entityId}`
        if (state.approvals.some(item => item.id === id)) return
        upsertApproval({
          id,
          title,
          channel: 'agent',
          targetRef: null,
          draftText: body,
          status: 'pending',
        })
        return
      }

      const memoryId = `agent-import-${entityId}`
      if (state.memoryEntries.some(item => item.id === memoryId)) return
      const entry = {
        id: memoryId,
        source,
        scope: 'global' as const,
        text: `${title}\n\n${body}`,
        confidence: 0.7,
        status: 'active' as const,
        trust: 'unreviewed' as const,
        updatedAt: new Date().toISOString(),
      }
      upsertMemory(entry)
      const result = await hubClient.pushMemory(hubUrl, hubToken, [{ ...entry, deletedAt: null }])
      if (!result.ok) toast.error(result.error || 'Saved locally; could not sync this memory to the hub.')
    } finally {
      processingRef.current.delete(event.id)
      setProcessingIds(new Set(processingRef.current))
    }
  }

  const feedNote =
    viewStatus === 'offline'
      ? 'Hub unavailable · updates will appear when it reconnects'
      : filter === 'all'
        ? `${events.length} recent updates`
        : `${visibleEvents.length} of ${events.length} updates · ${activeFilterLabel}`

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Agent activity"
        description="A shared timeline of dashboard task changes and work submitted by your agents. The hub feed refreshes every 15 seconds."
        actions={
          <Button
            variant="outline"
            size="sm"
            aria-keyshortcuts="R"
            onClick={() => void refresh(false)}
            disabled={viewStatus === 'loading' || !hubUrl.trim()}
          >
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        }
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Activity filters"
          aria-orientation="horizontal"
        >
          {ACTIVITY_FILTERS.map((item, index) => {
            const active = filter === item.id
            return (
              <Button
                key={item.id}
                ref={node => {
                  tabRefs.current[index] = node
                }}
                role="tab"
                id={`activity-tab-${item.id}`}
                aria-selected={active}
                aria-controls={`activity-panel-${item.id}`}
                tabIndex={active ? 0 : -1}
                aria-keyshortcuts={String(index + 1)}
                variant="outline"
                size="sm"
                onClick={() => selectTab(item.id)}
                onKeyDown={event => onTabKeyDown(event, index)}
                className={cn(
                  'tap-pill h-7 rounded-full px-3 text-[11px] focus-visible:ring-2 focus-visible:ring-primary/60 sm:px-2.5',
                  active ? 'border-primary/40 bg-surface-2 text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {item.label}
              </Button>
            )
          })}
        </div>
        <div className="flex min-h-7 items-center gap-2 text-[11px] text-muted">
          {unreadCount > 0 ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning-soft px-2 py-0.5 text-[10.5px] font-semibold text-warning"
              title="Pending agent drafts and tasks not added yet"
            >
              <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
              {unreadCount} unread
            </span>
          ) : events.length > 0 && viewStatus === 'ready' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10.5px]">
              All caught up
            </span>
          ) : null}
        </div>
      </div>

      <p className="hidden flex-wrap items-center gap-x-1.5 gap-y-1 text-[10.5px] text-muted sm:flex">
        <span><kbd className={KBD_CLASS}>1</kbd>–<kbd className={KBD_CLASS}>4</kbd> filters</span>
        <span aria-hidden="true">·</span>
        <span><kbd className={KBD_CLASS}>←</kbd>/<kbd className={KBD_CLASS}>→</kbd> move between tabs</span>
        <span aria-hidden="true">·</span>
        <span><kbd className={KBD_CLASS}>R</kbd> refresh</span>
      </p>

      <output className="sr-only" aria-live="polite">
        {viewStatus === 'offline'
          ? 'Hub unavailable. Updates will appear when it reconnects.'
          : `Showing ${visibleEvents.length} ${activeFilterLabel.toLowerCase()} updates. ${unreadCount} unread submissions.`}
      </output>

      <section
        role="tabpanel"
        id={`activity-panel-${filter}`}
        aria-labelledby={`activity-tab-${filter}`}
        tabIndex={0}
        className="overflow-hidden rounded-xl border border-line bg-surface outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <SectionHeader
          title="Shared feed"
          note={feedNote}
          action={<Bell className="size-4 text-primary" />}
        />
        <div className="divide-y divide-line border-t border-line">
          {visibleEvents.length === 0 ? (
            <div className="px-4 py-12 text-center">
              {events.length === 0 ? (
                <>
                  <p className="text-[13px] font-medium text-ink">
                    {viewStatus === 'loading'
                      ? 'Checking the hub…'
                      : viewStatus === 'offline'
                        ? hubUrl.trim()
                          ? 'Can’t reach the hub'
                          : 'Connect a hub to see shared updates'
                        : 'No shared updates yet'}
                  </p>
                  <p className="mt-1 text-[12px] text-muted">
                    {viewStatus === 'offline' && !hubUrl.trim()
                      ? 'Open Hub Settings and enter your local bridge or Cloudflare Hub URL.'
                      : 'Dashboard task changes and agent submissions will show here.'}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[13px] font-medium text-ink">No {activeFilterLabel.toLowerCase()} updates yet</p>
                  <p className="mt-1 text-[12px] text-muted">Try another filter to see the rest of the shared feed.</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => setFilter('all')}>
                    Show all updates
                  </Button>
                </>
              )}
            </div>
          ) : (
            visibleEvents.map(event => {
              const Icon = eventIcon(event)
              const kind = payloadText(event, 'kind')
              const validSubmission = isCompleteSubmission(event)
              const importedSubmission = isImportedSubmission(event, imported)
              return (
                <article key={event.id} className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-start sm:p-4">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-primary">
                    <Icon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="text-[13px] font-medium text-ink">{event.summary}</p>
                      <span className="font-mono text-[10px] text-muted">{shortTime(event.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">From {event.actor}</p>
                    {(event.type === 'work.submitted' || event.type.startsWith('approval.')) && (
                      <div className="mt-3 whitespace-pre-wrap break-words rounded-lg border border-line bg-surface-2/50 p-3 text-[12.5px] leading-relaxed text-ink [overflow-wrap:anywhere]">
                        {payloadText(event, 'body')}
                      </div>
                    )}
                  </div>
                  {event.type === 'work.submitted' &&
                    (validSubmission ? (
                      <Button
                        size="sm"
                        variant={importedSubmission ? 'outline' : 'default'}
                        disabled={importedSubmission || processingIds.has(event.id)}
                        onClick={() => void acceptSubmission(event)}
                      >
                        {importedSubmission ? <Check className="size-3.5" /> : <Clock3 className="size-3.5" />}
                        {importedSubmission
                          ? 'Added'
                          : processingIds.has(event.id)
                            ? 'Adding…'
                            : kind === 'task'
                              ? 'Add task'
                              : kind === 'draft'
                                ? 'Save draft'
                                : 'Save memory'}
                      </Button>
                    ) : (
                      <span className="text-[11px] text-danger">Cannot add: submission is incomplete</span>
                    ))}
                </article>
              )
            })
          )}
        </div>
      </section>
    </div>
  )
}
