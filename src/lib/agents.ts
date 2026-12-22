import type { AgentId, MemoryEntry, PresenceState } from '@/types/domain'

/** The four agents in the order they appear across the dashboard. */
export const AGENT_ORDER: AgentId[] = ['jarvis', 'instinct', 'antigravity', 'opencode']

/** Friendly display name for an agent id (never show raw ids in the UI). */
export function agentLabel(id: AgentId | 'aayam'): string {
  if (id === 'jarvis') return 'Muse'
  if (id === 'instinct') return 'Instinct'
  if (id === 'antigravity') return 'Antigravity'
  if (id === 'opencode') return 'OpenCode'
  return 'You'
}

/** Which agent owns a memory source string (ECC entries belong to OpenCode). */
export function agentForMemorySource(source: string): AgentId | null {
  const s = String(source || '').toLowerCase()
  if (s.includes('antigravity')) return 'antigravity'
  if (s.includes('opencode') || s.includes('ecc')) return 'opencode'
  if (s.includes('muse') || s.includes('jarvis')) return 'jarvis'
  if (s.includes('instinct')) return 'instinct'
  return null
}

/** Count live (not deleted, not archived) memories that belong to an agent. */
export function agentMemoryCount(entries: MemoryEntry[], agent: AgentId): number {
  return entries.filter(
    e => !e.deletedAt && e.status !== 'archived' && agentForMemorySource(e.source) === agent,
  ).length
}

export type AgentConnection = 'online' | 'seen' | 'never'

/**
 * How connected an agent looks from the Hub's point of view.
 * "seen" means it has authenticated at least once (a heartbeat exists) even if
 * it is not online right now. "never" means the Hub has no heartbeat from it.
 */
export function agentConnection(
  id: AgentId,
  presence: Record<AgentId, PresenceState>,
  heartbeats: Partial<Record<AgentId, string>>,
): AgentConnection {
  if (presence[id] === 'online') return 'online'
  if (heartbeats[id]) return 'seen'
  return 'never'
}
