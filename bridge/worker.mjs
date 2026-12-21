// Outbound Local Worker — zero tunnels, zero open ports, zero terminal babysitting.
// Connects outbound to the MindPalace Cloud Hub (Cloudflare Worker + D1) or local bridge.
// Auto-discovers the new ECC vault (~/.gemini/config/plugins/ecc/.ecc/memory/project),
// legacy ~/.ecc/memory/project, project-local .ecc/memory/project, or ECC_MEMORY_DIR.
import { collectEccEntries, discoverEccVaults } from './ecc-vault.mjs'

const HUB_URL = (process.env.HUB_URL || 'http://127.0.0.1:8790').replace(/\/$/, '')
const HUB_TOKEN = process.env.HUB_TOKEN || ''
const AGENT_NAME = process.env.AGENT_NAME || 'antigravity'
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

function vaults() {
  return discoverEccVaults()
}

async function postJson(path, payload) {
  const res = await fetch(`${HUB_URL}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
  return res
}

async function syncVault() {
  const dirs = vaults()
  const { entries, files, skipped } = collectEccEntries({ dirs })
  if (!entries.length) return { dirs, entries: 0, pushed: 0 }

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

  // Drop ids that vanished from the vault (soft-deletes are not inferred).
  const liveIds = new Set(entries.map(e => e.id))
  for (const id of pushedIndex.keys()) {
    if (!liveIds.has(id)) pushedIndex.delete(id)
  }

  if (pushed > 0 || skipped > 0) {
    console.log(`[worker] synced ${pushed}/${entries.length} ECC entries from ${files} file(s)${skipped ? ` (${skipped} skipped)` : ''}`)
  }
  return { dirs, entries: entries.length, pushed }
}

async function pollMessages() {
  const res = await fetch(`${HUB_URL}/api/v1/messages?agent=${encodeURIComponent(AGENT_NAME)}`, { headers })
  if (!res.ok) return
  const data = await res.json()
  const queued = (data.messages || []).filter(m => m.status === 'queued')
  if (queued.length) {
    console.log(`[worker] ${queued.length} queued message(s) waiting for ${AGENT_NAME}`)
  }
}

async function tick() {
  if (running) return
  running = true
  try {
    const dirs = vaults()
    const result = await syncVault()
    await postJson('/api/v1/heartbeat', {
      agent: AGENT_NAME,
      meta: {
        host: process.platform,
        pid: process.pid,
        vaults: dirs,
        eccEntries: result.entries,
      },
    })
    await pollMessages()
  } catch (err) {
    console.warn(`[worker] hub unreachable (${err.message}); retrying in ${INTERVAL_MS / 1000}s`)
  } finally {
    tickCount++
    running = false
  }
}

const dirs = vaults()
console.log(`[worker] MindPalace outbound worker (${AGENT_NAME}) -> ${HUB_URL} every ${INTERVAL_MS / 1000}s`)
console.log(`[worker] ECC vaults: ${dirs.length ? dirs.join(' | ') : '(none found — set ECC_MEMORY_DIR to override)'}`)
if (!HUB_TOKEN) console.log('[worker] HUB_TOKEN is empty — only works against a local bridge with auth disabled.')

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
