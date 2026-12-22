import type { SphereEdge, SphereNode } from '@/components/NeuronSphere'
import { agentForMemorySource } from '@/lib/agents'
import { memoryDisplayTitle } from '@/lib/explain'
import { inr } from '@/lib/utils'
import type { AgentId, MindPalaceState, PresenceState } from '@/types/domain'

const short = (t: string, n = 3) =>
  t
    .replace(/[^\w₹%+./— -]/g, '')
    .split(/\s+/)
    .slice(0, n)
    .join(' ')

const CONTENT_SLATE = [
  'HyperFrames',
  'GSAP',
  'Supabase',
  'Next+Vercel',
  'llama.cpp',
  'Remotion',
  'Agents',
  'Astro',
  'SX Tracker',
  'U& app',
  'AURIC PRO',
  'Services promo',
  'Tutor matching',
  'Parent updates',
  'Agency reporting',
  'Clinic follow-ups',
]

export function buildMindGraph(
  state: MindPalaceState,
  presence: Record<AgentId, PresenceState>,
): { nodes: SphereNode[]; edges: SphereEdge[] } {
  const nodes: SphereNode[] = []
  const edges: SphereEdge[] = []

  const activeMemories = state.memoryEntries.filter(e => !e.deletedAt && e.status !== 'archived')
  const openTasks = state.tasks.filter(t => !t.done)
  const pendingApprovals = state.approvals.filter(a => a.status === 'pending')

  // Hubs
  nodes.push(
    {
      id: 'hub-memory',
      label: `Memory (${activeMemories.length})`,
      branch: 'memory',
      isHub: true,
      weight: 2.2,
      detail: `${activeMemories.length} active/superseded memory entries across Muse, Instinct, Antigravity, OpenCode (ECC), and Sellbird.`,
    },
    {
      id: 'hub-prospects',
      label: `Prospects (${state.prospects.length})`,
      branch: 'prospects',
      isHub: true,
      weight: 2.1,
      detail: `${state.prospects.length} Sellbird + ECC prospects. Top scored leads ready for exact-word approval.`,
    },
    {
      id: 'hub-tasks',
      label: `Pipeline (${openTasks.length} open)`,
      branch: 'tasks',
      isHub: true,
      weight: 2.1,
      alert: pendingApprovals.length > 0,
      detail: `${openTasks.length} open tasks · ${pendingApprovals.length} drafts awaiting exact-word approval.`,
    },
    {
      id: 'global-mind',
      label: 'Global Mind',
      branch: 'agents',
      isHub: true,
      weight: 2.6,
      detail: 'Unified ECC memory — one shared brain joining Muse, Instinct, Antigravity, and OpenCode. Each agent has its own memory node connected here.',
    },
    {
      id: 'hub-video',
      label: 'Content (16 eps)',
      branch: 'video',
      isHub: true,
      weight: 1.9,
      detail: '16-episode slate · ep01 HyperFrames + ep02 GSAP published on YouTube Shorts @AayamSoni.',
    },
    {
      id: 'hub-schedule',
      label: `Schedule (${state.milestones.length})`,
      branch: 'schedule',
      isHub: true,
      weight: 1.8,
      detail: `Milestones through ${state.money.deadline}.`,
    },
    {
      id: 'hub-goals',
      label: `Goals (${state.goals.length})`,
      branch: 'goals',
      isHub: true,
      weight: 1.8,
      detail: `${state.goals.filter(g => g.done).length}/${state.goals.length} goals completed.`,
    },
    {
      id: 'hub-money',
      label: inr(state.money.target),
      branch: 'money',
      isHub: true,
      weight: 2.0,
      metaKind: 'money',
      detail: `${inr(state.money.collected)} / ${inr(state.money.target)} by ${state.money.deadline} · ${state.money.note}`,
    },
  )

  // Hub backbone ring
  const hubIds = ['hub-memory', 'hub-prospects', 'hub-tasks', 'global-mind', 'hub-video', 'hub-schedule', 'hub-goals', 'hub-money']
  hubIds.forEach((id, idx) => {
    edges.push({ from: id, to: hubIds[(idx + 1) % hubIds.length], kind: 'cross' })
  })

  // Memory nodes (cap at 36 in sphere for crisp legibility; all remain in MemoryPage)
  activeMemories.slice(0, 36).forEach(m => {
    const nid = `mem-${m.id}`
    nodes.push({
      id: nid,
      label: `${m.source}: ${memoryDisplayTitle(m)}`,
      branch: 'memory',
      weight: 0.75 + m.confidence * 0.65,
      metaKind: 'memory',
      metaId: m.id,
      detail: `[${m.source} · ${m.scope} · ${m.status}] ${m.text}`,
    })
    edges.push({ from: 'hub-memory', to: nid, kind: 'hierarchy' })
    const memoryAgent = agentForMemorySource(m.source)
    if (memoryAgent) {
      edges.push({ from: nid, to: `mind-${memoryAgent}`, kind: 'hierarchy' })
    } else if (m.source.toLowerCase().includes('sellbird')) {
      edges.push({ from: nid, to: 'hub-prospects', kind: 'cross' })
    }
  })

  // Prospects
  state.prospects.slice(0, 24).forEach(p => {
    const nid = `pro-${p.id}`
    nodes.push({
      id: nid,
      label: `${p.name.split(' ')[0]} ${p.score}`,
      branch: 'prospects',
      weight: 0.65 + p.score / 80,
      metaKind: 'prospect',
      metaId: p.id,
      detail: `${p.name} · ${p.tag} · score ${p.score} · ${p.offer} · ${p.status}`,
    })
    edges.push({ from: 'hub-prospects', to: nid, kind: 'hierarchy' })
  })

  // Tasks & Approvals
  state.tasks.forEach(t => {
    const nid = `task-${t.id}`
    const linkedApproval = t.approvalId ? state.approvals.find(a => a.id === t.approvalId) : undefined
    const isAlert = Boolean(linkedApproval && linkedApproval.status === 'pending')
    nodes.push({
      id: nid,
      label: short(t.text, 3),
      branch: 'tasks',
      weight: t.done ? 0.55 : 1.15,
      alert: isAlert,
      metaKind: 'task',
      metaId: t.id,
      detail: `${t.done ? 'Done' : t.column} · ${t.when} — ${t.text}`,
    })
    edges.push({ from: 'hub-tasks', to: nid, kind: 'hierarchy' })
    if (t.owner !== 'aayam') {
      edges.push({ from: nid, to: `agent-${t.owner}`, kind: 'cross' })
    }
    if (linkedApproval) {
      edges.push({ from: nid, to: `apr-${linkedApproval.id}`, kind: 'cross' })
    }
  })

  state.approvals.forEach(a => {
    const nid = `apr-${a.id}`
    nodes.push({
      id: nid,
      label: short(a.title, 3),
      branch: 'tasks',
      weight: a.status === 'pending' ? 1.45 : 0.9,
      alert: a.status === 'pending',
      metaKind: 'approval',
      metaId: a.id,
      detail: `[${a.status.toUpperCase()} · ${a.channel}] ${a.title} — ${a.draftText.slice(0, 120)}`,
    })
    edges.push({ from: 'hub-tasks', to: nid, kind: 'hierarchy' })
    if (a.targetRef) {
      const targetPro = `pro-${a.targetRef}`
      if (nodes.some(n => n.id === targetPro)) {
        edges.push({ from: nid, to: targetPro, kind: 'cross' })
      }
    }
  })

  // Agents — each has its own memory node, and every memory node joins the one Global Mind (unified ECC memory)
  const memoryCounts = new Map<AgentId, number>()
  for (const m of activeMemories) {
    const agentId = agentForMemorySource(m.source)
    if (agentId) memoryCounts.set(agentId, (memoryCounts.get(agentId) || 0) + 1)
  }

  state.agents.forEach(a => {
    const agentNodeId = `agent-${a.id}`
    const memoryNodeId = `mind-${a.id}`
    const p = presence[a.id] || 'unknown'
    const count = memoryCounts.get(a.id) || 0
    nodes.push({
      id: memoryNodeId,
      label: `${a.name} memory (${count})`,
      branch: 'agents',
      weight: 1.2,
      metaKind: 'agent-memory',
      metaId: a.id,
      detail: `${count} memories from ${a.name}, connected to the Global Mind (unified ECC memory).`,
    })
    nodes.push({
      id: agentNodeId,
      label: `${a.name} · ${p}`,
      branch: 'agents',
      weight: 1.6,
      alert: p === 'offline' || p === 'blocked',
      metaKind: 'agent',
      metaId: a.id,
      detail: `${a.name} — ${a.role} · status: ${p}`,
    })
    edges.push({ from: 'global-mind', to: memoryNodeId, kind: 'hierarchy' })
    edges.push({ from: memoryNodeId, to: agentNodeId, kind: 'cross' })
  })

  // Video slate
  CONTENT_SLATE.forEach((title, idx) => {
    const nid = `ep-${idx + 1}`
    nodes.push({
      id: nid,
      label: `ep${String(idx + 1).padStart(2, '0')} ${title}`,
      branch: 'video',
      weight: idx < 2 ? 1.25 : 0.85,
      metaKind: 'content',
      metaId: nid,
      detail: `Content slate ep${idx + 1}: ${title}${idx < 2 ? ' (published YouTube Short)' : ' (planned, Antigravity directs)'}`,
    })
    edges.push({ from: 'hub-video', to: nid, kind: 'hierarchy' })
  })
  edges.push({ from: 'ep-1', to: 'agent-antigravity', kind: 'cross' })

  // Milestones & Goals & Money year
  state.milestones.forEach(m => {
    const nid = `ms-${m.id}`
    nodes.push({
      id: nid,
      label: m.date,
      branch: 'schedule',
      weight: 0.9,
      metaKind: 'milestone',
      metaId: m.id,
      detail: `${m.date} — ${m.text}`,
    })
    edges.push({ from: 'hub-schedule', to: nid, kind: 'hierarchy' })
  })

  state.goals.forEach(g => {
    const nid = `goal-${g.id}`
    nodes.push({
      id: nid,
      label: short(g.text, 3),
      branch: 'goals',
      weight: g.done ? 0.65 : 1.05,
      metaKind: 'goal',
      metaId: g.id,
      detail: g.text,
    })
    edges.push({ from: 'hub-goals', to: nid, kind: 'hierarchy' })
  })

  nodes.push({
    id: 'money-year',
    label: `Year ${inr(state.yearGoal.target)}`,
    branch: 'money',
    weight: 1.5,
    metaKind: 'money',
    detail: `Year goal by ${state.yearGoal.deadline}: ${inr(state.yearGoal.collected)} / ${inr(state.yearGoal.target)}`,
  })
  edges.push({ from: 'hub-money', to: 'money-year', kind: 'hierarchy' })
  edges.push({ from: 'hub-money', to: 'hub-prospects', kind: 'cross' })

  return { nodes, edges }
}

/** Keep only one agent's brain path: Global Mind → its memory node → the agent, plus its memories. */
export function filterGraphForAgent(
  nodes: SphereNode[],
  edges: SphereEdge[],
  agentId: AgentId,
): { nodes: SphereNode[]; edges: SphereEdge[] } {
  const mindId = `mind-${agentId}`
  const agentNodeId = `agent-${agentId}`
  const keep = new Set<string>(['global-mind', mindId, agentNodeId])
  for (const edge of edges) {
    if (edge.from === mindId && edge.to.startsWith('mem-')) keep.add(edge.to)
    if (edge.to === mindId && edge.from.startsWith('mem-')) keep.add(edge.from)
  }
  const nextNodes = nodes.filter(n => keep.has(n.id))
  const ids = new Set(nextNodes.map(n => n.id))
  const nextEdges = edges.filter(e => ids.has(e.from) && ids.has(e.to))
  return { nodes: nextNodes, edges: nextEdges }
}
