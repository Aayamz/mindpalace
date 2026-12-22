// Normalizes Muse memory (Markdown files or JSON) and pushes it to a hub.
// Muse runs on its own computer; it only needs HUB_URL + MUSE_TOKEN.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  TEXT_LIMIT,
  clip,
  inferScopeFromText,
  isoFromDate,
  redactSecrets,
  shortHash,
  slugify,
} from './memory-utils.mjs'

const VALID_SCOPES = new Set(['global', 'project', 'selling', 'video', 'code'])
const VALID_STATUS = new Set(['active', 'superseded', 'archived'])
const MAX_FILES = 500

function unquote(value) {
  const trimmed = String(value || '').trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) return trimmed.slice(1, -1)
  }
  return trimmed
}

export function parseMuseFrontmatter(raw) {
  const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const match = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/)
  if (!match) return { meta: {}, body: text }
  const meta = {}
  for (const line of match[1].split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf(':')
    if (idx <= 0) continue
    meta[trimmed.slice(0, idx).trim()] = unquote(trimmed.slice(idx + 1))
  }
  return { meta, body: match[2] }
}

function titleFromBody(body, fallback) {
  const heading = body.match(/^#\s+(.+)$/m)
  if (heading) return heading[1].trim()
  const firstLine = body.split('\n').find(line => line.trim())
  return firstLine ? firstLine.trim().slice(0, 120) : fallback
}

export function toMuseEntry(raw, { filename = '', fallbackTimestamp = Date.now() } = {}) {
  const title = String(raw?.title || '').trim()
  const body = String(raw?.body ?? raw?.text ?? '').trim()
  if (!title && !body) return null

  const baseId = String(raw?.id || '').trim()
  const generated = `muse-${slugify(title || path.basename(filename, path.extname(filename)))}-${shortHash(`${title}|${body}`, 8)}`
  const id = (baseId ? (baseId.startsWith('muse-') ? baseId : `muse-${baseId}`) : generated).slice(0, 160)
  const scope = VALID_SCOPES.has(String(raw?.scope)) ? String(raw.scope) : inferScopeFromText(`${title} ${body}`, 'global')
  const status = VALID_STATUS.has(String(raw?.status)) ? String(raw.status) : 'active'
  const updatedAt = isoFromDate(raw?.updatedAt || raw?.updated_at || raw?.createdAt || raw?.created_at, fallbackTimestamp)
  const text = title ? `${title}\n\n${body}` : body

  return {
    id,
    source: 'Muse',
    scope,
    text: redactSecrets(clip(text, TEXT_LIMIT)),
    confidence: Math.max(0, Math.min(1, Number(raw?.confidence ?? 0.85))),
    status,
    trust: 'unreviewed',
    supersededBy: null,
    updatedAt,
    deletedAt: null,
  }
}

function entryFromMarkdown(raw, filename, stat) {
  const { meta, body } = parseMuseFrontmatter(raw)
  return toMuseEntry(
    {
      ...meta,
      title: meta.title || titleFromBody(body, path.basename(filename, path.extname(filename))),
      body,
    },
    { filename, fallbackTimestamp: stat.mtimeMs },
  )
}

function entriesFromJson(raw, filename, stat) {
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.entries) ? parsed.entries : [parsed]
  return list
    .map((item, index) =>
      toMuseEntry(item, {
        filename: `${filename}#${index}`,
        fallbackTimestamp: stat.mtimeMs,
      }),
    )
    .filter(Boolean)
}

function walkFiles(root, visit) {
  const stack = [{ dir: root, depth: 0 }]
  let seen = 0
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
        if (depth < 6) stack.push({ dir: full, depth: depth + 1 })
        continue
      }
      if (!entry.isFile()) continue
      if (!/\.(md|markdown|txt|json)$/i.test(entry.name)) continue
      seen++
      if (seen > MAX_FILES) return
      visit(full)
    }
  }
}

/** Read one file or directory of Muse memory into normalized entries. */
export function collectMuseEntries({ paths = [], now = Date.now() } = {}) {
  const files = []
  for (const input of paths) {
    const resolved = path.resolve(input)
    let stat
    try {
      stat = fs.statSync(resolved)
    } catch {
      continue
    }
    if (stat.isDirectory()) walkFiles(resolved, file => files.push(file))
    else if (stat.isFile()) files.push(resolved)
  }

  const byId = new Map()
  let skipped = 0
  for (const file of files) {
    try {
      const stat = fs.statSync(file)
      const raw = fs.readFileSync(file, 'utf8')
      const entries = /\.json$/i.test(file)
        ? entriesFromJson(raw, file, stat)
        : [entryFromMarkdown(raw, file, stat)].filter(Boolean)
      if (!entries.length) skipped++
      for (const entry of entries) {
        const existing = byId.get(entry.id)
        if (!existing || Date.parse(entry.updatedAt) >= Date.parse(existing.updatedAt)) {
          byId.set(entry.id, entry)
        }
      }
    } catch {
      skipped++
    }
  }

  const entries = [...byId.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  return { entries, files: files.length, skipped, now }
}

/** POST normalized entries to a hub using the Muse token. */
export async function pushMuseEntries({
  entries,
  hubUrl,
  token,
  batchSize = 100,
  fetchImpl = globalThis.fetch,
} = {}) {
  const base = String(hubUrl || '').replace(/\/$/, '')
  if (!base) throw new Error('HUB_URL is required')
  if (!token) throw new Error('MUSE_TOKEN is required')
  if (!entries?.length) return { merged: 0, batches: 0 }

  let merged = 0
  let batches = 0
  for (let i = 0; i < entries.length; i += batchSize) {
    const batch = entries.slice(i, i + batchSize)
    const res = await fetchImpl(`${base}/api/v1/memory/sync`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ entries: batch }),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      throw new Error(`memory sync HTTP ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`)
    }
    const data = await res.json().catch(() => ({}))
    merged += Number(data.merged || batch.length)
    batches++
  }
  return { merged, batches }
}

async function main() {
  const inputs = process.argv.slice(2).filter(arg => !arg.startsWith('-'))
  if (!inputs.length) {
    console.error('Usage: MUSE_TOKEN=... HUB_URL=https://... node scripts/muse-push.mjs <file-or-dir> [more paths]')
    process.exit(1)
  }
  const hubUrl = process.env.HUB_URL || 'http://127.0.0.1:8790'
  const token = process.env.MUSE_TOKEN || ''
  const { entries, files, skipped } = collectMuseEntries({ paths: inputs })
  console.log(`Muse memory: ${entries.length} entries from ${files} file(s), ${skipped} skipped`)
  const result = await pushMuseEntries({ entries, hubUrl, token })
  console.log(`Pushed ${result.merged} entries in ${result.batches} batch(es) to ${hubUrl}`)
  console.log(`Home: ${os.homedir()}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(err => {
    console.error(`muse-push failed: ${err.message}`)
    process.exit(1)
  })
}
