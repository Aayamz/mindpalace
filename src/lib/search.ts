import type { MindPalaceState, TaskColumn } from '@/types/domain'

export type SearchRecordKind = 'memory' | 'approval' | 'task' | 'prospect'

export interface SearchRecord {
  id: string
  kind: SearchRecordKind
  title: string
  subtitle: string
  /** Full searchable text used by the command palette filter. */
  searchValue: string
}

export interface CommandSearchIndex {
  memory: SearchRecord[]
  approvals: SearchRecord[]
  tasks: SearchRecord[]
  prospects: SearchRecord[]
}

const COLUMN_LABELS: Record<TaskColumn, string> = {
  queued: 'Queued',
  approval: 'Needs approval',
  active: 'Active',
  done: 'Done',
}

export function snippet(text: string, max = 72): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  return `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

export function buildCommandSearchIndex(
  state: Pick<MindPalaceState, 'memoryEntries' | 'tasks' | 'approvals' | 'prospects'>,
): CommandSearchIndex {
  const memory = [...state.memoryEntries]
    .filter(entry => !entry.deletedAt)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map<SearchRecord>(entry => ({
      id: entry.id,
      kind: 'memory',
      title: snippet(entry.text) || 'Untitled memory',
      subtitle: `${entry.source} · ${entry.scope} · ${entry.status}${entry.trust === 'verified' ? ' · verified' : ''}`,
      searchValue: [
        entry.text,
        entry.source,
        entry.scope,
        entry.status,
        entry.trust,
        'memory',
        entry.id,
      ].join(' '),
    }))

  const approvals = state.approvals.map<SearchRecord>(apr => ({
    id: apr.id,
    kind: 'approval',
    title: apr.title,
    subtitle: `${apr.status} · ${apr.channel}${apr.targetRef ? ` · ${apr.targetRef}` : ''}`,
    searchValue: [
      apr.title,
      apr.draftText,
      apr.channel,
      apr.status,
      apr.targetRef ?? '',
      'approval draft',
      apr.id,
    ].join(' '),
  }))

  const tasks = state.tasks.map<SearchRecord>(task => ({
    id: task.id,
    kind: 'task',
    title: snippet(task.text) || 'Untitled task',
    subtitle: `${COLUMN_LABELS[task.column]} · ${task.owner} · ${task.priority}${task.done ? ' · done' : ''}`,
    searchValue: [
      task.text,
      task.owner,
      task.column,
      task.priority,
      task.done ? 'done' : 'open',
      'task',
      task.id,
    ].join(' '),
  }))

  const prospects = state.prospects.map<SearchRecord>(prospect => ({
    id: prospect.id,
    kind: 'prospect',
    title: prospect.name,
    subtitle: `${prospect.tag} · ${prospect.offer} · score ${prospect.score}`,
    searchValue: [
      prospect.name,
      prospect.tag,
      prospect.offer,
      prospect.status,
      prospect.note ?? '',
      String(prospect.score),
      'prospect',
      prospect.id,
    ].join(' '),
  }))

  return { memory, approvals, tasks, prospects }
}
