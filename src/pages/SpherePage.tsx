import { useMemo, useState } from 'react'
import { ExternalLink, Network } from 'lucide-react'
import NeuronSphere, { type SphereNode, type SphereShape } from '@/components/NeuronSphere'
import { PageHeader, SectionHeader } from '@/components/shared/Page'
import { Button } from '@/components/ui/button'
import { useApp } from '@/context/app-context'
import { buildMindGraph } from '@/lib/graph'
import { cn } from '@/lib/utils'

const BRANCHES = ['all', 'memory', 'prospects', 'tasks', 'agents', 'video', 'schedule', 'goals', 'money']

export function SpherePage() {
  const { state, presence, openDrawer } = useApp()
  const [shape, setShape] = useState<SphereShape>('clusters')
  const [branchFilter, setBranchFilter] = useState('all')

  const { nodes: allNodes, edges: allEdges } = useMemo(() => buildMindGraph(state, presence), [state, presence])

  const filtered = useMemo(() => {
    if (branchFilter === 'all') return { nodes: allNodes, edges: allEdges }
    const nodes = allNodes.filter(n => n.branch === branchFilter)
    const ids = new Set(nodes.map(n => n.id))
    const edges = allEdges.filter(e => ids.has(e.from) && ids.has(e.to))
    return { nodes, edges }
  }, [allNodes, allEdges, branchFilter])

  const [selectedId, setSelectedId] = useState<string>('hub-memory')
  const selectedNode: SphereNode =
    filtered.nodes.find(n => n.id === selectedId) || filtered.nodes[0] || allNodes[0]

  const branchSiblings = filtered.nodes.filter(n => n.branch === selectedNode?.branch)

  const openLinkedDrawer = (node: SphereNode) => {
    if (!node.metaKind) return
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
        description="Clustered neural graph with semantic cross-links, smooth shape morphing, and click-to-inspect drawers."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {(['clusters', 'sphere', 'helix', 'orbit'] as SphereShape[]).map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setShape(s)}
                className={cn(
                  'rounded-full border px-3 py-1 font-mono text-[11px] capitalize transition-colors',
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

      {/* Branch filter pills */}
      <div className="flex flex-wrap gap-1.5">
        {BRANCHES.map(b => (
          <button
            key={b}
            type="button"
            onClick={() => setBranchFilter(b)}
            className={cn(
              'rounded-full border px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-wider transition-colors',
              branchFilter === b
                ? 'border-primary/40 bg-primary-soft text-primary'
                : 'border-line bg-surface text-muted hover:text-ink',
            )}
          >
            {b}
          </button>
        ))}
      </div>

      {/* Stage + Docked Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div
          className="relative h-[560px] overflow-hidden rounded-xl border border-line"
          style={{ background: 'radial-gradient(circle at 50% 45%, #16151c 0%, #09090d 72%)' }}
        >
          <NeuronSphere
            nodes={filtered.nodes}
            edges={filtered.edges}
            selectedId={selectedNode?.id || ''}
            shape={shape}
            onSelect={n => setSelectedId(n.id)}
          />
          <div className="pointer-events-none absolute bottom-3.5 left-4 flex flex-wrap gap-2">
            <span className="rounded-full border border-line bg-surface/85 px-2.5 py-1 font-mono text-[10.5px] text-muted backdrop-blur">
              {filtered.nodes.length} nodes · {filtered.edges.length} links
            </span>
            <span className="rounded-full border border-line bg-surface/85 px-2.5 py-1 font-mono text-[10.5px] text-muted backdrop-blur">
              drag to rotate · scroll to zoom · click node
            </span>
          </div>
        </div>

        {/* Docked Inspector */}
        <aside className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
          <SectionHeader
            title="Node Inspector"
            note={selectedNode ? `${selectedNode.branch} branch` : 'Select a node'}
            action={<Network className="size-4 text-primary" />}
          />
          {selectedNode && (
            <div className="flex flex-1 flex-col justify-between gap-4 border-t border-line p-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-[16px] font-semibold leading-snug text-ink">{selectedNode.label}</h3>
                  {selectedNode.alert && (
                    <span className="rounded-full border border-danger/30 bg-danger-soft px-2 py-0.5 font-mono text-[10px] uppercase text-danger">
                      alert
                    </span>
                  )}
                </div>
                <p className="rounded-xl border border-line bg-surface-2/60 p-3 text-[12.5px] leading-relaxed text-muted">
                  {selectedNode.detail}
                </p>
                {selectedNode.metaKind && selectedNode.metaKind !== 'agent' && selectedNode.metaKind !== 'content' && (
                  <Button size="sm" className="w-full" onClick={() => openLinkedDrawer(selectedNode)}>
                    <ExternalLink className="size-3.5" /> Open in Drawer
                  </Button>
                )}
              </div>

              <div className="space-y-2 border-t border-line pt-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                  Branch nodes ({branchSiblings.length})
                </p>
                <div className="subtle-scrollbar flex max-h-[220px] flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {branchSiblings.map(n => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setSelectedId(n.id)}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[11px] transition-colors',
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
