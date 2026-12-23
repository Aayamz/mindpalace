import { useMemo, useState } from 'react'
import { Plus, Search, Users } from 'lucide-react'
import { EntityContextMenu } from '@/components/EntityContextMenu'
import { EmptyState, PageHeader } from '@/components/shared/Page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useApp } from '@/context/app-context'
import { cn } from '@/lib/utils'

export function ProspectsPage() {
  const { state, openDrawer } = useApp()
  const [query, setQuery] = useState('')
  const [offerFilter, setOfferFilter] = useState<'all' | 'dashboard' | 'motion' | 'both'>('all')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return state.prospects
      .filter(p => (offerFilter === 'all' ? true : p.offer === offerFilter))
      .filter(p => (!q ? true : `${p.name} ${p.tag} ${p.status} ${p.offer}`.toLowerCase().includes(q)))
      .sort((a, b) => b.score - a.score)
  }, [state.prospects, query, offerFilter])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Prospects · Sellbird + ECC"
        description="40 scored prospects. Verification via Reoon + exact-word approval stays required before sending."
        actions={
          <Button size="sm" onClick={() => openDrawer({ kind: 'prospect', mode: 'new' })}>
            <Plus className="size-3.5" /> Add Prospect
          </Button>
        }
      />

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
          <Input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search clinic, coaching, agency, city…"
            className="pl-8"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'dashboard', 'motion', 'both'] as const).map(o => (
            <button
              key={o}
              type="button"
              onClick={() => setOfferFilter(o)}
              className={cn(
                'tap-pill touch-manipulation rounded-full border px-3 font-mono text-[11px] uppercase transition-colors sm:px-2.5 sm:py-1 sm:text-[10.5px]',
                offerFilter === o
                  ? 'border-primary/40 bg-primary-soft text-primary'
                  : 'border-line bg-surface-2 text-muted hover:text-ink',
              )}
            >
              {o}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title="No prospects match"
            description="Try clearing the search query or offer filter."
          />
        ) : (
          <div className="divide-y divide-line">
            {filtered.map(p => (
              <EntityContextMenu key={p.id} entity={{ kind: 'prospect', item: p }}>
                <div
                  onClick={() => openDrawer({ kind: 'prospect', mode: 'detail', id: p.id })}
                  className="flex min-h-14 cursor-pointer touch-manipulation items-center justify-between gap-3 px-3.5 py-3 transition-colors hover:bg-surface-2/60 sm:min-h-0 sm:gap-4 sm:px-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-ink">{p.name}</span>
                      <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-[10px] text-muted">
                        {p.tag}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted">
                      {p.offer} · {p.status}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular',
                        p.score >= 70
                          ? 'border-primary/40 bg-primary-soft text-primary'
                          : 'border-line bg-surface-2 text-ink',
                      )}
                    >
                      {p.score}
                    </span>
                  </div>
                </div>
              </EntityContextMenu>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
