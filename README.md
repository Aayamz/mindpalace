# Aayam MindPalace v3

React 19 + TypeScript + Vite, Tailwind CSS v4, Radix UI (`dialog`, `context-menu`, `checkbox`, `progress`, `separator`, `label`, `slot`), `vaul` slide-over drawers, Lucide icons, Instrument Sans Variable + JetBrains Mono Variable, `cmdk` (`⌘K`), `sonner` toasts, and `@number-flow/react`.

Data seeds from `src/lib/data.ts`, migrates automatically from `aayam-command-center-v2`, and persists locally under `aayam-mindpalace-v3`.

## Local Development

```bash
npm install
npm start               # starts local hub (:8790) + ECC worker + web UI (:4174)
npm run start:prod      # same, but serves the built dist/ (run npm run build first)
npm run dev             # web UI only (http://127.0.0.1:4174)
npm run build           # tsc --noEmit && vite build
npm test                # Vitest: memory merge, presence, graph, Muse brief
npm run test:bridge     # Node test runner: ECC vault parser/collector
npm run test:coverage   # 80%+ coverage gate on core lib modules
npm run lint            # oxlint src bridge scripts
npm run ecc:scan        # show discovered ECC vaults + entry count
```

`npm start` launches the local hub, the ECC outbound worker, and the Vite dev server in one terminal with prefixed logs (`[hub]`, `[worker]`, `[web]`). Open http://127.0.0.1:4174 and click **Sync** to pull ECC entries. `Ctrl+C` stops all three. If a local hub is already running on `:8790`, the launcher reuses it. Ports can be changed with `BRIDGE_PORT` / `WEB_PORT`.

Push to GitHub and deploy to Vercel only after previewing on `localhost` and confirming. Never commit `token.txt`, `tunnel-url.txt`, or `.env`.

## Architecture (v3)

- **UI System (`Techademy-SX` pattern):** Persistent `AppShell` sidebar + mobile `vaul` drawer, 6 dedicated views (`Overview`, `Mind Sphere`, `Unified Memory`, `Pipeline & Approvals`, `Prospects`, `Agent Talk`), right-click `EntityContextMenu`, slide-over `EntityDrawer`, `spotlight-card` KPI strip, and `beam-card` approval-gated cards.
- **Mind Sphere 2.0 (`src/components/NeuronSphere.tsx` + `src/lib/graph.ts`):** Clustered neural canvas with `clusters | sphere | helix | orbit` morphing, semantic cross-links, gold signal pulses, collision-culled labels, and click-to-open drawers.
- **Cloud Hub (`hub/`):** Cloudflare Worker + D1 database providing a stable HTTPS endpoint (eliminating `tunnelmole` URLs) with SHA-256 timing-safe Bearer auth, LWW memory sync, exact-word approvals, agent heartbeats, and a `MUSE_WEBHOOK_URL` adapter slot.
- **Local Bridge Worker (`bridge/worker.mjs` + `bridge/ecc-vault.mjs`):** Outbound Node daemon that auto-discovers the ECC `ecc.memory.v1` vault (new plugin install `~/.gemini/config/plugins/ecc/.ecc/memory/project`, legacy `~/.ecc/memory/project`, project-local `.ecc/memory/project`, or `ECC_MEMORY_DIR`), syncs memory + approvals, posts heartbeats, and polls queued messages without exposing your PC. Agent presence only turns green on a heartbeat fresher than 90s.
- **Local Fallback (`bridge/server.mjs`):** Zero-dependency atomic local HTTP bridge (`http://127.0.0.1:8790`) for offline/local-only previews.

## Local ECC Vault Preview

```bash
npm start                         # hub + worker + web UI in one command
# or run the pieces separately:
npm run ecc:scan                  # verify the new ECC install is discovered
node bridge/server.mjs            # terminal 1 — local bridge on :8790
node bridge/worker.mjs --once     # terminal 2 — push ECC memory + heartbeat
# then open http://127.0.0.1:4174, Hub settings -> http://127.0.0.1:8790, click Sync
```

Override discovery with `ECC_MEMORY_DIR` (`;`-separated directories on Windows), or point `HUB_URL` / `HUB_TOKEN` at a deployed Cloudflare Hub. `--once` runs a single tick and exits; default interval is 20s (minimum 5s).

## Deploying the Cloudflare Hub (`hub/`)

```bash
cd hub
npx wrangler d1 create mindpalace-hub
# Paste the returned database_id into hub/wrangler.jsonc
npx wrangler d1 execute mindpalace-hub --remote --file=schema.sql
npx wrangler secret put HUB_TOKEN
# Optional: npx wrangler secret put MUSE_WEBHOOK_URL
npx wrangler deploy
```

## Migrating Legacy Bridge Data

```bash
HUB_URL=https://mindpalace-hub.<subdomain>.workers.dev \
HUB_TOKEN=<your-token> \
node bridge/migrate-from-json.mjs c:/Users/Admin/Downloads/aayam-bridge/data.json
```

See `docs/UNIFIED-MEMORY-AND-ROUTES.md` for full API and memory contract details.
