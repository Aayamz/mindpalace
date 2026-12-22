export type ViewKey = 'overview' | 'sphere' | 'memory' | 'pipeline' | 'prospects' | 'talk' | 'activity'

export type AgentId = 'jarvis' | 'antigravity' | 'opencode' | 'instinct'
export type PresenceState = 'unknown' | 'checking' | 'online' | 'offline' | 'blocked' | 'copy-packet'
export type HubStatusKind = 'unknown' | 'checking' | 'online' | 'offline' | 'blocked' | 'unconfigured'

export type MemoryScope = 'global' | 'project' | 'selling' | 'video' | 'code'
export type MemoryStatus = 'active' | 'superseded' | 'archived'
export type MemoryTrust = 'unreviewed' | 'verified'

export interface MemoryEntry {
  id: string
  source: string
  scope: MemoryScope
  text: string
  confidence: number
  status: MemoryStatus
  trust: MemoryTrust
  supersededBy?: string | null
  updatedAt: string
  deletedAt?: string | null
}

export type ApprovalChannel = 'email' | 'linkedin' | 'youtube' | 'agent'
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'sent'

export interface ApprovalItem {
  id: string
  title: string
  channel: ApprovalChannel
  targetRef?: string | null
  draftText: string
  status: ApprovalStatus
  approvedAt?: string | null
  updatedAt: string
}

export interface Prospect {
  id: string
  name: string
  tag: string
  score: number
  status: string
  offer: 'dashboard' | 'motion' | 'both' | string
  note?: string
}

export type TaskColumn = 'queued' | 'approval' | 'active' | 'done'

export interface Task {
  id: string
  text: string
  when: string
  column: TaskColumn
  done: boolean
  priority: 'low' | 'medium' | 'high'
  owner: AgentId | 'aayam'
  approvalId?: string | null
}

export interface Milestone {
  id: string
  date: string
  text: string
}

export interface Goal {
  id: string
  text: string
  done: boolean
}

export interface AgentConfig {
  id: AgentId
  name: string
  role: string
  transport: 'copy-packet' | 'hub'
}

export type HubActivityType =
  | 'task.created'
  | 'task.updated'
  | 'task.completed'
  | 'task.deleted'
  | 'task.restored'
  | 'work.submitted'
  | 'approval.approved'
  | 'approval.rejected'
  | 'approval.sent'

export interface HubActivityEvent {
  cursor: number
  id: string
  actor: string
  type: HubActivityType
  summary: string
  entityType: string
  entityId: string
  payload: Record<string, unknown>
  createdAt: string
}

export interface AgentWorkSubmission {
  id: string
  kind: 'task' | 'draft' | 'note'
  title: string
  body: string
  source: string
  status: 'inbox'
  createdAt: string
}

export interface RouteMessage {
  id: string
  agent: AgentId
  text: string
  status: 'queued' | 'sent' | 'replied' | 'failed'
  createdAt: string
  reply?: string
}

export interface MuseAdapterState {
  mode: 'copy-packet' | 'webhook'
  webhookConfigured: boolean
}

export interface MindPalaceState {
  money: { target: number; collected: number; deadline: string; note: string }
  yearGoal: { target: number; collected: number; deadline: string }
  prospects: Prospect[]
  tasks: Task[]
  milestones: Milestone[]
  goals: Goal[]
  approvals: ApprovalItem[]
  agents: AgentConfig[]
  messages: RouteMessage[]
  memoryEntries: MemoryEntry[]
  tombstones: {
    prospects: string[]
    tasks: string[]
    milestones: string[]
    goals: string[]
    approvals: string[]
  }
  memoryPolicy: {
    approvalBeforeShare: boolean
    projectScoped: boolean
    lastSync: string | null
  }
}

export type DrawerState =
  | { kind: 'memory'; mode: 'detail' | 'edit' | 'new'; id?: string }
  | { kind: 'approval'; mode: 'detail' | 'edit' | 'new'; id?: string }
  | { kind: 'prospect'; mode: 'detail' | 'edit' | 'new'; id?: string }
  | { kind: 'task'; mode: 'detail' | 'edit' | 'new'; id?: string }
  | { kind: 'milestone'; mode: 'edit' | 'new'; id?: string }
  | { kind: 'goal'; mode: 'edit' | 'new'; id?: string }
  | { kind: 'money'; mode: 'edit' }
  | { kind: 'hub'; mode: 'edit' }
  | null

export interface HubHealthResponse {
  ok: boolean
  service?: string
  queued?: number
  pendingApprovals?: number
  heartbeats?: Array<{ agent: string; last_seen: string }>
  museAdapter?: 'webhook' | 'copy-packet'
  now?: string
}
