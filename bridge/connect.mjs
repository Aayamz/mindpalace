// MindPalace Connect Kit — one script for every agent computer (Muse, Instinct, Antigravity, OpenCode).
// Zero dependencies. Reads HUB_URL, HUB_TOKEN, and HUB_ALLOWED_ORIGINS from the environment or .env.
//
//   node bridge/connect.mjs sync
//   node bridge/connect.mjs remember "Something worth remembering"
//   node bridge/connect.mjs note "Title" "Body text"
//   node bridge/connect.mjs task "Title" "Body text"
//   node bridge/connect.mjs draft "Title" "Body text"
//   node bridge/connect.mjs watch [--once]
//   node bridge/connect.mjs status
import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadEnvFile } from './env.mjs'
import { normalizeHubUrl, syncAgentUpdates, writeFileAtomically } from './agent-updates.mjs'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..')
const DEFAULT_INTERVAL_MS = 20_000
const MIN_INTERVAL_MS = 5_000
const REQUEST_TIMEOUT_MS = 15_000
const HEARTBEAT_FRESH_MS = 90_000
const WORK_KINDS = new Set(['note', 'task', 'draft'])
const MEMORY_SCOPES = new Set(['global', 'project', 'selling', 'video', 'code'])
const HEARTBEAT_AGENTS = ['jarvis', 'instinct', 'antigravity', 'opencode']

const USAGE = `MindPalace Connect Kit

Usage:
  node bridge/connect.mjs sync                      Pull memory + new updates, send heartbeat
  node bridge/connect.mjs remember "text"           Save a memory entry to the shared mind
  node bridge/connect.mjs note "Title" "Body"       Send a note to the dashboard inbox
  node bridge/connect.mjs task "Title" "Body"       Send a task to the dashboard inbox
  node bridge/connect.mjs draft "Title" "Body"      Send a draft for exact-word approval
  node bridge/connect.mjs watch [--once]            Sync + heartbeat on a loop (default 20s)
  node bridge/connect.mjs status                    Show hub, identity, and online agents

Environment (or .env in this folder / ~/.mindpalace/.env):
  HUB_URL               https://aayam-mindpalace-hub.mindpalace-hub.workers.dev
  HUB_TOKEN             this agent's own role token
  HUB_ALLOWED_ORIGINS   exact hub origin, e.g. https://aayam-mindpalace-hub.mindpalace-hub.workers.dev
  INTERVAL_MS           optional watch interval in ms (default 20000)
  AGENT_MEMORY_FILE     optional, default ~/.mindpalace/memory.md
  AGENT_UPDATES_FILE    optional, default ~/.mindpalace/agent-updates.md
  AGENT_ACTIVITY_STATE  optional, default ~/.mindpalace/activity-cursor.json`

function envFiles() {
  return [
    path.join(process.cwd(), '.env'),
    path.join(REPO_ROOT, '.env'),
    path.join(os.homedir(), '.mindpalace', '.env'),
  ]
}

/** Load local .env files without overriding variables already set in the process. */
export function loadLocalEnv(env = process.env, files = envFiles()) {
  for (const file of files) loadEnvFile(file, env)
  return env
}

export function loadConfig(env = process.env) {
  const rawUrl = String(env.HUB_URL || '').trim()
  if (!rawUrl) {
    throw new Error('HUB_URL is missing. Add HUB_URL, HUB_TOKEN, and HUB_ALLOWED_ORIGINS to .env on this computer.')
  }
  const hubUrl = normalizeHubUrl(rawUrl, env.HUB_ALLOWED_ORIGINS || '')
  const token = String(env.HUB_TOKEN || '').trim()
  if (!token) {
    throw new Error('HUB_TOKEN is missing. Use the token for this agent role (Muse, Instinct, Antigravity, or OpenCode).')
  }
  return { hubUrl, token, allowedOrigins: String(env.HUB_ALLOWED_ORIGINS || '') }
}

async function requestJson(config, pathname, { method = 'GET', body, fetchImpl = fetch } = {}) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetchImpl(`${config.hubUrl}${pathname}`, {
      method,
      headers: {
        authorization: `Bearer ${config.token}`,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      redirect: 'error',
      signal: controller.signal,
    })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }
    if (!response.ok) {
      const detail = data && typeof data.message === 'string' ? data.message : `HTTP ${response.status}`
      const error = new Error(`${method} ${pathname} failed (${response.status}): ${detail}`)
      error.status = response.status
      throw error
    }
    return data
  } finally {
    clearTimeout(timeout)
  }
}

export async function whoami(config, { fetchImpl = fetch } = {}) {
  try {
    const data = await requestJson(config, '/api/v1/whoami', { fetchImpl })
    return {
      role: typeof data?.role === 'string' ? data.role : '',
      agent: typeof data?.agent === 'string' ? data.agent : '',
      name: typeof data?.name === 'string' ? data.name : '',
    }
  } catch (error) {
    // Older hubs do not expose /api/v1/whoami yet; sync still works without it.
    if (error?.status === 404) return { role: '', agent: '', name: '' }
    throw error
  }
}

export function buildMemoryEntry(text, { scope = 'global', now = new Date().toISOString(), id } = {}) {
  const clean = String(text || '').trim()
  if (!clean) throw new Error('Memory text is required')
  if (clean.length > 4000) throw new Error('Memory text must be 4000 characters or fewer')
  if (!MEMORY_SCOPES.has(scope)) throw new Error('Scope must be global, project, selling, video, or code')
  return {
    id: id || `note-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    text: clean,
    scope,
    confidence: 0.85,
    status: 'active',
    updatedAt: now,
  }
}

export function buildWorkItem(kind, title, body, { idempotencyKey, now = Date.now() } = {}) {
  const cleanKind = String(kind || '').trim().toLowerCase()
  if (!WORK_KINDS.has(cleanKind)) throw new Error('Kind must be note, task, or draft')
  const cleanTitle = String(title || '').trim()
  const cleanBody = String(body || '').trim()
  if (!cleanTitle) throw new Error('Title is required')
  if (!cleanBody) throw new Error('Body is required')
  return {
    idempotencyKey:
      idempotencyKey || `${cleanKind}-${now}-${crypto.randomBytes(4).toString('hex')}`,
    kind: cleanKind,
    title: cleanTitle.slice(0, 160),
    body: cleanBody.slice(0, 20_000),
  }
}

export async function remember(config, text, { scope, fetchImpl = fetch, now } = {}) {
  const entry = buildMemoryEntry(text, { scope, now })
  const result = await requestJson(config, '/api/v1/memory/sync', {
    method: 'POST',
    body: { entries: [entry] },
    fetchImpl,
  })
  return { entry, merged: Number(result?.merged ?? 0) }
}

export async function submitWork(config, kind, title, body, { idempotencyKey, fetchImpl = fetch } = {}) {
  const item = buildWorkItem(kind, title, body, { idempotencyKey })
  const result = await requestJson(config, '/api/v1/work-items', {
    method: 'POST',
    body: item,
    fetchImpl,
  })
  return { item, submission: result?.submission, duplicate: Boolean(result?.duplicate) }
}

/** Pull the shared memory packet, write the updates digest, and heartbeat as this agent. */
export async function syncAll({
  config,
  env = process.env,
  fetchImpl = fetch,
  memoryFile,
  stateFile,
  outputFile,
  now,
} = {}) {
  const who = await whoami(config, { fetchImpl })
  const packet = await requestJson(config, '/api/v1/packet?format=json', { fetchImpl })
  const markdown = typeof packet?.packet === 'string' ? packet.packet : ''
  if (!markdown.trim()) throw new Error('Hub returned an empty memory packet')
  const targetMemory =
    memoryFile || env.AGENT_MEMORY_FILE || path.join(os.homedir(), '.mindpalace', 'memory.md')
  writeFileAtomically(targetMemory, markdown.endsWith('\n') ? markdown : `${markdown}\n`)

  const updates = await syncAgentUpdates({
    hubUrl: config.hubUrl,
    token: config.token,
    stateFile: stateFile || env.AGENT_ACTIVITY_STATE || path.join(os.homedir(), '.mindpalace', 'activity-cursor.json'),
    outputFile: outputFile || env.AGENT_UPDATES_FILE || path.join(os.homedir(), '.mindpalace', 'agent-updates.md'),
    agent: who.agent,
    fetchImpl,
    allowedOrigins: config.allowedOrigins,
    ...(now ? { now } : {}),
  })

  let heartbeatOk = false
  if (HEARTBEAT_AGENTS.includes(who.agent)) {
    await requestJson(config, '/api/v1/heartbeat', {
      method: 'POST',
      body: {
        agent: who.agent,
        meta: { host: process.platform, pid: process.pid, connector: 'connect.mjs' },
      },
      fetchImpl,
    })
    heartbeatOk = true
  }

  return {
    who,
    memoryFile: targetMemory,
    memoryBytes: Buffer.byteLength(markdown, 'utf8'),
    updates,
    heartbeatOk,
  }
}

/** Agents with a heartbeat inside the freshness window, using the hub clock when available. */
export function freshAgents(health, now = Date.now(), freshMs = HEARTBEAT_FRESH_MS) {
  const hubNow = typeof health?.now === 'string' ? Date.parse(health.now) : Number.NaN
  const reference = Number.isNaN(hubNow) ? now : hubNow
  const online = []
  for (const hb of health?.heartbeats || []) {
    if (!hb?.agent || !HEARTBEAT_AGENTS.includes(hb.agent)) continue
    const ts = Date.parse(hb.last_seen)
    if (Number.isNaN(ts)) continue
    const age = reference - ts
    if (age <= freshMs && age >= -freshMs && !online.includes(hb.agent)) online.push(hb.agent)
  }
  return online
}

export async function hubStatus(config, { fetchImpl = fetch, now = Date.now() } = {}) {
  const who = await whoami(config, { fetchImpl })
  const health = await requestJson(config, '/health', { fetchImpl })
  return {
    who,
    hubOk: Boolean(health?.ok),
    online: freshAgents(health, now),
    queued: Number(health?.queued ?? 0),
    pendingApprovals: Number(health?.pendingApprovals ?? 0),
  }
}

export function parseArgs(argv) {
  const [command = '', ...rest] = argv
  const flags = new Set(rest.filter(arg => arg.startsWith('--')))
  const positional = rest.filter(arg => !arg.startsWith('--'))
  return { command: command.toLowerCase(), positional, flags }
}

function readStdin() {
  return new Promise((resolve, reject) => {
    let data = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', chunk => {
      data += chunk
    })
    process.stdin.on('end', () => resolve(data))
    process.stdin.on('error', reject)
  })
}

async function positionalOrStdin(positional) {
  if (positional.length) return positional.join(' ')
  if (!process.stdin.isTTY) return readStdin()
  return ''
}

function logSyncResult(result) {
  const label = result.who.name ? `${result.who.name} (${result.who.agent})` : 'agent'
  console.log(
    `[connect] ${label}: memory ${result.memoryBytes} bytes -> ${result.memoryFile}; ` +
      `${result.updates.count} new update(s) -> ${result.updates.outputFile}; ` +
      `heartbeat ${result.heartbeatOk ? 'ok' : 'skipped (use an agent token)'}`,
  )
  for (const notification of result.updates.notifications) {
    const action =
      notification.type === 'approval.approved'
        ? 'Approved draft'
        : notification.type === 'approval.rejected'
          ? 'Draft needs edits'
          : 'Draft marked sent'
    console.log(`[notify] ${action}: ${JSON.stringify(notification.title)} — read ${result.updates.outputFile}`)
  }
}

async function runWatch(config, { once }) {
  const interval = Math.max(MIN_INTERVAL_MS, Number(process.env.INTERVAL_MS || DEFAULT_INTERVAL_MS))
  let running = false
  let failed = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      const result = await syncAll({ config })
      logSyncResult(result)
      failed = false
    } catch (error) {
      failed = true
      console.error(`[connect] sync failed: ${error instanceof Error ? error.message : 'unknown error'}`)
    } finally {
      running = false
    }
  }

  if (once) {
    await tick()
    if (failed) process.exitCode = 1
    return
  }

  console.log(`[connect] watching ${config.hubUrl} every ${interval / 1000}s (Ctrl+C to stop)`)
  await tick()
  const timer = setInterval(() => void tick(), interval)
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      clearInterval(timer)
      console.log(`[connect] stopped (${signal})`)
      process.exit(0)
    })
  }
}

async function main() {
  loadLocalEnv()
  const { command, positional, flags } = parseArgs(process.argv.slice(2))
  if (!command || command === 'help' || flags.has('--help')) {
    console.log(USAGE)
    return
  }
  if (!['sync', 'remember', 'note', 'task', 'draft', 'watch', 'status'].includes(command)) {
    throw new Error(`Unknown command "${command}".\n\n${USAGE}`)
  }

  const config = loadConfig()

  if (command === 'sync') {
    logSyncResult(await syncAll({ config }))
    return
  }
  if (command === 'watch') {
    await runWatch(config, { once: flags.has('--once') })
    return
  }
  if (command === 'status') {
    const status = await hubStatus(config)
    console.log(`Hub: ${config.hubUrl}`)
    console.log(`Agent: ${status.who.name || 'unknown'} (${status.who.role || 'unknown role'})`)
    console.log(`Hub reachable: ${status.hubOk ? 'yes' : 'no'}`)
    console.log(`Online now: ${status.online.length ? status.online.join(', ') : 'none'}`)
    console.log(`Pending approvals: ${status.pendingApprovals} · queued messages: ${status.queued}`)
    return
  }
  if (command === 'remember') {
    const text = await positionalOrStdin(positional)
    if (!text.trim()) throw new Error('Tell me what to remember: node bridge/connect.mjs remember "text"')
    const result = await remember(config, text)
    console.log(`[remember] saved ${result.entry.id} (merged ${result.merged})`)
    return
  }

  // note | task | draft
  const [title = '', ...bodyParts] = positional
  let body = bodyParts.join(' ')
  if (!body && !process.stdin.isTTY) body = await readStdin()
  if (!title.trim()) throw new Error(`Title is required: node bridge/connect.mjs ${command} "Title" "Body"`)
  const result = await submitWork(config, command, title, body)
  const source = result.submission?.source || 'agent'
  const id = result.submission?.id || 'unknown'
  console.log(`[${command}] ${result.duplicate ? 'already submitted' : 'submitted'} as ${source} (${id}) — check the dashboard Agent activity page`)
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    await main()
  } catch (error) {
    console.error(`[connect] ${error instanceof Error ? error.message : 'unknown error'}`)
    process.exitCode = 1
  }
}
