export interface Prospect { id: string; name: string; tag: string; score: number; status: string; offer: string }
export interface Task { id: string; text: string; when: string; done: boolean }
export interface Milestone { id: string; date: string; text: string }
export interface Goal { id: string; text: string; done: boolean }
export type AgentId = 'jarvis' | 'antigravity' | 'opencode' | 'instinct'
export interface AgentConfig { id: AgentId; name: string; role: string; endpoint: string; enabled: boolean; transport: 'queue' | 'bridge' | 'webhook' }
export interface RouteMessage { id: string; agent: AgentId; text: string; status: 'queued' | 'sent' | 'failed' | 'replied'; createdAt: string; reply?: string }
export interface MemoryEntry { id: string; source: string; scope: 'global' | 'project' | 'selling' | 'video' | 'code'; text: string; confidence: number; updatedAt: string }
export interface MemorySource { id: string; name: string; kind: string; sync: 'manual' | 'file' | 'api'; status: 'connected' | 'waiting' | 'offline'; note: string }
export interface State {
  money: { target: number; collected: number; deadline: string; note: string }
  yearGoal: { target: number; collected: number; deadline: string }
  prospects: Prospect[]; tasks: Task[]; milestones: Milestone[]; goals: Goal[]; queue: string[]
  agents: AgentConfig[]; messages: RouteMessage[]; memoryEntries: MemoryEntry[]; memorySources: MemorySource[]
  memoryPolicy: { approvalBeforeShare: boolean; projectScoped: boolean; lastSync: string }
}
export const SEED: State = {
  money: { target: 45000, collected: 0, deadline: '10 Jan 2027', note: '1 dashboard ₹30,000 + 1 motion retainer ₹15,000' },
  yearGoal: { target: 1000000, collected: 0, deadline: 'August 2027' },
  prospects: [
    { id: 'p1', name: "Anand Tutorials", tag: "Coaching · Jabalpur/Bhopal/Nagpur", score: 72, status: "draft ready · first 15", offer: "dashboard" },
    { id: 'p2', name: "eBuddha Digitech", tag: "Institute+agency · Bhopal", score: 66, status: "draft ready · first 15", offer: "dashboard" },
    { id: 'p3', name: "Satyadhi Sharma Classes", tag: "Coaching · Indore", score: 74, status: "draft ready · first 15", offer: "dashboard" },
    { id: 'p4', name: "Gurukul Fortuners", tag: "Coaching · Indore", score: 74, status: "draft ready · first 15", offer: "dashboard" },
    { id: 'p5', name: "Neev Academy", tag: "Coaching · Bhopal", score: 56, status: "draft ready · first 15", offer: "dashboard" },
    { id: 'p6', name: "Rays Academy", tag: "Coaching · Bhopal", score: 56, status: "priority B · in Sellbird", offer: "dashboard" },
    { id: 'p7', name: "Educate Me", tag: "Edtech/mentorship · Bhopal", score: 56, status: "priority B · in Sellbird", offer: "dashboard" },
    { id: 'p8', name: "Headache Tutorials", tag: "Coaching · Indore", score: 56, status: "priority B · in Sellbird", offer: "dashboard" },
    { id: 'p9', name: "Stalwart Career Institute", tag: "Coaching · Indore", score: 56, status: "priority B · in Sellbird", offer: "dashboard" },
    { id: 'p10', name: "Ramanujan Academy", tag: "Coaching · Indore", score: 48, status: "priority C · in Sellbird", offer: "dashboard" },
    { id: 'p11', name: "Bare Essence", tag: "D2C skincare/fragrance · Mumbai", score: 64, status: "draft ready · first 15", offer: "motion" },
    { id: 'p12', name: "Mixpotli", tag: "D2C ayurvedic care · Zirakpur", score: 64, status: "draft ready · first 15", offer: "motion" },
    { id: 'p13', name: "OPA Foods", tag: "D2C snacking · Mumbai", score: 64, status: "draft ready · first 15", offer: "motion" },
    { id: 'p14', name: "Asavi", tag: "D2C food/spices · Agra", score: 64, status: "draft ready · first 15", offer: "both" },
    { id: 'p15', name: "Snack Amor", tag: "D2C snacking · Mumbai", score: 56, status: "priority B · in Sellbird", offer: "both" },
    { id: 'p16', name: "Océglōw", tag: "D2C skincare · Ludhiana", score: 56, status: "priority B · in Sellbird", offer: "motion" },
    { id: 'p17', name: "Aviva Beauty", tag: "D2C skincare · New Delhi", score: 56, status: "priority B · in Sellbird", offer: "motion" },
    { id: 'p18', name: "SIX5SIX", tag: "D2C streetwear/sport · New Delhi", score: 56, status: "priority B · in Sellbird", offer: "motion" },
    { id: 'p19', name: "Home Edition", tag: "D2C home décor · Mumbai", score: 48, status: "priority C · in Sellbird", offer: "both" },
    { id: 'p20', name: "Mohh", tag: "D2C furniture/home · New Delhi", score: 48, status: "priority C · in Sellbird", offer: "motion" },
    { id: 'p21', name: "Adverseify", tag: "Agency · Bhopal", score: 76, status: "draft ready · first 15", offer: "both" },
    { id: 'p22', name: "Hey We Market", tag: "Agency · Bhopal", score: 68, status: "draft ready · first 15", offer: "both" },
    { id: 'p23', name: "Sampark Sutra", tag: "Agency · Indore", score: 64, status: "draft ready · first 15", offer: "both" },
    { id: 'p24', name: "SocialKaari", tag: "Agency · Bhopal", score: 56, status: "priority B · in Sellbird", offer: "motion" },
    { id: 'p25', name: "Sky Loop Agency", tag: "Agency · Bhopal", score: 56, status: "priority B · in Sellbird", offer: "both" },
    { id: 'p26', name: "Netkri Media", tag: "Agency · Bhopal", score: 56, status: "priority B · in Sellbird", offer: "both" },
    { id: 'p27', name: "Social Aura", tag: "Agency · Bhopal", score: 56, status: "priority B · in Sellbird", offer: "motion" },
    { id: 'p28', name: "ROI Makers", tag: "Agency · Indore", score: 56, status: "priority B · in Sellbird", offer: "dashboard" },
    { id: 'p29', name: "InchToMilez", tag: "Agency · Indore", score: 48, status: "priority C · in Sellbird", offer: "motion" },
    { id: 'p30', name: "DigiApe India", tag: "Agency · Raipur", score: 48, status: "priority C · in Sellbird", offer: "motion" },
    { id: 'p31', name: "Smile Gallery Dental", tag: "Dental · Bhopal", score: 66, status: "draft ready · first 15", offer: "dashboard" },
    { id: 'p32', name: "RAWFIT360", tag: "Fitness · Bhopal", score: 66, status: "draft ready · first 15", offer: "dashboard" },
    { id: 'p33', name: "Nikky Bawa Medi Salon", tag: "Salon chain · Bhopal", score: 66, status: "draft ready · first 15", offer: "dashboard" },
    { id: 'p34', name: "Confi Dental Smile Clinic", tag: "Dental/ortho · Bhopal", score: 56, status: "priority B · in Sellbird", offer: "dashboard" },
    { id: 'p35', name: "Tooth EmBrace Shivaay Dental", tag: "Dental · Bhopal", score: 56, status: "priority B · in Sellbird", offer: "dashboard" },
    { id: 'p36', name: "FitBliss by SK", tag: "Fitness/wellness · Bhopal", score: 56, status: "priority B · in Sellbird", offer: "dashboard" },
    { id: 'p37', name: "Skinology", tag: "Skin/hair clinic · Indore", score: 56, status: "priority B · in Sellbird", offer: "dashboard" },
    { id: 'p38', name: "Saneesh Physiotherapy", tag: "Physio/rehab · Indore", score: 48, status: "priority C · in Sellbird", offer: "dashboard" },
    { id: 'p39', name: "Ideal Dental Care", tag: "Dental · Indore", score: 48, status: "priority C · in Sellbird", offer: "dashboard" },
    { id: 'p40', name: "Labvik Care Diagnostic", tag: "Diagnostics · Bhopal", score: 48, status: "priority C · in Sellbird", offer: "dashboard" },
  ],
  tasks: [
    { id: 't1', text: "LinkedIn ep01 publishes 9am, first comment 9:10", when: "Tue 22 Dec", done: false },
    { id: 't2', text: "Approve drafts batch 1 (1–5: Anand, eBuddha, Satyadhi, Gurukul, Adverseify)", when: "22 Dec 2–3pm", done: false },
    { id: 't3', text: "Reoon free signup, verify all 40 addresses", when: "22 Dec", done: false },
    { id: 't4', text: "Approve Wed 23 LinkedIn draft (SX workspace proof)", when: "22 Dec", done: false },
    { id: 't5', text: "Approve drafts batch 2 (6–10) + Thu 24 LinkedIn draft", when: "23 Dec", done: false },
    { id: 't6', text: "Send batch 1 — 5 verified, exact approved words", when: "23 Dec 3–5pm", done: false },
    { id: 't7', text: "Serper free signup — discovery beyond the 40", when: "23 Dec", done: false },
    { id: 't8', text: "Send batch 2 (5), approve batch 3 (11–15)", when: "24 Dec", done: false },
    { id: 't9', text: "Draft follow-ups batch 1 + call one-pagers", when: "26–27 Dec", done: false },
    { id: 't10', text: "Send batch 3 + follow-up #1 to batch 1", when: "28 Dec", done: false },
    { id: 't11', text: "Calls week: aim 2–3 calls, prep each workflow pain + price line", when: "29 Dec", done: false },
    { id: 't12', text: "Close first yes: proposal, 50% advance", when: "30–31 Dec", done: false },
    { id: 't13', text: "Gym — blocked daily", when: "7–10pm", done: false },
    { id: 't14', text: "Build block", when: "10pm–1am", done: false },
    { id: 't15', text: "Long-form v5 decision: record VO or ship TTS", when: "pending", done: false },
    { id: 't16', text: "21st.dev API key if wanted (design tools)", when: "pending", done: false },
  ],
  milestones: [
    { id: 'm1', date: "22 Dec", text: "batch 1 approved + verifier live" },
    { id: 'm2', date: "23 Dec", text: "first 5 sends" },
    { id: 'm3', date: "24 Dec", text: "batch 2 sent, batch 3 approved" },
    { id: 'm4', date: "28 Dec", text: "all 15 first-wave out, follow-ups running" },
    { id: 'm5', date: "29 Dec", text: "calls week starts" },
    { id: 'm6', date: "31 Dec", text: "first advance or 3 live calls" },
    { id: 'm7', date: "3 Jan", text: "checkpoint vs ₹40k — widen if under ₹15k" },
    { id: 'm8', date: "10 Jan", text: "collect ₹45k, no loose invoices" },
    { id: 'm9', date: "Jan 2027", text: "₹40,000 collected target" },
    { id: 'm10', date: "Aug 2027", text: "₹10,00,000 collected, then raise target" },
  ],
  goals: [
    { id: 'g1', text: "Collect ₹45,000 by 10 Jan (dashboard + retainer)", done: false },
    { id: 'g2', text: "₹10,00,000 collected by August 2027, then raise target", done: false },
    { id: 'g3', text: "Outreach 10–15/day, every message approved first", done: false },
    { id: 'g4', text: "First ₹50,000 collected milestone", done: false },
    { id: 'g5', text: "2 dashboard clients at ₹30k, then ₹50k, then ₹75k", done: false },
    { id: 'g6', text: "Motion retainer ₹15k/mo launch → ₹25k standard", done: false },
    { id: 'g7', text: "Content 3/week Tue/Wed/Thu, one render three platforms", done: false },
    { id: 'g8', text: "Several income streams from building, not one salary", done: false },
  ],
  queue: [],
  agents: [
    { id: 'jarvis', name: 'Muse', role: 'sell · ops · memory owner', endpoint: '', enabled: true, transport: 'queue' },
    { id: 'instinct', name: 'Instinct', role: 'memory · pattern recognition', endpoint: '', enabled: true, transport: 'bridge' },
    { id: 'antigravity', name: 'Antigravity', role: 'creative director · video', endpoint: '', enabled: true, transport: 'bridge' },
    { id: 'opencode', name: 'OpenCode', role: 'code · local ECC', endpoint: '', enabled: true, transport: 'bridge' },
  ],
  messages: [],
  memorySources: [
    { id: 'ms1', name: 'Muse memory', kind: 'MEMORY.md + topics', sync: 'manual', status: 'connected', note: 'source of truth for decisions' },
    { id: 'ms2', name: 'ECC local', kind: 'opencode + Antigravity skills', sync: 'file', status: 'waiting', note: 'instincts export → import packet' },
    { id: 'ms3', name: 'Command center', kind: 'this dashboard state', sync: 'api', status: 'connected', note: 'prospects · tasks · money · queue' },
    { id: 'ms4', name: 'Sellbird', kind: 'prospects + drafts', sync: 'manual', status: 'waiting', note: 'approval lock stays on' },
  ],
  memoryEntries: [
    { id: 'me1', source: 'Muse', scope: 'global', text: 'Antigravity directs video. Jarvis sells and runs ops.', confidence: 0.95, updatedAt: '21 Dec 2026' },
    { id: 'me2', source: 'Muse', scope: 'selling', text: 'Nothing sends without Aayam exact-word approval.', confidence: 0.98, updatedAt: '21 Dec 2026' },
    { id: 'me3', source: 'ECC', scope: 'code', text: 'Verification loop is the day-4 staging gate for dashboard builds.', confidence: 0.85, updatedAt: '21 Dec 2026' },
    { id: 'me4', source: 'Muse', scope: 'selling', text: 'Target: ₹45,000 collected by 10 Jan 2027 = 1 dashboard ₹30,000 + 1 motion retainer ₹15,000.', confidence: 0.97, updatedAt: '22 Dec 2026' },
    { id: 'me5', source: 'Muse', scope: 'selling', text: 'Prices locked: dashboard ₹30k first two clients then ₹50k/₹75k; care plan ₹7,500/mo; motion ₹15k/mo launch, ₹25k standard, ₹8k single.', confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me6', source: 'Muse', scope: 'selling', text: 'Schedule to 10 Jan: outreach starts 23 Dec (not 29th), batch 1 drafts 1–5 approval + Reoon signup 22 Dec afternoon, first 5 sends 23 Dec, checkpoints 31 Dec / 3 Jan / 10 Jan.', confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me7', source: 'Muse', scope: 'global', text: 'Daily rhythm: approvals ~2pm, outreach/calls 3–5pm, gym 7–10pm blocked, build 10pm–1am. Late nights, late mornings.', confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me8', source: 'Sellbird', scope: 'selling', text: 'Sellbird: 40 prospects imported + scored, top Adverseify 76, Satyadhi 74, Gurukul 74, Anand 72. 15 drafts ready, 0 sent, 0 verified. Approval lock on, email/LinkedIn channels disabled.', confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me9', source: 'Sellbird', scope: 'selling', text: 'All 40 prospect addresses are guess/unchecked — not sendable until a verifier (free Reoon) checks them. Free OSM discovery found zero Bhopal coaching/clinics; Serper/TinyFish key unlocks discovery.', confidence: 0.9, updatedAt: '22 Dec 2026' },
    { id: 'me10', source: 'Muse', scope: 'selling', text: 'Aayam uses his own mail at low volume for outreach — no secondary domain/warmup setup.', confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me11', source: 'Muse', scope: 'global', text: 'Finance goal: ₹10,00,000 collected by August 2027 across clients, income streams and content, then raise the target.', confidence: 0.97, updatedAt: '22 Dec 2026' },
    { id: 'me12', source: 'Muse', scope: 'global', text: 'Honest claims only: lead with what Aayam has built, never invent a degree, job title or years he does not have. Sample data labelled in demos.', confidence: 0.98, updatedAt: '22 Dec 2026' },
    { id: 'me13', source: 'Muse', scope: 'project', text: 'Portfolio aayamsoni.vercel.app live with Instinct redesign + auto YouTube Shorts carousel. Demos: U& couples app, SX Tracker (sample data), AURIC PRO in rework.', confidence: 0.9, updatedAt: '22 Dec 2026' },
    { id: 'me14', source: 'Muse', scope: 'code', text: 'SX stack: React 19 + TypeScript + Vite, Tailwind v4, shadcn/Radix, Lucide, Instrument Sans + JetBrains Mono, cmdk, sonner, number-flow. Monochrome tokens, red #ef5350 single accent.', confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me15', source: 'Muse', scope: 'global', text: 'Bridge always-on on Aayam PC so Jarvis, Antigravity and opencode share context. Design edits on localhost preview first, push to Vercel only when Aayam likes it.', confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me16', source: 'Muse', scope: 'global', text: "Aayam Soni, Bhopal, IST. Self-taught builder, full time on own products/content/client work. Seven years support/ops before building. No completed degree — honest claims only.", confidence: 0.97, updatedAt: '22 Dec 2026' },
    { id: 'me17', source: 'Muse', scope: 'global', text: "Positioning: builds systems for niche problems with very good UX. Stack Next.js/React/TypeScript/Supabase/Vercel/Python FastAPI/Postgres, AI agents daily (Antigravity, opencode, hermes), llama.cpp local models.", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me18', source: 'Muse', scope: 'project', text: "Projects: U& couples app demo, SX Tracker demo (sample data only), AURIC PRO trading cockpit in rework not client-ready, portfolio aayamsoni.vercel.app, motion graphics system. Code github.com/Aayamz.", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me19', source: 'Muse', scope: 'selling', text: "Dashboard offer: fixed scope 2 weeks, staging day 4, one dashboard + one workflow, auth/roles, search/filters/export, Vercel+Supabase, repo handover. Stop after day-4 staging risk reversal.", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me20', source: 'Muse', scope: 'selling', text: "Motion pack: 4 videos/month 15–30s, 4:5 + 9:16, kinetic type, real screenshots, sound, captions/cover, 2 revisions, 72h/video.", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me21', source: 'Muse', scope: 'selling', text: "Monthly collected targets: Jan ₹40k, Feb ₹70k, Mar ₹1L, Apr ₹1.2L, May ₹1.4L, Jun ₹1.6L, Jul ₹1.8L, Aug ₹1.9L = ₹10L. Missed months roll forward.", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me22', source: 'Muse', scope: 'selling', text: "Funnel math to 10 Jan: ~40 messages → 6–10 replies → 4–6 calls → 2–3 yeses. 50% advance before building, retainer/single upfront. No advance = not a client.", confidence: 0.92, updatedAt: '22 Dec 2026' },
    { id: 'me23', source: 'Sellbird', scope: 'selling', text: "First 15 drafts ready: Anand, eBuddha, Satyadhi, Gurukul, Adverseify, Hey We Market, Sampark Sutra, Bare Essence, Mixpotli, OPA, Asavi, Smile Gallery, RAWFIT360, Nikky Bawa, Neev. Awaiting exact-word approval batches of 5.", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me24', source: 'ECC', scope: 'selling', text: "ECC lead-intelligence confirms Sellbird ranking Adverseify #1 (73), Gurukul/Anand 66, Satyadhi 65. Activity/engagement points unmeasured without Serper/verifier keys.", confidence: 0.9, updatedAt: '22 Dec 2026' },
    { id: 'me25', source: 'Muse', scope: 'video', text: "Content: ep01 HyperFrames + ep02 GSAP published YouTube Shorts @AayamSoni, embedded portfolio. Every episode own visual idea, template is grid not photocopier, demonstrate tool live.", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me26', source: 'Muse', scope: 'video', text: "Character rules: little a mascot must read a first, never static; anime presenter transparent foreground, canonical half-body poses, mustache connected to beard, watch, no cropped shoulders; poses change on dialogue meaning 4–6s holds; no meta labels on screen.", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me27', source: 'Muse', scope: 'video', text: "Long-form building a dashboard in 2 weeks v5 approved, not published. VO/upload decision pending: record own VO vs ship TTS. Shorts cut after.", confidence: 0.92, updatedAt: '22 Dec 2026' },
    { id: 'me28', source: 'Muse', scope: 'video', text: "Content slate 16 episodes: tools (HyperFrames, GSAP, Supabase, Next+Vercel, llama.cpp, Remotion, agents, Astro), systems (SX, U&, AURIC, promo), niche problems (tutor matching, parent updates, agency reporting, clinic follow-ups).", confidence: 0.92, updatedAt: '22 Dec 2026' },
    { id: 'me29', source: 'Muse', scope: 'global', text: "Design tools installed 21 Dec: Astryx, Hairline, Unslop, Hallmark, 21st.dev MCP blocked on free API key. ECC v2.2.3 method library: lead-intelligence, dashboard-builder, verification-loop, AgentShield audit gate.", confidence: 0.92, updatedAt: '22 Dec 2026' },
    { id: 'me30', source: 'Muse', scope: 'global', text: "Working style: outcomes not steps, one decision at a time, short answer-first, proof over descriptions, ships same day, iterates on rendered thing. Writing in his name: short, lower case, no ceremony (LinkedIn public posts correct grammar).", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me31', source: 'Muse', scope: 'global', text: "Command center: SX stack React/Tailwind/shadcn, neuron sphere, unified memory, shared bridge endpoint+token, presence green only on real /health, localhost preview first, Vercel SSO locked.", confidence: 0.95, updatedAt: '22 Dec 2026' },
    { id: 'me32', source: 'Muse', scope: 'selling', text: "LinkedIn: ep01 scheduled Tue 22 Dec 9am IST + first comment 9:10. Wed 23 SX proof + Thu 24 process drafts await approval. Nothing posts without exact approval.", confidence: 0.95, updatedAt: '22 Dec 2026' },
  ],
  memoryPolicy: { approvalBeforeShare: true, projectScoped: true, lastSync: 'never' },
}
export function migrate(raw: Partial<State> | null): State {
  const base = structuredClone(SEED)
  if (!raw) return base
  // Merge seed memory into existing saved state so new seed entries populate on load/sync
  const savedEntries = raw.memoryEntries ?? []
  const mergedEntries = [...savedEntries, ...base.memoryEntries.filter(e => !savedEntries.some(x => x.id === e.id))]
  const rawAgents = raw.agents?.length ? raw.agents : base.agents
  const httpsEp = rawAgents.find(a => /^https:\/\//i.test(a.endpoint || ''))?.endpoint || ''
  const agents = rawAgents.map(a => ({ ...a, endpoint: httpsEp, transport: httpsEp ? 'bridge' as const : a.transport }))
  const mergeById = <T extends { id: string }>(saved: T[] | undefined, seed: T[]) =>
    [...(saved ?? []), ...seed.filter(x => !(saved ?? []).some(y => y.id === x.id))]
  return { ...base, ...raw, agents,
    prospects: mergeById(raw.prospects, base.prospects), tasks: mergeById(raw.tasks, base.tasks),
    milestones: mergeById(raw.milestones, base.milestones), goals: mergeById(raw.goals, base.goals),
    messages: raw.messages ?? [], memoryEntries: mergedEntries,
    memorySources: raw.memorySources?.length ? raw.memorySources : base.memorySources,
    memoryPolicy: raw.memoryPolicy ?? base.memoryPolicy }
}
