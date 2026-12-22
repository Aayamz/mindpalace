import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadEnvFile, normalizeHubUrl, syncAgentUpdates } from './agent-updates.mjs'

test('hub URL validation allows loopback and explicit HTTPS origins, but blocks redirects to untrusted hosts', () => {
  assert.equal(normalizeHubUrl('http://127.0.0.1:8790/'), 'http://127.0.0.1:8790')
  assert.equal(normalizeHubUrl('http://127.0.0.1:9123/', 'http://127.0.0.1:9123'), 'http://127.0.0.1:9123')
  assert.equal(normalizeHubUrl('https://hub.example/', 'https://hub.example'), 'https://hub.example')
  assert.throws(() => normalizeHubUrl('https://hub.example'), /HUB_ALLOWED_ORIGINS/)
  assert.throws(() => normalizeHubUrl('http://127.0.0.1:9123'), /HUB_ALLOWED_ORIGINS/)
  assert.throws(() => normalizeHubUrl('http://outside.example'), /HUB_ALLOWED_ORIGINS/)
  assert.throws(() => normalizeHubUrl('https://user:pass@hub.example', 'https://hub.example'), /must not contain credentials/)
})

function tempFiles() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mindpalace-agent-updates-'))
  return {
    root,
    stateFile: path.join(root, 'state.json'),
    outputFile: path.join(root, 'updates.md'),
  }
}

const event = {
  cursor: 9,
  id: 'submission-opencode-note-1',
  actor: 'OpenCode',
  type: 'work.submitted',
  summary: 'OpenCode submitted a note: Build notes',
  entityType: 'submission',
  entityId: 'opencode-note-1',
  payload: { kind: 'note', title: 'Build notes', body: 'Do not leak secrets.\n\nReview the new flow.', source: 'OpenCode' },
  createdAt: '2026-12-22T12:00:00.000Z',
}

test('agent sync writes new activity safely and advances a durable cursor', async t => {
  const files = tempFiles()
  t.after(() => fs.rmSync(files.root, { recursive: true, force: true }))
  const calls = []

  const result = await syncAgentUpdates({
    hubUrl: 'https://hub.example/',
    allowedOrigins: 'https://hub.example',
    token: 'agent-secret',
    stateFile: files.stateFile,
    outputFile: files.outputFile,
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return new Response(JSON.stringify({ events: [event], nextCursor: 9, hasMore: false }), { status: 200 })
    },
  })

  assert.equal(result.count, 1)
  assert.equal(result.cursor, 9)
  assert.equal(calls[0].url, 'https://hub.example/api/v1/activity?after=0&limit=100')
  assert.equal(calls[0].init.headers.authorization, 'Bearer agent-secret')
  assert.equal(calls[0].init.redirect, 'error')
  assert.deepEqual(JSON.parse(fs.readFileSync(files.stateFile, 'utf8')), { cursor: 9 })
  const updates = fs.readFileSync(files.outputFile, 'utf8')
  assert.match(updates, /OpenCode submitted a note: Build notes/)
  assert.match(updates, /Untrusted submission from OpenCode/)
  assert.match(updates, /Review the new flow\./)
})

test('agent sync drains multiple cursor pages before advancing', async t => {
  const files = tempFiles()
  t.after(() => fs.rmSync(files.root, { recursive: true, force: true }))
  const calls = []
  const secondEvent = { ...event, cursor: 10, id: 'submission-opencode-note-2', summary: 'OpenCode submitted a note: Follow-up' }

  const result = await syncAgentUpdates({
    hubUrl: 'https://hub.example',
    allowedOrigins: 'https://hub.example',
    token: 'agent-secret',
    stateFile: files.stateFile,
    outputFile: files.outputFile,
    fetchImpl: async url => {
      calls.push(url)
      const firstPage = calls.length === 1
      return new Response(
        JSON.stringify({
          events: [firstPage ? event : secondEvent],
          nextCursor: firstPage ? 9 : 10,
          hasMore: firstPage,
        }),
        { status: 200 },
      )
    },
  })

  assert.equal(result.count, 2)
  assert.equal(result.cursor, 10)
  assert.equal(calls.length, 2)
  assert.ok(fs.readFileSync(files.outputFile, 'utf8').includes(String.raw`Follow\-up`))
})

test('agent sync escapes untrusted Markdown metadata in the generated digest', async t => {
  const files = tempFiles()
  t.after(() => fs.rmSync(files.root, { recursive: true, force: true }))
  const hostileEvent = {
    ...event,
    summary: 'OpenCode submitted: <img src=x onerror=alert(1)> & **[click](https://evil.example)** #DoThis',
  }

  await syncAgentUpdates({
    hubUrl: 'https://hub.example',
    allowedOrigins: 'https://hub.example',
    token: 'agent-secret',
    stateFile: files.stateFile,
    outputFile: files.outputFile,
    fetchImpl: async () =>
      new Response(JSON.stringify({ events: [hostileEvent], nextCursor: 9, hasMore: false }), { status: 200 }),
  })

  const updates = fs.readFileSync(files.outputFile, 'utf8')
  assert.ok(updates.includes(String.raw`&lt;img src=x onerror=alert\(1\)&gt; &amp;`), updates)
  assert.ok(!updates.includes('<img'))
  assert.ok(updates.includes(String.raw`\*\*\[click\]\(https://evil\.example\)\*\* \#DoThis`))
})

test('agent sync does not advance or overwrite files when the hub request fails', async t => {
  const files = tempFiles()
  t.after(() => fs.rmSync(files.root, { recursive: true, force: true }))
  fs.writeFileSync(files.stateFile, JSON.stringify({ cursor: 4 }))
  fs.writeFileSync(files.outputFile, 'previous updates')

  await assert.rejects(
    () => syncAgentUpdates({
      hubUrl: 'https://hub.example',
      allowedOrigins: 'https://hub.example',
      token: 'agent-secret',
      stateFile: files.stateFile,
      outputFile: files.outputFile,
      fetchImpl: async () => new Response('{}', { status: 503 }),
    }),
    /HTTP 503/,
  )

  assert.deepEqual(JSON.parse(fs.readFileSync(files.stateFile, 'utf8')), { cursor: 4 })
  assert.equal(fs.readFileSync(files.outputFile, 'utf8'), 'previous updates')
})

test('agent sync requires an explicit hub URL and scoped token', async () => {
  await assert.rejects(() => syncAgentUpdates({ hubUrl: '', token: 'x' }), /HUB_URL/)
  await assert.rejects(() => syncAgentUpdates({ hubUrl: 'https://hub.example', token: '' }), /HUB_TOKEN/)
})

test('approval decisions render as a clear notification for the associated agent', async t => {
  const files = tempFiles()
  t.after(() => fs.rmSync(files.root, { recursive: true, force: true }))
  const approvalEvent = {
    cursor: 11,
    id: 'event-approval-1',
    actor: 'Dashboard',
    type: 'approval.approved',
    summary: 'Approved draft: Outreach follow-up',
    entityType: 'approval',
    entityId: 'agent-jarvis-draft-1',
    payload: { title: 'Outreach follow-up', agent: 'jarvis', channel: 'email', body: 'Hi Priya, following up.' },
    createdAt: '2026-12-22T12:05:00.000Z',
  }
  const otherAgentEvent = {
    ...approvalEvent,
    cursor: 12,
    id: 'event-approval-2',
    entityId: 'agent-opencode-draft-2',
    payload: { title: 'Code note', agent: 'opencode', body: 'Refactor later.' },
  }

  const museResult = await syncAgentUpdates({
    hubUrl: 'https://hub.example',
    allowedOrigins: 'https://hub.example',
    token: 'agent-secret',
    agent: 'jarvis',
    stateFile: files.stateFile,
    outputFile: files.outputFile,
    fetchImpl: async () =>
      new Response(JSON.stringify({ events: [approvalEvent, otherAgentEvent], nextCursor: 12, hasMore: false }), {
        status: 200,
      }),
  })

  assert.equal(museResult.count, 2)
  assert.deepEqual(museResult.notifications, [
    { type: 'approval.approved', title: 'Outreach follow-up', entityId: 'agent-jarvis-draft-1' },
  ])
  const updates = fs.readFileSync(files.outputFile, 'utf8')
  assert.match(updates, /## Notification for Muse: Draft approved/)
  assert.match(updates, /Exact wording/)
  assert.match(updates, /Hi Priya, following up\./)
  assert.match(updates, /## Notification for OpenCode: Draft approved/)
})

test('env loader reads .env values without overriding existing environment variables', t => {
  const files = tempFiles()
  t.after(() => fs.rmSync(files.root, { recursive: true, force: true }))
  const envFile = path.join(files.root, '.env')
  fs.writeFileSync(
    envFile,
    [
      '# local connector config',
      '',
      'HUB_URL=https://hub.example',
      'HUB_TOKEN="quoted-secret"',
      "HUB_ALLOWED_ORIGINS='https://hub.example'",
      'EXISTING=from-file',
      'not a valid line',
      '=missing-key',
    ].join('\n'),
  )
  const env = { EXISTING: 'from-process' }

  assert.equal(loadEnvFile(envFile, env), true)
  assert.equal(env.HUB_URL, 'https://hub.example')
  assert.equal(env.HUB_TOKEN, 'quoted-secret')
  assert.equal(env.HUB_ALLOWED_ORIGINS, 'https://hub.example')
  assert.equal(env.EXISTING, 'from-process')
  assert.equal(loadEnvFile(path.join(files.root, 'missing.env'), env), false)
})
