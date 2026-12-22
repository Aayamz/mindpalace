import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  collectEccEntries,
  discoverEccVaults,
  parseEccDocument,
  toMemoryEntry,
} from './ecc-vault.mjs'

const NEW_ECC_DOC = `---
schema: "ecc.memory.v1"
id: "mem_20261221_1c20f881bd6e40cf800d"
title: "Approved 38 video-shotcraft Shots & 7-Reel Pacing DNA"
kind: "decision"
scope: "project"
trust: "verified"
status: "active"
source_harness: "antigravity"
target_harnesses: ["all"]
tags: ["aayam", "video-shotcraft", "whitelist", "pacing"]
links: []
created_at: "2026-12-21T20:02:47.679Z"
updated_at: "2026-12-22T04:10:00.000Z"
---

Approved shot whitelist and 7-reel pacing notes.
`

const SELLING_DOC = `---
schema: "ecc.memory.v1"
id: "mem_20261222_sell"
title: "Sellbird exact-word lock"
kind: "preference"
scope: "project"
trust: "unreviewed"
status: "active"
source_harness: "opencode"
tags: ["selling", "outreach"]
created_at: "2026-12-22T01:00:00.000Z"
updated_at: "2026-12-22T01:00:00.000Z"
---

Nothing sends without approval.
`

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mindpalace-ecc-'))
}

function writeDoc(root, relativePath, content) {
  const full = path.join(root, relativePath)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, content)
  return full
}

test('parseEccDocument reads the new ECC v1 frontmatter', () => {
  const doc = parseEccDocument(NEW_ECC_DOC)
  assert.ok(doc)
  assert.equal(doc.id, 'mem_20261221_1c20f881bd6e40cf800d')
  assert.equal(doc.title, 'Approved 38 video-shotcraft Shots & 7-Reel Pacing DNA')
  assert.equal(doc.kind, 'decision')
  assert.equal(doc.scope, 'project')
  assert.equal(doc.trust, 'verified')
  assert.equal(doc.status, 'active')
  assert.equal(doc.sourceHarness, 'antigravity')
  assert.deepEqual(doc.tags, ['aayam', 'video-shotcraft', 'whitelist', 'pacing'])
  assert.equal(doc.updatedAt, '2026-12-22T04:10:00.000Z')
  assert.match(doc.body, /Approved shot whitelist/)
})

test('parseEccDocument rejects missing frontmatter, id, or body', () => {
  assert.equal(parseEccDocument('just markdown'), null)
  assert.equal(parseEccDocument('---\ntitle: "No id"\n---\nbody'), null)
  assert.equal(parseEccDocument('---\nid: "mem_1"\ntitle: "No body"\n---\n'), null)
})

test('parseEccDocument tolerates CRLF, quoted colons, and blank lines', () => {
  const raw = '---\r\nid: "mem_crlf"\r\ntitle: "Note: with a colon"\r\ncreated_at: "2026-12-22T00:00:00.000Z"\r\n---\r\n\r\nBody line\r\n'
  const doc = parseEccDocument(raw)
  assert.ok(doc)
  assert.equal(doc.title, 'Note: with a colon')
  assert.equal(doc.body, 'Body line')
  assert.equal(doc.updatedAt, '2026-12-22T00:00:00.000Z')
})

test('toMemoryEntry maps an ECC decision into an LWW memory entry', () => {
  const entry = toMemoryEntry(parseEccDocument(NEW_ECC_DOC))
  assert.equal(entry.id, 'ecc-mem_20261221_1c20f881bd6e40cf800d')
  assert.equal(entry.source, 'ECC')
  assert.equal(entry.scope, 'video')
  assert.equal(entry.status, 'active')
  assert.equal(entry.trust, 'verified')
  assert.equal(entry.confidence, 0.9)
  assert.equal(entry.updatedAt, '2026-12-22T04:10:00.000Z')
  assert.equal(entry.deletedAt, null)
  assert.match(entry.text, /^Approved 38 video-shotcraft/)
})

test('toMemoryEntry infers selling scope from tags and falls back to file time', () => {
  const doc = parseEccDocument(SELLING_DOC, '2026-12-22T02:00:00.000Z')
  assert.ok(doc)
  const entry = toMemoryEntry(doc, '2026-12-22T03:00:00.000Z')
  assert.equal(entry.scope, 'selling')
  assert.equal(entry.trust, 'unreviewed')
  assert.equal(entry.updatedAt, '2026-12-22T01:00:00.000Z')
})

test('toMemoryEntry handles archived status and missing timestamps', () => {
  const doc = parseEccDocument('---\nid: "mem_old"\ntitle: "Old"\nstatus: "archived"\n---\nBody', '2026-12-01T00:00:00.000Z')
  const entry = toMemoryEntry(doc, '2026-12-02T00:00:00.000Z')
  assert.equal(entry.status, 'archived')
  assert.equal(entry.scope, 'project')
  assert.equal(entry.updatedAt, '2026-12-01T00:00:00.000Z')
})

test('discoverEccVaults finds the new plugin install, legacy home, and ECC_MEMORY_DIR', () => {
  const homeDir = makeTempDir()
  const newPlugin = path.join(homeDir, '.gemini', 'config', 'plugins', 'ecc', '.ecc', 'memory', 'project')
  const legacyHome = path.join(homeDir, '.ecc', 'memory', 'project')
  fs.mkdirSync(newPlugin, { recursive: true })
  fs.mkdirSync(legacyHome, { recursive: true })
  const custom = path.join(homeDir, 'custom-vault')
  fs.mkdirSync(custom, { recursive: true })

  const discovered = discoverEccVaults({
    env: { ECC_MEMORY_DIR: custom },
    homeDir,
    cwd: path.join(homeDir, 'elsewhere'),
  })

  assert.deepEqual(discovered, [custom, newPlugin, legacyHome])
})

test('discoverEccVaults ignores missing directories and dedupes', () => {
  const homeDir = makeTempDir()
  const project = path.join(homeDir, 'repo', '.ecc', 'memory', 'project')
  fs.mkdirSync(project, { recursive: true })
  const discovered = discoverEccVaults({
    env: { ECC_MEMORY_DIR: `${project}${path.delimiter}${project}` },
    homeDir,
    cwd: path.join(homeDir, 'repo'),
  })
  assert.deepEqual(discovered, [project])
})

test('collectEccEntries walks nested files, skips junk, and keeps newest duplicate', () => {
  const rootA = makeTempDir()
  const rootB = makeTempDir()
  writeDoc(rootA, 'decisions/a.md', NEW_ECC_DOC)
  writeDoc(rootA, 'preferences/b.md', SELLING_DOC)
  writeDoc(rootA, 'decisions/junk.md', 'not an ecc memory')
  writeDoc(rootA, 'notes/readme.txt', 'ignored')
  writeDoc(
    rootB,
    'decisions/duplicate-older.md',
    NEW_ECC_DOC.replace('2026-12-22T04:10:00.000Z', '2026-12-20T04:10:00.000Z').replace('Approved shot whitelist', 'Stale body'),
  )

  const result = collectEccEntries({ dirs: [rootA, rootB, path.join(rootA, 'does-not-exist')] })
  assert.equal(result.entries.length, 2)
  assert.equal(result.files, 4)
  assert.equal(result.skipped, 1)
  const video = result.entries.find(e => e.id === 'ecc-mem_20261221_1c20f881bd6e40cf800d')
  assert.ok(video)
  assert.match(video.text, /Approved shot whitelist/)
  assert.equal(video.updatedAt, '2026-12-22T04:10:00.000Z')
  const selling = result.entries.find(e => e.id === 'ecc-mem_20261222_sell')
  assert.ok(selling)
  assert.equal(selling.scope, 'selling')
})

test('collectEccEntries returns an empty result when no dirs exist', () => {
  const result = collectEccEntries({ dirs: [path.join(os.tmpdir(), 'definitely-missing-mindpalace-vault')] })
  assert.deepEqual(result, { entries: [], files: 0, skipped: 0 })
})
