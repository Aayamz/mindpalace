import type { SphereNode } from '@/components/NeuronSphere'
import { inr } from '@/lib/utils'
import type { AgentId, MemoryEntry, MemoryScope, MindPalaceState, PresenceState } from '@/types/domain'

export interface NodeExplanation {
  /** Short plain-language label, e.g. "Memory · from Antigravity". */
  eyebrow: string
  /** Human-friendly title for the selected node. */
  title: string
  /** What this is, in plain words. */
  what: string
  /** Why it exists in MindPalace / where it came from. */
  why: string
  /** Why it matters or how it can be used. */
  importance: string
  /** Raw metadata kept behind a "Technical details" toggle. */
  details: string[]
}

const SOURCE_INFO: Array<{ match: string; label: string; why: string }> = [
  {
    match: 'ecc',
    label: 'ECC',
    why: 'It comes from your ECC memory vault and is synced into MindPalace so every agent can reuse it.',
  },
  {
    match: 'antigravity',
    label: 'Antigravity',
    why: "MindPalace saved this from your Antigravity conversation history so the context doesn't disappear when the chat closes.",
  },
  {
    match: 'opencode',
    label: 'OpenCode',
    why: 'MindPalace saved this from your OpenCode session history so decisions and fixes carry into future work.',
  },
  {
    match: 'muse',
    label: 'Muse',
    why: 'Muse wrote this into MindPalace so it stays part of your shared plans and operating rules.',
  },
  {
    match: 'instinct',
    label: 'Instinct',
    why: 'Instinct wrote this into MindPalace so patterns and lessons it spots stay in your shared memory.',
  },
  {
    match: 'sellbird',
    label: 'Sellbird',
    why: 'It was pulled from Sellbird so sales context sits next to your plans and approvals.',
  },
]

function sourceInfo(source: string) {
  const raw = (source || '').trim()
  const lower = raw.toLowerCase()
  const found = SOURCE_INFO.find(s => lower.includes(s.match))
  if (found) return found
  const label = raw || 'another source'
  return { label, why: `It was synced into MindPalace from ${label}.` }
}

const SCOPE_PLAIN: Record<MemoryScope, string> = {
  global: 'It applies across all of your work, so every agent shares the same background.',
  selling: 'It affects who you contact, what you offer, and what gets sent, so it protects revenue and your reputation.',
  video: 'It shapes how your videos are made, keeping style, pacing, and approvals consistent across episodes.',
  project: "It keeps this project's decisions and constraints in one place so the work doesn't drift.",
  code: 'It keeps engineering choices consistent across sessions and agents, so fixes don’t get undone.',
}

const SCOPE_LABEL: Record<MemoryScope, string> = {
  global: 'General',
  selling: 'Sales',
  video: 'Video',
  project: 'Project',
  code: 'Code',
}

const CONVERSATION_TOPIC: Record<MemoryScope, string> = {
  global: 'It is filed under General, so it can add background to almost any task.',
  selling: 'It is filed under Sales, so it is most relevant to outreach, offers, and approvals.',
  video: 'It is filed under Video, so it is most relevant to planning and producing episodes.',
  project: "It is filed under Project, so it is most relevant to this project's decisions and constraints.",
  code: 'It is filed under Code, so it is most relevant to engineering work and debugging.',
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  return `${clean.slice(0, max - 1).trimEnd()}…`
}

function collapse(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim()
}

function firstMeaningfulLine(body: string): string {
  const lines = body
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
  for (const line of lines) {
    if (/^(user requests|latest response|latest request|assistant|user|tools?)\s*:?\s*$/i.test(line)) continue
    const cleaned = line.replace(/^[-*•]\s*/, '').trim()
    if (cleaned) return cleaned
  }
  return ''
}

interface ParsedMemory {
  kind: 'antigravity' | 'opencode' | 'plain'
  title: string
  what: string
}

function parseMemoryText(m: MemoryEntry): ParsedMemory {
  const raw = collapse(m.text || '')

  const antigravity = raw.match(/^Antigravity conversation\s+"([^"]+)"(?:\s*\(last active ([^)]+)\))?\.\s*([\s\S]*)$/i)
  if (antigravity) {
    const name = antigravity[1].trim()
    const lastActive = antigravity[2]?.trim()
    const body = antigravity[3] || ''
    const bullet = body.match(/(?:^|\n)\s*[-*•]\s*([^\n]+)/)
    const excerpt = (bullet?.[1] || firstMeaningfulLine(body)).trim()
    const lead = `A summary of your Antigravity conversation “${name}”${lastActive ? ` (last active ${lastActive})` : ''}.`
    const what = excerpt ? `${lead} Main request: “${clip(excerpt, 170)}”.` : lead
    return { kind: 'antigravity', title: name, what }
  }

  const opencode = raw.match(/^opencode session\s+"([^"]+)"(?:\s+in\s+([^(]+?))?\s*\(updated ([^)]+)\)\.\s*([\s\S]*)$/i)
  if (opencode) {
    const name = opencode[1].trim()
    const place = opencode[2]?.trim()
    const updated = opencode[3]?.trim()
    const body = opencode[4] || ''
    const firstAsk = body.match(/First ask:\s*([^\n]+)/i)?.[1]
    const latestAsk = body.match(/Latest ask:\s*([^\n]+)/i)?.[1]
    const excerpt = (firstAsk || latestAsk || firstMeaningfulLine(body)).trim()
    const where = place && place !== '~' ? ` in ${place}` : ''
    const lead = `A summary of your OpenCode working session “${name}”${updated ? ` (updated ${updated})` : ''}${where}.`
    const what = excerpt ? `${lead} First request: “${clip(excerpt, 170)}”.` : lead
    return { kind: 'opencode', title: name, what }
  }

  const text = raw.replace(/\s+/g, ' ').trim()
  const colon = text.match(/^([^:\n]{12,80}):\s+([\s\S]+)$/)
  if (colon && /\s/.test(colon[1])) {
    return { kind: 'plain', title: colon[1].trim(), what: clip(text, 340) }
  }
  const firstSentence = text.split(/(?<=[.!?])\s+/)[0] || text
  const title = clip(firstSentence.replace(/[.!?]+$/, ''), 64) || 'Memory'
  return { kind: 'plain', title, what: clip(text, 340) }
}

/** Human-friendly title used on the Mind Sphere canvas. */
export function memoryDisplayTitle(m: MemoryEntry): string {
  return parseMemoryText(m).title
}

function signalLine(text: string): string {
  if (/(?:₹|rs\.?\s*\d|\b(?:price|pricing|prices|target|revenue|collected|advance|charge|earn|paid|payment|money)\b)/i.test(text)) {
    return 'It contains pricing or money details, so it directly affects what you charge and earn.'
  }
  if (/\b(?:approval|approve|exact[- ]word|send|sends|sent|outreach|draft|drafts|email|linkedin)\b/i.test(text)) {
    return 'It touches sending or approval, so check it before anything goes out under your name.'
  }
  if (/\b(?:never|always|must|only|locked|rule|rules|required|do not|don't)\b/i.test(text)) {
    return 'It reads like a firm rule or constraint, so it should guide future decisions.'
  }
  if (/\b(?:deadline|schedule|checkpoint|daily|weekly|by \d|before \d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(text)) {
    return 'It involves timing or a deadline, so missing it could delay a commitment.'
  }
  return ''
}

function statusLine(m: MemoryEntry): string {
  if (m.status === 'archived') return 'This entry is archived, so treat it as history rather than active guidance.'
  if (m.status === 'superseded') return 'This entry has been replaced by a newer memory, so use the newer one instead.'
  if (m.trust === 'verified') return 'You have verified it, so you can treat it as reliable guidance.'
  return 'It has not been reviewed yet, so confirm it before treating it as a firm rule.'
}

/** Turn a memory entry into a plain-language what / why / why-it-matters explanation. */
export function explainMemory(m: MemoryEntry): NodeExplanation {
  const parsed = parseMemoryText(m)
  const source = sourceInfo(m.source)
  const scope = (m.scope || 'global') as MemoryScope
  const isConversation = parsed.kind === 'antigravity' || parsed.kind === 'opencode'
  const base = isConversation
    ? `It is useful as background: another agent can pick up where this conversation left off instead of you re-explaining it. ${CONVERSATION_TOPIC[scope] || CONVERSATION_TOPIC.global}`
    : SCOPE_PLAIN[scope] || SCOPE_PLAIN.global
  const importance = [base, isConversation ? '' : signalLine(m.text || ''), statusLine(m)]
    .filter(Boolean)
    .join(' ')

  const details = [
    `Source: ${m.source || 'unknown'}`,
    `Area: ${SCOPE_LABEL[scope] || scope} (${scope})`,
    `Status: ${m.status || 'active'}`,
    `Trust: ${m.trust || 'unreviewed'}`,
    `Confidence: ${Math.round((Number.isFinite(m.confidence) ? m.confidence : 0) * 100)}%`,
    `Updated: ${m.updatedAt || 'unknown'}`,
  ]
  if (m.supersededBy) details.push(`Replaced by: ${m.supersededBy}`)

  return {
    eyebrow: `Memory · from ${source.label}`,
    title: parsed.title,
    what: parsed.what,
    why: source.why,
    importance,
    details,
  }
}

function agentName(id: AgentId | 'aayam'): string {
  if (id === 'jarvis') return 'Muse'
  if (id === 'antigravity') return 'Antigravity'
  if (id === 'opencode') return 'OpenCode'
  if (id === 'instinct') return 'Instinct'
  return 'you'
}

/** Which agent owns a memory source string (ECC entries belong to OpenCode). */
export function agentForMemorySource(source: string): AgentId | null {
  const s = String(source || '').toLowerCase()
  if (s.includes('antigravity')) return 'antigravity'
  if (s.includes('opencode') || s.includes('ecc')) return 'opencode'
  if (s.includes('muse') || s.includes('jarvis')) return 'jarvis'
  if (s.includes('instinct')) return 'instinct'
  return null
}

const PRESENCE_PLAIN: Record<PresenceState, { label: string; line: string }> = {
  online: { label: 'online', line: 'It is online now, so its memory is being kept up to date.' },
  offline: { label: 'offline', line: 'It is offline right now, so its memory will update when it reconnects.' },
  blocked: {
    label: 'blocked',
    line: 'It cannot reach the hub right now, so its memory may be out of date until the connection is fixed.',
  },
  'copy-packet': {
    label: 'copy-packet',
    line: 'It works by copy-packet, so memory moves only when you copy or import it.',
  },
  checking: { label: 'checking', line: 'MindPalace is checking whether it is online.' },
  unknown: { label: 'status unknown', line: 'Its status is not known yet; it will update when the agent checks in.' },
}

function explainHub(node: SphereNode, state: MindPalaceState): NodeExplanation | null {
  const activeMemories = state.memoryEntries.filter(e => !e.deletedAt && e.status !== 'archived')
  const openTasks = state.tasks.filter(t => !t.done)
  const pendingApprovals = state.approvals.filter(a => a.status === 'pending')

  switch (node.id) {
    case 'hub-memory':
      return {
        eyebrow: 'Cluster · Memory',
        title: 'Everything MindPalace remembers',
        what: `The collection of ${activeMemories.length} active memories from Muse, Instinct, Antigravity, OpenCode (ECC), and Sellbird.`,
        why: 'It is where every source comes together so your agents share one picture.',
        importance: "It is the palace's long-term memory — the more accurate it is, the better every agent's context.",
        details: [`${activeMemories.length} active memories`],
      }
    case 'hub-prospects':
      return {
        eyebrow: 'Cluster · Prospects',
        title: 'People and businesses you can help',
        what: `${state.prospects.length} potential clients gathered from Sellbird and ECC.`,
        why: 'They are grouped here so outreach and approvals stay tied to real people.',
        importance: 'This is your pipeline — the top leads are where revenue is most likely to come from.',
        details: [`${state.prospects.length} prospects`],
      }
    case 'hub-tasks':
      return {
        eyebrow: 'Cluster · Work',
        title: 'Work in motion and waiting on you',
        what: `${openTasks.length} open tasks and ${pendingApprovals.length} drafts waiting for your approval.`,
        why: 'It keeps work in motion and anything that needs you in one place.',
        importance: 'Pending approvals block sending, so this cluster shows what is waiting on you.',
        details: [`${openTasks.length} open tasks`, `${pendingApprovals.length} pending approvals`],
      }
    case 'global-mind':
      return {
        eyebrow: 'Cluster · Global Mind',
        title: 'Your unified brain (ECC memory)',
        what: 'One shared brain joining Muse, Instinct, Antigravity, and OpenCode. Each agent has its own memory node connected here.',
        why: 'Every agent writes what it learns into this shared memory and reads from it, so a decision made in one place is visible everywhere else.',
        importance: 'This is what keeps all four agents on the same page instead of each one working from its own notes.',
        details: ['Connected agents: Muse, Instinct, Antigravity, OpenCode', 'Each agent has its own memory node joined to this brain'],
      }
    case 'hub-video':
      return {
        eyebrow: 'Cluster · Content',
        title: 'Your video slate',
        what: '16 episodes on your content slate, including published Shorts and planned episodes.',
        why: 'It is the plan for what you publish next.',
        importance: 'Consistent publishing builds attention for your products and services.',
        details: ['16 episodes'],
      }
    case 'hub-schedule':
      return {
        eyebrow: 'Cluster · Schedule',
        title: 'Deadlines and milestones',
        what: `${state.milestones.length} milestones through ${state.money.deadline}.`,
        why: 'It puts deadlines on the map next to your goals.',
        importance: 'It helps you see what is coming before it becomes urgent.',
        details: [`${state.milestones.length} milestones`],
      }
    case 'hub-goals': {
      const done = state.goals.filter(g => g.done).length
      return {
        eyebrow: 'Cluster · Goals',
        title: 'Outcomes you are tracking',
        what: `${done} of ${state.goals.length} goals completed.`,
        why: 'It tracks the outcomes you have committed to.',
        importance: 'Open goals show where to focus next.',
        details: [`${done}/${state.goals.length} goals done`],
      }
    }
    default:
      return null
  }
}

/**
 * Explain any Mind Sphere node in plain language. Memory nodes resolve to their
 * full entry so the inspector can show what / why / why-it-matters instead of
 * raw metadata like "[source × scope × status]".
 */
export function explainNode(
  node: SphereNode,
  state: MindPalaceState,
  presence?: Partial<Record<AgentId, PresenceState>>,
): NodeExplanation {
  if (node.metaKind === 'memory' && node.metaId) {
    const entry = state.memoryEntries.find(e => e.id === node.metaId)
    if (entry) return explainMemory(entry)
  }

  if (node.metaKind === 'prospect' && node.metaId) {
    const p = state.prospects.find(x => x.id === node.metaId)
    if (p) {
      const offerLabel =
        p.offer === 'dashboard'
          ? 'dashboard build'
          : p.offer === 'motion'
            ? 'motion pack'
            : p.offer === 'both'
              ? 'dashboard and motion package'
              : p.offer || 'service'
      const scoreLine =
        p.score >= 70
          ? 'High-fit lead — worth prioritising in outreach and approval.'
          : p.score >= 60
            ? 'A solid lead — good to contact once the higher-fit prospects are handled.'
            : 'A lower-priority lead — useful to keep warm, but not the first to chase.'
      const draftLine = /draft/i.test(p.status || '')
        ? ' A draft is already prepared; it still needs your exact-word approval before anything is sent.'
        : ''
      return {
        eyebrow: 'Prospect · potential client',
        title: p.name || 'Prospect',
        what: `${p.tag || 'A potential client'}. Fit score ${p.score} out of 100 for a ${offerLabel} offer.`,
        why: `It is in your sales pipeline as a potential client for ${offerLabel} work.`,
        importance: `${scoreLine}${draftLine}`,
        details: [`Offer: ${p.offer || 'unknown'}`, `Score: ${p.score}/100`, `Status: ${p.status || 'new'}`, `Tag: ${p.tag || 'none'}`],
      }
    }
  }

  if (node.metaKind === 'task' && node.metaId) {
    const t = state.tasks.find(x => x.id === node.metaId)
    if (t) {
      const linked = t.approvalId ? state.approvals.find(a => a.id === t.approvalId) : undefined
      const waiting = linked?.status === 'pending'
      const importance = waiting
        ? 'It is linked to a draft that is waiting for your exact-word approval, so nothing is sent until you review it.'
        : t.priority === 'high'
          ? 'High priority — it is one of the first things to handle.'
          : t.priority === 'medium'
            ? 'Medium priority — handle it after the urgent items.'
            : 'Low priority — do it when the more important work is done.'
      return {
        eyebrow: `Task · ${t.done ? 'done' : t.column === 'approval' ? 'needs approval' : t.column}`,
        title: clip(t.text || 'Task', 64),
        what: t.done
          ? `“${clip(t.text, 150)}” — already done.`
          : `“${clip(t.text, 150)}” — owned by ${t.owner === 'aayam' ? 'you' : agentName(t.owner)}, planned for ${t.when}.`,
        why: `It is on your ${t.column === 'approval' ? 'approval' : t.column} list so it does not get lost.`,
        importance,
        details: [`Owner: ${t.owner}`, `When: ${t.when}`, `Column: ${t.column}`, `Priority: ${t.priority}`],
      }
    }
  }

  if (node.metaKind === 'approval' && node.metaId) {
    const a = state.approvals.find(x => x.id === node.metaId)
    if (a) {
      const channel =
        a.channel === 'linkedin' ? 'LinkedIn' : a.channel === 'youtube' ? 'YouTube' : a.channel === 'agent' ? 'agent' : 'email'
      const statusPlain =
        a.status === 'pending'
          ? 'waiting for your approval'
          : a.status === 'approved'
            ? 'approved, not sent yet'
            : a.status === 'sent'
              ? 'already sent'
              : 'needs edits'
      const importance =
        a.status === 'pending'
          ? 'It is waiting for your exact-word approval before it can be sent.'
          : a.status === 'approved'
            ? 'You approved the wording — it is ready to be marked sent.'
            : a.status === 'sent'
              ? 'It has already been sent.'
              : 'It needs edits before it can be approved.'
      const startsWithVowel = channel === 'email' || channel === 'agent'
      return {
        eyebrow: `Approval · ${statusPlain}`,
        title: a.title || 'Message draft',
        what: `${startsWithVowel ? 'An' : 'A'} ${channel} message titled “${a.title || 'Untitled'}”. Draft: “${clip(a.draftText || '', 160)}”`,
        why: 'Nothing goes out under your name without your exact words, so drafts wait here for review.',
        importance,
        details: [`Channel: ${a.channel}`, `Status: ${a.status}`, `Updated: ${a.updatedAt || 'unknown'}`],
      }
    }
  }

  if (node.metaKind === 'agent-memory' && node.metaId) {
    const a = state.agents.find(x => x.id === node.metaId)
    const id = (a?.id || node.metaId) as AgentId
    const name = a?.name || agentName(id)
    const count = state.memoryEntries.filter(
      e => !e.deletedAt && e.status !== 'archived' && agentForMemorySource(e.source) === id,
    ).length
    return {
      eyebrow: 'Agent memory · shared',
      title: `${name} memory`,
      what: `${count} memories from ${name} are connected to the Global Mind (unified ECC memory).`,
      why: `It is ${name}'s own memory node, and it feeds the one shared brain so every other agent can read it.`,
      importance: `When ${name} learns something, it lands here first and then becomes available to all four agents.`,
      details: [`Agent: ${name}`, `Memory entries: ${count}`],
    }
  }

  if (node.metaKind === 'agent' && node.metaId) {
    const a = state.agents.find(x => x.id === node.metaId)
    const id = (a?.id || node.metaId) as AgentId
    const p = PRESENCE_PLAIN[presence?.[id] || 'unknown']
    return {
      eyebrow: `Agent · ${p.label}`,
      title: a?.name || agentName(id),
      what: `${a?.name || agentName(id)} — ${a?.role || 'one of your AI teammates'}.`,
      why: 'It is one of your AI teammates and shares context with MindPalace through the hub.',
      importance: p.line,
      details: [`Agent: ${id}`, `Status: ${p.label}`],
    }
  }

  if (node.metaKind === 'milestone' && node.metaId) {
    const m = state.milestones.find(x => x.id === node.metaId)
    if (m) {
      return {
        eyebrow: 'Milestone · schedule',
        title: m.date || 'Milestone',
        what: `${m.date}: ${m.text}`,
        why: `It is on your schedule through ${state.money.deadline} so you can see what is coming next.`,
        importance: 'It marks a checkpoint — keep it in view when planning your week.',
        details: [`Date: ${m.date}`, `Milestone: ${m.text}`],
      }
    }
  }

  if (node.metaKind === 'goal' && node.metaId) {
    const g = state.goals.find(x => x.id === node.metaId)
    if (g) {
      return {
        eyebrow: `Goal · ${g.done ? 'done' : 'in progress'}`,
        title: clip(g.text || 'Goal', 64),
        what: g.text || 'A goal you are tracking.',
        why: 'It is one of the outcomes you are tracking in MindPalace.',
        importance: g.done
          ? 'Completed — it is kept here as proof of progress.'
          : 'Still open — it is one of the things you are working toward.',
        details: [`Done: ${g.done ? 'yes' : 'no'}`],
      }
    }
  }

  if (node.metaKind === 'content') {
    const published = /published/i.test(node.detail || '')
    return {
      eyebrow: `Content · ${published ? 'published' : 'planned'}`,
      title: node.label || 'Episode',
      what: `${node.label || 'This episode'} is an episode on your content slate.`,
      why: 'It is part of your video plan, which Antigravity directs.',
      importance: published
        ? 'Already published as a YouTube Short, so it brings people to your work.'
        : 'Planned but not published yet — it is a slot to fill in your content calendar.',
      details: [`Published: ${published ? 'yes' : 'no'}`],
    }
  }

  if (node.metaKind === 'money') {
    if (node.id === 'money-year') {
      return {
        eyebrow: 'Money · year goal',
        title: node.label || 'Year goal',
        what: `${inr(state.yearGoal.collected)} collected of ${inr(state.yearGoal.target)} by ${state.yearGoal.deadline}.`,
        why: 'It is your longer-term income goal.',
        importance: "It shows whether this year's work is on track toward your bigger target.",
        details: [`Collected: ${state.yearGoal.collected}`, `Target: ${state.yearGoal.target}`],
      }
    }
    return {
      eyebrow: 'Money · 10 Jan target',
      title: 'Revenue target',
      what: `${inr(state.money.collected)} collected of ${inr(state.money.target)} by ${state.money.deadline}.`,
      why: 'It tracks the revenue you need from client work.',
      importance: 'It is the number that decides whether outreach and offers are working.',
      details: [`Note: ${state.money.note || 'none'}`, `Deadline: ${state.money.deadline}`],
    }
  }

  if (node.isHub) {
    const hub = explainHub(node, state)
    if (hub) return hub
  }

  return {
    eyebrow: node.branch ? `${node.branch} · node` : 'Node',
    title: node.label || 'Selected node',
    what: node.detail || `A ${node.branch || 'mind'} entry.`,
    why: `It is part of the ${node.branch || 'mind'} cluster in your MindPalace graph.`,
    importance: 'Click through to see the full record and act on it.',
    details: node.metaKind ? [`Kind: ${node.metaKind}`] : [],
  }
}
