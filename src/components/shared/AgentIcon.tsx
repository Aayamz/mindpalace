import { Bot, Brain, Clapperboard, Code2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AgentId } from '@/types/domain'

const ICONS: Record<AgentId, typeof Bot> = {
  jarvis: Bot,
  instinct: Brain,
  antigravity: Clapperboard,
  opencode: Code2,
}

/** One consistent icon per agent across the dashboard. */
export function AgentIcon({ id, className }: { id: AgentId; className?: string }) {
  const Icon = ICONS[id]
  return <Icon className={cn('size-3.5 shrink-0', className)} aria-hidden="true" />
}
