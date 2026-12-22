import { afterEach, describe, expect, it, vi } from 'vitest'
import { getQueuedActivity, isHubActivityPage, queueActivity, removeQueuedActivity, taskActivity } from '@/lib/activity'
import type { PendingActivity } from '@/lib/activity'

function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: key => values.get(key) ?? null,
    key: index => [...values.keys()][index] ?? null,
    removeItem: key => values.delete(key),
    setItem: (key, value) => values.set(key, value),
  }
}

const event = (id: string): PendingActivity => ({
  id,
  actor: 'Dashboard',
  type: 'task.completed',
  summary: 'Task completed: Test task',
  entityType: 'task',
  entityId: 'task-1',
  payload: { title: 'Test task', owner: 'opencode' },
  createdAt: '2026-12-22T12:00:00.000Z',
})

describe('activity outbox', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('accepts valid activity pages and rejects malformed event shapes or cursors', () => {
    const validEvent = {
      cursor: 1,
      id: 'event-1',
      actor: 'Dashboard',
      type: 'task.created',
      summary: 'Task created: Example',
      entityType: 'task',
      entityId: 'task-1',
      payload: { title: 'Example' },
      createdAt: '2026-12-22T12:00:00.000Z',
    }

    expect(isHubActivityPage({ events: [validEvent], nextCursor: 1, hasMore: false })).toBe(true)
    expect(isHubActivityPage({ events: [{ ...validEvent, entityId: '' }], nextCursor: 1, hasMore: false })).toBe(false)
    expect(isHubActivityPage({ events: [{ ...validEvent, type: 'admin.read' }], nextCursor: 1, hasMore: false })).toBe(false)
    expect(isHubActivityPage({ events: [{ ...validEvent, createdAt: 'bad-date' }], nextCursor: 1, hasMore: false })).toBe(false)
    expect(isHubActivityPage({ events: [validEvent], nextCursor: -1, hasMore: false })).toBe(false)
    expect(isHubActivityPage({ events: 'not-an-array', nextCursor: 1, hasMore: false })).toBe(false)
  })

  it('creates task events with a dashboard actor and useful task context', () => {
    const item = taskActivity(
      'task.completed',
      { id: 'task-42', text: 'Sync agents', owner: 'antigravity' },
      '2026-12-22T12:00:00.000Z',
    )

    expect(item).toMatchObject({
      actor: 'Dashboard',
      type: 'task.completed',
      summary: 'Task completed: Sync agents',
      entityId: 'task-42',
      payload: { title: 'Sync agents', owner: 'antigravity' },
      createdAt: '2026-12-22T12:00:00.000Z',
    })
    expect(item.id).toBeTruthy()
  })

  it('uses a fallback id when randomUUID is unavailable and covers lifecycle summaries', () => {
    vi.stubGlobal('crypto', {})
    const created = taskActivity('task.created', { id: 't1', text: ' Create task ', owner: 'aayam' })
    const updated = taskActivity('task.updated', { id: 't1', text: 'Update task', owner: 'aayam' })
    const deleted = taskActivity('task.deleted', { id: 't1', text: 'Delete task', owner: 'aayam' })
    const restored = taskActivity('task.restored', { id: 't1', text: 'Restore task', owner: 'aayam' })

    expect(created.id).toMatch(/^activity-/)
    expect(created.summary).toBe('Task created: Create task')
    expect(updated.summary).toBe('Task updated: Update task')
    expect(deleted.summary).toBe('Task deleted: Delete task')
    expect(restored.summary).toBe('Task restored: Restore task')
    expect(() => taskActivity('work.submitted' as never, { id: 't1', text: 'x', owner: 'aayam' })).toThrow(
      'Unsupported task activity type',
    )
  })

  it('queues events once and removes only acknowledged event ids', () => {
    const storage = memoryStorage()
    queueActivity(event('one'), storage)
    queueActivity(event('one'), storage)
    queueActivity(event('two'), storage)

    expect(getQueuedActivity(storage).map(item => item.id)).toEqual(['one', 'two'])
    expect(removeQueuedActivity(['one'], storage).map(item => item.id)).toEqual(['two'])
  })

  it('recovers from invalid or unexpected persisted outbox data', () => {
    const storage = memoryStorage()
    storage.setItem('mindpalace-activity-outbox-v1', '{bad json')
    expect(getQueuedActivity(storage)).toEqual([])
    storage.setItem('mindpalace-activity-outbox-v1', '{"unexpected":true}')
    expect(getQueuedActivity(storage)).toEqual([])
    storage.setItem('mindpalace-activity-outbox-v1', JSON.stringify([null, { id: 'broken' }, event('valid')]))
    expect(getQueuedActivity(storage).map(item => item.id)).toEqual(['valid'])
  })
})
