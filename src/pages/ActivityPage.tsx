export function ActivityPage() {
  const {
    state,
    hubUrl,
    hubToken,
    upsertTask,
    upsertApproval,
    upsertMemory,
  } = useApp()
  const [feed, setFeed] = useState<{ hubUrl: string; events: HubActivityEvent[] }>({ hubUrl: '', events: [] })
  const events = feed.hubUrl === hubUrl ? feed.events : []
  const [status, setStatus] = useState<{ hubUrl: string; kind: 'ready' | 'offline' } | null>(null)
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set())
  const cursorRef = useRef<number | undefined>(undefined)
  const requestGenerationRef = useRef(0)
  const activeRequestRef = useRef<{ hubUrl: string; hubToken: string; id: symbol } | null>(null)
  const processingRef = useRef(new Set<string>())
  const viewStatus = !hubUrl.trim() ? 'offline' : status?.hubUrl === hubUrl ? status.kind : 'loading'

  // NEW: Filter state
  const [filterTab, setFilterTab] = useState<'all' | 'submissions' | 'approvals' | 'tasks'>('all')
  const filteredEvents = useMemo(() => {
    if (filterTab === 'all') return events
    return events.filter(event => {
      const kind = payloadText(event, 'kind')
      if (filterTab === 'submissions' && kind === 'work.submitted') return true
      if (filterTab === 'approvals' && kind.startsWith('approval.')) return true
      if (filterTab === 'tasks' && kind === 'work.submitted') return true
      return false
    })
  }, [events, filterTab])

  // Compute unread count for badge
  const unreadCount = events.filter(e => (e.kind === 'draft' || e.kind === 'task') && !processingIds.has(e.id)).length

  const refresh = useCallback(async (initial = false) => {
    // ... existing code ...
  }, [hubUrl, hubToken])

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
        upsetApproval({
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
        text: `${title}\\n\\n${body}`,
        confidence: 0.7,
        status: 'active' as const,
        trust: 'unreviewed' as const,
        updatedAt: new Date().toISOString(),
      }
      upsetMemory(entry)
      const result = await hubClient.pushMemory(hubUrl, hubToken, [{ ...entry, deletedAt: null }])
      if (!result.ok) toast.error(result.error || 'Saved locally; could not sync this memory to the hub.')
    } finally {
      processingRef.current.delete(event.id)
      setProcessingIds(new Set(processingRef.current))
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Agent activity"
        description="A shared timeline of dashboard task changes and work submitted by your agents. The hub feed refreshes every 15 seconds."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void refresh(false)} disabled={viewStatus === 'loading' || !hubUrl.trim()}>
              <RefreshCw className="size-3.5" /> Refresh
            </Button>
          </>
        }
      />

      {/* Unread count badge */}
      {events.length > 0 && (
        <div className="flex items-center gap-1 mt-1 text-sm text-muted">
          {unreadCount > 0 && (
            <span className="badge bg-warning rounded-pill px-2 py-1 text-xs font-medium">
              {unreadCount} unread
            </span>
          )}
        </div>
      )}

      {/* NEW: Filter tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between sm:space-x-4 mb-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between sm:space-x-2">
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setFilterTab('all')} 
            className={`px-2.5 py-1 rounded-sm border border-line text-[11px] text-ink ${filterTab === 'all' ? 'bg-surface-2/60' : ''}`}
          >
            All
          </Button>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setFilterTab('submissions')} 
            className={`px-2.5 py-1 rounded-sm border border-line text-[11px] text-ink ${filterTab === 'submissions' ? 'bg-surface-2/60' : ''}`}
          >
            Submissions
          </Button>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setFilterTab('approvals')} 
            className={`px-2.5 py-1 rounded-sm border border-line text-[11px] text-ink ${filterTab === 'approvals' ? 'bg-surface-2/60' : ''}`}
          >
            Approvals
          </Button>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setFilterTab('tasks')} 
            className={`px-2.5 py-1 rounded-sm border border-line text-[11px] text-ink ${filterTab === 'tasks' ? 'bg-surface-2/60' : ''}`}
          >
            Tasks
          </Button>
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <SectionHeader
          title="Shared feed"
          note={viewStatus === 'offline' ? 'Hub unavailable · updates will appear when it reconnects' : `${events.length} recent updates`}
          action={<Bell className="size-4 text-primary" />}
        />
        <div className="divide-y divide-line border-t border-line">
          {events.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-[13px] font-medium text-ink">
                {viewStatus === 'loading'
                  ? 'Checking the hub…'
                  : viewStatus === 'offline'
                    ? hubUrl.trim()
                    : 'Connect a hub to see shared updates'}
              </p>
              <p className="mt-1 text-[12px] text-muted">
                {viewStatus === 'offline' && !hubUrl.trim()
                  ? 'Open Hub Settings and enter your local bridge or Cloudflare Hub URL.'
                  : 'Dashboard task changes and agent submissions will show here.'}
              </p>
            </div>
          ) : (
            [...events].reverse().map(event => {
              const Icon = eventIcon(event)
              const kind = payloadText(event, 'kind')
              const validSubmission = 
                ['task', 'draft', 'note'].includes(kind) && 
                Boolean(event.entityId.trim()) && 
                Boolean(payloadText(event, 'title').trim()) && 
                Boolean(payloadText(event, 'body').trim())

              const imported = 
                (kind === 'task' && state.tasks.some(task => task.id === event.entityId)) ||
                (kind === 'draft' && state.approvals.some(item => item.id === `agent-${event.entityId}`)) ||
                (kind === 'note' && state.memoryEntries.some(item => item.id === `agent-import-${event.entityId}`))

              return (
                <article key={event.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-primary">
                    <Icon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="text-[13px] font-medium text-ink">{event.summary}</p>
                      <span className="font-mono text-[10px] text-muted">{shortTime(event.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">From {event.actor}</p>

                    {/* NEW: Target agent chip for approval events */}
                    {kind === 'approval' && (
                      <div className="mt-1 flex items-center gap-1">
                        <span className="text-[11px] text-muted">For {payloadText(event, 'targetAgent') || 'all agents'}</span>
                      </div>
                    )

                    {event.type === 'work.submitted' || event.type.startsWith('approval.') && (
                      <div className="mt-3 whitespace-pre-wrap break-words rounded-lg border border-line bg-surface-2/50 p-3 text-[12.5px] leading-relaxed text-ink [overflow-wrap:anywhere]">
                        {payloadText(event, 'body')}
                      </div>
                    )

                    {event.type === 'work.submitted' && validSubmission ? (
                      <Button
                        size="sm"
                        variant={imported ? 'outline' : 'default'}
                        disabled={imported || processingIds.has(event.id)}
                        onClick={() => void acceptSubmission(event)}
                      >
                        {imported ? <Check className="size-3.5" /> : <Clock3 className="size-3.5" />}
                        {imported ? 'Added' : processingIds.has(event.id) ? 'Adding…' : 
                          kind === 'task' ? 'Add task' : kind === 'draft' ? 'Save draft' : 'Save memory'}
                      </Button>
                    ) : (
                      <span className="text-[11px] text-danger">Cannot add: submission is incomplete</span>
                    )}
                  </div>
                </article>
              )
            })
          )
        </div>
      </section>
    </div>
  )
}