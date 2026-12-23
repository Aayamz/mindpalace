# Aayam MindPalace v3

React 19 + TypeScript + Vite, Tailwind CSS v4, Radix UI (`dialog`, `context-menu`, `checkbox`, `progress`, `separator`, `label`, `slot`), `vaul` slide-over drawers, Lucide icons, Instrument Sans Variable + JetBrains Mono Variable, `cmdk` command palette, `sonner` toasts, and `@number-flow/react`.

Data seeds from `src/lib/data.ts`, migrates automatically from `aayam-command-center-v2`, and persists locally under `aayam-mindpalace-v3`.

## Local Development

```bash
npm install
npm start               # starts local hub (:8790) + memory worker + web UI (:4174)
npm run start:prod      # same, but serves the built dist/ (run npm run build first)
npm run dev             # web UI only (http://127.0.0.1:4174)
npm run build           # tsc --noEmit && vite build
npm test                # Vitest: memory merge, presence, graph, Muse brief
npm run test:bridge     # Node test runner: bridge collectors, Muse push, ECC vault
npm run test:coverage   # 80%+ coverage gate on core lib modules
npm run lint            # oxlint src bridge scripts
npm run ecc:scan        # show discovered ECC vaults + entry count
npm run sources:scan    # show every local memory source + unique entry count
npm run muse:push -- <file-or-dir>   # push Muse memory to a hub (needs MUSE_TOKEN)
```

`npm start` launches the local hub, the outbound memory worker, and the Vite dev server in one terminal with prefixed logs (`[hub]`, `[worker]`, `[web]`). Open http://127.0.0.1:4174; the UI pulls hub memory automatically on load and every 30s, so ECC, Antigravity, OpenCode, and Muse entries appear without pressing **Sync** (**Sync** still pushes local edits back). `Ctrl+C` stops all three. If a local hub is already running on `:8790`, the launcher reuses it. Ports can be changed with `BRIDGE_PORT` / `WEB_PORT`.

To feed a deployed Cloudflare Hub from this machine, start with `HUB_URL=https://<hub>.workers.dev HUB_TOKEN=<token> npm start` (the worker pushes there while the local UI stays on `:8790`).

Push to GitHub and deploy to Vercel only after previewing on `localhost` and confirming. Never commit `token.txt`, `tunnel-url.txt`, or `.env`.

## Using on a Phone

The Hub URL and Bearer token live in this browser's `localStorage`, so a phone does not share the desktop's settings. The phone also cannot reach your PC's `127.0.0.1` bridge — point it at the deployed HTTPS Cloudflare Hub instead.

1. Deploy `hub/` (see below) and set the dashboard build variable `VITE_HUB_URL=https://<hub>.workers.dev` in Vercel (URL only — never put a token in a `VITE_` variable).
2. Allow the dashboard's origin on the Worker so browser CORS succeeds:
   `cd hub && npx wrangler secret put HUB_ALLOWED_ORIGINS` → paste `https://<your-dashboard>.vercel.app,http://127.0.0.1:4174,http://localhost:4174`.
   The Worker checks this list on every request; an origin that is missing shows up as "Hub unreachable".
3. On the phone: **menu → Hub settings** (or tap the status label in the header), paste the HTTPS Hub URL and your `HUB_TOKEN`, then **Save & Test**. The mobile drawer now includes the same Hub settings card as the desktop sidebar.

The local bridge (`bridge/server.mjs`) listens only on `127.0.0.1`, so a phone on the LAN cannot reach it directly. Use the deployed HTTPS Cloudflare Hub on the phone, or expose both servers yourself and add the phone's page origin to the bridge/Worker `ALLOWED_ORIGINS` list.

## Architecture (v3)

- **UI System (`Techademy-SX` pattern):** Persistent `AppShell` sidebar + mobile `vaul` drawer, 7 dedicated views (`Overview`, `Mind Sphere`, `Unified Memory`, `Pipeline & Approvals`, `Prospects`, `Agent Talk`, `Agent Activity`), right-click `EntityContextMenu`, slide-over `EntityDrawer`, `spotlight-card` KPI strip, and `beam-card` approval-gated cards.
- **Mind Sphere 2.0 (`src/components/NeuronSphere.tsx` + `src/lib/graph.ts`):** Clustered neural canvas with `clusters | sphere | helix | orbit` morphing, semantic cross-links, gold signal pulses, collision-culled labels, and click-to-open drawers. Scroll (or `+` / `-`) zooms from `0.35x` to `3.6x`; double-click or `0` resets the view.
- **Cloud Hub (`hub/`):** Cloudflare Worker + D1 database providing a stable HTTPS endpoint (eliminating `tunnelmole` URLs) with SHA-256 timing-safe Bearer auth, LWW memory sync, exact-word approvals, agent heartbeats, a cursor-based activity feed, and a `MUSE_WEBHOOK_URL` adapter slot.
- **Memory Worker (`bridge/worker.mjs` + `bridge/sources.mjs`):** Outbound Node daemon that aggregates three local sources into one LWW stream:
  - **ECC** `ecc.memory.v1` vaults (new plugin install `~/.gemini/config/plugins/ecc/.ecc/memory/project`, legacy `~/.ecc/memory/project`, project-local `.ecc/memory/project`, or `ECC_MEMORY_DIR`).
  - **Antigravity** conversation history (`~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` + annotations; override with `ANTIGRAVITY_HOME`).
  - **OpenCode** SQLite history (`~/.local/share/opencode/opencode.db`, read-only via `node:sqlite`; override with `OPENCODE_DB`).
  It pushes changed entries, posts heartbeats with per-source counts, and polls queued messages without exposing your PC. Agent presence only turns green on a heartbeat fresher than 90s.
- **Agent Activity & Work (`bridge/agent-updates.mjs`, `/api/v1/activity`, `/api/v1/work-items`):** Dashboard task changes enter a cursor-based feed; agent machines poll by cursor and receive a Markdown digest. Antigravity, OpenCode, Muse, and Instinct can submit tasks, drafts, or notes, with source identity forced from their own token and retries made idempotent. The dashboard lets you decide whether to add submissions to tasks, approval-gated drafts, or memory. Agent credentials cannot read approvals/messages or approve/publish.
- **Remote Agent Write:** Muse and Instinct can run on separate computers with their own role tokens. Memory sync forces source labels/ID prefixes (`Muse`/`muse-*`, `Instinct`/`instinct-*`) and unreviewed trust; both can submit work items without approval or publishing access. Muse's file collector remains `bridge/muse-memory.mjs`; Instinct can use the same memory-sync contract. Supabase is not required.
- **Local Fallback (`bridge/server.mjs`):** Zero-dependency atomic local HTTP bridge (`http://127.0.0.1:8790`) for offline/local-only previews.

## Local Memory Preview

```bash
npm start                         # hub + worker + web UI in one command
# or run the pieces separately:
npm run sources:scan              # verify ECC, Antigravity, and OpenCode are discovered
node bridge/server.mjs            # terminal 1 - local bridge on :8790
node bridge/worker.mjs --once     # terminal 2 - push memory + heartbeat
# then open http://127.0.0.1:4174, Hub settings -> http://127.0.0.1:8790, click Sync
```

Override discovery with `ECC_MEMORY_DIR` (`;`-separated directories on Windows), `ANTIGRAVITY_HOME`, or `OPENCODE_DB`. Limit sources with `MEMORY_SOURCES=ecc,antigravity,opencode` (any subset). Point `HUB_URL` / `HUB_TOKEN` at a deployed Cloudflare Hub. `--once` runs a single tick and exits; default interval is 20s (minimum 5s).

## Muse on Its Own Computer

```bash
# 1. On the hub: set the secret once
cd hub
npx wrangler secret put MUSE_TOKEN

# 2. On Muse's machine: point at the hub and push a folder of Markdown/JSON notes
HUB_URL=https://mindpalace-hub.<subdomain>.workers.dev \
MUSE_TOKEN=<muse-token> \
node bridge/muse-memory.mjs /path/to/muse-memory
```

Markdown files use optional frontmatter (`title`, `scope`, `status`, `updated_at`); JSON files can be a single entry or `{ "entries": [...] }`. Ids are always prefixed `muse-`, source is forced to `Muse`, and trust stays `unreviewed`. Muse can also `GET /api/v1/memory` and `GET /api/v1/packet` to read the palace. The local bridge honors `MUSE_TOKEN` the same way when started with it set.

## Deploying the Cloudflare Hub (`hub/`)

```bash
cd hub
npx wrangler d1 create mindpalace-hub
# Paste the returned database_id into hub/wrangler.jsonc
npx wrangler d1 execute mindpalace-hub --remote --file=schema.sql
npx wrangler secret put DASHBOARD_TOKEN
# Agent roles: ANTIGRAVITY_TOKEN, OPENCODE_TOKEN, MUSE_TOKEN, INSTINCT_TOKEN
npx wrangler deploy
```

## Migrating Legacy Bridge Data

```bash
HUB_URL=https://mindpalace-hub.<subdomain>.workers.dev \
HUB_TOKEN=<your-token> \
node bridge/migrate-from-json.mjs c:/Users/Admin/Downloads/aayam-bridge/data.json
```

See `docs/UNIFIED-MEMORY-AND-ROUTES.md` for full API and memory contract details.
