// Outbound Local Worker — zero tunnels, zero open ports, zero terminal babysitting.
// Connects outbound to the MindPalace Cloud Hub (Cloudflare Worker + D1) or local bridge.
import fs from 'node:fs'
import path from 'node:path'

const HUB_URL = (process.env.HUB_URL || 'http://127.0.0.1:8790').replace(/\/$/, '')
const HUB_TOKEN = process.env.HUB_TOKEN || ''
const AGENT_NAME = process.env.AGENT_NAME || 'antigravity'
const INTERVAL_MS = Math.max(5000, Number(process.env.INTERVAL_MS || 20000))
const ECC_MEMORY_DIR = process.env.ECC_MEMORY_DIR || ''

const headers = {
  'content-type': 'application/json',
  ...(HUB_TOKEN ? { authorization: `Bearer ${HUB_TOKEN}` } : {}),
}

function parseEccMarkdown(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8')
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  if (!match) return null
  const meta = {}
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':')
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
    meta[key] = val
  }
  const body = match[2].trim()
  if (!meta.id || !body) return null
  return {
    id: `ecc-${meta.id}`,
    source: meta.source_harness || 'ecc',
    scope: 'code',
    text: `${meta.title ? `${meta.title}: ` : ''}${body}`.slice(0, 3800),
    confidence: 0.9,
    status: meta.status === 'superseded' ? 'superseded' : 'active',
    trust: meta.trust === 'verified' ? 'verified' : 'unreviewed',
    updatedAt: meta.updated_at || new Date().toISOString(),
  }
}

function collectEccEntries(dir) {
  if (!dir || !fs.existsSync(dir)) return []
  const out = []
  const walk = cur => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.md')) {
        try {
          const parsed = parseEccMarkdown(full)
          if (parsed) out.push(parsed)
        } catch {}
      }
    }
  }
  walk(dir)
  return out
}

async function tick() {
  try {
    await fetch(`${HUB_URL}/api/v1/heartbeat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ agent: AGENT_NAME, meta: { host: process.platform, pid: process.pid } }),
    }).catch(() => null)

    const eccEntries = collectEccEntries(ECC_MEMORY_DIR)
    if (eccEntries.length) {
      const syncRes = await fetch(`${HUB_URL}/api/v1/memory/sync`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ entries: eccEntries }),
      })
      if (syncRes.ok) {
        console.log(`[worker] synced ${eccEntries.length} ECC vault entries`)
      }
    }

    const msgRes = await fetch(`${HUB_URL}/api/v1/messages?agent=${encodeURIComponent(AGENT_NAME)}`, { headers })
    if (msgRes.ok) {
      const data = await msgRes.json()
      const queued = (data.messages || []).filter(m => m.status === 'queued')
      if (queued.length) {
        console.log(`[worker] ${queued.length} queued message(s) waiting for ${AGENT_NAME}`)
      }
    }
  } catch (err) {
    console.warn(`[worker] hub unreachable (${err.message}); retrying in ${INTERVAL_MS / 1000}s`)
  }
}

console.log(`[worker] MindPalace outbound worker (${AGENT_NAME}) -> ${HUB_URL} every ${INTERVAL_MS / 1000}s`)
tick()
setInterval(tick, INTERVAL_MS)
