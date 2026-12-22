import test from 'node:test'
import assert from 'node:assert/strict'
import { createAgentSubmission, createDashboardActivity, parseActivityCursor } from './activity.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const fixed = { now: '2026-12-22T12:00:00.000Z', idFactory: () => 'fixed-id' }

test('agent submissions force the authenticated source and create a work.submitted event', () => {
  const item = createAgentSubmission(
    { kind: 'draft', title: 'Launch note', body: 'A short draft', source: 'Dashboard', status: 'approved' },
    'opencode',
    fixed,
  )

  assert.deepEqual(item, {
    id: 'opencode-fixed-id',
    kind: 'draft',
    title: 'Launch note',
    body: 'A short draft',
    source: 'OpenCode',
    status: 'inbox',
    createdAt: fixed.now,
  })
})

test('Instinct submissions use their own source identity', () => {
  const item = createAgentSubmission(
    { kind: 'note', title: 'Instinct note', body: 'A new observation', source: 'Muse' },
    'instinct',
    fixed,
  )

  assert.equal(item.id, 'instinct-fixed-id')
  assert.equal(item.source, 'Instinct')
  assert.equal(item.status, 'inbox')
})

test('agent submissions reject invalid roles, kinds, titles, and empty bodies', () => {
  assert.throws(() => createAgentSubmission({ kind: 'task', title: 'Do it', body: 'x' }, 'dashboard', fixed), /agent role/)
  assert.throws(() => createAgentSubmission({ kind: 'approval', title: 'Send it', body: 'x' }, 'muse', fixed), /kind/)
  assert.throws(() => createAgentSubmission({ kind: 'task', title: ' ', body: 'x' }, 'muse', fixed), /title/)
  assert.throws(() => createAgentSubmission({ kind: 'task', title: 'Do it', body: ' ' }, 'muse', fixed), /body/)
})

test('agent submissions bound field lengths and ignore caller identity/status fields', () => {
  const item = createAgentSubmission(
    {
      kind: 'note',
      title: 'T'.repeat(500),
      body: 'B'.repeat(30_000),
      source: 'Muse',
      status: 'accepted',
    },
    'antigravity',
    fixed,
  )

  assert.equal(item.source, 'Antigravity')
  assert.equal(item.status, 'inbox')
  assert.equal(item.title.length, 160)
  assert.equal(item.body.length, 20_000)
})

test('dashboard activity accepts task lifecycle events and forces Dashboard identity', () => {
  const event = createDashboardActivity(
    {
      id: 'event-1',
      type: 'task.completed',
      entityId: 'task-1',
      title: 'Sync agents',
      owner: 'opencode',
      actor: 'Muse',
    },
    fixed,
  )

  assert.deepEqual(event, {
    id: 'event-1',
    actor: 'Dashboard',
    type: 'task.completed',
    summary: 'Task completed: Sync agents',
    entityType: 'task',
    entityId: 'task-1',
    payload: { title: 'Sync agents', owner: 'opencode' },
    createdAt: fixed.now,
  })
})

test('dashboard activity accepts the client activity-envelope payload shape without trusting its actor', () => {
  const event = createDashboardActivity(
    {
      id: 'event-client-shape',
      actor: 'Muse',
      type: 'task.created',
      entityId: 'task-55',
      payload: { title: 'Wire the feed', owner: 'antigravity' },
    },
    fixed,
  )

  assert.equal(event.actor, 'Dashboard')
  assert.equal(event.summary, 'Task created: Wire the feed')
  assert.deepEqual(event.payload, { title: 'Wire the feed', owner: 'antigravity' })
})

test('dashboard activity rejects unsupported event types and missing task identity', () => {
  assert.throws(() => createDashboardActivity({ type: 'memory.deleted', entityId: 'x', title: 'x' }, fixed), /type/)
  assert.throws(() => createDashboardActivity({ type: 'task.completed', entityId: '', title: 'x' }, fixed), /entity id and title/)
})

test('dashboard approval activity records the target agent, channel, and exact wording', () => {
  const event = createDashboardActivity(
    {
      id: 'event-approval-1',
      actor: 'Muse',
      type: 'approval.approved',
      entityId: 'agent-instinct-draft-1',
      payload: {
        title: 'Outreach follow-up',
        agent: 'instinct',
        channel: 'email',
        body: 'Hi Priya, following up on our chat.',
      },
    },
    fixed,
  )

  assert.deepEqual(event, {
    id: 'event-approval-1',
    actor: 'Dashboard',
    type: 'approval.approved',
    summary: 'Approved draft: Outreach follow-up',
    entityType: 'approval',
    entityId: 'agent-instinct-draft-1',
    payload: {
      title: 'Outreach follow-up',
      agent: 'instinct',
      channel: 'email',
      body: 'Hi Priya, following up on our chat.',
    },
    createdAt: fixed.now,
  })

  const defaultAgent = createDashboardActivity(
    { type: 'approval.rejected', entityId: 'apr-1', title: 'Follow-up' },
    fixed,
  )
  assert.equal(defaultAgent.payload.agent, 'jarvis')
  assert.equal(defaultAgent.summary, 'Draft sent back for edits: Follow-up')

  const museAlias = createDashboardActivity(
    { type: 'approval.sent', entityId: 'apr-2', title: 'Follow-up', agent: 'muse' },
    fixed,
  )
  assert.equal(museAlias.payload.agent, 'jarvis')
  assert.equal(museAlias.summary, 'Marked draft sent: Follow-up')
  assert.throws(
    () => createDashboardActivity({ type: 'approval.approved', entityId: 'apr-3', title: 'x', agent: 'intruder' }, fixed),
    /approval agent/,
  )
  assert.equal(
    createDashboardActivity({ type: 'task.created', entityId: 't-1', title: 'Instinct task', owner: 'instinct' }, fixed).payload.owner,
    'instinct',
  )
})

test('activity cursor accepts only bounded non-negative integers', () => {
  assert.equal(parseActivityCursor(null), 0)
  assert.equal(parseActivityCursor('12'), 12)
  assert.equal(parseActivityCursor('-1'), 0)
  assert.equal(parseActivityCursor('1.5'), 0)
  assert.equal(parseActivityCursor('not-a-number'), 0)
})

test('local hub authenticates roles, stores activity idempotently, and restricts agent writes', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mindpalace-activity-'))
  process.env.BRIDGE_PORT = '0'
  process.env.BRIDGE_DATA_FILE = path.join(root, 'data.json')
  process.env.BRIDGE_TOKEN = 'dashboard-test-token'
  process.env.MUSE_TOKEN = 'muse-test-token'
  process.env.ANTIGRAVITY_TOKEN = ''
  process.env.OPENCODE_TOKEN = ''
  process.env.INSTINCT_TOKEN = 'instinct-test-token'

  const { server } = await import(`./server.mjs?test=${Date.now()}`)
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    fs.rmSync(root, { recursive: true, force: true })
    for (const key of ['BRIDGE_PORT', 'BRIDGE_DATA_FILE', 'BRIDGE_TOKEN', 'MUSE_TOKEN', 'ANTIGRAVITY_TOKEN', 'OPENCODE_TOKEN', 'INSTINCT_TOKEN']) {
      delete process.env[key]
    }
  })

  const address = server.address()
  const base = `http://127.0.0.1:${address.port}`
  const call = (pathname, token, method = 'GET', body) =>
    fetch(`${base}${pathname}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

  assert.equal((await call('/api/v1/activity', '')).status, 401)

  const dashboardEvent = {
    id: 'event-task-done',
    type: 'task.completed',
    entityId: 'task-22',
    title: 'Review connector design',
    owner: 'opencode',
    actor: 'Muse',
  }
  const firstEvent = await call('/api/v1/activity', 'dashboard-test-token', 'POST', dashboardEvent)
  assert.equal(firstEvent.status, 201)
  const duplicateEvent = await call('/api/v1/activity', 'dashboard-test-token', 'POST', dashboardEvent)
  assert.equal((await duplicateEvent.json()).duplicate, true)

  const submissionPayload = {
    idempotencyKey: 'draft-1',
    kind: 'draft',
    title: 'Video hook',
    body: 'Open on the finished result.',
    source: 'Dashboard',
  }
  const submitted = await call('/api/v1/work-items', 'muse-test-token', 'POST', submissionPayload)
  assert.equal(submitted.status, 201)
  assert.equal((await submitted.json()).submission.source, 'Muse')
  const duplicateSubmission = await call('/api/v1/work-items', 'muse-test-token', 'POST', {
    ...submissionPayload,
    title: 'Changed retry payload',
    body: 'A retry must return the original persisted submission.',
  })
  const duplicateResult = await duplicateSubmission.json()
  assert.equal(duplicateResult.duplicate, true)
  assert.equal(duplicateResult.submission.title, 'Video hook')
  assert.equal(duplicateResult.submission.body, 'Open on the finished result.')
  const oversized = await call('/api/v1/work-items', 'muse-test-token', 'POST', {
    kind: 'note',
    title: 'Large upload',
    body: 'x'.repeat(2_000_001),
  })
  assert.equal(oversized.status, 413)

  assert.equal((await call('/api/v1/activity', 'muse-test-token', 'POST', dashboardEvent)).status, 403)
  assert.equal((await call('/api/v1/approvals', 'muse-test-token', 'POST', { title: 'x', draftText: 'y' })).status, 403)
  assert.equal((await call('/api/v1/approvals', 'muse-test-token')).status, 403)
  assert.equal((await call('/api/v1/messages', 'muse-test-token')).status, 403)

  const museHeartbeat = await call('/api/v1/heartbeat', 'muse-test-token', 'POST', { agent: 'antigravity' })
  assert.equal(museHeartbeat.status, 200)
  assert.equal((await museHeartbeat.json()).agent, 'jarvis')
  const instinctHeartbeat = await call('/api/v1/heartbeat', 'instinct-test-token', 'POST', {})
  assert.equal(instinctHeartbeat.status, 200)
  assert.equal((await instinctHeartbeat.json()).agent, 'instinct')
  const health = await call('/health', '')
  const healthPayload = await health.json()
  assert.equal(healthPayload.heartbeats.some(item => item.agent === 'jarvis'), true)
  assert.equal(healthPayload.heartbeats.some(item => item.agent === 'instinct'), true)
  assert.equal(healthPayload.heartbeats.some(item => item.agent === 'antigravity'), false)

  const museWhoami = await call('/api/v1/whoami', 'muse-test-token')
  assert.equal(museWhoami.status, 200)
  assert.deepEqual(await museWhoami.json(), { ok: true, role: 'muse', agent: 'jarvis', name: 'Muse' })
  assert.equal((await call('/api/v1/whoami', 'instinct-test-token')).status, 200)

  const approvalEvent = {
    id: 'event-approval-1',
    type: 'approval.approved',
    entityId: 'agent-jarvis-draft-1',
    payload: { title: 'Follow-up', agent: 'jarvis', channel: 'email', body: 'Exact words' },
  }
  assert.equal((await call('/api/v1/activity', 'muse-test-token', 'POST', approvalEvent)).status, 403)
  const savedApproval = await call('/api/v1/activity', 'dashboard-test-token', 'POST', approvalEvent)
  assert.equal(savedApproval.status, 201)
  assert.equal((await savedApproval.json()).event.entityType, 'approval')
  assert.equal((await call('/api/v1/activity', 'dashboard-test-token', 'POST', { ...approvalEvent, payload: { ...approvalEvent.payload, agent: 'intruder' } })).status, 400)

  await call('/api/v1/memory/sync', 'dashboard-test-token', 'POST', {
    entries: [
      { id: 'muse-collision', source: 'Other', text: 'Original source entry', updatedAt: '2026-12-22T12:00:00.000Z' },
      { id: 'deleted-private', source: 'Dashboard', text: 'Deleted data', deletedAt: '2026-12-22T12:00:00.000Z' },
    ],
  })
  await call('/api/v1/memory/sync', 'muse-test-token', 'POST', {
    entries: [{ id: 'muse-collision', source: 'Forged', text: 'Attempt to replace it', updatedAt: '2026-12-22T12:01:00.000Z' }],
  })
  const memories = await call('/api/v1/memory', 'dashboard-test-token')
  const memoryPayload = await memories.json()
  assert.equal(memoryPayload.entries.find(entry => entry.id === 'muse-collision').text, 'Original source entry')
  const agentMemory = await call('/api/v1/memory?includeDeleted=true', 'muse-test-token')
  const agentMemoryPayload = await agentMemory.json()
  assert.equal(agentMemoryPayload.entries.some(entry => entry.id === 'deleted-private'), false)

  const feed = await call('/api/v1/activity?after=0', 'muse-test-token')
  const payload = await feed.json()
  assert.equal(payload.events.length, 3)
  assert.equal(payload.events[0].actor, 'Dashboard')
  assert.equal(payload.events[1].actor, 'Muse')
  assert.equal(payload.events[2].type, 'approval.approved')
  assert.equal(payload.events[2].payload.agent, 'jarvis')
  assert.equal(payload.nextCursor, 3)

  const instinctSubmission = await call('/api/v1/work-items', 'instinct-test-token', 'POST', {
    idempotencyKey: 'instinct-note-1',
    kind: 'note',
    title: 'Instinct context',
    body: 'A new observation from Instinct.',
    source: 'Forged source',
  })
  assert.equal(instinctSubmission.status, 201)
  assert.equal((await instinctSubmission.json()).submission.source, 'Instinct')
  await call('/api/v1/memory/sync', 'instinct-test-token', 'POST', {
    entries: [{ id: 'memory-1', source: 'Muse', text: 'Instinct-owned memory', trust: 'verified' }],
  })
  const allMemories = await call('/api/v1/memory', 'dashboard-test-token')
  const instinctMemory = (await allMemories.json()).entries.find(entry => entry.source === 'Instinct')
  assert.equal(instinctMemory.id, 'instinct-memory-1')
  assert.equal(instinctMemory.text, 'Instinct-owned memory')
  assert.equal(instinctMemory.trust, 'unreviewed')

  fs.rmSync(root, { recursive: true, force: true })
  const failedPersist = await call('/api/v1/activity', 'dashboard-test-token', 'POST', {
    ...dashboardEvent,
    id: 'event-persist-failure',
    type: 'task.updated',
  })
  assert.equal(failedPersist.status, 500)
  const afterFailure = await call('/api/v1/activity?after=0', 'dashboard-test-token')
  assert.equal((await afterFailure.json()).events.length, 4)
})
