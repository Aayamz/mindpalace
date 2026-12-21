# Aayam Command Center — React (SX stack)

React 19 + TypeScript + Vite, Tailwind CSS v4, shadcn-style UI on Radix
(dialog, checkbox, progress, separator, label, slot), Lucide icons,
Instrument Sans Variable + JetBrains Mono Variable (Fontsource), cmdk
command menu (⌘K), sonner toasts, @number-flow/react animated numbers,
cva + clsx + tailwind-merge. Same stack as Aayamz/Techademy-SX.

Data: seed in `src/lib/data.ts`, edits save to localStorage
(`aayam-command-center-v2`, same key as static version), Export/Import JSON.

Run: `npm install && npm run dev` (127.0.0.1:4174)
Build: `npm run build` → `dist/`. Deploy to Vercel only when Aayam says.
Talk-to-Jarvis is a queue + copy; live replies need backend + API key.

## v2 functionality (22 Dec 2026, localhost only, not deployed)
- Unified memory panel + packet export/import + bridge sync. See docs/UNIFIED-MEMORY-AND-ROUTES.md
- Agent routes: Jarvis / Antigravity / opencode, presence check, queue, poll replies.
  Local bridge: `BRIDGE_TOKEN=secret node bridge/server.mjs` on Aayam's system.
- Interactive neural sphere: drag rotate, scroll zoom, click node/branch, sphere/helix/orbit shapes, inspector.
- UX: status strip, agent switcher in header, operator-question layout.

## Editing (Antigravity / opencode / Jarvis)
Clone this repo, `npm install`, `npm run dev`, edit on localhost first.
Push to GitHub when done; deploy to Vercel (aayam-command-center, SSO locked)
only when Aayam says push. Never commit token.txt, tunnel-url.txt, .env.

## Bridge + dashboard sync
Bridge lives in `bridge/` (server.mjs + tunnel.mjs). On Aayam's PC run
start-with-tunnel from the bridge package, paste the printed
https://….tunnelmole.net URL as the shared endpoint in the dashboard Talk
panel, plus token from token.txt, then Presence → Sync to bridge.
Antigravity/opencode: paste watcher prompt, read bridge memory first,
export instincts/current work to bridge memory so dashboard populates.
See docs/UNIFIED-MEMORY-AND-ROUTES.md for APIs.
