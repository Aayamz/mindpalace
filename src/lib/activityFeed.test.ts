import { describe, expect, it } from 'vitest'
import {
  activityFilterForShortcut,
  countUnreadSubmissions,
  filterActivityEvents,
  isCompleteSubmission,
  isImportedSubmission,
  payloadText,
  tabIndexForKey,
  type ImportedSubmissions,
} from '@/lib/activityFeed'
import type { HubActivityEvent } from '@/types/domain'

function makeEvent(overrides: Partial<HubActivityEvent>): HubActivityEvent {
  return {
    cursor: 1,
    id: 'event-1',
    actor: 'Antigravity',
    type: 'work.submitted',
    summary: 'Submitted work',
    entityType: 'work',
    entityId: 'entity-1',
    payload: {},
    createdAt: '2026-12-22T12:00:00.000Z',
    ...overrides,
  }
}

const noImports: ImportedSubmissions = {
  taskIds: new Set(),
  approvalIds: new Set(),
  memoryIds: new Set(),
}

describe('activity feed filtering', () => {
  const events: HubActivityEvent[] = [
    makeEvent({ id: 'task', cursor: 1, type: 'task.created', payload: { title: 'Task' } }),
    makeEvent({ id: 'submission', cursor: 2, type: 'work.submitted', payload: { kind: 'draft' } }),
    makeEvent({ id: 'approval', cursor: 3, type: 'approval.approved', payload: { title: 'Draft' } }),
    makeEvent({ id: 'submission-task', cursor: 4, type: 'work.submitted', payload: { kind: 'task' } }),
  ]

  it('returns every event for the all tab', () => {
    expect(filterActivityEvents(events, 'all').map(e => e.id)).toEqual([
      'task',
      'submission',
      'approval',
      'submission-task',
    ])
  })

  it('filters submissions to work.submitted events', () => {
    expect(filterActivityEvents(events, 'submissions').map(e => e.id)).toEqual(['submission', 'submission-task'])
  })

  it('filters approvals to approval.* events', () => {
    expect(filterActivityEvents(events, 'approvals').map(e => e.id)).toEqual(['approval'])
  })

  it('filters tasks to task.* events', () => {
    expect(filterActivityEvents(events, 'tasks').map(e => e.id)).toEqual(['task'])
  })

  it('does not mutate the input list', () => {
    const copy = [...events]
    filterActivityEvents(events, 'all')
    expect(events).toEqual(copy)
  })
})

describe('activity keyboard helpers', () => {
  it('maps number shortcuts 1-4 to filters and ignores others', () => {
    expect(activityFilterForShortcut('1')).toBe('all')
    expect(activityFilterForShortcut('2')).toBe('submissions')
    expect(activityFilterForShortcut('3')).toBe('approvals')
    expect(activityFilterForShortcut('4')).toBe('tasks')
    expect(activityFilterForShortcut('0')).toBeNull()
    expect(activityFilterForShortcut('5')).toBeNull()
    expect(activityFilterForShortcut('r')).toBeNull()
  })

  it('moves roving tab focus with arrow, Home and End keys', () => {
    expect(tabIndexForKey('ArrowRight', 0, 4)).toBe(1)
    expect(tabIndexForKey('ArrowRight', 3, 4)).toBe(0)
    expect(tabIndexForKey('ArrowLeft', 0, 4)).toBe(3)
    expect(tabIndexForKey('ArrowLeft', 2, 4)).toBe(1)
    expect(tabIndexForKey('Home', 2, 4)).toBe(0)
    expect(tabIndexForKey('End', 1, 4)).toBe(3)
    expect(tabIndexForKey('Enter', 1, 4)).toBe(-1)
    expect(tabIndexForKey('ArrowRight', 0, 0)).toBe(-1)
  })
})

describe('activity submissions', () => {
  it('reads only string payload fields', () => {
    const event = makeEvent({ payload: { title: 'Hello', count: 3 } })
    expect(payloadText(event, 'title')).toBe('Hello')
    expect(payloadText(event, 'count')).toBe('')
    expect(payloadText(event, 'missing')).toBe('')
  })

  it('treats submissions with kind, entity, title and body as complete', () => {
    expect(
      isCompleteSubmission(
        makeEvent({ payload: { kind: 'draft', title: 'Update', body: 'Copy' } }),
      ),
    ).toBe(true)
    expect(
      isCompleteSubmission(
        makeEvent({ payload: { kind: 'draft', title: 'Update', body: '' } }),
      ),
    ).toBe(false)
    expect(
      isCompleteSubmission(makeEvent({ entityId: '  ', payload: { kind: 'task', title: 'T', body: 'B' } })),
    ).toBe(false)
    expect(isCompleteSubmission(makeEvent({ type: 'task.created', payload: { kind: 'task' } }))).toBe(false)
  })

  it('detects imported submissions by kind-specific ids', () => {
    const imported: ImportedSubmissions = {
      taskIds: new Set(['task-1']),
      approvalIds: new Set(['agent-draft-1']),
      memoryIds: new Set(['agent-import-note-1']),
    }
    expect(isImportedSubmission(makeEvent({ entityId: 'task-1', payload: { kind: 'task' } }), imported)).toBe(true)
    expect(isImportedSubmission(makeEvent({ entityId: 'draft-1', payload: { kind: 'draft' } }), imported)).toBe(true)
    expect(isImportedSubmission(makeEvent({ entityId: 'note-1', payload: { kind: 'note' } }), imported)).toBe(true)
    expect(isImportedSubmission(makeEvent({ entityId: 'other', payload: { kind: 'task' } }), imported)).toBe(false)
    expect(isImportedSubmission(makeEvent({ payload: { kind: 'unknown' } }), imported)).toBe(false)
  })

  it('counts only pending complete drafts and tasks as unread', () => {
    const events = [
      makeEvent({ id: 'task', entityId: 'task-1', payload: { kind: 'task', title: 'T', body: 'B' } }),
      makeEvent({ id: 'draft', entityId: 'draft-1', payload: { kind: 'draft', title: 'T', body: 'B' } }),
      makeEvent({ id: 'draft-done', entityId: 'draft-2', payload: { kind: 'draft', title: 'T', body: 'B' } }),
      makeEvent({ id: 'note', entityId: 'note-1', payload: { kind: 'note', title: 'T', body: 'B' } }),
      makeEvent({ id: 'incomplete', entityId: 'task-2', payload: { kind: 'task', title: 'T', body: '' } }),
      makeEvent({ id: 'approval', entityId: 'a-1', type: 'approval.approved' }),
    ]
    const imported: ImportedSubmissions = {
      taskIds: new Set(),
      approvalIds: new Set(['agent-draft-2']),
      memoryIds: new Set(),
    }
    expect(countUnreadSubmissions(events, imported)).toBe(2)
    expect(countUnreadSubmissions(events, noImports)).toBe(3)
  })
})
