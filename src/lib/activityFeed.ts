import type { HubActivityEvent } from '@/types/domain'

export type ActivityFilter = 'all' | 'submissions' | 'approvals' | 'tasks'

export const ACTIVITY_FILTERS: ReadonlyArray<{ id: ActivityFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'submissions', label: 'Submissions' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'tasks', label: 'Tasks' },
]

export interface ImportedSubmissions {
  taskIds: ReadonlySet<string>
  approvalIds: ReadonlySet<string>
  memoryIds: ReadonlySet<string>
}

const SUBMISSION_KINDS = new Set(['task', 'draft', 'note'])
const BADGE_KINDS = new Set(['task', 'draft'])

export function payloadText(event: HubActivityEvent, key: string): string {
  const value = event.payload[key]
  return typeof value === 'string' ? value : ''
}

export function filterActivityEvents(
  events: readonly HubActivityEvent[],
  filter: ActivityFilter,
): HubActivityEvent[] {
  if (filter === 'all') return [...events]
  if (filter === 'submissions') return events.filter(event => event.type === 'work.submitted')
  if (filter === 'approvals') return events.filter(event => event.type.startsWith('approval.'))
  return events.filter(event => event.type.startsWith('task.'))
}

export function isCompleteSubmission(event: HubActivityEvent): boolean {
  const kind = payloadText(event, 'kind')
  return (
    event.type === 'work.submitted' &&
    SUBMISSION_KINDS.has(kind) &&
    Boolean(event.entityId.trim()) &&
    Boolean(payloadText(event, 'title').trim()) &&
    Boolean(payloadText(event, 'body').trim())
  )
}

export function isImportedSubmission(event: HubActivityEvent, imported: ImportedSubmissions): boolean {
  const kind = payloadText(event, 'kind')
  if (kind === 'task') return imported.taskIds.has(event.entityId)
  if (kind === 'draft') return imported.approvalIds.has(`agent-${event.entityId}`)
  if (kind === 'note') return imported.memoryIds.has(`agent-import-${event.entityId}`)
  return false
}

export function activityFilterForShortcut(key: string): ActivityFilter | null {
  if (!/^[0-9]$/.test(key)) return null
  const digit = Number(key)
  if (digit < 1 || digit > ACTIVITY_FILTERS.length) return null
  return ACTIVITY_FILTERS[digit - 1].id
}

export function tabIndexForKey(key: string, current: number, count: number): number {
  if (count <= 0) return -1
  if (key === 'ArrowRight') return (current + 1) % count
  if (key === 'ArrowLeft') return (current - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return -1
}

/** Pending drafts/tasks submitted by agents that have not been added to the workspace yet. */
export function countUnreadSubmissions(
  events: readonly HubActivityEvent[],
  imported: ImportedSubmissions,
): number {
  return events.filter(event => {
    if (!isCompleteSubmission(event)) return false
    if (!BADGE_KINDS.has(payloadText(event, 'kind'))) return false
    return !isImportedSubmission(event, imported)
  }).length
}
