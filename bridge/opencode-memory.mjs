// Reads OpenCode's local SQLite history and turns each recent session into one
// MindPalace memory entry. Supports both schema generations:
//   v2: session_v2 + session_message + session_part
//   v1: session + message + part
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  TEXT_LIMIT,
  clip,
  inferScopeFromText,
  isoFromMs,
  redactSecrets,
} from './memory-utils.mjs'

function parseJson(raw) {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function compactDirectory(directory, homeDir = os.homedir()) {
  if (!directory) return 'unknown project'
  const normalized = String(directory).replace(/\\/g, '/')
  const home = String(homeDir).replace(/\\/g, '/')
  return normalized.toLowerCase().startsWith(home.toLowerCase())
    ? `~${normalized.slice(home.length)}`
    : normalized
}

export function discoverOpencodeDb({ env = process.env, homeDir = os.homedir() } = {}) {
  const explicit = (env.OPENCODE_DB || '').trim()
  if (explicit) return fs.existsSync(explicit) ? path.resolve(explicit) : null
  const dataHome = (env.XDG_DATA_HOME || '').trim() || path.join(homeDir, '.local', 'share')
  const candidate = path.join(dataHome, 'opencode', 'opencode.db')
  return fs.existsSync(candidate) ? path.resolve(candidate) : null
}

function readV2Sessions(db, limit) {
  try {
    return db
      .prepare(
        `select id, title, directory, time_created, time_updated, time_archived
         from session_v2
         where time_archived is null
         order by time_updated desc
         limit ?`,
      )
      .all(limit)
  } catch {
    return []
  }
}

function readV1Sessions(db, limit) {
  try {
    return db
      .prepare(
        `select id, title, directory, time_created, time_updated, time_archived
         from session
         where time_archived is null
         order by time_updated desc
         limit ?`,
      )
      .all(limit)
  } catch {
    return []
  }
}

function v2UserTexts(db, sessionId) {
  try {
    const rows = db
      .prepare(
        `select data from session_message
         where session_id = ? and type = 'user'
         order by seq asc`,
      )
      .all(sessionId)
    return rows
      .map(row => parseJson(row.data)?.text)
      .filter(text => typeof text === 'string' && text.trim())
      .map(text => text.trim())
  } catch {
    return []
  }
}

function v2LastAnswer(db, sessionId) {
  try {
    const row = db
      .prepare(
        `select sp.data as data
         from session_part sp
         join session_message sm on sm.id = sp.message_id
         where sm.session_id = ? and sm.type = 'assistant' and sp.type = 'text'
         order by sp.time_created desc
         limit 1`,
      )
      .get(sessionId)
    const text = parseJson(row?.data)?.text
    return typeof text === 'string' ? text.trim() : ''
  } catch {
    return ''
  }
}

function v1UserTexts(db, sessionId) {
  try {
    const messages = db
      .prepare(
        `select id, data from message
         where session_id = ?
         order by time_created asc
         limit 200`,
      )
      .all(sessionId)
    const texts = []
    for (const message of messages) {
      if (parseJson(message.data)?.role !== 'user') continue
      const parts = db
        .prepare('select data from part where message_id = ? order by time_created asc')
        .all(message.id)
      for (const part of parts) {
        const data = parseJson(part.data)
        if (data?.type === 'text' && typeof data.text === 'string' && data.text.trim()) {
          texts.push(data.text.trim())
        }
      }
    }
    return texts
  } catch {
    return []
  }
}

function v1LastAnswer(db, sessionId) {
  try {
    const rows = db
      .prepare(
        `select p.data as data
         from part p
         join message m on m.id = p.message_id
         where m.session_id = ?
         order by p.time_created desc
         limit 20`,
      )
      .all(sessionId)
    for (const row of rows) {
      const data = parseJson(row.data)
      if (data?.type === 'text' && typeof data.text === 'string' && data.text.trim()) {
        return data.text.trim()
      }
    }
    return ''
  } catch {
    return ''
  }
}

export function buildOpencodeEntry({ session, asks, answer, homeDir }) {
  const title = (session.title || '').trim() || asks[0]?.slice(0, 80) || `Session ${String(session.id).slice(0, 8)}`
  const directory = compactDirectory(session.directory, homeDir)
  const updatedAt = isoFromMs(session.time_updated || session.time_created)
  const lines = [`opencode session "${title}" in ${directory} (updated ${updatedAt.slice(0, 10)}).`]
  if (asks.length) {
    lines.push(`First ask: ${clip(asks[0], 900)}`)
    const latest = asks[asks.length - 1]
    if (latest !== asks[0]) lines.push(`Latest ask: ${clip(latest, 900)}`)
  }
  if (answer) lines.push(`Latest answer: ${clip(answer, 900)}`)

  const scope = inferScopeFromText(`${title} ${directory} ${asks.join(' ')} ${answer}`, 'code')
  return {
    id: `opencode-${session.id}`,
    source: 'OpenCode',
    scope,
    text: redactSecrets(clip(lines.join('\n'), TEXT_LIMIT)),
    confidence: 0.8,
    status: 'active',
    trust: 'unreviewed',
    supersededBy: null,
    updatedAt,
    deletedAt: null,
  }
}

/**
 * Collect recent OpenCode sessions. Returns { entries, sessions, skipped }.
 * If node:sqlite is unavailable or the database is missing, returns empty data.
 */
export async function collectOpencodeEntries({
  dbPath = discoverOpencodeDb(),
  maxSessions = 40,
  homeDir = os.homedir(),
} = {}) {
  if (!dbPath || !fs.existsSync(dbPath)) return { entries: [], sessions: 0, skipped: 0 }

  let DatabaseSync
  try {
    ;({ DatabaseSync } = await import('node:sqlite'))
  } catch {
    return { entries: [], sessions: 0, skipped: 0, error: 'node:sqlite unavailable' }
  }

  let db
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
  } catch (err) {
    return { entries: [], sessions: 0, skipped: 0, error: err.message }
  }

  try {
    const v2 = readV2Sessions(db, maxSessions * 2).map(row => ({ ...row, generation: 2 }))
    const v1 = readV1Sessions(db, maxSessions * 2).map(row => ({ ...row, generation: 1 }))
    const byId = new Map()
    for (const row of [...v1, ...v2]) byId.set(row.id, row)
    const sessions = [...byId.values()]
      .sort((a, b) => Number(b.time_updated || 0) - Number(a.time_updated || 0))
      .slice(0, maxSessions * 2)

    const entries = []
    let skipped = 0
    for (const session of sessions) {
      const asks = session.generation === 2 ? v2UserTexts(db, session.id) : v1UserTexts(db, session.id)
      const answer = session.generation === 2 ? v2LastAnswer(db, session.id) : v1LastAnswer(db, session.id)
      const title = (session.title || '').trim()
      if (!asks.length && (!title || /^new session\b/i.test(title))) {
        skipped++
        continue
      }
      entries.push(buildOpencodeEntry({ session, asks, answer, homeDir }))
      if (entries.length >= maxSessions) break
    }

    return { entries, sessions: entries.length, skipped }
  } finally {
    db.close()
  }
}

async function main() {
  const dbPath = discoverOpencodeDb()
  const { entries, sessions, skipped, error } = await collectOpencodeEntries({ dbPath })
  console.log(`OpenCode DB: ${dbPath || '(not found)'}`)
  if (error) console.log(`Note: ${error}`)
  console.log(`Sessions: ${sessions}, skipped: ${skipped}`)
  for (const entry of entries.slice(0, 8)) {
    console.log(`- ${entry.updatedAt.slice(0, 10)} [${entry.scope}] ${entry.text.split('\n')[0]}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
