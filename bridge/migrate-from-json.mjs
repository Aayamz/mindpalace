// One-time migration script: reads existing aayam-bridge/data.json
// and pushes all entries into the Cloud Hub (or upgraded local bridge) with ISO timestamps.
import fs from 'node:fs'

const SOURCE = process.env.SOURCE || 'C:\\Users\\Admin\\Downloads\\aayam-bridge\\data.json'
const HUB_URL = (process.env.HUB_URL || 'http://127.0.0.1:8790').replace(/\/$/, '')
const HUB_TOKEN = process.env.HUB_TOKEN || ''

if (!fs.existsSync(SOURCE)) {
  console.error(`Source file not found: ${SOURCE}`)
  process.exit(1)
}

const raw = JSON.parse(fs.readFileSync(SOURCE, 'utf8'))
const entries = (raw.memory || []).map(e => ({
  id: e.id,
  source: e.source || 'bridge-import',
  scope: ['global', 'project', 'selling', 'video', 'code'].includes(e.scope) ? e.scope : 'global',
  text: e.text,
  confidence: typeof e.confidence === 'number' ? e.confidence : 0.85,
  status: e.status || 'active',
  trust: e.trust || 'unreviewed',
  updatedAt:
    typeof e.updatedAt === 'string' && !Number.isNaN(Date.parse(e.updatedAt))
      ? new Date(e.updatedAt).toISOString()
      : new Date().toISOString(),
  deletedAt: e.deletedAt || null,
}))

const headers = {
  'content-type': 'application/json',
  ...(HUB_TOKEN ? { authorization: `Bearer ${HUB_TOKEN}` } : {}),
}

const res = await fetch(`${HUB_URL}/api/v1/memory/sync`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ entries }),
})

const out = await res.json().catch(() => ({}))
if (!res.ok) {
  console.error(`Migration failed (${res.status}):`, out)
  process.exit(1)
}
console.log(`Migrated ${entries.length} entries -> ${HUB_URL}`, out)
