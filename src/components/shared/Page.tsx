import type { ReactNode } from 'react'
import NumberFlow from '@number-flow/react'
import { cn, initials } from '@/lib/utils'

export function PageHeader({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[27px]">
          {title}
        </h1>
        <p className="mt-1 max-w-[64ch] text-[12.5px] leading-5 text-muted sm:text-[13px]">{description}</p>
        {children}
      </div>
      {actions ? <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">{actions}</div> : null}
    </div>
  )
}

export function SectionHeader({
  title,
  note,
  action,
  className,
}: {
  title: string
  note?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 pb-2.5 pt-3.5', className)}>
      <div className="min-w-[140px] flex-1">
        <h2 className="section-title">{title}</h2>
        {note ? <p className="section-note mt-0.5">{note}</p> : null}
      </div>
      {action ? <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1.5">{action}</div> : null}
    </div>
  )
}

export function Avatar({
  name,
  size = 'default',
  className,
}: {
  name: string
  size?: 'sm' | 'default' | 'lg'
  className?: string
}) {
  const sizes = { sm: 'size-6 text-[9.5px]', default: 'size-8 text-[11px]', lg: 'size-10 text-[13px]' }
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface-2 font-mono font-semibold text-ink',
        sizes[size],
        className,
      )}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center px-5 py-9 text-center sm:min-h-48 sm:px-6 sm:py-10">
      <div className="mb-3 flex size-10 items-center justify-center rounded-full border border-line bg-surface-2 text-muted [&_svg]:size-4.5">
        {icon}
      </div>
      <p className="text-[13.5px] font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-[12px] leading-5 text-muted">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function KpiCell({
  label,
  value,
  prefix,
  suffix,
  foot,
  tone = 'default',
  index = 0,
  onClick,
}: {
  label: string
  value: number
  prefix?: string
  suffix?: string
  foot: string
  tone?: 'default' | 'gold' | 'danger' | 'positive'
  index?: number
  onClick?: () => void
}) {
  const tones = {
    default: 'text-ink',
    gold: 'text-primary',
    danger: 'text-danger',
    positive: 'text-positive',
  }
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'spotlight-card bui-enter relative w-full bg-surface p-3.5 text-left outline-none transition-colors hover:bg-surface-2/50 sm:p-4',
        `bui-enter-${Math.min(index + 1, 6)}`,
        onClick && 'cursor-pointer',
      )}
    >
      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</p>
      <p className={cn('mt-1.5 flex items-baseline gap-0.5 text-[24px] font-semibold leading-none tracking-[-0.045em] tabular sm:mt-2 sm:text-[27px]', tones[tone])}>
        {prefix ? <span className="text-[17px] font-medium opacity-80 sm:text-[19px]">{prefix}</span> : null}
        <NumberFlow value={value} respectMotionPreference />
        {suffix ? <span className="text-[14px] font-medium tracking-normal text-muted">{suffix}</span> : null}
      </p>
      <p className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-muted sm:mt-2 sm:block sm:truncate">{foot}</p>
    </Tag>
  )
}
