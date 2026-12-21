# Aayam MindPalace v3

React 19 + TypeScript + Vite, Tailwind CSS v4, Radix UI (`dialog`, `context-menu`, `checkbox`, `progress`, `separator`, `label`, `slot`), `vaul` slide-over drawers, Lucide icons, Instrument Sans Variable + JetBrains Mono Variable, `cmdk` (`⌘K`), `sonner` toasts, and `@number-flow/react`.

Data seeds from `src/lib/data.ts`, migrates automatically from `aayam-command-center-v2`, and persists locally under `aayam-mindpalace-v3`.

## Local Development

```bash
npm install
npm run dev       # http://127.0.0.1:4174
npm run build     # tsc --noEmit && vite build
```

Push to GitHub and deploy to Vercel only after previewing on `localhost` and confirming. Never commit `token.txt`, `tunnel-url.txt`, or `.env`.

## Architecture (v3)

- **UI System (`Techademy-SX` pattern):** Persistent `AppShell` sidebar + mobile `vaul` drawer, 6 dedicated views (`Overview`, `Mind Sphere`, `Unified Memory`, `Pipeline & Approvals`, `Prospects`, `Agent Talk`), right-click `EntityContextMenu`, slide-over `EntityDrawer`, `spotlight-card` KPI strip, and `beam-card` approval-gated cards.
- **Mind Sphere 2.0 (`src/components/NeuronSphere.tsx` + `src/lib/graph.ts`):** Clustered neural canvas with `clusters | sphere | helix | orbit` morphing, semantic cross-links, gold signal pulses, collision-culled labels, and click-to-open drawers.
- **Cloud Hub (`hub/`):** Cloudflare Worker + D1 database providing a stable HTTPS endpoint (eliminating `tunnelmole` URLs) with SHA-256 timing-safe Bearer auth, LWW memory sync, exact-word approvals, agent heartbeats, and a `MUSE_WEBHOOK_URL` adapter slot.
- **Local Bridge Worker (`bridge/worker.mjs`):** Outbound Node daemon that syncs local ECC `.ecc/memory/project` Markdown files, posts heartbeats, and polls queued messages without exposing your PC.
- **Local Fallback (`bridge/server.mjs`):** Zero-dependency atomic local HTTP bridge (`http://127.0.0.1:8790`) for offline/local-only previews.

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
