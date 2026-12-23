import type {
  AgentId,
  AgentWorkSubmission,
  ApprovalItem,
  HubActivityEvent,
  HubHealthResponse,
  MemoryEntry,
  RouteMessage,
} from '@/types/domain'

export const LOCAL_HUB_URL = 'http://127.0.0.1:8790'

export const isMixedContentBlocked = (endpoint: string) =>
  typeof location !== 'undefined' && location.protocol === 'https:' && /^http:\/\//i.test(endpoint.trim())

export function isLoopbackHost(hostname: string) {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '')
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost')
}

/**
 * Pick the initial Hub URL for this browser. Desktop localhost keeps the local
 * bridge default; HTTPS deployments and phones should build with VITE_HUB_URL
 * pointing at the deployed Cloudflare Hub (127.0.0.1 on a phone is the phone).
 */
export function defaultHubUrl(
  loc?: { protocol: string; hostname: string } | null,
  envUrl?: string,
): string {
  const configured = envUrl?.trim().replace(/\/+$/, '')
  if (configured) return configured
  if (!loc || isLoopbackHost(loc.hostname)) return LOCAL_HUB_URL
  if (loc.protocol === 'http:') {
    const host = loc.hostname.includes(':') && !loc.hostname.startsWith('[') ? `[${loc.hostname}]` : loc.hostname
    return `http://${host}:8790`
  }
  return ''
}

export interface HubResult<T> {
  ok: boolean
  data?: T
  error?: string
  kind?: 'missing' | 'mixed-content' | 'unauthorized' | 'unreachable' | 'http'
}

const cleanBase = (endpoint: string) => endpoint.trim().replace(/\/$/, '')

function authHeaders(token: string): Record<string, string> {
  return token.trim() ? { authorization: `Bearer ${token.trim()}` } : {}
}

async function request<T>(
  endpoint: string,
  token: string,
  path: string,
  init?: RequestInit,
  timeoutMs = 5000,
): Promise<HubResult<T>> {
  const base = cleanBase(endpoint)
  if (!base) return { ok: false, kind: 'missing', error: 'No hub URL configured.' }
  if (isMixedContentBlocked(base)) {
    return {
      ok: false,
      kind: 'mixed-content',
      error: 'HTTPS page cannot call an HTTP localhost URL. Deploy the Cloudflare Hub or preview on localhost.',
    }
  }
  const ctl = new AbortController()
  const timer = window.setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetch(`${base}${path}`, {
      ...init,
      signal: ctl.signal,
      headers: {
        'content-type': 'application/json',
        ...authHeaders(token),
        ...init?.headers,
      },
    })
    if (res.status === 401 || res.status === 403) {
      return { ok: false, kind: 'unauthorized', error: 'Hub rejected the token. Check your Bearer token.' }
    }
    if (!res.ok) {
      return { ok: false, kind: 'http', error: `Hub returned HTTP ${res.status}.` }
    }
    const data = (await res.json()) as T
    return { ok: true, data }
  } catch {
    return {
      ok: false,
      kind: 'unreachable',
      error: 'Hub unreachable. Check the URL, that the Worker/bridge is running, and that this site’s origin is in the Hub’s ALLOWED_ORIGINS.',
    }
  } finally {
    window.clearTimeout(timer)
  }
}

export const hubClient = {
  health(endpoint: string, token: string) {
    return request<HubHealthResponse>(endpoint, token, '/health', { method: 'GET' }, 3500)
  },
  pullMemory(endpoint: string, token: string) {
    return request<{ entries: MemoryEntry[]; exportedAt: string }>(
      endpoint,
      token,
      '/api/v1/memory?includeDeleted=true',
      { method: 'GET' },
    )
  },
  pushMemory(endpoint: string, token: string, entries: MemoryEntry[]) {
    return request<{ ok: boolean; merged?: number; syncedAt: string }>(endpoint, token, '/api/v1/memory/sync', {
      method: 'POST',
      body: JSON.stringify({ entries }),
    })
  },
  sendMessage(endpoint: string, token: string, msg: RouteMessage) {
    return request<RouteMessage>(endpoint, token, '/api/v1/messages', {
      method: 'POST',
      body: JSON.stringify(msg),
    })
  },
  pollMessages(endpoint: string, token: string, agent: AgentId) {
    return request<{ messages: Array<{ id: string; reply?: string; status: string }> }>(
      endpoint,
      token,
      `/api/v1/messages?agent=${encodeURIComponent(agent)}`,
      { method: 'GET' },
    )
  },
  pushApproval(endpoint: string, token: string, item: ApprovalItem) {
    return request<{ ok: boolean; id: string }>(endpoint, token, '/api/v1/approvals', {
      method: 'POST',
      body: JSON.stringify(item),
    })
  },
  pushActivity(endpoint: string, token: string, event: Omit<HubActivityEvent, 'cursor'>) {
    return request<{ ok: boolean; event: HubActivityEvent; duplicate: boolean }>(
      endpoint,
      token,
      '/api/v1/activity',
      { method: 'POST', body: JSON.stringify(event) },
    )
  },
  pullActivity(endpoint: string, token: string, after?: number) {
    const cursor = after === undefined ? '' : `?after=${Math.max(0, Math.floor(after))}`
    return request<{ events: HubActivityEvent[]; nextCursor: number; hasMore: boolean }>(
      endpoint,
      token,
      `/api/v1/activity${cursor}`,
      { method: 'GET' },
    )
  },
  submitWorkItem(
    endpoint: string,
    token: string,
    submission: { idempotencyKey: string; kind: AgentWorkSubmission['kind']; title: string; body: string },
  ) {
    return request<{ ok: boolean; submission: AgentWorkSubmission; event: HubActivityEvent; duplicate: boolean }>(
      endpoint,
      token,
      '/api/v1/work-items',
      { method: 'POST', body: JSON.stringify(submission) },
    )
  },
}

export function buildMuseBrief(entries: MemoryEntry[], approvals: ApprovalItem[]): string {
  const active = entries.filter(e => !e.deletedAt && e.status === 'active')
  const pendingApprovals = approvals.filter(a => a.status === 'pending')
  const byScope = new Map<string, MemoryEntry[]>()
  for (const e of active) {
    const list = byScope.get(e.scope) || []
    list.push(e)
    byScope.set(e.scope, list)
  }
  const lines = [
    `# MindPalace Brief for Muse (${new Date().toISOString().slice(0, 10)})`,
    `Active memory entries: ${active.length} | Pending approvals: ${pendingApprovals.length}`,
    '',
  ]
  if (pendingApprovals.length) {
    lines.push('## Awaiting Exact-Word Approval')
    for (const a of pendingApprovals) {
      lines.push(`- [${a.channel}] ${a.title}`)
    }
    lines.push('')
  }
  for (const [scope, items] of byScope.entries()) {
    lines.push(`## ${scope.toUpperCase()} (${items.length})`)
    for (const item of items) {
      lines.push(`- (${item.source}, ${Math.round(item.confidence * 100)}%) ${item.text}`)
    }
    lines.push('')
  }
  return lines.join('\n')
}
