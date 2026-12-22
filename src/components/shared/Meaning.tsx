import { Info, Lightbulb, Sparkles } from 'lucide-react'
import type { NodeExplanation } from '@/lib/explain'
import { cn } from '@/lib/utils'

const SECTIONS = [
  { key: 'what', label: 'What it is', icon: Info },
  { key: 'why', label: 'Why it is here', icon: Lightbulb },
  { key: 'importance', label: 'Why it matters', icon: Sparkles },
] as const

/** Plain-language explanation card used by the Mind Sphere inspector and memory drawer. */
export function MeaningSections({
  explanation,
  className,
  compact = false,
}: {
  explanation: NodeExplanation
  className?: string
  compact?: boolean
}) {
  return (
    <div className={cn('space-y-2.5', className)}>
      {SECTIONS.map(({ key, label, icon: Icon }) => (
        <section key={key} className="rounded-xl border border-line bg-surface-2/55 p-3">
          <h4 className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-primary">
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </h4>
          <p className={cn('mt-1.5 break-words leading-relaxed text-ink [overflow-wrap:anywhere]', compact ? 'text-[12px]' : 'text-[12.5px]')}>
            {explanation[key]}
          </p>
        </section>
      ))}
    </div>
  )
}

/** Raw metadata kept collapsed so the default view stays jargon-free. */
export function TechnicalDetails({ details, className }: { details: string[]; className?: string }) {
  if (!details.length) return null
  return (
    <details className={cn('group rounded-xl border border-line bg-surface-2/35 px-3 py-2', className)}>
      <summary className="cursor-pointer select-none font-mono text-[10px] uppercase tracking-wider text-muted hover:text-ink">
        Technical details
      </summary>
      <ul className="mt-2 space-y-1 break-words font-mono text-[10.5px] text-muted [overflow-wrap:anywhere]">
        {details.map(line => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  )
}
