import { useEffect, useMemo, useRef, useState } from 'react'
import NumberFlow from '@number-flow/react'
import { toast, Toaster } from 'sonner'
import { Command, ShieldCheck, Download, Upload, RotateCcw, Plus, Pencil, X, Copy, Send, Target, Wallet, AlertTriangle, Users, ListTodo, CalendarDays, MessageSquare, Tag, Brain, Radio, Network, CircleDot, RefreshCw, Bot, Clapperboard, Code2, CheckCircle2, Clock3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import NeuronSphere, { type SphereNode, type SphereShape } from '@/components/NeuronSphere'
import { SEED, migrate, type State, type AgentId } from '@/lib/data'
import { inr, uid } from '@/lib/utils'

const KEY = 'aayam-command-center-v2'
function load(): State {
  try { return migrate(JSON.parse(localStorage.getItem(KEY) || 'null')) } catch { return structuredClone(SEED) }
}
type Edit = { kind: 'prospect' | 'task' | 'milestone' | 'goal'; id?: string } | { kind: 'money' } | null
const AGENT_ICON = { jarvis: Bot, antigravity: Clapperboard, opencode: Code2 } as const
const TOKEN_KEY = 'aayam-bridge-token'
// An https page (Vercel) cannot call http://127.0.0.1 — browsers block it as
// mixed content / private-network access, so the bridge looks "offline" even
// when the terminal is running. From https the endpoint must be an https
// tunnel URL (see bridge start-with-tunnel scripts). http://127.0.0.1 only
// works when the dashboard itself is opened from localhost.
export const isMixedContentBlocked = (endpoint: string) =>
  typeof location !== 'undefined' && location.protocol === 'https:' && /^http:\/\//i.test(endpoint.trim())
export const STEPS = '1) On your PC run start-with-tunnel in the bridge folder 2) Paste the https://…tunnelmole.net URL it prints as the shared endpoint + token from token.txt 3) Hit Presence, then Sync.'
export const MIXED_MSG = 'Blocked by the browser, not offline: this dashboard is https (Vercel) and the bridge endpoint is http://127.0.0.1 — browsers refuse that (mixed content). Run start-with-tunnel on your PC and paste the https://…tunnelmole.net URL it prints as the endpoint, plus the token from token.txt.'

export default function App() {
  const [state, setState] = useState<State>(load)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [edit, setEdit] = useState<Edit>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')
  const [agent, setAgent] = useState<AgentId>('jarvis')
  const [presence, setPresence] = useState<Record<string, 'unknown' | 'checking' | 'online' | 'offline' | 'blocked' | 'queue'>>({ jarvis: 'queue', antigravity: 'unknown', opencode: 'unknown' })
  const [shape, setShape] = useState<SphereShape>('sphere')
  const [selected, setSelected] = useState<SphereNode | null>(null)
  const [memText, setMemText] = useState('')
  const [bridgeToken, setBridgeToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '')
  // ONE shared bridge endpoint for all agents. Migrate any https endpoint
  // previously pasted per-agent; ignore old http://127.0.0.1 defaults.
  const [bridgeEndpoint, setBridgeEndpoint] = useState(() => {
    const saved = localStorage.getItem('aayam-bridge-endpoint') || ''
    if (/^https:\/\//i.test(saved)) return saved
    try { const st = JSON.parse(localStorage.getItem(KEY) || 'null')
      return st?.agents?.find((a: { endpoint?: string }) => /^https:\/\//i.test(a.endpoint || ''))?.endpoint || '' } catch { return '' }
  })
  const setSharedEndpoint = (v: string) => {
    const ep = v.trim(); setBridgeEndpoint(ep); localStorage.setItem('aayam-bridge-endpoint', ep)
    setState(s => ({ ...s, agents: s.agents.map(a => ({ ...a, endpoint: ep, transport: ep ? 'bridge' as const : 'queue' as const })) }))
  }
  const [syncStatus, setSyncStatus] = useState<{ kind: 'idle' | 'syncing' | 'ok' | 'error'; msg: string }>({ kind: 'idle', msg: '' })
  const authHeaders = (): Record<string,string> => bridgeToken ? { authorization: `Bearer ${bridgeToken}` } : {}
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)) }, [state])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmdOpen(o => !o) }
    }
    addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey)
  }, [])

  const open = state.tasks.filter(t => !t.done)
  const pct = Math.min(100, state.money.target ? state.money.collected / state.money.target * 100 : 0)
  const queued = state.messages.filter(m => m.status === 'queued').length

  const nodes: SphereNode[] = useMemo(() => {
    const short = (t: string, n = 3) => t.replace(/[^\w₹%+./— -]/g, '').split(/\s+/).slice(0, n).join(' ')
    return [
    { id: 'hub-memory', label: `memory ${state.memoryEntries.length}`, branch: 'memory', weight: 2, detail: `${state.memoryEntries.length} memory entries — click a memory node for the full entry. Sources: ${[...new Set(state.memoryEntries.map(e => e.source))].join(', ')}` },
    { id: 'hub-prospects', label: `prospects ${state.prospects.length}`, branch: 'prospects', weight: 2, detail: `${state.prospects.length} top prospects shown (40 in Sellbird, 15 drafts, 0 sent, 0 verified)` },
    { id: 'hub-tasks', label: `tasks ${open.length} open`, branch: 'tasks', weight: 2, detail: `${open.length} open tasks. Next: ${open[0]?.text || 'all clear'}` },
    { id: 'hub-schedule', label: `schedule ${state.milestones.length}`, branch: 'schedule', weight: 2, detail: `Schedule to 10 Jan — ${state.milestones.length} milestones` },
    { id: 'hub-goals', label: `goals ${state.goals.length}`, branch: 'goals', weight: 2, detail: state.goals.map(g => g.text).join(' · ') },
    { id: 'money-target', label: inr(state.money.target), branch: 'money', weight: 1.6, detail: `${state.money.note} · by ${state.money.deadline} · collected ${inr(state.money.collected)}` },
    { id: 'money-year', label: '₹10L', branch: 'money', detail: `Year goal by ${state.yearGoal.deadline} · collected ${inr(state.yearGoal.collected)}` },
    ...state.memoryEntries.map(e => ({ id: `mem-${e.id}`, label: `${e.source}: ${short(e.text)}`, branch: 'memory', weight: 0.7 + e.confidence * 0.6, detail: `[${e.source} · ${e.scope} · ${Math.round(e.confidence * 100)}%] ${e.text}` })),
    ...state.prospects.map(p => ({ id: `prospect-${p.id}`, label: `${p.name.split(' ')[0]} ${p.score}`, branch: 'prospects', weight: 0.6 + p.score / 70, detail: `${p.name} · ${p.tag} · score ${p.score} · ${p.offer} · ${p.status}` })),
    ...state.tasks.map(t => ({ id: `task-${t.id}`, label: short(t.text, 2), branch: 'tasks', weight: t.done ? 0.6 : 1.1, detail: `${t.done ? '✓ done' : 'open'} · ${t.when} — ${t.text}` })),
    ...state.milestones.map(m => ({ id: `mile-${m.id}`, label: m.date, branch: 'schedule', detail: `${m.date} — ${m.text}` })),
    ...state.goals.map(g => ({ id: `goal-${g.id}`, label: short(g.text, 2), branch: 'goals', detail: g.text })),
    { id: 'hub-content', label: 'content 16 eps', branch: 'content', weight: 2, detail: '16-episode slate, 3/week Tue/Wed/Thu, one render three platforms. ep01 HyperFrames + ep02 GSAP published.' },
    ...['HyperFrames ✓','GSAP ✓','Supabase','Next+Vercel','llama.cpp','Remotion','Agents','Astro','SX Tracker','U& app','AURIC PRO','Services promo','Tutor matching','Parent updates','Agency reporting','Clinic follow-ups'].map((t, i) => ({ id: `ep-${i + 1}`, label: `ep${String(i + 1).padStart(2, '0')} ${t}`, branch: 'content', detail: `Content slate ep${i + 1}: ${t}${i < 2 ? ' — published YouTube Short' : ' — planned, Antigravity directs'}` })),
    { id: 'content-linkedin', label: 'LinkedIn', branch: 'content', detail: 'ep01 scheduled Tue 9am, first comment 9:10. Wed/Thu drafts await approval.' },
    { id: 'agent-antigravity', label: `Antigravity ${presence.antigravity || 'unknown'}`, branch: 'agents', detail: `Creative director, video lane · bridge: ${presence.antigravity || 'unknown'}` },
    { id: 'agent-jarvis', label: 'Jarvis queue', branch: 'agents', detail: 'Sell, ops, memory owner · queue + copy (no live backend yet)' },
    { id: 'agent-opencode', label: `opencode ${presence.opencode || 'unknown'}`, branch: 'agents', detail: `Code, local ECC · bridge: ${presence.opencode || 'unknown'}` },
    { id: 'sellbird', label: 'Sellbird 40', branch: 'prospects', detail: '40 imported, 15 drafts, 0 sent, 0 verified' },
    { id: 'gym', label: 'gym 7–10', branch: 'schedule', detail: 'Blocked daily 7–10pm' },
    ]
  }, [state, presence])
  const sel = selected && nodes.find(n => n.id === selected.id) ? selected : nodes[0]
  const branchNodes = nodes.filter(n => n.branch === sel.branch)

  const download = (name: string, obj: unknown) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }))
    a.download = name; a.click()
  }
  const exportJson = () => { download('command-center-data.json', state); toast.success('Exported JSON') }
  const exportMemory = () => { download('memory-packet.json', { entries: state.memoryEntries, exportedAt: new Date().toISOString() }); toast.success('Memory packet exported — feed it to ECC / opencode / Antigravity') }
  const importJson = async (f: File) => {
    try {
      const parsed = JSON.parse(await f.text())
      if (Array.isArray(parsed.entries)) {
        setState(s => ({ ...s, memoryEntries: [...s.memoryEntries.filter(e => !parsed.entries.some((x: { id: string }) => x.id === e.id)), ...parsed.entries],
          memoryPolicy: { ...s.memoryPolicy, lastSync: new Date().toLocaleString('en-IN') } }))
        toast.success(`Memory packet merged: ${parsed.entries.length} entries`)
      } else { setState(migrate(parsed)); toast.success('Imported') }
    } catch { toast.error('Import failed — invalid JSON') }
  }
  const reset = () => { setState(structuredClone(SEED)); toast('Reset to seed data') }

  const checkPresence = async (quiet = false) => {
    // Real reachability only: green requires a live /health 200 from the
    // shared bridge endpoint. No endpoint / blocked / unreachable = not green.
    if (!bridgeEndpoint) {
      setPresence({ jarvis: 'queue', antigravity: 'unknown', opencode: 'unknown' })
      if (!quiet) toast.error('No bridge endpoint set — agents cannot be online. ' + STEPS, { duration: 14000 })
      return
    }
    if (isMixedContentBlocked(bridgeEndpoint)) {
      setPresence({ jarvis: 'queue', antigravity: 'blocked', opencode: 'blocked' })
      if (!quiet) toast.error(MIXED_MSG, { duration: 14000 })
      return
    }
    setPresence(p => ({ ...p, antigravity: 'checking', opencode: 'checking' }))
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 3500)
      const r = await fetch(`${bridgeEndpoint.replace(/\/$/, '')}/health`, { signal: ctl.signal }); clearTimeout(to)
      const st = r.ok ? 'online' as const : 'offline' as const
      setPresence({ jarvis: 'queue', antigravity: st, opencode: st })
      if (!quiet) toast(r.ok ? 'Bridge online — Antigravity + opencode reachable' : 'Bridge answered but not healthy')
    } catch {
      setPresence({ jarvis: 'queue', antigravity: 'offline', opencode: 'offline' })
      if (!quiet) toast.error('Bridge unreachable — tunnel/PC offline or URL changed on restart. ' + STEPS, { duration: 14000 })
    }
  }
  useEffect(() => { checkPresence(true); const i = setInterval(() => checkPresence(true), 30000); return () => clearInterval(i) }, [bridgeEndpoint])

  const sendMessage = async () => {
    if (!msg.trim()) return
    const cfg = state.agents.find(a => a.id === agent)!
    const m = { id: uid(), agent, text: msg.trim(), status: 'queued' as const, createdAt: new Date().toISOString() }
    setMsg('')
    if (bridgeEndpoint && agent !== 'jarvis') {
      try {
        const r = await fetch(`${bridgeEndpoint.replace(/\/$/, '')}/api/v1/messages`, {
          method: 'POST', headers: { 'content-type': 'application/json', ...authHeaders() }, body: JSON.stringify(m) })
        if (!r.ok) throw new Error(String(r.status))
        setState(s => ({ ...s, messages: [{ ...m, status: 'sent' as const }, ...s.messages] }))
        toast.success(`Routed to ${cfg.name} via bridge`); return
      } catch (e) { toast.error(isMixedContentBlocked(bridgeEndpoint) ? MIXED_MSG : String(e).includes('401') ? 'Bridge rejected the token — paste the token from token.txt in the bridge folder below.' : `${cfg.name} unreachable — queued locally, sends when system is open`, { duration: 10000 }) }
    } else toast.success(`Queued for ${cfg.name} — copy into chat or start the bridge`)
    setState(s => ({ ...s, messages: [m, ...s.messages] }))
  }
  const pollReplies = async () => {
    if (!bridgeEndpoint) return toast.error('No shared bridge endpoint set. ' + STEPS, { duration: 14000 })
    try {
      const r = await fetch(`${bridgeEndpoint.replace(/\/$/, '')}/api/v1/messages?agent=${agent}`, { headers: authHeaders() })
      if (!r.ok) throw new Error(String(r.status))
      const d = await r.json()
      setState(s => ({ ...s, messages: s.messages.map(m => {
        const hit = (d.messages || []).find((x: { id: string }) => x.id === m.id)
        return hit?.reply ? { ...m, status: 'replied' as const, reply: hit.reply } : m }) }))
      toast.success('Replies synced')
    } catch { toast.error(isMixedContentBlocked(bridgeEndpoint) ? MIXED_MSG : 'Bridge unreachable — is the bridge + tunnel running on your PC?', { duration: 10000 }) }
  }
  const syncMemory = async () => {
    if (!bridgeEndpoint) {
      const msg = 'Not synced — no shared bridge endpoint set. ' + STEPS
      setSyncStatus({ kind: 'error', msg }); toast.error(msg, { duration: 14000 }); return
    }
    const cfg = { endpoint: bridgeEndpoint }
    if (isMixedContentBlocked(bridgeEndpoint)) {
      // Every endpoint is http:// while this page is https:// — the browser
      // will refuse the call, so do not even try and never claim success.
      setPresence({ jarvis: 'queue', antigravity: 'blocked', opencode: 'blocked' })
      const msg = 'Not synced — blocked by the browser (mixed content): https dashboard cannot call http://127.0.0.1. ' + STEPS + ' Nothing was sent and last-sync was not updated.'
      setSyncStatus({ kind: 'error', msg }); toast.error(msg, { duration: 16000 }); return
    }
    setSyncStatus({ kind: 'syncing', msg: `Syncing with ${cfg.endpoint}…` })
    try {
      const base = cfg.endpoint.replace(/\/$/, '')
      const g = await fetch(`${base}/api/v1/memory`, { headers: authHeaders() })
      if (!g.ok) throw new Error(g.status === 401 ? '401' : `pull ${g.status}`)
      const d = await g.json()
      const remote: typeof state.memoryEntries = d.entries || d.memory || []
      const added = remote.filter(e => e?.id && !state.memoryEntries.some(x => x.id === e.id))
      const merged = [...added, ...state.memoryEntries]
      const r = await fetch(`${base}/api/v1/memory/sync`, {
        method: 'POST', headers: { 'content-type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ entries: merged }) })
      if (!r.ok) throw new Error(r.status === 401 ? '401' : `push ${r.status}`)
      // Only a real pull+push success updates lastSync.
      const when = new Date().toLocaleString('en-IN')
      setState(s => ({ ...s, memoryEntries: merged, memoryPolicy: { ...s.memoryPolicy, lastSync: when } }))
      const msg = added.length
        ? `Synced — ${added.length} new ${added.length === 1 ? 'entry' : 'entries'} populated from bridge, ${merged.length} total.`
        : `Connected and synced — bridge had 0 new entries, so nothing new populated. ${merged.length} entries total, all shown below. New entries appear here after Antigravity/opencode/Jarvis write to the bridge.`
      setPresence({ jarvis: 'queue', antigravity: 'online', opencode: 'online' }); setSyncStatus({ kind: 'ok', msg }); toast.success(msg, { duration: 10000 })
    } catch (e) {
      const msg = String(e).includes('401')
        ? 'Not synced — bridge rejected the token. Paste the token from token.txt (bridge folder) in the Talk panel, then Sync again. Last-sync not updated.'
        : 'Not synced — bridge unreachable. Check start-with-tunnel is still running on your PC and the https endpoint matches the URL it printed (it changes on restart). Last-sync not updated.'
      setSyncStatus({ kind: 'error', msg }); toast.error(msg, { duration: 14000 })
    }
  }

  const startEdit = (e: Exclude<Edit, null>) => {
    setEdit(e)
    if (e.kind === 'money') setForm({ collected: String(state.money.collected), target: String(state.money.target), yearCollected: String(state.yearGoal.collected) })
    else if (e.kind === 'prospect') { const p = state.prospects.find(x => x.id === e.id); setForm(p ? { name: p.name, tag: p.tag, score: String(p.score), status: p.status, offer: p.offer } : { name: '', tag: '', score: '50', status: 'new', offer: 'dashboard' }) }
    else if (e.kind === 'task') { const t = state.tasks.find(x => x.id === e.id); setForm(t ? { text: t.text, when: t.when } : { text: '', when: 'today' }) }
    else if (e.kind === 'milestone') { const m = state.milestones.find(x => x.id === e.id); setForm(m ? { date: m.date, text: m.text } : { date: '', text: '' }) }
    else { const g = state.goals.find(x => x.id === e.id); setForm(g ? { text: g.text } : { text: '' }) }
  }
  const saveEdit = () => {
    if (!edit) return
    setState(s => {
      const n = structuredClone(s)
      if (edit.kind === 'money') { n.money.collected = Number(form.collected) || 0; n.money.target = Number(form.target) || n.money.target; n.yearGoal.collected = Number(form.yearCollected) || 0 }
      else if (edit.kind === 'prospect') { const d = { name: form.name, tag: form.tag, score: Number(form.score) || 0, status: form.status, offer: form.offer }
        if (edit.id) Object.assign(n.prospects.find(x => x.id === edit.id)!, d); else n.prospects.push({ id: uid(), ...d }) }
      else if (edit.kind === 'task') { if (edit.id) Object.assign(n.tasks.find(x => x.id === edit.id)!, { text: form.text, when: form.when }); else n.tasks.push({ id: uid(), text: form.text, when: form.when, done: false }) }
      else if (edit.kind === 'milestone') { if (edit.id) Object.assign(n.milestones.find(x => x.id === edit.id)!, { date: form.date, text: form.text }); else n.milestones.push({ id: uid(), date: form.date, text: form.text }) }
      else { if (edit.id) Object.assign(n.goals.find(x => x.id === edit.id)!, { text: form.text }); else n.goals.push({ id: uid(), text: form.text, done: false }) }
      return n
    }); setEdit(null); toast.success('Saved')
  }
  const del = (coll: 'prospects' | 'tasks' | 'milestones' | 'goals', id: string) =>
    setState(s => ({ ...s, [coll]: (s[coll] as { id: string }[]).filter(x => x.id !== id) } as State))
  const rowActs = (onEdit: () => void, onDel: () => void) => (
    <span className="flex shrink-0 gap-1">
      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onEdit}><Pencil className="h-3 w-3" /></Button>
      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onDel}><X className="h-3 w-3" /></Button>
    </span>)
  const field = (label: string, key: string, type = 'text') => (
    <div className="grid gap-1.5"><Label>{label}</Label>
      <Input type={type} value={form[key] ?? ''} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} /></div>)
  const dot = (id: string) => presence[id] === 'online' ? 'bg-emerald-400' : presence[id] === 'blocked' || presence[id] === 'checking' ? 'bg-amber-400' : presence[id] === 'offline' ? 'bg-destructive' : 'bg-zinc-500'
  const presenceLabel = (id: string) => presence[id] || 'unknown'

  return (
    <div className="min-h-screen">
      <Toaster theme="dark" position="bottom-right" />
      <header className="sticky top-0 z-20 border-b border-border bg-[#0d0d0e]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div>
            <h1 className="text-[19px] font-bold tracking-tight">Aayam <span className="font-medium text-muted-foreground">Command Center</span></h1>
            <div className="mt-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">sell · build · collect — one memory, three agents, you approve</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {state.agents.map(a => { const Icon = AGENT_ICON[a.id]; return (
              <button key={a.id} onClick={() => setAgent(a.id)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${agent === a.id ? 'border-zinc-400 bg-zinc-800' : 'border-border bg-card'}`}>
                <span className={`h-2 w-2 rounded-full ${dot(a.id)}`} /><Icon className="h-3.5 w-3.5" />{a.name.split(' ')[0]}<span className="font-mono text-[10px] text-muted-foreground">{presenceLabel(a.id)}</span>
              </button>) })}
            <Button variant="outline" size="sm" onClick={() => checkPresence()}><Radio /> Presence</Button>
            <Button variant="outline" size="sm" onClick={() => setCmdOpen(true)}><Command /> ⌘K</Button>
            <Badge><ShieldCheck /> nothing sends without approval</Badge>
          </div>
        </div>
        <div className="border-t border-border">
          <div className="mx-auto flex max-w-[1680px] flex-wrap gap-x-5 gap-y-1 px-5 py-1.5 font-mono text-[11px] text-muted-foreground">
            <span>money <b className="text-foreground">{inr(state.money.collected)}/{inr(state.money.target)}</b></span>
            <span>open tasks <b className="text-foreground">{open.length}</b></span>
            <span>queued routes <b className="text-foreground">{queued}</b></span>
            <span>memory entries <b className="text-foreground">{state.memoryEntries.length}</b></span>
            <span>last sync <b className="text-foreground">{state.memoryPolicy.lastSync}</b></span>
            <span className="ml-auto hidden md:inline">next: {open[0]?.text || 'all clear'}</span>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1680px] grid-cols-1 gap-3.5 p-5 xl:grid-cols-[300px_minmax(0,1fr)_380px]">
        <section className="space-y-3.5">
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><Wallet className="h-3.5 w-3.5" /> Where is the money?</CardTitle></CardHeader>
            <CardContent>
              <div className="text-4xl font-extrabold tracking-tight">₹<NumberFlow value={state.money.collected} /> <span className="text-base font-medium text-muted-foreground">/ {inr(state.money.target)}</span></div>
              <p className="mt-1 text-[12.5px] text-muted-foreground">{state.money.note} · by {state.money.deadline}</p>
              <Progress value={pct} className="my-3" />
              <div className="flex justify-between border-b border-border py-2 text-sm"><span>Year goal</span><b className="font-mono">{inr(state.yearGoal.collected)} / {inr(state.yearGoal.target)}</b></div>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => startEdit({ kind: 'money' })}>Edit money</Button>
            </CardContent></Card>
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-3.5 w-3.5" /> Bottleneck</CardTitle></CardHeader>
            <CardContent>
              <div className="text-[26px] font-extrabold tracking-tight"><NumberFlow value={open.length} /> open tasks</div>
              <p className="mt-1 text-[12.5px] text-muted-foreground">Addresses unverified + drafts unapproved. Approval lock stays on every route.</p>
            </CardContent></Card>
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><Brain className="h-3.5 w-3.5" /> Unified memory <Badge>{state.memoryEntries.length} entries</Badge></CardTitle></CardHeader>
            <CardContent>
              {state.memorySources.map(s => (
                <div key={s.id} className="border-b border-border py-2 text-sm last:border-0">
                  <div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${s.status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                    <b className="flex-1">{s.name}</b><Badge>{s.sync}</Badge></div>
                  <p className="mt-0.5 pl-4 text-[12px] text-muted-foreground">{s.kind} — {s.note}</p>
                </div>))}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={syncMemory} disabled={syncStatus.kind === 'syncing'}><RefreshCw className={syncStatus.kind === 'syncing' ? 'animate-spin' : ''} /> {syncStatus.kind === 'syncing' ? 'Syncing…' : 'Sync to bridge'}</Button>
                <Button variant="outline" size="sm" onClick={exportMemory}><Download /> Memory packet</Button>
                <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload /> Import</Button>
              </div>
              <p className="mt-2 text-[12px] text-muted-foreground">Policy: approval before share {state.memoryPolicy.approvalBeforeShare ? 'on' : 'off'} · project-scoped instincts {state.memoryPolicy.projectScoped ? 'on' : 'off'} · Muse memory is decisions source of truth.</p>
              <p className="mt-1 font-mono text-[11px] text-muted-foreground">last successful sync: {state.memoryPolicy.lastSync || 'never'}</p>
              {syncStatus.msg && (
                <div role={syncStatus.kind === 'error' ? 'alert' : 'status'} className={`mt-2 rounded-lg border p-2.5 text-[12.5px] leading-relaxed ${syncStatus.kind === 'error' ? 'border-amber-500/50 bg-amber-500/10 text-amber-200' : syncStatus.kind === 'ok' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-border bg-secondary/40 text-muted-foreground'}`}>
                  {syncStatus.msg}
                </div>)}
              <Separator className="my-3" />
              <p className="mb-2 text-[12px] font-semibold">Entries ({state.memoryEntries.length})</p>
              <div className="max-h-64 space-y-2 overflow-auto pr-1">
                {state.memoryEntries.length === 0 && <p className="text-[12.5px] text-muted-foreground">No entries yet — sync with the bridge or add one below.</p>}
                {state.memoryEntries.map(e => (
                  <div key={e.id} className="rounded-lg border border-border bg-secondary/40 p-2 text-[12.5px]">
                    <div className="mb-1 flex gap-1.5"><Badge>{e.source}</Badge><Badge>{e.scope}</Badge><span className="font-mono text-muted-foreground">{Math.round(e.confidence * 100)}%</span></div>
                    {e.text}
                  </div>))}
              </div>
              <div className="mt-2 flex gap-2">
                <Input placeholder="Add memory entry…" value={memText} onChange={e => setMemText(e.target.value)} />
                <Button size="sm" onClick={() => { if (!memText.trim()) return
                  setState(s => ({ ...s, memoryEntries: [{ id: uid(), source: 'command-center', scope: 'global', text: memText.trim(), confidence: 0.8, updatedAt: new Date().toLocaleDateString('en-IN') }, ...s.memoryEntries] }))
                  setMemText(''); toast.success('Memory entry added') }}><Plus /></Button>
              </div>
            </CardContent></Card>
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><Target className="h-3.5 w-3.5" /> Goals <Badge>{state.goals.length}</Badge></CardTitle></CardHeader>
            <CardContent>
              {state.goals.map(g => (
                <div key={g.id} className="flex items-start gap-2.5 border-b border-border py-2 text-sm last:border-0">
                  <Checkbox checked={g.done} onCheckedChange={() => setState(s => ({ ...s, goals: s.goals.map(x => x.id === g.id ? { ...x, done: !x.done } : x) }))} className="mt-0.5" />
                  <span className={g.done ? 'flex-1 line-through opacity-50' : 'flex-1'}>{g.text}</span>
                  {rowActs(() => startEdit({ kind: 'goal', id: g.id }), () => del('goals', g.id))}
                </div>))}
              <Button variant="outline" size="sm" className="mt-3" onClick={() => startEdit({ kind: 'goal' })}><Plus /> Add goal</Button>
            </CardContent></Card>
        </section>

        <main className="min-w-0">
          <div className="relative min-h-[600px] overflow-hidden rounded-xl border border-border" style={{ background: 'radial-gradient(circle at 50% 45%, #171717 0, #0d0d0e 60%, #0c0c0c 100%)' }}>
            <NeuronSphere nodes={nodes} selected={sel.id} shape={shape} onSelect={setSelected} />
            <div className="pointer-events-none absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 text-center">
              <div className="text-[64px] font-extrabold leading-none tracking-tight">a<span className="text-destructive">.</span></div>
              <div className="mt-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">drag · scroll zoom · click node</div>
            </div>
            <div className="absolute left-4 top-4 flex gap-1.5">
              {(['sphere', 'helix', 'orbit'] as SphereShape[]).map(s => (
                <button key={s} onClick={() => setShape(s)}
                  className={`rounded-full border px-2.5 py-1 font-mono text-[11px] capitalize ${shape === s ? 'border-zinc-300 bg-zinc-100 text-black' : 'border-border bg-black/50 text-zinc-300'}`}>{s}</button>))}
            </div>
            <div className="absolute bottom-3.5 left-4 flex flex-wrap gap-1.5">
              <Badge>{nodes.length} nodes</Badge><Badge>memory {state.memoryEntries.length}</Badge><Badge>prospects {state.prospects.length}</Badge><Badge>tasks {open.length} open</Badge><Badge>{queued} queued</Badge><Badge>bridge {presence.antigravity || 'unknown'}</Badge>
            </div>
          </div>

          <Card className="mt-3.5"><CardHeader><CardTitle className="flex items-center gap-2"><Network className="h-3.5 w-3.5" /> Inspector — {sel.branch} branch</CardTitle></CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-[220px] flex-1">
                  <div className="text-xl font-bold">{sel.label}</div>
                  <p className="mt-1 text-sm text-muted-foreground">{sel.detail}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {branchNodes.map(n => (
                    <button key={n.id} onClick={() => setSelected(n)}
                      className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${n.id === sel.id ? 'border-destructive bg-destructive/15' : 'border-border bg-secondary/50'}`}>
                      <CircleDot className="h-3 w-3" />{n.label}</button>))}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border pt-3">
                {[...new Set(nodes.map(n => n.branch))].map(b => (
                  <button key={b} onClick={() => setSelected(nodes.find(n => n.branch === b)!)}
                    className={`rounded-full border px-2.5 py-1 font-mono text-[11px] uppercase ${b === sel.branch ? 'border-zinc-300 bg-zinc-100 text-black' : 'border-border text-muted-foreground'}`}>{b}</button>))}
              </div>
            </CardContent></Card>

          <Card className="mt-3.5"><CardHeader><CardTitle className="flex items-center gap-2"><CalendarDays className="h-3.5 w-3.5" /> Schedule to 10 Jan <Badge>{state.milestones.length}</Badge></CardTitle></CardHeader>
            <CardContent>
              {state.milestones.map(m => (
                <div key={m.id} className="flex items-center gap-3 border-b border-border py-2 text-sm last:border-0">
                  <span className="w-16 shrink-0 font-mono font-semibold">{m.date}</span><span className="flex-1">{m.text}</span>
                  {rowActs(() => startEdit({ kind: 'milestone', id: m.id }), () => del('milestones', m.id))}
                </div>))}
              <Button variant="outline" size="sm" className="mt-3" onClick={() => startEdit({ kind: 'milestone' })}><Plus /> Add milestone</Button>
            </CardContent></Card>
        </main>

        <section className="space-y-3.5">
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><MessageSquare className="h-3.5 w-3.5" /> Talk — route to agent</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-1.5">
                {state.agents.map(a => { const Icon = AGENT_ICON[a.id]; return (
                  <button key={a.id} onClick={() => setAgent(a.id)}
                    className={`rounded-lg border p-2 text-left ${agent === a.id ? 'border-zinc-300 bg-zinc-800' : 'border-border bg-secondary/40'}`}>
                    <div className="flex items-center gap-1.5 text-[12.5px] font-semibold"><span className={`h-2 w-2 rounded-full ${dot(a.id)}`} /><Icon className="h-3.5 w-3.5" />{a.name.split(' ')[0]}<span className="font-mono text-[10px] font-normal text-muted-foreground">{presenceLabel(a.id)}</span></div>
                    <div className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{a.role}</div>
                  </button>) })}
              </div>
              <div className="mt-3 grid gap-1.5">
                <Label>Shared bridge endpoint — all agents (Jarvis · Antigravity · opencode)</Label>
                <Input value={bridgeEndpoint} placeholder="https://….tunnelmole.net — blank = queue + copy"
                  onChange={e => setSharedEndpoint(e.target.value)} />
                <Label>Bridge token (from token.txt)</Label>
                <Input type="password" value={bridgeToken} placeholder="paste token from token.txt — stored only in this browser"
                  onChange={e => { setBridgeToken(e.target.value.trim()); localStorage.setItem(TOKEN_KEY, e.target.value.trim()) }} />
                {(!bridgeEndpoint || isMixedContentBlocked(bridgeEndpoint) || presence.antigravity === 'offline') && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[12px] leading-relaxed text-amber-200">
                    <b>{!bridgeEndpoint ? 'Bridge not connected yet.' : isMixedContentBlocked(bridgeEndpoint) ? 'Blocked by the browser, not offline — https page cannot call http://127.0.0.1.' : 'Bridge unreachable.'}</b>
                    <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                      <li>On your PC, run <span className="font-mono">start-with-tunnel</span> in the bridge folder (keep terminal open)</li>
                      <li>Paste the <span className="font-mono">https://….tunnelmole.net</span> URL it prints above + token from <span className="font-mono">token.txt</span></li>
                      <li>Hit <b>Presence</b> (dots go green only on real /health), then <b>Sync to bridge</b></li>
                    </ol>
                  </div>)}
                {presence.antigravity === 'online' && <p className="text-[11.5px] text-emerald-300">Bridge online — one endpoint serves all agents. Jarvis stays queue + copy until a live backend exists.</p>}
              </div>
              <Textarea rows={3} className="mt-3" placeholder={`Message ${agent}…`} value={msg} onChange={e => setMsg(e.target.value)} />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={sendMessage}><Send /> Route message</Button>
                <Button variant="outline" size="sm" onClick={pollReplies}><RefreshCw /> Poll replies</Button>
                <Button variant="outline" size="sm" onClick={async () => { await navigator.clipboard.writeText(state.messages.filter(m => m.agent === agent).map(m => m.text).join('\n')); toast.success('Copied') }}><Copy /> Copy</Button>
              </div>
              <div className="mt-3 max-h-56 space-y-2 overflow-auto pr-1">
                {state.messages.length ? state.messages.slice(0, 12).map(m => (
                  <div key={m.id} className="rounded-lg border border-border bg-secondary/40 p-2 text-[12.5px]">
                    <div className="mb-1 flex items-center gap-1.5">
                      <Badge>{m.agent}</Badge>
                      <Badge>{m.status === 'replied' ? <CheckCircle2 className="h-3 w-3" /> : <Clock3 className="h-3 w-3" />}{m.status}</Badge>
                      <span className="ml-auto font-mono text-[10px] text-muted-foreground">{new Date(m.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    {m.text}
                    {m.reply && <p className="mt-1.5 border-t border-border pt-1.5 text-muted-foreground">↩ {m.reply}</p>}
                  </div>))
                : <p className="text-[12.5px] text-muted-foreground">No routed messages yet. Jarvis = queue + copy today; Antigravity/opencode = bridge poll when your system is open.</p>}
              </div>
            </CardContent></Card>

          <Card><CardHeader><CardTitle className="flex items-center gap-2"><Users className="h-3.5 w-3.5" /> Prospects · Sellbird + ECC <Badge>{state.prospects.length}</Badge></CardTitle></CardHeader>
            <CardContent>
              {state.prospects.map(p => (
                <button key={p.id} className="flex w-full items-start gap-2 border-b border-border py-2 text-left text-sm last:border-0"
                  onClick={() => setSelected(nodes.find(n => n.id === `prospect-${p.id}`) || null)}>
                  <span className="flex-1"><b>{p.name}</b> <Badge className="ml-1">{p.tag}</Badge>
                    <br /><span className="text-[12.5px] text-muted-foreground">{p.offer} · {p.status}</span></span>
                  <span className="font-mono font-semibold"><NumberFlow value={p.score} /></span>
                  {rowActs(() => startEdit({ kind: 'prospect', id: p.id }), () => del('prospects', p.id))}
                </button>))}
              <Button variant="outline" size="sm" className="mt-3" onClick={() => startEdit({ kind: 'prospect' })}><Plus /> Add prospect</Button>
            </CardContent></Card>

          <Card><CardHeader><CardTitle className="flex items-center gap-2"><ListTodo className="h-3.5 w-3.5" /> Tasks <Badge>{open.length} open / {state.tasks.length}</Badge></CardTitle></CardHeader>
            <CardContent>
              {state.tasks.map(t => (
                <div key={t.id} className="flex items-start gap-2.5 border-b border-border py-2 text-sm last:border-0">
                  <Checkbox checked={t.done} onCheckedChange={() => setState(s => ({ ...s, tasks: s.tasks.map(x => x.id === t.id ? { ...x, done: !x.done } : x) }))} className="mt-0.5" />
                  <span className={t.done ? 'flex-1 line-through opacity-50' : 'flex-1'}>{t.text} <Badge className="ml-1">{t.when}</Badge></span>
                  {rowActs(() => startEdit({ kind: 'task', id: t.id }), () => del('tasks', t.id))}
                </div>))}
              <Button variant="outline" size="sm" className="mt-3" onClick={() => startEdit({ kind: 'task' })}><Plus /> Add task</Button>
            </CardContent></Card>

          <Card><CardHeader><CardTitle className="flex items-center gap-2"><Tag className="h-3.5 w-3.5" /> Offers + data control</CardTitle></CardHeader>
            <CardContent className="text-sm">
              {[['Operations dashboard', '₹30,000'], ['Motion pack retainer', '₹15,000/mo'], ['Single video', '₹8,000'], ['Care plan', '₹7,500/mo']].map(([n, v], i) => (
                <div key={n}>{i > 0 && <Separator />}<div className="flex justify-between py-2"><span>{n}</span><b className="font-mono">{v}</b></div></div>))}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={exportJson}><Download /> Export JSON</Button>
                <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload /> Import</Button>
                <Button variant="outline" size="sm" onClick={reset}><RotateCcw /> Reset</Button>
              </div>
              <input ref={fileRef} type="file" accept=".json" hidden onChange={e => e.target.files?.[0] && importJson(e.target.files[0])} />
            </CardContent></Card>
        </section>
      </div>

      <CommandDialog open={cmdOpen} onOpenChange={setCmdOpen}>
        <CommandInput placeholder="Type a command…" />
        <CommandList><CommandEmpty>No results found.</CommandEmpty>
          <CommandGroup heading="Actions">
            <CommandItem onSelect={() => { checkPresence(); setCmdOpen(false) }}><Radio /> Check agent presence</CommandItem>
            <CommandItem onSelect={() => { syncMemory(); setCmdOpen(false) }}><Brain /> Sync unified memory</CommandItem>
            <CommandItem onSelect={() => { exportMemory(); setCmdOpen(false) }}><Download /> Export memory packet</CommandItem>
            <CommandItem onSelect={() => { exportJson(); setCmdOpen(false) }}><Download /> Export JSON</CommandItem>
            <CommandItem onSelect={() => { startEdit({ kind: 'prospect' }); setCmdOpen(false) }}><Plus /> Add prospect</CommandItem>
            <CommandItem onSelect={() => { startEdit({ kind: 'task' }); setCmdOpen(false) }}><Plus /> Add task</CommandItem>
            <CommandItem onSelect={() => { startEdit({ kind: 'money' }); setCmdOpen(false) }}><Wallet /> Edit money</CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>

      <Dialog open={!!edit} onOpenChange={o => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{edit?.kind === 'money' ? 'Edit money' : `${edit && 'id' in edit && edit.id ? 'Edit' : 'Add'} ${edit?.kind}`}</DialogTitle>
            <DialogDescription>Saves to this browser. Export JSON to back up.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            {edit?.kind === 'money' && <>{field('Collected ₹', 'collected', 'number')}{field('Target ₹', 'target', 'number')}{field('Year collected ₹', 'yearCollected', 'number')}</>}
            {edit?.kind === 'prospect' && <>{field('Name', 'name')}{field('Tag', 'tag')}{field('Score 0–100', 'score', 'number')}{field('Status', 'status')}{field('Offer', 'offer')}</>}
            {edit?.kind === 'task' && <>{field('Task', 'text')}{field('When', 'when')}</>}
            {edit?.kind === 'milestone' && <>{field('Date', 'date')}{field('Milestone', 'text')}</>}
            {edit?.kind === 'goal' && field('Goal', 'text')}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button>
            <Button onClick={saveEdit}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
