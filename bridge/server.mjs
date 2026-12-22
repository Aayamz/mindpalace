// Upgraded local fallback bridge — zero deps, atomic writes, LWW merge + tombstones,
// strict localhost CORS, timing-safe Bearer auth, approval & Muse packet routes.
//   BRIDGE_TOKEN=choose-a-secret node bridge/server.mjs
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const file = path.join(dir, 'data.json')
const tmpFile = path.join(dir, 'data.json.tmp')
const PORT = Number(process.env.BRIDGE_PORT || 8790)
const TOKEN = process.env.BRIDGE_TOKEN || ''
const MUSE_TOKEN = process.env.MUSE_TOKEN || ''
const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS ||
  'http://127.0.0.1:4174,http://localhost:4174,http://127.0.0.1:5173,http://localhost:5173'
)
  .split(',')
  .map(s => s.trim())
  .filter(Boolean)

let db = { messages: [], memory: [], approvals: [], heartbeats: {} }
try {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  db = {
    messages: parsed.messages || [],
    memory: parsed.memory || [],
    approvals: parsed.approvals || [],
    heartbeats: parsed.heartbeats || {},
  }
} catch {}

const save = () => {
  const json = JSON.stringify(db, null, 2)
  try {
    fs.writeFileSync(tmpFile, json)
    fs.renameSync(tmpFile, file)
  } catch (error) {
    // Windows can briefly lock data.json during rename (indexer/antivirus).
    // Fall back to a direct write so a sync never crashes the local hub.
    try {
      fs.writeFileSync(file, json)
      try {
        fs.unlinkSync(tmpFile)
      } catch {}
    } catch {
      console.error('[hub] failed to persist data.json:', error instanceof Error ? error.message : error)
    }
  }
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

const body = req =>
  new Promise(r => {
    let s = ''
    let overflow = false
    req.on('data', c => {
      s += c
      if (s.length > 2_000_000) overflow = true
    })
    req.on('end', () => {
      if (overflow) return r({})
      try {
        r(JSON.parse(s || '{}'))
      } catch {
        r({})
      }
    })
  })

const buildPacket = () => {
  const active = db.memory.filter(e => !e.deletedAt && e.status !== 'archived' && e.status !== 'superseded')
  return `# MindPalace Unified Memory Packet (${new Date().toISOString()})\nActive entries: ${active.length}\n\n${active.map(e => `- [${e.source} | ${e.scope} | ${Math.round((e.confidence ?? 0.85) * 100)}%] ${e.text}`).join('\n')}\n`
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (req.method === 'OPTIONS') return send(req, res, 204, {})
    let role = 'dashboard'
    if (url.pathname !== '/health' && (TOKEN || MUSE_TOKEN)) {
      const incoming = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim()
      if (incoming && TOKEN && timingSafeMatch(incoming, TOKEN)) {
        role = 'dashboard'
      } else if (incoming && MUSE_TOKEN && timingSafeMatch(incoming, MUSE_TOKEN)) {
        role = 'muse'
      } else {
        return send(req, res, 401, { error: 'unauthorized', message: 'Valid BRIDGE_TOKEN or MUSE_TOKEN required' })
      }
    }
    if (role === 'muse' && req.method !== 'GET' && !(url.pathname === '/api/v1/memory/sync' && req.method === 'POST')) {
      return send(req, res, 403, {
        error: 'forbidden',
        message: 'Muse token can only read and write its own memory entries',
      })
    }
    if (url.pathname === '/health') {
      return send(req, res, 200, {
        ok: true,
        service: 'aayam-mindpalace-local',
        agents: ['jarvis', 'antigravity', 'opencode'],
        queued: db.messages.filter(m => m.status === 'queued').length,
        pendingApprovals: db.approvals.filter(a => a.status === 'pending').length,
        heartbeats: Object.entries(db.heartbeats).map(([agent, last_seen]) => ({ agent, last_seen })),
        museAdapter: 'copy-packet',
        museWrite: Boolean(MUSE_TOKEN),
        now: new Date().toISOString(),
      })
    }
    if (url.pathname === '/api/v1/heartbeat' && req.method === 'POST') {
      const b = await body(req)
      if (b.agent) db.heartbeats[b.agent] = new Date().toISOString()
      save()
      return send(req, res, 200, { ok: true, lastSeen: new Date().toISOString() })
    }
    if (url.pathname === '/api/v1/messages' && req.method === 'POST') {
      const b = await body(req)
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
      save()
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
      m.reply = String(b.reply || '').slice(0, 8000)
      m.status = 'replied'
      m.updatedAt = new Date().toISOString()
      save()
      return send(req, res, 200, m)
    }
    if (url.pathname === '/api/v1/memory' && req.method === 'GET') {
      const includeDeleted = url.searchParams.get('includeDeleted') === 'true'
      const entries = includeDeleted ? db.memory : db.memory.filter(e => !e.deletedAt)
      return send(req, res, 200, { entries, exportedAt: new Date().toISOString() })
    }
    if (url.pathname === '/api/v1/packet' && req.method === 'GET') {
      return send(req, res, 200, { packet: buildPacket(), exportedAt: new Date().toISOString() })
    }
    if (url.pathname === '/api/v1/memory/sync' && req.method === 'POST') {
      const b = await body(req)
      const incoming = Array.isArray(b.entries) ? b.entries : []
      const now = new Date().toISOString()
      const byId = new Map(db.memory.map(e => [e.id, e]))
      const isMuse = role === 'muse'
      const scopes = ['global', 'project', 'selling', 'video', 'code']
      const statuses = ['active', 'superseded', 'archived']
      let merged = 0
      for (const e of incoming.slice(0, isMuse ? 200 : 500)) {
        const rawId = typeof e?.id === 'string' ? e.id.trim() : ''
        const id = (isMuse && rawId && !rawId.startsWith('muse-') ? `muse-${rawId}` : rawId).slice(0, 160)
        if (!id || !e?.text) continue
        const existing = byId.get(id)
        // Muse may only create or update its own entries, never shadow another source's id.
        if (isMuse && existing && existing.source !== 'Muse') continue
        const incomingTs = Date.parse(e.updatedAt || '') || Date.now()
        const existingTs = existing ? Date.parse(existing.updatedAt || '') || 0 : -1
        if (incomingTs >= existingTs) {
          byId.set(id, {
            ...e,
            id,
            source: isMuse ? 'Muse' : e.source || 'unknown',
            scope: scopes.includes(String(e.scope)) ? String(e.scope) : 'global',
            text: String(e.text).slice(0, 4000),
            status: statuses.includes(String(e.status)) ? String(e.status) : 'active',
            confidence: Math.max(0, Math.min(1, Number(e.confidence ?? 0.85))),
            trust: isMuse ? 'unreviewed' : e.trust === 'verified' ? 'verified' : 'unreviewed',
            updatedAt: new Date(incomingTs).toISOString(),
            deletedAt: e.deletedAt || null,
          })
          merged++
        }
      }
      db.memory = [...byId.values()]
      save()
      return send(req, res, 200, { ok: true, merged, entries: db.memory.length, syncedAt: now })
    }
    if (url.pathname === '/api/v1/approvals' && req.method === 'GET') {
      return send(req, res, 200, { approvals: db.approvals })
    }
    if (url.pathname === '/api/v1/approvals' && req.method === 'POST') {
      const b = await body(req)
      if (!b.title || !b.draftText) return send(req, res, 400, { error: 'bad_request', message: 'title and draftText required' })
      const now = new Date().toISOString()
      const idx = db.approvals.findIndex(a => a.id === b.id)
      const row = { ...b, id: b.id || `apr_${crypto.randomUUID().slice(0, 8)}`, status: b.status || 'pending', updatedAt: now }
      if (idx >= 0) db.approvals[idx] = { ...db.approvals[idx], ...row }
      else db.approvals.unshift(row)
      save()
      return send(req, res, 200, { ok: true, approval: row })
    }
    return send(req, res, 404, { error: 'not_found', message: 'unknown route' })
  })
  .listen(PORT, '127.0.0.1', () =>
    console.log(
      `mindpalace local bridge http://127.0.0.1:${PORT} token:${TOKEN ? 'on' : 'OFF - localhost only'} muse-write:${MUSE_TOKEN ? 'on' : 'off'}`,
    ),
  )
