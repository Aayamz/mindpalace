import type { AgentId, HubHealthResponse, PresenceState } from '@/types/domain'

/** A heartbeat is fresh when it arrived within this window (worker default ticks every 20s). */
export const HEARTBEAT_FRESH_MS = 90_000

/**
 * Derive honest agent presence from the hub health payload.
 * A hub being reachable does not mean an agent is online — only a recent heartbeat does.
 */
export function presenceFromHealth(
  health: HubHealthResponse,
  now = Date.now(),
  freshMs = HEARTBEAT_FRESH_MS,
): Record<AgentId, PresenceState> {
  // Compare heartbeats against the hub's clock when it reports one: the browser
  // and the Cloudflare edge can disagree by minutes, which would otherwise mark
  // fresh heartbeats as "future" or "stale".
  const hubNow = typeof health.now === 'string' ? Date.parse(health.now) : Number.NaN
  const reference = Number.isNaN(hubNow) ? now : hubNow
  const heartbeatAt = new Map<string, number>()
  for (const hb of health.heartbeats || []) {
    if (!hb?.agent) continue
    const ts = Date.parse(hb.last_seen)
    if (!Number.isNaN(ts)) heartbeatAt.set(hb.agent, ts)
  }

  const isFresh = (agent: AgentId) => {
    const ts = heartbeatAt.get(agent)
    if (ts === undefined) return false
    const age = reference - ts
    return age <= freshMs && age >= -freshMs
  }

  return {
    jarvis: isFresh('jarvis') || health.museAdapter === 'webhook' ? 'online' : 'copy-packet',
    antigravity: isFresh('antigravity') ? 'online' : 'offline',
    opencode: isFresh('opencode') ? 'online' : 'offline',
    instinct: isFresh('instinct') ? 'online' : 'offline',
  }
}
