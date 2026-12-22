import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  collectAntigravityEntries,
  parseAnnotationTitle,
  summarizeTranscript,
} from './antigravity-memory.mjs'
import { buildOpencodeEntry, collectOpencodeEntries } from './opencode-memory.mjs'
import { collectAllSources, parseSources } from './sources.mjs'
import {
  collectMuseEntries,
  parseMuseFrontmatter,
  pushMuseEntries,
  toMuseEntry,
} from './muse-memory.mjs'
import { clip, redactSecrets, stripRequestTags } from './memory-utils.mjs'

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function writeFile(root, relativePath, content) {
  const full = path.join(root, relativePath)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, content)
  return full
}

function jsonl(rows) {
  return rows.map(row => JSON.stringify(row)).join('\n')
}

// ---------------------------------------------------------------- utils

test('redactSecrets removes common keys and bearer tokens', () => {
  const raw =
    'key sk-abcdefghijklmnopqrstuvwx token ghp_abcdefghijklmnopqrstuvwxyz012345 Authorization: Bearer abcdefghijklmnop password=hunter2supersecret'
  const clean = redactSecrets(raw)
  assert.ok(!clean.includes('sk-abcdefghijklmnopqrstuvwx'))
  assert.ok(!clean.includes('ghp_abcdefghijklmnopqrstuvwxyz012345'))
  assert.ok(!clean.includes('abcdefghijklmnop'))
  assert.ok(!clean.includes('hunter2supersecret'))
  assert.ok(clean.includes('[redacted'))
})

test('stripRequestTags unwraps USER_REQUEST and drops metadata blocks', () => {
  const raw =
    '<USER_REQUEST>\nFix the bridge @[file.md]\n</USER_REQUEST>\n<ADDITIONAL_METADATA>noise</ADDITIONAL_METADATA>'
  assert.equal(stripRequestTags(raw), 'Fix the bridge')
})

test('clip caps long text and keeps whitespace tidy', () => {
  const out = clip('hello   world\n\n\n\nnext', 100)
  assert.equal(out, 'hello world\n\nnext')
  assert.ok(clip('word '.repeat(2000), 200).length <= 200)
})

// ---------------------------------------------------------------- antigravity

test('parseAnnotationTitle reads the protobuf title field', () => {
  const raw = 'name: "conversations/abc"\ntitle: "MindPalace \\"neural\\" graph"\nupdated_at { seconds: 1 }'
  assert.equal(parseAnnotationTitle(raw), 'MindPalace "neural" graph')
  assert.equal(parseAnnotationTitle(''), '')
})

test('summarizeTranscript keeps requests, checkpoint and latest planner response', () => {
  const raw = jsonl([
    {
      step_index: 0,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      created_at: '2026-12-21T10:00:00Z',
      content: '<USER_REQUEST>Build a video pacing reel</USER_REQUEST>',
    },
    {
      step_index: 1,
      source: 'SYSTEM',
      type: 'CHECKPOINT',
      created_at: '2026-12-21T10:05:00Z',
      content: 'Resuming from compaction. Approved 38 shots.',
    },
    {
      step_index: 2,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-21T10:06:00Z',
      content: 'Created the shot whitelist and updated HyperFrames pacing.',
    },
  ])
  const summary = summarizeTranscript(raw, '2026-12-20T00:00:00Z')
  assert.deepEqual(summary.requests, ['Build a video pacing reel'])
  assert.equal(summary.checkpoint, 'Resuming from compaction. Approved 38 shots.')
  assert.equal(summary.outcome, 'Created the shot whitelist and updated HyperFrames pacing.')
  assert.equal(summary.updatedAt, '2026-12-21T10:06:00.000Z')
})

test('summarizeTranscript tolerates malformed lines', () => {
  const summary = summarizeTranscript('not json\n{"type":"USER_INPUT","content":"hello"}\n', '2026-01-01T00:00:00Z')
  assert.deepEqual(summary.requests, ['hello'])
  assert.equal(summary.updatedAt, '2026-01-01T00:00:00.000Z')
})

test('collectAntigravityEntries turns recent sessions into labeled entries', () => {
  const home = makeTempDir('mindpalace-ag-')
  try {
    writeFile(
      home,
      'brain/conv-1/.system_generated/logs/transcript.jsonl',
      jsonl([
        {
          source: 'USER_EXPLICIT',
          type: 'USER_INPUT',
          created_at: '2026-12-21T12:00:00Z',
          content: '<USER_REQUEST>Design the Sellbird outreach flow with api_key=supersecret123</USER_REQUEST>',
        },
        {
          source: 'MODEL',
          type: 'PLANNER_RESPONSE',
          created_at: '2026-12-21T12:01:00Z',
          content: 'Drafted the outreach steps.',
        },
      ]),
    )
    writeFile(home, 'annotations/conv-1.pbtxt', 'title: "Sellbird outreach"\n')
    writeFile(home, 'brain/empty/.system_generated/logs/transcript.jsonl', '')

    const result = collectAntigravityEntries({ homeDir: home })
    assert.equal(result.entries.length, 1)
    assert.equal(result.sessions, 1)
    assert.equal(result.skipped, 1)
    const entry = result.entries[0]
    assert.equal(entry.id, 'antigravity-conv-1')
    assert.equal(entry.source, 'Antigravity')
    assert.equal(entry.scope, 'selling')
    assert.equal(entry.updatedAt, '2026-12-21T12:01:00.000Z')
    assert.ok(entry.text.includes('Sellbird outreach'))
    assert.ok(entry.text.includes('Drafted the outreach steps.'))
    assert.ok(!entry.text.includes('supersecret123'))
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('collectAntigravityEntries returns empty for missing home', () => {
  assert.deepEqual(collectAntigravityEntries({ homeDir: null }), { entries: [], sessions: 0, skipped: 0 })
})

// ---------------------------------------------------------------- opencode

function createOpencodeFixture(dbPath) {
  const db = new DatabaseSync(dbPath)
  db.exec(`
    create table session_v2 (id text primary key, title text, directory text, time_created integer, time_updated integer, time_archived integer);
    create table session_message (id text primary key, session_id text, type text, seq integer, time_created integer, time_updated integer, data text);
    create table session_part (message_id text, session_id text, ordinal integer, type text, time_created integer, time_updated integer, data text);
    create table session (id text primary key, title text, directory text, time_created integer, time_updated integer, time_archived integer);
    create table message (id text primary key, session_id text, time_created integer, time_updated integer, data text);
    create table part (id text primary key, message_id text, session_id text, time_created integer, time_updated integer, data text);
  `)

  const v2Created = Date.parse('2026-12-21T09:00:00Z')
  const v2Updated = Date.parse('2026-12-21T09:30:00Z')
  db.prepare('insert into session_v2 values (?, ?, ?, ?, ?, ?)').run(
    'ses_v2',
    'MindPalace memory sync',
    'C:/Users/Admin/.gemini/antigravity/scratch/mindpalace',
    v2Created,
    v2Updated,
    null,
  )
  db.prepare('insert into session_message values (?, ?, ?, ?, ?, ?, ?)').run(
    'msg_u1', 'ses_v2', 'user', 1, v2Created, v2Created, JSON.stringify({ text: 'Wire ECC memory into the hub' }),
  )
  db.prepare('insert into session_message values (?, ?, ?, ?, ?, ?, ?)').run(
    'msg_a1', 'ses_v2', 'assistant', 2, v2Updated, v2Updated, JSON.stringify({ text: '' }),
  )
  db.prepare('insert into session_part values (?, ?, ?, ?, ?, ?, ?)').run(
    'msg_a1', 'ses_v2', 1, 'text', v2Updated, v2Updated,
    JSON.stringify({ text: 'Added the ECC vault collector and memory sync route.' }),
  )

  // Empty "New session" should be skipped.
  db.prepare('insert into session_v2 values (?, ?, ?, ?, ?, ?)').run(
    'ses_empty', 'New session', 'C:/tmp', v2Created, v2Created + 1, null,
  )

  // Archived sessions should not be collected.
  db.prepare('insert into session_v2 values (?, ?, ?, ?, ?, ?)').run(
    'ses_archived', 'Old archived work', 'C:/tmp', v2Created, v2Created + 2, v2Created + 3,
  )

  // Legacy v1 session.
  const v1Created = Date.parse('2026-12-20T08:00:00Z')
  db.prepare('insert into session values (?, ?, ?, ?, ?, ?)').run(
    'ses_v1', 'Gold agent Phase 1', 'C:/Users/Admin/gold_trading_agent', v1Created, v1Created, null,
  )
  db.prepare('insert into message values (?, ?, ?, ?, ?)').run(
    'msg_v1_u', 'ses_v1', v1Created, v1Created, JSON.stringify({ role: 'user' }),
  )
  db.prepare('insert into part values (?, ?, ?, ?, ?, ?)').run(
    'part_v1_u', 'msg_v1_u', 'ses_v1', v1Created, v1Created,
    JSON.stringify({ type: 'text', text: 'Backtest the gold trading strategy' }),
  )
  db.prepare('insert into message values (?, ?, ?, ?, ?)').run(
    'msg_v1_a', 'ses_v1', v1Created + 1000, v1Created + 1000, JSON.stringify({ role: 'assistant' }),
  )
  db.prepare('insert into part values (?, ?, ?, ?, ?, ?)').run(
    'part_v1_a', 'msg_v1_a', 'ses_v1', v1Created + 1000, v1Created + 1000,
    JSON.stringify({ type: 'text', text: 'Built the backtest harness.' }),
  )
  db.close()
}

test('collectOpencodeEntries reads both v2 and legacy v1 sessions', async () => {
  const root = makeTempDir('mindpalace-oc-')
  try {
    const dbPath = path.join(root, 'opencode.db')
    createOpencodeFixture(dbPath)
    const result = await collectOpencodeEntries({ dbPath, homeDir: 'C:/Users/Admin' })
    assert.equal(result.error, undefined)
    assert.equal(result.entries.length, 2)
    assert.equal(result.skipped, 1)

    const v2 = result.entries.find(e => e.id === 'opencode-ses_v2')
    assert.ok(v2)
    assert.equal(v2.source, 'OpenCode')
    assert.equal(v2.scope, 'code')
    assert.ok(v2.text.includes('Wire ECC memory into the hub'))
    assert.ok(v2.text.includes('Added the ECC vault collector'))
    assert.ok(v2.text.includes('~/.gemini/antigravity/scratch/mindpalace'))

    const v1 = result.entries.find(e => e.id === 'opencode-ses_v1')
    assert.ok(v1)
    assert.ok(v1.text.includes('Backtest the gold trading strategy'))
    assert.ok(v1.text.includes('Built the backtest harness.'))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('collectOpencodeEntries degrades gracefully when the database is missing', async () => {
  const result = await collectOpencodeEntries({ dbPath: null })
  assert.deepEqual(result, { entries: [], sessions: 0, skipped: 0 })
})

test('buildOpencodeEntry infers scope from the session topic', () => {
  const entry = buildOpencodeEntry({
    session: {
      id: 'ses_x',
      title: 'YouTube reel pacing',
      directory: 'C:/work/video',
      time_updated: Date.parse('2026-12-21T00:00:00Z'),
    },
    asks: ['Fix the reel pacing'],
    answer: '',
    homeDir: 'C:/Users/Admin',
  })
  assert.equal(entry.scope, 'video')
  assert.equal(entry.confidence, 0.8)
})

// ---------------------------------------------------------------- aggregator

test('parseSources keeps known sources and falls back to defaults', () => {
  assert.deepEqual(parseSources('ecc, OPENCODE ,bogus'), ['ecc', 'opencode'])
  assert.deepEqual(parseSources(''), ['ecc', 'antigravity', 'opencode'])
  assert.deepEqual(parseSources('bogus'), ['ecc', 'antigravity', 'opencode'])
})

test('collectAllSources aggregates, deduplicates and reports per-source stats', async () => {
  const root = makeTempDir('mindpalace-all-')
  try {
    const eccDir = path.join(root, 'ecc')
    writeFile(
      eccDir,
      'decisions/ecc.md',
      `---
schema: "ecc.memory.v1"
id: "ecc-1"
title: "Approved shots"
scope: "project"
trust: "verified"
status: "active"
updated_at: "2026-12-21T10:00:00.000Z"
---

Shot whitelist approved.
`,
    )
    const agHome = path.join(root, 'antigravity')
    writeFile(
      agHome,
      'brain/conv-2/.system_generated/logs/transcript.jsonl',
      jsonl([
        {
          source: 'USER_EXPLICIT',
          type: 'USER_INPUT',
          created_at: '2026-12-21T11:00:00Z',
          content: '<USER_REQUEST>Fix the React bug</USER_REQUEST>',
        },
      ]),
    )
    const dbPath = path.join(root, 'opencode.db')
    createOpencodeFixture(dbPath)

    const result = await collectAllSources({
      sources: ['ecc', 'antigravity', 'opencode'],
      eccDirs: [eccDir],
      antigravityHome: agHome,
      opencodeDb: dbPath,
      homeDir: 'C:/Users/Admin',
    })
    assert.equal(result.entries.length, 4)
    assert.equal(result.stats.ecc.entries, 1)
    assert.equal(result.stats.antigravity.entries, 1)
    assert.equal(result.stats.opencode.entries, 2)
    const sources = new Set(result.entries.map(e => e.source))
    assert.deepEqual([...sources].sort(), ['Antigravity', 'ECC', 'OpenCode'])
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------- muse

test('parseMuseFrontmatter separates metadata and body', () => {
  const { meta, body } = parseMuseFrontmatter(
    '---\ntitle: "Muse note"\nscope: video\ntags: ["a", "b"]\n---\n\n# Heading\n\nBody text.',
  )
  assert.equal(meta.title, 'Muse note')
  assert.equal(meta.scope, 'video')
  assert.equal(body.trim(), '# Heading\n\nBody text.')
})

test('toMuseEntry forces muse- ids, Muse source and unreviewed trust', () => {
  const entry = toMuseEntry(
    { id: 'daily/2026-12-22', title: 'Reel idea', body: 'Open with the hook.', trust: 'verified', confidence: 3 },
    { fallbackTimestamp: Date.parse('2026-12-22T00:00:00Z') },
  )
  assert.equal(entry.id, 'muse-daily/2026-12-22')
  assert.equal(entry.source, 'Muse')
  assert.equal(entry.trust, 'unreviewed')
  assert.equal(entry.confidence, 1)
  assert.equal(entry.scope, 'video')
  assert.ok(entry.text.startsWith('Reel idea'))
})

test('collectMuseEntries reads markdown and json from files and folders', () => {
  const root = makeTempDir('mindpalace-muse-')
  try {
    writeFile(root, 'notes/reel.md', '# Reel hook\n\nStart with the before state.\n')
    writeFile(
      root,
      'notes/batch.json',
      JSON.stringify({
        entries: [
          { id: 'muse-one', title: 'One', body: 'First body', updated_at: '2026-12-21T00:00:00Z' },
          { id: 'two', title: 'Two', body: 'Second body' },
        ],
      }),
    )
    writeFile(root, 'notes/broken.json', '{not json')

    const result = collectMuseEntries({ paths: [path.join(root, 'notes')] })
    assert.equal(result.entries.length, 3)
    assert.ok(result.entries.every(e => e.id.startsWith('muse-')))
    assert.ok(result.entries.some(e => e.id === 'muse-one'))
    assert.ok(result.entries.some(e => e.id === 'muse-two'))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('pushMuseEntries batches requests with the bearer token', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    return { ok: true, json: async () => ({ merged: 1 }) }
  }
  const entries = Array.from({ length: 3 }, (_, i) => ({ id: `muse-${i}`, text: `t${i}` }))
  const result = await pushMuseEntries({
    entries,
    hubUrl: 'https://hub.example/',
    token: 'secret-token',
    batchSize: 2,
    fetchImpl,
  })
  assert.equal(result.batches, 2)
  assert.equal(result.merged, 2)
  assert.equal(calls[0].url, 'https://hub.example/api/v1/memory/sync')
  assert.equal(calls[0].init.headers.authorization, 'Bearer secret-token')
  assert.equal(JSON.parse(calls[0].init.body).entries.length, 2)
  assert.equal(JSON.parse(calls[1].init.body).entries.length, 1)
})

test('pushMuseEntries requires a hub URL and token', async () => {
  await assert.rejects(() => pushMuseEntries({ entries: [{ id: 'muse-1', text: 'x' }], hubUrl: '', token: 't' }), /HUB_URL/)
  await assert.rejects(
    () => pushMuseEntries({ entries: [{ id: 'muse-1', text: 'x' }], hubUrl: 'http://x', token: '' }),
    /MUSE_TOKEN/,
  )
})
