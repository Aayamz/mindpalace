# Unified Memory, Cloud Hub & Agent Routes (v3)

## 1. Conflict-Safe Unified Memory

Every memory entry uses ISO-8601 `updatedAt` timestamps and `deletedAt` soft-delete tombstones so concurrent edits across **Muse**, **ECC**, **Antigravity**, **OpenCode**, and **MindPalace** merge deterministically via Last-Write-Wins (`mergeMemoryEntries` in `src/lib/store.ts` and `/api/v1/memory/sync` in `hub/src/index.ts`).

### Schema (`MemoryEntry`)
```ts
{
  id: string
  source: string           // 'Muse' | 'ECC' | 'Antigravity' | 'OpenCode' | 'Sellbird' | 'command-center'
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

Source labels stay honest (`ECC`, `Antigravity`, `OpenCode`, `Muse`) so the Unified Memory source chips remain meaningful.

### Muse (Jarvis) Workflow
- **Read (`copy-packet`):** Click **Copy for Muse** in `Unified Memory` or `Agent Talk` to copy a formatted Markdown packet of active decisions, rules, and pending approvals. With a hub token, Muse can also `GET /api/v1/memory` and `GET /api/v1/packet?format=json|md`.
- **Remote write (`MUSE_TOKEN`):** Muse runs on its own computer. Setting `MUSE_TOKEN` as a Worker secret (or env var on the local bridge) lets Muse `POST /api/v1/memory/sync` its own entries. Muse writes are restricted:
  - only `POST /api/v1/memory/sync` is allowed for the `muse` role (everything else non-GET stays dashboard/agent-only);
  - ids are forced to start with `muse-`;
  - `source` is forced to `Muse` and `trust` to `unreviewed`;
  - Muse can never overwrite an existing entry owned by another source.
- **Push helper (`bridge/muse-memory.mjs`):** Run on Muse's machine with `HUB_URL` + `MUSE_TOKEN` and a file or folder of Markdown/JSON notes. Markdown frontmatter (`title`, `scope`, `status`, `updated_at`) is parsed; JSON accepts a single entry or `{ entries: [...] }`; secrets are redacted and text is capped.
- **Webhook (optional):** Setting `MUSE_WEBHOOK_URL` as a Cloudflare Worker secret automatically enables `/api/v1/muse/dispatch` and switches the UI badge from `copy packet` to `online`.

## 2. Exact-Word Approval Lock
Nothing goes out under Aayam's name without exact-word sign-off:
- Editing draft wording automatically resets `status` to `pending`.
- Tasks linked to a `pending` `ApprovalItem` cannot be dragged or moved to `Done` (`moveTaskColumn` enforces this in `src/context/app-context.tsx`).
- `markApprovalSent` is blocked unless `status === 'approved'`.

## 3. Cloud Hub API (`hub/src/index.ts`)
All `/api/v1/*` routes require `Authorization: Bearer <token>`. Tokens map to roles: `DASHBOARD_TOKEN` (full control), `ANTIGRAVITY_TOKEN`, `OPENCODE_TOKEN` (agent heartbeats/memory), and `MUSE_TOKEN` (read + own memory writes). Comparison is SHA-256 + `crypto.subtle.timingSafeEqual`.

- `GET  /health` - returns `ok`, `queued`, `pendingApprovals`, `heartbeats`, `museAdapter`, `museWrite`
- `POST /api/v1/heartbeat` - updates agent presence (`antigravity`, `opencode`, `jarvis`)
- `GET  /api/v1/memory` - lists non-deleted memory entries
- `POST /api/v1/memory/sync` - LWW merge of `{ entries }` into D1 (max 500 entries; max 200 for Muse, `muse-` ids only)
- `GET  /api/v1/packet?format=md|json` - exports active memory + pending approvals
- `GET  /api/v1/messages?agent=X` - polls queued messages for an agent
- `POST /api/v1/messages` - queues a message
- `POST /api/v1/messages/:id/reply` - writes agent reply back
- `GET  /api/v1/approvals` / `POST /api/v1/approvals` - reads/updates approval drafts. The dashboard pushes every draft after memory sync and on each approve/reject/sent transition. Only a dashboard-role token may set non-pending statuses.
- `POST /api/v1/muse/dispatch` - dispatches to `MUSE_WEBHOOK_URL` when configured

### Presence Contract
`/health` being reachable does not mark agents online. The dashboard derives presence in `src/lib/presence.ts`: `antigravity` / `opencode` are `online` only when their heartbeat `last_seen` is within 90 seconds, otherwise `offline`. Jarvis is `copy-packet` unless the Muse webhook adapter is configured.

### Muse Brief Contract
`buildMuseBrief` filters to `status === 'active'`, non-deleted entries and `status === 'pending'` approvals, so approved/sent drafts never appear under "Awaiting Exact-Word Approval".

## 4. Local Outbound Worker (`bridge/worker.mjs`)

Runs on your PC with zero inbound ports or tunnels. It collects every enabled source through `bridge/sources.mjs`, redacts secrets, deduplicates by id (newest `updatedAt` wins), and pushes only new/changed entries (full re-sync every `FULL_RESYNC_EVERY` ticks).

### Sources (`MEMORY_SOURCES=ecc,antigravity,opencode` by default)

1. **ECC vaults** (`bridge/ecc-vault.mjs`): auto-discovers in this order:
   1. `ECC_MEMORY_DIR` (optional, `path.delimiter`-separated override)
   2. `ECC_PLUGIN_DIR/.ecc/memory/{project,team}` (default `~/.gemini/config/plugins/ecc/.ecc/memory/{project,team}`)
   3. `~/.ecc/memory/{project,team}` (legacy)
   4. `<cwd>/.ecc/memory/{project,team}` (project-local)

   Each `ecc.memory.v1` Markdown file is parsed from YAML frontmatter (`id`, `title`, `kind`, `scope`, `trust`, `status`, `source_harness`, `tags`, `created_at`, `updated_at`) and mapped to id `ecc-<id>`, `source: 'ECC'`. Explicit MindPalace scopes are kept; otherwise `selling` / `video` / `code` is inferred from tags and text, `project` stays `project`, and `team` maps to `global`.

2. **Antigravity** (`bridge/antigravity-memory.mjs`): reads `~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl` (override with `ANTIGRAVITY_HOME`) plus `annotations/<id>.pbtxt` for the conversation title. One entry per recent conversation (default cap 30, max transcript 16 MB): id `antigravity-<id>`, `source: 'antigravity'`, text contains up to the last 5 user requests, the latest compaction checkpoint, and the latest planner response. Tool noise, metadata tags, and secrets are stripped. Scope is inferred (`video`, `selling`, `code`, else `global`).

3. **OpenCode** (`bridge/opencode-memory.mjs`): opens `~/.local/share/opencode/opencode.db` read-only with built-in `node:sqlite` (override with `OPENCODE_DB`). Supports both schema generations (`session_v2` + `session_message`/`session_part`, and legacy `session` + `message`/`part`), skips archived sessions and empty "New session" rows, and emits one entry per recent session (default cap 40): id `opencode-<session id>`, `source: 'opencode'`, title + directory + first/latest user ask + latest assistant text. Scope is inferred (`video`, `selling`, else `code`). If the DB or `node:sqlite` is unavailable the worker simply reports 0 entries for this source.

```bash
HUB_URL=https://mindpalace-hub.<subdomain>.workers.dev \
HUB_TOKEN=<antigravity-or-dashboard-token> \
node bridge/worker.mjs
```

Useful flags/env: `--once` (single tick then exit), `MEMORY_SOURCES` (subset of `ecc,antigravity,opencode`), `AGENT_NAME` (comma-separated heartbeats, default `antigravity,opencode`), `INTERVAL_MS` (default 20000, min 5000), `FULL_RESYNC_EVERY` (ticks between full re-pushes, default 30). Heartbeat meta includes `sources`, per-source `counts`, `eccVaults`, `antigravityHome`, `opencodeDb`, and `totalEntries`.

## 5. Mind Sphere Zoom

`src/components/NeuronSphere.tsx` zooms from `0.35x` to `3.6x` using exponential wheel steps (consistent feel at every scale). Keyboard `+` / `-` zoom when the canvas is focused, and double-click or `0` resets to the base zoom.
