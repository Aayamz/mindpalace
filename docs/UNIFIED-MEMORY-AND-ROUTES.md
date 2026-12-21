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
- `GET  /api/v1/approvals` / `POST /api/v1/approvals` — reads/updates approval drafts
- `POST /api/v1/muse/dispatch` — dispatches to `MUSE_WEBHOOK_URL` when configured

## 4. Local Outbound Worker (`bridge/worker.mjs`)
Runs on your PC with zero inbound ports or tunnels:
```bash
HUB_URL=https://mindpalace-hub.<subdomain>.workers.dev \
HUB_TOKEN=<your-token> \
ECC_MEMORY_DIR=C:\Users\Admin\.ecc\memory\project \
node bridge/worker.mjs
```
