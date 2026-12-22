// Outbound Local Worker — zero tunnels, zero open ports, zero terminal babysitting.
// Connects outbound to the MindPalace Cloud Hub (Cloudflare Worker + D1) or local bridge.
// Collects ECC vault memory, Antigravity conversation history, and OpenCode sessions,
// then pushes everything as one deduplicated LWW memory stream.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_SOURCES,
  collectAllSources,
  describeSources,
  parseSources,
} from './sources.mjs'
import { loadEnvFile } from './env.mjs'

loadEnvFile(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env'))

const HUB_URL = (process.env.HUB_URL || 'http://127.0.0.1:8790').replace(/\/$/, '')
const HUB_TOKEN = process.env.WORKER_TOKEN || process.env.HUB_TOKEN || ''
const SOURCES = parseSources(process.env.MEMORY_SOURCES || process.env.SOURCES || DEFAULT_SOURCES.join(','))
const HEARTBEAT_AGENTS = (process.env.AGENT_NAME || 'antigravity,opencode')
  .split(',')
  .map(name => name.trim().toLowerCase())
  .filter(Boolean)
const INTERVAL_MS = Math.max(5000, Number(process.env.INTERVAL_MS || 20000))
const ONCE = process.argv.includes('--once')
const FULL_RESYNC_EVERY = Math.max(1, Number(process.env.FULL_RESYNC_EVERY || 30))
const BATCH_SIZE = 500

const headers = {
  'content-type': 'application/json',
  ...(HUB_TOKEN ? { authorization: `Bearer ${HUB_TOKEN}` } : {}),
}

// id -> updatedAt of entries the hub already accepted. Reset periodically for safety.
const pushedIndex = new Map()
let tickCount = 0
let running = false

async function postJson(path, payload) {
  const res = await fetch(`${HUB_URL}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
  return res
}

async function syncSources() {
  const { entries, stats } = await collectAllSources({ sources: SOURCES })
  if (!entries.length) return { entries: 0, pushed: 0, stats }

  const fullResync = tickCount % FULL_RESYNC_EVERY === 0
  const pending = fullResync
    ? entries
    : entries.filter(e => pushedIndex.get(e.id) !== e.updatedAt)

  let pushed = 0
  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    const batch = pending.slice(i, i + BATCH_SIZE)
    const res = await postJson('/api/v1/memory/sync', { entries: batch })
    if (!res.ok) throw new Error(`memory sync HTTP ${res.status}`)
    for (const entry of batch) pushedIndex.set(entry.id, entry.updatedAt)
    pushed += batch.length
  }

  // Drop ids that vanished from every source (soft-deletes are not inferred).
  const liveIds = new Set(entries.map(e => e.id))
  for (const id of pushedIndex.keys()) {
    if (!liveIds.has(id)) pushedIndex.delete(id)
  }

  if (pushed > 0) {
    const counts = SOURCES.map(source => `${source} ${stats[source]?.entries ?? 0}`).join(', ')
    console.log(`[worker] synced ${pushed}/${entries.length} entries (${counts})`)
  }
  return { entries: entries.length, pushed, stats }
}

async function pollMessages(agent) {
  const res = await fetch(`${HUB_URL}/api/v1/messages?agent=${encodeURIComponent(agent)}`, { headers })
  if (!res.ok) return
  const data = await res.json()
  const queued = (data.messages || []).filter(m => m.status === 'queued')
  if (queued.length) {
    console.log(`[worker] ${queued.length} queued message(s) waiting for ${agent}`)
  }
}

async function tick() {
  if (running) return
  running = true
  try {
    const result = await syncSources()
    const meta = {
      host: process.platform,
      pid: process.pid,
      sources: SOURCES,
      counts: Object.fromEntries(SOURCES.map(source => [source, result.stats[source]?.entries ?? 0])),
      eccVaults: result.stats.ecc?.dirs || [],
      antigravityHome: result.stats.antigravity?.home || null,
      opencodeDb: result.stats.opencode?.dbPath || null,
      totalEntries: result.entries,
    }
    for (const agent of HEARTBEAT_AGENTS) {
      await postJson('/api/v1/heartbeat', { agent, meta })
    }
    await Promise.all(HEARTBEAT_AGENTS.map(pollMessages))
  } catch (err) {
    console.warn(`[worker] hub unreachable (${err.message}); retrying in ${INTERVAL_MS / 1000}s`)
  } finally {
    tickCount++
    running = false
  }
}

const described = describeSources()
console.log(`[worker] MindPalace outbound worker -> ${HUB_URL} every ${INTERVAL_MS / 1000}s`)
console.log(`[worker] sources: ${SOURCES.join(', ')}`)
console.log(`[worker] ECC vaults: ${described.ecc.length ? described.ecc.join(' | ') : '(none found - set ECC_MEMORY_DIR to override)'}`)
console.log(`[worker] Antigravity: ${described.antigravity || '(not found - set ANTIGRAVITY_HOME to override)'}`)
console.log(`[worker] OpenCode DB: ${described.opencode || '(not found - set OPENCODE_DB to override)'}`)
console.log(`[worker] heartbeats: ${HEARTBEAT_AGENTS.join(', ')}`)
if (!HUB_TOKEN) console.log('[worker] HUB_TOKEN is empty - only works against a local bridge with auth disabled.')

if (ONCE) {
  await tick()
  process.exit(0)
}

await tick()
const timer = setInterval(tick, INTERVAL_MS)
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    clearInterval(timer)
    console.log(`[worker] stopped (${signal})`)
    process.exit(0)
  })
}
