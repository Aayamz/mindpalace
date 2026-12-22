import { describe, expect, it } from 'vitest'
import { AGENT_ORDER, agentConnection, agentForMemorySource, agentLabel, agentMemoryCount } from '@/lib/agents'
import { createInitialState } from '@/lib/store'

describe('agent helpers', () => {
  it('lists the four agents in display order', () => {
    expect(AGENT_ORDER).toEqual(['jarvis', 'instinct', 'antigravity', 'opencode'])
  })

  it('uses friendly names everywhere', () => {
    expect(agentLabel('jarvis')).toBe('Muse')
    expect(agentLabel('instinct')).toBe('Instinct')
    expect(agentLabel('antigravity')).toBe('Antigravity')
    expect(agentLabel('opencode')).toBe('OpenCode')
    expect(agentLabel('aayam')).toBe('You')
  })

  it('maps memory sources to owning agents (ECC belongs to OpenCode)', () => {
    expect(agentForMemorySource('ECC')).toBe('opencode')
    expect(agentForMemorySource('OpenCode')).toBe('opencode')
    expect(agentForMemorySource('Muse')).toBe('jarvis')
    expect(agentForMemorySource('Instinct')).toBe('instinct')
    expect(agentForMemorySource('Antigravity')).toBe('antigravity')
    expect(agentForMemorySource('Sellbird')).toBeNull()
    expect(agentForMemorySource('')).toBeNull()
  })

  it('counts live memories per agent', () => {
    const state = createInitialState()
    const expectedMuse = state.memoryEntries.filter(
      e => !e.deletedAt && e.status !== 'archived' && agentForMemorySource(e.source) === 'jarvis',
    ).length
    expect(agentMemoryCount(state.memoryEntries, 'jarvis')).toBe(expectedMuse)
  })

  it('ignores deleted and archived entries when counting', () => {
    const base = createInitialState().memoryEntries[0]
    const entries = [
      { ...base, id: 'a', source: 'Instinct', status: 'active' as const },
      { ...base, id: 'b', source: 'Instinct', status: 'archived' as const },
      { ...base, id: 'c', source: 'Instinct', status: 'active' as const, deletedAt: '2026-12-22T00:00:00.000Z' },
      { ...base, id: 'd', source: 'Instinct', status: 'superseded' as const },
    ]
    expect(agentMemoryCount(entries, 'instinct')).toBe(2)
  })

  it('describes agent connection from presence and heartbeats', () => {
    const presence = {
      jarvis: 'copy-packet' as const,
      instinct: 'online' as const,
      antigravity: 'offline' as const,
      opencode: 'offline' as const,
    }
    const heartbeats = { jarvis: '2026-12-22T00:00:00.000Z', antigravity: '2026-12-22T00:00:00.000Z' }
    expect(agentConnection('instinct', presence, heartbeats)).toBe('online')
    expect(agentConnection('jarvis', presence, heartbeats)).toBe('seen')
    expect(agentConnection('antigravity', presence, heartbeats)).toBe('seen')
    expect(agentConnection('opencode', presence, heartbeats)).toBe('never')
  })
})
