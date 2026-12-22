import crypto from 'node:crypto'

const AGENT_SOURCES = Object.freeze({
  antigravity: 'Antigravity',
  opencode: 'OpenCode',
  muse: 'Muse',
  instinct: 'Instinct',
})

const WORK_KINDS = new Set(['task', 'draft', 'note'])
const TASK_EVENTS = new Set(['task.created', 'task.updated', 'task.completed', 'task.deleted', 'task.restored'])
const APPROVAL_EVENTS = new Set(['approval.approved', 'approval.rejected', 'approval.sent'])
const TASK_OWNERS = new Set(['aayam', 'jarvis', 'antigravity', 'opencode', 'instinct'])
const APPROVAL_AGENTS = new Set(['jarvis', 'antigravity', 'opencode', 'instinct'])
const MAX_TITLE_LENGTH = 160
const MAX_BODY_LENGTH = 20_000

function boundedText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function makeId(idFactory = () => crypto.randomUUID()) {
  return String(idFactory()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100) || crypto.randomUUID()
}

export function createAgentSubmission(raw, role, options = {}) {
  const source = AGENT_SOURCES[role]
  if (!source) throw new TypeError('An authenticated agent role is required')

  const kind = boundedText(raw?.kind, 20).toLowerCase()
  if (!WORK_KINDS.has(kind)) throw new TypeError('kind must be task, draft, or note')

  const title = boundedText(raw?.title, MAX_TITLE_LENGTH)
  const body = boundedText(raw?.body, MAX_BODY_LENGTH)
  if (!title) throw new TypeError('title is required')
  if (!body) throw new TypeError('body is required')

  const requestId = boundedText(raw?.idempotencyKey, 100)
  const id = `${role}-${requestId ? makeId(() => requestId) : makeId(options.idFactory)}`
  const createdAt = options.now || new Date().toISOString()
  return { id, kind, title, body, source, status: 'inbox', createdAt }
}

export function createDashboardActivity(raw, options = {}) {
  const type = boundedText(raw?.type, 40)
  if (!TASK_EVENTS.has(type) && !APPROVAL_EVENTS.has(type)) throw new TypeError('Unsupported activity type')

  const payload = raw?.payload && typeof raw.payload === 'object' ? raw.payload : {}
  const entityId = boundedText(raw?.entityId, 160)
  const title = boundedText(raw?.title || payload.title, MAX_TITLE_LENGTH)
  if (!entityId || !title) throw new TypeError('An entity id and title are required')

  if (APPROVAL_EVENTS.has(type)) {
    const requestedAgent = boundedText(raw?.agent || payload.agent, 32)
    const agent = requestedAgent === 'muse' ? 'jarvis' : requestedAgent || 'jarvis'
    if (!APPROVAL_AGENTS.has(agent)) throw new TypeError('Invalid approval agent')
    const channel = boundedText(raw?.channel || payload.channel, 32)
    const body = boundedText(raw?.body || payload.body, MAX_BODY_LENGTH)
    const summary =
      type === 'approval.approved'
        ? `Approved draft: ${title}`
        : type === 'approval.rejected'
          ? `Draft sent back for edits: ${title}`
          : `Marked draft sent: ${title}`
    return {
      id: boundedText(raw?.id, 120) || makeId(options.idFactory),
      actor: 'Dashboard',
      type,
      summary,
      entityType: 'approval',
      entityId,
      payload: { title, agent, ...(channel ? { channel } : {}), ...(body ? { body } : {}) },
      createdAt: options.now || new Date().toISOString(),
    }
  }

  const owner = boundedText(raw?.owner || payload.owner, 32)
  if (owner && !TASK_OWNERS.has(owner)) throw new TypeError('Invalid task owner')

  const action = type.split('.')[1]
  const summary =
    action === 'created'
      ? `Task created: ${title}`
      : action === 'completed'
        ? `Task completed: ${title}`
        : action === 'deleted'
          ? `Task deleted: ${title}`
          : action === 'restored'
            ? `Task restored: ${title}`
            : `Task updated: ${title}`

  return {
    id: boundedText(raw?.id, 120) || makeId(options.idFactory),
    actor: 'Dashboard',
    type,
    summary,
    entityType: 'task',
    entityId,
    payload: { title, ...(owner ? { owner } : {}) },
    createdAt: options.now || new Date().toISOString(),
  }
}

export function createSubmissionActivity(submission) {
  return {
    id: `submission-${submission.id}`,
    actor: submission.source,
    type: 'work.submitted',
    summary: `${submission.source} submitted a ${submission.kind}: ${submission.title}`,
    entityType: 'submission',
    entityId: submission.id,
    payload: {
      kind: submission.kind,
      title: submission.title,
      body: submission.body,
      source: submission.source,
      status: submission.status,
    },
    createdAt: submission.createdAt,
  }
}

export function parseActivityCursor(value) {
  if (value === null || value === undefined || value === '') return 0
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0
}
