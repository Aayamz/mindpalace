import type { AgentId, ApprovalItem, HubActivityEvent, HubActivityType, Task } from '@/types/domain'

const OUTBOX_KEY = 'mindpalace-activity-outbox-v1'
export type TaskActivityType =
  | 'task.created'
  | 'task.updated'
  | 'task.completed'
  | 'task.deleted'
  | 'task.restored'
export type ApprovalActivityType = 'approval.approved' | 'approval.rejected' | 'approval.sent'

const HUB_EVENT_TYPES = new Set<HubActivityType>([
  'task.created',
  'task.updated',
  'task.completed',
  'task.deleted',
  'task.restored',
  'work.submitted',
  'approval.approved',
  'approval.rejected',
  'approval.sent',
])
const TASK_EVENT_TYPES = new Set<HubActivityType>([
  'task.created',
  'task.updated',
  'task.completed',
  'task.deleted',
  'task.restored',
])
const APPROVAL_EVENT_TYPES = new Set<HubActivityType>([
  'approval.approved',
  'approval.rejected',
  'approval.sent',
])

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export type PendingActivity = Omit<HubActivityEvent, 'cursor'>

export interface HubActivityPage {
  events: HubActivityEvent[]
  nextCursor: number
  hasMore: boolean
}

export function isHubActivityEvent(value: unknown): value is HubActivityEvent {
  if (!value || typeof value !== 'object') return false
  const event = value as Partial<HubActivityEvent>
  return (
    Number.isSafeInteger(event.cursor) &&
    Number(event.cursor) >= 1 &&
    typeof event.id === 'string' &&
    Boolean(event.id.trim()) &&
    typeof event.actor === 'string' &&
    HUB_EVENT_TYPES.has(event.type as HubActivityType) &&
    typeof event.summary === 'string' &&
    typeof event.entityType === 'string' &&
    typeof event.entityId === 'string' &&
    Boolean(event.entityId.trim()) &&
    Boolean(event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload)) &&
    typeof event.createdAt === 'string' &&
    !Number.isNaN(Date.parse(event.createdAt))
  )
}

export function isHubActivityPage(value: unknown): value is HubActivityPage {
  if (!value || typeof value !== 'object') return false
  const page = value as Partial<HubActivityPage>
  return (
    Array.isArray(page.events) &&
    page.events.every(isHubActivityEvent) &&
    Number.isSafeInteger(page.nextCursor) &&
    Number(page.nextCursor) >= 0 &&
    typeof page.hasMore === 'boolean'
  )
}

function createId(): string {
  return globalThis.crypto?.randomUUID?.() || `activity-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function taskActivity(
  type: TaskActivityType,
  task: Pick<Task, 'id' | 'text' | 'owner'>,
  createdAt = new Date().toISOString(),
): PendingActivity {
  if (!TASK_EVENT_TYPES.has(type)) throw new TypeError('Unsupported task activity type')
  const title = task.text.trim().slice(0, 160)
  const action = type.split('.')[1]
  const verb =
    action === 'created'
      ? 'created'
      : action === 'completed'
        ? 'completed'
        : action === 'deleted'
          ? 'deleted'
          : action === 'restored'
            ? 'restored'
            : 'updated'
  return {
    id: createId(),
    actor: 'Dashboard',
    type,
    summary: `Task ${verb}: ${title}`,
    entityType: 'task',
    entityId: task.id,
    payload: { title, owner: task.owner },
    createdAt,
  }
}

/** Which agent a dashboard draft belongs to (agent-submitted drafts carry the role in their id). */
export function approvalAgent(approval: Pick<ApprovalItem, 'id'>): AgentId {
  const id = approval.id.toLowerCase()
  if (id.startsWith('agent-instinct-')) return 'instinct'
  if (id.startsWith('agent-antigravity-')) return 'antigravity'
  if (id.startsWith('agent-opencode-')) return 'opencode'
  return 'jarvis'
}

export function approvalActivity(
  type: ApprovalActivityType,
  approval: Pick<ApprovalItem, 'id' | 'title' | 'channel' | 'draftText'>,
  agent: AgentId = approvalAgent(approval),
  createdAt = new Date().toISOString(),
): PendingActivity {
  if (!APPROVAL_EVENT_TYPES.has(type)) throw new TypeError('Unsupported approval activity type')
  const title = approval.title.trim().slice(0, 160)
  const summary =
    type === 'approval.approved'
      ? `Approved draft: ${title}`
      : type === 'approval.rejected'
        ? `Draft sent back for edits: ${title}`
        : `Marked draft sent: ${title}`
  return {
    id: createId(),
    actor: 'Dashboard',
    type,
    summary,
    entityType: 'approval',
    entityId: approval.id,
    payload: {
      title,
      agent,
      channel: approval.channel,
      body: approval.draftText.trim().slice(0, 20_000),
    },
    createdAt,
  }
}

function isPendingActivity(value: unknown): value is PendingActivity {
  if (!value || typeof value !== 'object') return false
  const event = value as Partial<PendingActivity>
  const payload = event.payload
  const isTask = TASK_EVENT_TYPES.has(event.type as HubActivityType)
  const isApproval = APPROVAL_EVENT_TYPES.has(event.type as HubActivityType)
  return (
    typeof event.id === 'string' &&
    Boolean(event.id.trim()) &&
    event.actor === 'Dashboard' &&
    typeof event.type === 'string' &&
    (isTask || isApproval) &&
    event.entityType === (isTask ? 'task' : 'approval') &&
    typeof event.entityId === 'string' &&
    Boolean(event.entityId.trim()) &&
    typeof event.summary === 'string' &&
    typeof event.createdAt === 'string' &&
    !Number.isNaN(Date.parse(event.createdAt)) &&
    Boolean(payload && typeof payload.title === 'string' && payload.title.trim())
  )
}

function readOutbox(storage: StorageLike): PendingActivity[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(OUTBOX_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    const valid = parsed.filter(isPendingActivity)
    if (valid.length !== parsed.length) {
      try {
        storage.setItem(OUTBOX_KEY, JSON.stringify(valid))
      } catch {}
    }
    return valid
  } catch {
    return []
  }
}

export function queueActivity(event: PendingActivity, storage: StorageLike = localStorage): PendingActivity[] {
  const current = readOutbox(storage)
  if (current.some(item => item.id === event.id)) return current
  const next = [...current, event]
  storage.setItem(OUTBOX_KEY, JSON.stringify(next))
  return next
}

export function getQueuedActivity(storage: StorageLike = localStorage): PendingActivity[] {
  return readOutbox(storage)
}

export function removeQueuedActivity(ids: string[], storage: StorageLike = localStorage): PendingActivity[] {
  const removed = new Set(ids)
  const next = readOutbox(storage).filter(item => !removed.has(item.id))
  storage.setItem(OUTBOX_KEY, JSON.stringify(next))
  return next
}
