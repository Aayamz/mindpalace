// Upgraded local fallback bridge — zero deps, atomic writes, LWW merge + tombstones,
// strict localhost CORS, timing-safe Bearer auth, approval & Muse packet routes.
//   BRIDGE_TOKEN=choose-a-secret node bridge/server.mjs
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createAgentSubmission, createDashboardActivity, createSubmissionActivity, parseActivityCursor } from './activity.mjs'

const dir = path.dirname(fileURLToPath(import.meta.url))
const file = process.env.BRIDGE_DATA_FILE || path.join(dir, 'data.json')
const tmpFile = path.join(path.dirname(file), `${path.basename(file)}.tmp`)
const PORT = Number(process.env.BRIDGE_PORT || 8790)
const TOKEN = process.env.BRIDGE_TOKEN || ''
const MUSE_TOKEN = process.env.MUSE_TOKEN || ''
const ANTIGRAVITY_TOKEN = process.env.ANTIGRAVITY_TOKEN || ''
const OPENCODE_TOKEN = process.env.OPENCODE_TOKEN || ''
const INSTINCT_TOKEN = process.env.INSTINCT_TOKEN || ''
const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS ||
  'http://127.0.0.1:4174,http://localhost:4174,http://127.0.0.1:5173,http://localhost:5173'
)
  .split(',')
  .map(s => s.trim())
  .filter(Boolean)

let db = { messages: [], memory: [], approvals: [], heartbeats: {}, activities: [] }
try {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  db = {
    messages: parsed.messages || [],
    memory: parsed.memory || [],
    approvals: parsed.approvals || [],
    heartbeats: parsed.heartbeats || {},
    activities: parsed.activities || [],
  }
} catch {}

let persistedJson = JSON.stringify(db)

const save = () => {
  const json = JSON.stringify(db, null, 2)
  try {
    fs.writeFileSync(tmpFile, json)
    fs.renameSync(tmpFile, file)
    persistedJson = json
    return true
  } catch {
    // Windows can briefly lock data.json during rename (indexer/antivirus).
    // Fall back to a direct write, but report failure if it also cannot persist.
    try {
      fs.writeFileSync(file, json)
      try {
        fs.unlinkSync(tmpFile)
      } catch {}
      persistedJson = json
      return true
    } catch {
      db = JSON.parse(persistedJson)
      console.error('[hub] failed to persist data.json')
      return false
    }
  }
}

const persist = (req, res) => {
  if (save()) return true
  send(req, res, 500, { error: 'storage_error', message: 'Could not persist hub data; please retry.' })
  return false
}

const timingSafeMatch = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest()
  const hb = crypto.createHash('sha256').update(String(b)).digest()
  return crypto.timingSafeEqual(ha, hb)
}

const send = (req, res, code, obj) => {
  const origin = req.headers.origin || ''
  const allowOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0] || ''
  res.writeHead(code, {
    'content-type': 'application/json',
    'access-control-allow-origin': allowOrigin,
    'access-control-allow-headers': 'content-type,authorization',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'access-control-allow-private-network': 'true',
    vary: 'Origin',
  })
  res.end(JSON.stringify(obj))
}

const MAX_BODY_BYTES = 2_000_000
const body = req =>
  new Promise(resolve => {
    const chunks = []
    let byteLength = 0
    let overflow = false
    req.on('data', chunk => {
      if (overflow) return
      byteLength += chunk.length
      if (byteLength > MAX_BODY_BYTES) {
        overflow = true
        chunks.length = 0
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (overflow) return resolve(null)
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        resolve({})
      }
    })
    req.on('error', () => resolve({}))
  })

const buildPacket = () => {
  const active = db.memory.filter(e => !e.deletedAt && e.status !== 'archived' && e.status !== 'superseded')
  return `# MindPalace Unified Memory Packet (${new Date().toISOString()})\nActive entries: ${active.length}\n\n${active.map(e => `- [${e.source} | ${e.scope} | ${Math.round((e.confidence ?? 0.85) * 100)}%] ${e.text}`).join('\n')}\n`
}

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (req.method === 'OPTIONS') return send(req, res, 204, {})
    let role = 'dashboard'
    const roleTokens = [
      ['dashboard', TOKEN],
      ['muse', MUSE_TOKEN],
      ['antigravity', ANTIGRAVITY_TOKEN],
      ['opencode', OPENCODE_TOKEN],
      ['instinct', INSTINCT_TOKEN],
    ]
    const authEnabled = roleTokens.some(([, token]) => token)
    if (url.pathname !== '/health' && authEnabled) {
      const incoming = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim()
      const match = roleTokens.find(([, token]) => incoming && token && timingSafeMatch(incoming, token))
      if (!match) return send(req, res, 401, { error: 'unauthorized', message: 'Valid Bearer token required' })
      role = match[0]
    }
    const agentReadAllowed =
      req.method === 'GET' &&
      ['/api/v1/activity', '/api/v1/memory', '/api/v1/packet', '/api/v1/whoami'].includes(url.pathname)
    const agentWriteAllowed =
      req.method === 'POST' &&
      ((url.pathname === '/api/v1/memory/sync' && ['muse', 'antigravity', 'opencode', 'instinct'].includes(role)) ||
        (url.pathname === '/api/v1/work-items' && ['muse', 'antigravity', 'opencode', 'instinct'].includes(role)) ||
        (url.pathname === '/api/v1/heartbeat' && ['muse', 'antigravity', 'opencode', 'instinct'].includes(role)))
    if (role !== 'dashboard' && !agentReadAllowed && !agentWriteAllowed) {
      return send(req, res, 403, {
        error: 'forbidden',
        message: 'Agent credentials may only read activity and memory, sync their memory, or submit work items',
      })
    }
    if (url.pathname === '/health') {
      return send(req, res, 200, {
        ok: true,
        service: 'aayam-mindpalace-local',
        agents: ['jarvis', 'antigravity', 'opencode', 'instinct'],
        queued: db.messages.filter(m => m.status === 'queued').length,
        pendingApprovals: db.approvals.filter(a => a.status === 'pending').length,
        heartbeats: Object.entries(db.heartbeats).map(([agent, last_seen]) => ({ agent, last_seen })),
        museAdapter: 'copy-packet',
        museWrite: Boolean(MUSE_TOKEN),
        now: new Date().toISOString(),
      })
    }
    if (url.pathname === '/api/v1/whoami' && req.method === 'GET') {
      const agent = role === 'muse' ? 'jarvis' : role
      const name =
        role === 'muse' || role === 'jarvis'
          ? 'Muse'
          : role === 'opencode'
            ? 'OpenCode'
            : role === 'antigravity'
              ? 'Antigravity'
              : role === 'instinct'
                ? 'Instinct'
                : 'Dashboard'
      return send(req, res, 200, { ok: true, role, agent, name })
    }
    if (url.pathname === '/api/v1/heartbeat' && req.method === 'POST') {
      const b = await body(req)
      if (b === null) return send(req, res, 413, { error: 'too_large', message: 'Request body exceeds the 2 MB limit' })
      // Agents may only heartbeat as themselves; Muse is shown as Jarvis in the dashboard.
      const selfAgent = role === 'dashboard' ? '' : role === 'muse' ? 'jarvis' : role
      const agent = selfAgent || b.agent
      if (!['antigravity', 'opencode', 'jarvis', 'instinct'].includes(agent)) {
        return send(req, res, 400, { error: 'bad_request', message: 'Invalid agent' })
      }
      db.heartbeats[agent] = new Date().toISOString()
      if (!persist(req, res)) return
      return send(req, res, 200, { ok: true, agent, lastSeen: new Date().toISOString() })
    }
    if (url.pathname === '/api/v1/messages' && req.method === 'POST') {
      const b = await body(req)
      if (b === null) return send(req, res, 413, { error: 'too_large', message: 'Request body exceeds the 2 MB limit' })
      if (!b.agent || !b.text) return send(req, res, 400, { error: 'bad_request', message: 'agent and text required' })
      const now = new Date().toISOString()
      const msg = {
        id: b.id || `m_${crypto.randomUUID().slice(0, 10)}`,
        agent: b.agent,
        text: String(b.text).slice(0, 8000),
        status: 'queued',
        createdAt: now,
        updatedAt: now,
      }
      db.messages.push(msg)
      if (!persist(req, res)) return
      return send(req, res, 201, msg)
    }
    if (url.pathname === '/api/v1/messages' && req.method === 'GET') {
      const agent = url.searchParams.get('agent')
      return send(req, res, 200, { messages: db.messages.filter(m => !agent || m.agent === agent) })
    }
    const reply = url.pathname.match(/^\/api\/v1\/messages\/([^/]+)\/reply$/)
    if (reply && req.method === 'POST') {
      const m = db.messages.find(x => x.id === decodeURIComponent(reply[1]))
      if (!m) return send(req, res, 404, { error: 'not_found', message: 'message not found' })
      const b = await body(req)
      if (b === null) return send(req, res, 413, { error: 'too_large', message: 'Request body exceeds the 2 MB limit' })
      m.reply = String(b.reply || '').slice(0, 8000)
      m.status = 'replied'
      m.updatedAt = new Date().toISOString()
      if (!persist(req, res)) return
      return send(req, res, 200, m)
    }
    if (url.pathname === '/api/v1/memory' && req.method === 'GET') {
      const includeDeleted = role === 'dashboard' && url.searchParams.get('includeDeleted') === 'true'
      const entries = includeDeleted ? db.memory : db.memory.filter(e => !e.deletedAt)
      return send(req, res, 200, { entries, exportedAt: new Date().toISOString() })
    }
    if (url.pathname === '/api/v1/packet' && req.method === 'GET') {
      return send(req, res, 200, { packet: buildPacket(), exportedAt: new Date().toISOString() })
    }
    if (url.pathname === '/api/v1/activity' && req.method === 'GET') {
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50))
      const hasCursor = url.searchParams.has('after')
      const after = parseActivityCursor(url.searchParams.get('after'))
      const ordered = [...db.activities].sort((a, b) => a.cursor - b.cursor)
      const matching = hasCursor ? ordered.filter(event => event.cursor > after) : ordered
      const events = hasCursor ? matching.slice(0, limit) : matching.slice(-limit)
      const nextCursor = events.length ? events[events.length - 1].cursor : after
      return send(req, res, 200, {
        events,
        nextCursor,
        hasMore: hasCursor && matching.length > events.length,
      })
    }
    if (url.pathname === '/api/v1/activity' && req.method === 'POST') {
      if (role !== 'dashboard') return send(req, res, 403, { error: 'forbidden', message: 'Dashboard role required' })
      const raw = await body(req)
      if (raw === null) return send(req, res, 413, { error: 'too_large', message: 'Request body exceeds the 2 MB limit' })
      let event
      try {
        event = createDashboardActivity(raw)
      } catch (error) {
        return send(req, res, 400, { error: 'bad_request', message: error.message })
      }
      const existing = db.activities.find(item => item.id === event.id)
      if (existing) return send(req, res, 200, { ok: true, event: existing, duplicate: true })
      const row = { ...event, cursor: (db.activities.at(-1)?.cursor || 0) + 1 }
      db.activities.push(row)
      if (!persist(req, res)) return
      return send(req, res, 201, { ok: true, event: row, duplicate: false })
    }
    if (url.pathname === '/api/v1/work-items' && req.method === 'POST') {
      if (!['muse', 'antigravity', 'opencode', 'instinct'].includes(role)) {
        return send(req, res, 403, { error: 'forbidden', message: 'Agent credentials required to submit work' })
      }
      const raw = await body(req)
      if (raw === null) return send(req, res, 413, { error: 'too_large', message: 'Request body exceeds the 2 MB limit' })
      let submission
      try {
        submission = createAgentSubmission(raw, role)
      } catch (error) {
        return send(req, res, 400, { error: 'bad_request', message: error.message })
      }
      const activity = createSubmissionActivity(submission)
      const existing = db.activities.find(item => item.id === activity.id)
      if (existing) {
        const saved = existing.payload
        return send(req, res, 200, {
          ok: true,
          submission: {
            id: existing.entityId,
            kind: saved.kind,
            title: saved.title,
            body: saved.body,
            source: saved.source,
            status: 'inbox',
            createdAt: existing.createdAt,
          },
          event: existing,
          duplicate: true,
        })
      }
      const event = { ...activity, cursor: (db.activities.at(-1)?.cursor || 0) + 1 }
      db.activities.push(event)
      if (!persist(req, res)) return
      return send(req, res, 201, { ok: true, submission, event, duplicate: false })
    }
    if (url.pathname === '/api/v1/memory/sync' && req.method === 'POST') {
      const b = await body(req)
      if (b === null) return send(req, res, 413, { error: 'too_large', message: 'Request body exceeds the 2 MB limit' })
      const incoming = Array.isArray(b.entries) ? b.entries : []
      const now = new Date().toISOString()
      const byId = new Map(db.memory.map(e => [e.id, e]))
      const agentSources = { muse: 'Muse', antigravity: 'Antigravity', opencode: 'OpenCode', instinct: 'Instinct' }
      const forcedSource = agentSources[role]
      const isAgent = Boolean(forcedSource)
      const sourcePrefix = `${role}-`
      const scopes = ['global', 'project', 'selling', 'video', 'code']
      const statuses = ['active', 'superseded', 'archived']
      let merged = 0
      for (const e of incoming.slice(0, isAgent ? 200 : 500)) {
        const rawId = typeof e?.id === 'string' ? e.id.trim() : ''
        const id = (isAgent && rawId && !rawId.startsWith(sourcePrefix) ? `${sourcePrefix}${rawId}` : rawId).slice(0, 160)
        if (!id || !e?.text) continue
        const existing = byId.get(id)
        // Agent credentials may only create or update entries from their own source.
        if (isAgent && existing && existing.source !== forcedSource) continue
        const incomingTs = Date.parse(e.updatedAt || '') || Date.now()
        const existingTs = existing ? Date.parse(existing.updatedAt || '') || 0 : -1
        if (incomingTs >= existingTs) {
          byId.set(id, {
            ...e,
            id,
            source: forcedSource || e.source || 'unknown',
            scope: scopes.includes(String(e.scope)) ? String(e.scope) : 'global',
            text: String(e.text).slice(0, 4000),
            status: statuses.includes(String(e.status)) ? String(e.status) : 'active',
            confidence: Math.max(0, Math.min(1, Number(e.confidence ?? 0.85))),
            trust: isAgent ? 'unreviewed' : e.trust === 'verified' ? 'verified' : 'unreviewed',
            updatedAt: new Date(incomingTs).toISOString(),
            deletedAt: e.deletedAt || null,
          })
          merged++
        }
      }
      db.memory = [...byId.values()]
      if (!persist(req, res)) return
      return send(req, res, 200, { ok: true, merged, entries: db.memory.length, syncedAt: now })
    }
    if (url.pathname === '/api/v1/approvals' && req.method === 'GET') {
      return send(req, res, 200, { approvals: db.approvals })
    }
    if (url.pathname === '/api/v1/approvals' && req.method === 'POST') {
      const b = await body(req)
      if (b === null) return send(req, res, 413, { error: 'too_large', message: 'Request body exceeds the 2 MB limit' })
      if (!b.title || !b.draftText) return send(req, res, 400, { error: 'bad_request', message: 'title and draftText required' })
      const now = new Date().toISOString()
      const idx = db.approvals.findIndex(a => a.id === b.id)
      const row = { ...b, id: b.id || `apr_${crypto.randomUUID().slice(0, 8)}`, status: b.status || 'pending', updatedAt: now }
      if (idx >= 0) db.approvals[idx] = { ...db.approvals[idx], ...row }
      else db.approvals.unshift(row)
      if (!persist(req, res)) return
      return send(req, res, 200, { ok: true, approval: row })
    }
    return send(req, res, 404, { error: 'not_found', message: 'unknown route' })
  })

server.listen(PORT, '127.0.0.1', () => {
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : PORT
  console.log(
    `mindpalace local bridge http://127.0.0.1:${port} token:${TOKEN ? 'on' : 'OFF - localhost only'} muse-write:${MUSE_TOKEN ? 'on' : 'off'}`,
  )
})

export { server }
