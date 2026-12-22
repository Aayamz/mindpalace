import { describe, expect, it } from 'vitest'
import { buildMindGraph, filterGraphForAgent } from '@/lib/graph'
import { createInitialState } from '@/lib/store'
import type { AgentId, PresenceState } from '@/types/domain'

const PRESENCE: Record<AgentId, PresenceState> = {
  jarvis: 'copy-packet',
  antigravity: 'online',
  opencode: 'offline',
  instinct: 'offline',
}

describe('buildMindGraph', () => {
  it('returns unique node ids and only edges between existing nodes', () => {
    const { nodes, edges } = buildMindGraph(createInitialState(), PRESENCE)
    const ids = nodes.map(n => n.id)
    expect(new Set(ids).size).toBe(ids.length)
    const known = new Set(ids)
    for (const edge of edges) {
      expect(known.has(edge.from), `missing edge source ${edge.from}`).toBe(true)
      expect(known.has(edge.to), `missing edge target ${edge.to}`).toBe(true)
    }
  })

  it('creates all eight hub branches and a money-year node', () => {
    const { nodes } = buildMindGraph(createInitialState(), PRESENCE)
    const hubs = nodes.filter(n => n.isHub).map(n => n.id)
    expect(hubs).toEqual([
      'hub-memory',
      'hub-prospects',
      'hub-tasks',
      'global-mind',
      'hub-video',
      'hub-schedule',
      'hub-goals',
      'hub-money',
    ])
    expect(nodes.some(n => n.id === 'money-year')).toBe(true)
  })

  it('gives each of the four agents its own memory node joined to the Global Mind', () => {
    const state = createInitialState()
    const { nodes, edges } = buildMindGraph(state, PRESENCE)
    const mind = nodes.find(n => n.id === 'global-mind')!
    expect(mind.isHub).toBe(true)
    expect(mind.label).toBe('Global Mind')
    expect(mind.detail).toContain('Unified ECC memory')

    const agents = nodes.filter(n => n.metaKind === 'agent')
    expect(agents.map(a => a.metaId).sort()).toEqual(['antigravity', 'instinct', 'jarvis', 'opencode'])

    const memories = nodes.filter(n => n.metaKind === 'agent-memory')
    expect(memories.map(m => m.metaId).sort()).toEqual(['antigravity', 'instinct', 'jarvis', 'opencode'])

    for (const agent of agents) {
      const memoryNodeId = `mind-${agent.metaId}`
      const memoryNode = nodes.find(n => n.id === memoryNodeId)!
      expect(memoryNode).toBeTruthy()
      expect(memoryNode.branch).toBe('agents')
      expect(memoryNode.label).toMatch(/memory \(\d+\)$/)
      expect(edges.some(e => e.from === 'global-mind' && e.to === memoryNodeId)).toBe(true)
      expect(edges.some(e => e.from === memoryNodeId && e.to === agent.id)).toBe(true)
      expect(edges.some(e => e.from === 'global-mind' && e.to === agent.id)).toBe(false)
    }
    expect(edges.some(e => e.to === 'hub-agents' || e.from === 'hub-agents')).toBe(false)
  })

  it('routes each memory entry through its own agent memory node to the Global Mind', () => {
    const state = createInitialState()
    const { nodes, edges } = buildMindGraph(state, PRESENCE)

    const museEntry = state.memoryEntries.find(e => e.source === 'Muse')!
    const museNode = nodes.find(n => n.id === `mem-${museEntry.id}`)!
    expect(edges.some(e => e.from === museNode.id && e.to === 'mind-jarvis')).toBe(true)
    expect(edges.some(e => e.from === museNode.id && e.to === 'agent-jarvis')).toBe(false)

    const eccEntries = state.memoryEntries.filter(e => e.source === 'ECC')
    expect(nodes.find(n => n.id === 'mind-opencode')?.label).toBe(`OpenCode memory (${eccEntries.length})`)
    expect(nodes.find(n => n.id === 'mind-jarvis')?.label).toBe(
      `Muse memory (${state.memoryEntries.filter(e => e.source === 'Muse').length})`,
    )
    expect(nodes.find(n => n.id === 'mind-instinct')?.label).toBe('Instinct memory (0)')
    expect(nodes.find(n => n.id === 'mind-antigravity')?.label).toBe('Antigravity memory (0)')
  })

  it('links ECC memory nodes to opencode and flags pending approvals', () => {
    const state = createInitialState()
    const { nodes, edges } = buildMindGraph(state, PRESENCE)

    const eccEntry = state.memoryEntries.find(e => e.source === 'ECC')!
    const eccNode = nodes.find(n => n.id === `mem-${eccEntry.id}`)!
    expect(eccNode).toBeTruthy()
    expect(edges.some(e => e.from === eccNode.id && e.to === 'mind-opencode')).toBe(true)
    expect(edges.some(e => e.from === 'mind-opencode' && e.to === 'agent-opencode')).toBe(true)

    const pending = state.approvals.find(a => a.status === 'pending')!
    expect(nodes.find(n => n.id === `apr-${pending.id}`)?.alert).toBe(true)

    const openCode = nodes.find(n => n.id === 'agent-opencode')!
    expect(openCode.label).toContain('offline')
    expect(openCode.alert).toBe(true)
    expect(nodes.find(n => n.id === 'agent-antigravity')?.alert).toBe(false)
  })

  it('filters the graph to one agent brain path', () => {
    const state = createInitialState()
    const full = buildMindGraph(state, PRESENCE)
    const focused = filterGraphForAgent(full.nodes, full.edges, 'jarvis')
    const ids = focused.nodes.map(n => n.id)
    expect(ids).toContain('global-mind')
    expect(ids).toContain('mind-jarvis')
    expect(ids).toContain('agent-jarvis')
    expect(ids).not.toContain('agent-opencode')
    expect(ids).not.toContain('mind-opencode')
    expect(ids).not.toContain('hub-tasks')

    const museMem = state.memoryEntries.find(e => e.source === 'Muse')!
    expect(ids).toContain(`mem-${museMem.id}`)

    const known = new Set(ids)
    for (const edge of focused.edges) {
      expect(known.has(edge.from), `missing edge source ${edge.from}`).toBe(true)
      expect(known.has(edge.to), `missing edge target ${edge.to}`).toBe(true)
    }
    expect(focused.edges.some(e => e.from === 'global-mind' && e.to === 'mind-jarvis')).toBe(true)
    expect(focused.edges.some(e => e.from === 'mind-jarvis' && e.to === 'agent-jarvis')).toBe(true)
  })

  it('returns only the brain path when an agent has no memories yet', () => {
    const state = createInitialState()
    state.memoryEntries = []
    const full = buildMindGraph(state, PRESENCE)
    const focused = filterGraphForAgent(full.nodes, full.edges, 'instinct')
    expect(focused.nodes.map(n => n.id).sort()).toEqual(['agent-instinct', 'global-mind', 'mind-instinct'])
    expect(focused.edges).toHaveLength(2)
  })

  it('reflects live task and goal completion state', () => {
    const state = createInitialState()
    state.tasks = state.tasks.map((t, i) => (i === 0 ? { ...t, done: true } : t))
    state.goals = state.goals.map((g, i) => (i === 0 ? { ...g, done: true } : g))
    const { nodes } = buildMindGraph(state, PRESENCE)
    const open = state.tasks.filter(t => !t.done).length
    expect(nodes.find(n => n.id === 'hub-tasks')?.label).toBe(`Pipeline (${open} open)`)
    expect(nodes.find(n => n.id === 'hub-goals')?.detail).toBe(`1/${state.goals.length} goals completed.`)
  })

  it('caps memory and prospect nodes for legibility while keeping hubs accurate', () => {
    const state = createInitialState()
    state.memoryEntries = Array.from({ length: 50 }, (_, i) => ({
      ...state.memoryEntries[0],
      id: `bulk-${i}`,
    }))
    state.prospects = Array.from({ length: 60 }, (_, i) => ({
      ...state.prospects[0],
      id: `pbulk-${i}`,
    }))
    const { nodes } = buildMindGraph(state, PRESENCE)
    expect(nodes.filter(n => n.branch === 'memory' && !n.isHub).length).toBe(36)
    expect(nodes.filter(n => n.branch === 'prospects' && !n.isHub).length).toBe(24)
    expect(nodes.find(n => n.id === 'hub-memory')?.label).toBe('Memory (50)')
    expect(nodes.find(n => n.id === 'hub-prospects')?.label).toBe('Prospects (60)')
  })
})
