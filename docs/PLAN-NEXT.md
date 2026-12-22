# MindPalace Next Plan — UI/UX improvements & remaining milestones

_Last updated: 22 Dec 2026 · Live: https://mindpalace-six-rust.vercel.app_

## 1. Where we are now

- Cloud Hub (Worker + D1) is live at `aayam-mindpalace-hub.mindpalace-hub.workers.dev`.
- All four agents have their own role tokens: **Muse** (`jarvis`), **Instinct**, **Antigravity**, **OpenCode**.
- Connect kit (`bridge/connect.mjs`) lets any agent PC pull memory, send memories/notes/tasks/drafts, heartbeat, and receive approval notifications.
- Mind Sphere shows **Global Mind** (unified ECC memory) with a memory node + agent neuron per agent.
- Dashboard approvals create `approval.*` events addressed to the owning agent; `watch` surfaces them in `agent-updates.md`.
- Muse and Instinct are connected.

---

## 2. Remaining from the initial plan

| # | Item | Status | Notes |
|---|------|--------|-------|
| 1 | Shared work / agent sync (activity feed, work items, approvals) | **Done** | Live; 57 frontend + 52 bridge tests passing |
| 2 | Instinct as a full agent | **Done** | Token, presence, owner, heartbeat, whoami, memory sync |
| 3 | Muse + Instinct direct connection | **Connected** | Confirm both show online in Mind Sphere and their memory nodes grow; make `watch` auto-start on boot |
| 4 | File / PDF submissions (Cloudflare R2) | **Not started** | Needed for Markdown/PDF uploads and attachments from dashboard and agents |
| 5 | Agent wake hook | **Not started** | Agents currently poll every 20s; add optional wake/trigger when an approval or message arrives |
| 6 | PWA (phone access, online only) | **Not started** | Manifest, icons, install prompt, mobile layout, safe areas; offline not needed |
| 7 | CMS | **Not started** | Scope agreed: content slate + drafts/approvals pipeline |
| 8 | Channels (outreach / publishing) | **Not started** | Scope agreed: email, LinkedIn, YouTube |
| 9 | Electron desktop app (if needed) | **Optional** | Only if always-on worker/tray + auto-start on PC is not good enough with Task Scheduler |
| 10 | Housekeeping | **Small** | Clean the "Connector smoke test" activity record; confirm watcher survives reboot |

**Deferred earlier, still valid:** no offline PWA support, no Supabase, no live external sending without exact-word approval.

---

## 3. UI/UX audit — what feels rough today

### Cross-cutting / navigation
- **Header presence strip omits Instinct** (`AppShell.tsx` shows Antigravity, opencode, Muse only), and "opencode" is lowercase while others are title case.
- **Sidebar hub button shows Antigravity's presence badge**, not whether the Hub itself is reachable — misleading when Antigravity is offline but the Hub is fine.
- **Naming drift:** "Jarvis (Muse)" appears in Talk page and prompts; raw ids (`jarvis`, `opencode`) are shown in threads and composer labels. Everywhere should say **Muse**, **Instinct**, **Antigravity**, **OpenCode**.
- **Command palette** has no "Agent activity" entry, no "Connect an agent" action, and no record search (only static actions).

### Mind Sphere
- **Dead button:** "Open full record" shows for the new `agent-memory` nodes, but `openLinkedDrawer` has no handler for them.
- **No legend** for node types/branches or the brain → memory → agent hierarchy.
- **No per-agent focus:** the Agents filter shows 9 nodes (Global Mind + 4 memory nodes + 4 agents) plus edges; a "focus on Muse" or "focus on Instinct" view would make each agent's memory clearer.
- **Dense labels** with 36 memory nodes on compact Overview preview; labels overlap on smaller screens.
- **Memory count is static until next graph build** — okay, but a subtle "recently synced" pulse would help users see live updates.

### Overview
- Hardcoded copy: "15 drafts ready · 0 sent", "Milestones to 10 Jan", and the "Verify addresses via Reoon before Batch 1 sends" note. These should come from state or be removed.
- No at-a-glance **agent status strip** (4 agents + online/offline + memory count + last heartbeat) even though this is now the main purpose of the dashboard.
- Pending approvals alert is good; make the button scroll directly to the approval queue/inbox.

### Agent activity
- No filter tabs (All / Submissions / Approvals / Tasks) and no unread count/badge in the sidebar.
- Approval events show the body but not clearly **which agent they are addressed to** ("Approved for Muse").
- Accepting a submission is one-click with no preview/confirmation or link to the created item.
- No empty state for the approval inbox when nothing is pending.

### Talk
- Agent selector grid is `md:grid-cols-3` for **4 agents** — uneven layout.
- "Jarvis (Muse) mode" and copy-packet wording is outdated now that Muse uses the connect kit.
- Raw agent ids in thread headers, composer, and placeholders.
- "Poll replies" only exists for non-Muse agents; behavior is unclear for Instinct.

### Memory / Pipeline / Prospects
- Memory page description omits Instinct.
- **Keyboard accessibility:** memory rows, prospect rows, pipeline cards, and approval cards are clickable `<div>`s with no keyboard handler (lint already warns about this on Prospects).
- Memory list has no pagination/virtualization for 100+ entries; search works but no result count.
- Pipeline cards are drag-only for moving stages — add a "Move to…" menu/buttons for mobile and keyboard users.
- Prospects page header says "40 scored prospects" and Reoon note hardcoded; should reflect actual count and be editable.

### Mobile / PWA readiness
- Presence strip hidden below `md`; no compact agent status on mobile.
- Some grids and action rows are tight on small screens; touch targets on filter pills are small.
- No manifest/icons/install prompt yet (PWA milestone).

---

## 4. Prioritized UI/UX plan

### Phase A — Make the 4-agent connection obvious (P0, small, ~1 day) — **Done**
Goal: anyone opening the dashboard instantly sees the brain, the 4 agents, and whether each is connected.

1. **Header + sidebar truth**
   - Show all four agents (Muse, Instinct, Antigravity, OpenCode) with presence dots; tooltip with last heartbeat/status.
   - Sidebar bottom card shows Hub reachability separately from agent presence.
2. **"Connect an agent" panel** (in Hub settings drawer or new small page)
   - Per agent: online status, last heartbeat, memory count, token configured yes/no.
   - Copy button for the connect prompt (from `docs/CONNECT-AGENT.md`) pre-filled with that agent's name.
   - Quick command cheat sheet (`status`, `sync`, `watch`).
3. **Overview agent strip** above the KPI grid: 4 compact agent cards (status + memory count + click → focus in Sphere).
4. **Mind Sphere fixes**
   - Hide or wire "Open full record" for `agent-memory` nodes (open the agent's memory list or agent drawer).
   - Add a small legend (Global Mind / Agent memory / Agent / Memory / Work / Prospects).
   - Add per-agent focus pills in the Agents branch filter.
5. **Naming cleanup** across Talk, AppShell, MemoryPage, prompts: no "Jarvis", no raw ids in visible copy.
6. **Command palette**: add Agent activity, Connect agent, and jump to each agent in Mind Sphere.

**Acceptance:** header shows all 4 agents with live status; Hub status is accurate; Connect panel gives a copyable prompt for any agent; no dead buttons in Sphere; no "Jarvis" or raw ids in visible UI.

**Shipped (22 Dec 2026):**
- Shared helpers: `src/lib/agents.ts` (display names, memory counts, connection state) and `src/lib/connectPrompt.ts` (copyable setup prompt + cheat sheet), both unit-tested.
- Header + sidebar: all 4 agents with presence, sidebar agent list opens that agent in Mind Sphere; Hub card shows Hub reachability via `HubStatusBadge`.
- Connect-an-agent panel in Hub settings drawer: per-agent status, last heartbeat, memory count, token state, copyable prompt (placeholder token only), command cheat sheet.
- Overview: 4 compact agent cards above KPIs (click → focus in Sphere); state-driven KPI foot, approval alert and milestone deadline.
- Mind Sphere: agent focus pills, legend, `agent-memory` nodes highlighted gold and no dead "Open full record" button.
- Naming cleanup in Talk, AppShell, MemoryPage, EntityDrawer, brief heading; Command palette has Agent activity, Connect an agent, and Focus <agent> in Mind Sphere.
- Verified: 71 frontend tests + 52 bridge tests, lint, build.

### Phase B — Faster daily work (P1, ~1–2 days)
1. **Activity page:** filter tabs (All / Submissions / Approvals / Tasks), target agent chip on approval events ("for Muse"), unread count badge on sidebar, "View created item" link after accept.
2. **Accessibility pass:** convert clickable rows/cards to `<button>`/`<a>` or add `role`, `tabIndex`, `onKeyDown`; keep context menus working; clear focus rings.
3. **Pipeline:** "Move to…" menu on cards (mobile/keyboard alternative to drag); empty state for approvals inbox; show linked draft status on cards.
4. **Overview:** replace hardcoded strings with state values (drafts count, deadline, prospect count) — _done in Phase A_; remove stale Reoon note or make it a dismissible checklist item — _done in Phase A_; make approval alert jump to the queue — _done in Phase A_.
5. **Search:** Command palette searches memory entries, prospects, approvals, tasks by title/text and opens the record drawer.
6. **Responsive:** mobile agent strip, 2×2 agent cards in Talk, larger tap targets on filter pills.

**Acceptance:** full keyboard navigation on Memory/Prospects/Pipeline/Activity; no stale hardcoded copy; Activity filters and unread badge work; mobile layout has no cramped grids.

### Phase C — Mind Sphere depth (P1, ~1 day)
1. Per-agent focus mode: clicking an agent or its memory node dims everything except that agent → its memory node → its entries → Global Mind.
2. Smarter label decluttering (show labels for hubs/selected/hover; hide crowded leaf labels until zoom).
3. "Recently synced" pulse on new memory entries; count badges update live.
4. Performance check with 150+ memory nodes (cap leaves, keep hub counts accurate).

**Acceptance:** smooth rotation/zoom at 150+ entries; focused agent view is readable; new memories visibly appear.

### Phase D — PWA-ready mobile shell (part of PWA milestone)
- Installable manifest + icons + theme color; standalone display.
- Bottom mobile nav or improved drawer with all 4 agents' presence.
- Safe-area padding, 44px tap targets, no horizontal scroll on 360px width.
- Hub URL/token setup usable on a phone (paste + save + test).

---

## 5. Recommended order

1. **Phase A** (quick, high impact — makes the current 4-agent setup feel finished).
2. **Phase B + C** (daily-use polish and Mind Sphere depth).
3. **PWA milestone** (includes Phase D) — phone access.
4. **R2 file/PDF submissions**.
5. **Agent wake hook** (auto-trigger agents on approval/message).
6. **CMS** and **channels** (scope with Aayam first).
7. **Electron** only if Task Scheduler watcher is not reliable enough.

## 6. Decisions (answered 22 Dec 2026)

- **CMS:** content slate + drafts/approvals pipeline.
- **Channels:** email, LinkedIn, YouTube.
- **Wake hook:** yes, if feasible (optional wake/trigger when an approval or message arrives; the 20s watcher stays as fallback).
- **PWA:** later — phone access only, offline not needed.
- **Order confirmed:** Phase A → Phase B/C → PWA → R2 uploads → wake hook → CMS → channels → Electron (optional).
