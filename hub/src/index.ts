// MindPalace Cloud Hub — Cloudflare Worker + D1
// Permanent HTTPS endpoint replacing fragile tunnelmole URLs.
// Auth: timing-safe SHA-256 comparison against Worker secrets:
//   DASHBOARD_TOKEN, ANTIGRAVITY_TOKEN, OPENCODE_TOKEN, MUSE_TOKEN, INSTINCT_TOKEN
// Agent roles can read the shared feed, sync only their own memory source, and
// submit task/draft/note work items. Only the dashboard can approve or publish.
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
  HUB_ALLOWED_ORIGINS?: string
  DASHBOARD_TOKEN?: string
  ANTIGRAVITY_TOKEN?: string
  OPENCODE_TOKEN?: string
  MUSE_TOKEN?: string
  INSTINCT_TOKEN?: string
  // Optional future webhook slot for Meta Muse / external assistant
  MUSE_WEBHOOK_URL?: string
  MUSE_WEBHOOK_SECRET?: string
}

type AgentRole = 'dashboard' | 'antigravity' | 'opencode' | 'muse' | 'instinct'

type WorkKind = 'task' | 'draft' | 'note'
type ActivityType = 'task.created' | 'task.updated' | 'task.completed' | 'task.deleted' | 'task.restored' | 'work.submitted'

interface ActivityRow {
  cursor: number
  id: string
  actor: string
  type: ActivityType
  summary: string
  entity_type: string
  entity_id: string
  payload_json: string
  created_at: string
}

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
    ['instinct', env.INSTINCT_TOKEN],
  ]
  for (const [role, secret] of candidates) {
    if (secret && (await timingSafeEquals(token, secret))) return role
  }
  return null
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('origin') || ''
  const allowList = `${env.ALLOWED_ORIGINS || ''},${env.HUB_ALLOWED_ORIGINS || ''}`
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

const MAX_REQUEST_BYTES = 2_000_000

async function readJson<T>(req: Request): Promise<T | null> {
  const contentLen = Number(req.headers.get('content-length') || 0)
  if (contentLen > MAX_REQUEST_BYTES || !req.body) return null

  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let byteLength = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      byteLength += value.byteLength
      if (byteLength > MAX_REQUEST_BYTES) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(byteLength)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T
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

function roleSource(role: AgentRole): string | null {
  if (role === 'muse') return 'Muse'
  if (role === 'antigravity') return 'Antigravity'
  if (role === 'opencode') return 'OpenCode'
  if (role === 'instinct') return 'Instinct'
  return null
}

function mapActivityRow(row: ActivityRow) {
  let payload: Record<string, unknown> = {}
  try {
    payload = JSON.parse(row.payload_json) as Record<string, unknown>
  } catch {}
  return {
    cursor: row.cursor,
    id: row.id,
    actor: row.actor,
    type: row.type,
    summary: row.summary,
    entityType: row.entity_type,
    entityId: row.entity_id,
    payload,
    createdAt: row.created_at,
  }
}

function activityCursor(value: string | null): number {
  if (!value) return 0
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0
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
      const includeDeleted = role === 'dashboard' && url.searchParams.get('includeDeleted') === 'true'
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

    const agentReadAllowed =
      req.method === 'GET' &&
      ['/api/v1/activity', '/api/v1/memory', '/api/v1/packet', '/api/v1/whoami'].includes(pathname)
    const agentWriteAllowed =
      req.method === 'POST' &&
      role !== 'dashboard' &&
      ((pathname === '/api/v1/memory/sync' && Boolean(roleSource(role))) ||
        pathname === '/api/v1/work-items' ||
        (pathname === '/api/v1/heartbeat' && Boolean(roleSource(role))))
    if (role !== 'dashboard' && !agentReadAllowed && !agentWriteAllowed) {
      return json(req, env, 403, {
        error: 'forbidden',
        message: 'Agent credentials may only read activity and memory, sync memory, heartbeat, or submit work items',
      })
    }

    if (pathname === '/api/v1/whoami' && req.method === 'GET') {
      const agent = role === 'muse' ? 'jarvis' : role
      const name = role === 'muse' ? 'Muse' : role === 'opencode' ? 'OpenCode' : role === 'antigravity' ? 'Antigravity' : role === 'instinct' ? 'Instinct' : 'Dashboard'
      return json(req, env, 200, { ok: true, role, agent, name })
    }

    if (pathname === '/api/v1/activity' && req.method === 'GET') {
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50))
      const hasCursor = url.searchParams.has('after')
      const after = activityCursor(url.searchParams.get('after'))
      const statement = hasCursor
        ? env.DB.prepare(
            'SELECT * FROM activity_events WHERE cursor > ? ORDER BY cursor ASC LIMIT ?',
          ).bind(after, limit + 1)
        : env.DB.prepare('SELECT * FROM activity_events ORDER BY cursor DESC LIMIT ?').bind(limit + 1)
      const { results } = await statement.all<ActivityRow>()
      const hasMore = results.length > limit
      const rows = results.slice(0, limit)
      if (!hasCursor) rows.reverse()
      const events = rows.map(mapActivityRow)
      return json(req, env, 200, {
        events,
        nextCursor: events.length ? events[events.length - 1].cursor : after,
        hasMore,
      })
    }

    if (pathname === '/api/v1/activity' && req.method === 'POST') {
      if (role !== 'dashboard') return json(req, env, 403, { error: 'forbidden', message: 'Dashboard role required' })
      const body = await readJson<{
        id?: string
        type?: string
        entityId?: string
        title?: string
        owner?: string
        channel?: string
        agent?: string
        body?: string
        payload?: { title?: string; owner?: string; channel?: string; agent?: string; body?: string }
      }>(req)
      const taskTypes = new Set(['task.created', 'task.updated', 'task.completed', 'task.deleted', 'task.restored'])
      const approvalTypes = new Set(['approval.approved', 'approval.rejected', 'approval.sent'])
      const id = typeof body?.id === 'string' ? body.id.trim().slice(0, 120) : ''
      const type = typeof body?.type === 'string' ? body.type : ''
      const entityId = typeof body?.entityId === 'string' ? body.entityId.trim().slice(0, 160) : ''
      const title = typeof body?.title === 'string'
        ? body.title.trim().slice(0, 160)
        : typeof body?.payload?.title === 'string'
          ? body.payload.title.trim().slice(0, 160)
          : ''
      if (!(taskTypes.has(type) || approvalTypes.has(type)) || !entityId || !title) {
        return json(req, env, 400, { error: 'bad_request', message: 'Valid activity type, entityId, and title are required' })
      }
      const existing = id
        ? await env.DB.prepare('SELECT * FROM activity_events WHERE id = ?').bind(id).first<ActivityRow>()
        : null
      if (existing) return json(req, env, 200, { ok: true, event: mapActivityRow(existing), duplicate: true })

      let summary: string
      let entityType: string
      let payload: Record<string, unknown>
      if (approvalTypes.has(type)) {
        const requestedAgent = typeof body?.agent === 'string'
          ? body.agent.trim().slice(0, 32)
          : typeof body?.payload?.agent === 'string'
            ? body.payload.agent.trim().slice(0, 32)
            : ''
        const agent = requestedAgent === 'muse' ? 'jarvis' : requestedAgent || 'jarvis'
        if (!['jarvis', 'instinct', 'antigravity', 'opencode'].includes(agent)) {
          return json(req, env, 400, { error: 'bad_request', message: 'Invalid approval agent' })
        }
        const channel = typeof body?.channel === 'string'
          ? body.channel.trim().slice(0, 32)
          : typeof body?.payload?.channel === 'string'
            ? body.payload.channel.trim().slice(0, 32)
            : ''
        const text = typeof body?.body === 'string'
          ? body.body.trim().slice(0, 20_000)
          : typeof body?.payload?.body === 'string'
            ? body.payload.body.trim().slice(0, 20_000)
            : ''
        summary =
          type === 'approval.approved'
            ? `Approved draft: ${title}`
            : type === 'approval.rejected'
              ? `Draft sent back for edits: ${title}`
              : `Marked draft sent: ${title}`
        entityType = 'approval'
        payload = { title, agent, ...(channel ? { channel } : {}), ...(text ? { body: text } : {}) }
      } else {
        const owner = typeof body?.owner === 'string'
          ? body.owner.trim().slice(0, 32)
          : typeof body?.payload?.owner === 'string'
            ? body.payload.owner.trim().slice(0, 32)
            : ''
        if (owner && !['aayam', 'jarvis', 'antigravity', 'opencode', 'instinct'].includes(owner)) {
          return json(req, env, 400, { error: 'bad_request', message: 'Invalid task owner' })
        }
        const action = type.split('.')[1]
        const verb =
          action === 'created'
            ? 'created'
            : action === 'completed'
              ? 'completed'
              : action === 'deleted'
                ? 'deleted'
                : action === 'restored'
                  ? 'restored'
                  : 'updated'
        summary = `Task ${verb}: ${title}`
        entityType = 'task'
        payload = owner ? { title, owner } : { title }
      }
      const idValue = id || `event-${crypto.randomUUID()}`
      const createdAt = new Date().toISOString()
      await env.DB.prepare(
        'INSERT OR IGNORE INTO activity_events (id, actor, type, summary, entity_type, entity_id, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
        .bind(idValue, 'Dashboard', type, summary, entityType, entityId, JSON.stringify(payload), createdAt)
        .run()
      const row = await env.DB.prepare('SELECT * FROM activity_events WHERE id = ?').bind(idValue).first<ActivityRow>()
      if (!row) return json(req, env, 500, { error: 'storage_error', message: 'Could not save activity event' })
      return json(req, env, 201, { ok: true, event: mapActivityRow(row), duplicate: false })
    }

    if (pathname === '/api/v1/work-items' && req.method === 'POST') {
      const source = roleSource(role)
      if (!source) return json(req, env, 403, { error: 'forbidden', message: 'Agent credentials required to submit work' })
      const body = await readJson<{
        idempotencyKey?: string
        kind?: string
        title?: string
        body?: string
      }>(req)
      const kind = typeof body?.kind === 'string' ? body.kind.trim().toLowerCase() : ''
      const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 160) : ''
      const text = typeof body?.body === 'string' ? body.body.trim().slice(0, 20_000) : ''
      if (!['task', 'draft', 'note'].includes(kind) || !title || !text) {
        return json(req, env, 400, { error: 'bad_request', message: 'kind, title, and body are required' })
      }
      const rawKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 100) : ''
      const key = rawKey.replace(/[^a-zA-Z0-9_-]/g, '') || crypto.randomUUID()
      const submissionId = `${role}-${key}`
      const eventId = `submission-${submissionId}`
      const existing = await env.DB.prepare('SELECT * FROM activity_events WHERE id = ?').bind(eventId).first<ActivityRow>()
      if (existing) {
        const event = mapActivityRow(existing)
        return json(req, env, 200, {
          ok: true,
          duplicate: true,
          event,
          submission: {
            id: submissionId,
            kind: event.payload.kind,
            title: event.payload.title,
            body: event.payload.body,
            source: event.payload.source,
            status: 'inbox',
            createdAt: event.createdAt,
          },
        })
      }
      const createdAt = new Date().toISOString()
      const summary = `${source} submitted a ${kind}: ${title}`
      const payload = { kind, title, body: text, source, status: 'inbox' }
      await env.DB.prepare(
        'INSERT OR IGNORE INTO activity_events (id, actor, type, summary, entity_type, entity_id, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
        .bind(eventId, source, 'work.submitted', summary, 'submission', submissionId, JSON.stringify(payload), createdAt)
        .run()
      const row = await env.DB.prepare('SELECT * FROM activity_events WHERE id = ?').bind(eventId).first<ActivityRow>()
      if (!row) return json(req, env, 500, { error: 'storage_error', message: 'Could not save work submission' })
      return json(req, env, 201, {
        ok: true,
        duplicate: false,
        event: mapActivityRow(row),
        submission: { id: submissionId, kind, title, body: text, source, status: 'inbox', createdAt },
      })
    }

    if (pathname === '/api/v1/heartbeat' && req.method === 'POST') {
      const body = await readJson<{ agent?: string; meta?: Record<string, unknown> }>(req)
      // Agents may only heartbeat as themselves; Muse is shown as Jarvis in the dashboard.
      const selfAgent = role === 'dashboard' ? '' : role === 'muse' ? 'jarvis' : role
      const agent = selfAgent || body?.agent || role
      if (!['antigravity', 'opencode', 'jarvis', 'instinct'].includes(agent)) {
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

      const forcedSource = roleSource(role)
      const isAgent = Boolean(forcedSource)
      const sourcePrefix = role === 'muse' ? 'muse-' : `${role}-`
      for (const raw of incoming.slice(0, isAgent ? 200 : 500)) {
        const rawId = typeof raw.id === 'string' ? raw.id.trim() : ''
        const id = (isAgent && rawId && !rawId.startsWith(sourcePrefix) ? `${sourcePrefix}${rawId}` : rawId).slice(0, 160)
        const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 4000) : ''
        if (!id || !text) continue

        const existing = await env.DB.prepare(
          'SELECT updated_at, source FROM memory_entries WHERE id = ?',
        )
          .bind(id)
          .first<{ updated_at: string; source: string }>()

        // An agent may only create or update entries attributed to its own source.
        if (isAgent && existing && existing.source !== forcedSource) {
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
        const trust = isAgent
          ? 'unreviewed'
          : ['unreviewed', 'verified'].includes(String(raw.trust))
            ? String(raw.trust)
            : 'unreviewed'
        const confidence = Math.max(0, Math.min(1, Number(raw.confidence ?? 0.85)))
        const source = forcedSource || (typeof raw.source === 'string' ? raw.source.slice(0, 64) : role)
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
      if (!['jarvis', 'antigravity', 'opencode', 'instinct'].includes(body.agent)) {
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
