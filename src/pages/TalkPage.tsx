import { useState } from 'react'
import {
  Bot,
  Brain,
  CheckCircle2,
  Clapperboard,
  Clock3,
  Code2,
  Copy,
  MessageSquare,
  Radio,
  RefreshCw,
  Send,
} from 'lucide-react'
import { Avatar, PageHeader, SectionHeader } from '@/components/shared/Page'
import { PresenceBadge } from '@/components/shared/Status'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useApp } from '@/context/app-context'
import { buildMuseBrief } from '@/lib/hubClient'
import { cn, copyText, shortTime } from '@/lib/utils'
import type { AgentId } from '@/types/domain'

const AGENT_ICON: Record<AgentId, typeof Bot> = {
  jarvis: Bot,
  antigravity: Clapperboard,
  opencode: Code2,
  instinct: Brain,
}

export function TalkPage() {
  const {
    state,
    activeAgent,
    setActiveAgent,
    presence,
    museAdapter,
    openDrawer,
    sendMessage,
    pollReplies,
    recordAgentReply,
  } = useApp()

  const [msg, setMsg] = useState('')
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({})

  const agentMessages = state.messages.filter(m => m.agent === activeAgent)

  const handleSend = async () => {
    if (!msg.trim()) return
    const text = msg.trim()
    setMsg('')
    await sendMessage(activeAgent, text)
  }

  const handleCopyMuseBrief = () => {
    const active = state.memoryEntries.filter(e => !e.deletedAt && e.status === 'active')
    const brief = buildMuseBrief(active, state.approvals)
    void copyText(brief, 'Muse brief copied — paste into Muse chat')
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Agent Talk & Muse Brief"
        description="Route tasks to Antigravity and opencode via Cloud Hub, or copy a live brief for Jarvis (Muse)."
        actions={
          <Button variant="outline" size="sm" onClick={() => openDrawer({ kind: 'hub', mode: 'edit' })}>
            <Radio className="size-3.5" /> Hub Settings
          </Button>
        }
      />

      {/* Agent Selector */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {state.agents.map(a => {
          const Icon = AGENT_ICON[a.id]
          const isSelected = activeAgent === a.id
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => setActiveAgent(a.id)}
              className={cn(
                'flex items-start justify-between gap-3 rounded-xl border p-4 text-left transition-colors',
                isSelected
                  ? 'border-primary/50 bg-surface-2'
                  : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2/50',
              )}
            >
              <div className="flex items-start gap-3">
                <Avatar name={a.name} />
                <div>
                  <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
                    <Icon className="size-3.5 text-primary" />
                    {a.name}
                  </div>
                  <p className="mt-0.5 text-[12px] text-muted">{a.role}</p>
                </div>
              </div>
              <PresenceBadge state={presence[a.id]} />
            </button>
          )
        })}
      </div>

      {/* Honest Muse / Jarvis Notice */}
      {activeAgent === 'jarvis' && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-primary/30 bg-primary-soft/60 p-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-[13px] font-semibold text-ink">
              Jarvis (Muse) mode: {museAdapter.mode === 'webhook' ? 'Webhook connected' : 'Copy-packet + paste reply'}
            </p>
            <p className="mt-0.5 text-[12px] text-muted">
              {museAdapter.mode === 'webhook'
                ? 'Cloud Hub will dispatch queued prompts to MUSE_WEBHOOK_URL.'
                : 'Muse has no public webhook configured yet. Copy the live brief below, paste into Muse chat, and paste any reply back into the thread.'}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={handleCopyMuseBrief}>
            <Copy className="size-3.5" /> Copy Brief for Muse
          </Button>
        </div>
      )}

      {/* Composer */}
      <section className="rounded-xl border border-line bg-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="size-4 text-primary" />
            <h2 className="section-title">Compose to {activeAgent}</h2>
          </div>
          {activeAgent !== 'jarvis' && (
            <Button variant="ghost" size="sm" onClick={() => void pollReplies(activeAgent)}>
              <RefreshCw className="size-3.5" /> Poll replies
            </Button>
          )}
        </div>
        <Textarea
          rows={3}
          value={msg}
          onChange={e => setMsg(e.target.value)}
          placeholder={
            activeAgent === 'jarvis'
              ? 'Draft prompt or decision update for Jarvis (Muse)…'
              : `Send instruction to ${activeAgent} via Cloud Hub…`
          }
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-muted">
            {activeAgent === 'jarvis'
              ? 'Queues locally for copy-paste into Muse'
              : 'Routes via Cloud Hub → local bridge worker'}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void copyText(msg || agentMessages[0]?.text || '', 'Copied message')}
            >
              <Copy className="size-3.5" /> Copy
            </Button>
            <Button size="sm" onClick={() => void handleSend()}>
              <Send className="size-3.5" /> {activeAgent === 'jarvis' ? 'Queue for Muse' : 'Route Message'}
            </Button>
          </div>
        </div>
      </section>

      {/* Thread History */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <SectionHeader
          title={`Thread · ${activeAgent}`}
          note={`${agentMessages.length} messages`}
        />
        <div className="divide-y divide-line border-t border-line">
          {agentMessages.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12.5px] text-muted">
              No messages routed to {activeAgent} yet.
            </div>
          ) : (
            agentMessages.map(m => (
              <div key={m.id} className="space-y-2.5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-[10px] uppercase text-ink">
                      {m.agent}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px]',
                        m.status === 'replied'
                          ? 'border-positive/25 bg-positive-soft text-positive'
                          : 'border-line bg-surface-2 text-muted',
                      )}
                    >
                      {m.status === 'replied' ? <CheckCircle2 className="size-3" /> : <Clock3 className="size-3" />}
                      {m.status}
                    </span>
                  </div>
                  <span className="font-mono text-[10.5px] text-muted">{shortTime(m.createdAt)}</span>
                </div>
                <p className="text-[13px] leading-relaxed text-ink">{m.text}</p>
                {m.reply ? (
                  <div className="rounded-lg border border-line bg-surface-2/70 p-3 text-[12.5px] text-muted">
                    <span className="font-mono text-[10px] uppercase text-primary">Reply · </span>
                    {m.reply}
                  </div>
                ) : activeAgent === 'jarvis' ? (
                  <div className="flex gap-2 pt-1">
                    <input
                      value={replyDrafts[m.id] ?? ''}
                      onChange={e => setReplyDrafts(d => ({ ...d, [m.id]: e.target.value }))}
                      placeholder="Paste Muse reply here…"
                      className="h-8 flex-1 rounded-lg border border-line bg-surface-2 px-3 text-[12px] text-ink outline-none focus:border-primary/50"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const r = replyDrafts[m.id] || ''
                        if (!r.trim()) return
                        recordAgentReply(m.id, r)
                        setReplyDrafts(d => ({ ...d, [m.id]: '' }))
                      }}
                    >
                      Save Reply
                    </Button>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  )
}
