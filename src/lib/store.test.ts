import { describe, expect, it } from 'vitest'
import { createInitialState, hydrateState, mergeMemoryEntries } from '@/lib/store'
import type { MemoryEntry } from '@/types/domain'

const makeEntry = (overrides: Partial<MemoryEntry> = {}): MemoryEntry => ({
  id: 'mem_1',
  source: 'ECC',
  scope: 'code',
  text: 'Rule one',
  confidence: 0.9,
  status: 'active',
  trust: 'verified',
  supersededBy: null,
  updatedAt: '2026-12-22T01:00:00.000Z',
  deletedAt: null,
  ...overrides,
})

describe('createInitialState', () => {
  it('seeds a complete, approval-gated workspace', () => {
    const state = createInitialState()
    expect(state.approvals.length).toBeGreaterThan(0)
    expect(state.approvals.every(a => a.status === 'pending')).toBe(true)
    expect(state.tasks.length).toBeGreaterThan(0)
    expect(state.tasks.some(t => t.column === 'approval')).toBe(true)
    expect(state.memoryEntries.length).toBeGreaterThan(0)
    expect(state.memoryEntries.every(e => e.status === 'active' && e.trust === 'unreviewed')).toBe(true)
    expect(state.tombstones).toEqual({ prospects: [], tasks: [], milestones: [], goals: [], approvals: [] })
    expect(state.memoryPolicy.lastSync).toBeNull()
  })

  it('links approval-gated seed tasks to pending drafts', () => {
    const state = createInitialState()
    const linked = state.tasks.filter(t => t.approvalId)
    expect(linked.map(t => t.id)).toEqual(['t2', 't4', 't5'])
    for (const task of linked) {
      expect(state.approvals.find(a => a.id === task.approvalId)?.status).toBe('pending')
    }
  })
})

describe('mergeMemoryEntries', () => {
  it('keeps the newest version of each id under last-write-wins', () => {
    const local = [makeEntry({ text: 'Local version', updatedAt: '2026-12-22T02:00:00.000Z' })]
    const incoming = [makeEntry({ text: 'Older remote', updatedAt: '2026-12-22T01:00:00.000Z' })]
    expect(mergeMemoryEntries(local, incoming)[0].text).toBe('Local version')

    const newer = [makeEntry({ text: 'Newer remote', updatedAt: '2026-12-22T03:00:00.000Z' })]
    expect(mergeMemoryEntries(local, newer)[0].text).toBe('Newer remote')
  })

  it('applies tombstones when the deleted version is newest', () => {
    const local = [makeEntry()]
    const remote = [makeEntry({ text: 'Deleted', deletedAt: '2026-12-22T02:00:00.000Z', updatedAt: '2026-12-22T02:00:00.000Z' })]
    const merged = mergeMemoryEntries(local, remote)
    expect(merged).toHaveLength(1)
    expect(merged[0].deletedAt).toBe('2026-12-22T02:00:00.000Z')
  })

  it('skips malformed rows and normalizes fields', () => {
    const merged = mergeMemoryEntries([], [
      { id: '', text: 'no id' } as MemoryEntry,
      { id: 'x', text: 'no id kept?' } as MemoryEntry,
      {
        id: 'bad_fields',
        source: '',
        scope: 'nonsense' as MemoryEntry['scope'],
        text: 'Normalize me',
        confidence: 4,
        status: undefined as unknown as MemoryEntry['status'],
        trust: undefined as unknown as MemoryEntry['trust'],
        updatedAt: 'not-a-date',
      } as unknown as MemoryEntry,
    ])
    expect(merged.map(e => e.id)).toEqual(['x', 'bad_fields'])
    const normalized = merged.find(e => e.id === 'bad_fields')!
    expect(normalized.source).toBe('unknown')
    expect(normalized.scope).toBe('global')
    expect(normalized.confidence).toBe(1)
    expect(normalized.status).toBe('active')
    expect(normalized.trust).toBe('unreviewed')
    expect(Number.isNaN(Date.parse(normalized.updatedAt))).toBe(false)
  })

  it('sorts results newest first', () => {
    const merged = mergeMemoryEntries(
      [
        makeEntry({ id: 'a', updatedAt: '2026-12-20T00:00:00.000Z' }),
        makeEntry({ id: 'b', updatedAt: '2026-12-22T00:00:00.000Z' }),
        makeEntry({ id: 'c', updatedAt: '2026-12-21T00:00:00.000Z' }),
      ],
      [],
    )
    expect(merged.map(e => e.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('hydrateState', () => {
  it('returns fresh seed state for empty or invalid input', () => {
    expect(hydrateState(null).tasks.length).toBe(createInitialState().tasks.length)
    expect(hydrateState('nope').approvals.length).toBe(createInitialState().approvals.length)
  })

  it('respects tombstones while restoring new seed entries', () => {
    const base = createInitialState()
    const deletedId = base.prospects[0].id
    const hydrated = hydrateState({
      prospects: base.prospects.filter(p => p.id !== deletedId),
      tombstones: { prospects: [deletedId], tasks: [], milestones: [], goals: [], approvals: [] },
    })
    expect(hydrated.prospects.some(p => p.id === deletedId)).toBe(false)
    // A seed prospect not present in saved state and not tombstoned is restored.
    const missingId = base.prospects[1].id
    const hydrated2 = hydrateState({ prospects: base.prospects.filter(p => p.id !== deletedId && p.id !== missingId) })
    expect(hydrated2.prospects.some(p => p.id === missingId)).toBe(true)
  })

  it('migrates legacy tasks and merges saved memory with seed memory', () => {
    const hydrated = hydrateState({
      tasks: [{ id: 'legacy1', text: 'Approve batch 1', when: '10am', done: false }],
      memoryEntries: [makeEntry({ id: 'remote1', updatedAt: '2030-01-01T00:00:00.000Z' })],
    })
    const legacy = hydrated.tasks.find(t => t.id === 'legacy1')!
    expect(legacy.column).toBe('approval')
    expect(legacy.priority).toBe('medium')
    expect(legacy.owner).toBe('aayam')
    const remote = hydrated.memoryEntries.find(e => e.id === 'remote1')
    expect(remote?.text).toBe('Rule one')
    expect(hydrated.memoryEntries.some(e => e.id === 'me1')).toBe(true)
  })

  it('drops the legacy "never" sync sentinel', () => {
    const hydrated = hydrateState({ memoryPolicy: { approvalBeforeShare: true, projectScoped: false, lastSync: 'never' } })
    expect(hydrated.memoryPolicy.lastSync).toBeNull()
    expect(hydrated.memoryPolicy.projectScoped).toBe(false)
  })
})
