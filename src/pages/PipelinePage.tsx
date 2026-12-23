import { useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  FileText,
  GripVertical,
  Lock,
  MoreHorizontal,
  Plus,
  Send,
  ShieldCheck,
} from 'lucide-react'
import { EntityContextMenu } from '@/components/EntityContextMenu'
import { EmptyState, PageHeader, SectionHeader } from '@/components/shared/Page'
import { ApprovalStatusBadge, PriorityBadge } from '@/components/shared/Status'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useApp } from '@/context/app-context'
import { isTaskLockedByApproval, linkedApprovalForTask } from '@/lib/pipeline'
import { cn } from '@/lib/utils'
import type { TaskColumn } from '@/types/domain'

const COLUMNS: Array<{ key: TaskColumn; label: string; note: string }> = [
  { key: 'queued', label: 'Queued', note: 'Ready to start' },
  { key: 'approval', label: 'Needs Approval', note: 'Blocked on exact words' },
  { key: 'active', label: 'Active', note: 'In progress' },
  { key: 'done', label: 'Done', note: 'Completed' },
]

export function PipelinePage() {
  const {
    state,
    openDrawer,
    moveTaskColumn,
    approveDraft,
    markApprovalSent,
  } = useApp()

  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<TaskColumn | null>(null)

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Pipeline & Exact-Word Approvals"
        description="Drag tasks across stages. Tasks linked to an unapproved draft cannot move to Done."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => openDrawer({ kind: 'approval', mode: 'new' })}>
              <Plus className="size-3.5" /> New Draft
            </Button>
            <Button size="sm" onClick={() => openDrawer({ kind: 'task', mode: 'new' })}>
              <Plus className="size-3.5" /> New Task
            </Button>
          </>
        }
      />

      {/* Approvals Inbox */}
      <section
        id="approvals-inbox"
        tabIndex={-1}
        aria-label="Exact-word approval inbox"
        className="scroll-mt-4 overflow-hidden rounded-xl border border-line bg-surface outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <SectionHeader
          title="Exact-Word Approval Inbox"
          note="Click any draft to inspect exact wording, edit, or sign off"
        />
        {state.approvals.length === 0 ? (
          <div className="border-t border-line">
            <EmptyState
              icon={<FileText />}
              title="No approval drafts yet"
              description="Create a draft to capture exact wording, route it to the right channel, and sign off before anything is sent."
              action={
                <Button size="sm" onClick={() => openDrawer({ kind: 'approval', mode: 'new' })}>
                  <Plus className="size-3.5" /> Create draft
                </Button>
              }
            />
          </div>
        ) : (
        <div className="grid grid-cols-1 divide-y divide-line border-t border-line md:grid-cols-2 md:divide-x md:divide-y-0">
          {state.approvals.map(apr => (
            <EntityContextMenu key={apr.id} entity={{ kind: 'approval', item: apr }}>
              <div
                onClick={() => openDrawer({ kind: 'approval', mode: 'detail', id: apr.id })}
                className={cn(
                  'flex cursor-pointer flex-col justify-between gap-3 p-3.5 transition-colors hover:bg-surface-2/60 sm:p-4',
                  apr.status === 'pending' && 'bg-danger-soft/30',
                )}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13.5px] font-semibold text-ink">{apr.title}</span>
                    <ApprovalStatusBadge status={apr.status} />
                  </div>
                  <p className="line-clamp-3 text-[12px] leading-relaxed text-muted">{apr.draftText}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1" onClick={e => e.stopPropagation()}>
                  <span className="font-mono text-[10.5px] uppercase text-muted">{apr.channel}</span>
                  <div className="flex items-center gap-1.5">
                    {apr.status === 'pending' && (
                      <Button size="sm" onClick={() => approveDraft(apr.id)}>
                        <ShieldCheck className="size-3.5" /> Approve exact words
                      </Button>
                    )}
                    {apr.status === 'approved' && (
                      <Button size="sm" variant="outline" onClick={() => markApprovalSent(apr.id)}>
                        <Send className="size-3.5" /> Mark sent
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </EntityContextMenu>
          ))}
        </div>
        )}
      </section>

      {/* 4-column Kanban */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map(col => {
          const items = state.tasks.filter(t => t.column === col.key)
          return (
            <section
              key={col.key}
              onDragOver={e => {
                e.preventDefault()
                setOverCol(col.key)
              }}
              onDragLeave={() => setOverCol(null)}
              onDrop={e => {
                e.preventDefault()
                setOverCol(null)
                if (draggedId) {
                  moveTaskColumn(draggedId, col.key)
                  setDraggedId(null)
                }
              }}
              className={cn(
                'flex min-h-0 flex-col rounded-xl border bg-surface transition-colors md:min-h-[380px]',
                overCol === col.key ? 'border-primary/60 bg-surface-2/50' : 'border-line',
              )}
            >
              <div className="flex items-center justify-between border-b border-line px-3.5 py-3">
                <div>
                  <h3 className="text-[13px] font-semibold text-ink">{col.label}</h3>
                  <p className="text-[11px] text-muted">{col.note}</p>
                </div>
                <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-[10.5px] text-muted tabular">
                  {items.length}
                </span>
              </div>

              <div className="flex-1 space-y-2 p-2.5">
                {items.map(task => {
                  const linkedApr = linkedApprovalForTask(task, state.approvals)
                  const isLocked = isTaskLockedByApproval(linkedApr)

                  return (
                    <EntityContextMenu key={task.id} entity={{ kind: 'task', item: task }}>
                      <div
                        draggable
                        onDragStart={() => setDraggedId(task.id)}
                        onDragEnd={() => {
                          setDraggedId(null)
                          setOverCol(null)
                        }}
                        onClick={() => openDrawer({ kind: 'task', mode: 'detail', id: task.id })}
                        className={cn(
                          'cursor-pointer rounded-xl border border-line bg-surface-2/60 p-3 transition-colors hover:border-line-strong hover:bg-surface-2',
                          isLocked && 'beam-card',
                        )}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <GripVertical className="size-3.5 text-muted/60" />
                            <PriorityBadge priority={task.priority} />
                          </div>
                          <div className="flex items-center gap-1">
                            {isLocked ? (
                              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-danger">
                                <Lock className="size-3" /> locked
                              </span>
                            ) : task.done ? (
                              <CheckCircle2 className="size-3.5 text-positive" />
                            ) : null}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Move "${task.text}" to another column`}
                                  title="Move to…"
                                  onClick={event => event.stopPropagation()}
                                  className="h-10 w-10 touch-manipulation rounded-lg text-muted hover:text-ink data-[state=open]:bg-surface-3 data-[state=open]:text-ink sm:h-8 sm:w-8"
                                >
                                  <MoreHorizontal className="size-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                onClick={event => event.stopPropagation()}
                              >
                                <DropdownMenuLabel>Move to…</DropdownMenuLabel>
                                {COLUMNS.map(colOption => {
                                  const isCurrent = task.column === colOption.key
                                  return (
                                    <DropdownMenuItem
                                      key={colOption.key}
                                      disabled={isCurrent}
                                      onSelect={() => {
                                        if (!isCurrent) moveTaskColumn(task.id, colOption.key)
                                      }}
                                    >
                                      <span className="flex size-3.5 items-center justify-center">
                                        {isCurrent ? <Check className="size-3.5 text-primary" /> : null}
                                      </span>
                                      {colOption.label}
                                    </DropdownMenuItem>
                                  )
                                })}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </div>
                        <p className={cn('text-[12.5px] leading-snug text-ink', task.done && 'line-through opacity-60')}>
                          {task.text}
                        </p>
                        {linkedApr && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[9.5px] uppercase tracking-wider text-muted">Draft</span>
                            <ApprovalStatusBadge status={linkedApr.status} />
                            <button
                              type="button"
                              onClick={event => {
                                event.stopPropagation()
                                openDrawer({ kind: 'approval', mode: 'detail', id: linkedApr.id })
                              }}
                              className="tap-pill touch-manipulation gap-0.5 rounded-md px-2 text-[11px] font-medium text-primary transition-colors hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:px-1 sm:py-0.5 sm:text-[10.5px]"
                              aria-label={`Open linked draft ${linkedApr.title}`}
                            >
                              View draft <ArrowUpRight className="size-3" />
                            </button>
                          </div>
                        )}
                        <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-muted">
                          <span>{task.when}</span>
                          <span>{task.owner}</span>
                        </div>
                      </div>
                    </EntityContextMenu>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
