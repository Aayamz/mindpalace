// Reads ECC's unified memory vault (`ecc.memory.v1` Markdown files) and maps
// each entry into MindPalace's LWW memory schema.
//
// The new ECC install keeps its vault inside the plugin directory:
//   ~/.gemini/config/plugins/ecc/.ecc/memory/project
// Legacy / project-local layouts are still discovered as fallbacks.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const MAX_WALK_FILES = 5000
const MAX_ENTRIES = 2000
const MAX_DEPTH = 8
const TEXT_LIMIT = 3800
const DAY_MS = 24 * 60 * 60 * 1000

const MINDPALACE_SCOPES = new Set(['global', 'project', 'selling', 'video', 'code'])
const VALID_STATUS = new Set(['active', 'superseded', 'archived'])
const VALID_TRUST = new Set(['unreviewed', 'verified'])

function unquote(value) {
  const trimmed = value.trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'")
    }
  }
  return trimmed
}

function parseFrontmatterValue(raw) {
  const trimmed = raw.trim()
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed.replace(/'/g, '"'))
      if (Array.isArray(parsed)) return parsed.map(v => unquote(String(v)))
    } catch {
      return trimmed
        .slice(1, -1)
        .split(',')
        .map(v => unquote(v))
        .filter(Boolean)
    }
  }
  if (trimmed === 'true') return true
  if (trimmed === 'false') return false
  return unquote(trimmed)
}

function parseFrontmatter(raw) {
  const meta = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf(':')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    const value = trimmed.slice(idx + 1)
    meta[key] = parseFrontmatterValue(value)
  }
  return meta
}

function normalizeIso(raw, fallback) {
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw)
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString()
  }
  if (fallback) {
    const parsed = Date.parse(fallback)
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString()
  }
  return new Date().toISOString()
}

function asString(value, max = 200) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function asTags(value) {
  if (Array.isArray(value)) return value.map(v => asString(String(v), 64)).filter(Boolean).slice(0, 32)
  if (typeof value === 'string' && value.trim()) {
    return value
      .split(',')
      .map(v => v.trim())
      .filter(Boolean)
      .slice(0, 32)
  }
  return []
}

/** Parse one ECC memory Markdown file. Returns null when not a valid memory. */
export function parseEccDocument(raw, fallbackTimestamp) {
  if (typeof raw !== 'string') return null
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const match = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/)
  if (!match) return null
  const meta = parseFrontmatter(match[1])
  const id = asString(meta.id, 160)
  const body = match[2].replace(/^\n+/, '').trim()
  if (!id || !body) return null

  const tags = asTags(meta.tags)
  const kind = asString(meta.kind, 32) || 'note'
  const scope = asString(meta.scope, 32) || 'project'
  const trust = VALID_TRUST.has(asString(meta.trust, 24)) ? asString(meta.trust, 24) : 'unreviewed'
  const status = VALID_STATUS.has(asString(meta.status, 24)) ? asString(meta.status, 24) : 'active'
  const updatedAt = normalizeIso(meta.updated_at || meta.created_at, fallbackTimestamp)
  const createdAt = normalizeIso(meta.created_at || meta.updated_at, updatedAt)

  return {
    id,
    title: asString(meta.title, 200),
    kind,
    scope,
    trust,
    status,
    sourceHarness: asString(meta.source_harness, 64) || 'unknown',
    tags,
    createdAt,
    updatedAt,
    body,
  }
}

/** ECC scopes are project/team; MindPalace has richer scopes. Infer from tags/text. */
export function inferScope(doc) {
  if (doc.scope === 'selling' || doc.scope === 'video' || doc.scope === 'code' || doc.scope === 'global') {
    return doc.scope
  }
  const tagBlob = doc.tags.join(' ').toLowerCase()
  const fullBlob = `${tagBlob} ${doc.title} ${doc.body}`.toLowerCase()

  if (/(^|[\s_-])(selling|sellbird|outreach|prospect|sales|crm)([\s_-]|$)/.test(fullBlob)) {
    return 'selling'
  }
  if (/(^|[\s_-])(video|motion|reel|reels|episode|episodes|shot|shots|shotcraft|film|pacing)([\s_-]|$)/.test(fullBlob)) {
    return 'video'
  }
  if (/(^|[\s_-])(code|coding|engineering|typescript|javascript|react|refactor|bug|testing)([\s_-]|$)/.test(fullBlob)) {
    return 'code'
  }
  return MINDPALACE_SCOPES.has(doc.scope) ? doc.scope : 'global'
}

/** Map a parsed ECC document to a MindPalace MemoryEntry. */
export function toMemoryEntry(doc, fallbackTimestamp) {
  const entry = {
    id: `ecc-${doc.id}`,
    source: 'ECC',
    scope: inferScope(doc),
    text: `${doc.title ? `${doc.title}: ` : ''}${doc.body}`.slice(0, TEXT_LIMIT),
    confidence: doc.trust === 'verified' ? 0.9 : 0.85,
    status: doc.status,
    trust: doc.trust,
    supersededBy: null,
    updatedAt: normalizeIso(doc.updatedAt, fallbackTimestamp || doc.createdAt),
    deletedAt: null,
  }
  return entry
}

function pathKey(p) {
  const resolved = path.resolve(p)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function isDirectory(p) {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}

/**
 * Resolve ECC memory directories that exist on this machine.
 * Order: explicit env override, new plugin install, legacy home vault, project-local vault.
 */
export function discoverEccVaults({ env = process.env, homeDir = os.homedir(), cwd = process.cwd() } = {}) {
  const candidates = []
  const explicit = (env.ECC_MEMORY_DIR || '').trim()
  if (explicit) {
    for (const part of explicit.split(path.delimiter)) {
      if (part.trim()) candidates.push(part.trim())
    }
  }

  const pluginDir = (env.ECC_PLUGIN_DIR || '').trim() || path.join(homeDir, '.gemini', 'config', 'plugins', 'ecc')
  for (const scope of ['project', 'team']) {
    candidates.push(path.join(pluginDir, '.ecc', 'memory', scope))
  }

  const homeVault = (env.ECC_MEMORY_HOME || '').trim() || path.join(homeDir, '.ecc', 'memory')
  for (const scope of ['project', 'team']) {
    candidates.push(path.join(homeVault, scope))
  }

  for (const scope of ['project', 'team']) {
    candidates.push(path.join(cwd, '.ecc', 'memory', scope))
  }

  const seen = new Set()
  const found = []
  for (const candidate of candidates) {
    const key = pathKey(candidate)
    if (seen.has(key)) continue
    seen.add(key)
    if (isDirectory(candidate)) found.push(path.resolve(candidate))
  }
  return found
}

function walkMarkdown(root, visit) {
  let visited = 0
  const stack = [{ dir: root, depth: 0 }]
  while (stack.length) {
    const { dir, depth } = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH) stack.push({ dir: full, depth: depth + 1 })
        continue
      }
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue
      visited++
      if (visited > MAX_WALK_FILES) return
      visit(full)
    }
  }
}

/**
 * Collect memory entries from ECC vault directories.
 * Malformed files are skipped; duplicate ids keep the newest `updatedAt`.
 */
export function collectEccEntries({ dirs, env, homeDir, cwd, maxEntries = MAX_ENTRIES } = {}) {
  const roots = Array.isArray(dirs) && dirs.length ? dirs : discoverEccVaults({ env, homeDir, cwd })
  const byId = new Map()
  let files = 0
  let skipped = 0

  for (const root of roots) {
    if (!isDirectory(root)) continue
    walkMarkdown(root, full => {
      files++
      try {
        const stat = fs.statSync(full)
        const raw = fs.readFileSync(full, 'utf8')
        const doc = parseEccDocument(raw, stat.mtime.toISOString())
        if (!doc) {
          skipped++
          return
        }
        const entry = toMemoryEntry(doc, stat.mtime.toISOString())
        const existing = byId.get(entry.id)
        if (!existing || Date.parse(entry.updatedAt) >= Date.parse(existing.updatedAt)) {
          byId.set(entry.id, entry)
        }
      } catch {
        skipped++
      }
    })
  }

  const entries = [...byId.values()]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, maxEntries)
  return { entries, files, skipped }
}

function isProbablyStale(updatedAt, now = Date.now()) {
  const ts = Date.parse(updatedAt)
  return Number.isNaN(ts) ? false : now - ts > 30 * DAY_MS
}

function main() {
  const dirs = discoverEccVaults()
  const { entries, files, skipped } = collectEccEntries({ dirs })
  console.log('ECC vaults:')
  if (!dirs.length) console.log('  (none found — set ECC_MEMORY_DIR to override)')
  for (const dir of dirs) console.log(`  - ${dir}`)
  console.log(`Scanned ${files} markdown file(s), ${entries.length} memory entr${entries.length === 1 ? 'y' : 'ies'}, ${skipped} skipped.`)
  const stale = entries.filter(e => isProbablyStale(e.updatedAt))
  if (stale.length) console.log(`Note: ${stale.length} entr${stale.length === 1 ? 'y is' : 'ies are'} older than 30 days.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
