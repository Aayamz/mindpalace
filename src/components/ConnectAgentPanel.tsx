import { useState } from 'react'
import { Check, Copy, KeyRound, Terminal } from 'lucide-react'
import { useApp } from '@/context/app-context'
import { AGENT_ORDER, agentConnection, agentLabel, agentMemoryCount } from '@/lib/agents'
import { CONNECT_COMMANDS, connectPromptFor } from '@/lib/connectPrompt'
import { AgentIcon } from '@/components/shared/AgentIcon'
import { HubStatusBadge, PresenceBadge } from '@/components/shared/Status'
import { Button } from '@/components/ui/button'
import { copyText, formatRelativeTime } from '@/lib/utils'
import type { AgentId } from '@/types/domain'

/**
 * Connect-an-agent panel: live status, memory count, token state, and a
 * copyable setup prompt per agent. Tokens are never embedded — only a
 * placeholder is copied, so the panel is safe to show on screen.
 */
export function ConnectAgentPanel() {
  const { state, presence, heartbeats, hubStatus, hubUrl, hubToken } = useApp()
  const [copied, setCopied] = useState<AgentId | null>(null)

  const copyPrompt = (id: AgentId) => {
    void copyText(connectPromptFor(id, hubUrl), `${agentLabel(id)} connect prompt copied`)
    setCopied(id)
    window.setTimeout(() => setCopied(prev => (prev === id ? null : prev)), 1800)
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-line bg-surface-2/60 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
            <KeyRound className="size-3.5 text-primary" /> Connect an agent
          </p>
          <HubStatusBadge kind={hubStatus.kind} />
        </div>
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
          Copy a setup prompt and paste it into the agent’s chat on its own PC. The prompt only has a token
          placeholder — real tokens stay private. This browser’s Hub token: {hubToken ? 'set' : 'not set'}.
        </p>
      </div>

      <div className="space-y-2">
        {AGENT_ORDER.map(id => {
          const connection = agentConnection(id, presence, heartbeats)
          const count = agentMemoryCount(state.memoryEntries, id)
          const lastSeen = heartbeats[id]
          return (
            <div key={id} className="rounded-xl border border-line bg-surface-2/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <AgentIcon id={id} className="text-primary" /> {agentLabel(id)}
                </span>
                <PresenceBadge state={presence[id]} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-muted">
                <span>
                  {count} {count === 1 ? 'memory' : 'memories'}
                </span>
                <span>Token: {connection === 'never' ? 'not seen yet' : 'working'}</span>
                <span>{lastSeen ? `Last seen ${formatRelativeTime(lastSeen)}` : 'No heartbeat yet'}</span>
              </div>
              <Button variant="outline" size="sm" className="mt-2.5 w-full" onClick={() => copyPrompt(id)}>
                {copied === id ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copied === id ? 'Copied' : `Copy ${agentLabel(id)} connect prompt`}
              </Button>
            </div>
          )
        })}
      </div>

      <div className="rounded-xl border border-line bg-surface-2/60 p-3.5">
        <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-ink">
          <Terminal className="size-3.5 text-primary" /> Cheat sheet (run from the repo root)
        </p>
        <ul className="space-y-2">
          {CONNECT_COMMANDS.map(item => (
            <li key={item.command} className="space-y-0.5">
              <div className="flex items-start justify-between gap-2">
                <code className="break-all font-mono text-[11px] text-ink">{item.command}</code>
                <button
                  type="button"
                  aria-label={`Copy ${item.command}`}
                  onClick={() => void copyText(item.command, 'Command copied')}
                  className="shrink-0 rounded p-1 text-muted transition-colors hover:bg-surface-3 hover:text-ink"
                >
                  <Copy className="size-3" />
                </button>
              </div>
              <p className="text-[11px] text-muted">{item.description}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
