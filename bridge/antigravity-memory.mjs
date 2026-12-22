// Reads Antigravity's local conversation history and turns each recent session
// into one MindPalace memory entry (title + what was asked + latest outcome).
//
// Layout discovered on this machine:
//   ~/.gemini/antigravity/annotations/<conversation>.pbtxt   -> title
//   ~/.gemini/antigravity/brain/<conversation>/.system_generated/logs/transcript.jsonl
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
  stripRequestTags,
} from './memory-utils.mjs'

const MAX_TRANSCRIPT_BYTES = 16 * 1024 * 1024

function isDirectory(p) {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}

export function discoverAntigravityHome({ env = process.env, homeDir = os.homedir() } = {}) {
  const explicit = (env.ANTIGRAVITY_HOME || '').trim()
  const root = explicit || path.join(homeDir, '.gemini', 'antigravity')
  return isDirectory(root) ? path.resolve(root) : null
}

/** Pull the human title out of an Antigravity annotation protobuf text file. */
export function parseAnnotationTitle(raw) {
  const match = String(raw || '').match(/\btitle\s*:\s*"((?:[^"\\]|\\.)*)"/)
  if (!match) return ''
  return match[1]
    .replace(/\\"/g, '"')
    .replace(/\\n/g, ' ')
    .replace(/\\\\/g, '\\')
    .trim()
}

/**
 * Extract the durable parts of a transcript: user requests, the latest
 * compaction checkpoint, and the latest planner response.
 */
export function summarizeTranscript(raw, fallbackTimestamp) {
  const requests = []
  const seenRequests = new Set()
  let checkpoint = ''
  let outcome = ''
  let updatedAt = isoFromDate(fallbackTimestamp)

  for (const line of String(raw || '').split(/\r?\n/)) {
    if (!line.trim()) continue
    let row
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    if (row.created_at) updatedAt = isoFromDate(row.created_at, updatedAt)
    const content = typeof row.content === 'string' ? row.content : ''
    if (!content.trim()) continue

    if (row.type === 'USER_INPUT' || row.source === 'USER_EXPLICIT') {
      const request = stripRequestTags(content)
      if (request && !seenRequests.has(request)) {
        seenRequests.add(request)
        requests.push(request)
      }
      continue
    }
    if (row.type === 'CHECKPOINT') {
      checkpoint = stripRequestTags(content)
      continue
    }
    if (row.type === 'PLANNER_RESPONSE') {
      outcome = stripRequestTags(content)
    }
  }

  return { requests, checkpoint, outcome, updatedAt }
}

export function buildAntigravityEntry({ id, title, summary }) {
  const label = title || summary.requests[0]?.slice(0, 80) || `Conversation ${String(id).slice(0, 8)}`
  const lines = [`Antigravity conversation "${label}" (last active ${summary.updatedAt.slice(0, 10)}).`]
  if (summary.requests.length) {
    lines.push('User requests:')
    for (const request of summary.requests.slice(-5)) lines.push(`- ${clip(request, 650)}`)
  }
  if (summary.checkpoint) lines.push(`Checkpoint: ${clip(summary.checkpoint, 900)}`)
  if (summary.outcome) lines.push(`Latest response: ${clip(summary.outcome, 900)}`)

  const scope = inferScopeFromText(
    `${label} ${summary.requests.join(' ')} ${summary.checkpoint} ${summary.outcome}`,
    'global',
  )
  return {
    id: `antigravity-${id}`,
    source: 'Antigravity',
    scope,
    text: redactSecrets(clip(lines.join('\n'), TEXT_LIMIT)),
    confidence: 0.82,
    status: 'active',
    trust: 'unreviewed',
    supersededBy: null,
    updatedAt: summary.updatedAt,
    deletedAt: null,
  }
}

/**
 * Collect recent Antigravity sessions. Malformed transcripts are skipped.
 * Returns { entries, sessions, skipped }.
 */
export function collectAntigravityEntries({
  homeDir = discoverAntigravityHome(),
  maxSessions = 30,
} = {}) {
  if (!homeDir || !isDirectory(homeDir)) return { entries: [], sessions: 0, skipped: 0 }

  const brainDir = path.join(homeDir, 'brain')
  const annotationDir = path.join(homeDir, 'annotations')
  let conversationDirs = []
  try {
    conversationDirs = fs
      .readdirSync(brainDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => {
        const dir = path.join(brainDir, entry.name)
        const transcript = path.join(dir, '.system_generated', 'logs', 'transcript.jsonl')
        let mtime = 0
        try {
          mtime = fs.statSync(transcript).mtimeMs
        } catch {}
        return { id: entry.name, transcript, mtime }
      })
      .filter(item => item.mtime > 0)
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, Math.max(1, maxSessions) * 2)
  } catch {
    return { entries: [], sessions: 0, skipped: 0 }
  }

  const entries = []
  let skipped = 0
  for (const item of conversationDirs) {
    try {
      const stat = fs.statSync(item.transcript)
      if (stat.size > MAX_TRANSCRIPT_BYTES) {
        skipped++
        continue
      }
      const raw = fs.readFileSync(item.transcript, 'utf8')
      const summary = summarizeTranscript(raw, stat.mtime.toISOString())
      if (!summary.requests.length && !summary.checkpoint && !summary.outcome) {
        skipped++
        continue
      }
      let title = ''
      try {
        title = parseAnnotationTitle(fs.readFileSync(path.join(annotationDir, `${item.id}.pbtxt`), 'utf8'))
      } catch {}
      entries.push(buildAntigravityEntry({ id: item.id, title, summary }))
    } catch {
      skipped++
    }
  }

  entries.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  return { entries: entries.slice(0, maxSessions), sessions: entries.length, skipped }
}

function main() {
  const home = discoverAntigravityHome()
  const { entries, sessions, skipped } = collectAntigravityEntries({ homeDir: home })
  console.log(`Antigravity home: ${home || '(not found)'}`)
  console.log(`Sessions: ${sessions}, skipped: ${skipped}`)
  for (const entry of entries.slice(0, 8)) {
    console.log(`- ${entry.updatedAt.slice(0, 10)} [${entry.scope}] ${entry.text.split('\n')[0]}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
