import type { HubActivityEvent, HubActivityType, Task } from '@/types/domain'

const OUTBOX_KEY = 'mindpalace-activity-outbox-v1'
const HUB_EVENT_TYPES = new Set<HubActivityType>([
  'task.created',
  'task.updated',
  'task.completed',
  'task.deleted',
  'task.restored',
  'work.submitted',
])
const TASK_EVENT_TYPES = new Set<HubActivityType>([
  'task.created',
  'task.updated',
  'task.completed',
  'task.deleted',
  'task.restored',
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
  type: Exclude<HubActivityType, 'work.submitted'>,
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

function isPendingActivity(value: unknown): value is PendingActivity {
  if (!value || typeof value !== 'object') return false
  const event = value as Partial<PendingActivity>
  const payload = event.payload
  return (
    typeof event.id === 'string' &&
    Boolean(event.id.trim()) &&
    event.actor === 'Dashboard' &&
    typeof event.type === 'string' &&
    TASK_EVENT_TYPES.has(event.type as HubActivityType) &&
    event.entityType === 'task' &&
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
