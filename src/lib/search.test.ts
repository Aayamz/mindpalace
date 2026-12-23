import { describe, expect, it } from 'vitest'
import { buildCommandSearchIndex, snippet } from '@/lib/search'
import type { MindPalaceState } from '@/types/domain'

const state: Pick<MindPalaceState, 'memoryEntries' | 'tasks' | 'approvals' | 'prospects'> = {
  memoryEntries: [
    {
      id: 'm1',
      source: 'Muse',
      scope: 'global',
      text: 'Always approve exact wording before outreach',
      confidence: 0.9,
      status: 'active',
      trust: 'verified',
      updatedAt: '2026-12-22T12:00:00.000Z',
    },
    {
      id: 'm2',
      source: 'ECC',
      scope: 'code',
      text: 'Deleted note should be hidden',
      confidence: 0.8,
      status: 'archived',
      trust: 'unreviewed',
      updatedAt: '2026-12-23T12:00:00.000Z',
      deletedAt: '2026-12-23T13:00:00.000Z',
    },
  ],
  approvals: [
    {
      id: 'a1',
      title: 'Batch 1 cold email',
      channel: 'email',
      targetRef: 'p1',
      draftText: 'Hi Anand, here is the exact wording.',
      status: 'pending',
      updatedAt: '2026-12-22T12:00:00.000Z',
    },
  ],
  tasks: [
    {
      id: 't1',
      text: 'Send launch note',
      when: 'today',
      column: 'approval',
      done: false,
      priority: 'high',
      owner: 'opencode',
    },
  ],
  prospects: [
    {
      id: 'p1',
      name: 'Anand Tutorials',
      tag: 'Coaching',
      score: 82,
      status: 'contacted',
      offer: 'motion',
      note: 'Wants monthly reels',
    },
  ],
}

describe('command search index', () => {
  it('builds searchable records for memory, approvals, tasks and prospects', () => {
    const index = buildCommandSearchIndex(state)
    expect(index.memory.map(r => r.id)).toEqual(['m1'])
    expect(index.approvals.map(r => r.id)).toEqual(['a1'])
    expect(index.tasks.map(r => r.id)).toEqual(['t1'])
    expect(index.prospects.map(r => r.id)).toEqual(['p1'])

    expect(index.memory[0].subtitle).toContain('verified')
    expect(index.approvals[0].searchValue).toContain('exact wording')
    expect(index.tasks[0].subtitle).toContain('Needs approval')
    expect(index.tasks[0].searchValue).toContain('opencode')
    expect(index.prospects[0].searchValue).toContain('monthly reels')
    expect(index.prospects[0].searchValue).toContain('82')
  })

  it('sorts memory by most recently updated and hides deleted entries', () => {
    const index = buildCommandSearchIndex({
      ...state,
      memoryEntries: [
        { ...state.memoryEntries[0], id: 'old', updatedAt: '2026-01-01T00:00:00.000Z' },
        { ...state.memoryEntries[0], id: 'new', updatedAt: '2026-12-01T00:00:00.000Z' },
      ],
    })
    expect(index.memory.map(r => r.id)).toEqual(['new', 'old'])
  })

  it('keeps titles readable with truncation', () => {
    expect(snippet('  hello   world  ')).toBe('hello world')
    expect(snippet('abcdefghij', 5)).toBe('abcd…')
  })
})
