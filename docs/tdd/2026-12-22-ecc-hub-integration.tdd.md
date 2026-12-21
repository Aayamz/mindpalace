# TDD Evidence — ECC Vault Sync, Honest Presence, Approval Push

Date: 2026-12-22
Source plan: none provided; user journeys derived during this run.
Baseline checkpoint: `fe8495d chore: checkpoint v3 command center work before ECC hub integration`

## User journeys

1. As the operator, I want the outbound worker to find the newly installed ECC memory vault automatically, so I can sync ECC decisions into MindPalace without maintaining a stale hard-coded path.
2. As the operator, I want agent presence to reflect real heartbeats, so a reachable hub never makes offline agents look online.
3. As the operator, I want approval drafts pushed to the hub on sync and on every status change, so the hub reflects the exact-word approval gate.
4. As the operator, I want the Muse brief to list only active memory and pending approvals, so approved or sent drafts are not repeated as awaiting approval.
5. As the operator, I want to filter unified memory by source (ECC, Muse, Sellbird) and status, so imported ECC entries are easy to inspect.

## Task report

### 1. ECC vault parser and collector (`bridge/ecc-vault.mjs`)

- Wrote `bridge/ecc-vault.test.mjs` first. `node --test bridge/ecc-vault.test.mjs` failed with `ERR_MODULE_NOT_FOUND` for `bridge/ecc-vault.mjs` (RED).
- Implemented `parseEccDocument`, `toMemoryEntry`, `inferScope`, `discoverEccVaults`, `collectEccEntries` and a `node bridge/ecc-vault.mjs` scan CLI.
- Re-ran `node --test bridge/ecc-vault.test.mjs`: 10 tests passed, 0 failed (GREEN).
- Real scan: `node bridge/ecc-vault.mjs` discovered `C:\Users\Admin\.gemini\config\plugins\ecc\.ecc\memory\project`, scanned 2 Markdown files, produced 2 entries, skipped 0.

### 2. Outbound worker (`bridge/worker.mjs`)

- Replaced the stale `~/.ecc/memory/project` default with `discoverEccVaults()`; maps entries to `ecc-<id>` ids, pushes incrementally with periodic full resync, posts heartbeat metadata, polls messages, supports `--once`.
- Verified end-to-end against `bridge/server.mjs`: `node bridge/worker.mjs --once` logged `synced 2/2 ECC entries from 2 file(s)`; `/api/v1/memory` returned both ECC entries with scope `video`.

### 3. Presence (`src/lib/presence.ts`)

- Wrote `src/lib/presence.test.ts` first. `npx vitest run` failed because `@/lib/presence` could not be resolved (RED).
- Implemented `HEARTBEAT_FRESH_MS = 90_000` and `presenceFromHealth()`.
- Wired `src/context/app-context.tsx` `checkPresence` to derive presence from `presenceFromHealth(res.data)`.
- Re-ran `npx vitest run`: presence tests passed (GREEN).

### 4. Muse brief and hub client (`src/lib/hubClient.ts`)

- Wrote `src/lib/hubClient.test.ts`. RED failure: `buildMuseBrief` reported `Pending approvals: 2` when one draft was already approved, because it used every passed approval without filtering `status === 'pending'`.
- Changed `buildMuseBrief(entries, approvals)` to filter pending approvals internally; added request/auth/error/mixed-content tests for `hubClient`.
- Re-ran `npx vitest run`: GREEN.

### 5. Approval push and Sync error states (`src/context/app-context.tsx`)

- Added `pushApprovalToHub` and called `hubClient.pushApproval` for every draft during `syncMemory`, plus on `approveDraft`, `rejectDraft`, `markApprovalSent`, and draft create/update.
- Added missing-Hub-URL and mixed-content guards to `syncMemory`, and surfaced approval push failures in sync status.
- Verified through browser smoke: after clicking Sync, the local bridge held 3 approvals (`apr_li_thu:pending`, `apr_li_wed:pending`, `apr_batch1:pending`).

### 6. Unified memory source filter (`src/pages/MemoryPage.tsx`)

- Added a source filter row derived from live entries. In browser smoke, the Source row showed `all sources 34`, `ECC 4`, `Muse 27`, `Sellbird 3`; selecting ECC displayed the synced `Approved 38 video-shotcraft Shots…` entry.

### 7. Test tooling and docs

- Added `vitest`, `@vitest/coverage-v8`, `vitest.config.ts`, and scripts `test`, `test:watch`, `test:coverage`, `test:bridge`, `test:all`, `lint`, `ecc:scan`.
- Updated `README.md`, `docs/UNIFIED-MEMORY-AND-ROUTES.md`, and the Hub settings drawer help text.
- Added inline favicon to `index.html` to remove the `/favicon.ico` 404 console error.

## Test specification

| # | What is guaranteed | Test file | Type | Result | Evidence |
|---|--------------------|-----------|------|--------|----------|
| 1 | ECC `ecc.memory.v1` frontmatter parses, including quoted colons/CRLF; missing id/body is rejected | `bridge/ecc-vault.test.mjs` | unit | PASS | `npm run test:bridge` — 10/10 passed |
| 2 | ECC docs map to LWW entries with normalized timestamps, trust/status, and inferred scopes (`selling`, `video`, `project`) | `bridge/ecc-vault.test.mjs` | unit | PASS | `npm run test:bridge` |
| 3 | Discovery order finds `ECC_MEMORY_DIR`, new plugin install, legacy home; dedupes and ignores missing dirs | `bridge/ecc-vault.test.mjs` | unit | PASS | `npm run test:bridge` |
| 4 | Collector walks nested `.md` files, skips malformed files, keeps newest duplicate id | `bridge/ecc-vault.test.mjs` | unit | PASS | `npm run test:bridge` |
| 5 | Agents show `online` only when heartbeat is within 90s; future-dated or malformed heartbeats are offline; Muse is `online` only for webhook adapter | `src/lib/presence.test.ts` | unit | PASS | `npm test` — 29/29 passed |
| 6 | Seed state has approval-gated pending drafts and matching approval links | `src/lib/store.test.ts` | unit | PASS | `npm test` |
| 7 | Memory merge is last-write-wins, applies tombstones, normalizes malformed rows, sorts newest first | `src/lib/store.test.ts` | unit | PASS | `npm test` |
| 8 | Hydration restores missing seed entries while respecting tombstones, migrates legacy tasks, drops `lastSync: 'never'` | `src/lib/store.test.ts` | unit | PASS | `npm test` |
| 9 | Mind graph keeps unique node ids, valid edges, 8 hubs, ECC→opencode links, pending-approval alerts, and caps bulk nodes | `src/lib/graph.test.ts` | unit | PASS | `npm test` |
| 10 | Muse brief contains only active, non-deleted memory and pending approvals, grouped by scope | `src/lib/hubClient.test.ts` | unit | PASS | `npm test` |
| 11 | Hub client rejects missing/mixed-content endpoints, sends Bearer auth, maps 401/5xx/network errors, posts approvals, polls messages by agent | `src/lib/hubClient.test.ts` | unit | PASS | `npm test` |

## Coverage

Command: `npm run test:coverage`

Measured over `store.ts`, `presence.ts`, `graph.ts`, `hubClient.ts`:

- Statements: 96.96% (192/198)
- Branches: 92.85% (169/182)
- Functions: 92.15% (47/51)
- Lines: 98.19% (163/166)

Configured thresholds (80% across all four metrics) passed.

Known gaps: coverage is scoped to the four core `src/lib` modules; React pages/components and `bridge/worker.mjs` orchestration are not included in the coverage denominator. Those areas are exercised only by the end-to-end smoke run.

## End-to-end verification

Commands run after `npm run build`:

- `node bridge/server.mjs` (local hub on `127.0.0.1:8790`)
- `npm run preview` (`127.0.0.1:4174`)
- `node bridge/worker.mjs --once`
- Playwright smoke against the preview build

Observed:

- Worker discovered `C:\Users\Admin\.gemini\config\plugins\ecc\.ecc\memory\project` and synced 2 ECC entries.
- Header presence read `ANTIGRAVITY ONLINE · OPENCODE OFFLINE · MUSE COPY PACKET` (matching one heartbeat from the worker).
- Clicking Sync produced `Synced 34 active memory entries · 3 approval drafts`.
- Unified Memory → Source → ECC showed the synced ECC entries.
- Console errors: 0. Page errors: 0.
- `npx tsc --noEmit` passed; `npm run lint` (oxlint) passed with 0 warnings.
- Local bridge stored 3 pending approvals after the sync.

## One-command local launcher (`npm start`)

Added `scripts/dev-all.mjs` (`npm start`, `npm run dev:all`, `npm run start:prod`) to run the local hub, ECC worker, and Vite web server in one terminal with prefixed logs and tree cleanup on exit.

Observed during verification:

- `node scripts/dev-all.mjs` started all three processes; `http://127.0.0.1:4174` returned 200.
- The worker synced the 2 live ECC entries into `http://127.0.0.1:8790`; `/health` listed an `antigravity` heartbeat.
- Playwright smoke against the dev server passed with 0 console errors and 0 page errors; Sync produced `Synced 34 active memory entries · 3 approval drafts`.
- Reuse path verified: with an external bridge already on `:8790`, the launcher logged `reusing it`, and killing the launcher left the external hub alive.
- Killing the launcher's process tree released both ports `4174` and `8790`.

Not covered: the Cloudflare Worker (`hub/src/index.ts`) has no local test harness or `package.json` in this repo, so it was not typechecked or deployed here. Target acceptance for a deployed hub is not performed.
