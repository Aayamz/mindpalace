// MindPalace Cloud Hub — Cloudflare Worker + D1
// Permanent HTTPS endpoint replacing fragile tunnelmole URLs.
// Auth: timing-safe SHA-256 comparison against Worker secrets:
//   DASHBOARD_TOKEN, ANTIGRAVITY_TOKEN, OPENCODE_TOKEN, MUSE_TOKEN
// Muse is read-only except for POST /api/v1/memory/sync, where it may only write
// its own `muse-` prefixed entries (source forced to "Muse", trust unreviewed).
// Run `npx wrangler types` after setting your D1 database_id.

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
  first<T = Record<string, unknown>>(): Promise<T | null>
  run(): Promise<{ success: boolean }>
}

interface D1Database {
  prepare(query: string): D1PreparedStatement
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>
}

export interface Env {
  DB: D1Database
  ALLOWED_ORIGINS?: string
  DASHBOARD_TOKEN?: string
  ANTIGRAVITY_TOKEN?: string
  OPENCODE_TOKEN?: string
  MUSE_TOKEN?: string
  // Optional future webhook slot for Meta Muse / external assistant
  MUSE_WEBHOOK_URL?: string
  MUSE_WEBHOOK_SECRET?: string
}

type AgentRole = 'dashboard' | 'antigravity' | 'opencode' | 'muse'

interface MemoryRow {
  id: string
  source: string
  scope: 'global' | 'project' | 'selling' | 'video' | 'code'
  text: string
  confidence: number
  status: 'active' | 'superseded' | 'archived'
  trust: 'unreviewed' | 'verified'
  superseded_by: string | null
  updated_at: string
  deleted_at: string | null
}

/** Future-proof adapter slot for live Muse webhook integration. */
export interface MuseAdapter {
  readonly enabled: boolean
  dispatchPacket(packet: string): Promise<{ ok: boolean; detail: string }>
}

function createMuseAdapter(env: Env): MuseAdapter {
  const url = env.MUSE_WEBHOOK_URL?.trim() || ''
  return {
    enabled: Boolean(url),
    async dispatchPacket(packet: string) {
      if (!url) return { ok: false, detail: 'Muse adapter inactive — use Copy-for-Muse packet' }
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(env.MUSE_WEBHOOK_SECRET ? { 'x-hub-signature': env.MUSE_WEBHOOK_SECRET } : {}),
        },
        body: JSON.stringify({ packet, dispatchedAt: new Date().toISOString() }),
      })
      return { ok: res.ok, detail: res.ok ? 'Dispatched to Muse webhook' : `Webhook HTTP ${res.status}` }
    },
  }
}

async function sha256Hex(input: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(input)
  const buf = await crypto.subtle.digest('SHA-256', data)
  return new Uint8Array(buf)
}

async function timingSafeEquals(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Hex(a), sha256Hex(b)])
  let diff = 0
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i]
  return diff === 0
}

async function authenticate(req: Request, env: Env): Promise<AgentRole | null> {
  const header = req.headers.get('authorization') || ''
  if (!header.startsWith('Bearer ')) return null
  const token = header.slice(7).trim()
  if (!token) return null

  const candidates: [AgentRole, string | undefined][] = [
    ['dashboard', env.DASHBOARD_TOKEN],
    ['antigravity', env.ANTIGRAVITY_TOKEN],
    ['opencode', env.OPENCODE_TOKEN],
    ['muse', env.MUSE_TOKEN],
  ]
  for (const [role, secret] of candidates) {
    if (secret && (await timingSafeEquals(token, secret))) return role
  }
  return null
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('origin') || ''
  const allowList = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
  const allowed = origin && allowList.includes(origin) ? origin : allowList[0] || ''
  return {
    'access-control-allow-origin': allowed,
    'access-control-allow-headers': 'content-type,authorization',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    vary: 'Origin',
  }
}

function json(req: Request, env: Env, status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json', ...corsHeaders(req, env) },
  })
}

async function readJson<T>(req: Request): Promise<T | null> {
  try {
    const contentLen = Number(req.headers.get('content-length') || 0)
    if (contentLen > 2_000_000) return null
    return (await req.json()) as T
  } catch {
    return null
  }
}

function mapMemoryRow(row: MemoryRow) {
  return {
    id: row.id,
    source: row.source,
    scope: row.scope,
    text: row.text,
    confidence: row.confidence,
    status: row.status,
    trust: row.trust,
    supersededBy: row.superseded_by,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }
}

function buildMusePacket(rows: MemoryRow[]): string {
  const active = rows.filter(r => !r.deleted_at && r.status === 'active')
  const grouped = new Map<string, MemoryRow[]>()
  for (const r of active) {
    const list = grouped.get(r.scope) || []
    list.push(r)
    grouped.set(r.scope, list)
  }
  const lines = [
    `# MindPalace Unified Memory Packet (${new Date().toISOString()})`,
    `Active entries: ${active.length}`,
    '',
  ]
  for (const [scope, items] of grouped.entries()) {
    lines.push(`## ${scope.toUpperCase()} (${items.length})`)
    for (const item of items) {
      lines.push(`- [${item.source} | ${Math.round(item.confidence * 100)}%] ${item.text}`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    const { pathname } = url

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(req, env) })
    }

    if (pathname === '/health' && req.method === 'GET') {
      const queuedRow = await env.DB.prepare(
        "SELECT COUNT(*) as n FROM messages WHERE status = 'queued'",
      ).first<{ n: number }>()
      const pendingApprovals = await env.DB.prepare(
        "SELECT COUNT(*) as n FROM approvals WHERE status = 'pending'",
      ).first<{ n: number }>()
      const heartbeats = await env.DB.prepare(
        'SELECT agent, last_seen FROM agent_heartbeats',
      ).all<{ agent: string; last_seen: string }>()
      const muse = createMuseAdapter(env)
      return json(req, env, 200, {
        ok: true,
        service: 'aayam-mindpalace-hub',
        queued: queuedRow?.n ?? 0,
        pendingApprovals: pendingApprovals?.n ?? 0,
        heartbeats: heartbeats.results,
        museAdapter: muse.enabled ? 'webhook' : 'copy-packet',
        museWrite: Boolean(env.MUSE_TOKEN),
        now: new Date().toISOString(),
      })
    }

    const role = await authenticate(req, env)
    if (!role) {
      return json(req, env, 401, { error: 'unauthorized', message: 'Valid Bearer token required' })
    }

    if (pathname === '/api/v1/memory' && req.method === 'GET') {
      const includeDeleted = url.searchParams.get('includeDeleted') === 'true'
      const sql = includeDeleted
        ? 'SELECT * FROM memory_entries ORDER BY updated_at DESC'
        : 'SELECT * FROM memory_entries WHERE deleted_at IS NULL ORDER BY updated_at DESC'
      const { results } = await env.DB.prepare(sql).all<MemoryRow>()
      return json(req, env, 200, {
        entries: results.map(mapMemoryRow),
        exportedAt: new Date().toISOString(),
      })
    }

    if (pathname === '/api/v1/packet' && req.method === 'GET') {
      const { results } = await env.DB.prepare(
        'SELECT * FROM memory_entries ORDER BY scope, updated_at DESC',
      ).all<MemoryRow>()
      const format = url.searchParams.get('format') || 'markdown'
      const packet = buildMusePacket(results)
      if (format === 'json') {
        return json(req, env, 200, {
          packet,
          entries: results.filter(r => !r.deleted_at && r.status === 'active').map(mapMemoryRow),
          exportedAt: new Date().toISOString(),
        })
      }
      return new Response(packet, {
        status: 200,
        headers: { 'content-type': 'text/markdown; charset=utf-8', ...corsHeaders(req, env) },
      })
    }

    const museCanWriteMemory =
      role === 'muse' && pathname === '/api/v1/memory/sync' && req.method === 'POST'
    if (role === 'muse' && req.method !== 'GET' && !museCanWriteMemory) {
      return json(req, env, 403, {
        error: 'forbidden',
        message: 'Muse token can only read and write its own memory entries',
      })
    }

    if (pathname === '/api/v1/heartbeat' && req.method === 'POST') {
      const body = await readJson<{ agent?: string; meta?: Record<string, unknown> }>(req)
      const agent = body?.agent || role
      if (!['antigravity', 'opencode', 'jarvis'].includes(agent)) {
        return json(req, env, 400, { error: 'bad_request', message: 'Invalid agent' })
      }
      await env.DB.prepare(
        'INSERT INTO agent_heartbeats (agent, last_seen, meta_json) VALUES (?, ?, ?) ON CONFLICT(agent) DO UPDATE SET last_seen = excluded.last_seen, meta_json = excluded.meta_json',
      )
        .bind(agent, new Date().toISOString(), JSON.stringify(body?.meta || {}))
        .run()
      return json(req, env, 200, { ok: true, agent, lastSeen: new Date().toISOString() })
    }

    if (pathname === '/api/v1/memory/sync' && req.method === 'POST') {
      const body = await readJson<{ entries?: Array<Record<string, unknown>> }>(req)
      const incoming = Array.isArray(body?.entries) ? body.entries : []
      if (!incoming.length) {
        return json(req, env, 200, { ok: true, merged: 0, syncedAt: new Date().toISOString() })
      }

      const now = new Date().toISOString()
      let merged = 0
      const stmts: D1PreparedStatement[] = []

      const isMuse = role === 'muse'
      for (const raw of incoming.slice(0, isMuse ? 200 : 500)) {
        const rawId = typeof raw.id === 'string' ? raw.id.trim() : ''
        const id = (isMuse && rawId && !rawId.startsWith('muse-') ? `muse-${rawId}` : rawId).slice(0, 160)
        const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 4000) : ''
        if (!id || !text) continue

        const existing = await env.DB.prepare(
          'SELECT updated_at, source FROM memory_entries WHERE id = ?',
        )
          .bind(id)
          .first<{ updated_at: string; source: string }>()

        // Muse may only create or update its own entries, never shadow another source's id.
        if (isMuse && existing && existing.source !== 'Muse') {
          continue
        }

        const updatedAt =
          typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))
            ? new Date(raw.updatedAt).toISOString()
            : now

        if (existing && Date.parse(existing.updated_at) > Date.parse(updatedAt)) {
          continue
        }

        const scope = ['global', 'project', 'selling', 'video', 'code'].includes(String(raw.scope))
          ? String(raw.scope)
          : 'global'
        const status = ['active', 'superseded', 'archived'].includes(String(raw.status))
          ? String(raw.status)
          : 'active'
        const trust = isMuse
          ? 'unreviewed'
          : ['unreviewed', 'verified'].includes(String(raw.trust))
            ? String(raw.trust)
            : 'unreviewed'
        const confidence = Math.max(0, Math.min(1, Number(raw.confidence ?? 0.85)))
        const source = isMuse
          ? 'Muse'
          : typeof raw.source === 'string'
            ? raw.source.slice(0, 64)
            : role
        const supersededBy = typeof raw.supersededBy === 'string' ? raw.supersededBy : null
        const deletedAt = typeof raw.deletedAt === 'string' ? raw.deletedAt : null

        stmts.push(
          env.DB.prepare(
            `INSERT INTO memory_entries (id, source, scope, text, confidence, status, trust, superseded_by, updated_at, deleted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               source = excluded.source,
               scope = excluded.scope,
               text = excluded.text,
               confidence = excluded.confidence,
               status = excluded.status,
               trust = excluded.trust,
               superseded_by = excluded.superseded_by,
               updated_at = excluded.updated_at,
               deleted_at = excluded.deleted_at`,
          ).bind(id, source, scope, text, confidence, status, trust, supersededBy, updatedAt, deletedAt),
        )
        merged++
      }

      if (stmts.length) await env.DB.batch(stmts)
      return json(req, env, 200, { ok: true, merged, syncedAt: now })
    }

    if (pathname === '/api/v1/messages' && req.method === 'GET') {
      const agent = url.searchParams.get('agent')
      const { results } = agent
        ? await env.DB.prepare('SELECT * FROM messages WHERE agent = ? ORDER BY created_at DESC LIMIT 200')
            .bind(agent)
            .all()
        : await env.DB.prepare('SELECT * FROM messages ORDER BY created_at DESC LIMIT 200').all()
      return json(req, env, 200, { messages: results })
    }

    if (pathname === '/api/v1/messages' && req.method === 'POST') {
      const body = await readJson<{ id?: string; agent?: string; text?: string }>(req)
      if (!body?.agent || !body?.text) {
        return json(req, env, 400, { error: 'bad_request', message: 'agent and text required' })
      }
      if (!['jarvis', 'antigravity', 'opencode'].includes(body.agent)) {
        return json(req, env, 400, { error: 'bad_request', message: 'invalid agent' })
      }
      const now = new Date().toISOString()
      const id = body.id || `m_${crypto.randomUUID().slice(0, 12)}`
      const text = String(body.text).slice(0, 8000)
      await env.DB.prepare(
        'INSERT INTO messages (id, agent, text, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
        .bind(id, body.agent, text, 'queued', now, now)
        .run()
      return json(req, env, 201, { id, agent: body.agent, text, status: 'queued', createdAt: now })
    }

    const replyMatch = pathname.match(/^\/api\/v1\/messages\/([^/]+)\/reply$/)
    if (replyMatch && req.method === 'POST') {
      const body = await readJson<{ reply?: string }>(req)
      const id = decodeURIComponent(replyMatch[1])
      const now = new Date().toISOString()
      const replyText = String(body?.reply || '').slice(0, 8000)
      const existing = await env.DB.prepare('SELECT id FROM messages WHERE id = ?').bind(id).first()
      if (!existing) return json(req, env, 404, { error: 'not_found', message: 'Message not found' })
      await env.DB.prepare(
        "UPDATE messages SET reply = ?, status = 'replied', updated_at = ? WHERE id = ?",
      )
        .bind(replyText, now, id)
        .run()
      return json(req, env, 200, { ok: true, id, status: 'replied', reply: replyText, updatedAt: now })
    }

    if (pathname === '/api/v1/approvals' && req.method === 'GET') {
      const { results } = await env.DB.prepare(
        'SELECT * FROM approvals ORDER BY updated_at DESC LIMIT 200',
      ).all()
      return json(req, env, 200, { approvals: results })
    }

    if (pathname === '/api/v1/approvals' && req.method === 'POST') {
      const body = await readJson<{
        id?: string
        title?: string
        channel?: string
        targetRef?: string
        draftText?: string
        status?: string
      }>(req)
      if (!body?.title || !body?.draftText) {
        return json(req, env, 400, { error: 'bad_request', message: 'title and draftText required' })
      }
      const id = body.id || `apr_${crypto.randomUUID().slice(0, 10)}`
      const channel = ['email', 'linkedin', 'youtube', 'agent'].includes(String(body.channel))
        ? String(body.channel)
        : 'email'
      const status =
        role === 'dashboard' && ['pending', 'approved', 'rejected', 'sent'].includes(String(body.status))
          ? String(body.status)
          : 'pending'
      const now = new Date().toISOString()
      const approvedAt = status === 'approved' ? now : null
      await env.DB.prepare(
        `INSERT INTO approvals (id, title, channel, target_ref, draft_text, status, approved_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           channel = excluded.channel,
           target_ref = excluded.target_ref,
           draft_text = excluded.draft_text,
           status = excluded.status,
           approved_at = COALESCE(excluded.approved_at, approvals.approved_at),
           updated_at = excluded.updated_at`,
      )
        .bind(id, body.title, channel, body.targetRef || null, body.draftText, status, approvedAt, now)
        .run()
      return json(req, env, 200, { ok: true, id, status, updatedAt: now })
    }

    if (pathname === '/api/v1/muse/dispatch' && req.method === 'POST') {
      if (role !== 'dashboard') {
        return json(req, env, 403, { error: 'forbidden', message: 'Dashboard role required' })
      }
      const { results } = await env.DB.prepare(
        'SELECT * FROM memory_entries ORDER BY scope, updated_at DESC',
      ).all<MemoryRow>()
      const adapter = createMuseAdapter(env)
      const outcome = await adapter.dispatchPacket(buildMusePacket(results))
      return json(req, env, outcome.ok ? 200 : 501, outcome)
    }

    return json(req, env, 404, { error: 'not_found', message: 'Unknown route' })
  },
}
