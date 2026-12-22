import { describe, expect, it } from 'vitest'
import { HEARTBEAT_FRESH_MS, presenceFromHealth } from '@/lib/presence'
import type { HubHealthResponse } from '@/types/domain'

const NOW = Date.parse('2026-12-22T05:00:00.000Z')
const iso = (deltaMs: number) => new Date(NOW + deltaMs).toISOString()

const health = (overrides: Partial<HubHealthResponse> = {}): HubHealthResponse => ({
  ok: true,
  museAdapter: 'copy-packet',
  heartbeats: [],
  ...overrides,
})

describe('presenceFromHealth', () => {
  it('marks agents online only when their heartbeat is fresh', () => {
    const result = presenceFromHealth(
      health({
        heartbeats: [
          { agent: 'antigravity', last_seen: iso(-10_000) },
          { agent: 'opencode', last_seen: iso(-HEARTBEAT_FRESH_MS + 1) },
          { agent: 'instinct', last_seen: iso(-1_000) },
        ],
      }),
      NOW,
    )
    expect(result).toEqual({ jarvis: 'copy-packet', antigravity: 'online', opencode: 'online', instinct: 'online' })
  })

  it('marks stale heartbeats offline', () => {
    const result = presenceFromHealth(
      health({
        heartbeats: [
          { agent: 'antigravity', last_seen: iso(-HEARTBEAT_FRESH_MS - 1) },
          { agent: 'opencode', last_seen: iso(-10 * 60_000) },
          { agent: 'instinct', last_seen: iso(-10 * 60_000) },
        ],
      }),
      NOW,
    )
    expect(result).toEqual({ jarvis: 'copy-packet', antigravity: 'offline', opencode: 'offline', instinct: 'offline' })
  })

  it('marks missing or malformed heartbeats offline', () => {
    const result = presenceFromHealth(
      health({ heartbeats: [{ agent: 'antigravity', last_seen: 'not-a-date' }] }),
      NOW,
    )
    expect(result).toEqual({ jarvis: 'copy-packet', antigravity: 'offline', opencode: 'offline', instinct: 'offline' })
  })

  it('shows Muse online when its heartbeat is fresh or the webhook adapter is active', () => {
    expect(presenceFromHealth(health({ museAdapter: 'webhook' }), NOW).jarvis).toBe('online')
    expect(presenceFromHealth(health({ museAdapter: 'copy-packet' }), NOW).jarvis).toBe('copy-packet')
    const fresh = presenceFromHealth(
      health({ heartbeats: [{ agent: 'jarvis', last_seen: iso(-5_000) }] }),
      NOW,
    )
    expect(fresh.jarvis).toBe('online')
  })

  it('ignores heartbeats stamped in the future beyond one interval', () => {
    const result = presenceFromHealth(
      health({
        heartbeats: [
          { agent: 'antigravity', last_seen: iso(HEARTBEAT_FRESH_MS + 1) },
          { agent: 'opencode', last_seen: iso(5_000) },
        ],
      }),
      NOW,
    )
    expect(result.antigravity).toBe('offline')
    expect(result.opencode).toBe('online')
  })

  it('uses the hub clock when the browser clock is skewed', () => {
    const hubClock = NOW + 4 * 60_000
    const result = presenceFromHealth(
      health({
        now: new Date(hubClock).toISOString(),
        heartbeats: [{ agent: 'antigravity', last_seen: new Date(hubClock - 20_000).toISOString() }],
      }),
      NOW,
    )
    expect(result.antigravity).toBe('online')
  })
})
