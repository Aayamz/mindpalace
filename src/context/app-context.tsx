import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { AGENT_ORDER, agentLabel } from '@/lib/agents'
import { defaultHubUrl, hubClient, isMixedContentBlocked } from '@/lib/hubClient'
import {
  approvalActivity,
  getQueuedActivity,
  queueActivity,
  removeQueuedActivity,
  taskActivity,
  type PendingActivity,
} from '@/lib/activity'
import { presenceFromHealth } from '@/lib/presence'
import { createInitialState, hydrateState, mergeMemoryEntries } from '@/lib/store'
import { uid } from '@/lib/utils'
import type {
  AgentId,
  ApprovalItem,
  DrawerState,
  Goal,
  HubStatusKind,
  MemoryEntry,
  MemoryStatus,
  Milestone,
  MindPalaceState,
  MuseAdapterState,
  PresenceState,
  Prospect,
  RouteMessage,
  Task,
  TaskColumn,
  ViewKey,
} from '@/types/domain'

const STATE_KEY = 'aayam-mindpalace-v3'
const HUB_URL_KEY = 'aayam-mindpalace-hub-url'
const HUB_TOKEN_KEY = 'aayam-mindpalace-hub-token'

interface SyncStatus {
  kind: 'idle' | 'syncing' | 'ok' | 'error'
  msg: string
}

export interface HubStatus {
  kind: HubStatusKind
  msg: string
}

interface AppContextValue {
  view: ViewKey
  navigate: (view: ViewKey) => void
  state: MindPalaceState
  drawer: DrawerState
  openDrawer: (drawer: DrawerState) => void
  closeDrawer: () => void
  cmdOpen: boolean
  setCmdOpen: (open: boolean) => void
  activeAgent: AgentId
  setActiveAgent: (agent: AgentId) => void
  presence: Record<AgentId, PresenceState>
  hubStatus: HubStatus
  heartbeats: Partial<Record<AgentId, string>>
  sphereAgentFocus: AgentId | null
  setSphereAgentFocus: (agent: AgentId | null) => void
  openSphereForAgent: (agent: AgentId) => void
  hubUrl: string
  hubToken: string
  setHubConfig: (url: string, token: string) => void
  museAdapter: MuseAdapterState
  syncStatus: SyncStatus
  checkPresence: (quiet?: boolean, override?: { url: string; token: string }) => Promise<void>
  syncMemory: () => Promise<void>
  importPacket: (file: File) => Promise<void>
  exportJson: () => void
  exportMemoryPacket: () => void
  resetAll: () => void
  upsertMemory: (entry: Omit<MemoryEntry, 'id' | 'updatedAt'> & { id?: string }) => void
  setMemoryStatus: (id: string, status: MemoryStatus) => void
  deleteMemory: (id: string) => void
  upsertApproval: (item: Omit<ApprovalItem, 'id' | 'updatedAt'> & { id?: string }) => void
  approveDraft: (id: string) => void
  rejectDraft: (id: string) => void
  markApprovalSent: (id: string) => void
  deleteApproval: (id: string) => void
  upsertTask: (task: Omit<Task, 'id'> & { id?: string }) => void
  moveTaskColumn: (id: string, column: TaskColumn) => void
  toggleTask: (id: string) => void
  deleteTask: (id: string) => void
  upsertProspect: (prospect: Omit<Prospect, 'id'> & { id?: string }) => void
  deleteProspect: (id: string) => void
  upsertMilestone: (milestone: Omit<Milestone, 'id'> & { id?: string }) => void
  deleteMilestone: (id: string) => void
  upsertGoal: (goal: Omit<Goal, 'id'> & { id?: string }) => void
  toggleGoal: (id: string) => void
  deleteGoal: (id: string) => void
  updateMoney: (collected: number, target: number, yearCollected: number) => void
  sendMessage: (agent: AgentId, text: string) => Promise<void>
  recordAgentReply: (id: string, reply: string) => void
  pollReplies: (agent: AgentId) => Promise<void>
}

const AppContext = createContext<AppContextValue | null>(null)

function loadState(): MindPalaceState {
  try {
    const rawV3 = localStorage.getItem(STATE_KEY)
    if (rawV3) return hydrateState(JSON.parse(rawV3))
    const rawV2 = localStorage.getItem('aayam-command-center-v2')
    if (rawV2) return hydrateState(JSON.parse(rawV2))
  } catch {}
  return createInitialState()
}

function downloadJson(name: string, obj: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<ViewKey>('overview')
  const [state, setState] = useState<MindPalaceState>(loadState)
  const tasksRef = useRef(state.tasks)
  const [drawer, setDrawer] = useState<DrawerState>(null)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [activeAgent, setActiveAgent] = useState<AgentId>('antigravity')
  const [hubUrl, setHubUrl] = useState(() => {
    const saved = localStorage.getItem(HUB_URL_KEY)
    if (saved !== null) return saved
    const here = typeof window !== 'undefined' ? window.location : null
    return defaultHubUrl(here ? { protocol: here.protocol, hostname: here.hostname } : null, import.meta.env.VITE_HUB_URL)
  })
  const [hubToken, setHubToken] = useState(() => localStorage.getItem(HUB_TOKEN_KEY) || '')
  const [presence, setPresence] = useState<Record<AgentId, PresenceState>>({
    jarvis: 'copy-packet',
    antigravity: 'unknown',
    opencode: 'unknown',
    instinct: 'unknown',
  })
  const [museAdapter, setMuseAdapter] = useState<MuseAdapterState>({
    mode: 'copy-packet',
    webhookConfigured: false,
  })
  const [hubStatus, setHubStatus] = useState<HubStatus>({ kind: 'unknown', msg: 'Hub not checked yet' })
  const [heartbeats, setHeartbeats] = useState<Partial<Record<AgentId, string>>>({})
  const [sphereAgentFocus, setSphereAgentFocus] = useState<AgentId | null>(null)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ kind: 'idle', msg: '' })

  const openSphereForAgent = useCallback((agent: AgentId) => {
    setSphereAgentFocus(agent)
    setView('sphere')
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state))
    } catch {}
  }, [state])

  useEffect(() => {
    tasksRef.current = state.tasks
  }, [state.tasks])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen(o => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const setHubConfig = useCallback((url: string, token: string) => {
    const cleanUrl = url.trim()
    const cleanToken = token.trim()
    setHubUrl(cleanUrl)
    setHubToken(cleanToken)
    localStorage.setItem(HUB_URL_KEY, cleanUrl)
    localStorage.setItem(HUB_TOKEN_KEY, cleanToken)
    toast.success('Hub connection saved locally')
  }, [])

  const checkPresence = useCallback(
    async (quiet = false, override?: { url: string; token: string }) => {
      const targetUrl = (override?.url ?? hubUrl).trim()
      const targetToken = (override?.token ?? hubToken).trim()
      if (!targetUrl) {
        setPresence({ jarvis: 'copy-packet', antigravity: 'unknown', opencode: 'unknown', instinct: 'unknown' })
        setHubStatus({ kind: 'unconfigured', msg: 'No Hub URL set — open Hub settings to connect.' })
        setHeartbeats({})
        if (!quiet) toast.error('No Hub URL set — open Hub settings to connect.')
        return
      }
      if (isMixedContentBlocked(targetUrl)) {
        setPresence({ jarvis: 'copy-packet', antigravity: 'blocked', opencode: 'blocked', instinct: 'blocked' })
        setHubStatus({ kind: 'blocked', msg: 'Blocked: HTTPS page cannot call HTTP localhost. Use Cloudflare Hub.' })
        setHeartbeats({})
        if (!quiet) toast.error('Blocked: HTTPS page cannot call HTTP localhost. Use Cloudflare Hub.')
        return
      }
      setHubStatus({ kind: 'checking', msg: 'Checking hub…' })
      setPresence(p => ({ ...p, antigravity: 'checking', opencode: 'checking', instinct: 'checking' }))
      const res = await hubClient.health(targetUrl, targetToken)
      if (!res.ok || !res.data?.ok) {
        setPresence({ jarvis: 'copy-packet', antigravity: 'offline', opencode: 'offline', instinct: 'offline' })
        setHubStatus({ kind: 'offline', msg: res.error || 'Hub unreachable' })
        setHeartbeats({})
        if (!quiet) toast.error(res.error || 'Hub unreachable')
        return
      }
      const mode = res.data.museAdapter === 'webhook' ? 'webhook' : 'copy-packet'
      setMuseAdapter({ mode, webhookConfigured: mode === 'webhook' })
      setHubStatus({ kind: 'online', msg: 'Hub reachable' })
      const nextHeartbeats: Partial<Record<AgentId, string>> = {}
      for (const hb of res.data.heartbeats || []) {
        if (hb?.agent && hb.last_seen && (AGENT_ORDER as string[]).includes(hb.agent)) {
          nextHeartbeats[hb.agent as AgentId] = hb.last_seen
        }
      }
      setHeartbeats(nextHeartbeats)
      const nextPresence = presenceFromHealth(res.data)
      setPresence(nextPresence)
      if (!quiet) {
        const online = (['jarvis', 'antigravity', 'opencode', 'instinct'] as const).filter(
          a => nextPresence[a] === 'online',
        )
        if (online.length > 0) {
          toast.success(`Hub online — ${online.map(a => agentLabel(a)).join(', ')} heartbeating`)
        } else {
          toast.success('Hub online — no agent heartbeat yet. Run node bridge/connect.mjs watch on an agent machine.')
        }
      }
    },
    [hubUrl, hubToken],
  )

  useEffect(() => {
    void checkPresence(true)
    const id = window.setInterval(() => void checkPresence(true), 30000)
    return () => window.clearInterval(id)
  }, [checkPresence])

  // Pull hub memory quietly on load and every 30s so worker-synced sources
  // (ECC, Antigravity, OpenCode, Muse) appear without pressing Sync.
  const refreshMemory = useCallback(async () => {
    if (!hubUrl.trim() || isMixedContentBlocked(hubUrl)) return
    const pulled = await hubClient.pullMemory(hubUrl, hubToken)
    if (!pulled.ok || !pulled.data) return
    const entries = pulled.data.entries || []
    if (!entries.length) return
    setState(s => {
      const merged = mergeMemoryEntries(s.memoryEntries, entries)
      const unchanged =
        merged.length === s.memoryEntries.length &&
        merged.every((e, i) => {
          const prev = s.memoryEntries[i]
          return (
            prev &&
            prev.id === e.id &&
            prev.updatedAt === e.updatedAt &&
            prev.text === e.text &&
            prev.source === e.source &&
            prev.status === e.status &&
            prev.deletedAt === e.deletedAt
          )
        })
      if (unchanged) return s
      return {
        ...s,
        memoryEntries: merged,
        memoryPolicy: { ...s.memoryPolicy, lastSync: new Date().toISOString() },
      }
    })
  }, [hubUrl, hubToken])

  useEffect(() => {
    void refreshMemory()
    const id = window.setInterval(() => void refreshMemory(), 30000)
    return () => window.clearInterval(id)
  }, [refreshMemory])

  const pushApprovalToHub = useCallback(
    (item: ApprovalItem) => {
      if (!hubUrl.trim() || isMixedContentBlocked(hubUrl)) return
      void hubClient.pushApproval(hubUrl, hubToken, item)
    },
    [hubUrl, hubToken],
  )

  const activityFlushRunning = useRef(false)
  const flushActivityOutbox = useCallback(async () => {
    if (!hubUrl.trim() || isMixedContentBlocked(hubUrl) || activityFlushRunning.current) return
    activityFlushRunning.current = true
    try {
      for (const event of getQueuedActivity()) {
        const result = await hubClient.pushActivity(hubUrl, hubToken, event)
        if (!result.ok) break
        removeQueuedActivity([event.id])
      }
    } catch {
      // Keep queued events for the next retry if storage or the hub is unavailable.
    } finally {
      activityFlushRunning.current = false
    }
  }, [hubUrl, hubToken])

  const enqueueActivity = useCallback(
    (event: PendingActivity) => {
      try {
        queueActivity(event)
        void flushActivityOutbox()
      } catch {
        toast.error('Could not save this update for agent sync. Check browser storage.')
      }
    },
    [flushActivityOutbox],
  )

  useEffect(() => {
    void flushActivityOutbox()
    const id = window.setInterval(() => void flushActivityOutbox(), 10000)
    return () => window.clearInterval(id)
  }, [flushActivityOutbox])

  const syncMemory = useCallback(async () => {
    if (!hubUrl.trim()) {
      const msg = 'No Hub URL set — open Hub settings to connect.'
      setSyncStatus({ kind: 'error', msg })
      toast.error(msg)
      return
    }
    if (isMixedContentBlocked(hubUrl)) {
      const msg = 'Blocked: HTTPS page cannot call HTTP localhost. Use the Cloudflare Hub.'
      setSyncStatus({ kind: 'error', msg })
      toast.error(msg)
      return
    }
    setSyncStatus({ kind: 'syncing', msg: 'Syncing with hub…' })
    const pulled = await hubClient.pullMemory(hubUrl, hubToken)
    if (!pulled.ok || !pulled.data) {
      const msg = pulled.error || 'Could not reach hub'
      setSyncStatus({ kind: 'error', msg })
      toast.error(msg)
      return
    }
    const merged = mergeMemoryEntries(state.memoryEntries, pulled.data.entries || [])
    const pushed = await hubClient.pushMemory(hubUrl, hubToken, merged)
    if (!pushed.ok) {
      const msg = pushed.error || 'Push failed'
      setSyncStatus({ kind: 'error', msg })
      toast.error(msg)
      return
    }

    const approvalResults = await Promise.all(
      state.approvals.map(item => hubClient.pushApproval(hubUrl, hubToken, item)),
    )
    const approvalFailures = approvalResults.filter(r => !r.ok).length

    const syncedAt = new Date().toISOString()
    setState(s => ({
      ...s,
      memoryEntries: mergeMemoryEntries(s.memoryEntries, merged),
      memoryPolicy: { ...s.memoryPolicy, lastSync: syncedAt },
    }))
    if (approvalFailures > 0) {
      const msg = `Synced memory, but ${approvalFailures} approval draft(s) failed to push`
      setSyncStatus({ kind: 'error', msg })
      toast.error(msg)
      return
    }
    const activeCount = merged.filter(e => !e.deletedAt && e.status === 'active').length
    const msg = `Synced ${activeCount} active memory entries · ${state.approvals.length} approval drafts`
    setSyncStatus({ kind: 'ok', msg })
    toast.success(msg)
  }, [hubUrl, hubToken, state.memoryEntries, state.approvals])

  const importPacket = useCallback(async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text())
      if (Array.isArray(parsed.entries)) {
        setState(s => ({
          ...s,
          memoryEntries: mergeMemoryEntries(s.memoryEntries, parsed.entries),
          memoryPolicy: { ...s.memoryPolicy, lastSync: new Date().toISOString() },
        }))
        toast.success(`Merged ${parsed.entries.length} memory entries`)
      } else {
        setState(hydrateState(parsed))
        toast.success('Imported full MindPalace backup')
      }
    } catch {
      toast.error('Invalid JSON file')
    }
  }, [])

  const exportJson = useCallback(() => {
    downloadJson('mindpalace-backup.json', state)
    toast.success('Exported MindPalace backup')
  }, [state])

  const exportMemoryPacket = useCallback(() => {
    downloadJson('memory-packet.json', {
      entries: state.memoryEntries.filter(e => !e.deletedAt),
      exportedAt: new Date().toISOString(),
    })
    toast.success('Exported memory-packet.json')
  }, [state.memoryEntries])

  const resetAll = useCallback(() => {
    const prev = state
    const initial = createInitialState()
    tasksRef.current = initial.tasks
    setState(initial)
    toast('Reset to seed data', {
      action: {
        label: 'Undo',
        onClick: () => {
          tasksRef.current = prev.tasks
          setState(prev)
        },
      },
    })
  }, [state])

  const upsertMemory = useCallback((input: Omit<MemoryEntry, 'id' | 'updatedAt'> & { id?: string }) => {
    const now = new Date().toISOString()
    const entry: MemoryEntry = { ...input, id: input.id || uid('mem'), updatedAt: now, deletedAt: null }
    setState(s => ({ ...s, memoryEntries: mergeMemoryEntries(s.memoryEntries, [entry]) }))
    toast.success(input.id ? 'Memory updated' : 'Memory added')
  }, [])

  const setMemoryStatus = useCallback((id: string, status: MemoryStatus) => {
    const now = new Date().toISOString()
    setState(s => ({
      ...s,
      memoryEntries: s.memoryEntries.map(e => (e.id === id ? { ...e, status, updatedAt: now } : e)),
    }))
    toast.success(`Marked ${status}`)
  }, [])

  const deleteMemory = useCallback((id: string) => {
    const now = new Date().toISOString()
    setState(s => ({
      ...s,
      memoryEntries: s.memoryEntries.map(e => (e.id === id ? { ...e, deletedAt: now, updatedAt: now } : e)),
    }))
    toast('Memory removed', {
      action: {
        label: 'Undo',
        onClick: () =>
          setState(s => ({
            ...s,
            memoryEntries: s.memoryEntries.map(e =>
              e.id === id ? { ...e, deletedAt: null, updatedAt: new Date().toISOString() } : e,
            ),
          })),
      },
    })
  }, [])

  const upsertApproval = useCallback((input: Omit<ApprovalItem, 'id' | 'updatedAt'> & { id?: string }) => {
    const now = new Date().toISOString()
    const item: ApprovalItem = { ...input, id: input.id || uid('apr'), updatedAt: now }
    setState(s => {
      const exists = s.approvals.some(a => a.id === item.id)
      return {
        ...s,
        approvals: exists ? s.approvals.map(a => (a.id === item.id ? item : a)) : [item, ...s.approvals],
      }
    })
    pushApprovalToHub(item)
    toast.success(input.id ? 'Draft updated' : 'Approval draft added')
  }, [pushApprovalToHub])

  const approveDraft = useCallback((id: string) => {
    const target = state.approvals.find(a => a.id === id)
    if (!target) return
    const now = new Date().toISOString()
    const updated: ApprovalItem = { ...target, status: 'approved', approvedAt: now, updatedAt: now }
    setState(s => ({
      ...s,
      approvals: s.approvals.map(a => (a.id === id ? updated : a)),
    }))
    pushApprovalToHub(updated)
    enqueueActivity(approvalActivity('approval.approved', updated))
    toast.success('Approved — ready to send with exact wording')
  }, [state.approvals, pushApprovalToHub, enqueueActivity])

  const rejectDraft = useCallback((id: string) => {
    const target = state.approvals.find(a => a.id === id)
    if (!target) return
    const now = new Date().toISOString()
    const updated: ApprovalItem = { ...target, status: 'rejected', updatedAt: now }
    setState(s => ({
      ...s,
      approvals: s.approvals.map(a => (a.id === id ? updated : a)),
    }))
    pushApprovalToHub(updated)
    enqueueActivity(approvalActivity('approval.rejected', updated))
    toast('Draft sent back for edits')
  }, [state.approvals, pushApprovalToHub, enqueueActivity])

  const markApprovalSent = useCallback(
    (id: string) => {
      const target = state.approvals.find(a => a.id === id)
      if (!target || target.status !== 'approved') {
        toast.error('Exact-word approval required before marking Sent')
        return
      }
      const now = new Date().toISOString()
      const updated: ApprovalItem = { ...target, status: 'sent', updatedAt: now }
      setState(s => ({
        ...s,
        approvals: s.approvals.map(a => (a.id === id ? updated : a)),
      }))
      pushApprovalToHub(updated)
      enqueueActivity(approvalActivity('approval.sent', updated))
      toast.success('Marked sent')
    },
    [state.approvals, pushApprovalToHub, enqueueActivity],
  )

  const deleteApproval = useCallback(
    (id: string) => {
      const prev = state.approvals.find(a => a.id === id)
      setState(s => ({
        ...s,
        approvals: s.approvals.filter(a => a.id !== id),
        tombstones: { ...s.tombstones, approvals: [...s.tombstones.approvals, id] },
      }))
      if (prev) {
        toast('Approval deleted', {
          action: {
            label: 'Undo',
            onClick: () =>
              setState(s => ({
                ...s,
                approvals: [prev, ...s.approvals],
                tombstones: { ...s.tombstones, approvals: s.tombstones.approvals.filter(x => x !== id) },
              })),
          },
        })
      }
    },
    [state.approvals],
  )

  const upsertTask = useCallback((input: Omit<Task, 'id'> & { id?: string }) => {
    const item: Task = { ...input, id: input.id || uid('task') }
    const exists = tasksRef.current.some(t => t.id === item.id)
    tasksRef.current = exists
      ? tasksRef.current.map(t => (t.id === item.id ? item : t))
      : [item, ...tasksRef.current]
    setState(s => {
      const existsNow = s.tasks.some(t => t.id === item.id)
      return {
        ...s,
        tasks: existsNow ? s.tasks.map(t => (t.id === item.id ? item : t)) : [item, ...s.tasks],
      }
    })
    enqueueActivity(taskActivity(exists ? 'task.updated' : 'task.created', item))
    toast.success(exists ? 'Task updated' : 'Task created')
  }, [enqueueActivity])

  const moveTaskColumn = useCallback(
    (id: string, column: TaskColumn) => {
      const target = tasksRef.current.find(t => t.id === id)
      const done = column === 'done'
      if (!target || (target.column === column && target.done === done)) return
      if (column === 'done' && target.approvalId) {
        const apr = state.approvals.find(a => a.id === target.approvalId)
        if (apr && apr.status !== 'approved' && apr.status !== 'sent') {
          toast.error('Approve the linked draft before moving this task to Done')
          return
        }
      }
      tasksRef.current = tasksRef.current.map(t => (t.id === id ? { ...t, column, done: column === 'done' } : t))
      setState(s => ({
        ...s,
        tasks: s.tasks.map(t => (t.id === id ? { ...t, column, done: column === 'done' } : t)),
      }))
      enqueueActivity(taskActivity(column === 'done' ? 'task.completed' : 'task.updated', target))
    },
    [state.approvals, enqueueActivity],
  )

  const toggleTask = useCallback((id: string) => {
    const target = tasksRef.current.find(t => t.id === id)
    if (!target) return
    moveTaskColumn(id, target.done ? 'active' : 'done')
  }, [moveTaskColumn])

  const deleteTask = useCallback(
    (id: string) => {
      const prev = tasksRef.current.find(t => t.id === id)
      if (!prev) return
      tasksRef.current = tasksRef.current.filter(t => t.id !== id)
      enqueueActivity(taskActivity('task.deleted', prev))
      setState(s => ({
        ...s,
        tasks: s.tasks.filter(t => t.id !== id),
        tombstones: { ...s.tombstones, tasks: [...new Set([...s.tombstones.tasks, id])] },
      }))
      toast('Task deleted', {
        action: {
          label: 'Undo',
          onClick: () => {
            tasksRef.current = [prev, ...tasksRef.current.filter(t => t.id !== id)]
            setState(s => ({
              ...s,
              tasks: [prev, ...s.tasks.filter(t => t.id !== id)],
              tombstones: { ...s.tombstones, tasks: s.tombstones.tasks.filter(x => x !== id) },
            }))
            enqueueActivity(taskActivity('task.restored', prev))
          },
        },
      })
    },
    [enqueueActivity],
  )

  const upsertProspect = useCallback((input: Omit<Prospect, 'id'> & { id?: string }) => {
    const item: Prospect = { ...input, id: input.id || uid('pro') }
    setState(s => {
      const exists = s.prospects.some(p => p.id === item.id)
      return {
        ...s,
        prospects: exists ? s.prospects.map(p => (p.id === item.id ? item : p)) : [item, ...s.prospects],
      }
    })
    toast.success(input.id ? 'Prospect updated' : 'Prospect added')
  }, [])

  const deleteProspect = useCallback(
    (id: string) => {
      const prev = state.prospects.find(p => p.id === id)
      setState(s => ({
        ...s,
        prospects: s.prospects.filter(p => p.id !== id),
        tombstones: { ...s.tombstones, prospects: [...s.tombstones.prospects, id] },
      }))
      if (prev) {
        toast('Prospect removed', {
          action: {
            label: 'Undo',
            onClick: () =>
              setState(s => ({
                ...s,
                prospects: [prev, ...s.prospects],
                tombstones: { ...s.tombstones, prospects: s.tombstones.prospects.filter(x => x !== id) },
              })),
          },
        })
      }
    },
    [state.prospects],
  )

  const upsertMilestone = useCallback((input: Omit<Milestone, 'id'> & { id?: string }) => {
    const item: Milestone = { ...input, id: input.id || uid('ms') }
    setState(s => {
      const exists = s.milestones.some(m => m.id === item.id)
      return {
        ...s,
        milestones: exists ? s.milestones.map(m => (m.id === item.id ? item : m)) : [...s.milestones, item],
      }
    })
    toast.success(input.id ? 'Milestone updated' : 'Milestone added')
  }, [])

  const deleteMilestone = useCallback((id: string) => {
    setState(s => ({
      ...s,
      milestones: s.milestones.filter(m => m.id !== id),
      tombstones: { ...s.tombstones, milestones: [...s.tombstones.milestones, id] },
    }))
    toast('Milestone removed')
  }, [])

  const upsertGoal = useCallback((input: Omit<Goal, 'id'> & { id?: string }) => {
    const item: Goal = { ...input, id: input.id || uid('goal') }
    setState(s => {
      const exists = s.goals.some(g => g.id === item.id)
      return { ...s, goals: exists ? s.goals.map(g => (g.id === item.id ? item : g)) : [...s.goals, item] }
    })
    toast.success(input.id ? 'Goal updated' : 'Goal added')
  }, [])

  const toggleGoal = useCallback((id: string) => {
    setState(s => ({
      ...s,
      goals: s.goals.map(g => (g.id === id ? { ...g, done: !g.done } : g)),
    }))
  }, [])

  const deleteGoal = useCallback((id: string) => {
    setState(s => ({
      ...s,
      goals: s.goals.filter(g => g.id !== id),
      tombstones: { ...s.tombstones, goals: [...s.tombstones.goals, id] },
    }))
    toast('Goal removed')
  }, [])

  const updateMoney = useCallback((collected: number, target: number, yearCollected: number) => {
    setState(s => ({
      ...s,
      money: { ...s.money, collected, target: target || s.money.target },
      yearGoal: { ...s.yearGoal, collected: yearCollected },
    }))
    toast.success('Revenue targets updated')
  }, [])

  const sendMessage = useCallback(
    async (agent: AgentId, text: string) => {
      const clean = text.trim()
      if (!clean) return
      const msg: RouteMessage = {
        id: uid('msg'),
        agent,
        text: clean,
        status: 'queued',
        createdAt: new Date().toISOString(),
      }
      if (agent !== 'jarvis' && hubUrl.trim() && !isMixedContentBlocked(hubUrl)) {
        const res = await hubClient.sendMessage(hubUrl, hubToken, msg)
        if (res.ok) {
          setState(s => ({ ...s, messages: [{ ...msg, status: 'sent' }, ...s.messages] }))
          toast.success(`Routed to ${agentLabel(agent)}`)
          return
        }
        toast.error(res.error || 'Queued locally — hub unreachable')
      } else {
        toast.success(agent === 'jarvis' ? 'Queued — copy brief into Muse chat' : 'Queued locally')
      }
      setState(s => ({ ...s, messages: [msg, ...s.messages] }))
    },
    [hubUrl, hubToken],
  )

  const recordAgentReply = useCallback((id: string, reply: string) => {
    const clean = reply.trim()
    if (!clean) return
    setState(s => ({
      ...s,
      messages: s.messages.map(m => (m.id === id ? { ...m, reply: clean, status: 'replied' } : m)),
    }))
    toast.success('Reply saved to thread')
  }, [])

  const pollReplies = useCallback(
    async (agent: AgentId) => {
      const res = await hubClient.pollMessages(hubUrl, hubToken, agent)
      if (!res.ok || !res.data) {
        toast.error(res.error || 'Could not poll replies')
        return
      }
      const remote = res.data.messages || []
      setState(s => ({
        ...s,
        messages: s.messages.map(m => {
          const hit = remote.find(x => x.id === m.id && x.reply)
          return hit ? { ...m, status: 'replied', reply: hit.reply } : m
        }),
      }))
      toast.success('Replies synced')
    },
    [hubUrl, hubToken],
  )

  const value = useMemo<AppContextValue>(
    () => ({
      view,
      navigate: setView,
      state,
      drawer,
      openDrawer: setDrawer,
      closeDrawer: () => setDrawer(null),
      cmdOpen,
      setCmdOpen,
      activeAgent,
      setActiveAgent,
      presence,
      hubStatus,
      heartbeats,
      sphereAgentFocus,
      setSphereAgentFocus,
      openSphereForAgent,
      hubUrl,
      hubToken,
      setHubConfig,
      museAdapter,
      syncStatus,
      checkPresence,
      syncMemory,
      importPacket,
      exportJson,
      exportMemoryPacket,
      resetAll,
      upsertMemory,
      setMemoryStatus,
      deleteMemory,
      upsertApproval,
      approveDraft,
      rejectDraft,
      markApprovalSent,
      deleteApproval,
      upsertTask,
      moveTaskColumn,
      toggleTask,
      deleteTask,
      upsertProspect,
      deleteProspect,
      upsertMilestone,
      deleteMilestone,
      upsertGoal,
      toggleGoal,
      deleteGoal,
      updateMoney,
      sendMessage,
      recordAgentReply,
      pollReplies,
    }),
    [
      view, state, drawer, cmdOpen, activeAgent, presence, hubStatus, heartbeats,
      sphereAgentFocus, openSphereForAgent, hubUrl, hubToken,
      setHubConfig, museAdapter, syncStatus, checkPresence, syncMemory, importPacket,
      exportJson, exportMemoryPacket, resetAll, upsertMemory, setMemoryStatus, deleteMemory,
      upsertApproval, approveDraft, rejectDraft, markApprovalSent, deleteApproval,
      upsertTask, moveTaskColumn, toggleTask, deleteTask, upsertProspect, deleteProspect,
      upsertMilestone, deleteMilestone, upsertGoal, toggleGoal, deleteGoal, updateMoney,
      sendMessage, recordAgentReply, pollReplies,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
