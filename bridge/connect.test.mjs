import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  buildMemoryEntry,
  buildWorkItem,
  freshAgents,
  loadConfig,
  parseArgs,
  remember,
  submitWork,
  syncAll,
} from './connect.mjs'

function tempDir(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mindpalace-connect-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

test('connect config validates the hub URL and token without echoing secrets', () => {
  const config = loadConfig({
    HUB_URL: 'https://hub.example/',
    HUB_TOKEN: 'agent-secret-token',
    HUB_ALLOWED_ORIGINS: 'https://hub.example',
  })
  assert.deepEqual(config, {
    hubUrl: 'https://hub.example',
    token: 'agent-secret-token',
    allowedOrigins: 'https://hub.example',
  })

  assert.throws(() => loadConfig({}), /HUB_URL/)
  assert.throws(
    () => loadConfig({ HUB_URL: 'https://hub.example', HUB_TOKEN: 'agent-secret-token' }),
    /HUB_ALLOWED_ORIGINS/,
  )
  let missingToken
  try {
    loadConfig({ HUB_URL: 'https://hub.example', HUB_ALLOWED_ORIGINS: 'https://hub.example' })
  } catch (error) {
    missingToken = error
  }
  assert.match(missingToken.message, /HUB_TOKEN/)
  assert.equal(missingToken.message.includes('agent-secret-token'), false)
})

test('connect builds bounded memory entries and work items', () => {
  const entry = buildMemoryEntry('  Remember this  ', { scope: 'project', now: '2026-12-22T12:00:00.000Z', id: 'n1' })
  assert.deepEqual(entry, {
    id: 'n1',
    text: 'Remember this',
    scope: 'project',
    confidence: 0.85,
    status: 'active',
    updatedAt: '2026-12-22T12:00:00.000Z',
  })
  assert.throws(() => buildMemoryEntry('   '), /text is required/)
  assert.throws(() => buildMemoryEntry('x'.repeat(4001)), /4000/)
  assert.throws(() => buildMemoryEntry('ok', { scope: 'nope' }), /Scope/)

  const item = buildWorkItem('Draft', '  Follow-up  ', '  Exact words  ', { idempotencyKey: 'key-1' })
  assert.deepEqual(item, {
    idempotencyKey: 'key-1',
    kind: 'draft',
    title: 'Follow-up',
    body: 'Exact words',
  })
  assert.throws(() => buildWorkItem('approval', 'x', 'y'), /Kind/)
  assert.throws(() => buildWorkItem('note', ' ', 'y'), /Title/)
  assert.throws(() => buildWorkItem('note', 'x', ' '), /Body/)
})

test('connect sync pulls memory, writes updates, sends heartbeat, and flags own notifications', async t => {
  const root = tempDir(t)
  const memoryFile = path.join(root, 'memory.md')
  const stateFile = path.join(root, 'cursor.json')
  const outputFile = path.join(root, 'updates.md')
  const calls = []
  const approvalEvent = {
    cursor: 11,
    id: 'event-approval-1',
    actor: 'Dashboard',
    type: 'approval.approved',
    summary: 'Approved draft: Outreach follow-up',
    entityType: 'approval',
    entityId: 'agent-jarvis-draft-1',
    payload: { title: 'Outreach follow-up', agent: 'jarvis', channel: 'email', body: 'Hi Priya' },
    createdAt: '2026-12-22T12:05:00.000Z',
  }
  const otherEvent = {
    ...approvalEvent,
    cursor: 12,
    id: 'event-approval-2',
    entityId: 'agent-opencode-draft-2',
    payload: { title: 'Code note', agent: 'opencode', body: 'Refactor later.' },
  }

  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    if (url.endsWith('/api/v1/whoami')) {
      return new Response(JSON.stringify({ ok: true, role: 'muse', agent: 'jarvis', name: 'Muse' }), { status: 200 })
    }
    if (url.endsWith('/api/v1/packet?format=json')) {
      return new Response(JSON.stringify({ packet: '# MindPalace Unified Memory Packet\n- Shared rule' }), { status: 200 })
    }
    if (url.includes('/api/v1/activity')) {
      return new Response(JSON.stringify({ events: [approvalEvent, otherEvent], nextCursor: 12, hasMore: false }), {
        status: 200,
      })
    }
    if (url.endsWith('/api/v1/heartbeat')) {
      return new Response(JSON.stringify({ ok: true, agent: 'jarvis' }), { status: 200 })
    }
    return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 })
  }

  const result = await syncAll({
    config: { hubUrl: 'https://hub.example', token: 'agent-secret', allowedOrigins: 'https://hub.example' },
    fetchImpl,
    memoryFile,
    stateFile,
    outputFile,
  })

  assert.equal(result.who.agent, 'jarvis')
  assert.equal(result.heartbeatOk, true)
  assert.equal(result.memoryBytes, Buffer.byteLength('# MindPalace Unified Memory Packet\n- Shared rule'))
  assert.deepEqual(result.updates.notifications, [
    { type: 'approval.approved', title: 'Outreach follow-up', entityId: 'agent-jarvis-draft-1' },
  ])
  assert.match(fs.readFileSync(memoryFile, 'utf8'), /Shared rule/)
  assert.match(fs.readFileSync(outputFile, 'utf8'), /## Notification for Muse: Draft approved/)
  assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, 'utf8')), { cursor: 12 })

  const heartbeat = calls.find(call => call.url.endsWith('/api/v1/heartbeat'))
  assert.deepEqual(JSON.parse(heartbeat.init.body).agent, 'jarvis')
  for (const call of calls) {
    assert.equal(call.init.headers.authorization, 'Bearer agent-secret')
    assert.equal(call.init.redirect, 'error')
  }
  assert.equal(fs.readFileSync(memoryFile, 'utf8').includes('agent-secret'), false)
  assert.equal(fs.readFileSync(outputFile, 'utf8').includes('agent-secret'), false)
})

test('connect remember and submit send the expected payloads without trusting caller source', async () => {
  const config = { hubUrl: 'https://hub.example', token: 'agent-secret', allowedOrigins: 'https://hub.example' }
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    if (url.endsWith('/api/v1/memory/sync')) {
      return new Response(JSON.stringify({ ok: true, merged: 1 }), { status: 200 })
    }
    if (url.endsWith('/api/v1/work-items')) {
      return new Response(
        JSON.stringify({
          ok: true,
          duplicate: false,
          submission: { id: 'muse-draft-1', kind: 'draft', title: 'Follow-up', body: 'Exact', source: 'Muse', status: 'inbox' },
        }),
        { status: 201 },
      )
    }
    return new Response('{}', { status: 404 })
  }

  const remembered = await remember(config, 'A shared lesson', { fetchImpl, now: '2026-12-22T12:00:00.000Z' })
  assert.equal(remembered.merged, 1)
  const memoryBody = JSON.parse(calls[0].init.body)
  assert.equal(calls[0].url, 'https://hub.example/api/v1/memory/sync')
  assert.equal(memoryBody.entries.length, 1)
  assert.equal(memoryBody.entries[0].text, 'A shared lesson')
  assert.equal(memoryBody.entries[0].source, undefined)

  const submitted = await submitWork(config, 'draft', 'Follow-up', 'Exact', {
    fetchImpl,
    idempotencyKey: 'key-1',
  })
  const workBody = JSON.parse(calls[1].init.body)
  assert.equal(calls[1].url, 'https://hub.example/api/v1/work-items')
  assert.deepEqual(workBody, { idempotencyKey: 'key-1', kind: 'draft', title: 'Follow-up', body: 'Exact' })
  assert.equal(submitted.submission.source, 'Muse')
})

test('connect status freshness uses the hub clock and rejects stale heartbeats', () => {
  const now = Date.parse('2026-12-22T05:00:00.000Z')
  const hubNow = now + 4 * 60_000
  const online = freshAgents(
    {
      now: new Date(hubNow).toISOString(),
      heartbeats: [
        { agent: 'jarvis', last_seen: new Date(hubNow - 20_000).toISOString() },
        { agent: 'instinct', last_seen: new Date(hubNow - 10 * 60_000).toISOString() },
        { agent: 'opencode', last_seen: 'not-a-date' },
      ],
    },
    now,
  )
  assert.deepEqual(online, ['jarvis'])
})

test('connect argument parsing keeps flags separate from text', () => {
  assert.deepEqual(parseArgs(['watch', '--once']), { command: 'watch', positional: [], flags: new Set(['--once']) })
  assert.deepEqual(parseArgs(['Draft', 'Title', 'Body', 'text']), {
    command: 'draft',
    positional: ['Title', 'Body', 'text'],
    flags: new Set(),
  })
})
