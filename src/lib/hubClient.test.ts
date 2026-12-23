import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildMuseBrief, defaultHubUrl, hubClient, isLoopbackHost, isMixedContentBlocked } from '@/lib/hubClient'
import type { ApprovalItem, HubActivityEvent, MemoryEntry } from '@/types/domain'

const entry = (overrides: Partial<MemoryEntry>): MemoryEntry => ({
  id: 'm1',
  source: 'Muse',
  scope: 'global',
  text: 'Text',
  confidence: 0.9,
  status: 'active',
  trust: 'unreviewed',
  updatedAt: '2026-12-22T00:00:00.000Z',
  ...overrides,
})

const approval = (overrides: Partial<ApprovalItem>): ApprovalItem => ({
  id: 'a1',
  title: 'Draft',
  channel: 'email',
  draftText: 'Hello',
  status: 'pending',
  updatedAt: '2026-12-22T00:00:00.000Z',
  ...overrides,
})

describe('buildMuseBrief', () => {
  it('groups active memory by scope and lists pending approvals', () => {
    const brief = buildMuseBrief(
      [
        entry({ id: 'm1', scope: 'selling', text: 'Prices locked', confidence: 0.95 }),
        entry({ id: 'm2', scope: 'video', text: 'Character rules', confidence: 0.8 }),
        entry({ id: 'm3', scope: 'selling', text: 'Archived rule', status: 'archived' }),
        entry({ id: 'm4', scope: 'global', text: 'Deleted rule', deletedAt: '2026-12-22T01:00:00.000Z' }),
      ],
      [
        approval({ id: 'a1', title: 'Batch 1', channel: 'email' }),
        approval({ id: 'a2', title: 'Already approved', status: 'approved' }),
      ],
    )

    expect(brief).toContain('# MindPalace Brief for Muse')
    expect(brief).toContain('Active memory entries: 2 | Pending approvals: 1')
    expect(brief).toContain('## Awaiting Exact-Word Approval')
    expect(brief).toContain('- [email] Batch 1')
    expect(brief).not.toContain('Already approved')
    expect(brief).toContain('## SELLING (1)')
    expect(brief).toContain('- (Muse, 95%) Prices locked')
    expect(brief).toContain('## VIDEO (1)')
    expect(brief).toContain('- (Muse, 80%) Character rules')
    expect(brief).not.toContain('Archived rule')
    expect(brief).not.toContain('Deleted rule')
  })

  it('handles an empty workspace without throwing', () => {
    const brief = buildMuseBrief([], [])
    expect(brief).toContain('Active memory entries: 0 | Pending approvals: 0')
    expect(brief).not.toContain('## Awaiting Exact-Word Approval')
    expect(brief.split('\n').length).toBeGreaterThanOrEqual(3)
  })
})

describe('isMixedContentBlocked', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('only blocks http endpoints when the page is https', () => {
    // In the node test environment `location` is undefined, so nothing is blocked.
    expect(isMixedContentBlocked('http://127.0.0.1:8790')).toBe(false)
    expect(isMixedContentBlocked('')).toBe(false)
    vi.stubGlobal('location', { protocol: 'https:' })
    expect(isMixedContentBlocked('http://127.0.0.1:8790')).toBe(true)
    expect(isMixedContentBlocked('https://hub.example.workers.dev')).toBe(false)
  })
})

describe('defaultHubUrl', () => {
  it('uses the local bridge on localhost and loopback addresses', () => {
    expect(defaultHubUrl({ protocol: 'http:', hostname: '127.0.0.1' })).toBe('http://127.0.0.1:8790')
    expect(defaultHubUrl({ protocol: 'http:', hostname: 'localhost' })).toBe('http://127.0.0.1:8790')
    expect(defaultHubUrl({ protocol: 'http:', hostname: '[::1]' })).toBe('http://127.0.0.1:8790')
    expect(isLoopbackHost('::1')).toBe(true)
    expect(isLoopbackHost('app.localhost')).toBe(true)
  })

  it('prefers a configured VITE_HUB_URL over the host heuristic', () => {
    const env = 'https://hub.example.workers.dev/'
    expect(defaultHubUrl({ protocol: 'https:', hostname: 'mindpalace.vercel.app' }, env)).toBe(
      'https://hub.example.workers.dev',
    )
    expect(defaultHubUrl({ protocol: 'http:', hostname: '127.0.0.1' }, env)).toBe('https://hub.example.workers.dev')
  })

  it('targets the page host on port 8790 for plain HTTP LAN clients', () => {
    expect(defaultHubUrl({ protocol: 'http:', hostname: '192.168.1.25' })).toBe('http://192.168.1.25:8790')
  })

  it('leaves HTTPS deployments unconfigured instead of pointing phones at localhost', () => {
    expect(defaultHubUrl({ protocol: 'https:', hostname: 'mindpalace.vercel.app' })).toBe('')
    expect(defaultHubUrl(null)).toBe('http://127.0.0.1:8790')
  })
})

describe('hubClient request handling', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout })
    vi.stubGlobal('location', { protocol: 'http:' })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('returns missing when no endpoint is configured', async () => {
    const res = await hubClient.health('   ', '')
    expect(res).toMatchObject({ ok: false, kind: 'missing' })
  })

  it('refuses mixed-content requests without calling fetch', async () => {
    vi.stubGlobal('location', { protocol: 'https:' })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await hubClient.health('http://127.0.0.1:8790', 'tok')
    expect(res).toMatchObject({ ok: false, kind: 'mixed-content' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends bearer auth and parses successful JSON', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, queued: 2 }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await hubClient.health('https://hub.example.workers.dev/', ' secret-token ')
    expect(res).toEqual({ ok: true, data: { ok: true, queued: 2 } })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://hub.example.workers.dev/health')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer secret-token')
  })

  it('maps 401/403 to unauthorized and other non-2xx to http errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))
    expect(await hubClient.health('http://127.0.0.1:8790', 'bad')).toMatchObject({ ok: false, kind: 'unauthorized' })

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    expect(await hubClient.health('http://127.0.0.1:8790', 'tok')).toMatchObject({ ok: false, kind: 'http' })
  })

  it('maps network failures to unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('ECONNREFUSED'))))
    const res = await hubClient.health('http://127.0.0.1:8790', 'tok')
    expect(res).toMatchObject({ ok: false, kind: 'unreachable' })
  })

  it('posts dashboard activity, polls after a cursor, and submits agent work with an idempotency key', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, events: [], nextCursor: 4 }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const activity: Omit<HubActivityEvent, 'cursor'> = {
      id: 'event-1',
      actor: 'Dashboard',
      type: 'task.completed' as const,
      summary: 'Task completed: Test',
      entityType: 'task',
      entityId: 'task-1',
      payload: { title: 'Test' },
      createdAt: '2026-12-22T00:00:00.000Z',
    }

    await hubClient.pushActivity('http://127.0.0.1:8790', 'tok', activity)
    await hubClient.pullActivity('http://127.0.0.1:8790', 'tok', 3)
    await hubClient.submitWorkItem('http://127.0.0.1:8790', 'tok', {
      idempotencyKey: 'submission-1',
      kind: 'task',
      title: 'Review connector',
      body: 'Check the sync logic.',
    })

    const [postUrl, postInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(postUrl).toBe('http://127.0.0.1:8790/api/v1/activity')
    expect(JSON.parse(String(postInit.body))).toMatchObject({ id: 'event-1', type: 'task.completed' })
    const [pollUrl] = fetchMock.mock.calls[1] as unknown as [string]
    expect(pollUrl).toBe('http://127.0.0.1:8790/api/v1/activity?after=3')
    const [submitUrl, submitInit] = fetchMock.mock.calls[2] as unknown as [string, RequestInit]
    expect(submitUrl).toBe('http://127.0.0.1:8790/api/v1/work-items')
    expect(JSON.parse(String(submitInit.body)).idempotencyKey).toBe('submission-1')
  })

  it('posts approvals and polls messages for the right agent', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, id: 'a1' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await hubClient.pushApproval('http://127.0.0.1:8790', 'tok', approval({ id: 'a1' }))
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:8790/api/v1/approvals')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body)).id).toBe('a1')

    await hubClient.pollMessages('http://127.0.0.1:8790', 'tok', 'opencode')
    const [pollUrl] = fetchMock.mock.calls[1] as unknown as [string]
    expect(pollUrl).toBe('http://127.0.0.1:8790/api/v1/messages?agent=opencode')
  })
})
