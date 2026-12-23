import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Edit3,
  Radio,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react'
import { ResponsiveDrawer } from '@/components/ui/drawer'
import { ConnectAgentPanel } from '@/components/ConnectAgentPanel'
import { MeaningSections, TechnicalDetails } from '@/components/shared/Meaning'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  ApprovalStatusBadge,
  HubStatusBadge,
  PriorityBadge,
} from '@/components/shared/Status'
import { useApp } from '@/context/app-context'
import { explainMemory } from '@/lib/explain'
import { isLoopbackHost, isMixedContentBlocked } from '@/lib/hubClient'
import { isTaskLockedByApproval, linkedApprovalForTask, linkedTasksForApproval } from '@/lib/pipeline'
import { copyText, formatRelativeTime, inr } from '@/lib/utils'
import type {
  AgentId,
  ApprovalChannel,
  MemoryScope,
  MemoryStatus,
  MemoryTrust,
  TaskColumn,
} from '@/types/domain'

const selectCls =
  'h-10 w-full rounded-lg border border-line bg-surface-2 px-3 text-base text-ink outline-none focus:border-primary/60 sm:h-9 sm:text-[13px]'

export function EntityDrawer() {
  const {
    state,
    drawer,
    openDrawer,
    closeDrawer,
    hubUrl,
    hubToken,
    hubStatus,
    setHubConfig,
    checkPresence,
    upsertMemory,
    setMemoryStatus,
    deleteMemory,
    upsertApproval,
    approveDraft,
    rejectDraft,
    markApprovalSent,
    deleteApproval,
    upsertTask,
    deleteTask,
    upsertProspect,
    deleteProspect,
    upsertMilestone,
    deleteMilestone,
    upsertGoal,
    deleteGoal,
    updateMoney,
  } = useApp()

  const [form, setForm] = useState<Record<string, string>>({})
  const onLoopbackHost = typeof location === 'undefined' || isLoopbackHost(location.hostname)

  useEffect(() => {
    if (!drawer) return
    if (drawer.kind === 'memory') {
      const m = drawer.id ? state.memoryEntries.find(x => x.id === drawer.id) : undefined
      setForm({
        source: m?.source || 'Muse',
        scope: m?.scope || 'global',
        status: m?.status || 'active',
        trust: m?.trust || 'unreviewed',
        confidence: String(Math.round((m?.confidence ?? 0.9) * 100)),
        text: m?.text || '',
      })
    } else if (drawer.kind === 'approval') {
      const a = drawer.id ? state.approvals.find(x => x.id === drawer.id) : undefined
      setForm({
        title: a?.title || '',
        channel: a?.channel || 'email',
        targetRef: a?.targetRef || '',
        draftText: a?.draftText || '',
      })
    } else if (drawer.kind === 'task') {
      const t = drawer.id ? state.tasks.find(x => x.id === drawer.id) : undefined
      setForm({
        text: t?.text || '',
        when: t?.when || 'today',
        column: t?.column || 'queued',
        priority: t?.priority || 'medium',
        owner: t?.owner || 'aayam',
        approvalId: t?.approvalId || '',
      })
    } else if (drawer.kind === 'prospect') {
      const p = drawer.id ? state.prospects.find(x => x.id === drawer.id) : undefined
      setForm({
        name: p?.name || '',
        tag: p?.tag || '',
        score: String(p?.score ?? 60),
        status: p?.status || 'new',
        offer: p?.offer || 'dashboard',
        note: p?.note || '',
      })
    } else if (drawer.kind === 'milestone') {
      const ms = drawer.id ? state.milestones.find(x => x.id === drawer.id) : undefined
      setForm({ date: ms?.date || '', text: ms?.text || '' })
    } else if (drawer.kind === 'goal') {
      const g = drawer.id ? state.goals.find(x => x.id === drawer.id) : undefined
      setForm({ text: g?.text || '' })
    } else if (drawer.kind === 'money') {
      setForm({
        collected: String(state.money.collected),
        target: String(state.money.target),
        yearCollected: String(state.yearGoal.collected),
      })
    } else if (drawer.kind === 'hub') {
      setForm({ url: hubUrl, token: hubToken })
    }
  }, [drawer, state, hubUrl, hubToken])

  if (!drawer) return null

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  // Detail Records
  const memItem = drawer.kind === 'memory' && drawer.id ? state.memoryEntries.find(x => x.id === drawer.id) : undefined
  const memExplanation = memItem ? explainMemory(memItem) : null
  const aprItem = drawer.kind === 'approval' && drawer.id ? state.approvals.find(x => x.id === drawer.id) : undefined
  const taskItem = drawer.kind === 'task' && drawer.id ? state.tasks.find(x => x.id === drawer.id) : undefined
  const linkedApproval = taskItem ? linkedApprovalForTask(taskItem, state.approvals) : undefined
  const linkedApprovalLocked = isTaskLockedByApproval(linkedApproval)
  const linkedTasks = aprItem ? linkedTasksForApproval(aprItem.id, state.tasks) : []
  const proItem = drawer.kind === 'prospect' && drawer.id ? state.prospects.find(x => x.id === drawer.id) : undefined

  const getTitle = () => {
    switch (drawer.kind) {
      case 'memory':
        return drawer.mode === 'new'
          ? 'New memory entry'
          : drawer.mode === 'edit'
            ? 'Edit memory'
            : memExplanation?.title || 'Memory entry'
      case 'approval':
        return drawer.mode === 'new'
          ? 'New approval draft'
          : drawer.mode === 'edit'
            ? 'Edit approval draft'
            : aprItem?.title || 'Exact-word approval'
      case 'task':
        return drawer.mode === 'new' ? 'New task' : drawer.mode === 'edit' ? 'Edit task' : 'Task details'
      case 'prospect':
        return drawer.mode === 'new'
          ? 'Add prospect'
          : drawer.mode === 'edit'
            ? 'Edit prospect'
            : proItem?.name || 'Prospect'
      case 'milestone':
        return drawer.id ? 'Edit milestone' : 'Add milestone'
      case 'goal':
        return drawer.id ? 'Edit goal' : 'Add goal'
      case 'money':
        return 'Update revenue targets'
      case 'hub':
        return 'Cloud Hub & Bridge Connection'
    }
  }

  const getDesc = () => {
    if (drawer.kind === 'approval') return 'Nothing leaves under Aayam’s name without exact-word approval.'
    if (drawer.kind === 'hub')
      return 'Connect to your Cloudflare Worker + D1 Hub or local bridge, and copy a setup prompt for each agent.'
    if (drawer.kind === 'memory') return 'What this memory is, where it came from, and why it matters.'
    return undefined
  }

  const handleSave = () => {
    if (drawer.kind === 'memory') {
      if (!form.text?.trim()) return
      upsertMemory({
        id: drawer.id,
        source: form.source || 'Muse',
        scope: (form.scope as MemoryScope) || 'global',
        status: (form.status as MemoryStatus) || 'active',
        trust: (form.trust as MemoryTrust) || 'unreviewed',
        confidence: Math.min(1, Math.max(0.1, (Number(form.confidence) || 90) / 100)),
        text: form.text.trim(),
      })
      closeDrawer()
    } else if (drawer.kind === 'approval') {
      if (!form.title?.trim() || !form.draftText?.trim()) return
      const existing = drawer.id ? state.approvals.find(a => a.id === drawer.id) : undefined
      upsertApproval({
        id: drawer.id,
        title: form.title.trim(),
        channel: (form.channel as ApprovalChannel) || 'email',
        targetRef: form.targetRef?.trim() || null,
        draftText: form.draftText.trim(),
        // Editing wording resets approval so exact-word lock stays honest
        status: existing && existing.draftText === form.draftText.trim() ? existing.status : 'pending',
        approvedAt: existing && existing.draftText === form.draftText.trim() ? existing.approvedAt : null,
      })
      closeDrawer()
    } else if (drawer.kind === 'task') {
      if (!form.text?.trim()) return
      const col = (form.column as TaskColumn) || 'queued'
      upsertTask({
        id: drawer.id,
        text: form.text.trim(),
        when: form.when || 'today',
        column: col,
        done: col === 'done',
        priority: (form.priority as 'low' | 'medium' | 'high') || 'medium',
        owner: (form.owner as AgentId | 'aayam') || 'aayam',
        approvalId: form.approvalId || null,
      })
      closeDrawer()
    } else if (drawer.kind === 'prospect') {
      if (!form.name?.trim()) return
      upsertProspect({
        id: drawer.id,
        name: form.name.trim(),
        tag: form.tag?.trim() || 'Lead',
        score: Number(form.score) || 50,
        status: form.status?.trim() || 'new',
        offer: form.offer || 'dashboard',
        note: form.note?.trim() || undefined,
      })
      closeDrawer()
    } else if (drawer.kind === 'milestone') {
      if (!form.date?.trim() || !form.text?.trim()) return
      upsertMilestone({ id: drawer.id, date: form.date.trim(), text: form.text.trim() })
      closeDrawer()
    } else if (drawer.kind === 'goal') {
      if (!form.text?.trim()) return
      upsertGoal({
        id: drawer.id,
        text: form.text.trim(),
        done: drawer.id ? state.goals.find(g => g.id === drawer.id)?.done ?? false : false,
      })
      closeDrawer()
    } else if (drawer.kind === 'money') {
      updateMoney(Number(form.collected) || 0, Number(form.target) || state.money.target, Number(form.yearCollected) || 0)
      closeDrawer()
    } else if (drawer.kind === 'hub') {
      setHubConfig(form.url || '', form.token || '')
      void checkPresence(false, { url: form.url || '', token: form.token || '' })
      closeDrawer()
    }
  }

  return (
    <ResponsiveDrawer
      open={Boolean(drawer)}
      onOpenChange={open => {
        if (!open) closeDrawer()
      }}
      title={getTitle()}
      description={getDesc()}
      footer={
        drawer.kind === 'approval' && drawer.mode === 'detail' && aprItem ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-danger-soft hover:text-danger"
              onClick={() => {
                deleteApproval(aprItem.id)
                closeDrawer()
              }}
            >
              <Trash2 className="size-3.5" /> Delete
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => openDrawer({ kind: 'approval', mode: 'edit', id: aprItem.id })}>
                <Edit3 className="size-3.5" /> Edit words
              </Button>
              {aprItem.status === 'pending' && (
                <Button variant="outline" size="sm" onClick={() => rejectDraft(aprItem.id)}>
                  <XCircle className="size-3.5" /> Request edits
                </Button>
              )}
              {aprItem.status !== 'approved' && aprItem.status !== 'sent' ? (
                <Button size="sm" onClick={() => approveDraft(aprItem.id)}>
                  <CheckCircle2 className="size-3.5" /> Approve exact words
                </Button>
              ) : aprItem.status === 'approved' ? (
                <Button size="sm" onClick={() => markApprovalSent(aprItem.id)}>
                  <Send className="size-3.5" /> Mark sent
                </Button>
              ) : null}
            </div>
          </div>
        ) : drawer.kind === 'memory' && drawer.mode === 'detail' && memItem ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-danger-soft hover:text-danger"
              onClick={() => {
                deleteMemory(memItem.id)
                closeDrawer()
              }}
            >
              <Trash2 className="size-3.5" /> Delete
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void copyText(memItem.text, 'Memory copied')}>
                <Copy className="size-3.5" /> Copy
              </Button>
              <Button size="sm" onClick={() => openDrawer({ kind: 'memory', mode: 'edit', id: memItem.id })}>
                <Edit3 className="size-3.5" /> Edit
              </Button>
            </div>
          </div>
        ) : drawer.kind === 'task' && drawer.mode === 'detail' && taskItem ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-danger-soft hover:text-danger"
              onClick={() => {
                deleteTask(taskItem.id)
                closeDrawer()
              }}
            >
              <Trash2 className="size-3.5" /> Delete
            </Button>
            <Button size="sm" onClick={() => openDrawer({ kind: 'task', mode: 'edit', id: taskItem.id })}>
              <Edit3 className="size-3.5" /> Edit task
            </Button>
          </div>
        ) : drawer.kind === 'prospect' && drawer.mode === 'detail' && proItem ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-danger-soft hover:text-danger"
              onClick={() => {
                deleteProspect(proItem.id)
                closeDrawer()
              }}
            >
              <Trash2 className="size-3.5" /> Remove
            </Button>
            <Button size="sm" onClick={() => openDrawer({ kind: 'prospect', mode: 'edit', id: proItem.id })}>
              <Edit3 className="size-3.5" /> Edit prospect
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {drawer.kind === 'milestone' && drawer.id ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-danger hover:bg-danger-soft hover:text-danger"
                onClick={() => {
                  deleteMilestone(drawer.id!)
                  closeDrawer()
                }}
              >
                <Trash2 className="size-3.5" /> Delete
              </Button>
            ) : drawer.kind === 'goal' && drawer.id ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-danger hover:bg-danger-soft hover:text-danger"
                onClick={() => {
                  deleteGoal(drawer.id!)
                  closeDrawer()
                }}
              >
                <Trash2 className="size-3.5" /> Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={closeDrawer}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleSave}>
                <Save className="size-3.5" /> {drawer.kind === 'hub' ? 'Save & Test' : 'Save'}
              </Button>
            </div>
          </div>
        )
      }
    >
      <div className="space-y-4 p-4 sm:p-5">
        {/* MEMORY DETAIL */}
        {drawer.kind === 'memory' && drawer.mode === 'detail' && memItem && memExplanation && (
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-wider text-primary">{memExplanation.eyebrow}</p>
              <h3 className="text-[15px] font-semibold leading-snug text-ink">{memExplanation.title}</h3>
            </div>
            <MeaningSections explanation={memExplanation} />
            <TechnicalDetails details={memExplanation.details} />
            {memItem.text.trim() && memItem.text.replace(/\s+/g, ' ').trim() !== memExplanation.what && (
              <details className="rounded-xl border border-line bg-surface-2/35 px-3 py-2">
                <summary className="cursor-pointer select-none font-mono text-[10px] uppercase tracking-wider text-muted hover:text-ink">
                  Original note
                </summary>
                <p className="mt-2 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-ink [overflow-wrap:anywhere]">{memItem.text}</p>
              </details>
            )}
            <div className="flex flex-wrap gap-2">
              {memItem.scope !== 'global' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => upsertMemory({ ...memItem, scope: 'global', trust: 'verified' })}
                >
                  Promote to global
                </Button>
              )}
              {memItem.trust !== 'verified' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => upsertMemory({ ...memItem, trust: 'verified' })}
                >
                  <ShieldCheck className="size-3.5" /> Verify
                </Button>
              )}
              {memItem.status === 'active' ? (
                <Button variant="outline" size="sm" onClick={() => setMemoryStatus(memItem.id, 'archived')}>
                  Archive
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setMemoryStatus(memItem.id, 'active')}>
                  Restore active
                </Button>
              )}
            </div>
            <p className="font-mono text-[11px] text-muted">Updated {formatRelativeTime(memItem.updatedAt)}</p>
          </div>
        )}

        {/* MEMORY EDIT / NEW */}
        {drawer.kind === 'memory' && drawer.mode !== 'detail' && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Source</Label>
                <Input value={form.source ?? ''} onChange={e => set('source', e.target.value)} placeholder="Muse / ECC / Antigravity" />
              </div>
              <div className="grid gap-1.5">
                <Label>Scope</Label>
                <select className={selectCls} value={form.scope ?? 'global'} onChange={e => set('scope', e.target.value)}>
                  <option value="global">global</option>
                  <option value="selling">selling</option>
                  <option value="video">video</option>
                  <option value="project">project</option>
                  <option value="code">code</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label>Status</Label>
                <select className={selectCls} value={form.status ?? 'active'} onChange={e => set('status', e.target.value)}>
                  <option value="active">active</option>
                  <option value="superseded">superseded</option>
                  <option value="archived">archived</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Trust</Label>
                <select className={selectCls} value={form.trust ?? 'unreviewed'} onChange={e => set('trust', e.target.value)}>
                  <option value="verified">verified</option>
                  <option value="unreviewed">unreviewed</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Confidence %</Label>
                <Input type="number" min={10} max={100} value={form.confidence ?? '90'} onChange={e => set('confidence', e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Memory entry</Label>
              <Textarea rows={5} value={form.text ?? ''} onChange={e => set('text', e.target.value)} placeholder="Fact, constraint, or rule..." />
            </div>
          </div>
        )}

        {/* APPROVAL DETAIL */}
        {drawer.kind === 'approval' && drawer.mode === 'detail' && aprItem && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <ApprovalStatusBadge status={aprItem.status} />
              <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-[10px] uppercase text-muted">
                {aprItem.channel}
              </span>
              {aprItem.approvedAt && (
                <span className="font-mono text-[11px] text-positive">
                  Approved {formatRelativeTime(aprItem.approvedAt)}
                </span>
              )}
            </div>
            <div className="rounded-xl border border-primary/25 bg-surface-2/70 p-3.5 sm:p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-wider text-primary">
                  Exact wording lock
                </span>
                <Button variant="ghost" size="sm" onClick={() => void copyText(aprItem.draftText, 'Exact draft copied')}>
                  <Copy className="size-3.5" /> Copy
                </Button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-ink">
                {aprItem.draftText}
              </pre>
            </div>
            <div className="rounded-xl border border-line bg-surface-2/50 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                Linked tasks · {linkedTasks.length}
              </p>
              {linkedTasks.length === 0 ? (
                <p className="mt-1.5 text-[12px] text-muted">No tasks are linked to this draft yet.</p>
              ) : (
                <div className="mt-2 space-y-1.5">
                  {linkedTasks.map(task => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => openDrawer({ kind: 'task', mode: 'detail', id: task.id })}
                      className="flex min-h-10 w-full touch-manipulation items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-left text-[12px] text-ink transition-colors hover:border-line-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:min-h-0 sm:px-2.5 sm:py-2"
                    >
                      <span className="truncate">{task.text}</span>
                      <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] uppercase text-muted">
                        {task.column}
                        <ArrowUpRight className="size-3" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* APPROVAL EDIT / NEW */}
        {drawer.kind === 'approval' && drawer.mode !== 'detail' && (
          <div className="space-y-3.5">
            <div className="grid gap-1.5">
              <Label>Draft title</Label>
              <Input value={form.title ?? ''} onChange={e => set('title', e.target.value)} placeholder="e.g. Anand Tutorials — Batch 1 cold email" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Channel</Label>
                <select className={selectCls} value={form.channel ?? 'email'} onChange={e => set('channel', e.target.value)}>
                  <option value="email">email</option>
                  <option value="linkedin">linkedin</option>
                  <option value="youtube">youtube</option>
                  <option value="agent">agent</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Linked Prospect ID (optional)</Label>
                <Input value={form.targetRef ?? ''} onChange={e => set('targetRef', e.target.value)} placeholder="p1" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Exact draft wording (editing resets approval)</Label>
              <Textarea rows={7} value={form.draftText ?? ''} onChange={e => set('draftText', e.target.value)} placeholder="Write exact words to approve..." />
            </div>
          </div>
        )}

        {/* TASK DETAIL */}
        {drawer.kind === 'task' && drawer.mode === 'detail' && taskItem && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <PriorityBadge priority={taskItem.priority} />
              <span className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 font-mono text-[10px] uppercase text-muted">
                {taskItem.column}
              </span>
              <span className="font-mono text-[11px] text-muted">{taskItem.when}</span>
            </div>
            <div className="rounded-xl border border-line bg-surface-2/60 p-4 text-[13.5px] leading-relaxed text-ink">
              {taskItem.text}
            </div>
            {linkedApproval ? (
              <div className="rounded-xl border border-line bg-surface-2/50 p-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                  Linked approval draft
                </p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium text-ink">{linkedApproval.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <ApprovalStatusBadge status={linkedApproval.status} />
                      {linkedApprovalLocked && (
                        <span className="text-[10.5px] text-danger">Done is locked until approved</span>
                      )}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full sm:w-auto"
                    onClick={() => openDrawer({ kind: 'approval', mode: 'detail', id: linkedApproval.id })}
                  >
                    Open draft <ArrowUpRight className="size-3.5" />
                  </Button>
                </div>
              </div>
            ) : taskItem.approvalId ? (
              <p className="rounded-xl border border-line bg-surface-2/50 p-3 text-[12px] text-muted">
                This task points to a draft that no longer exists.
              </p>
            ) : null}
          </div>
        )}

        {/* TASK EDIT / NEW */}
        {drawer.kind === 'task' && drawer.mode !== 'detail' && (
          <div className="space-y-3.5">
            <div className="grid gap-1.5">
              <Label>Task</Label>
              <Textarea rows={3} value={form.text ?? ''} onChange={e => set('text', e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>When</Label>
                <Input value={form.when ?? ''} onChange={e => set('when', e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Column</Label>
                <select className={selectCls} value={form.column ?? 'queued'} onChange={e => set('column', e.target.value)}>
                  <option value="queued">Queued</option>
                  <option value="approval">Needs Approval</option>
                  <option value="active">Active</option>
                  <option value="done">Done</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Priority</Label>
                <select className={selectCls} value={form.priority ?? 'medium'} onChange={e => set('priority', e.target.value)}>
                  <option value="high">high</option>
                  <option value="medium">medium</option>
                  <option value="low">low</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Owner</Label>
                <select className={selectCls} value={form.owner ?? 'aayam'} onChange={e => set('owner', e.target.value)}>
                  <option value="aayam">Aayam</option>
                  <option value="antigravity">Antigravity</option>
                  <option value="opencode">OpenCode</option>
                  <option value="jarvis">Muse</option>
                  <option value="instinct">Instinct</option>
                </select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Linked approval draft (optional)</Label>
              <select
                className={selectCls}
                value={form.approvalId ?? ''}
                onChange={e => set('approvalId', e.target.value)}
              >
                <option value="">None</option>
                {state.approvals.map(apr => (
                  <option key={apr.id} value={apr.id}>
                    {apr.title} · {apr.status}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* PROSPECT DETAIL */}
        {drawer.kind === 'prospect' && drawer.mode === 'detail' && proItem && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-primary/30 bg-primary-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                Score {proItem.score}
              </span>
              <span className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 font-mono text-[11px] text-ink">
                {proItem.offer}
              </span>
            </div>
            <p className="text-[13px] text-muted">{proItem.tag}</p>
            <div className="rounded-xl border border-line bg-surface-2/60 p-3.5 text-[12.5px] text-ink">
              Status: {proItem.status}
            </div>
            {proItem.note && <p className="text-[12.5px] text-muted">{proItem.note}</p>}
          </div>
        )}

        {/* PROSPECT EDIT / NEW */}
        {drawer.kind === 'prospect' && drawer.mode !== 'detail' && (
          <div className="space-y-3.5">
            <div className="grid gap-1.5">
              <Label>Name</Label>
              <Input value={form.name ?? ''} onChange={e => set('name', e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Category & City</Label>
              <Input value={form.tag ?? ''} onChange={e => set('tag', e.target.value)} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="grid gap-1.5">
                <Label>Score</Label>
                <Input type="number" value={form.score ?? '60'} onChange={e => set('score', e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Offer</Label>
                <select className={selectCls} value={form.offer ?? 'dashboard'} onChange={e => set('offer', e.target.value)}>
                  <option value="dashboard">dashboard</option>
                  <option value="motion">motion</option>
                  <option value="both">both</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Status</Label>
                <Input value={form.status ?? ''} onChange={e => set('status', e.target.value)} />
              </div>
            </div>
          </div>
        )}

        {/* MILESTONE */}
        {drawer.kind === 'milestone' && (
          <div className="space-y-3.5">
            <div className="grid gap-1.5">
              <Label>Date</Label>
              <Input value={form.date ?? ''} onChange={e => set('date', e.target.value)} placeholder="e.g. 28 Dec" />
            </div>
            <div className="grid gap-1.5">
              <Label>Milestone</Label>
              <Textarea rows={3} value={form.text ?? ''} onChange={e => set('text', e.target.value)} />
            </div>
          </div>
        )}

        {/* GOAL */}
        {drawer.kind === 'goal' && (
          <div className="grid gap-1.5">
            <Label>Goal</Label>
            <Textarea rows={3} value={form.text ?? ''} onChange={e => set('text', e.target.value)} />
          </div>
        )}

        {/* MONEY */}
        {drawer.kind === 'money' && (
          <div className="space-y-3.5">
            <div className="grid gap-1.5">
              <Label>Collected ({inr(Number(form.collected) || 0)})</Label>
              <Input type="number" value={form.collected ?? '0'} onChange={e => set('collected', e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>10 Jan Target ({inr(Number(form.target) || 0)})</Label>
              <Input type="number" value={form.target ?? '45000'} onChange={e => set('target', e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Year Goal Collected ({inr(Number(form.yearCollected) || 0)})</Label>
              <Input type="number" value={form.yearCollected ?? '0'} onChange={e => set('yearCollected', e.target.value)} />
            </div>
          </div>
        )}

        {/* HUB SETTINGS */}
        {drawer.kind === 'hub' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-ink">Connection status</p>
                <p className="mt-0.5 break-words text-[11.5px] leading-4 text-muted">{hubStatus.msg}</p>
              </div>
              <HubStatusBadge kind={hubStatus.kind} />
            </div>
            {!onLoopbackHost && (
              <div className="rounded-xl border border-primary/25 bg-primary-soft/50 p-3 text-[12px] leading-relaxed text-ink">
                You’re viewing this on another device. <code className="font-mono">127.0.0.1</code> points to this
                device, not your PC — paste your deployed HTTPS Cloudflare Hub URL and Bearer token here.
              </div>
            )}
            <div className="grid gap-1.5">
              <Label>Cloudflare Hub or Local Bridge URL</Label>
              <Input
                value={form.url ?? ''}
                onChange={e => set('url', e.target.value)}
                placeholder="https://mindpalace-hub.<subdomain>.workers.dev or http://127.0.0.1:8790"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Bearer Token (stored only in this browser)</Label>
              <Input
                type="password"
                value={form.token ?? ''}
                onChange={e => set('token', e.target.value)}
                placeholder="Paste HUB_TOKEN or token.txt"
              />
            </div>
            {isMixedContentBlocked(form.url || '') && (
              <div className="rounded-xl border border-danger/35 bg-danger-soft p-3 text-[12px] text-danger">
                An HTTPS dashboard cannot call an HTTP localhost bridge. Deploy the Cloudflare Hub in <code className="font-mono">hub/</code> and paste its HTTPS URL.
              </div>
            )}
            <div className="rounded-xl border border-line bg-surface-2/60 p-3.5 text-[12px] leading-relaxed text-muted">
              <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-ink">
                <Radio className="size-3.5 text-primary" /> How the v3 Hub + Worker works
              </p>
              <ol className="list-decimal space-y-1 pl-4">
                <li>Deploy <code className="font-mono text-ink">hub/</code> to Cloudflare Workers + D1 (stable HTTPS URL, no tunnelmole).</li>
                <li>Run <code className="font-mono text-ink">npm start</code> from the project root to launch the local hub, ECC worker, and web UI together. It auto-discovers the ECC vault (including <code className="font-mono text-ink">~/.gemini/config/plugins/ecc/.ecc/memory/project</code>), syncs memory and approvals, and posts heartbeats.</li>
                <li>Or run <code className="font-mono text-ink">node bridge/server.mjs</code> when previewing locally on <code className="font-mono text-ink">http://127.0.0.1:8790</code>. Agent dots turn green only when a heartbeat is under 90s old.</li>
              </ol>
            </div>

            <ConnectAgentPanel />
          </div>
        )}
      </div>
    </ResponsiveDrawer>
  )
}
