// Local agent bridge — run on Aayam's system where opencode/Antigravity live.
//   BRIDGE_TOKEN=choose-a-secret node bridge/server.mjs
// Routes (ECC api-design: plural nouns, versioned, explicit errors):
//   GET  /health                         -> { ok, agents }
//   POST /api/v1/messages                -> queue a message for an agent
//   GET  /api/v1/messages?agent=opencode -> poll queued messages (agent side)
//   POST /api/v1/messages/:id/reply      -> agent writes reply back
//   GET  /api/v1/memory                  -> unified memory packet
//   POST /api/v1/memory/sync             -> merge entries (approval flag honoured client-side)
// Storage: bridge/data.json next to this file. No deps. Binds 127.0.0.1 only;
// expose via tunnel only with BRIDGE_TOKEN set.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const file = path.join(dir, 'data.json')
const PORT = Number(process.env.BRIDGE_PORT || 8790)
const TOKEN = process.env.BRIDGE_TOKEN || ''
let db = { messages: [], memory: [] }
try { db = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {}
const save = () => fs.writeFileSync(file, JSON.stringify(db, null, 2))
const send = (res, code, obj) => {
  res.writeHead(code, { 'content-type': 'application/json',
    'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,authorization',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-private-network': 'true' })
  res.end(JSON.stringify(obj))
}
const body = req => new Promise(r => { let s = ''; req.on('data', c => s += c); req.on('end', () => { try { r(JSON.parse(s || '{}')) } catch { r({}) } }) })

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  if (req.method === 'OPTIONS') return send(res, 204, {})
  if (TOKEN && url.pathname !== '/health' && req.headers.authorization !== `Bearer ${TOKEN}`)
    return send(res, 401, { error: 'unauthorized', message: 'BRIDGE_TOKEN required' })
  if (url.pathname === '/health')
    return send(res, 200, { ok: true, service: 'aayam-agent-bridge', agents: ['jarvis', 'antigravity', 'opencode'], queued: db.messages.filter(m => m.status === 'queued').length })
  if (url.pathname === '/api/v1/messages' && req.method === 'POST') {
    const b = await body(req)
    if (!b.agent || !b.text) return send(res, 400, { error: 'bad_request', message: 'agent and text required' })
    const msg = { id: b.id || `m${Date.now()}`, agent: b.agent, text: String(b.text).slice(0, 8000),
      status: 'queued', createdAt: new Date().toISOString() }
    db.messages.push(msg); save(); return send(res, 201, msg)
  }
  if (url.pathname === '/api/v1/messages' && req.method === 'GET') {
    const agent = url.searchParams.get('agent')
    return send(res, 200, { messages: db.messages.filter(m => !agent || m.agent === agent) })
  }
  const reply = url.pathname.match(/^\/api\/v1\/messages\/([^/]+)\/reply$/)
  if (reply && req.method === 'POST') {
    const m = db.messages.find(x => x.id === reply[1])
    if (!m) return send(res, 404, { error: 'not_found', message: 'message not found' })
    const b = await body(req); m.reply = String(b.reply || '').slice(0, 8000); m.status = 'replied'; save()
    return send(res, 200, m)
  }
  if (url.pathname === '/api/v1/memory' && req.method === 'GET')
    return send(res, 200, { entries: db.memory, exportedAt: new Date().toISOString() })
  if (url.pathname === '/api/v1/memory/sync' && req.method === 'POST') {
    const b = await body(req)
    const incoming = Array.isArray(b.entries) ? b.entries : []
    const byId = new Map(db.memory.map(e => [e.id, e]))
    incoming.forEach(e => { if (e.id && e.text) byId.set(e.id, e) })
    db.memory = [...byId.values()]; save()
    return send(res, 200, { ok: true, entries: db.memory.length, syncedAt: new Date().toISOString() })
  }
  return send(res, 404, { error: 'not_found', message: 'unknown route' })
}).listen(PORT, '127.0.0.1', () => console.log(`agent bridge http://127.0.0.1:${PORT} token:${TOKEN ? 'on' : 'OFF — localhost only'}`))
