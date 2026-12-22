import { SEED } from '@/lib/data'
import type {
  ApprovalItem,
  Goal,
  MemoryEntry,
  Milestone,
  MindPalaceState,
  Prospect,
  Task,
  TaskColumn,
} from '@/types/domain'

const isoNow = () => new Date().toISOString()

function normalizeIso(raw: string | undefined): string {
  if (!raw) return isoNow()
  const parsed = Date.parse(raw)
  return Number.isNaN(parsed) ? isoNow() : new Date(parsed).toISOString()
}

function mapLegacyTaskColumn(t: { done?: boolean; when?: string; text?: string }): TaskColumn {
  if (t.done) return 'done'
  const lower = `${t.text || ''} ${t.when || ''}`.toLowerCase()
  if (lower.includes('approve') || lower.includes('decision') || lower.includes('pending')) return 'approval'
  if (lower.includes('today') || lower.includes('22 dec') || lower.includes('10pm') || lower.includes('7–10pm')) return 'active'
  return 'queued'
}

export function createInitialState(): MindPalaceState {
  const now = isoNow()
  const approvals: ApprovalItem[] = [
    {
      id: 'apr_batch1',
      title: 'Outreach Batch 1 (Anand, eBuddha, Satyadhi, Gurukul, Adverseify)',
      channel: 'email',
      targetRef: 'p21',
      draftText:
        'Hi — I build custom operations dashboards (fixed 2-week scope, staging on day 4) and short-form motion packs for small teams. Want a 10-minute look at a working sample for your team? Reply "yes" and I will share a link.',
      status: 'pending',
      approvedAt: null,
      updatedAt: now,
    },
    {
      id: 'apr_li_wed',
      title: 'LinkedIn Wed 23 — SX Tracker workspace proof',
      channel: 'linkedin',
      targetRef: null,
      draftText:
        'Built an operations tracker for student feedback & grievances using React, TypeScript, and a monochrome design system.\n\nDemo runs on sample data only. Key lesson: separate calm data tables from high-contrast attention states.\n\nLink in first comment.',
      status: 'pending',
      approvedAt: null,
      updatedAt: now,
    },
    {
      id: 'apr_li_thu',
      title: 'LinkedIn Thu 24 — 4-box napkin rule',
      channel: 'linkedin',
      targetRef: null,
      draftText:
        'Automating a messy process does not save time — it just makes the mess happen faster.\n\nBefore opening n8n or writing an agent prompt, draw four boxes: Input → Rule → Action → Done.\n\nAutomate the prep. Keep the human approval.',
      status: 'pending',
      approvedAt: null,
      updatedAt: now,
    },
  ]

  const memoryEntries: MemoryEntry[] = SEED.memoryEntries.map(e => ({
    id: e.id,
    source: e.source,
    scope: e.scope,
    text: e.text,
    confidence: e.confidence,
    status: 'active',
    trust: 'unreviewed',
    supersededBy: null,
    updatedAt: normalizeIso(e.updatedAt),
    deletedAt: null,
  }))

  const tasks: Task[] = SEED.tasks.map((t, idx) => ({
    id: t.id,
    text: t.text,
    when: t.when,
    done: t.done,
    column: mapLegacyTaskColumn(t),
    priority: idx < 4 ? 'high' : idx < 10 ? 'medium' : 'low',
    owner: t.text.toLowerCase().includes('v5') ? 'antigravity' : t.text.toLowerCase().includes('api') ? 'opencode' : 'aayam',
    approvalId: t.id === 't2' ? 'apr_batch1' : t.id === 't4' ? 'apr_li_wed' : t.id === 't5' ? 'apr_li_thu' : null,
  }))

  const prospects: Prospect[] = SEED.prospects.map(p => ({ ...p }))
  const milestones: Milestone[] = SEED.milestones.map(m => ({ ...m }))
  const goals: Goal[] = SEED.goals.map(g => ({ ...g }))

  return {
    money: { ...SEED.money },
    yearGoal: { ...SEED.yearGoal },
    prospects,
    tasks,
    milestones,
    goals,
    approvals,
    agents: [
      { id: 'jarvis', name: 'Muse', role: 'sell · ops · memory owner', transport: 'hub' },
      { id: 'instinct', name: 'Instinct', role: 'memory · pattern recognition', transport: 'hub' },
      { id: 'antigravity', name: 'Antigravity', role: 'creative director · video', transport: 'hub' },
      { id: 'opencode', name: 'OpenCode', role: 'code · local ECC', transport: 'hub' },
    ],
    messages: [],
    memoryEntries,
    tombstones: { prospects: [], tasks: [], milestones: [], goals: [], approvals: [] },
    memoryPolicy: {
      approvalBeforeShare: true,
      projectScoped: true,
      lastSync: null,
    },
  }
}

export function hydrateState(raw: unknown): MindPalaceState {
  const base = createInitialState()
  if (!raw || typeof raw !== 'object') return base
  const saved = raw as Partial<MindPalaceState>
  const tombstones = {
    prospects: saved.tombstones?.prospects ?? [],
    tasks: saved.tombstones?.tasks ?? [],
    milestones: saved.tombstones?.milestones ?? [],
    goals: saved.tombstones?.goals ?? [],
    approvals: saved.tombstones?.approvals ?? [],
  }

  const mergeCollection = <T extends { id: string }>(
    savedList: T[] | undefined,
    seedList: T[],
    deletedIds: string[],
  ): T[] => {
    const blocked = new Set(deletedIds)
    const cleanSaved = (savedList ?? []).filter(item => !blocked.has(item.id))
    const seen = new Set(cleanSaved.map(item => item.id))
    const missingSeed = seedList.filter(item => !seen.has(item.id) && !blocked.has(item.id))
    return [...cleanSaved, ...missingSeed]
  }

  const savedMem = Array.isArray(saved.memoryEntries) ? saved.memoryEntries : []
  const normalizedSavedMem: MemoryEntry[] = savedMem.map(e => ({
    ...e,
    status: e.status ?? 'active',
    trust: e.trust ?? 'unreviewed',
    updatedAt: normalizeIso(e.updatedAt),
    deletedAt: e.deletedAt ?? null,
  }))
  const mergedMemory = mergeMemoryEntries(base.memoryEntries, normalizedSavedMem)

  const savedTasks = (saved.tasks ?? []).map(t => ({
    ...t,
    column: t.column ?? mapLegacyTaskColumn(t),
    priority: t.priority ?? 'medium',
    owner: t.owner ?? 'aayam',
  }))

  return {
    money: saved.money ?? base.money,
    yearGoal: saved.yearGoal ?? base.yearGoal,
    prospects: mergeCollection(saved.prospects, base.prospects, tombstones.prospects),
    tasks: mergeCollection(savedTasks, base.tasks, tombstones.tasks),
    milestones: mergeCollection(saved.milestones, base.milestones, tombstones.milestones),
    goals: mergeCollection(saved.goals, base.goals, tombstones.goals),
    approvals: mergeCollection(saved.approvals, base.approvals, tombstones.approvals),
    agents: base.agents,
    messages: Array.isArray(saved.messages) ? saved.messages : [],
    memoryEntries: mergedMemory,
    tombstones,
    memoryPolicy: {
      approvalBeforeShare: saved.memoryPolicy?.approvalBeforeShare ?? true,
      projectScoped: saved.memoryPolicy?.projectScoped ?? true,
      lastSync:
        saved.memoryPolicy?.lastSync && saved.memoryPolicy.lastSync !== 'never'
          ? saved.memoryPolicy.lastSync
          : null,
    },
  }
}

export function mergeMemoryEntries(local: MemoryEntry[], incoming: MemoryEntry[]): MemoryEntry[] {
  const byId = new Map<string, MemoryEntry>()
  for (const e of local) byId.set(e.id, e)
  for (const raw of incoming) {
    if (!raw?.id || !raw?.text) continue
    const normalized: MemoryEntry = {
      id: raw.id,
      source: raw.source || 'unknown',
      scope: ['global', 'project', 'selling', 'video', 'code'].includes(raw.scope) ? raw.scope : 'global',
      text: raw.text,
      confidence: Math.max(0, Math.min(1, Number(raw.confidence ?? 0.85))),
      status: raw.status ?? 'active',
      trust: raw.trust ?? 'unreviewed',
      supersededBy: raw.supersededBy ?? null,
      updatedAt: normalizeIso(raw.updatedAt),
      deletedAt: raw.deletedAt ?? null,
    }
    const existing = byId.get(normalized.id)
    if (!existing || Date.parse(normalized.updatedAt) >= Date.parse(existing.updatedAt)) {
      byId.set(normalized.id, normalized)
    }
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}
