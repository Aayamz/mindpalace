import { useMemo, useState } from 'react'
import { ExternalLink, Network } from 'lucide-react'
import NeuronSphere, { type SphereNode, type SphereShape } from '@/components/NeuronSphere'
import { AgentIcon } from '@/components/shared/AgentIcon'
import { MeaningSections, TechnicalDetails } from '@/components/shared/Meaning'
import { PageHeader, SectionHeader } from '@/components/shared/Page'
import { Button } from '@/components/ui/button'
import { useApp } from '@/context/app-context'
import { AGENT_ORDER, agentLabel } from '@/lib/agents'
import { explainNode } from '@/lib/explain'
import { buildMindGraph, filterGraphForAgent } from '@/lib/graph'
import { cn } from '@/lib/utils'
import type { AgentId } from '@/types/domain'

const BRANCHES: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'Everything' },
  { key: 'memory', label: 'Memories' },
  { key: 'prospects', label: 'Prospects' },
  { key: 'tasks', label: 'Work' },
  { key: 'agents', label: 'Agents' },
  { key: 'video', label: 'Content' },
  { key: 'schedule', label: 'Schedule' },
  { key: 'goals', label: 'Goals' },
  { key: 'money', label: 'Money' },
]

const LEGEND: Array<{ label: string; dot: string }> = [
  { label: 'Global Mind', dot: 'size-2.5 bg-primary' },
  { label: 'Agent memory', dot: 'size-2 bg-primary/70' },
  { label: 'Agent', dot: 'size-2 bg-ink' },
  { label: 'Memory', dot: 'size-1.5 bg-ink/60' },
  { label: 'Work', dot: 'size-1.5 bg-ink/60' },
  { label: 'Prospects', dot: 'size-1.5 bg-ink/60' },
  { label: 'Needs attention', dot: 'size-2 bg-danger' },
]

export function SpherePage() {
  const { state, presence, openDrawer, sphereAgentFocus, setSphereAgentFocus } = useApp()
  const [shape, setShape] = useState<SphereShape>('clusters')
  const [branchFilter, setBranchFilter] = useState('all')

  const { nodes: allNodes, edges: allEdges } = useMemo(() => buildMindGraph(state, presence), [state, presence])

  const focused = useMemo(() => {
    if (!sphereAgentFocus) return { nodes: allNodes, edges: allEdges }
    return filterGraphForAgent(allNodes, allEdges, sphereAgentFocus)
  }, [allNodes, allEdges, sphereAgentFocus])

  const filtered = useMemo(() => {
    if (branchFilter === 'all') return focused
    const nodes = focused.nodes.filter(n => n.branch === branchFilter)
    const ids = new Set(nodes.map(n => n.id))
    const edges = focused.edges.filter(e => ids.has(e.from) && ids.has(e.to))
    return { nodes, edges }
  }, [focused, branchFilter])

  const preferredId = sphereAgentFocus ? `agent-${sphereAgentFocus}` : 'hub-memory'
  const [selection, setSelection] = useState<{ focus: AgentId | null; id: string } | null>(null)
  const candidateId = selection && selection.focus === sphereAgentFocus ? selection.id : preferredId
  const selectedNode: SphereNode =
    filtered.nodes.find(n => n.id === candidateId) ||
    filtered.nodes.find(n => n.id === preferredId) ||
    filtered.nodes[0] ||
    allNodes[0]
  const selectNode = (id: string) => setSelection({ focus: sphereAgentFocus, id })

  const branchSiblings = filtered.nodes.filter(n => n.branch === selectedNode?.branch)

  const explanation = useMemo(
    () => (selectedNode ? explainNode(selectedNode, state, presence) : null),
    [selectedNode, state, presence],
  )

  const openLinkedDrawer = (node: SphereNode) => {
    if (!node.metaKind) return
    if (node.metaKind === 'agent-memory') return
    if (node.metaKind === 'memory' && node.metaId) openDrawer({ kind: 'memory', mode: 'detail', id: node.metaId })
    else if (node.metaKind === 'approval' && node.metaId) openDrawer({ kind: 'approval', mode: 'detail', id: node.metaId })
    else if (node.metaKind === 'task' && node.metaId) openDrawer({ kind: 'task', mode: 'detail', id: node.metaId })
    else if (node.metaKind === 'prospect' && node.metaId) openDrawer({ kind: 'prospect', mode: 'detail', id: node.metaId })
    else if (node.metaKind === 'milestone' && node.metaId) openDrawer({ kind: 'milestone', mode: 'edit', id: node.metaId })
    else if (node.metaKind === 'goal' && node.metaId) openDrawer({ kind: 'goal', mode: 'edit', id: node.metaId })
    else if (node.metaKind === 'money') openDrawer({ kind: 'money', mode: 'edit' })
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Mind Sphere 2.0"
        description="A map of everything MindPalace knows. Click any dot to see what it is, why it is here, and why it matters."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {(['clusters', 'sphere', 'helix', 'orbit'] as SphereShape[]).map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setShape(s)}
                className={cn(
                  'tap-pill touch-manipulation rounded-full border px-3 font-mono text-[11px] capitalize transition-colors sm:px-3 sm:py-1',
                  shape === s
                    ? 'border-primary/50 bg-primary-soft text-primary'
                    : 'border-line bg-surface-2 text-muted hover:text-ink',
                )}
              >
                {s}
              </button>
            ))}
          </div>
        }
      />

      {/* Focus one agent's brain path */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-muted">Focus</span>
        <button
          type="button"
          onClick={() => setSphereAgentFocus(null)}
          className={cn(
            'tap-pill touch-manipulation rounded-full border px-3 font-mono text-[11px] uppercase tracking-wider transition-colors sm:px-2.5 sm:py-1 sm:text-[10.5px]',
            !sphereAgentFocus
              ? 'border-primary/40 bg-primary-soft text-primary'
              : 'border-line bg-surface text-muted hover:text-ink',
          )}
        >
          All agents
        </button>
        {AGENT_ORDER.map(id => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setBranchFilter('all')
              setSphereAgentFocus(sphereAgentFocus === id ? null : id)
            }}
            className={cn(
              'tap-pill touch-manipulation gap-1.5 rounded-full border px-3 font-mono text-[11px] uppercase tracking-wider transition-colors sm:px-2.5 sm:py-1 sm:text-[10.5px]',
              sphereAgentFocus === id
                ? 'border-primary/40 bg-primary-soft text-primary'
                : 'border-line bg-surface text-muted hover:text-ink',
            )}
          >
            <AgentIcon id={id} className="size-3" />
            {agentLabel(id)}
          </button>
        ))}
      </div>

      {/* Branch filter pills */}
      <div className="flex flex-wrap gap-1.5">
        {BRANCHES.map(b => (
          <button
            key={b.key}
            type="button"
            onClick={() => {
              setBranchFilter(b.key)
              if (b.key !== 'all') setSphereAgentFocus(null)
            }}
            className={cn(
              'tap-pill touch-manipulation rounded-full border px-3 font-mono text-[11px] uppercase tracking-wider transition-colors sm:px-2.5 sm:py-1 sm:text-[10.5px]',
              branchFilter === b.key
                ? 'border-primary/40 bg-primary-soft text-primary'
                : 'border-line bg-surface text-muted hover:text-ink',
            )}
          >
            {b.label}
          </button>
        ))}
      </div>

      {/* Stage + Docked Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div
          className="relative h-[360px] overflow-hidden rounded-xl border border-line sm:h-[480px] xl:h-[560px]"
          style={{ background: 'radial-gradient(circle at 50% 45%, #16151c 0%, #09090d 72%)' }}
        >
          <NeuronSphere
            nodes={filtered.nodes}
            edges={filtered.edges}
            selectedId={selectedNode?.id || ''}
            shape={shape}
            onSelect={n => selectNode(n.id)}
          />
          <div className="pointer-events-none absolute left-3.5 top-3.5 flex max-w-[calc(100%-1.75rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line/80 bg-surface/80 px-2.5 py-1.5 backdrop-blur">
            <span className="font-mono text-[9.5px] uppercase tracking-wider text-muted">Legend</span>
            {LEGEND.map(item => (
              <span key={item.label} className="inline-flex items-center gap-1.5 text-[10px] text-muted">
                <span className={cn('inline-block shrink-0 rounded-full', item.dot)} />
                {item.label}
              </span>
            ))}
          </div>
          <div className="pointer-events-none absolute bottom-3.5 left-4 flex flex-wrap gap-2">
            <span className="rounded-full border border-line bg-surface/85 px-2.5 py-1 font-mono text-[10.5px] text-muted backdrop-blur">
              {filtered.nodes.length} nodes · {filtered.edges.length} links
            </span>
            <span className="rounded-full border border-line bg-surface/85 px-2.5 py-1 font-mono text-[10.5px] text-muted backdrop-blur">
              <span className="sm:hidden">drag to rotate · tap a node</span>
              <span className="hidden sm:inline">drag to rotate · scroll to zoom · click node</span>
            </span>
          </div>
        </div>

        {/* Docked Inspector */}
        <aside className="flex max-h-[440px] flex-col overflow-hidden rounded-xl border border-line bg-surface xl:max-h-[560px]">
          <SectionHeader
            title="Selected"
            note={explanation?.eyebrow || 'Click any dot on the map'}
            action={<Network className="size-4 text-primary" />}
          />
          {selectedNode && explanation && (
            <div className="subtle-scrollbar flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-t border-line p-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-[16px] font-semibold leading-snug text-ink">{explanation.title}</h3>
                  {selectedNode.alert && (
                    <span className="shrink-0 rounded-full border border-danger/30 bg-danger-soft px-2 py-0.5 font-mono text-[10px] uppercase text-danger">
                      needs attention
                    </span>
                  )}
                </div>
                <MeaningSections explanation={explanation} compact />
                <TechnicalDetails details={explanation.details} />
                {selectedNode.metaKind &&
                  selectedNode.metaKind !== 'agent' &&
                  selectedNode.metaKind !== 'agent-memory' &&
                  selectedNode.metaKind !== 'content' && (
                  <Button size="sm" className="w-full" onClick={() => openLinkedDrawer(selectedNode)}>
                    <ExternalLink className="size-3.5" /> Open full record
                  </Button>
                )}
              </div>

              <div className="mt-auto space-y-2 border-t border-line pt-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                  More in this cluster ({branchSiblings.length})
                </p>
                <div className="subtle-scrollbar flex max-h-[220px] flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {branchSiblings.map(n => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => selectNode(n.id)}
                      className={cn(
                        'tap-pill touch-manipulation rounded-full border px-3 text-[11.5px] transition-colors sm:px-2.5 sm:py-1 sm:text-[11px]',
                        n.id === selectedNode.id
                          ? 'border-primary/45 bg-primary-soft text-primary'
                          : 'border-line bg-surface-2 text-muted hover:text-ink',
                      )}
                    >
                      {n.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
