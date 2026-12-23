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
