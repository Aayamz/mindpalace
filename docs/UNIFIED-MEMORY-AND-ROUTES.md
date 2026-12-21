# Unified Memory, Cloud Hub & Agent Routes (v3)

## 1. Conflict-Safe Unified Memory

Every memory entry uses ISO-8601 `updatedAt` timestamps and `deletedAt` soft-delete tombstones so concurrent edits across **Muse**, **Antigravity**, **opencode (ECC)**, and **MindPalace** merge deterministically via Last-Write-Wins (`mergeMemoryEntries` in `src/lib/store.ts` and `/api/v1/memory/sync` in `hub/src/index.ts`).

### Schema (`MemoryEntry`)
```ts
{
  id: string
  source: string           // 'Muse' | 'ECC' | 'Antigravity' | 'Sellbird' | 'command-center'
  scope: 'global' | 'project' | 'selling' | 'video' | 'code'
  text: string
  confidence: number       // 0..1
  status: 'active' | 'superseded' | 'archived'
  trust: 'unreviewed' | 'verified'
  supersededBy?: string | null
  updatedAt: string        // ISO-8601
  deletedAt?: string | null
}
```

### Muse (Jarvis) Workflow
- **Today (`copy-packet`):** Click **Copy for Muse** in `Unified Memory` or `Agent Talk` to copy a formatted Markdown packet of active decisions, rules, and pending approvals. Paste replies back into the Jarvis thread.
- **Future (`webhook`):** Setting `MUSE_WEBHOOK_URL` as a Cloudflare Worker secret automatically enables `/api/v1/muse/dispatch` and switches the UI badge from `copy packet` to `online`.

## 2. Exact-Word Approval Lock
Nothing goes out under Aayam's name without exact-word sign-off:
- Editing draft wording automatically resets `status` to `pending`.
- Tasks linked to a `pending` `ApprovalItem` cannot be dragged or moved to `Done` (`moveTaskColumn` enforces this in `src/context/app-context.tsx`).
- `markApprovalSent` is blocked unless `status === 'approved'`.

## 3. Cloud Hub API (`hub/src/index.ts`)
All `/api/v1/*` routes require `Authorization: Bearer <HUB_TOKEN>` (validated with SHA-256 + `crypto.subtle.timingSafeEqual`).

- `GET  /health` — returns `ok`, `queued`, `pendingApprovals`, `heartbeats`, `museAdapter`
- `POST /api/v1/heartbeat` — updates agent presence (`antigravity`, `opencode`, `jarvis`)
- `GET  /api/v1/memory` — lists non-deleted memory entries
- `POST /api/v1/memory/sync` — LWW merge of `{ entries }` into D1
- `GET  /api/v1/packet?format=md|json` — exports active memory + pending approvals
- `GET  /api/v1/messages?agent=X` — polls queued messages for an agent
- `POST /api/v1/messages` — queues a message
- `POST /api/v1/messages/:id/reply` — writes agent reply back
- `GET  /api/v1/approvals` / `POST /api/v1/approvals` — reads/updates approval drafts. The dashboard pushes every draft after memory sync and on each approve/reject/sent transition. Only a dashboard-role token may set non-pending statuses.
- `POST /api/v1/muse/dispatch` — dispatches to `MUSE_WEBHOOK_URL` when configured

### Presence Contract
`/health` being reachable does not mark agents online. The dashboard derives presence in `src/lib/presence.ts`: `antigravity` / `opencode` are `online` only when their heartbeat `last_seen` is within 90 seconds, otherwise `offline`. Jarvis is `copy-packet` unless the Muse webhook adapter is configured.

### Muse Brief Contract
`buildMuseBrief` filters to `status === 'active'`, non-deleted entries and `status === 'pending'` approvals, so approved/sent drafts never appear under "Awaiting Exact-Word Approval".

## 4. Local Outbound Worker (`bridge/worker.mjs`)
Runs on your PC with zero inbound ports or tunnels. It auto-discovers ECC vaults in this order:
1. `ECC_MEMORY_DIR` (optional, `path.delimiter`-separated override)
2. `ECC_PLUGIN_DIR/.ecc/memory/{project,team}` (defaults to the new install `~/.gemini/config/plugins/ecc/.ecc/memory/{project,team}`)
3. `~/.ecc/memory/{project,team}` (legacy)
4. `<cwd>/.ecc/memory/{project,team}` (project-local)

Each `ecc.memory.v1` Markdown file is parsed from its YAML frontmatter (`id`, `title`, `kind`, `scope`, `trust`, `status`, `source_harness`, `tags`, `created_at`, `updated_at`) and mapped to a MindPalace entry with id `ecc-<id>`, `source: 'ECC'`, and normalized timestamps. Scope handling: an explicit MindPalace scope is kept; otherwise `selling` / `video` / `code` is inferred from tags and text, `project` stays `project`, and ECC's `team` maps to `global`. Malformed files are skipped; duplicate ids keep the newest `updatedAt`.

```bash
HUB_URL=https://mindpalace-hub.<subdomain>.workers.dev \
HUB_TOKEN=<your-token> \
node bridge/worker.mjs
```

Useful flags/env: `--once` (single tick then exit), `AGENT_NAME` (default `antigravity`), `INTERVAL_MS` (default 20000, min 5000), `FULL_RESYNC_EVERY` (ticks between full re-pushes, default 30). Only new/changed entries are pushed each tick; the heartbeat meta lists discovered vault paths and entry counts.
