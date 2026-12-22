import { describe, expect, it } from 'vitest'
import type { SphereNode } from '@/components/NeuronSphere'
import { explainMemory, explainNode, memoryDisplayTitle } from '@/lib/explain'
import { createInitialState } from '@/lib/store'
import type { MemoryEntry } from '@/types/domain'

const makeMemory = (overrides: Partial<MemoryEntry> = {}): MemoryEntry => ({
  id: 'mem_1',
  source: 'Muse',
  scope: 'global',
  text: 'Nothing sends without Aayam exact-word approval.',
  confidence: 0.95,
  status: 'active',
  trust: 'unreviewed',
  supersededBy: null,
  updatedAt: '2026-12-22T01:00:00.000Z',
  deletedAt: null,
  ...overrides,
})

describe('memoryDisplayTitle', () => {
  it('extracts the conversation name from Antigravity entries', () => {
    const m = makeMemory({
      source: 'Antigravity',
      text: 'Antigravity conversation "Exporting Work to Bridge Memory" (last active 2026-12-21).\nUser requests:\n- read bridge memory',
    })
    expect(memoryDisplayTitle(m)).toBe('Exporting Work to Bridge Memory')
  })

  it('extracts the session name from OpenCode entries', () => {
    const m = makeMemory({
      source: 'OpenCode',
      text: 'opencode session "Mindpalace build with ECC" in ~ (updated 2026-12-22).\nFirst ask: can you continue building this project?',
    })
    expect(memoryDisplayTitle(m)).toBe('Mindpalace build with ECC')
  })

  it('uses a leading title before a colon when it is descriptive', () => {
    const m = makeMemory({
      source: 'ECC',
      text: 'Approved 38 video-shotcraft Shots & 7-Reel Pacing DNA: Approved video-shotcraft shot whitelist (38 cards ONLY).',
    })
    expect(memoryDisplayTitle(m)).toBe('Approved 38 video-shotcraft Shots & 7-Reel Pacing DNA')
  })

  it('falls back to the first sentence and strips the trailing period', () => {
    expect(memoryDisplayTitle(makeMemory())).toBe('Nothing sends without Aayam exact-word approval')
  })

  it('clips long plain titles with an ellipsis', () => {
    const long = 'A'.repeat(120)
    const title = memoryDisplayTitle(makeMemory({ text: long }))
    expect(title.length).toBeLessThanOrEqual(65)
    expect(title.endsWith('…')).toBe(true)
  })
})

describe('explainMemory', () => {
  it('explains an Antigravity conversation in plain language', () => {
    const m = makeMemory({
      source: 'Antigravity',
      scope: 'video',
      text: 'Antigravity conversation "Exporting Work to Bridge Memory" (last active 2026-12-21).\nUser requests:\n- This is running on my pc and deployed on the given url, read bridge memory, export your ECC instincts and current video plan.',
    })
    const e = explainMemory(m)
    expect(e.eyebrow).toMatch(/Antigravity/i)
    expect(e.title).toBe('Exporting Work to Bridge Memory')
    expect(e.what).toContain('Exporting Work to Bridge Memory')
    expect(e.what).toMatch(/read bridge memory/i)
    expect(e.why).toMatch(/Antigravity/i)
    expect(e.importance).toMatch(/video/i)
    expect(e.details.join(' ')).toContain('Antigravity')
    const main = `${e.what} ${e.why} ${e.importance}`.toLowerCase()
    expect(main).not.toContain('unreviewed')
    expect(main).not.toContain('[antigravity')
    expect(main).not.toContain('scope')
  })

  it('explains an OpenCode session in plain language', () => {
    const m = makeMemory({
      source: 'OpenCode',
      scope: 'code',
      text: 'opencode session "Mindpalace build with ECC" in ~ (updated 2026-12-22).\nFirst ask: "C:\\project" can you continue building this project where antigravity left it?\nLatest answer: Done.',
    })
    const e = explainMemory(m)
    expect(e.title).toBe('Mindpalace build with ECC')
    expect(e.what).toContain('Mindpalace build with ECC')
    expect(e.what).toMatch(/continue building this project/i)
    expect(e.why).toMatch(/OpenCode/i)
    expect(e.importance).toMatch(/engineering|code/i)
  })

  it('explains an ECC vault rule with its title and verified status', () => {
    const m = makeMemory({
      source: 'ECC',
      scope: 'video',
      trust: 'verified',
      text: 'Approved 38 video-shotcraft Shots & 7-Reel Pacing DNA: Approved video-shotcraft shot whitelist (38 cards ONLY, Agency style):\nUI/Lists/Carousels: avatar-bracket-carousel.',
    })
    const e = explainMemory(m)
    expect(e.title).toBe('Approved 38 video-shotcraft Shots & 7-Reel Pacing DNA')
    expect(e.what).toContain('Approved video-shotcraft shot whitelist')
    expect(e.why).toMatch(/ECC/)
    expect(e.importance).toMatch(/video/i)
    expect(e.importance).toMatch(/verified/i)
  })

  it('explains a Muse rule and flags selling/money implications', () => {
    const m = makeMemory({
      source: 'Muse',
      scope: 'selling',
      text: 'Prices locked: dashboard ₹30k first two clients then ₹50k/₹75k; motion ₹15k/mo.',
    })
    const e = explainMemory(m)
    expect(e.eyebrow).toMatch(/Muse/i)
    expect(e.why).toMatch(/Muse/)
    expect(e.importance).toMatch(/sell|revenue|client/i)
    expect(e.importance).toMatch(/pricing|money|charge|earn/i)
  })

  it('explains Sellbird sales context', () => {
    const m = makeMemory({
      source: 'Sellbird',
      scope: 'selling',
      text: 'Sellbird: 40 prospects imported and scored. 15 drafts ready, 0 sent.',
    })
    const e = explainMemory(m)
    expect(e.why).toMatch(/Sellbird/)
    expect(e.importance).toMatch(/sell|revenue|client/i)
  })

  it('notes archived and superseded entries instead of presenting them as active rules', () => {
    const archived = explainMemory(makeMemory({ status: 'archived' }))
    expect(archived.importance).toMatch(/archived/i)
    const superseded = explainMemory(makeMemory({ status: 'superseded', supersededBy: 'mem_new' }))
    expect(superseded.importance).toMatch(/replaced/i)
  })

  it('distinguishes verified from unreviewed trust in plain words', () => {
    const verified = explainMemory(makeMemory({ trust: 'verified' }))
    expect(verified.importance).toMatch(/verified/i)
    const unreviewed = explainMemory(makeMemory({ trust: 'unreviewed' }))
    expect(unreviewed.importance).toMatch(/not been reviewed|hasn't been reviewed/i)
  })

  it('puts raw metadata in details, not in the plain sections', () => {
    const e = explainMemory(makeMemory({ source: 'OpenCode', scope: 'project', confidence: 0.72 }))
    expect(e.details.join(' ')).toMatch(/OpenCode/)
    expect(e.details.join(' ')).toMatch(/72%/)
    expect(e.what).not.toContain('72%')
  })
})

describe('explainNode', () => {
  it('resolves memory nodes through the state entry', () => {
    const state = createInitialState()
    const entry = state.memoryEntries.find(e => e.source === 'ECC')!
    const node: SphereNode = {
      id: `mem-${entry.id}`,
      label: 'raw label',
      branch: 'memory',
      detail: '[ECC × video × active] raw jargon',
      metaKind: 'memory',
      metaId: entry.id,
    }
    const e = explainNode(node, state)
    const direct = explainMemory(entry)
    expect(e.what).toBe(direct.what)
    expect(e.why).toBe(direct.why)
    expect(e.importance).toBe(direct.importance)
  })

  it('explains non-memory nodes with the same three plain sections', () => {
    const state = createInitialState()
    const nodes: SphereNode[] = [
      { id: 'hub-memory', label: 'Memory', branch: 'memory', detail: '', isHub: true },
      { id: 'hub-tasks', label: 'Pipeline', branch: 'tasks', detail: '', isHub: true },
      { id: 'pro-x', label: 'Prospect', branch: 'prospects', detail: '', metaKind: 'prospect', metaId: state.prospects[0].id },
      { id: 'task-x', label: 'Task', branch: 'tasks', detail: '', metaKind: 'task', metaId: state.tasks[0].id },
      { id: 'apr-x', label: 'Approval', branch: 'tasks', detail: '', metaKind: 'approval', metaId: state.approvals[0].id },
      { id: 'agent-x', label: 'Agent', branch: 'agents', detail: '', metaKind: 'agent', metaId: 'opencode' },
      { id: 'mind-x', label: 'Agent memory', branch: 'agents', detail: '', metaKind: 'agent-memory', metaId: 'jarvis' },
      { id: 'global-mind', label: 'Global Mind', branch: 'agents', detail: '', isHub: true },
      { id: 'ms-x', label: 'Milestone', branch: 'schedule', detail: '', metaKind: 'milestone', metaId: state.milestones[0].id },
      { id: 'goal-x', label: 'Goal', branch: 'goals', detail: '', metaKind: 'goal', metaId: state.goals[0].id },
      { id: 'money-year', label: 'Year', branch: 'money', detail: '', metaKind: 'money' },
    ]
    for (const node of nodes) {
      const e = explainNode(node, state)
      expect(e.what.length, node.id).toBeGreaterThan(10)
      expect(e.why.length, node.id).toBeGreaterThan(10)
      expect(e.importance.length, node.id).toBeGreaterThan(10)
      const main = `${e.what} ${e.why} ${e.importance}`
      expect(main, node.id).not.toMatch(/\[[^\]]*×/)
      expect(main.toLowerCase(), node.id).not.toMatch(/\bundefined\b/)
      expect(main.toLowerCase(), node.id).not.toMatch(/\bnan\b/)
    }
  })

  it('explains an agent memory node as connected to the unified ECC brain', () => {
    const state = createInitialState()
    const e = explainNode(
      { id: 'mind-jarvis', label: 'Muse memory', branch: 'agents', detail: '', metaKind: 'agent-memory', metaId: 'jarvis' },
      state,
    )
    expect(e.title).toBe('Muse memory')
    expect(e.what).toContain('Global Mind')
    expect(e.what).toContain('unified ECC memory')
    expect(e.details.join(' ')).toContain('Muse')
  })

  it('falls back to the node detail for unknown node kinds', () => {
    const e = explainNode(
      { id: 'mystery', label: 'Mystery', branch: 'other', detail: 'Raw detail' },
      createInitialState(),
    )
    expect(e.what).toContain('Raw detail')
    expect(e.why.length).toBeGreaterThan(0)
    expect(e.importance.length).toBeGreaterThan(0)
  })
})
